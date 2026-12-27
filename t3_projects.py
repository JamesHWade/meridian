"""Associate a Meridian checkout with an exact, active T3 Code workspace."""

from __future__ import annotations

import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path

if __package__:
    from .t3_cli import T3Error
else:
    from t3_cli import T3Error


def _project_paths(root: Path, projects: list[dict]) -> dict[str, Path]:
    """Only the scanner chooses paths. Ignore ambiguous or malformed entries."""
    base = root.expanduser().resolve()
    entries = [
        (p.get("id"), p.get("path"), p.get("group"))
        for p in projects
        if isinstance(p.get("id"), str) and isinstance(p.get("path"), str)
    ]
    keys = Counter(key for key, _, _ in entries)
    paths = Counter(path for _, path, _ in entries)
    result = {}
    for key, relative, group in entries:
        if keys[key] != 1 or paths[relative] != 1 or not key.strip():
            continue
        parts = relative.split("/")
        if len(parts) != 1 and not (len(parts) == 2 and parts[0] == group):
            continue
        if any(
            part in ("", ".", "..") or any(c in part for c in "\x00\\:")
            for part in parts
        ):
            continue
        result[key] = base / relative
    return result


def _available(path: Path) -> bool:
    # Inventory may have gone stale since the last scan.
    marker = path / ".git"
    return (
        not path.parent.is_symlink()
        and not path.parent.is_junction()
        and not path.is_symlink()
        and not path.is_junction()
        and path.is_dir()
        and not marker.is_symlink()
        and not marker.is_junction()
        and (marker.is_dir() or marker.is_file())
    )


def checkout(root: Path, projects: list[dict], key: str) -> Path:
    if isinstance(key, str):
        path = _project_paths(root, projects).get(key)
        if path and _available(path):
            return path
    raise ValueError("Choose a local Git checkout. Rescan projects if it moved.")


def linked_projects(
    home: Path, root: Path, projects: list[dict]
) -> dict[str, tuple[str, bool]]:
    # T3's CLI accepts paths *inside* other workspaces, including linked trees.
    # Use its project IDs instead. Read no thread data or model configuration.
    database = home / "userdata" / "statev2.sqlite"
    try:
        with closing(
            sqlite3.connect(database.as_uri() + "?mode=ro", uri=True, timeout=0.25)
        ) as db:
            db.execute("PRAGMA query_only = ON")
            rows = db.execute(
                """SELECT project_id, workspace_root, default_model_selection_json IS NOT NULL
                   FROM projection_projects
                   WHERE deleted_at IS NULL AND archived_at IS NULL"""
            ).fetchall()
    except (ValueError, sqlite3.Error) as exc:
        raise T3Error("T3 project metadata is unavailable.") from exc

    ids = Counter(key for key, _, _ in rows)
    paths = Counter(path for _, path, _ in rows)
    exact = {
        path: (key, bool(has_default))
        for key, path, has_default in rows
        if isinstance(key, str) and key and ids[key] == 1 and paths[path] == 1
    }
    return {
        key: exact[str(path)]
        for key, path in _project_paths(root, projects).items()
        if str(path) in exact and _available(path)
    }


def default_provider(home: Path, project_id: str) -> str:
    """The provider T3 uses for this project when the player names none."""
    database = home / "userdata" / "statev2.sqlite"
    try:
        with closing(
            sqlite3.connect(database.as_uri() + "?mode=ro", uri=True, timeout=0.25)
        ) as db:
            db.execute("PRAGMA query_only = ON")
            row = db.execute(
                """SELECT json_extract(default_model_selection_json, '$.instanceId')
                   FROM projection_projects WHERE project_id = ?""",
                (project_id,),
            ).fetchone()
    except (ValueError, sqlite3.Error):
        return ""
    return row[0] if row and isinstance(row[0], str) else ""
