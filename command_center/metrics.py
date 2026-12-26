"""Optional live metrics, read straight from Linux's /proc.

Only created when METRICS_ENABLED=1. It returns three percentages and an uptime
in whole hours, and nothing that identifies the machine: no hostname, addresses,
processes, versions or paths.
"""

import shutil
import threading
import time


class MetricsSampler:
    """One reading is shared by all visitors for `ttl` seconds."""

    def __init__(self, ttl=5):
        self._ttl = ttl
        self._lock = threading.Lock()
        self._cached = None
        self._cached_at = 0.0
        self._last_cpu = self._cpu_times()

    def read(self):
        """Return the current reading, or None where /proc is not available."""
        with self._lock:
            now = time.monotonic()
            if self._cached is None or now - self._cached_at >= self._ttl:
                self._cached = self._sample()
                self._cached_at = now
            return self._cached

    def _sample(self):
        try:
            disk = shutil.disk_usage("/")
            return {
                "cpu_percent": self._cpu_percent(),
                "memory_percent": self._memory_percent(),
                "disk_percent": round(100 * disk.used / disk.total),
                "uptime_hours": self._uptime_hours(),
            }
        except (OSError, KeyError, ValueError, ZeroDivisionError):
            return None

    @staticmethod
    def _cpu_times():
        try:
            with open("/proc/stat", encoding="ascii") as handle:
                # user nice system idle iowait irq softirq steal
                fields = [int(n) for n in handle.readline().split()[1:9]]
        except OSError:
            return None
        return sum(fields), fields[3] + fields[4]

    def _cpu_percent(self):
        """Average since the previous reading."""
        current, previous = self._cpu_times(), self._last_cpu
        self._last_cpu = current
        if not current or not previous or current[0] <= previous[0]:
            return None
        total, idle = current[0] - previous[0], current[1] - previous[1]
        return round(100 * (total - idle) / total)

    @staticmethod
    def _memory_percent():
        with open("/proc/meminfo", encoding="ascii") as handle:
            info = {k: int(v.split()[0]) for k, v in (l.split(":", 1) for l in handle)}
        return round(100 * (1 - info["MemAvailable"] / info["MemTotal"]))

    @staticmethod
    def _uptime_hours():
        with open("/proc/uptime", encoding="ascii") as handle:
            return int(float(handle.read().split()[0]) // 3600)
