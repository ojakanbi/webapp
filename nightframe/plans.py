"""Reservations, crews, votes and the owner sandbox. No Flask in here."""

import secrets
import sqlite3
import time

from .catalog import cost

DAY = 86400
HOLD_FOR = 2 * DAY          # simulated reservations clear themselves
CREW_KEPT = 30 * DAY        # after the last activity
MAX_HOLDS = 4               # per guest, so one visitor can't fill the demo
MAX_CREW = 20
MAX_OPTIONS = 6
MAX_ROWS = 20000


class Refused(Exception):
    """Something the guest can fix. The message is shown to them."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def now():
    return int(time.time())


class Plans:
    def __init__(self, connection, catalog, guest):
        self.db, self.catalog, self.guest = connection, catalog, guest

    # ---- availability -------------------------------------------------------

    def held(self, venue, night):
        rows = self.db.execute(
            "SELECT table_id FROM reservations WHERE venue = ? AND night = ? AND expires_at > ?",
            (venue["slug"], night.isoformat(), now()))
        return {row["table_id"] for row in rows}

    def changes(self, venue):
        if not self.guest:
            return {}
        rows = self.db.execute(
            "SELECT * FROM owner_changes WHERE guest = ? AND venue = ?", (self.guest, venue["slug"]))
        return {r["table_id"]: {"minimum": r["minimum"], "closed": bool(r["closed"])} for r in rows}

    def tables(self, venue, night, shared=False):
        """shared leaves out this guest's own owner-demo changes, so that everyone
        in a crew sees the same prices."""
        return self.catalog.tables(venue, night, self.held(venue, night), {} if shared else self.changes(venue))

    def table(self, venue, night, table_id, shared=False):
        found = next((t for t in self.tables(venue, night, shared) if t["id"] == table_id), None)
        if found is None:
            raise Refused("That table doesn’t exist.", 404)
        return found

    # ---- reservations -------------------------------------------------------

    def tidy(self):
        """Forget what has expired. Runs before writes, so it needs no scheduled job."""
        self.db.execute("DELETE FROM reservations WHERE expires_at <= ?", (now(),))
        self.db.execute("DELETE FROM crews WHERE touched_at <= ?", (now() - CREW_KEPT,))
        self.db.execute("DELETE FROM owner_changes WHERE touched_at <= ?", (now() - CREW_KEPT,))

    def reserve(self, venue, night, table_id, party, name, crew_id=None):
        self.tidy()
        table = self.table(venue, night, table_id, shared=crew_id is not None)
        if table["status"] != "open":
            raise Refused("That table isn’t available that night. Pick another one.", 409)
        if party > table["capacity"]:
            raise Refused(f"That table seats {table['capacity']}. Pick a larger one.")
        mine = self.db.execute("SELECT COUNT(*) FROM reservations WHERE guest = ?", (self.guest,)).fetchone()[0]
        if mine >= MAX_HOLDS:
            raise Refused(f"You already have {MAX_HOLDS} simulated reservations. Cancel one first.", 409)
        token = secrets.token_urlsafe(12)
        try:
            self.db.execute(
                "INSERT INTO reservations (token, guest, crew_id, venue, table_id, night, party, name, minimum, expires_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (token, self.guest, crew_id, venue["slug"], table_id, night.isoformat(), party, name,
                 table["minimum"], now() + HOLD_FOR))
        except sqlite3.IntegrityError:
            raise Refused("Someone just took that table. Pick another one.", 409) from None
        return token

    def reservation(self, token):
        return self.db.execute(
            "SELECT * FROM reservations WHERE token = ? AND expires_at > ?", (token, now())).fetchone()

    def cancel(self, token):
        done = self.db.execute(
            "DELETE FROM reservations WHERE token = ? AND guest = ?", (token, self.guest)).rowcount
        if not done:
            raise Refused("Only the person who made this reservation can cancel it.", 403)

    def mine(self):
        reservations = self.db.execute(
            "SELECT * FROM reservations WHERE guest = ? AND expires_at > ? ORDER BY night", (self.guest, now())).fetchall()
        crews = self.db.execute(
            "SELECT c.token, c.title, (SELECT COUNT(*) FROM members WHERE crew_id = c.id) AS people"
            " FROM crews c JOIN members m ON m.crew_id = c.id WHERE m.guest = ? ORDER BY c.touched_at DESC",
            (self.guest,)).fetchall()
        return reservations, crews

    # ---- crews --------------------------------------------------------------

    def start_crew(self, title, size, name, picks):
        self.tidy()
        if self.db.execute("SELECT COUNT(*) FROM crews").fetchone()[0] >= MAX_ROWS:
            raise Refused("The demo is full right now. Try again tomorrow.", 503)
        token = secrets.token_urlsafe(12)
        self.db.execute("BEGIN IMMEDIATE")
        try:
            crew = self.db.execute(
                "INSERT INTO crews (token, title, size, host, touched_at) VALUES (?, ?, ?, ?, ?)",
                (token, title, size, self.guest, now())).lastrowid
            member = self.db.execute(
                "INSERT INTO members (crew_id, guest, name) VALUES (?, ?, ?)", (crew, self.guest, name)).lastrowid
            for venue, table_id, night in picks[:MAX_OPTIONS]:
                self.db.execute(
                    "INSERT OR IGNORE INTO options (crew_id, venue, table_id, night, added_by) VALUES (?, ?, ?, ?, ?)",
                    (crew, venue["slug"], table_id, night.isoformat(), member))
            self.db.execute("COMMIT")
        except BaseException:
            self.db.execute("ROLLBACK")
            raise
        return token

    def crew(self, token):
        crew = self.db.execute("SELECT * FROM crews WHERE token = ?", (token,)).fetchone()
        if crew is None:
            raise Refused("This plan doesn’t exist. It may have expired.", 404)
        return crew

    def member(self, crew):
        found = self.db.execute(
            "SELECT * FROM members WHERE crew_id = ? AND guest = ?", (crew["id"], self.guest)).fetchone()
        if found is None:
            raise Refused("Join the crew first.", 403)
        return found

    def _host(self, crew):
        if crew["host"] != self.guest:
            raise Refused("Only the person who started this plan can do that.", 403)

    def _touch(self, crew):
        self.db.execute("UPDATE crews SET touched_at = ? WHERE id = ?", (now(), crew["id"]))

    def join(self, crew, name, budget):
        people = self.db.execute("SELECT COUNT(*) FROM members WHERE crew_id = ?", (crew["id"],)).fetchone()[0]
        known = self.db.execute(
            "SELECT 1 FROM members WHERE crew_id = ? AND guest = ?", (crew["id"], self.guest)).fetchone()
        if not known and people >= MAX_CREW:
            raise Refused(f"This crew is full at {MAX_CREW} people.", 409)
        self.db.execute(
            "INSERT INTO members (crew_id, guest, name, budget) VALUES (?, ?, ?, ?)"
            " ON CONFLICT (crew_id, guest) DO UPDATE SET name = excluded.name, budget = excluded.budget",
            (crew["id"], self.guest, name, budget))
        # The table has to fit everyone who has joined
        self.db.execute(
            "UPDATE crews SET size = MAX(size, (SELECT COUNT(*) FROM members WHERE crew_id = ?)) WHERE id = ?",
            (crew["id"], crew["id"]))
        self._touch(crew)

    def resize(self, crew, size):
        self._host(crew)
        if self.db.execute("SELECT 1 FROM reservations WHERE crew_id = ? AND expires_at > ?", (crew["id"], now())).fetchone():
            raise Refused("Cancel the reservation before changing the group size.", 409)
        people = self.db.execute("SELECT COUNT(*) FROM members WHERE crew_id = ?", (crew["id"],)).fetchone()[0]
        if size < people:
            raise Refused(f"{people} people have already joined.")
        self.db.execute("UPDATE crews SET size = ? WHERE id = ?", (size, crew["id"]))
        self._touch(crew)

    def add_option(self, crew, venue, table_id, night):
        member = self.member(crew)
        self.table(venue, night, table_id)
        count = self.db.execute("SELECT COUNT(*) FROM options WHERE crew_id = ?", (crew["id"],)).fetchone()[0]
        if count >= MAX_OPTIONS:
            raise Refused(f"A plan can hold {MAX_OPTIONS} options. Remove one first.", 409)
        self.db.execute(
            "INSERT OR IGNORE INTO options (crew_id, venue, table_id, night, added_by) VALUES (?, ?, ?, ?, ?)",
            (crew["id"], venue["slug"], table_id, night.isoformat(), member["id"]))
        self._touch(crew)

    def _option(self, crew, option_id):
        found = self.db.execute(
            "SELECT * FROM options WHERE id = ? AND crew_id = ?", (option_id, crew["id"])).fetchone()
        if found is None:
            raise Refused("That option was removed.", 404)
        return found

    def remove_option(self, crew, option_id):
        member, option = self.member(crew), self._option(crew, option_id)
        if option["added_by"] != member["id"]:
            self._host(crew)
        self.db.execute("DELETE FROM options WHERE id = ?", (option_id,))
        self._touch(crew)

    def vote(self, crew, option_id, choice):
        member, option = self.member(crew), self._option(crew, option_id)
        if choice is None:
            self.db.execute(
                "DELETE FROM votes WHERE option_id = ? AND member_id = ?", (option["id"], member["id"]))
        else:
            self.db.execute(
                "INSERT INTO votes (option_id, member_id, choice) VALUES (?, ?, ?)"
                " ON CONFLICT (option_id, member_id) DO UPDATE SET choice = excluded.choice",
                (option["id"], member["id"], choice))
        self._touch(crew)

    def book_option(self, crew, option_id):
        self._host(crew)
        member, option = self.member(crew), self._option(crew, option_id)
        if self.db.execute(
            "SELECT 1 FROM reservations WHERE crew_id = ? AND expires_at > ?", (crew["id"], now())).fetchone():
            raise Refused("This crew already has a table. Cancel it to pick another.", 409)
        night = self.catalog.parse_night(option["night"])
        if night is None:
            raise Refused("That night has passed. Remove this option.", 409)
        token = self.reserve(self.catalog.by_slug[option["venue"]], night, option["table_id"],
                             crew["size"], member["name"], crew["id"])
        self._touch(crew)
        return token

    def crew_state(self, crew):
        """Everything the crew page shows, for whoever is looking."""
        members = self.db.execute("SELECT * FROM members WHERE crew_id = ? ORDER BY id", (crew["id"],)).fetchall()
        names = {m["id"]: m["name"] for m in members}
        me = next((m for m in members if m["guest"] == self.guest), None)
        votes = self.db.execute(
            "SELECT v.* FROM votes v JOIN options o ON o.id = v.option_id WHERE o.crew_id = ? ORDER BY v.member_id",
            (crew["id"],)).fetchall()
        booked = self.db.execute(
            "SELECT * FROM reservations WHERE crew_id = ? AND expires_at > ?", (crew["id"], now())).fetchone()
        budgets = [m["budget"] for m in members if m["budget"] is not None]
        is_host = crew["host"] == self.guest

        options = []
        for row in self.db.execute("SELECT * FROM options WHERE crew_id = ? ORDER BY id", (crew["id"],)):
            venue, night = self.catalog.by_slug.get(row["venue"]), self.catalog.parse_night(row["night"])
            if venue is None or row["table_id"] not in venue["tables"]:
                continue
            cast = {c: [names[v["member_id"]] for v in votes if v["option_id"] == row["id"] and v["choice"] == c]
                    for c in ("in", "maybe", "out")}
            table = self.table(venue, night, row["table_id"], shared=True) if night else None
            price = cost(table["minimum"], crew["size"]) if table else None
            is_booked = bool(booked and (booked["venue"], booked["table_id"], booked["night"])
                             == (row["venue"], row["table_id"], row["night"]))
            problem = None
            if night is None:
                problem = "This night has passed"
            elif is_booked:
                problem = None
            elif table["status"] != "open":
                problem = "No longer available"
            elif table["capacity"] < crew["size"]:
                problem = f"Seats {table['capacity']}, you’re {crew['size']}"
            event = self.catalog.event(venue, night) if night else None
            options.append({
                "id": row["id"], "venue": venue["slug"], "venue_name": venue["name"], "light": venue["light"],
                "table": row["table_id"], "table_name": venue["tables"][row["table_id"]]["name"],
                "capacity": venue["tables"][row["table_id"]]["capacity"],
                "sights": venue["tables"][row["table_id"]]["sights"],
                "night": row["night"], "event": event and event["title"], "genres": event["genres"] if event else [],
                "cost": price, "votes": cast, "score": 2 * len(cast["in"]) + len(cast["maybe"]),
                "mine": next((v["choice"] for v in votes if me and v["option_id"] == row["id"]
                              and v["member_id"] == me["id"]), None),
                "within_budget": sum(b >= price["each"] for b in budgets) if price else 0,
                "problem": problem, "booked": is_booked,
                "removable": bool(me and (is_host or row["added_by"] == me["id"])),
            })
        # Leader: most support, then fewest people who can't, then cheapest
        able = [o for o in options if not o["problem"] and o["score"]]
        leader = min(able, key=lambda o: (-o["score"], len(o["votes"]["out"]), o["cost"]["each"]), default=None)
        return {
            "title": crew["title"], "size": crew["size"], "is_host": is_host,
            "me": {"name": me["name"], "budget": me["budget"]} if me else None,
            "members": [{"name": m["name"], "voted": any(v["member_id"] == m["id"] for v in votes)} for m in members],
            "budgets": len(budgets), "options": options, "leader": leader["id"] if leader else None,
            "booked": booked["token"] if booked else None,
        }

    # ---- owner demo ---------------------------------------------------------

    def set_owner_change(self, venue, table_id, minimum, closed):
        if table_id not in venue["tables"]:
            raise Refused("That table doesn’t exist.", 404)
        self.tidy()
        if self.db.execute("SELECT COUNT(*) FROM owner_changes").fetchone()[0] >= MAX_ROWS:
            raise Refused("The demo is full right now. Try again tomorrow.", 503)
        self.db.execute(
            "INSERT INTO owner_changes VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (guest, venue, table_id)"
            " DO UPDATE SET minimum = excluded.minimum, closed = excluded.closed, touched_at = excluded.touched_at",
            (self.guest, venue["slug"], table_id, minimum, int(closed), now()))

    def reset_owner(self, venue):
        self.db.execute("DELETE FROM owner_changes WHERE guest = ? AND venue = ?", (self.guest, venue["slug"]))

    def owner_night(self, venue, night):
        """The floor as its owner would see it. Other guests' names stay private."""
        holds = {r["table_id"]: r for r in self.db.execute(
            "SELECT * FROM reservations WHERE venue = ? AND night = ? AND expires_at > ?",
            (venue["slug"], night.isoformat(), now()))}
        interest = {r["table_id"]: r["crews"] for r in self.db.execute(
            "SELECT table_id, COUNT(DISTINCT crew_id) AS crews FROM options WHERE venue = ? AND night = ?"
            " GROUP BY table_id", (venue["slug"], night.isoformat()))}
        rows = []
        for table in self.tables(venue, night):
            hold = holds.get(table["id"])
            rows.append({
                **table, "crews": interest.get(table["id"], 0),
                "party": hold["party"] if hold else None,
                "spend": hold["minimum"] if hold else table["usual"] if table["status"] == "taken" else 0,
                "who": (hold["name"] + " (you)" if hold["guest"] == self.guest else "Prototype guest") if hold
                       else "Sample booking" if table["status"] == "taken" else None,
            })
        return rows
