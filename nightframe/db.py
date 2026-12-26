"""SQLite storage for reservations, crews, votes and the owner sandbox.

The schema is a list of migrations. `PRAGMA user_version` records how many have
run, so `flask nightframe init-db` can be repeated safely: it creates what is
missing and never drops data. To change the schema, append to MIGRATIONS.
"""

import os
import sqlite3
from pathlib import Path

from flask import current_app, g

MIGRATIONS = [
    """
    CREATE TABLE crews (
        id INTEGER PRIMARY KEY,
        token TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        size INTEGER NOT NULL,
        host TEXT NOT NULL,
        touched_at INTEGER NOT NULL
    );
    CREATE TABLE members (
        id INTEGER PRIMARY KEY,
        crew_id INTEGER NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
        guest TEXT NOT NULL,
        name TEXT NOT NULL,
        budget INTEGER,
        UNIQUE (crew_id, guest)
    );
    CREATE TABLE options (
        id INTEGER PRIMARY KEY,
        crew_id INTEGER NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
        venue TEXT NOT NULL,
        table_id TEXT NOT NULL,
        night TEXT NOT NULL,
        added_by INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        UNIQUE (crew_id, venue, table_id, night)
    );
    CREATE TABLE votes (
        option_id INTEGER NOT NULL REFERENCES options(id) ON DELETE CASCADE,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        choice TEXT NOT NULL CHECK (choice IN ('in', 'maybe', 'out')),
        PRIMARY KEY (option_id, member_id)
    );
    CREATE TABLE reservations (
        id INTEGER PRIMARY KEY,
        token TEXT NOT NULL UNIQUE,
        guest TEXT NOT NULL,
        crew_id INTEGER REFERENCES crews(id) ON DELETE SET NULL,
        venue TEXT NOT NULL,
        table_id TEXT NOT NULL,
        night TEXT NOT NULL,
        party INTEGER NOT NULL,
        name TEXT NOT NULL,
        minimum INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
    );
    -- The database itself refuses a double booking, even from two workers at once.
    CREATE UNIQUE INDEX one_party_per_table ON reservations (venue, table_id, night);
    CREATE INDEX reservations_by_guest ON reservations (guest);
    CREATE TABLE owner_changes (
        guest TEXT NOT NULL,
        venue TEXT NOT NULL,
        table_id TEXT NOT NULL,
        minimum INTEGER,
        closed INTEGER NOT NULL DEFAULT 0,
        touched_at INTEGER NOT NULL,
        PRIMARY KEY (guest, venue, table_id)
    );
    """,
]


class NotInitialised(Exception):
    """The database file is missing or older than this code."""


def _connect(path):
    connection = sqlite3.connect(path, timeout=5, isolation_level=None)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def initialise(path):
    """Create or upgrade the database. Returns (version before, version now)."""
    path = Path(path)
    if not path.parent.exists():
        path.parent.mkdir(parents=True, mode=0o700)
    connection = _connect(path)
    try:
        os.chmod(path, 0o600)
        connection.execute("PRAGMA journal_mode = WAL")
        before = connection.execute("PRAGMA user_version").fetchone()[0]
        for number, script in enumerate(MIGRATIONS[before:], start=before + 1):
            connection.executescript(
                f"BEGIN IMMEDIATE; {script} PRAGMA user_version = {number}; COMMIT;"
            )
        return before, max(before, len(MIGRATIONS))
    finally:
        connection.close()


def get():
    """This request's connection."""
    if "nightframe_db" not in g:
        path = Path(current_app.config["NIGHTFRAME_DB"])
        if not path.is_file():
            raise NotInitialised
        connection = _connect(path)
        if connection.execute("PRAGMA user_version").fetchone()[0] < len(MIGRATIONS):
            connection.close()
            raise NotInitialised
        g.nightframe_db = connection
    return g.nightframe_db


def close(_error=None):
    connection = g.pop("nightframe_db", None)
    if connection is not None:
        connection.close()
