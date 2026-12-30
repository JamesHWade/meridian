"""Opt-in desktop claims enter the same pending-start queue as agent dispatches.

The game remains the only save writer. A report needs the handle returned at
claim time and cannot run a command, change a task or award a completion.
"""

from __future__ import annotations

import threading
from datetime import UTC, datetime
from uuid import uuid4

if __package__:
    from .t3_projects import checkout
else:
    from t3_projects import checkout


def _blocked(row, source, sources, inventory, game):
    """Mirror catalog() and externalGate() in public/game.mjs at claim time."""
    dependencies = list(row.get("blockedBy") or [])
    if row.get("dependency"):
        dependencies.append(row["dependency"])
    gates = [row.get("requires")]
    for key in dependencies:
        dep = sources.get(key) or game.get("errands", {}).get(key)
        copy = game.get("copies", {}).get(key)
        if not dep and not copy:
            if key.startswith("ado:") and "#" in key:
                gates.append("Work item #" + key.rsplit("#", 1)[1])
            else:
                gates.append(key.removeprefix("gh:"))
            continue
        status = game.get("changes", {}).get(key, {}).get("status")
        if (
            not dep
            and copy.get("source") != "manual"
            and status != "todo"
            and any(item["id"] == key for item in inventory.get("closed", []))
        ):
            continue
        prerequisite = dep or copy
        if status is None:
            status = "done" if prerequisite.get("done") else prerequisite.get("status")
        if status != "done":
            return True
    # A raw blocked status can mean just the prerequisites above. Only
    # an independent source block needs the player's explicit clearance.
    source_lock = source.get("sourceBlocked")
    if source_lock is None:
        source_lock = (
            source.get("status") == "blocked"
            and not source.get("blockedBy")
            and not source.get("requires")
        )
    if source_lock and row.get("source") != "manual":
        gates.append("Source marked blocked")
    gate = " · ".join(filter(None, gates))
    return bool(gate and row.get("clearance") != gate)


def desktop_claim(body, inventory_data, save):
    """Reject stale or already assigned work before adding anything to the inbox."""
    task = body.get("task")
    if not isinstance(task, str) or not task or body.get("version") != save["version"]:
        raise ValueError("Read the current quest board before claiming.")
    game = save["game"] or {}
    sources = {row["id"]: row for row in inventory_data["tasks"]}
    source = sources.get(task) or game.get("errands", {}).get(task)
    if not source:
        source = game.get("copies", {}).get(task, {})
        if source.get("source") != "manual":
            raise ValueError("This quest is no longer in the inventory.")
    edits = game.get("changes", {}).get(task, {})
    row = {**source, **edits}
    if (
        row.get("project") != body.get("project")
        or row.get("status") == "done"
        or edits.get("status") == "blocked"
        or (row.get("source") == "manual" and row.get("status") == "blocked")
        or row.get("done")
        or row.get("archived")
        or row.get("awaiting")
        or row.get("missing")
        or row.get("role") in ("needs-info", "ready-for-human")
        or row.get("kind") in ("secret", "issues", "prs", "beacon")
        or task in game.get("envoys", {})
        or _blocked(row, source, sources, inventory_data, game)
    ):
        raise ValueError("This task is unavailable or already has an agent.")
    return {**body, "title": row.get("title") or "Project errand"}


class DesktopInbox:
    def __init__(self, root, starts):
        self.root = root
        self.starts = starts
        self.lock = threading.Lock()
        self.rows = {}

    def states(self, items):
        with self.lock:
            return {
                key: {"status": row["thread"]["status"]}
                if (row := self.rows.get(key)) and row["project"] == project
                else {"missing": True}
                for project, key in items
            }

    def request(self, body, projects):
        action, project = body.get("action"), body.get("project")
        if action == "status":
            return {
                "id": "desktop",
                "name": "Desktop reports",
                "state": "ready",
                "environment": "desktop",
                "linked": [p["id"] for p in projects if p.get("path")],
                "capabilities": {},
            }
        path = checkout(self.root, projects, project)
        now = datetime.now(UTC).isoformat()
        if action == "claim":
            task, mode = body.get("task"), body.get("mode")
            if not isinstance(task, str) or not task or mode not in ("scout", "build"):
                raise ValueError("Choose a task and mode.")

            key = f"local/desktop/{uuid4()}"

            def begin():
                with self.lock:
                    self.rows[key] = {
                        "project": project,
                        "path": path,
                        "task": task,
                        "thread": {
                            "id": key,
                            "title": "Desktop · " + body["title"][:100],
                            "updatedAt": now,
                            "status": "running",
                            "provider": "Desktop",
                            "resumable": False,
                            "mode": mode,
                        },
                        "messages": [],
                    }
                return {"id": key}

            result = self.starts.run(
                task, mode, project, begin, lambda _: None, backend="desktop"
            )
            if result["id"] != key:
                raise ValueError("This task already has an agent.")
            return result
        with self.lock:
            rows = {
                k: r
                for k, r in self.rows.items()
                if r["project"] == project and r["path"] == path
            }
            threads = [dict(r["thread"]) for r in reversed(rows.values())]
            if action == "list":
                return {"threads": threads}
            key = body.get("thread")
            if not isinstance(key, str) or key not in rows:
                raise ValueError(
                    "No desktop claim here. Check the project or detach the session."
                )
            row = rows[key]
            if action == "show":
                return {
                    "thread": dict(row["thread"]),
                    "messages": list(row["messages"]),
                    "threads": threads,
                }
            if action == "report" and row["thread"]["status"] == "running":
                text = body.get("message")
                if not isinstance(text, str) or not text.strip() or len(text) > 32000:
                    raise ValueError("Send a report of up to 32,000 characters.")
                row["messages"].append({"role": "assistant", "text": text})
                row["thread"].update(status="completed", updatedAt=now)
                return {"received": True}
            raise ValueError("This desktop session cannot accept another message.")
