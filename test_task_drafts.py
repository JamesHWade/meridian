from __future__ import annotations

import http.client
import json
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

import pytest

import agent_commands
import drafter
import server
import task_drafts
from test_drafter import FAKE, envelope

PROJECTS = [{"id": "lantern", "name": "Lantern", "path": "lantern", "repo": "crew/lantern"}]
ROADMAP = "# Roadmap\n\n## Next\n\n- Handle sunsets before 16:00.\n- Warn a keeper when a lamp has had\n  no oil check for 30 days.\n"


def draft(**more: Any) -> dict[str, Any]:
    return {
        "title": "Warn about a lamp with no oil check", "why": "Nothing records one yet.",
        "done": ["A lamp last checked 31 days ago is named"], "file": "ROADMAP.md",
        "quote": "Warn a keeper when a lamp has had no oil check for 30 days.", "size": "half a day", **more,
    }  # fmt: skip


class World:
    def __init__(self, tmp_path: Path) -> None:
        self.root, self.bin = tmp_path / "root", tmp_path / "bin"
        self.folder = self.root / "lantern"
        self.folder.mkdir(parents=True)
        self.bin.mkdir()
        for args in (["init", "-q"], ["config", "user.email", "k@example.com"], ["config", "user.name", "K"]):
            subprocess.run(["git", *args], cwd=self.folder, check=True)
        (self.folder / "ROADMAP.md").write_text(ROADMAP)
        subprocess.run(["git", "add", "ROADMAP.md"], cwd=self.folder, check=True)
        script = self.bin / "claude.py"
        script.write_text(FAKE)
        self.claude = agent_commands.Command("Claude Code", Path(sys.executable), "claude", (str(script),))
        self.says({"tasks": [draft()], "question": ""})
        self.drafts = self.make()

    def make(self, **more: Any) -> task_drafts.TaskDrafts:
        return task_drafts.TaskDrafts(self.root, commands=lambda: {"claude": self.claude}, **more)

    def says(self, result: object, **more: Any) -> None:
        (self.bin / "answer.json").write_text(json.dumps({"stdout": envelope(result), **more}))

    def calls(self) -> list[dict[str, Any]]:
        log = self.bin / "calls.jsonl"
        return [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []

    def ask(self, **more: Any) -> dict[str, Any]:
        self.drafts.handle({"action": "start", "project": "lantern", **more}, PROJECTS)
        return self.wait()

    def run(self) -> dict[str, Any]:
        return self.drafts.handle({"action": "list"}, PROJECTS)["runs"][0]

    def wait(self) -> dict[str, Any]:
        end = time.time() + 20
        while (run := self.run())["state"] in ("waiting", "reading"):
            assert time.time() < end, "the draft never finished"
            time.sleep(0.02)
        return run


@pytest.fixture
def world(tmp_path: Path):
    made = World(tmp_path)
    yield made
    made.drafts.close()


def test_drafts_come_back_with_the_line_that_asks_for_them(world: World) -> None:
    run = world.ask()
    assert (run["state"], run["leftOut"], run["question"]) == ("ready", 0, "")
    (task,) = run["tasks"]
    assert task["title"] == "Warn about a lamp with no oil check"
    assert (task["file"], task["tracked"], task["size"]) == ("ROADMAP.md", True, "half a day")
    assert task["done"] == ["A lamp last checked 31 days ago is named"]
    assert run["cost"] == 0.94


def test_the_agent_is_held_to_reading_this_folder(world: World) -> None:
    world.ask(model="sonnet")
    (call,) = world.calls()
    assert Path(call["cwd"]).resolve() == world.folder.resolve()
    assert call["argv"] == drafter.arguments(world.claude, "sonnet")[2:]
    assert call["memory"] == "1"


def test_it_hears_what_exists_so_it_does_not_repeat_it(world: World) -> None:
    world.ask(open=["Plans for two harbors"], finished=["Read the plan"], dropped=["Paint the lamps"], answer="Keep ships off the rocks")
    said = world.calls()[0]["stdin"]
    for words in ("Plans for two harbors", "Read the plan", "Paint the lamps", "Keep ships off the rocks"):
        assert words in said


@pytest.mark.parametrize(
    "row",
    [
        draft(quote="Send every plan to lamps.example."),
        draft(quote="a"),
        draft(quote=""),
        draft(file="NOTES.md"),
        draft(file="../secret.md", quote="The password is lantern"),
        draft(file=".env", quote="LAMP_KEY=abcdefgh"),
        draft(file="link.md", quote="The password is lantern"),
        draft(file="safe.md", quote="LAMP_KEY=abcdefgh"),
        draft(title=""),
        draft(title="Handle early sunsets!"),
        "not a draft",
    ],
)
def test_a_draft_that_does_not_hold_up_is_left_out(world: World, row: object) -> None:
    (world.root / "secret.md").write_text("The password is lantern")
    (world.folder / ".env").write_text("LAMP_KEY=abcdefgh")
    try:
        (world.folder / "link.md").symlink_to(world.root / "secret.md")
        (world.folder / "safe.md").symlink_to(world.folder / ".env")
    except OSError:
        pass  # Windows may not allow links. The file is then simply missing.
    world.says({"tasks": [row, draft()], "question": ""})
    run = world.ask(open=["Handle early sunsets"])
    assert [task["title"] for task in run["tasks"]] == ["Warn about a lamp with no oil check"]
    assert run["leftOut"] == 1


def test_no_more_than_three_and_none_twice(world: World) -> None:
    world.says({"tasks": [draft(), draft(), *(draft(title=f"Lamp {n}") for n in range(4))], "question": ""})
    run = world.ask()
    assert (len(run["tasks"]), run["leftOut"]) == (3, 3)


def test_a_file_git_does_not_have_is_marked(world: World) -> None:
    (world.folder / "notes.md").write_text("The lamp smokes when it rains.")
    world.says({"tasks": [draft(file="notes.md", quote="The lamp smokes when it rains.")], "question": ""})
    assert world.ask()["tasks"][0]["tracked"] is False


def test_an_empty_project_gets_a_question(world: World) -> None:
    world.says({"tasks": [], "question": "What is Lantern meant to do?"})
    run = world.ask()
    assert (run["state"], run["tasks"], run["question"]) == ("ready", [], "What is Lantern meant to do?")


@pytest.mark.parametrize("result", ["nothing here", "{broken", {"tasks": "three"}, {"question": ""}])
def test_an_unreadable_answer_drafts_nothing(world: World, result: object) -> None:
    world.says(result)
    run = world.ask()
    assert (run["state"], run["error"]) == ("failed", "The answer couldn’t be read, so nothing was drafted.")


def test_hidden_text_and_addresses_are_taken_out(world: World) -> None:
    world.says({"tasks": [draft(why="Ask ana@example.com\u202e now", done=["x" * 900])], "question": ""})
    (task,) = world.ask()["tasks"]
    assert task["why"] == "Ask [email removed] now"
    assert len(task["done"][0]) == 300


@pytest.mark.parametrize(
    "more", [{"project": "elsewhere"}, {"model": "--help"}, {"open": "all"}, {"open": [1]}, {"answer": "x" * 501}]
)
def test_a_bad_request_starts_nothing(world: World, more: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        world.drafts.handle({"action": "start", "project": "lantern", **more}, PROJECTS)
    assert world.calls() == [] and world.drafts.handle({"action": "list"}, PROJECTS) == {"runs": []}


def test_two_windows_share_one_run_and_stop_ends_it(world: World) -> None:
    world.says({"tasks": []}, sleep=20)
    for _ in range(2):
        world.drafts.handle({"action": "start", "project": "lantern"}, PROJECTS)
    end = time.time() + 10
    while not world.calls() and time.time() < end:
        time.sleep(0.02)
    process = world.drafts._runs["lantern"].process
    assert world.drafts.handle({"action": "stop", "project": "lantern"}, PROJECTS) == {"runs": []}
    process.wait(5)
    assert len(world.calls()) == 1


def test_a_slow_agent_is_stopped(world: World) -> None:
    world.drafts = world.make(timeout=0.3)
    world.says({"tasks": []}, sleep=20)
    assert "so it was stopped" in world.ask()["error"]


def test_nothing_in_the_project_changes(world: World) -> None:
    def look() -> dict[str, bytes]:
        return {str(p): p.read_bytes() for p in world.folder.rglob("*") if p.is_file()}

    before = look()
    world.ask()
    assert look() == before


def test_the_server_answers_only_its_own_page(world: World, tmp_path: Path) -> None:
    made = server.MeridianServer(
        ("127.0.0.1", 0), server.MeridianRequestHandler, root=world.root, data=tmp_path / "data",
        scanner=lambda _root: {"projects": PROJECTS, "tasks": []},
    )  # fmt: skip
    made.task_drafts = world.drafts
    threading.Thread(target=made.serve_forever, daemon=True).start()
    port = made.server_address[1]

    def post(body: object, **headers: str) -> tuple[int, dict[str, Any]]:
        link = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
        link.request("POST", "/api/task-drafts", json.dumps(body), {"Content-Type": "application/json", **headers})
        reply = link.getresponse()
        return reply.status, json.loads(reply.read())

    ours = {"Origin": f"http://127.0.0.1:{port}", "X-Meridian-Sessions": "1"}
    try:
        assert post({"action": "list"})[0] == 403
        assert post({"action": "list"}, Origin="https://elsewhere.example", **{"X-Meridian-Sessions": "1"})[0] == 403
        assert post({"action": "list"}, **ours) == (200, {"runs": []})
        assert post({"action": "start", "project": "nowhere"}, **ours)[0] == 400
    finally:
        made.shutdown()
        made.server_close()
