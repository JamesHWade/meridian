"""Exercise setup through real HTTP, without accessing the player's vaults."""

import json
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

import connections
import server
from test_server import request
from test_tailnet import ORIGIN, served


@pytest.fixture
def host(tmp_path, monkeypatch):
    root = tmp_path / "projects"
    root.mkdir()
    monkeypatch.setattr(
        connections, "_obsidian_file", lambda: tmp_path / "obsidian.json"
    )
    app = server.MeridianServer(
        ("127.0.0.1", 0),
        server.MeridianRequestHandler,
        root=root,
        data=tmp_path / "save",
    )
    worker = threading.Thread(target=app.serve_forever, kwargs={"poll_interval": 0.01})
    worker.start()
    try:
        yield app
    finally:
        app.shutdown()
        worker.join(timeout=2)
        app.server_close()


def change(host, source, action="list", **fields):
    return request(
        host,
        "POST",
        "/api/connections",
        {"action": action, "source": source, **fields},
        Origin=f"http://127.0.0.1:{host.server_port}",
        **{"X-Meridian-Connections": "1"},
    )[:2]


def test_watchport_refreshes_warm_inventory_and_preserves_custom_settings(host):
    path = host.state.data / "portfolio.json"
    settings = {
        "groups": ["Work"],
        "notes": {"extra": "α"},
        "outreach": {"other": True},
        "watchports": [{"repo": "up/stream", "usedBy": ["library"]}],
    }
    path.write_text(json.dumps(settings))
    assert len(host.state.inventory_response()["portfolio"]["watchports"]) == 1
    status, result = change(
        host,
        "watchport",
        "add",
        repo=" https://github.com/Team/Repo.git/ ",
        notes={},
        groups=[],
        usedBy=["library"],
    )
    assert status == 200 and result == {"saved": True}
    assert change(host, "watchport", "add", repo="TEAM/repo")[0] == 400
    ports = request(host, "GET", "/api/inventory")[1]["portfolio"]["watchports"]
    assert ports == [*settings["watchports"], {"repo": "team/repo"}]
    first, second = change(host, "watchport")[1]["connected"]
    assert first["custom"] and not second["custom"]
    assert change(host, "watchport", "remove", key=second["key"])[0] == 200
    assert change(host, "watchport", "remove", key=second["key"])[0] == 400
    assert json.loads(path.read_text()) == settings
    assert (
        host.state.inventory_response()["portfolio"]["watchports"]
        == settings["watchports"]
    )


@pytest.mark.parametrize(
    "repo",
    [
        "",
        "x",
        "org/r/pulls",
        "https://evil.example/a/b",
        "a/..",
        "../foo",
        "a/b?token=SECRET",
        "a/%20",
        ["a/b"],
        "-x/r",
    ],
)
def test_invalid_repos_never_create_a_portfolio(host, repo):
    assert change(host, "watchport", "add", repo=repo)[0] == 400
    assert not (host.state.data / "portfolio.json").exists()


def test_independent_writers_and_stale_removal(host):
    with ThreadPoolExecutor(2) as pool:
        results = pool.map(
            lambda repo: change(host, "watchport", "add", repo=repo), ["a/b", "c/d"]
        )
        assert all(status == 200 for status, _ in results)
    path = host.state.data / "portfolio.json"
    saved = json.loads(path.read_text())
    assert len(saved["watchports"]) == 2
    key = change(host, "watchport")[1]["connected"][0]["key"]
    saved["watchports"][0]["name"] = "Revised"
    path.write_text(json.dumps(saved))
    assert change(host, "watchport", "remove", key=key)[0] == 400
    assert json.loads(path.read_text()) == saved


@pytest.mark.parametrize(
    "broken",
    [
        "{",
        "[]",
        '{"watchports":{}}',
        '{"watchports":[{}]}',
        '{"a":1,"a":2}',
        '{"x":NaN}',
    ],
)
def test_unsafe_portfolio_is_left_intact(host, broken):
    path = host.state.data / "portfolio.json"
    path.write_text(broken)
    assert change(host, "watchport", "add", repo="ok/repo")[0] == 400
    assert path.read_text() == broken


def test_vault_connection_scans_read_only_and_preserves_other_notes(
    host, tmp_path, monkeypatch
):
    vault = tmp_path / "My Vault"
    vault.mkdir()
    note = vault / "entry.md"
    note.write_text("Some private prose.\n- [ ] Learn to sail\n")
    before = note.read_bytes()
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("USERPROFILE", str(tmp_path))
    path = host.state.data / "portfolio.json"
    prior = {"id": "first", "path": str(tmp_path / "missing"), "ignore": ["Archive"]}
    stored = {"notes": {"vaults": [prior], "other": True}, "names": {"alpha": "Alpha"}}
    path.write_text(json.dumps(stored))
    assert change(host, "vault", "add", path="~/My Vault")[0] == 200
    assert change(host, "vault", "add", path=str(vault))[0] == 400
    listed = change(host, "vault")[1]
    assert listed["local"] and listed["connected"][1]["name"] == "My Vault"
    assert str(tmp_path) not in json.dumps(listed)
    feed = request(host, "POST", "/api/correspondents", {})[1]
    assert feed["tasks"][0]["title"] == "Learn to sail"
    assert str(vault) not in json.dumps(feed)
    assert "private prose" not in json.dumps(feed)
    assert str(vault) not in json.dumps(host.state.inventory_response())
    key = listed["connected"][1]["key"]
    assert change(host, "vault", "remove", key=key)[0] == 200
    assert request(host, "POST", "/api/correspondents", {})[1]["tasks"] == []
    assert json.loads(path.read_text()) == stored
    assert note.read_bytes() == before and list(vault.iterdir()) == [note]
    for name in ["save.json", "activity.json"]:
        assert not (host.state.data / name).exists()


def test_vault_names_stay_private_when_moving_between_operating_systems(host):
    source = {
        "notes": {
            "vaults": [
                {"id": "a", "path": r"C:\Users\SECRET\Books"},
                {"id": "b", "path": "/Users/SECRET/Study"},
            ]
        }
    }
    (host.state.data / "portfolio.json").write_text(json.dumps(source))
    status, panel = change(host, "vault")
    assert status == 200 and "SECRET" not in json.dumps(panel)
    assert [item["name"] for item in panel["connected"]] == ["Books", "Study"]


def test_reject_unsafe_folders_with_private_errors(host, tmp_path):
    for folder in [
        None,
        "relative",
        "",
        str(tmp_path / "secret"),
        str(host.state.data),
        str(tmp_path),
        str(Path.home()),
        str(tmp_path.anchor),
        "bad\0path",
        __file__,
    ]:
        status, result = change(host, "vault", "add", path=folder)
        assert status == 400
        assert str(tmp_path) not in result["error"] and "secret" not in result["error"]
    assert not (host.state.data / "portfolio.json").exists()


def test_proxied_setup_can_select_registered_vault_but_not_supply_a_path(
    host, tmp_path
):
    vault = tmp_path / "Books"
    vault.mkdir()
    registry = tmp_path / "obsidian.json"
    registry.write_text(json.dumps({"vaults": {"a": {"path": str(vault)}}}))
    host.gate = type("Gate", (), {"admits": lambda self, name, login: True})()

    def remote(action, **fields):
        return request(
            host,
            "POST",
            "/api/connections",
            {"source": "vault", "action": action, **fields},
            **served(Origin=ORIGIN, **{"X-Meridian-Connections": "1"}),
        )[:2]

    status, panel = remote("list")
    assert status == 200 and not panel["local"]
    assert panel["choices"][0]["name"] == "Books"
    assert str(tmp_path) not in json.dumps(panel)
    assert remote("add", path=str(vault))[0] == 400
    assert remote("add", choice=str(vault))[0] == 400
    assert remote("add", choice=panel["choices"][0]["key"])[0] == 200
    assert remote("list")[1]["choices"] == []
    assert remote("list")[1]["connected"][0]["name"] == "Books"


def test_requests_need_same_origin_and_header_and_never_expose_write_errors(
    host, monkeypatch
):
    origin = f"http://127.0.0.1:{host.server_port}"
    header = {"X-Meridian-Connections": "1"}
    for headers in [
        {"Origin": origin},
        header,
        {**header, "Origin": "https://example.com"},
    ]:
        assert (
            request(
                host,
                "POST",
                "/api/connections",
                {"action": "list", "source": "vault"},
                **headers,
            )[0]
            == 403
        )

    def fail(*args):
        raise PermissionError("SECRET")

    monkeypatch.setattr(server.os, "replace", fail)
    status, result = change(host, "watchport", "add", repo="my/repo")
    assert status == 500 and "SECRET" not in result["error"]
    assert not list(host.state.data.iterdir())
