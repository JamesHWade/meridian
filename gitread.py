"""Run Git commands that only read, and only in the checkout they are given."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

TIMEOUT = 20


class GitError(Exception):
    """A checkout that could not be read this time."""


def git_env(path: Path) -> dict[str, str]:
    """Settings that keep Git to reading this checkout and nothing else."""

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
    return env


def git_command(path: Path, *args: str) -> list[str]:
    return ["git", "-c", "core.fsmonitor=false", "-C", str(path), *args]


def git_bytes(path: Path, *args: str, feed: bytes | None = None) -> bytes:
    try:
        done = subprocess.run(
            git_command(path, *args),
            input=feed,
            stdin=subprocess.DEVNULL if feed is None else None,
            capture_output=True,
            timeout=TIMEOUT,
            env=git_env(path),
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise GitError("Git did not answer") from exc
    if done.returncode:
        raise GitError("Git could not read this checkout")
    return done.stdout


def git(path: Path, *args: str) -> str:
    return git_bytes(path, *args).decode("utf-8", "replace")


def default_ref(path: Path) -> str:
    """The remote's default branch as of the last fetch, or "" with none to read."""

    try:
        head = git(path, "symbolic-ref", "refs/remotes/origin/HEAD").strip()
    except GitError:
        head = ""  # Only a clone records it.
    usual = [f"refs/remotes/origin/{name}" for name in ("main", "master", "develop", "dev")]
    found = git(
        path, "for-each-ref", "--format=%(refname)", *filter(None, [head, *usual])
    ).split()
    return next((ref for ref in (head, *usual) if ref in found), "")
