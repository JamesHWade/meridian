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
    }
    git(city, "push")
    assert survey.inspect(city, NOW)["unsent"]["count"] == 0
    git(city, "reset", "--hard", "HEAD~2")
    result = survey.inspect(city, NOW)
    assert (result["behind"], result["upstream"]) == (2, "origin/main")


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
