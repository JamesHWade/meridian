"""Cut the narration to picture, score it from the game's own theme and mix.

    python3 sound.py SOUNDFONT OUTPUT_FOLDER

Writes mix.wav and captions to the output folder, plus separate stems when STEMS
is set. It also writes timing.json beside this file, which tells the puppets
when to speak.
Picture times are in seconds. One bar of the Crownlands theme lasts one second.
"""

import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import butter, fftconvolve, sosfilt
from tinysoundfont import Synth

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE)]
import foley as kit  # noqa: E402  The first trailer's synthesized effects.
import lips  # noqa: E402

SR = 48000
FPS = 30
LENGTH = 29.9
N = round(SR * LENGTH)
TIME = np.arange(N) / SR
rng = np.random.default_rng(1222)

# Speaker, take, in and out points in the take, cue on screen, speed.
CUES = [
    ("fox", "fox-1-take1", 0.12, 2.40, 0.28, 1.06),
    ("fox", "fox-2-take2", 0.16, 2.20, 2.46, 1.06),
    ("fox", "fox-3-take2", 0.10, 1.95, 4.32, 1.08),
    ("fox", "fox-4-take2", 0.09, 1.72, 6.12, 1.06),
    ("fox", "fox-5-take1", 0.03, 0.86, 7.68, 1.06),
    ("fox", "fox-5-take1", 0.95, 2.05, 8.44, 1.06),
    ("fox", "fox-5-take1", 2.16, 3.12, 9.56, 1.06),
    ("fox", "fox-6-take2", 0.08, 1.76, 11.46, 1.08),
    ("fox", "fox-7-take2", 0.09, 0.88, 13.08, 1.05),
    ("fox", "fox-7-take2", 1.02, 2.28, 13.86, 1.05),
    ("owl", "owl-1-take1", 0.08, 1.56, 15.52, 1.04),
    ("badger", "badger-1-take3", 0.20, 2.24, 17.16, 1.06),
    ("fox", "fox-8-take2", 0.12, 1.56, 19.30, 1.04),
    ("fox", "burnt-2-take1", 0.0, 0.80, 22.66, 1.0),
    ("fox", "burnt-2-take1", 0.86, 1.60, 23.52, 1.0),
    ("fox", "burnt-4-take1", 0.20, 1.14, 26.58, 1.0),
    ("fox", "burnt-5-take2", 0.14, 2.22, 27.60, 1.06),
]
# Lines that meet a loud downbeat: extra music ducking, extra effects ducking and
# a lift for the voice, in decibels.
FORWARD = {8: (3, 2, 1), 9: (3.5, 3, 1.5), 12: (2, 1, 1), 13: (0, 0, -4), 14: (0, 0, 1), 15: (9, 7, 2.5), 16: (6, 2, 2)}
# A cough is no phoneme, but the mouth still has to do it. Times are in the take.
COUGHS = {13: [("COUGH", 0.0, 0.12), ("WHEEZE", 0.12, 0.25), ("COUGH", 0.26, 0.35), ("WHEEZE", 0.35, 0.5)]}
CAPTIONS = [
    ("This is your side project.", 0),
    ("It’s… mostly grass.", 1),
    ("But finish one task…", 2),
    ("Ooh! A tent!", 3),
    ("Keep going, and it’s a village. A town!", 4, 6),
    ("Who ordered a castle?", 7),
    ("Got agents? Send them out at dawn.", 8, 9),
    ("OWL: Did you run the tests?", 10),
    ("BADGER: …Define “run.”", 11),
    ("FOX: Raise a wonder!", 12),
    ("[Explosion]", 20.98, 21.9),
    ("FOX: [coughs] …Ship it.", 13, 14),
    ("FOX: Meridian.", 15),
    ("Put your to-do list on the map.", 16),
]


def db(value):
    return 10 ** (value / 20)


def decode(path, channels, *filters):
    chain = ["-af", ",".join(filters)] if filters else []
    raw = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", path, *chain, "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, np.float32).astype(float).reshape(-1, channels)


def ramp(length, up, down):
    env = np.ones(length)
    a, b = round(up * SR), round(down * SR)
    env[:a] = np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    env[length - b :] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return env


def lay(track, sound, when, gain=1.0):
    i = round(when * SR)
    sound = sound[max(0, -i) :]
    i = max(0, i)
    part = sound[: max(0, len(track) - i)]
    track[i : i + len(part)] += gain * part


# Narration ------------------------------------------------------------------


def narration():
    voices = {who: np.zeros(N) for who in ("fox", "owl", "badger")}
    ends = []
    for who, take, a, b, start, speed in CUES:
        trim = f"atrim={a}:{b},asetpts=PTS-STARTPTS"
        clip = decode(HERE / "voice" / f"{take}.mp3", 1, trim, "highpass=f=75", f"atempo={speed}")[:, 0]
        clip = clip * ramp(len(clip), 0.012, 0.06)
        # Level each line by its loud syllables, so whispers and shouts sit together.
        level = np.sqrt(np.maximum(0, uniform_filter1d(clip**2, round(0.05 * SR))))
        clip *= db(-17.5) / np.percentile(level, 88)
        lay(voices[who], clip, start)
        ends.append(start + len(clip) / SR)
    for who, voice in voices.items():
        # Round off plosives with a little look-ahead.
        peaks = maximum_filter1d(abs(voice), round(0.016 * SR))
        voice *= uniform_filter1d(np.minimum(1, (0.36 / np.maximum(peaks, 1e-3)) ** 0.7), round(0.012 * SR))
    return voices, ends


def mouths(voices):
    """The shape of each mouth on every frame. See lips.py."""
    known = json.loads((HERE / "phones.json").read_text())
    said = {who: [] for who in voices}
    for i, (who, take, a, b, start, speed) in enumerate(CUES):
        for name, p, q in COUGHS.get(i, known[take]):
            if q > a and p < b:
                said[who].append((name, start + (max(p, a) - a) / speed, start + (min(q, b) - a) / speed))
    return {who: lips.shapes(said[who], voice, SR, LENGTH, FPS) for who, voice in voices.items()}


# Music ----------------------------------------------------------------------

# Whole bars of the game's theme: picture second, bar in the recording, length,
# gain in decibels. The meadow opens on its solo introduction, the castle lands
# on a cadence, the explosion leaves a hole, and the title uses the recording's own
# last chord.
EDIT = [
    (0, 0, 10, -1.5),
    (10, 11, 1.46, 0),
    (12.96, 13.96, 2.46, 0),
    (15.42, 23, 1.38, -4),
    (19, 20, 2, 0.5),
    (24.4, 12, 2, 1.5),
    (26.4, 81, 3.5, 2),
]
PICKUP = 0.395  # The recording's first downbeat.


def theme():
    source = decode(HERE / "../../public/audio/crownlands.mp3", 2)
    track = np.zeros((N, 2))
    for at, bar, length, gain in EDIT:
        a = round((PICKUP + bar - 0.02) * SR)
        clip = source[a : a + round((length + 0.05) * SR)].copy()
        clip *= ramp(len(clip), 0.02 if at else 0.3, 0.05)[:, None]
        lay(track, clip, at - 0.02, db(gain))
    return track


notes = {}


def play(name, start, pitches, length, velocity):
    for p in pitches if isinstance(pitches, (list, tuple)) else [pitches]:
        notes.setdefault(name, []).extend(
            [(round(start * SR), p, velocity), (min(N - 1, round((start + length) * SR)), p, 0)]
        )


def arrangement():
    """Trailer percussion and brass, in time and in key with the recording."""
    drum, tap, snare, crash, hat = 41, 45, 38, 49, 42
    # The first tent gets a tiny fanfare.
    play("timpani", 6, 38, 0.5, 78)
    for i, p in enumerate([74, 78, 81, 86]):
        play("glock", 6.02 + i * 0.075, p, 0.5, 92 - 5 * i)
    # A frame drum drives the building montage.
    for bar in range(7, 11):
        lift = (bar - 7) * 9
        for i, (d, v) in enumerate([(drum, 88), (hat, 40), (tap, 60), (drum, 78), (tap, 56), (tap, 66)]):
            play("kit", bar + i / 6, d, 0.12, min(120, v + lift))
        play("plucks", bar, [[43, 55], [45, 57], [38, 50], [45, 57]][bar - 7], 0.4, 92 + 4 * (bar - 7))
        play("strings", bar, [[55, 62, 67], [57, 64, 69], [57, 62, 66], [57, 61, 64]][bar - 7], 0.95, 52 + lift)
    for i in range(12):
        play("kit", 10.5 + i / 24, snare, 0.04, 42 + 6 * i)
    for i in range(14):
        play("timpani", 10.4 + i * 0.6 / 14, 45, 0.05, 50 + 4 * i)
    # The castle lands, and everything stops.
    play("timpani", 11, [38, 45], 0.7, 125)
    play("kit", 11, [36, crash], 0.6, 122)
    play("strings", 11, [50, 57, 62, 66, 74], 0.34, 120)
    play("brass", 11, [50, 57, 62, 66], 0.34, 118)
    play("bass", 11, 26, 0.5, 120)
    # Dispatch: a hunting call as the fleet leaves.
    for bar in (13, 14):
        for i, (d, v) in enumerate([(drum, 100), (hat, 50), (tap, 72), (drum, 90), (tap, 66), (tap, 76)]):
            play("kit", bar + i / 6, d, 0.12, v)
    for t, p, d in [(14, 57, 0.15), (14.167, 62, 0.15), (14.333, 66, 0.15), (14.5, 69, 0.46), (15, 74, 0.36)]:
        play("horn", t, [p, p - 12], d, 112)
    play("kit", 14, crash, 0.5, 88)
    play("timpani", 14, 45, 0.5, 90)
    play("timpani", 15, 38, 0.36, 104)
    # The review desk: one low note, held a little too long.
    play("tremolo", 15.5, [38, 45], 1.26, 58)
    # The wonder climbs a borrowed flat sixth into the reveal.
    for t, root, chord in [(19, 34, [58, 62, 65]), (20, 33, [57, 61, 64, 67])]:
        play("timpani", t, root + 12, 0.8, 104)
        play("bass", t, root, 0.9, 104)
        play("strings", t, chord, 0.97, 88 if t == 19 else 102)
        play("horn", t, [chord[0], chord[2]], 0.9, 80 if t == 19 else 98)
        play("kit", t + 0.5, [36], 0.1, 88)
        play("timpani", t + 0.5, root + 12, 0.4, 96)
    # The crown will not sit still. The roll climbs too fast to be good news.
    for i in range(16):
        play("timpani", 20.4 + i * 0.6 / 16, 45, 0.05, 46 + 4 * i)
        play("kit", 20.4 + i * 0.6 / 16, snare, 0.04, 34 + 5 * i)
    for bar, root, chord, tune in [
        (24.4, 38, [57, 62, 66], [(0, 74, 0.32), (0.333, 78, 0.15), (0.5, 81, 0.48)]),
        (25.4, 43, [59, 62, 67], [(0, 83, 0.32), (0.333, 81, 0.15), (0.5, 79, 0.15), (0.667, 78, 0.15), (0.833, 76, 0.15)]),
    ]:
        play("timpani", bar, root, 0.8, 120)
        play("kit", bar, [36, crash], 0.6, 114 if bar < 25 else 92)
        play("bass", bar, root - 12, 0.95, 112)
        play("strings", bar, chord + [chord[1] + 12], 0.97, 108)
        play("brass", bar, chord, 0.7, 98)
        for t, p, d in tune:
            play("horn", bar + t, p - 12, d, 108)
            play("whistle", bar + t, p, d, 96)
        for i, (d, v) in enumerate([(drum, 104), (hat, 56), (tap, 78), (drum, 94), (tap, 70), (tap, 82)]):
            play("kit", bar + i / 6, d, 0.12, v)
    # A bassoon has a view on the matter.
    play("reed", 24.14, 45, 0.08, 92)
    play("reed", 24.25, 38, 0.11, 98)
    # Title.
    play("timpani", 26.4, [38, 45], 1.2, 122)
    play("kit", 26.4, [36, crash], 1.0, 116)
    play("bass", 26.4, 26, 1.6, 112)
    play("strings", 26.4, [50, 57, 62, 66, 74], 1.9, 104)
    play("brass", 26.4, [50, 57, 62], 1.1, 96)
    for i, p in enumerate([50, 57, 62, 66, 69, 74, 78, 81, 86, 90]):
        play("harp", 26.42 + i * 0.05, p, 0.8, 96 - 2 * i)
    for t, p in [(27.4, 74), (27.57, 78), (27.73, 81), (27.9, 86)]:
        play("glock", t, p, 0.7, 62)


# Program, loudest 100 ms in decibels, stereo position, hall send.
DESK = {
    "plucks": (45, -25, -0.25, 0.18),
    "bass": (32, -23, 0.0, 0.06),
    "whistle": (73, -25, -0.1, 0.25),
    "reed": (70, -21, 0.15, 0.22),
    "glock": (9, -25, 0.35, 0.35),
    "strings": (48, -20.5, 0.1, 0.28),
    "tremolo": (44, -25, 0.0, 0.3),
    "horn": (60, -19.5, -0.15, 0.32),
    "brass": (61, -22, 0.2, 0.28),
    "timpani": (47, -17.5, 0.08, 0.2),
    "harp": (46, -24, -0.4, 0.3),
    "kit": (0, -17.5, 0.0, 0.14),
}


def hall(send, seconds=1.7, decay=4.2):
    wet = np.zeros((N, 2))
    for ch in (0, 1):
        t = np.arange(round(seconds * SR)) / SR
        tail = rng.normal(size=len(t)) * np.exp(-decay * t) * np.minimum(t * 40, 1)
        tail[t < 0.02] = 0
        tail = sosfilt(butter(2, (220, 6800), "bandpass", fs=SR, output="sos"), tail)
        wet[:, ch] = fftconvolve(send[:, ch], tail / np.linalg.norm(tail))[:N]
    return wet


def orchestra(bank):
    arrangement()
    dry, send = np.zeros((N, 2)), np.zeros((N, 2))
    for name, (program, loud, pan, room) in DESK.items():
        synth = Synth(gain=-10, samplerate=SR)
        synth.program_select(0, synth.sfload(bank), 0, program, name == "kit")
        sound, pos = np.zeros((N, 2)), 0
        for end, pitch, velocity in sorted(notes[name] + [(N, 0, 0)], key=lambda e: (e[0], e[2])):
            if end > pos:
                sound[pos:end] = np.frombuffer(synth.generate(end - pos), np.float32).reshape(-1, 2)
                pos = end
            if velocity:
                synth.noteon(0, pitch, velocity)
            else:
                synth.noteoff(0, pitch)
        level = np.sqrt(np.mean(sound[: N // 4800 * 4800].reshape(-1, 4800, 2) ** 2, axis=(1, 2))).max()
        sound *= db(loud) / level * np.sqrt([1 - pan, 1 + pan])
        dry += sound
        send += sound * room
    return dry, send


# Effects --------------------------------------------------------------------


def chirp(freq, amp):
    t = kit._seconds(0.11)
    sweep = freq * (1 + 0.16 * np.sin(np.pi * t / 0.11))
    return amp * np.sin(2 * np.pi * np.cumsum(sweep) / SR) * np.sin(np.pi * t / 0.11) ** 1.5


def cricket(amp):
    t = kit._seconds(0.42)
    pulses = np.maximum(0, np.sin(2 * np.pi * 27 * t)) ** 2 * (np.sin(2 * np.pi * 4.8 * t) > -0.2)
    return amp * np.sin(2 * np.pi * 4350 * t) * pulses * kit._fade(len(t), 0.03, 0.05)


def explosion(put):
    """A crack, a body that falls in pitch, a long tail, and ringing ears."""
    t = kit._seconds(2.4)
    body = np.sin(2 * np.pi * np.cumsum(34 + 62 * np.exp(-t * 7)) / SR) * np.exp(-t * 2.6)
    roar = kit._noise(2.4, 40, 620) * np.exp(-t * 2.4)
    crack = kit._noise(2.4, 700, 9000) * np.exp(-t * 15)
    sound = np.tanh(2.6 * (1.15 * body + 1.0 * roar + 0.8 * crack))
    put(sound * kit._fade(len(t), 0.001, 0.4), 21, 0.95, room=0.3)
    put(kit._thud(1.4, 1.3, 40), 21.0, room=0.3)
    t = kit._seconds(1.5)
    put(np.sin(2 * np.pi * 3150 * t) * np.exp(-t * 2.3) * np.minimum(1, t * 6), 21.12, 0.026)


def effects(builds):
    bus, wet = np.zeros((2, N)), np.zeros((2, N))

    def put(sound, when, gain=1.0, pan=0.0, room=0.12):
        kit._mix(bus, sound, when, gain=gain, pan=pan, wet=room, reverb=wet)

    # An empty meadow, with a tumbleweed for company.
    air = kit._noise(6.4, 140, 900) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.23 * kit._seconds(6.4)))
    put(air * kit._fade(len(air), 0.25, 0.9), 0, 0.03, -0.1)
    for t, f, pan in [(0.35, 3100, -0.6), (0.5, 3500, -0.6), (1.62, 2800, 0.7), (1.76, 3300, 0.7), (1.9, 2900, 0.7)]:
        put(chirp(f, 0.045), t, pan=pan)
    for i in range(7):
        put(kit._paper_whoosh(0.2, 0.11), 2.42 + i * 0.27, pan=-0.75 + 0.25 * i)
    put(cricket(0.05), 4.02, pan=0.55)
    # The first task.
    put(kit._paper_whoosh(0.42, 0.16), 4.42, pan=0.35)
    put(kit._wood_tap(0.15, 0.34, 1.3), 5.7, pan=0.15)
    put(kit._bell(1108.73, 0.6, 0.2, 0.32), 5.76, pan=0.2, room=0.24)
    put(kit._puff(0.34, 0.75), 5.98, pan=0.2)
    put(kit._thud(0.4, 0.5, 92), 6.02, pan=0.2)
    put(kit._paper_whoosh(0.3, 0.3), 5.92, pan=0.2)
    # Every new district lands with its own knock, rising in pitch.
    for i, t in enumerate(builds):
        u = i / len(builds)
        pan = 0.55 * np.sin(i * 2.4)
        put(kit._thud(0.42, 0.42 + 0.3 * u, 88 - 26 * u), t, pan=pan)
        put(kit._wood_tap(0.34, 0.2 + 0.12 * u, 0.9 + 0.4 * u), t + 0.012, pan=pan)
        put(kit._puff(0.3, 0.2), t + 0.03, pan=pan)
        put(kit._bell(587.33 * 2 ** ([0, 2, 4, 7, 9][i % 5] / 12 + i // 5 * 0.5), 0.3, 0.05, 0.16), t, pan=-pan)
    for i in range(20):
        t = 7.15 + i * 0.19
        put(kit._wood_tap(0.12, 0.07 + 0.03 * (i % 3 == 0), 1.35), t, pan=0.8 * np.sin(i * 1.9))
    # One castle, unrequested.
    put(kit._air_whoosh(0.7, 0.42, 900, 160), 10.36)
    put(kit._thud(1.3, 1.15, 46), 11, room=0.3)
    put(kit._rumble(1.0, 0.3), 10.94)
    put(kit._puff(0.6, 0.6), 11.03, room=0.25)
    for t, f, pan in [(11.3, 1.2, 0.5), (11.41, 1.35, 0.55), (12.72, 1.3, -0.4), (12.86, 1.4, -0.35)]:
        put(kit._wood_tap(0.16, 0.12, f), t, pan=pan, room=0.2)
    # Morning dispatch.
    put(kit._paper_whoosh(0.4, 0.26), 12.86)
    put(kit._wood_tap(0.15, 0.34, 1.3), 13.94, pan=0.2)
    for i, t in enumerate([14.02, 14.18, 14.34]):
        gust = kit._moving_mono(kit._air_whoosh(1.0, 0.4, 220 + 90 * i, 900 + 260 * i), -0.5 + 0.4 * i, 0.9 - 0.5 * i)
        put(gust, t)
        put(kit._paper_whoosh(0.3, 0.2), t)
    # The review desk. Somewhere, a lantern creaks.
    put(kit._ship_creak(0.8, 0.12), 15.5, pan=-0.3)
    put(kit._ship_creak(0.5, 0.07), 16.35, pan=-0.2)
    put(cricket(0.06), 16.84, pan=0.5)
    put(cricket(0.045), 18.62, pan=0.5)
    # A wonder in three steps, then the cloth comes off.
    for i, t in enumerate([19.0, 19.5, 20.0]):
        put(kit._thud(0.6, 0.72 + 0.1 * i, 70 - 6 * i), t, room=0.2)
        put(kit._wood_tap(0.4, 0.26, 0.9 + 0.15 * i), t + 0.02, pan=0.2 * i - 0.2)
        put(kit._puff(0.32, 0.3), t + 0.03)
    put(kit._air_whoosh(0.95, 0.4, 200, 2300), 20.12)
    for i in range(11):
        put(kit._wood_tap(0.12, 0.1 + 0.018 * i, 1.5 - 0.05 * i), 20.3 + 0.7 * (i / 11) ** 0.8, pan=0.3 * (-1) ** i)
    put(kit._ship_creak(0.6, 0.3), 20.4, pan=0.2)
    explosion(put)
    # What is left of it lands, one piece at a time.
    for i in range(15):
        u = i / 15
        t = 21.42 + 1.05 * u**1.4 + 0.03 * np.sin(i * 7)
        put(kit._wood_tap(0.2, 0.34 * (1 - u) + 0.04, 0.8 + 0.5 * rng.random()), t, pan=1.5 * rng.random() - 0.75, room=0.22)
    # A cog rolls away and settles.
    for i in range(9):
        put(kit._bell(1480 + 24 * i, 0.16, 0.05, 0.05), 22.0 + 0.36 * (1 - 0.8**i), pan=0.3 + 0.04 * i, room=0.2)
    crackle = np.zeros(round(8.6 * SR))
    for at in np.sort(rng.random(130)) * 8.4:
        tick = kit._noise(0.006, 1800, 7800) * np.exp(-np.arange(round(0.006 * SR)) / 60)
        k = round(at * SR)
        crackle[k : k + len(tick)] += tick * rng.uniform(0.05, 0.4)
    put(crackle * np.interp(np.arange(len(crackle)) / SR, [0, 0.6, 3, 3.3, 8, 8.6], [0, 0.34, 0.34, 0.1, 0.1, 0]), 21.3, 0.8, 0.25)
    # Two blinks, and the cough's own little cloud.
    put(kit._pluck(520, 0.09, 0.075), 21.54, room=0.05)
    for t in (21.79, 21.98):
        put(kit._pluck(880, 0.05, 0.05), t, room=0.05)
    put(kit._air_whoosh(0.6, 0.16, 300, 900), 21.98)
    put(kit._puff(0.3, 0.22), 22.68)
    put(kit._puff(0.22, 0.12), 22.94)
    # It ships.
    put(kit._compass_impact(1.7, 0.75), 24.4, room=0.26)
    put(kit._glint(0.8, 0.22), 24.52, pan=0.2, room=0.25)
    for i, (t, pan) in enumerate([(24.42, -0.5), (24.82, 0.55), (25.22, -0.1), (25.66, 0.4)]):
        put(kit._firework(1.3, 0.42, np.random.default_rng(400 + i)), t, pan=pan)
    # Title.
    put(kit._air_whoosh(0.5, 0.3, 200, 1500), 26.02)
    put(kit._compass_impact(1.9, 0.62), 26.4, room=0.26)
    # The map is still on fire.
    put(kit._air_whoosh(0.34, 0.26, 420, 1500), 29.12, pan=0.25)
    return (bus + 0.42 * wet).T


# Mix ------------------------------------------------------------------------


def ride(spans, gains, before=0.16, after=0.3):
    """A fader, in decibels, that reaches each line's gain as the line starts."""
    move = np.zeros(N)
    for (a, b), gain in zip(spans, gains, strict=True):
        env = np.interp(TIME, [a - before, a, b, b + after], [0, 1, 1, 0])
        env = gain * env * env * (3 - 2 * env)
        move = np.where(abs(env) > abs(move), env, move)
    return db(move)[:, None]


def stamp(seconds):
    ms = round(seconds * 1000)
    return f"00:00:{ms // 1000:02d},{ms % 1000:03d}"


def main(bank, out):
    out.mkdir(parents=True, exist_ok=True)
    plan = json.loads((HERE / "builds.json").read_text())
    voices, ends = narration()
    (HERE / "timing.json").write_text(json.dumps({"length": LENGTH, "mouths": mouths(voices)}) + "\n")
    spans = [(cue[4], end) for cue, end in zip(CUES, ends, strict=True)]
    for (who, take, *_), (a, b) in zip(CUES, spans, strict=True):
        print(f"{a:6.2f} {b:6.2f}  {who:7s}{take}")

    dry, send = orchestra(bank)
    music = theme()
    # Carry the room over each hard stop, so silence arrives without a click.
    extra = [FORWARD.get(i, (0, 0, 0)) for i in range(len(CUES))]
    score = (music * db(1.5) + dry * db(-1) + hall(send + music * 0.1)) * ride(spans, [-6.5 - x[0] for x in extra])
    fx = effects([t for _, t in plan]) * db(-3) * ride(spans, [-5 - x[1] for x in extra])
    voice = sum(voices.values())
    close = np.repeat(voice[:, None], 2, axis=1) * db(3.2) * ride(spans, [x[2] for x in extra], 0.04, 0.04)
    close += hall(close * 0.05, 0.6, 9)

    mix = score + fx + close
    mix = sosfilt(butter(2, 32, "highpass", fs=SR, output="sos"), mix, axis=0)
    mix *= np.interp(TIME, [0, 0.03, LENGTH - 0.5, LENGTH - 0.02], [0, 1, 1, 0])[:, None]
    # Bring the programme to web loudness, then hold the peaks.
    wavfile.write(out / "raw.wav", SR, mix.astype("float32"))
    report = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", out / "raw.wav", "-af", "ebur128", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    ).stderr  # fmt: skip
    loud = float(report.rsplit("I:", 1)[1].split()[0])
    mix *= db(-14 - loud + 0.4)
    peaks = maximum_filter1d(abs(mix).max(axis=1), round(0.01 * SR))
    hold = uniform_filter1d(np.minimum(1, 0.84 / np.maximum(peaks, 1e-3)), round(0.008 * SR))
    print("Loudness before", loud, "LUFS. Deepest limiting", round(-20 * np.log10(hold.min()), 1), "dB")
    (out / "raw.wav").unlink()
    stems = [("score", score), ("effects", fx), ("voice", close)] if os.environ.get("STEMS") else []
    for name, stem in [("mix", mix * hold[:, None]), *stems]:
        wavfile.write(out / f"{name}.wav", SR, stem.astype("float32"))
    # A caption covers whole lines, or literal seconds where nobody speaks.
    said = []
    for text, first, *last in CAPTIONS:
        if isinstance(first, float):
            said.append((text, first, last[0]))
        else:
            said.append((text, spans[first][0], spans[last[0] if last else first][1] + 0.25))
    lines = []
    for i, (text, a, b) in enumerate(said):
        after = said[i + 1][1] if i + 1 < len(said) else LENGTH
        lines.append(f"{i + 1}\n{stamp(a)} --> {stamp(min(b, after - 0.05))}\n{text}\n")
    (out / "Meridian-Mostly-Grass.srt").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
