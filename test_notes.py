from __future__ import annotations

import json
import os
from pathlib import Path

import correspondents
import inventory
import notes
import server as meridian_server

DAY = 86400
NOW = 1_750_000_000.0


def _touch(path: Path, days_ago: int) -> None:
    ts = NOW - days_ago * DAY
    os.utime(path, (ts, ts))


def test_obsidian_provider_reads_frontmatter_tasks_links_and_upkeep_signals(
    tmp_path: Path,
) -> None:
    vault = tmp_path / "Obsidian"
    (vault / "Strategy").mkdir(parents=True)
    (vault / "Inbox").mkdir(parents=True)
    (vault / ".obsidian").mkdir(parents=True)
    (vault / "Templates").mkdir(parents=True)

    # Ignored files & symlink escape must never be read.
    (vault / ".obsidian" / "workspace.md").write_text("- [ ] ignored\n", encoding="utf-8")
    (vault / "Templates" / "daily.md").write_text("- [ ] template task\n", encoding="utf-8")
    outside = tmp_path / "secret.md"
    outside.write_text("- [ ] secret outside vault\n", encoding="utf-8")
    (vault / "Strategy" / "escape.md").symlink_to(outside)

    plan = vault / "Strategy" / "q3-roadmap.md"
    plan.write_text(
        """---
title: Q3 Architecture Notes
status: draft
project: web-app
league: verse-suite
tags: [architecture, strategy]
---

Thinking through [[core-lib|Core Library]] upgrades and [[Verse Suite]].

- [ ] Review API contract 📅 2026-07-01 #api
- [x] Compare caching options due:: 2026-06-20

```markdown
- [ ] Not a real task inside a code fence
```

````markdown
```
- [x] Nested fence example must stay ignored
```
- [x] Still inside four-backtick fence
````
""",
        encoding="utf-8",
    )
    _touch(plan, 25)  # Older than 21d draft & 14d followup thresholds

    inbox_note = vault / "Inbox" / "meeting-notes.md"
    inbox_note.write_text("# Design Sync\n\n- [ ] Send summary\n", encoding="utf-8")
    _touch(inbox_note, 10)  # Older than 7d inbox threshold

    cfg = {
        "vaults": (
            {
                "id": "main",
                "path": str(vault),
                "estates": (
                    {"id": "strategy", "name": "Strategy", "folder": "Strategy"},
                ),
                "inbox": "Inbox",
                "ignore": ("Templates",),
            },
        )
    }
    provider = notes.ObsidianVaultProvider(cfg)
    frag = provider.collect(
        projects=[
            {"id": "web-app", "name": "Web App"},
            {"id": "core-lib", "name": "Core Library"},
        ],
        leagues=[{"id": "verse-suite", "name": "Verse Suite"}],
        now=NOW,
    )

    assert frag["errors"] == []
    estates = {e["id"]: e for e in frag["estates"]}
    assert "athenaeum:main/strategy" in estates
    assert estates["athenaeum:main/strategy"]["noteCount"] == 1
    assert estates["athenaeum:main/strategy"]["configured"] is True
    inbox_estates = [e for eid, e in estates.items() if eid != "athenaeum:main/strategy"]
    assert inbox_estates and inbox_estates[0]["configured"] is False
    assert all(t["vault"] == "main" for t in frag["tasks"])
    assert all(s["vault"] == "main" for s in frag["signals"])

    tasks = {t["title"]: t for t in frag["tasks"]}
    assert "Not a real task inside a code fence" not in tasks
    assert "Nested fence example must stay ignored" not in tasks
    assert "Still inside four-backtick fence" not in tasks
    assert "secret outside vault" not in tasks
    assert "template task" not in tasks
    assert "ignored" not in tasks
    assert tasks["Review API contract #api"]["status"] == "todo"
    assert tasks["Review API contract #api"]["due"] == "2026-07-01"
    assert set(tasks["Review API contract #api"]["links"]) == {"web-app", "core-lib"}
    assert tasks["Review API contract #api"]["leagues"] == ["verse-suite"]
    assert tasks["Compare caching options"]["status"] == "done"
    assert tasks["Compare caching options"]["due"] == "2026-06-20"
    assert tasks["Review API contract #api"]["uri"].startswith("obsidian://open?vault=Obsidian&file=")

    sig_kinds = {(s["kind"], s["ref"]) for s in frag["signals"]}
    assert ("cooling_draft", "Strategy/q3-roadmap.md") in sig_kinds
    assert ("open_followups", "Strategy/q3-roadmap.md") in sig_kinds
    assert ("loose_inbox", "Inbox/meeting-notes.md") in sig_kinds

    # Raw prose must never be emitted into tasks or signals.
    serialized = json.dumps(frag)
    assert "Thinking through" not in serialized


def test_correspondent_hub_supports_pluggable_providers_and_scratch_inquiries(
    tmp_path: Path,
) -> None:
    class MockTeamsProvider:
        name = "teams"

        def collect(self, *, projects, leagues, now):
            return {
                "provider": self.name,
                "estates": [{"id": "athenaeum:team", "name": "Team Comms", "source": "teams", "noteCount": 1, "lastTouched": int(now)}],
                "signals": [{"id": "teams:mention-1", "estate": "athenaeum:team", "kind": "correspondence", "title": "Reply to design thread", "ref": "teams://thread/1", "days": 2, "source": "teams"}],
                "tasks": [],
                "inquiries": [],
                "activity": [],
            }

    # Scratch research inquiry from a coding repo surfaces in inquiries without entering coding tasks.
    repo = tmp_path / "alpha"
    (repo / ".git").mkdir(parents=True)
    issue_dir = repo / ".scratch" / "explore" / "issues"
    issue_dir.mkdir(parents=True)
    (issue_dir / "01-question.md").write_text(
        "# 01. Pick a database\n\nType: research\nStatus: open\n\nCompare SQLite vs DuckDB.\n",
        encoding="utf-8",
    )

    scanned = inventory.scan(tmp_path)
    assert scanned["tasks"] == []
    assert len(scanned["inquiries"]) == 1
    assert scanned["inquiries"][0]["title"] == "Pick a database"
    assert scanned["inquiries"][0]["kind"] == "research"

    data_dir = tmp_path / ".private"
    hub = correspondents.CorrespondentHub(data_dir, lambda: [MockTeamsProvider()])
    feed = hub.read(
        projects=scanned["projects"],
        leagues=[],
        scratch_inquiries=scanned["inquiries"],
        now=NOW,
    )
    assert feed["providers"] == ["teams"]
    assert len(feed["estates"]) == 1
    assert len(feed["signals"]) == 1
    assert len(feed["inquiries"]) == 1
    assert (data_dir / correspondents.CORRESPONDENTS_CACHE).is_file()


def test_multiple_vaults_with_same_folder_name_produce_distinct_estates(
    tmp_path: Path,
) -> None:
    v1 = tmp_path / "WorkVault"
    v2 = tmp_path / "PersonalVault"
    (v1 / "Inbox").mkdir(parents=True)
    (v2 / "Inbox").mkdir(parents=True)
    (v1 / "Inbox" / "a.md").write_text("- [ ] Work item\n", encoding="utf-8")
    (v2 / "Inbox" / "b.md").write_text("- [ ] Personal item\n", encoding="utf-8")

    cfg = {
        "vaults": (
            {"id": "work", "path": str(v1), "inbox": "Inbox"},
            {"id": "personal", "path": str(v2), "inbox": "Inbox"},
        )
    }
    frag = notes.ObsidianVaultProvider(cfg).collect(projects=[], leagues=[], now=NOW)
    merged = correspondents.merge_feeds([frag], now=NOW)
    estates_by_id = {e["id"]: e for e in merged["estates"]}
    assert len(estates_by_id) == 2
    task_estates = {t["title"]: t["estate"] for t in merged["tasks"]}
    assert task_estates["Work item"].startswith("athenaeum:work/~inbox-")
    assert task_estates["Personal item"].startswith("athenaeum:personal/~inbox-")
    assert task_estates["Work item"] != task_estates["Personal item"]


def test_automatic_estates_preserve_folder_identity_on_slug_collisions(
    tmp_path: Path,
) -> None:
    vault = tmp_path / "Vault"
    for folder, item in (
        ("Client A", "Space task"),
        ("Client-A", "Dash task"),
        ("研究", "Kanji research"),
        ("計画", "Kanji plan"),
    ):
        (vault / folder).mkdir(parents=True)
        (vault / folder / "note.md").write_text(f"- [ ] {item}\n", encoding="utf-8")

    cfg = {
        "vaults": (
            {
                "id": "main",
                "path": str(vault),
                "estates": ({"id": "client-a", "name": "Configured Client", "folder": "Configured"},),
            },
        )
    }
    frag = notes.ObsidianVaultProvider(cfg).collect(projects=[], leagues=[], now=NOW)
    task_estates = {t["title"]: t["estate"] for t in frag["tasks"]}
    assert len(set(task_estates.values())) == 4
    assert "athenaeum:main/client-a" not in set(task_estates.values())


def test_correspondents_endpoint_merges_saved_game_leagues_over_portfolio(
    tmp_path: Path,
) -> None:
    import http.client
    import threading

    root = tmp_path / "projects"
    repo = root / "web-app"
    (repo / ".git").mkdir(parents=True)
    vault = tmp_path / "Obsidian"
    (vault / "Strategy").mkdir(parents=True)
    (vault / "Strategy" / "plan.md").write_text(
        "---\ntitle: Saved League Note\nleague: custom-suite\n---\n\n- [ ] Check roadmap\n",
        encoding="utf-8",
    )

    data = tmp_path / ".private"
    data.mkdir(parents=True)
    (data / "portfolio.json").write_text(
        json.dumps(
            {
                "leagues": [
                    {"id": "cfg-suite", "name": "Config Suite", "members": ["web-app"]}
                ],
                "notes": {
                    "vaults": [
                        {
                            "id": "main",
                            "path": str(vault),
                            "estates": [
                                {"id": "strategy", "name": "Strategy", "folder": "Strategy"}
                            ],
                        }
                    ]
                },
            }
        ),
        encoding="utf-8",
    )
    (data / "save.json").write_text(
        json.dumps(
            {
                "version": 1,
                "game": {
                    "leagues": [
                        {
                            "id": "custom-suite",
                            "name": "Custom Suite",
                            "members": ["web-app"],
                        }
                    ]
                },
            }
        ),
        encoding="utf-8",
    )

    srv = meridian_server.MeridianServer(
        ("127.0.0.1", 0),
        meridian_server.MeridianRequestHandler,
        root=root,
        data=data,
    )
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        conn = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=5)
        conn.request("GET", "/api/correspondents")
        resp = conn.getresponse()
        payload = json.loads(resp.read().decode("utf-8"))
        conn.close()
    finally:
        srv.shutdown()
        srv.server_close()

    assert resp.status == 200
    assert payload["tasks"][0]["leagues"] == ["custom-suite"]
    assert payload["inquiries"][0]["leagues"] == ["custom-suite"]


def test_correspondent_hub_revalidates_persisted_cache_on_startup_and_expiry(
    tmp_path: Path,
) -> None:
    vault = tmp_path / "Obsidian"
    (vault / "Study").mkdir(parents=True)
    note = vault / "Study" / "draft.md"
    note.write_text("- [ ] Open item\n", encoding="utf-8")

    data = tmp_path / ".private"
    data.mkdir(parents=True)
    cfg = {"vaults": ({"id": "main", "path": str(vault), "estates": ({"id": "study", "name": "Study", "folder": "Study"},)},)}
    factory = lambda: [notes.ObsidianVaultProvider(cfg)]

    hub1 = correspondents.CorrespondentHub(data, factory, ttl=60)
    first = hub1.read(projects=[], leagues=[], now=NOW)
    assert first["tasks"][0]["status"] == "todo"

    # Simulate checking off the item while Meridian is closed, then restarting.
    note.write_text("- [x] Open item\n", encoding="utf-8")
    hub2 = correspondents.CorrespondentHub(data, factory, ttl=60)
    restarted = hub2.read(projects=[], leagues=[], now=NOW + 5)
    assert restarted["tasks"][0]["status"] == "done"

    # Within TTL with identical inputs, cache is reused; once TTL expires it rescans.
    note.write_text("- [ ] Open item\n", encoding="utf-8")
    cached = hub2.read(projects=[], leagues=[], now=NOW + 10)
    assert cached["tasks"][0]["status"] == "done"
    refreshed = hub2.read(projects=[], leagues=[], now=NOW + 70)
    assert refreshed["tasks"][0]["status"] == "todo"


def test_vault_setup_distinguishes_empty_unconfigured_and_failed_scans(tmp_path):
    data = tmp_path / "data"
    srv = meridian_server.MeridianServer(
        ("127.0.0.1", 0), meridian_server.MeridianRequestHandler, root=tmp_path, data=data
    )
    try:
        def scan(now):
            return srv.correspondents.read(projects=[], leagues=[], force=True, now=now)

        assert scan(10)["providers"] == []
        vault = tmp_path / "empty"
        vault.mkdir()
        (data / "portfolio.json").write_text(
            json.dumps({"notes": {"vaults": [{"id": "study", "path": str(vault)}]}})
        )
        feed = scan(20)
        assert feed["providers"] == ["obsidian"]
        assert not feed["estates"] and not feed["errors"]
        assert feed["lastSuccess"] == 20
        vault.rmdir()
        failed = scan(30)
        assert failed["errors"]
        assert failed["lastSuccess"] == 20
        assert str(vault) not in json.dumps(failed)
    finally:
        srv.server_close()


def test_unreadable_note_populates_errors_without_leaking_path(
    tmp_path: Path, monkeypatch
) -> None:
    vault = tmp_path / "Vault"
    (vault / "Essays").mkdir(parents=True)
    draft = vault / "Essays" / "secret-draft.md"
    draft.write_text("---\nstatus: draft\n---\n# Secret Draft\n", encoding="utf-8")

    real_read_text = Path.read_text

    def fail_on_draft(self: Path, *args, **kwargs):
        if self.name == "secret-draft.md":
            raise PermissionError("denied")
        return real_read_text(self, *args, **kwargs)

    monkeypatch.setattr(Path, "read_text", fail_on_draft)
    cfg = {
        "vaults": (
            {
                "id": "main",
                "path": str(vault),
                "estates": ({"id": "essays", "name": "Essays", "folder": "Essays"},),
            },
        )
    }
    frag = notes.ObsidianVaultProvider(cfg).collect(projects=[], leagues=[], now=NOW)
    assert frag["errors"], "An unreadable note must mark the vault scan incomplete"
    assert "secret-draft" not in json.dumps(frag["errors"])


def test_inbox_estate_records_current_inbox_refs_even_when_recently_touched(
    tmp_path: Path,
) -> None:
    vault = tmp_path / "Vault"
    (vault / "Inbox").mkdir(parents=True)
    note = vault / "Inbox" / "clipping.md"
    note.write_text("# Clipping\n\n- [ ] File me\n", encoding="utf-8")
    os.utime(note, (NOW, NOW))
    cfg = {"vaults": ({"id": "main", "path": str(vault), "inbox": "Inbox"},)}
    frag = notes.ObsidianVaultProvider(cfg).collect(projects=[], leagues=[], now=NOW)
    assert frag["signals"] == []
    assert frag["estates"][0]["inboxRefs"] == ["Inbox/clipping.md"]


def test_oversized_and_capped_vault_scans_report_coverage_limits(
    tmp_path: Path, monkeypatch
) -> None:
    vault = tmp_path / "Vault"
    (vault / "Essays").mkdir(parents=True)
    big = vault / "Essays" / "huge.md"
    big.write_text("- [ ] Unchecked\n" + ("x" * (notes.MAX_NOTE_BYTES + 10)), encoding="utf-8")
    small1 = vault / "Essays" / "a.md"
    small2 = vault / "Essays" / "b.md"
    small1.write_text("# A\n", encoding="utf-8")
    small2.write_text("# B\n", encoding="utf-8")
    cfg = {
        "vaults": (
            {
                "id": "main",
                "path": str(vault),
                "estates": ({"id": "essays", "name": "Essays", "folder": "Essays"},),
            },
        )
    }
    monkeypatch.setattr(notes, "MAX_NOTES_PER_VAULT", 1)
    frag = notes.ObsidianVaultProvider(cfg).collect(projects=[], leagues=[], now=NOW)
    est = frag["estates"][0]
    assert est.get("capped") is True
    monkeypatch.setattr(notes, "MAX_NOTES_PER_VAULT", 5000)
    frag2 = notes.ObsidianVaultProvider(cfg).collect(projects=[], leagues=[], now=NOW)
    est2 = frag2["estates"][0]
    assert est2["skippedRefs"] == ["Essays/huge.md"]
    assert not est2.get("capped")



