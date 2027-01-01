"""Start the foreground launcher with an isolated portfolio and no network jobs."""

from __future__ import annotations

import http.client
import json
import os
import re
import subprocess
import sys
from pathlib import Path


def test_foreground_launcher(tmp_path: Path):
    root, data = tmp_path / "My Projects", tmp_path / "Saved Game"
    (root / "harbor" / ".git").mkdir(parents=True)
    launcher = "Play Meridian.cmd" if os.name == "nt" else "Play Meridian.sh"
    command = [
        str(Path(__file__).with_name(launcher).resolve()),
        "--port",
        "0",
        "--root",
        str(root),
        "--data",
        str(data),
        "--no-open",
        "--no-watch",
    ]
    if os.name == "nt":
        command = ["cmd.exe", "/d", "/c", "call", *command]
    env = {
        **os.environ,
        "PATH": str(Path(sys.executable).parent) + os.pathsep + os.environ["PATH"],
        "T3CODE_HOME": str(tmp_path / "T3"),
        "STUDIO_USAGE_DIR": str(tmp_path / "usage"),
    }
    with subprocess.Popen(
        command,
        cwd=tmp_path,
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        encoding="utf-8",
    ) as process:
        try:
            line = process.stdout.readline()
            match = re.search(r"http://127\.0\.0\.1:(\d+)/", line)
            assert match, line
            conn = http.client.HTTPConnection("127.0.0.1", int(match[1]), timeout=5)
            try:
                conn.request("GET", "/")
                html = conn.getresponse().read()
                assert b"<title>Meridian" in html
                assert (b"data-usage" in html) == (os.name == "posix")
                if os.name == "posix":
                    event = {"event": "open", "at": "2027-01-01T05:00:00.000Z"}
                    conn.request(
                        "POST", "/api/usage", json.dumps({"events": [event]}),
                        {"Content-Type": "application/json", "Origin": match[0].rstrip("/")},
                    )
                    response = conn.getresponse()
                    assert response.status == 204 and response.read() == b""
                    log = tmp_path / "usage" / "meridian-2027-01.jsonl"
                    assert json.loads(log.read_text()) == {"app": "meridian", **event}
                conn.request("GET", "/app.mjs")
                module = conn.getresponse()
                assert module.getheader("Content-Type").startswith("text/javascript")
                assert module.read()
                conn.request("GET", "/api/activity")
                assert json.load(conn.getresponse())["enabled"] is False
                conn.request("GET", "/api/inventory")
                inventory = json.load(conn.getresponse())
                assert [p["id"] for p in inventory["projects"]] == ["harbor"]
                payload = {"version": 0, "game": {"city": "Café"}}
                conn.request(
                    "POST",
                    "/api/save",
                    json.dumps(payload),
                    {"Content-Type": "application/json"},
                )
                assert json.load(conn.getresponse()) == {"version": 1}
                assert (
                    json.loads((data / "save.json").read_bytes())["game"]
                    == payload["game"]
                )
            finally:
                conn.close()
        finally:
            if process.poll() is None:
                if os.name == "nt":
                    # The batch file owns a separate Python child.
                    subprocess.run(
                        ["taskkill", "/T", "/F", "/PID", str(process.pid)], check=True
                    )
                else:
                    process.terminate()
