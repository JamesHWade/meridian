"""Trusted local programs. No command, argument template or path comes from a brief."""

from __future__ import annotations

import json
import os
import plistlib
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID
from xml.parsers.expat import ExpatError

_MAC_FOLDERS = (Path("/Applications"), Path.home() / "Applications")


def cli_path(key: str) -> Path:
    """Use native programs on Windows. Batch shims can reinterpret arguments."""
    name = key + ".exe" if os.name == "nt" else key
    found = shutil.which(name)
    if found and Path(found).is_absolute() and Path(found).name.lower() == name:
        return Path(found)
    return Path.home() / ".local/bin" / name


def _mac_app(names: tuple[str, ...], identifier: str) -> str:
    """An older ChatGPT app can share the name without handling Codex workspaces."""
    for folder in _MAC_FOLDERS:
        for name in names:
            try:
                with (folder / f"{name}.app/Contents/Info.plist").open("rb") as info:
                    bundle = plistlib.load(info)
                if (
                    isinstance(bundle, dict)
                    and bundle.get("CFBundleIdentifier") == identifier
                ):
                    return name
            except (OSError, plistlib.InvalidFileException, ExpatError, ValueError):
                continue
    return ""


def launch_desktop(args: list[str], path: Path, *, terminal: bool) -> None:
    """Keep the desktop launcher separate from the noninteractive agent process.

    Claude requires terminal input AND output, even to just open a folder.
    Never attach the player's terminal, forward a brief or answer a prompt.
    """
    master = slave = None
    try:
        if terminal:
            master, slave = os.openpty()
        result = subprocess.run(
            args,
            cwd=path,
            check=False,
            stdin=slave if terminal else subprocess.DEVNULL,
            stdout=slave if terminal else subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=20,
        )
    except subprocess.TimeoutExpired:
        raise ValueError(
            "The launcher did not finish. Check the desktop app before trying again."
        ) from None
    except OSError:
        raise ValueError(
            "Could not start the desktop launcher. Check the CLI installation."
        ) from None
    finally:
        if slave is not None:
            os.close(slave)
            os.close(master)
    if result.returncode:
        # The CLI may print private paths or account details. Only relay known causes.
        if terminal and b"requires signing in with a Claude account" in result.stderr:
            raise ValueError(
                "Sign in with a Claude account using claude auth login before opening Claude Desktop."
            )
        if terminal and b"is open in another terminal" in result.stderr:
            raise ValueError(
                "This session is already open. Continue there or run /desktop from its Claude Code terminal."
            )
        if terminal and b"No session found" in result.stderr:
            raise ValueError(
                "Claude no longer has this session. Open the project instead."
            )
        if terminal and "--resume" in args:
            raise ValueError(
                "Cannot move this session. Close other active turns and check your Claude subscription."
            )
        raise ValueError(
            "Could not open the desktop app. Check its installation, CLI version and sign-in."
        )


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
    def desktop(self) -> str:
        if self.protocol == "claude" and hasattr(os, "openpty"):
            if sys.platform == "darwin":
                return (
                    "Claude Desktop"
                    if _mac_app(("Claude",), "com.anthropic.claudefordesktop")
                    else ""
                )
            if sys.platform.startswith("linux") and shutil.which("claude-desktop"):
                return "Claude Desktop"
        if self.protocol == "codex" and sys.platform == "darwin":
            return _mac_app(("Codex", "ChatGPT"), "com.openai.codex")
        return ""

    @property
    def enforces_read_only(self) -> bool:
        return self.protocol in ("claude", "codex")

    def describe(self, key: str) -> dict:
        name = self.desktop if self.available else ""
        return {
            "desktopName": name,
            "id": key,
            "name": self.name,
            "state": "ready" if self.available else "missing",
            "capabilities": {
                "start": True,
                "reply": self.protocol != "text",
                "cancel": True,
                "desktop": bool(name),
                "resumeDesktop": bool(name) and self.protocol == "claude",
                "model": self.protocol in ("claude", "codex"),
                "vaultReadOnly": self.enforces_read_only,
            },
        }

    def turn(
        self,
        message: str,
        mode: str,
        model: str,
        resume: str,
        *,
        skip_git_check: bool = False,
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
            if skip_git_check:
                args.append("--skip-git-repo-check")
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
        if not self.desktop:
            raise ValueError("Install a compatible desktop app on this computer first.")
        if self.protocol == "claude":
            return [
                str(self.executable),
                "--desktop",
                *(["--resume", str(UUID(native))] if native else []),
            ]
        if self.protocol == "codex" and not native:
            return [str(self.executable), "app", "."]
        raise ValueError("This agent can open a project only.")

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
        commands[key] = Command(name, cli_path(key), key)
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
                or (os.name == "nt" and path.suffix.lower() != ".exe")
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
