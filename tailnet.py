"""Open Meridian from your own devices through Tailscale Serve.

Serve carries HTTPS from your private network to the loopback server and names
the account behind each request. Only the host computer's account gets in.
Nothing here is saved, so a new or renamed computer needs no configuration.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any, NamedTuple

APP = Path("/Applications/Tailscale.app/Contents/MacOS/Tailscale")
KEEP_SECONDS = 60
RETRY_SECONDS = 5


class Identity(NamedTuple):
    host: str
    login: str


def command() -> str | None:
    """Find the CLI, which on a Mac can live only inside the app."""
    return shutil.which("tailscale") or (str(APP) if APP.is_file() else None)


def _environment() -> dict[str, str]:
    # Ask the Mac app's binary to act as the CLI when launchd runs it.
    return {**os.environ, "TAILSCALE_BE_CLI": "1"}


def identity(status: Any) -> Identity | None:
    """Read this computer's name and owner from ``tailscale status --json``."""
    try:
        if status["BackendState"] != "Running":
            return None
        host = status["Self"]["DNSName"].rstrip(".").lower()
        login = status["User"][str(status["Self"]["UserID"])]["LoginName"]
    except (AttributeError, KeyError, TypeError):
        return None
    # A tagged device belongs to nobody, and its placeholder login has no "@".
    if not host or not isinstance(login, str) or "@" not in login:
        return None
    return Identity(host, login)


def look() -> Identity | None:
    tool = command()
    if tool is None:
        return None
    try:
        result = subprocess.run(
            [tool, "status", "--json"],
            capture_output=True,
            check=True,
            env=_environment(),
            stdin=subprocess.DEVNULL,
            timeout=5,
        )
        return identity(json.loads(result.stdout))
    except (OSError, ValueError, subprocess.SubprocessError):
        return None


class Gate:
    """Admit the owner of this computer, asking Tailscale at most once a minute."""

    def __init__(
        self,
        look: Callable[[], Identity | None] = look,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._look = look
        self._clock = clock
        self._lock = threading.Lock()
        self._known: Identity | None = None
        self._until = float("-inf")

    def admits(self, host: str, login: str) -> bool:
        if not login or not host.endswith(".ts.net"):
            return False
        with self._lock:
            if self._clock() >= self._until:
                self._known = self._look()
                self._until = self._clock() + (
                    KEEP_SECONDS if self._known else RETRY_SECONDS
                )
            known = self._known
        return known is not None and (host, login.casefold()) == (
            known.host,
            known.login.casefold(),
        )

    def admits_request(
        self,
        host: str,
        headers: Any,
        *,
        port: int | None = None,
    ) -> bool:
        logins = headers.get_all("Tailscale-User-Login", [])
        return len(logins) == 1 and self.admits(host, logins[0])


def share(port: int) -> int:
    """Ask Serve to carry this port, then say where to find the game."""
    tool = command()
    if tool is None:
        return 0
    owner = look()
    if owner is None:
        print(
            "Connect Tailscale with your own account, then reopen Meridian to play "
            "on your phone."
        )
        return 1
    # The first run may print a link for turning on HTTPS, so its output goes
    # straight to the terminal.
    try:
        subprocess.run(
            [tool, "serve", "--bg", f"--https={port}", f"http://127.0.0.1:{port}"],
            check=True,
            env=_environment(),
        )
    except (OSError, subprocess.SubprocessError):
        print("Tailscale could not share Meridian. The game still works locally.")
        return 1
    print(f"\nOn your phone: https://{owner.host}:{port}/")
    print(f"Only {owner.login} can open it.")
    return 0


if __name__ == "__main__":  # pragma: no cover - run by the launcher.
    parser = argparse.ArgumentParser(description="Share Meridian with your devices")
    parser.add_argument("--port", type=int, default=7842)
    raise SystemExit(share(parser.parse_args().port))
