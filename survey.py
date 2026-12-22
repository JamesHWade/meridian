"""Read-only survey of local checkouts: what is loose, unsent, unfinished, quiet
or without a plan.

Everything here comes from Git commands that only read. The survey never
fetches, so "behind" means behind the last fetch. The game decides what a
finding is worth. This module only reports what is on disk.
"""

from __future__ import annotations

import os
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Mapping

if __package__:
    from . import roadmap
else:
    import roadmap

DAY = 86400
WEEKS = 12
IDLE_DAYS = 30
MAX_LISTED = 12
MAX_STAT = 400
TIMEOUT = 20
WORKERS = 8

# Tickets under .scratch already appear in the game as tasks.
_IGNORED = (".scratch/", ".DS_Store")


class SurveyError(Exception):
    """A checkout that could not be read this time."""


def _git(path: Path, *args: str) -> str:
    env = {
        **os.environ,
        "GIT_OPTIONAL_LOCKS": "0",
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_NO_LAZY_FETCH": "1",
        # A checkout must resolve to its own repository, never to one that
        # surrounds it or one the caller happens to be running inside.
        "GIT_CEILING_DIRECTORIES": str(path.parent),
        "LC_ALL": "C",
    }
    for name in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"):
        env.pop(name, None)
    try:
        done = subprocess.run(
            ["git", "-c", "core.fsmonitor=false", "-C", str(path), *args],
            capture_output=True,
            timeout=TIMEOUT,
            env=env,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise SurveyError("Git did not answer") from exc
    if done.returncode:
        raise SurveyError("Git could not read this checkout")
    return done.stdout.decode("utf-8", "replace")


def _config(path: Path) -> tuple[str, bool]:
    """Return the configured author email and whether any remote exists."""

    email, remote = "", False
    for line in _git(path, "config", "--list", "-z").split("\0"):
        key, _, value = line.partition("\n")
        key = key.lower()
        if key == "user.email":
            email = value.strip().lower()
        elif key.startswith("remote.") and key.endswith(".url"):
            remote = True
    return email, remote


def _status(path: Path) -> tuple[list[str], dict[str, str]]:
    raw = _git(
        path,
        "status",
        "--porcelain=v2",
        "--branch",
        "-z",
        "--ignore-submodules=all",
    )
    files: list[str] = []
    head: dict[str, str] = {}
    fields = iter(raw.split("\0"))
    for field in fields:
        if field.startswith("# "):
            key, _, value = field[2:].partition(" ")
            head[key] = value
            continue
        # Porcelain v2 puts a fixed number of columns before each path.
        columns = {"1": 8, "2": 9, "u": 10, "?": 1}.get(field[:1])
        if columns is None:
            continue
        name = field.split(" ", columns)[-1]
        if field[0] == "2":
            next(fields, None)  # The path a rename came from.
        if not name.startswith(_IGNORED) and Path(name).name not in _IGNORED:
            files.append(name)
    return files, head


def _touched(path: Path, files: list[str]) -> tuple[int, int]:
    """Oldest and newest modification among the loose files."""

    times: list[float] = []
    for name in files[:MAX_STAT]:
        target = path / name
        try:
            times.append(target.lstat().st_mtime)
            if name.endswith("/"):
                with os.scandir(target) as entries:
                    for _, entry in zip(range(MAX_STAT), entries):
                        times.append(entry.stat(follow_symlinks=False).st_mtime)
        except OSError:
            continue  # A deletion is loose work too, but has no time of its own.
    return (int(min(times)), int(max(times))) if times else (0, 0)


def _branches(path: Path) -> list[dict[str, Any]]:
    # Subjects are free text, so they go last.
    layout = "%00".join(
        (
            "%(refname:short)",
            "%(committerdate:unix)",
            "%(upstream:short)",
            "%(upstream:track,nobracket)",
            "%(worktreepath)",
            "%(contents:subject)",
        )
    )
    rows = []
    for line in _git(path, "for-each-ref", f"--format={layout}", "refs/heads").split(
        "\n"
    ):
        cells = line.split("\0")
        if len(cells) != 6:
            continue
        name, at, upstream, track, worktree, subject = cells
        counts = {"ahead": 0, "behind": 0}
        for part in track.split(", "):
            word, _, count = part.partition(" ")
            if word in counts and count.isdigit():
                counts[word] = int(count)
        rows.append(
            {
                "name": name,
                "at": int(at) if at.isdigit() else 0,
                "upstream": upstream,
                "worktree": worktree,
                "subject": subject,
                **counts,
            }
        )
    return rows


def _default_branch(path: Path, names: set[str]) -> str:
    try:
        ref = _git(path, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").strip()
        if ref.partition("/")[2] in names:
            return ref.partition("/")[2]
    except SurveyError:
        pass
    return next((n for n in ("main", "master", "develop", "dev") if n in names), "")


def _unsent(path: Path, branches: list[dict[str, Any]]) -> dict[str, Any]:
    ahead = [b for b in branches if b["ahead"]]
    since = 0
    for branch in ahead[:MAX_LISTED]:
        times = _git(
            path,
            "log",
            "--format=%ct",
            f"refs/heads/{branch['name']}",
            f"^{branch['upstream']}",
            "--",
        ).split()
        if times:
            oldest = min(int(t) for t in times)
            since = min(since or oldest, oldest)
    return {
        "count": sum(b["ahead"] for b in ahead),
        "since": since,
        "branches": [
            {"name": b["name"], "count": b["ahead"]} for b in ahead[:MAX_LISTED]
        ],
    }


def _idle(
    path: Path, branches: list[dict[str, Any]], default: str, now: int
) -> dict[str, Any]:
    old = [
        b
        for b in branches
        if b["name"] != default
        and not b["worktree"]
        and b["at"]
        and now - b["at"] >= IDLE_DAYS * DAY
    ]
    merged: set[str] = set()
    if old and default:
        merged = set(
            _git(
                path,
                "for-each-ref",
                "--format=%(refname:short)",
                f"--merged=refs/heads/{default}",
                "refs/heads",
            ).split()
        )
    old.sort(key=lambda b: b["at"])
    return {
        "count": len(old),
        "since": old[0]["at"] if old else 0,
        "branches": [
            {
                "name": b["name"],
                "at": b["at"],
                "subject": b["subject"][:120],
                "merged": b["name"] in merged,
            }
            for b in old[:MAX_LISTED]
        ],
    }


def _history(path: Path, email: str, now: int) -> dict[str, Any]:
    weeks = [0] * WEEKS
    last = mine = 0
    scope = ("log", "--branches", "--remotes", "--format=%ct%x09%ae")
    recent = _git(path, *scope, f"--since={now - WEEKS * 7 * DAY}")
    for line in recent.splitlines():
        stamp, _, author = line.partition("\t")
        at = int(stamp)
        age = (now - at) // (7 * DAY)
        if 0 <= age < WEEKS:
            weeks[WEEKS - 1 - age] += 1
        last = max(last, at)
        if email and author.lower() == email:
            mine = max(mine, at)
    if not last:
        last = int(_git(path, *scope, "-1").partition("\t")[0] or 0)
    if not mine and email:
        # Match the whole address so one author can't stand in for another.
        found = _git(path, *scope, "-1", "--fixed-strings", f"--author=<{email}>")
        mine = int(found.partition("\t")[0] or 0)
    return {"last": last, "mine": mine, "weeks": weeks}


def _roadmap(path: Path, loose: list[str]) -> dict[str, Any] | None:
    """The roadmap in this checkout and when it last changed."""

    names = _git(
        path,
        "ls-files",
        "--cached",
        "--others",
        "--exclude-standard",
        "-z",
        "--",
        *roadmap.PATHSPECS,
    ).split("\0")
    found = roadmap.find(path, filter(None, names))
    if found is None:
        return None
    name = found["path"]
    draft = any(name == f or (f.endswith("/") and name.startswith(f)) for f in loose)
    try:
        at = (
            int((path / name).stat().st_mtime)
            if draft
            else int(_git(path, "log", "-1", "--format=%ct", "--", name) or 0)
        )
    except (SurveyError, OSError):
        at = 0  # The age is unknown. The roadmap itself still counts.
    return {**found, "at": at, "draft": draft}


def inspect(path: Path, now: int | None = None) -> dict[str, Any]:
    """Describe one checkout."""

    now = int(time.time()) if now is None else now
    email, remote = _config(path)
    files, head = _status(path)
    oldest, newest = _touched(path, files)
    branches = _branches(path)
    names = {b["name"] for b in branches}
    current = head.get("branch.head", "")
    behind = next((b["behind"] for b in branches if b["name"] == current), 0)
    return {
        **_history(path, email, now),
        "branch": "" if current == "(detached)" else current,
        "remote": remote,
        "behind": behind,
        "upstream": head.get("branch.upstream", ""),
        "loose": {
            "count": len(files),
            "oldest": oldest,
            "newest": newest,
            "files": sorted(files)[:MAX_LISTED],
        },
        "unsent": _unsent(path, branches),
        "idle": _idle(path, branches, _default_branch(path, names), now),
        "roadmap": _roadmap(path, files),
    }


class Surveyor:
    """Keeps the latest reading of each checkout and refreshes it on request."""

    def __init__(self, root: Path, look=inspect) -> None:
        self.root = Path(root)
        self.look = look
        self.lock = threading.Lock()
        self.cities: dict[str, dict[str, Any]] = {}

    def survey(
        self, projects: list[Mapping[str, Any]], ids: list[str] | None = None
    ) -> dict[str, Any]:
        """Read the chosen checkouts, or fill in any that have no reading yet."""

        known = {p["id"]: p for p in projects if p.get("path")}
        with self.lock:
            wanted = [
                key
                for key in known
                if (key in ids if ids is not None else key not in self.cities)
            ]
            with ThreadPoolExecutor(WORKERS) as pool:
                for key, city in pool.map(
                    lambda key: (key, self._read(known[key])), wanted
                ):
                    self.cities[key] = city
            for key in self.cities.keys() - known.keys():
                del self.cities[key]
            return {"cities": dict(self.cities)}

    def _read(self, project: Mapping[str, Any]) -> dict[str, Any]:
        at = int(time.time())
        try:
            return {"at": at, **self.look(self.root / project["path"])}
        except (SurveyError, OSError, ValueError) as exc:
            # An unreadable checkout is unknown. It is not finished work.
            return {"at": at, "error": str(exc) or "Could not read this checkout"}
