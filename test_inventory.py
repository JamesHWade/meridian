from __future__ import annotations

import json
from pathlib import Path

import pytest

from inventory import portfolio, purpose, scan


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


def test_scan_discovers_projects_and_prefers_a_grouped_duplicate(tmp_path: Path) -> None:
    _git_project(
        tmp_path,
        "tidepool",
        remote="https://github.com/Someone/tidepool.git",
        branch="main",
        updated=1797684465,
    )
    _git_project(
        tmp_path,
        "lab/tidepool",
        remote="git@github.com:Someone/tidepool.git",
        branch="feature/local",
    )
    _git_project(
        tmp_path,
        "lab/inkwell",
        remote="https://github.com/Someone/inkwell.git",
    )
    _git_project(tmp_path, "unrelated", remote="https://example.com/team/unrelated.git")
    (tmp_path / "broken-link").symlink_to(tmp_path / "does-not-exist")
    (tmp_path / "tidepool-link").symlink_to(
        tmp_path / "tidepool", target_is_directory=True
    )

    result = scan(tmp_path, groups=("lab", "nowhere"), names={"inkwell": "InkWell"})
    projects = {project["id"]: project for project in result["projects"]}

    assert set(projects) == {"tidepool", "inkwell", "unrelated"}
    assert projects["tidepool"]["path"] == "lab/tidepool"
    assert projects["tidepool"]["repo"] == "someone/tidepool"
    assert projects["tidepool"]["branch"] == "feature/local"
    assert projects["tidepool"]["updated"] == ""
    assert projects["inkwell"]["name"] == "InkWell"
    assert projects["tidepool"]["name"] == "Tidepool"
    assert projects["inkwell"]["group"] == "lab"
    assert projects["unrelated"]["repo"] == ""


def test_scan_leaves_folders_of_projects_alone_until_they_are_named(
    tmp_path: Path,
) -> None:
    _git_project(tmp_path, "tidepool")
    _git_project(tmp_path, "lab/inkwell")

    assert [p["id"] for p in scan(tmp_path)["projects"]] == ["tidepool"]


def test_windows_junctions_are_treated_like_directory_links(tmp_path, monkeypatch):
    _git_project(tmp_path, "keep")
    linked = _git_project(tmp_path, "linked")
    marker = _git_project(tmp_path, "marker") / ".git"
    _git_project(tmp_path, "group/hidden")
    junctions = {linked, marker, tmp_path / "group"}
    monkeypatch.setattr(Path, "is_junction", lambda path: path in junctions)
    result = scan(tmp_path, groups=("group",))
    assert [p["id"] for p in result["projects"]] == ["keep"]


@pytest.mark.parametrize(
    ("stored", "expected"),
    [
        (
            {"groups": ["lab"], "names": {"InkWell": " Ink Well "}},
            {"groups": ("lab",), "names": {"inkwell": "Ink Well"}},
        ),
        (
            {
                "groups": ["", ".", "..", "../up", "a/b", "a\\b", "D:", "Projects", 3, None],
                "names": {"moth": "", "kite": 4},
            },
            {"groups": (), "names": {}},
        ),
        ({"groups": "lab", "names": ["moth"]}, {"groups": (), "names": {}}),
        (["lab"], {}),
    ],
)
def test_portfolio_keeps_only_plain_folders_and_real_names(
    tmp_path: Path, stored: object, expected: object
) -> None:
    (tmp_path / "portfolio.json").write_text(json.dumps(stored), encoding="utf-8")
    assert portfolio(tmp_path) == expected


def test_portfolio_is_optional(tmp_path: Path) -> None:
    assert portfolio(tmp_path) == {}
    (tmp_path / "portfolio.json").write_text("{", encoding="utf-8")
    assert portfolio(tmp_path) == {}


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
    project = _git_project(tmp_path, "tidepool")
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
        "local:tidepool/feature/01",
        "local:tidepool/feature/02",
        "local:tidepool/feature/06",
    }
    first = tasks["local:tidepool/feature/01"]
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
    second = tasks["local:tidepool/feature/02"]
    assert second["blockedBy"] == ["local:tidepool/feature/01"]
    assert second["status"] == "blocked"
    gate = tasks["local:tidepool/feature/06"]
    assert gate["requires"] == "An internal reviewer"
    assert gate["blockedBy"] == []
    assert gate["status"] == "blocked"


def test_scan_ignores_completed_blockers_and_keeps_cross_feature_blockers(
    tmp_path: Path,
) -> None:
    project = _git_project(tmp_path, "tidepool")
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
    next_task = tasks["local:tidepool/two/01"]

    assert next_task["blockedBy"] == ["local:tidepool/one/02"]
    assert next_task["status"] == "blocked"


def test_scan_resolves_quoted_titles_and_preserves_unknown_blockers(
    tmp_path: Path,
) -> None:
    project = _git_project(tmp_path, "inkwell")
    _ticket(
        project,
        "inkwell",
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
        "inkwell",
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
Blocked by: "Shell: connect safely and keep context" in .scratch/inkwell, "Finished and archived" in .scratch/inkwell, "Unknown and important" in .scratch/missing, 99, None (can start immediately)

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
        "local:inkwell/inkwell/01",
        "Unknown and important in .scratch/missing",
        "99",
    ]
    assert dependent["status"] == "blocked"


def test_scan_keeps_multiline_checklist_text_and_blocks_needs_info(
    tmp_path: Path,
) -> None:
    project = _git_project(tmp_path, "inkwell")
    _ticket(
        project,
        "pilot",
        "01-multiline.md",
        """# Shell: retain the useful title

Status: needs-info
Tags: inkwell, enhancement, shell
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
    first = _git_project(tmp_path, "tidepool")
    second = _git_project(tmp_path, "lab/inkwell")
    _ticket(first, "example", "01-prepare.md", "# Prepare\nStatus: ready-for-agent")
    link = "[Prepare](../../../../../tidepool/.scratch/example/issues/01-prepare.md)"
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
    tasks = {t["id"]: t for t in scan(tmp_path, groups=("lab",))["tasks"]}
    show = tasks["local:inkwell/shell/01"]
    assert show["blockedBy"] == ["local:tidepool/example/01"]
    assert show["requires"] == ""
    check = tasks["local:inkwell/shell/02"]
    assert check["blockedBy"] == show["blockedBy"]
    assert "approval" in check["requires"]


def test_scan_names_each_ticket_folder_and_keeps_what_it_finished(tmp_path):
    project = _git_project(tmp_path, "tidepool")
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

    assert efforts["local:tidepool/move"] == {
        "id": "local:tidepool/move",
        "project": "tidepool",
        "title": "Move the lab",
        "goal": "Every bench is ready by spring. It stays tidy.",
        "finished": [
            {"id": "local:tidepool/move/01", "title": "01: Pack"},
            {"id": "local:tidepool/move/02", "title": "02: Lift", "dropped": True},
        ],
    }
    # The last ticket to close still leaves proof that it did.
    past = efforts["local:tidepool/past"]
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
    project = _git_project(tmp_path, "brook")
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
        "brook": {
            "tickets": 3,
            "aside": {"questions": 1, "unnumbered": 1},
            "branch": "",
            "behind": 0,
        }
    }
    assert [ticket["title"] for ticket in result["closed"]] == ["Done"]
    assert result["efforts"][0]["finished"] == [
        {"id": "local:brook/loop/05", "title": "Copy", "dropped": True},
        {"id": "local:brook/loop/06", "title": "Done"},
    ]


def test_portfolio_parses_and_validates_relationship_and_notes_keys(
    tmp_path: Path,
) -> None:
    stored = {
        "groups": ["work"],
        "names": {"my-api": "My API"},
        "stances": {
            "Org/Shared-App": "ALLIED",
            "upstream/lib": "foreign",
            "mine": "sovereign",
            "bad-stance": "enemy",
            "": "allied",
            "non-str": 123,
        },
        "links": [
            {"from": "core-lib", "to": "web-app"},
            {"from": "core-lib", "to": "web-app", "kind": "dependency"},
            {"from": "athenaeum:strategy", "to": "web-app", "kind": "charter"},
            {"from": "same", "to": "same"},
            {"from": "core-lib", "to": "web-app", "kind": "unknown"},
            "not-a-dict",
        ],
        "leagues": [
            {"id": "Verse Suite", "name": "Verse Suite", "members": ["core-lib", "web-app", "core-lib", ""]},
            {"id": "verse-suite", "name": "Duplicate", "members": ["other"]},
            {"name": "Empty Members", "members": []},
            {"name": "   ", "members": ["a"]},
        ],
        "watchports": [
            {"repo": "Owner/Pkg.git", "name": "Pkg", "usedBy": ["web-app", "web-app", ""]},
            {"repo": "owner/pkg", "usedBy": ["ignored-dupe"]},
            {"repo": "not-a-repo"},
            {"repo": "too/many/parts"},
        ],
        "notes": {
            "vaults": [
                {
                    "id": "Obsidian",
                    "path": "~/Documents/Notes",
                    "estates": [
                        {"id": "Strategy", "name": "Strategy", "folder": "Strategy/Plans"},
                        {"name": "Traversal", "folder": "../secret"},
                        {"name": "Absolute", "folder": "/etc"},
                        {"id": "strategy", "name": "Dup", "folder": "Dup"},
                    ],
                    "inbox": "Inbox",
                    "ignore": [".obsidian", ".trash", "../bad", ".obsidian"],
                },
                {"id": "obsidian", "path": "~/Duplicate"},
                {"path": ""},
            ]
        },
    }
    (tmp_path / "portfolio.json").write_text(json.dumps(stored), encoding="utf-8")

    parsed = portfolio(tmp_path)

    assert parsed["groups"] == ("work",)
    assert parsed["names"] == {"my-api": "My API"}
    assert parsed["stances"] == {
        "org/shared-app": "allied",
        "upstream/lib": "foreign",
        "mine": "sovereign",
    }
    assert parsed["links"] == (
        {"from": "core-lib", "to": "web-app", "kind": "dependency"},
        {"from": "athenaeum:strategy", "to": "web-app", "kind": "charter"},
    )
    assert parsed["leagues"] == (
        {"id": "verse-suite", "name": "Verse Suite", "members": ("core-lib", "web-app")},
    )
    assert parsed["watchports"] == (
        {"repo": "owner/pkg", "name": "Pkg", "usedBy": ("web-app",)},
    )
    assert parsed["notes"] == {
        "vaults": (
            {
                "id": "obsidian",
                "path": "~/Documents/Notes",
                "estates": (
                    {"id": "strategy", "name": "Strategy", "folder": "Strategy/Plans"},
                ),
                "inbox": "Inbox",
                "ignore": (".obsidian", ".trash"),
            },
        )
    }

    # scan() accepts **portfolio(data) and keeps local note vault paths out of the client payload.
    _git_project(tmp_path, "web-app")
    result = scan(tmp_path, **parsed)
    assert result["portfolio"] == {
        "stances": {
            "org/shared-app": "allied",
            "upstream/lib": "foreign",
            "mine": "sovereign",
        },
        "links": [
            {"from": "core-lib", "to": "web-app", "kind": "dependency"},
            {"from": "athenaeum:strategy", "to": "web-app", "kind": "charter"},
        ],
        "leagues": [
            {"id": "verse-suite", "name": "Verse Suite", "members": ["core-lib", "web-app"]},
        ],
        "watchports": [
            {"repo": "owner/pkg", "name": "Pkg", "usedBy": ["web-app"]},
        ],
    }
    assert "notes" not in result["portfolio"]


def test_scan_detects_local_supply_lines_across_ecosystems_without_leaking_to_osv(
    tmp_path: Path,
) -> None:
    import lockfiles

    # R packages: core-r -> app-r (via Imports) and remote match
    core_r = _git_project(tmp_path, "core-r", remote="https://github.com/me/core-r.git")
    (core_r / "DESCRIPTION").write_text(
        "Package: coreR\nVersion: 1.2.0\n", encoding="utf-8"
    )
    app_r = _git_project(tmp_path, "app-r", remote="https://github.com/me/app-r.git")
    (app_r / "DESCRIPTION").write_text(
        "Package: appR\nVersion: 0.4.0\nImports: coreR (>= 1.0.0)\nRemotes: upstream/watchpkg\n",
        encoding="utf-8",
    )

    # Python packages with PEP 503 normalization (py_core <-> py-core)
    py_core = _git_project(tmp_path, "py-core")
    (py_core / "pyproject.toml").write_text(
        '[project]\nname = "py_core"\nversion = "2.1.0"\n', encoding="utf-8"
    )
    py_app = _git_project(tmp_path, "py-app")
    (py_app / "pyproject.toml").write_text(
        '[project]\nname = "py-app"\nversion = "0.5.0"\ndependencies = ["py-core>=2.0.0", "py-app>=0.1.0"]\n',
        encoding="utf-8",
    )
    # A private/editable uv.lock entry must still be kept out of OSV read_lockfiles()
    (py_app / "uv.lock").write_text(
        '[[package]]\nname = "py-core"\nversion = "2.1.0"\nsource = { editable = "../py-core" }\n',
        encoding="utf-8",
    )

    # JS / npm packages
    js_lib = _git_project(tmp_path, "js-lib")
    (js_lib / "package.json").write_text(
        json.dumps({"name": "@me/ui", "version": "3.0.0", "private": True}),
        encoding="utf-8",
    )
    js_web = _git_project(tmp_path, "js-web")
    (js_web / "package.json").write_text(
        json.dumps(
            {"name": "js-web", "version": "1.0.0", "dependencies": {"@me/ui": "^2.9.0"}}
        ),
        encoding="utf-8",
    )

    # Rust crates
    rs_core = _git_project(tmp_path, "rs-core")
    (rs_core / "Cargo.toml").write_text(
        '[package]\nname = "rs_core"\nversion = "0.8.0"\n', encoding="utf-8"
    )
    rs_cli = _git_project(tmp_path, "rs-cli")
    (rs_cli / "Cargo.toml").write_text(
        '[package]\nname = "rs-cli"\nversion = "0.2.0"\n[dependencies]\nrs-core = { version = "0.7.0", path = "../rs-core" }\n',
        encoding="utf-8",
    )

    cfg = {
        "links": [
            # Duplicate of already-detected manifest edge should not double up.
            {"from": "py-core", "to": "py-app", "kind": "dependency"},
            # Distinct service link should be preserved.
            {"from": "py-app", "to": "js-web", "kind": "service"},
            # Self-link should be ignored.
            {"from": "js-web", "to": "js-web", "kind": "dependency"},
        ],
        "watchports": [
            {"repo": "upstream/watchpkg", "usedBy": ["py-app"]},
        ],
    }
    (tmp_path / "portfolio.json").write_text(json.dumps(cfg), encoding="utf-8")

    result = scan(tmp_path, **portfolio(tmp_path))
    lines = result["supplyLines"]
    by_pair = {(e["from"], e["to"], e["kind"]): e for e in lines}

    assert by_pair["core-r", "app-r", "dependency"]["package"] == "coreR"
    assert by_pair["core-r", "app-r", "dependency"]["declaredVersion"] == "1.0.0"
    assert by_pair["core-r", "app-r", "dependency"]["upstreamVersion"] == "1.2.0"

    assert by_pair["py-core", "py-app", "dependency"]["package"] == "py_core"
    assert by_pair["py-core", "py-app", "dependency"]["source"] == "manifest"
    assert sum(1 for e in lines if (e["from"], e["to"]) == ("py-core", "py-app")) == 1

    assert by_pair["js-lib", "js-web", "dependency"]["declaredVersion"] == "2.9.0"
    assert by_pair["js-lib", "js-web", "dependency"]["upstreamVersion"] == "3.0.0"

    assert by_pair["rs-core", "rs-cli", "dependency"]["declaredVersion"] == "0.7.0"
    assert by_pair["rs-core", "rs-cli", "dependency"]["upstreamVersion"] == "0.8.0"

    assert ("watchport:upstream/watchpkg", "app-r", "dependency") in by_pair
    assert ("watchport:upstream/watchpkg", "py-app", "dependency") in by_pair
    assert by_pair["py-app", "js-web", "service"]["source"] == "config"
    assert all(e["from"] != e["to"] for e in lines)

    # OSV.dev lockfile reader must still exclude editable/local private deps.
    assert lockfiles.read_lockfiles(py_app)["dependencies"] == []
    assert result["supplyUnread"] == []


def test_scan_marks_supply_unread_when_manifest_is_malformed(tmp_path: Path):
    lib = _git_project(tmp_path, "js-lib")
    (lib / "package.json").write_text(
        json.dumps({"name": "js-lib", "version": "2.0.0"}), encoding="utf-8"
    )
    app = _git_project(tmp_path, "js-app")
    (app / "package.json").write_text("{broken json", encoding="utf-8")

    result = scan(tmp_path)
    assert result["supplyLines"] == []
    assert result["supplyUnread"] == ["js-app"]

    # Upstream malformed manifest is also flagged.
    (app / "package.json").write_text(
        json.dumps({"name": "js-app", "dependencies": {"js-lib": "^1.0.0"}}),
        encoding="utf-8",
    )
    (lib / "package.json").write_text("{broken json", encoding="utf-8")
    result2 = scan(tmp_path)
    assert result2["supplyLines"] == []
    assert result2["supplyUnread"] == ["js-lib"]


def test_extract_version_hint_is_order_independent_for_upper_bounds() -> None:
    import lockfiles

    assert lockfiles._extract_version_hint(">=1.0.0,<2.0.0") == "1.0.0"
    assert lockfiles._extract_version_hint("<2.0.0,>=1.0.0") == "1.0.0"
    assert lockfiles._extract_version_hint("<2.0.0") == ""
    assert lockfiles._extract_version_hint(">= 1.2.0, < 2.0.0; python_version >= '3.11'") == "1.2.0"


def test_scan_preserves_multiple_section_constraints_on_same_dependency(tmp_path: Path) -> None:
    lib = _git_project(tmp_path, "js-lib")
    (lib / "package.json").write_text(
        json.dumps({"name": "js-lib", "version": "2.0.0"}), encoding="utf-8"
    )
    app = _git_project(tmp_path, "js-app")
    (app / "package.json").write_text(
        json.dumps(
            {
                "name": "js-app",
                "dependencies": {"js-lib": "2.0.0"},
                "peerDependencies": {"js-lib": "1.0.0"},
            }
        ),
        encoding="utf-8",
    )
    result = scan(tmp_path)
    edge = next(e for e in result["supplyLines"] if (e["from"], e["to"]) == ("js-lib", "js-app"))
    assert edge["declaredSpecs"] == ["2.0.0", "1.0.0"]


def test_scan_handles_npm_optional_dependencies_and_parenthesized_pep508(tmp_path: Path) -> None:
    lib = _git_project(tmp_path, "js-lib")
    (lib / "package.json").write_text(
        json.dumps({"name": "js-lib", "version": "2.0.0"}), encoding="utf-8"
    )
    app = _git_project(tmp_path, "js-app")
    (app / "package.json").write_text(
        json.dumps({"name": "js-app", "optionalDependencies": {"js-lib": "1.0.0"}}),
        encoding="utf-8",
    )
    py_core = _git_project(tmp_path, "py-core")
    (py_core / "pyproject.toml").write_text(
        '[project]\nname = "py-core"\nversion = "2.0.0"\n', encoding="utf-8"
    )
    py_app = _git_project(tmp_path, "py-app")
    (py_app / "pyproject.toml").write_text(
        '[project]\nname = "py-app"\ndependencies = ["py-core (==1.0.0)"]\n',
        encoding="utf-8",
    )
    result = scan(tmp_path)
    by_pair = {(e["from"], e["to"]): e for e in result["supplyLines"]}
    assert by_pair["js-lib", "js-app"]["declaredSpecs"] == ["1.0.0"]
    assert by_pair["py-core", "py-app"]["declaredVersion"] == "1.0.0"
    assert by_pair["py-core", "py-app"]["declaredSpec"] == "==1.0.0"


def test_scan_detects_cargo_target_dependencies_and_pnpm_workspace_pins(tmp_path: Path) -> None:
    rs_core = _git_project(tmp_path, "rs-core")
    (rs_core / "Cargo.toml").write_text(
        '[package]\nname = "rs-core"\nversion = "2.0.0"\n', encoding="utf-8"
    )
    rs_app = _git_project(tmp_path, "rs-app")
    (rs_app / "Cargo.toml").write_text(
        '[package]\nname = "rs-app"\nversion = "0.1.0"\n\n[target.\'cfg(unix)\'.dependencies]\nrs-core = "=1.0.0"\n',
        encoding="utf-8",
    )
    js_core = _git_project(tmp_path, "js-core")
    (js_core / "package.json").write_text(
        json.dumps({"name": "js-core", "version": "2.0.0"}), encoding="utf-8"
    )
    js_app = _git_project(tmp_path, "js-app")
    (js_app / "package.json").write_text(
        json.dumps(
            {
                "name": "js-app",
                "dependencies": {
                    "js-core": "workspace:1.0.0",
                    "core-alias": "npm:js-core@1.0.0",
                },
            }
        ),
        encoding="utf-8",
    )
    js_alias_only = _git_project(tmp_path, "js-alias-only")
    (js_alias_only / "package.json").write_text(
        json.dumps({"name": "js-alias-only", "dependencies": {"aliased": "npm:js-core@1.0.0"}}),
        encoding="utf-8",
    )
    result = scan(tmp_path)
    by_pair = {(e["from"], e["to"]): e for e in result["supplyLines"]}
    assert by_pair["rs-core", "rs-app"]["declaredSpecs"] == ["=1.0.0"]
    assert by_pair["js-core", "js-app"]["declaredVersion"] == "1.0.0"
    assert by_pair["js-core", "js-app"]["declaredSpec"] == "1.0.0"
    assert by_pair["js-core", "js-alias-only"]["package"] == "js-core"
    assert by_pair["js-core", "js-alias-only"]["declaredVersion"] == "1.0.0"

    # Long Python constraints past 64 chars must not be truncated before evaluation.
    py_core = _git_project(tmp_path, "py-core")
    (py_core / "pyproject.toml").write_text(
        '[project]\nname = "py-core"\nversion = "2.0.0"\n', encoding="utf-8"
    )
    long_spec = ">=2.0.0," + ",".join(f"!=2.0.{i}" for i in range(1, 12)) + ",!=2.0.0"
    assert len(long_spec) > 64
    py_app = _git_project(tmp_path, "py-app")
    (py_app / "pyproject.toml").write_text(
        f'[project]\nname = "py-app"\ndependencies = ["py-core{long_spec}"]\n',
        encoding="utf-8",
    )
    result2 = scan(tmp_path)
    edge = next(e for e in result2["supplyLines"] if (e["from"], e["to"]) == ("py-core", "py-app"))
    assert edge["declaredSpec"] == long_spec
    assert edge["declaredSpecs"] == [long_spec]


def test_scan_marks_dynamic_python_dependencies_unread(tmp_path: Path) -> None:
    py_core = _git_project(tmp_path, "py-core")
    (py_core / "pyproject.toml").write_text(
        '[project]\nname = "py-core"\nversion = "2.0.0"\n', encoding="utf-8"
    )
    py_app = _git_project(tmp_path, "py-app")
    (py_app / "pyproject.toml").write_text(
        '[project]\nname = "py-app"\ndynamic = ["dependencies"]\n\n'
        '[tool.setuptools.dynamic]\ndependencies = {file = ["requirements.txt"]}\n',
        encoding="utf-8",
    )
    (py_app / "requirements.txt").write_text("py-core==1.0.0\n", encoding="utf-8")
    result = scan(tmp_path)
    assert "py-app" in result["supplyUnread"]


def test_scan_preserves_pinned_poetry_and_cargo_sources(tmp_path: Path) -> None:
    py_core = _git_project(tmp_path, "py-core")
    (py_core / "pyproject.toml").write_text(
        '[project]\nname = "py-core"\nversion = "2.0.0"\n', encoding="utf-8"
    )
    py_app = _git_project(tmp_path, "py-app")
    (py_app / "pyproject.toml").write_text(
        '[tool.poetry]\nname = "py-app"\nversion = "0.1.0"\n\n'
        '[tool.poetry.dependencies]\n'
        'python = "^3.12"\n'
        'py-core = { git = "https://github.com/player/py-core.git", tag = "v1.0.0" }\n',
        encoding="utf-8",
    )
    rs_core = _git_project(tmp_path, "rs-core")
    (rs_core / "Cargo.toml").write_text(
        '[package]\nname = "rs-core"\nversion = "2.0.0"\n', encoding="utf-8"
    )
    rs_app = _git_project(tmp_path, "rs-app")
    (rs_app / "Cargo.toml").write_text(
        '[package]\nname = "rs-app"\nversion = "0.1.0"\n\n'
        '[dependencies]\n'
        'rs-core = { git = "https://github.com/player/rs-core.git", tag = "v1.0.0" }\n',
        encoding="utf-8",
    )
    result = scan(tmp_path)
    by_pair = {(e["from"], e["to"]): e for e in result["supplyLines"]}
    assert by_pair["py-core", "py-app"]["declaredSpecs"] == [
        "git:https://github.com/player/py-core.git#v1.0.0"
    ]
    assert by_pair["py-core", "py-app"]["declaredVersion"] == ""
    assert by_pair["rs-core", "rs-app"]["declaredSpecs"] == [
        "git:https://github.com/player/rs-core.git#v1.0.0"
    ]
    assert by_pair["rs-core", "rs-app"]["declaredVersion"] == ""
