"""Time the Studio performance to the existing picture and mix the three stems."""

from pathlib import Path
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, resample_poly, sosfilt
from scipy.ndimage import uniform_filter1d, maximum_filter1d

HERE = Path(__file__).resolve().parent
SR = 48000
N = SR * 30
TIME = np.arange(N) / SR

# All times in seconds. Cut only in room tone. The second and third columns are
# an in point and an out point in the raw take. The fourth is the cue on screen.
# The last two numbers are the spoken duration and clip gain in decibels.
CUES = [
    ("You fixed one tiny typo…", 0, 2.45, 0.25, 2.2, 6.7),
    ("and bought me an observatory?!", 2.45, 4.43, 3.31, 1.67, 1.3),
    ("Look!", 4.43, 5.15, 6.25, 0.45, 1.1),
    ("Your projects are growing into cities!", 5.15, 7.43, 7.00, 2.04, 2.3),
    ("You ship code.", 7.43, 8.85, 10.66, 1.2, 5.3),
    ("I get an actual ship!", 8.85, 10.83, 13.04, 1.61, 3.2),
    ("I know a lovely little beach.", 10.83, 12.88, 16.17, 1.69, 4.95),
    ("It’s a dry heat.", 12.88, 14.38, 20.52, 1.07, 5.0),
    ("Another typo?", 14.38, 15.58, 22.93, 0.84, 4.3),
    ("[whispers] That one’s mine.", 15.58, 17, 24.62, 1.01, 12.5),
    ("Meridian.", 17, 18.11, 26.34, 0.76, 1.8),
    ("Put your to-do list on the map.", 18.11, 20.2, 27.49, 1.65, 2.4),
]
# Offset of each first voiced sample relative to the start of its source clip.
LEAD = [0.106, 0.141, 0.176, 0.135, 0.156, 0.132, 0.188, 0.203, 0.187, 0.188, 0.267, 0.162]


def db(value):
    return 10 ** (value / 20)


def read(path):
    rate, data = wavfile.read(path)
    assert data.dtype == np.int16
    signal = data.astype(float) / 32768
    if rate == SR:
        return signal
    assert rate == 44100
    return resample_poly(signal, 160, 147)


def dialogue(raw):
    raw = sosfilt(butter(2, 70, fs=SR, btype="highpass", output="sos"), raw)
    output = np.zeros(N)
    score = np.zeros(N)
    effects = np.zeros(N)
    for (_, a, b, start, duration, gain), lead in zip(CUES, LEAD, strict=True):
        part = raw[round(a * SR) : round(b * SR)].copy()
        ramp = np.sin(np.linspace(0, np.pi / 2, round(0.015 * SR))) ** 2
        part[: len(ramp)] *= ramp
        part[-len(ramp) :] *= ramp[::-1]
        i = round((start - lead) * SR)
        output[i : i + len(part)] += part * db(gain)
        end = start + duration
        env = np.interp(TIME, [start - 0.29, start - 0.06, end + 0.035, end + 0.48], [0, 1, 1, 0])
        env = env * env * (3 - 2 * env)
        score = np.maximum(score, env * (10.7 if start == 24.62 else 6.3))
        effects = np.maximum(effects, env * (7.5 if start == 24.62 else 4.2))
    # Look ahead over plosives without noticeably changing the speaking volume.
    peaks = maximum_filter1d(abs(output), size=int(0.018 * SR))
    cut = np.minimum(1, (0.53 / np.maximum(peaks, 0.001)) ** 0.78)
    output *= uniform_filter1d(cut, size=int(0.013 * SR))
    return output, score, effects


def mix(stems, stage):
    voice, music_duck, fx_duck = dialogue(read(HERE / "George-v4.wav"))
    music, fx = [read(stems / path) for path in ["score.wav", "foley.wav"]]
    assert music.shape == fx.shape == (N, 2)
    # Let the gull answer the fox after "heat".
    a, b = round(21.378 * SR), round(22.066 * SR)
    gull = fx[a:b].copy()
    fx[a:b] *= 0
    i = round(21.665 * SR)
    fx[i : i + len(gull)] += 1.18 * gull
    # Ease the wind under the consonants in the two ship lines and the first reveal.
    for first, last in [(3.28, 3.97), (8.85, 10.98), (11.98, 12.47), (13.52, 14.32)]:
        fx_duck += np.interp(TIME, [first - 0.15, first, last, last + 0.17], [0, 2.5, 2.5, 0])
    music *= db(-4.7 - music_duck)[:, None]
    fx *= db(-6.25 - fx_duck)[:, None]
    clean_mix = (music + fx + voice[:, None]) * db(0.75)
    peaks = maximum_filter1d(abs(clean_mix).max(axis=1), size=int(0.024 * SR))
    limiter = uniform_filter1d(np.minimum(1, 0.822 / np.maximum(peaks, 0.001)), size=int(0.018 * SR))
    print("Peak gain reduction (dB)", round(-20 * np.log10(limiter.min()), 2))
    wavfile.write(stage / "mix.wav", SR, (clean_mix * limiter[:, None]).astype("float32"))
    wavfile.write(stage / "voice.wav", SR, np.int16(np.clip(voice, -1, 1) * 32767))
    subs = []
    for idx, (text, _, _, start, duration, _) in enumerate(CUES, 1):
        if text == "Look!":
            continue
        if text.startswith("Your projects"):
            text = "Look! " + text
            duration += start - 6.25
            start = 6.25
        end = min(CUES[idx][3] - 0.07 if idx < len(CUES) else 29.95, start + duration + 0.28)
        subs.append(f"{len(subs) + 1}\n{stamp(start - 0.04)} --> {stamp(end)}\n{text}\n\n")
    (stage / "Meridian-Fox.srt").write_text("".join(subs), encoding="utf-8")


def stamp(s):
    ms = round(1000 * s)
    return f"00:00:{ms // 1000:02d},{ms % 1000:03d}"


if __name__ == "__main__":
    mix(Path(sys.argv[1]), Path(sys.argv[2]))
