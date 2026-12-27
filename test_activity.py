from activity import Watch
from server import MeridianState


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

    watch = Watch(state, lambda *_: feed, read)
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
    assert w.status()["events"] == [event()]
    w.fetch = lambda *_: 1 / 0
    w.check()
    assert w.status()["errors"]
    assert w.status()["since"] == cursor
    assert not w.status()["running"]


def test_incomplete_ticket_check_retries_same_merge(tmp_path):
    w, feed, _ = prepare(tmp_path, [event()])
    w.tickets = lambda *_: ([], ["could not fetch"])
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

    w.tickets = retry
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
    watch = Watch(state, lambda *_: feed, read)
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

    watch = Watch(state, fake_fetch, lambda *_: ([], []))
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
