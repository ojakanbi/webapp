import re

import pytest

from command_center import create_app
from command_center.metrics import MetricsSampler

BASE = {"SHOW_DRAFTS": False, "METRICS_ENABLED": False, "CONTACT_EMAIL": "", "LINKEDIN_URL": ""}


def client(**overrides):
    return create_app({**BASE, **overrides}).test_client()


def test_gunicorn_entry_point():
    from app import app
    assert app.test_client().get("/").status_code == 200


def test_every_internal_link_and_asset_resolves():
    c, seen, queue = client(SHOW_DRAFTS=True), set(), ["/"]
    while queue:
        path = queue.pop()
        if path in seen:
            continue
        seen.add(path)
        response = c.get(path)
        assert response.status_code == 200, path
        if response.mimetype == "text/html":
            html = response.get_data(as_text=True)
            links = re.findall(r'(?:href|src|data-url)="(/[^"#]*)', html)
            queue += [link for link in links if link != "/api/metrics"]
            ids = set(re.findall(r'\bid="([^"]+)"', html))
            for fragment in re.findall(r'href="#([^"]+)"', html):
                assert fragment in ids, f"{path} links to missing #{fragment}"
    assert "/projects/pi-hole" in seen
    assert any(p.startswith("/journal/what") for p in seen)


def test_drafts_are_private_by_default():
    c = client()
    assert "Draft" not in c.get("/journal/").get_data(as_text=True)
    assert c.get("/journal/what-happens-when-you-load-this-page").status_code == 404


def test_metrics_are_off_by_default():
    c = client()
    assert c.get("/api/metrics").status_code == 404
    assert 'id="metrics"' not in c.get("/").get_data(as_text=True)


def test_metrics_expose_only_four_numbers(monkeypatch):
    reading = {"cpu_percent": 4, "memory_percent": 30, "disk_percent": 12, "uptime_hours": 50}
    monkeypatch.setattr(MetricsSampler, "_sample", lambda self: dict(reading))
    response = client(METRICS_ENABLED=True).get("/api/metrics")
    assert response.get_json() == reading
    assert response.headers["Cache-Control"] == "no-store"


def test_metrics_say_so_when_unavailable(monkeypatch):
    monkeypatch.setattr(MetricsSampler, "_sample", lambda self: None)
    assert client(METRICS_ENABLED=True).get("/api/metrics").status_code == 503


def test_contact_placeholders_and_values():
    assert client().get("/").get_data(as_text=True).count("Not added yet") == 2
    html = client(CONTACT_EMAIL="hello@example.com").get("/").get_data(as_text=True)
    assert "mailto:hello@example.com" in html


def test_security_headers_and_no_private_addresses():
    response = client().get("/")
    assert "default-src 'self'" in response.headers["Content-Security-Policy"]
    html = response.get_data(as_text=True)
    assert not re.search(r"\b(127\.0|10\.\d|192\.168|172\.(1[6-9]|2\d|3[01]))\.", html)


def test_assets_are_cached_only_at_the_current_version():
    c = client()
    current = re.search(r"/assets/\w+/css/base\.css", c.get("/").get_data(as_text=True))[0]
    assert "immutable" in c.get(current).headers["Cache-Control"]
    assert c.get("/assets/old/css/base.css").headers["Cache-Control"] == "no-store"
    assert c.get("/assets/old/../../app.py").status_code == 404


def test_unknown_page():
    response = client().get("/nope")
    assert response.status_code == 404
    assert "No trace leads here" in response.get_data(as_text=True)
