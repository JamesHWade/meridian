"""Trusted local programs. No command, argument template or path comes from a brief."""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID


@dataclass(frozen=True)
class Command:
    name: str
    executable: Path
    protocol: str
    args: tuple[str, ...] = ()

    @property
    def available(self) -> bool:
        return self.executable.is_file() and os.access(self.executable, os.X_OK)

    @property
    def desktop(self) -> bool:
        return self.protocol == "claude" or (
            self.protocol == "codex"
            and sys.platform == "darwin"
            and any(
                (root / "Codex.app").is_dir()
                for root in (Path("/Applications"), Path.home() / "Applications")
            )
        )

    def describe(self, key: str) -> dict:
        return {
            "id": key,
            "name": self.name,
            "state": "ready" if self.available else "missing",
            "capabilities": {
                "start": True,
                "reply": self.protocol != "text",
                "cancel": True,
                "desktop": self.desktop,
                "model": self.protocol in ("claude", "codex"),
            },
        }

    def turn(
        self, message: str, mode: str, model: str, resume: str
    ) -> tuple[list, bytes]:
        args = [str(self.executable), *self.args]
        read_only = mode in ("scout", "review")
        if self.protocol == "claude":
            args += ["--print", "--verbose", "--output-format", "stream-json"]
            if read_only:
                args += ["--permission-mode", "plan", "--tools", "Read,Grep,Glob"]
            else:
                args += ["--permission-mode", "default"]
            if resume:
                args += ["--resume", resume]
        elif self.protocol == "codex":
            args += [
                "exec",
                "--json",
                "--sandbox",
                "read-only" if read_only else "workspace-write",
            ]
            if resume:
                args += ["resume", resume]
        elif self.protocol == "meridian-v1":
            message = (
                json.dumps(
                    {
                        "version": 1,
                        "message": message,
                        "mode": mode,
                        "session": resume or None,
                    }
                )
                + "\n"
            )
        if model:
            if self.protocol not in ("claude", "codex") or not re.fullmatch(
                r"[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}", model
            ):
                raise ValueError("Choose a valid model ID.")
            args += ["--model", model]
        if self.protocol == "codex":
            args.append("-")
        return args, message.encode()

    def open_app(self, native: str) -> list[str]:
        if self.protocol == "claude":
            return [
                str(self.executable),
                "--desktop",
                *(["--resume", native] if native else []),
            ]
        if self.protocol == "codex" and self.desktop:
            if not any(
                (root / "Codex.app").is_dir()
                for root in (Path("/Applications"), Path.home() / "Applications")
            ):
                raise ValueError("Install the Codex app on this Mac first.")
            return [str(self.executable), "app", "."]
        raise ValueError("This agent has no desktop handoff.")

    def event(self, raw: bytes) -> tuple[str, str, bool, bool]:
        """Only assistant text and a native resume ID cross the CLI boundary."""
        data = json.loads(raw)
        kind = data.get("type")
        native, text, done, failed = "", "", False, False
        if self.protocol == "claude":
            if kind in ("system", "result"):
                native = data.get("session_id", "")
            if kind == "assistant":
                text = "\n".join(
                    part["text"]
                    for part in data["message"]["content"]
                    if part["type"] == "text"
                )
            if kind == "result":
                done, failed = True, bool(data.get("is_error"))
                if not failed:
                    text = data.get("result", "")
        elif self.protocol == "codex":
            if kind == "thread.started":
                native = data["thread_id"]
            if kind == "item.completed" and data["item"]["type"] == "agent_message":
                text = data["item"]["text"]
            done, failed = kind == "turn.completed", kind == "turn.failed"
        elif self.protocol == "meridian-v1":
            if kind == "message":
                text = data["text"]
            elif kind == "done":
                done, native = True, data.get("session", "")
            else:
                raise ValueError("Unexpected extension event.")
        if native:
            if self.protocol == "meridian-v1":
                if not re.fullmatch(r"[A-Za-z0-9._:-]{1,128}", native):
                    raise ValueError("Invalid extension session.")
            else:
                native = str(UUID(native))
        if not isinstance(text, str):
            raise TypeError("Invalid agent output.")
        return native, text, done, failed


def discover(config: Path | None = None) -> tuple[dict[str, Command], str]:
    commands = {}
    for key, name in (("claude", "Claude Code"), ("codex", "Codex")):
        found = shutil.which(key)
        path = (
            Path(found)
            if found and Path(found).is_absolute()
            else Path.home() / ".local/bin" / key
        )
        commands[key] = Command(name, path, key)
    config = config or Path.home() / ".config/meridian/agents.json"
    try:
        settings = json.loads(config.read_text(encoding="utf-8"))
        extra = {}
        for key, row in settings.items():
            if not re.fullmatch(r"[a-z][a-z0-9-]{0,39}", key) or key in (
                *commands,
                "manual",
                "desktop",
                "t3",
            ):
                raise ValueError()
            name, path = row["name"], Path(row["executable"]).expanduser()
            args, protocol = row.get("args", []), row.get("protocol", "text")
            if (
                not isinstance(name, str)
                or not name.strip()
                or len(name) > 50
                or not path.is_absolute()
                or protocol not in ("text", "meridian-v1")
                or not isinstance(args, list)
                or not all(isinstance(a, str) and "\0" not in a for a in args)
            ):
                raise ValueError()
            extra[key] = Command(name, path, protocol, tuple(args))
        commands.update(extra)
    except FileNotFoundError:
        pass
    except (KeyError, ValueError, OSError, RuntimeError, TypeError, AttributeError):
        return (
            commands,
            "Check ~/.config/meridian/agents.json. Custom agents could not be loaded.",
        )
    return commands, ""
