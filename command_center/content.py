"""Loads the TOML files in content/ and checks them at startup."""

import tomllib

PROJECT_STATUSES = {"Running", "In progress", "Planned"}


def _read(path):
    with path.open("rb") as handle:
        return tomllib.load(handle)


def _require(item, fields, where):
    missing = [f for f in fields if not item.get(f)]
    if missing:
        name = item.get("slug") or item.get("org") or item.get("name") or "?"
        raise ValueError(f"{where}: '{name}' is missing {', '.join(missing)}")


def load_content(directory):
    site = _read(directory / "site.toml")
    journey = _read(directory / "journey.toml")["entry"]
    projects = _read(directory / "projects.toml")["project"]
    lab = _read(directory / "lab.toml")

    for entry in journey:
        _require(entry, ["slug", "org", "role", "summary"], "journey.toml")
    for project in projects:
        _require(project, ["slug", "name", "summary", "status"], "projects.toml")
        if project["status"] not in PROJECT_STATUSES:
            raise ValueError(
                f"projects.toml: '{project['slug']}' has status "
                f"'{project['status']}'; use one of {sorted(PROJECT_STATUSES)}"
            )
    slugs = [p["slug"] for p in projects]
    if len(slugs) != len(set(slugs)):
        raise ValueError("projects.toml: two projects share a slug")

    return {
        "site": site,
        "journey": journey,
        "projects": projects,
        "lab": lab,
        "threads": _threads(journey, projects),
    }


def _threads(journey, projects):
    """Skills that link the journey to the projects, in order of appearance."""
    threads = {}
    for kind, items in (("entries", journey), ("projects", projects)):
        for item in items:
            for name in item.get("threads", []):
                threads.setdefault(name, {"entries": [], "projects": []})
                threads[name][kind].append(item)
    return [{"name": name, **found} for name, found in threads.items()]
