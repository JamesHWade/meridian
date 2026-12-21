"""The Smallest Typo. A 30-second jig for the fox and his decidedly overqualified telescope."""

from collections import defaultdict
import sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve
from tinysoundfont import Synth

SR = 48000
N = SR * 30
rng = np.random.default_rng(524)
part = defaultdict(list)


def play(name, start, pitch, length, velocity):
    """All times in seconds. There are two dotted quarter notes in a second."""
    start = max(0, start + rng.normal(0, 0.003))
    for p in pitch if isinstance(pitch, (tuple, list)) else [pitch]:
        for t, vel in [(start, velocity), (start + length, 0)]:
            part[name].append((round(t * SR), p, vel))


# Voicings from the bottom up, normally a root and a fifth below an open triad.
chords = {
    "D": (38, 45, 54, 57, 62, 66),
    "G": (31, 43, 55, 59, 62, 67),
    "A": (33, 40, 52, 57, 61, 69),
    "B": (35, 42, 54, 59, 62, 66),
    "Em": (40, 47, 55, 59, 64, 67),
    "D/F": (30, 42, 54, 57, 62, 66),
    "A7": (33, 45, 55, 57, 61, 64),
    "F": (30, 42, 53, 58, 61, 65),
    "Bb": (34, 41, 53, 58, 62, 65),
    "C": (36, 43, 55, 60, 64, 67),
    "Gm": (31, 43, 55, 58, 62, 67),
}
# A pickup, the woodwind theme, the answering phrase on the high seas, then a
# borrowed flat sixth over the caldera. The two empty bars leave room for the gull.
chart = "D D G A D A B G D/F A7 D G B A D G Em A Bb A7 - - A D G A D G D -".split()
melody = [
    "69 . 74 78 . 76",
    "74 _ . . . .",
    "71 . 74 79 . 78",
    "76 . 73 69 71 73",
    "74 _ 78 81 _ 78",
    "76 _ 73 69 71 73",
    "74 . 78 83 _ 81",
    "79 78 76 74 . 71",
    "69 74 76 78 _ 74",
    "76 _ 73 69 71 73",
    "74 _ 78 81 . 86",
    "83 _ 81 79 78 76",
    "78 _ 74 71 . 74",
    "76 _ _ 69 71 73",
    "74 _ 76 78 _ 81",
    "83 _ 81 79 . 74",
    "76 78 79 83 _ 86",
    "85 _ 81 76 78 81",
    "82 _ 81 77 _ 74",
    "73 _ 76 81 . .",
    ". . . . . .",
    ". . . . . .",
    ". . . 69 71 73",
    "74 _ 78 81 _ 78",
    "79 _ 83 86 . 83",
    "81 _ 76 73 76 81",
    "86 _ _ _ . 81",
    "83 _ 81 79 78 76",
    "74 _ _ _ _ _",
    ". . . . . .",
]
for sec, (name, tune) in enumerate(zip(chart, melody, strict=True)):
    if name == "-":
        continue
    notes = tune.split()
    a, b, c, d, e, f = chords[name]
    final = sec == 28
    dawn = sec < 4
    big = sec >= 14
    short = sec in [1, 19]
    start = 0.5 if sec == 22 else 0
    for i, token in enumerate(notes):
        if not token.isdigit():
            continue
        p = int(token)
        when = sec + i / 6
        span = 1
        while i + span < 6 and notes[i + span] == "_":
            span += 1
        dur = (span - 0.13) / 6
        if final:
            dur = 1.18
        v = [98, 73, 84, 94, 78, 83][i] + (5 if big else 0)
        play("whistle", when, p, dur * 0.97, v)
        if not dawn and (sec < 10 or big):
            play("reed", when + 0.007, p - 12, dur * 0.92, v - 5)
        if sec in (4, 6, 8, 10, 11, 12, 13) or big:
            play("fiddle", when - 0.013, p, dur, v - 6)
        if i == 0 and sec in (0, 4, 6, 9, 10, 12, 14, 16, 23, 24, 26, 28):
            play("glock", when, p, 0.36, 85)
        if i in (0, 3) and big and sec != 22:
            play("horn", when - 0.018, p - 12, (1.06 if final else dur + 0.04), v - 3)
    if not dawn and sec != 22:
        play(
            "strings",
            sec - 0.015,
            [c, d, e],
            1.24 if final else (0.77 if short else 0.93),
            79 if big else 63,
        )
    if final:
        play("bass", sec, a, 1.25, 114)
        play("plucks", sec, [a, c, d, e], 0.7, 95)
        play("timpani", sec, a + 12, 0.9, 96)
        play("kit", sec, 36, 0.2, 106)
        play("kit", sec, 49, 0.45, 82)
        continue
    for half in (0, 0.5):
        if half < start or (sec == 1 and half):
            continue
        t = sec + half
        root = a if not half else b
        play("plucks", t, [root, root + 12], 0.24, 106 if not half else 87)
        if not dawn:
            play("bass", t, root, 0.28, 101 if not half else 86)
        if sec != 19 or not half:
            play("plucks", t + 1 / 3, [c, d, e], 0.112, 78 + 9 * big)
            if not dawn:
                for j, n in enumerate([c, d, e, f]):
                    play("lute", t + 1 / 3 + j * 0.009, n, 0.118, 80 + int(rng.integers(-8, 8)))
        if not dawn:
            play("kit", t, 36 if not half else 38, 0.115, 91 if not half else 64)
            if sec >= 6:
                play("kit", t + 1 / 3, 54, 0.09, 61 if not half else 75)
                play("kit", t + 1 / 6, 42, 0.06, 49)
        if sec in (4, 8, 10, 14, 16, 18, 23, 26) and not half:
            play("timpani", t - 0.009, a + 12, 0.63, 92)
            play("kit", t, 49, 0.35, 65 if sec < 14 else 86)
        if sec in (7, 9, 12, 15, 17, 25, 27):
            play("counter", t - 0.012, [c, d, e][int(half * 2)] + 12, 0.38, 74)
    if sec in (3, 9, 13, 17, 25):
        for j in range(5):
            play("kit", sec + 0.5 + j / 10, 38, 0.064, 37 + j * 10)
    if sec in (2, 3, 5, 7, 11, 13, 15, 17, 22, 24, 25, 26, 27):
        roll = [c, d, e, f, d + 12, e + 12] if sec % 2 else [e + 12, d + 12, f, e, d, c]
        for i, n in enumerate(roll):
            if i / 6 >= start:
                play("harp", sec + i / 6, n, 0.235, 75 + (i % 3 == 0) * 13)

for i, p in enumerate([50, 57, 62, 66, 69, 74, 78, 81, 86, 90]):
    play("harp", 28 + i * 0.064, p, 0.49, 92 - i * 2)
play("glock", 28.58, 86, 0.6, 75)
# bassoon double-take
for t, n in [(20.01, 45), (20.265, 38)]:
    play("reed", t, n, 0.118, 100)
    play("plucks", t, n, 0.22, 111)

# Render sections separately so levels and seating are independent of the bank.
# Values are program, loudest 100ms RMS in dB, stereo position, hall send.
desk = {
    "plucks": (45, -21, -0.29, 0.17),
    "bass": (32, -21, 0.02, 0.05),
    "whistle": (73, -22.5, -0.08, 0.24),
    "reed": (70, -25, 0.14, 0.20),
    "counter": (71, -29, 0.40, 0.24),
    "fiddle": (40, -26, -0.21, 0.21),
    "glock": (9, -32, 0.39, 0.33),
    "strings": (48, -24, 0.12, 0.25),
    "horn": (60, -23.5, -0.10, 0.30),
    "timpani": (47, -22, 0.12, 0.16),
    "lute": (25, -24, 0.32, 0.10),
    "harp": (46, -25, -0.47, 0.28),
    "kit": (0, -19, 0.01, 0.10),
}
master = np.zeros((N, 2))
room = np.zeros((N, 2))
for name, (program, db, pan, send) in desk.items():
    synth = Synth(gain=-10, samplerate=SR)
    sf = synth.sfload(sys.argv[1])
    synth.program_select(0, sf, 0, program, name == "kit")
    pos = 0
    sound = np.zeros((N, 2))
    for end, n, vel in sorted(part[name] + [(N, 0, 0)]):
        if end > pos:
            sound[pos:end] = np.frombuffer(synth.generate(end - pos), np.float32).reshape(-1, 2)
        if vel:
            synth.noteon(0, n, vel)
        else:
            synth.noteoff(0, n)
        pos = end
    level = np.sqrt(np.mean(sound.reshape(-1, SR // 10, 2) ** 2, axis=(1, 2))).max()
    assert level > 0, name
    sound *= (10 ** (db / 20) / level) * np.sqrt([1 - pan, 1 + pan])
    master += sound
    room += sound * send

for ch in (0, 1):
    t = np.arange(SR * 2) / SR
    response = rng.normal(size=len(t)) * np.exp(-4.4 * t) * np.minimum(t * 36, 1)
    response[t < 0.023] = 0
    response = sosfilt(butter(2, (240, 6500), "bandpass", fs=SR, output="sos"), response)
    response /= np.linalg.norm(response)
    master[:, ch] += fftconvolve(room[:, ch], response)[:N]
master = sosfilt(butter(2, 37, "highpass", fs=SR, output="sos"), master, axis=0)
master *= np.interp(
    np.arange(N) / SR,
    [0, 0.008, 3.8, 4, 19.9, 20, 20.4, 21.1, 22.3, 22.5, 28.6, 29.96],
    [0, 1.21, 1.21, 1, 1, 0.91, 0.79, 0.05, 0.05, 1, 1, 0],
)[:, None]
master = np.tanh(master * 1.65)
wavfile.write(sys.argv[2], SR, np.int16(30000 * master / np.max(np.abs(master))))
