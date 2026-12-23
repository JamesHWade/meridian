"""Find where a recording of the anthem reaches the opening's landmarks.

The opening follows its music. `anthem` in public/world.json says when the
recording gets to each part of the story, and the pictures are stretched to
fit. This listens for the big chord, the held breath and the finish, and
suggests those times. Your ears have the last word.

    python3 prologue/marks.py                 # suggest marks for the current anthem
    python3 prologue/marks.py --write         # and put them in world.json
"""

from __future__ import annotations

import argparse
import json
import math
import re
import struct
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RATE = 8000
STEP = 0.05
# The story's own times, as in public/prologue.mjs.
STORY = {"tent": 7.5, "castle": 19.5, "cities": 22.5, "hush": 33.0, "golden": 35.25, "end": 45.0}


def loudness(path: Path) -> list[float]:
    """Level in decibels for every twentieth of a second."""
    pcm = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"],
        check=True,
        capture_output=True,
    ).stdout
    samples = [v[0] / 32768 for v in struct.iter_unpack("<h", pcm[: len(pcm) // 2 * 2])]
    size = int(RATE * STEP)
    blocks = [samples[i : i + size] for i in range(0, len(samples) - size + 1, size)]
    return [max(-60.0, 10 * math.log10(sum(x * x for x in b) / size + 1e-9)) for b in blocks]


def find_marks(levels: list[float]) -> dict[str, float]:
    total = len(levels) * STEP
    if total < 20:
        raise ValueError(f"the anthem is only {total:.0f} seconds long, and the story needs at least 20")

    def mean(a: float, b: float) -> float:
        part = levels[max(0, round(a / STEP)) : max(1, round(b / STEP))]
        return sum(part) / len(part) if part else -60.0

    def rise(low: float, high: float) -> float:
        """When the music steps up, and stays up, the most between two times."""
        times = [n * STEP for n in range(round(low / STEP), round(high / STEP))]
        return max(times, key=lambda t: mean(t, t + 0.4) - mean(t - 0.4, t) + mean(t, t + 1.5) - mean(t - 1.5, t))

    times = [n * STEP for n in range(round(total * 0.45 / STEP), round(min(total - 6, total * 0.85) / STEP))]
    quiet = min(times, key=lambda t: mean(t, t + 0.8))
    before = mean(quiet - 6, quiet - 1.5)
    if before - mean(quiet, quiet + 0.8) > 9:
        golden = rise(quiet + 0.2, min(total - 4, quiet + 5))
        hush = quiet
        while hush > quiet - 4 and mean(hush - STEP, hush) < before - 6:
            hush -= STEP
    else:
        # It never stops for breath. The game turns it down for the joke instead.
        golden = rise(total * 0.6, total * 0.85)
        hush = golden - 2.25
    hush = min(hush, golden - 1.8)
    castle = rise(hush * 0.42, hush * 0.75)
    pace = castle / STORY["castle"]
    tent = rise(STORY["tent"] * pace - 1, STORY["tent"] * pace + 1)
    cities = castle + (hush - castle) * (STORY["cities"] - STORY["castle"]) / (STORY["hush"] - STORY["castle"])
    # Let the last chord ring for a moment before the picture falls off the wall.
    loud = mean(golden, golden + 4) - 12
    last = max((n * STEP for n, level in enumerate(levels) if level > loud), default=golden)
    end = min(total, max(golden + 6, min(golden + 16, last + 0.6)))
    found = {"tent": tent, "castle": castle, "cities": cities, "hush": hush, "golden": golden, "end": end}
    return {name: round(at, 2) for name, at in found.items()}


def write_marks(world: Path, marks: dict[str, float]) -> None:
    """Change the six numbers and nothing else in the file."""
    text = world.read_text(encoding="utf-8")
    block = "\n".join(f'    "{k}": {v:g},' for k, v in marks.items()).rstrip(",")
    text, count = re.subn(r'("anthem": \{)[^{}]*\}', lambda m: f"{m[1]}\n{block}\n  }}", text, count=1)
    if not count:
        raise ValueError(f"no anthem marks to replace in {world}")
    json.loads(text)
    world.write_text(text, encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("recording", type=Path, nargs="?", default=ROOT / "public/audio/anthem.mp3")
    parser.add_argument("--world", type=Path, default=ROOT / "public/world.json")
    parser.add_argument("--write", action="store_true", help="put the marks in world.json")
    args = parser.parse_args(argv)
    marks = find_marks(loudness(args.recording))
    for name, at in marks.items():
        print(f"{name:7} {at:6.2f}")
    if args.write:
        write_marks(args.world, marks)
        print(f"written to {args.world}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
