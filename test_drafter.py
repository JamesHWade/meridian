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

PROJECTS = [
    {"id": "harbor", "name": "Harbor", "path": "harbor", "repo": "crew/harbor"},
    {"id": "tidepool", "name": "Tidepool", "path": "tidepool", "repo": ""},
]
GOOD = {
    "prompt": "Every crew name should arrive whole.",
    "choices": ["Old files must still import."],
    "questions": ["May the file format change?"],
}

# Stands in for the claude command. It writes down how it was called, then does
# what answer.json says.
FAKE = """
import json, os, pathlib, sys, time
here = pathlib.Path(__file__).parent
said = json.loads((here / "answer.json").read_text())
call = {"argv": sys.argv[1:], "cwd": os.getcwd(), "stdin": sys.stdin.buffer.read().decode(),
        "memory": os.environ.get("CLAUDE_CODE_DISABLE_AUTO_MEMORY")}
with (here / "calls.jsonl").open("a") as out:
    out.write(json.dumps(call) + "\\n")
time.sleep(said.get("sleep", 0))
sys.stderr.write(said.get("stderr", ""))
sys.stdout.write(said["stdout"])
sys.exit(said.get("code", 0))
"""


def envelope(result: object, **more: Any) -> str:
    text = result if isinstance(result, str) else json.dumps(result)
    usage = {"claude-opus-5-6": {"outputTokens": 900}, "claude-haiku-5-5": {"outputTokens": 4}}
    return json.dumps(
        {"result": text, "is_error": False, "total_cost_usd": 0.94, "modelUsage": usage, **more}
    )


class World:
    def __init__(self, tmp_path: Path) -> None:
        self.root, self.data, self.bin = (tmp_path / n for n in ("root", "data", "bin"))
        for folder in (self.root, self.data, self.bin):
            folder.mkdir()
        for project in PROJECTS:
            (self.root / project["path"] / ".git").mkdir(parents=True)
        # Windows can't run a script by its first line, so Python runs it.
        script = self.bin / "claude.py"
        script.write_text(FAKE)
        self.claude = agent_commands.Command(
            "Claude Code", Path(sys.executable), "claude", (str(script),)
        )
        self.says(envelope(GOOD))
        self.issues: list[tuple[str, str]] = []
        self.issue: str | None = "Title: Import crew names\n\nThe whole story."
        self.day = "2026-03-10"
        self.drafter = self.make()

    def make(self, **more: Any) -> drafter.Drafter:
        def issue(url: str, repo: str, _cwd: Path) -> str | None:
            self.issues.append((url, repo))
            return self.issue

        python = Path(sys.executable)
        return drafter.Drafter(
            self.root,
            self.data,
            commands=lambda: {
                "claude": self.claude,
                "codex": agent_commands.Command("Codex", python, "codex"),
                "inhouse": agent_commands.Command("In-house", python, "text"),
            },
            issue=issue,
            day=lambda: self.day,
            **more,
        )

    def says(self, stdout: str, **more: Any) -> None:
        (self.bin / "answer.json").write_text(json.dumps({"stdout": stdout, **more}))

    def calls(self) -> list[dict[str, Any]]:
        log = self.bin / "calls.jsonl"
        return [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []

    def start(self, **more: Any) -> dict[str, Any]:
        body = {
            "action": "start",
            "task": "gh:12",
            "key": "a1",
            "project": "harbor",
            "record": "Harbor · Import crew names",
            "url": "https://github.com/crew/harbor/issues/12",
            "stance": "sovereign",
            **more,
        }
        return self.drafter.handle(body, PROJECTS)

    def settled(self, task: str = "gh:12") -> dict[str, Any]:
        return self.wait(lambda row: row["state"] in ("ready", "failed"), task)

    def wait(self, test: Any, task: str = "gh:12") -> dict[str, Any]:
        until = time.time() + 10
        while time.time() < until:
            for row in self.drafter.rows():
                if row["task"] == task and test(row):
                    return row
            time.sleep(0.02)
        raise AssertionError(self.drafter.rows())

    def running(self, task: str = "gh:12") -> subprocess.Popen[bytes]:
        self.wait(lambda _row: self.drafter._drafts[task].process, task)
        process = self.drafter._drafts[task].process
        assert process
        return process


@pytest.fixture
def world(tmp_path: Path):
    made = World(tmp_path)
    yield made
    made.drafter.close()


def test_a_draft_reads_the_project_and_comes_back_checked(world: World) -> None:
    first = world.start()["draft"]
    assert first["state"] in ("waiting", "reading")
    row = world.settled()
    assert (row["prompt"], row["choices"], row["questions"]) == tuple(GOOD.values())
    assert (row["cost"], row["ranOn"], row["partial"]) == (0.94, "claude-opus-5-6", False)
    [call] = world.calls()
    assert Path(call["cwd"]).resolve() == (world.root / "harbor").resolve()
    assert "Harbor · Import crew names" in call["stdin"]
    assert "The whole story." in call["stdin"]
    assert "owns this repository" in call["stdin"]
    assert world.issues == [("https://github.com/crew/harbor/issues/12", "crew/harbor")]


def test_the_drafter_is_held_to_reading_this_folder(world: World) -> None:
    world.start(model="haiku")
    world.settled()
    [call] = world.calls()
    argv = call["argv"]
    after = lambda flag: argv[argv.index(flag) + 1]
    # Plan mode reads outside the folder, so this must stay dontAsk.
    assert after("--permission-mode") == "dontAsk"
    assert after("--tools") == "Read,Grep,Glob"
    assert after("--setting-sources") == ""
    assert after("--model") == "haiku"
    assert {"--strict-mcp-config", "--no-session-persistence"} <= set(argv)
    for name in ("**/.env", "**/*.pem", ".git/**"):
        assert f"Read({name})" in after("--disallowedTools")
    assert call["memory"] == "1"
    assert not any("dangerously" in arg or arg == "--add-dir" for arg in argv)


def test_only_agents_that_can_be_held_are_offered(world: World) -> None:
    [offered] = world.drafter.handle({"action": "backends"}, PROJECTS)["backends"]
    assert (offered["id"], offered["state"], offered["model"]) == ("claude", "ready", "opus")
    assert [m["id"] for m in offered["models"]] == ["opus", "sonnet", "haiku"]
    for backend in ("codex", "inhouse", "nobody"):
        with pytest.raises(ValueError, match="can write briefs"):
            world.start(backend=backend)
    assert not world.calls()


@pytest.mark.parametrize(
    "more",
    [
        {"project": "elsewhere"},
        {"project": "../harbor"},
        {"model": "--dangerously-skip-permissions"},
        {"model": "opus sonnet"},
        {"record": ""},
        {"record": "x" * (drafter.MAX_RECORD + 1)},
        {"task": 7},
        {"url": 42},
        {"stance": ["sovereign"]},
    ],
)
def test_a_bad_request_starts_nothing(world: World, more: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        world.start(automatic=True, **more)
    assert not world.drafter.rows() and not world.calls()
    assert world.drafter.left() == drafter.AUTOMATIC_A_DAY


def test_a_bad_request_leaves_the_draft_it_would_replace(world: World) -> None:
    world.start()
    done = world.settled()
    with pytest.raises(ValueError):
        world.start(key="b2", url=42)
    assert world.drafter.rows() == [done]


@pytest.mark.parametrize(
    ("answer", "said"),
    [
        ({"stdout": envelope("I could not do it.")}, "couldn’t be read"),
        ({"stdout": envelope({"prompt": 3})}, "couldn’t be read"),
        ({"stdout": envelope({"prompt": "x" * (drafter.MAX_PROMPT + 1)})}, "too long"),
        ({"stdout": "", "code": 1, "stderr": "Invalid API key · Please run /login"}, "not signed in"),
        ({"stdout": "Segmentation fault", "code": 139}, "did not finish"),
        ({"stdout": envelope("no such model", is_error=True), "code": 1}, "reported an error"),
    ],
)
def test_a_failure_says_what_happened(world: World, answer: dict[str, Any], said: str) -> None:
    world.says(**answer)
    world.start()
    row = world.settled()
    assert row["state"] == "failed" and said in row["error"]
    assert row["prompt"] == ""


def test_a_slow_draft_is_stopped(world: World) -> None:
    world.says(envelope(GOOD), sleep=30)
    world.drafter = world.make(timeout=0.5)
    world.start()
    assert "stopped" in world.settled()["error"]


def test_stopping_kills_the_agent_and_forgets_the_draft(world: World) -> None:
    world.says(envelope(GOOD), sleep=30)
    world.start()
    process = world.running()
    assert world.drafter.handle({"action": "stop", "task": "gh:12"}, PROJECTS)["drafts"] == []
    process.wait(timeout=5)
    assert world.drafter.rows() == []


def test_closing_the_server_stops_every_draft(world: World) -> None:
    world.says(envelope(GOOD), sleep=30)
    world.start()
    process = world.running()
    world.drafter.close()
    process.wait(timeout=5)
    with pytest.raises(drafter.DraftError):
        world.start(task="gh:13")


def test_no_more_than_three_run_at_once(world: World) -> None:
    world.says(envelope(GOOD), sleep=0.6)
    for n in range(5):
        world.start(task=f"gh:{n}")
    world.wait(lambda row: row["state"] == "reading", "gh:2")
    states = [row["state"] for row in world.drafter.rows()]
    assert states.count("reading") <= drafter.AT_ONCE and "waiting" in states
    for n in range(5):
        assert world.settled(f"gh:{n}")["state"] == "ready"


def test_two_windows_share_one_draft(world: World) -> None:
    world.says(envelope(GOOD), sleep=0.4)
    world.start(automatic=True)
    world.start(automatic=True)
    world.start(model="opus")
    world.settled()
    assert len(world.calls()) == 1
    # A finished draft is kept until the task changes or the player asks again.
    world.start(automatic=True)
    assert len(world.calls()) == 1
    world.start()
    world.wait(lambda row: row["state"] == "ready" and not row["automatic"])
    world.start(automatic=True, key="b2")
    world.wait(lambda row: row["state"] == "ready" and row["key"] == "b2")
    assert len(world.calls()) == 3


def test_drafts_that_start_by_themselves_stop_at_a_daily_limit(world: World) -> None:
    for n in range(drafter.AUTOMATIC_A_DAY):
        assert world.start(task=f"gh:{n}", automatic=True)["left"] == drafter.AUTOMATIC_A_DAY - n - 1
    with pytest.raises(drafter.DraftLimit):
        world.start(task="gh:9", automatic=True)
    # A restart must not reset it, and the player can always ask.
    world.drafter.close()
    world.drafter = world.make()
    with pytest.raises(drafter.DraftLimit):
        world.start(task="gh:9", automatic=True)
    assert world.start(task="gh:9")["draft"]["state"] in ("waiting", "reading")
    world.settled("gh:9")
    world.day = "2026-03-11"
    assert world.start(task="gh:10", automatic=True)["left"] == drafter.AUTOMATIC_A_DAY - 1
    world.settled("gh:10")


@pytest.mark.parametrize("text", ["", "[]", "{}", '{"day": "2026-03-10", "started": true}'])
def test_an_unreadable_count_spends_nothing(world: World, text: str) -> None:
    (world.data / drafter.COUNT_NAME).write_text(text)
    with pytest.raises(drafter.DraftLimit):
        world.start(automatic=True)
    assert not world.calls()


def test_nothing_from_a_draft_reaches_the_disk(world: World) -> None:
    world.start(automatic=True)
    world.settled()
    kept = {p.name: p.read_text() for p in world.data.iterdir()}
    assert json.loads(kept.pop(drafter.COUNT_NAME)) == {"day": "2026-03-10", "started": 1}
    assert kept == {}


def test_an_issue_that_cannot_be_read_is_admitted(world: World) -> None:
    world.issue = None
    world.start()
    assert world.settled()["partial"] is True
    assert "THE WHOLE ISSUE" not in world.calls()[0]["stdin"]
    world.start(task="local", url="")
    assert world.settled("local")["partial"] is False


def test_replies_lose_hidden_text_and_personal_details() -> None:
    hidden = "Fix\u202e it\u200b. Ask mate@crew.example or me@home.example in "
    text = "Here you go:\n```json\n" + json.dumps(
        {
            "prompt": hidden + str(Path.home()) + "/harbor\n\n```py\n{'a': 1}\n```",
            "choices": ["one\ntwo", "", 4],
            "questions": "none",
        }
    )
    prompt, choices, questions = drafter.read_reply(text + "\n```", "Write to mate@crew.example")
    assert prompt.startswith("Fix it. Ask mate@crew.example or [email removed] in ~/harbor")
    assert prompt.endswith("```py\n{'a': 1}\n```")
    assert (choices, questions) == (["one two"], [])


def test_an_empty_prompt_means_the_standard_brief_is_enough(world: World) -> None:
    world.says(envelope({"prompt": "", "choices": ["The issue already says it all."], "questions": []}))
    world.start()
    row = world.settled()
    assert (row["state"], row["prompt"]) == ("ready", "")


def test_the_issue_is_read_only_from_the_projects_own_repository(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    asked: list[list[str]] = []

    def run(args: list[str], **_: Any) -> subprocess.CompletedProcess[str]:
        asked.append(args)
        issue = {
            "title": "Import crew names",
            "body": "Commas split names.",
            "labels": [{"name": "bug"}],
            "comments": [{"authorAssociation": "NONE", "body": "Me too."}],
        }
        return subprocess.CompletedProcess(args, 0, json.dumps(issue), "")

    monkeypatch.setattr(drafter.subprocess, "run", run)
    url = "https://github.com/crew/harbor/issues/12"
    text = drafter.read_issue(url, "Crew/Harbor", tmp_path)
    assert text and "Labels: bug" in text and "Comment (none):\nMe too." in text
    assert asked == [
        ["gh", "issue", "view", "12", "--repo", "crew/harbor", "--json", "title,body,labels,comments"]
    ]
    assert drafter.read_issue(url, "crew/tidepool", tmp_path) is None
    assert drafter.read_issue(url + "?x=--web", "crew/harbor", tmp_path) is None
    assert len(asked) == 1


def test_the_server_answers_only_its_own_page(world: World, tmp_path: Path) -> None:
    app = server.MeridianServer(
        ("127.0.0.1", 0),
        server.MeridianRequestHandler,
        root=world.root,
        data=world.data,
        scanner=lambda _root: {"projects": PROJECTS, "tasks": []},
    )
    app.drafter.close()
    app.drafter = world.drafter
    threading.Thread(target=app.serve_forever, daemon=True).start()
    port = app.server_address[1]
    allowed = {
        "Host": f"127.0.0.1:{port}",
        "Origin": f"http://127.0.0.1:{port}",
        "Content-Type": "application/json",
        "X-Meridian-Sessions": "1",
    }

    def send(body: Any, **headers: str) -> tuple[int, dict[str, Any]]:
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        conn.request("POST", "/api/drafts", json.dumps(body), headers)
        reply = conn.getresponse()
        out = reply.status, json.loads(reply.read())
        conn.close()
        return out

    try:
        for bad in ({"Origin": "http://evil.example"}, {"Origin": ""}, {"X-Meridian-Sessions": ""}):
            assert send({"action": "list"}, **{**allowed, **bad})[0] == 403
        assert send({"action": "list"}, **allowed) == (200, {"drafts": [], "left": 6})
        assert send({"action": "erase"}, **allowed)[0] == 400
        ask = {"action": "start", "task": "t", "key": "k", "project": "harbor", "record": "Harbor"}
        assert send(ask, **allowed)[0] == 200
        assert world.settled("t")["state"] == "ready"
        (world.data / drafter.COUNT_NAME).write_text("broken")
        status, body = send({**ask, "key": "k2", "automatic": True}, **allowed)
        assert status == 409 and "enough by itself" in body["error"]
        world.claude = agent_commands.Command("Claude Code", world.bin / "gone", "claude")
        status, body = send(ask, **allowed)
        assert status == 502 and "not installed" in body["error"]
    finally:
        app.shutdown()
        app.server_close()
