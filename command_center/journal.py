"""Journal articles: Markdown files in content/journal with a short header.

    ---
    title: My article
    date: 2026-01-31
    summary: One sentence for the index.
    tags: linux, systemd
    draft: true
    ---
    Body in Markdown.
"""

import re
from datetime import date

import markdown
from markupsafe import Markup

HEADER = re.compile(r"\A---\s*\n(.*?)\n---\s*\n(.*)\Z", re.DOTALL)
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


def _parse(path):
    match = HEADER.match(path.read_text(encoding="utf-8"))
    if not match:
        raise ValueError(f"{path.name}: must start with a --- header")
    meta = {}
    for line in match.group(1).splitlines():
        if line.strip():
            key, _, value = line.partition(":")
            meta[key.strip().lower()] = value.strip()
    for field in ("title", "date", "summary"):
        if not meta.get(field):
            raise ValueError(f"{path.name}: header is missing '{field}'")
    if not SLUG.fullmatch(path.stem):
        raise ValueError(f"{path.name}: use lowercase letters, numbers and hyphens")

    body = match.group(2)
    return {
        "slug": path.stem,
        "title": meta["title"],
        "date": date.fromisoformat(meta["date"]),
        "summary": meta["summary"],
        "tags": [t.strip() for t in meta.get("tags", "").split(",") if t.strip()],
        "draft": meta.get("draft", "").lower() == "true",
        "minutes": max(1, round(len(body.split()) / 220)),
        # Articles are written by the site owner, so their HTML is trusted.
        "html": Markup(
            markdown.markdown(body, extensions=["fenced_code", "tables", "toc"])
        ),
    }


def load_articles(directory, include_drafts=False):
    if not directory.is_dir():
        return []
    articles = [_parse(path) for path in directory.glob("*.md")]
    if not include_drafts:
        articles = [a for a in articles if not a["draft"]]
    return sorted(articles, key=lambda a: a["date"], reverse=True)
