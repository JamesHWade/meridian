"""Turn the recorded takes into the voices of the opening.

    uv run --with numpy --with scipy prologue/voices.py          every line
    uv run --with numpy --with scipy prologue/voices.py FOLDER   and a picture of each, for checking by eye

voices/script.json holds the casting, what was sent to ElevenLabs, and the take that was
kept. This trims and levels each take into ../public/audio/voices, finds when every sound
is spoken, and writes ../public/voices.json: how long each line is, when each word starts,
and what the mouth does thirty times a second. The lip sync is the trailer's. See
../trailer/mostly-grass/phones.py and lips.py. Needs ffmpeg.
"""

import json
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import numpy as np
from scipy.ndimage import maximum_filter1d, uniform_filter1d

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent / "public"
OUT = PUBLIC / "audio" / "voices"
sys.path.insert(0, str(HERE.parent / "trailer" / "mostly-grass"))
import lips
import phones

SR, FPS = 48000, 30
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-"
MOST = 1.2  # The last letter means this much.
LOUD = -17.5  # The loud syllables of every line, in decibels.

# Boundaries read off the spectrograms where the search went wrong, in seconds from the
# start of the finished line: {line: {sound: (start, end)}}.
BY_EYE = {
    "h-tuesday": {13: (1.775, 1.80), 14: (1.80, 1.86), 15: (1.86, 1.98), 16: (2.10, 2.29), 17: (2.29, 2.39)},
    "h-cities": {12: (1.73, 1.90), 13: (1.90, 2.04)},
    "h-wonders": {0: (0.06, 0.29), 1: (0.29, 0.465), 23: (2.87, 2.975), 24: (2.975, 3.035), 25: (3.035, 3.16)},
    "h-golden": {3: (0.77, 0.895), 4: (0.895, 0.965), 5: (0.965, 1.08), 9: (1.95, 2.05), 10: (2.05, 2.32)},
    "t-drawing": {4: (0.465, 0.595), 5: (0.595, 0.67)},
    "t-ideas-0": {1: (0.23, 0.345), 2: (0.345, 0.40), 9: (0.86, 0.89), 10: (0.89, 0.90), 11: (0.90, 0.975), 12: (0.975, 1.085)},
    "t-ideas-4": {7: (1.135, 1.285), 8: (1.285, 1.335), 9: (1.335, 1.485), 10: (1.485, 1.62), 11: (1.62, 1.79), 12: (1.79, 1.93)},
    "t-ideas-12": {1: (0.17, 0.265), 2: (0.265, 0.365)},
    "t-grass": {3: (0.76, 0.85), 4: (0.85, 0.985)},
    "t-grass-though": {9: (1.53, 1.655), 10: (1.655, 1.81)},
    "t-spot-3": {9: (1.83, 2.01), 10: (2.01, 2.10), 11: (2.10, 2.135), 12: (2.135, 2.15), 13: (2.15, 2.205), 14: (2.205, 2.285), 15: (2.285, 2.52)},
    "t-brochure": {5: (0.50, 0.545), 6: (0.545, 0.63), 9: (0.79, 0.945), 10: (0.945, 1.225)},
    "t-next": {0: (0.05, 0.12), 1: (0.12, 0.28)},
    "m-underneath": {16: (2.135, 2.21), 17: (2.21, 2.42), 20: (2.73, 2.975), 21: (2.975, 3.16)},
    "h-dark": {17: (2.035, 2.115), 18: (2.115, 2.31), 19: (2.31, 2.34), 20: (2.34, 2.42), 21: (2.42, 2.485), 22: (2.485, 2.6)},
    "h-without": {6: (0.825, 0.9), 7: (0.9, 1.055)},
    "t-atent": {5: (0.615, 0.84), 6: (0.84, 1.07)},
    "m-dark": {3: (0.42, 0.475), 4: (0.475, 0.6)},
    "m-lamps": {0: (0.045, 0.27), 1: (0.27, 0.38), 9: (1.055, 1.09), 10: (1.09, 1.22), 11: (1.22, 1.28), 12: (1.28, 1.31), 13: (1.53, 1.675)},
    "m-lamp-one": {0: (0.045, 0.235), 1: (0.235, 0.32), 9: (0.965, 1.0), 10: (1.0, 1.145)},
    "m-take": {16: (2.035, 2.095), 17: (2.095, 2.2), 18: (2.2, 2.4)},
    "a-where": {17: (1.79, 1.82), 18: (1.82, 1.905)},
    "a-deal": {11: (1.65, 1.845), 12: (1.845, 2.035)},
    "a-tent": {19: (1.93, 2.035), 20: (2.035, 2.15), 21: (2.15, 2.24), 22: (2.24, 2.4)},
    "a-ladder": {21: (2.035, 2.065), 22: (2.065, 2.25)},
    "a-stand": {0: (0.04, 0.135), 1: (0.135, 0.185), 2: (0.185, 0.25), 3: (0.25, 0.305), 4: (0.305, 0.35), 5: (0.35, 0.55), 6: (0.55, 0.63), 7: (0.63, 0.87), 8: (0.87, 1.03), 9: (1.03, 1.15)},
}  # fmt: skip


def decode(path, *filters):
    chain = ["-af", ",".join(filters)] if filters else []
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, *chain, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], check=True, capture_output=True).stdout  # fmt: skip
    return np.frombuffer(raw, np.float32).astype(float)


def loudness(x, seconds=0.05):
    return np.sqrt(np.maximum(0, uniform_filter1d(x**2, round(seconds * SR))))


def trim(line):
    """Cut the silence off, level it and save it. Returns when it started in the take."""
    first, last = line.get("cut", (0, 60))
    tempo = line.get("tempo", 1)
    x = decode(
        (HERE / "voices" / line["take"]).resolve(),
        f"atrim={first}:{last},asetpts=PTS-STARTPTS",
        "highpass=f=75",
        f"atempo={tempo}",
    )
    level = loudness(x, 0.02)
    heard = np.flatnonzero(level > level.max() * 10 ** (-40 / 20))
    a, b = (
        max(0, heard[0] - round(0.03 * SR)),
        min(len(x), heard[-1] + round(0.13 * SR)),
    )
    x = x[a:b].copy()
    up, down = round(0.012 * SR), round(0.09 * SR)
    x[:up] *= np.sin(np.linspace(0, np.pi / 2, up)) ** 2
    x[-down:] *= np.cos(np.linspace(0, np.pi / 2, down)) ** 2
    x *= 10 ** ((LOUD + line.get("gain", 0)) / 20) / np.percentile(loudness(x), 88)
    # Round off plosives with a little look-ahead.
    peaks = maximum_filter1d(abs(x), round(0.016 * SR))
    x *= uniform_filter1d(
        np.minimum(1, (0.36 / np.maximum(peaks, 1e-3)) ** 0.7), round(0.012 * SR)
    )
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "112k", OUT / f"{line['id']}.mp3"],
        input=x.astype(np.float32).tobytes(), check=True,
    )  # fmt: skip
    return first + a / SR * tempo


def pack(track):
    return "".join(LETTERS[round(min(max(v, 0), MOST) / MOST * 63)] for v in track)


def speaker(lines, folder, run):
    """Everybody's sounds are learned from all of their own lines together."""
    begun = {line["id"]: trim(line) for line in lines}
    known = json.loads((HERE.parent / "trailer/mostly-grass/phones.json").read_text())
    phones.BY_EYE.update(BY_EYE)
    texts = {line["id"]: line["sounds"] for line in lines}
    near = {
        line["id"]: {
            n: (t - begun[line["id"]]) / line.get("tempo", 1)
            for n, t in enumerate(line.get("near", []))
        }
        for line in lines
    }
    found, heard = phones.align(
        lambda name: OUT / f"{name}.mp3", texts, near=near, run=run
    )
    out = {}
    for line in lines:
        name = line["id"]
        spoken, said = found[name], []
        trailer = known.get(Path(line["take"]).stem) if "/" in line["take"] else None
        if trailer:
            tempo = line.get("tempo", 1)
            spoken = [
                [
                    p,
                    round((a - begun[name]) / tempo, 3),
                    round((b - begun[name]) / tempo, 3),
                ]
                for p, a, b in trailer
            ]
        voice = decode(OUT / f"{name}.mp3")
        at = 0
        for word in re.split(r" [/_] ", line["sounds"]):
            said.append(max(0, round(spoken[at][1], 2)))
            at += len(word.split())
        assert at == len(spoken), f"{name}: {at} sounds expected, {len(spoken)} found"
        assert len(said) == len(line["said"].split()), (
            f"{name}: the sounds and the caption have different words"
        )
        length = len(voice) / SR
        mouth = lips.shapes([tuple(p) for p in spoken], voice, SR, length, FPS)
        out[name] = {
            "file": name,
            "seconds": round(length, 2),
            "words": said,
            "lips": {k: pack(v) for k, v in mouth.items()},
        }
        if folder:
            np.savez(
                Path(folder) / f"{name}.npz",
                power=heard[name][2],
                phones=np.array(spoken, dtype=object),
                words=said,
                mouth=np.array([mouth[k] for k in ("ah", "ee", "oh", "press", "tuck")]),
            )
    return out


def main():
    lines = json.loads((HERE / "voices" / "script.json").read_text())["lines"]
    OUT.mkdir(parents=True, exist_ok=True)
    by = {}
    for line in lines:
        by.setdefault(line["who"], []).append(line)
    with ProcessPoolExecutor(6) as pool, ThreadPoolExecutor(4) as desk:
        jobs = [
            desk.submit(
                speaker, mine, sys.argv[1] if len(sys.argv) > 1 else None, pool.map
            )
            for mine in by.values()
        ]
        done = {name: made for job in jobs for name, made in job.result().items()}
    rows = [
        f"  {json.dumps(line['said'], ensure_ascii=False)}: {json.dumps(done[line['id']])}"
        for line in lines
    ]
    (PUBLIC / "voices.json").write_text("{\n" + ",\n".join(rows) + "\n}\n")
    print(
        len(rows),
        "lines,",
        round(sum(v["seconds"] for v in done.values()), 1),
        "seconds",
    )


if __name__ == "__main__":
    main()
