"""Usage belongs to a temporary folder, even when the host has it turned on."""

import json
import os
import stat
from concurrent.futures import ThreadPoolExecutor

import pytest

from test_server import request, running_server
from usage import Usage, configured


OPEN = {"event": "open", "at": "2027-01-01T04:59:59.999Z"}
TAP = {
    "event": "tap", "at": "2027-01-01T05:00:00.000Z", "visit": "abcd0123",
    "device": "phone", "page": "/city/:id", "what": "task:focus", "ms": 1250,
}


def test_usage_off_without_explicit_server_setting(running_server, tmp_path, monkeypatch):
    server, _, _ = running_server
    folder = tmp_path / "usage"
    monkeypatch.setenv("STUDIO_USAGE_DIR", str(folder))
    assert not configured(None, server.static_root)
    assert not configured(server.static_root / "usage", server.static_root)
    assert not configured("", server.static_root)
    origin = f"http://127.0.0.1:{server.server_port}"
    assert request(server, "POST", "/api/usage", {"events": [OPEN]}, Origin=origin)[0] == 404
    assert not folder.exists()


@pytest.fixture
def log(tmp_path):
    if os.name != "posix":
        pytest.skip("The optional log needs private POSIX files")
    return Usage(tmp_path / "usage")


def test_month_of_event_in_detroit_and_owner_only_files(log):
    summer = {**TAP, "at": "2027-07-01T04:00:00.000Z"}
    assert log.record({"events": [OPEN, TAP, summer]})
    assert stat.S_IMODE(log.folder.stat().st_mode) == 0o700
    for month, expected in [("2026-12", OPEN), ("2027-01", TAP), ("2027-07", summer)]:
        file = log.folder / f"meridian-{month}.jsonl"
        assert stat.S_IMODE(file.stat().st_mode) == 0o600
        assert file.read_bytes().endswith(b"\n")
        assert json.loads(file.read_bytes()) == {"app": "meridian", **expected}


def test_concurrent_batches_append_whole_lines(log):
    def write(n):
        return log.record({"events": [dict(TAP, ms=n)] * 3})

    with ThreadPoolExecutor(max_workers=6) as workers:
        assert all(workers.map(write, range(30)))
    lines = (log.folder / "meridian-2027-01.jsonl").read_text().splitlines()
    assert sorted(json.loads(line)["ms"] for line in lines) == sorted(list(range(30)) * 3)


def test_refuse_the_entire_batch_even_for_plausible_private_slugs(log):
    for bad in [
        {}, None, {**TAP, "event": "other"}, {**OPEN, "what": "task:focus"},
        {**TAP, "what": "task:private-project"}, {**TAP, "what": "save"},
        {**TAP, "page": "/city/private-project"}, {**TAP, "app": "other"},
        {**TAP, "query": "private"}, {**TAP, "page": ["private"]}, {**TAP, "what": None},
        {**TAP, "visit": "1234567g"}, {**TAP, "device": "other"},
        {**TAP, "ms": -1}, {**TAP, "ms": True}, {**TAP, "ms": 3.5},
        {**OPEN, "at": "2027-02-29T00:00:00.000Z"}, {**OPEN, "at": "2027-01-01T00:00:00Z"},
    ]:
        assert not log.record({"events": [OPEN, bad]})
    for body in [{"events": []}, {"events": [OPEN] * 51}, {"events": [OPEN], "url": "private"}]:
        assert not log.record(body)
    assert not log.folder.exists()


def test_usage_request_checks_origin_and_never_affects_a_save(running_server, log):
    server, _, _ = running_server
    server.usage = log
    origin = f"http://127.0.0.1:{server.server_port}"
    body = {"events": [OPEN, TAP]}
    post = (server, "POST", "/api/usage")
    assert request(*post, body)[0] == 403
    assert request(*post, body, Origin="https://other.example")[0] == 403
    assert request(*post, body, Origin=origin, **{"Content-Type": "text/plain"})[0] == 415
    assert request(*post, {"events": [OPEN, {}]}, Origin=origin)[0] == 400
    assert not log.folder.exists()
    log.folder.write_text("occupied")
    assert request(*post, body, Origin=origin)[:2] == (204, "")
    assert log.folder.read_text() == "occupied"
    assert request(server, "POST", "/api/save", {"version": 0, "game": {"turn": 2}}, Origin=origin)[0] == 200
    assert request(server, "GET", "/api/save")[1]["game"] == {"turn": 2}


def test_never_publish_or_follow_an_existing_usage_file(log, tmp_path):
    log.folder.mkdir(mode=0o700)
    target = tmp_path / "keep"
    target.write_text("unchanged")
    (log.folder / "meridian-2027-01.jsonl").symlink_to(target)
    assert log.record({"events": [TAP]})
    assert target.read_text() == "unchanged"
    log.folder.chmod(0o755)
    assert log.record({"events": [OPEN]})
    assert not (log.folder / "meridian-2026-12.jsonl").exists()
