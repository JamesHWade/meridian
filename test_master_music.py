from __future__ import annotations

import math
import shutil
import struct
import wave
from pathlib import Path

import pytest

import master_music


def _write_sine_wav(path: Path, seconds: float = 8.0, hz: float = 293.66, sr: int = 48000) -> None:
    n = int(seconds * sr)
    frames = bytearray()
    for i in range(n):
        t = i / sr
        # Gentle envelope with tiny leading/trailing digital silence.
        if t < 0.2 or t > seconds - 0.2:
            sample = 0
        else:
            sample = int(0.35 * 32767 * math.sin(2 * math.pi * hz * t))
        frames.extend(struct.pack("<hh", sample, sample))
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(sr)
        wav.writeframes(bytes(frames))


def test_discover_tracks_prefers_lossless_and_filters_names(tmp_path: Path) -> None:
    (tmp_path / "crownlands.mp3").write_bytes(b"mp3")
    (tmp_path / "crownlands.wav").write_bytes(b"wav")
    (tmp_path / "crownlands-02.mp4").write_bytes(b"mp4-v2")
    (tmp_path / "crownlands-03.mp4").write_bytes(b"mp4-v3")
    (tmp_path / "sea.mp3").write_bytes(b"mp3")
    (tmp_path / "notes.txt").write_text("ignore", encoding="utf-8")

    found = master_music.discover_tracks(tmp_path)
    assert [(stem, p.name) for stem, p in found] == [
        ("crownlands", "crownlands.wav"),
        ("crownlands-02", "crownlands-02.mp4"),
        ("crownlands-03", "crownlands-03.mp4"),
        ("sea", "sea.mp3"),
    ]
    subset = master_music.discover_tracks(tmp_path, ["crownlands"])
    assert [stem for stem, _ in subset] == ["crownlands", "crownlands-02", "crownlands-03"]


def test_sync_world_manifest_groups_variants(tmp_path: Path) -> None:
    out = tmp_path / "audio"
    out.mkdir()
    for name in ["crownlands.mp3", "crownlands-2.mp3", "sea.mp3"]:
        (out / name).write_bytes(b"mp3")
    world_path = tmp_path / "world.json"
    world_path.write_text('{"music":{"crownlands":"audio/crownlands.mp3","town":"audio/town.mp3"}}', encoding="utf-8")

    grouped = master_music.sync_world_manifest(out, world_path)
    assert grouped == {
        "crownlands": ["audio/crownlands.mp3", "audio/crownlands-2.mp3"],
        "sea": ["audio/sea.mp3"],
    }
    updated = master_music.json.loads(world_path.read_text(encoding="utf-8"))
    assert updated["music"]["crownlands"] == ["audio/crownlands.mp3", "audio/crownlands-2.mp3"]
    assert updated["music"]["sea"] == "audio/sea.mp3"
    assert updated["music"]["town"] == "audio/town.mp3"


def test_build_loop_filter_handles_normal_and_short_clips() -> None:
    normal = master_music.build_loop_filter(60.0, 3.5, -18.0)
    assert "asplit=2" in normal
    assert "atrim=start=0:end=56.5000" in normal
    assert "loudnorm=I=-18.0" in normal

    short = master_music.build_loop_filter(0.8, 3.5, -18.0)
    assert "asplit=2" not in short
    assert "loudnorm=I=-18.0" in short


@pytest.mark.skipif(
    not shutil.which("ffmpeg") or not shutil.which("ffprobe"),
    reason="ffmpeg/ffprobe required",
)
def test_master_track_creates_trimmed_crossfaded_mp3(tmp_path: Path) -> None:
    raw = tmp_path / "raw"
    out = tmp_path / "out"
    raw.mkdir()
    src = raw / "crownlands.wav"
    _write_sine_wav(src, seconds=8.0)

    rc = master_music.main(
        ["--input", str(raw), "--output", str(out), "--crossfade", "1.5"]
    )
    assert rc == 0
    dst = out / "crownlands.mp3"
    assert dst.is_file()
    assert dst.stat().st_size > 5000
    loop_sec = master_music.probe_duration(dst)
    # 8.0s - 0.4s silence - 1.5s crossfade ~= 6.1s
    assert 5.4 <= loop_sec <= 6.8


@pytest.mark.skipif(
    not shutil.which("ffmpeg") or not shutil.which("ffprobe"),
    reason="ffmpeg/ffprobe required",
)
def test_anthem_keeps_its_first_beat_its_silence_and_its_ending(tmp_path: Path) -> None:
    raw = tmp_path / "raw"
    out = tmp_path / "out"
    raw.mkdir()
    # Half a second of nothing, a loud passage, a held breath, then the finish.
    sr = 48000
    frames = bytearray()
    for i in range(7 * sr):
        t = i / sr
        level = 0.0 if t < 0.5 or 3.5 <= t < 5.0 else 0.4
        sample = int(level * 32767 * math.sin(2 * math.pi * 294 * t))
        frames.extend(struct.pack("<hh", sample, sample))
    with wave.open(str(raw / "anthem.wav"), "wb") as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(sr)
        wav.writeframes(bytes(frames))

    # A crossfade is for loops. Asking for one must not touch the anthem.
    assert master_music.main(["--input", str(raw), "--output", str(out), "--crossfade", "1.5"]) == 0
    dst = out / "anthem.mp3"
    assert 6.4 <= master_music.probe_duration(dst) <= 6.7

    pcm = master_music.subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(dst), "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
        check=True,
        capture_output=True,
    ).stdout
    samples = [abs(v[0]) for v in struct.iter_unpack("<h", pcm)]
    peak = lambda a, b: max(samples[int(a * 8000) : int(b * 8000)])  # noqa: E731
    assert peak(0.0, 0.15) > 3000, "it no longer starts on the first beat"
    assert peak(3.3, 4.2) < 300, "the silence was filled in or cut out"
    assert peak(5.0, 6.0) > 3000
