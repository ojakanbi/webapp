import re
import subprocess
from datetime import date
from pathlib import Path

import pytest
from flask import Flask

import nightframe
from command_center import create_app
from nightframe import db, match, views
from nightframe.catalog import cost

ROOT = Path(__file__).resolve().parent.parent
SITE = {"SHOW_DRAFTS": False, "METRICS_ENABLED": False, "CONTACT_EMAIL": "", "LINKEDIN_URL": ""}


@pytest.fixture
def app(tmp_path):
    views.limiter.seen.clear()
    app = create_app(SITE)
    app.config["NIGHTFRAME_DB"] = str(tmp_path / "private" / "nf.sqlite3")
    nightframe.init_app(app)
    db.initialise(app.config["NIGHTFRAME_DB"])
    return app


@pytest.fixture
def pick(app):
    """An open table for 8 at Parallax."""
    return open_tables(app)[0]


def open_tables(app, slug="parallax", seats=6):
    catalog = app.extensions["nightframe"]
    venue = catalog.by_slug[slug]
    return [f"{slug}.{t['id']}.{n.isoformat()}" for n in catalog.nights() if catalog.event(venue, n)
            for t in catalog.tables(venue, n) if t["status"] == "open" and t["capacity"] >= seats]


def post(client, path, **body):
    return client.post(f"/nightframe/api/{path}", json=body)


def new_crew(client, *picks, size=4):
    r = post(client, "crews", title="Birthday", name="Maya", size=size, picks=list(picks))
    assert r.status_code == 201, r.json
    return r.json["url"].rsplit("/", 1)[1]


# ---- the personal site ----

def test_the_personal_site_is_unchanged_by_nightframe(app):
    alone, together = create_app(SITE).test_client(), app.test_client()
    for path in ("/", "/healthz", "/robots.txt", "/sitemap.xml", "/projects/pi-hole", "/missing"):
        a, b = alone.get(path), together.get(path)
        assert (a.status_code, a.data) == (b.status_code, b.data), path
        assert a.headers.get("Content-Security-Policy") == b.headers.get("Content-Security-Policy"), path
        assert "nf_guest" not in str(b.headers)


def test_the_personal_site_survives_a_broken_nightframe():
    code = ("import nightframe\n"
            "def broken(app): raise RuntimeError('broken')\n"
            "nightframe.init_app = broken\n"
            "from app import app\n"
            "c = app.test_client()\n"
            "assert c.get('/').status_code == 200 and c.get('/nightframe/').status_code == 404")
    import sys
    subprocess.run([sys.executable, "-c", code], cwd=ROOT, check=True, capture_output=True)


def test_nightframe_runs_without_the_personal_site(tmp_path):
    app = Flask("elsewhere")
    app.config["NIGHTFRAME_DB"] = str(tmp_path / "x.sqlite3")
    nightframe.init_app(app)
    assert app.test_client().get("/nightframe/").status_code == 200


# ---- pages ----

def test_every_link_image_and_script_resolves(app):
    client, seen, queue = app.test_client(), set(), ["/nightframe/", "/nightframe/match?night=x&party=4"]
    while queue:
        path = queue.pop()
        if path in seen or len(seen) > 400:
            continue
        seen.add(path)
        response = client.get(path)
        assert response.status_code == 200, path
        if response.mimetype == "text/html":
            html = response.get_data(as_text=True)
            assert not re.search(r"\sstyle=|<style|\son\w+=", html), f"{path}: blocked by our own policy"
            queue += [u.replace("&amp;", "&") for u in re.findall(r'(?:href|src)="(/nightframe[^"#]*)', html)]
        elif path.endswith((".js", ".css")):
            base = path.rsplit("/", 1)[0]
            for ref in re.findall(r'(?:from |import\(|import |url\()"(\.[^"]+)"', response.get_data(as_text=True)):
                target = client.get(f"{base}/{ref}")
                assert target.status_code == 200, f"{path} -> {ref}"
    assert "/nightframe/venues/kiln" in {p.split("?")[0] for p in seen}


def test_pages_say_they_are_a_demo_and_load_nothing_from_elsewhere(app):
    client = app.test_client()
    for path in ("", "venues/parallax", "match", "compare", "plans", "owner", "nope"):
        response = client.get(f"/nightframe/{path}")
        html = response.get_data(as_text=True)
        assert "Nothing here books a real table" in html
        assert "default-src 'self'" in response.headers["Content-Security-Policy"]
        assert not re.search(r'(?:src|href)="https?://', html)
        assert "Set-Cookie" not in response.headers  # looking leaves no trace


def test_without_a_database_you_can_browse_but_not_save(app, tmp_path):
    app.config["NIGHTFRAME_DB"] = str(tmp_path / "none.sqlite3")
    client = app.test_client()
    for path in ("", "venues/parallax", "owner", "plans", "match?party=4&night=" + open_tables(app)[0][-10:]):
        assert client.get(f"/nightframe/{path}").status_code == 200, path
    assert client.get("/nightframe/crew/abc").status_code == 503
    assert post(client, "reservations", pick=open_tables(app)[0], party=2, name="A").status_code == 503
    assert not (tmp_path / "none.sqlite3").exists()


# ---- database ----

def test_init_db_is_repeatable_private_and_keeps_data(app, pick):
    client, run = app.test_client(), app.test_cli_runner()
    url = post(client, "reservations", pick=pick, party=2, name="Ada").json["url"]
    result = run.invoke(args=["nightframe", "init-db"])
    assert result.exit_code == 0 and "up to date" in result.output
    assert client.get(url).status_code == 200
    path = Path(app.config["NIGHTFRAME_DB"])
    assert path.stat().st_mode & 0o077 == 0 and path.parent.stat().st_mode & 0o077 == 0


def test_database_files_are_ignored_by_git():
    names = ["instance/nightframe.sqlite3", "instance/nightframe.sqlite3-wal", "other.sqlite3"]
    out = subprocess.run(["git", "check-ignore", *names], cwd=ROOT, capture_output=True, text=True).stdout
    assert out.split() == names
    assert ".sqlite3" not in subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True).stdout


# ---- reservations ----

def test_a_table_is_reserved_once(app, pick):
    first, second = app.test_client(), app.test_client()
    url = post(first, "reservations", pick=pick, party=2, name="Ada").json["url"]
    assert post(second, "reservations", pick=pick, party=2, name="Bo").status_code == 409
    assert "Only the person" in post(second, url.split("/nightframe/")[1] + "/cancel").json["error"]
    assert post(first, url.split("/nightframe/")[1] + "/cancel").status_code == 200
    assert post(second, "reservations", pick=pick, party=2, name="Bo").status_code == 201


def test_the_database_itself_refuses_a_double_booking(app, pick, monkeypatch):
    # Two workers that both saw the table open
    from nightframe.plans import Plans
    monkeypatch.setattr(Plans, "held", lambda *a: set())
    assert post(app.test_client(), "reservations", pick=pick, party=2, name="Ada").status_code == 201
    late = post(app.test_client(), "reservations", pick=pick, party=2, name="Bo")
    assert late.status_code == 409 and "just took" in late.json["error"]


@pytest.mark.parametrize("change", [
    {"party": 99}, {"party": 0}, {"party": "2; DROP"}, {"party": True}, {"name": "  "}, {"name": "x" * 41},
    {"name": None}, {"pick": "parallax.ZZ.2030-01-01"}, {"pick": "parallax"}, {"pick": None}, {"pick": ["a"]}])
def test_bad_reservations_are_refused(app, pick, change):
    r = post(app.test_client(), "reservations", **{"pick": pick, "party": 2, "name": "Ada", **change})
    assert r.status_code in (400, 404) and r.json["error"]


def test_holds_are_limited_and_expire(app, monkeypatch):
    client, picks = app.test_client(), open_tables(app)
    codes = [post(client, "reservations", pick=p, party=2, name="Ada").status_code for p in picks[:5]]
    assert codes == [201] * 4 + [409]
    later = nightframe.plans.now() + 3 * 86400
    monkeypatch.setattr("nightframe.plans.now", lambda: later)
    assert post(client, "reservations", pick=picks[4], party=2, name="Ada").status_code == 201


def test_writes_need_json_and_are_rate_limited(app, pick):
    client = app.test_client()
    form = client.post("/nightframe/api/reservations", data={"pick": pick, "party": 2, "name": "Eve"})
    assert form.status_code == 415
    codes = {post(client, "owner", venue="nope").status_code for _ in range(70)}
    assert codes == {404, 429}


# ---- crews ----

def test_a_crew_votes_and_the_host_reserves(app):
    host, friend, stranger = (app.test_client() for _ in range(3))
    a, b = open_tables(app)[:2]
    crew = new_crew(host, a, b)
    options = [o["id"] for o in host.get(f"/nightframe/api/crews/{crew}").json["options"]]
    assert post(stranger, f"crews/{crew}/vote", option=options[0], choice="in").status_code == 403
    post(friend, f"crews/{crew}/join", name="<b>Jo</b>", budget=90)
    post(friend, f"crews/{crew}/vote", option=options[1], choice="in")
    post(friend, f"crews/{crew}/vote", option=options[1], choice="maybe")  # changed their mind
    state = post(host, f"crews/{crew}/vote", option=options[1], choice="in").json
    assert state["leader"] == options[1]
    assert state["options"][1]["votes"] == {"in": ["Maya"], "maybe": ["<b>Jo</b>"], "out": []}
    # Budgets are used in a total and never shown to the others
    assert state["budgets"] == 1 and state["me"] == {"name": "Maya", "budget": None}
    assert all(set(m) == {"name", "voted"} for m in state["members"])
    page = host.get(f"/nightframe/crew/{crew}").text
    assert "<b>Jo" not in page
    assert post(friend, f"crews/{crew}/book", option=options[1]).status_code == 403
    assert post(host, f"crews/{crew}/book", option=options[1]).json["booked"]
    assert post(host, f"crews/{crew}/book", option=options[0]).status_code == 409


def test_an_option_from_another_crew_cannot_be_touched(app, pick):
    one, two = app.test_client(), app.test_client()
    theirs = one.get(f"/nightframe/api/crews/{new_crew(one, pick)}").json["options"][0]["id"]
    mine = new_crew(two, pick)
    for action in ("vote", "remove", "book"):
        assert post(two, f"crews/{mine}/{action}", option=theirs, choice="in").status_code == 404


def test_crew_polling_is_cheap(app, pick):
    client = app.test_client()
    url = f"/nightframe/api/crews/{new_crew(client, pick)}"
    tag = client.get(url).headers["ETag"]
    assert client.get(url, headers={"If-None-Match": tag}).status_code == 304


# ---- owner demo ----

def test_owner_changes_stay_with_their_author(app, pick):
    owner, guest = app.test_client(), app.test_client()
    slug, table, night = pick.split(".")

    def price(client):
        rows = client.get(f"/nightframe/api/venues/{slug}/tables?night={night}").json["tables"]
        return next(t["minimum"] for t in rows if t["id"] == table)

    usual = price(guest)
    assert post(owner, "owner", venue=slug, table=table, minimum=5, closed=False).status_code == 200
    assert price(owner) == 5 and price(guest) == usual
    # A crew shares one set of prices, whoever is looking
    state = owner.get(f"/nightframe/api/crews/{new_crew(owner, pick)}").json
    assert state["options"][0]["cost"]["each"] == cost(usual, 4)["each"]
    post(owner, "owner", venue=slug, reset=True)
    assert price(owner) == usual


def test_owner_view_hides_other_guests_names(app, pick):
    slug, table, night = pick.split(".")
    post(app.test_client(), "reservations", pick=pick, party=2, name="Secretname")
    html = app.test_client().get(f"/nightframe/owner?venue={slug}&night={night}").text
    assert "Prototype guest" in html and "Secretname" not in html


# ---- match ----

def test_match_points_add_up_and_follow_the_rules(app):
    catalog = app.extensions["nightframe"]
    night = next(n for n in catalog.nights() if n.weekday() == 5)
    results, skipped = match.score(catalog, night, 6, 150, ["House"], "", catalog.tables)
    assert len(results) + len(skipped) == len(catalog.venues)
    assert [r["total"] for r in results] == sorted((r["total"] for r in results), reverse=True)
    for r in results:
        assert r["total"] == sum(points for _, points, _, _ in r["reasons"]) <= 100
        assert r["table"]["capacity"] >= 6 and r["table"]["status"] == "open"
        music = r["reasons"][0][1]
        assert (music > 0) == ("House" in r["event"]["genres"])


def test_costs_cover_the_bill():
    for minimum in (0, 1, 999, 3000):
        for party in (1, 3, 7):
            c = cost(minimum, party)
            assert c["each"] * party >= c["total"] >= minimum


def test_demo_nights_are_in_the_future(app):
    assert min(app.extensions["nightframe"].nights()) >= date.fromordinal(date.today().toordinal() - 1)
