import json
import os
import sys
import time
from pathlib import Path

import pytest

import sessions
from t3_cli import fingerprint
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
if message == "orphan":
    import subprocess
    subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
    sys.exit(0)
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
    # The brief on the page may have changed since it was sent.
    changed = {**body, "message": "another brief"}
    assert not ask(again, "check", since=1, **changed)["id"]
    sent = fingerprint(body["message"])
    assert ask(again, "check", since=1, brief=sent, **changed)["id"] == key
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
        "copilot",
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
    (tmp_path / "a").symlink_to(tmp_path / "real", target_is_directory=True)
    with pytest.raises(ValueError):
        ask(hub, "start", backend="claude", message="no")


def test_commands_and_config(tmp_path, monkeypatch):
    monkeypatch.setattr(Command, "desktop", "Claude Desktop")
    claude = Command("Claude", tmp_path / "claude", "claude")
    args, payload = claude.turn("hi", "review", "opus", "")
    assert (
        "plan" in args
        and "Read,Grep,Glob" in args
        and "opus" in args
        and payload == b"hi"
    )
    assert claude.open_app(NATIVE) == [
        str(claude.executable),
        "--desktop",
        "--resume",
        NATIVE,
    ]
    config = tmp_path / "agents.json"
    for bad in ("t3", "test"):
        config.write_text(
            json.dumps({bad: {"name": "broken", "executable": "./from-repo"}})
        )
        commands, warning = discover(config)
        assert warning and set(commands) == {"claude", "codex", "copilot"}


def test_malformed_t3_runtime_does_not_disable_other_agents(hub, monkeypatch):
    def invalid(home):
        raise sessions.T3Error("broken")

    monkeypatch.setattr(sessions, "executable", lambda: Path("/t3"))
    monkeypatch.setattr(sessions, "_runtime", invalid)
    choices = {b["id"]: b["state"] for b in ask(hub, "backends")["backends"]}
    assert choices["t3"] == "unavailable"
    assert choices["claude"] == "ready"


def test_native_clients_are_identified_by_bundle_and_rechecked(tmp_path, monkeypatch):
    import plistlib

    import agent_commands

    monkeypatch.setattr(agent_commands.sys, "platform", "darwin")
    monkeypatch.setattr(agent_commands.os, "openpty", lambda: None, raising=False)
    monkeypatch.setattr(agent_commands, "_MAC_FOLDERS", (tmp_path,))
    codex = Command("Codex", Path(sys.executable), "codex")
    claude = Command("Claude Code", Path(sys.executable), "claude")
    assert not claude.describe("claude")["capabilities"]["desktop"]
    info = tmp_path / "ChatGPT.app/Contents/Info.plist"
    info.parent.mkdir(parents=True)
    info.write_bytes(plistlib.dumps({"CFBundleIdentifier": "com.openai.chat"}))
    assert not codex.desktop
    info.write_bytes(plistlib.dumps({"CFBundleIdentifier": "com.openai.codex"}))
    assert codex.describe("codex")["desktopName"] == "ChatGPT"
    assert not codex.describe("codex")["capabilities"]["resumeDesktop"]
    assert codex.open_app("") == [sys.executable, "app", "."]
    with pytest.raises(ValueError, match="project only"):
        codex.open_app(NATIVE)
    info.write_bytes(b"bad")
    with pytest.raises(ValueError, match="Install"):
        codex.open_app("")
    info = tmp_path / "Claude.app/Contents/Info.plist"
    info.parent.mkdir(parents=True)
    info.write_bytes(
        plistlib.dumps({"CFBundleIdentifier": "com.anthropic.claudefordesktop"})
    )
    assert claude.describe("claude")["capabilities"]["resumeDesktop"]


def test_native_credential_free_terminal(tmp_path, capfd):
    from agent_commands import launch_desktop

    path = tmp_path / "checkout with spaces"
    path.mkdir()
    check = """import os,sys
assert os.path.basename(os.getcwd())=='checkout with spaces'
if sys.argv[1] == 'tty':
    assert os.isatty(0) and os.isatty(1)
else:
    # Windows NUL is a character device, so isatty can be true.
    assert os.read(0, 1) == b''
    os.write(1, b'private launcher output')
"""
    for terminal in (True, False) if hasattr(os, "openpty") else (False,):
        launch_desktop(
            [sys.executable, "-c", check, "tty" if terminal else "devnull"],
            path,
            terminal=terminal,
        )
        assert capfd.readouterr() == ("", "")


@pytest.mark.parametrize(
    "stderr, hint",
    [
        ("No session found with ID SECRET", "no longer has"),
        ("Session SECRET is open in another terminal.", "already open.*desktop"),
        ("--desktop requires signing in with a Claude account. SECRET", "auth login"),
    ],
)
def test_desktop_errors_are_actionable_and_private(tmp_path, stderr, hint, monkeypatch):
    from agent_commands import launch_desktop

    # These CLI failures precede terminal I/O. Stand in for a PTY on Windows.
    if not hasattr(os, "openpty"):
        monkeypatch.setattr(os, "openpty", os.pipe, raising=False)
    with pytest.raises(ValueError, match=hint) as caught:
        launch_desktop(
            [
                sys.executable,
                "-c",
                "import sys; sys.exit(sys.argv[1])",
                stderr,
                "--resume",
            ],
            tmp_path,
            terminal=True,
        )
    assert "SECRET" not in str(caught.value)


def test_handoff_only_opens_registered_checkout_or_native_session(hub, monkeypatch):
    calls = []
    monkeypatch.setattr(Command, "desktop", "Claude Desktop")
    monkeypatch.setattr(
        "local_agents.launch_desktop",
        lambda args, path, terminal: calls.append((args[1:], path.name, terminal)),
    )
    assert ask(hub, "open", backend="claude", message="SECRET")["opened"]
    key = ask(hub, "start", backend="claude", message="test")["id"]
    finish(hub, key)
    with pytest.raises(ValueError):
        ask(hub, "open", thread=key, project="b")
    assert ask(hub, "open", thread=key)["opened"]
    assert calls == [
        (["--desktop"], "a", True),
        (["--desktop", "--resume", NATIVE], "a", True),
    ]


def test_shutdown_stops_active_direct_agents(hub):
    key = ask(hub, "start", backend="claude", message="wait")["id"]
    hub.local.close()
    assert not hub.local.running
    assert "Meridian stopped" in ask(hub, "show", thread=key)["error"]
    with pytest.raises(ValueError, match="shutting down"):
        ask(hub, "start", backend="custom", message="again")


@pytest.mark.skipif(os.name != "posix", reason="POSIX process groups")
def test_cancel_releases_checkout_after_launcher_exits(hub):
    key = ask(hub, "start", backend="simple", message="orphan")["id"]
    process = hub.local.running[key]
    try:
        # The child inherited stdout. The leader is gone, but consume is
        # still blocked on the pipe and the checkout is still occupied.
        assert process.wait(timeout=5) == 0
        assert ask(hub, "cancel", thread=key)["stopping"]
        assert finish(hub, key)["thread"]["status"] == "failed"
        fresh = ask(hub, "start", backend="simple", message="new")["id"]
        assert finish(hub, fresh)["thread"]["status"] == "completed"
    finally:
        if key in hub.local.running:
            import signal

            os.killpg(process.pid, signal.SIGKILL)
            hub.local.close()


def test_vault_sessions_enforce_read_only_mode_and_review_without_git(tmp_path):
    import notes
    import reviews

    vault = tmp_path / "NotesVault"
    (vault / "Essays").mkdir(parents=True)
    note = vault / "Essays" / "draft.md"
    note.write_text("# Draft\n", encoding="utf-8")

    script = tmp_path / "vault_agent.py"
    script.write_text(
        f"""
import json, sys
from pathlib import Path
message = sys.stdin.read()
assert Path.cwd().name == "NotesVault"
assert "read-only" in sys.argv
assert "--skip-git-repo-check" in sys.argv
print(json.dumps({{"type": "thread.started", "thread_id": "{NATIVE}"}}), flush=True)
print(json.dumps({{"type": "item.completed", "item": {{"type": "agent_message", "text": "Critique report"}}}}), flush=True)
print(json.dumps({{"type": "turn.completed"}}), flush=True)
""",
        encoding="utf-8",
    )
    app = sessions.AgentHub(tmp_path, tmp_path / "data")
    (tmp_path / "data").mkdir(parents=True, exist_ok=True)
    app.local.commands["codex"] = Command(
        name="Codex",
        executable=Path(sys.executable),
        args=(str(script),),
        protocol="codex",
    )
    estate_id = "athenaeum:main/essays"
    targets = [{"id": estate_id, "name": "Essays", "vault": "main", "estate": True}]
    roots = notes.vault_roots({"notes": {"vaults": [{"id": "main", "path": str(vault)}]}})
    assert roots == {"main": vault.resolve()}

    # Build mode is strictly refused on vault workspaces.
    with pytest.raises(ValueError, match="read-only"):
        app.request(
            {
                "backend": "codex",
                "action": "start",
                "project": estate_id,
                "mode": "build",
                "message": "Try editing",
            },
            targets,
            vault_roots=roots,
        )

    # T3 backend rejects vault workspaces cleanly.
    with pytest.raises(ValueError, match="read-only"):
        app.request(
            {
                "backend": "t3",
                "action": "list",
                "project": estate_id,
            },
            targets,
            vault_roots=roots,
        )

    # Status lists vault estates as linked for direct CLI agents.
    st = app.request(
        {"backend": "codex", "action": "status"}, targets, vault_roots=roots
    )
    assert estate_id in st["linked"]

    # Scout (read-only) succeeds, reports state, and reviews cleanly without Git.
    started = app.request(
        {
            "backend": "codex",
            "action": "start",
            "project": estate_id,
            "mode": "scout",
            "message": "Critique Essays/draft.md",
        },
        targets,
        vault_roots=roots,
    )
    thread = started["id"]
    for _ in range(100):
        shown = app.request(
            {"backend": "codex", "action": "show", "project": estate_id, "thread": thread},
            targets,
            vault_roots=roots,
        )
        if shown["thread"]["status"] != "running":
            break
        time.sleep(0.02)
    assert shown["thread"]["status"] == "completed"
    assert shown["messages"][-1]["text"] == "Critique report"

    reviewed = reviews.read(
        {"project": estate_id, "thread": thread},
        targets,
        tmp_path,
        app,
        vault_roots=roots,
    )
    assert reviewed["source"] == "notes"
    assert "not modified" in reviewed["note"]
    assert note.read_text(encoding="utf-8") == "# Draft\n"
    assert "--skip-git-repo-check" not in app.local.commands["codex"].turn("hi", "scout", "", "")[0]
    assert "--skip-git-repo-check" in app.local.commands["codex"].turn(
        "hi", "scout", "", "", skip_git_check=True
    )[0]

    # Custom protocols without enforced read-only sandboxing cannot run on vault Estates.
    for custom_id, proto in (("custom-text", "text"), ("custom-v1", "meridian-v1")):
        app.local.commands[custom_id] = Command(
            name=f"Custom {proto}",
            executable=Path(sys.executable),
            args=(str(script),),
            protocol=proto,
        )
        custom_status = app.request(
            {"backend": custom_id, "action": "status"}, targets, vault_roots=roots
        )
        assert estate_id not in custom_status["linked"]
        assert custom_status["capabilities"]["vaultReadOnly"] is False
        with pytest.raises(ValueError, match="enforce read-only access"):
            app.request(
                {
                    "backend": custom_id,
                    "action": "start",
                    "project": estate_id,
                    "mode": "scout",
                    "message": "Try custom agent on vault",
                },
                targets,
                vault_roots=roots,
            )


def _clear_copilot_auth(monkeypatch, tmp_path: Path) -> None:
    for var in ("COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("COPILOT_HOME", str(tmp_path / "empty-copilot-home"))
    monkeypatch.setenv("GH_CONFIG_DIR", str(tmp_path / "empty-gh-config"))


def test_copilot_cli_flags_and_cross_platform_resolution(tmp_path, monkeypatch):
    import agent_commands

    copilot = Command("GitHub Copilot", tmp_path / "copilot", "copilot")
    read_args, read_payload = copilot.turn("Inspect repo", "scout", "gpt-5-mini", "")
    assert read_payload == b"Inspect repo"
    assert "--output-format" in read_args and "json" in read_args
    assert "--no-auto-update" in read_args
    assert "--no-ask-user" in read_args
    assert "--disable-builtin-mcps" in read_args
    assert "--available-tools=view,grep,glob" in read_args
    assert "--allow-tool=read" in read_args
    for denied in ("write", "shell", "url", "memory"):
        assert f"--deny-tool={denied}" in read_args
    assert "--allow-tool=write" not in read_args
    assert "--model" in read_args and "gpt-5-mini" in read_args

    build_args, build_payload = copilot.turn("Fix bug", "build", "", "sess_01ABC")
    assert build_payload == b"Fix bug"
    assert "--allow-tool=write" in build_args
    assert "--allow-all" not in build_args
    assert "--yolo" not in build_args
    assert "--allow-tool=shell" not in build_args
    assert "--resume" in build_args and "sess_01ABC" in build_args

    with pytest.raises(ValueError, match="Invalid Copilot session"):
        copilot.turn("Fix bug", "build", "", "--evil-flag")

    # Windows resolves native copilot.exe from WinGet Links when not on PATH.
    monkeypatch.setattr(agent_commands.shutil, "which", lambda _name: None)
    monkeypatch.setattr(agent_commands, "_is_windows", lambda: True)
    monkeypatch.setattr(agent_commands.sys, "platform", "win32")
    monkeypatch.setattr(agent_commands.Path, "home", lambda: tmp_path / "win-home")
    winget_dir = tmp_path / "localappdata" / "Microsoft" / "WinGet" / "Links"
    winget_dir.mkdir(parents=True)
    win_exe = winget_dir / "copilot.exe"
    win_exe.write_text("exe", encoding="utf-8")
    win_exe.chmod(0o755)
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "localappdata"))
    assert agent_commands.cli_path("copilot") == win_exe
    assert copilot.setup_info()["installCommand"] == "winget install GitHub.Copilot"

    # macOS resolves copilot from Homebrew when not on PATH.
    monkeypatch.setattr(agent_commands, "_is_windows", lambda: False)
    monkeypatch.setattr(agent_commands.sys, "platform", "darwin")
    brew_dir = tmp_path / "homebrew" / "bin"
    brew_dir.mkdir(parents=True)
    mac_bin = brew_dir / "copilot"
    mac_bin.write_text("#!/bin/sh\n", encoding="utf-8")
    mac_bin.chmod(0o755)
    monkeypatch.setattr(agent_commands, "_MAC_BIN_DIRS", (brew_dir,))
    assert agent_commands.cli_path("copilot") == mac_bin
    assert copilot.setup_info()["installCommand"] == "brew install --cask copilot-cli"

    # Linux resolves copilot from /usr/local/bin fallback when not on PATH.
    monkeypatch.setattr(agent_commands.sys, "platform", "linux")
    linux_dir = tmp_path / "usr-local-bin"
    linux_dir.mkdir(parents=True)
    linux_bin = linux_dir / "copilot"
    linux_bin.write_text("#!/bin/sh\n", encoding="utf-8")
    linux_bin.chmod(0o755)
    monkeypatch.setattr(agent_commands, "_LINUX_BIN_DIRS", (linux_dir,))
    assert agent_commands.cli_path("copilot") == linux_bin
    assert copilot.setup_info()["installCommand"] == "npm install -g @github/copilot"


def test_copilot_auth_states_sessions_and_vault_read_only(tmp_path, monkeypatch):
    import notes

    (tmp_path / "a" / ".git").mkdir(parents=True)
    monkeypatch.setattr(sessions, "executable", lambda: None)
    _clear_copilot_auth(monkeypatch, tmp_path)

    fake_copilot = tmp_path / "fake_copilot.py"
    fake_copilot.write_text(
        """
import json, sys
from pathlib import Path
prompt = sys.stdin.read()
assert "SECRET" not in " ".join(sys.argv)
if prompt == "expired":
    print("401 Unauthorized: Please run copilot login SECRET_TOKEN", file=sys.stderr)
    sys.exit(1)
if "--available-tools=view,grep,glob" in sys.argv:
    assert "--deny-tool=write" in sys.argv
    assert "--deny-tool=shell" in sys.argv
    assert "--disable-builtin-mcps" in sys.argv
    report = "Scouted " + Path.cwd().name + "\\n\\nFinish line\\n- [ ] Verify behavior"
else:
    assert "--allow-tool=write" in sys.argv
    if prompt == "follow-up":
        assert sys.argv[sys.argv.index("--resume") + 1] == "sess_01MERIDIAN"
        report = "Followed up on sess_01MERIDIAN"
    else:
        report = "Built in " + Path.cwd().name
print(json.dumps({"type": "session.start", "data": {"sessionId": "sess_01MERIDIAN"}}), flush=True)
print(json.dumps({"type": "tool.execution_start", "data": {"toolName": "view"}}), flush=True)
print(json.dumps({"type": "assistant.message", "data": {"content": report}}), flush=True)
print(json.dumps({"type": "session.task_complete", "data": {"summary": "Short summary"}}), flush=True)
print(json.dumps({"type": "result", "sessionId": "sess_01MERIDIAN", "exitCode": 0, "status": "success"}), flush=True)
""",
        encoding="utf-8",
    )

    hub = sessions.AgentHub(tmp_path, tmp_path / "data")
    (tmp_path / "data").mkdir(parents=True, exist_ok=True)

    # 1. Missing executable reports missing + exact install command and refuses start cleanly.
    hub.local.commands["copilot"] = Command(
        "GitHub Copilot", tmp_path / "does-not-exist", "copilot"
    )
    missing_status = ask(hub, "status", backend="copilot")
    assert missing_status["state"] == "missing"
    assert missing_status["setup"]["installCommand"]
    with pytest.raises(ValueError, match="not installed"):
        ask(hub, "start", backend="copilot", message="SECRET draft")
    assert not hub.local.rows

    # 2. Installed but signed out reports signed_out + copilot login and refuses start cleanly.
    hub.local.commands["copilot"] = Command(
        "GitHub Copilot", Path(sys.executable), "copilot", (str(fake_copilot),)
    )
    signed_out = ask(hub, "status", backend="copilot")
    assert signed_out["state"] == "signed_out"
    assert signed_out["setup"]["loginCommand"] == "copilot login"
    with pytest.raises(ValueError, match="copilot login"):
        ask(hub, "start", backend="copilot", message="SECRET draft")
    assert not hub.local.rows

    # 3. Signed in via ~/.copilot/config.json, GH_CONFIG_DIR/hosts.yml, or token -> ready.
    cfg_dir = tmp_path / "empty-copilot-home"
    cfg_dir.mkdir(parents=True, exist_ok=True)
    (cfg_dir / "config.json").write_text(
        json.dumps({"logged_in_users": [{"host": "https://github.com", "login": "sailor"}]}),
        encoding="utf-8",
    )
    assert ask(hub, "status", backend="copilot")["state"] == "ready"
    (cfg_dir / "config.json").unlink()
    assert ask(hub, "status", backend="copilot")["state"] == "signed_out"

    gh_dir = tmp_path / "empty-gh-config"
    gh_dir.mkdir(parents=True, exist_ok=True)
    (gh_dir / "hosts.yml").write_text("github.com:\n    user: sailor\n", encoding="utf-8")
    assert ask(hub, "status", backend="copilot")["state"] == "ready"
    (gh_dir / "hosts.yml").unlink()
    assert ask(hub, "status", backend="copilot")["state"] == "signed_out"

    monkeypatch.setenv("COPILOT_GITHUB_TOKEN", "test-placeholder")
    assert ask(hub, "status", backend="copilot")["state"] == "ready"

    # 4. Scout preserves detailed assistant.message Finish line (not overwritten by task_complete summary).
    scout_key = ask(hub, "start", backend="copilot", mode="scout", message="SECRET scout")["id"]
    scout_report = finish(hub, scout_key)
    assert scout_report["thread"]["status"] == "completed"
    assert scout_report["thread"]["resumable"] is True
    assert "Finish line" in scout_report["messages"][-1]["text"]
    assert "Short summary" not in scout_report["messages"][-1]["text"]

    # 5. Build turn + follow-up reply resumes native session ID cleanly.
    build_key = ask(hub, "start", backend="copilot", mode="build", message="SECRET build")["id"]
    assert finish(hub, build_key)["messages"][-1]["text"] == "Built in a"
    ask(hub, "send", thread=build_key, message="follow-up")
    assert finish(hub, build_key)["messages"][-1]["text"] == "Followed up on sess_01MERIDIAN"

    # 6. Runtime expired auth reports copilot login without leaking stderr tokens.
    expired_key = ask(hub, "start", backend="copilot", mode="build", message="expired")["id"]
    expired_res = finish(hub, expired_key)
    assert expired_res["thread"]["status"] == "failed"
    assert "copilot login" in expired_res["error"]
    assert "SECRET_TOKEN" not in expired_res["error"]

    # 7. Vault Estate allows read-only scout via Copilot and refuses build.
    vault = tmp_path / "NotesVault"
    (vault / "Essays").mkdir(parents=True)
    estate_id = "athenaeum:main/essays"
    targets = [{"id": estate_id, "name": "Essays", "vault": "main", "estate": True}]
    roots = notes.vault_roots({"notes": {"vaults": [{"id": "main", "path": str(vault)}]}})
    assert estate_id in hub.request({"backend": "copilot", "action": "status"}, targets, vault_roots=roots)["linked"]
    with pytest.raises(ValueError, match="read-only"):
        hub.request(
            {"backend": "copilot", "action": "start", "project": estate_id, "mode": "build", "message": "edit"},
            targets,
            vault_roots=roots,
        )
    vault_key = hub.request(
        {"backend": "copilot", "action": "start", "project": estate_id, "mode": "scout", "message": "critique"},
        targets,
        vault_roots=roots,
    )["id"]
    for _ in range(100):
        shown = hub.request(
            {"backend": "copilot", "action": "show", "project": estate_id, "thread": vault_key},
            targets,
            vault_roots=roots,
        )
        if shown["thread"]["status"] != "running":
            break
        time.sleep(0.02)
    assert shown["thread"]["status"] == "completed"
    assert "Scouted NotesVault" in shown["messages"][-1]["text"]


def test_inhouse_agent_example_protocol_modes_and_errors(tmp_path, monkeypatch):
    (tmp_path / "a" / ".git").mkdir(parents=True)
    monkeypatch.setattr(sessions, "executable", lambda: None)
    monkeypatch.delenv("INHOUSE_AGENT_TOKEN", raising=False)

    wrapper = Path(__file__).resolve().parent / "integrations" / "inhouse_agent.py"
    assert wrapper.is_file()

    # Fake internal coding CLI that accepts --mode, --read-only, --session and stdin brief.
    fake_internal = tmp_path / "fake_internal.py"
    fake_internal.write_text(
        """
import json, sys
from pathlib import Path
brief = sys.stdin.read()
assert "SECRET_BRIEF" not in " ".join(sys.argv)
mode = sys.argv[sys.argv.index("--mode") + 1]
read_only = "--read-only" in sys.argv
session = sys.argv[sys.argv.index("--session") + 1] if "--session" in sys.argv else ""
if brief == "auth-error":
    print("401 Unauthorized SECRET_COOKIE", file=sys.stderr)
    sys.exit(1)
if mode == "scout":
    assert read_only is True
    reply = f"Read-only scout in {Path.cwd().name}\\n\\nFinish line\\n- [ ] Check module"
else:
    assert read_only is False
    reply = f"Build reply ({session or 'turn-1'}) in {Path.cwd().name}"
print(json.dumps({"reply": reply, "session": session or "corp-42"}))
""",
        encoding="utf-8",
    )

    config = tmp_path / "agents.json"
    config.write_text(
        json.dumps(
            {
                "inhouse": {
                    "name": "In-house agent",
                    "executable": sys.executable,
                    "args": [
                        str(wrapper),
                        "--command",
                        sys.executable,
                        "--arg",
                        str(fake_internal),
                        "--auth-env",
                        "INHOUSE_AGENT_TOKEN",
                        "--login-command",
                        "inhouse-code login",
                    ],
                    "protocol": "meridian-v1",
                },
                "inhouse-no-ro": {
                    "name": "In-house build-only",
                    "executable": sys.executable,
                    "args": [
                        str(wrapper),
                        "--offline-demo",
                        "--no-read-only-support",
                    ],
                    "protocol": "meridian-v1",
                },
                "inhouse-missing": {
                    "name": "In-house missing binary",
                    "executable": sys.executable,
                    "args": [
                        str(wrapper),
                        "--command",
                        str(tmp_path / "missing-internal-bin"),
                    ],
                    "protocol": "meridian-v1",
                },
                "inhouse-demo": {
                    "name": "In-house demo",
                    "executable": sys.executable,
                    "args": [str(wrapper), "--offline-demo"],
                    "protocol": "meridian-v1",
                },
            }
        ),
        encoding="utf-8",
    )
    hub = sessions.AgentHub(tmp_path, tmp_path / "data", config)
    (tmp_path / "data").mkdir(parents=True, exist_ok=True)

    # 1. Signed-out wrapper emits structured error with exact sign-in command.
    k_auth = ask(hub, "start", backend="inhouse", mode="build", message="SECRET_BRIEF")["id"]
    res_auth = finish(hub, k_auth)
    assert res_auth["thread"]["status"] == "failed"
    assert "inhouse-code login" in res_auth["error"]
    assert "INHOUSE_AGENT_TOKEN" in res_auth["error"]

    # 2. Signed in: build + follow-up reply + enforced read-only scout all work.
    monkeypatch.setenv("INHOUSE_AGENT_TOKEN", "placeholder-token")
    k_build = ask(hub, "start", backend="inhouse", mode="build", message="SECRET_BRIEF")["id"]
    res_build = finish(hub, k_build)
    assert res_build["thread"]["status"] == "completed"
    assert res_build["messages"][-1]["text"] == "Build reply (turn-1) in a"
    assert res_build["thread"]["resumable"] is True

    ask(hub, "send", thread=k_build, message="Second turn")
    res_reply = finish(hub, k_build)
    assert res_reply["thread"]["status"] == "completed"
    assert res_reply["messages"][-1]["text"] == "Build reply (corp-42) in a"

    k_scout = ask(hub, "start", backend="inhouse", mode="scout", message="SECRET_BRIEF")["id"]
    res_scout = finish(hub, k_scout)
    assert res_scout["thread"]["status"] == "completed"
    assert "Finish line" in res_scout["messages"][-1]["text"]

    # 3. Wrapped tool runtime 401 reports sign-in command and hides stderr secrets.
    k_401 = ask(hub, "start", backend="inhouse", mode="build", message="auth-error")["id"]
    res_401 = finish(hub, k_401)
    assert res_401["thread"]["status"] == "failed"
    assert "inhouse-code login" in res_401["error"]
    assert "SECRET_COOKIE" not in res_401["error"]

    # 4. Tool without read-only support refuses scout honestly instead of pretending.
    k_refuse = ask(hub, "start", backend="inhouse-no-ro", mode="scout", message="Check repo")["id"]
    res_refuse = finish(hub, k_refuse)
    assert res_refuse["thread"]["status"] == "failed"
    assert "does not enforce read-only" in res_refuse["error"]
    assert "Copy brief" in res_refuse["error"]

    # 5. Missing wrapped binary reports a clear error.
    k_miss = ask(hub, "start", backend="inhouse-missing", mode="build", message="Hello")["id"]
    res_miss = finish(hub, k_miss)
    assert res_miss["thread"]["status"] == "failed"
    assert "Could not find" in res_miss["error"]

    # 6. Offline demo mode supports scout Finish line and multi-turn replies.
    k_demo = ask(hub, "start", backend="inhouse-demo", mode="scout", message="Check project")["id"]
    res_demo = finish(hub, k_demo)
    assert res_demo["thread"]["status"] == "completed"
    assert "turn 1" in res_demo["messages"][-1]["text"]
    assert "Finish line" in res_demo["messages"][-1]["text"]
    ask(hub, "send", thread=k_demo, message="One more check")
    res_demo2 = finish(hub, k_demo)
    assert res_demo2["thread"]["status"] == "completed"
    assert "turn 2" in res_demo2["messages"][-1]["text"]

    # 7. Exact documented agents.json snippet in integrations/README.md parses cleanly with argparse.
    readme_text = (
        Path(__file__).resolve().parent / "integrations" / "README.md"
    ).read_text(encoding="utf-8")
    snippet_start = readme_text.index('{\n  "inhouse":')
    snippet_end = readme_text.index("\n```", snippet_start)
    documented = json.loads(readme_text[snippet_start:snippet_end])
    doc_args = documented["inhouse"]["args"]
    assert "--read-only-flag=--read-only" in doc_args
    # Replace only the placeholder binary/script paths while keeping every documented flag verbatim.
    mapped_args: list[str] = []
    for arg in doc_args:
        if arg == "/absolute/path/to/meridian/integrations/inhouse_agent.py":
            mapped_args.append(str(wrapper))
        elif arg == "/opt/corp/bin/inhouse-code":
            mapped_args.extend([sys.executable, "--arg", str(fake_internal)])
        else:
            mapped_args.append(arg)
    doc_config = tmp_path / "doc-agents.json"
    doc_config.write_text(
        json.dumps(
            {
                "inhouse": {
                    **documented["inhouse"],
                    "executable": sys.executable,
                    "args": mapped_args,
                }
            }
        ),
        encoding="utf-8",
    )
    doc_hub = sessions.AgentHub(tmp_path, tmp_path / "doc-data", doc_config)
    (tmp_path / "doc-data").mkdir(parents=True, exist_ok=True)
    k_doc = ask(doc_hub, "start", backend="inhouse", mode="scout", message="SECRET_BRIEF")["id"]
    res_doc = finish(doc_hub, k_doc)
    assert res_doc["thread"]["status"] == "completed", res_doc
    assert "Read-only scout in a" in res_doc["messages"][-1]["text"]

    # Also verify the documented --offline-demo substitution keeps all flags valid.
    demo_args = [
        str(wrapper)
        if a == "/absolute/path/to/meridian/integrations/inhouse_agent.py"
        else "--offline-demo"
        if a == "--command"
        else a
        for a in doc_args
        if a != "/opt/corp/bin/inhouse-code"
    ]
    demo_config = tmp_path / "doc-demo-agents.json"
    demo_config.write_text(
        json.dumps(
            {
                "inhouse": {
                    **documented["inhouse"],
                    "executable": sys.executable,
                    "args": demo_args,
                }
            }
        ),
        encoding="utf-8",
    )
    demo_hub = sessions.AgentHub(tmp_path, tmp_path / "doc-demo-data", demo_config)
    (tmp_path / "doc-demo-data").mkdir(parents=True, exist_ok=True)
    k_doc_demo = ask(demo_hub, "start", backend="inhouse", mode="scout", message="Check")["id"]
    res_doc_demo = finish(demo_hub, k_doc_demo)
    assert res_doc_demo["thread"]["status"] == "completed", res_doc_demo
    assert "read-only" in res_doc_demo["messages"][-1]["text"]

    # 8. Plain-text wrapped CLI that supplies no session ID is never marked resumable.
    plain_cli = tmp_path / "plain_internal.py"
    plain_cli.write_text(
        """
import sys
assert "--session" not in sys.argv
print("Plain text report from internal CLI")
""",
        encoding="utf-8",
    )
    plain_config = tmp_path / "plain-agents.json"
    plain_config.write_text(
        json.dumps(
            {
                "inhouse-plain": {
                    "name": "In-house plain",
                    "executable": sys.executable,
                    "args": [
                        str(wrapper),
                        "--command",
                        sys.executable,
                        "--arg",
                        str(plain_cli),
                    ],
                    "protocol": "meridian-v1",
                }
            }
        ),
        encoding="utf-8",
    )
    plain_hub = sessions.AgentHub(tmp_path, tmp_path / "plain-data", plain_config)
    (tmp_path / "plain-data").mkdir(parents=True, exist_ok=True)
    k_plain = ask(plain_hub, "start", backend="inhouse-plain", mode="build", message="Go")["id"]
    res_plain = finish(plain_hub, k_plain)
    assert res_plain["thread"]["status"] == "completed", res_plain
    assert res_plain["thread"]["resumable"] is False
    assert res_plain["messages"][-1]["text"] == "Plain text report from internal CLI"
    with pytest.raises(ValueError, match="cannot resume"):
        ask(plain_hub, "send", thread=k_plain, message="Follow-up")
