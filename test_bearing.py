from __future__ import annotations

import http.client
import json
import sys
import threading
import time
from pathlib import Path
from typing import Any

import pytest

import agent_commands
import bearing
import server

# Stands in for the claude and codex commands. It writes down how it was called,
# then does what answer.json says.
FAKE = """
import json, os, pathlib, sys, time
here = pathlib.Path(__file__).parent
said = json.loads((here / "answer.json").read_text())
call = {"argv": sys.argv[1:], "files": os.listdir("."), "stdin": sys.stdin.buffer.read().decode(),
        "memory": os.environ.get("CLAUDE_CODE_DISABLE_AUTO_MEMORY")}
with (here / "calls.jsonl").open("a") as out:
    out.write(json.dumps(call) + "\\n")
time.sleep(said.get("sleep", 0))
if "-o" in sys.argv:
    pathlib.Path(sys.argv[sys.argv.index("-o") + 1]).write_text(json.dumps(said["answer"]))
else:
    usage = {"claude-opus-5-6": {"outputTokens": 900}, "claude-haiku-5-5": {"outputTokens": 4}}
    sys.stdout.write(said.get("stdout") or json.dumps(
        {"is_error": False, "structured_output": said["answer"], "total_cost_usd": 0.17, "modelUsage": usage}))
sys.stderr.write(said.get("stderr", ""))
sys.exit(said.get("code", 0))
"""


def sent(**more: Any) -> dict[str, Any]:
    return {
        "today": "Wednesday, March 18", "slots": 3, "aim": "Crews can move before the spring fair.",
        "tasks": [
            {"ref": "T1", "project": "Crewlist", "title": "Read names that contain commas", "state": "ready",
             "frees": ["T3"], "finishLine": ["A quoted name stays whole"]},
            {"ref": "T2", "project": "Tidepool", "title": "Quote crew names on export", "state": "ready"},
            {"ref": "T3", "project": "Market", "title": "Accept crew lists", "state": "waiting", "waitsFor": ["T1"]},
            {"ref": "T4", "project": "Lantern", "title": "Choose the lamp oil supplier", "state": "underway"},
            {"ref": "T5", "project": "Kite", "title": "Rename every button", "state": "waiting", "waitsFor": ["T4"]},
        ],
        "projects": [{"name": "Crewlist", "leagues": ["Harbor League"], "next": "Names arrive whole"}],
        "leagues": [{"name": "Harbor League", "members": ["Crewlist", "Tidepool"]},
                    {"name": "Lamp League", "members": ["Lantern"]}],
        "recent": [{"day": "Tuesday, March 17", "planned": [{"title": "Draw the lights", "finished": False, "carriedDays": 2}],
                    "otherWorkFinished": 41, "bearing": {"outcome": "Lights on", "did": "put away", "reason": "not ready"}}],
        "unread": ["Beacon: GitHub hasn’t been read"], **more,
    }  # fmt: skip


IDS = {f"T{n}": f"gh:player/task#{n}" for n in range(1, 6)}
GOOD = {
    "decision": "recommend", "outcome": "Crew names survive the trip", "why": "One fix frees work in two leagues.",
    "enough": "“Reed, Ana” imports as one person.",
    "tasks": [{"ref": "T1", "part": "first", "why": "It frees T3."}, {"ref": "T2", "part": "alongside", "why": "The other half."},
              {"ref": "T3", "part": "after", "why": "It can follow."}],
    "leagues": [{"league": "Harbor League", "part": "leads", "ref": "T1", "why": "Both halves are here."},
                {"league": "Lamp League", "part": "can wait", "ref": None, "why": "Nothing is late."}],
    "instead": {"ref": "T4", "when": "An offer is about to expire."}, "unsure": "Nobody has read Beacon.",
}  # fmt: skip


class World:
    def __init__(self, tmp_path: Path) -> None:
        self.data, self.bin = tmp_path / "data", tmp_path / "bin"
        self.bin.mkdir()
        script = self.bin / "agent.py"
        script.write_text(FAKE)
        self.commands = {
            name: agent_commands.Command(label, Path(sys.executable), name, (str(script),))
            for name, label in (("claude", "Claude Code"), ("codex", "Codex"))
        }
        self.day = "2026-03-18"
        self.says()
        self.bearings = self.make()

    def make(self, **more: Any) -> bearing.Bearings:
        return bearing.Bearings(self.data, commands=lambda: self.commands, day=lambda: self.day, **more)

    def says(self, answer: object = GOOD, **more: Any) -> None:
        (self.bin / "answer.json").write_text(json.dumps({"answer": answer, **more}))

    def calls(self) -> list[dict[str, Any]]:
        file = self.bin / "calls.jsonl"
        return [json.loads(line) for line in file.read_text().splitlines()] if file.exists() else []

    def ask(self, **more: Any) -> dict[str, Any]:
        return self.bearings.handle(
            {"action": "ask", "agent": "opus", "day": self.day, "mark": "m", "list": sent(), "ids": IDS, **more}
        )

    def settled(self) -> dict[str, Any]:
        until = time.time() + 10
        while (now := self.bearings.status())["state"] == "weighing":
            assert time.time() < until, "the agent never finished"
            time.sleep(0.01)
        return now


@pytest.fixture
def world(tmp_path: Path):
    made = World(tmp_path)
    yield made
    made.bearings.close()


def test_opus_gets_the_list_and_nothing_to_act_with(world):
    assert world.ask()["state"] == "weighing"
    [day] = world.settled()["days"]
    [call] = world.calls()
    assert json.loads(call["stdin"]) == sent()
    assert call["files"] == [] and call["memory"] == "1"
    argv = call["argv"]
    assert argv[argv.index("--tools") + 1] == "" and "--safe-mode" in argv and "--strict-mcp-config" in argv
    # Denying every tool also denies the one that returns the answer.
    assert "--disallowedTools" not in argv
    assert "gh:player" not in json.dumps(call)
    assert (day["agent"], day["ranOn"], day["cost"]) == ("opus", "claude-opus-5-6", 0.17)
    assert (day["tasks"], day["projects"], day["unread"]) == (5, 5, ["Beacon: GitHub hasn’t been read"])
    answer = day["answer"]
    assert [(t["id"], t["part"]) for t in answer["tasks"]] == [
        ("gh:player/task#1", "first"), ("gh:player/task#2", "alongside"), ("gh:player/task#3", "after"),
    ]  # fmt: skip
    assert answer["tasks"][0]["why"] == "It frees."
    assert answer["instead"]["id"] == "gh:player/task#4"
    assert [(row["name"], row["part"]) for row in answer["leagues"]] == [("Harbor League", "leads"), ("Lamp League", "can wait")]


def test_astra_answers_when_asked_and_never_by_itself(world):
    world.ask(agent="astra")
    [day] = world.settled()["days"]
    [call] = world.calls()
    assert call["files"] == ["schema.json"]
    assert call["argv"][call["argv"].index("--sandbox") + 1] == "read-only"
    assert call["stdin"].endswith(json.dumps(sent(), ensure_ascii=False))
    assert day["agent"] == "astra" and day["cost"] is None and day["answer"]["tasks"][0]["part"] == "first"
    with pytest.raises(ValueError, match="only answers when you ask"):
        world.ask(agent="astra", automatic=True)


def changed(**more: Any) -> dict[str, Any]:
    return {**GOOD, **more}


@pytest.mark.parametrize(
    "tasks",
    [
        [],
        [{"ref": "T9", "part": "first", "why": "-"}],
        [{"ref": "T3", "part": "first", "why": "It waits for another."}],
        [{"ref": "T1", "part": "alongside", "why": "Nothing comes first."}],
    ],
)
def test_a_bearing_without_a_first_task_to_start_is_put_aside(world, tasks):
    world.says(changed(tasks=tasks))
    world.ask()
    now = world.settled()
    assert now["state"] == "failed" and "didn’t match" in now["error"] and now["days"] == []


def test_claims_the_list_does_not_bear_out_are_dropped():
    answer = bearing.check_answer(
        changed(
            tasks=[
                {"ref": "T1", "part": "first", "why": "-"},
                {"ref": "T5", "part": "after", "why": "It waits for something else."},
                {"ref": "T2", "part": "after", "why": "It can start now."},
                {"ref": "T1", "part": "alongside", "why": "Twice."},
                "not a task",
            ],
            leagues=[
                {"league": "Lamp League", "part": "helps", "ref": "T1", "why": "Not its task."},
                {"league": "Invented League", "part": "leads", "ref": "T1", "why": "-"},
                {"league": "Lamp League", "part": "leads", "ref": "T4", "why": "Twice."},
            ],
            instead={"ref": "T3", "when": "It can’t be started."},
        ),
        sent(),
        IDS,
    )
    assert [(t["title"], t["part"]) for t in answer["tasks"]] == [
        ("Read names that contain commas", "first"), ("Quote crew names on export", "alongside"),
    ]  # fmt: skip
    assert [(row["name"], row["part"], row["task"]) for row in answer["leagues"]] == [("Lamp League", "helps", None)]
    assert answer["instead"] is None


def test_prose_is_one_short_line_without_links_refs_or_hidden_characters():
    answer = bearing.check_answer(
        changed(outcome="Names\u202e arrive\nwhole (T1)", why="See https://evil.example/x now. " + "word " * 80, unsure=7),
        sent(),
        IDS,
    )
    assert answer["outcome"] == "Names arrive whole"
    assert answer["why"].startswith("See now. word") and len(answer["why"]) <= 241 and answer["why"].endswith("…")
    assert answer["unsure"] == ""


def test_nothing_standing_out_is_an_answer(world):
    world.says(changed(decision="abstain", why="Everything can wait."))
    world.ask()
    [day] = world.settled()["days"]
    assert day["answer"]["decision"] == "abstain" and day["answer"]["tasks"] == [] and day["answer"]["outcome"] == ""


def test_a_list_can_say_what_is_left(world):
    tasks = sent()["tasks"]
    tasks[0] |= {"left": ["Hear it from the pier", "and 3 more"], "merged": 3}
    tasks[1] |= {"left": [], "merged": 0}
    tasks[3] |= {"leftUnknown": True, "merged": 21}
    world.ask(list=sent(tasks=tasks))
    assert world.settled()["state"] == "idle"
    assert json.loads(world.calls()[0]["stdin"])["tasks"] == tasks
    assert '"left"' in bearing.PROMPT and '"leftUnknown"' in bearing.PROMPT


def with_task(**more: Any) -> dict[str, Any]:
    tasks = sent()["tasks"]
    return sent(tasks=[{**tasks[0], **more}, *tasks[1:]])


@pytest.mark.parametrize(
    "bad",
    [
        None, {}, sent(tasks=[]), sent(extra="memo"), with_task(memo="Ask Ana first"), with_task(url="https://example.com"),
        with_task(note="See https://example.com/private"), with_task(state="finished"), with_task(frees=["T77"]),
        with_task(ref="T2"), with_task(title="Hidden\u202e text"), with_task(due="soon"), with_task(note="x" * 241),
        with_task(left="Ring it"), with_task(left=["See https://example.com/private"]), with_task(left=["x"] * 7),
        with_task(merged=-1), with_task(merged=True), with_task(merged="3"), with_task(leftUnknown=False),
        sent(aim="x" * 301), sent(slots=True), sent(recent=[{"day": "Tuesday", "planned": [], "otherWorkFinished": "41"}]),
        sent(projects=[{"name": "Crewlist", "path": "crewlist"}]),
    ],
)  # fmt: skip
def test_a_list_with_anything_else_in_it_is_refused(world, bad):
    with pytest.raises(ValueError):
        world.ask(list=bad)
    assert world.calls() == []


def test_ids_must_name_every_task_that_was_sent(world):
    for ids in (None, {}, {**IDS, "T9": "x"}, {**IDS, "T1": 4}):
        with pytest.raises(ValueError):
            world.ask(ids=ids)
    assert world.calls() == []


def test_meridian_asks_by_itself_once_a_day_even_after_a_failure_or_restart(world):
    world.says(stdout="{}", code=1)
    assert world.bearings.status()["automatic"] is True
    world.ask(automatic=True)
    assert world.settled()["state"] == "failed"
    world.bearings = world.make()
    assert world.bearings.status()["automatic"] is False
    with pytest.raises(bearing.BearingLimit):
        world.ask(automatic=True)
    world.says()
    world.ask()
    assert len(world.settled()["days"]) == 1, "the player can always ask"
    world.day = "2026-03-19"
    assert world.bearings.status()["automatic"] is True


def test_it_never_asks_by_itself_when_the_file_cannot_be_read(world):
    world.data.mkdir()
    world.bearings.file.write_text("{broken")
    assert world.bearings.status()["automatic"] is False
    with pytest.raises(bearing.BearingLimit):
        world.ask(automatic=True)
    world.ask()
    assert len(world.settled()["days"]) == 1


def test_two_windows_share_one_run(world):
    world.says(sleep=0.3)
    world.ask()
    world.ask()
    world.settled()
    assert len(world.calls()) == 1


def test_stopping_leaves_nothing_behind(world):
    world.says(sleep=30)
    world.ask()
    until = time.time() + 10
    while not world.calls() and time.time() < until:
        time.sleep(0.01)
    assert world.bearings.handle({"action": "stop"})["state"] == "idle"
    time.sleep(0.1)
    assert world.bearings.status()["state"] == "idle" and world.bearings.status()["days"] == []


def test_a_slow_agent_is_stopped(world):
    world.says(sleep=30)
    world.bearings = world.make(timeout=0.3)
    world.ask()
    now = world.settled()
    assert now["state"] == "failed" and "was stopped" in now["error"]


def test_what_the_agent_printed_is_never_shown(world):
    world.says(stdout="secret@example.com /private/path", stderr="token abc", code=1)
    world.ask()
    error = world.settled()["error"]
    assert error and "secret" not in error and "abc" not in error and "/private" not in error


def test_an_unchanged_morning_keeps_the_bearing_without_asking(world):
    world.ask()
    world.settled()
    world.bearings.handle({"action": "fate", "day": world.day, "fate": "away", "reason": "wrong"})
    world.day = "2026-03-19"
    assert len(world.bearings.handle({"action": "keep", "day": world.day, "mark": "other"})["days"]) == 1
    days = world.bearings.handle({"action": "keep", "day": world.day, "mark": "m"})["days"]
    assert [(d["day"], d["kept"], d["fate"]) for d in days] == [("2026-03-19", True, ""), ("2026-03-18", False, "away")]
    assert len(world.calls()) == 1


def held(world: World, day: str = "2026-03-19", **more: Any) -> dict[str, Any]:
    return world.bearings.handle({"action": "hold", "day": day, "mark": "m", "list": sent(), "ids": IDS, **more})


def test_the_bearing_is_ready_before_the_player_arrives(world):
    world.bearings = world.make(clock=lambda: 1_000.0)
    assert held(world)["held"] == "2026-03-19"
    world.bearings.ahead()
    assert world.calls() == [], "the day hasn't turned yet"
    world.day = "2026-03-19"
    world.bearings = world.make(clock=lambda: 2_000.0)  # A restart forgets nothing.
    assert world.bearings.status()["ahead"] is True
    world.bearings.ahead()
    now = world.bearings.status()
    assert now["state"] == "idle" and now["ahead"] is False and now["automatic"] is True
    assert [(d["day"], d["ahead"], d["kept"]) for d in now["days"]] == [("2026-03-19", 1_000_000, False)]
    assert json.loads(world.calls()[0]["stdin"]) == sent(), "it gets the very list that was left"
    world.bearings.ahead()
    world.make().ahead()
    assert len(world.calls()) == 1


def test_the_server_says_which_morning_its_list_is_for(world):
    held(world)
    for day in ("2026-03-19", "2026-03-20"):
        world.day = day
        world.bearings = world.make()
        world.bearings.ahead()
        assert world.bearings.status()["held"] == day, "nobody has been here yet"
    held(world, day="2026-03-21")
    assert world.make().status()["held"] == "2026-03-21"
    world.bearings.next.write_text("{", encoding="utf-8")
    assert world.bearings.status()["held"] == ""


def test_days_away_cost_nothing_more(world):
    held(world)
    for n in range(19, 26):
        world.day = f"2026-03-{n}"
        world.bearings.ahead()
    days = world.bearings.status()["days"]
    assert [(d["day"], d["kept"]) for d in days] == [("2026-03-25", False)], "one unread bearing waits"
    assert len(world.calls()) == 1


def test_an_unchanged_list_keeps_the_last_bearing_ahead_of_time(world):
    world.ask()
    world.settled()
    held(world)
    world.day = "2026-03-19"
    world.bearings.ahead()
    days = world.bearings.status()["days"]
    assert [(d["day"], d["kept"], bool(d["ahead"])) for d in days] == [("2026-03-19", True, True), ("2026-03-18", False, False)]
    world.bearings.handle({"action": "fate", "day": world.day, "fate": "away", "reason": "wrong"})
    held(world, "2026-03-20")
    world.day = "2026-03-20"
    world.bearings.ahead()
    assert len(world.calls()) == 2, "one that was put away is weighed again"


def test_an_early_failure_is_quiet_and_leaves_the_page_its_turn(world):
    held(world)
    world.says(stdout="{}", code=1)
    world.day = "2026-03-19"
    world.bearings.ahead()
    now = world.bearings.status()
    assert (now["state"], now["error"], now["automatic"], now["ahead"], now["days"]) == ("idle", "", True, False, [])
    world.bearings = world.make()
    world.bearings.ahead()
    assert len(world.calls()) == 1, "it isn't tried again and again"
    world.says()
    world.ask(automatic=True)
    assert len(world.settled()["days"]) == 1


def test_a_list_that_failed_early_waits_for_the_player_or_for_new_work(world):
    held(world)
    world.says(stdout="{}", code=1)
    for day in ("2026-03-19", "2026-03-20", "2026-03-21", "2026-03-22"):
        world.day = day
        world.bearings = world.make()
        world.bearings.ahead()
        # A page that was left open keeps the list up to date.
        held(world, day=day)
        world.bearings.ahead()
    assert len(world.calls()) == 1, "days away can't cost a try each"
    held(world, day="2026-03-23", mark="new work")
    world.day = "2026-03-23"
    world.bearings.ahead()
    assert len(world.calls()) == 2
    # An answer clears it, so the same list can be read early again.
    world.says()
    world.ask(automatic=True, mark="new work")
    world.settled()
    world.bearings.handle({"action": "fate", "day": "2026-03-23", "fate": "away", "reason": ""})
    held(world, day="2026-03-24", mark="new work")
    world.day = "2026-03-24"
    world.bearings.ahead()
    assert len(world.calls()) == 4


def test_the_page_may_replace_an_early_bearing_once(world):
    held(world)
    world.day = "2026-03-19"
    world.bearings.ahead()
    world.ask(automatic=True, mark="new")
    days = world.settled()["days"]
    assert [(d["day"], d["mark"], d["ahead"]) for d in days] == [("2026-03-19", "new", 0)]
    with pytest.raises(bearing.BearingLimit):
        world.ask(automatic=True)
    assert len(world.calls()) == 2


def test_nothing_is_sent_once_the_player_changes_their_mind(world):
    held(world)
    assert world.bearings.handle({"action": "hold"})["held"] == ""
    world.day = "2026-03-19"
    world.bearings.ahead()
    held(world)
    world.bearings = world.make(wanted=lambda: False)
    world.bearings.ahead()
    assert world.calls() == [] and world.bearings.status()["ahead"] is True
    world.bearings = world.make()
    world.bearings.handle({"action": "clear"})
    now = world.bearings.status()
    assert (now["held"], now["automatic"], now["ahead"]) == ("", False, False)


def test_a_day_that_was_already_weighed_is_left_alone(world):
    held(world)
    world.day = "2026-03-19"
    world.ask()
    world.settled()
    world.bearings.ahead()
    assert len(world.calls()) == 1 and world.bearings.status()["days"][0]["ahead"] == 0


def test_a_late_start_names_the_right_day_and_an_old_list_is_not_sent(world):
    held(world, list=sent(projects=[{"name": "Crewlist", "lastWorked": "yesterday"}]))
    world.day = "2026-03-21"
    world.bearings.ahead()
    said = json.loads(world.calls()[0]["stdin"])
    assert said["today"] == "Saturday, March 21" and said["projects"] == [{"name": "Crewlist"}]
    held(world, "2026-03-22", mark="other")
    world.day = "2026-03-26"
    world.bearings.ahead()
    assert len(world.calls()) == 1 and world.bearings.status()["ahead"] is True


@pytest.mark.parametrize("text", ["{broken", "[]", "{}", '{"day": "soon", "at": 1, "mark": "m", "list": {}, "ids": {}}'])
def test_a_damaged_list_is_ignored(world, text):
    world.data.mkdir()
    world.bearings.next.write_text(text)
    world.bearings.ahead()
    assert world.calls() == [] and world.bearings.status()["state"] == "idle"


def test_stopping_an_early_run_stops_the_day(world):
    world.says(sleep=30)
    held(world)
    world.day = "2026-03-19"
    early = threading.Thread(target=world.bearings.ahead)
    early.start()
    until = time.time() + 10
    while not world.calls() and time.time() < until:
        time.sleep(0.01)
    assert world.bearings.status()["state"] == "weighing"
    now = world.bearings.handle({"action": "stop"})
    early.join(10)
    assert now["state"] == "idle" and now["automatic"] is False and world.bearings.status()["days"] == []


def test_the_clock_waits_for_a_computer_that_just_woke(world, monkeypatch):
    times = iter([0.0, 60.0, 4_000.0, 4_060.0])
    waits = iter([False, False, False, True])
    world.bearings = world.make(clock=lambda: next(times))
    looked: list[int] = []
    monkeypatch.setattr(world.bearings._closed, "wait", lambda _: next(waits))
    monkeypatch.setattr(world.bearings, "ahead", lambda: looked.append(1))
    world.bearings._loop()
    assert len(looked) == 2
    monkeypatch.undo()


def test_what_the_player_did_is_kept_for_two_weeks_and_can_be_cleared(world):
    for n in range(1, 17):
        world.day = f"2026-03-{n:02}"
        world.ask()
        world.settled()
    days = world.bearings.status()["days"]
    assert len(days) == 14 and days[0]["day"] == "2026-03-16"
    world.bearings.handle({"action": "fate", "day": "2026-03-16", "fate": "away", "reason": "not ready"})
    assert world.make().status()["days"][0]["reason"] == "not ready"
    with pytest.raises(ValueError):
        world.bearings.handle({"action": "fate", "day": "2026-03-16", "fate": "loved"})
    world.day = "2026-03-17"
    world.ask(automatic=True)
    world.settled()
    world.bearings.handle({"action": "clear"})
    cleared = world.make().status()
    assert cleared["days"] == [] and cleared["automatic"] is False


def test_a_day_far_from_today_is_refused(world):
    for day in ("2026-03-15", "", "tomorrow"):
        with pytest.raises(ValueError):
            world.ask(day=day)


def test_missing_agents_say_so(world):
    world.commands = {}
    assert [row["state"] for row in world.bearings.agents()] == ["missing", "missing"]
    with pytest.raises(bearing.BearingError, match="isn’t installed"):
        world.ask()


def test_the_save_says_whether_to_have_a_bearing_ready(tmp_path):
    (tmp_path / "root").mkdir()
    app = server.MeridianServer(("127.0.0.1", 0), server.MeridianRequestHandler, root=tmp_path / "root", data=tmp_path / "data")
    try:
        assert app._bearing_wanted() is False, "there is no save yet"
        for version, (game, wanted) in enumerate([({}, False), ({"bearing": {"when": "asked"}}, False), ({"bearing": {"when": "morning"}}, True), ({"bearing": []}, False)]):
            assert app.state.save(version, game)[0]
            assert app._bearing_wanted() is wanted
        (tmp_path / "data" / "save.json").write_text("{broken")
        assert app._bearing_wanted() is False
    finally:
        app.server_close()


def test_the_server_only_answers_the_game(tmp_path):
    (tmp_path / "root").mkdir()
    app = server.MeridianServer(("127.0.0.1", 0), server.MeridianRequestHandler, root=tmp_path / "root", data=tmp_path / "data")
    threading.Thread(target=app.serve_forever, daemon=True).start()
    try:
        origin = f"http://127.0.0.1:{app.server_port}"

        def post(body: dict, **headers: str) -> tuple[int, dict]:
            link = http.client.HTTPConnection("127.0.0.1", app.server_port)
            link.request("POST", "/api/bearing", json.dumps(body), {"Content-Type": "application/json", **headers})
            reply = link.getresponse()
            return reply.status, json.loads(reply.read())

        ours = {"Origin": origin, "X-Meridian-Sessions": "1"}
        assert post({"action": "list"})[0] == 403
        assert post({"action": "list"}, Origin=origin)[0] == 403
        assert post({"action": "list"}, **{**ours, "Origin": "https://evil.example"})[0] == 403
        status, body = post({"action": "list"}, **ours)
        assert status == 200 and body["state"] == "idle" and body["days"] == [] and body["automatic"] is True
        assert post({"action": "dance"}, **ours)[0] == 400
    finally:
        app.shutdown()
        app.server_close()
