"""Pages and the two small JSON endpoints."""

from flask import (
    Blueprint, Response, abort, current_app, jsonify, render_template, url_for,
)

bp = Blueprint("site", __name__)


def _content():
    return current_app.extensions["content"]


def _articles():
    return current_app.extensions["articles"]


def _terminal_data():
    """Everything the browser terminal knows. Public content only."""
    content, config = _content(), current_app.config
    return {
        "name": content["site"]["name"],
        "about": content["site"]["about"],
        "tagline": content["site"]["tagline"],
        "skills": content["site"]["skills"],
        "experience": [
            {"org": e["org"], "role": e["role"], "summary": e["summary"]}
            for e in content["journey"]
        ],
        "projects": [
            {
                "slug": p["slug"], "name": p["name"], "status": p["status"],
                "summary": p["summary"],
                "url": url_for("site.project", slug=p["slug"]),
            }
            for p in content["projects"]
        ],
        "articles": [
            {"title": a["title"], "url": url_for("site.article", slug=a["slug"])}
            for a in _articles()
        ],
        "contact": {
            "GitHub": content["site"]["github"],
            "LinkedIn": config["LINKEDIN_URL"],
            "Email": config["CONTACT_EMAIL"],
        },
    }


@bp.get("/")
def home():
    return render_template(
        "home.html", **{k: _content()[k] for k in ("journey", "projects", "lab", "threads")},
        articles=_articles()[:3], terminal=_terminal_data(),
    )


@bp.get("/projects/")
def projects():
    return render_template("projects.html", projects=_content()["projects"])


@bp.get("/projects/<slug>")
def project(slug):
    items = _content()["projects"]
    index = next((i for i, p in enumerate(items) if p["slug"] == slug), None)
    if index is None:
        abort(404)
    return render_template(
        "project.html", project=items[index], following=items[(index + 1) % len(items)]
    )


@bp.get("/journal/")
def journal():
    return render_template("journal.html", articles=_articles())


@bp.get("/journal/<slug>")
def article(slug):
    found = next((a for a in _articles() if a["slug"] == slug), None)
    if found is None:
        abort(404)
    return render_template("article.html", article=found)


@bp.get("/healthz")
def healthz():
    """Used by the home page's "send a request" button and by uptime checks."""
    response = jsonify(status="ok")
    response.headers["Cache-Control"] = "no-store"
    return response


@bp.get("/api/metrics")
def metrics():
    sampler = current_app.extensions["metrics"]
    if sampler is None:
        abort(404)
    reading = sampler.read()
    response = jsonify(reading or {"error": "unavailable"})
    response.status_code = 200 if reading else 503
    response.headers["Cache-Control"] = "no-store"
    return response


@bp.get("/robots.txt")
def robots():
    base = current_app.config["SITE_URL"]
    return Response(
        f"User-agent: *\nDisallow: /api/\nSitemap: {base}/sitemap.xml\n",
        mimetype="text/plain",
    )


@bp.get("/sitemap.xml")
def sitemap():
    paths = [url_for("site.home"), url_for("site.projects"), url_for("site.journal")]
    paths += [url_for("site.project", slug=p["slug"]) for p in _content()["projects"]]
    paths += [url_for("site.article", slug=a["slug"]) for a in _articles()]
    return Response(render_template("sitemap.xml", paths=paths), mimetype="application/xml")
