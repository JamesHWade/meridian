"""Read-only survey of local checkouts: what is loose, unsent, unfinished, quiet
or without a plan.

Everything here comes from Git commands that only read. The survey never
fetches, so "behind" means behind the last fetch. The game decides what a
finding is worth. This module only reports what is on disk.
"""

from __future__ import annotations

import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Mapping

if __package__:
    from . import lockfiles, roadmap
    from .gitread import GitError as SurveyError
    from .gitread import default_ref
    from .gitread import git as _git
else:
    import lockfiles
    import roadmap
    from gitread import GitError as SurveyError
    from gitread import default_ref
    from gitread import git as _git

DAY = 86400
WEEKS = 12
IDLE_DAYS = 30
STASH_DAYS = 14
LARGE_BLOB_BYTES = 5 * 1024 * 1024
MAX_LISTED = 12
MAX_TRACKED = 200
MAX_STAT = 400
MAX_CONFLICT_SCAN = 400
MAX_CONFLICT_BYTES = 8 * 1024 * 1024
WORKERS = 8

# Tickets under .scratch already appear in the game as tasks.
_IGNORED = (".scratch/", ".DS_Store")

_JUNK_NAMES = frozenset(
    {
        ".ds_store",
        "thumbs.db",
        "desktop.ini",
        ".rhistory",
        ".rdata",
        ".rprofile.swp",
    }
)
_JUNK_SUFFIXES = (".pyc", ".pyo", ".swp", ".swo")
_JUNK_PARTS = frozenset({"__pycache__", ".ipynb_checkpoints", ".rproj.user"})
_SECRET_EXACT = frozenset(
    {
        ".env",
        ".env.local",
        ".env.production",
        ".env.development",
        "id_rsa",
        "id_dsa",
        "id_ecdsa",
        "id_ed25519",
        "credentials.json",
        "secrets.json",
    }
)
_SECRET_SUFFIXES = (".pem", ".key", ".p12", ".pfx")
_SECRET_SAFE_HINTS = frozenset(
    "example examples sample samples template templates fixture fixtures test tests testing testdata mock mocks".split()
)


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
            "%(upstream)",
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
        if len(cells) != 7:
            continue
        name, at, upstream, remote, track, worktree, subject = cells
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
                "upstreamRef": remote,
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


def _waiting(path: Path, branch: dict[str, Any]) -> list[int]:
    """When each commit that no remote branch has was made.

    Being ahead of the branch it tracks is not enough. The commits may be on
    another remote branch, or there already as a rewritten copy.
    """

    here, there = f"refs/heads/{branch['name']}", branch["upstreamRef"]
    log = ("log", "--format=%H %ct")
    rows = _git(path, *log, here, f"^{there}", "--not", "--remotes", "--").splitlines()
    if rows and branch["behind"]:
        trees = [_git(path, "rev-parse", f"{ref}^{{tree}}") for ref in (here, there)]
        if trees[0] == trees[1]:
            return []
        try:
            # Git compares the two sides, so nothing else can be left out here.
            alike = ("--no-merges", "--cherry-pick", "--right-only", f"{there}...{here}")
            new = set(_git(path, *log, *alike, "--").splitlines())
            # It never compares merges. One counts when it holds text that neither
            # side had, such as a settled conflict. Leave the player's tools out of it.
            diff = ("--merges", "--cc", "--no-textconv", "--no-ext-diff", "--format=%x00%H %ct")
            merges = _git(path, "log", *diff, here, f"^{there}", "--not", "--remotes", "--")
            for merge in merges.split("\0"):
                row, _, text = merge.partition("\n")
                if text.strip():
                    new.add(row)
            rows = [row for row in rows if row in new]
        except SurveyError:
            pass  # Too much to compare, so count them all.
    return [int(row.partition(" ")[2]) for row in rows]


def _unsent(path: Path, branches: list[dict[str, Any]]) -> dict[str, Any]:
    ahead = [b for b in branches if b["ahead"]]
    home = default_ref(path) if ahead else ""
    rows: list[dict[str, Any]] = []
    aside: list[dict[str, Any]] = []
    since = 0
    for branch in ahead:
        name, upstream = branch["name"], branch["upstream"]
        times = _waiting(path, branch)
        if not times:
            # An errand may still be open for this branch, so say why it went quiet.
            on_remote = not _git(
                path, "log", "-1", "--format=%h", f"refs/heads/{name}", "--not", "--remotes", "--"
            )
            why = "sent" if on_remote else "same"
            aside.append({"name": name, "count": branch["ahead"], "why": why})
            continue
        since = min(since or min(times), *times)
        if branch["ahead"] > len(times):
            # Older versions counted these too, so their errands ask for too much.
            aside.append({"name": name, "count": branch["ahead"] - len(times), "why": "part"})
        row: dict[str, Any] = {"name": name, "count": len(times)}
        remote = branch["upstreamRef"].startswith("refs/remotes/")
        copy = upstream.partition("/")[2] == name
        # A branch that tracks the default one falls behind as that moves on. That
        # doesn't make them two copies of the same work.
        apart = remote and branch["behind"] and (copy or branch["upstreamRef"] != home)
        if apart or (remote and not copy):
            row["tracks"] = upstream
        if apart:
            row["behind"] = branch["behind"]
            if home and branch["upstreamRef"] != home and _git(
                path, "for-each-ref", f"--merged={home}", "--format=%(refname)", branch["upstreamRef"]
            ):
                row["merged"] = True
        rows.append(row)
    return {
        "count": sum(row["count"] for row in rows),
        "since": since,
        "branches": rows[:MAX_LISTED],
        "aside": aside[:MAX_TRACKED],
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
            for b in old[:MAX_TRACKED]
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


def _stashes(path: Path) -> dict[str, Any]:
    """Read-only list of Git stashes and their timestamps."""

    raw = _git(path, "stash", "list", "--format=%ct%x09%gd%x09%gs")
    items: list[dict[str, Any]] = []
    for line in raw.splitlines():
        parts = line.split("\t", 2)
        if len(parts) != 3 or not parts[0].isdigit():
            continue
        items.append(
            {
                "at": int(parts[0]),
                "ref": parts[1],
                "subject": parts[2][:120],
            }
        )
    items.sort(key=lambda item: item["at"])  # The oldest matter most.
    since = items[0]["at"] if items else 0
    return {"count": len(items), "since": since, "items": items[:MAX_LISTED]}


def _tracked_files(path: Path) -> list[str]:
    # A failure must reach the survey. An empty list would read as "all clean".
    raw = _git(path, "ls-files", "-z")
    return [name for name in raw.split("\0") if name]


def _is_junk(name: str) -> bool:
    parts = Path(name).parts
    low_name = Path(name).name.lower()
    if low_name in _JUNK_NAMES or low_name.endswith(_JUNK_SUFFIXES):
        return True
    return any(part.lower() in _JUNK_PARTS for part in parts[:-1])


def _is_secret_filename(name: str) -> bool:
    parts = [part.lower() for part in Path(name).parts]
    # Whole words only: "latest" is not a test.
    if any(word in _SECRET_SAFE_HINTS for part in parts for word in re.split(r"[^a-z0-9]+", part)):
        return False
    low_name = parts[-1] if parts else ""
    if low_name in _SECRET_EXACT:
        return True
    if low_name.startswith(".env.") and not low_name.endswith(
        (".example", ".sample", ".template", ".dist")
    ):
        return True
    return low_name.endswith(_SECRET_SUFFIXES)


def _prunable_worktrees(path: Path) -> list[str]:
    raw = _git(path, "worktree", "list", "--porcelain")
    stale: list[str] = []
    current = ""
    for line in raw.splitlines():
        if line.startswith("worktree "):
            current = line[9:].strip()
        elif line.startswith("prunable") and current:
            stale.append(Path(current).name or current)
            current = ""
        elif not line.strip():
            current = ""
    return stale


def _large_blobs(path: Path) -> list[dict[str, Any]]:
    raw = _git(path, "ls-tree", "-r", "-l", "-z", "HEAD")
    large: list[dict[str, Any]] = []
    for entry in raw.split("\0"):
        if not entry:
            continue
        meta, _, name = entry.partition("\t")
        if not name:
            continue
        cols = meta.split()
        if len(cols) < 4 or not cols[3].isdigit():
            continue
        size = int(cols[3])
        if size >= LARGE_BLOB_BYTES:
            large.append({"path": name, "bytes": size})
    large.sort(key=lambda item: item["bytes"], reverse=True)
    return large


def _detritus(path: Path, tracked: list[str], committed: bool) -> dict[str, Any] | None:
    junk = sorted(name for name in tracked if _is_junk(name))
    try:
        large = _large_blobs(path) if committed else []
    except SurveyError:
        # A partial clone may never list its sizes. Leave this unknown and keep
        # the rest of the survey.
        return None
    worktrees = _prunable_worktrees(path)
    drift = lockfiles.lockfile_drift(path)
    total = len(junk) + len(large) + len(worktrees) + len(drift)
    return {
        "count": total,
        "files": junk[:MAX_TRACKED],
        "large": large[:MAX_LISTED],
        "worktrees": worktrees[:MAX_LISTED],
        "drift": drift,
    }


def _secrets(tracked: list[str]) -> dict[str, Any]:
    flagged = sorted(name for name in tracked if _is_secret_filename(name))
    return {"count": len(flagged), "files": flagged[:MAX_LISTED]}


def _has_markers(sample: bytes) -> bool:
    """Find the three conflict markers in order, in time linear to the file."""

    text, at = b"\n" + sample.replace(b"\r\n", b"\n"), 0
    for marker in (b"\n<<<<<<< ", b"\n=======\n", b"\n>>>>>>> "):
        at = text.find(marker, at)
        if at < 0:
            return False
    return True


def _scan(path: Path, names: list[str]) -> tuple[list[str], list[str]]:
    """Sort files into those with conflict markers and those not read in full."""

    marked: list[str] = []
    unread = names[MAX_CONFLICT_SCAN:]
    for name in names[:MAX_CONFLICT_SCAN]:
        if name.endswith("/"):
            continue  # Another repository, which is not this city's work.
        target = path / name
        try:
            if not target.is_file() or target.is_symlink():
                continue
            with target.open("rb") as handle:
                head = handle.read(4096)
                if b"\x00" in head:
                    continue
                sample = head + handle.read(MAX_CONFLICT_BYTES)
                partial = bool(handle.read(1))
        except OSError:
            unread.append(name)
            continue
        if _has_markers(sample):
            marked.append(name)
        elif partial:
            unread.append(name)
    return marked, unread


def _conflicts(path: Path, loose: list[str]) -> dict[str, Any] | None:
    """Unfinished merges and conflict markers, or None when files went unread."""

    state = ""
    git_dir = Path(_git(path, "rev-parse", "--git-dir").strip())
    try:
        if not git_dir.is_absolute():
            git_dir = path / git_dir
        if (git_dir / "MERGE_HEAD").exists():
            state = "merge"
        elif (git_dir / "REBASE_HEAD").exists() or (git_dir / "rebase-merge").exists() or (git_dir / "rebase-apply").exists():
            state = "rebase"
        elif (git_dir / "CHERRY_PICK_HEAD").exists():
            state = "cherry-pick"
    except OSError as exc:
        raise SurveyError("Could not read this checkout") from exc

    # Status names an untracked directory without listing what is inside it.
    names = [name for name in loose if not name.endswith("/")]
    folders = [name for name in loose if name.endswith("/")]
    if folders:
        inside = _git(path, "--literal-pathspecs", "ls-files", "--others", "--exclude-standard", "-z", "--", *folders[:MAX_CONFLICT_SCAN])
        names += [name for name in inside.split("\0") if name and Path(name).name not in _IGNORED]

    marked, skipped = _scan(path, names)
    unread = bool(skipped) or len(folders) > MAX_CONFLICT_SCAN
    if unread and not marked and not state:
        return None
    return {
        "count": len(marked) + (1 if state and not marked else 0),
        "state": state,
        "files": marked,
    }


def _coauthors(path: Path, email: str) -> int:
    try:
        raw = _git(path, "log", "-n", "200", "--format=%ae%n%(trailers:key=Co-authored-by,valueonly)")
    except SurveyError:
        return 0
    others: set[str] = set()
    for line in raw.splitlines():
        low = line.strip().lower()
        if not low:
            continue
        if "<" in low and ">" in low:
            low = low.split("<", 1)[1].split(">", 1)[0].strip()
        if "@" not in low or low == email or "noreply.github.com" in low and email and email.split("@")[0] in low:
            continue
        if low == "noreply@anthropic.com" or "bot]" in low or low.endswith("[bot]@users.noreply.github.com"):
            continue
        others.add(low)
    return len(others)


def _hygiene(path: Path, tracked: list[str], email: str) -> dict[str, Any]:
    root_names = {Path(name).name.lower() for name in tracked if "/" not in name}
    all_low = {name.lower() for name in tracked}
    packages = lockfiles.detect_packages(path)
    locks = lockfiles.read_lockfiles(path)
    return {
        "readme": any(n.startswith("readme") for n in root_names),
        "license": any(n.startswith(("license", "copying")) for n in root_names),
        "gitignore": ".gitignore" in root_names,
        "contributing": any(
            name.endswith("contributing.md") for name in all_low
        ),
        "packages": packages,
        "lockfiles": locks["files"],
        "coauthors": _coauthors(path, email),
        "posts": lockfiles.detect_blog_posts(path, limit=4),
    }


def _fork_status(path: Path, default: str) -> dict[str, Any] | None:
    """Read-only divergence against a local ``upstream`` remote, if configured."""
    if not default:
        return None
    upstream_ref = ""
    try:
        ref = _git(path, "symbolic-ref", "--short", "refs/remotes/upstream/HEAD").strip()
        if ref:
            upstream_ref = f"refs/remotes/{ref}"
    except SurveyError:
        pass
    if not upstream_ref:
        try:
            refs = set(
                _git(path, "for-each-ref", "--format=%(refname)", "refs/remotes/upstream").split()
            )
        except SurveyError:
            return None
        for candidate in ("main", "master", default):
            full = f"refs/remotes/upstream/{candidate}"
            if full in refs:
                upstream_ref = full
                break
    if not upstream_ref:
        return None
    try:
        counts = _git(
            path,
            "rev-list",
            "--left-right",
            "--count",
            f"refs/heads/{default}...{upstream_ref}",
        ).split()
    except SurveyError:
        return None
    if len(counts) != 2 or not (counts[0].isdigit() and counts[1].isdigit()):
        return None
    return {
        "remote": "upstream",
        "ref": upstream_ref.removeprefix("refs/remotes/"),
        "ahead": int(counts[0]),
        "behind": int(counts[1]),
    }


def inspect(path: Path, now: int | None = None) -> dict[str, Any]:
    """Describe one checkout."""

    now = int(time.time()) if now is None else now
    email, remote = _config(path)
    files, head = _status(path)
    oldest, newest = _touched(path, files)
    branches = _branches(path)
    names = {b["name"] for b in branches}
    default = _default_branch(path, names)
    current = head.get("branch.head", "")
    behind = next((b["behind"] for b in branches if b["name"] == current), 0)
    tracked = _tracked_files(path)
    fork = _fork_status(path, default)
    return {
        **_history(path, email, now),
        "branch": "" if current == "(detached)" else current,
        "remote": remote,
        "behind": behind,
        "upstream": head.get("branch.upstream", ""),
        **({"fork": fork} if fork else {}),
        "loose": {
            "count": len(files),
            "oldest": oldest,
            "newest": newest,
            "files": sorted(files)[:MAX_TRACKED],
        },
        "unsent": _unsent(path, branches),
        "idle": _idle(path, branches, default, now),
        "stashes": _stashes(path),
        "detritus": _detritus(path, tracked, head.get("branch.oid") != "(initial)"),
        "secrets": _secrets(tracked),
        "conflicts": _conflicts(path, files),
        "hygiene": _hygiene(path, tracked, email),
        "roadmap": _roadmap(path, files),
    }


class Surveyor:
    """Keeps the latest reading of each checkout and refreshes it on request."""

    def __init__(self, root: Path, look=inspect) -> None:
        self.root = Path(root)
        self.look = look
        self.lock = threading.Lock()
        self.cities: dict[str, dict[str, Any]] = {}
        self.marked: dict[str, list[str]] = {}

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
                self.marked.pop(key, None)
            return {"cities": dict(self.cities)}

    def _recheck(self, key: str, path: Path, city: dict[str, Any]) -> None:
        """Look again at files that held conflict markers, even once committed."""

        found = city.get("conflicts")
        if found is None:
            return
        old = [name for name in self.marked.get(key, []) if name not in found["files"]]
        marked, unread = _scan(path, old)
        files = found["files"] + marked
        # A file that went unread is remembered until it is read and clean.
        self.marked[key] = files + unread
        if marked:
            city["conflicts"] = {**found, "count": len(files), "files": files}
        elif unread and not found["count"]:
            city["conflicts"] = None

    def _read(self, project: Mapping[str, Any]) -> dict[str, Any]:
        at = int(time.time())
        try:
            path = self.root / project["path"]
            city = self.look(path)
            self._recheck(project["id"], path, city)
            return {"at": at, **city}
        except (SurveyError, OSError, ValueError) as exc:
            # An unreadable checkout is unknown. It is not finished work.
            return {"at": at, "error": str(exc) or "Could not read this checkout"}
