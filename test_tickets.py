from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

import inventory
import tickets

FOLDER = ".scratch/loop/issues"


def git(path: Path, *args: str) -> str:
    env = {
        **os.environ,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_SYSTEM": os.devnull,
        "GIT_AUTHOR_NAME": "Someone",
        "GIT_AUTHOR_EMAIL": "someone@example.com",
        "GIT_COMMITTER_NAME": "Someone",
        "GIT_COMMITTER_EMAIL": "someone@example.com",
    }
    done = subprocess.run(
        ["git", "-C", str(path), *args],
        check=True,
        capture_output=True,
        text=True,
        env=env,
    )
    return done.stdout


def put(path: Path, number: int, status: str = "ready-for-agent", text: str = "") -> str:
    name = f"{FOLDER}/{number:02}-step.md"
    (path / FOLDER).mkdir(parents=True, exist_ok=True)
    (path / name).write_text(
        f"# Step {number}\n\nStatus: {status}\n\n{text}\n", encoding="utf-8"
    )
    return name


def save(path: Path, message: str = "Update tickets") -> None:
    git(path, "add", "-A")
    git(path, "commit", "-m", message)


def read(path: Path) -> tickets.Board:
    return tickets.read(path, inventory._finished)


def status(board: tickets.Board, name: str) -> str:
    return inventory._ticket_fields(board.files[name])["status"]


@pytest.fixture
def city(tmp_path: Path) -> Path:
    """A checkout with six tickets, all of them on the shared branch too."""

    remote, path = tmp_path / "remote.git", tmp_path / "root" / "city"
    remote.mkdir()
    path.mkdir(parents=True)
    git(remote, "init", "--bare", "-b", "main")
    git(path, "init", "-b", "main")
    for number in range(1, 7):
        put(path, number)
    (path / ".scratch/loop/spec.md").write_text("# The loop\n", encoding="utf-8")
    save(path)
    git(path, "remote", "add", "origin", str(remote))
    git(path, "push", "-u", "origin", "main")
    return path


def move_on(city: Path) -> None:
    """Close, add, drop and edit tickets on the shared branch from elsewhere."""

    other = city.parent.parent / "other"
    git(city.parent, "clone", str(city.parent.parent / "remote.git"), str(other))
    put(other, 1, "closed")
    put(other, 2, text="Edited on the shared branch.")
    (other / f"{FOLDER}/03-step.md").unlink()
    put(other, 4, text="Edited on the shared branch.")
    put(other, 7)
    save(other)
    git(other, "push")
    # Detached maintenance can remove its lock during the read-only snapshot.
    git(city, "fetch", "--no-auto-maintenance")


def test_an_old_checkout_takes_tickets_from_the_shared_branch(city: Path) -> None:
    git(city, "switch", "-c", "side")
    assert read(city).branch == ""
    move_on(city)
    name = f"{FOLDER}/{{:02}}-step.md".format
    put(city, 4, "closed")  # Finished here, and edited there.
    put(city, 5, "ready-for-human")  # Edited only here.
    put(city, 8)  # Not committed anywhere.

    board = read(city)

    assert (board.branch, board.behind) == ("origin/main", 1)
    assert status(board, name(1)) == "closed"
    assert "shared branch" in board.files[name(2)]
    assert name(3) not in board.files
    assert status(board, name(4)) == "closed"
    assert status(board, name(5)) == "ready-for-human"
    assert {name(6), name(7), name(8)} <= board.files.keys()
    assert board.shared == {name(1), name(2), name(7)}

    result = inventory.scan(city.parent)
    tasks = {task["ref"]: task for task in result["tasks"]}
    assert tasks[name(7)]["branch"] == "origin/main"
    assert "branch" not in tasks[name(8)]
    assert result["sources"]["city"]["behind"] == 1
    assert {ticket["ref"] for ticket in result["closed"]} == {name(1), name(4)}


def test_a_project_can_have_tickets_only_on_the_shared_branch(city: Path) -> None:
    git(city, "switch", "--orphan", "empty")
    git(city, "commit", "--allow-empty", "-m", "Start again")
    assert not (city / ".scratch").exists()

    result = inventory.scan(city.parent)

    assert len(result["tasks"]) == 6
    assert result["efforts"][0]["title"] == "The loop"


def test_a_ticket_closed_in_a_worktree_waits_for_its_merge(city: Path) -> None:
    name = f"{FOLDER}/{{:02}}-step.md".format
    tree = city.parent.parent / "tree"
    git(city, "worktree", "add", "-b", "agent/loop", str(tree))
    put(tree, 1, "closed")
    save(tree)
    put(tree, 2, text="- [x] Checked, but not committed")
    assert read(city).awaiting == {name(1): "agent/loop", name(2): "agent/loop"}
    task = inventory.scan(city.parent)["tasks"][0]
    assert (task["ref"], task["awaiting"]) == (name(1), "agent/loop")

    # A merge closes it for everyone.
    git(tree, "checkout", "--", ".")
    git(tree, "push", "origin", "agent/loop:main")
    git(city, "fetch")
    board = read(city)
    assert board.awaiting == {}
    assert status(board, name(1)) == "closed"

    # Reopening it later is not undone by the old branch.
    git(city, "merge", "--ff-only", "origin/main")
    put(city, 1)
    assert read(city).awaiting == {}


def test_a_worktree_without_a_branch_has_nothing_to_merge(city: Path) -> None:
    tree = city.parent.parent / "tree"
    git(city, "worktree", "add", "--detach", str(tree))
    put(tree, 1, "closed")
    save(tree)
    assert read(city).awaiting == {}


def test_reading_leaves_the_checkout_alone(city: Path) -> None:
    move_on(city)

    def contents() -> dict[Path, bytes]:
        return {p: p.read_bytes() for p in city.rglob("*") if p.is_file()}

    before = contents()
    assert read(city).branch == "origin/main"
    assert contents() == before


def test_links_are_never_followed_and_broken_repositories_still_show(
    city: Path, tmp_path: Path
) -> None:
    outside = tmp_path / "outside" / "issues"
    outside.mkdir(parents=True)
    (outside / "01-secret.md").write_text("# Secret\n\nStatus: open\n")
    (city / ".scratch/linked").symlink_to(outside.parent, target_is_directory=True)
    (city / FOLDER / "09-linked.md").symlink_to(outside / "01-secret.md")
    save(city)
    git(city, "push")
    git(city, "reset", "--hard", "HEAD~1")
    assert not [name for name in read(city).files if "linked" in name]

    (city / ".git" / "HEAD").write_text("nonsense\n")
    assert len(read(city).files) == 7
