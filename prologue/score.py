"""The prologue's own music, for as long as nobody has recorded something better.

    python score.py GeneralUser-GS.sf2 OUTPUT_DIR

Writes overture.wav, a loop for ink and mist, and anthem.wav, which is cut to the
picture. One bar of 6/8 lasts 1.5 seconds. The tune is the fox's jig, grown up.
"""

from collections import defaultdict
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt
from tinysoundfont import Synth

SR = 48000
BAR = 1.5
STEP = BAR / 6

CHORDS = {
    "D": (38, 45, 54, 57, 62, 66),
    "D9": (38, 45, 52, 57, 62, 66),
    "G": (31, 43, 55, 59, 62, 67),
    "Gm7": (31, 43, 54, 59, 62, 66),
    "A": (33, 45, 52, 57, 61, 64),
    "A7": (33, 45, 55, 57, 61, 64),
    "Bm": (35, 42, 54, 59, 62, 66),
    "Em": (40, 47, 55, 59, 64, 67),
    "D/F": (30, 42, 54, 57, 62, 66),
    "Bb": (34, 41, 53, 58, 62, 65),
    "C": (36, 43, 55, 60, 64, 67),
}


class Page:
    def __init__(self, seconds, seed):
        self.n = int(SR * seconds)
        self.parts = defaultdict(list)
        self.rng = np.random.default_rng(seed)

    def play(self, name, start, pitch, length, velocity, loose=0.005):
        start = max(0, start + self.rng.normal(0, loose))
        for p in pitch if isinstance(pitch, (tuple, list)) else [pitch]:
            self.parts[name] += [
                (round(start * SR), p, int(np.clip(velocity, 1, 127))),
                (round((start + length) * SR), p, 0),
            ]

    def tune(self, name, start, tokens, velocity, shift=0, legato=0.94):
        notes = tokens.split()
        for i, token in enumerate(notes):
            if token.isdigit():
                span = next((k for k in range(1, len(notes) - i) if notes[i + k] != "_"), len(notes) - i)
                accent = 7 if i % 6 == 0 else 3 if i % 6 == 3 else 0
                self.play(name, start + i * STEP, int(token) + shift, span * STEP * legato, velocity + accent)


def render(page, desk, bank, tail):
    """`desk` gives program, loudest 100 ms in dB, stereo place, hall send and drums."""
    master, room = np.zeros((page.n, 2)), np.zeros((page.n, 2))
    for name, events in page.parts.items():
        program, db, pan, send, *kit = desk[name]
        synth = Synth(gain=-10, samplerate=SR)
        synth.program_select(0, synth.sfload(bank), 128 if kit else 0, program, bool(kit))
        sound, pos = np.zeros((page.n, 2)), 0
        for at, pitch, velocity in sorted(events) + [(page.n, 0, 0)]:
            at = min(at, page.n)
            if at > pos:
                sound[pos:at] = np.frombuffer(synth.generate(at - pos), np.float32).reshape(-1, 2)
                pos = at
            if velocity:
                synth.noteon(0, pitch, velocity)
            elif pitch:
                synth.noteoff(0, pitch)
        blocks = sound[: page.n // 4800 * 4800].reshape(-1, 4800, 2)
        level = np.sqrt(np.mean(blocks**2, axis=(1, 2))).max()
        assert level > 0, name
        sound *= (10 ** (db / 20) / level) * np.sqrt([1 - pan, 1 + pan])
        master += sound
        room += sound * send
    t = np.arange(int(SR * tail)) / SR
    dark = butter(2, 5200, "low", fs=SR, output="sos")
    for ch in (0, 1):
        hall = page.rng.normal(size=len(t)) * np.exp(-6.9 / tail * t) * np.minimum(t * 45, 1)
        hall = sosfilt(dark, hall)
        hall /= np.sqrt((hall**2).sum())
        master[:, ch] += fftconvolve(room[:, ch], hall)[: page.n] * 1.15
    return sosfilt(butter(2, 28, "high", fs=SR, output="sos"), master, axis=0)


def write(path, sound):
    # Round the tallest peaks off rather than turning everything down for them.
    sound = sound / np.percentile(np.abs(sound), 99.93) * 0.72
    sound = np.tanh(sound * 1.05) / np.tanh(1.05)
    wavfile.write(path, SR, (sound / max(1, np.abs(sound).max()) * 0.94).astype(np.float32))
    print(path, f"{len(sound) / SR:.2f}s")


def overture(bank, out):
    """Candlelight. A harp thinking, a flute that has nearly remembered the tune."""
    chart = (
        "D9 Gm7 D9 Gm7 Bm G Em A D9 Bm Gm7 D/F Em G A7 A D G Bm A G D/F Em A7 D9 Gm7 D9 Gm7 Bm G Em A7"
    ).split()
    page = Page(len(chart) * BAR, 11)
    flute = {
        5: ". . . 69 _ _", 6: "74 _ _ 78 _ 76", 7: "74 _ _ _ _ .",
        9: ". . . 74 _ 76", 10: "78 _ _ _ 76 74", 11: "81 _ _ _ _ .", 12: "79 _ 78 76 _ _", 13: "74 _ _ 71 _ _", 14: "73 _ _ _ _ _",
        16: "74 _ 78 81 _ 78", 17: "79 _ _ 74 _ _", 18: "78 _ 74 83 _ 81", 19: "76 _ _ _ _ _",
        20: "79 78 76 74 _ 71", 21: "78 _ _ _ _ _", 22: "76 _ 79 83 _ 79", 23: "81 _ _ _ _ _",
        25: ". . . 74 _ _", 26: "69 _ _ _ _ .", 29: ". . . 71 _ 74", 30: "76 _ _ _ _ _",
    }
    for bar, name in enumerate(chart):
        at = bar * BAR
        a, b, c, d, e, f = CHORDS[name]
        roll = [a, c, d, e, f, e] if bar % 2 == 0 else [b, d, e, f, e + 12 if bar % 4 == 3 else f, d]
        for i, p in enumerate(roll):
            page.play("harp", at + i * STEP + 0.012 * i, p + (12 if i else 0), STEP * 3.2, 62 - 5 * (i % 3) + 6 * (i == 0), 0.012)
        if bar >= 4:
            page.play("strings", at, [c, d, f], BAR * 1.04, 44 + 8 * (16 <= bar < 24))
        if 16 <= bar < 26:
            page.play("cello", at, a + (12 if a < 36 else 0), BAR * 0.98, 60)
        if bar % 4 == 1:
            for i, p in enumerate([f + 12, e + 24, f + 24]):
                page.play("celesta", at + 0.75 + i * STEP, p, 0.9, 50 - i * 6)
        if bar in flute:
            page.tune("flute", at, flute[bar], 66, legato=0.99)
        if 16 <= bar < 24 and bar in flute:
            page.tune("clarinet", at, flute[bar], 52, -12, 0.99)
    desk = {
        "harp": (46, -20, -0.22, 0.34), "strings": (49, -28, 0.12, 0.5), "cello": (42, -27, 0.2, 0.36),
        "celesta": (8, -31, 0.38, 0.55), "flute": (73, -24, -0.06, 0.48), "clarinet": (71, -30, 0.24, 0.42),
    }
    # Let the last bar ring on over the first, so the loop has no seam.
    whole = page.n
    page.n += SR * 3
    sound = render(page, desk, bank, 2.6)
    sound[: SR * 3] += sound[whole:]
    write(out + "/overture.wav", sound[:whole])


def anthem(bank, out):
    """Bloom 0, tent 7.5, castle 19.5, cities 22.5, hush 33, golden 35.25, end 45."""
    page = Page(48.5, 524)
    play, tune = page.play, page.tune
    chart = "D G Bm A A7 D G A Bm G Em A A7 D G Bm G D/F Em A Bb C".split()
    melody = {
        0: ". . . 69 _ 74", 1: "78 _ 76 74 _ 71", 2: "74 _ _ 78 _ 76", 3: "73 _ _ 69 _ _",
        5: "74 . 78 81 . 78", 6: "79 . 83 79 . 74", 7: "76 . 73 69 71 73", 8: "74 . 78 83 . 81",
        9: "79 78 76 74 _ 71", 10: "76 _ 79 83 _ 79", 11: "81 _ _ 76 _ _", 12: "81 _ _ 79 _ _",
        13: "74 _ 78 81 _ 78", 14: "79 _ 83 86 _ 83", 15: "78 _ 74 83 _ 81", 16: "79 78 76 74 _ 79",
        17: "78 _ 81 86 _ 81", 18: "83 _ 79 76 78 79", 19: "81 _ 76 73 76 81", 20: "82 _ 77 74 77 82", 21: "84 _ 79 76 79 84",
    }
    for bar, name in enumerate(chart):
        at = bar * BAR
        a, b, c, d, e, f = CHORDS[name]
        grand = bar >= 13
        light = 5 <= bar < 9
        if bar < 4:
            play("slow", at, [c, d, f], BAR * 1.03, 70)
            play("cello", at, a + 12, BAR, 62)
            for i, p in enumerate([b, d, e, f, e + 12, f + 12]):
                play("harp", at + i * STEP, p + 12, 0.6, 66)
            if bar in melody:
                tune("flute", at, melody[bar], 74, 0, 0.99)
                tune("horn", at, melody[bar], 48, -12, 0.99)
            continue
        if bar == 4:
            # Everyone looks at the empty meadow.
            play("slow", at, [c, d, e], 1.1, 46)
            for i, p in enumerate([69, 71, 73]):
                play("pizz", at + 0.75 + i * STEP, p, 0.14, 62 + i * 7)
            continue
        for half in (0, 1):
            t, root = at + half * BAR / 2, b if half else a
            play("pizz", t, [root, root + 12], 0.22, 78 + 14 * grand)
            play("bass", t, root, 0.6, 70 + 24 * grand + 8 * (bar > 8))
            for k in (1, 2):
                play("pizz", t + k * STEP, [c, d, e], 0.12, 56 + 10 * grand)
                play("lute", t + k * STEP, [d, e, f], 0.2, 58 + 12 * grand)
        if light or bar >= 9:
            tune("flute", at, melody[bar], 80 if light else 92, 0 if not grand else 12, 0.9)
        if light:
            tune("glock", at, melody[bar], 58, 0)
        if bar >= 7:
            play("strings", at, [c, d, e, f], BAR * (0.98 if bar != 12 else 0.8), 56 + min(bar - 7, 3) * 7 if bar < 13 else 92)
            if bar != 12:
                tune("violin", at, melody[bar], 70 + min(24, (bar - 7) * 5), 0, 0.97)
        if bar in (9, 10):
            play("low", at, [a, a + 12], BAR * 0.8, 82)
            play("taiko", at, 41, 0.6, 96)
            play("taiko", at + 0.75, 43, 0.5, 74)
        if bar in (11, 12):
            # Lean in, then leave a gap just big enough for the castle to land in.
            t0 = (bar - 11) * BAR
            for k in range(12 if bar == 11 else 10):
                grow = (t0 + k * STEP / 2) / 3
                play("trem", at + k * STEP / 2, [d + 12, e + 12], STEP / 2, 34 + 24 * grow)
                play("kit", at + k * STEP / 2, 38, 0.07, 14 + 34 * grow)
                play("timpani", at + k * STEP / 2, 45, 0.11, 20 + 40 * grow)
            play("low", at, [a, b], BAR * (0.95 if bar == 11 else 0.72), 70)
        if bar == 12:
            for k, p in enumerate([69, 71, 73, 74, 76, 78, 79, 81, 83, 85, 86, 88]):
                play("violin", at + k * STEP / 2, p, 0.1, 52 + k * 3)
                play("harp", at + k * STEP / 2, p, 0.3, 66 + k * 3)
        if grand:
            tune("trumpet", at, melody[bar], 90, 0, 0.95)
            tune("horn", at, melody[bar], 98, -12, 0.98)
            play("choir", at, [d, e, f], BAR * 1.02, 88)
            play("low", at, [a, b], BAR * 0.9, 92)
            for k, (hit, v) in enumerate([(36, 100), (42, 34), (42, 44), (38, 78), (42, 34), (38, 52)]):
                play("kit", at + k * STEP, hit, 0.1, v)
            play("timpani", at, a + 12 if a < 36 else a, 0.7, 98)
            play("timpani", at + 0.75, b if b < 46 else b - 12, 0.5, 74)
            if bar in (13, 15, 17, 20):
                play("kit", at, 49, 1.2, 96 if bar == 13 else 76)
            if bar >= 15:
                for i, p in enumerate([c, d, e, f, d + 12, e + 12]):
                    play("harp", at + i * STEP, p + 12, 0.4, 78)
                play("bells", at, f + 12, 1.4, 70)
    # Bloom, castle: cymbal swells and a long gliss.
    for t in (0, 19.5, 35.25):
        play("kit", t, 49, 1.8, 74 if not t else 112)
        play("timpani", t, 38, 1.1, 90 if not t else 116)
    for i, p in enumerate([50, 54, 57, 62, 66, 69, 74, 78, 81, 86]):
        play("harp", i * 0.05, p, 1.4, 88 - i * 2)
    play("glock", 0.5, 86, 1, 62)
    # The castle, and the golden age. Everybody, on the beat.
    for t, more in ((19.5, 0), (35.25, 1)):
        play("low", t, [38, 45, 50, 57], 1.2 + more, 116 + 10 * more)
        play("bass", t, 26, 1.4 + more, 122)
        play("taiko", t, [36, 41], 1.4, 126)
        play("kit", t, 36, 0.3, 124)
        play("strings", t, [62, 66, 69, 74, 78], 1.4 + more, 108 + 14 * more)
        play("horn", t, [62, 66, 69], 1.3 + more, 112 + 12 * more)
        play("trumpet", t, [69, 74, 78][: 1 + 2 * more], 1.3, 96 + 16 * more)
        play("bells", t, [62, 74], 2.6, 108)
    # The tent. One small, very proud note.
    play("glock", 7.5, [86, 90], 0.8, 82)
    # “Once.” Two dry plucks, and a triangle that wishes it were elsewhere.
    for t, p in [(34.05, 45), (34.35, 38)]:
        play("reed", t, p, 0.13, 100, 0)
        play("pizz", t, p, 0.2, 112, 0)
    play("kit", 34.8, 81, 0.5, 54, 0)

    close = [
        ("D", "86 _ _ 81 78 81"), ("G", "83 _ 81 79 78 76"), ("D/F", "78 _ 81 86 _ 88"), ("A", "85 _ 81 76 78 81"),
    ]
    for n, (name, line) in enumerate(close):
        at = 35.25 + n * BAR
        a, b, c, d, e, f = CHORDS[name]
        play("strings", at, [c, d, e, f, d + 12], BAR, 104)
        play("choir", at, [c, d, e, f], BAR * 1.02, 108)
        play("low", at, [a, b], BAR * 0.94, 104)
        play("bass", at, a, BAR * 0.9, 104)
        play("bells", at, e + 12, 1.4, 86)
        for name2, shift, v in [("trumpet", -12, 104), ("horn", -12, 108), ("violin", 0, 104), ("flute", 0, 100)]:
            tune(name2, at, line, v, shift, 0.98)
        for i, p in enumerate([a + 12, c, d, e, f, d + 12]):
            play("harp", at + i * STEP, p + 12, 0.5, 90)
        for k, (hit, v) in enumerate([(36, 104), (42, 34), (42, 44), (38, 84), (42, 34), (38, 60)]):
            play("kit", at + k * STEP, hit, 0.1, v)
        play("timpani", at, a + 12 if a < 36 else a, 0.7, 104)
        if n in (1, 3):
            play("kit", at, 49, 1.2, 98)
    last = 41.25
    a, b, c, d, e, f = CHORDS["D"]
    for part, notes, v in [
        ("strings", [c, d, e, f, 74, 78], 106), ("choir", [c, d, e, f], 110), ("low", [a, b, 50], 106), ("bass", a, 108),
        ("trumpet", [74, 78], 100), ("horn", [62, 69], 108), ("violin", 86, 104), ("flute", 86, 96), ("bells", 74, 96),
    ]:
        play(part, last, notes, 2.95, v)
    play("kit", last, 49, 2.4, 116)
    play("kit", last, 36, 0.2, 110)
    for k in range(22):
        play("timpani", last + k * 0.125, 38, 0.12, 96 - 30 * np.sin(np.pi * k / 22))
    play("timpani", last + 2.95, 38, 0.9, 118)
    play("kit", last + 2.95, 36, 0.2, 110)
    play("low", last + 2.95, [a, b], 0.25, 112)
    play("strings", last + 2.95, [c, d, e, f, 74], 0.25, 112)
    for i, p in enumerate([50, 57, 62, 66, 69, 74, 78, 81, 86, 90, 93]):
        play("harp", last + 1.2 + i * 0.07, p, 1.2, 92)
        if i > 5:
            play("glock", last + 1.2 + i * 0.07, p, 0.8, 60)
    desk = {
        "slow": (49, -24, 0.1, 0.5), "strings": (48, -21, 0.14, 0.42), "trem": (44, -26, -0.1, 0.4), "violin": (48, -22.5, -0.3, 0.4),
        "cello": (42, -26, 0.24, 0.3), "bass": (43, -21, 0.08, 0.16), "pizz": (45, -23, -0.24, 0.26), "lute": (24, -28, 0.36, 0.2),
        "harp": (46, -24, -0.44, 0.4), "flute": (73, -25, -0.08, 0.36), "reed": (70, -22, 0.12, 0.2), "glock": (9, -29, 0.4, 0.42),
        "horn": (60, -20.5, -0.14, 0.44), "trumpet": (56, -23.5, 0.2, 0.4), "low": (57, -22, 0.26, 0.34), "choir": (52, -20.5, 0, 0.6),
        "bells": (14, -29, 0.3, 0.5), "timpani": (47, -19.5, 0.1, 0.32), "taiko": (116, -21, -0.06, 0.3), "kit": (48, -20, 0, 0.32, True),
    }
    write(out + "/anthem.wav", render(page, desk, bank, 3.0))


if __name__ == "__main__":
    overture(*sys.argv[1:3])
    anthem(*sys.argv[1:3])
