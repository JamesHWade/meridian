#!/usr/bin/env python3
"""Master raw Lyria downloads into seamless, loudness-matched game loops.

Reads raw audio files (MP3, WAV, M4A, FLAC, OGG, AAC) from ``.private/music-raw``
(or a supplied directory), trims leading/trailing dead silence, applies an
equal-power tail-to-head loop crossfade, loudness-normalizes to ``-18 LUFS``,
and writes compact 48 kHz stereo MP3 files into ``public/audio/``.

Uses only the Python standard library plus ``ffmpeg`` and ``ffprobe`` on PATH.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".opus", ".aac", ".mp4"}
DEFAULT_INPUT = Path(__file__).resolve().parent / ".private" / "music-raw"
DEFAULT_OUTPUT = Path(__file__).resolve().parent / "public" / "audio"
DEFAULT_WORLD = Path(__file__).resolve().parent / "public" / "world.json"
DEFAULT_CROSSFADE = 3.5
DEFAULT_LUFS = -18.0
DEFAULT_BITRATE = "128k"
# Played once, to picture or ceremony. These keep their first beat, their silences and their ending.
ONE_SHOTS = {"anthem", "breakthrough-fanfare"}


def theme_of(stem: str) -> str:
    """Group variant stems like ``crownlands-2`` or ``crownlands_3`` under ``crownlands``."""
    return re.sub(r"[-_]\d+$", "", stem.lower())


def variant_order(stem: str) -> tuple[str, int, str]:
    """Sort ``crownlands`` before ``crownlands-2`` before ``crownlands-10``."""
    low = stem.lower()
    m = re.search(r"[-_](\d+)$", low)
    return (theme_of(low), int(m.group(1)) if m else 0, low)


def sync_world_manifest(output_dir: Path, world_path: Path = DEFAULT_WORLD) -> dict[str, list[str]]:
    """Update ``world.json``'s ``music`` map with every mastered MP3 variant in ``output_dir``."""
    world = json.loads(world_path.read_text(encoding="utf-8"))
    grouped: dict[str, list[str]] = {}
    if output_dir.exists():
        for mp3 in sorted(output_dir.glob("*.mp3"), key=lambda p: variant_order(p.stem)):
            theme = theme_of(mp3.stem)
            grouped.setdefault(theme, []).append(f"audio/{mp3.name}")
    existing = world.get("music") if isinstance(world.get("music"), dict) else {}
    merged: dict[str, object] = {}
    for theme in list(existing.keys()) + [t for t in grouped if t not in existing]:
        paths = grouped.get(theme)
        if paths:
            merged[theme] = paths[0] if len(paths) == 1 else paths
        elif theme in existing:
            merged[theme] = existing[theme]
    world["music"] = merged
    world_path.write_text(json.dumps(world, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return grouped


def discover_tracks(source: Path, names: list[str] | None = None) -> list[tuple[str, Path]]:
    """Find one source file per track stem in ``source``."""
    if not source.exists():
        return []
    wanted = {n.strip().lower() for n in names} if names else None
    found: dict[str, Path] = {}
    # Prefer lossless/higher-quality extensions if both .wav and .mp3 exist.
    priority = {
        ".wav": 0,
        ".flac": 1,
        ".m4a": 2,
        ".mp3": 3,
        ".ogg": 4,
        ".opus": 5,
        ".aac": 6,
        ".mp4": 7,
    }
    for path in sorted(source.iterdir()):
        if not path.is_file():
            continue
        ext = path.suffix.lower()
        if ext not in AUDIO_EXTS:
            continue
        stem = path.stem.lower()
        if wanted is not None and stem not in wanted and theme_of(stem) not in wanted:
            continue
        prev = found.get(stem)
        if prev is None or priority.get(ext, 99) < priority.get(prev.suffix.lower(), 99):
            found[stem] = path
    return sorted(found.items(), key=lambda item: variant_order(item[0]))


def probe_duration(path: Path) -> float:
    """Return audio duration in seconds via ``ffprobe``."""
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(path),
        ],
        text=True,
    )
    data = json.loads(out)
    duration = float(data["format"]["duration"])
    if duration <= 0:
        raise ValueError(f"invalid audio duration for {path}")
    return duration


def build_loop_filter(duration: float, crossfade: float, lufs: float) -> str:
    """Build an FFmpeg filtergraph that turns a trimmed clip into a seamless loop.

    Strategy:
    - Split the trimmed track into ``body`` [0 .. duration - fade] and ``tail``
      [duration - fade .. duration].
    - Blend ``tail`` smoothly over the opening ``fade`` seconds of ``body`` via
      ``acrossfade``? Better yet, overlap-add ``tail`` (faded out) onto the
      start of ``body`` (faded in) so total length is ``duration - fade`` and
      the loop seam from end -> start is completely continuous!
    """
    fade = min(max(0.0, crossfade), max(0.0, duration * 0.2))
    loud = f"loudnorm=I={lufs:.1f}:TP=-2.0:LRA=11"
    if fade < 0.25:
        edge = min(0.06, duration * 0.05)
        out_start = max(0.0, duration - edge)
        return (
            f"[0:a]afade=t=in:st=0:d={edge:.4f}:curve=qsin,"
            f"afade=t=out:st={out_start:.4f}:d={edge:.4f}:curve=qsin,"
            f"{loud},aresample=48000[out]"
        )
    body_end = duration - fade
    return (
        f"[0:a]asplit=2[a][b];"
        f"[a]atrim=start=0:end={body_end:.4f},asetpts=PTS-STARTPTS,"
        f"afade=t=in:st=0:d={fade:.4f}:curve=qsin[body];"
        f"[b]atrim=start={body_end:.4f}:end={duration:.4f},asetpts=PTS-STARTPTS,"
        f"afade=t=out:st=0:d={fade:.4f}:curve=qsin[tail];"
        f"[body][tail]amix=inputs=2:duration=first:normalize=0,"
        f"{loud},aresample=48000[out]"
    )


def build_cue_filter(src: Path, lufs: float) -> str:
    """Level a one-shot with a single gain, so quiet passages stay quiet."""
    report = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(src), "-af", "ebur128", "-f", "null", "-"],
        check=True,
        capture_output=True,
        text=True,
    ).stderr
    heard = float(re.findall(r"I:\s*(-?[\d.]+) LUFS", report)[-1])
    return f"[0:a]volume={lufs - heard:.2f}dB,alimiter=limit=0.8:level=false,aresample=48000[out]"


def master_track(
    src: Path,
    dst: Path,
    *,
    crossfade: float = DEFAULT_CROSSFADE,
    lufs: float = DEFAULT_LUFS,
    bitrate: str = DEFAULT_BITRATE,
    dry_run: bool = False,
    one_shot: bool = False,
) -> dict[str, object]:
    """Trim silence, loop-crossfade, normalize, and encode one audio track."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dry_run:
        return {"source": str(src), "output": str(dst), "dry_run": True}

    with tempfile.TemporaryDirectory(prefix="meridian-music-") as tmp:
        trimmed = Path(tmp) / "trimmed.wav"
        # Trim dead digital silence at start and end without clipping quiet tails.
        trim_filter = (
            "silenceremove=start_periods=1:start_silence=0.08:start_threshold=-52dB,"
            "areverse,"
            "silenceremove=start_periods=1:start_silence=0.12:start_threshold=-52dB,"
            "areverse"
        )
        if one_shot:
            # Start on the first beat. Leave the tail to ring.
            trim_filter = "silenceremove=start_periods=1:start_silence=0:start_threshold=-46dB"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                str(src),
                "-vn",
                "-af",
                trim_filter,
                "-ar",
                "48000",
                "-ac",
                "2",
                "-c:a",
                "pcm_f32le",
                str(trimmed),
            ],
            check=True,
        )
        duration = probe_duration(trimmed)
        graph = build_cue_filter(trimmed, lufs) if one_shot else build_loop_filter(duration, crossfade, lufs)
        temp_out = dst.with_suffix(".tmp.mp3")
        try:
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(trimmed),
                    "-filter_complex",
                    graph,
                    "-map",
                    "[out]",
                    "-ar",
                    "48000",
                    "-ac",
                    "2",
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    bitrate,
                    "-write_xing",
                    "1",
                    str(temp_out),
                ],
                check=True,
            )
            temp_out.replace(dst)
        except BaseException:
            temp_out.unlink(missing_ok=True)
            raise

    out_duration = probe_duration(dst)
    return {
        "source": str(src),
        "output": str(dst),
        "input_seconds": round(duration, 2),
        "loop_seconds": round(out_duration, 2),
        "bytes": dst.stat().st_size,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Master Meridian Lyria tracks into seamless loops")
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT, help="Directory with raw tracks")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Output directory (public/audio)")
    parser.add_argument(
        "--crossfade",
        type=float,
        default=None,
        help="Loop crossfade seconds (default: 3.5 for solo tracks, 0 for multi-variant playlists)",
    )
    parser.add_argument("--lufs", type=float, default=DEFAULT_LUFS, help="Target integrated loudness (LUFS)")
    parser.add_argument("--bitrate", default=DEFAULT_BITRATE, help="MP3 output bitrate")
    parser.add_argument("--dry-run", action="store_true", help="List tracks that would be mastered")
    parser.add_argument(
        "--sync-world",
        action="store_true",
        help="Update public/world.json music entries for all mastered variants",
    )
    parser.add_argument("--world", type=Path, default=DEFAULT_WORLD, help="Path to world.json")
    parser.add_argument("tracks", nargs="*", help="Optional subset of track or theme names (e.g. crownlands sea)")
    args = parser.parse_args(argv)

    if not args.dry_run and (not shutil.which("ffmpeg") or not shutil.which("ffprobe")):
        print("ffmpeg and ffprobe must be installed on PATH.", file=sys.stderr)
        return 1

    items = discover_tracks(args.input, args.tracks or None)
    if not items:
        print(f"No raw audio files found in {args.input}. See MUSIC.md for prompts and filenames.")
        return 0

    theme_counts: dict[str, int] = {}
    for stem, _ in discover_tracks(args.input):
        t = theme_of(stem)
        theme_counts[t] = theme_counts.get(t, 0) + 1

    for stem, src in items:
        dst = args.output / f"{stem}.mp3"
        one_shot = theme_of(stem) in ONE_SHOTS
        fade = (
            0.0
            if one_shot
            else args.crossfade
            if args.crossfade is not None
            else (0.0 if theme_counts.get(theme_of(stem), 1) > 1 else DEFAULT_CROSSFADE)
        )
        info = master_track(
            src,
            dst,
            crossfade=fade,
            # The anthem is a moment, not a background. It may stand a little proud.
            lufs=args.lufs + (3 if one_shot else 0),
            bitrate=args.bitrate,
            dry_run=args.dry_run,
            one_shot=one_shot,
        )
        if args.dry_run:
            print(f"[dry-run] {src.name} -> {dst} (crossfade={fade}s)")
        else:
            mb = info["bytes"] / (1024 * 1024)
            kind = "loop" if fade >= 0.25 else "track"
            print(
                f"Mastered {stem}: {info['input_seconds']}s -> {info['loop_seconds']}s {kind} "
                f"({mb:.2f} MB) -> {dst}"
            )
    if args.sync_world and not args.dry_run:
        grouped = sync_world_manifest(args.output, args.world)
        print(f"Updated {args.world} with {sum(len(v) for v in grouped.values())} track(s) across {len(grouped)} theme(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
