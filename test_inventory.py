from __future__ import annotations

from pathlib import Path

from inventory import purpose, scan


def _git_project(
    root: Path,
    relative: str,
    *,
    remote: str = "",
    branch: str = "main",
    updated: int | None = None,
) -> Path:
    project = root / relative
    git = project / ".git"
    git.mkdir(parents=True)
    (git / "HEAD").write_text(f"ref: refs/heads/{branch}\n", encoding="utf-8")
    if remote:
        (git / "config").write_text(
            '[remote "origin"]\n'
            f"\turl = {remote}\n"
            "\tfetch = +refs/heads/*:refs/remotes/origin/*\n",
            encoding="utf-8",
        )
    if updated is not None:
        logs = git / "logs"
        logs.mkdir()
        (logs / "HEAD").write_text(
            f"0000000 1111111 Test User <test@example.com> {updated} +0000\tcommit\n",
            encoding="utf-8",
        )
    return project


def _ticket(project: Path, feature: str, filename: str, body: str) -> None:
    issues = project / ".scratch" / feature / "issues"
    issues.mkdir(parents=True, exist_ok=True)
    (issues / filename).write_text(body, encoding="utf-8")


def test_scan_discovers_projects_and_prefers_ai4r_duplicate(tmp_path: Path) -> None:
    _git_project(
        tmp_path,
        "parallax",
        remote="https://github.com/JamesHWade/parallax.git",
        branch="main",
        updated=1797684465,
    )
    _git_project(
        tmp_path,
        "ai4r/parallax",
        remote="git@github.com:JamesHWade/parallax.git",
        branch="feature/local",
    )
    _git_project(
        tmp_path,
        "ai4r/crucible",
        remote="https://github.com/JamesHWade/crucible.git",
    )
    _git_project(tmp_path, "unrelated", remote="https://example.com/team/unrelated.git")
    (tmp_path / "broken-link").symlink_to(tmp_path / "does-not-exist")
    (tmp_path / "parallax-link").symlink_to(
        tmp_path / "parallax", target_is_directory=True
    )

    result = scan(tmp_path)
    projects = {project["id"]: project for project in result["projects"]}

    assert set(projects) == {"parallax", "crucible", "unrelated"}
    assert projects["parallax"]["path"] == "ai4r/parallax"
    assert projects["parallax"]["repo"] == "jameshwade/parallax"
    assert projects["parallax"]["branch"] == "feature/local"
    assert projects["parallax"]["updated"] == ""
    assert projects["crucible"]["name"] == "Crucible"
    assert projects["crucible"]["group"] == "ai4r"
    assert projects["unrelated"]["repo"] == ""


def test_scan_reports_root_stack_markers_in_stable_order_and_omits_unknown(
    tmp_path: Path,
) -> None:
    marked = _git_project(tmp_path, "marked")
    (marked / "DESCRIPTION").write_text(
        "Package: marked\nTitle: A package\n", encoding="utf-8"
    )
    (marked / "pyproject.toml").write_text(
        "[project]\nname = 'marked'\n", encoding="utf-8"
    )
    (marked / "package.json").write_text("{}\n", encoding="utf-8")
    unknown = _git_project(tmp_path, "unknown")
    nested = unknown / "vendor" / "nested"
    nested.mkdir(parents=True)
    (nested / "pyproject.toml").write_text("[project]\n", encoding="utf-8")
    outside = tmp_path / "package.json"
    outside.write_text("{}\n", encoding="utf-8")
    (unknown / "package.json").symlink_to(outside)

    projects = {project["id"]: project for project in scan(tmp_path)["projects"]}

    assert projects["marked"]["stacks"] == [
        "r-package",
        "python",
        "javascript",
    ]
    assert "stacks" not in projects["unknown"]


def test_scan_uses_root_source_fallback_without_nested_or_symlink_reads(
    tmp_path: Path,
) -> None:
    mixed = _git_project(tmp_path, "mixed")
    (mixed / "server.py").write_text("print('hello')\n", encoding="utf-8")
    (mixed / "game.test.mjs").write_text("export {};\n", encoding="utf-8")
    nested = mixed / "vendor" / "nested"
    nested.mkdir(parents=True)
    (nested / "pyproject.toml").write_text("[project]\n", encoding="utf-8")
    target = tmp_path / "outside.py"
    target.write_text("print('outside')\n", encoding="utf-8")
    (mixed / "linked.py").symlink_to(target)

    project = scan(tmp_path)["projects"][0]

    assert project["stacks"] == ["python", "javascript"]


def test_scan_returns_active_tasks_and_resolves_dependencies(tmp_path: Path) -> None:
    project = _git_project(tmp_path, "parallax")
    _ticket(
        project,
        "feature",
        "01-first-step.md",
        """# 01. First step\n\n**Status:** ready-for-agent\n\n**Blocked by:** None\n\nA concise first-step summary.\n\n## Acceptance criteria\n\n- [x] Preserve the input.\n- [ ] Verify the output.\n\n## Comments\n\n- [x] This comment is not acceptance.\n""",
    )
    _ticket(
        project,
        "feature",
        "02-second-step.md",
        """# 02. Second step\n\n**Status:** ready-for-agent\n\n**Blocked by:** 01\n\nThe second step depends on the first.\n\n## Acceptance criteria\n\n- [ ] Do the second step.\n""",
    )
    _ticket(
        project,
        "feature",
        "03-completed.md",
        """# 03. Completed\n\n**Status:** ready-for-agent\n\n**Blocked by:** None\n\nAlready done.\n\n## Acceptance criteria\n\n- [x] It is complete.\n""",
    )
    _ticket(
        project,
        "feature",
        "04-wontfix.md",
        """# 04. Won't fix\n\n**Status:** wontfix\n\nNo work.\n""",
    )
    _ticket(
        project,
        "feature",
        "05-research-question.md",
        """# 05. Research question\n\nType: research\nStatus: ready-for-agent\n\nThis is exploratory, not a task.\n""",
    )
    _ticket(
        project,
        "feature",
        "06-human-gate.md",
        """# 06. Human gate\n\n**Status:** ready-for-human\n\n**Requires:** An internal reviewer\n\nA human must review this.\n\n## Acceptance criteria\n\n- [ ] Review the result.\n""",
    )
    _ticket(
        project,
        "feature",
        "07-resolved-wayfinding.md",
        """# 07. Resolved question\n\nType: grilling\nStatus: resolved\n\nThe question is answered.\n""",
    )

    result = scan(tmp_path)
    tasks = {task["id"]: task for task in result["tasks"]}

    assert set(tasks) == {
        "local:parallax/feature/01",
        "local:parallax/feature/02",
        "local:parallax/feature/06",
    }
    first = tasks["local:parallax/feature/01"]
    assert first["title"] == "First step"
    assert first["notes"] == "A concise first-step summary."
    assert first["source"] == "local"
    assert first["ref"] == ".scratch/feature/issues/01-first-step.md"
    assert first["role"] == "ready-for-agent"
    assert first["status"] == "todo"
    assert first["blockedBy"] == []
    assert first["checklist"] == [
        {"text": "Preserve the input.", "done": True},
        {"text": "Verify the output.", "done": False},
    ]
    second = tasks["local:parallax/feature/02"]
    assert second["blockedBy"] == ["local:parallax/feature/01"]
    assert second["status"] == "blocked"
    gate = tasks["local:parallax/feature/06"]
    assert gate["requires"] == "An internal reviewer"
    assert gate["blockedBy"] == []
    assert gate["status"] == "blocked"


def test_scan_ignores_completed_blockers_and_keeps_cross_feature_blockers(
    tmp_path: Path,
) -> None:
    project = _git_project(tmp_path, "parallax")
    _ticket(
        project,
        "one",
        "01-done.md",
        """# 01. Done\n\nStatus: ready-for-agent\nBlocked by: None\n\nDone.\n\n## Acceptance criteria\n- [x] Complete\n""",
    )
    _ticket(
        project,
        "two",
        "01-next.md",
        """# 01. Next\n\nStatus: ready-for-agent\nBlocked by: one/01, one/02\n\nContinue the work.\n\n## Acceptance criteria\n- [ ] Continue\n""",
    )
    _ticket(
        project,
        "one",
        "02-open.md",
        """# 02. Open\n\nStatus: ready-for-agent\nBlocked by: None\n\nAn open dependency.\n\n## Acceptance criteria\n- [ ] Do it\n""",
    )

    result = scan(tmp_path)
    tasks = {task["id"]: task for task in result["tasks"]}
    next_task = tasks["local:parallax/two/01"]

    assert next_task["blockedBy"] == ["local:parallax/one/02"]
    assert next_task["status"] == "blocked"


def test_scan_resolves_quoted_titles_and_preserves_unknown_blockers(
    tmp_path: Path,
) -> None:
    project = _git_project(tmp_path, "crucible")
    _ticket(
        project,
        "crucible",
        "01-target.md",
        """# Shell: connect safely and keep context

Status: ready-for-agent
Blocked by: None

The target ticket has an active acceptance item.

## Acceptance criteria

- [ ] Connect the shell.
""",
    )
    _ticket(
        project,
        "crucible",
        "02-complete.md",
        """# Finished and archived

Status: ready-for-agent
Blocked by: None

## Acceptance criteria

- [x] It is complete.
""",
    )
    _ticket(
        project,
        "pilot",
        "01-dependent.md",
        """# Pilot dependent

Status: ready-for-agent
Blocked by: "Shell: connect safely and keep context" in .scratch/crucible, "Finished and archived" in .scratch/crucible, "Unknown and important" in .scratch/missing, 99, None (can start immediately)

Continue only after the dependencies are understood.

## Acceptance criteria

- [ ] Continue the pilot.
""",
    )

    result = scan(tmp_path)
    dependent = next(
        task for task in result["tasks"] if task["title"] == "Pilot dependent"
    )

    assert dependent["blockedBy"] == [
        "local:crucible/crucible/01",
        "Unknown and important in .scratch/missing",
        "99",
    ]
    assert dependent["status"] == "blocked"


def test_scan_keeps_multiline_checklist_text_and_blocks_needs_info(
    tmp_path: Path,
) -> None:
    project = _git_project(tmp_path, "crucible")
    _ticket(
        project,
        "pilot",
        "01-multiline.md",
        """# Shell: retain the useful title

Status: needs-info
Tags: crucible, enhancement, shell
Blocked by: None
ADO: 123
**Priority:** P1

A useful first sentence for this ticket.

- [ ] Keep the first line and
  continue with the second line and [a link](https://example.com).
- [x] Already done.

## Comments

- [ ] This comment is not an acceptance item.
""",
    )

    result = scan(tmp_path)
    task = result["tasks"][0]

    assert task["title"] == "Shell: retain the useful title"
    assert task["notes"] == "A useful first sentence for this ticket."
    assert "Tags:" not in task["notes"]
    assert task["role"] == "needs-info"
    assert task["status"] == "blocked"
    assert task["checklist"] == [
        {
            "text": "Keep the first line and continue with the second line and [a link](https://example.com).",
            "done": False,
        },
        {"text": "Already done.", "done": True},
    ]


def test_cross_project_requirements_keep_human_approval(tmp_path):
    first = _git_project(tmp_path, "parallax")
    second = _git_project(tmp_path, "ai4r/crucible")
    _ticket(first, "example", "01-prepare.md", "# Prepare\nStatus: ready-for-agent")
    link = "[Prepare](../../../../../parallax/.scratch/example/issues/01-prepare.md)"
    _ticket(
        second,
        "shell",
        "01-show.md",
        f"# Show\nStatus: ready-for-agent\nRequires: {link}",
    )
    _ticket(
        second,
        "shell",
        "02-check.md",
        f"# Check\nStatus: ready-for-human\nRequires: {link}, approval",
    )
    tasks = {t["id"]: t for t in scan(tmp_path)["tasks"]}
    show = tasks["local:crucible/shell/01"]
    assert show["blockedBy"] == ["local:parallax/example/01"]
    assert show["requires"] == ""
    check = tasks["local:crucible/shell/02"]
    assert check["blockedBy"] == show["blockedBy"]
    assert "approval" in check["requires"]


def test_scan_names_each_ticket_folder_and_keeps_what_it_finished(tmp_path):
    project = _git_project(tmp_path, "parallax")
    _ticket(project, "move", "01-pack.md", "# 01: Pack\nStatus: done\n")
    _ticket(project, "move", "02-lift.md", "# 02: Lift\nStatus: wontfix\n")
    _ticket(project, "move", "03-unpack.md", "# 03: Unpack\nStatus: ready-for-agent\n")
    _ticket(project, "past", "01-old.md", "# 01: Old\nStatus: done\n")
    (project / ".scratch/move/spec.md").write_text(
        "# Move the lab\n\nPart of [#4](https://github.com/a/b/issues/4).\n\n"
        "## Goal\nEvery bench is [ready](x.md) by spring. It stays tidy.\n",
        encoding="utf-8",
    )

    efforts = {effort["id"]: effort for effort in scan(tmp_path)["efforts"]}

    assert efforts["local:parallax/move"] == {
        "id": "local:parallax/move",
        "project": "parallax",
        "title": "Move the lab",
        "goal": "Every bench is ready by spring. It stays tidy.",
        "finished": [
            {"id": "local:parallax/move/01", "title": "01: Pack"},
            {"id": "local:parallax/move/02", "title": "02: Lift", "dropped": True},
        ],
    }
    # The last ticket to close still leaves proof that it did.
    past = efforts["local:parallax/past"]
    assert (past["title"], past["goal"], len(past["finished"])) == ("", "", 1)


def test_purpose_prefers_a_stated_goal_and_stays_short():
    assert purpose("Intro.\n\n**Goal:** Ship it.\n\nMore.") == "Ship it."
    assert purpose("# T\n\nReaders wait too long.") == "Readers wait too long."
    assert purpose("Part of #4\n\nhttps://example.com/x\n\nReal words.") == "Real words."
    assert purpose("One sentence here. " * 30).count("One sentence") < 12
    assert purpose(None) == purpose("") == ""


def test_scan_counts_open_tickets_in_any_words_and_reports_the_rest(
    tmp_path: Path,
) -> None:
    project = _git_project(tmp_path, "rill")
    bodies = {
        "01-open.md": "# Open\n\nStatus: open\n",
        "02-plain.md": "# Plain\n\nNo status line.\n",
        "03-stuck.md": "# Stuck\n\nStatus: blocked\n",
        "04-question.md": "# Question\n\nType: grilling\nStatus: open\n",
        "05-copy.md": "# Copy\n\nStatus: duplicate\n",
        "06-done.md": "# Done\n\nStatus: closed\n",
        "README.md": "# Index\n\nHow these tickets work.\n",
        "unnumbered.md": "# Unnumbered\n\nStatus: open\n",
    }
    for name, body in bodies.items():
        _ticket(project, "loop", name, body)

    result = scan(tmp_path)

    assert {task["title"]: task["role"] for task in result["tasks"]} == {
        "Open": "needs-triage",
        "Plain": "needs-triage",
        "Stuck": "needs-info",
    }
    assert result["sources"] == {
        "rill": {
            "tickets": 3,
            "aside": {"questions": 1, "unnumbered": 1},
            "branch": "",
            "behind": 0,
        }
    }
    assert [ticket["title"] for ticket in result["closed"]] == ["Done"]
    assert result["efforts"][0]["finished"] == [
        {"id": "local:rill/loop/05", "title": "Copy", "dropped": True},
        {"id": "local:rill/loop/06", "title": "Done"},
    ]
