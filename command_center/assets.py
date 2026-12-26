"""Static files with the version in the path: /assets/<version>/js/main.js

Putting the version in the *path* rather than a ?v= query means relative imports
inside JavaScript modules and url() inside CSS inherit it automatically. Files can
then be cached for a year, and any change to any file produces new addresses.
"""

import hashlib
from pathlib import Path

from flask import send_from_directory, url_for

STATIC_DIR = Path(__file__).resolve().parent / "static"


def _version():
    digest = hashlib.sha256()
    for path in sorted(p for p in STATIC_DIR.rglob("*") if p.is_file()):
        digest.update(path.relative_to(STATIC_DIR).as_posix().encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()[:10]


def register_assets(app):
    current = _version()

    @app.get("/assets/<version>/<path:filename>", endpoint="assets")
    def assets(version, filename):
        response = send_from_directory(STATIC_DIR, filename)
        if version == current:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            # An old page asking for old files gets the current ones, uncached.
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.template_global()
    def asset(filename):
        return url_for("assets", version=current, filename=filename)
