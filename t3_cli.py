"""Narrow subprocess adapter for the T3 Code 0.1.17 host CLI."""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
from datetime import datetime
from pathlib import Path

if __package__:
    from . import hosts
else:
    import hosts


class T3Error(RuntimeError):
    """A T3 failure suitable for showing in the browser."""


class T3Timeout(T3Error):
    """T3 did not answer in time. It may still do what was asked."""


def _text(value) -> str:
    return value if isinstance(value, str) else ""


def _id(value: str, name: str) -> str:
    # T3 thread IDs can have a prefix such as mcp: or an encoded parent ID.
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.:%-]{0,127}", _text(value)):
        raise ValueError(f"Invalid T3 {name}.")
    return value


def fingerprint(message: object) -> str:
    """Recognize a brief later without keeping it."""
    return hashlib.sha256(_text(message).strip().encode()).hexdigest()


def first_message(body: dict) -> str:
    """The fingerprint to look for when a start never confirmed.

    A brief can change after it was sent, so the page keeps the fingerprint of
    what went out and sends it back when it asks.
    """
    kept = body.get("brief") if body.get("action") == "check" else None
    if isinstance(kept, str) and re.fullmatch(r"[0-9a-f]{64}", kept):
        return kept
    return fingerprint(body.get("message"))


def _title(value: object) -> str:
    # A leading dash would read as another flag.
    shown = "".join(c if c.isprintable() else " " for c in _text(value))
    return " ".join(shown.split()).lstrip("- ")[:200]


def _time(raw: dict) -> float:
    try:
        return datetime.fromisoformat(_text(raw.get("createdAt"))).timestamp()
    except ValueError:
        return 0.0


def _pull(raw: dict) -> dict | None:
    """The pull request to look at: the newest open one, or else the newest."""
    rows = raw.get("pullRequests")
    found = []
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict) or type(row.get("number")) is not int:
            continue
        url = _text(row.get("url"))
        _, pull = hosts.find_pull(url)
        if pull is not None and pull.number == row["number"]:
            found.append(
                {
                    "number": row["number"],
                    "url": url,
                    "state": _text(row.get("state")),
                }
            )
    return max(
        found, key=lambda row: (row["state"] == "open", row["number"]), default=None
    )


def _group(raw: object) -> dict | None:
    """A thread's group, exactly as T3 gives it.

    A new thread joins by repeating the ID, name and icon, so leave out a group
    that couldn't be repeated.
    """
    if not isinstance(raw, dict):
        return None
    key, name, icon = _text(raw.get("id")), _text(raw.get("name")), raw.get("icon")
    if not re.fullmatch(r"[\w.:%-]{1,128}", key, re.ASCII):
        return None
    if not name.strip() or len(name) > 200:
        return None
    if re.search(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]", name):
        return None
    if icon is not None and not (
        isinstance(icon, dict)
        and "kind" in icon
        and icon.keys() <= {"kind", "name", "color", "emoji", "text"}
        and all(isinstance(value, str) and len(value) <= 64 for value in icon.values())
    ):
        return None
    return {"id": key, "name": name, "icon": icon}


def _thread(raw: dict) -> dict:
    if not isinstance(raw, dict) or not _text(raw.get("threadId")):
        raise T3Error("T3 returned an invalid session.")
    # List and show expose pending input differently.
    pending = raw.get("pendingRequestCount")
    group = raw.get("group")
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
        "pull": _pull(raw),
        "group": _text(group.get("id")) if isinstance(group, dict) else "",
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
            raise T3Timeout(f"{operation} timed out.") from exc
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

    def list_groups(self, project_id: str) -> list[dict]:
        """The group of each thread that has one and isn't settled."""
        rows = self._json("list", "--project", _id(project_id, "project ID"))
        return [
            {**group, "updatedAt": _text(row.get("updatedAt"))}
            for row in rows
            if isinstance(row, dict)
            and row.get("projectId") == project_id
            and row.get("settled") is not True
            and (group := _group(row.get("group")))
        ]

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
        option: str = "",
        title: str = "",
    ) -> dict:
        if type(worktree) is not bool:
            raise ValueError("Choose a workspace for the session.")
        args = [_id(project_id, "project ID"), "-"]
        if title := _title(title):
            args.extend(["--title", title])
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
            if option:
                args.extend(["--option", option])
        data = self._json("start", *args, message=message)
        if (
            not _text(data.get("threadId"))
            or data.get("projectId", project_id) != project_id
        ):
            raise T3Error("T3 did not confirm the new session.")
        return {"id": data["threadId"], "delivery": "started"}

    def find_start(self, project_id: str, brief: str, since: float) -> str | None:
        """Find a session that began although T3 never confirmed the start.

        `brief` is the fingerprint of its first message.
        """
        for row in self._json("list", "--project", _id(project_id, "project ID")):
            thread = _thread(row)
            if thread["projectId"] != project_id or _time(row) < since - 1:
                continue
            thread_id = _id(thread["id"], "thread ID")
            said = self._json("show", thread_id, "--messages", "20")
            messages = said.get("messages")
            if any(
                isinstance(item, dict)
                and item.get("role") == "user"
                and fingerprint(item.get("text")) == brief
                for item in (messages if isinstance(messages, list) else [])
            ):
                return thread_id
        return None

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
