from __future__ import annotations

import http.client
import json
import mimetypes
import threading
from pathlib import Path

import pytest

from desktop_inbox import desktop_claim
from server import MeridianRequestHandler, MeridianServer, main


class FakeInventory:
    def __init__(self) -> None:
        self.calls = 0

    def scan(self, root: Path) -> dict:
        self.calls += 1
        return {
            "projects": [
                {"id": "alpha", "name": "Alpha", "repo": "team/alpha"},
                {"id": "local", "name": "Local", "repo": ""},
            ],
            "tasks": [{"id": "local:alpha/one", "title": "One"}],
            "efforts": [{"id": "local:alpha/move", "project": "alpha"}],
        }


class FakeGitHub:
    def __init__(self) -> None:
        self.calls: list[list[dict]] = []
        self.fail = False

    def fetch(self, projects: list[dict]) -> dict:
        self.calls.append(projects)
        if self.fail:
            return {
                "tasks": [],
                "errors": {"alpha": "offline"},
                "fetched": [],
                "truncated": [],
            }
        return {
            "tasks": [
                {
                    "id": "gh-1",
                    "title": "Issue",
                    "project": "alpha",
                    "openPulls": [{"repo": "team/alpha", "number": 5}],
                }
            ],
            "efforts": [{"id": "gh-9", "project": "alpha"}],
            "errors": {},
            "fetched": ["alpha"],
            "truncated": [],
        }


@pytest.fixture
def running_server(tmp_path: Path):
    inventory = FakeInventory()
    github = FakeGitHub()
    static = tmp_path / "public"
    static.mkdir()
    (static / "index.html").write_text("hello", encoding="utf-8")
    server = MeridianServer(
        ("127.0.0.1", 0),
        MeridianRequestHandler,
        root=tmp_path / "Projects",
        data=tmp_path / ".private",
        static_root=static,
        scanner=inventory.scan,
        fetcher=github.fetch,
    )
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield server, inventory, github
    finally:
        server.shutdown()
        thread.join(timeout=2)
        server.server_close()


def request(server: MeridianServer, method: str, path: str, body=None, **headers):
    host, port = server.server_address
    connection = http.client.HTTPConnection(host, port, timeout=2)
    if body is not None:
        headers.setdefault("Content-Type", "application/json")
        body = json.dumps(body)
    connection.request(method, path, body=body, headers=headers)
    response = connection.getresponse()
    data = response.read()
    result = data.decode("utf-8")
    connection.close()
    try:
        result = json.loads(result)
    except json.JSONDecodeError:
        pass
    return response.status, result, response.headers


def test_inventory_is_cached_and_refresh_merges_github_tasks(running_server):
    server, inventory, github = running_server

    status, first, headers = request(server, "GET", "/api/inventory")
    assert status == 200
    assert inventory.calls == 1
    assert first["projects"][0]["id"] == "alpha"
    assert [task["id"] for task in first["tasks"]] == ["local:alpha/one"]
    assert [effort["id"] for effort in first["efforts"]] == ["local:alpha/move"]
    assert headers["Cache-Control"] == "no-store"

    status, refreshed, _ = request(
        server,
        "POST",
        "/api/refresh",
        {"ids": ["alpha"]},
        Origin=f"http://127.0.0.1:{server.server_address[1]}",
    )
    assert status == 200
    assert inventory.calls == 2
    assert [project["id"] for project in github.calls[0]] == ["alpha"]
    assert {task["id"] for task in refreshed["tasks"]} == {"local:alpha/one", "gh-1"}
    assert refreshed["tasks"][-1]["project"] == "alpha"
    assert [e["id"] for e in refreshed["efforts"]] == ["local:alpha/move", "gh-9"]
    assert refreshed["synced"]["alpha"].endswith("Z")
    assert (server.state.data / "github.json").exists()

    request(server, "GET", "/api/inventory")
    assert inventory.calls == 2


def test_failed_refresh_keeps_the_previous_github_cache(running_server):
    server, _, github = running_server
    request(server, "GET", "/api/inventory")
    request(
        server,
        "POST",
        "/api/refresh",
        {"ids": ["alpha"]},
        Origin=f"http://127.0.0.1:{server.server_address[1]}",
    )
    github.fail = True
    status, result, _ = request(
        server,
        "POST",
        "/api/refresh",
        {"ids": ["alpha"]},
        Origin=f"http://127.0.0.1:{server.server_address[1]}",
    )
    assert status == 200
    assert result["errors"] == {"alpha": "offline"}
    saved = next(task for task in result["tasks"] if task["id"] == "gh-1")
    assert saved["openPulls"] == [{"repo": "team/alpha", "number": 5}]


def test_empty_refresh_only_rescans_locally(running_server):
    server, inventory, github = running_server
    status, result, _ = request(
        server,
        "POST",
        "/api/refresh",
        {"ids": []},
        Origin=f"http://127.0.0.1:{server.server_address[1]}",
    )
    assert status == 200
    assert result["errors"] == {}
    assert inventory.calls == 1
    assert github.calls == []


def test_save_uses_versions_and_keeps_a_previous_backup(running_server):
    server, _, _ = running_server
    status, result, _ = request(server, "GET", "/api/save")
    assert (status, result) == (200, {"version": 0, "game": None})

    origin = f"http://127.0.0.1:{server.server_address[1]}"
    status, result, _ = request(
        server, "POST", "/api/save", {"version": 0, "game": {"score": 1}}, Origin=origin
    )
    assert (status, result) == (200, {"version": 1})
    status, result, _ = request(
        server, "POST", "/api/save", {"version": 0, "game": {"score": 9}}, Origin=origin
    )
    assert status == 409
    assert result["version"] == 1

    status, result, _ = request(
        server, "POST", "/api/save", {"version": 1, "game": {"score": 2}}, Origin=origin
    )
    assert (status, result) == (200, {"version": 2})
    backup = json.loads((server.state.data / "save.json.bak").read_text())
    assert backup == {"version": 1, "game": {"score": 1}}


def test_writes_require_a_local_host_and_same_origin(running_server):
    server, _, _ = running_server
    origin = f"http://127.0.0.1:{server.server_address[1]}"
    status, _, _ = request(
        server,
        "POST",
        "/api/save",
        {"version": 0, "game": {}},
        Origin="https://evil.example",
    )
    assert status == 403
    status, _, _ = request(
        server,
        "POST",
        "/api/save",
        {"version": 0, "game": {}},
        Host="evil.example",
        Origin=origin,
    )
    assert status == 403


def test_static_root_has_no_directory_listing_or_traversal(
    running_server, tmp_path: Path
):
    server, _, _ = running_server
    outside = tmp_path / "secret.txt"
    outside.write_text("secret", encoding="utf-8")
    (server.static_root / "subdir").mkdir()
    status, body, _ = request(server, "GET", "/")
    assert (status, body) == (200, "hello")
    status, _, _ = request(server, "GET", "/subdir/")
    assert status == 404
    status, _, _ = request(server, "GET", "/%2e%2e/secret.txt")
    assert status == 404
    for path in ("/C%3A/secret.txt", "/%5C%5Cserver%5Cshare", "/index.html%3Astream"):
        assert request(server, "GET", path)[0] == 404


def test_a_busy_port_cannot_start_a_second_game(running_server, tmp_path, capsys):
    server, _, _ = running_server
    with pytest.raises(SystemExit) as stopped:
        main(
            [
                "--port",
                str(server.server_port),
                "--root",
                str(tmp_path / "projects"),
                "--data",
                str(tmp_path / "separate"),
            ]
        )
    assert stopped.value.code == 1
    assert f"Port {server.server_port} is in use" in capsys.readouterr().err
    assert request(server, "GET", "/")[0] == 200


def test_static_web_types_ignore_local_file_associations(running_server, monkeypatch):
    server, _, _ = running_server
    monkeypatch.setattr(mimetypes, "guess_type", lambda name: ("text/plain", None))
    for name, mime in [
        ("index.html", "text/html"),
        ("app.mjs", "text/javascript"),
        ("style.css", "text/css"),
        ("art.webp", "image/webp"),
        ("apple-touch-icon.png", "image/png"),
        ("site.webmanifest", "application/manifest+json"),
    ]:
        (server.static_root / name).touch()
        status, _, headers = request(server, "GET", "/" + name)
        assert status == 200
        assert headers.get_content_type() == mime
        assert headers["X-Content-Type-Options"] == "nosniff"


def test_survey_reads_checkouts_by_project_and_checks_the_origin(running_server):
    server, _, _ = running_server
    seen = []

    def look(path):
        seen.append(path.name)
        return {"last": len(seen)}

    server.surveyor.look = look
    projects = [{"id": n, "path": n, "repo": ""} for n in ("alpha", "beta")]
    server.state._scanner = lambda root: {"projects": projects, "tasks": []}
    origin = f"http://127.0.0.1:{server.server_address[1]}"

    status, first, _ = request(server, "GET", "/api/survey")
    assert status == 200
    assert set(first["cities"]) == {"alpha", "beta"}
    request(server, "GET", "/api/survey")
    assert len(seen) == 2

    status, second, _ = request(
        server, "POST", "/api/survey", {"ids": ["beta", "missing"]}, Origin=origin
    )
    assert status == 200
    assert seen[2:] == ["beta"]
    assert second["cities"]["beta"]["last"] == 3

    status, _, _ = request(
        server, "POST", "/api/survey", {"ids": "beta"}, Origin=origin
    )
    assert status == 400
    status, _, _ = request(
        server, "POST", "/api/survey", {"ids": []}, Origin="http://evil.example"
    )
    assert status == 403
    assert len(seen) == 3


def test_comparison_requires_an_explicit_same_origin_request(running_server, monkeypatch):
    server, inventory, _ = running_server
    origin = f"http://127.0.0.1:{server.server_address[1]}"
    header = {"X-Meridian-Sessions": "1"}
    requests = []
    monkeypatch.setattr("server.themes.available", lambda: True)
    monkeypatch.setattr("server.themes.compare", lambda body: requests.append(body) or {"themes": []})
    path = "/api/themes"
    assert request(server, "GET", path)[:2] == (200, {"opus": True})
    for headers in (header, {"Origin": origin}, {"Origin": "https://example.org", **header}):
        assert request(server, "POST", path, {}, **headers)[0] == 403
    assert not requests
    body = {"agent": "practice", "tasks": []}
    assert request(server, "POST", path, body, Origin=origin, **header)[:2] == (200, {"themes": []})
    assert requests == [body]
    assert inventory.calls == 0


def test_sessions_http_requires_post_same_origin_and_opt_in_header(running_server):
    calls = []
    server, _, _ = running_server
    assert not list(server.state.data.iterdir())
    server.sessions.request = lambda body, projects: calls.append(body) or {"ok": True}
    origin = f"http://127.0.0.1:{server.server_address[1]}"
    assert request(server, "GET", "/api/sessions")[0] == 404
    for headers in (
        {"X-Meridian-Sessions": "1"},
        {"Origin": origin},
        {"Origin": "http://evil.example", "X-Meridian-Sessions": "1"},
    ):
        assert (
            request(server, "POST", "/api/sessions", {"action": "status"}, **headers)[0]
            == 403
        )
    assert calls == []
    status, result, _ = request(
        server,
        "POST",
        "/api/sessions",
        {"action": "status"},
        Origin=origin,
        **{"X-Meridian-Sessions": "1"},
    )
    assert (status, result) == (200, {"ok": True})
    assert calls == [{"action": "status"}]
    assert not list(server.state.data.iterdir())


def test_a_task_with_a_session_is_not_sent_again_from_an_older_window(running_server):
    server, _, _ = running_server
    calls = []
    server.sessions.request = lambda body, projects: calls.append(body) or {"id": "two"}

    def post(action, **fields):
        return request(
            server,
            "POST",
            "/api/sessions",
            {"action": action, "project": "alpha", **fields},
            Origin=f"http://127.0.0.1:{server.server_address[1]}",
            **{"X-Meridian-Sessions": "1"},
        )[:2]

    # A save from before sessions were followed has no envoys at all.
    server.state.save(0, {"gold": 25})
    assert post("start", task="one")[0] == 200
    server.state.save(1, {"gold": 25, "envoys": {"one": {"thread": "scout"}}})
    for action in ("start", "dispatch"):
        status, result = post(action, task="one")
        assert status == 400
        assert "already has a session" in result["error"]
        assert post(action, task="one", replaces="another")[0] == 400
    assert len(calls) == 1
    # Its own scout can be followed, and other work is untouched.
    assert post("start", task="one", replaces="scout")[0] == 200
    assert post("start", task="two")[0] == 200
    assert post("start")[0] == 200
    assert post("check", task="one")[0] == 200


def test_desktop_claim_is_scoped_and_only_returns_a_report(running_server):
    server, _, _ = running_server
    root = server.state.root
    for key in ("alpha", "local"):
        (root / key / ".git").mkdir(parents=True)
    for p in server.state.inventory_response()["projects"]:
        p["path"] = p["id"]
    task = {"source": "manual", "project": "alpha", "title": "A question"}
    game = {
        "copies": {
            "one": task,
            "other": task,
            "merging": {**task, "awaiting": "feature"},
        },
        "changes": {"other": {"status": "blocked"}},
        "gold": 92,
    }
    server.state.save(0, game)

    def post(action, **fields):
        code, result, _ = request(
            server,
            "POST",
            "/api/sessions",
            {"backend": "desktop", "action": action, "project": "alpha", **fields},
            Origin=f"http://127.0.0.1:{server.server_address[1]}",
            **{"X-Meridian-Sessions": "1"},
        )
        return code, result

    claim = {"version": 1, "task": "one", "mode": "scout"}
    for bad in (
        {"version": 0},
        {"project": "local"},
        {"task": "absent"},
        {"task": "other"},
        {"task": "merging"},
    ):
        assert post("claim", **{**claim, **bad})[0] == 400
    code, result = post("claim", **claim)
    assert code == 200
    thread = result["id"]
    assert post("claim", **claim)[0] == 400
    assert post("started")[1]["starts"][0]["thread"] == thread
    assert post("pending")[1] == {"tasks": ["one"]}
    assert post("report", project="local", thread=thread, message="wrong")[0] == 400
    assert post("send", thread=thread, message="reply")[0] == 400
    assert post("show", thread=thread)[1]["thread"]["status"] == "running"
    assert post("report", thread=thread, message="result")[0] == 200
    assert post("report", thread=thread, message="overwrite")[0] == 400
    assert post("show", thread=thread)[1]["messages"] == [
        {"role": "assistant", "text": "result"}
    ]
    items = [{"thread": thread, "project": "alpha"}]
    assert post("states", threads=items)[1]["threads"][thread]["status"] == "completed"
    assert server.state.load_save() == {"game": game, "version": 1}


def test_desktop_claim_resolves_prerequisites_and_clearance_like_the_board():
    body = {"task": "next", "project": "alpha", "version": 1}
    task = {
        "id": "next",
        "source": "local",
        "project": "alpha",
        "status": "blocked",
        "title": "Second",
        "blockedBy": ["first"],
    }
    inventory = {"tasks": [task, {"id": "first", "status": "todo"}]}
    changes = {"first": {"status": "done"}}
    save = {"version": 1, "game": {"changes": changes}}
    assert desktop_claim(body, inventory, save)["title"] == "Second"
    changes["next"] = {"status": "blocked"}
    with pytest.raises(ValueError):
        desktop_claim(body, inventory, save)
    task["status"] = "todo"
    changes.clear()
    with pytest.raises(ValueError):
        desktop_claim(body, inventory, save)
    task.update(blockedBy=[], requires="Review", sourceBlocked=True)
    with pytest.raises(ValueError):
        desktop_claim(body, inventory, save)
    changes["next"] = {"clearance": "Review · Source marked blocked"}
    assert desktop_claim(body, inventory, save)["title"] == "Second"
    changes["next"]["dependency"] = "first"
    with pytest.raises(ValueError):
        desktop_claim(body, inventory, save)

    # Saved tickets closed upstream count unless the player reopened them.
    inventory["tasks"].pop()
    inventory["closed"] = [{"id": "first"}]
    save["game"]["copies"] = {"first": {"source": "github", "status": "todo"}}
    assert desktop_claim(body, inventory, save)["title"] == "Second"
    changes["first"] = {"status": "todo"}
    with pytest.raises(ValueError):
        desktop_claim(body, inventory, save)


def test_project_status_distinguishes_unavailable_from_empty(tmp_path):
    from server import MeridianState

    root = tmp_path / "projects"
    state = MeridianState(root=root, data=tmp_path / "data")
    missing = state.inventory_response()
    assert missing["scanUnavailable"] and missing["scannedAt"] is None
    root.mkdir()
    empty = state.refresh([])
    assert not empty["scanUnavailable"] and not empty["projects"]
    assert empty["scannedAt"]
    root.rmdir()
    failed = state.refresh([])
    assert failed["scanUnavailable"]
    assert failed["scannedAt"] == empty["scannedAt"]
