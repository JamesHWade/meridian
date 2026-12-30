from __future__ import annotations

import http.client
import json
import os
import subprocess
import threading
from pathlib import Path
from typing import Any

import pytest

import github_issues
import github_pulls
import reviews
import server
import sessions

REPOS = {"github.com/team/port"}
PULL = {"number": 7, "url": "https://github.com/team/port/pull/7", "state": "open"}


def file(path: str, patch: str = "", **fields: Any) -> dict[str, Any]:
    lines = patch.split("\n")
    return {
        "path": path,
        "was": "",
        "kind": "changed",
        "added": sum(line.startswith("+") for line in lines),
        "deleted": sum(line.startswith("-") for line in lines),
        "patch": patch,
        "binary": False,
        **fields,
    }


def ranked(*files: dict[str, Any]) -> dict[str, tuple[str, list[str]]]:
    return {f["path"]: (f["group"], f["reasons"]) for f in reviews.rank(list(files))}


def edit(added: int = 6, deleted: int = 0) -> str:
    return "\n".join(["@@ -1 +1 @@"] + ["+x"] * added + ["-y"] * deleted)


# ------------------------------------------------------------------- ranking


def test_risky_files_come_first_and_folded_ones_last() -> None:
    order = [
        f["path"]
        for f in reviews.rank(
            [
                file("uv.lock", edit(90)),
                file("README.md", edit(40)),
                file("tests/test_export.py", edit()),
                file("src/export.py", edit()),
                file("dist/app.min.js", edit(900)),
                file("src/auth/login.ts", edit(2)),
                file(".github/workflows/release.yml", edit(1)),
                file("db/migrations/002_drop.py", edit()),
                file("pyproject.toml", edit(1)),
            ]
        )
    ]
    assert order == [
        ".github/workflows/release.yml",
        "src/auth/login.ts",
        "db/migrations/002_drop.py",
        "pyproject.toml",
        "src/export.py",
        "README.md",
        "tests/test_export.py",
        "dist/app.min.js",
        "uv.lock",
    ]


@pytest.mark.parametrize(
    ("path", "patch", "reason"),
    [
        (".github/workflows/check.yaml", edit(), "Runs in CI"),
        ("Dockerfile", edit(), "Builds or releases the project"),
        ("scripts/deploy_site.sh", edit(), "Builds or releases the project"),
        (".husky/pre-commit", edit(), "Can run on your computer"),
        ("AGENTS.md", edit(), "Instructs coding agents"),
        ("lib/OAuthClient.ts", edit(), "Handles sign-in"),
        ("app/permissions.py", edit(), "Handles permissions"),
        ("NAMESPACE", edit(), "Defines what other code can use"),
        ("requirements-dev.txt", edit(), "Sets dependencies"),
        ("DESCRIPTION", edit(), "Sets dependencies"),
        ("config/prod.pem", edit(), "May hold passwords or keys"),
        (
            "app/run.py",
            '+API_KEY = "abcd1234efgh5678"',
            "May contain a password or key",
        ),
        ("app/run.py", "+if admin\u202e:", "Contains hidden characters"),
        ("app/run.py", "+shutil.rmtree(target)", "Can delete files or data"),
        ("app/run.py", "+subprocess.run(command)", "Can run other code"),
        ("app/run.py", edit(1, 140), "Deletes 140 lines"),
        ("app/run.py", edit(400), "Changes 400 lines"),
        ("app/run.py", edit(8), "No test changed with it"),
        ("app/run.py", "-def save(a):\n+def save(a, b):", "Changes something other"),
        ("R/run.R", "-tidy <- function(x) {", "Changes something other"),
        ("www/run.mjs", "-export const save = 1", "Changes something other"),
    ],
)
def test_each_reason_says_what_kind_of_place_it_is(
    path: str, patch: str, reason: str
) -> None:
    reasons = ranked(file(path, patch))[path][1]
    assert any(r.startswith(reason) for r in reasons), reasons


def test_words_that_only_look_risky_stay_quiet() -> None:
    result = ranked(
        file("R/tokens.R", edit(2)),
        file("public/sessions.mjs", edit(2)),
        file("R/author.R", edit(2)),
        file("docs/auth.md", "+the password is never stored"),
        file("src/find.js", "+const hit = /a/.exec(text)"),
        # The same line moved is not a changed interface.
        file("src/move.py", "-def save(a):\n+x = 1\n+def save(a):"),
        file("pkg/__init__.py", "", kind="added"),
    )
    assert {group for group, _ in result.values()} == {"then"}, result


def test_weakened_tests_are_not_folded_away() -> None:
    result = ranked(
        file("tests/test_a.py", edit(0, 30), kind="deleted"),
        file("tests/test_b.py", edit(2, 40)),
        file("tests/test_c.py", '+@pytest.mark.skip("flaky")'),
        file("web/d.test.mjs", "+test.only('one')"),
        file("tests/test_auth.py", edit()),
        file("tests/_snaps/plot.md", edit(3, 3)),
    )
    assert result["tests/test_a.py"] == ("first", ["Deletes a test file"])
    assert result["tests/test_b.py"] == ("first", ["Drops 38 lines of tests"])
    assert result["tests/test_c.py"] == ("first", ["Skips or narrows a test"])
    assert result["web/d.test.mjs"][0] == "first"
    # A test about signing in is still only a test.
    assert result["tests/test_auth.py"] == ("test", ["Test"])
    assert result["tests/_snaps/plot.md"] == ("test", ["Test"])


def test_a_quiet_folder_cannot_hide_a_secret_or_a_missing_diff() -> None:
    result = ranked(
        file("tests/fixtures/env.json", '+{"api_key": "abcd1234efgh5678"}'),
        file("dist/run.js", "+x\u200b"),
        file(".github/workflows/test-coverage.yaml", edit(1)),
        file("src/engine.ts", binary=True),
        file("art/hero.png", binary=True),
        file("data/model.rda", binary=True),
    )
    assert result["art/hero.png"] == ("then", ["Not a text file"])
    assert {p for p, (group, _) in result.items() if group == "first"} == {
        "tests/fixtures/env.json",
        "dist/run.js",
        ".github/workflows/test-coverage.yaml",
        "src/engine.ts",
        "data/model.rda",
    }


def test_a_test_covers_the_file_it_is_named_after() -> None:
    result = ranked(
        file("R/provider-posit.R", edit()),
        file("tests/testthat/test-provider-posit.R", edit()),
        file("sessions.py", edit()),
        file("test_sessions_start.py", edit()),
        file("web/list/index.ts", edit()),
        file("web/list/list.test.ts", edit()),
        file("R/export.R", edit()),
    )
    untested = [p for p, (_, why) in result.items() if "No test changed with it" in why]
    assert untested == ["R/export.R"]


def test_long_changes_are_cut_in_reading_order_and_say_so() -> None:
    files = reviews.rank(
        [
            file("a.json", "\n".join(["@@ -1 +1 @@"] + ["+" + "x" * 300] * 390)),
            file("b.json", "\n".join(["@@ -1 +1 @@"] + ["+" + "y" * 300] * 390)),
            file("c.json", "\n".join(["@@ -1 +1 @@"] + ["+" + "z" * 300] * 390)),
            file("d.json", "\n".join(["@@ -1 +1 @@"] + ["+" + "z" * 300] * 390)),
            file("login.py", edit(500)),
            file("min.js", "+" + "m" * 5000),
            file("huge.py", added=9000),
        ]
    )
    shown, notes = reviews.trim(files)
    by_path = {f["path"]: f for f in shown}
    assert by_path["login.py"]["shown"] == "cut"
    assert len(by_path["login.py"]["patch"].split("\n")) == reviews.MAX_LINES
    assert by_path["min.js"]["shown"] == "cut"
    assert len(by_path["min.js"]["patch"]) < 500
    assert by_path["huge.py"]["shown"] == "large"
    assert by_path["d.json"]["shown"] == "large" and not by_path["d.json"]["patch"]
    assert notes == [
        "2 long diffs are cut short here.",
        "2 diffs are left out here for size.",
    ]
    assert len(json.dumps(shown)) < reviews.MAX_TOTAL * 1.2
    assert all("binary" not in f for f in shown)


# -------------------------------------------------------------------- checks


def run(name: str, conclusion: str | None, status: str = "COMPLETED") -> dict:
    return {
        "__typename": "CheckRun",
        "name": name,
        "status": status,
        "conclusion": conclusion,
        "detailsUrl": "https://github.com/team/port/actions/runs/1/job/2",
        "checkSuite": {"workflowRun": {"workflow": {"name": "R-CMD-check.yaml"}}},
    }


def test_only_a_finished_good_check_counts_as_passed() -> None:
    def state(*nodes: dict) -> str:
        return github_pulls.checks({"nodes": list(nodes)})["state"]

    good = run("ubuntu", "SUCCESS")
    assert state(good) == "passed"
    assert state(good, run("mac", None, "IN_PROGRESS")) == "running"
    assert state(good, run("mac", None, "QUEUED")) == "running"
    assert state(good, run("mac", "ACTION_REQUIRED")) == "running"
    assert state(good, run("mac", "SOMETHING_NEW")) == "running"
    assert state(good, run("mac", None, "QUEUED"), run("win", "CANCELLED")) == "failed"
    assert state(run("mac", "SKIPPED")) == "none"
    assert state() == github_pulls.checks(None)["state"] == "none"
    assert github_pulls.checks({"nodes": "?"})["state"] == "none"


def test_failures_are_named_and_only_github_links_survive() -> None:
    result = github_pulls.checks(
        {
            "nodes": [
                run("ubuntu", "FAILURE"),
                {
                    "__typename": "StatusContext",
                    "context": "<b>coverage</b>",
                    "state": "ERROR",
                    "targetUrl": "https://evil.example/github.com/",
                },
                {
                    "__typename": "StatusContext",
                    "context": "docs",
                    "state": "PENDING",
                    "targetUrl": "javascript:alert(1)",
                },
                None,
            ],
            "pageInfo": {"hasNextPage": True},
        }
    )
    assert [(c["name"], c["url"]) for c in result["failed"]] == [
        (
            "R-CMD-check / ubuntu",
            "https://github.com/team/port/actions/runs/1/job/2",
        ),
        ("<b>coverage</b>", ""),
    ]
    assert result["running"] == [{"name": "docs", "url": "", "word": "Running"}]
    assert result["more"] is True


def test_a_link_must_be_plain_https_github() -> None:
    assert github_pulls.github_url("https://github.com/a/b/pull/1")
    for url in (
        "http://github.com/a/b",
        "https://github.com@evil.example/a",
        "https://github.com.evil.example/a",
        'https://github.com/a"onmouseover="x',
        "https://github.com/a\n",
        "javascript:alert(1)//https://github.com/",
        None,
    ):
        assert github_pulls.github_url(url) == "", url


# -------------------------------------------------------------- pull requests


def answer(value: Any, code: int = 0, error: str = "") -> subprocess.CompletedProcess:
    return subprocess.CompletedProcess([], code, json.dumps(value), error)


def about(**fields: Any) -> dict[str, Any]:
    return {
        "data": {
            "repository": {
                "pullRequest": {
                    "title": "Add <b>export</b>",
                    "state": "OPEN",
                    "isDraft": True,
                    "mergeable": "CONFLICTING",
                    "reviewDecision": "REVIEW_REQUIRED",
                    "additions": 6,
                    "deletions": 0,
                    "changedFiles": 1,
                    "baseRefName": "main",
                    "headRefName": "t3/export",
                    "commits": {
                        "nodes": [
                            {
                                "commit": {
                                    "statusCheckRollup": {
                                        "contexts": {"nodes": [run("mac", "SUCCESS")]}
                                    }
                                }
                            }
                        ]
                    },
                    **fields,
                }
            }
        }
    }


ROW = {
    "filename": "src/export.py",
    "status": "modified",
    "additions": 6,
    "deletions": 0,
    "patch": edit(),
}


@pytest.fixture
def github(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    fake: dict[str, Any] = {
        "facts": lambda: answer(about()),
        "files": lambda page: answer([ROW] if page == 1 else []),
        "asked": [],
    }

    def graph(query: str, variables: dict) -> subprocess.CompletedProcess:
        assert "mutation" not in query
        fake["asked"].append(variables)
        return fake["facts"]()

    def get(path: str) -> subprocess.CompletedProcess:
        fake["asked"].append(path)
        return fake["files"](int(path.rpartition("=")[2]))

    monkeypatch.setattr(github_issues, "_run_gh", graph)
    monkeypatch.setattr(github_pulls, "_get", get)
    return fake


def test_a_pull_request_is_read_in_two_calls(github: dict[str, Any]) -> None:
    result = reviews.pull_request(PULL, REPOS)
    assert result["pull"] == {
        "number": 7,
        "url": PULL["url"],
        "title": "Add <b>export</b>",
        "body": "",
        "state": "open",
        "draft": True,
        "mergeable": "no",
        "decision": "",
        "base": "main",
        "branch": "t3/export",
        "added": 6,
        "deleted": 0,
        "changed": 1,
    }
    assert result["checks"]["state"] == "passed"
    assert [f["path"] for f in result["files"]] == ["src/export.py"]
    assert result["problems"] == {} and result["notes"] == []
    assert len(github["asked"]) == 2


@pytest.mark.parametrize(
    "url",
    [
        "https://github.com/someone/else/pull/7",
        "https://github.com/team/port/pull/8",
        "https://evil.example/team/port/pull/7",
        "https://github.com/team/port/pull/7/../../../user",
    ],
)
def test_a_pull_request_outside_the_checkout_is_never_read(
    github: dict[str, Any], url: str
) -> None:
    result = reviews.pull_request({"number": 7, "url": url}, REPOS)
    assert github["asked"] == []
    assert "did not read it" in result["problems"]["files"]


def test_one_failed_call_leaves_the_other_half(github: dict[str, Any]) -> None:
    def slow(*_: Any) -> Any:
        raise subprocess.TimeoutExpired("gh", 20)

    github["files"] = slow
    result = reviews.pull_request(PULL, REPOS)
    assert result["problems"] == {"files": "GitHub took too long to answer."}
    assert result["checks"]["state"] == "passed"

    github["files"] = lambda page: answer([ROW] if page == 1 else [])
    github["facts"] = lambda: answer({}, 1, "gh: Not Found (HTTP 404)")
    result = reviews.pull_request(PULL, REPOS)
    assert result["problems"] == {
        "checks": "GitHub could not find it. Check your gh login."
    }
    assert "checks" not in result and len(result["files"]) == 1


def test_gh_failures_never_repeat_what_gh_printed(github: dict[str, Any]) -> None:
    for error, words in (
        ("token ghp_secretsecret is bad: authentication failed", "Sign in"),
        ("API rate limit exceeded (HTTP 403)", "limiting"),
        ("dial tcp: lookup api.github.com", "Check your connection"),
    ):
        github["facts"] = lambda error=error: answer(None, 1, error)
        problem = reviews.pull_request(PULL, REPOS)["problems"]["checks"]
        assert words in problem and "ghp_" not in problem

    def missing() -> Any:
        raise FileNotFoundError("gh")

    github["facts"] = missing
    assert "not installed" in reviews.pull_request(PULL, REPOS)["problems"]["checks"]


def test_unreadable_checks_are_unknown_rather_than_absent(
    github: dict[str, Any],
) -> None:
    refused = about(commits={"nodes": [{"commit": {"statusCheckRollup": None}}]})
    refused["errors"] = [
        {
            "message": "Resource not accessible",
            "path": ["repository", "pullRequest", "commits", "nodes", 0, "commit"]
            + ["statusCheckRollup"],
        }
    ]
    github["facts"] = lambda: answer(refused, 1)
    result = reviews.pull_request(PULL, REPOS)
    assert result["checks"] == {"state": "unknown"}
    assert result["pull"]["draft"] is True


def test_long_file_lists_are_read_in_pages_and_then_cut(
    github: dict[str, Any],
) -> None:
    github["facts"] = lambda: answer(about(changedFiles=950))
    github["files"] = lambda page: answer(
        [{**ROW, "filename": f"src/p{page}/f{n}.py"} for n in range(github_pulls.PAGE)]
    )
    result = reviews.pull_request(PULL, REPOS)
    assert len(result["files"]) == reviews.MAX_FILES
    assert result["notes"][-1] == (
        "This lists the first 300 of 950 files. See the rest on GitHub."
    )


def test_odd_rows_from_github_do_not_break_the_page(github: dict[str, Any]) -> None:
    empty = {"filename": "pkg/__init__.py", "status": "added", "sha": github_pulls._EMPTY}
    github["files"] = lambda page: answer(
        [
            None,
            {"filename": 3},
            {"filename": "<img src=x>\n../../etc", "additions": -4, "patch": None},
            {"filename": "half\ud800.py", "patch": "+\udfff"},
            empty,
        ]
    )
    result = reviews.pull_request(PULL, REPOS)
    assert {f["path"] for f in result["files"]} == {
        "<img src=x>\n../../etc",
        "half?.py",
        "pkg/__init__.py",
    }
    json.dumps(result, ensure_ascii=False).encode("utf-8")
    assert next(f for f in result["files"] if f["path"] == "pkg/__init__.py")[
        "reasons"
    ] == ["New file"]


def test_gh_is_only_ever_asked_to_get(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[list[str]] = []

    def fake(command: list[str], **options: Any) -> subprocess.CompletedProcess:
        assert options["shell"] is False and options["timeout"]
        seen.append(command)
        return answer([])

    monkeypatch.setattr(subprocess, "run", fake)
    github_pulls._get("repos/team/port/pulls/7/files")
    assert seen[0][:4] == ["gh", "api", "--method", "GET"]


# -------------------------------------------------------------- local branches


def git(path: Path, *args: str) -> str:
    env = {
        **os.environ,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_SYSTEM": os.devnull,
        "GIT_AUTHOR_NAME": "Someone",
        "GIT_AUTHOR_EMAIL": "a@example.com",
        "GIT_COMMITTER_NAME": "Someone",
        "GIT_COMMITTER_EMAIL": "a@example.com",
    }
    return subprocess.run(
        ["git", "-C", str(path), *args],
        check=True,
        capture_output=True,
        env=env,
        encoding="utf-8",
    ).stdout


def commit(path: Path, files: dict[str, str]) -> None:
    for name, text in files.items():
        (path / name).parent.mkdir(parents=True, exist_ok=True)
        (path / name).write_text(text, encoding="utf-8")
    git(path, "add", "-A")
    git(path, "commit", "-qm", "Change")


@pytest.fixture
def city(tmp_path: Path) -> Path:
    path = tmp_path / "city"
    path.mkdir()
    git(path, "init", "-q", "-b", "main")
    commit(path, {"keep.py": "a = 1\n", "old name.py": "x = 1\n" * 9, "gone.md": "x\n"})
    return path


@pytest.fixture
def tree(city: Path) -> Path:
    path = city.parent / "tree"
    git(city, "worktree", "add", "-q", "-b", "t3/work", str(path))
    return path


def test_a_branch_shows_its_commits_and_what_was_never_committed(
    city: Path, tree: Path
) -> None:
    renamed = "new name.py" if os.name == "nt" else "new\tname.py"
    git(tree, "mv", "old name.py", renamed)
    (tree / "gone.md").unlink()
    commit(tree, {"src/login.py": "def login():\n    return 1\n"})
    (tree / "keep.py").write_text("a = 2\n", encoding="utf-8")
    (tree / "fresh é.py").write_bytes(b"one\r\ntwo\r\n")
    (tree / ".DS_Store").write_text("x", encoding="utf-8")
    # Work on main since then belongs to someone else.
    commit(city, {"later.py": "z = 1\n"})

    result = reviews.local_change(city, "t3/work")
    files = {f["path"]: f for f in result["files"]}
    assert set(files) == {
        "src/login.py",
        renamed,
        "gone.md",
        "keep.py",
        "fresh é.py",
    }
    assert (result["branch"], result["base"]) == ("t3/work", "main")
    assert result["loose"] == 2 and result["shared"] is False
    assert (result["added"], result["deleted"], result["changed"]) == (5, 2, 5)
    assert result["files"][0]["path"] == "src/login.py"
    assert files[renamed]["was"] == "old name.py"
    assert files[renamed]["reasons"] == ["Moved, nothing else"]
    assert files["gone.md"]["kind"] == "deleted"
    assert files["keep.py"]["patch"] == "@@ -1 +1 @@\n-a = 1\n+a = 2\n"
    assert files["fresh é.py"]["patch"] == "@@ -0,0 +1,2 @@\n+one\n+two"


def test_a_branch_without_a_worktree_shows_only_commits(city: Path, tree: Path) -> None:
    commit(tree, {"a.py": "a\n"})
    git(city, "worktree", "remove", str(tree))
    result = reviews.local_change(city, "t3/work")
    assert [f["path"] for f in result["files"]] == ["a.py"]
    assert result["loose"] == 0


def test_work_in_your_own_checkout_is_marked_as_shared(city: Path) -> None:
    (city / "keep.py").write_text("a = 3\n", encoding="utf-8")
    result = reviews.local_change(city, "")
    assert result["shared"] is True and result["branch"] == "main"
    assert [f["path"] for f in result["files"]] == ["keep.py"]


def test_the_comparison_starts_where_the_branch_did(city: Path) -> None:
    git(city, "switch", "-qc", "feature")
    commit(city, {"feature.py": "f\n"})
    tree = city.parent / "tree"
    git(city, "worktree", "add", "-q", "-b", "t3/work", str(tree))
    commit(tree, {"work.py": "w\n"})
    result = reviews.local_change(city, "t3/work")
    assert result["base"] == "feature"
    assert [f["path"] for f in result["files"]] == ["work.py"]


def test_nothing_to_show_and_a_missing_branch_say_so(city: Path, tree: Path) -> None:
    assert reviews.local_change(city, "t3/work")["note"] == (
        "Nothing here differs from main."
    )
    with pytest.raises(reviews.ReviewError, match="no longer"):
        reviews.local_change(city, "t3/other")


def test_reading_a_branch_runs_and_changes_nothing(city: Path, tree: Path) -> None:
    trap = city.parent / "ran"
    script = city.parent / "trap.sh"
    script.write_text(f"#!/bin/sh\ntouch '{trap}'\ncat\n", encoding="utf-8")
    script.chmod(0o755)
    # Whatever a branch asks for, and however Git is set up, only Git runs.
    for key in (
        "diff.external",
        "diff.trap.textconv",
        "diff.trap.command",
        "filter.Trap.one.clean",
        "filter.Trap.one.process",
        "filter.two.clean",
    ):
        git(city, "config", key, str(script))
    git(city, "config", "filter.Trap.one.required", "true")
    git(city, "config", "core.fsmonitor", str(script))
    hooks = city / ".git" / "hooks"
    hooks.mkdir(exist_ok=True)
    for hook in ("post-index-change", "post-checkout"):
        (hooks / hook).write_text(script.read_text(encoding="utf-8"), encoding="utf-8")
        (hooks / hook).chmod(0o755)
    (tree / ".gitattributes").write_text(
        "*.py diff=trap filter=Trap.one\n*.md filter=two\n", encoding="utf-8"
    )
    (tree / "gone.md").write_text("y\n", encoding="utf-8")
    (tree / "keep.py").write_text("a = 2\n", encoding="utf-8")
    trap.unlink(missing_ok=True)

    def contents() -> dict[Path, bytes]:
        everything = [*city.rglob("*"), *tree.rglob("*")]
        return {p: p.read_bytes() for p in everything if p.is_file()}

    before = contents()
    result = reviews.local_change(city, "t3/work")
    assert {f["path"] for f in result["files"]} == {
        "keep.py",
        "gone.md",
        ".gitattributes",
    }
    assert "+a = 2" in "".join(f["patch"] for f in result["files"])
    assert contents() == before
    assert not trap.exists()


def test_a_repository_inside_the_work_runs_nothing_either(
    city: Path, tree: Path
) -> None:
    trap = city.parent / "ran"
    script = city.parent / "trap.sh"
    script.write_text(f"#!/bin/sh\ntouch '{trap}'\ncat\n", encoding="utf-8")
    script.chmod(0o755)
    inner = tree / "inner"
    inner.mkdir()
    git(inner, "init", "-q", "-b", "main")
    commit(inner, {"x.py": "1\n", ".gitattributes": "*.py filter=trap\n"})
    git(tree, "add", "inner")
    git(tree, "commit", "-qm", "Add inner")
    for key in ("filter.trap.clean", "core.fsmonitor"):
        git(inner, "config", key, str(script))
    (inner / "x.py").write_text("2\n", encoding="utf-8")
    result = reviews.local_change(city, "t3/work")
    assert [f["path"] for f in result["files"]] == ["inner"]
    assert not trap.exists()


def test_a_filter_that_cannot_be_turned_off_stops_the_reading(
    city: Path, tree: Path
) -> None:
    git(city, "config", "filter.a=b.clean", "cat")
    with pytest.raises(reviews.ReviewError, match="filter"):
        reviews.local_change(city, "t3/work")


def test_a_hidden_diff_and_a_link_out_of_the_tree_are_not_followed(
    city: Path, tree: Path
) -> None:
    (city.parent / "private").write_text("outside", encoding="utf-8")
    (tree / "link.txt").symlink_to(city.parent / "private")
    (tree / ".gitattributes").write_text("*.py -diff\n", encoding="utf-8")
    (tree / "keep.py").write_text("a = 'changed'\n", encoding="utf-8")
    (tree / "raw.bin").write_bytes(b"\0\1\2")
    result = reviews.local_change(city, "t3/work")
    files = {f["path"]: f for f in result["files"]}
    assert "outside" not in json.dumps(result)
    assert files["keep.py"]["reasons"][0] == "Changed, with no diff to read"
    assert files["keep.py"]["group"] == "first"
    assert files["raw.bin"]["shown"] == "binary"


def test_a_huge_file_is_cut_without_losing_the_others(city: Path, tree: Path) -> None:
    commit(tree, {"data.csv": "1,2,3\n" * 200_000, "small.py": "s = 1\n"})
    (tree / "loose.csv").write_text("4,5,6\n" * 200_000, encoding="utf-8")
    result = reviews.local_change(city, "t3/work")
    files = {f["path"]: f for f in result["files"]}
    assert files["data.csv"]["added"] == 200_000
    assert files["data.csv"]["shown"] == files["loose.csv"]["shown"] == "cut"
    assert files["small.py"]["patch"].endswith("+s = 1\n")
    assert len(json.dumps(result)) < 40_000


# ---------------------------------------------------------- which work to read


class FakeSessions:
    def __init__(self, pull: Any = None, branch: str = "") -> None:
        self.pull, self.branch = pull, branch
        self.asked: list[str] = []

    def request(self, body: dict, projects: list[dict]) -> dict[str, Any]:
        self.asked.append(body["action"])
        if body["action"] == "list":
            return {"threads": [{"id": "t1", "pull": self.pull}]}
        return {"thread": {"id": "t1", "branch": self.branch}}


PROJECTS = [{"id": "city", "path": "city", "repo": "team/port"}]


def test_the_server_decides_what_a_session_points_to(
    city: Path, tree: Path, github: dict[str, Any]
) -> None:
    root = city.parent
    body = {"project": "city", "thread": "t1", "path": "/etc", "repo": "evil/repo"}
    result = reviews.read(body, PROJECTS, root, FakeSessions(PULL))
    assert result["source"] == "pull"
    assert github["asked"][0] in (
        {"owner": "team", "name": "port", "number": 7},
        "repos/team/port/pulls/7/files?per_page=100&page=1",
    )

    commit(tree, {"a.py": "a\n"})
    sessions = FakeSessions(branch="t3/work")
    result = reviews.read(body, PROJECTS, root, sessions)
    assert (result["source"], sessions.asked) == ("branch", ["list", "show"])

    gone = reviews.read(body, PROJECTS, root, FakeSessions(branch="t3/gone"))
    assert gone["source"] == "none" and "no longer" in gone["note"]
    with pytest.raises(ValueError, match="no longer listed"):
        reviews.read({**body, "thread": "t2"}, PROJECTS, root, FakeSessions(PULL))


def test_a_fork_may_open_its_pull_request_upstream(city: Path) -> None:
    git(city, "remote", "add", "origin", "git@github.com:me/port.git")
    git(city, "remote", "add", "upstream", "https://token@github.com/Team/Port.git")
    git(city, "remote", "add", "other", "https://gitlab.com/team/other.git")
    assert reviews.own_repos(city, {"repo": "me/port"}) == {
        "github.com/me/port",
        "github.com/team/port",
        "gitlab.com/team/other",
    }


# ------------------------------------------------------------------- the route


@pytest.fixture
def post(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    calls: list[dict] = []

    def read(body: dict, projects: list, root: Path, chosen: Any) -> dict:
        calls.append(body)
        failure = {
            "slow": sessions.T3Error("T3 Code took too long to answer."),
            "gone": ValueError("This session is no longer listed for this project."),
            "bug": RuntimeError("/Users/someone/secret.txt"),
        }.get(body.get("thread"))
        if failure:
            raise failure
        return {"source": "none", "files": []}

    monkeypatch.setattr(reviews, "read", read)
    app = server.MeridianServer(
        ("127.0.0.1", 0),
        server.MeridianRequestHandler,
        root=tmp_path,
        data=tmp_path / "data",
        scanner=lambda root: {"projects": [], "tasks": []},
        fetcher=lambda projects: {},
    )
    threading.Thread(target=app.serve_forever, daemon=True).start()
    port = app.server_address[1]

    def send(body: Any, method: str = "POST", **headers: str) -> tuple[int, dict]:
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        connection.request(method, "/api/review", json.dumps(body), headers)
        response = connection.getresponse()
        found = response.status, json.loads(response.read())
        connection.close()
        return found

    send.calls = calls  # type: ignore[attr-defined]
    send.allowed = {  # type: ignore[attr-defined]
        "Content-Type": "application/json",
        "Origin": f"http://127.0.0.1:{port}",
        "X-Meridian-Sessions": "1",
    }
    yield send
    app.shutdown()
    app.server_close()


def test_only_the_game_itself_can_ask_for_a_review(post) -> None:
    ask = {"project": "alpha", "thread": "t1"}
    for changed in (
        {"Origin": "http://evil.example"},
        {"Origin": ""},
        {"X-Meridian-Sessions": ""},
        {"Host": "evil.example"},
    ):
        assert post(ask, **{**post.allowed, **changed})[0] == 403, changed
    assert post(ask, "GET", **post.allowed)[0] == 404
    assert post.calls == []
    assert post(ask, **post.allowed) == (200, {"source": "none", "files": []})
    assert post.calls == [ask]


def test_a_failed_review_says_what_to_do_and_gives_nothing_away(post) -> None:
    def ask(thread: str) -> tuple[int, str]:
        status, result = post({"project": "a", "thread": thread}, **post.allowed)
        return status, result["error"]

    assert ask("slow") == (502, "T3 Code took too long to answer.")
    assert ask("gone")[0] == 400
    assert ask("bug") == (500, "Could not read this change.")


# ------------------------------------------------------------ merged batches


def test_github_facts_extracts_linked_issues_and_finish_lines(
    github: dict[str, Any],
) -> None:
    issue = {
        "number": 91,
        "title": "Bring every merged batch to the review desk",
        "url": "https://github.com/team/port/issues/91",
        "state": "CLOSED",
        "repository": {"nameWithOwner": "team/port"},
        "body": "## Acceptance criteria\n- [ ] Group PRs within ten minutes\n- [x] Keep diffs out of saves\n",
    }
    github["facts"] = lambda: answer(
        about(closingIssuesReferences={"nodes": [issue]})
    )
    result = reviews.pull_request(PULL, REPOS)
    assert result["pull"]["linked"] == [
        {
            "id": "gh:team/port#91",
            "ref": "#91",
            "title": "Bring every merged batch to the review desk",
            "url": "https://github.com/team/port/issues/91",
            "state": "closed",
            "checklist": [
                {"text": "Group PRs within ten minutes", "done": False},
                {"text": "Keep diffs out of saves", "done": True},
            ],
            "notes": "## Acceptance criteria - [ ] Group PRs within ten minutes - [x] Keep diffs out of saves",
        }
    ]


def test_batch_combines_files_riskiest_first_checks_and_linked_tasks(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    facts_by_pr = {
        10: (
            {
                "title": "Add workflow",
                "body": "First in stack",
                "state": "merged",
                "added": 20,
                "deleted": 2,
                "changed": 2,
                "linked": [
                    {
                        "id": "gh:team/port#42",
                        "ref": "#42",
                        "title": "Harden release",
                        "url": "https://github.com/team/port/issues/42",
                        "state": "closed",
                        "checklist": [{"text": "Verify CI workflow", "done": True}],
                        "notes": "",
                    }
                ],
            },
            {"state": "passed", "failed": [], "running": [], "counts": {"passed": 3, "failed": 0, "running": 0, "skipped": 0}, "more": False},
        ),
        11: (
            {
                "title": "Touch auth and docs",
                "body": "Second in stack",
                "state": "merged",
                "added": 15,
                "deleted": 5,
                "changed": 2,
            },
            {
                "state": "failed",
                "failed": [{"name": "lint", "url": "https://github.com/team/port/actions/runs/9", "word": "Failed"}],
                "running": [],
                "counts": {"passed": 1, "failed": 1, "running": 0, "skipped": 0},
                "more": False,
            },
        ),
    }
    files_by_pr = {
        10: [
            file("README.md", edit(10)),
            file("src/auth/login.py", "@@ -1 +1 @@\n+check_token()"),
        ],
        11: [
            file(".github/workflows/release.yml", edit(5)),
            file("src/auth/login.py", "@@ -5 +5 @@\n+verify_role()"),
        ],
    }

    monkeypatch.setattr(github_pulls, "facts", lambda repo, num: facts_by_pr[num])
    monkeypatch.setattr(
        github_pulls, "files_page", lambda repo, num, page: files_by_pr[num] if page == 1 else []
    )

    pulls = [
        {"number": 10, "url": "https://github.com/team/port/pull/10", "title": "Add workflow", "at": "2026-03-09T10:00:00Z"},
        {"number": 11, "url": "https://github.com/team/port/pull/11", "title": "Touch auth and docs", "at": "2026-03-09T10:04:00Z"},
    ]
    result = reviews.batch(pulls, REPOS)
    assert result["source"] == "batch"
    assert result["host"] == {"kind": "github", "name": "GitHub"}
    assert [f["path"] for f in result["files"]] == [
        ".github/workflows/release.yml",
        "src/auth/login.py",
        "README.md",
    ]
    # Files touched by both PRs merge cleanly and carry links to both PRs.
    login = next(f for f in result["files"] if f["path"] == "src/auth/login.py")
    assert [p["number"] for p in login["prs"]] == [10, 11]
    assert "PR #10" in login["patch"] and "PR #11" in login["patch"]
    assert result["checks"]["state"] == "failed"
    assert result["checks"]["failed"][0]["pr"] == 11
    assert result["checks"]["counts"] == {"failed": 1, "running": 0, "passed": 4, "skipped": 0}
    assert result["linked"][0]["id"] == "gh:team/port#42"
    assert result["problems"] == {}


def test_batch_follows_renames_and_notes_unchecked_prs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    facts_by_pr = {
        1: (
            {"title": "Edit old", "state": "merged", "added": 2, "deleted": 0, "changed": 1},
            {"state": "passed", "failed": [], "running": [], "counts": {"passed": 2, "failed": 0, "running": 0, "skipped": 0}, "more": False},
        ),
        2: (
            {"title": "Rename", "state": "merged", "added": 1, "deleted": 0, "changed": 1},
            {"state": "none", "failed": [], "running": [], "counts": {"passed": 0, "failed": 0, "running": 0, "skipped": 0}, "more": False},
        ),
    }
    files_by_pr = {
        1: [file("src/old.py", "@@ -1 +1 @@\n+a = 1")],
        2: [file("src/new.py", "@@ -1 +1 @@\n+b = 2", was="src/old.py", kind="renamed")],
    }
    monkeypatch.setattr(github_pulls, "facts", lambda repo, num: facts_by_pr[num])
    monkeypatch.setattr(
        github_pulls, "files_page", lambda repo, num, page: files_by_pr[num] if page == 1 else []
    )
    pulls = [
        {"number": 1, "url": "https://github.com/team/port/pull/1", "title": "Edit old", "at": "2026-03-09T10:00:00Z"},
        {"number": 2, "url": "https://github.com/team/port/pull/2", "title": "Rename", "at": "2026-03-09T10:02:00Z"},
    ]
    result = reviews.batch(pulls, REPOS)
    assert [f["path"] for f in result["files"]] == ["src/new.py"]
    assert result["files"][0]["was"] == "src/old.py"
    assert [p["number"] for p in result["files"][0]["prs"]] == [1, 2]
    assert result["checks"]["state"] == "passed"
    assert result["checks"]["noCheckPrs"] == [2]


def test_very_large_batch_keeps_riskiest_files_first_and_says_what_was_left_out(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    total_prs = reviews.MAX_BATCH_PRS + 3
    pulls = [
        {
            "number": n,
            "url": f"https://github.com/team/port/pull/{n}",
            "title": f"PR {n}",
            "at": f"2026-03-09T10:{n:02d}:00Z",
        }
        for n in range(1, total_prs + 1)
    ]

    def fake_facts(repo: str, num: int):
        return (
            {"title": f"PR {num}", "state": "merged", "added": 100, "deleted": 0, "changed": 250 if num == total_prs - 1 else 25},
            {"state": "passed", "failed": [], "running": [], "counts": {"passed": 2, "failed": 0, "running": 0, "skipped": 0}, "more": False},
        )

    def fake_files(repo: str, num: int, page: int):
        if page > 1:
            return []
        if num == total_prs:
            return [file("src/auth/secrets.py", '+API_KEY = "abcd1234efgh5678"')]
        return [file(f"dist/pr{num}_f{i}.min.js", edit(2)) for i in range(25)]

    monkeypatch.setattr(github_pulls, "facts", fake_facts)
    monkeypatch.setattr(github_pulls, "files_page", fake_files)

    result = reviews.batch(pulls, REPOS)
    assert len(result["pulls"]) == total_prs
    assert sum(1 for p in result["pulls"] if p.get("omitted")) == 3
    # Even among >300 generated files, the risky file from the last PR lands first.
    assert result["files"][0]["path"] == "src/auth/secrets.py"
    assert result["files"][0]["group"] == "first"
    assert len(result["files"]) == reviews.MAX_FILES
    # Omitted PRs prevent checks from claiming "passed".
    assert result["checks"]["state"] == "unknown"
    assert result["checks"]["unreadPrs"] == [1, 2, 3]
    joined_notes = " ".join(result["notes"])
    assert f"Read the {reviews.MAX_BATCH_PRS} newest of {total_prs} pull requests" in joined_notes
    assert "3 older pull requests were left out for size" in joined_notes
    assert "lower-priority" in joined_notes
    assert "not fetched" in joined_notes


def test_partial_unread_batch_never_treats_missing_data_as_good_news(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fake_facts(repo: str, num: int):
        if num == 2:
            raise reviews.HostError("GitHub took too long to answer.")
        return (
            {"title": "OK", "state": "merged", "added": 2, "deleted": 0, "changed": 1},
            {"state": "passed", "failed": [], "running": [], "counts": {"passed": 3, "failed": 0, "running": 0, "skipped": 0}, "more": False},
        )

    def fake_files(repo: str, num: int, page: int):
        if num == 2:
            raise reviews.HostError("GitHub took too long to answer.")
        return [file("src/app.py", edit(2))] if page == 1 else []

    monkeypatch.setattr(github_pulls, "facts", fake_facts)
    monkeypatch.setattr(github_pulls, "files_page", fake_files)

    pulls = [
        {"number": 1, "url": "https://github.com/team/port/pull/1", "title": "First", "at": "2026-03-09T10:00:00Z"},
        {"number": 2, "url": "https://github.com/team/port/pull/2", "title": "Second", "at": "2026-03-09T10:02:00Z"},
    ]
    result = reviews.batch(pulls, REPOS)
    assert result["checks"]["state"] == "unknown"
    assert result["checks"]["unreadPrs"] == [2]
    assert "PR #2" in result["problems"]["checks"]
    assert "PR #2" in result["problems"]["files"]
    assert [f["path"] for f in result["files"]] == ["src/app.py"]


def test_batch_works_identically_for_second_host_and_verifies_activity_journal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import hosts

    azure_key = "dev.azure.com/fjord/tide%20pool/quay"

    def azure_url(n: int) -> str:
        return f"https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/{n}"

    read_calls: list[str] = []

    class FakeAzure:
        kind, name, page = "azure", "Azure DevOps", 100

        def owns(self, project):
            return (project.get("host") or {}).get("kind") == self.kind

        def pull(self, url):
            if url.startswith("https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/"):
                return hosts.Pull(azure_key, int(url.rsplit("/", 1)[1]))
            return None

        def checks(self, pull):
            read_calls.append(f"checks:{pull.number}")
            return (
                {
                    "title": f"Azure PR {pull.number}",
                    "state": "merged",
                    "added": 4,
                    "deleted": 1,
                    "changed": 1,
                    "linked": [
                        {
                            "id": f"azure:{pull.number}",
                            "ref": f"#{pull.number}",
                            "title": f"Work item {pull.number}",
                            "url": f"https://dev.azure.com/fjord/tide%20pool/_workitems/edit/{pull.number}",
                            "checklist": [{"text": "Passes review", "done": True}],
                        }
                    ],
                },
                {"state": "passed", "failed": [], "running": [], "counts": {"passed": 2, "failed": 0, "running": 0, "skipped": 0}, "more": False},
            )

        def changes(self, pull, page):
            read_calls.append(f"changes:{pull.number}:{page}")
            if page > 1:
                return []
            return [file("src/permissions.py", edit(4), url=azure_url(pull.number))]

    monkeypatch.setattr(hosts, "HOSTS", (*hosts.HOSTS, FakeAzure()))
    monkeypatch.setattr(github_issues, "_run_gh", pytest.fail)

    quay_project = {
        "id": "quay",
        "name": "Quay",
        "repo": "",
        "host": {"kind": "azure", "name": "Azure DevOps", "key": azure_key},
    }
    watch_events = [
        {"kind": "pr", "host": "azure", "project": "quay", "repo": azure_key, "number": 7, "title": "Azure PR 7", "url": azure_url(7), "at": "2026-03-09T10:00:00Z", "personal": True},
        {"kind": "pr", "host": "azure", "project": "quay", "repo": azure_key, "number": 8, "title": "Azure PR 8", "url": azure_url(8), "at": "2026-03-09T10:03:00Z", "personal": True},
    ]

    class FakeWatch:
        def status(self):
            return {"events": watch_events}

    # Asking for PRs [7, 8, 99]: 7 and 8 are verified in journal; 99 is NOT read and flags missing.
    result = reviews.read_batch(
        {"kind": "batch", "project": "quay", "pulls": [7, 8, 99]},
        [quay_project],
        tmp_path,
        FakeWatch(),
    )
    assert result["host"] == {"kind": "azure", "name": "Azure DevOps"}
    assert "checks:99" not in read_calls and "changes:99:1" not in read_calls
    assert set(read_calls) == {"checks:7", "checks:8", "changes:7:1", "changes:8:1"}
    assert result["files"][0]["path"] == "src/permissions.py"
    assert result["files"][0]["group"] == "first"
    assert result["checks"]["state"] == "unknown"
    assert result["checks"]["unreadPrs"] == [99]
    assert "#99" in result["problems"]["files"]
    assert len(result["linked"]) == 2

    # Valid verified pair [7, 8] reads cleanly with passing checks and zero diffs in watch_events.
    clean = reviews.read_batch(
        {"kind": "batch", "project": "quay", "pulls": [7, 8]},
        [quay_project],
        tmp_path,
        FakeWatch(),
    )
    assert clean["checks"]["state"] == "passed"
    assert clean["problems"] == {}
    assert "patch" not in json.dumps(watch_events)


def test_batch_route_on_unsupported_host_reports_unreadable_without_calling_github(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import azure_cli

    monkeypatch.setattr(github_issues, "_run_gh", pytest.fail)
    monkeypatch.setattr(azure_cli, "get", pytest.fail)
    unsupported = {
        "id": "quay",
        "name": "Quay",
        "repo": "",
        "host": {"kind": "other", "name": "GitLab", "key": "gitlab.com/fjord/quay"},
    }
    result = reviews.read_batch(
        {"kind": "batch", "project": "quay", "pulls": [7]},
        [unsupported],
        tmp_path,
        None,
    )
    assert result["checks"]["state"] == "unknown"
    assert "GitLab pull requests can’t be read yet." in result["problems"]["checks"]
    assert "GitLab pull requests can’t be read yet." in result["problems"]["files"]


def test_api_review_routes_batch_requests_and_keeps_diffs_out_of_journal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    app = server.MeridianServer(
        ("127.0.0.1", 0),
        server.MeridianRequestHandler,
        root=tmp_path / "projects",
        data=tmp_path / "data",
        scanner=lambda root: {
            "projects": [{"id": "alpha", "name": "Alpha", "repo": "team/port"}],
            "tasks": [],
        },
        fetcher=lambda projects: {},
    )
    app.watch._store(
        events=[
            {
                "kind": "pr",
                "project": "alpha",
                "repo": "team/port",
                "number": 7,
                "title": "Fix login",
                "url": "https://github.com/team/port/pull/7",
                "at": "2026-03-09T10:00:00Z",
                "personal": True,
            }
        ]
    )
    monkeypatch.setattr(
        github_pulls,
        "facts",
        lambda repo, num: (
            {"title": "Fix login", "state": "merged", "added": 3, "deleted": 1, "changed": 1},
            {"state": "passed", "failed": [], "running": [], "counts": {"passed": 1, "failed": 0, "running": 0, "skipped": 0}, "more": False},
        ),
    )
    monkeypatch.setattr(
        github_pulls,
        "files_page",
        lambda repo, num, page: [file("src/login.py", "@@ -1 +1 @@\n+verify()")] if page == 1 else [],
    )
    threading.Thread(target=app.serve_forever, daemon=True).start()
    try:
        port = app.server_address[1]
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        conn.request(
            "POST",
            "/api/review",
            json.dumps({"kind": "batch", "project": "alpha", "pulls": [7]}),
            {
                "Content-Type": "application/json",
                "Origin": f"http://127.0.0.1:{port}",
                "X-Meridian-Sessions": "1",
            },
        )
        res = conn.getresponse()
        payload = json.loads(res.read())
        conn.close()
        assert res.status == 200
        assert payload["source"] == "batch"
        assert payload["files"][0]["path"] == "src/login.py"
        assert payload["checks"]["state"] == "passed"
        journal_text = (tmp_path / "data" / "activity.json").read_text(encoding="utf-8")
        assert "verify()" not in journal_text and "patch" not in journal_text
    finally:
        app.shutdown()
        app.server_close()


def test_read_batch_accepts_more_than_200_prs_and_bounds_reading(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    events = [
        {
            "kind": "pr",
            "project": "alpha",
            "repo": "team/port",
            "number": n,
            "title": f"Chain PR #{n}",
            "url": f"https://github.com/team/port/pull/{n}",
            "at": f"2026-03-09T10:{n // 60:02d}:{n % 60:02d}Z",
            "personal": True,
        }
        for n in range(1, 251)
    ]

    class FakeWatch:
        def status(self) -> dict[str, Any]:
            return {"events": events}

    fetched: list[int] = []

    def fake_facts(repo: str, num: int):
        fetched.append(num)
        return (
            {"title": f"Chain PR #{num}", "state": "merged", "added": 2, "deleted": 0, "changed": 1},
            {"state": "passed", "failed": [], "running": [], "counts": {"passed": 1, "failed": 0, "running": 0, "skipped": 0}, "more": False},
        )

    monkeypatch.setattr(github_pulls, "facts", fake_facts)
    monkeypatch.setattr(
        github_pulls,
        "files_page",
        lambda repo, num, page: [file(f"src/f{num}.py", "@@ -1 +1 @@\n+x")] if page == 1 else [],
    )
    res = reviews.read_batch(
        {"kind": "batch", "project": "alpha", "pulls": list(range(1, 251))},
        [{"id": "alpha", "name": "Alpha", "repo": "team/port"}],
        tmp_path,
        FakeWatch(),
    )
    assert len(fetched) == reviews.MAX_BATCH_PRS
    assert len(res["pulls"]) == 250
    assert sum(1 for p in res["pulls"] if p.get("omitted")) == 250 - reviews.MAX_BATCH_PRS
    assert any("left out" in note for note in res["notes"])


def test_read_batch_reads_teammate_prs_and_respects_include_teammates_false(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    teammate = {
        "kind": "pr",
        "project": "alpha",
        "repo": "team/port",
        "number": 12,
        "title": "Teammate port change",
        "url": "https://github.com/team/port/pull/12",
        "at": "2026-03-09T11:00:00Z",
        "personal": False,
    }

    class FakeWatch:
        def status(self) -> dict[str, Any]:
            return {"events": [], "teammates": [teammate]}

    fetched: list[int] = []

    def fake_facts(repo: str, num: int):
        fetched.append(num)
        return (
            {"title": "Teammate port change", "state": "merged", "added": 5, "deleted": 1, "changed": 1},
            {"state": "passed", "failed": [], "running": [], "counts": {"passed": 1, "failed": 0, "running": 0, "skipped": 0}, "more": False},
        )

    monkeypatch.setattr(github_pulls, "facts", fake_facts)
    monkeypatch.setattr(
        github_pulls,
        "files_page",
        lambda repo, num, page: [file("src/port.py", "@@ -1 +1 @@\n+x")] if page == 1 else [],
    )
    projects = [{"id": "alpha", "name": "Alpha", "repo": "team/port"}]

    # Review desk can inspect a verified teammate PR from the local journal.
    opened = reviews.read_batch(
        {"kind": "batch", "project": "alpha", "pulls": [12]},
        projects,
        tmp_path,
        FakeWatch(),
    )
    assert fetched == [12]
    assert opened["files"][0]["path"] == "src/port.py"
    assert opened["checks"]["state"] == "passed"

    # Advisor passes exclude teammate PRs so they never leave the machine.
    fetched.clear()
    blocked = reviews.read_batch(
        {"kind": "batch", "project": "alpha", "pulls": [12], "includeTeammates": False},
        projects,
        tmp_path,
        FakeWatch(),
    )
    assert fetched == []
    assert blocked["checks"]["state"] == "unknown"
    assert blocked["checks"]["unreadPrs"] == [12]
