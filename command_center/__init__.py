"""OJ Command Center: application factory."""

from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, render_template

from .assets import register_assets
from .config import Config
from .content import load_content
from .journal import load_articles
from .metrics import MetricsSampler
from .routes import bp

ROOT = Path(__file__).resolve().parent.parent

# Everything the site loads comes from its own origin, so the policy can be strict.
# If you turn on Cloudflare Web Analytics, add its host to script-src and connect-src.
SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; img-src 'self' data:; object-src 'none'; "
        "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), geolocation=(), microphone=()",
}


def create_app(overrides=None):
    # Existing environment variables win, so systemd settings override .env.
    load_dotenv(ROOT / ".env")

    app = Flask(__name__, static_folder=None)
    app.config.from_mapping(Config.from_env())
    app.config.update(overrides or {})

    # Content is read once at startup. A typo in a content file therefore stops
    # the app from starting, instead of breaking a page for a visitor later.
    content_dir = Path(app.config.get("CONTENT_DIR", ROOT / "content"))
    app.extensions["content"] = load_content(content_dir)
    app.extensions["articles"] = load_articles(
        content_dir / "journal", include_drafts=app.config["SHOW_DRAFTS"]
    )
    app.extensions["metrics"] = (
        MetricsSampler() if app.config["METRICS_ENABLED"] else None
    )

    register_assets(app)
    app.register_blueprint(bp)

    @app.context_processor
    def shared():
        return {
            "site": app.extensions["content"]["site"],
            "site_url": app.config["SITE_URL"],
            "contact_email": app.config["CONTACT_EMAIL"],
            "linkedin_url": app.config["LINKEDIN_URL"],
            "metrics_enabled": app.config["METRICS_ENABLED"],
        }

    @app.after_request
    def security_headers(response):
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response

    @app.errorhandler(404)
    def not_found(_error):
        return render_template("404.html"), 404

    @app.errorhandler(500)
    def server_error(_error):
        return render_template("500.html"), 500

    return app
