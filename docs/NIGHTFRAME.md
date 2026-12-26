# Nightframe

A prototype for choosing a night out by seeing it first: walk into a venue in 3D, sit at a table, compare it with others, let the group vote, and hold a simulated reservation. It lives at `/nightframe` in the same Flask process as the personal site.

Every venue, event, price and sample booking is fictional, and the site says so on every page. There are no payments and no real reservations.

## How it fits into the app

```
app.py                      registers Nightframe after the personal site
instance/nightframe.sqlite3 the database: not public, not in Git
nightframe/
  __init__.py               init_app(): settings, venues, blueprint
  views.py                  pages, JSON endpoints, the init-db command
  catalog.py                venues, nights, prices, sample availability
  match.py                  the scoring rules
  plans.py                  reservations, crews, votes, owner demo
  db.py                     connection and migrations
  data/venues.toml          the venues
  templates/nightframe/     pages
  static/js/room/           the 3D room, lights, crowd and sound
  static/vendor/three.js    Three.js, only the parts used
  studio/                   offline tools for the pictures
tests/test_nightframe.py
```

**It can't take the personal site down.** Nightframe has its own templates, files, cookie, security policy and error pages, and imports nothing from `command_center`. If it fails to start, `app.py` logs the error and the personal site carries on. A test covers this.

**The visitor's device draws the 3D.** The Pi sends about 1 MB of files, once per visitor. The browser lowers the resolution, then the floor reflection, if frames are slow. Without a usable graphics chip, visitors get the floor plan and a picture from each seat, and can still book, compare and vote.

**One set of measurements.** The floor plan, the 3D tables and the "9 m from the DJ" figures come from the coordinates in `venues.toml`.

**Prices and availability.** Sample bookings are worked out from the venue, table and date, so they look the same to everyone and need no storage. Reservations made in the prototype are added on top.

**No accounts.** Saving something for the first time sets a random cookie, and the database stores only its hash. A plan's link is its key: anyone with it can join. The page shows how many budgets a table fits, not who entered which. In a very small group that can still be worked out.

**No double booking.** A unique index on venue, table and night means the database refuses the second request, even when two workers receive them together.

**Match is arithmetic.** Music 35 points, budget 30, atmosphere 25, table size 10. Tables that are too small are left out. The page lists every point. No AI is involved, and the page doesn't claim any.

**The owner demo is a sandbox.** Changes to prices or tables are visible only to the browser that made them, and never affect a shared plan.

## Deploy to the Pi

No change to Gunicorn, systemd or Cloudflare is needed, and there are no new Python packages.

```bash
cd <repo folder on the Pi>
git rev-parse --short HEAD                     # note this, in case you need to go back
git pull
<venv>/bin/pip install -r requirements.txt     # nothing new; confirms the environment
sudo -u <service user> <venv>/bin/flask --app app nightframe init-db
<venv>/bin/python -c "import app"              # must print nothing
sudo systemctl restart <service>
curl -s http://127.0.0.1:8080/healthz          # {"status":"ok"}
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/nightframe/   # 200
```

`systemctl cat <service>` shows the service's `User=` and its path to the environment.

- **Run `init-db` as the service's user.** The database is private to whoever creates it. That user needs write access to the repo folder the first time, to create `instance/`.
- **Running `init-db` again is safe.** It keeps existing data and only applies new migrations. Run it after every pull.
- **If you skip it**, browsing works and saving answers "Saving isn't set up on this server yet."
- **If the unit has `ProtectSystem=` or `ReadOnlyPaths=`**, the service may not be able to write to `instance/`. Set `NIGHTFRAME_DB` in `.env` to a path it can write to.

**To go back:** `git switch --detach <the commit you noted>` and restart. The database file is left alone.

**To start again with an empty database:** stop the service, delete the three `instance/nightframe.sqlite3*` files, run `init-db`, start the service.

## Limits to know about

- Reservations clear after 2 days, plans after 30 days without activity. This happens during later writes, so there is no scheduled job.
- A guest can hold 4 reservations. A crew has up to 20 people and 6 tables.
- Writes are limited to 60 per 5 minutes per address, counted separately in each Gunicorn worker. That stops accidents and simple scripts, not a determined attacker. Add a Cloudflare rate-limiting rule before sharing the link widely.
- Crew pages ask for changes every 5 seconds while visible. Unchanged answers are 304s.
- SQLite suits a demo on one machine. Many simultaneous writers would be the reason to change it.

## Expanding it

**Add a venue.** Copy a `[[venue]]` block in `venues.toml`, add `static/img/<slug>.jpg`, and restart. A mistake in the file disables Nightframe and is written to the log, so check with `python -c "import app"` first.

**Add a second 3D room.** `room.js` handles the camera, picking, quality and crowd; `shell.js` builds Parallax's walls, bar and booth, and `PLACES` lists where visitors can stand. Move the Parallax-specific parts behind a venue name, write a second shell, and set `room = true`. Expect the modelling to be most of the work.

**Change the database.** Append to `MIGRATIONS` in `db.py`. Never edit an entry that has been deployed.

**Before real venues use it**, these need building, in roughly this order:

1. Accounts for venue staff, with permissions per venue. The owner page has none, because it only edits a private sandbox.
2. Venues, events and floor plans in the database, with an editor.
3. Real availability from the venue or its booking system, and a confirmation step on their side.
4. Payments or deposits through a provider, with terms, refunds and age checks.
5. Hosting that doesn't depend on a home connection.

**Move it to its own site.** The folder has no dependency on the rest of the repo: call `nightframe.init_app(app)` from any Flask application. A test does this.
