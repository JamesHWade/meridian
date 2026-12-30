from __future__ import annotations

import datetime as dt
import http.client
import json
import subprocess
import threading
from pathlib import Path
from typing import Any

import pytest

import advisor
import agent_commands
import reviews
import server


def _init_git_repo(path: Path, roadmap_text: str) -> None:
    path.mkdir(parents=True, exist_ok=True)
    subprocess.run(["git", "init", "-q", "-b", "main"], cwd=path, check=True)
    subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=path, check=True)
    subprocess.run(["git", "config", "user.name", "Test"], cwd=path, check=True)
    (path / "docs").mkdir(exist_ok=True)
    (path / "docs" / "roadmap.md").write_text(roadmap_text, encoding="utf-8")
    subprocess.run(["git", "add", "docs/roadmap.md"], cwd=path, check=True)
    subprocess.run(["git", "commit", "-q", "-m", "Add roadmap"], cwd=path, check=True)


def _sample_world(root: Path) -> tuple[dict[str, Any], dict[str, Any], Any, dict[str, Any]]:
    _init_git_repo(
        root / "tidepool",
        "# Roadmap\n\n## Where it is going\nA calm tide-chart library for coastal sensors.\n\n"
        "## What comes next\nShip streaming tide calibration.\n\n"
        "## How we will know it worked\nAll calibration tests pass on 24h logs.\n\n"
        "## What can wait\nSatellite relays wait until v2.\n",
    )
    now_ms = int(dt.datetime.now(dt.UTC).timestamp() * 1000)
    today = dt.datetime.now(dt.UTC).strftime("%Y-%m-%d")
    inventory_data = {
        "projects": [
            {
                "id": "tidepool",
                "name": "Tidepool",
                "path": "tidepool",
                "repo": "harbor/tidepool",
                "host": {"kind": "github", "name": "GitHub", "repo": "harbor/tidepool"},
            },
            {
                "id": "moth",
                "name": "Moth",
                "path": "moth",
                "repo": "harbor/moth",
                "host": {"kind": "github", "name": "GitHub", "repo": "harbor/moth"},
            },
        ],
        "supplyLines": [{"from": "tidepool", "to": "moth", "package": "tidepool-core"}],
        "tasks": [
            {
                "id": "gh:harbor/tidepool#10",
                "project": "tidepool",
                "title": "Stream tide calibration frames",
                "ref": "#10",
                "source": "github",
                "status": "todo",
                "priority": "high",
                "notes": "Calibration pipeline for tide sensors.",
                "checklist": [{"text": "Calibration logs pass 24h run", "done": False}],
                "mergedPR": 41,
            },
            {
                "id": "gh:harbor/tidepool#11",
                "project": "tidepool",
                "title": "Decide pricing tier for Tidepool Cloud",
                "ref": "#11",
                "source": "github",
                "status": "todo",
                "priority": "normal",
                "notes": "Needs product owner decision.",
                "checklist": [],
            },
            {
                "id": "gh:harbor/moth#20",
                "project": "moth",
                "title": "Consume tide calibration frames in Moth",
                "ref": "#20",
                "source": "github",
                "status": "todo",
                "priority": "normal",
                "notes": "Depends on Tidepool calibration landing first.",
                "checklist": [{"text": "Read streaming frames", "done": False}],
            },
            {
                "id": "gh:harbor/moth#21",
                "project": "moth",
                "title": "Add sensor dashboard alerts",
                "ref": "#21",
                "source": "github",
                "status": "todo",
                "priority": "normal",
                "notes": "Alert operators when calibration drifts.",
                "checklist": [],
            },
        ],
    }
    save_data = {
        "version": 1,
        "game": {
            "day": today,
            "plan": [],
            "changes": {
                "gh:harbor/tidepool#10": {
                    "memo": "TOP_SECRET_PRIVATE_MEMO_NEVER_SEND",
                }
            },
            "batches": [
                {
                    "id": "github:harbor/tidepool#41",
                    "project": "tidepool",
                    "host": "github",
                    "repo": "harbor/tidepool",
                    "day": today,
                    "lastAt": now_ms - 60_000,
                    "status": "open",
                    "prs": [{"number": 41, "title": "Add streaming calibration reader"}],
                },
                {
                    "id": "github:harbor/moth#39",
                    "project": "moth",
                    "host": "github",
                    "repo": "harbor/moth",
                    "day": today,
                    "lastAt": now_ms - 86_400_000,
                    "status": "light_accept",
                    "prs": [{"number": 39, "title": "Tune moth gauge layout"}],
                },
            ],
            "history": [
                {
                    "kind": "complete",
                    "project": "tidepool",
                    "title": "Ship sensor parser",
                    "day": today,
                    "time": now_ms - 3600_000,
                    "gold": 10,
                }
            ],
        },
    }

    class FakeWatch:
        def status(self) -> dict[str, Any]:
            return {
                "events": [
                    {
                        "kind": "pr",
                        "personal": True,
                        "project": "moth",
                        "host": "github",
                        "repo": "harbor/moth",
                        "number": 42,
                        "title": "Fresh unpersisted moth PR",
                        "at": dt.datetime.now(dt.UTC).isoformat().replace("+00:00", "Z"),
                    }
                ]
            }

    correspondents = {
        "inquiries": [
            {
                "id": "inq:tide-calibration",
                "title": "Notes on tide calibration drift",
                "estate": "estate:field-notes",
                "kind": "inquiry",
                "tags": ["calibration", "sensors"],
                "body": "RAW_OBSIDIAN_NOTE_PROSE_NEVER_SEND",
            }
        ]
    }
    return inventory_data, save_data, FakeWatch(), correspondents


def _fake_commands(tmp_path: Path) -> dict[str, agent_commands.Command]:
    bin_dir = tmp_path / "fake-bin"
    bin_dir.mkdir(exist_ok=True)
    claude_bin = bin_dir / "claude"
    codex_bin = bin_dir / "codex"
    copilot_bin = bin_dir / "copilot"
    for p in (claude_bin, codex_bin, copilot_bin):
        p.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
        p.chmod(0o755)
    return {
        "claude": agent_commands.Command(
            name="Claude Code",
            executable=claude_bin,
            protocol="claude",
        ),
        "codex": agent_commands.Command(
            name="Codex",
            executable=codex_bin,
            protocol="codex",
        ),
        "copilot": agent_commands.Command(
            name="GitHub Copilot",
            executable=copilot_bin,
            protocol="copilot",
        ),
        "custom-tool": agent_commands.Command(
            name="My Helper",
            executable=bin_dir / "missing-helper",
            protocol="meridian-v1",
        ),
    }


def test_backends_includes_offline_practice_and_cli_metadata(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("COPILOT_GITHUB_TOKEN", "placeholder-token")
    rows = advisor.backends(_fake_commands(tmp_path))
    by_id = {row["id"]: row for row in rows}
    assert by_id["claude"]["supportsModel"] is True
    assert by_id["claude"]["readOnlyEnforced"] is True
    assert by_id["claude"]["offline"] is False
    assert by_id["codex"]["supportsModel"] is True
    assert by_id["copilot"]["supportsModel"] is True
    assert by_id["copilot"]["readOnlyEnforced"] is True
    assert by_id["copilot"]["custom"] is False
    assert by_id["copilot"]["state"] == "ready"
    assert by_id["custom-tool"]["custom"] is True
    assert by_id["custom-tool"]["state"] == "missing"
    assert by_id["practice"] == {
        "id": "practice",
        "name": advisor.PRACTICE_NAME,
        "state": "ready",
        "offline": True,
        "custom": False,
        "supportsModel": False,
        "readOnlyEnforced": True,
    }


def test_preview_and_run_all_six_lenses_with_practice_advisor(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    monkeypatch.setattr(
        reviews,
        "read_batch",
        lambda body, projects, root, w, watchports=None: {
            "source": "batch",
            "pulls": [{"number": 41, "title": "Add streaming calibration reader", "added": 25, "deleted": 2}],
            "checks": {"state": "passed", "failed": [], "running": [], "counts": {"passed": 3}},
            "problems": {},
            "notes": [],
            "linked": [
                {
                    "id": "gh:harbor/tidepool#10",
                    "ref": "#10",
                    "title": "Stream tide calibration frames",
                    "checklist": [{"text": "Calibration logs pass 24h run", "done": False}],
                }
            ],
            "files": [
                {
                    "path": "src/calibration.py",
                    "group": "first",
                    "kind": "changed",
                    "added": 25,
                    "deleted": 2,
                    "reasons": ["Defines what other code can use"],
                    "patch": "@@ -1 +1 @@\n+def calibrate_logs(): pass",
                }
            ],
        },
    )

    calls = [
        {"lens": "next"},
        {"lens": "batch", "project": "tidepool", "pulls": [41]},
        {"lens": "dispatch"},
        {"lens": "roadmap", "project": "tidepool"},
        {"lens": "reflect"},
        {"lens": "connect", "includeNotes": False},
        {"lens": "connect", "includeNotes": True},
    ]
    for extra in calls:
        preview = advisor.handle(
            {"action": "preview", "backend": "practice", **extra},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            watch=watch,
            correspondents=corr,
            commands=_fake_commands(tmp_path),
        )
        assert preview["backend"]["id"] == "practice"
        assert preview["backend"]["offline"] is True
        assert preview["estimatedTokens"] >= 1
        assert preview["fields"] and preview["excluded"]

        res = advisor.handle(
            {"action": "run", "backend": "practice", **extra},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            watch=watch,
            correspondents=corr,
            commands=_fake_commands(tmp_path),
        )
        serialized = json.dumps(res)
        assert "TOP_SECRET_PRIVATE_MEMO_NEVER_SEND" not in serialized
        assert "RAW_OBSIDIAN_NOTE_PROSE_NEVER_SEND" not in serialized
        assert str(tmp_path) not in serialized

    # Verify connect respects includeNotes toggle and surfaces inquiryTitle when enabled.
    without_notes = advisor.handle(
        {"action": "run", "lens": "connect", "backend": "practice", "includeNotes": False},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
    )
    assert without_notes["result"]["noteLinks"] == []
    with_notes = advisor.handle(
        {"action": "run", "lens": "connect", "backend": "practice", "includeNotes": True},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
    )
    assert with_notes["result"]["noteLinks"]
    assert with_notes["result"]["noteLinks"][0]["inquiryId"] == "inq:tide-calibration"
    assert with_notes["result"]["noteLinks"][0]["inquiryTitle"] == "Notes on tide calibration drift"

    # Verify next spots both supply-line theme and live unpersisted batch.
    next_res = advisor.handle(
        {"action": "run", "lens": "next", "backend": "practice"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
    )
    assert any(p["kind"] == "batch" for p in next_res["result"]["picks"])
    assert any(th["relation"] == "dependency" for th in next_res["result"]["themes"])


def test_scope_selection_excludes_unselected_projects_and_private_memos(tmp_path: Path) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    inv["tasks"][0]["blockedBy"] = [
        "gh:harbor/tidepool#11",
        "gh:harbor/moth#20",
        "gh:private-org/secret#7",
    ]
    inv["tasks"][0]["dependency"] = "gh:private-org/other#8"
    save["game"]["plan"] = ["gh:harbor/tidepool#10", "gh:harbor/moth#20", "gh:private-org/secret#99"]
    save["game"]["envoys"] = {
        "gh:harbor/moth#21": {"project": "moth", "thread": "t-moth"},
        "gh:private-org/secret#1": {"project": "secret-project", "thread": "t-secret"},
    }
    captured_prompts: dict[str, str] = {}

    def fake_runner(lens: str):
        def _run(cmd: agent_commands.Command, prompt: str, model: str) -> str:
            captured_prompts[lens] = prompt
            if lens == "dispatch":
                return json.dumps({"summary": "Scoped.", "adjustments": []})
            if lens == "roadmap":
                return json.dumps({"summary": "Scoped.", "answers": {}, "drift": [], "staleTasks": []})
            if lens == "connect":
                return json.dumps({"summary": "Scoped.", "campaigns": [], "noteLinks": []})
            return json.dumps({"summary": "Scoped.", "picks": [], "themes": []})
        return _run

    cases = [
        ("next", {"projects": ["tidepool"]}),
        ("dispatch", {"projects": ["tidepool"]}),
        ("connect", {"projects": ["tidepool"]}),
        ("roadmap", {"project": "tidepool"}),
    ]
    for lens, extra in cases:
        advisor.handle(
            {"action": "run", "lens": lens, "backend": "claude", **extra},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            watch=watch,
            correspondents=corr,
            commands=_fake_commands(tmp_path),
            runner=fake_runner(lens),
        )
        sent = captured_prompts[lens]
        parsed = json.loads(sent.split("DATA_JSON:\n", 1)[1].strip())
        assert "tidepool" in sent
        assert "gh:harbor/tidepool#10" in sent
        assert "gh:harbor/tidepool#11" in sent
        assert "gh:harbor/moth#20" not in sent
        assert '"moth"' not in sent
        assert "secret-project" not in sent
        assert "private-org" not in sent
        assert "Fresh unpersisted moth PR" not in sent
        assert "TOP_SECRET_PRIVATE_MEMO_NEVER_SEND" not in sent
        assert str(tmp_path) not in sent
        task_list = parsed.get("openTasks") if lens == "roadmap" else parsed.get("tasks")
        t10 = next(t for t in task_list if t["id"] == "gh:harbor/tidepool#10")
        assert t10["blockedBy"] == ["gh:harbor/tidepool#11"]
        assert t10["hasExternalBlocker"] is True


def test_large_payload_trims_structured_entries_before_serialization(tmp_path: Path) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    # Build 45 tasks each with 10 long checklist items (~110 KB serialized if untrimmed).
    inv["tasks"] = [
        {
            "id": f"gh:harbor/tidepool#{i}",
            "project": "tidepool",
            "title": f"Task {i}: " + ("calibration " * 10),
            "ref": f"#{i}",
            "source": "github",
            "status": "todo",
            "priority": "normal",
            "notes": "Detail " * 35,
            "checklist": [
                {"text": f"Check {i}-{j}: " + ("verify tide sensor frame " * 6), "done": False}
                for j in range(10)
            ],
        }
        for i in range(1, 46)
    ]
    captured: list[str] = []

    def fake_runner(cmd: agent_commands.Command, prompt: str, model: str) -> str:
        captured.append(prompt)
        # Try citing both a retained task (#1) and an omitted tail task (#45).
        return json.dumps(
            {
                "summary": "Trimmed check",
                "picks": [
                    {"kind": "task", "id": "gh:harbor/tidepool#1", "project": "tidepool", "reason": "kept"},
                    {"kind": "task", "id": "gh:harbor/tidepool#45", "project": "tidepool", "reason": "omitted"},
                ],
                "themes": [],
            }
        )

    res = advisor.handle(
        {"action": "run", "lens": "next", "backend": "claude"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
        runner=fake_runner,
    )
    assert len(captured) == 1
    prompt = captured[0]
    assert len(prompt) <= advisor.MAX_PROMPT_CHARS
    data_str = prompt.split("DATA_JSON:\n", 1)[1].strip()
    parsed = json.loads(data_str)  # Must be valid, uncorrupted JSON
    kept_count = len(parsed["tasks"])
    assert 0 < kept_count < 45
    assert parsed["omitted"] == {"tasks": 45 - kept_count}
    assert res["preview"]["counts"]["tasks"] == kept_count
    assert res["preview"]["omitted"] == {"tasks": 45 - kept_count}
    # Validation allowlist matches retained entries only, dropping omitted tail task #45.
    assert [p["id"] for p in res["result"]["picks"]] == ["gh:harbor/tidepool#1"]


def test_batch_lens_accepts_watchport_projects(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    inv["portfolio"] = {"watchports": [{"repo": "upstream/beacon", "name": "Beacon"}]}
    seen_projects: list[str] = []

    def fake_read_batch(body, projects, root, w, watchports=None):
        seen_projects.append(body["project"])
        assert watchports == [{"repo": "upstream/beacon", "name": "Beacon"}]
        return {
            "source": "batch",
            "pulls": [{"number": 7, "title": "Fix beacon relay", "added": 8, "deleted": 2}],
            "checks": {"state": "passed", "failed": [], "running": [], "counts": {"passed": 2}},
            "problems": {},
            "notes": [],
            "linked": [],
            "files": [
                {
                    "path": "src/relay.py",
                    "group": "first",
                    "kind": "changed",
                    "added": 8,
                    "deleted": 2,
                    "reasons": ["Defines what other code can use"],
                    "patch": "@@ -1 +1 @@\n+def relay(): pass",
                }
            ],
        }

    monkeypatch.setattr(reviews, "read_batch", fake_read_batch)
    res = advisor.handle(
        {
            "action": "run",
            "lens": "batch",
            "backend": "practice",
            "project": "watchport:upstream/beacon",
            "pulls": [7],
        },
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
    )
    assert seen_projects == ["watchport:upstream/beacon"]
    assert res["preview"]["projects"] == [{"id": "watchport:upstream/beacon", "name": "Beacon"}]
    assert res["result"]["watchOut"][0]["path"] == "src/relay.py"


def test_completed_local_ticket_supplies_batch_criteria_and_resolved_blocker_clears(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    # Local ticket was completed by PR #41 (recorded as done + mergedPR in game.changes),
    # and a closed ticket also lives in inventory.closed via a watch ticket receipt.
    save["game"]["changes"]["gh:harbor/tidepool#10"] = {
        "status": "done",
        "mergedPR": 41,
        "memo": "TOP_SECRET_PRIVATE_MEMO_NEVER_SEND",
    }
    inv["closed"] = [
        {
            "id": "ticket:tidepool:02-relay",
            "project": "tidepool",
            "ref": ".scratch/relay/issues/02-relay.md",
            "title": "Close relay ticket",
            "checklist": [{"text": "Relay handles reconnect", "done": True}],
        }
    ]
    # Moth #20 depended on Tidepool #10 (now done locally) -> should no longer appear blocked!
    inv["tasks"][2]["blockedBy"] = ["gh:harbor/tidepool#10"]

    class WatchWithTicket:
        def status(self) -> dict[str, Any]:
            return {
                **watch.status(),
                "tickets": [{"id": "ticket:tidepool:02-relay", "project": "tidepool", "pr": 41}],
            }

    monkeypatch.setattr(
        reviews,
        "read_batch",
        lambda body, projects, root, w, watchports=None: {
            "source": "batch",
            "pulls": [{"number": 41, "title": "Add streaming calibration reader", "added": 20, "deleted": 1}],
            "checks": {"state": "passed", "failed": [], "running": [], "counts": {"passed": 2}},
            "problems": {},
            "notes": [],
            "linked": [],
            "files": [
                {
                    "path": "src/calibration.py",
                    "group": "first",
                    "kind": "changed",
                    "added": 20,
                    "deleted": 1,
                    "reasons": ["Defines what other code can use"],
                    "patch": "@@ -1 +1 @@\n+def calibrate_logs(): pass\n+def reconnect_relay(): pass",
                }
            ],
        },
    )

    batch_res = advisor.handle(
        {"action": "run", "lens": "batch", "backend": "practice", "project": "tidepool", "pulls": [41]},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=WatchWithTicket(),
        correspondents=corr,
        commands=_fake_commands(tmp_path),
    )
    criteria_texts = [c["text"] for c in batch_res["result"]["criteria"]]
    assert "Calibration logs pass 24h run" in criteria_texts
    assert "Relay handles reconnect" in criteria_texts

    # Verify resolved blocker #10 is removed from Moth #20 so it is eligible in next-step picks.
    next_res = advisor.handle(
        {"action": "run", "lens": "next", "backend": "practice", "projects": ["moth"]},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=WatchWithTicket(),
        correspondents=corr,
        commands=_fake_commands(tmp_path),
    )
    assert any(p["kind"] == "task" and p["id"] == "gh:harbor/moth#20" for p in next_res["result"]["picks"])


def test_roadmap_rejects_symlinked_parent_directories(tmp_path: Path) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    sibling = tmp_path / "secret-sibling"
    sibling.mkdir()
    (sibling / "roadmap.md").write_text("# Roadmap\nPRIVATE_SIBLING_ROADMAP_SECRET\n", encoding="utf-8")
    docs_dir = tmp_path / "tidepool" / "docs"
    (docs_dir / "roadmap.md").unlink()
    docs_dir.rmdir()
    docs_dir.symlink_to(sibling, target_is_directory=True)

    captured: list[str] = []

    def fake_runner(cmd: agent_commands.Command, prompt: str, model: str) -> str:
        captured.append(prompt)
        return json.dumps({"summary": "Checked", "answers": {}, "drift": [], "staleTasks": []})

    res = advisor.handle(
        {"action": "run", "lens": "roadmap", "backend": "claude", "project": "tidepool"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
        runner=fake_runner,
    )
    assert len(captured) == 1
    assert "PRIVATE_SIBLING_ROADMAP_SECRET" not in captured[0]
    assert res["preview"]["counts"]["roadmapChars"] == 0


def test_active_errands_materialize_into_next_and_dispatch_payloads(tmp_path: Path) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    inv["tasks"] = []
    save["game"]["errands"] = {
        "errand:tidepool/ci": {"project": "tidepool", "kind": "ci", "at": 1000, "left": 1},
        "errand:tidepool/idle": {"project": "tidepool", "kind": "idle", "at": 1000, "done": 2000},
    }
    res_next = advisor.handle(
        {"action": "run", "lens": "next", "backend": "practice", "projects": ["tidepool"]},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
    )
    assert res_next["preview"]["counts"]["tasks"] == 1
    assert any(p["id"] == "errand:tidepool/ci" for p in res_next["result"]["picks"])

    res_dispatch = advisor.handle(
        {"action": "preview", "lens": "dispatch", "backend": "practice", "projects": ["tidepool"]},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
    )
    assert res_dispatch["counts"]["tasks"] == 1


def test_cli_runner_enforces_read_only_flags_and_empty_temp_cwd(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    recorded: list[dict[str, Any]] = []

    class FakeProc:
        def __init__(self, args: list[str], cwd: str, stdout: bytes, returncode: int = 0) -> None:
            self.returncode = returncode
            self._stdout = stdout
            recorded.append(
                {
                    "args": list(args),
                    "cwd": cwd,
                    "cwd_entries": list(Path(cwd).iterdir()),
                }
            )

        def communicate(self, data: bytes, timeout: int | None = None) -> tuple[bytes, bytes]:
            return self._stdout, b""

    cmds = _fake_commands(tmp_path)

    # Claude Code
    monkeypatch.setattr(
        subprocess,
        "Popen",
        lambda args, cwd, **kw: FakeProc(
            args, cwd, json.dumps({"result": '{"summary":"ok"}', "is_error": False}).encode()
        ),
    )
    out = advisor._run_command(cmds["claude"], "PROMPT", "claude-haiku-4-5")
    assert out == '{"summary":"ok"}'
    claude_call = recorded[-1]
    assert "--permission-mode" in claude_call["args"]
    assert "plan" in claude_call["args"]
    assert "--tools" in claude_call["args"]
    assert claude_call["args"][claude_call["args"].index("--tools") + 1] == ""
    assert claude_call["args"][claude_call["args"].index("--model") + 1] == "claude-haiku-4-5"
    assert claude_call["cwd_entries"] == []

    # Claude is_error raises AdvisorError
    monkeypatch.setattr(
        subprocess,
        "Popen",
        lambda args, cwd, **kw: FakeProc(
            args, cwd, json.dumps({"result": "bad token", "is_error": True}).encode()
        ),
    )
    with pytest.raises(advisor.AdvisorError):
        advisor._run_command(cmds["claude"], "PROMPT", "")

    # Codex
    codex_stream = (
        json.dumps(
            {"type": "item.completed", "item": {"type": "agent_message", "text": '{"summary":"codex ok"}'}}
        )
        + "\n"
    ).encode()
    monkeypatch.setattr(
        subprocess,
        "Popen",
        lambda args, cwd, **kw: FakeProc(args, cwd, codex_stream),
    )
    out = advisor._run_command(cmds["codex"], "PROMPT", "gpt-5.4-mini")
    assert out == '{"summary":"codex ok"}'
    codex_call = recorded[-1]
    assert codex_call["args"][1:6] == ["exec", "--json", "--sandbox", "read-only", "--skip-git-repo-check"]
    assert "--model" in codex_call["args"]
    assert codex_call["args"][-1] == "-"
    assert codex_call["cwd_entries"] == []

    # GitHub Copilot enforces read-only + denies all tool categories in empty temp dir.
    copilot_stream = (
        json.dumps({"type": "session.start", "data": {"sessionId": "sess_adv_1"}})
        + "\n"
        + json.dumps({"type": "assistant.message", "data": {"content": '{"summary":"copilot ok"}'}})
        + "\n"
        + json.dumps({"type": "result", "sessionId": "sess_adv_1", "exitCode": 0})
        + "\n"
    ).encode()
    monkeypatch.setattr(
        subprocess,
        "Popen",
        lambda args, cwd, **kw: FakeProc(args, cwd, copilot_stream),
    )
    out = advisor._run_command(cmds["copilot"], "PROMPT", "gpt-5-mini")
    assert out == '{"summary":"copilot ok"}'
    cop_call = recorded[-1]
    assert "--output-format" in cop_call["args"] and "json" in cop_call["args"]
    assert "--disable-builtin-mcps" in cop_call["args"]
    assert "--no-custom-instructions" in cop_call["args"]
    assert "--available-tools=view" in cop_call["args"]
    for denied in ("read", "write", "shell", "url", "memory"):
        assert f"--deny-tool={denied}" in cop_call["args"]
    assert cop_call["args"][cop_call["args"].index("--model") + 1] == "gpt-5-mini"
    assert cop_call["cwd_entries"] == []


def test_signed_out_copilot_advisor_reports_login_command(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for var in ("COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("COPILOT_HOME", str(tmp_path / "no-copilot-auth"))
    monkeypatch.setenv("GH_CONFIG_DIR", str(tmp_path / "no-gh-auth"))
    inv, save, watch, corr = _sample_world(tmp_path)
    cmds = _fake_commands(tmp_path)
    preview = advisor.handle(
        {"action": "preview", "lens": "next", "backend": "copilot"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=cmds,
    )
    assert preview["backend"]["state"] == "signed_out"
    assert preview["backend"]["setup"]["loginCommand"] == "copilot login"
    with pytest.raises(advisor.AdvisorError, match="copilot login"):
        advisor.handle(
            {"action": "run", "lens": "next", "backend": "copilot"},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            watch=watch,
            correspondents=corr,
            commands=cmds,
        )


def test_validator_strips_hallucinated_ids_and_prevents_false_low_risk(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    monkeypatch.setattr(
        reviews,
        "read_batch",
        lambda body, projects, root, w, watchports=None: {
            "source": "batch",
            "pulls": [{"number": 41, "title": "Add streaming calibration reader"}],
            "checks": {"state": "unknown", "failed": [], "running": [], "counts": {}},
            "problems": {"checks": "Could not read checks from host."},
            "notes": [],
            "linked": [
                {
                    "id": "gh:harbor/tidepool#99",
                    "ref": "#99",
                    "title": "Token check",
                    "checklist": [{"text": "Reject missing tokens cleanly", "done": False}],
                }
            ],
            "files": [
                {
                    "path": "src/calibration.py",
                    "group": "first",
                    "kind": "changed",
                    "added": 10,
                    "deleted": 1,
                    "reasons": ["Handles sign-in"],
                    "patch": "@@ -1 +1 @@\n+x",
                }
            ],
        },
    )

    # Hostile batch output claims riskLevel: "low" despite unreadable checks and invents paths & criteria.
    batch_res = advisor.handle(
        {"action": "run", "lens": "batch", "backend": "claude", "project": "tidepool", "pulls": [41]},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
        runner=lambda cmd, prompt, model: json.dumps(
            {
                "summary": "Looks great!",
                "riskLevel": "low",
                "riskWhy": "No issues found",
                "criteria": [
                    {"text": "Calibration logs pass 24h run", "status": "covered", "where": "invented/path.py", "note": "ok"},
                    {"text": "Calibration logs pass 24h run", "status": "missing", "where": "src/calibration.py", "note": "dup"},
                    {"text": "reject missing tokens cleanly", "status": "bogus", "where": "src/calibration.py", "note": "ok"},
                    {"text": "Invented security signoff", "status": "covered", "where": "src/calibration.py", "note": "fake"},
                ],
                "watchOut": [
                    {"path": "invented/secret.py", "note": "nope"},
                    {"path": "src/calibration.py", "note": "check auth"},
                ],
                "question": "Did tests run?",
            }
        ),
    )
    assert batch_res["result"]["riskLevel"] == "high"
    assert [c["text"] for c in batch_res["result"]["criteria"]] == [
        "Calibration logs pass 24h run",
        "Reject missing tokens cleanly",
    ]
    assert batch_res["result"]["criteria"][0]["where"] == ""
    assert batch_res["result"]["criteria"][1]["status"] == "unclear"
    assert [w["path"] for w in batch_res["result"]["watchOut"]] == ["src/calibration.py"]

    # Hostile next output injects fake tasks, fake batches, single-project themes, and wrong project names.
    next_res = advisor.handle(
        {"action": "run", "lens": "next", "backend": "claude"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
        runner=lambda cmd, prompt, model: "```json\n"
        + json.dumps(
            {
                "summary": "Next steps",
                "picks": [
                    {"kind": "task", "id": "gh:evil/repo#999", "project": "evil", "reason": "fake"},
                    {"kind": "batch", "id": "github:evil/repo#9", "project": "evil", "reason": "fake"},
                    {"kind": "task", "id": "gh:harbor/tidepool#10", "project": "spoofed", "reason": "real"},
                ],
                "themes": [
                    {
                        "title": "Single project theme should drop",
                        "taskIds": ["gh:harbor/tidepool#10", "gh:harbor/tidepool#11"],
                        "relation": "suggested",
                    },
                    {
                        "title": "Valid cross-project theme",
                        "taskIds": ["gh:harbor/tidepool#10", "gh:harbor/moth#20", "gh:fake#1"],
                        "relation": "dependency",
                    },
                ],
            }
        )
        + "\n```",
    )
    assert len(next_res["result"]["picks"]) == 1
    assert next_res["result"]["picks"][0]["id"] == "gh:harbor/tidepool#10"
    assert next_res["result"]["picks"][0]["project"] == "tidepool"
    assert len(next_res["result"]["themes"]) == 1
    assert next_res["result"]["themes"][0]["taskIds"] == ["gh:harbor/tidepool#10", "gh:harbor/moth#20"]

    # Hostile dispatch & connect outputs drop invented IDs and out-of-scope links.
    dispatch_res = advisor.handle(
        {"action": "run", "lens": "dispatch", "backend": "claude"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
        runner=lambda cmd, prompt, model: json.dumps(
            {
                "summary": "Checked",
                "adjustments": [
                    {"taskId": "invented", "suggestedLane": "self", "why": "fake"},
                    {
                        "taskId": "gh:harbor/moth#20",
                        "suggestedLane": "wait",
                        "why": "waits",
                        "waitsOnTaskId": "gh:harbor/moth#20",
                    },
                    {"taskId": "gh:harbor/tidepool#11", "suggestedLane": "bad-lane", "why": "bad"},
                ],
            }
        ),
    )
    assert len(dispatch_res["result"]["adjustments"]) == 1
    assert "waitsOnTaskId" not in dispatch_res["result"]["adjustments"][0]

    connect_res = advisor.handle(
        {"action": "run", "lens": "connect", "backend": "claude", "includeNotes": True},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        watch=watch,
        correspondents=corr,
        commands=_fake_commands(tmp_path),
        runner=lambda cmd, prompt, model: json.dumps(
            {
                "summary": "Connected",
                "campaigns": [
                    {"name": "Too small", "taskIds": ["gh:harbor/tidepool#10", "invented"], "why": "no"},
                    {"name": "Real effort", "taskIds": ["gh:harbor/tidepool#10", "gh:harbor/moth#20"], "why": "yes"},
                ],
                "noteLinks": [
                    {"inquiryId": "invented", "project": "tidepool", "why": "no"},
                    {"inquiryId": "inq:tide-calibration", "project": "other", "why": "no"},
                    {"inquiryId": "inq:tide-calibration", "project": "tidepool", "why": "matches"},
                ],
            }
        ),
    )
    assert [c["name"] for c in connect_res["result"]["campaigns"]] == ["Real effort"]
    assert len(connect_res["result"]["noteLinks"]) == 1
    assert connect_res["result"]["noteLinks"][0]["inquiryTitle"] == "Notes on tide calibration drift"


def test_malformed_json_and_invalid_model_raise_clean_errors(tmp_path: Path) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    for bad_projects in ([], ["offline-removed"]):
        with pytest.raises(ValueError, match="available project"):
            advisor.handle(
                {"action": "preview", "lens": "next", "backend": "practice", "projects": bad_projects},
                inventory_data=inv,
                save_data=save,
                root=tmp_path,
                watch=watch,
                correspondents=corr,
                commands=_fake_commands(tmp_path),
            )
    with pytest.raises(ValueError, match="model"):
        advisor.handle(
            {"action": "preview", "lens": "next", "backend": "claude", "model": "bad model; rm -rf /"},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            watch=watch,
            correspondents=corr,
            commands=_fake_commands(tmp_path),
        )
    with pytest.raises(advisor.AdvisorError, match="JSON"):
        advisor.handle(
            {"action": "run", "lens": "next", "backend": "claude"},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            watch=watch,
            correspondents=corr,
            commands=_fake_commands(tmp_path),
            runner=lambda cmd, prompt, model: "Sorry, I cannot comply.",
        )


def test_http_api_advisor_enforces_csrf_and_leaves_save_untouched(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    inv, save, _, _ = _sample_world(tmp_path)
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    save_file = data_dir / "save.json"
    save_file.write_text(json.dumps(save), encoding="utf-8")
    before_save = save_file.read_text(encoding="utf-8")

    monkeypatch.setattr(agent_commands, "discover", lambda config=None: (_fake_commands(tmp_path), None))
    app = server.MeridianServer(
        ("127.0.0.1", 0),
        server.MeridianRequestHandler,
        root=tmp_path,
        data=data_dir,
        scanner=lambda root: inv,
        fetcher=lambda projects: {},
    )
    threading.Thread(target=app.serve_forever, daemon=True).start()
    port = app.server_address[1]
    allowed = {
        "Content-Type": "application/json",
        "Origin": f"http://127.0.0.1:{port}",
        "X-Meridian-Sessions": "1",
    }

    def send(body: Any, method: str = "POST", **headers: str) -> tuple[int, dict[str, Any]]:
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        conn.request(method, "/api/advisor", json.dumps(body), headers)
        resp = conn.getresponse()
        out = resp.status, json.loads(resp.read())
        conn.close()
        return out

    try:
        for bad in (
            {"Origin": "http://evil.example"},
            {"Origin": ""},
            {"X-Meridian-Sessions": ""},
            {"Host": "evil.example"},
        ):
            assert send({"action": "backends"}, **{**allowed, **bad})[0] == 403
        assert send({"action": "backends"}, "GET", **allowed)[0] == 404

        status, body = send({"action": "backends"}, **allowed)
        assert status == 200
        assert any(b["id"] == "practice" for b in body["backends"])

        status, body = send({"action": "run", "lens": "next", "backend": "practice"}, **allowed)
        assert status == 200
        assert body["lens"] == "next"
        assert body["backend"]["offline"] is True

        status, body = send({"action": "run", "lens": "nope", "backend": "practice"}, **allowed)
        assert status == 400
        assert "error" in body

        status, body = send({"action": "run", "lens": "next", "backend": "custom-tool"}, **allowed)
        assert status == 502
        assert "not installed" in body["error"]

        assert save_file.read_text(encoding="utf-8") == before_save
    finally:
        app.shutdown()
        app.server_close()


def test_teammate_batches_and_verdicts_never_enter_advisor_or_play_reports(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    inv, save, watch, corr = _sample_world(tmp_path)
    today = save["game"]["day"]
    # Inject a teammate PR into watch.teammates, a rogue teammate batch into game.batches,
    # and a local teammate verdict into game.verdicts.
    save["game"]["batches"].append(
        {
            "id": "teammate:github:harbor/tidepool#77",
            "project": "tidepool",
            "host": "github",
            "repo": "harbor/tidepool",
            "day": today,
            "lastAt": 1700000000000,
            "status": "judged",
            "verdict": "problem",
            "teammate": True,
            "prs": [{"number": 77, "title": "TEAMMATE_SECRET_PR_TITLE"}],
        }
    )
    save["game"]["verdicts"] = {
        "days": {
            today: [
                {
                    "id": "teammate:github:harbor/tidepool#77",
                    "project": "tidepool",
                    "verdict": "problem",
                    "gold": 5,
                    "teammate": True,
                    "at": 1700000000000,
                }
            ]
        }
    }

    class WatchWithTeammate:
        def status(self) -> dict[str, Any]:
            return {
                **watch.status(),
                "teammates": [
                    {
                        "kind": "pr",
                        "personal": False,
                        "project": "tidepool",
                        "host": "github",
                        "repo": "harbor/tidepool",
                        "number": 77,
                        "title": "TEAMMATE_SECRET_PR_TITLE",
                        "url": "https://github.com/harbor/tidepool/pull/77",
                        "at": dt.datetime.now(dt.UTC).isoformat().replace("+00:00", "Z"),
                    }
                ],
            }

    seen_watch_teammates: list[list[Any]] = []
    real_read_batch = reviews.read_batch

    def spy_read_batch(body, projects, root, w, watchports=None):
        seen_watch_teammates.append(list((w.status() if w else {}).get("teammates") or []))
        return real_read_batch(body, projects, root, w, watchports=watchports)

    monkeypatch.setattr(reviews, "read_batch", spy_read_batch)
    captured_prompts: list[str] = []

    def fake_runner(lens: str):
        def _run(cmd, prompt, model):
            captured_prompts.append(prompt)
            if lens == "reflect":
                return json.dumps({"summary": "Clean week.", "entry": "Finished work."})
            if lens == "roadmap":
                return json.dumps({"summary": "Clean.", "answers": {}, "drift": [], "staleTasks": []})
            if lens == "batch":
                return json.dumps({"summary": "Checked.", "riskLevel": "high", "riskWhy": "Unread", "criteria": [], "watchOut": [], "question": ""})
            return json.dumps({"summary": "Clean.", "picks": [], "themes": []})
        return _run

    for lens, extra in (
        ("next", {}),
        ("reflect", {}),
        ("roadmap", {"project": "tidepool"}),
        ("batch", {"project": "tidepool", "pulls": [77]}),
    ):
        for backend in ("practice", "claude"):
            res = advisor.handle(
                {"action": "run", "lens": lens, "backend": backend, **extra},
                inventory_data=inv,
                save_data=save,
                root=tmp_path,
                watch=WatchWithTeammate(),
                correspondents=corr,
                commands=_fake_commands(tmp_path),
                runner=fake_runner(lens) if backend == "claude" else None,
            )
            serialized = json.dumps(res)
            assert "TEAMMATE_SECRET_PR_TITLE" not in serialized
            assert "teammate:github:harbor/tidepool#77" not in serialized

    assert captured_prompts
    for prompt in captured_prompts:
        assert "TEAMMATE_SECRET_PR_TITLE" not in prompt
        assert "teammate:github:harbor/tidepool#77" not in prompt
    # The batch lens strips watch.teammates before calling reviews.read_batch.
    assert seen_watch_teammates and all(items == [] for items in seen_watch_teammates)
