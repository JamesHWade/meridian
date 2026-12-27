"""Find the current version of each ticket under ``.scratch``.

A checkout can sit on an old branch while its tickets close elsewhere. Three
copies are already on this disk: the checkout, the shared branch as of the last
fetch, and any other worktrees. This compares them and never fetches.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
import re

if __package__:
    from .gitread import GitError, git, git_bytes
else:
    from gitread import GitError, git, git_bytes

SPECS = ("spec.md", "map.md", "PRD.md", "README.md")
_TICKET_RE = re.compile(r"\.scratch/[^/]+/issues/[^/]+\.md", re.IGNORECASE)
_SPEC_RE = re.compile(rf"\.scratch/[^/]+/(?:{'|'.join(map(re.escape, SPECS))})")
_SHARED = ("origin/HEAD", "origin/main", "origin/master")

Finished = Callable[[str], bool]


@dataclass
class Board:
    """The tickets and specs of one project, by path within the checkout."""

    files: dict[str, str]
    # The shared branch, when any file below was read from it.
    branch: str = ""
    behind: int = 0
    shared: set[str] = field(default_factory=set)
    # Tickets another worktree has finished but not merged, with its branch.
    awaiting: dict[str, str] = field(default_factory=dict)


def is_ticket(path: str) -> bool:
    return _TICKET_RE.fullmatch(path) is not None


def read(project: Path, finished: Finished) -> Board:
    here = _checkout(project)
    board = Board(dict(here))
    try:
        ref = _shared_branch(project)
        theirs = _tree(project, ref) if ref else {}
        if not here and not theirs:
            return board
        if ref:
            _catch_up(project, board, ref, theirs, finished)
        _look_across(project, board, ref or "HEAD", finished)
    except GitError:
        # The checkout alone is still worth showing.
        pass
    return board


def _catch_up(
    project: Path, board: Board, ref: str, theirs: dict[str, str], finished: Finished
) -> None:
    """Take what changed on the shared branch since this checkout left it."""

    before = _parting(project, "HEAD", ref)
    changed = [
        path
        for path in sorted(theirs.keys() | before.keys())
        if theirs.get(path) != before.get(path)
    ]
    if not changed:
        return
    blobs = _blobs(project, [tree.get(p) for tree in (theirs, before) for p in changed])
    for path in changed:
        mine = board.files.get(path)
        old, new = blobs.get(before.get(path)), blobs.get(theirs.get(path))
        if _same(mine, new):
            continue
        if not _same(mine, old):
            # Both sides changed it. A finished copy stands, and so does a copy
            # the shared branch dropped while it was being edited here.
            if new is None or (mine is not None and finished(mine)):
                continue
        if new is None:
            del board.files[path]
        else:
            board.files[path] = new
            board.shared.add(path)
    if board.shared:
        board.branch = ref
        board.behind = int(git(project, "rev-list", "--count", f"HEAD..{ref}"))


def _look_across(project: Path, board: Board, ref: str, finished: Finished) -> None:
    """Find open tickets that another worktree has already finished."""

    for tree, branch in _worktrees(project):
        news = [
            path
            for path, text in _checkout(tree).items()
            if is_ticket(path)
            and path in board.files
            and path not in board.awaiting
            and finished(text)
            and not finished(board.files[path])
        ]
        if not news:
            continue
        try:
            before = _parting(tree, "HEAD", ref)
            blobs = _blobs(tree, [before.get(path) for path in news])
        except GitError:
            continue
        for path in news:
            old = blobs.get(before.get(path))
            # A ticket that was reopened later looks finished on old branches.
            if old is None or not finished(old):
                board.awaiting[path] = branch


def _checkout(project: Path) -> dict[str, str]:
    scratch = project / ".scratch"
    found: dict[str, str] = {}
    for feature in _entries(scratch):
        if not feature.is_dir():
            continue
        specs = [feature / name for name in SPECS]
        for path in (*specs, *_entries(feature / "issues")):
            name = path.relative_to(project).as_posix()
            if not (is_ticket(name) or path in specs):
                continue
            try:
                if path.is_symlink() or not path.is_file():
                    continue
                found[name] = path.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
    return found


def _entries(folder: Path) -> list[Path]:
    """List a real folder. A link could lead outside the project."""

    try:
        if folder.is_symlink() or folder.is_junction() or not folder.is_dir():
            return []
        entries = sorted(folder.iterdir(), key=lambda item: item.name.casefold())
    except OSError:
        return []
    return [
        entry for entry in entries if not entry.is_symlink() and not entry.is_junction()
    ]


def _shared_branch(project: Path) -> str:
    refs = [f"refs/remotes/{name}" for name in _SHARED]
    # An unset origin/HEAD is normal, so list what exists instead of asking.
    listed = git(
        project, "for-each-ref", "--format=%(refname)%00%(symref:short)", *refs
    )
    found = dict(line.split("\0") for line in listed.splitlines())
    for ref in refs:
        if ref in found:
            return found[ref] or ref.removeprefix("refs/remotes/")
    return ""


def _parting(project: Path, one: str, other: str) -> dict[str, str]:
    """The tickets as they stood when two branches last agreed."""

    try:
        base = git(project, "merge-base", one, other).strip()
    except GitError:
        return {}
    return _tree(project, base)


def _tree(project: Path, rev: str) -> dict[str, str]:
    found: dict[str, str] = {}
    listed = git(project, "ls-tree", "-r", "-z", "--full-tree", rev, "--", ".scratch")
    for entry in filter(None, listed.split("\0")):
        about, _, path = entry.partition("\t")
        mode, kind, blob = about.split(" ")
        if kind != "blob" or mode == "120000":
            continue
        if is_ticket(path) or _SPEC_RE.fullmatch(path):
            found[path] = blob
    return found


def _blobs(project: Path, names: list[str | None]) -> dict[str | None, str]:
    wanted = sorted({name for name in names if name})
    if not wanted:
        return {}
    raw = git_bytes(
        project, "cat-file", "--batch", feed="".join(f"{n}\n" for n in wanted).encode()
    )
    found: dict[str | None, str] = {}
    at = 0
    for name in wanted:
        end = raw.index(b"\n", at)
        header = raw[at:end].split(b" ")
        at = end + 1
        if len(header) != 3:
            raise GitError("Git is missing part of this branch")
        size = int(header[2])
        found[name] = raw[at : at + size].decode("utf-8", "replace")
        at += size + 1
    return found


def _worktrees(project: Path) -> list[tuple[Path, str]]:
    found: list[tuple[Path, str]] = []
    own = project.resolve()
    for block in git(project, "worktree", "list", "--porcelain").split("\n\n"):
        about = dict(
            line.partition(" ")[::2] for line in block.splitlines() if line.strip()
        )
        path = Path(about.get("worktree", ""))
        if "prunable" in about or "bare" in about or not path.is_absolute():
            continue
        if path.is_dir() and path.resolve() != own:
            # Without a branch there is nothing left to merge.
            if branch := about.get("branch", "").removeprefix("refs/heads/"):
                found.append((path, branch))
    return found


def _same(one: str | None, other: str | None) -> bool:
    if one is None or other is None:
        return one is other
    return one.replace("\r\n", "\n") == other.replace("\r\n", "\n")
