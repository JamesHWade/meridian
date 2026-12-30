from __future__ import annotations

import datetime as dt
import http.client
import json
import subprocess
import threading
from pathlib import Path
from typing import Any

import pytest

import agent_commands
import daily_agent
import reviews
import server


def _fake_commands(tmp_path: Path) -> dict[str, agent_commands.Command]:
    bin_dir = tmp_path / "fake-bin"
    bin_dir.mkdir(exist_ok=True)
    claude_bin = bin_dir / "claude"
    codex_bin = bin_dir / "codex"
    for p in (claude_bin, codex_bin):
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
        "custom-missing": agent_commands.Command(
            name="Missing Helper",
            executable=bin_dir / "does-not-exist",
            protocol="meridian-v1",
        ),
    }


def _now() -> dt.datetime:
    return dt.datetime(2026, 3, 10, 14, 0, tzinfo=dt.UTC)


def _sample_world(
    *,
    enabled: bool = True,
    backend: str = "practice",
    model: str = "",
    tidepool_deeds: int = 4,
    extra_batches: list[dict[str, Any]] | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    base_ms = int(dt.datetime(2026, 3, 9, 10, 0, tzinfo=dt.UTC).timestamp() * 1000)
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
        "tasks": [
            {
                "id": "gh:harbor/tidepool#10",
                "project": "tidepool",
                "title": "Stream tide calibration frames",
                "ref": "#10",
                "source": "github",
                "status": "done",
                "mergedPR": 41,
                "checklist": [{"text": "Calibration logs pass 24h run", "done": True}],
            }
        ],
    }
    batches = [
        {
            "id": "github:harbor/tidepool#41",
            "project": "tidepool",
            "host": "github",
            "repo": "harbor/tidepool",
            "day": "2026-03-09",
            "firstAt": base_ms,
            "lastAt": base_ms,
            "status": "judged",
            "verdict": "accept",
            "prs": [
                {
                    "number": 41,
                    "title": "Add streaming calibration reader",
                    "url": "https://github.com/harbor/tidepool/pull/41",
                    "at": "2026-03-09T10:00:00Z",
                }
            ],
        },
        {
            "id": "github:harbor/tidepool#42",
            "project": "tidepool",
            "host": "github",
            "repo": "harbor/tidepool",
            "day": "2026-03-10",
            "firstAt": base_ms + 86_400_000,
            "lastAt": base_ms + 86_400_000,
            "status": "open",
            "prs": [
                {
                    "number": 42,
                    "title": "Fix calibration reader crash on empty frames",
                    "url": "https://github.com/harbor/tidepool/pull/42",
                    "at": "2026-03-10T10:00:00Z",
                }
            ],
        },
    ]
    if extra_batches:
        batches.extend(extra_batches)
    history = [
        {
            "kind": "complete",
            "project": "tidepool",
            "title": f"Completed task {idx}",
            "day": "2026-03-09",
            "time": base_ms + idx * 1000,
            "gold": 10,
        }
        for idx in range(tidepool_deeds)
    ]
    save_data = {
        "version": 1,
        "game": {
            "day": "2026-03-10",
            "gold": 50,
            "dailyAgent": {
                "enabled": enabled,
                "backend": backend,
                "model": model,
                "lastDailyDay": "",
                "milestones": {},
                "runs": [],
            },
            "changes": {
                "gh:harbor/tidepool#10": {
                    "memo": "PRIVATE_MEMO_MUST_NEVER_REACH_DAILY_AGENT",
                }
            },
            "batches": batches,
            "history": history,
        },
    }
    return inventory_data, save_data


def test_backends_lists_practice_and_cli_metadata(tmp_path: Path) -> None:
    rows = daily_agent.backends(_fake_commands(tmp_path))
    by_id = {r["id"]: r for r in rows}
    assert by_id["claude"]["readOnlyEnforced"] is True
    assert by_id["claude"]["supportsModel"] is True
    assert by_id["codex"]["readOnlyEnforced"] is True
    assert by_id["custom-missing"]["state"] == "missing"
    assert by_id["practice"] == {
        "id": "practice",
        "name": daily_agent.PRACTICE_NAME,
        "state": "ready",
        "offline": True,
        "custom": False,
        "supportsModel": False,
        "readOnlyEnforced": True,
    }


def test_off_by_default_and_disabled_rejected(tmp_path: Path) -> None:
    inv, save = _sample_world(enabled=False)
    with pytest.raises(ValueError, match="Turn on the daily agent"):
        daily_agent.handle(
            {"action": "run", "trigger": "daily", "day": "2026-03-10"},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            commands=_fake_commands(tmp_path),
            now=_now(),
        )
    # Missing dailyAgent block (older save) is also treated as off.
    del save["game"]["dailyAgent"]
    with pytest.raises(ValueError, match="Turn on the daily agent"):
        daily_agent.handle(
            {"action": "run", "trigger": "daily", "day": "2026-03-10"},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            commands=_fake_commands(tmp_path),
            now=_now(),
        )


def test_practice_classifies_all_seven_kinds_offline_without_network(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(*args: Any, **kwargs: Any) -> None:
        raise AssertionError("Offline practice daily agent must never call reviews.read_batch")

    monkeypatch.setattr(reviews, "read_batch", boom)

    base_ms = int(dt.datetime(2026, 3, 9, 8, 0, tzinfo=dt.UTC).timestamp() * 1000)
    extra = [
        {
            "id": "github:harbor/tidepool#43",
            "project": "tidepool",
            "host": "github",
            "repo": "harbor/tidepool",
            "day": "2026-03-10",
            "firstAt": base_ms + 100_000,
            "lastAt": base_ms + 100_000,
            "status": "open",
            "prs": [{"number": 43, "title": "Release v1.4.0 and bump version", "url": "https://github.com/harbor/tidepool/pull/43", "at": "2026-03-10T08:01:00Z"}],
        },
        {
            "id": "github:harbor/tidepool#44",
            "project": "tidepool",
            "host": "github",
            "repo": "harbor/tidepool",
            "day": "2026-03-10",
            "firstAt": base_ms + 200_000,
            "lastAt": base_ms + 200_000,
            "status": "open",
            "prs": [{"number": 44, "title": "Add unit tests for sensor parser", "url": "https://github.com/harbor/tidepool/pull/44", "at": "2026-03-10T08:03:00Z"}],
        },
        {
            "id": "github:harbor/tidepool#45",
            "project": "tidepool",
            "host": "github",
            "repo": "harbor/tidepool",
            "day": "2026-03-10",
            "firstAt": base_ms + 300_000,
            "lastAt": base_ms + 300_000,
            "status": "open",
            "prs": [{"number": 45, "title": "Update README guide and walkthrough", "url": "https://github.com/harbor/tidepool/pull/45", "at": "2026-03-10T08:05:00Z"}],
        },
        {
            "id": "github:harbor/tidepool#46",
            "project": "tidepool",
            "host": "github",
            "repo": "harbor/tidepool",
            "day": "2026-03-10",
            "firstAt": base_ms + 400_000,
            "lastAt": base_ms + 400_000,
            "status": "open",
            "prs": [{"number": 46, "title": "Benchmark tidal calibration dataset", "url": "https://github.com/harbor/tidepool/pull/46", "at": "2026-03-10T08:06:00Z"}],
        },
        {
            "id": "github:harbor/moth#50",
            "project": "moth",
            "host": "github",
            "repo": "harbor/moth",
            "day": "2026-03-10",
            "firstAt": base_ms + 500_000,
            "lastAt": base_ms + 500_000,
            "status": "open",
            "prs": [{"number": 50, "title": "Friday misc tweaks", "url": "https://github.com/harbor/moth/pull/50", "at": "2026-03-10T08:08:00Z"}],
        },
        # Repair in a different project sharing words with Tidepool #41 must NOT link across projects.
        {
            "id": "github:harbor/moth#51",
            "project": "moth",
            "host": "github",
            "repo": "harbor/moth",
            "day": "2026-03-10",
            "firstAt": base_ms + 600_000,
            "lastAt": base_ms + 600_000,
            "status": "open",
            "prs": [{"number": 51, "title": "Fix calibration reader crash", "url": "https://github.com/harbor/moth/pull/51", "at": "2026-03-10T08:10:00Z"}],
        },
    ]
    inv, save = _sample_world(extra_batches=extra)
    res = daily_agent.handle(
        {"action": "run", "trigger": "daily", "day": "2026-03-10"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=_now(),
    )
    by_id = {c["batchId"]: c for c in res["classifications"]}
    assert by_id["github:harbor/tidepool#41"]["kind"] == "feature"
    assert by_id["github:harbor/tidepool#42"]["kind"] == "repair"
    assert by_id["github:harbor/tidepool#43"]["kind"] == "release"
    assert by_id["github:harbor/tidepool#44"]["kind"] == "test_or_security"
    assert by_id["github:harbor/tidepool#45"]["kind"] == "writing"
    assert by_id["github:harbor/tidepool#46"]["kind"] == "research_and_data"
    assert by_id["github:harbor/moth#50"]["kind"] == "not_sure"
    assert set(c["kind"] for c in res["classifications"]) == set(daily_agent.KINDS)

    # Repair in Tidepool links to earlier Tidepool #41 with a concise one-line reason.
    repair = by_id["github:harbor/tidepool#42"]["repairOf"]
    assert repair is not None
    assert repair["batchId"] == "github:harbor/tidepool#41"
    assert "\n" not in repair["reason"]
    assert "41" in repair["reason"] or "calibration" in repair["reason"].lower()

    # Repair in Moth cannot link to Tidepool #41 (different project).
    assert by_id["github:harbor/moth#51"]["kind"] == "repair"
    assert by_id["github:harbor/moth#51"]["repairOf"] is None
    # Every classification returns the exact sorted PR snapshot examined by the agent.
    assert by_id["github:harbor/tidepool#41"]["prs"] == [41]
    assert by_id["github:harbor/tidepool#42"]["prs"] == [42]
    assert by_id["github:harbor/moth#51"]["prs"] == [51]


def test_response_includes_examined_pr_snapshot_and_resorts_when_extended(tmp_path: Path) -> None:
    inv, save = _sample_world(backend="practice")
    res = daily_agent.handle(
        {"action": "run", "trigger": "daily", "day": "2026-03-10"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=_now(),
    )
    by_id = {c["batchId"]: c for c in res["classifications"]}
    assert by_id["github:harbor/tidepool#42"]["prs"] == [42]

    # Simulate PR #43 joining open batch #42 while the request was in flight,
    # so the save ends up with sortedPrs=[42] while live prs=[42, 43].
    b41, b42 = save["game"]["batches"][0], save["game"]["batches"][1]
    b41["kind"] = "feature"
    b41["sortedPrs"] = [41]
    b42["kind"] = "repair"
    b42["sortedPrs"] = by_id["github:harbor/tidepool#42"]["prs"]
    b42["prs"].append(
        {
            "number": 43,
            "title": "Add follow-up docs",
            "url": "https://github.com/harbor/tidepool/pull/43",
            "at": "2026-03-10T10:05:00Z",
        }
    )

    # Next day's run must detect the unexamined PR #43 and re-sort batch #42 with [42, 43].
    next_now = _now() + dt.timedelta(days=1)
    save["game"]["dailyAgent"]["lastDailyDay"] = "2026-03-10"
    res2 = daily_agent.handle(
        {"action": "run", "trigger": "daily", "day": "2026-03-11"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=next_now,
    )
    assert [c["batchId"] for c in res2["classifications"]] == ["github:harbor/tidepool#42"]
    assert res2["classifications"][0]["prs"] == [42, 43]


def test_sixteen_pr_batch_includes_all_titles_and_budget_trim_records_only_sent_prs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    base_ms = int(dt.datetime(2026, 3, 10, 10, 0, tzinfo=dt.UTC).timestamp() * 1000)
    # 16-PR batch where only PR #116 reveals this is a repair of earlier PR #41.
    prs_16 = [
        {
            "number": 100 + idx,
            "title": f"Part {idx}",
            "url": f"https://github.com/harbor/tidepool/pull/{100 + idx}",
            "at": f"2026-03-10T10:{idx:02d}:00Z",
        }
        for idx in range(1, 16)
    ] + [
        {
            "number": 116,
            "title": "Fix streaming calibration reader regression from #41",
            "url": "https://github.com/harbor/tidepool/pull/116",
            "at": "2026-03-10T10:16:00Z",
        }
    ]
    large_batch = {
        "id": "github:harbor/tidepool#101",
        "project": "tidepool",
        "host": "github",
        "repo": "harbor/tidepool",
        "day": "2026-03-10",
        "firstAt": base_ms,
        "lastAt": base_ms + 960_000,
        "status": "open",
        "prs": prs_16,
    }
    inv, save = _sample_world(backend="practice", extra_batches=[large_batch])
    # Mark #41 and #42 already sorted so only the 16-PR batch is targeted.
    save["game"]["batches"][0]["kind"] = "feature"
    save["game"]["batches"][0]["sortedPrs"] = [41]
    save["game"]["batches"][1]["kind"] = "repair"
    save["game"]["batches"][1]["sortedPrs"] = [42]

    res = daily_agent.handle(
        {"action": "run", "trigger": "daily", "day": "2026-03-10"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=_now(),
    )
    assert len(res["classifications"]) == 1
    entry = res["classifications"][0]
    assert entry["batchId"] == "github:harbor/tidepool#101"
    # PR #116 was included in the classification input, so Practice spots the repair + link.
    assert entry["kind"] == "repair"
    assert entry["repairOf"] is not None
    assert entry["repairOf"]["batchId"] == "github:harbor/tidepool#41"
    assert entry["prs"] == list(range(101, 117))

    # If a tight payload budget trims PRs from an oversized batch, handle() records
    # ONLY the PR numbers that actually remained in the payload (keeping unsorted PR #116).
    save["game"]["batches"][2]["sortedPrs"] = list(range(101, 116))
    monkeypatch.setattr(daily_agent, "MAX_DATA_CHARS", 420)
    trimmed = daily_agent.handle(
        {"action": "run", "trigger": "daily", "day": "2026-03-10"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=_now(),
    )
    trimmed_prs = trimmed["classifications"][0]["prs"]
    assert 1 <= len(trimmed_prs) < 16
    assert 116 in trimmed_prs, "unsorted PR #116 must be kept ahead of already-sorted PRs"


def test_practice_links_by_pr_reference_and_revert(tmp_path: Path) -> None:
    base_ms = int(dt.datetime(2026, 3, 9, 8, 0, tzinfo=dt.UTC).timestamp() * 1000)
    extra = [
        {
            "id": "github:harbor/tidepool#47",
            "project": "tidepool",
            "host": "github",
            "repo": "harbor/tidepool",
            "day": "2026-03-10",
            "firstAt": base_ms + 90_000_000,
            "lastAt": base_ms + 90_000_000,
            "status": "open",
            "prs": [{"number": 47, "title": "Fix regression from #41", "url": "https://github.com/harbor/tidepool/pull/47", "at": "2026-03-10T09:00:00Z"}],
        },
        {
            "id": "github:harbor/tidepool#48",
            "project": "tidepool",
            "host": "github",
            "repo": "harbor/tidepool",
            "day": "2026-03-10",
            "firstAt": base_ms + 95_000_000,
            "lastAt": base_ms + 95_000_000,
            "status": "open",
            "prs": [{"number": 48, "title": 'Revert "Add streaming calibration reader"', "url": "https://github.com/harbor/tidepool/pull/48", "at": "2026-03-10T10:00:00Z"}],
        },
    ]
    inv, save = _sample_world(extra_batches=extra)
    res = daily_agent.handle(
        {"action": "run", "trigger": "daily", "day": "2026-03-10"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=_now(),
    )
    by_id = {c["batchId"]: c for c in res["classifications"]}
    assert by_id["github:harbor/tidepool#47"]["repairOf"]["batchId"] == "github:harbor/tidepool#41"
    assert by_id["github:harbor/tidepool#48"]["repairOf"]["batchId"] == "github:harbor/tidepool#41"
    assert "Reverts" in by_id["github:harbor/tidepool#48"]["repairOf"]["reason"]


def test_cadence_once_per_day_and_city_milestones_12_24_36(tmp_path: Path) -> None:
    inv, save = _sample_world(tidepool_deeds=12)

    # First daily run succeeds.
    first = daily_agent.handle(
        {"action": "run", "trigger": "daily", "day": "2026-03-10"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=_now(),
    )
    assert first["trigger"] == "daily"
    save["game"]["dailyAgent"]["lastDailyDay"] = "2026-03-10"
    save["game"]["dailyAgent"]["runs"].append(
        {"id": "daily:2026-03-10", "trigger": "daily", "day": "2026-03-10", "at": 1, "agent": "practice", "status": "ok"}
    )

    # Second daily run on the same day is blocked.
    with pytest.raises(daily_agent.CadenceError, match="already sorted"):
        daily_agent.handle(
            {"action": "run", "trigger": "daily", "day": "2026-03-10"},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            commands=_fake_commands(tmp_path),
            now=_now(),
        )

    # City milestone at 12 completions is STILL allowed on the same day.
    m12 = daily_agent.handle(
        {"action": "run", "trigger": "milestone", "day": "2026-03-10", "project": "tidepool", "milestone": 12},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=_now(),
    )
    assert m12["trigger"] == "milestone"
    assert m12["project"] == "tidepool"
    assert m12["milestone"] == 12
    save["game"]["dailyAgent"]["milestones"]["tidepool"] = 12

    # Repeating milestone 12 is blocked; 24 is rejected until 24 completions exist.
    with pytest.raises(daily_agent.CadenceError, match="already sorted"):
        daily_agent.handle(
            {"action": "run", "trigger": "milestone", "day": "2026-03-10", "project": "tidepool", "milestone": 12},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            commands=_fake_commands(tmp_path),
            now=_now(),
        )
    with pytest.raises(ValueError, match="24 completions"):
        daily_agent.handle(
            {"action": "run", "trigger": "milestone", "day": "2026-03-10", "project": "tidepool", "milestone": 24},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            commands=_fake_commands(tmp_path),
            now=_now(),
        )

    # Invalid milestone number rejected.
    with pytest.raises(ValueError, match="12, 24, or 36"):
        daily_agent.handle(
            {"action": "run", "trigger": "milestone", "day": "2026-03-10", "project": "tidepool", "milestone": 18},
            inventory_data=inv,
            save_data=save,
            root=tmp_path,
            commands=_fake_commands(tmp_path),
            now=_now(),
        )

    # Reaching 24 and 36 completions unlocks one run each.
    inv24, save24 = _sample_world(tidepool_deeds=24)
    save24["game"]["dailyAgent"]["milestones"]["tidepool"] = 12
    m24 = daily_agent.handle(
        {"action": "run", "trigger": "milestone", "day": "2026-03-10", "project": "tidepool", "milestone": 24},
        inventory_data=inv24,
        save_data=save24,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=_now(),
    )
    assert m24["milestone"] == 24

    inv36, save36 = _sample_world(tidepool_deeds=36)
    save36["game"]["dailyAgent"]["milestones"]["tidepool"] = 24
    m36 = daily_agent.handle(
        {"action": "run", "trigger": "milestone", "day": "2026-03-10", "project": "tidepool", "milestone": 36},
        inventory_data=inv36,
        save_data=save36,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        now=_now(),
    )
    assert m36["milestone"] == 36

    # Automatic daily run does not retry after an earlier failed attempt on the same day.
    inv_err, save_err = _sample_world()
    save_err["game"]["dailyAgent"]["runs"].append(
        {"id": "daily:2026-03-10:err", "trigger": "daily", "day": "2026-03-10", "at": 1, "agent": "claude", "status": "error", "error": "offline"}
    )
    with pytest.raises(daily_agent.CadenceError, match="already attempted"):
        daily_agent.handle(
            {"action": "run", "trigger": "daily", "day": "2026-03-10", "automatic": True},
            inventory_data=inv_err,
            save_data=save_err,
            root=tmp_path,
            commands=_fake_commands(tmp_path),
            now=_now(),
        )


def test_strict_schema_validation_rejects_malformed_and_hostile_replies(tmp_path: Path) -> None:
    inv, save = _sample_world(backend="claude")
    b41 = "github:harbor/tidepool#41"
    b42 = "github:harbor/tidepool#42"

    bad_replies = [
        "Sorry, I cannot comply.",
        'Here is your JSON: {"batches":[]}',
        "[]",
        json.dumps({"batches": [], "extra": True}),
        json.dumps({"batches": [{"batchId": b41, "kind": "feature"}]}),  # missing b42
        json.dumps(
            {
                "batches": [
                    {"batchId": b41, "kind": "feature", "repairOf": None},
                    {"batchId": b41, "kind": "feature", "repairOf": None},  # duplicate
                ]
            }
        ),
        json.dumps(
            {
                "batches": [
                    {"batchId": b41, "kind": "invented_kind", "repairOf": None},
                    {"batchId": b42, "kind": "repair", "repairOf": None},
                ]
            }
        ),
        json.dumps(
            {
                "batches": [
                    {"batchId": b41, "kind": "feature", "repairOf": None, "bonus": 999},
                    {"batchId": b42, "kind": "repair", "repairOf": None},
                ]
            }
        ),
        # Non-repair batch cannot have repairOf.
        json.dumps(
            {
                "batches": [
                    {"batchId": b41, "kind": "feature", "repairOf": None},
                    {"batchId": b42, "kind": "feature", "repairOf": {"batchId": b41, "reason": "Nope"}},
                ]
            }
        ),
        # Repair cannot point to a LATER batch (b41 -> b42).
        json.dumps(
            {
                "batches": [
                    {"batchId": b41, "kind": "repair", "repairOf": {"batchId": b42, "reason": "Backwards"}},
                    {"batchId": b42, "kind": "feature", "repairOf": None},
                ]
            }
        ),
        # Repair cannot point to itself.
        json.dumps(
            {
                "batches": [
                    {"batchId": b41, "kind": "feature", "repairOf": None},
                    {"batchId": b42, "kind": "repair", "repairOf": {"batchId": b42, "reason": "Self"}},
                ]
            }
        ),
        # Empty / control-only reason rejected.
        json.dumps(
            {
                "batches": [
                    {"batchId": b41, "kind": "feature", "repairOf": None},
                    {"batchId": b42, "kind": "repair", "repairOf": {"batchId": b41, "reason": "\u202e   \n\t"}},
                ]
            }
        ),
        # Hallucinated target batch ID rejected.
        json.dumps(
            {
                "batches": [
                    {"batchId": b41, "kind": "feature", "repairOf": None},
                    {"batchId": b42, "kind": "repair", "repairOf": {"batchId": "github:evil/repo#1", "reason": "Fake"}},
                ]
            }
        ),
    ]

    for bad in bad_replies:
        with pytest.raises(daily_agent.DailyAgentError):
            daily_agent.handle(
                {"action": "run", "trigger": "daily", "day": "2026-03-10"},
                inventory_data=inv,
                save_data=save,
                root=tmp_path,
                commands=_fake_commands(tmp_path),
                runner=lambda cmd, prompt, model, reply=bad: reply,
                batch_reader=lambda *a, **kw: {"files": [], "linked": []},
                now=_now(),
            )

    # Valid fenced JSON with control/bidi chars in reason gets sanitized cleanly.
    ok_reply = "```json\n" + json.dumps(
        {
            "batches": [
                {"batchId": b41, "kind": "feature", "repairOf": None},
                {
                    "batchId": b42,
                    "kind": "repair",
                    "repairOf": {
                        "batchId": b41,
                        "reason": "Fixes\u202e null\nframe crash\x1b in reader.",
                    },
                },
            ]
        }
    ) + "\n```"
    res = daily_agent.handle(
        {"action": "run", "trigger": "daily", "day": "2026-03-10"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        runner=lambda cmd, prompt, model: ok_reply,
        batch_reader=lambda *a, **kw: {"files": [], "linked": []},
        now=_now(),
    )
    by_id = {c["batchId"]: c for c in res["classifications"]}
    assert by_id[b42]["repairOf"]["reason"] == "Fixes null frame crash in reader."


def test_read_only_cli_flags_and_empty_temp_cwd_enforced(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    recorded: list[dict[str, Any]] = []

    class FakeProc:
        def __init__(self, args: list[str], cwd: str, stdout: bytes) -> None:
            self.returncode = 0
            self._stdout = stdout
            recorded.append(
                {"args": list(args), "cwd": cwd, "cwd_entries": list(Path(cwd).iterdir())}
            )

        def communicate(self, data: bytes, timeout: int | None = None) -> tuple[bytes, bytes]:
            return self._stdout, b""

    cmds = _fake_commands(tmp_path)
    monkeypatch.setattr(
        subprocess,
        "Popen",
        lambda args, cwd, **kw: FakeProc(
            args, cwd, json.dumps({"result": '{"batches":[]}', "is_error": False}).encode()
        ),
    )
    out = daily_agent._run_command(cmds["claude"], "PROMPT", "claude-haiku-4-5")
    assert out == '{"batches":[]}'
    c_call = recorded[-1]
    assert "--permission-mode" in c_call["args"]
    assert "plan" in c_call["args"]
    assert "--tools" in c_call["args"]
    assert c_call["args"][c_call["args"].index("--tools") + 1] == ""
    assert c_call["args"][c_call["args"].index("--model") + 1] == "claude-haiku-4-5"
    assert c_call["cwd_entries"] == []
    assert "meridian-daily-agent-" in Path(c_call["cwd"]).name

    codex_stream = (
        json.dumps(
            {"type": "item.completed", "item": {"type": "agent_message", "text": '{"batches":[]}'}}
        )
        + "\n"
    ).encode()
    monkeypatch.setattr(
        subprocess,
        "Popen",
        lambda args, cwd, **kw: FakeProc(args, cwd, codex_stream),
    )
    out = daily_agent._run_command(cmds["codex"], "PROMPT", "gpt-5.4-mini")
    assert out == '{"batches":[]}'
    x_call = recorded[-1]
    assert x_call["args"][1:6] == ["exec", "--json", "--sandbox", "read-only", "--skip-git-repo-check"]
    assert x_call["args"][-1] == "-"
    assert x_call["cwd_entries"] == []


def test_privacy_excludes_private_memos_and_paths_and_tolerates_offline_diffs(tmp_path: Path) -> None:
    inv, save = _sample_world(backend="claude")
    captured: list[str] = []

    def fake_runner(cmd: agent_commands.Command, prompt: str, model: str) -> str:
        captured.append(prompt)
        return json.dumps(
            {
                "batches": [
                    {"batchId": "github:harbor/tidepool#41", "kind": "feature", "repairOf": None},
                    {
                        "batchId": "github:harbor/tidepool#42",
                        "kind": "repair",
                        "repairOf": {
                            "batchId": "github:harbor/tidepool#41",
                            "reason": "Fixes empty frame crash in reader.",
                        },
                    },
                ]
            }
        )

    def offline_reader(*args: Any, **kwargs: Any) -> dict[str, Any]:
        raise RuntimeError("GitHub offline")

    res = daily_agent.handle(
        {"action": "run", "trigger": "daily", "day": "2026-03-10"},
        inventory_data=inv,
        save_data=save,
        root=tmp_path,
        commands=_fake_commands(tmp_path),
        runner=fake_runner,
        batch_reader=offline_reader,
        now=_now(),
    )
    assert len(captured) == 1
    assert "PRIVATE_MEMO_MUST_NEVER_REACH_DAILY_AGENT" not in captured[0]
    assert str(tmp_path) not in captured[0]
    # Response never echoes prompts, diffs, or raw transcripts.
    serialized = json.dumps(res)
    assert "DATA_JSON" not in serialized
    assert "patch" not in serialized


def test_http_api_daily_agent_csrf_cadence_and_no_server_file_mutation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    inv, save = _sample_world(enabled=True, backend="practice")
    today = daily_agent._meridian_day()
    save["game"]["day"] = today
    save["game"]["batches"][1]["day"] = today
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    save_file = data_dir / "save.json"
    activity_file = data_dir / "activity.json"
    save_file.write_text(json.dumps(save), encoding="utf-8")
    activity_file.write_text(
        json.dumps({"events": [], "tickets": [], "viewer": "", "checked": None, "since": "2026-03-09T00:00:00Z", "paused": False}),
        encoding="utf-8",
    )
    before_save = save_file.read_text(encoding="utf-8")
    before_activity = activity_file.read_text(encoding="utf-8")

    monkeypatch.setattr(agent_commands, "discover", lambda config=None: (_fake_commands(tmp_path), ""))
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
        conn.request(method, "/api/daily-agent", json.dumps(body), headers)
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
        assert any(b["id"] == "practice" and b["offline"] is True for b in body["backends"])

        status, body = send({"action": "run", "trigger": "daily", "day": today}, **allowed)
        assert status == 200
        assert body["backend"]["id"] == "practice"
        assert len(body["classifications"]) == 2

        # Duplicate call before save version advances is blocked by RunGuard (409).
        status, body = send({"action": "run", "trigger": "daily", "day": today}, **allowed)
        assert status == 409

        # Missing CLI returns 502 cleanly.
        save_missing = json.loads(before_save)
        save_missing["version"] = 2
        save_missing["game"]["dailyAgent"]["backend"] = "custom-missing"
        save_file.write_text(json.dumps(save_missing), encoding="utf-8")
        status, body = send({"action": "run", "trigger": "daily", "day": today}, **allowed)
        assert status == 502
        assert "not installed" in body["error"]

        # Restore and verify activity.json was never touched by /api/daily-agent.
        assert activity_file.read_text(encoding="utf-8") == before_activity
    finally:
        app.shutdown()
        app.server_close()
