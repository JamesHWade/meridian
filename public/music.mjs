// Procedural, scene- and season-aware cozy strategy soundtrack for Meridian.
// Built on Web Audio lookahead scheduling with warm acoustic-style synthesis
// (harp/lute, wooden flute, string pad, celesta, acoustic bass) and intentional
// breathing interludes so it stays pleasant across long work sessions.

export const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12)

// Each bar has 6 eighth-note steps (6/8 lilt echoing Meridian's trailer jig).
// Melody tokens: MIDI note number, '_' to sustain, '.' for rest.
export const THEMES = {
  crownlands: {
    name: 'The Crownlands',
    stepSec: 0.255, // ~78 dotted-quarter BPM, relaxed sunlit pastoral lilt
    chords: [
      { bass: 50, notes: [57, 62, 66] }, // D
      { bass: 43, notes: [55, 59, 62] }, // G
      { bass: 45, notes: [57, 61, 64] }, // A
      { bass: 47, notes: [54, 59, 62] }, // Bm
      { bass: 43, notes: [55, 59, 62] }, // G
      { bass: 42, notes: [54, 57, 62] }, // D/F#
      { bass: 45, notes: [55, 57, 61] }, // A7
      { bass: 50, notes: [54, 57, 62] }, // D
    ],
    // Phrase A echoes trailer/score.py's D-major signature motif at a calm pace.
    phrases: {
      A: [
        [69, '.', 74, 78, '.', 76],
        [74, '_', '.', 71, '.', 74],
        [76, '.', 73, 69, 71, 73],
        [74, '_', 78, 81, '_', 78],
        [79, '_', 78, 76, '.', 74],
        [74, '.', 78, 81, '_', 78],
        [76, '_', 73, 69, 71, 73],
        [74, '_', '_', '.', '.', '.'],
      ],
      B: [
        [74, '.', 78, 81, '_', 83],
        [79, '_', 78, 74, '.', '.'],
        [76, '.', 78, 81, '_', 76],
        [78, '_', 74, 71, '.', 74],
        [71, '.', 74, 79, '_', 78],
        [78, '.', 76, 74, '_', 69],
        [73, '.', 76, 79, '.', 76],
        [74, '_', '_', '.', '.', '.'],
      ],
      C: [
        [81, '.', 78, 74, '_', '.'],
        [79, '.', 76, 71, '_', '.'],
        [76, '.', 73, 69, '_', 73],
        [74, '_', 78, 74, '.', '.'],
        [71, '.', 74, 79, '_', 83],
        [81, '.', 78, 74, '_', '.'],
        [76, '_', 73, 76, '_', '.'],
        [74, '_', '_', '.', '.', '.'],
      ],
    },
    lead: 'flute',
    accent: 'celesta',
  },

  skyreach: {
    name: 'The Skyreach',
    stepSec: 0.275, // Airy G Lydian floating highlands
    chords: [
      { bass: 43, notes: [55, 59, 62, 66] }, // Gmaj7
      { bass: 45, notes: [57, 61, 64] }, // A (Lydian #4 C#)
      { bass: 47, notes: [54, 59, 62] }, // Bm
      { bass: 42, notes: [54, 57, 61] }, // F#m
      { bass: 43, notes: [55, 59, 66] }, // Gmaj7
      { bass: 45, notes: [57, 61, 64] }, // A
      { bass: 40, notes: [55, 59, 62] }, // Em7
      { bass: 43, notes: [55, 59, 62] }, // G
    ],
    phrases: {
      A: [
        [71, '.', 74, 78, '_', 79],
        [76, '_', 73, 76, '.', '.'],
        [74, '.', 78, 83, '_', 81],
        [78, '_', '_', '.', '.', '.'],
        [79, '.', 78, 74, '_', 71],
        [73, '.', 76, 81, '_', 76],
        [74, '_', 71, 74, '.', 76],
        [71, '_', '_', '.', '.', '.'],
      ],
      B: [
        [78, '.', 79, 83, '_', 81],
        [81, '.', 76, 73, '_', '.'],
        [74, '.', 78, 81, '_', 78],
        [73, '_', 76, 78, '.', '.'],
        [79, '.', 83, 86, '_', 83],
        [81, '.', 76, 78, '_', 73],
        [74, '_', 71, 67, '.', 71],
        [74, '_', '_', '.', '.', '.'],
      ],
      C: [
        [83, '.', 79, 74, '_', '.'],
        [81, '.', 76, 73, '_', '.'],
        [78, '.', 74, 71, '_', '.'],
        [76, '_', 73, 78, '.', '.'],
        [79, '.', 74, 71, '_', 74],
        [76, '.', 73, 69, '_', '.'],
        [71, '.', 74, 78, '_', 76],
        [74, '_', '_', '.', '.', '.'],
      ],
    },
    lead: 'flute',
    accent: 'celesta',
  },

  coast: {
    name: 'The Azure Coast',
    stepSec: 0.245, // Sun-drenched A Mixolydian Mediterranean lilt
    chords: [
      { bass: 45, notes: [57, 61, 64] }, // A
      { bass: 43, notes: [55, 59, 62] }, // G (Mixolydian b7)
      { bass: 50, notes: [54, 57, 62] }, // D
      { bass: 45, notes: [57, 61, 64] }, // A
      { bass: 42, notes: [54, 57, 61] }, // F#m
      { bass: 43, notes: [55, 59, 62] }, // G
      { bass: 40, notes: [52, 56, 59] }, // E
      { bass: 45, notes: [57, 61, 64] }, // A
    ],
    phrases: {
      A: [
        [69, '.', 73, 76, '_', 74],
        [71, '.', 74, 79, '_', 76],
        [74, '_', 73, 69, '.', 71],
        [73, '_', '_', '.', '.', '.'],
        [76, '.', 78, 81, '_', 76],
        [74, '.', 71, 79, '_', 74],
        [76, '_', 71, 74, '.', 71],
        [69, '_', '_', '.', '.', '.'],
      ],
      B: [
        [76, '.', 73, 76, 81, '_'],
        [79, '_', 76, 74, '.', 71],
        [74, '.', 78, 81, '_', 78],
        [76, '_', '_', '.', '.', '.'],
        [73, '.', 76, 78, '_', 76],
        [74, '.', 71, 67, '_', 71],
        [71, '.', 76, 74, '.', 71],
        [69, '_', '_', '.', '.', '.'],
      ],
      C: [
        [81, '.', 76, 73, '_', '.'],
        [79, '.', 74, 71, '_', '.'],
        [78, '.', 74, 69, '_', '.'],
        [76, '_', 73, 69, '.', '.'],
        [73, '.', 78, 76, '_', '.'],
        [71, '.', 74, 79, '_', 76],
        [74, '.', 71, 68, '_', 71],
        [69, '_', '_', '.', '.', '.'],
      ],
    },
    lead: 'flute',
    accent: 'lute',
  },

  sea: {
    name: 'The Veiled Sea',
    stepSec: 0.285, // Rolling D Dorian -> D major ocean waltz
    chords: [
      { bass: 50, notes: [53, 57, 62] }, // Dm
      { bass: 48, notes: [55, 60, 64] }, // C
      { bass: 43, notes: [55, 59, 62] }, // G (Dorian bright 6th)
      { bass: 50, notes: [53, 57, 62] }, // Dm
      { bass: 46, notes: [53, 58, 62] }, // Bb
      { bass: 48, notes: [55, 60, 64] }, // C
      { bass: 45, notes: [55, 57, 61] }, // A7
      { bass: 50, notes: [54, 57, 62] }, // D (horizon sunlight)
    ],
    phrases: {
      A: [
        [69, '_', 74, 77, '_', 76],
        [72, '_', 76, 79, '_', '.'],
        [74, '.', 79, 81, '_', 79],
        [77, '_', 74, 69, '.', '.'],
        [74, '_', 77, 81, '_', 77],
        [76, '_', 72, 76, '.', 79],
        [76, '_', 73, 69, '.', 73],
        [74, '_', '_', '.', '.', '.'],
      ],
      B: [
        [74, '_', 77, 81, '_', 79],
        [79, '.', 76, 72, '_', '.'],
        [71, '_', 74, 79, '_', 76],
        [74, '_', '_', '.', '.', '.'],
        [70, '_', 74, 77, '_', 74],
        [72, '_', 76, 79, '_', 76],
        [73, '_', 76, 81, '_', 76],
        [74, '_', '_', '.', '.', '.'],
      ],
      C: [
        [81, '_', 77, 74, '.', '.'],
        [79, '_', 76, 72, '.', '.'],
        [79, '_', 74, 71, '.', '.'],
        [74, '_', 69, '.', '.', '.'],
        [77, '_', 74, 70, '.', '.'],
        [79, '_', 76, 72, '.', '.'],
        [76, '_', 73, 69, '.', '.'],
        [74, '_', '_', '.', '.', '.'],
      ],
    },
    lead: 'flute',
    accent: 'celesta',
  },

  town: {
    name: 'Market Square',
    stepSec: 0.225, // Cozy G major village market chamber theme
    chords: [
      { bass: 43, notes: [55, 59, 62] }, // G
      { bass: 42, notes: [54, 57, 62] }, // D/F#
      { bass: 40, notes: [55, 59, 64] }, // Em
      { bass: 48, notes: [55, 60, 64] }, // C
      { bass: 43, notes: [55, 59, 62] }, // G
      { bass: 48, notes: [55, 60, 64] }, // C
      { bass: 50, notes: [54, 57, 62] }, // D
      { bass: 43, notes: [55, 59, 62] }, // G
    ],
    phrases: {
      A: [
        [71, '.', 74, 79, '.', 78],
        [74, '_', 78, 81, '.', 78],
        [79, '.', 76, 71, '.', 74],
        [72, '_', 76, 79, '.', '.'],
        [74, '.', 79, 83, '.', 81],
        [79, '.', 76, 72, '.', 76],
        [74, '.', 78, 81, '.', 78],
        [79, '_', '_', '.', '.', '.'],
      ],
      B: [
        [79, '.', 83, 86, '.', 83],
        [81, '_', 78, 74, '.', '.'],
        [76, '.', 79, 83, '.', 79],
        [76, '_', 72, 67, '.', '.'],
        [71, '.', 74, 79, '.', 74],
        [72, '.', 76, 79, '.', 76],
        [78, '.', 81, 78, '.', 74],
        [79, '_', '_', '.', '.', '.'],
      ],
      C: [
        [74, '.', 79, 74, '.', 71],
        [74, '.', 78, 81, '.', '.'],
        [76, '.', 79, 76, '.', 71],
        [72, '_', 76, 72, '.', '.'],
        [71, '.', 74, 79, '.', 83],
        [81, '.', 79, 76, '.', 72],
        [74, '_', 78, 74, '.', '.'],
        [79, '_', '_', '.', '.', '.'],
      ],
    },
    lead: 'flute',
    accent: 'celesta',
  },
}

const SEQUENCE = ['A', 'B', 'rest', 'A', 'C', 'rest']
const SEASON_TEMPO = [1.0, 0.98, 0.91, 0.86]
const SYNTH_TONE_HZ = [2600, 2350, 1750, 2900]
// Recorded studio tracks keep full brilliance with only subtle seasonal warmth.
const TRACK_TONE_HZ = [18000, 15000, 8200, 16500]

export function createMusic({
  getContext,
  getDestination,
  getWet,
  tracks = {},
  maxCachedBuffers = 3,
  fetch: fetcher = globalThis.fetch?.bind(globalThis),
  document: doc = globalThis.document,
  setInterval: every = globalThis.setInterval?.bind(globalThis),
  clearInterval: stopEvery = globalThis.clearInterval?.bind(globalThis),
  setTimeout: later = globalThis.setTimeout?.bind(globalThis),
  clearTimeout: cancel = globalThis.clearTimeout?.bind(globalThis),
} = {}) {
  let musicBus = null
  let busCtx = null
  let toneFilter = null
  let synthWetSend = null
  let enabled = false
  let themeKey = 'crownlands'
  let season = 0
  let focused = false
  let running = false
  let mode = 'idle' // 'idle' | 'loading' | 'track' | 'synth'
  let timer = null
  let advanceTimer = null
  let prefetchTimer = null
  let nextStepTime = 0
  let stepIndex = 0
  let sectionIndex = 0
  let notesScheduled = 0
  let playGen = 0
  let activeBuffer = null
  const bufferCache = new Map() // url -> AudioBuffer (LRU-bounded)
  const missingUrls = new Set() // url -> known 404/invalid
  const inflight = new Map() // url -> Promise<AudioBuffer | null>
  const resumeState = new Map() // themeKey -> { index, offset }
  const variantIndex = new Map() // themeKey -> active variant index

  function trackList(key) {
    const raw = tracks?.[key]
    if (!raw) return []
    const list = Array.isArray(raw) ? raw : [raw]
    return list.filter((u) => typeof u === 'string' && u && !missingUrls.has(u))
  }

  function cacheGet(url) {
    if (!bufferCache.has(url)) return null
    const buf = bufferCache.get(url)
    // Refresh LRU recency.
    bufferCache.delete(url)
    bufferCache.set(url, buf)
    return buf
  }

  function cacheSet(url, buf) {
    bufferCache.delete(url)
    bufferCache.set(url, buf)
    const limit = Math.max(1, maxCachedBuffers)
    while (bufferCache.size > limit) {
      let evicted = false
      for (const candidate of bufferCache.keys()) {
        if (candidate !== activeBuffer?.url) {
          bufferCache.delete(candidate)
          evicted = true
          break
        }
      }
      if (!evicted) break
    }
  }

  function clearTrackTimers() {
    if (advanceTimer != null && cancel) cancel(advanceTimer)
    if (prefetchTimer != null && cancel) cancel(prefetchTimer)
    advanceTimer = null
    prefetchTimer = null
  }

  function baseGain() {
    if (mode === 'track') return focused ? 0.42 : 0.62
    return focused ? 0.38 : 0.54
  }

  function targetToneHz() {
    const table = mode === 'track' ? TRACK_TONE_HZ : SYNTH_TONE_HZ
    return table[season] || table[0]
  }

  function applyBusTone(ctx) {
    if (!ctx) return
    if (toneFilter) {
      toneFilter.frequency.setTargetAtTime?.(targetToneHz(), ctx.currentTime, 0.35)
    }
    if (synthWetSend) {
      // Lyria recordings already carry room acoustics; keep extra delay send off for tracks.
      synthWetSend.gain.setTargetAtTime?.(mode === 'track' ? 0.0001 : 0.32, ctx.currentTime, 0.25)
    }
  }

  function ensureBus() {
    const ctx = getContext?.()
    const dest = getDestination?.()
    if (!ctx || !dest) return null
    if (!musicBus || busCtx !== ctx) {
      busCtx = ctx
      musicBus = ctx.createGain()
      musicBus.gain.setValueAtTime(0.0001, ctx.currentTime)
      if (typeof ctx.createBiquadFilter === 'function') {
        toneFilter = ctx.createBiquadFilter()
        toneFilter.type = 'lowpass'
        toneFilter.frequency.setValueAtTime(targetToneHz(), ctx.currentTime)
        toneFilter.Q.setValueAtTime(0.65, ctx.currentTime)
        musicBus.connect(toneFilter)
        toneFilter.connect(dest)
      } else {
        toneFilter = null
        musicBus.connect(dest)
      }
      const wet = getWet?.()
      if (wet) {
        synthWetSend = ctx.createGain()
        synthWetSend.gain.setValueAtTime(mode === 'track' ? 0.0001 : 0.32, ctx.currentTime)
        musicBus.connect(synthWetSend)
        synthWetSend.connect(wet)
      } else {
        synthWetSend = null
      }
    }
    return { ctx, bus: musicBus }
  }

  function route(ctx, node, pan = 0) {
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner()
      p.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), ctx.currentTime)
      node.connect(p)
      p.connect(musicBus)
    } else {
      node.connect(musicBus)
    }
  }

  function playLute(ctx, midi, when, dur, vel = 0.055, pan = 0) {
    const freq = midiToHz(midi)
    const osc = ctx.createOscillator()
    const over = ctx.createOscillator()
    const overGain = ctx.createGain()
    const env = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, when)
    over.type = 'sine'
    over.frequency.setValueAtTime(freq * 2.002, when)
    overGain.gain.setValueAtTime(0.24, when)

    let target = env
    if (typeof ctx.createBiquadFilter === 'function') {
      const filt = ctx.createBiquadFilter()
      filt.type = 'lowpass'
      filt.frequency.setValueAtTime(Math.min(3400, freq * 6), when)
      filt.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.8), when + Math.min(0.35, dur))
      filt.connect(env)
      target = filt
    }

    env.gain.setValueAtTime(0.0001, when)
    env.gain.exponentialRampToValueAtTime(vel, when + 0.008)
    env.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.18, dur))

    osc.connect(target)
    over.connect(overGain)
    overGain.connect(target)
    route(ctx, env, pan)
    osc.start(when)
    over.start(when)
    osc.stop(when + Math.max(0.2, dur) + 0.03)
    over.stop(when + Math.max(0.2, dur) + 0.03)
    notesScheduled++
  }

  function playFlute(ctx, midi, when, dur, vel = 0.046, pan = 0.08) {
    const freq = midiToHz(midi)
    const osc = ctx.createOscillator()
    const over = ctx.createOscillator()
    const overGain = ctx.createGain()
    const env = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, when)
    over.type = 'sine'
    over.frequency.setValueAtTime(freq * 2, when)
    overGain.gain.setValueAtTime(0.12, when)

    // Subtle acoustic vibrato blooms gently on sustained notes.
    if (dur > 0.35) {
      const vib = ctx.createOscillator()
      const vibGain = ctx.createGain()
      vib.type = 'sine'
      vib.frequency.setValueAtTime(4.7, when)
      vibGain.gain.setValueAtTime(0.0001, when)
      vibGain.gain.linearRampToValueAtTime(freq * 0.0045, when + Math.min(0.3, dur * 0.5))
      vib.connect(vibGain)
      vibGain.connect(osc.frequency)
      vib.start(when)
      vib.stop(when + dur + 0.05)
    }

    const attack = Math.min(0.065, dur * 0.25)
    const sustain = Math.max(when + attack + 0.02, when + dur * 0.72)
    env.gain.setValueAtTime(0.0001, when)
    env.gain.exponentialRampToValueAtTime(vel, when + attack)
    env.gain.exponentialRampToValueAtTime(vel * 0.72, sustain)
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.04)

    osc.connect(env)
    over.connect(overGain)
    overGain.connect(env)
    route(ctx, env, pan)
    osc.start(when)
    over.start(when)
    osc.stop(when + dur + 0.06)
    over.stop(when + dur + 0.06)
    notesScheduled++
  }

  function playCelesta(ctx, midi, when, dur, vel = 0.036, pan = -0.18) {
    const freq = midiToHz(midi)
    for (const [ratio, weight] of [
      [1, 1],
      [2.004, 0.22],
      [3.99, 0.07],
    ]) {
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq * ratio, when)
      const tail = Math.max(0.28, dur) / (1 + (ratio - 1) * 0.5)
      env.gain.setValueAtTime(0.0001, when)
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, vel * weight), when + 0.007)
      env.gain.exponentialRampToValueAtTime(0.0001, when + tail)
      osc.connect(env)
      route(ctx, env, pan)
      osc.start(when)
      osc.stop(when + tail + 0.03)
    }
    notesScheduled++
  }

  function playBass(ctx, midi, when, dur, vel = 0.052) {
    const freq = midiToHz(midi)
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, when)
    env.gain.setValueAtTime(0.0001, when)
    env.gain.exponentialRampToValueAtTime(vel, when + 0.045)
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur)
    osc.connect(env)
    route(ctx, env, 0)
    osc.start(when)
    osc.stop(when + dur + 0.03)
    notesScheduled++
  }

  function playPad(ctx, midis, when, dur, vel = 0.017) {
    const perNote = vel / Math.max(1, midis.length * 0.65)
    for (let i = 0; i < midis.length; i++) {
      const freq = midiToHz(midis[i])
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq * (i % 2 ? 1.0018 : 0.9982), when)
      const attack = Math.min(0.45, dur * 0.35)
      env.gain.setValueAtTime(0.0001, when)
      env.gain.linearRampToValueAtTime(perNote, when + attack)
      env.gain.setValueAtTime(perNote * 0.85, when + dur * 0.72)
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.25)
      let head = osc
      if (typeof ctx.createBiquadFilter === 'function') {
        const lp = ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.setValueAtTime(season === 1 ? 1050 : 820, when)
        head.connect(lp)
        head = lp
      }
      head.connect(env)
      route(ctx, env, (i - (midis.length - 1) / 2) * 0.25)
      osc.start(when)
      osc.stop(when + dur + 0.3)
    }
    notesScheduled++
  }

  function scheduleStep(ctx, when) {
    const theme = THEMES[themeKey] || THEMES.crownlands
    const bar = Math.floor(stepIndex / 6) % theme.chords.length
    const beat = stepIndex % 6
    const section = SEQUENCE[sectionIndex % SEQUENCE.length]
    const chord = theme.chords[bar]
    const stepSec = theme.stepSec / (SEASON_TEMPO[season] || 1)
    const barDur = stepSec * 6
    const sparse = section === 'rest' || (focused && sectionIndex % 2 === 1)

    // Warm bass + string pad bloom on downbeat of each bar.
    if (beat === 0) {
      playBass(ctx, chord.bass, when, barDur * 0.85, sparse ? 0.038 : 0.05)
      if (!sparse || bar % 2 === 0) {
        playPad(ctx, chord.notes, when, barDur * 0.98, season === 1 ? 0.022 : 0.017)
      }
    }

    // Rolling harp/lute arpeggio pattern (gentler during breathing interludes).
    const arpBeats = sparse ? [0, 3] : [0, 1, 2, 3, 4, 5]
    if (arpBeats.includes(beat)) {
      const note = chord.notes[beat % chord.notes.length] + (beat >= 3 ? 12 : 0)
      const pan = -0.32 + (beat / 5) * 0.64
      const accent = beat === 0 || beat === 3 ? 1 : 0.72
      if (season === 3 && (beat === 0 || beat === 3)) {
        playCelesta(ctx, note, when, stepSec * 2.4, 0.032 * accent, pan)
      } else {
        playLute(ctx, note, when, stepSec * (sparse ? 2.8 : 1.75), (sparse ? 0.036 : 0.044) * accent, pan)
      }
    }

    // Singing lead phrase (rests during breathing interludes so work stays calm).
    if (!sparse) {
      const phrase = theme.phrases[section] || theme.phrases.A
      const row = phrase[bar]
      const token = row?.[beat]
      if (typeof token === 'number') {
        let span = 1
        while (beat + span < 6 && row[beat + span] === '_') span++
        const dur = Math.max(0.16, span * stepSec * 0.92)
        const voice = season === 3 || (section === 'C' && theme.accent === 'celesta') ? 'celesta' : theme.lead
        if (voice === 'celesta') {
          playCelesta(ctx, token, when, dur * 1.15, 0.038, 0.14)
        } else {
          playFlute(ctx, token, when, dur, 0.042, 0.1)
        }
        // Subtle harmonic sparkle on strong downbeats.
        if (beat === 0 && theme.accent === 'celesta' && bar % 2 === 0 && voice !== 'celesta') {
          playCelesta(ctx, token, when + 0.008, stepSec * 1.8, 0.018, -0.22)
        }
      }
    }

    stepIndex++
    if (stepIndex >= theme.chords.length * 6) {
      stepIndex = 0
      sectionIndex = (sectionIndex + 1) % SEQUENCE.length
    }
    return stepSec
  }

  function pump() {
    if (!running || mode !== 'synth' || !shouldRun()) return
    const handle = ensureBus()
    if (!handle) return
    const { ctx } = handle
    if (ctx.state === 'suspended') return
    const horizon = ctx.currentTime + 0.28
    if (nextStepTime < ctx.currentTime - 0.1) nextStepTime = ctx.currentTime + 0.06
    let guard = 0
    while (nextStepTime < horizon && guard++ < 8) {
      const stepSec = scheduleStep(ctx, nextStepTime)
      nextStepTime += stepSec
    }
  }

  function shouldRun() {
    return enabled && doc?.hidden !== true
  }

  function stopSynth() {
    if (timer != null && stopEvery) stopEvery(timer)
    timer = null
  }

  function stopBuffer(fadeSeconds = 0.6, saveOffset = true) {
    clearTrackTimers()
    if (!activeBuffer) return
    const { theme, index, source, gain, startedAt, offset, duration } = activeBuffer
    activeBuffer = null
    const ctx = getContext?.()
    if (!ctx) return
    if (saveOffset && duration > 0) {
      const elapsed = Math.max(0, ctx.currentTime - startedAt)
      resumeState.set(theme, { index, offset: (offset + elapsed) % duration })
    }
    const now = ctx.currentTime
    try {
      gain.gain.cancelScheduledValues?.(now)
      if (fadeSeconds <= 0.02) {
        gain.gain.setValueAtTime(0.0001, now)
        source.stop(now + 0.02)
      } else {
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value || 1), now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds)
        source.stop(now + fadeSeconds + 0.04)
      }
    } catch {}
  }

  function startSynth(ctx, bus, fadeSeconds = 1.0) {
    stopBuffer(0.8)
    mode = 'synth'
    applyBusTone(ctx)
    const now = ctx.currentTime
    bus.gain.cancelScheduledValues?.(now)
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value || 0.0001), now)
    bus.gain.linearRampToValueAtTime(baseGain(), now + fadeSeconds)
    running = true
    nextStepTime = now + 0.08
    pump()
    if (every && !timer) timer = every(pump, 140)
  }

  function schedulePlaylistAdvance(theme, index, duration, offset, gen) {
    clearTrackTimers()
    const available = trackList(theme)
    if (available.length < 2 || !(duration > 6) || !later) return
    const crossfade = Math.min(3.2, duration * 0.15)
    const remaining = Math.max(0.5, duration - offset - crossfade)
    const nextIdx = (index + 1) % available.length
    const nextUrl = available[nextIdx]

    // Lazily warm the next variant a few seconds before the crossfade seam.
    const prefetchLead = Math.max(0, remaining - 8)
    prefetchTimer = later(() => {
      prefetchTimer = null
      if (gen !== playGen || !shouldRun() || themeKey !== theme) return
      const ctx = getContext?.()
      if (ctx) loadTrack(nextUrl, ctx)
    }, prefetchLead * 1000)

    advanceTimer = later(() => {
      advanceTimer = null
      if (gen !== playGen || !shouldRun() || themeKey !== theme) return
      variantIndex.set(theme, nextIdx)
      resumeState.set(theme, { index: nextIdx, offset: 0 })
      start(crossfade, false)
    }, remaining * 1000)
  }

  function startBuffer(
    ctx,
    bus,
    theme,
    url,
    index,
    buffer,
    fadeSeconds = 1.2,
    gen = playGen,
    savePreviousOffset = true,
  ) {
    stopSynth()
    stopBuffer(fadeSeconds, savePreviousOffset)
    mode = 'track'
    applyBusTone(ctx)
    const now = ctx.currentTime
    const duration = Number(buffer.duration) || 0
    const saved = resumeState.get(theme)
    const offset =
      saved && saved.index === index && duration > 0 ? saved.offset % duration : 0
    const multiVariant = trackList(theme).length > 1

    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = !multiVariant

    const trackGain = ctx.createGain()
    trackGain.gain.setValueAtTime(0.0001, now)
    trackGain.gain.linearRampToValueAtTime(1, now + fadeSeconds)

    source.connect(trackGain)
    trackGain.connect(bus)

    bus.gain.cancelScheduledValues?.(now)
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value || baseGain()), now)
    bus.gain.linearRampToValueAtTime(baseGain(), now + Math.min(0.9, fadeSeconds))

    source.start(now, offset)
    variantIndex.set(theme, index)
    activeBuffer = { theme, url, index, source, gain: trackGain, startedAt: now, offset, duration }
    running = true
    if (multiVariant) schedulePlaylistAdvance(theme, index, duration, offset, gen)
  }

  async function loadTrack(url, ctx) {
    const cached = cacheGet(url)
    if (cached) return cached
    if (missingUrls.has(url)) return null
    if (!fetcher || typeof ctx.decodeAudioData !== 'function') {
      missingUrls.add(url)
      return null
    }
    if (!inflight.has(url)) {
      const job = (async () => {
        try {
          const response = await fetcher(url)
          if (!response?.ok) {
            missingUrls.add(url)
            return null
          }
          const raw = await response.arrayBuffer()
          const decoded = await ctx.decodeAudioData(raw)
          if (!decoded) {
            missingUrls.add(url)
            return null
          }
          cacheSet(url, decoded)
          return decoded
        } catch {
          missingUrls.add(url)
          return null
        } finally {
          inflight.delete(url)
        }
      })()
      inflight.set(url, job)
    }
    return inflight.get(url)
  }

  function start(fadeSeconds = 1.0, savePreviousOffset = true) {
    if (!shouldRun()) return false
    const handle = ensureBus()
    if (!handle) return false
    const { ctx, bus } = handle
    const available = trackList(themeKey)

    if (available.length && typeof ctx.createBufferSource === 'function') {
      const idx = (variantIndex.get(themeKey) ?? 0) % available.length
      const url = available[idx]
      if (activeBuffer?.theme === themeKey && activeBuffer?.url === url && running && mode === 'track') {
        const now = ctx.currentTime
        bus.gain.cancelScheduledValues?.(now)
        bus.gain.linearRampToValueAtTime(baseGain(), now + 0.5)
        return true
      }
      const cached = cacheGet(url)
      if (cached) {
        const gen = ++playGen
        startBuffer(ctx, bus, themeKey, url, idx, cached, fadeSeconds, gen, savePreviousOffset)
        return true
      }
      const gen = ++playGen
      const requestedTheme = themeKey
      stopSynth()
      mode = 'loading'
      running = true
      loadTrack(url, ctx).then((buffer) => {
        if (gen !== playGen || !shouldRun() || themeKey !== requestedTheme) return
        const fresh = ensureBus()
        if (!fresh) return
        if (buffer) {
          startBuffer(
            fresh.ctx,
            fresh.bus,
            requestedTheme,
            url,
            idx,
            buffer,
            fadeSeconds,
            gen,
            savePreviousOffset,
          )
        } else {
          // Try the next remaining variant for this theme, or fall back to synth.
          const rest = trackList(requestedTheme)
          if (rest.length) {
            variantIndex.set(requestedTheme, 0)
            start(fadeSeconds)
          } else {
            startSynth(fresh.ctx, fresh.bus, 0.8)
          }
        }
      })
      return true
    }

    if (running && mode === 'synth') {
      const now = ctx.currentTime
      bus.gain.cancelScheduledValues?.(now)
      bus.gain.linearRampToValueAtTime(baseGain(), now + 0.5)
      return true
    }
    startSynth(ctx, bus, fadeSeconds)
    return true
  }

  function stop(immediate = false) {
    playGen++
    running = false
    mode = 'idle'
    stopSynth()
    stopBuffer(immediate ? 0 : 0.55)
    if (!musicBus) return
    const ctx = getContext?.()
    if (!ctx) return
    const now = ctx.currentTime
    try {
      musicBus.gain.cancelScheduledValues?.(now)
      if (immediate) {
        musicBus.gain.setValueAtTime(0.0001, now)
      } else {
        musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value || 0.0001), now)
        musicBus.gain.exponentialRampToValueAtTime(0.0001, now + 0.55)
      }
    } catch {}
  }

  function duck(seconds = 1.6, factor = 0.34) {
    if (!running || !musicBus) return
    const ctx = getContext?.()
    if (!ctx) return
    const now = ctx.currentTime
    const target = baseGain()
    try {
      musicBus.gain.cancelScheduledValues?.(now)
      musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value || target), now)
      musicBus.gain.linearRampToValueAtTime(Math.max(0.0001, target * factor), now + 0.14)
      musicBus.gain.linearRampToValueAtTime(target, now + Math.max(0.45, seconds))
    } catch {}
  }

  function configure({ enabled: nextEnabled, theme, season: nextSeason, focus } = {}) {
    const validTheme = theme !== undefined && (THEMES[theme] || tracks?.[theme])
    const themeChanged = validTheme && theme !== themeKey
    if (nextEnabled !== undefined) enabled = !!nextEnabled
    if (themeChanged) {
      themeKey = theme
      stepIndex = 0
      sectionIndex = 0
    }
    if (nextSeason !== undefined) {
      season = Math.max(0, Math.min(3, Math.trunc(Number(nextSeason) || 0)))
      const ctx = getContext?.()
      applyBusTone(ctx)
    }
    if (focus !== undefined) {
      focused = !!focus
      const ctx = getContext?.()
      if (running && musicBus && ctx) {
        musicBus.gain.setTargetAtTime?.(baseGain(), ctx.currentTime, 0.4)
      }
    }

    if (!shouldRun()) {
      stop()
      return
    }
    if (themeChanged && running) {
      const ctx = getContext?.()
      if (ctx) {
        const willSynth = trackList(themeKey).length === 0
        if (mode === 'synth' && willSynth) {
          nextStepTime = ctx.currentTime + 0.32
          duck(0.9, 0.25)
        } else {
          start(1.3)
          return
        }
      }
    }
    if (getContext?.()) start()
  }

  return {
    configure,
    start,
    stop,
    duck,
    pump,
    state: () => ({
      enabled,
      running,
      mode,
      theme: themeKey,
      track: activeBuffer?.url || null,
      cachedCount: bufferCache.size,
      season,
      focused,
      notesScheduled,
    }),
    dispose() {
      stop(true)
    },
  }
}
