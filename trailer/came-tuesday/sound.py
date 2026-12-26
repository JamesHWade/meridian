"""Audio mix, unified lip-sync timing, and captions for Came Tuesday (46.0s).

Follows one project (`my-app`) cleanly from empty grass -> tent -> castle ->
living streets & Focus Sanctuary -> Morning Dispatch & Review Desk ->
Tuesday siege -> fix & sunbreak -> Harbor Standing -> Wonder explosion ->
Golden Age -> Meridian title.

    uv run --offline --with numpy --with scipy python3 sound.py OUTPUT_FOLDER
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

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "mostly-grass")]
import foley as kit  # noqa: E402
import lips  # noqa: E402

SR = 48000
FPS = 30
LENGTH = 46.0
N = round(SR * LENGTH)
FRAMES = round(LENGTH * FPS)
TIME = np.arange(N) / SR
rng = np.random.default_rng(20261226)

LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-"
MOST = 1.2

# (speaker, source, key_or_take, trim_a, trim_b, cue_start, speed)
CUES = [
    # Act 1: Clear premise — your side project starts as grass, tasks build a castle
    ("tolliver", "grass", "fox-1-take1", 0.12, 2.40, 0.25, 1.06),
    ("tolliver", "grass", "fox-2-take2", 0.16, 2.20, 2.44, 1.06),
    ("tolliver", "grass", "fox-3-take2", 0.10, 1.95, 4.38, 1.08),
    ("tolliver", "grass", "fox-4-take2", 0.09, 1.72, 6.14, 1.06),
    ("tolliver", "grass", "fox-5-take1", 0.03, 0.86, 7.70, 1.06),
    ("tolliver", "grass", "fox-5-take1", 0.95, 2.05, 8.48, 1.06),
    ("tolliver", "grass", "fox-5-take1", 2.16, 3.12, 9.60, 1.06),
    ("tolliver", "prologue", "Who ordered a castle?", 0.0, None, 11.24, 1.08),
    ("ashlar", "prologue", "Nobody. It adds up.", 0.0, None, 12.96, 1.10),
    # (14.80 - 18.80: Walk the Streets + Focus Sanctuary — pure visual & musical showcase)
    # Act 3: Morning Dispatch & Review Desk
    ("tolliver", "grass", "fox-7-take2", 0.09, 0.88, 18.96, 1.05),
    ("tolliver", "grass", "fox-7-take2", 1.02, 2.28, 19.76, 1.05),
    ("maud", "grass", "owl-1-take1", 0.08, 1.56, 21.74, 1.04),
    ("ashlar", "prologue", "It will stand.", 0.0, None, 23.48, 1.00),
    # Act 4: Came Tuesday — real repo threats put `my-app` under siege, then fix & sunbreak
    ("hartley", "prologue", "And then, as it must to every great work, came Tuesday.", 0.0, None, 25.10, 1.11),
    # (29.88 - 33.40: Fix & merge PR -> Golden Sunbreak -> Harbor & World Standing)
    # Act 5: Raise a wonder -> Explosion -> "...Ship it." -> Golden Age -> Title
    ("tolliver", "grass", "fox-8-take2", 0.12, 1.56, 33.68, 1.04),
    ("tolliver", "grass", "burnt-2-take1", 0.0, 0.80, 36.96, 1.00),
    ("tolliver", "grass", "burnt-2-take1", 0.86, 1.60, 37.82, 1.00),
    ("tolliver", "grass", "burnt-4-take1", 0.20, 1.14, 41.68, 1.00),
    ("tolliver", "grass", "burnt-5-take2", 0.14, 2.22, 42.72, 1.06),
]

COUGHS = {15: [("COUGH", 0.0, 0.12), ("WHEEZE", 0.12, 0.25), ("COUGH", 0.26, 0.35), ("WHEEZE", 0.35, 0.50)]}

FORWARD = {
    7: (2.0, 2.0, 1.0),
    8: (2.0, 1.5, 1.0),
    9: (3.0, 2.0, 1.0),
    10: (3.5, 3.0, 1.5),
    12: (1.0, 1.0, 1.5),
    13: (2.0, 2.0, 1.5),
    14: (3.0, 2.0, 1.5),
    15: (0.0, 0.0, -3.5),
    16: (0.0, 0.0, 1.5),
    17: (8.5, 6.0, 2.5),
    18: (6.0, 2.5, 2.0),
}

CAPTIONS = [
    ("This is your side project.", 0),
    ("It’s… mostly grass.", 1),
    ("But finish one task…", 2),
    ("Ooh! A tent!", 3),
    ("Keep going, and it’s a village. A town!", 4, 6),
    ("Who ordered a castle?", 7),
    ("ASHLAR: Nobody. It adds up.", 8),
    ("Got agents? Send them out at dawn.", 9, 10),
    ("MAUD: Did you run the tests?", 11),
    ("ASHLAR: It will stand.", 12),
    ("HARTLEY: And then, as it must to every great work, came Tuesday.", 13),
    ("TOLLIVER: Raise a wonder!", 14),
    ("[Explosion]", 35.38, 36.25),
    ("TOLLIVER: [coughs] …Ship it.", 15, 16),
    ("Meridian.", 17),
    ("Put your to-do list on the map.", 18),
]


def db(value):
    return 10 ** (value / 20)


def decode(path, channels, *filters):
    chain = ["-af", ",".join(filters)] if filters else []
    raw = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", str(path), *chain, "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, np.float32).astype(float).reshape(-1, channels)


def ramp(length, up, down):
    env = np.ones(length)
    a, b = min(length, round(up * SR)), min(length, round(down * SR))
    if a > 0:
        env[:a] = np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    if b > 0:
        env[length - b :] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return env


def lay(track, sound, when, gain=1.0):
    i = round(when * SR)
    sound = sound[max(0, -i) :]
    i = max(0, i)
    part = sound[: max(0, len(track) - i)]
    track[i : i + len(part)] += gain * part


def unpack_lips(s):
    return np.array([(LETTERS.index(ch) / 63.0) * MOST for ch in s], dtype=float)


# Narration & Lip Sync -------------------------------------------------------


def narration():
    pro_meta = json.loads((ROOT / "public/voices.json").read_text())
    grass_phones = json.loads((HERE.parent / "mostly-grass/phones.json").read_text())

    voices = {who: np.zeros(N) for who in ("tolliver", "maud", "ashlar", "hartley")}
    grass_voices = {who: np.zeros(N) for who in voices}
    grass_said = {who: [] for who in voices}
    mouth_tracks = {
        who: {part: np.zeros(FRAMES) for part in ("ah", "ee", "oh", "press", "tuck", "loud")}
        for who in voices
    }
    ends = []

    for i, (who, source, key, a, b, start, speed) in enumerate(CUES):
        filters = []
        if b is not None:
            filters.append(f"atrim={a}:{b},asetpts=PTS-STARTPTS")
        filters.append("highpass=f=75")
        if abs(speed - 1.0) > 1e-4:
            filters.append(f"atempo={speed}")

        if source == "prologue":
            meta = pro_meta[key]
            path = ROOT / "public/audio/voices" / f"{meta['file']}.mp3"
            clip = decode(path, 1, *filters)[:, 0]
            for part, encoded in meta["lips"].items():
                vals = unpack_lips(encoded)
                src_t = np.arange(len(vals)) / FPS
                dur = len(clip) / SR
                f0 = max(0, int(np.floor(start * FPS)))
                f1 = min(FRAMES, int(np.ceil((start + dur) * FPS)))
                dst_src_t = (np.arange(f0, f1) / FPS - start) * speed
                interp = np.interp(dst_src_t, src_t, vals, left=0.0, right=0.0)
                mouth_tracks[who][part][f0:f1] = np.maximum(mouth_tracks[who][part][f0:f1], interp)
        else:
            path = HERE.parent / "mostly-grass/voice" / f"{key}.mp3"
            clip = decode(path, 1, *filters)[:, 0]
            for name, p, q in COUGHS.get(i, grass_phones[key]):
                if q > a and p < b:
                    grass_said[who].append((name, start + (max(p, a) - a) / speed, start + (min(q, b) - a) / speed))

        clip = clip * ramp(len(clip), 0.012, 0.05)
        level = np.sqrt(np.maximum(0, uniform_filter1d(clip**2, round(0.05 * SR))))
        p88 = np.percentile(level, 88)
        if p88 > 1e-5:
            clip *= db(-17.5) / p88
        lay(voices[who], clip, start)
        if source == "grass":
            lay(grass_voices[who], clip, start)
        ends.append(start + len(clip) / SR)

    for who, voice in voices.items():
        peaks = maximum_filter1d(abs(voice), round(0.016 * SR))
        voice *= uniform_filter1d(np.minimum(1, (0.36 / np.maximum(peaks, 1e-3)) ** 0.7), round(0.012 * SR))
        if grass_said[who]:
            g_shapes = lips.shapes(grass_said[who], grass_voices[who], SR, LENGTH, FPS)
            for part, arr in g_shapes.items():
                m = min(FRAMES, len(arr))
                mouth_tracks[who][part][:m] = np.maximum(mouth_tracks[who][part][:m], arr[:m])

    serialized = {
        who: {part: [round(float(v), 3) for v in arr] for part, arr in parts.items()}
        for who, parts in mouth_tracks.items()
    }
    return voices, ends, serialized


# Music ----------------------------------------------------------------------


def music_bed():
    audio_dir = ROOT / "public/audio"
    cache = {}

    def load(name):
        if name not in cache:
            cache[name] = decode(audio_dir / f"{name}.mp3", 2)
        return cache[name]

    track = np.zeros((N, 2))
    # (filename, source_start, length, dest_start, gain_db, fade_in, fade_out, lowpass_hz)
    segments = [
        # Act 1: Crownlands solo intro -> building bars -> castle cadence at 11.0s
        ("crownlands", 0.395, 10.0, 0.0, 0.5, 0.25, 0.15, None),
        ("crownlands", 11.395, 4.9, 10.0, 1.5, 0.05, 0.55, None),
        # Act 2: Walk the Streets — cozy market square chamber lilt (G major)
        ("town", 0.5, 4.25, 14.70, 1.5, 0.45, 0.55, None),
        # Act 3a: Morning Dispatch — airy soaring Skyreach theme
        ("skyreach", 14.0, 3.0, 18.75, 1.2, 0.35, 0.45, None),
        # Act 3b & 4a: Review Desk + Came Tuesday tension (muffled low overture)
        ("overture", 18.0, 9.2, 21.55, -2.5, 0.40, 0.55, 950),
        # Act 4b: Golden Sunbreak & Harbor/Veiled Sea triumph
        ("sea", 36.0, 3.1, 30.55, 1.5, 0.45, 0.50, None),
        # Act 5a: Raise a Wonder! (building tension right into the 35.40s explosion)
        ("anthem", 30.9, 2.0, 33.40, 2.2, 0.28, 0.06, None),
        # (35.40 - 38.75: TOTAL MUSICAL SILENCE for explosion aftermath & "...Ship it.")
        # Act 5b: A Golden Age! (anthem 35.25 explosive full orchestra & choir!)
        ("anthem", 35.25, 2.95, 38.75, 2.4, 0.04, 0.35, None),
        # Act 5c: MERIDIAN Title & clean ringing final D-major chord (anthem 41.35 -> 46.00)
        ("anthem", 41.35, 4.65, 41.40, 2.4, 0.25, 0.40, None),
    ]
    for name, src_a, dur, dst_a, gain_db, fin, fout, lp in segments:
        src = load(name)
        i0 = round(src_a * SR)
        clip = src[i0 : i0 + round(dur * SR)].copy()
        if lp is not None:
            clip = sosfilt(butter(2, lp, "lowpass", fs=SR, output="sos"), clip, axis=0)
        clip *= ramp(len(clip), fin, fout)[:, None]
        lay(track, clip, dst_a, db(gain_db))

    return track


# Effects --------------------------------------------------------------------


def hall(send, seconds=1.6, decay=4.2):
    wet = np.zeros((N, 2))
    for ch in (0, 1):
        t = np.arange(round(seconds * SR)) / SR
        tail = rng.normal(size=len(t)) * np.exp(-decay * t) * np.minimum(t * 40, 1)
        tail[t < 0.02] = 0
        tail = sosfilt(butter(2, (220, 6800), "bandpass", fs=SR, output="sos"), tail)
        wet[:, ch] = fftconvolve(send[:, ch], tail / np.linalg.norm(tail))[:N]
    return wet


def chirp(freq, amp):
    t = kit._seconds(0.11)
    sweep = freq * (1 + 0.16 * np.sin(np.pi * t / 0.11))
    return amp * np.sin(2 * np.pi * np.cumsum(sweep) / SR) * np.sin(np.pi * t / 0.11) ** 1.5


def cricket(amp):
    t = kit._seconds(0.42)
    pulses = np.maximum(0, np.sin(2 * np.pi * 27 * t)) ** 2 * (np.sin(2 * np.pi * 4.8 * t) > -0.2)
    return amp * np.sin(2 * np.pi * 4350 * t) * pulses * kit._fade(len(t), 0.03, 0.05)


def thunder(dur=2.4):
    t = kit._seconds(dur)
    crack = kit._noise(dur, 420, 5200) * np.exp(-t * 11.0)
    boom = np.sin(2 * np.pi * np.cumsum(38 + 44 * np.exp(-t * 6.0)) / SR) * np.exp(-t * 2.2)
    roll = kit._noise(dur, 38, 280) * np.exp(-t * 1.45) * (0.7 + 0.3 * np.sin(2 * np.pi * 3.2 * t))
    sig = np.tanh(2.1 * (0.8 * crack + 1.05 * boom + 0.9 * roll))
    return sig * kit._fade(len(t), 0.002, 0.50)


def explosion(put, at):
    t = kit._seconds(2.3)
    body = np.sin(2 * np.pi * np.cumsum(34 + 62 * np.exp(-t * 7)) / SR) * np.exp(-t * 2.6)
    roar = kit._noise(2.3, 40, 620) * np.exp(-t * 2.4)
    crack = kit._noise(2.3, 700, 9000) * np.exp(-t * 15)
    sound = np.tanh(2.6 * (1.15 * body + 1.0 * roar + 0.8 * crack))
    put(sound * kit._fade(len(t), 0.001, 0.4), at, 0.95, room=0.30)
    put(kit._thud(1.3, 1.25, 40), at, room=0.30)
    t2 = kit._seconds(1.4)
    put(np.sin(2 * np.pi * 3150 * t2) * np.exp(-t2 * 2.3) * np.minimum(1, t2 * 6), at + 0.12, 0.024)


def effects(builds):
    bus, wet = np.zeros((2, N)), np.zeros((2, N))

    def put(sound, when, gain=1.0, pan=0.0, room=0.14):
        kit._mix(bus, sound, when, gain=gain, pan=pan, wet=room, reverb=wet)

    # Act 1: Sunlit meadow, birds, tumbleweed, first task click, tent pop
    air = kit._noise(6.2, 140, 900) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.23 * kit._seconds(6.2)))
    put(air * kit._fade(len(air), 0.25, 0.9), 0, 0.03, -0.1)
    for t, f, pan in [(0.35, 3100, -0.6), (0.50, 3500, -0.6), (1.62, 2800, 0.7), (1.76, 3300, 0.7)]:
        put(chirp(f, 0.044), t, pan=pan)
    for i in range(7):
        put(kit._paper_whoosh(0.19, 0.11), 2.42 + i * 0.27, pan=-0.75 + 0.25 * i)
    put(cricket(0.048), 4.02, pan=0.55)
    put(kit._paper_whoosh(0.40, 0.16), 4.44, pan=0.35)
    put(kit._wood_tap(0.15, 0.34, 1.3), 5.72, pan=0.15)
    put(kit._bell(1108.73, 0.6, 0.20, 0.32), 5.78, pan=0.2, room=0.24)
    put(kit._puff(0.34, 0.75), 5.98, pan=0.2)
    put(kit._thud(0.4, 0.5, 92), 6.02, pan=0.2)

    # 16-step build montage -> Castle at 11.00s
    for i, t in enumerate(builds):
        u = i / len(builds)
        pan = 0.55 * np.sin(i * 2.4)
        put(kit._thud(0.40, 0.40 + 0.28 * u, 88 - 26 * u), t, pan=pan)
        put(kit._wood_tap(0.32, 0.19 + 0.11 * u, 0.9 + 0.4 * u), t + 0.012, pan=pan)
        put(kit._bell(587.33 * 2 ** ([0, 2, 4, 7, 9][i % 5] / 12 + i // 5 * 0.5), 0.30, 0.05, 0.15), t, pan=-pan)
    put(kit._air_whoosh(0.65, 0.40, 900, 160), 10.38)
    put(kit._thud(1.25, 1.12, 46), 11.00, room=0.30)
    put(kit._rumble(0.95, 0.28), 10.94)
    put(kit._puff(0.55, 0.58), 11.03, room=0.24)
    put(kit._glint(0.8, 0.22), 11.05, room=0.26)

    # Act 2: Dive into living streets -> Twilight Focus Sanctuary
    put(kit._air_whoosh(0.55, 0.30, 240, 1300), 14.62, room=0.22)
    put(kit._bell(659.25, 0.7, 0.10, 0.22), 15.18, pan=-0.35, room=0.26)
    put(kit._bell(880.0, 0.7, 0.09, 0.22), 15.48, pan=-0.25, room=0.26)
    put(kit._glint(0.9, 0.19), 16.80, pan=0.1, room=0.30)
    for k, freq in enumerate([587.33, 739.99, 880.0, 1174.66]):
        put(kit._bell(freq, 0.55, 0.075, 0.19), 16.84 + k * 0.10, pan=-0.3 + 0.2 * k, room=0.28)

    # Act 3: Morning Dispatch & Review Desk
    put(kit._paper_whoosh(0.40, 0.24), 18.74)
    put(kit._wood_tap(0.15, 0.34, 1.3), 19.86, pan=0.15)
    for i, t in enumerate([19.94, 20.10, 20.26]):
        gust = kit._moving_mono(kit._air_whoosh(0.95, 0.36, 220 + 90 * i, 920 + 240 * i), -0.5 + 0.4 * i, 0.9 - 0.5 * i)
        put(gust, t)
        put(kit._paper_whoosh(0.28, 0.18), t)
    put(kit._ship_creak(0.8, 0.13), 21.65, pan=-0.3)
    put(cricket(0.055), 23.22, pan=0.5)
    put(cricket(0.045), 24.68, pan=0.5)

    # Act 4: Came Tuesday — storm, thunderclap on "Tuesday" (28.96s!), fix click (30.55s) -> golden sunbreak!
    wind = kit._noise(5.5, 95, 580) * np.interp(kit._seconds(5.5), [0, 1.2, 4.2, 5.5], [0, 0.22, 0.34, 0])
    put(wind, 25.00, gain=0.65, room=0.22)
    put(thunder(2.4), 28.92, gain=0.90, room=0.30)
    put(kit._thud(1.1, 0.96, 42), 28.96, room=0.28)
    for i, t in enumerate([29.10, 29.26, 29.42]):
        put(kit._wood_tap(0.16, 0.22, 0.80 + 0.15 * i), t, pan=-0.4 + 0.35 * i)
    # Fix & merge PR click -> Golden sunbreak!
    put(kit._wood_tap(0.15, 0.36, 1.35), 30.55, pan=0.2)
    put(kit._air_whoosh(1.0, 0.34, 220, 1650), 30.60, room=0.28)
    put(kit._glint(1.2, 0.28), 30.65, room=0.34)
    for k, freq in enumerate([587.33, 739.99, 880.0, 1174.66]):
        put(kit._bell(freq, 0.65, 0.10, 0.25), 30.68 + k * 0.08, pan=-0.3 + 0.2 * k, room=0.30)
    # Harbor Standing & Veiled Sea wave + chime
    surf = kit._noise(1.8, 180, 1400) * np.sin(np.pi * kit._seconds(1.8) / 1.8) ** 0.8
    put(surf, 31.65, gain=0.08, pan=0.1, room=0.20)
    put(kit._bell(1046.5, 0.65, 0.12, 0.24), 32.10, pan=0.3, room=0.28)

    # Act 5a: Raise a Wonder -> shakes -> KABOOM at 35.40s!
    for i, t in enumerate([33.50, 34.00, 34.50]):
        put(kit._thud(0.55, 0.72 + 0.1 * i, 70 - 6 * i), t, room=0.20)
        put(kit._wood_tap(0.36, 0.25, 0.9 + 0.15 * i), t + 0.02, pan=0.2 * i - 0.2)
        put(kit._puff(0.30, 0.28), t + 0.03)
    put(kit._air_whoosh(0.85, 0.40, 200, 2300), 34.55)
    for i in range(10):
        put(kit._wood_tap(0.11, 0.10 + 0.018 * i, 1.5 - 0.05 * i), 34.72 + 0.66 * (i / 10) ** 0.8, pan=0.3 * (-1) ** i)
    explosion(put, 35.40)

    # Debris & rolling cog & blinks & cough puffs
    for i in range(12):
        u = i / 12
        t = 35.80 + 0.95 * u**1.4
        put(kit._wood_tap(0.18, 0.30 * (1 - u) + 0.04, 0.8 + 0.5 * rng.random()), t, pan=1.4 * rng.random() - 0.7, room=0.20)
    for i in range(8):
        put(kit._bell(1480 + 24 * i, 0.15, 0.05, 0.05), 36.25 + 0.34 * (1 - 0.8**i), pan=0.3 + 0.04 * i, room=0.18)
    crackle = np.zeros(round(10.0 * SR))
    for at in np.sort(rng.random(130)) * 9.8:
        tick = kit._noise(0.006, 1800, 7800) * np.exp(-np.arange(round(0.006 * SR)) / 60)
        k = round(at * SR)
        crackle[k : k + len(tick)] += tick * rng.uniform(0.05, 0.38)
    put(crackle * np.interp(np.arange(len(crackle)) / SR, [0, 0.4, 3.0, 3.4, 9.2, 10.0], [0, 0.32, 0.32, 0.09, 0.09, 0]), 35.75, 0.76, 0.24)
    put(kit._pluck(520, 0.08, 0.07), 35.92, room=0.05)
    for t in (36.12, 36.30):
        put(kit._pluck(880, 0.05, 0.05), t, room=0.05)
    put(kit._air_whoosh(0.55, 0.15, 300, 900), 36.32)
    put(kit._puff(0.28, 0.22), 36.98)
    put(kit._puff(0.20, 0.12), 37.22)

    # Act 5b: Golden Age fireworks
    put(kit._compass_impact(1.7, 0.75), 38.75, room=0.26)
    put(kit._glint(0.8, 0.22), 38.86, pan=0.2, room=0.25)
    for i, (t, pan) in enumerate([(38.80, -0.5), (39.25, 0.55), (39.75, -0.1), (40.30, 0.4)]):
        put(kit._firework(1.3, 0.40, np.random.default_rng(400 + i)), t, pan=pan)

    # Act 5c: Title & final flame flare
    put(kit._air_whoosh(0.45, 0.28, 200, 1500), 41.05)
    put(kit._compass_impact(1.8, 0.62), 41.40, room=0.26)
    put(kit._air_whoosh(0.34, 0.26, 420, 1550), 44.95, pan=0.25)

    return (bus + 0.40 * wet).T


# Mix ------------------------------------------------------------------------


def ride(spans, gains, before=0.14, after=0.26):
    move = np.zeros(N)
    for (a, b), gain in zip(spans, gains, strict=True):
        env = np.interp(TIME, [a - before, a, b, b + after], [0, 1, 1, 0])
        env = gain * env * env * (3 - 2 * env)
        move = np.where(abs(env) > abs(move), env, move)
    return db(move)[:, None]


def stamp(seconds):
    ms = round(seconds * 1000)
    return f"00:00:{ms // 1000:02d},{ms % 1000:03d}"


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    plan = json.loads((HERE / "builds.json").read_text())
    voices, ends, mouth_data = narration()
    (HERE / "timing.json").write_text(json.dumps({"length": LENGTH, "mouths": mouth_data}) + "\n")
    spans = [(cue[5], end) for cue, end in zip(CUES, ends, strict=True)]
    for (who, src, key, *_), (a, b) in zip(CUES, spans, strict=True):
        print(f"{a:6.2f} -> {b:6.2f}  {who:9s} [{src:8s}] {key}")

    music = music_bed()
    extra = [FORWARD.get(i, (0, 0, 0)) for i in range(len(CUES))]
    score = (music + hall(music * 0.08)) * ride(spans, [-6.0 - x[0] for x in extra])
    fx = effects([t for _, t in plan]) * db(-2.5) * ride(spans, [-4.5 - x[1] for x in extra])
    voice = sum(voices.values())
    close = np.repeat(voice[:, None], 2, axis=1) * db(3.2) * ride(spans, [x[2] for x in extra], 0.04, 0.04)
    close += hall(close * 0.05, 0.6, 9)

    mix = score + fx + close
    mix = sosfilt(butter(2, 32, "highpass", fs=SR, output="sos"), mix, axis=0)
    mix *= np.interp(TIME, [0, 0.03, LENGTH - 0.55, LENGTH - 0.02], [0, 1, 1, 0])[:, None]

    wavfile.write(out / "raw.wav", SR, mix.astype("float32"))
    report = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(out / "raw.wav"), "-af", "ebur128", "-f", "null", "-"],
        capture_output=True, text=True, check=True,
    ).stderr
    loud = float(report.rsplit("I:", 1)[1].split()[0])
    mix *= db(-14 - loud + 0.4)
    peaks = maximum_filter1d(abs(mix).max(axis=1), round(0.01 * SR))
    hold = uniform_filter1d(np.minimum(1, 0.84 / np.maximum(peaks, 1e-3)), round(0.008 * SR))
    print("Loudness before", loud, "LUFS. Deepest limiting", round(-20 * np.log10(hold.min()), 1), "dB")
    (out / "raw.wav").unlink()

    stems = [("score", score), ("effects", fx), ("voice", close)] if os.environ.get("STEMS") else []
    for name, stem in [("mix", mix * hold[:, None]), *stems]:
        wavfile.write(out / f"{name}.wav", SR, stem.astype("float32"))

    said = []
    for text, first, *last in CAPTIONS:
        if isinstance(first, float):
            said.append((text, first, last[0]))
        else:
            said.append((text, spans[first][0], spans[last[0] if last else first][1] + 0.22))
    lines = []
    for i, (text, a, b) in enumerate(said):
        after = said[i + 1][1] if i + 1 < len(said) else LENGTH
        lines.append(f"{i + 1}\n{stamp(a)} --> {stamp(min(b, after - 0.05))}\n{text}\n")
    (out / "Meridian-Came-Tuesday.srt").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
