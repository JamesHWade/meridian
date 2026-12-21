#!/usr/bin/env python3
"""Meridian trailer foley stem.

This is deliberately a foley-only bed: all of the sound is synthesised locally
from deterministic noise, short resonances, and tiny impulses.  It has no
music, narration, network calls, or sample-library dependency.

Usage::

    python3 foley.py OUTPUT.wav

The result is a 30 second, 48 kHz, stereo WAV.  The cue map below is kept in
seconds because it is also useful while cutting the trailer against picture.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt


SR = 48_000
DURATION = 30.0
N_SAMPLES = int(round(SR * DURATION))
RNG = np.random.default_rng(240621)


def _seconds(duration: float) -> np.ndarray:
    return np.arange(max(1, int(round(duration * SR))), dtype=np.float64) / SR


def _fade(length: int, attack: float = 0.005, release: float = 0.05) -> np.ndarray:
    """Short cosine attack/release envelope, with all times in seconds."""

    env = np.ones(length, dtype=np.float64)
    attack_n = min(length, max(1, int(round(attack * SR))))
    release_n = min(length, max(1, int(round(release * SR))))
    if attack_n:
        env[:attack_n] = np.sin(np.linspace(0.0, np.pi / 2.0, attack_n)) ** 2
    if release_n:
        env[-release_n:] *= np.cos(np.linspace(0.0, np.pi / 2.0, release_n)) ** 2
    return env


def _exp_decay(t: np.ndarray, seconds: float) -> np.ndarray:
    return np.exp(-t / max(1e-5, seconds))


def _butter(
    signal: np.ndarray, low: float | None = None, high: float | None = None, order: int = 3
) -> np.ndarray:
    nyquist = SR / 2.0
    if low is not None and high is not None:
        lo = max(10.0, min(low, nyquist * 0.92))
        hi = max(lo + 8.0, min(high, nyquist * 0.97))
        sos = butter(order, [lo, hi], btype="bandpass", fs=SR, output="sos")
    elif high is not None:
        sos = butter(order, min(high, nyquist * 0.97), btype="lowpass", fs=SR, output="sos")
    elif low is not None:
        sos = butter(order, max(10.0, low), btype="highpass", fs=SR, output="sos")
    else:
        return signal
    return sosfilt(sos, signal)


def _noise(
    duration: float,
    low: float | None = None,
    high: float | None = None,
    rng: np.random.Generator = RNG,
    order: int = 3,
) -> np.ndarray:
    raw = rng.normal(0.0, 1.0, max(1, int(round(duration * SR))))
    return _butter(raw, low, high, order)


def _phase_sine(
    start_hz: float, end_hz: float, duration: float, amp: float = 1.0, phase: float = 0.0
) -> np.ndarray:
    t = _seconds(duration)
    freqs = np.linspace(start_hz, end_hz, len(t))
    return amp * np.sin(phase + 2.0 * np.pi * np.cumsum(freqs) / SR)


def _bell(
    freq: float,
    duration: float,
    amp: float = 1.0,
    decay: float = 0.7,
    ratios: tuple[float, ...] = (1.0, 2.01, 2.97, 4.1),
    weights: tuple[float, ...] = (1.0, 0.34, 0.18, 0.08),
    phase: float = 0.0,
) -> np.ndarray:
    t = _seconds(duration)
    out = np.zeros_like(t)
    for ratio, weight in zip(ratios, weights):
        partial_decay = decay / (1.0 + 0.13 * ratio)
        out += weight * np.sin(2.0 * np.pi * freq * ratio * t + phase) * _exp_decay(t, partial_decay)
    return amp * out * _fade(len(t), 0.0015, min(0.22, duration * 0.35))


def _pluck(freq: float, duration: float, amp: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    env = (1.0 - np.exp(-t / 0.003)) * _exp_decay(t, min(0.7, max(0.06, duration * 0.42)))
    out = np.sin(2.0 * np.pi * freq * t)
    out += 0.32 * np.sin(2.0 * np.pi * freq * 2.01 * t + 0.15)
    out += 0.12 * np.sin(2.0 * np.pi * freq * 3.03 * t + 0.7)
    out += 0.04 * _noise(duration, 1_800.0, 7_000.0)
    return amp * out * env * _fade(len(t), 0.0005, 0.07)


def _thud(duration: float = 0.55, amp: float = 1.0, pitch: float = 75.0) -> np.ndarray:
    t = _seconds(duration)
    body = _butter(RNG.normal(0.0, 1.0, len(t)), 28.0, 220.0, 3)
    body *= _exp_decay(t, 0.16) * (1.0 - np.exp(-t / 0.004))
    body += 0.42 * _phase_sine(pitch * 1.1, pitch * 0.68, duration) * _exp_decay(t, 0.21)
    return amp * body * _fade(len(t), 0.002, 0.18)


def _puff(duration: float = 0.28, amp: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    puff = _butter(RNG.normal(0.0, 1.0, len(t)), 90.0, 2_600.0, 3)
    envelope = (1.0 - np.exp(-t / 0.008)) * _exp_decay(t, 0.07)
    return amp * puff * envelope * _fade(len(t), 0.002, 0.08)


def _paper_whoosh(duration: float = 0.62, amp: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    rustle = _butter(RNG.normal(0.0, 1.0, len(t)), 650.0, 8_500.0, 3)
    envelope = np.sin(np.pi * np.clip(t / duration, 0.0, 1.0)) ** 1.4
    envelope *= 0.82 + 0.18 * np.sin(2.0 * np.pi * 12.0 * t)
    fine = 0.22 * _butter(RNG.normal(0.0, 1.0, len(t)), 3_500.0, 11_000.0, 2)
    return amp * (rustle + fine) * envelope * _fade(len(t), 0.012, 0.08)


def _air_whoosh(
    duration: float, amp: float = 1.0, start_hz: float = 250.0, end_hz: float = 1_300.0
) -> np.ndarray:
    t = _seconds(duration)
    air = _butter(RNG.normal(0.0, 1.0, len(t)), 180.0, 7_500.0, 3)
    envelope = np.sin(np.pi * np.clip(t / duration, 0.0, 1.0)) ** 1.15
    sweep = _phase_sine(start_hz, end_hz, duration, 0.13) * (0.28 + 0.72 * envelope)
    return amp * (0.75 * air + sweep) * envelope * _fade(len(t), 0.008, 0.1)


def _wood_tap(duration: float = 0.44, amp: float = 1.0, brightness: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    click = _butter(RNG.normal(0.0, 1.0, len(t)), 400.0, 8_200.0, 3)
    click *= (1.0 - np.exp(-t / 0.0008)) * _exp_decay(t, 0.026)
    body = (
        0.82 * np.sin(2.0 * np.pi * 235.0 * t)
        + 0.43 * np.sin(2.0 * np.pi * 417.0 * t + 0.21)
        + 0.16 * np.sin(2.0 * np.pi * 810.0 * t + 0.4)
    ) * _exp_decay(t, 0.115)
    body *= np.clip(brightness, 0.7, 1.4)
    return amp * (0.68 * click + body) * _fade(len(t), 0.0006, 0.11)


def _gull_call(duration: float = 0.7, amp: float = 1.0) -> np.ndarray:
    """A short, deliberately synthetic gull cry made from bent chirps."""

    t = _seconds(duration)
    u = np.clip(t / duration, 0.0, 1.0)
    # A two-hump contour makes a gull-like call without becoming a melody.
    freq = 790.0 + 930.0 * np.sin(np.pi * np.minimum(u * 1.25, 1.0))
    freq -= 410.0 * np.clip((u - 0.54) / 0.46, 0.0, 1.0)
    sig = np.sin(2.0 * np.pi * np.cumsum(freq) / SR)
    sig += 0.22 * np.sin(2.0 * np.pi * np.cumsum(freq * 1.97) / SR + 0.3)
    sig += 0.08 * _butter(RNG.normal(0.0, 1.0, len(t)), 1_800.0, 6_000.0, 2)
    env = np.sin(np.pi * u) ** 0.7
    env *= _exp_decay(t, duration * 0.95)
    return amp * sig * env * _fade(len(t), 0.015, 0.11)


def _ship_creak(duration: float = 0.75, amp: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    # Slowly bending wood under load, with a dry grain of noise on the edge.
    bend = _phase_sine(112.0, 65.0, duration, 0.66)
    bend += 0.28 * _phase_sine(230.0, 126.0, duration, 0.52, 0.4)
    grain = _butter(RNG.normal(0.0, 1.0, len(t)), 700.0, 4_800.0, 2)
    envelope = np.sin(np.pi * np.clip(t / duration, 0.0, 1.0)) ** 0.65
    return amp * (bend + 0.15 * grain) * envelope * _fade(len(t), 0.035, 0.12)


def _splash(duration: float = 0.78, amp: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    broad = _butter(RNG.normal(0.0, 1.0, len(t)), 180.0, 6_200.0, 3)
    bubbles = _butter(RNG.normal(0.0, 1.0, len(t)), 1_500.0, 9_500.0, 2)
    env = (1.0 - np.exp(-t / 0.003)) * _exp_decay(t, 0.12)
    env += 0.33 * np.exp(-(((t - 0.27) / 0.1) ** 2))
    return amp * (0.7 * broad + 0.35 * bubbles) * env * _fade(len(t), 0.001, 0.18)


def _rumble(duration: float = 1.7, amp: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    noise = _butter(RNG.normal(0.0, 1.0, len(t)), 24.0, 190.0, 4)
    low = _phase_sine(48.0, 31.0, duration, 0.5)
    rise = np.clip(t / duration, 0.0, 1.0) ** 0.62
    tail = _exp_decay(np.maximum(t - duration * 0.72, 0.0), 0.32)
    env = (0.12 + 0.88 * rise) * (0.88 + 0.12 * tail)
    return amp * (noise + low) * env * _fade(len(t), 0.18, 0.24)


def _brake_reaction(duration: float = 0.95, amp: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    squeal = _phase_sine(1_600.0, 380.0, 0.27, 0.34) * _exp_decay(t[: int(0.27 * SR)], 0.13)
    squeal = np.pad(squeal, (0, len(t) - len(squeal)))
    scrape = _butter(RNG.normal(0.0, 1.0, len(t)), 1_000.0, 7_500.0, 3)
    scrape *= np.exp(-(((t - 0.18) / 0.16) ** 2)) * 0.36
    plonk_start = int(0.31 * SR)
    plonk = _pluck(175.0, duration - 0.31, 0.92)
    out = squeal + scrape
    out[plonk_start:] += plonk
    return amp * out * _fade(len(t), 0.002, 0.22)


def _firework(
    duration: float = 1.45, amp: float = 1.0, rng: np.random.Generator | None = None
) -> np.ndarray:
    """A compact stereo firework with a launch, soft pop, and falling sparks."""

    rng = rng or RNG
    n = max(1, int(round(duration * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    out = np.zeros((2, n), dtype=np.float64)

    launch = _butter(rng.normal(0.0, 1.0, n), 600.0, 7_800.0, 3)
    launch_env = np.clip(t / 0.25, 0.0, 1.0) * np.exp(-np.maximum(t - 0.18, 0.0) / 0.2)
    launch *= 0.27 * launch_env
    out[0] += launch * 0.92
    out[1] += launch * 0.76

    pop = _thud(0.45, 0.58, 82.0)
    pop_start = int(0.29 * SR)
    for channel in range(2):
        out[channel, pop_start : pop_start + len(pop)] += pop * (0.95 if channel == 0 else 0.84)

    # Short, independently panned sparks make the burst feel wide without an
    # unbroken high-frequency wash.
    for _ in range(28):
        start = float(rng.uniform(0.33, 0.65))
        start_i = int(start * SR)
        spark_dur = float(rng.uniform(0.18, 0.72))
        remaining = max(0.03, duration - start)
        spark_dur = min(spark_dur, remaining)
        spark_t = np.arange(max(1, int(spark_dur * SR)), dtype=np.float64) / SR
        freq = float(rng.uniform(1_700.0, 7_300.0))
        spark = np.sin(2.0 * np.pi * (freq + rng.uniform(-600.0, 600.0) * spark_t) * spark_t)
        spark += 0.25 * rng.normal(0.0, 1.0, len(spark))
        spark *= _exp_decay(spark_t, spark_dur * rng.uniform(0.22, 0.52))
        spark *= _fade(len(spark), 0.0005, min(0.12, spark_dur * 0.5)) * rng.uniform(0.03, 0.085)
        pan = float(rng.uniform(-0.92, 0.92))
        left = math.cos((pan + 1.0) * math.pi / 4.0)
        right = math.sin((pan + 1.0) * math.pi / 4.0)
        end_i = min(n, start_i + len(spark))
        out[0, start_i:end_i] += spark[: end_i - start_i] * left
        out[1, start_i:end_i] += spark[: end_i - start_i] * right
    return amp * out * _fade(n, 0.002, 0.16)


def _compass_impact(duration: float = 1.8, amp: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    out = _thud(0.68, 0.82, 63.0)
    out = np.pad(out, (0, max(0, len(t) - len(out))))[: len(t)]
    # Golden, rounded resonances rather than a pitched musical chord.
    for freq, level, decay in (
        (420.0, 0.42, 0.84),
        (635.0, 0.31, 0.66),
        (1_020.0, 0.18, 0.47),
        (1_710.0, 0.09, 0.34),
    ):
        out += _bell(freq, duration, level, decay, ratios=(1.0, 2.0, 3.0), weights=(1.0, 0.18, 0.06))
    shimmer = _butter(RNG.normal(0.0, 1.0, len(t)), 2_900.0, 11_000.0, 2)
    shimmer *= np.exp(-np.maximum(t - 0.03, 0.0) / 0.63) * 0.08
    out += shimmer
    return amp * out * _fade(len(t), 0.001, 0.24)


def _glint(duration: float = 0.72, amp: float = 1.0) -> np.ndarray:
    t = _seconds(duration)
    sweep = _phase_sine(1_850.0, 3_650.0, duration, 0.78)
    sweep += 0.23 * _phase_sine(3_700.0, 6_500.0, duration, 0.55, 0.25)
    dust = _butter(RNG.normal(0.0, 1.0, len(t)), 4_800.0, 12_000.0, 2)
    env = np.exp(-t / 0.24) * (1.0 - np.exp(-t / 0.003))
    return amp * (sweep + 0.15 * dust) * env * _fade(len(t), 0.001, 0.18)


def _moving_mono(signal: np.ndarray, pan_start: float, pan_end: float) -> np.ndarray:
    pans = np.linspace(pan_start, pan_end, len(signal))
    left = np.cos((pans + 1.0) * math.pi / 4.0)
    right = np.sin((pans + 1.0) * math.pi / 4.0)
    return np.vstack((signal * left, signal * right))


def _mix(
    bus: np.ndarray,
    signal: np.ndarray,
    start: float,
    gain: float = 1.0,
    pan: float = 0.0,
    wet: float = 0.0,
    reverb: np.ndarray | None = None,
) -> None:
    """Add mono or stereo signal to the bus with a restrained early-reflection send."""

    start_i = int(round(start * SR))
    if start_i >= bus.shape[1] or start_i + signal.shape[-1] <= 0:
        return
    if signal.ndim == 1:
        left = math.cos((pan + 1.0) * math.pi / 4.0)
        right = math.sin((pan + 1.0) * math.pi / 4.0)
        stereo_signal = np.vstack((signal * left, signal * right))
    else:
        stereo_signal = signal
    src_start = max(0, -start_i)
    dst_start = max(0, start_i)
    length = min(stereo_signal.shape[1] - src_start, bus.shape[1] - dst_start)
    if length <= 0:
        return
    clip = gain * stereo_signal[:, src_start : src_start + length]
    bus[:, dst_start : dst_start + length] += clip
    if wet and reverb is not None:
        # Three short reflections keep the scene spacious while leaving the
        # transient dry enough to read clearly.
        for delay, level, cross in (
            (0.071, 0.42, 0.08),
            (0.119, 0.28, 0.12),
            (0.191, 0.18, 0.18),
            (0.307, 0.11, 0.24),
        ):
            echo_start = start_i + int(round(delay * SR))
            if echo_start >= reverb.shape[1]:
                continue
            echo_len = min(length, reverb.shape[1] - echo_start)
            echo = clip[:, :echo_len] * (wet * level)
            reverb[0, echo_start : echo_start + echo_len] += echo[0] + cross * echo[1]
            reverb[1, echo_start : echo_start + echo_len] += echo[1] + cross * echo[0]


def _add_wave_train(bus: np.ndarray, reverb: np.ndarray) -> None:
    """Six seconds of irregular sea, with clear spaces between wave faces."""

    sea = _noise(6.1, 45.0, 850.0, RNG, 4)
    t = _seconds(6.1)
    broad = 0.014 + 0.012 * np.sin(2.0 * np.pi * 0.19 * t + 0.5)
    # Individual swells are shaped by overlapping, unequal Gaussians.
    for center, level, width in (
        (0.18, 0.7, 0.26),
        (1.12, 0.92, 0.33),
        (2.35, 0.62, 0.3),
        (3.33, 0.88, 0.4),
        (4.65, 0.78, 0.35),
        (5.72, 0.95, 0.36),
    ):
        broad += level * np.exp(-0.5 * ((t - center) / width) ** 2)
    sea *= broad * _fade(len(sea), 0.35, 0.35)
    _mix(bus, sea, 14.0, gain=0.78, pan=-0.08, wet=0.08, reverb=reverb)

    # Foamy edges are sparse, left/right asymmetric, and much quieter than the
    # water body so the later gull and ship details remain intelligible.
    for when, level, pan in (
        (14.12, 0.24, -0.52),
        (15.18, 0.31, 0.32),
        (16.42, 0.2, 0.7),
        (17.38, 0.29, -0.35),
        (18.64, 0.24, 0.47),
        (19.44, 0.28, -0.15),
    ):
        _mix(bus, _splash(0.36, level), when, pan=pan, wet=0.12, reverb=reverb)


def build_foley() -> tuple[np.ndarray, dict[str, float]]:
    """Render the complete 30-second stereo foley bus and return cue timings."""

    bus = np.zeros((2, N_SAMPLES), dtype=np.float64)
    reverb = np.zeros_like(bus)
    cues: dict[str, float] = {}

    # 0–3 s: a small pastoral room, paper, interface confirmation, then a
    # bright handful of reward coins.  The ambience is intentionally sparse.
    cues["pastoral"] = 0.0
    pastoral = 0.014 * _butter(RNG.normal(0.0, 1.0, int(3.2 * SR)), 80.0, 1_300.0, 3)
    pastoral *= _fade(len(pastoral), 0.4, 0.35)
    _mix(bus, pastoral, 0.0, pan=-0.2, wet=0.05, reverb=reverb)
    _mix(bus, _gull_call(0.42, 0.06), 0.08, pan=-0.7)
    _mix(bus, _paper_whoosh(0.52, 0.20), 0.03, pan=0.22, wet=0.13, reverb=reverb)

    cues["check_click"] = 1.50
    # Keep the interface gesture tactile and close, rather than letting its
    # broadband edge dominate the larger reveal impacts later in the reel.
    click = _wood_tap(0.15, 0.30, 1.3)
    _mix(bus, click, 1.50, pan=-0.12, wet=0.15, reverb=reverb)
    check = _bell(1_108.73, 0.72, 0.28, 0.35, ratios=(1.0, 2.0, 3.02), weights=(1.0, 0.24, 0.09))
    check += 0.04 * _noise(0.72, 4_000.0, 10_000.0)
    _mix(bus, check, 1.57, pan=0.22, wet=0.24, reverb=reverb)

    cues["coin_reward"] = 1.80
    for i, (when, freq, gain, pan) in enumerate(
        (
            (1.80, 1_174.66, 0.17, -0.48),
            (1.94, 1_479.98, 0.18, -0.18),
            (2.10, 1_760.00, 0.17, 0.1),
            (2.28, 1_975.53, 0.15, 0.4),
            (2.46, 2_349.32, 0.12, 0.6),
        )
    ):
        _mix(
            bus,
            _bell(
                freq, 0.47, gain, 0.29, ratios=(1.0, 2.02, 3.97), weights=(1.0, 0.25, 0.08), phase=i * 0.23
            ),
            when,
            pan=pan,
            wet=0.21,
            reverb=reverb,
        )
        _mix(bus, _pluck(freq * 0.51, 0.19, gain * 0.34), when + 0.012, pan=pan * 0.7)

    cues["anticipation"] = 3.40
    _mix(bus, _air_whoosh(0.7, 0.46, 180.0, 1_560.0), 3.38, pan=-0.15, wet=0.22, reverb=reverb)
    _mix(bus, _phase_sine(180.0, 620.0, 0.56, 0.065) * _fade(int(0.56 * SR), 0.02, 0.2), 3.44, pan=0.25)

    cues["observatory_landing"] = 4.00
    _mix(bus, _thud(0.78, 0.82, 68.0), 4.00, pan=-0.04, wet=0.18, reverb=reverb)
    _mix(bus, _puff(0.33, 0.24), 4.035, pan=0.24, wet=0.13, reverb=reverb)
    for offset, freq, gain in ((0.06, 532.0, 0.22), (0.11, 790.0, 0.17), (0.17, 1_170.0, 0.13)):
        _mix(bus, _bell(freq, 0.72, gain, 0.34), 4.0 + offset, pan=0.18 + offset, wet=0.24, reverb=reverb)

    cues["wooden_build"] = 6.0
    for when, gain, bright, pan in (
        (6.0, 0.22, 0.92, -0.44),
        (7.0, 0.31, 1.03, 0.18),
        (8.0, 0.43, 1.16, 0.55),
    ):
        _mix(bus, _wood_tap(0.5, gain, bright), when, pan=pan, wet=0.14, reverb=reverb)
        # A tiny nail/peg tick makes the rising construction read as tactile.
        _mix(bus, _pluck(520.0 + 80.0 * (when - 6.0), 0.23, gain * 0.28), when + 0.034, pan=pan * 0.5)

    cues["castle_reveal"] = 9.0
    _mix(bus, _thud(0.82, 0.64, 59.0), 9.00, pan=0.0, wet=0.21, reverb=reverb)
    _mix(bus, _air_whoosh(0.85, 0.5, 260.0, 2_400.0), 8.78, pan=0.0, wet=0.17, reverb=reverb)
    for freq, gain, delay, pan in (
        (392.0, 0.26, 0.02, -0.42),
        (588.0, 0.22, 0.08, 0.08),
        (882.0, 0.16, 0.14, 0.47),
        (1_320.0, 0.11, 0.2, 0.7),
    ):
        _mix(bus, _bell(freq, 1.0, gain, 0.66), 9.0 + delay, pan=pan, wet=0.24, reverb=reverb)
    _mix(bus, _puff(0.3, 0.15), 9.07, pan=-0.2)

    cues["airship_pass"] = 10.0
    _mix(
        bus, _moving_mono(_air_whoosh(1.15, 0.48, 120.0, 900.0), 0.92, -0.88), 9.86, wet=0.14, reverb=reverb
    )
    # A smaller, quicker kite follows the airship.
    cues["kite_pass"] = 12.0
    _mix(bus, _moving_mono(_paper_whoosh(0.63, 0.32), 0.84, -0.8), 11.91, wet=0.13, reverb=reverb)
    _mix(bus, _phase_sine(1_100.0, 380.0, 0.56, 0.09) * _fade(int(0.56 * SR), 0.01, 0.13), 11.93, pan=-0.25)

    cues["cloud_to_sea"] = 13.60
    _mix(bus, _air_whoosh(0.86, 0.55, 1_100.0, 220.0), 13.56, pan=0.05, wet=0.19, reverb=reverb)
    _mix(bus, _puff(0.32, 0.18), 13.88, pan=0.22)

    cues["sea"] = 14.0
    _add_wave_train(bus, reverb)
    _mix(bus, _splash(0.8, 0.31), 14.05, pan=0.4, wet=0.15, reverb=reverb)
    for when, level, pan in ((14.72, 0.11, -0.54), (16.02, 0.095, 0.45), (17.18, 0.1, -0.1)):
        _mix(bus, _gull_call(0.72, level), when, pan=pan, wet=0.09, reverb=reverb)
    _mix(bus, _ship_creak(0.9, 0.12), 15.38, pan=-0.32, wet=0.16, reverb=reverb)
    _mix(bus, _ship_creak(0.8, 0.14), 17.02, pan=0.35, wet=0.17, reverb=reverb)
    _mix(bus, _ship_creak(0.72, 0.1), 18.03, pan=-0.18, wet=0.15, reverb=reverb)

    cues["landfall_rumble"] = 18.50
    _mix(bus, _rumble(1.64, 0.34), 18.42, pan=0.0, wet=0.14, reverb=reverb)
    _mix(bus, _splash(0.52, 0.16), 18.52, pan=0.55)

    cues["comic_brake"] = 20.0
    _mix(bus, _brake_reaction(0.95, 0.47), 19.98, pan=0.06, wet=0.14, reverb=reverb)

    # 20.5–22.3 s is intentionally a comic pocket of air.  Leave only a very
    # quiet distant horizon and one isolated gull so the next fireworks cue has
    # room to arrive.
    cues["comic_pause"] = 20.5
    pause_air = 0.0045 * _butter(RNG.normal(0.0, 1.0, int(2.05 * SR)), 150.0, 800.0, 3)
    pause_air *= _fade(len(pause_air), 0.3, 0.5)
    _mix(bus, pause_air, 20.35, pan=-0.15)
    cues["distant_gull"] = 21.4
    _mix(bus, _gull_call(0.64, 0.036), 21.4, pan=0.72)

    cues["fireworks"] = 22.45
    for when, gain, pan, seed in (
        (22.45, 0.45, -0.63, 1),
        (23.13, 0.52, 0.42, 2),
        (23.88, 0.57, -0.05, 3),
        (24.67, 0.63, 0.35, 4),
        (25.38, 0.7, -0.32, 5),
    ):
        firework = _firework(1.35, gain, np.random.default_rng(10_000 + seed))
        _mix(bus, firework, when, pan=pan, wet=0.12, reverb=reverb)
    # A light, non-verbal festive air under the bursts: filtered crowd-like
    # motion, kept low enough that it reads as distance, not a new voice.
    festive = _butter(RNG.normal(0.0, 1.0, int(3.55 * SR)), 240.0, 1_800.0, 3)
    festive *= 0.006 + 0.004 * np.sin(2.0 * np.pi * 0.8 * _seconds(3.55))
    _mix(bus, festive, 22.38, pan=0.05, wet=0.05, reverb=reverb)

    cues["next_turn_click"] = 24.72
    _mix(bus, click, 24.72, gain=1.4, pan=-0.28, wet=0.13, reverb=reverb)
    _mix(bus, check, 24.79, gain=0.70, pan=-0.20, wet=0.20, reverb=reverb)

    cues["golden_compass_title"] = 26.0
    _mix(bus, _compass_impact(1.9, 0.78), 26.0, pan=0.0, wet=0.25, reverb=reverb)
    for when, freq, gain, pan in (
        (26.09, 1_260.0, 0.11, -0.45),
        (26.25, 1_540.0, 0.095, 0.2),
        (26.47, 1_910.0, 0.075, 0.64),
        (26.78, 2_360.0, 0.055, -0.1),
        (27.11, 2_850.0, 0.038, 0.48),
    ):
        _mix(
            bus,
            _bell(freq, 0.5, gain, 0.22, ratios=(1.0, 1.98, 3.96), weights=(1.0, 0.2, 0.05)),
            when,
            pan=pan,
            wet=0.22,
            reverb=reverb,
        )

    cues["final_glint"] = 28.5
    _mix(bus, _glint(0.78, 0.37), 28.5, pan=0.2, wet=0.23, reverb=reverb)
    _mix(bus, _bell(2_940.0, 0.84, 0.1, 0.4), 28.53, pan=-0.18, wet=0.2, reverb=reverb)

    # Blend the early reflections late so every transient remains intelligible.
    bus += 0.42 * reverb
    # A gentle final ceiling keeps deterministic random peaks well clear of
    # integer clipping while retaining healthy trailer-stem level.
    peak = float(np.max(np.abs(bus)))
    if peak > 0.9:
        bus *= 0.9 / peak
    return bus, cues


def render(output_path: str | Path) -> Path:
    bus, cues = build_foley()
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = np.clip(np.round(bus.T * 32_767.0), -32_768, 32_767).astype(np.int16)
    wavfile.write(path, SR, pcm)
    peak = float(np.max(np.abs(bus)))
    rms = float(np.sqrt(np.mean(bus**2)))
    print(f"Wrote {path} | {DURATION:.2f}s | {SR}Hz stereo | peak {peak:.4f} | RMS {rms:.4f}")
    print("Cues: " + ", ".join(f"{name}={when:.2f}s" for name, when in cues.items()))
    return path


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python3 foley.py OUTPUT.wav")
    render(sys.argv[1])
