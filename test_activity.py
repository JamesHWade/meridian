import json
from types import SimpleNamespace

from activity import Watch
from identity import on_github
from server import MeridianState


def github(merged, tickets):
    return SimpleNamespace(
        kind="github",
        name="GitHub",
        owns=on_github,
        merged=merged,
        finished_tickets=tickets,
    )


def event(number=1, personal=True, kind="pr"):
    return {
        "number": number,
        "personal": personal,
        "kind": kind,
        "project": "tidepool",
        "repo": "Me/Tidepool",
        "at": "2026-12-20T03:00:00Z",
    }


def prepare(tmp_path, events):
    state = MeridianState(
        data=tmp_path,
        scanner=lambda _: {
            "projects": [{"id": "tidepool", "repo": "me/tidepool"}],
            "tasks": [{"id": "gh:me/tidepool#12"}],
        },
    )
    state.save(0, {"gold": 25})
    feed = {"viewer": "Me", "events": events, "errors": []}
    snapshots = []

    def read(_, tasks, new):
        snapshots.extend(new)
        return [], []

    watch = Watch(state, [github(lambda *_: feed, read)])
    watch.enabled = True
    return watch, feed, snapshots


def test_watch_survives_restart_and_does_not_write_the_game(tmp_path):
    w, feed, calls = prepare(
        tmp_path, [event(), event(12, False, "issue"), event(22, False, "issue")]
    )
    w.check()
    w.check()
    assert len(calls) == 1
    assert len(w.status()["events"]) == 2
    assert Watch(w.state).status()["events"] == w.status()["events"]
    assert w.state.load_save() == {"version": 1, "game": {"gold": 25}}
    w.configure("pause")
    assert Watch(w.state).status()["paused"]
    feed["events"] = [event(2)]
    w.check()
    assert len(w.status()["events"]) == 2
    w.configure("resume")
    w.check()
    assert len(w.status()["events"]) == 3


def test_watch_retries_without_losing_partial_results_or_mixing_accounts(tmp_path):
    w, feed, _ = prepare(tmp_path, [event()])
    cursor = w.status()["since"]
    feed["errors"] = ["partial"]
    w.check()
    assert w.status()["since"] == cursor
    assert w.status()["events"] == [event()]
    feed.update(viewer="someone", errors=[], events=[event(2)])
    w.check()
    assert "account" in w.status()["errors"][0]
    assert "problems" not in w.status()["hosts"][0]
    assert w.status()["events"] == [event()]
    w.hosts[0].merged = lambda *_: 1 / 0
    w.check()
    assert w.status()["errors"]
    assert w.status()["since"] == cursor
    assert not w.status()["running"]


def test_incomplete_ticket_check_retries_same_merge(tmp_path):
    w, feed, _ = prepare(tmp_path, [event()])
    w.hosts[0].finished_tickets = lambda *_: ([], ["could not fetch"])
    cursor = w.status()["since"]
    w.check()
    assert not w.status()["inspected"]
    assert w.status()["since"] > cursor
    assert len(w.status()["events"]) == 1
    feed.update(events=[])
    snapshot = {"id": "local:tidepool/x/01", "at": event()["at"]}

    def retry(_, tasks, pending):
        assert pending == [event()]
        return [snapshot], []

    w.hosts[0].finished_tickets = retry
    w.check()
    assert w.status()["tickets"] == [snapshot]
    assert len(w.status()["inspected"]) == 1
    assert not w.status()["errors"]


def test_bad_activity_journal_does_not_replace_or_block_a_save(tmp_path):
    (tmp_path / "activity.json").write_text("broken")
    state = MeridianState(data=tmp_path)
    w = Watch(state)
    w.start()
    assert not w.enabled and w.status()["errors"]
    assert state.save(0, {"gold": 10})[0]
    assert (tmp_path / "activity.json").read_text() == "broken"


def test_watch_offers_closed_tickets_so_a_merge_can_claim_them(tmp_path):
    ticket = {"id": "local:tidepool/x/01", "source": "local", "title": "Done"}
    state = MeridianState(
        data=tmp_path,
        scanner=lambda _: {
            "projects": [{"id": "tidepool", "repo": "me/tidepool"}],
            "tasks": [],
            "closed": [ticket],
        },
    )
    offered = []

    def read(_, tasks, new):
        offered.extend(tasks)
        return [], []

    feed = {"viewer": "Me", "events": [event()], "errors": []}
    watch = Watch(state, [github(lambda *_: feed, read)])
    watch.check()
    assert offered == [ticket]


def test_watch_includes_cloneless_watchports_in_activity_targets(tmp_path):
    state = MeridianState(
        root=tmp_path / "projects",
        data=tmp_path / "data",
        scanner=lambda _: {
            "projects": [],
            "tasks": [],
            "portfolio": {
                "watchports": [{"repo": "Org/Lighthouse", "name": "Lighthouse"}]
            },
        },
    )
    seen_targets = []

    def fake_fetch(projects, since):
        seen_targets.extend(projects)
        return {
            "viewer": "Me",
            "events": [
                {
                    "kind": "pr",
                    "project": "watchport:org/lighthouse",
                    "repo": "org/lighthouse",
                    "number": 12,
                    "title": "Upstream fix",
                    "url": "https://github.com/org/lighthouse/pull/12",
                    "at": "2026-04-02T12:00:00Z",
                    "personal": True,
                }
            ],
            "errors": [],
        }

    watch = Watch(state, [github(fake_fetch, lambda *_: ([], []))])
    watch.check()
    assert len(seen_targets) == 1
    assert seen_targets[0]["id"] == "watchport:org/lighthouse"
    assert seen_targets[0]["repo"] == "org/lighthouse"
    assert len(watch.data["events"]) == 1
    assert watch.data["events"][0]["project"] == "watchport:org/lighthouse"


def test_watch_keeps_last_success_when_a_later_refresh_is_partial(tmp_path):
    watch, feed, _ = prepare(tmp_path, [])
    watch.check()
    successful = watch.status()["lastSuccess"]
    assert successful == watch.status()["checked"]
    feed["errors"] = ["partial"]
    watch.check()
    assert watch.status()["lastSuccess"] == successful


def two_hosts(tmp_path):
    projects = [
        {"id": "tidepool", "repo": "me/tidepool"},
        {"id": "quay", "repo": "", "host": {"kind": "azure", "key": "a/b/c/quay"}},
    ]
    state = MeridianState(
        data=tmp_path, scanner=lambda _: {"projects": projects, "tasks": []}
    )

    def feed(viewer, *events):
        return {"viewer": viewer, "events": list(events), "errors": []}

    def host(kind, name, owned, answer):
        def merged(projects, since):
            assert [p["id"] for p in projects] == [owned]
            made.asked.append(since)
            return made.answer()

        made = SimpleNamespace(
            kind=kind,
            name=name,
            owns=lambda p: p["id"] == owned,
            merged=merged,
            finished_tickets=lambda *_: ([], []),
            answer=lambda: answer,
            asked=[],
        )
        return made

    # The same name and number, to show that neither hides the other.
    twin = {**event(), "project": "quay"}
    gh = host("github", "GitHub", "tidepool", feed("Me", event()))
    azure = host("azure", "Azure DevOps", "quay", feed("me@example.com", twin))
    return state, gh, azure


def test_each_host_keeps_its_own_account_and_place(tmp_path):
    state, gh, azure = two_hosts(tmp_path)
    w = Watch(state, [gh, azure])
    w.check()
    status = w.status()
    assert not status["errors"]
    assert [(e["project"], e.get("host")) for e in status["events"]] == [
        ("tidepool", None),
        ("quay", "azure"),
    ]
    assert [(h["name"], h["viewer"]) for h in status["hosts"]] == [
        ("GitHub", "Me"),
        ("Azure DevOps", "me@example.com"),
    ]
    assert w.data["viewer"] == "Me"
    assert w.data["accounts"]["azure"]["viewer"] == "me@example.com"

    # A restart picks up both, and each starts from where it stopped.
    w = Watch(state, [gh, azure])
    w.check()
    assert len(w.status()["events"]) == 2
    assert azure.asked[1] > azure.asked[0]


def test_a_failing_host_does_not_hold_up_or_hide_another(tmp_path):
    state, gh, azure = two_hosts(tmp_path)
    gh.answer = lambda: 1 / 0
    w = Watch(state, [gh, azure])
    before = w.status()["checked"]
    w.check()
    status = w.status()
    assert [e["project"] for e in status["events"]] == ["quay"]
    assert [(h["name"], h["failing"]) for h in status["hosts"]] == [
        ("GitHub", True),
        ("Azure DevOps", False),
    ]
    assert len(status["errors"]) == 1 and not status["running"]
    # The browser only looks for new work when this changes.
    assert before is None and status["checked"]

    # A new sign-in on one host pauses that host and no other.
    gh.answer = lambda: {"viewer": "Me", "events": [event()], "errors": []}
    azure.answer = lambda: {"viewer": "other@example.com", "events": [], "errors": []}
    w.check()
    assert w.status()["errors"] == [
        "Azure DevOps account changed. Sign in as me@example.com to resume."
    ]
    assert len(w.status()["events"]) == 2


def test_a_host_that_has_never_answered_keeps_its_first_window(tmp_path):
    state, gh, azure = two_hosts(tmp_path)
    azure.answer = lambda: {"viewer": "", "events": [], "errors": []}
    w = Watch(state, [gh, azure])
    w.check()
    w.check()
    assert azure.asked[0] == azure.asked[1]


def test_a_journal_from_before_other_hosts_is_read_as_it_is(tmp_path):
    state, gh, azure = two_hosts(tmp_path)
    old = {
        "events": [event(3)],
        "tickets": [],
        "viewer": "Me",
        "checked": "2026-12-20T03:00:00Z",
        "since": "2026-12-20T02:30:00Z",
        "paused": False,
        "inspected": ["gh:me/tidepool#3"],
    }
    (tmp_path / "activity.json").write_text(json.dumps(old))
    w = Watch(state, [gh])
    w.check()
    assert gh.asked == [old["since"]]
    # With only GitHub, the file keeps the shape older versions wrote.
    assert set(w.data) == {*old, "lastSuccess"}
    assert w.data["events"][0] == event(3)


def test_watch_keeps_bounded_teammate_prs_for_shared_projects_only(tmp_path):
    state = MeridianState(
        data=tmp_path,
        scanner=lambda _: {
            "projects": [
                {"id": "tidepool", "repo": "team/tidepool"},
                {"id": "foreign-lib", "repo": "upstream/foreign-lib"},
            ],
            "tasks": [],
            "portfolio": {
                "stances": {
                    "team/tidepool": "allied",
                    "upstream/foreign-lib": "foreign",
                },
                "watchports": [{"repo": "org/lighthouse", "name": "Lighthouse"}],
            },
        },
    )
    teammates = [
        {
            "kind": "pr",
            "personal": False,
            "project": "tidepool",
            "repo": "team/tidepool",
            "number": n,
            "title": f"Shared fix #{n}",
            "url": f"https://github.com/team/tidepool/pull/{n}",
            "at": f"2026-12-20T0{n}:00:00Z",
            "author": "teammate-name",
            "mergedBy": "other-name",
        }
        for n in range(1, 8)
    ] + [
        {
            "kind": "pr",
            "personal": False,
            "project": "foreign-lib",
            "repo": "upstream/foreign-lib",
            "number": 50,
            "title": "Foreign change",
            "url": "https://github.com/upstream/foreign-lib/pull/50",
            "at": "2026-12-20T09:00:00Z",
        },
        {
            "kind": "pr",
            "personal": False,
            "project": "watchport:org/lighthouse",
            "repo": "org/lighthouse",
            "number": 60,
            "title": "Watchport change",
            "url": "https://github.com/org/lighthouse/pull/60",
            "at": "2026-12-20T09:30:00Z",
        },
    ]
    personal = {
        "kind": "pr",
        "personal": True,
        "project": "tidepool",
        "repo": "team/tidepool",
        "number": 1,
        "title": "My own PR",
        "url": "https://github.com/team/tidepool/pull/1",
        "at": "2026-12-20T01:00:00Z",
    }
    inspected_prs = []

    def fake_tickets(_, tasks, pending):
        inspected_prs.extend(pending)
        return [], []

    feed = {"viewer": "Me", "events": [personal], "teammates": teammates, "errors": []}
    w = Watch(state, [github(lambda *_: feed, fake_tickets)])
    w.check()

    # Teammate PRs never trigger ticket checks and never enter personal events.
    assert [e["number"] for e in inspected_prs] == [1]
    assert [e["number"] for e in w.status()["events"]] == [1]
    kept = w.status()["teammates"]
    # Personal PR #1 is excluded; foreign and watchport projects are excluded; capped at 5 newest per project.
    assert [e["number"] for e in kept] == [3, 4, 5, 6, 7]
    for e in kept:
        assert e["personal"] is False
        assert e["project"] == "tidepool"
        assert "author" not in e and "mergedBy" not in e
    # Restart preserves the bounded teammates list cleanly.
    assert Watch(state).status()["teammates"] == kept


def test_watch_stores_second_host_teammates_at_top_level(tmp_path):
    state, gh, azure = two_hosts(tmp_path)
    gh.answer = lambda: {"viewer": "Me", "events": [], "teammates": [], "errors": []}
    azure.answer = lambda: {
        "viewer": "me@example.com",
        "events": [],
        "teammates": [
            {
                "kind": "pr",
                "personal": False,
                "project": "quay",
                "repo": "a/b/c/quay",
                "number": 14,
                "title": "Teammate Azure PR",
                "url": "https://dev.azure.com/a/b/_git/quay/pullrequest/14",
                "at": "2026-12-20T04:00:00Z",
            }
        ],
        "errors": [],
    }
    w = Watch(state, [gh, azure])
    w.check()
    assert "teammates" not in w.data.get("accounts", {}).get("azure", {})
    assert [(e["project"], e["host"], e["number"]) for e in w.status()["teammates"]] == [
        ("quay", "azure", 14)
    ]


def test_watch_excludes_inferred_foreign_projects_before_bounding_teammates(tmp_path):
    import time
    import survey

    now = int(time.time())
    projects = [
        {"id": "shared-team", "repo": "team/shared-team", "path": "shared-team"},
        {"id": "my-repo", "repo": "me/my-repo", "path": "my-repo"},
        {"id": "old-contrib", "repo": "upstream/old-contrib", "path": "old-contrib"},
        *[
            {"id": f"upstream-{i}", "repo": f"upstream/lib-{i}", "path": f"upstream-{i}"}
            for i in range(1, 7)
        ],
    ]
    state = MeridianState(
        root=tmp_path / "projects",
        data=tmp_path / "data",
        scanner=lambda _: {"projects": projects, "tasks": []},
    )
    # Six inferred-foreign upstream repos (no stance override, no personal commits)
    # each with 5 newer merges (= 30 total) plus one stale >90d upstream checkout.
    # None of them may evict older changes from an inferred-allied or owned project.
    teammates = [
        {
            "kind": "pr",
            "personal": False,
            "project": "shared-team",
            "repo": "team/shared-team",
            "number": 10,
            "title": "Shared team PR",
            "url": "https://github.com/team/shared-team/pull/10",
            "at": "2026-12-20T01:00:00Z",
        },
        {
            "kind": "pr",
            "personal": False,
            "project": "my-repo",
            "repo": "me/my-repo",
            "number": 11,
            "title": "Contributor PR on owned repo",
            "url": "https://github.com/me/my-repo/pull/11",
            "at": "2026-12-20T01:30:00Z",
        },
        {
            "kind": "pr",
            "personal": False,
            "project": "old-contrib",
            "repo": "upstream/old-contrib",
            "number": 12,
            "title": "Stale upstream PR",
            "url": "https://github.com/upstream/old-contrib/pull/12",
            "at": "2026-12-20T09:00:00Z",
        },
    ]
    for i in range(1, 7):
        for n in range(1, 6):
            teammates.append(
                {
                    "kind": "pr",
                    "personal": False,
                    "project": f"upstream-{i}",
                    "repo": f"upstream/lib-{i}",
                    "number": i * 100 + n,
                    "title": f"Upstream #{i}-{n}",
                    "url": f"https://github.com/upstream/lib-{i}/pull/{i * 100 + n}",
                    "at": f"2026-12-20T0{i + 2}:0{n}:00Z",
                }
            )

    mine_by_name = {
        "shared-team": now - 10 * 86400,   # Recent personal commit -> inferred allied.
        "old-contrib": now - 120 * 86400,  # >90 days -> inferred foreign.
    }
    surveyor = survey.Surveyor(
        state.root,
        look=lambda path: {"mine": mine_by_name.get(path.name, 0)},
    )
    surveyor.cities["my-repo"] = {"at": now, "mine": now}
    feed = {"viewer": "Me", "events": [], "teammates": teammates, "errors": []}
    w = Watch(state, [github(lambda *_: feed, lambda *_: ([], []))], surveyor=surveyor)
    w.check()

    kept = w.status()["teammates"]
    assert [(e["project"], e["number"]) for e in kept] == [
        ("shared-team", 10),
        ("my-repo", 11),
    ]
    # Pre-existing cached cities in surveyor must stay intact.
    assert "my-repo" in surveyor.cities
