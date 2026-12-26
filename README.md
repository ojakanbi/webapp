# OJ Command Center

The source for [ojakanbi.com](https://ojakanbi.com): a Flask site served from a Raspberry Pi 5.

## Run it locally

```bash
python3 -m venv venv
venv/bin/pip install -r requirements-dev.txt
venv/bin/python app.py          # http://127.0.0.1:8080
venv/bin/python -m pytest       # tests
```

Python 3.11 or newer is required. Content and templates are read at startup, so restart after a change.

## Deploy to the Pi

`app:app` and `127.0.0.1:8080` haven't changed, so the systemd unit and Cloudflare Tunnel need no edits. There are new dependencies, though: **install them before restarting**, or Gunicorn won't start.

```bash
cd <repo folder on the Pi>
git rev-parse --short HEAD                  # note this, in case you need to go back
git pull
<venv>/bin/pip install -r requirements.txt  # the environment the service uses
<venv>/bin/python -c "import app"           # must print nothing
sudo systemctl restart <service>
curl -s http://127.0.0.1:8080/healthz       # {"status":"ok"}
```

To go back: `git switch --detach <the commit you noted>` and restart the service.

## Change the content

| To change | Edit |
| --- | --- |
| Name, introduction, skills | `content/site.toml` |
| Career timeline | `content/journey.toml` |
| Projects and their diagrams | `content/projects.toml` |
| Home-lab diagram | `content/lab.toml` |
| Articles | a Markdown file in `content/journal/` |

Each file explains its own fields at the top. A mistake, such as a missing title, stops the app at startup with a message naming the file, so check with `python -c "import app"` before restarting.

**Publish an article.** Copy the header from the existing one. While it says `draft: true`, it only appears when `SHOW_DRAFTS=1`. Remove that line to publish.

## Settings

Copy `.env.example` to `.env`. Every setting is optional.

| Setting | Effect |
| --- | --- |
| `CONTACT_EMAIL`, `LINKEDIN_URL` | Replace "Not added yet" in the contact section. These become public |
| `METRICS_ENABLED=1` | Shows processor, memory, disk and uptime in the lab section |
| `SHOW_DRAFTS=1` | Shows draft articles, for local writing |
| `SITE_URL` | Address used in link previews and the sitemap |

Metrics come from Linux's `/proc`, so they are unavailable on a Mac.

## Good to know

- The security policy only allows files from this site. To use Cloudflare Web Analytics or another outside script, add its host in `command_center/__init__.py`.
- The link-preview image is `command_center/static/img/preview.png`, 1200 × 630.

How it works, and why: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Nightframe

A separate prototype at `/nightframe`, in the [nightframe](nightframe) folder. It needs its database created once, and after each update:

```bash
venv/bin/flask --app app nightframe init-db
```

Architecture, Pi deployment and next steps: [docs/NIGHTFRAME.md](docs/NIGHTFRAME.md).
