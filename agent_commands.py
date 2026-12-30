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
_MAC_BIN_DIRS = (Path("/opt/homebrew/bin"), Path("/usr/local/bin"))
_LINUX_BIN_DIRS = (Path("/usr/local/bin"),)
_BUILTIN_PROTOCOLS = ("claude", "codex", "copilot")
_AUTH_HINTS = (
    "not authenticated",
    "not logged in",
    "no authentication information",
    "requires signing in",
    "invalid api key",
    "invalid_api_key",
    "token expired",
    "unauthorized",
    "401",
    "copilot login",
    "claude auth login",
    "codex login",
)


def _is_windows() -> bool:
    return os.name == "nt"


def cli_path(key: str) -> Path:
    """Use native programs on Windows. Batch shims can reinterpret arguments."""
    windows = _is_windows()
    name = key + ".exe" if windows else key
    found = shutil.which(name)
    if found and Path(found).is_absolute() and Path(found).name.lower() == name:
        return Path(found)
    candidates = [Path.home() / ".local/bin" / name]
    if windows:
        local_app_data = os.environ.get("LOCALAPPDATA", "")
        if local_app_data:
            candidates.append(Path(local_app_data) / "Microsoft/WinGet/Links" / name)
    elif sys.platform == "darwin":
        candidates.extend(folder / name for folder in _MAC_BIN_DIRS)
    else:
        candidates.extend(folder / name for folder in _LINUX_BIN_DIRS)
    for candidate in candidates:
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return candidate
    return candidates[0]


def _copilot_signed_in() -> bool:
    """Check documented local GitHub Copilot CLI auth sources without network calls."""
    for env_key in ("COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"):
        if os.environ.get(env_key, "").strip():
            return True
    copilot_home = (
        Path(os.environ["COPILOT_HOME"]).expanduser()
        if os.environ.get("COPILOT_HOME", "").strip()
        else Path.home() / ".copilot"
    )
    try:
        cfg = json.loads((copilot_home / "config.json").read_text(encoding="utf-8"))
        if isinstance(cfg, dict):
            last = cfg.get("last_logged_in_user")
            if (
                isinstance(last, dict)
                and isinstance(last.get("login"), str)
                and last["login"].strip()
            ):
                return True
            users = cfg.get("logged_in_users")
            if isinstance(users, list) and any(
                isinstance(user, dict)
                and isinstance(user.get("login"), str)
                and user["login"].strip()
                for user in users
            ):
                return True
    except (OSError, UnicodeError, ValueError, TypeError):
        pass

    # GitHub Copilot CLI falls back to GitHub CLI (`gh`) credentials when present.
    if os.environ.get("GH_CONFIG_DIR", "").strip():
        gh_dir = Path(os.environ["GH_CONFIG_DIR"]).expanduser()
    elif os.name == "nt" and os.environ.get("APPDATA", "").strip():
        gh_dir = Path(os.environ["APPDATA"]) / "GitHub CLI"
    else:
        xdg = os.environ.get("XDG_CONFIG_HOME", "").strip()
        gh_dir = (Path(xdg).expanduser() if xdg else Path.home() / ".config") / "gh"
    try:
        hosts_text = (gh_dir / "hosts.yml").read_text(encoding="utf-8")
        if re.search(
            r"^\s*(?:user|oauth_token)\s*:\s*['\"]?[^\s'\"]+['\"]?\s*$",
            hosts_text,
            re.MULTILINE,
        ):
            return True
    except (OSError, UnicodeError):
        pass
    return False


def _install_command(protocol: str) -> str:
    windows = _is_windows()
    if protocol == "copilot":
        if windows:
            return "winget install GitHub.Copilot"
        if sys.platform == "darwin":
            return "brew install --cask copilot-cli"
        return "npm install -g @github/copilot"
    if protocol == "claude":
        if windows:
            return "irm https://claude.ai/install.ps1 | iex"
        return "curl -fsSL https://claude.ai/install.sh | bash"
    if protocol == "codex":
        if sys.platform == "darwin":
            return "brew install --cask codex"
        return "npm install -g @openai/codex"
    return ""


def _login_command(protocol: str) -> str:
    return {
        "copilot": "copilot login",
        "claude": "claude auth login",
        "codex": "codex login",
    }.get(protocol, "")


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
    def state(self) -> str:
        if not self.available:
            return "missing"
        if self.protocol == "copilot" and not _copilot_signed_in():
            return "signed_out"
        return "ready"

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
    def builtin(self) -> bool:
        return self.protocol in _BUILTIN_PROTOCOLS

    @property
    def enforces_read_only(self) -> bool:
        return self.protocol in _BUILTIN_PROTOCOLS

    @property
    def supports_model(self) -> bool:
        return self.protocol in _BUILTIN_PROTOCOLS

    def setup_info(self) -> dict[str, str]:
        install_cmd = _install_command(self.protocol)
        login_cmd = _login_command(self.protocol)
        if self.protocol == "copilot":
            return {
                "install": "Run this command in a terminal, then refresh Sessions or restart Meridian.",
                "installCommand": install_cmd,
                "login": "Run this command in a terminal (or sign in with gh auth login), then refresh.",
                "loginCommand": login_cmd,
                "docsUrl": "https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli",
            }
        if self.protocol == "claude":
            return {
                "install": "Run this command in a terminal, then refresh Sessions or restart Meridian.",
                "installCommand": install_cmd,
                "login": "Run this command in a terminal, then refresh.",
                "loginCommand": login_cmd,
                "docsUrl": "https://code.claude.com/docs/en/overview",
            }
        if self.protocol == "codex":
            return {
                "install": "Run this command in a terminal, then refresh Sessions or restart Meridian.",
                "installCommand": install_cmd,
                "login": "Run this command in a terminal, then refresh.",
                "loginCommand": login_cmd,
                "docsUrl": "https://developers.openai.com/codex/cli",
            }
        return {
            "install": "Check the executable path in ~/.config/meridian/agents.json and restart Meridian.",
            "installCommand": "",
            "login": "Check your tool's sign-in and environment settings, then try again.",
            "loginCommand": "",
            "docsUrl": "",
        }

    def unavailable_message(self) -> str:
        info = self.setup_info()
        if self.state == "missing":
            if info["installCommand"]:
                return (
                    f"{self.name} is not installed. Run {info['installCommand']} "
                    "in a terminal, then refresh Sessions."
                )
            return (
                f"{self.name} is not installed or could not be found. "
                "Check ~/.config/meridian/agents.json and restart Meridian."
            )
        if self.state == "signed_out":
            if self.protocol == "copilot":
                return (
                    "GitHub Copilot is not signed in. Run copilot login "
                    "(or gh auth login) in a terminal, then refresh Sessions."
                )
            if info["loginCommand"]:
                return (
                    f"{self.name} is not signed in. Run {info['loginCommand']} "
                    "in a terminal, then refresh Sessions."
                )
        return f"{self.name} is unavailable. Check its installation and sign-in."

    def describe(self, key: str) -> dict:
        state = self.state
        name = self.desktop if state == "ready" else ""
        return {
            "desktopName": name,
            "id": key,
            "name": self.name,
            "state": state,
            "setup": self.setup_info(),
            "capabilities": {
                "start": True,
                "reply": self.protocol != "text",
                "cancel": True,
                "desktop": bool(name),
                "resumeDesktop": bool(name) and self.protocol == "claude",
                "model": self.supports_model,
                "vaultReadOnly": self.enforces_read_only,
                "readOnlyEnforced": self.enforces_read_only,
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
        elif self.protocol == "copilot":
            args += [
                "--output-format",
                "json",
                "--no-auto-update",
                "--no-ask-user",
            ]
            if read_only:
                args += [
                    "--disable-builtin-mcps",
                    "--available-tools=view,grep,glob",
                    "--allow-tool=read",
                    "--deny-tool=write",
                    "--deny-tool=shell",
                    "--deny-tool=url",
                    "--deny-tool=memory",
                ]
            else:
                args += ["--allow-tool=write"]
            if resume:
                if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,127}", resume):
                    raise ValueError("Invalid Copilot session.")
                args += ["--resume", resume]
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
            if not self.supports_model or not re.fullmatch(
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
        elif self.protocol == "copilot":
            payload = data.get("data") if isinstance(data.get("data"), dict) else {}
            native = data.get("sessionId") or payload.get("sessionId") or ""
            if kind == "assistant.message":
                content = payload.get("content")
                if content is None:
                    content = data.get("content", "")
                if isinstance(content, str):
                    text = content
            elif kind == "session.task_complete":
                done = True
                summary = payload.get("summary")
                if isinstance(summary, str) and summary:
                    text = summary
            elif kind == "session.idle":
                done = True
            elif kind == "result":
                done = True
                exit_code = data.get("exitCode")
                status = data.get("status")
                failed = (
                    bool(data.get("is_error"))
                    or (exit_code is not None and exit_code != 0)
                    or status in ("error", "failed", "cancelled", "halted")
                )
                if not failed:
                    final = (
                        data.get("result")
                        or payload.get("output")
                        or payload.get("result")
                        or ""
                    )
                    if isinstance(final, str):
                        text = final
            elif kind in ("session.error", "error"):
                failed = True
        elif self.protocol == "meridian-v1":
            if kind == "message":
                text = data["text"]
            elif kind == "done":
                done, native = True, data.get("session", "")
            elif kind == "error":
                failed = True
            else:
                raise ValueError("Unexpected extension event.")
        if native:
            if not isinstance(native, str):
                raise TypeError("Invalid agent session.")
            if self.protocol == "meridian-v1":
                if not re.fullmatch(r"[A-Za-z0-9._:-]{1,128}", native):
                    raise ValueError("Invalid extension session.")
            elif self.protocol == "copilot":
                if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,127}", native):
                    raise ValueError("Invalid Copilot session.")
            else:
                native = str(UUID(native))
        if not isinstance(text, str):
            raise TypeError("Invalid agent output.")
        return native, text, done, failed

    def event_error(self, raw: bytes) -> str:
        """Extract an explicit error message for classification or custom extensions."""
        try:
            data = json.loads(raw)
        except (ValueError, UnicodeError):
            return ""
        if not isinstance(data, dict):
            return ""
        kind = data.get("type")
        if self.protocol == "meridian-v1" and kind == "error":
            msg = data.get("message")
            return " ".join(msg.split())[:300] if isinstance(msg, str) else ""
        if self.protocol == "copilot" and kind in ("session.error", "error", "result"):
            payload = data.get("data") if isinstance(data.get("data"), dict) else {}
            for candidate in (
                data.get("message"),
                payload.get("message"),
                data.get("error"),
                payload.get("error"),
            ):
                if isinstance(candidate, str) and candidate.strip():
                    return candidate
        if self.protocol == "claude" and kind == "result" and data.get("is_error"):
            msg = data.get("result")
            return msg if isinstance(msg, str) else ""
        if self.protocol == "codex" and kind in ("turn.failed", "error"):
            err = data.get("error")
            if isinstance(err, dict) and isinstance(err.get("message"), str):
                return err["message"]
            msg = data.get("message")
            return msg if isinstance(msg, str) else ""
        return ""

    def classify_failure(self, stderr: str = "", event_error: str = "") -> str:
        """Return a safe plain-language failure hint without leaking raw CLI output."""
        if self.protocol == "meridian-v1" and event_error.strip():
            return " ".join(event_error.split())[:300]
        combined = f"{stderr}\n{event_error}".lower()
        if any(hint in combined for hint in _AUTH_HINTS):
            if self.protocol == "copilot":
                return (
                    "GitHub Copilot is not signed in. Run copilot login "
                    "(or gh auth login) in a terminal, then try again."
                )
            if self.protocol == "claude":
                return (
                    "Claude Code is not signed in. Run claude auth login "
                    "in a terminal, then try again."
                )
            if self.protocol == "codex":
                return (
                    "Codex is not signed in. Run codex login "
                    "in a terminal, then try again."
                )
        return ""


def discover(config: Path | None = None) -> tuple[dict[str, Command], str]:
    commands = {}
    for key, name in (
        ("claude", "Claude Code"),
        ("codex", "Codex"),
        ("copilot", "GitHub Copilot"),
    ):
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
