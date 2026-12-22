"""List the agent skills a new T3 session could use, for Claude Code or Codex.

This reads the name and description at the top of each SKILL.md. It never
returns a path or the instructions themselves. The folders, names and winners
follow T3 Code 0.1.17 for Claude Code and codex-cli 0.177 for Codex, because
T3 only starts a skill it can find by the same name.
"""

from __future__ import annotations

import json
import os
import re
import stat
import subprocess
import sys
import threading
import time
import tomllib
import unicodedata
from collections.abc import Iterable, Iterator, Mapping
from pathlib import Path
from typing import NamedTuple

if __package__:
    from .gitread import git_command, git_env
else:
    from gitread import git_command, git_env

AGENTS = ("claudeAgent", "codex")
LIMIT = 3
_HEAD = 16_384
_JSON = 1_000_000
_ENTRIES = 1_000
_FOLDERS = 2_000
_DEPTH = 6
_DESCRIPTION = 400
_FRESH = 20.0
_ORDER = ("project", "personal", "plugin", "account", "managed", "built-in")

# T3 turns $name into a skill call only for names of this shape. It reads
# $20 and $5k as money.
_AMOUNT = r"[0-9][0-9_]*(?:[kK]|[mMbBtT]n?|[eE][0-9]+)?"
_NAME = re.compile(
    rf"(?!{_AMOUNT}(?:-{_AMOUNT})?\Z)(?=.*[A-Za-z])"
    r"[A-Za-z0-9][A-Za-z0-9_-]*(?::[A-Za-z0-9_-]+)*"
)
# Codex reads these as environment variables, never as skills.
_VARIABLES = {
    "path",
    "home",
    "user",
    "shell",
    "pwd",
    "tmpdir",
    "temp",
    "tmp",
    "lang",
    "term",
}


class Skill(NamedTuple):
    name: str
    description: str
    source: str
    file: Path


def _callable(name: str) -> bool:
    return len(name) <= 129 and _NAME.fullmatch(name) is not None


def _real(path: Path) -> Path | None:
    try:
        return path.resolve(strict=True)
    except (OSError, RuntimeError, ValueError):
        return None


def _within(path: Path, homes: Iterable[Path]) -> Path | None:
    """Follow links, then refuse anything that left the folders it belongs to."""
    real = _real(path)
    return real if real and any(real.is_relative_to(home) for home in homes) else None


def _read(path: Path, limit: int) -> str:
    try:
        # A pipe or device would block or never end.
        if not stat.S_ISREG(path.stat().st_mode):
            return ""
        with path.open("rb") as file:
            return file.read(limit).decode("utf-8-sig", "replace")
    except (OSError, ValueError):
        return ""


def _json(path: Path) -> dict:
    try:
        value = json.loads(_read(path, _JSON))
    except (ValueError, RecursionError):
        return {}
    return value if isinstance(value, dict) else {}


def _text(value: object) -> str:
    return value if isinstance(value, str) else ""


def _texts(value: object) -> list[str]:
    values = [value] if isinstance(value, str) else value
    return [v for v in values if isinstance(v, str)] if isinstance(values, list) else []


def _folders(path: Path) -> list[Path]:
    try:
        with os.scandir(path) as entries:
            found = [Path(entry.path) for entry, _ in zip(entries, range(_ENTRIES))]
        return sorted(entry for entry in found if entry.is_dir())
    except OSError:
        return []


# --- Front matter ---------------------------------------------------------


def _scalar(first: str, rest: list[str]) -> str:
    """One YAML text value on one line: plain, quoted, folded or literal."""
    if re.match(r"[|>][0-9+-]*(\s|$)", first):
        return " ".join(" ".join(rest).split())
    text = "\n".join([first, *rest]).strip()
    if text.startswith('"'):
        found = re.match(r'"((?:[^"\\]|\\.)*)"', text, re.DOTALL)
        body = " ".join((found[1] if found else text[1:]).split())
        try:
            return " ".join(json.loads(f'"{body}"').split())
        except ValueError:
            return body
    if text.startswith("'"):
        found = re.match(r"'((?:[^']|'')*)'", text, re.DOTALL)
        body = found[1] if found else text[1:]
        return " ".join(body.replace("''", "'").split())
    lines = (re.sub(r"(^|\s)#.*", "", line) for line in text.split("\n"))
    return " ".join(" ".join(lines).split())


def front_matter(text: str) -> dict[str, str]:
    """The top-level text fields between the first two --- lines."""
    lines = text.splitlines()
    if not lines or lines[0].rstrip() != "---":
        return {}
    end = next((n for n, line in enumerate(lines) if n and line.rstrip() == "---"), 0)
    if not end:
        return {}
    fields: dict[str, str] = {}
    key, block = "", [""]
    for line in [*lines[1:end], "end:"]:
        top = re.match(r"([A-Za-z_][\w-]*)[ \t]*:(?:[ \t]+(.*)|$)", line)
        if not top:
            block.append(line)
            continue
        if key:
            fields[key] = _scalar(block[0], block[1:])
        key, block = top[1].lower(), [top[2] or ""]
    return fields


def _plain(text: str) -> str:
    """Drop control and direction characters, then shorten at a word."""
    text = "".join(c for c in text if unicodedata.category(c)[0] != "C")
    if len(text) <= _DESCRIPTION:
        return text
    return text[:_DESCRIPTION].rsplit(" ", 1)[0].rstrip(".,;: ") + "…"


def _skill(file: Path, name: str, fields: Mapping[str, str], source: str) -> Skill:
    return Skill(name, _plain(fields.get("description", "")), source, file)


# --- Claude Code ----------------------------------------------------------


def _managed() -> Path:
    if sys.platform == "darwin":
        return Path("/Library/Application Support/ClaudeCode")
    return Path("/etc/claude-code")


def _claude_settings(config: Path, project: Path) -> tuple[dict, dict, set[str]]:
    """Which skills and plugins are switched on or off. Later files win."""
    switched, plugins, unsynced = {}, {}, set()
    for path in (
        config / "settings.json",
        project / ".claude" / "settings.json",
        project / ".claude" / "settings.local.json",
        _managed() / "managed-settings.json",
    ):
        data = _json(path)
        for key, merged in (("skillOverrides", switched), ("enabledPlugins", plugins)):
            if isinstance(data.get(key), dict):
                merged.update(data[key])
        for key in ("syncClaudeAiSkills", "syncClaudeAiPlugins"):
            if data.get(key) is False:
                unsynced.add(key)
    return switched, plugins, unsynced


def _claude_folder(
    root: Path, source: str, homes: Iterable[Path], prefix: str = ""
) -> Iterator[Skill]:
    """Skills one level down. The folder is the name, except inside a plugin."""
    alone = prefix and (root / "SKILL.md").is_file()
    for folder in [root] if alone else _folders(root):
        reserved = re.match(
            r"(synced$|anthropic-skills(:|$))", folder.name, re.IGNORECASE
        )
        file = _within(folder / "SKILL.md", homes)
        if not file or not file.is_file() or (reserved and not prefix):
            continue
        fields = front_matter(_read(file, _HEAD))
        # Claude may read these by itself, but nobody can start them by name.
        if fields.get("user-invocable", "").lower() in ("false", "no", "off", "n", "0"):
            continue
        name = folder.name
        if prefix:
            own = fields.get("name", "") if source == "plugin" else ""
            own = own.removeprefix(prefix + ":") or name
            name = f"{prefix}:" + re.sub(r"[^A-Za-z0-9_-]", "-", own)
        yield _skill(file, name, fields, source)


def _claude_plugin(root: Path, name: str, listed: list[str]) -> Iterator[Skill]:
    manifest = _json(root / ".claude-plugin" / "plugin.json")
    skills = root / "skills"
    folders = [skills if _real(root / path) == root else root / path for path in listed]
    if not folders:
        if skills.is_dir():
            folders = [skills]
        elif "skills" not in manifest and (root / "SKILL.md").is_file():
            folders = [root]
        folders += [root / path for path in _texts(manifest.get("skills"))]
    for folder in folders:
        if real := _within(folder, [root]):
            prefix = _text(manifest.get("name")) or name
            yield from _claude_folder(real, "plugin", [root], prefix)


def _marketplace_skills(plugins: Path, plugin: str) -> list[str]:
    """Some marketplaces are one repository that lists each plugin's folders."""
    name, _, market = plugin.rpartition("@")
    known = _json(plugins / "known_marketplaces.json").get(market)
    location = _text(known.get("installLocation")) if isinstance(known, dict) else ""
    root = _within(Path(location), [plugins]) if location else None
    file = root / ".claude-plugin" / "marketplace.json" if root else None
    entries = _json(file).get("plugins") if file else []
    for entry in entries if isinstance(entries, list) else []:
        if isinstance(entry, dict) and entry.get("name") == name:
            whole = _text(entry.get("source")).strip("./") == ""
            return _texts(entry.get("skills")) if whole else []
    return []


def _claude_plugins(plugins: Path, project: Path, on: Mapping) -> Iterator[Skill]:
    installed = _json(plugins / "installed_plugins.json").get("plugins")
    for plugin, copies in sorted(
        installed.items() if isinstance(installed, dict) else []
    ):
        for copy in (
            copies if on.get(plugin) is True and isinstance(copies, list) else []
        ):
            path = _text(copy.get("installPath")) if isinstance(copy, dict) else ""
            root = _within(Path(path), [plugins]) if path else None
            home = _text(copy.get("projectPath")) if root else ""
            shared = root and copy.get("scope") in ("user", "managed")
            if root and (shared or (home and _real(Path(home)) == project)):
                listed = _marketplace_skills(plugins, plugin)
                yield from _claude_plugin(root, plugin.split("@")[0], listed)
                break


def _account(folder: Path) -> Path | None:
    """The folder synced from claude.ai. With two accounts, do not guess."""
    try:
        marked = {
            path.name.removeprefix(".bucket-") for path in folder.glob(".bucket-*")
        }
    except OSError:
        return None
    names = [path for path in _folders(folder) if path.name in marked]
    return _within(names[0], [folder.resolve()]) if len(names) == 1 else None


def _synced_plugins(folder: Path, on: Mapping) -> Iterator[Skill]:
    bucket = _account(folder)
    entries = _json(bucket / "manifest.json").get("plugins") if bucket else []
    for entry in entries if isinstance(entries, list) else []:
        name = _text(entry.get("name")) if isinstance(entry, dict) else ""
        if not name or on.get(name + "@synced") is False:
            continue
        turn = entry.get("generation")
        own = re.sub(r'[<>:"|?*\\/]', "_", name)
        if type(turn) is int and turn > 1:
            own += f"~g{turn}"
        root = _within(bucket / own, [bucket])
        if root and root != bucket:
            yield from _claude_plugin(root, name, [])


def _claude(config: Path, project: Path, shelves: list[Path]) -> list[Skill]:
    """Managed, then personal, then project skills. The first of a name wins."""
    switched, on, unsynced = _claude_settings(config, project)
    managed = _real(_managed() / ".claude" / "skills")
    plugins = _real(config / "plugins")

    def found() -> Iterator[Skill]:
        if managed:
            yield from _claude_folder(managed, "managed", [managed])
        yield from _claude_folder(config / "skills", "personal", shelves)
        yield from _claude_folder(
            project / ".claude" / "skills", "project", [project, *shelves]
        )
        account = _account(config / "skills" / "synced")
        if account and "syncClaudeAiSkills" not in unsynced:
            yield from _claude_folder(account, "account", [account], "anthropic-skills")
        if plugins:
            yield from _claude_plugins(plugins, project, on)
            if "syncClaudeAiPlugins" not in unsynced:
                yield from _synced_plugins(plugins / "synced", on)

    result: dict[str, Skill] = {}
    for skill in found():
        result.setdefault(skill.name, skill)

    def off(skill: Skill) -> bool:
        short = skill.name.removeprefix("anthropic-skills:")
        choice = switched.get(skill.name, switched.get(short))
        return skill.source != "plugin" and choice == "off"

    return [skill for skill in result.values() if not off(skill)]


# --- Codex ----------------------------------------------------------------


def _codex_folder(
    root: Path, source: str, homes: Iterable[Path], prefix: str = ""
) -> Iterator[Skill]:
    """Skills at any depth down to six. The front matter gives the name."""
    waiting, seen = [(root, 1)], set()
    while waiting and len(seen) < _FOLDERS:
        folder, depth = waiting.pop(0)
        real = _within(folder, homes)
        if not real or real in seen:
            continue
        seen.add(real)
        file = _within(real / "SKILL.md", homes)
        if file and file.is_file():
            fields = front_matter(_read(file, _HEAD))
            name = fields.get("name") or real.name
            # Codex does not load a skill without a description.
            if fields.get("description") and len(name) <= 64:
                owner = prefix or _plugin_above(real, homes)
                yield _skill(file, f"{owner}:{name}" if owner else name, fields, source)
        if depth < _DEPTH:
            waiting += [
                (path, depth + 1)
                for path in _folders(folder)
                if not path.name.startswith(".") and path.name != "node_modules"
            ]


def _codex_manifest(root: Path) -> dict:
    for kind in (".codex-plugin", ".claude-plugin", ".cursor-plugin"):
        if (root / kind / "plugin.json").is_file():
            return _json(root / kind / "plugin.json")
    return {}


def _plugin_above(folder: Path, homes: Iterable[Path]) -> str:
    """A skill that ships as a plugin is called plugin:skill, wherever it sits."""
    while any(folder.is_relative_to(home) for home in homes):
        if name := _text(_codex_manifest(folder).get("name")):
            return name
        folder = folder.parent
    return ""


def _version(folder: Path) -> tuple:
    parts = re.match(r"(\d+)\.(\d+)\.(\d+)", folder.name)
    numbers = tuple(int(part) for part in parts.groups()) if parts else ()
    return folder.name == "local", numbers, folder.name


def _codex_plugins(home: Path, config: Mapping) -> Iterator[Skill]:
    plugins = config.get("plugins")
    cache = _real(home / "plugins" / "cache")
    for plugin, choice in sorted(plugins.items() if isinstance(plugins, dict) else []):
        name, _, market = plugin.rpartition("@")
        on = isinstance(choice, dict) and choice.get("enabled", True) is True
        if not (cache and name and on):
            continue
        versions = [
            path
            for path in _folders(cache / market / name)
            if not path.is_symlink() and re.fullmatch(r"[\w+-][\w.+-]*", path.name)
        ]
        root = _within(max(versions, key=_version), [cache]) if versions else None
        if not root:
            continue
        manifest = _codex_manifest(root)
        listed = [path for path in _texts(manifest.get("skills")) if path[:2] == "./"]
        for path in listed or ["skills"]:
            prefix = _text(manifest.get("name"))
            yield from _codex_folder(root / path, "plugin", [root], prefix)


def _codex_off(config: Mapping, skills: list[Skill]) -> set[Path]:
    """Rules by name or path. The last rule that matches a skill decides."""
    table = config.get("skills")
    rules = table.get("config") if isinstance(table, dict) else None
    off: set[Path] = set()
    for rule in rules if isinstance(rules, list) else []:
        name, path = (_text(rule.get(key)) for key in ("name", "path"))
        file = _real(Path(path)) if path else None
        for skill in skills:
            if skill.file == file if path else skill.name == name:
                (off.add if rule.get("enabled") is False else off.discard)(skill.file)
    return off


def _codex(home: Path, project: Path, shelves: list[Path]) -> list[Skill]:
    """Project, then personal, then built-in skills. The first of a name wins."""
    try:
        config = tomllib.loads(_read(home / "config.toml", _JSON))
    except tomllib.TOMLDecodeError:
        config = {}
    table = config.get("skills")
    bundled = table.get("bundled") if isinstance(table, dict) else None
    unbundled = isinstance(bundled, dict) and bundled.get("enabled") is False
    built_in = None if unbundled else _real(home / "skills" / ".system")
    managed = _real(Path("/etc/codex/skills"))

    def personal() -> Iterator[Skill]:
        yield from _codex_folder(home / "skills", "personal", shelves)
        shared = Path.home() / ".agents" / "skills"
        yield from _codex_folder(shared, "personal", shelves)
        yield from _codex_plugins(home, config)

    groups: list[Iterable[Skill]] = [
        _codex_folder(project / ".agents" / "skills", "project", [project, *shelves]),
        personal(),
        _codex_folder(built_in, "built-in", [built_in]) if built_in else (),
        _codex_folder(managed, "managed", [managed]) if managed else (),
    ]
    found = [
        skill
        for group in groups
        for skill in sorted(group, key=lambda s: (s.name, str(s.file)))
    ]
    off = _codex_off(config, found)
    result: dict[str, Skill] = {}
    for skill in found:
        if skill.file not in off and skill.name.lower() not in _VARIABLES:
            result.setdefault(skill.name, skill)
    return list(result.values())


# --- What the composer sees -----------------------------------------------


def _committed(project: Path) -> set[Path]:
    """Skill files that a new worktree of HEAD would contain. Reads Git only."""
    query = ("ls-tree", "-r", "-z", "--name-only", "HEAD", "--", ".claude", ".agents")
    try:
        done = subprocess.run(
            git_command(project, *query),
            capture_output=True,
            timeout=10,
            env=git_env(project),
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return set()
    names = done.stdout.decode("utf-8", "replace").split("\0")
    return {project / name for name in names if name.endswith("/SKILL.md")}


def _home(variable: str, folder: str) -> str:
    return os.environ.get(variable, "").strip() or str(Path.home() / folder)


def installed(
    driver: str, project: Path, agent_home: str = "", off: Iterable[str] = ()
) -> list[dict]:
    """Skills that a session of this driver could start here, project's first."""
    root = _real(project)
    if driver not in AGENTS or root is None:
        return []
    homes = {
        "claudeAgent": _home("CLAUDE_CONFIG_DIR", ".claude"),
        "codex": _home("CODEX_HOME", ".codex"),
    }
    homes[driver] = agent_home.strip() or homes[driver]
    claude, codex = (Path(path).expanduser() for path in homes.values())
    # People keep one copy in ~/.agents/skills and link to it from the others.
    folders = (Path.home() / ".agents", claude, codex)
    shelves = [real for path in folders if (real := _real(path / "skills"))]
    find, home = (_claude, claude) if driver == "claudeAgent" else (_codex, codex)
    hidden = {name.lower() for name in off}
    found = [
        skill
        for skill in find(home, root, shelves)
        if _callable(skill.name) and skill.name.lower() not in hidden
    ]
    found.sort(key=lambda skill: (_ORDER.index(skill.source), skill.name.lower()))
    here = {
        s.file for s in found if s.source == "project" and s.file.is_relative_to(root)
    }
    # A worktree starts from HEAD, so it lacks a skill that is not committed.
    loose = here - _committed(root) if here else set()
    return [
        {"name": s.name, "description": s.description, "source": s.source}
        | ({"uncommitted": True} if s.file in loose else {})
        for s in found
    ]


class Library:
    """Remember each list briefly, so opening the composer stays instant."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._lists: dict[tuple, tuple[float, list[dict]]] = {}

    def skills(
        self, driver: str, project: Path, agent_home: str = "", off: Iterable[str] = ()
    ) -> list[dict]:
        key = (driver, str(project), agent_home, tuple(sorted(off)))
        with self._lock:
            now = time.monotonic()
            self._lists = {
                key: kept for key, kept in self._lists.items() if now - kept[0] < _FRESH
            }
            if key not in self._lists:
                self._lists[key] = (now, installed(driver, project, agent_home, off))
            return self._lists[key][1]


def check(chosen: object, found: list[dict], message: object, worktree: object) -> None:
    """Accept only installed skills, spelled as listed and named in the prompt."""
    if (
        not isinstance(chosen, list)
        or len(chosen) > LIMIT
        or not all(isinstance(name, str) for name in chosen)
        or len(set(chosen)) != len(chosen)
    ):
        raise ValueError(f"Choose up to {LIMIT} different skills.")
    known = {skill["name"]: skill for skill in found}
    for name in chosen:
        if name not in known:
            raise ValueError("A chosen skill is not installed here. Choose it again.")
        if known[name].get("uncommitted") and worktree is True:
            raise ValueError(f"Commit {name} first, or use the current checkout.")
        if not re.search(rf"(?<!\S)\${name}(?![\w:-])", _text(message)):
            raise ValueError("The prompt must name every chosen skill.")
