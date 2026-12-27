"""Narrow edits to the private portfolio for the two realm setup panels."""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from collections.abc import Mapping
from pathlib import Path, PureWindowsPath
from typing import Any

if __package__:
    from . import inventory
else:
    import inventory


class SetupError(ValueError):
    """A message safe for the player, even through Tailscale."""


def _unique(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate portfolio key")
    return result


def _read(path: Path) -> dict:
    # inventory.portfolio() deliberately skips unknown and malformed settings.
    # Never use that lossy view to write back a player's file.
    try:
        if path.is_symlink():
            raise ValueError
        data = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=_unique)
        if not isinstance(data, dict):
            raise TypeError
        json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
        return data
    except FileNotFoundError:
        return {}
    except (OSError, ValueError, TypeError, RecursionError):
        raise SetupError(
            "Check the host portfolio file. Meridian could not safely read it."
        ) from None


def _key(value: Any) -> str:
    # Names may collide. Bind choices and removals to the exact entry shown,
    # without returning paths or relying on array positions across requests.
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()[:24]


def _vault_name(path: str) -> str:
    # A moved portfolio can contain paths written on another operating system.
    return PureWindowsPath(path).name or "Vault"


def _obsidian_file() -> Path:
    if sys.platform == "darwin":
        base = Path.home() / "Library/Application Support"
    elif os.name == "nt":
        base = Path(os.environ.get("APPDATA") or Path.home() / "AppData/Roaming")
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    return base / "obsidian/obsidian.json"


def _registered() -> dict[str, str]:
    """Only offer vaults already known to Obsidian. Never search the disk."""
    try:
        config = json.loads(_obsidian_file().read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError):
        return {}
    vaults = config.get("vaults") if isinstance(config, dict) else None
    result = {}
    if isinstance(vaults, dict):
        for vault in vaults.values():
            path = vault.get("path") if isinstance(vault, dict) else None
            if isinstance(path, str) and Path(path).is_absolute() and Path(path).name:
                result[_key(path)] = path
    return result


def _repository(value: Any) -> str:
    if isinstance(value, str):
        raw = re.sub(r"^https://github\.com/", "", value.strip(), flags=re.IGNORECASE)
        repo = inventory._normalise_repo(raw.removesuffix("/"))
        if (
            re.fullmatch(
                r"[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?/[a-z0-9._-]{1,100}", repo
            )
            and repo.split("/")[1] not in (".", "..")
            and not repo.endswith(".git")
        ):
            return repo
    raise SetupError("Enter owner/repository or a GitHub repository URL.")


def _folder(value: Any, data: Path) -> Path:
    try:
        if not isinstance(value, str) or not value.strip() or len(value) > 4096:
            raise ValueError
        path = Path(value.strip())
        if path.parts and path.parts[0] == "~":
            path = path.expanduser()
        if not path.is_absolute() or path.drive.startswith("\\\\"):
            raise ValueError
        root = path.resolve(strict=True)
        if (
            not root.name
            or Path.home().resolve().is_relative_to(root)
            or data.resolve().is_relative_to(root)
            or root.is_relative_to(data.resolve())
        ):
            raise SetupError(
                "Choose a specific vault folder outside Meridian’s save folder."
            )
        with os.scandir(root):
            pass
        return root
    except SetupError:
        raise
    except (ValueError, OSError, RuntimeError):
        raise SetupError(
            "Choose a readable folder on the host. Use its full path or start with ~/."
        ) from None


def _add_vault(
    entries: tuple, body: Mapping, data: Path, local: bool, known: dict
) -> dict:
    if "choice" in body:
        key = body["choice"]
        if not isinstance(key, str) or key not in known:
            raise SetupError("Choose a vault from Obsidian or reopen the list.")
        value = known[key]
    elif local:
        value = body.get("path")
    else:
        raise SetupError("Enter a folder only on the computer running Meridian.")
    root = _folder(value, data)
    vault_id = "vault-" + _key(str(root))
    for vault in entries:
        try:
            duplicate = root.samefile(Path(vault["path"]).expanduser())
        except (OSError, RuntimeError, ValueError):
            duplicate = False
        if duplicate or vault_id == vault["id"]:
            raise SetupError("This vault is already connected.")
    return {"id": vault_id, "path": str(root)}


def edit(
    data: Path, body: Mapping[str, Any], *, local: bool
) -> tuple[dict, dict | None]:
    """Return the panel model and, for an edit only, the full portfolio to commit."""
    source, action = body.get("source"), body.get("action")
    if source not in ("vault", "watchport") or action not in ("list", "add", "remove"):
        raise SetupError("Unknown connection request.")
    stored = _read(data / inventory.PORTFOLIO)
    vault = source == "vault"
    section = stored.setdefault("notes", {}) if vault else stored
    raw = (
        section.setdefault("vaults" if vault else "watchports", [])
        if isinstance(section, dict)
        else None
    )
    if not isinstance(raw, list):
        raise SetupError(
            "Check the connection list in the host portfolio. Nothing was changed."
        )
    known = _registered() if vault and (action == "list" or "choice" in body) else {}
    entries = (
        inventory._parse_notes(section).get("vaults", ())
        if vault
        else inventory._parse_watchports(raw)
    )
    if len(entries) != len(raw):
        raise SetupError(
            "Check for duplicate or invalid connections in the host portfolio."
        )
    if action == "remove":
        for index, item in enumerate(raw):
            if _key(item) == body.get("key"):
                raw.pop(index)
                break
        else:
            raise SetupError("This connection changed. Reopen the list and try again.")
    elif action == "add":
        if vault:
            raw.append(_add_vault(entries, body, data, local, known))
        else:
            repo = _repository(body.get("repo"))
            if any(port["repo"] == repo for port in entries):
                raise SetupError("You already follow this repository.")
            raw.append({"repo": repo})

    if action == "list":
        panel: dict[str, Any] = {"connected": []}
        for item, entry in zip(raw, entries):
            label = _vault_name(entry["path"]) if vault else entry["repo"]
            panel["connected"].append(
                {
                    "key": _key(item),
                    "name": label,
                    "custom": bool(
                        item.keys() - ({"id", "path"} if vault else {"repo"})
                    ),
                }
            )
        if vault:
            paths = {os.path.expanduser(entry["path"]) for entry in entries}
            panel["local"] = local
            panel["choices"] = [
                {"key": key, "name": _vault_name(path)}
                for key, path in known.items()
                if path not in paths
            ]
        return panel, None
    return {"saved": True}, stored
