"""Nightframe's pages and JSON endpoints, all under /nightframe."""

import hashlib
import re
import secrets
import time
from collections import defaultdict, deque
from functools import wraps
from pathlib import Path

import click
from flask import (
    Blueprint, abort, current_app, g, jsonify, make_response, render_template,
    request, send_from_directory, url_for,
)

from . import db, match as matcher
from .catalog import PRICE_BANDS, SERVICE, TAX, cost
from .plans import MAX_CREW, MAX_OPTIONS, Plans, Refused

HERE = Path(__file__).resolve().parent
STATIC = HERE / "static"
COOKIE = "nf_guest"
MAX_PARTY = 14

bp = Blueprint("nightframe", __name__, url_prefix="/nightframe", template_folder="templates")

# The page loads only its own files. Three.js needs no exceptions.
POLICY = ("default-src 'self'; img-src 'self' data: blob:; object-src 'none'; "
          "base-uri 'none'; form-action 'self'; frame-ancestors 'none'")


# ---- static files, versioned by content ----------------------------------------

def _hash_static():
    digest = hashlib.sha256()
    for path in sorted(p for p in STATIC.rglob("*") if p.is_file()):
        digest.update(path.relative_to(STATIC).as_posix().encode() + path.read_bytes())
    return digest.hexdigest()[:10]


VERSION = _hash_static()


@bp.get("/assets/<version>/<path:filename>")
def assets(version, filename):
    response = send_from_directory(STATIC, filename)
    response.headers["Cache-Control"] = (
        "public, max-age=31536000, immutable" if version == VERSION else "no-store")
    return response


@bp.get("/venues.css")
def venue_colours():
    """Each venue's light, as a CSS variable. Inline styles are blocked by our policy."""
    rules = "".join(f'[data-venue="{v["slug"]}"]{{--light:{v["light"]}}}\n' for v in _catalog().venues)
    return current_app.response_class(rules, mimetype="text/css", headers={"Cache-Control": "public, max-age=300"})


# ---- guests --------------------------------------------------------------------
# No accounts. The first time someone saves something they get a random cookie, and
# the database only stores its hash, so a leaked database can't impersonate anyone.

def _guest():
    raw = request.cookies.get(COOKIE, "")
    return hashlib.sha256(raw.encode()).hexdigest() if re.fullmatch(r"[\w-]{32,64}", raw) else None


def _catalog():
    return current_app.extensions["nightframe"]


def _plans(required=False):
    """Plans for this visitor. Without a database, browsing still works."""
    try:
        return Plans(db.get(), _catalog(), g.get("nf_guest") or _guest())
    except db.NotInitialised:
        if required:
            raise
        return None


def _tables(venue, night):
    plans = _plans()
    return plans.tables(venue, night) if plans else _catalog().tables(venue, night)


class Limiter:
    """Writes per visitor in a sliding window. Per process and in memory: enough to
    stop a script, without storing anyone's address."""

    def __init__(self, limit=60, window=300):
        self.limit, self.window, self.seen = limit, window, defaultdict(deque)

    def allow(self, key):
        now = time.monotonic()
        if len(self.seen) > 5000:
            self.seen = defaultdict(deque, {k: v for k, v in self.seen.items() if v and now - v[-1] < self.window})
        hits = self.seen[key]
        while hits and now - hits[0] > self.window:
            hits.popleft()
        if len(hits) >= self.limit:
            return False
        hits.append(now)
        return True


limiter = Limiter()


def writes(view):
    """For endpoints that save something: JSON only, rate limited, sets the guest
    cookie. Other sites can't send JSON here without a CORS check, which fails."""
    @wraps(view)
    def wrapped(*args, **kwargs):
        request.max_content_length = 10_000
        body = request.get_json(silent=True) if request.is_json else None
        if not isinstance(body, dict):
            return jsonify(error="Send JSON."), 415
        address = request.headers.get("CF-Connecting-IP") or request.remote_addr or ""
        if not limiter.allow(hashlib.sha256(address.encode()).digest()):
            return jsonify(error="Too many changes at once. Wait a few minutes."), 429
        raw, g.nf_guest = None, _guest()
        if g.nf_guest is None:
            raw = secrets.token_urlsafe(32)
            g.nf_guest = hashlib.sha256(raw.encode()).hexdigest()
        try:
            response = make_response(view(_plans(required=True), body, *args, **kwargs))
        except Refused as refusal:
            response = make_response(jsonify(error=str(refusal)), refusal.status)
        except db.NotInitialised:
            return jsonify(error="Saving isn’t set up on this server yet."), 503
        if raw and response.status_code < 400:
            secure = request.is_secure or request.headers.get("X-Forwarded-Proto") == "https"
            response.set_cookie(COOKIE, raw, max_age=60 * 86400, httponly=True, secure=secure,
                                samesite="Lax", path=bp.url_prefix)
        return response
    return wrapped


# ---- reading input ---------------------------------------------------------------

def _whole(value, low, high, label):
    if isinstance(value, bool) or not isinstance(value, (int, str)) or not re.fullmatch(r"\d{1,6}", str(value)):
        raise Refused(f"{label} needs a whole number.")
    if not low <= int(value) <= high:
        raise Refused(f"{label} must be between {low} and {high}.")
    return int(value)


def _words(value, label, longest):
    text = re.sub(r"\s+", " ", value).strip() if isinstance(value, str) else ""
    if not text:
        raise Refused(f"{label} can’t be empty.")
    if len(text) > longest:
        raise Refused(f"{label} can be up to {longest} characters.")
    return text


def _pick(value):
    """'parallax.W2.2027-01-02' -> (venue, table id, night), or None."""
    parts = value.split(".") if isinstance(value, str) else []
    if len(parts) != 3:
        return None
    venue, night = _catalog().by_slug.get(parts[0]), _catalog().parse_night(parts[2])
    return (venue, parts[1], night) if venue and night and parts[1] in venue["tables"] else None


def _need_pick(value):
    pick = _pick(value)
    if pick is None:
        raise Refused("That table or night isn’t available any more.", 404)
    return pick


def _int_arg(name, default, low, high):
    value = request.args.get(name, "")
    return min(high, max(low, int(value))) if re.fullmatch(r"\d{1,6}", value) else default


def _venue(slug):
    return _catalog().by_slug.get(slug) or abort(404)


def _night_arg(venue=None):
    night = _catalog().parse_night(request.args.get("night"))
    if night and (venue is None or _catalog().event(venue, night)):
        return night
    return _catalog().next_open(venue, night) if venue else None


# ---- pages -------------------------------------------------------------------------

@bp.context_processor
def shared():
    return {
        "nf_asset": lambda name: url_for("nightframe.assets", version=VERSION, filename=name),
        "nf_still": _still, "money": lambda n: f"${n:,}", "SERVICE": SERVICE, "TAX": TAX,
        "MAX_PARTY": MAX_PARTY,
    }


def _still(slug, table=None):
    """The view from a table where one has been rendered, else the venue's picture."""
    name = f"img/{slug}-{table}.jpg" if table else None
    if not (name and (STATIC / name).is_file()):
        name = f"img/{slug}.jpg"
    return url_for("nightframe.assets", version=VERSION, filename=name)


def _lowest(venue, night):
    """Cheapest per-person cost of an open table, filled to capacity."""
    each = [cost(t["minimum"], t["capacity"])["each"] for t in _tables(venue, night) if t["status"] == "open"]
    return min(each, default=None)


@bp.get("/")
def discover():
    catalog, nights = _catalog(), _catalog().nights()
    open_nights = [n for n in nights if any(catalog.event(v, n) for v in catalog.venues)][:12]
    weekend = next((n for n in open_nights if n.weekday() in (4, 5)), open_nights[0])
    night = catalog.parse_night(request.args.get("night")) or weekend
    genre, mood, price = (request.args.get(k, "") for k in ("genre", "mood", "price"))
    band = PRICE_BANDS.get(price)
    cards = []
    for venue in catalog.venues:
        event = catalog.event(venue, night)
        if not event or (genre and genre not in event["genres"]) or (mood and mood not in venue["moods"]):
            continue
        each = _lowest(venue, night)
        if band and (each is None or not band[1] <= each < band[2]):
            continue
        cards.append({"venue": venue, "event": event, "each": each})
    return render_template(
        "nightframe/discover.html", cards=cards, nights=open_nights, night=night, genre=genre, mood=mood,
        price=price, genres=catalog.genres, moods=catalog.moods, bands=PRICE_BANDS)


@bp.get("/venues/<slug>")
@bp.get("/venues/<slug>/tables/<table_id>")
def venue(slug, table_id=None):
    found = _venue(slug)
    if table_id and table_id not in found["tables"]:
        abort(404)
    catalog, night = _catalog(), _night_arg(found)
    nights = [(n, catalog.event(found, n)) for n in catalog.nights() if catalog.event(found, n)]
    data = {
        "slug": slug, "name": found["name"], "plan": found["plan"], "light": found["light"],
        "night": night.isoformat(), "table": table_id, "tables": _tables(found, night),
        "nights": {n.isoformat(): {"title": e["title"], "genres": e["genres"], "entry": e["entry"],
                                   "show": e.get("show", "house")} for n, e in nights},
        "rates": {"service": SERVICE, "tax": TAX},
        "stills": {t: _still(slug, t) for t in found["tables"]},
        "urls": {
            "tables": url_for("nightframe.api_tables", slug=slug),
            "share": url_for("nightframe.venue", slug=slug, _external=False),
            "reserve": url_for("nightframe.api_reserve"),
        },
    }
    return render_template(
        "nightframe/venue.html", venue=found, night=night, nights=nights, data=data,
        table=found["tables"].get(table_id), event=catalog.event(found, night),
        party=_int_arg("party", 4, 1, MAX_PARTY))


@bp.get("/match")
def match():
    catalog = _catalog()
    open_nights = [n for n in catalog.nights() if any(catalog.event(v, n) for v in catalog.venues)][:12]
    night = catalog.parse_night(request.args.get("night"))
    asked = night is not None
    genres = [x for x in request.args.getlist("genre") if x in catalog.genres]
    mood = request.args.get("mood") if request.args.get("mood") in catalog.moods else ""
    party, budget = _int_arg("party", 6, 1, MAX_PARTY), _int_arg("budget", 150, 20, 1000)
    results, skipped = matcher.score(catalog, night, party, budget, genres, mood, _tables) if asked else ([], [])
    return render_template(
        "nightframe/match.html", asked=asked, nights=open_nights, night=night or open_nights[0], chosen=genres,
        genres=catalog.genres, moods=catalog.moods, mood=mood, party=party, budget=budget,
        results=results, skipped=skipped, weights=matcher.WEIGHTS)


@bp.get("/compare")
def compare():
    party, columns = _int_arg("party", 6, 1, MAX_PARTY), []
    for value in dict.fromkeys(request.args.getlist("pick")):
        pick = _pick(value)
        if pick and len(columns) < MAX_OPTIONS:
            found, table_id, night = pick
            table = next(t for t in _tables(found, night) if t["id"] == table_id)
            columns.append({
                "pick": value, "venue": found, "night": night, "table": table,
                "event": _catalog().event(found, night), "cost": cost(table["minimum"], party)})
    return render_template("nightframe/compare.html", columns=columns, party=party)


@bp.get("/crew/<token>")
def crew(token):
    plans = _plans()
    if plans is None:
        abort(503)
    try:
        found = plans.crew(token)
    except Refused:
        abort(404)
    return render_template(
        "nightframe/crew.html", crew=found, state=plans.crew_state(found), token=token, MAX_CREW=MAX_CREW)


@bp.get("/reservations/<token>")
def reservation(token):
    plans = _plans()
    found = plans.reservation(token) if plans else None
    if found is None:
        abort(404)
    place = _venue(found["venue"])
    night = _catalog().parse_night(found["night"])
    return render_template(
        "nightframe/reservation.html", r=found, venue=place, table=place["tables"][found["table_id"]],
        night=night, event=night and _catalog().event(place, night),
        cost=cost(found["minimum"], found["party"]), mine=found["guest"] == plans.guest)


@bp.get("/plans")
def my_plans():
    plans = _plans()
    reservations, crews = plans.mine() if plans and plans.guest else ([], [])
    return render_template("nightframe/plans.html", reservations=reservations, crews=crews, venues=_catalog().by_slug)


@bp.get("/owner")
def owner():
    catalog = _catalog()
    place = catalog.by_slug.get(request.args.get("venue", "")) or catalog.venues[0]
    night, plans = _night_arg(place), _plans()
    nights = [n for n in catalog.nights() if catalog.event(place, n)][:8]

    def rows(n):
        if plans:
            return plans.owner_night(place, n)
        return [{**t, "crews": 0, "party": None, "spend": t["usual"] if t["status"] == "taken" else 0,
                 "who": "Sample booking" if t["status"] == "taken" else None} for t in catalog.tables(place, n)]

    week = [{"night": n, "spend": sum(r["spend"] for r in rows(n))} for n in nights]
    floor = rows(night)
    return render_template(
        "nightframe/owner.html", venue=place, venues=catalog.venues, night=night, nights=nights, floor=floor,
        event=catalog.event(place, night), week=week, top=max([w["spend"] for w in week] + [1]),
        booked=sum(r["who"] is not None for r in floor), spend=sum(r["spend"] for r in floor),
        possible=sum(r["minimum"] for r in floor), saving=plans is not None,
        data={"plan": place["plan"], "tables": floor, "light": place["light"], "slug": place["slug"]})


# ---- JSON ----------------------------------------------------------------------------

@bp.get("/api/venues/<slug>/tables")
def api_tables(slug):
    found, night = _venue(slug), _catalog().parse_night(request.args.get("night"))
    if night is None:
        return jsonify(error="Pick a coming night."), 400
    response = jsonify(tables=_tables(found, night))
    response.headers["Cache-Control"] = "private, no-store"
    return response


@bp.post("/api/reservations")
@writes
def api_reserve(plans, body):
    found, table_id, night = _need_pick(body.get("pick"))
    token = plans.reserve(found, night, table_id, _whole(body.get("party"), 1, MAX_PARTY, "Party size"),
                          _words(body.get("name"), "Name", 40))
    return jsonify(url=url_for("nightframe.reservation", token=token)), 201


@bp.post("/api/reservations/<token>/cancel")
@writes
def api_cancel(plans, body, token):
    plans.cancel(token)
    return jsonify(ok=True)


@bp.post("/api/crews")
@writes
def api_start_crew(plans, body):
    picks = body.get("picks") if isinstance(body.get("picks"), list) else []
    token = plans.start_crew(
        _words(body.get("title"), "Plan name", 60), _whole(body.get("size"), 1, MAX_PARTY, "Group size"),
        _words(body.get("name"), "Your name", 40), [p for p in map(_pick, picks[:MAX_OPTIONS]) if p])
    return jsonify(url=url_for("nightframe.crew", token=token)), 201


@bp.get("/api/crews/<token>")
def api_crew(token):
    plans = _plans()
    try:
        state = plans.crew_state(plans.crew(token)) if plans else None
    except Refused as refusal:
        return jsonify(error=str(refusal)), refusal.status
    if state is None:
        return jsonify(error="Saving isn’t set up on this server yet."), 503
    response = jsonify(state)
    response.headers["Cache-Control"] = "private, no-cache"
    response.add_etag()
    return response.make_conditional(request)  # 304 when nothing changed


@bp.post("/api/crews/<token>/<action>")
@writes
def api_crew_change(plans, body, token, action):
    found = plans.crew(token)
    option = _whole(body.get("option"), 1, 999999, "Option") if action in ("vote", "remove", "book") else None
    if action == "join":
        budget = body.get("budget")
        plans.join(found, _words(body.get("name"), "Your name", 40),
                   None if budget in (None, "") else _whole(budget, 0, 5000, "Budget"))
    elif action == "size":
        plans.resize(found, _whole(body.get("size"), 1, MAX_PARTY, "Group size"))
    elif action == "add":
        plans.add_option(found, *_need_pick(body.get("pick")))
    elif action == "vote":
        if body.get("choice") not in ("in", "maybe", "out", None):
            raise Refused("Vote in, maybe or out.")
        plans.vote(found, option, body.get("choice"))
    elif action == "remove":
        plans.remove_option(found, option)
    elif action == "book":
        plans.book_option(found, option)
    else:
        abort(404)
    return jsonify(plans.crew_state(plans.crew(token)))


@bp.post("/api/owner")
@writes
def api_owner(plans, body):
    found = _catalog().by_slug.get(body.get("venue")) if isinstance(body.get("venue"), str) else None
    if found is None:
        raise Refused("That venue doesn’t exist.", 404)
    if body.get("reset"):
        plans.reset_owner(found)
    else:
        minimum = body.get("minimum")
        plans.set_owner_change(
            found, str(body.get("table")),
            None if minimum in (None, "") else _whole(minimum, 0, 20000, "Minimum spend"),
            body.get("closed") is True)
    return jsonify(ok=True)


# ---- everything else -------------------------------------------------------------------

@bp.errorhandler(404)
def not_found(_error):
    if request.path.startswith(f"{bp.url_prefix}/api/"):
        return jsonify(error="Not found."), 404
    return render_template("nightframe/message.html", title="Lights are on, nobody’s here",
                           text="That page doesn’t exist, or the plan behind it has expired."), 404


@bp.errorhandler(503)
def not_ready(_error):
    return render_template("nightframe/message.html", title="Plans are offline",
                           text="Saving isn’t set up on this server yet. You can still explore every venue."), 503


@bp.get("/<path:_anything>")
def unknown(_anything):
    abort(404)


@bp.after_request
def headers(response):
    response.headers["Content-Security-Policy"] = POLICY
    # Plan links are private invitations: don't pass them to other sites.
    response.headers["Referrer-Policy"] = "same-origin"
    if response.mimetype == "text/html":
        response.headers["Cache-Control"] = "private, no-cache"
    return response


# ---- command line ------------------------------------------------------------------------

@bp.cli.command("init-db")
def init_db():
    """Create or upgrade the database. Safe to run again; keeps existing data."""
    path = current_app.config["NIGHTFRAME_DB"]
    before, after = db.initialise(path)
    click.echo(f"Already up to date (version {after})." if before == after
               else f"Database ready (version {before} -> {after}).")
