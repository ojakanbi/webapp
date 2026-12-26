"""Venues, nights, prices and demonstration availability.

Everything here is fictional and worked out from data/venues.toml. Events follow a
weekly pattern, so the demo always has a coming fortnight and never goes stale.
"""

import hashlib
import math
import tomllib
from datetime import date, datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo
    CITY_TIME = ZoneInfo("America/New_York")
except Exception:  # no time zone data installed
    CITY_TIME = timezone(timedelta(hours=-5))

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
NIGHTS_AHEAD = 21

# Minimum spend and how full the demo looks, by day of the week
DAY_PRICE = {"wed": 0.7, "thu": 0.8, "fri": 1.0, "sat": 1.25, "sun": 0.8}
DAY_TAKEN = {"wed": 15, "thu": 25, "fri": 35, "sat": 50, "sun": 25}

# Illustrative costs on top of the minimum. Shown to guests wherever they're used.
SERVICE = 0.20
TAX = 0.10

PRICE_BANDS = {"1": ("Up to $75", 0, 75), "2": ("$75 to $150", 75, 150), "3": ("Over $150", 150, 10**6)}


def today():
    """The current night. A night out ends at 6 am, not midnight."""
    return (datetime.now(CITY_TIME) - timedelta(hours=6)).date()


def cost(minimum, party):
    service, tax = round(minimum * SERVICE), round(minimum * TAX)
    total = minimum + service + tax
    return {
        "minimum": minimum, "service": service, "tax": tax, "total": total,
        "party": party, "each": math.ceil(total / max(1, party)),
    }


class Catalog:
    def __init__(self, venues):
        self.venues = venues
        self.by_slug = {v["slug"]: v for v in venues}
        self.genres = sorted({g for v in venues for e in v["event"] for g in e["genres"]})
        self.moods = sorted({m for v in venues for m in v["moods"]})

    @classmethod
    def load(cls, path):
        with path.open("rb") as handle:
            venues = tomllib.load(handle)["venue"]
        for venue in venues:
            for field in ("slug", "name", "area", "summary", "light", "moods", "event", "table", "plan"):
                if not venue.get(field):
                    raise ValueError(f"venues.toml: {venue.get('slug', '?')} is missing {field}")
            venue["tables"] = {t["id"]: _measure(venue, t) for t in venue.pop("table")}
        return cls(venues)

    def nights(self):
        start = today()
        return [start + timedelta(days=n) for n in range(NIGHTS_AHEAD)]

    def parse_night(self, text):
        """A bookable date, or None."""
        try:
            night = date.fromisoformat(text or "")
        except ValueError:
            return None
        return night if today() <= night < today() + timedelta(days=NIGHTS_AHEAD) else None

    def event(self, venue, night):
        """What's on at a venue that night, or None if it's closed."""
        day = DAYS[night.weekday()]
        options = [e for e in venue["event"] if day in e["days"]]
        return options[(night.toordinal() // 7) % len(options)] if options else None

    def next_open(self, venue, night=None):
        nights = self.nights()
        later = [n for n in nights if night is None or n >= night]
        return next((n for n in later + nights if self.event(venue, n)), nights[0])

    def tables(self, venue, night, held=(), changes=None):
        """Every table with that night's price and status.

        held: ids reserved through this prototype. changes: the viewer's own edits
        from the owner demo, as {table id: {"minimum": int or None, "closed": bool}}.
        """
        changes = changes or {}
        day = DAYS[night.weekday()]
        is_open = self.event(venue, night) is not None
        out = []
        for table in venue["tables"].values():
            change = changes.get(table["id"], {})
            seed = f"{venue['slug']}/{table['id']}/{night.isoformat()}".encode()
            roll = int(hashlib.sha256(seed).hexdigest()[:8], 16) % 100
            usual = int(round(table["minimum"] * DAY_PRICE.get(day, 1), -1))
            if not is_open or change.get("closed"):
                status = "closed"
            elif table["id"] in held:
                status = "held"
            elif roll < DAY_TAKEN.get(day, 0):
                status = "taken"
            else:
                status = "open"
            out.append({
                **table, "usual": usual, "status": status,
                "minimum": change["minimum"] if change.get("minimum") is not None else usual,
            })
        return out


def _measure(venue, table):
    """Distances from the table to the parts of the room, from the floor plan."""
    sights = {}
    for shape in venue["plan"]["shapes"]:
        if shape["kind"] in ("booth", "dance", "bar"):
            dx = max(shape["x"] - table["x"], 0, table["x"] - shape["x"] - shape["w"])
            dy = max(shape["y"] - table["y"], 0, table["y"] - shape["y"] - shape["h"])
            sights[shape["kind"]] = max(1, round(math.hypot(dx, dy)))
    return {**table, "sights": sights}
