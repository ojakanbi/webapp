"""Settings, all read from environment variables with safe defaults."""

import os


def _flag(name):
    return os.environ.get(name, "").strip().lower() in {"1", "true", "yes", "on"}


def _text(name, default=""):
    return os.environ.get(name, "").strip() or default


def _https(name):
    """Only accept https links, so a typo can't become a javascript: URL."""
    value = _text(name)
    return value if value.startswith("https://") else ""


class Config:
    @staticmethod
    def from_env():
        return {
            "SITE_URL": _text("SITE_URL", "https://ojakanbi.com").rstrip("/"),
            "CONTACT_EMAIL": _text("CONTACT_EMAIL"),
            "LINKEDIN_URL": _https("LINKEDIN_URL"),
            "METRICS_ENABLED": _flag("METRICS_ENABLED"),
            "SHOW_DRAFTS": _flag("SHOW_DRAFTS"),
        }
