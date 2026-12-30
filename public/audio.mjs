// Procedural Web Audio engine for Meridian.
// Milestones can also use local foley. A missing recording never delays play.

import { createMusic } from './music.mjs'

const PENTATONIC = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66] // D major pentatonic
const FANFARES = new Set(['levelUp', 'milestone', 'wonder', 'mistLift', 'siegeLift', 'landfall', 'turnEnd', 'focusDone', 'breakthrough'])

function createNoiseBuffer(ctx, seconds = 2.5) {
  const rate = ctx.sampleRate || 44100
  const length = Math.max(1, Math.floor(rate * seconds))
  const buffer = ctx.createBuffer(1, length, rate)
  const data = buffer.getChannelData(0)
  // Deterministic soft pink-ish noise so ambience and foley sound warm, not harsh.
  let seed = 240621
  let b0 = 0,
    b1 = 0,
    b2 = 0
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0
    const white = (seed / 4294967296) * 2 - 1
    b0 = 0.997 * b0 + white * 0.029
    b1 = 0.985 * b1 + white * 0.032
    b2 = 0.95 * b2 + white * 0.048
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4))
  }
  return buffer
}

export function createAudio({
  AudioContext: Ctor = globalThis.AudioContext || globalThis.webkitAudioContext,
  document: doc = globalThis.document,
  storage = globalThis.localStorage,
  mixKey = 'meridian.mix.1',
  tracks = {},
  fetch: fetcher = globalThis.fetch?.bind(globalThis),
  setTimeout: later = globalThis.setTimeout?.bind(globalThis),
  clearTimeout: cancel = globalThis.clearTimeout?.bind(globalThis),
} = {}) {
  let ctx = null
  let master = null
  let wetIn = null
  let noiseBuffer = null
  let enabled = false
  let ambienceEnabled = true
  let musicEnabled = true
  let scene = 'world'
  let musicTheme = 'crownlands'
  let season = 0
  let focused = false
  let ambient = null
  let gullTimer = null
  let mixNodes = new Map()
  let mixTimers = new Map()
  let mixState = { waves: false, rain: false, hearth: false, birds: false }
  try {
    const saved = storage?.getItem?.(mixKey)
    if (saved) {
      const parsed = JSON.parse(saved)
      for (const k of Object.keys(mixState)) {
        if (parsed && typeof parsed[k] === 'boolean') mixState[k] = parsed[k]
      }
    }
  } catch {}

  const music = createMusic({
    getContext: () => ctx,
    getDestination: () => master,
    getWet: () => wetIn,
    tracks,
    fetch: fetcher,
    document: doc,
  })

  function ensureContext() {
    if (!Ctor) return null
    if (!ctx) {
      try {
        ctx = new Ctor()
      } catch {
        return null
      }
      master = ctx.createGain()
      master.gain.value = 0.78
      master.connect(ctx.destination)

      // Gentle early reflections give bells and wood taps a warm storybook room.
      if (typeof ctx.createDelay === 'function' && typeof ctx.createBiquadFilter === 'function') {
        wetIn = ctx.createGain()
        const damp = ctx.createBiquadFilter()
        damp.type = 'lowpass'
        damp.frequency.value = 2300
        const wetOut = ctx.createGain()
        wetOut.gain.value = 0.2
        wetIn.connect(damp)
        for (const [delayTime, gain] of [
          [0.067, 0.58],
          [0.119, 0.36],
        ]) {
          const delay = ctx.createDelay(0.5)
          delay.delayTime.value = delayTime
          const tap = ctx.createGain()
          tap.gain.value = gain
          damp.connect(delay)
          delay.connect(tap)
          tap.connect(wetOut)
        }
        wetOut.connect(master)
      }
      if (typeof ctx.createBuffer === 'function') noiseBuffer = createNoiseBuffer(ctx)
    }
    if (ctx.state === 'suspended') ctx.resume?.().catch?.(() => {})
    return ctx
  }

  function route(node, pan = 0, wet = 0) {
    let tail = node
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner()
      panner.pan.value = Math.max(-0.9, Math.min(0.9, pan))
      tail.connect(panner)
      tail = panner
    }
    tail.connect(master)
    if (wet > 0 && wetIn) {
      const send = ctx.createGain()
      send.gain.value = wet
      tail.connect(send)
      send.connect(wetIn)
    }
  }

  function bell(
    freq,
    {
      delay = 0,
      duration = 0.55,
      gain = 0.08,
      pan = 0,
      wet = 0.28,
      ratios = [
        [1, 1],
        [2.01, 0.26],
        [3.0, 0.11],
      ],
    } = {},
  ) {
    const start = ctx.currentTime + delay
    for (const [ratio, weight] of ratios) {
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq * ratio, start)
      const tail = duration / (1 + (ratio - 1) * 0.45)
      env.gain.setValueAtTime(0.0001, start)
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * weight), start + 0.011)
      env.gain.exponentialRampToValueAtTime(0.0001, start + tail)
      osc.connect(env)
      route(env, pan, wet)
      osc.start(start)
      osc.stop(start + tail + 0.02)
    }
  }

  function pluck(freq, { delay = 0, duration = 0.26, gain = 0.08, pan = 0, wet = 0.18 } = {}) {
    const start = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const overtone = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, start)
    overtone.type = 'sine'
    overtone.frequency.setValueAtTime(freq * 2.005, start)
    const overGain = ctx.createGain()
    overGain.gain.value = 0.22
    env.gain.setValueAtTime(0.0001, start)
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.005)
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(env)
    overtone.connect(overGain)
    overGain.connect(env)
    route(env, pan, wet)
    osc.start(start)
    overtone.start(start)
    osc.stop(start + duration + 0.02)
    overtone.stop(start + duration + 0.02)
  }

  function noiseBurst({
    delay = 0,
    duration = 0.14,
    gain = 0.06,
    type = 'bandpass',
    fromHz = 1200,
    toHz = fromHz,
    q = 1.4,
    attack = 0.004,
    pan = 0,
    wet = 0.16,
  } = {}) {
    if (!noiseBuffer || typeof ctx.createBufferSource !== 'function') return
    const start = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(Math.max(40, fromHz), start)
    if (toHz !== fromHz) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, toHz), start + duration)
    }
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, start)
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    src.connect(filter)
    filter.connect(env)
    route(env, pan, wet)
    src.start(start, (start * 0.73) % 1.2)
    src.stop(start + duration + 0.03)
  }

  function woodTap({ delay = 0, gain = 0.075, brightness = 1, pan = 0 } = {}) {
    const start = ctx.currentTime + delay
    noiseBurst({
      delay,
      duration: 0.048,
      gain: gain * 0.85,
      type: 'bandpass',
      fromHz: 1850 * brightness,
      q: 1.6,
      attack: 0.0015,
      pan,
      wet: 0.12,
    })
    for (const [hz, w] of [
      [245 * brightness, 0.7],
      [430 * brightness, 0.34],
    ]) {
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(hz, start)
      osc.frequency.exponentialRampToValueAtTime(hz * 0.86, start + 0.08)
      env.gain.setValueAtTime(0.0001, start)
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * w), start + 0.002)
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.095)
      osc.connect(env)
      route(env, pan, 0.14)
      osc.start(start)
      osc.stop(start + 0.11)
    }
  }

  function thud({ delay = 0, gain = 0.14, pitch = 78, duration = 0.36, pan = 0 } = {}) {
    const start = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(pitch * 1.12, start)
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, pitch * 0.62), start + duration * 0.8)
    env.gain.setValueAtTime(0.0001, start)
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.007)
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(env)
    route(env, pan, 0.2)
    osc.start(start)
    osc.stop(start + duration + 0.03)
    noiseBurst({
      delay,
      duration: 0.19,
      gain: gain * 0.5,
      type: 'lowpass',
      fromHz: 260,
      toHz: 120,
      q: 0.8,
      attack: 0.005,
      pan,
      wet: 0.14,
    })
  }

  function gull({ delay = 0, gain = 0.015, pan = 0.45 } = {}) {
    const start = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(920, start)
    osc.frequency.exponentialRampToValueAtTime(1520, start + 0.14)
    osc.frequency.exponentialRampToValueAtTime(1060, start + 0.38)
    osc.frequency.exponentialRampToValueAtTime(760, start + 0.56)
    env.gain.setValueAtTime(0.0001, start)
    env.gain.exponentialRampToValueAtTime(gain, start + 0.06)
    env.gain.exponentialRampToValueAtTime(gain * 0.65, start + 0.28)
    env.gain.exponentialRampToValueAtTime(0.0001, start + 0.58)
    osc.connect(env)
    route(env, pan, 0.35)
    osc.start(start)
    osc.stop(start + 0.6)
  }

  function coins({ delay = 0.08, count = 4, gain = 0.055 } = {}) {
    const pitches = [1174.66, 1479.98, 1760.0, 1975.53, 2349.32]
    const n = Math.max(2, Math.min(pitches.length, count))
    for (let k = 0; k < n; k++) {
      const pan = -0.35 + (k / Math.max(1, n - 1)) * 0.7
      bell(pitches[k], {
        delay: delay + k * 0.078,
        duration: 0.36,
        gain: gain * (1 - k * 0.07),
        pan,
        wet: 0.25,
        ratios: [
          [1, 1],
          [2.02, 0.24],
          [3.96, 0.08],
        ],
      })
      pluck(pitches[k] * 0.5, {
        delay: delay + k * 0.078 + 0.01,
        duration: 0.16,
        gain: gain * 0.36,
        pan: pan * 0.6,
        wet: 0.12,
      })
    }
  }

  function clearGullTimer() {
    if (gullTimer != null && cancel) cancel(gullTimer)
    gullTimer = null
  }

  function scheduleGull() {
    clearGullTimer()
    if (!shouldRunAmbience() || !later || (scene !== 'sea' && scene !== 'town')) return
    const wait = (scene === 'sea' ? 16000 : 24000) + Math.floor(Math.random() * 14000)
    gullTimer = later(() => {
      gullTimer = null
      if (!shouldRunAmbience() || !ctx || ctx.state === 'suspended') return
      if (scene === 'sea' || scene === 'town') {
        const pan = Math.random() * 1.3 - 0.65
        gull({ gain: scene === 'sea' ? 0.013 : 0.009, pan })
        scheduleGull()
      }
    }, wait)
  }

  function stopMixLayer(key, immediate = false) {
    const t = mixTimers.get(key)
    if (t != null && cancel) cancel(t)
    mixTimers.delete(key)
    const entry = mixNodes.get(key)
    if (!entry) return
    mixNodes.delete(key)
    if (!ctx) return
    const now = ctx.currentTime
    try {
      entry.gain.gain.cancelScheduledValues?.(now)
      if (immediate) {
        entry.gain.gain.setValueAtTime(0.0001, now)
        entry.src?.stop(now + 0.02)
        entry.lfo?.stop(now + 0.02)
      } else {
        entry.gain.gain.setValueAtTime(Math.max(0.0001, entry.gain.gain.value || 0.0001), now)
        entry.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35)
        entry.src?.stop(now + 0.4)
        entry.lfo?.stop(now + 0.4)
      }
    } catch {}
  }

  function stopAllMix(immediate = false) {
    for (const key of [...mixNodes.keys(), ...mixTimers.keys()]) stopMixLayer(key, immediate)
  }

  function syncMix() {
    if (!shouldRunAmbience() || !ctx) {
      stopAllMix(true)
      return
    }
    const specs = {
      waves: { type: 'lowpass', hz: 420, q: 0.7, level: 0.026, lfoHz: 0.13, lfoDepth: 0.013 },
      rain: { type: 'bandpass', hz: 1950, q: 0.55, level: 0.02, lfoHz: 0.22, lfoDepth: 0.004 },
      hearth: { type: 'lowpass', hz: 220, q: 1.1, level: 0.02, lfoHz: 0.35, lfoDepth: 0.007 },
    }
    for (const key of ['waves', 'rain', 'hearth']) {
      if (!mixState[key]) {
        stopMixLayer(key)
        continue
      }
      if (mixNodes.has(key) || !noiseBuffer || typeof ctx.createBufferSource !== 'function') continue
      const spec = specs[key]
      const now = ctx.currentTime
      const src = ctx.createBufferSource()
      src.buffer = noiseBuffer
      src.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = spec.type
      filter.frequency.setValueAtTime(spec.hz, now)
      filter.Q.setValueAtTime(spec.q, now)
      const swell = ctx.createGain()
      swell.gain.setValueAtTime(spec.level, now)
      const lfo = ctx.createOscillator()
      lfo.type = 'sine'
      lfo.frequency.setValueAtTime(spec.lfoHz, now)
      const lfoGain = ctx.createGain()
      lfoGain.gain.setValueAtTime(spec.lfoDepth, now)
      lfo.connect(lfoGain)
      lfoGain.connect(swell.gain)
      const fade = ctx.createGain()
      fade.gain.setValueAtTime(0.0001, now)
      fade.gain.exponentialRampToValueAtTime(1, now + 0.65)
      src.connect(filter)
      filter.connect(swell)
      swell.connect(fade)
      fade.connect(master)
      src.start(now, Math.random() * 1.1)
      lfo.start(now)
      mixNodes.set(key, { src, lfo, gain: fade })
      if (key === 'hearth' && later) {
        const crackle = () => {
          if (!mixState.hearth || !shouldRunAmbience() || !ctx || ctx.state === 'suspended') return
          noiseBurst({
            duration: 0.024,
            gain: 0.012 + Math.random() * 0.012,
            type: 'highpass',
            fromHz: 2400 + Math.random() * 1800,
            q: 1.8,
            attack: 0.001,
            pan: Math.random() * 0.8 - 0.4,
            wet: 0.08,
          })
          mixTimers.set('hearth', later(crackle, 900 + Math.floor(Math.random() * 2400)))
        }
        mixTimers.set('hearth', later(crackle, 700))
      }
    }
    if (mixState.birds && later && !mixTimers.has('birds')) {
      const chirp = () => {
        if (!mixState.birds || !shouldRunAmbience() || !ctx || ctx.state === 'suspended') {
          mixTimers.delete('birds')
          return
        }
        const pan = Math.random() * 1.2 - 0.6
        const base = 1760 + Math.random() * 620
        pluck(base, { duration: 0.09, gain: 0.016, pan, wet: 0.24 })
        pluck(base * 1.18, { delay: 0.09, duration: 0.11, gain: 0.014, pan, wet: 0.24 })
        mixTimers.set('birds', later(chirp, 4800 + Math.floor(Math.random() * 5600)))
      }
      mixTimers.set('birds', later(chirp, 1600))
    } else if (!mixState.birds) {
      stopMixLayer('birds', true)
    }
  }

  function setMix(partial = {}) {
    for (const key of Object.keys(mixState)) {
      if (partial[key] !== undefined) mixState[key] = !!partial[key]
    }
    try {
      storage?.setItem?.(mixKey, JSON.stringify(mixState))
    } catch {}
    if (ctx) syncMix()
    return { ...mixState }
  }

  function stopAmbience(immediate = false) {
    clearGullTimer()
    stopAllMix(immediate)
    if (!ambient) return
    const { src, lfo, gain } = ambient
    ambient = null
    if (!ctx) return
    const now = ctx.currentTime
    try {
      gain.gain.cancelScheduledValues?.(now)
      if (immediate) {
        gain.gain.setValueAtTime(0.0001, now)
        src.stop(now + 0.02)
        lfo.stop(now + 0.02)
      } else {
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value || 0.0001), now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45)
        src.stop(now + 0.5)
        lfo.stop(now + 0.5)
      }
    } catch {}
  }

  function shouldRunAmbience() {
    return enabled && ambienceEnabled && scene !== 'none' && doc?.hidden !== true
  }

  function syncAmbience() {
    if (!shouldRunAmbience()) {
      stopAmbience()
      return
    }
    if (!ctx) return
    if (ambient?.scene === scene) return
    stopAmbience()
    if (
      !noiseBuffer ||
      typeof ctx.createBufferSource !== 'function' ||
      typeof ctx.createBiquadFilter !== 'function'
    ) {
      return
    }
    const spec = {
      world: { type: 'bandpass', hz: 360, q: 0.9, level: 0.016, lfoHz: 0.11, lfoDepth: 0.006 },
      sea: { type: 'lowpass', hz: 540, q: 0.7, level: 0.028, lfoHz: 0.16, lfoDepth: 0.012 },
      town: { type: 'lowpass', hz: 450, q: 0.85, level: 0.022, lfoHz: 0.14, lfoDepth: 0.008 },
    }[scene]
    if (!spec) return

    const now = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer
    src.loop = true

    const filter = ctx.createBiquadFilter()
    filter.type = spec.type
    filter.frequency.setValueAtTime(spec.hz, now)
    filter.Q.setValueAtTime(spec.q, now)

    const swell = ctx.createGain()
    swell.gain.setValueAtTime(spec.level, now)

    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.setValueAtTime(spec.lfoHz, now)
    const lfoGain = ctx.createGain()
    lfoGain.gain.setValueAtTime(spec.lfoDepth, now)
    lfo.connect(lfoGain)
    lfoGain.connect(swell.gain)

    const fade = ctx.createGain()
    fade.gain.setValueAtTime(0.0001, now)
    fade.gain.exponentialRampToValueAtTime(1, now + 1.1)

    src.connect(filter)
    filter.connect(swell)
    swell.connect(fade)
    fade.connect(master)

    src.start(now)
    lfo.start(now)
    ambient = { scene, src, lfo, gain: fade }
    scheduleGull()
    syncMix()
  }

  function chime(notes = [392, 587], length = 0.5) {
    if (!enabled) return false
    if (!ensureContext()) return false
    notes.forEach((f, k) => {
      bell(f, {
        delay: k * 0.09,
        duration: length,
        gain: 0.072,
        pan: notes.length > 1 ? -0.25 + (k / (notes.length - 1)) * 0.5 : 0,
      })
    })
    return true
  }

  function play(cue, opts = {}) {
    if (!enabled) return false
    if (!ensureContext()) return false
    syncAmbience()
    syncMusic()
    if (FANFARES.has(cue)) music.duck(cue === 'wonder' ? 2.1 : 1.5, 0.3)
    switch (cue) {
      case 'complete': {
        woodTap({ gain: 0.07, brightness: 1.18, pan: -0.1 })
        bell(1108.73, { delay: 0.045, duration: 0.45, gain: 0.068, pan: 0.14 })
        if (opts.gold !== 0) {
          coins({ delay: 0.11, count: opts.gold >= 25 ? 5 : opts.gold >= 15 ? 4 : 3 })
        }
        return true
      }
      case 'levelUp': {
        woodTap({ gain: 0.07, brightness: 1.0, pan: -0.25 })
        woodTap({ delay: 0.08, gain: 0.08, brightness: 1.15, pan: 0.2 })
        thud({ delay: 0.12, gain: 0.12, pitch: 72 })
        ;[392, 493.88, 587.33, 783.99, 987.77].forEach((hz, k) =>
          bell(hz, { delay: 0.14 + k * 0.08, duration: 0.78, gain: 0.072, pan: -0.3 + k * 0.15 }),
        )
        return true
      }
      case 'milestone': {
        noiseBurst({ delay: 0, duration: 0.32, gain: 0.04, fromHz: 320, toHz: 1800, attack: 0.08 })
        thud({ delay: 0.12, gain: 0.14, pitch: 64 })
        ;[392, 587.33, 739.99, 880, 1174.66].forEach((hz, k) =>
          bell(hz, { delay: 0.14 + k * 0.085, duration: 0.95, gain: 0.074, pan: -0.35 + k * 0.17 }),
        )
        return true
      }
      case 'wonder': {
        noiseBurst({ delay: 0, duration: 0.42, gain: 0.05, fromHz: 240, toHz: 1650, attack: 0.12 })
        thud({ delay: 0.24, gain: 0.18, pitch: 62, duration: 0.52 })
        const notes = opts.goldenAge
          ? [329.63, 392, 493.88, 587.33, 783.99, 987.77, 1174.66]
          : [329.63, 392, 493.88, 659.25, 783.99]
        notes.forEach((hz, k) =>
          bell(hz, {
            delay: 0.28 + k * 0.095,
            duration: opts.goldenAge ? 1.35 : 1.05,
            gain: 0.076,
            pan: -0.4 + (k / Math.max(1, notes.length - 1)) * 0.8,
            wet: 0.36,
          }),
        )
        return true
      }
      // Building a wonder: stones, hammers and a crane, then the unveiling.
      case 'stone': {
        const n = opts.step || 0
        thud({ gain: opts.last ? 0.17 : 0.1 + (n % 3) * 0.012, pitch: opts.last ? 58 : 92 - n * 3, duration: 0.3, pan: opts.pan || 0 })
        noiseBurst({ delay: 0.012, duration: 0.11, gain: 0.034, fromHz: 2300, toHz: 900, q: 0.9, pan: opts.pan || 0 })
        return true
      }
      case 'flag': {
        for (const [k, delay] of [0, 0.13, 0.24, 0.4].entries())
          noiseBurst({ delay, duration: 0.1, gain: 0.036 - k * 0.006, fromHz: 700, toHz: 1900, q: 0.8, attack: 0.02 })
        pluck(587.33, { delay: 0.1, gain: 0.05, duration: 0.34, pan: -0.1 })
        pluck(880, { delay: 0.22, gain: 0.05, duration: 0.42, pan: 0.12 })
        return true
      }
      case 'hammer': {
        const n = opts.step || 0
        woodTap({ gain: 0.05, brightness: 0.82 + (n % 3) * 0.14, pan: opts.pan || 0 })
        bell(1568 + (n % 2) * 190, { delay: 0.004, duration: 0.09, gain: 0.012, pan: opts.pan || 0, wet: 0.2 })
        return true
      }
      case 'crane': {
        // Rope over a wooden wheel.
        for (let k = 0; k < 6; k++)
          noiseBurst({ delay: k * 0.17, duration: 0.13, gain: 0.014, fromHz: 420 + (k % 2) * 90, toHz: 560, q: 7, attack: 0.05, pan: 0.2 })
        return true
      }
      case 'hush': {
        // The score steps back for the whole unveiling.
        music.duck(6.6, 0.2)
        noiseBurst({ duration: 1.5, gain: 0.02, type: 'lowpass', fromHz: 260, toHz: 900, q: 0.7, attack: 1.1 })
        return true
      }
      case 'ropes': {
        for (const [delay, pan] of [[0, -0.3], [0.2, 0.3]]) {
          noiseBurst({ delay, duration: 0.06, gain: 0.07, fromHz: 2600, toHz: 900, attack: 0.001, pan })
          pluck(196, { delay, duration: 0.12, gain: 0.04, pan })
        }
        return true
      }
      case 'canvas': {
        noiseBurst({ duration: 0.75, gain: 0.075, fromHz: 1500, toHz: 320, q: 0.6, attack: 0.09, pan: 0.15 })
        thud({ delay: 0.62, gain: 0.09, pitch: 60, duration: 0.4, pan: 0.25 })
        return true
      }
      case 'unveil': {
        thud({ gain: 0.15, pitch: 56, duration: 0.7 })
        ;[293.66, 440, 587.33, 739.99, 880, 1174.66, 1479.98].forEach((hz, k) =>
          bell(hz, { delay: 0.06 + k * 0.12, duration: 2.1, gain: 0.07 - k * 0.003, pan: -0.42 + k * 0.14, wet: 0.42 }),
        )
        // A held chord lets the birds go.
        ;[293.66, 369.99, 440, 587.33].forEach((hz, k) =>
          bell(hz, { delay: 1.35 + k * 0.03, duration: 3, gain: 0.05, pan: -0.24 + k * 0.16, wet: 0.45 }),
        )
        return true
      }
      case 'mistLift': {
        noiseBurst({ delay: 0, duration: 0.5, gain: 0.042, fromHz: 420, toHz: 1750, attack: 0.14 })
        ;[329.63, 392, 493.88, 659.25, 783.99, 987.77].forEach((hz, k) =>
          bell(hz, { delay: 0.08 + k * 0.085, duration: 0.92, gain: 0.068, pan: -0.35 + k * 0.14 }),
        )
        return true
      }
      case 'errand': {
        woodTap({ gain: 0.08, brightness: 0.96, pan: -0.15 })
        woodTap({ delay: 0.09, gain: 0.085, brightness: 1.18, pan: 0.15 })
        coins({ delay: 0.14, count: 4, gain: 0.058 })
        return true
      }
      case 'siegeAlarm': {
        // Warm low watch-horn fifth: unmistakable warning without harshness.
        thud({ delay: 0, gain: 0.11, pitch: 82, duration: 0.34 })
        bell(220, { delay: 0.04, duration: 0.85, gain: 0.065, pan: -0.18, ratios: [[1, 1], [1.5, 0.35]] })
        bell(164.81, { delay: 0.24, duration: 1.05, gain: 0.075, pan: 0.18, ratios: [[1, 1], [1.5, 0.3]] })
        return true
      }
      case 'siegeLift': {
        thud({ delay: 0, gain: 0.11, pitch: 96, duration: 0.24 })
        ;[293.66, 440, 587.33, 739.99, 880].forEach((hz, k) =>
          bell(hz, { delay: 0.06 + k * 0.075, duration: 0.95, gain: 0.072, pan: -0.3 + k * 0.15 }),
        )
        coins({ delay: 0.28, count: 6, gain: 0.062 })
        return true
      }
      // A few notes each, so you know who is talking.
      case 'voice': {
        const { who } = opts
        if (who === 'maud') [329.63, 261.63].forEach((hz, k) => bell(hz, { delay: k * 0.17, duration: 0.5, gain: 0.05 }))
        else if (who === 'dabney')
          [440, 523.25, 493.88, 659.25].forEach((hz, k) => pluck(hz, { delay: k * 0.055, duration: 0.16, gain: 0.05 }))
        else if (who === 'ashlar') {
          woodTap({ gain: 0.06, brightness: 0.8 })
          woodTap({ delay: 0.12, gain: 0.05, brightness: 0.7 })
          thud({ delay: 0.13, gain: 0.07, pitch: 88, duration: 0.2 })
        } else if (who === 'wren')
          [1174.66, 1567.98].forEach((hz, k) => pluck(hz, { delay: k * 0.07, duration: 0.1, gain: 0.035 }))
        else if (who === 'hartley')
          [261.63, 392].forEach((hz, k) => bell(hz, { delay: k * 0.13, duration: 0.6, gain: 0.05, ratios: [[1, 1], [2, 0.4], [3, 0.2]] }))
        else [493.88, 587.33, 783.99].forEach((hz, k) => pluck(hz, { delay: k * 0.075, duration: 0.18, gain: 0.05 }))
        return true
      }
      case 'decree': {
        noiseBurst({ delay: 0, duration: 0.24, gain: 0.045, fromHz: 900, toHz: 3400, attack: 0.03 })
        thud({ delay: 0.11, gain: 0.13, pitch: 76, duration: 0.28 })
        ;[392, 587.33, 783.99].forEach((hz, k) =>
          bell(hz, { delay: 0.15 + k * 0.08, duration: 0.72, gain: 0.07, pan: -0.2 + k * 0.2 }),
        )
        return true
      }
      case 'plan': {
        woodTap({ gain: 0.06, brightness: 1.08 })
        pluck(587.33, { delay: 0.03, gain: 0.065, duration: 0.24 })
        pluck(739.99, { delay: 0.09, gain: 0.06, duration: 0.28, pan: 0.14 })
        return true
      }
      case 'unplan': {
        pluck(587.33, { gain: 0.05, duration: 0.18 })
        pluck(440, { delay: 0.06, gain: 0.045, duration: 0.2 })
        return true
      }
      case 'tick': {
        woodTap({ gain: 0.048, brightness: opts.done === false ? 0.85 : 1.24 })
        if (opts.allDone) {
          bell(880, { delay: 0.04, duration: 0.35, gain: 0.055 })
          bell(1174.66, { delay: 0.11, duration: 0.42, gain: 0.05, pan: 0.16 })
        }
        return true
      }
      case 'travel': {
        noiseBurst({ delay: 0, duration: 0.32, gain: 0.038, fromHz: 550, toHz: 2100, attack: 0.05 })
        ;[392, 493.88, 587.33].forEach((hz, k) =>
          bell(hz, { delay: 0.06 + k * 0.075, duration: 0.5, gain: 0.058, pan: -0.2 + k * 0.2 }),
        )
        return true
      }
      case 'sea': {
        noiseBurst({ delay: 0, duration: 0.46, gain: 0.048, fromHz: 1100, toHz: 280, attack: 0.08 })
        bell(440, { delay: 0.08, duration: 0.65, gain: 0.052, pan: -0.18 })
        bell(659.25, { delay: 0.17, duration: 0.72, gain: 0.054, pan: 0.2 })
        return true
      }
      case 'steer': {
        woodTap({ gain: 0.06, brightness: 0.88 })
        pluck(440, { delay: 0.03, gain: 0.065 })
        bell(659.25, { delay: 0.1, duration: 0.46, gain: 0.055, pan: 0.2 })
        return true
      }
      case 'landfall': {
        noiseBurst({ delay: 0, duration: 0.38, gain: 0.048, fromHz: 240, toHz: 1400, attack: 0.06 })
        ;[392, 523.25, 659.25, 783.99, 1046.5].forEach((hz, k) =>
          bell(hz, { delay: 0.09 + k * 0.09, duration: 1.05, gain: 0.072, pan: -0.35 + k * 0.17 }),
        )
        return true
      }
      case 'turnEnd': {
        ;[392, 493.88, 587.33, 783.99].forEach((hz, k) =>
          bell(hz, { delay: k * 0.1, duration: 1.15, gain: 0.072, pan: -0.3 + k * 0.2 }),
        )
        if (opts.gold > 0) coins({ delay: 0.34, count: 5, gain: 0.052 })
        return true
      }
      case 'focusStart': {
        woodTap({ gain: 0.055, brightness: 1.25 })
        bell(659.25, { delay: 0.05, duration: 0.45, gain: 0.055 })
        bell(880, { delay: 0.14, duration: 0.55, gain: 0.05 })
        return true
      }
      case 'focusDone': {
        thud({ gain: 0.1, pitch: 84, duration: 0.42 })
        ;[392, 523.25, 659.25, 783.99].forEach((hz, k) =>
          bell(hz, { delay: 0.06 + k * 0.11, duration: 1.1, gain: 0.068 }),
        )
        return true
      }
      case 'townTap': {
        const idx = Math.abs(Math.trunc(Number(opts.variant) || 0)) % PENTATONIC.length
        pluck(PENTATONIC[idx], { gain: 0.062, duration: 0.26, pan: (idx / 5) * 0.4 - 0.2 })
        return true
      }
      case 'townHammer': {
        woodTap({ gain: 0.052, brightness: 0.92 + ((opts.step || 0) % 3) * 0.12, pan: opts.pan || 0 })
        return true
      }
      case 'townShip': {
        bell(523.25, { gain: 0.056, duration: 0.62, pan: 0.15 })
        bell(783.99, { delay: 0.09, gain: 0.042, duration: 0.55, pan: -0.1 })
        return true
      }
      case 'city': {
        pluck(329.63, { gain: 0.055, duration: 0.3 })
        bell(493.88, { delay: 0.07, duration: 0.46, gain: 0.055, pan: 0.12 })
        return true
      }
      case 'undo':
      case 'reopen': {
        pluck(523.25, { gain: 0.052, duration: 0.2 })
        pluck(392, { delay: 0.065, gain: 0.048, duration: 0.24 })
        return true
      }
      case 'splash': {
        const pan = opts.pan || 0
        noiseBurst({ duration: 0.14, gain: 0.036, type: 'bandpass', fromHz: 1400, toHz: 650, q: 1.1, pan, wet: 0.24 })
        bell(1046.5 + (opts.step || 0) * 60, { delay: 0.025, duration: 0.34, gain: 0.042, pan, wet: 0.3 })
        return true
      }
      case 'bell': {
        const pan = opts.pan || 0
        bell(opts.pitch || 587.33, {
          duration: 1.55,
          gain: 0.075,
          pan,
          wet: 0.42,
          ratios: [
            [1, 1],
            [2.0, 0.36],
            [2.98, 0.18],
            [4.12, 0.08],
          ],
        })
        return true
      }
      case 'purr': {
        const pan = opts.pan || 0
        ;[210, 248, 224].forEach((hz, k) =>
          pluck(hz, { delay: k * 0.08, duration: 0.14, gain: 0.044, pan, wet: 0.12 }),
        )
        return true
      }
      case 'ember': {
        const pan = opts.pan || 0
        noiseBurst({ duration: 0.09, gain: 0.038, type: 'highpass', fromHz: 2100, q: 1.2, pan })
        ;[783.99, 987.77, 1174.66].forEach((hz, k) =>
          bell(hz, { delay: 0.03 + k * 0.055, duration: 0.35, gain: 0.035, pan, wet: 0.26 }),
        )
        return true
      }
      case 'flutter': {
        const pan = opts.pan || 0
        for (let k = 0; k < 4; k++)
          noiseBurst({
            delay: k * 0.055,
            duration: 0.075,
            gain: 0.03 - k * 0.004,
            type: 'bandpass',
            fromHz: 950 + k * 220,
            toHz: 1700,
            q: 1.3,
            pan: pan + (k - 1.5) * 0.15,
          })
        return true
      }
      case 'airship': {
        const pan = opts.pan || 0
        bell(329.63, { duration: 0.65, gain: 0.048, pan, wet: 0.3, ratios: [[1, 1], [1.5, 0.35], [2, 0.2]] })
        noiseBurst({ delay: 0.05, duration: 0.26, gain: 0.028, type: 'bandpass', fromHz: 1600, toHz: 800, pan })
        return true
      }
      case 'whale': {
        const start = ctx.currentTime
        const osc = ctx.createOscillator()
        const env = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(196, start)
        osc.frequency.exponentialRampToValueAtTime(293.66, start + 0.55)
        osc.frequency.exponentialRampToValueAtTime(164.81, start + 1.45)
        env.gain.setValueAtTime(0.0001, start)
        env.gain.exponentialRampToValueAtTime(0.055, start + 0.28)
        env.gain.exponentialRampToValueAtTime(0.0001, start + 1.55)
        osc.connect(env)
        route(env, opts.pan || 0, 0.45)
        osc.start(start)
        osc.stop(start + 1.6)
        return true
      }
      case 'bottle': {
        woodTap({ gain: 0.068, brightness: 1.45, pan: opts.pan || 0 })
        bell(880, { delay: 0.06, duration: 0.55, gain: 0.05, pan: opts.pan || 0, wet: 0.35 })
        bell(1318.5, { delay: 0.14, duration: 0.65, gain: 0.042, pan: opts.pan || 0, wet: 0.35 })
        return true
      }
      case 'bard': {
        const pan = opts.pan || 0
        ;[587.33, 739.99, 880, 1174.66, 987.77].forEach((hz, k) =>
          pluck(hz, { delay: k * 0.085, duration: 0.32, gain: 0.054, pan, wet: 0.25 }),
        )
        return true
      }
      case 'camera': {
        woodTap({ gain: 0.065, brightness: 1.55 })
        bell(1174.66, { delay: 0.05, duration: 0.38, gain: 0.046, wet: 0.28 })
        return true
      }
      // The prologue. A nib on parchment, a lamp through mist, paper standing up.
      case 'quill': {
        const n = opts.step || 0
        for (let k = 0; k < 2 + (n % 2); k++)
          noiseBurst({
            delay: k * 0.085,
            duration: 0.07 + ((n + k) % 3) * 0.025,
            gain: 0.02,
            type: 'bandpass',
            fromHz: 3100 + ((n * 7 + k * 3) % 5) * 260,
            toHz: 4300 - k * 500,
            q: 2.4,
            attack: 0.018,
            pan: opts.pan || 0,
            wet: 0.08,
          })
        return true
      }
      // A wick catching, and the light it makes.
      case 'lamp': {
        const pan = opts.pan || 0
        const hz = PENTATONIC[(opts.step || 0) % PENTATONIC.length] / (opts.big ? 2 : 1)
        noiseBurst({ duration: opts.big ? 0.42 : 0.2, gain: opts.big ? 0.03 : 0.016, type: 'bandpass', fromHz: 2400, toHz: 700, q: 0.9, attack: 0.02, pan })
        bell(hz, { delay: 0.05, duration: opts.big ? 1.9 : 0.9, gain: opts.big ? 0.05 : 0.026, pan, wet: 0.5 })
        if (opts.big) bell(hz * 1.5, { delay: 0.16, duration: 1.7, gain: 0.032, pan: pan * 0.6, wet: 0.55 })
        return true
      }
      case 'idea': {
        const hz = PENTATONIC[(opts.step || 0) % PENTATONIC.length]
        pluck(hz, { gain: 0.034, duration: 0.34, pan: opts.pan || 0, wet: 0.3 })
        noiseBurst({ duration: 0.12, gain: 0.014, type: 'bandpass', fromHz: 2900, toHz: 4100, q: 2, attack: 0.02, pan: opts.pan || 0 })
        return true
      }
      case 'sweep': {
        const n = Math.max(0, opts.step || 0)
        const hz = PENTATONIC[n % PENTATONIC.length] * (n >= PENTATONIC.length ? 2 : 1)
        bell(hz, { duration: 0.9, gain: 0.03, pan: opts.pan || 0, wet: 0.5 })
        noiseBurst({ duration: 0.34, gain: 0.012, type: 'bandpass', fromHz: 900, toHz: 2100, q: 0.7, attack: 0.12, pan: opts.pan || 0 })
        return true
      }
      case 'popup': {
        const n = opts.step || 0
        const pan = opts.pan || 0
        noiseBurst({ duration: 0.09, gain: 0.05, type: 'bandpass', fromHz: 900, toHz: 3200, q: 0.8, attack: 0.012, pan })
        woodTap({ delay: 0.05, gain: opts.big ? 0.1 : 0.062, brightness: 0.85 + (n % 4) * 0.12, pan })
        if (opts.big) thud({ delay: 0.06, gain: 0.17, pitch: 66, duration: 0.5, pan: pan * 0.5 })
        return true
      }
      case 'fold': {
        const n = opts.step || 0
        noiseBurst({ duration: 0.12, gain: 0.036, type: 'bandpass', fromHz: 2700 - n * 110, toHz: 700, q: 0.8, attack: 0.01, pan: opts.pan || 0 })
        woodTap({ delay: 0.07, gain: 0.034, brightness: 0.95 - n * 0.02, pan: opts.pan || 0 })
        return true
      }
      case 'sunbeam': {
        const pan = opts.pan || 0
        ;[440, 554.37, 659.25, 880, 1108.73].forEach((hz, k) =>
          bell(hz, { delay: k * 0.075, duration: 1.1, gain: 0.05, pan: pan * 0.5 + (k - 2) * 0.12, wet: 0.42 }),
        )
        return true
      }
      case 'spark': {
        ;[587.33, 739.99, 880, 1174.66].forEach((hz, k) =>
          pluck(hz, { delay: k * 0.06, duration: 0.34, gain: 0.062, pan: -0.22 + k * 0.15, wet: 0.3 }),
        )
        bell(1174.66, { delay: 0.24, duration: 0.9, gain: 0.055, pan: 0.18, wet: 0.4 })
        return true
      }
      case 'breakthrough': {
        const buffer = recordings.get('breakthrough')
        if (buffer) {
          stopEffect()
          music.duck(Math.min(9.5, buffer.duration + 0.5), 0.22)
          const src = ctx.createBufferSource()
          const level = ctx.createGain()
          level.gain.value = 0.78
          src.buffer = buffer
          src.connect(level)
          level.connect(master)
          src.onended = () => { if (activeEffect === src) activeEffect = null }
          src.start()
          activeEffect = src
          return true
        }
        // Warm D-major harp sweep & bell fallback when the recording is still loading.
        ;[293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66].forEach((hz, k) =>
          pluck(hz, { delay: k * 0.065, duration: 0.46, gain: 0.056, pan: -0.36 + k * 0.12, wet: 0.36 }),
        )
        ;[587.33, 739.99, 880, 1174.66].forEach((hz, k) =>
          bell(hz, { delay: 0.48 + k * 0.08, duration: 1.65, gain: 0.064, pan: -0.24 + k * 0.16, wet: 0.45 }),
        )
        return true
      }
      default:
        return chime()
    }
  }

  // A recording played to picture. The scene reads its clock, so what is seen
  // stays with what is heard. It answers to the sound switch and nothing else.
  function reel(url, { gain: loud = 0.66, duck = false } = {}) {
    if (!url || !enabled || !ensureContext() || typeof ctx.decodeAudioData !== 'function' || !fetcher) return null
    let buffer = null
    let live = null
    let held = null
    let level = 1
    let ducked = false
    const filter = ctx.createBiquadFilter()
    const out = ctx.createGain()
    filter.type = 'lowpass'
    filter.frequency.value = 20000
    out.gain.value = loud
    filter.connect(out)
    out.connect(master)
    const ready = (async () => {
      try {
        const response = await fetcher(url)
        if (response.ok) buffer = await ctx.decodeAudioData(await response.arrayBuffer())
      } catch {}
      return !!buffer
    })()
    const time = () => (live ? live.at + (ctx.currentTime - live.began) : null)
    const holdDuck = (seconds) => {
      if (!duck) return
      ducked = true
      music.duck(seconds, 0.22)
    }
    const releaseDuck = () => {
      if (!ducked) return
      ducked = false
      music.duck(0.45, 1)
    }
    function stop(fade = 0.5) {
      held = null
      if (!live) {
        releaseDuck()
        return
      }
      const { source, gain } = live
      const now = ctx.currentTime
      live = null
      releaseDuck()
      gain.gain.cancelScheduledValues(now)
      gain.gain.setTargetAtTime(0.0001, now, Math.max(0.01, fade / 4))
      source.stop(now + fade + 0.05)
    }
    // Returns false while the recording is still loading. The scene then keeps
    // its own time and the music joins it at the next cue.
    function play({ at = 0, loop = false, fade = 0.02 } = {}) {
      stop(0.18)
      if (!buffer || at >= buffer.duration) return false
      const now = ctx.currentTime
      const source = ctx.createBufferSource()
      const gain = ctx.createGain()
      source.buffer = buffer
      source.loop = loop
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(1, now + Math.max(0.005, fade))
      source.connect(gain)
      gain.connect(filter)
      source.start(now, at)
      live = { source, gain, began: now, at, loop }
      if (duck && level > 0) holdDuck(loop ? 3600 : Math.max(0.6, buffer.duration - at + 0.4))
      return true
    }
    return {
      ready,
      play,
      stop,
      // Null once a recording has run out, so that a short one can't hold up the story.
      time: () => (live && !live.loop && time() >= buffer.duration ? null : time()),
      tone: (hz, seconds = 0.3) => filter.frequency.setTargetAtTime(hz, ctx.currentTime, seconds / 3),
      // What has reached the ear. Wireless headphones can be a fifth of a second behind.
      heard: () => (live ? time() - (ctx.outputLatency || 0) : null),
      dip(to, seconds = 0.05) {
        if (to === level) return
        level = to
        out.gain.setTargetAtTime(loud * to, ctx.currentTime, seconds / 3)
        if (duck && live) {
          if (to <= 0) releaseDuck()
          else {
            const left = live.loop ? 3600 : Math.max(0.6, (buffer?.duration || 30) - (time() || 0) + 0.4)
            holdDuck(left)
          }
        }
      },
      pause() {
        if (!live) return
        const was = { at: live.loop ? time() % buffer.duration : time(), loop: live.loop }
        stop(0.05)
        held = was
      },
      resume() {
        if (held) play({ ...held, fade: 0.3 })
      },
    }
  }

  function syncMusic() {
    music.configure({
      enabled: enabled && musicEnabled,
      theme: musicTheme,
      season,
      focus: focused,
    })
  }

  // Decode on unlock, never in the timing path. A cold or failed load gets
  // one synthesized cue instead. Finishing a fetch never starts playback.
  const recordings = new Map()
  let activeEffect
  function prepareEffects() {
    if (!fetcher || !ctx.decodeAudioData || recordings.size) return
    const files = [
      ['study', 'audio/effects/study.mp3'],
      ['seal', 'audio/effects/seal.mp3'],
      ['landfall', 'audio/effects/landfall.mp3'],
      ['breakthrough', 'audio/breakthroughs/breakthrough-fanfare.mp3'],
    ]
    for (const [name, url] of files) {
      recordings.set(name, null)
      Promise.resolve().then(() => fetcher(url)).then(async (response) => {
        if (response.ok) recordings.set(name, await ctx.decodeAudioData(await response.arrayBuffer()))
      }).catch(() => {})
    }
  }

  function stopEffect() {
    activeEffect?.stop()
    activeEffect = null
  }

  function moment(name) {
    if (!enabled || !ctx || ctx.state !== 'running' || doc?.hidden) return false
    stopEffect()
    music.duck(1.6, 0.32)
    const buffer = recordings.get(name)
    if (buffer) {
      const src = ctx.createBufferSource()
      const level = ctx.createGain()
      level.gain.value = name === 'seal' ? 0.58 : 0.72
      src.buffer = buffer
      src.connect(level)
      level.connect(master)
      src.onended = () => { if (activeEffect === src) activeEffect = null }
      src.start()
      activeEffect = src
    } else if (name === 'market') {
      noiseBurst({ duration: 0.42, gain: 0.1, fromHz: 2300, toHz: 400, attack: 0.045 })
      woodTap({ delay: 0.18, gain: 0.13, brightness: 0.76 })
      woodTap({ delay: 0.27, gain: 0.055, brightness: 0.9 })
    } else if (name === 'seal') {
      woodTap({ gain: 0.13, brightness: 0.74 })
      thud({ gain: 0.14, pitch: 105 })
    } else if (name === 'study') {
      noiseBurst({ duration: 0.3, gain: 0.055, fromHz: 700, toHz: 3500, attack: 0.08 })
      bell(1318, { delay: 0.18, duration: 0.9, gain: 0.05 })
    } else return play('landfall')
    return true
  }

  function configure({
    sound,
    ambience,
    music: nextMusic,
    scene: nextScene,
    musicTheme: nextTheme,
    season: nextSeason,
    focus: nextFocus,
  } = {}) {
    if (sound !== undefined) enabled = !!sound
    if (!enabled) stopEffect()
    if (ambience !== undefined) ambienceEnabled = ambience !== false
    if (nextMusic !== undefined) musicEnabled = nextMusic !== false
    if (nextScene !== undefined) scene = nextScene || 'none'
    if (nextTheme !== undefined) musicTheme = nextTheme || 'crownlands'
    if (nextSeason !== undefined) season = nextSeason
    if (nextFocus !== undefined) focused = !!nextFocus
    if (enabled && ambienceEnabled && scene !== 'none' && ctx) syncAmbience()
    else if (!shouldRunAmbience()) stopAmbience()
    if (ctx || !(enabled && musicEnabled)) syncMusic()
  }

  function unlock() {
    if (!enabled) return false
    if (!ensureContext()) return false
    prepareEffects()
    syncAmbience()
    syncMusic()
    return true
  }

  function onVisibility() {
    if (doc?.hidden) {
      stopEffect()
      stopAmbience(true)
      music.stop(true)
    } else if (ctx) {
      syncAmbience()
      syncMusic()
    }
  }

  doc?.addEventListener?.('visibilitychange', onVisibility)

  return {
    play,
    moment,
    chime,
    configure,
    unlock,
    reel,
    setMix,
    mix: () => ({ ...mixState }),
    state: () => ({
      enabled,
      ambience: ambienceEnabled,
      music: musicEnabled,
      musicPlaying: music.state().running,
      musicTheme: music.state().theme,
      scene,
      activeAmbience: ambient?.scene || null,
      mix: { ...mixState },
    }),
    dispose() {
      stopEffect()
      stopAmbience(true)
      music.dispose()
      doc?.removeEventListener?.('visibilitychange', onVisibility)
    },
  }
}
