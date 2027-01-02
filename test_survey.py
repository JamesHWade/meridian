from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

import survey

NOW = 1_790_000_000
DAY = survey.DAY
ME = "player@example.com"


def git(path: Path, *args: str, days: float = 0, author: str = ME) -> None:
    when = f"{int(NOW - days * DAY)} +0000"
    env = {
        **os.environ,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_SYSTEM": os.devnull,
        # A commit can start maintenance that removes its lock mid-snapshot.
        "GIT_CONFIG_COUNT": "1",
        "GIT_CONFIG_KEY_0": "maintenance.auto",
        "GIT_CONFIG_VALUE_0": "false",
        "GIT_AUTHOR_NAME": "Someone",
        "GIT_AUTHOR_EMAIL": author,
        "GIT_AUTHOR_DATE": when,
        "GIT_COMMITTER_NAME": "Someone",
        "GIT_COMMITTER_EMAIL": author,
        "GIT_COMMITTER_DATE": when,
    }
    subprocess.run(
        ["git", "-C", str(path), *args], check=True, capture_output=True, env=env
    )


def commit(path: Path, name: str, days: float, author: str = ME) -> None:
    (path / name).write_text(name, encoding="utf-8")
    git(path, "add", "-A")
    git(path, "commit", "-m", f"Add {name}", days=days, author=author)


@pytest.fixture
def city(tmp_path: Path) -> Path:
    path = tmp_path / "city"
    path.mkdir()
    git(path, "init", "-b", "main")
    git(path, "config", "user.email", ME)
    return path


def with_remote(city: Path) -> Path:
    remote = city.parent / "remote.git"
    remote.mkdir()
    git(remote, "init", "--bare", "-b", "main")
    git(city, "remote", "add", "origin", str(remote))
    git(city, "push", "-u", "origin", "main")
    return remote


def test_history_separates_your_commits_from_everyone_elses(city: Path) -> None:
    commit(city, "a", 200)
    commit(city, "b", 20)
    commit(city, "c", 3, author="other@example.com")
    result = survey.inspect(city, NOW)
    assert result["last"] == NOW - 3 * DAY
    assert result["mine"] == NOW - 20 * DAY
    assert sum(result["weeks"]) == 2
    assert result["weeks"][-1] == 1 and result["weeks"][-3] == 1
    assert result["remote"] is False


def test_an_old_visit_is_found_outside_the_twelve_weeks(city: Path) -> None:
    commit(city, "a", 300)
    commit(city, "b", 100, author="not-player@example.com")
    result = survey.inspect(city, NOW)
    assert result["last"] == NOW - 100 * DAY
    # A longer address that contains yours is still someone else.
    assert result["mine"] == NOW - 300 * DAY


def test_loose_files_report_names_and_ages_but_skip_the_tracker(city: Path) -> None:
    commit(city, "kept", 5)
    commit(city, "renamed", 5)
    git(city, "mv", "renamed", "new name")
    (city / "kept").write_text("changed", encoding="utf-8")
    (city / "drafts").mkdir()
    (city / "drafts" / "note").write_text("x", encoding="utf-8")
    (city / ".DS_Store").write_text("x", encoding="utf-8")
    (city / ".scratch" / "f" / "issues").mkdir(parents=True)
    (city / ".scratch" / "f" / "issues" / "01.md").write_text("x", encoding="utf-8")
    for name, days in {"kept": 9, "new name": 6, "drafts": 4, "drafts/note": 4}.items():
        os.utime(city / name, (NOW - days * DAY,) * 2)
    loose = survey.inspect(city, NOW)["loose"]
    assert loose["files"] == ["drafts/", "kept", "new name"]
    assert loose["count"] == 3
    assert loose["oldest"] == NOW - 9 * DAY
    assert loose["newest"] == NOW - 4 * DAY


def test_unsent_and_behind_follow_the_remote(city: Path) -> None:
    commit(city, "a", 30)
    with_remote(city)
    commit(city, "b", 8)
    commit(city, "c", 2)
    result = survey.inspect(city, NOW)
    assert result["unsent"] == {
        "count": 2,
        "since": NOW - 8 * DAY,
        "branches": [{"name": "main", "count": 2}],
        "aside": [],
    }
    git(city, "push")
    assert survey.inspect(city, NOW)["unsent"]["count"] == 0
    git(city, "reset", "--hard", "HEAD~2")
    result = survey.inspect(city, NOW)
    assert (result["behind"], result["upstream"]) == (2, "origin/main")


def test_commits_any_remote_branch_already_has_are_not_unsent(city: Path) -> None:
    commit(city, "a", 30)
    with_remote(city)
    git(city, "checkout", "-b", "narration", "--track", "origin/main")
    commit(city, "b", 8)
    found = survey.inspect(city, NOW)["unsent"]
    # A plain push would go to main, so say what this branch tracks.
    assert found["branches"] == [{"name": "narration", "count": 1, "tracks": "origin/main"}]
    assert found["aside"] == []
    git(city, "push", "origin", "narration")
    found = survey.inspect(city, NOW)["unsent"]
    # It is still ahead of main, but nothing is left to send.
    assert (found["count"], found["since"], found["branches"]) == (0, 0, [])
    assert found["aside"] == [{"name": "narration", "count": 1, "why": "sent"}]


def test_a_branch_whose_remote_copy_moved_on_says_so(city: Path) -> None:
    commit(city, "a", 30)
    with_remote(city)
    git(city, "checkout", "-b", "harbor")
    commit(city, "draft", 9)
    git(city, "push", "-u", "origin", "harbor")
    # Someone finished the branch elsewhere, on a rewritten copy of it.
    git(city, "reset", "--hard", "main")
    commit(city, "final", 6)
    commit(city, "extra", 5)
    git(city, "push", "--force", "origin", "harbor")
    git(city, "reset", "--hard", "main")
    commit(city, "draft", 4)
    found = survey.inspect(city, NOW)["unsent"]
    assert found["branches"] == [
        {"name": "harbor", "count": 1, "tracks": "origin/harbor", "behind": 2}
    ]
    # The copy in main may be a newer version of this, which only a person can tell.
    git(city, "push", "origin", "origin/harbor:main")
    found = survey.inspect(city, NOW)["unsent"]
    assert found["branches"] == [
        {"name": "harbor", "count": 1, "tracks": "origin/harbor", "behind": 2, "merged": True}
    ]


def test_a_rebased_commit_the_remote_already_has_is_not_unsent(city: Path) -> None:
    commit(city, "a", 30)
    with_remote(city)
    git(city, "checkout", "-b", "harbor")
    commit(city, "b", 9)
    git(city, "push", "-u", "origin", "harbor")
    git(city, "reset", "--hard", "main")
    commit(city, "other", 6)
    commit(city, "b", 5)
    found = survey.inspect(city, NOW)["unsent"]
    assert found["branches"] == [
        {"name": "harbor", "count": 1, "tracks": "origin/harbor", "behind": 1}
    ]
    assert found["since"] == NOW - 6 * DAY
    # An older version counted both, so say how many it should not have.
    assert found["aside"] == [{"name": "harbor", "count": 1, "why": "part"}]


def test_a_rewritten_branch_with_the_same_files_has_nothing_to_send(city: Path) -> None:
    commit(city, "a", 30)
    with_remote(city)
    git(city, "checkout", "-b", "harbor")
    commit(city, "b", 9)
    git(city, "push", "-u", "origin", "harbor")
    git(city, "commit", "--amend", "-m", "Say it better", days=4)
    found = survey.inspect(city, NOW)["unsent"]
    assert (found["count"], found["branches"]) == (0, [])
    assert found["aside"] == [{"name": "harbor", "count": 1, "why": "same"}]


def test_a_merge_counts_only_when_it_holds_work_of_its_own(city: Path) -> None:
    commit(city, "a", 30)
    with_remote(city)
    git(city, "checkout", "-b", "tide")
    commit(city, "t", 12)
    git(city, "push", "-u", "origin", "tide")
    git(city, "checkout", "-b", "harbor", "main")
    commit(city, "b", 9)
    git(city, "push", "-u", "origin", "harbor")
    # The remote copy moves on without this one.
    git(city, "checkout", "--detach")
    commit(city, "other", 7)
    git(city, "push", "origin", "HEAD:harbor")
    git(city, "checkout", "harbor")
    git(city, "merge", "--no-ff", "-m", "Bring in the tide", "tide", days=6)
    found = survey.inspect(city, NOW)["unsent"]
    # Both halves are on the remote, and joining them wrote nothing new.
    assert (found["count"], found["aside"]) == (0, [{"name": "harbor", "count": 2, "why": "same"}])
    (city / "only-here").write_text("x", encoding="utf-8")
    git(city, "add", "-A")
    git(city, "commit", "--amend", "--no-edit", days=5)
    found = survey.inspect(city, NOW)["unsent"]
    assert found["branches"] == [
        {"name": "harbor", "count": 1, "tracks": "origin/harbor", "behind": 1}
    ]


def test_work_past_a_merged_remote_branch_is_still_unsent(city: Path) -> None:
    commit(city, "a", 30)
    with_remote(city)
    git(city, "checkout", "-b", "harbor")
    commit(city, "b", 9)
    git(city, "push", "-u", "origin", "harbor", "harbor:main")
    commit(city, "c", 4)
    found = survey.inspect(city, NOW)["unsent"]
    assert found["branches"] == [{"name": "harbor", "count": 1}]
    # A branch that tracks main has to be judged by its own commits, however far main moves.
    git(city, "checkout", "-b", "prototype", "--track", "origin/main")
    commit(city, "p", 3)
    git(city, "push", "origin", "harbor:main")
    found = survey.inspect(city, NOW)["unsent"]
    assert found["branches"] == [{"name": "prototype", "count": 1, "tracks": "origin/main"}]


def test_a_default_branch_that_split_from_its_remote_says_so(city: Path) -> None:
    commit(city, "a", 30)
    with_remote(city)
    git(city, "checkout", "--detach")
    commit(city, "theirs", 6)
    git(city, "push", "origin", "HEAD:main")
    git(city, "checkout", "main")
    commit(city, "mine", 4)
    found = survey.inspect(city, NOW)["unsent"]
    assert found["branches"] == [
        {"name": "main", "count": 1, "tracks": "origin/main", "behind": 1}
    ]


def test_idle_branches_skip_the_default_current_and_recent_ones(city: Path) -> None:
    commit(city, "a", 400)
    git(city, "branch", "merged")
    git(city, "switch", "-c", "stale")
    commit(city, "b", 90)
    git(city, "switch", "-c", "recent", "main")
    commit(city, "c", 2)
    git(city, "switch", "-c", "current", "main")
    idle = survey.inspect(city, NOW)["idle"]
    assert [(b["name"], b["merged"]) for b in idle["branches"]] == [
        ("merged", True),
        ("stale", False),
    ]
    assert idle["count"] == 2


def test_many_old_branches_and_loose_files_are_tracked_beyond_display_limit(
    city: Path,
) -> None:
    commit(city, "a", 400)
    for idx in range(15):
        git(city, "branch", f"old-{idx:02d}")
        (city / f"loose-{idx:02d}.txt").write_text("x", encoding="utf-8")
    result = survey.inspect(city, NOW)
    assert result["idle"]["count"] == 15
    assert len(result["idle"]["branches"]) == 15
    assert result["loose"]["count"] == 15
    assert len(result["loose"]["files"]) == 15


def test_the_roadmap_reports_its_last_change_and_skips_ignored_copies(
    city: Path,
) -> None:
    (city / "docs").mkdir()
    (city / ".gitignore").write_text("docs/\n", encoding="utf-8")
    (city / "docs" / "ROADMAP.md").write_text("# Built copy\n", encoding="utf-8")
    commit(city, "a", 60)
    assert survey.inspect(city, NOW)["roadmap"] is None

    plan = city / "roadmap.md"
    plan.write_text("# Plan\n\n## Next: berths\n", encoding="utf-8")
    os.utime(plan, (NOW - DAY,) * 2)
    found = survey.inspect(city, NOW)["roadmap"]
    assert (found["path"], found["at"], found["draft"]) == (
        "roadmap.md",
        NOW - DAY,
        True,
    )

    commit(city, "b", 40)
    commit(city, "c", 2)
    found = survey.inspect(city, NOW)["roadmap"]
    assert (found["at"], found["draft"]) == (NOW - 40 * DAY, False)
    assert found["parts"] == {"next": "Next: berths"}


def test_an_empty_repository_is_quiet_rather_than_broken(city: Path) -> None:
    (city / "draft").write_text("x", encoding="utf-8")
    result = survey.inspect(city, NOW)
    assert (result["last"], result["mine"]) == (0, 0)
    assert result["loose"]["count"] == 1
    assert result["idle"]["count"] == result["unsent"]["count"] == 0


def test_the_survey_changes_nothing(city: Path) -> None:
    (city / "roadmap.md").write_text("# Plan\n", encoding="utf-8")
    commit(city, "a", 5)
    with_remote(city)
    commit(city, "b", 1)
    os.utime(city / "a")  # A stale stat would tempt Git to rewrite its index.

    def contents() -> dict[Path, bytes]:
        return {p: p.read_bytes() for p in sorted(city.rglob("*")) if p.is_file()}

    before = contents()
    survey.inspect(city, NOW)
    assert contents() == before


def test_surveyor_reads_once_then_only_what_is_asked(tmp_path: Path) -> None:
    calls: list[str] = []

    def look(path: Path) -> dict:
        calls.append(path.name)
        if path.name == "broken":
            raise survey.SurveyError("Git could not read this checkout")
        return {"last": len(calls)}

    projects = [{"id": n, "path": n} for n in ("a", "b", "broken")]
    surveyor = survey.Surveyor(tmp_path, look)
    first = surveyor.survey(projects)["cities"]
    assert sorted(calls) == ["a", "b", "broken"]
    assert first["broken"]["error"] == "Git could not read this checkout"
    surveyor.survey(projects)
    assert len(calls) == 3
    surveyor.survey(projects, ["b", "unknown", "../outside"])
    assert calls[3:] == ["b"]
    assert "a" not in surveyor.survey(projects[1:])["cities"]


def test_a_broken_checkout_does_not_borrow_the_repository_around_it(
    city: Path,
) -> None:
    commit(city, "a", 5)
    inner = city / "inner"
    (inner / ".git").mkdir(parents=True)
    with pytest.raises(survey.SurveyError):
        survey.inspect(inner, NOW)


def test_detritus_stashes_secrets_conflicts_and_hygiene_are_read_only(city: Path) -> None:
    (city / "README.md").write_text("# City\n", encoding="utf-8")
    (city / ".DS_Store").write_text("junk", encoding="utf-8")
    (city / ".env").write_text("API_KEY=do_not_read_me", encoding="utf-8")
    (city / ".env.example").write_text("API_KEY=example", encoding="utf-8")
    commit(city, "a.py", 40)
    commit(city, "b.py", 10, author="colleague@example.com")

    # Create an old stash.
    (city / "a.py").write_text("stashed change", encoding="utf-8")
    git(city, "stash", "push", "-m", "old experiment", days=20)

    # Create a loose file with conflict markers.
    (city / "conflict.txt").write_text(
        "<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> branch\n", encoding="utf-8"
    )

    result = survey.inspect(city, NOW)
    assert result["detritus"]["files"] == [".DS_Store"]
    assert result["detritus"]["count"] >= 1
    assert result["secrets"]["files"] == [".env"]
    assert ".env.example" not in result["secrets"]["files"]
    assert result["stashes"]["count"] == 1
    assert result["stashes"]["since"] == NOW - 20 * DAY
    assert result["conflicts"]["files"] == ["conflict.txt"]
    assert result["conflicts"]["count"] == 1
    assert result["hygiene"]["readme"] is True
    assert result["hygiene"]["coauthors"] == 1



@pytest.mark.parametrize("command", ["ls-files", "stash", "worktree"])
def test_a_failed_read_is_an_error_not_a_clean_checkout(city: Path, monkeypatch, command: str) -> None:
    real = survey._git

    def flaky(path, *args):
        if args[0] == command:
            raise survey.SurveyError("timed out")
        return real(path, *args)

    monkeypatch.setattr(survey, "_git", flaky)
    with pytest.raises(survey.SurveyError):
        survey.inspect(city, NOW)


def test_unlisted_file_sizes_leave_detritus_unknown(city: Path, monkeypatch) -> None:
    commit(city, "a", 2)
    real = survey._git

    def flaky(path, *args):
        if args[0] == "ls-tree":
            raise survey.SurveyError("missing blob")
        return real(path, *args)

    monkeypatch.setattr(survey, "_git", flaky)
    assert survey.inspect(city, NOW)["detritus"] is None


def test_a_checkout_without_commits_can_be_surveyed(tmp_path: Path) -> None:
    git(tmp_path, "init", "-q")
    assert survey.inspect(tmp_path, NOW)["detritus"]["count"] == 0


def test_a_conflict_scan_that_stops_early_is_not_an_all_clear(city: Path, monkeypatch) -> None:
    (city / "z.txt").write_text("<<<<<<< a\n1\n=======\n2\n>>>>>>> b\n", encoding="utf-8")
    assert survey._conflicts(city, ["z.txt"])["count"] == 1
    monkeypatch.setattr(survey, "MAX_CONFLICT_SCAN", 1)
    assert survey._conflicts(city, ["a.txt", "z.txt"]) is None


def test_a_large_file_still_shows_its_conflict_markers(city: Path, monkeypatch) -> None:
    text = "<<<<<<< a\n1\n=======\n2\n>>>>>>> b\n" + "x\n" * 200_000
    (city / "big.txt").write_text(text, encoding="utf-8")
    assert survey._conflicts(city, ["big.txt"])["count"] == 1
    monkeypatch.setattr(survey, "MAX_CONFLICT_BYTES", 8)
    (city / "big.txt").write_text("x\n" * 5000, encoding="utf-8")
    assert survey._conflicts(city, ["big.txt"]) is None


def test_only_whole_words_mark_a_secret_as_a_sample() -> None:
    for name in ("latest/credentials.json", "latest/.env", "contest.pem", "app/.env.production"):
        assert survey._is_secret_filename(name), name
    for name in ("tests/key.pem", "src/__tests__/.env", ".env.example", "test_server.key", "examples/.env"):
        assert not survey._is_secret_filename(name), name


def test_a_conflict_that_can_no_longer_be_read_is_not_forgotten(city: Path, monkeypatch) -> None:
    monkeypatch.setattr(survey, "MAX_CONFLICT_BYTES", 8)
    surveyor = survey.Surveyor(city.parent)
    markers = "<<<<<<< a\n1\n=======\n2\n>>>>>>> b\n"

    def conflicts():
        found = surveyor.survey([{"id": "city", "path": "city"}], ["city"])["cities"]["city"]["conflicts"]
        return found and found["files"]

    for name in ("a.txt", "b.txt"):
        (city / name).write_text(markers, encoding="utf-8")
    assert conflicts() == ["a.txt", "b.txt"]
    # The markers in one file move past the part that is read.
    (city / "a.txt").write_text("x\n" * 5000 + markers, encoding="utf-8")
    git(city, "add", "-A")
    git(city, "commit", "-m", "Oops")
    assert conflicts() == ["b.txt"]
    (city / "b.txt").write_text("2\n", encoding="utf-8")
    assert conflicts() is None
    (city / "a.txt").write_text("2\n", encoding="utf-8")
    assert conflicts() == []


def test_moving_a_conflicted_file_into_a_new_folder_does_not_resolve_it(city: Path) -> None:
    surveyor = survey.Surveyor(city.parent)
    projects = [{"id": "city", "path": "city"}]
    (city / "b.txt").write_text("<<<<<<< a\n1\n=======\n2\n>>>>>>> b\n", encoding="utf-8")
    assert surveyor.survey(projects, ["city"])["cities"]["city"]["conflicts"]["files"] == ["b.txt"]
    (city / "new" / "deep").mkdir(parents=True)
    (city / "b.txt").rename(city / "new" / "deep" / "b.txt")
    found = surveyor.survey(projects, ["city"])["cities"]["city"]["conflicts"]
    assert (found["count"], found["files"]) == (1, ["new/deep/b.txt"])


def test_committing_conflict_markers_does_not_resolve_them(city: Path) -> None:
    surveyor = survey.Surveyor(city.parent)
    projects = [{"id": "city", "path": "city"}]

    def conflicts() -> int:
        return surveyor.survey(projects, ["city"])["cities"]["city"]["conflicts"]["count"]

    commit(city, "a", 2)
    (city / "b.txt").write_text("<<<<<<< a\n1\n=======\n2\n>>>>>>> b\n", encoding="utf-8")
    assert conflicts() == 1
    git(city, "add", "b.txt")
    git(city, "commit", "-m", "Oops")
    assert conflicts() == 1
    # A second conflict that comes and goes does not hide the first.
    (city / "c.txt").write_text((city / "b.txt").read_text(), encoding="utf-8")
    assert conflicts() == 2
    (city / "c.txt").unlink()
    assert conflicts() == 1
    conflicted = city / "b.txt"
    conflicted.write_text(
        conflicted.read_text(encoding="utf-8"), encoding="utf-8", newline="\r\n"
    )
    assert conflicts() == 1
    (city / "b.txt").write_text("2\n", encoding="utf-8")
    assert conflicts() == 0


def test_inspect_reports_read_only_fork_divergence_when_upstream_exists(
    tmp_path: Path,
) -> None:
    upstream = tmp_path / "upstream.git"
    git(tmp_path, "init", "-q", "--bare", "-b", "main", str(upstream))
    local = tmp_path / "fork"
    local.mkdir()
    git(local, "init", "-q", "-b", "main")
    git(local, "config", "user.email", "me@example.com")
    git(local, "config", "user.name", "Me")
    commit(local, "base", 3)
    git(local, "remote", "add", "upstream", str(upstream))
    git(local, "push", "-q", "upstream", "main")
    # Advance upstream via a separate clone so local fork is 1 behind and 1 ahead.
    other = tmp_path / "other"
    git(tmp_path, "clone", "-q", str(upstream), str(other))
    git(other, "config", "user.email", "them@example.com")
    git(other, "config", "user.name", "Them")
    commit(other, "upstream-change", 2)
    git(other, "push", "-q", "origin", "main")
    git(local, "fetch", "-q", "upstream")
    commit(local, "local-patch", 1)

    report = survey.inspect(local, NOW)
    assert report["fork"] == {
        "remote": "upstream",
        "ref": "upstream/main",
        "ahead": 1,
        "behind": 1,
    }
