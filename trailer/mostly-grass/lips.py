"""Turn timed phonemes into mouth shapes, thirty times a second.

Every sound asks for a shape, with a strength. Neighbours blend by strength, as
lips do in running speech, so a hurried N hardly shows while an OW is seen
coming. Three things are not negotiable: M, B and P shut the lips, F and V tuck
the lower one in, and both hold long enough for the eye to catch.
"""

import numpy as np

RATE = 240
LEAD = 0.03  # Lips move before the sound they make.

# ah, ee, oh, then strength.
SHAPES = {
    "AA": (0.95, 0.0, 0.0, 1.2), "AE": (0.78, 0.2, 0.0, 1.2), "AH": (0.58, 0.05, 0.0, 0.9),
    "AO": (0.4, 0.0, 0.55, 1.3), "OW": (0.12, 0.0, 0.8, 1.4), "UW": (0.0, 0.0, 0.62, 1.4),
    "UH": (0.12, 0.0, 0.5, 1.1), "EH": (0.5, 0.3, 0.0, 1.0), "IH": (0.18, 0.5, 0.0, 0.8),
    "IY": (0.05, 0.9, 0.0, 1.2), "ER": (0.2, 0.0, 0.38, 0.9),
    "R": (0.08, 0.0, 0.42, 0.7), "L": (0.28, 0.2, 0.0, 0.6), "W": (0.0, 0.0, 0.6, 1.3), "Y": (0.05, 0.6, 0.0, 0.7),
    "N": (0.12, 0.3, 0.0, 0.5), "D": (0.12, 0.34, 0.0, 0.5), "T": (0.1, 0.36, 0.0, 0.55),
    "S": (0.04, 0.5, 0.0, 0.8), "Z": (0.04, 0.5, 0.0, 0.8), "SH": (0.06, 0.1, 0.48, 1.0), "CH": (0.06, 0.1, 0.48, 1.0),
    "JH": (0.06, 0.14, 0.44, 0.9), "TH": (0.14, 0.3, 0.0, 0.6), "DH": (0.14, 0.3, 0.0, 0.5),
    "K": (0.22, 0.18, 0.0, 0.4), "G": (0.22, 0.18, 0.0, 0.4), "NG": (0.2, 0.2, 0.0, 0.5),
    "F": (0.0, 0.28, 0.0, 1.2), "V": (0.0, 0.28, 0.0, 1.2),
    "M": (0.0, 0.0, 0.0, 1.6), "B": (0.0, 0.0, 0.0, 1.6), "P": (0.0, 0.0, 0.0, 1.6),
    "COUGH": (0.95, 0.0, 0.1, 2.0), "WHEEZE": (0.25, 0.1, 0.1, 0.8),
}  # fmt: skip
# These two-part vowels travel from one shape to another.
GLIDES = {
    "AY": ((0.95, 0.0, 0.0, 1.2), (0.15, 0.68, 0.0, 1.0)),
    "EY": ((0.42, 0.42, 0.0, 1.0), (0.1, 0.82, 0.0, 1.1)),
    "AW": ((0.92, 0.0, 0.0, 1.2), (0.1, 0.0, 0.68, 1.2)),
    "OY": ((0.1, 0.0, 0.8, 1.3), (0.1, 0.7, 0.0, 1.0)),
    "OW": ((0.3, 0.0, 0.6, 1.3), (0.02, 0.0, 0.88, 1.4)),
}
VOWELS = {"AA", "AE", "AH", "AO", "UW", "UH", "EH", "IH", "IY", "ER", *GLIDES}


def bump(t, a, b, rise, fall):
    k = np.clip(np.minimum((t - a + rise) / rise, (b + fall - t) / fall), 0, 1)
    return k * k * (3 - 2 * k)


def shapes(phones, voice, sr, length, fps):
    """phones: (name, start, end) in picture time. voice: that speaker's track."""
    count = round(length * RATE)
    t = np.arange(count) / RATE
    want = np.zeros((count, 3))
    strength = np.full(count, 0.35)  # Between words the lips drift shut.
    press, tuck = np.zeros(count), np.zeros(count)
    level = np.sqrt(np.interp(t, np.arange(len(voice)) / sr, np.convolve(voice**2, np.ones(960) / 960, "same")).clip(0))
    loudest = {}
    for i, (name, a, b) in enumerate(phones):
        if name in VOWELS:
            loudest[i] = level[(t >= a) & (t <= b)].max(initial=0)
    top = np.percentile(list(loudest.values()), 80) if loudest else 1
    for i, (name, a, b) in enumerate(phones):
        if name == "HH" and i + 1 < len(phones):
            name = phones[i + 1][0]
        here = (t >= a) & (t < b)
        if name in GLIDES:
            k = np.clip((t[here] - a) / (b - a), 0, 1)
            k = np.clip((k - 0.35) / 0.5, 0, 1)[:, None]
            one, two = map(np.array, GLIDES[name])
            shape = one + (two - one) * k * k * (3 - 2 * k)
        else:
            shape = np.tile(SHAPES[name], (here.sum(), 1))
        # A stressed syllable opens wider than a swallowed one.
        size = np.clip(0.62 + 0.45 * loudest[i] / top, 0.6, 1.08) if i in loudest else 1
        want[here] = shape[:, :3] * size
        strength[here] = shape[:, 3]
        if name in "MBP":
            middle, half = (a + b) / 2, max((b - a) / 2, 0.036)
            # P and B burst open just before their end.
            press = np.maximum(press, bump(t, middle - half, min(b - 0.008, middle + half), 0.05, 0.035))
        if name in "FV":
            tuck = np.maximum(tuck, bump(t, a, max(b - 0.01, a + 0.05), 0.05, 0.045))
    k = np.exp(-0.5 * (np.arange(-24, 25) / RATE / 0.024) ** 2)
    k /= k.sum()
    weight = np.convolve(strength, k, "same")
    out = np.stack([np.convolve(want[:, i] * strength, k, "same") / weight for i in range(3)], 1)
    out *= (1 - press)[:, None]
    out[:, 0] *= 1 - 0.8 * tuck
    out[:, 2] *= 1 - 0.7 * tuck
    total = out.sum(1, keepdims=True)
    out /= np.maximum(1, total)
    energy = np.convolve(level, np.ones(30) / 30, "same") / 0.12
    tracks = {"ah": out[:, 0], "ee": out[:, 1], "oh": out[:, 2], "press": press, "tuck": tuck, "loud": energy.clip(0, 1.2)}
    at = np.arange(round(length * fps)) / fps + LEAD
    return {name: [round(float(v), 3) for v in np.interp(at, t, track)] for name, track in tracks.items()}
