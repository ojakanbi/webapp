"""Nightframe: a nightlife discovery and table reservation prototype.

Self-contained. The host application only calls init_app(); nothing here imports
from it, so this folder could move to its own project unchanged.
"""

import os
from pathlib import Path

from . import db
from .catalog import Catalog
from .views import bp

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT.parent / "instance" / "nightframe.sqlite3"


def init_app(app):
    app.config.setdefault(
        "NIGHTFRAME_DB", os.environ.get("NIGHTFRAME_DB", "").strip() or str(DEFAULT_DB)
    )
    app.extensions["nightframe"] = Catalog.load(ROOT / "data" / "venues.toml")
    app.register_blueprint(bp)
    app.teardown_appcontext(db.close)
