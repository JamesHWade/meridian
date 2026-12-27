from __future__ import annotations

import http.client
import json
import os
import socket
import subprocess
import threading
from pathlib import Path

import pytest

import tailnet
from server import MeridianRequestHandler, MeridianServer
from test_server import request

HOST = "mac.tail1234.ts.net"
ORIGIN = f"https://{HOST}:7842"
OWNER = "owner@example.com"


def status(**changes):
    value = {
        "BackendState": "Running",
        "Self": {"DNSName": f"{HOST}.", "UserID": 7},
        "User": {
            "7": {"LoginName": OWNER},
            "8": {"LoginName": "friend@example.com"},
        },
    }
    return {**value, **changes}


def served(host=f"{HOST}:7842", login=OWNER, **headers):
    """Headers as Tailscale Serve sends them on."""
    sent = {
        "Host": host,
        "X-Forwarded-Host": host,
        "X-Forwarded-Proto": "https",
        "X-Forwarded-For": "100.64.0.2",
        **headers,
    }
    return sent if login is None else {**sent, "Tailscale-User-Login": login}


@pytest.fixture
def start(tmp_path: Path):
    running = []

    def run(gate=None):
        static = tmp_path / "public"
        static.mkdir()
        (static / "index.html").write_text("hello", encoding="utf-8")
        server = MeridianServer(
            ("127.0.0.1", 0),
            MeridianRequestHandler,
            root=tmp_path / "Projects",
            data=tmp_path / ".private",
            static_root=static,
            scanner=lambda root: {"projects": [], "tasks": []},
            fetcher=lambda projects: {},
            gate=gate,
        )
        thread = threading.Thread(
            target=server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True
        )
        thread.start()
        running.append((server, thread))
        return server

    yield run
    for server, thread in running:
        server.shutdown()
        thread.join(timeout=2)
        server.server_close()


@pytest.fixture
def server(start):
    return start(tailnet.Gate(lambda: tailnet.identity(status())))


def save(server, **headers):
    return request(
        server, "POST", "/api/save", {"version": 0, "game": {"a": 1}}, **headers
    )[0]


def test_the_owner_can_read_and_save_through_serve(server):
    assert request(server, "GET", "/", **served())[:2] == (200, "hello")
    assert request(server, "GET", "/api/save", **served())[0] == 200
    assert save(server, **served(Origin=ORIGIN)) == 200


@pytest.mark.parametrize(
    "headers",
    [
        served(login="friend@example.com"),
        served(login=None),  # Funnel and tagged devices carry no account.
        served(login=""),
        served(host="other.tail1234.ts.net:7842"),
        served(host="127.0.0.1"),
        served(host="localhost", login="friend@example.com"),
        {"Host": "127.0.0.1", "X-Forwarded-For": "100.64.0.2"},
        {"Host": "127.0.0.1", "Tailscale-Funnel-Request": "?1"},
    ],
)
def test_everyone_else_is_refused_even_with_a_local_host(server, headers):
    for path in ("/", "/api/save", "/api/inventory"):
        assert request(server, "GET", path, **headers)[0] == 403
        assert request(server, "HEAD", path, **headers)[0] == 403
    for origin in (ORIGIN, f"http://127.0.0.1:{server.server_address[1]}"):
        assert save(server, **{**headers, "Origin": origin}) == 403
    assert not (server.state.data / "save.json").exists()


@pytest.mark.parametrize(
    "origin",
    [None, "https://evil.example", f"http://{HOST}:7842", f"https://{HOST}", "null"],
)
def test_the_owners_browser_can_only_write_from_meridian(server, origin):
    extra = {"Origin": origin} if origin else {}
    assert save(server, **served(**extra)) == 403
    assert not (server.state.data / "save.json").exists()


def test_the_default_https_port_matches_its_origin(server):
    assert save(server, **served(host=HOST, Origin=f"https://{HOST}")) == 200


def test_serve_is_refused_unless_the_server_was_started_for_it(start):
    server = start()
    assert request(server, "GET", "/", **served())[0] == 403
    assert request(server, "GET", "/api/save", **served())[0] == 403
    assert request(server, "GET", "/api/save")[0] == 200


@pytest.mark.parametrize("framing", ["length", "chunked", "two lengths", "too long"])
@pytest.mark.parametrize("method", ["POST", "GET", "OPTIONS"])
@pytest.mark.parametrize("visitor", ["web page", "friend"])
def test_an_unread_body_never_becomes_the_next_request(
    server, visitor, method, framing
):
    local = f"127.0.0.1:{server.server_address[1]}"
    body = json.dumps({"version": 0, "game": {"planted": True}})
    hidden = (
        f"POST /api/save HTTP/1.1\r\nHost: {local}\r\nOrigin: http://{local}\r\n"
        "Content-Type: application/json\r\n"
        f"Content-Length: {len(body)}\r\n\r\n{body}"
    )
    size = {
        "length": f"Content-Length: {len(hidden)}",
        "chunked": "Transfer-Encoding: chunked",
        "two lengths": f"Content-Length: 0\r\nContent-Length: {len(hidden)}",
        "too long": "Content-Length: " + "9" * 5000,
    }[framing]
    sender = (
        {"Host": local, "Origin": "https://evil.example"}
        if visitor == "web page"
        else served(login="friend@example.com", Origin=ORIGIN)
    )
    lines = "".join(f"{name}: {value}\r\n" for name, value in sender.items())
    answer = b""
    with socket.create_connection(server.server_address, timeout=2) as connection:
        connection.sendall(
            f"{method} /api/save HTTP/1.1\r\n{lines}{size}\r\n\r\n{hidden}".encode()
        )
        try:
            connection.shutdown(socket.SHUT_WR)
            while chunk := connection.recv(65536):
                answer += chunk
        except OSError as error:  # The server may hang up on a body it won't read.
            assert not isinstance(error, TimeoutError)
    assert answer.count(b"HTTP/1.1 ") <= 1
    assert not (server.state.data / "save.json").exists()


def test_a_refused_page_gets_its_answer_and_the_connection_stays_usable(server):
    connection = http.client.HTTPConnection(*server.server_address, timeout=2)
    for _ in range(3):
        connection.request("POST", "/api/save", "x" * 200_000, {"Origin": "http://a.b"})
        response = connection.getresponse()
        assert (response.status, b"origin" in response.read()) == (403, True)
        assert not response.will_close
    connection.request("GET", "/api/save")
    assert connection.getresponse().status == 200
    connection.close()


def test_identity_needs_a_running_tailscale_signed_in_by_a_person():
    assert tailnet.identity(status()) == (HOST, OWNER)
    tagged = {"7": {"LoginName": "tagged-devices"}}
    for wrong in (
        None,
        status(BackendState="Stopped"),
        status(User={}),
        status(User=None),
        status(User=tagged),
        status(Self=None),
        status(Self={"DNSName": "", "UserID": 7}),
    ):
        assert tailnet.identity(wrong) is None


def test_the_gate_asks_tailscale_rarely_and_forgets_an_old_account():
    now, answers, asked = [0.0], [tailnet.Identity(HOST, OWNER)], []

    def look():
        asked.append(now[0])
        return answers[0]

    gate = tailnet.Gate(look, clock=lambda: now[0])
    assert not gate.admits("evil.example", OWNER)
    assert not gate.admits(HOST, "")
    assert asked == []
    assert all(gate.admits(HOST, OWNER.upper()) for _ in range(5))
    assert asked == [0.0]

    answers[0] = None
    now[0] = tailnet.KEEP_SECONDS + 1
    assert not any(gate.admits(HOST, OWNER) for _ in range(5))
    assert len(asked) == 2
    answers[0] = tailnet.Identity(HOST, OWNER)
    now[0] += tailnet.RETRY_SECONDS + 1
    assert gate.admits(HOST, OWNER)


@pytest.fixture
def tool(tmp_path, monkeypatch):
    """A stand-in for the tailscale command that records what it was asked."""
    path, log = tmp_path / "tailscale", tmp_path / "asked"
    (tmp_path / "status").write_text(json.dumps(status()), encoding="utf-8")
    if os.name == "nt":
        path = path.with_suffix(".cmd")
        script = (
            "@echo off\n"
            f'>>"{log}" echo %TAILSCALE_BE_CLI% %*\n'
            f'if "%1"=="status" type "{tmp_path / "status"}"\n'
            f'if "%1"=="serve" if exist "{tmp_path / "fail"}" exit /b 1\n'
            "exit /b 0\n"
        )
    else:
        script = (
            "#!/bin/sh\n"
            f'echo "$TAILSCALE_BE_CLI $*" >> "{log}"\n'
            f'if [ "$1" = status ]; then cat "{tmp_path}/status"; exit; fi\n'
            f'[ ! -e "{tmp_path}/fail" ]\n'
        )
    path.write_text(script, encoding="utf-8")
    path.chmod(0o755)
    monkeypatch.setattr(tailnet, "command", lambda: str(path))
    return tmp_path


def test_sharing_serves_only_the_loopback_port_and_prints_the_address(tool, capfd):
    assert tailnet.share(7842) == 0
    assert (tool / "asked").read_text().splitlines() == [
        "1 status --json",
        "1 serve --bg --https=7842 http://127.0.0.1:7842",
    ]
    said = capfd.readouterr().out
    assert f"{ORIGIN}/" in said and OWNER in said


def test_sharing_explains_what_went_wrong_and_is_silent_without_tailscale(
    tool, capfd, monkeypatch
):
    (tool / "status").write_text(json.dumps(status(BackendState="NeedsLogin")))
    assert tailnet.share(7842) == 1
    assert "serve" not in (tool / "asked").read_text()
    assert "Connect Tailscale" in capfd.readouterr().out

    (tool / "status").write_text(json.dumps(status()))
    (tool / "fail").touch()
    assert tailnet.share(7842) == 1
    assert (tool / "asked").read_text().splitlines()[-1].startswith("1 serve ")
    assert "could not share" in capfd.readouterr().out

    monkeypatch.setattr(tailnet, "command", lambda: None)
    assert tailnet.share(7842) == 0
    assert capfd.readouterr() == ("", "")


def test_a_broken_or_slow_command_lets_nobody_in(monkeypatch):
    monkeypatch.setattr(tailnet, "command", lambda: "/nonexistent/tailscale")
    assert tailnet.look() is None

    def slow(*args, **kwargs):
        raise subprocess.TimeoutExpired("tailscale", 5)

    monkeypatch.setattr(subprocess, "run", slow)
    assert tailnet.look() is None
