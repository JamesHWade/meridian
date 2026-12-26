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
