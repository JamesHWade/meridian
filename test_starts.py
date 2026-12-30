from __future__ import annotations

import json
import subprocess
import threading
from pathlib import Path
from unittest.mock import patch

import pytest

from starts import Starts
from t3_cli import T3CLI, T3Error, T3Timeout, fingerprint, first_message
from test_sessions import PROJECTS, FakeCLI, fake_session


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def nothing(since: float) -> None:
    return None


def test_a_second_click_joins_the_start_already_under_way():
    starts = Starts()
    entered, release = threading.Event(), threading.Event()
    begun: list[int] = []

    def begin() -> dict:
        begun.append(1)
        entered.set()
        release.wait(5)
        return {"id": "one", "delivery": "started"}

    results: list[dict] = []

    def click() -> None:
        results.append(starts.run("task", "build", "brook", begin, nothing))

    threads = [threading.Thread(target=click)]
    threads[0].start()
    assert entered.wait(5)
    [row] = starts.waiting()
    assert (row["state"], row["thread"]) == ("starting", "")
    threads.append(threading.Thread(target=click))
    threads[1].start()
    release.set()
    for thread in threads:
        thread.join(5)
    assert len(begun) == 1
    assert [result["id"] for result in results] == ["one", "one"]


def test_a_reloaded_page_learns_what_started_until_the_save_has_it():
    clock = Clock()
    starts = Starts(clock)
    starts.run("task", "scout", "brook", lambda: {"id": "one"}, nothing)
    clock.now += 4
    assert starts.waiting() == [
        {
            "task": "task",
            "project": "brook",
            "mode": "scout",
            "thread": "one",
            "state": "started",
            "age": 4.0,
        }
    ]
    # A stale tab repeats the request. It gets the same session.
    again = starts.run("task", "scout", "brook", lambda: {"id": "two"}, nothing)
    assert again["id"] == "one"

    starts.file("task", "another session")
    assert len(starts.waiting()) == 1
    starts.file("task", "one")
    assert starts.waiting() == []
    # Once it is filed and set aside, sending the task again is deliberate.
    later = starts.run("task", "scout", "brook", lambda: {"id": "two"}, nothing)
    assert later["id"] == "two"


def test_a_start_that_timed_out_is_looked_for_before_another_begins():
    clock = Clock()
    starts = Starts(clock)
    found: list[str] = []
    begun: list[int] = []

    def slow() -> dict:
        begun.append(1)
        raise T3Timeout("T3 thread start timed out.")

    def find(since: float) -> str | None:
        assert since == 1000.0
        return found[0] if found else None

    def click(again: bool = False) -> dict:
        return starts.run("task", "build", "brook", slow, find, again)

    assert click() == {"id": "", "unsure": "T3 did not say whether it started."}
    assert starts.waiting()[0]["state"] == "unsure"
    # T3 may still be working on the first one, so a quick retry only looks.
    clock.now += 10
    assert "in a minute" in click(again=True)["unsure"]
    assert len(begun) == 1
    # It turns up late. A page that asks is told, and a retry adopts it.
    found.append("late")
    assert starts.waiting()[0]["thread"] == "late"
    assert click(again=True)["id"] == "late"
    assert len(begun) == 1


def test_an_unknown_start_begins_again_only_when_the_player_asks():
    clock = Clock()
    starts = Starts(clock)
    replies = [T3Timeout("T3 thread start timed out."), {"id": "two"}]

    def begin() -> dict:
        reply = replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply

    def click(again: bool = False) -> dict:
        return starts.run("task", "build", "brook", begin, nothing, again)

    assert click()["unsure"]
    # A whole day of ordinary clicks changes nothing. One clear request does.
    for _ in range(3):
        clock.now += 30_000
        assert click()["unsure"]
    assert starts.waiting()[0]["state"] == "unsure"
    assert click(again=True)["id"] == "two"


def test_a_clear_failure_can_simply_be_sent_again():
    starts = Starts()
    replies = [T3Error("T3 thread start failed."), {"id": "two"}]

    def begin() -> dict:
        reply = replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply

    with pytest.raises(T3Error, match="start failed"):
        starts.run("task", "build", "brook", begin, nothing)
    assert starts.waiting() == []
    assert starts.run("task", "build", "brook", begin, nothing)["id"] == "two"


def test_checking_finds_a_session_and_never_starts_one():
    clock = Clock()
    starts = Starts(clock)

    def slow() -> dict:
        raise T3Timeout("T3 thread start timed out.")

    starts.run("task", "build", "brook", slow, nothing)
    assert "no session" in starts.check("task", None, nothing)["unsure"]
    assert starts.check("task", None, lambda since: "late")["id"] == "late"
    assert starts.waiting()[0]["thread"] == "late"
    # After a restart the record is gone, but the page kept the time.
    asked: list[float] = []

    def find(since: float) -> str:
        asked.append(since)
        return "late"

    fresh = Starts(clock)
    assert fresh.check("task", 990.5, find)["id"] == "late"
    assert asked == [990.5]
    for since in (None, "soon", 0, -4):
        assert fresh.check("task", since, find)["id"] == ""
    assert asked == [990.5]
    assert fresh.waiting() == []


def test_a_refused_retry_leaves_the_first_try_in_doubt():
    clock = Clock()
    starts = Starts(clock)

    def slow() -> dict:
        raise T3Timeout("T3 thread start timed out.")

    def refused() -> dict:
        raise ValueError("Choose an effort level this model supports.")

    starts.run("task", "build", "brook", slow, nothing)
    clock.now += 120
    with pytest.raises(ValueError):
        starts.run("task", "build", "brook", refused, nothing, True)
    assert starts.waiting()[0]["state"] == "unsure"


def test_a_retry_never_guesses_when_t3_cannot_say_what_happened():
    clock = Clock()
    starts = Starts(clock)
    begun: list[int] = []

    def begin() -> dict:
        begun.append(1)
        raise T3Error("T3 returned invalid JSON.")

    def closed(since: float) -> str | None:
        raise T3Error("T3 thread list failed.")

    for again in (False, False, True):
        assert starts.run("task", "build", "brook", begin, closed, again)["unsure"]
        clock.now += 300
    assert len(begun) == 1


def test_a_lost_confirmation_still_counts_as_started():
    def begin() -> dict:
        raise T3Error("T3 returned invalid JSON.")

    result = Starts().run("task", "build", "brook", begin, lambda since: "found")
    assert result == {"id": "found", "delivery": "started"}


def test_a_refused_start_leaves_nothing_behind():
    starts = Starts()

    def refused() -> dict:
        raise ValueError("Choose a workspace for the session.")

    with pytest.raises(ValueError):
        starts.run("task", "build", "brook", refused, nothing)
    assert starts.waiting() == []


@pytest.mark.parametrize("task", [None, "", 7])
def test_ordinary_sessions_are_not_recorded(task):
    starts = Starts()
    for thread in ("one", "two"):
        assert starts.run(task, "", "brook", lambda t=thread: {"id": t}, nothing) == {
            "id": thread
        }
    assert starts.waiting() == []


def test_sessions_record_a_task_start_and_answer_while_t3_is_closed(
    monkeypatch, tmp_path: Path
):
    app, _, _ = fake_session(monkeypatch, tmp_path)
    monkeypatch.setattr(FakeCLI, "start", lambda self, *args, **_: {"id": "mcp:new"})
    body = {
        "action": "start",
        "project": "alpha",
        "message": "Private brief",
        "worktree": True,
        "task": "github:alpha#1",
        "mode": "build",
    }
    assert app.request(body, PROJECTS)["id"] == "mcp:new"
    monkeypatch.setattr("sessions._runtime", lambda ignored: None)
    told = app.request({"action": "started"}, PROJECTS)
    assert [(row["task"], row["thread"]) for row in told["starts"]] == [
        ("github:alpha#1", "mcp:new")
    ]
    assert "Private brief" not in json.dumps(told)
    app.request(
        {"action": "filed", "task": "github:alpha#1", "thread": "mcp:new"}, PROJECTS
    )
    assert app.request({"action": "started"}, PROJECTS) == {"starts": []}


def test_find_start_matches_the_brief_and_ignores_older_sessions(tmp_path: Path):
    def thread(name: str, made: str) -> dict:
        return {
            "threadId": name,
            "projectId": "p",
            "title": "Scout report",
            "createdAt": made,
        }

    rows = [
        thread("other", "2026-12-22T10:00:05Z"),
        thread("mine", "2026-12-22T10:00:04Z"),
        thread("old", "2026-12-22T09:00:00Z"),
    ]
    said = {"other": "Another brief", "mine": "The brief\n", "old": "The brief"}
    shown: list[str] = []

    def run(command, **_):
        if command[2] == "list":
            return subprocess.CompletedProcess(command, 0, json.dumps(rows), "")
        shown.append(command[3])
        text = said[command[3]]
        payload = {
            "thread": {"threadId": command[3]},
            "messages": [{"role": "user", "text": text}],
        }
        return subprocess.CompletedProcess(command, 0, json.dumps(payload), "")

    brief = fingerprint("The brief")
    since = 1798020000.0  # 2026-12-23, so nothing is recent enough
    with patch("t3_cli.subprocess.run", side_effect=run):
        client = T3CLI(Path("t3"), tmp_path)
        assert client.find_start("p", brief, since) is None
        assert shown == []
        since = 1797933600.0  # 2026-12-22T10:00:00Z
        assert client.find_start("p", brief, since) == "mine"
    assert shown == ["other", "mine"]


def test_sessions_check_an_unknown_start_and_begin_again_only_on_request(
    monkeypatch, tmp_path: Path
):
    app, _, _ = fake_session(monkeypatch, tmp_path)
    begun: list[int] = []
    asked: list[tuple[str, str]] = []

    def start(self, *args, **_) -> dict:
        begun.append(1)
        raise T3Timeout("T3 thread start timed out.")

    def find_start(self, project_id: str, brief: str, since: float) -> None:
        asked.append((project_id, brief))

    monkeypatch.setattr(FakeCLI, "start", start)
    monkeypatch.setattr(FakeCLI, "find_start", find_start, raising=False)
    body = {
        "action": "start",
        "project": "alpha",
        "message": "Private brief",
        "worktree": True,
        "task": "github:alpha#1",
        "mode": "build",
    }
    for again in (None, "yes", 1):
        assert app.request({**body, "again": again}, PROJECTS)["unsure"]
    assert app.request({**body, "action": "check", "since": 5}, PROJECTS)["unsure"]
    assert len(begun) == 1
    # T3 is searched for a fingerprint. The record never holds the brief.
    assert {brief for _, brief in asked} == {fingerprint("Private brief")}
    assert "Private brief" not in repr(app.starts._rows)


def test_a_check_looks_for_the_brief_that_went_out() -> None:
    sent = fingerprint("What an agent drafted")
    check = {"action": "check", "message": "The standard brief", "brief": sent}
    assert first_message(check) == sent
    # Anything else falls back to the message, and a start always uses its own.
    for kept in (None, 7, "", sent[:-1], sent.upper(), sent + "\n"):
        assert first_message({**check, "brief": kept}) == fingerprint("The standard brief")
    assert first_message({**check, "action": "start"}) == fingerprint("The standard brief")
