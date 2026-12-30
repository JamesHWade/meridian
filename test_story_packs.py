"""Tests for private story packs (#99) and server endpoints."""

from __future__ import annotations

import json
import shutil
import threading
import urllib.error
import urllib.request
from pathlib import Path

import server
import story_packs

SAMPLE_PACK = Path(__file__).resolve().parent / "docs" / "story-packs" / "sample-pack"
STATIC_ROOT = Path(__file__).resolve().parent / "public"


def _start_server(tmp_path: Path):
    srv = server.MeridianServer(
        ("127.0.0.1", 0),
        server.MeridianRequestHandler,
        root=tmp_path / "projects",
        data=tmp_path / "private",
        static_root=STATIC_ROOT,
        scanner=lambda _root: {"projects": [], "tasks": []},
    )
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    host, port = srv.server_address
    return srv, f"http://{host}:{port}"


def test_sample_story_pack_loads_cleanly_and_serves_art(tmp_path: Path):
    dest = tmp_path / "private" / "story-packs" / "harbor-crafts"
    shutil.copytree(SAMPLE_PACK, dest)

    loaded = story_packs.load_story_packs(tmp_path / "private", static_root=STATIC_ROOT)
    assert loaded["problems"] == []
    assert len(loaded["packs"]) == 1
    pack = loaded["packs"][0]
    assert pack["id"] == "harbor-crafts"
    assert [b["id"] for b in pack["breakthroughs"]] == ["indigo-vats", "tidal-mills"]

    asset = story_packs.read_pack_asset(
        tmp_path / "private",
        "harbor-crafts",
        "art/indigo-vats.webp",
        static_root=STATIC_ROOT,
    )
    assert asset is not None
    data, ctype = asset
    assert ctype == "image/webp"
    assert data[:4] == b"RIFF" and data[8:12] == b"WEBP"


def test_broken_and_unsafe_story_packs_report_plain_errors_without_stopping_valid_packs(
    tmp_path: Path,
):
    packs_dir = tmp_path / "private" / "story-packs"
    shutil.copytree(SAMPLE_PACK, packs_dir / "good-pack")

    # 1. Invalid JSON
    (packs_dir / "broken.json").write_text("{not json", encoding="utf-8")

    # 2. Executable field, unknown unlock, javascript URL, and path traversal art
    bad_dir = packs_dir / "unsafe-pack"
    bad_dir.mkdir(parents=True)
    (bad_dir / "pack.json").write_text(
        json.dumps(
            {
                "id": "unsafe-pack",
                "title": "Unsafe Pack",
                "rules": "gold += 999",
                "breakthroughs": [
                    {
                        "id": "bad-entry",
                        "title": "Bad Entry",
                        "era": "Now",
                        "place": "Nowhere",
                        "hook": "Hook",
                        "nugget": "Nugget",
                        "story": "Story",
                        "unlock": {
                            "id": "invented_cheat",
                            "title": "Cheat",
                            "summary": "Nope",
                        },
                        "spark": {"kind": "writing", "text": "Write"},
                        "art": "../../secret.webp",
                        "question": {
                            "prompt": "Q?",
                            "choices": ["A", "B"],
                            "answer": 0,
                            "explanation": "Because",
                        },
                        "sources": [
                            {
                                "title": "XSS",
                                "publisher": "Bad",
                                "url": "javascript:alert(1)",
                                "free": True,
                            },
                            {
                                "title": "Good",
                                "publisher": "OK",
                                "url": "https://example.org",
                                "free": True,
                            },
                        ],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    loaded = story_packs.load_story_packs(tmp_path / "private", static_root=STATIC_ROOT)
    assert len(loaded["packs"]) == 1
    assert loaded["packs"][0]["id"] == "harbor-crafts"
    assert len(loaded["problems"]) == 2
    combined = " ".join(
        err for prob in loaded["problems"] for err in prob["errors"]
    )
    assert "executable code" in combined
    assert "unknown unlock" in combined
    assert "safe relative art path" in combined
    assert "https://" in combined


def test_story_pack_symlink_escape_is_refused(tmp_path: Path):
    outside = tmp_path / "outside.webp"
    outside.write_bytes((SAMPLE_PACK / "art" / "indigo-vats.webp").read_bytes())

    pack_dir = tmp_path / "private" / "story-packs" / "symlink-pack"
    (pack_dir / "art").mkdir(parents=True)
    (pack_dir / "art" / "escape.webp").symlink_to(outside)

    pack_data = json.loads((SAMPLE_PACK / "pack.json").read_text(encoding="utf-8"))
    pack_data["id"] = "symlink-pack"
    pack_data["breakthroughs"] = [pack_data["breakthroughs"][0]]
    pack_data["breakthroughs"][0]["art"] = "art/escape.webp"
    (pack_dir / "pack.json").write_text(json.dumps(pack_data), encoding="utf-8")

    loaded = story_packs.load_story_packs(tmp_path / "private", static_root=STATIC_ROOT)
    assert loaded["packs"] == []
    assert len(loaded["problems"]) == 1
    assert (
        story_packs.read_pack_asset(
            tmp_path / "private",
            "symlink-pack",
            "art/escape.webp",
            static_root=STATIC_ROOT,
        )
        is None
    )


def test_server_exposes_story_packs_and_assets_read_only(tmp_path: Path):
    dest = tmp_path / "private" / "story-packs" / "harbor-crafts"
    shutil.copytree(SAMPLE_PACK, dest)
    srv, base = _start_server(tmp_path)
    try:
        with urllib.request.urlopen(f"{base}/api/story-packs") as resp:
            assert resp.status == 200
            payload = json.loads(resp.read().decode("utf-8"))
            assert len(payload["packs"]) == 1
            assert payload["problems"] == []

        with urllib.request.urlopen(
            f"{base}/api/story-packs/harbor-crafts/art/tidal-mills.webp"
        ) as resp:
            assert resp.status == 200
            assert resp.headers["Content-Type"] == "image/webp"
            assert resp.headers["X-Content-Type-Options"] == "nosniff"
            body = resp.read()
            assert body[:4] == b"RIFF"

        # Traversal or undeclared files return 404.
        for bad_url in (
            f"{base}/api/story-packs/harbor-crafts/pack.json",
            f"{base}/api/story-packs/harbor-crafts/../pack.json",
            f"{base}/api/story-packs/missing/art/x.webp",
        ):
            try:
                urllib.request.urlopen(bad_url)
                raise AssertionError(f"Expected 404 for {bad_url}")
            except urllib.error.HTTPError as err:
                assert err.code == 404
    finally:
        srv.shutdown()
        srv.server_close()
