"""Manage local CLI turns. Only routing metadata survives a server restart."""

from __future__ import annotations

import json
import os
import signal
import subprocess
import tempfile
import threading
import time
from collections import deque
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

if __package__:
    from .agent_commands import Command
    from .t3_cli import fingerprint
    from .t3_projects import checkout
else:
    from agent_commands import Command
    from t3_cli import fingerprint
    from t3_projects import checkout


def now() -> str:
    return datetime.now(UTC).isoformat()


def stop(process):
    if process.poll() is None:
        try:
            if os.name == "posix":
                os.killpg(process.pid, signal.SIGKILL)
            else:
                process.kill()
        except ProcessLookupError:
            pass


class LocalAgents:
    def __init__(self, root, data, starts, commands: dict[str, Command]):
        self.root, self.starts, self.commands = root, starts, commands
        self.index = Path(data) / "agent-sessions.json"
        self.lock = threading.RLock()
        self.running = {}
        self.messages = {}
        self.rows = {}
        if self.index.exists():
            try:
                self.rows = json.loads(self.index.read_text(encoding="utf-8"))
                for row in self.rows.values():
                    if row["status"] == "running":
                        row.update(
                            status="failed",
                            error="Server restarted. Check the agent before retrying.",
                        )
            except (OSError, ValueError, AttributeError, TypeError, KeyError):
                self.rows = {}
                self.index = None  # Never overwrite an unreadable registry.

    def save(self):
        if not self.index:
            raise ValueError(
                "Could not read the local agent index. Check the data folder."
            )
        with tempfile.NamedTemporaryFile(
            dir=self.index.parent, delete=False, mode="w"
        ) as f:
            json.dump(self.rows, f)
        os.replace(f.name, self.index)

    def public(self, row):
        command = self.commands[row["backend"]]
        return {
            "id": row["id"],
            "title": self.messages.get(row["id"], [{}])[0].get("text", "")[:72]
            or command.name,
            "provider": command.name,
            "status": row["status"],
            "updatedAt": row["updatedAt"],
            "model": row["model"],
            "mode": row["mode"],
            "resumable": bool(row["native"]),
        }

    def states(self, items, projects):
        result = {}
        with self.lock:
            for project, key in items:
                row = self.rows.get(key)
                if not row or row["project"] != project:
                    result[key] = {"missing": True}
                    continue
                try:
                    path = checkout(self.root, projects, project)
                except ValueError:
                    continue
                if str(path) == row["path"]:
                    result[key] = {
                        "status": row["status"],
                        "updatedAt": row["updatedAt"],
                    }
        return result

    def request(self, backend, body, projects):
        command = self.commands[backend]
        action, project = body.get("action"), body.get("project")
        if action == "status":
            linked = [p["id"] for p in projects if p.get("path")]
            return {
                **command.describe(backend),
                "environment": "local/" + backend,
                "linked": linked,
                "defaults": linked,
                "models": {},
            }
        path = checkout(self.root, projects, project)
        key = body.get("thread")
        message = body.get("message")
        if action in ("start", "dispatch", "send"):
            if (
                not isinstance(message, str)
                or not message.strip()
                or "\0" in message
                or len(message) > 32000
            ):
                raise ValueError("Enter a message of up to 32,000 characters.")
            if (
                body.get("worktree")
                or body.get("skills")
                or body.get("provider")
                or body.get("effort")
            ):
                raise ValueError(
                    "This agent uses the current checkout and its own settings."
                )
        if action in ("start", "check"):
            mode, model = body.get("mode") or "build", body.get("model", "")
            if mode not in ("build", "scout", "review") or not isinstance(model, str):
                raise ValueError("Invalid agent options.")
            brief = fingerprint(message)

            def find(since):
                with self.lock:
                    return next(
                        (
                            r["id"]
                            for r in reversed(self.rows.values())
                            if r["backend"] == backend
                            and r["path"] == str(path)
                            and r["project"] == project
                            and r["brief"] == brief
                            and r["began"] >= since
                        ),
                        None,
                    )

            if action == "check":
                return self.starts.check(body.get("task"), body.get("since"), find)

            def begin():
                row = {
                    "id": f"local/{backend}/{uuid4()}",
                    "backend": backend,
                    "project": project,
                    "path": str(path),
                    "mode": mode,
                    "model": model,
                    "native": "",
                    "began": time.time(),
                    "brief": brief,
                }
                with self.lock:
                    return self.launch(command, row, message)

            return self.starts.run(
                body.get("task"),
                mode,
                project,
                begin,
                find,
                body.get("again") is True,
                backend=backend,
            )
        with self.lock:
            scoped = {
                k: r
                for k, r in self.rows.items()
                if r["backend"] == backend
                and r["project"] == project
                and r["path"] == str(path)
            }
            threads = sorted(
                map(self.public, scoped.values()),
                key=lambda t: t["updatedAt"],
                reverse=True,
            )
            if action == "list":
                return {"threads": threads}
            if not key and action == "open":
                args = command.open_app("")
            else:
                if not isinstance(key, str) or key not in scoped:
                    raise ValueError("Choose a session in this checkout.")
                row = scoped[key]
                if action == "show":
                    return {
                        "thread": self.public(row),
                        "threads": threads,
                        "messages": list(self.messages.get(key, [])),
                        "error": row["error"]
                        or (
                            ""
                            if key in self.messages
                            else "Previous messages are held by the agent."
                        ),
                    }
                if action == "cancel" and key in self.running:
                    row["error"] = (
                        "Stopped by you. Review partial changes before continuing."
                    )
                    stop(self.running[key])
                    return {"stopping": True}
                if key in self.running:
                    raise ValueError("Wait for this turn to finish first.")
                if not row["native"]:
                    raise ValueError("This session cannot resume. Start a new one.")
                if action in ("send", "dispatch"):
                    if (
                        action == "dispatch"
                        and body.get("mode", "build") != row["mode"]
                    ):
                        raise ValueError("Choose a new session for a different mode.")
                    return self.launch(command, row, message)
                if action != "open":
                    raise ValueError("Unknown session action.")
                args = command.open_app(row["native"])
        # Handoffs never receive a draft, only the verified directory or session.
        try:
            subprocess.run(
                args,
                cwd=path,
                check=True,
                timeout=20,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except (OSError, subprocess.SubprocessError):
            raise ValueError(
                "Could not open the desktop app. Check its installation and sign-in."
            ) from None
        return {"opened": True}

    def launch(self, command, row, message):
        key = row["id"]
        args, payload = command.turn(message, row["mode"], row["model"], row["native"])
        if len(self.running) >= 8 or any(
            self.rows[k]["path"] == row["path"] for k in self.running
        ):
            raise ValueError(
                "Local agents are busy. Run one session per checkout at a time."
            )
        updated = {**row, "status": "running", "updatedAt": now(), "error": ""}
        prior = self.rows.get(key)
        self.rows[key] = updated
        try:
            self.save()
            process = subprocess.Popen(
                args,
                cwd=row["path"],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
        except (OSError, ValueError):
            self.rows.pop(key)
            if prior:
                self.rows[key] = prior
            self.save()
            raise ValueError(
                "Could not start this agent. Check the executable and data folder."
            ) from None
        self.running[key] = process
        self.messages.setdefault(key, deque(maxlen=20)).append(
            {"role": "user", "text": message}
        )
        threading.Thread(
            target=self.consume, args=(command, updated, process, payload), daemon=True
        ).start()
        return {"id": key, "delivery": "sent" if prior else "started"}

    def consume(self, command, row, process, payload):
        key = row["id"]

        def write():
            try:
                with process.stdin:
                    process.stdin.write(payload)
            except OSError:
                pass

        def expire():
            with self.lock:
                if self.running.get(key) is process:
                    row["error"] = "The local agent reached its one-hour limit."
                    stop(process)

        timer = threading.Timer(3600, expire)
        timer.start()
        threading.Thread(target=write, daemon=True).start()
        success = False
        try:
            failed = done = False
            with process.stdout as stream:
                while raw := (
                    stream.read(1_048_577)
                    if command.protocol == "text"
                    else stream.readline(1_048_577)
                ):
                    if len(raw) > 1_048_576:
                        raise ValueError()
                    if command.protocol == "text":
                        native, text, done, error = "", raw.decode(), True, False
                    else:
                        native, text, complete, error = command.event(raw)
                        done |= complete
                    failed |= error
                    with self.lock:
                        if native and not row["native"]:
                            row["native"] = native
                            self.save()
                        if text and not (
                            done
                            and self.messages[key][-1]
                            == {"role": "assistant", "text": text}
                        ):
                            self.messages[key].append(
                                {"role": "assistant", "text": text[:64000]}
                            )
                            row["updatedAt"] = now()
            success = process.wait() == 0 and done and not failed
        except (
            OSError,
            ValueError,
            KeyError,
            TypeError,
            AttributeError,
            RecursionError,
        ):
            stop(process)
            process.wait()
        finally:
            timer.cancel()
            with self.lock:
                self.running.pop(key)
                if not success and not row["error"]:
                    row["error"] = (
                        "Agent stopped without a successful result. Check its login, permissions and version."
                    )
                row.update(
                    status="failed" if row["error"] else "completed", updatedAt=now()
                )
                self.save()
