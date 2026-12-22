"""Narrow subprocess adapter for the T3 Code 0.1.17 host CLI."""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path


class T3Error(RuntimeError):
    """A T3 failure suitable for showing in the browser."""


def _text(value) -> str:
    return value if isinstance(value, str) else ""


def _id(value: str, name: str) -> str:
    # T3 thread IDs can have a prefix such as mcp: or an encoded parent ID.
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.:%-]{0,127}", _text(value)):
        raise ValueError(f"Invalid T3 {name}.")
    return value


def _thread(raw: dict) -> dict:
    if not isinstance(raw, dict) or not _text(raw.get("threadId")):
        raise T3Error("T3 returned an invalid session.")
    # List and show expose pending input differently.
    pending = raw.get("pendingRequestCount")
    return {
        "id": raw["threadId"],
        "projectId": _text(raw.get("projectId")),
        "title": _text(raw.get("title")),
        "status": _text(raw.get("status")),
        "waiting": raw.get("waitingForInput") is True
        or (type(pending) is int and pending > 0),
        "updatedAt": _text(raw.get("updatedAt")),
        "provider": _text(raw.get("providerInstanceId")),
        "model": _text(raw.get("model")),
        "mode": _text(raw.get("runtimeMode")),
        "branch": _text(raw.get("branch")),
        "worktree": _text(raw.get("worktreePath")),
    }


class T3CLI:
    def __init__(self, executable: Path, home: Path):
        self.executable = executable
        self.home = home

    def _run(self, *args: str, message: str | None = None) -> str:
        operation = "T3 " + " ".join(args[:2])
        try:
            result = subprocess.run(
                [str(self.executable), *args, "--base-dir", str(self.home)],
                input=message,
                encoding="utf-8",
                capture_output=True,
                shell=False,
                timeout=30,
            )
        except subprocess.TimeoutExpired as exc:
            raise T3Error(f"{operation} timed out.") from exc
        except (OSError, UnicodeError) as exc:
            raise T3Error(f"Could not run {operation}.") from exc
        if result.returncode:
            # Output can contain prompts, private paths and provider credentials.
            if "the project has no default model" in result.stdout + result.stderr:
                raise T3Error(
                    "T3 has no project default. Pass both provider and model."
                )
            raise T3Error(f"{operation} failed. Check the project and provider in T3.")
        return result.stdout

    def _json(self, command: str, *args: str, message: str | None = None):
        if command in ("start", "send"):
            if not _text(message).strip() or "\x00" in message or len(message) > 32_000:
                raise ValueError(
                    "Enter a message of 1 to 32,000 characters without NULs."
                )
        output = self._run("thread", command, *args, "--json", message=message)
        try:
            payload = json.loads(output)
        except ValueError as exc:
            raise T3Error("T3 returned invalid JSON.") from exc
        if not isinstance(payload, list if command == "list" else dict):
            raise T3Error("T3 returned unexpected session data.")
        return payload

    def add(self, path: Path) -> None:
        self._run("project", "add", str(path.resolve()))

    def list_threads(self, project_id: str) -> list[dict]:
        rows = self._json("list", "--project", _id(project_id, "project ID"))
        return [_thread(row) for row in rows]

    def show(self, thread_id: str) -> dict:
        data = self._json("show", _id(thread_id, "thread ID"), "--messages", "20")
        if not isinstance(data.get("messages"), list):
            raise T3Error("T3 returned unexpected message data.")
        return {
            "thread": _thread(data.get("thread")),
            "messages": [
                {"role": _text(item.get("role")), "text": _text(item.get("text"))}
                for item in data["messages"]
                if isinstance(item, dict)
            ],
            "error": _text(data.get("error")),
        }

    def start(
        self,
        project_id: str,
        message: str,
        worktree: bool,
        provider: str = "",
        model: str = "",
    ) -> dict:
        if type(worktree) is not bool:
            raise ValueError("Choose a workspace for the session.")
        args = [_id(project_id, "project ID"), "-"]
        if worktree:
            args.extend(["--worktree", "HEAD"])
        if (provider, model) != ("", ""):
            args.extend(
                [
                    "--provider",
                    _id(provider, "provider"),
                    "--model",
                    _id(model, "model"),
                ]
            )
        data = self._json("start", *args, message=message)
        if (
            not _text(data.get("threadId"))
            or data.get("projectId", project_id) != project_id
        ):
            raise T3Error("T3 did not confirm the new session.")
        return {"id": data["threadId"], "delivery": "started"}

    def send(self, thread_id: str, message: str) -> dict:
        data = self._json("send", _id(thread_id, "thread ID"), "-", message=message)
        delivery = data.get("delivery")
        if delivery in ("started", "steered", "restarted"):
            delivery = "sent"
        if (
            delivery not in ("queued", "sent", "answered")
            or data.get("threadId", thread_id) != thread_id
        ):
            raise T3Error("T3 did not confirm delivery.")
        return {"id": thread_id, "delivery": delivery}
