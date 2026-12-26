"""Vibe Match: plain rules, no AI. The page shows every point awarded.

A table that can't seat the group is never suggested. Everything else is scored
out of 100, so a venue can miss on one thing and still win on the rest.
"""

from .catalog import cost

WEIGHTS = {"music": 35, "budget": 30, "mood": 25, "fit": 10}


def score(catalog, night, party, budget, genres, mood, availability):
    """availability(venue, night) -> tables with prices and status."""
    results, skipped = [], []
    for venue in catalog.venues:
        event = catalog.event(venue, night)
        if event is None:
            skipped.append({"venue": venue, "why": "Closed that night"})
            continue
        free = [t for t in availability(venue, night) if t["status"] == "open"]
        fits = [t for t in free if t["capacity"] >= party]
        if not fits:
            biggest = max((t["capacity"] for t in free), default=0)
            why = f"Largest open table seats {biggest}" if biggest else "No open tables"
            skipped.append({"venue": venue, "why": why})
            continue

        # The dearest table within budget; if none is, the cheapest that fits.
        priced = sorted(((cost(t["minimum"], party)["each"], t) for t in fits), key=lambda p: p[0])
        within = [p for p in priced if p[0] <= budget]
        each, table = within[-1] if within else priced[0]

        shared = [g for g in event["genres"] if g in genres]
        over = max(0, each - budget)
        spare = table["capacity"] - party
        points = {
            "music": WEIGHTS["music"] if not genres else round(WEIGHTS["music"] * min(1, len(shared) / min(len(genres), len(event["genres"])))),
            "budget": max(0, round(WEIGHTS["budget"] * (1 - over / budget))),
            "mood": WEIGHTS["mood"] if not mood or mood in venue["moods"] else 0,
            "fit": max(0, WEIGHTS["fit"] - 2 * spare),
        }
        results.append({
            "venue": venue, "event": event, "table": table, "each": each,
            "total": sum(points.values()),
            "reasons": [
                ("Music", points["music"], WEIGHTS["music"],
                 "Any genre" if not genres else f"Playing {' and '.join(shared)}" if shared
                 else f"Playing {' and '.join(event['genres'])}, not on your list"),
                ("Budget", points["budget"], WEIGHTS["budget"],
                 f"${each} each, ${over} over" if over else f"${each} each, within ${budget}"),
                ("Atmosphere", points["mood"], WEIGHTS["mood"],
                 "Any atmosphere" if not mood else mood if points["mood"] else " and ".join(venue["moods"])),
                ("Table size", points["fit"], WEIGHTS["fit"],
                 f"Seats {table['capacity']} for your {party}"),
            ],
        })
    results.sort(key=lambda r: (-r["total"], r["each"]))
    return results, skipped
