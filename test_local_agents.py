import json
import sys
import time
from pathlib import Path

import pytest

import sessions
from agent_commands import Command, discover

NATIVE = "01234567-1234-4000-8100-abcdef000001"
PROJECTS = [{"id": "a", "path": "a"}, {"id": "b", "path": "b"}]


@pytest.fixture
def hub(tmp_path, monkeypatch):
    for p in PROJECTS:
        (tmp_path / p["path"] / ".git").mkdir(parents=True)
    monkeypatch.setattr(sessions, "executable", lambda: None)
    script = tmp_path / "disconnected.py"
    script.write_text(
        """
import json, sys, time
from pathlib import Path
message = sys.stdin.read()
assert Path.cwd().name == "a"
assert "SECRET" not in " ".join(sys.argv)
def send(**data):
    print(json.dumps(data), flush=True)
if message == "wait":
    time.sleep(30)
if message == "bad":
    print("SECRET broken CLI response")
    sys.exit(0)
if message == "fail":
    sys.exit(1)
if sys.argv[1] == "exec":
    assert "read-only" in sys.argv and sys.argv[-1] == "-"
    send(type="thread.started", thread_id="NATIVE")
    send(type="item.completed", item={"type":"command_execution","text":"hidden"})
    send(type="item.completed", item={"type":"agent_message","text":"my report"})
    send(type="turn.completed")
elif sys.argv[1] == "--print":
    assert "default" in sys.argv
    if message == "reply":
        assert sys.argv[sys.argv.index("--resume")+1] == "NATIVE"
    send(type="system",session_id="NATIVE")
    send(type="assistant",message={"content":[{"type":"text","text":"my report"}]})
    send(type="result",result="my report",is_error=False)
elif sys.argv[1] == "custom":
    turn = json.loads(message)
    assert turn["version"] == 1
    send(type="message",text=turn["session"] or "first")
    send(type="done",session="again")
else:
    print("plain report")
""".replace("NATIVE", NATIVE)
    )
    config = tmp_path / "config.json"
    config.write_text(
        json.dumps(
            {
                k: {
                    "name": k,
                    "executable": sys.executable,
                    "args": [str(script), k],
                    "protocol": p,
                }
                for k, p in [("custom", "meridian-v1"), ("simple", "text")]
            }
        )
    )
    app = sessions.AgentHub(tmp_path, tmp_path, config)
    for key in ("claude", "codex"):
        app.local.commands[key] = Command(
            key, Path(sys.executable), key, (str(script),)
        )
    return app


def ask(hub, action, **fields):
    return hub.request({"project": "a", "action": action, **fields}, PROJECTS)


def finish(hub, key):
    end = time.monotonic() + 5
    while time.monotonic() < end:
        report = ask(hub, "show", thread=key)
        if report["thread"]["status"] != "running":
            return report
        time.sleep(0.01)
    pytest.fail("agent never returned")


@pytest.mark.parametrize("backend,mode", [("codex", "scout"), ("claude", "build")])
def test_direct_without_t3(hub, tmp_path, backend, mode):
    body = {"backend": backend, "mode": mode, "message": "SECRET", "task": "quest"}
    first = ask(hub, "start", **body)
    key = first["id"]
    assert key.startswith(f"local/{backend}/")
    assert first == ask(hub, "start", **body)
    with pytest.raises(ValueError, match="previous agent"):
        ask(hub, "start", backend="custom", task="quest", message="duplicate")
    assert ask(hub, "started")["starts"][0]["thread"] == key
    ask(hub, "filed", thread=key, task="quest")
    report = finish(hub, key)
    assert report["thread"]["status"] == "completed", report
    assert [m["text"] for m in report["messages"]] == ["SECRET", "my report"]
    items = [{"project": "a", "thread": t} for t in (key, "t3-123")]
    assert ask(hub, "states", threads=items)["threads"][key]["status"] == "completed"
    assert ask(hub, "list", thread=key)["threads"][0]["id"] == key
    assert "SECRET" not in (tmp_path / "agent-sessions.json").read_text()
    assert "my report" not in (tmp_path / "agent-sessions.json").read_text()
    again = sessions.AgentHub(tmp_path, tmp_path, tmp_path / "config.json")
    again.local.commands.update(hub.local.commands)
    assert not ask(again, "show", thread=key)["messages"]
    assert ask(again, "check", since=1, **body)["id"] == key
    assert ask(again, "send", thread=key, message="reply")["id"] == key
    assert finish(again, key)["thread"]["status"] == "completed"
    for opts in (
        {"project": "b"},
        {"backend": "custom"},
        {"thread": f"local/{backend}/{NATIVE}"},
    ):
        with pytest.raises(ValueError):
            ask(hub, "send", message="reply", **{"thread": key, **opts})


def test_extension_and_fallback(hub):
    options = ask(hub, "backends")["backends"]
    assert {opt["id"] for opt in options} == {
        "t3",
        "claude",
        "codex",
        "custom",
        "simple",
        "manual",
    }
    assert not next(o for o in options if o["id"] == "simple")["capabilities"]["reply"]
    key = ask(hub, "start", backend="custom", message="go")["id"]
    assert finish(hub, key)["messages"][-1]["text"] == "first"
    ask(hub, "send", thread=key, message="again")
    assert finish(hub, key)["messages"][-1]["text"] == "again"
    plain = ask(hub, "start", backend="simple", message="go")["id"]
    assert finish(hub, plain)["messages"][-1]["text"].strip() == "plain report"
    with pytest.raises(ValueError, match="cannot resume"):
        ask(hub, "send", thread=plain, message="again")


def test_guards_and_cancel(hub, tmp_path):
    for options in (
        {"backend": "manual"},
        {"backend": "untrusted"},
        {"model": "--bad"},
        {"worktree": True},
        {"project": "../a"},
        {"message": " "},
        {"message": "x" * 32001},
    ):
        with pytest.raises(ValueError):
            ask(hub, "start", **{"message": "go", "backend": "claude", **options})
    key = ask(hub, "start", backend="claude", message="wait")["id"]
    try:
        with pytest.raises(ValueError, match="busy"):
            ask(hub, "start", backend="codex", message="also")
        with pytest.raises(ValueError, match="finish"):
            ask(hub, "send", thread=key, message="also")
    finally:
        ask(hub, "cancel", thread=key)
    assert "Stopped" in finish(hub, key)["error"]
    for bad in ("fail", "bad"):
        key = ask(hub, "start", backend="claude", message=bad)["id"]
        result = finish(hub, key)
        assert result["thread"]["status"] == "failed"
        assert "SECRET" not in str(result)
    (tmp_path / "a").rename(tmp_path / "real")
    (tmp_path / "a").symlink_to(tmp_path / "real")
    with pytest.raises(ValueError):
        ask(hub, "start", backend="claude", message="no")


def test_commands_and_config(tmp_path):
    claude = Command("Claude", Path("/claude"), "claude")
    args, payload = claude.turn("hi", "review", "opus", "")
    assert (
        "plan" in args
        and "Read,Grep,Glob" in args
        and "opus" in args
        and payload == b"hi"
    )
    assert claude.open_app(NATIVE) == ["/claude", "--desktop", "--resume", NATIVE]
    config = tmp_path / "agents.json"
    for bad in ("t3", "test"):
        config.write_text(
            json.dumps({bad: {"name": "broken", "executable": "./from-repo"}})
        )
        commands, warning = discover(config)
        assert warning and set(commands) == {"claude", "codex"}


def test_malformed_t3_runtime_does_not_disable_other_agents(hub, monkeypatch):
    def invalid(home):
        raise sessions.T3Error("broken")

    monkeypatch.setattr(sessions, "executable", lambda: Path("/t3"))
    monkeypatch.setattr(sessions, "_runtime", invalid)
    choices = {b["id"]: b["state"] for b in ask(hub, "backends")["backends"]}
    assert choices["t3"] == "unavailable"
    assert choices["claude"] == "ready"
