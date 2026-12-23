"""Find when each speech sound happens in a recorded line.

    python3 phones.py            align every take listed below, write phones.json
    python3 phones.py FOLDER     also save the spectra, for checking by eye

The words are known, so this only has to place the boundaries. Each sound has a
rough spectral shape built from textbook formants. A Viterbi search fits the
sequence to the audio, then the shapes are re-estimated from the voice itself.
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
RATE, HOP = 16000, 0.005
LINES = {
    "fox-1-take1": "DH IH S / IH Z / Y AO / S AY D / P R AA JH EH K T",
    "fox-2-take2": "IH T S _ M OW S T L IY / G R AA S",
    "fox-3-take2": "B AH T / F IH N IH SH / W AH N / T AA S K",
    "fox-4-take2": "UW _ AH / T EH N T",
    "fox-5-take1": "K IY P / G OW IH NG _ AH N / IH T S / AH / V IH L IH JH _ AH / T AW N",
    "fox-6-take2": "HH UW / AO D AH D / AH / K AA S AH L",
    "fox-7-take2": "G AA T / EY JH AH N T S _ S EH N D / DH AH M / AW T / AH T / D AO N",
    "fox-8-take2": "R EY Z / AH / W AH N D AH",
    "fox-10-take1": "M AH R IH D IY AH N",
    "fox-11-take1": "P UH T / Y AO / T AH D UW / L IH S T / AA N / DH AH / M AE P",
    "burnt-2-take1": "* _ SH IH P / IH T",
    "burnt-4-take1": "M AH R IH D IY AH N",
    "burnt-5-take2": "P UH T / Y AO / T AH D UW / L IH S T / AA N / DH AH / M AE P",
    "owl-1-take1": "D IH D / Y UW / R AH N / DH AH / T EH S T S",
    "badger-1-take3": "_ D IH F AY N _ R AH N",
}
# Only this part of a take is used, in seconds.
WITHIN = {"fox-8-take2": (0.1, 1.58)}
# Boundaries read off the spectrograms where the search went wrong.
BY_EYE = {
    "fox-1-take1": {3: (0.68, 0.775), 4: (0.775, 0.935), 5: (0.935, 0.965), 6: (0.965, 1.085), 11: (1.76, 1.8), 12: (1.8, 1.89), 13: (1.89, 1.975)},
    "fox-2-take2": {3: (1.07, 1.21)},
    "fox-3-take2": {7: (0.65, 0.76), 8: (0.77, 0.89)},
    "fox-4-take2": {0: (0.14, 0.8), 1: (0.9, 0.99), 2: (0.99, 1.17), 3: (1.17, 1.37), 4: (1.37, 1.53), 5: (1.53, 1.675)},
    "fox-5-take1": {13: (1.415, 1.48), 14: (1.48, 1.57), 15: (1.57, 1.61), 16: (1.61, 1.755), 17: (1.755, 1.95)},
    "fox-8-take2": {6: (1.045, 1.142), 7: (1.142, 1.176), 8: (1.176, 1.381)},
    "burnt-2-take1": {2: (1.168, 1.236), 3: (1.236, 1.365), 4: (1.365, 1.5)},
    "burnt-5-take2": {5: (0.625, 0.76), 6: (0.76, 0.8), 7: (0.8, 0.935), 8: (0.935, 1.065), 19: (2.01, 2.11)},
    "fox-10-take1": {0: (0.18, 0.305), 6: (0.88, 0.94), 7: (0.94, 1.11)},
    "fox-11-take1": {0: (0.33, 0.44), 1: (0.44, 0.54), 2: (0.54, 0.7), 3: (0.7, 0.735), 4: (0.735, 0.828), 5: (0.828, 0.935), 6: (0.935, 0.99), 7: (0.99, 1.1), 8: (1.1, 1.24), 9: (1.24, 1.3), 10: (1.3, 1.44), 11: (1.44, 1.53), 12: (1.53, 1.585)},
    "owl-1-take1": {0: (0.13, 0.186), 1: (0.186, 0.235), 2: (0.235, 0.325), 3: (0.325, 0.36), 4: (0.36, 0.46), 5: (0.46, 0.5), 6: (0.5, 0.58), 7: (0.58, 0.665), 8: (0.665, 0.69), 9: (0.69, 0.727), 10: (0.727, 0.835), 11: (0.835, 1.04)},
    "badger-1-take3": {0: (0.3, 0.4), 1: (0.4, 0.46), 6: (1.51, 1.67), 7: (1.67, 1.9)},
}  # fmt: skip
# First three formants, or a noise band in hertz, then usual length in seconds and
# level below the loudest vowel in decibels.
VOWELS = {
    "IY": (290, 2250, 2900), "IH": (390, 1950, 2550), "EH": (550, 1770, 2490), "AE": (690, 1600, 2450), "AA": (680, 1120, 2450),
    "AH": (580, 1300, 2450), "AO": (440, 780, 2450), "UH": (390, 1050, 2350), "UW": (320, 1150, 2250), "ER": (500, 1400, 2300),
    "R": (330, 1100, 1650), "L": (360, 1050, 2700), "*": (600, 1300, 2500), "W": (300, 700, 2200), "Y": (280, 2200, 2950),
}  # fmt: skip
GLIDES = {
    "AY": ("AA", "IH"),
    "EY": ("EH", "IY"),
    "OW": ("AH", "UH"),
    "AW": ("AA", "UH"),
}
NASAL = {"M": 1000, "N": 1500, "NG": 1900}
NOISE = {"S": (4500, 8000), "Z": (4500, 8000), "SH": (2400, 5500), "CH": (2400, 5500), "JH": (2400, 5500), "F": (1500, 8000), "V": (1200, 7000), "TH": (1500, 8000), "DH": (1200, 6000), "HH": (700, 3500)}  # fmt: skip
STOPS = "P B T D K G".split()
USUAL = {"_": 0.2, **{v: 0.095 for v in VOWELS}, **{g: 0.17 for g in GLIDES}, **{n: 0.07 for n in NASAL}, **{n: 0.09 for n in NOISE}, **{s: 0.075 for s in STOPS}, "AH": 0.06, "DH": 0.035, "R": 0.055, "L": 0.055, "W": 0.06, "Y": 0.05, "D": 0.05, "AA": 0.13, "AO": 0.13}  # fmt: skip
LEVEL = {**{v: -4 for v in VOWELS}, **{g: -3 for g in GLIDES}, **{n: -11 for n in NASAL}, **{n: -16 for n in NOISE}, **{s: -27 for s in STOPS}, "_": -46, "S": -13, "SH": -12, "CH": -13, "JH": -14, "F": -22, "DH": -19, "V": -17, "R": -8, "L": -9, "W": -9, "Y": -8, "D": -20, "B": -22, "G": -22}  # fmt: skip
BANDS = 26


def mel(f):
    return 2595 * np.log10(1 + np.asarray(f) / 700)


FREQ = np.fft.rfftfreq(512, 1 / RATE)
EDGE = np.linspace(mel(90), mel(7800), BANDS + 2)
BANK = np.maximum(0, np.minimum((mel(FREQ)[None] - EDGE[:-2, None]) / (EDGE[1] - EDGE[0]), (EDGE[2:, None] - mel(FREQ)[None]) / (EDGE[1] - EDGE[0])))  # fmt: skip


def centred(power):
    level = 10 * np.log10(BANK @ power + 1e-9)
    level = np.maximum(level, level.max() - 45)
    return level - level.mean()


def formants(peaks, tilt=-9, low=1.0):
    f = np.maximum(FREQ, 60)
    out = low * (f / 200) ** (tilt / 3.01 / 2)
    for p, b in zip(peaks, (90, 120, 180), strict=False):
        out = out * p**4 / ((f**2 - p**2) ** 2 + (b * f) ** 2)
    return centred(out + 1e-7 * out.max())


def shape(sound):
    if sound in VOWELS:
        return formants(VOWELS[sound])
    if sound in NASAL:
        return formants((260, NASAL[sound], 2500), -12)
    if sound in NOISE:
        lo, hi = NOISE[sound]
        band = (
            1 / (1 + (lo / np.maximum(FREQ, 50)) ** 6) / (1 + (FREQ / hi) ** 8) + 0.003
        )
        if sound in ("Z", "V", "DH", "JH"):
            band = band + 0.4 * (FREQ < 350)
        return centred(band)
    return None


def features(path, within=None):
    raw = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout  # fmt: skip
    x = np.frombuffer(raw, np.float32).astype(float)
    x = np.append(x[0], x[1:] - 0.6 * x[:-1])
    step, size = round(HOP * RATE), 400
    count = len(x) // step
    x = np.pad(x, (size // 2, size))
    power = np.array(
        [
            abs(np.fft.rfft(x[i * step : i * step + size] * np.hanning(size), 512)) ** 2
            for i in range(count)
        ]
    )
    level = 10 * np.log10(power.sum(axis=1) + 1e-9)
    level -= np.percentile(level, 97)
    a, b = within or (0, count * HOP)
    outside = (np.arange(count) * HOP < a) | (np.arange(count) * HOP > b)
    level[outside] = -60
    return np.array([centred(p) for p in power]), level, power


def parts(line):
    """Split diphthongs in two and give stops a closure and a burst."""
    out = []
    words = line.split()
    for i, sound in enumerate(words):
        if sound == "/":
            continue
        if sound in GLIDES:
            a, b = GLIDES[sound]
            out += [
                (sound, a, 0.55 * USUAL[sound], LEVEL[sound]),
                (sound, b, 0.45 * USUAL[sound], LEVEL[sound] - 3),
            ]
        elif sound in STOPS:
            out += [
                (sound, "closure", 0.65 * USUAL[sound], LEVEL[sound]),
                (sound, "burst", 0.035, -17),
            ]
        else:
            out.append((sound, sound, USUAL[sound], LEVEL[sound]))
    return [("_", "_", 0.15, LEVEL["_"]), *out, ("_", "_", 0.15, LEVEL["_"])]


def first_states(line):
    """The state in which each word begins."""
    begins, j, fresh = [], 1, True
    for sound in line.split():
        if sound in "/_":
            fresh = True
            j += sound == "_"
            continue
        if fresh:
            begins.append(j)
        fresh = False
        j += 2 if sound in GLIDES or sound in STOPS else 1
    return begins


def fit(line, spectra, level, learned, near=None):
    """near gives a rough start for some words, as {word: seconds}, and stops them wandering."""
    states = parts(line)
    n, m = len(level), len(states)
    begins = first_states(line)
    due = {
        begins[word]: when for word, when in (near or {}).items() if word < len(begins)
    }
    cost = np.zeros((n, m))
    for j, (sound, kind, _, loud) in enumerate(states):
        spread = 7 if kind == "_" else 6.5
        if kind == "_":
            cost[:, j] = 0.5 * np.maximum(0, (level - loud) / spread) ** 2
            continue
        cost[:, j] = 0.5 * ((level - learned.get((kind, "level"), loud)) / spread) ** 2
        want = learned.get(kind, shape(kind))
        if want is not None:
            cost[:, j] += 0.5 * (((spectra - want) / 9) ** 2).mean(axis=1) * 5
    total = np.vstack([np.zeros(m), np.cumsum(cost, axis=0)])
    best = np.full((n + 1, m), np.inf)
    back = np.zeros((n + 1, m), int)
    for j, (sound, kind, usual, _) in enumerate(states):
        silent = kind == "_"
        shortest = 0 if silent else max(2, round(0.3 * usual / HOP))
        longest = n if silent else round(max(3.6 * usual, 0.09) / HOP)
        for end in range(1 if not silent else 0, n + 1):
            starts = np.arange(max(0, end - longest), end - shortest + 1)
            if j == 0:
                starts = starts[starts == 0]
            if not len(starts):
                continue
            span = np.maximum(end - starts, 0.5) * HOP
            wait = 0 if silent else 2.2 * np.log(span / usual) ** 2
            before = 0 if j == 0 else best[starts, j - 1]
            score = before + total[end, j] - total[starts, j] + wait
            if j in due:
                score = score + 60 * np.maximum(0, abs(starts * HOP - due[j]) - 0.09)
            k = int(np.argmin(score))
            best[end, j], back[end, j] = score[k], starts[k]
    end, spans = n, []
    for j in range(m - 1, -1, -1):
        start = int(back[end, j])
        spans.append((j, start, end))
        end = start
    return states, spans[::-1]


def align(folder, lines, rounds=4, near=None, run=map):
    heard = {take: features(folder(take), WITHIN.get(take)) for take in lines}
    learned = {}
    for _ in range(rounds):
        found, sums = {}, {}
        jobs = [
            (line, *heard[take][:2], learned, (near or {}).get(take))
            for take, line in lines.items()
        ]
        for take, (states, spans) in zip(
            lines, run(fit, *zip(*jobs, strict=True)), strict=True
        ):
            spectra, level, _ = heard[take]
            found[take] = (states, spans)
            for j, a, b in spans:
                kind = states[j][1]
                if kind != "_" and b > a:
                    trim = (b - a) // 5
                    sums.setdefault(kind, []).append(
                        (
                            spectra[a + trim : b - trim or b].mean(axis=0),
                            level[a + trim : b - trim or b].mean(),
                            b - a,
                        )
                    )
        for kind, seen in sums.items():
            weight = np.array([s[2] for s in seen], float)
            trust = weight.sum() / (weight.sum() + 25)
            prior = shape(kind)
            mean = np.average([s[0] for s in seen], axis=0, weights=weight)
            learned[kind] = (
                mean if prior is None else trust * mean + (1 - trust) * prior
            )
            loud = np.average([s[1] for s in seen], weights=weight)
            usual = next(
                s[3] for states, _ in found.values() for s in states if s[1] == kind
            )
            learned[(kind, "level")] = trust * loud + (1 - trust) * usual
    out = {}
    for take, (states, spans) in found.items():
        merged = []
        for j, a, b in spans:
            sound = states[j][0]
            split = (
                j
                and states[j - 1][0] == sound
                and states[j][1] == (GLIDES[sound][1] if sound in GLIDES else "burst")
            )
            if split:
                merged[-1][2] = round(b * HOP, 3)
            else:
                merged.append([sound, round(a * HOP, 3), round(b * HOP, 3)])
        out[take] = [p for p in merged if p[0] not in "_*" and p[2] > p[1]]
        for i, (a, b) in BY_EYE.get(take, {}).items():
            out[take][i][1:] = [a, b]
        for this, after in zip(out[take], out[take][1:], strict=False):
            this[2] = min(this[2], after[1])
    return out, heard


if __name__ == "__main__":
    where = lambda take: HERE / "voice" / f"{take}.mp3"  # noqa: E731
    result = {}
    for who in (("fox", "burnt"), ("owl",), ("badger",)):
        mine = {
            k: v for k, v in LINES.items() if k.startswith(who) and where(k).exists()
        }
        if mine:
            aligned, heard = align(where, mine)
            result |= aligned
            if len(sys.argv) > 1:
                for take, phones in aligned.items():
                    np.savez(
                        Path(sys.argv[1]) / f"{take}.npz",
                        power=heard[take][2],
                        phones=np.array(phones, dtype=object),
                    )
    (HERE / "phones.json").write_text(
        "{\n"
        + ",\n".join(f'  "{k}": {json.dumps(v)}' for k, v in result.items())
        + "\n}\n"
    )
