"""Say which project a Git remote points to, including where it is hosted.

A name such as ``team/port`` can exist on every host, so it never identifies a
project by itself. This module only reads the address. It contacts nothing.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, unquote, urlsplit

GITHUB = "github"
AZURE = "azure"
OTHER = "other"
SERVER = "Azure DevOps Server"
_NAMES = {GITHUB: "GitHub", AZURE: "Azure DevOps"}
_SCP = re.compile(r"(?P<user>[^/@]+)@(?P<host>[^/:]+):(?P<path>.+)")
_AZURE_ORG = re.compile(r"(?P<org>[^.]+)\.visualstudio\.com")
_AZURE_SSH = ("ssh.dev.azure.com", "vs-ssh.visualstudio.com")


class HostError(Exception):
    """A code host that could not be read this time, in words for the player."""


@dataclass(frozen=True)
class Identity:
    kind: str
    key: str  # The host, then the path there. Unique across hosts.

    @property
    def host(self) -> str:
        return host_of(self.key)

    @property
    def repo(self) -> str:
        """GitHub's ``owner/name``. Other hosts have no such name."""
        return self.key.partition("/")[2] if self.kind == GITHUB else ""

    @property
    def on_server(self) -> bool:
        """A company's own Azure DevOps, which the cloud's tools can't read."""
        return (
            self.kind == OTHER
            and "_git" in self.key.split("/")[1:-1]
            and not self.host.endswith((".azure.com", ".visualstudio.com"))
        )

    def public(self) -> dict[str, str]:
        return {
            "kind": self.kind,
            "name": SERVER if self.on_server else _NAMES.get(self.kind, self.host),
            "key": self.key,
        }


def host_of(key: str) -> str:
    return key.partition("/")[0]


def on_github(project: Mapping[str, Any]) -> bool:
    """A project without a recorded host is a watchport or an older GitHub one."""
    host = project.get("host")
    kind = host.get("kind") if isinstance(host, Mapping) else GITHUB
    return kind == GITHUB and bool(project.get("repo"))


def identify(url: str) -> Identity | None:
    """Read a remote's address. A local path or an unclear address is ``None``."""

    value = url.strip().strip("\"'")
    if not value or value.startswith(("file:", "/", "./", "../")):
        return None
    if scp := _SCP.fullmatch(value):
        user, host, path = scp["user"], scp["host"], scp["path"]
    else:
        try:
            parsed = urlsplit(value)
            user, host, path = parsed.username, parsed.hostname or "", parsed.path
        except ValueError:
            return None
    host = host.lower()
    path = path.split("?", 1)[0].split("#", 1)[0].strip("/")
    if not host or not path:
        return None
    if host in ("github.com", "www.github.com"):
        parts = [part for part in path.split("/") if part and part != "."]
        if len(parts) >= 2:
            owner, name = parts[-2:]
            name = re.sub(r"\.git$", "", name, flags=re.IGNORECASE)
            if name:
                return Identity(GITHUB, f"github.com/{owner}/{name}".lower())
    elif azure := _azure(user or "", host, path):
        return azure
    path = path.lower().removesuffix(".git")
    return Identity(OTHER, f"{host}/{path}") if path else None


def _azure(user: str, host: str, path: str) -> Identity | None:
    """Give one repository one key, whichever address it was cloned from.

    The same repository can be reached at ``dev.azure.com/org``, at
    ``org.visualstudio.com`` and over SSH. Names can hold spaces, and case
    doesn't matter to Azure DevOps.
    """

    parts = [unquote(part) for part in path.split("/") if part]
    old = _AZURE_ORG.fullmatch(host)
    if host in _AZURE_SSH and parts[0].lower() == "v3":
        names = parts[1:]
    elif host == "dev.azure.com" or old:
        if old:
            # The shared SSH address names the organization as its user.
            org = unquote(user) if host in _AZURE_SSH else old["org"]
        else:
            org, parts = parts[0], parts[1:]
        if parts and parts[0].lower() == "defaultcollection":
            parts = parts[1:]
        words = [part.lower() for part in parts]
        at = next((n for n, w in enumerate(words) if w in ("_git", "_ssh")), None)
        if at not in (0, 1):
            return None
        repo = parts[at + 1 :]
        # A clone can ask for the whole history or a trimmed one.
        if len(repo) == 2 and repo[0].lower() in ("_full", "_optimized"):
            repo = repo[1:]
        # A project's first repository shares its name, and its address drops one.
        names = [org, *(parts[:at] or repo), *repo]
    else:
        return None
    if len(names) != 3 or not all(name.strip() for name in names):
        return None
    path = "/".join(quote(name.strip().lower(), safe="") for name in names)
    return Identity(AZURE, f"dev.azure.com/{path}")
