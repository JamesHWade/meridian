import test from 'node:test'
import assert from 'node:assert/strict'
import { createMusic, THEMES, midiToHz } from './public/music.mjs'

function mockAudioEnv() {
  const stats = { oscillators: 0, filters: 0, gains: 0, started: 0, stopped: 0 }
  const param = () => ({
    value: 0,
    setValueAtTime(v) {
      this.value = v
    },
    linearRampToValueAtTime(v) {
      this.value = v
    },
    exponentialRampToValueAtTime(v) {
      this.value = v
    },
    setTargetAtTime(v) {
      this.value = v
    },
    cancelScheduledValues() {},
  })
  const node = () => ({
    connect() {
      return this
    },
  })
  const ctx = {
    currentTime: 1,
    state: 'running',
    destination: node(),
    bufferSources: [],
    createGain() {
      stats.gains++
      return { ...node(), context: ctx, gain: param() }
    },
    createOscillator() {
      stats.oscillators++
      return {
        ...node(),
        type: 'sine',
        frequency: param(),
        start() {
          stats.started++
        },
        stop() {
          stats.stopped++
        },
      }
    },
    createBufferSource() {
      const src = {
        ...node(),
        buffer: null,
        loop: false,
        startedAt: null,
        offset: null,
        stoppedAt: null,
        start(when, offset) {
          this.startedAt = when
          this.offset = offset
          stats.started++
        },
        stop(when) {
          this.stoppedAt = when
          stats.stopped++
        },
      }
      ctx.bufferSources.push(src)
      return src
    },
    async decodeAudioData(raw) {
      return { duration: raw?.duration || 90 }
    },
    createBiquadFilter() {
      stats.filters++
      return { ...node(), type: 'lowpass', frequency: param(), Q: param() }
    },
    createStereoPanner() {
      return { ...node(), pan: param() }
    },
  }
  return { ctx, stats }
}

test('every music theme has valid 8-bar chords and 6-step melodic phrases', () => {
  assert.deepEqual(Object.keys(THEMES).sort(), ['coast', 'crownlands', 'sea', 'skyreach', 'town'])
  assert.ok(Math.abs(midiToHz(69) - 440) < 1e-6)
  assert.ok(Math.abs(midiToHz(62) - 293.6647679) < 1e-3)
  for (const [key, theme] of Object.entries(THEMES)) {
    assert.equal(theme.chords.length, 8, `${key} should have 8 bars`)
    for (const phraseName of ['A', 'B', 'C']) {
      const phrase = theme.phrases[phraseName]
      assert.equal(phrase.length, 8, `${key}.${phraseName} should have 8 bars`)
      for (const bar of phrase) {
        assert.equal(bar.length, 6, `${key}.${phraseName} bars must have 6 steps`)
      }
    }
  }
})

test('music schedules notes smoothly across themes, seasons, focus mode, ducking, and tab visibility', () => {
  const { ctx, stats } = mockAudioEnv()
  const doc = { hidden: false }
  let intervalCb = null
  const music = createMusic({
    getContext: () => ctx,
    getDestination: () => ctx.destination,
    document: doc,
    setInterval(fn) {
      intervalCb = fn
      return 1
    },
    clearInterval() {
      intervalCb = null
    },
  })

  music.configure({ enabled: false, theme: 'crownlands', season: 0 })
  assert.equal(music.state().running, false)
  assert.equal(stats.oscillators, 0)

  music.configure({ enabled: true, theme: 'crownlands', season: 0 })
  assert.equal(music.state().running, true)
  assert.ok(music.state().notesScheduled > 0)
  assert.ok(intervalCb)

  // Advance clock across multiple bars, switching regions & seasons including Winter celesta.
  for (const [theme, season] of [
    ['skyreach', 1],
    ['coast', 2],
    ['sea', 3],
    ['town', 0],
  ]) {
    music.configure({ theme, season, focus: season === 2 })
    ctx.currentTime += 1.2
    intervalCb()
  }
  const scheduled = music.state().notesScheduled
  assert.ok(scheduled > 15)

  // Ducking never throws and keeps running.
  music.duck(1.2, 0.3)
  assert.equal(music.state().running, true)

  // Hiding the document stops scheduling cleanly.
  doc.hidden = true
  music.configure({})
  assert.equal(music.state().running, false)
  assert.equal(intervalCb, null)

  music.dispose()
})

test('hybrid music player streams gapless audio buffers, remembers resume offsets, and falls back to synth on 404', async () => {
  const { ctx } = mockAudioEnv()
  const doc = { hidden: false }
  const fetched = []
  const fetcher = async (url) => {
    fetched.push(url)
    if (url === 'audio/crownlands.mp3') {
      return { ok: true, async arrayBuffer() { return { duration: 100 } } }
    }
    if (url === 'audio/skyreach.mp3') {
      return { ok: true, async arrayBuffer() { return { duration: 80 } } }
    }
    return { ok: false, status: 404 }
  }
  const music = createMusic({
    getContext: () => ctx,
    getDestination: () => ctx.destination,
    tracks: {
      crownlands: 'audio/crownlands.mp3',
      skyreach: 'audio/skyreach.mp3',
      coast: 'audio/coast.mp3',
    },
    fetch: fetcher,
    document: doc,
    setInterval: () => 1,
    clearInterval() {},
  })

  // Load and start a real looping audio buffer for Crownlands.
  music.configure({ enabled: true, theme: 'crownlands', season: 0 })
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(music.state().mode, 'track')
  assert.equal(music.state().running, true)
  assert.equal(ctx.bufferSources.length, 1)
  assert.equal(ctx.bufferSources[0].loop, true)
  assert.equal(ctx.bufferSources[0].offset, 0)

  // Advance 14 seconds and switch to Skyreach: Crownlands fades out and saves offset.
  ctx.currentTime += 14
  music.configure({ theme: 'skyreach' })
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(music.state().mode, 'track')
  assert.equal(ctx.bufferSources.length, 2)
  assert.ok(ctx.bufferSources[0].stoppedAt > ctx.currentTime)
  assert.equal(ctx.bufferSources[1].loop, true)

  // Switch back to Crownlands: uses cached buffer (no second fetch!) and resumes at ~14s.
  music.configure({ theme: 'crownlands' })
  assert.equal(music.state().mode, 'track')
  assert.equal(ctx.bufferSources.length, 3)
  assert.equal(ctx.bufferSources[2].offset, 14)
  assert.deepEqual(fetched, ['audio/crownlands.mp3', 'audio/skyreach.mp3'])

  // Switch to Coast (404): seamlessly falls back to procedural synth and caches the miss.
  music.configure({ theme: 'coast' })
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(music.state().mode, 'synth')
  assert.ok(music.state().notesScheduled > 0)
  assert.deepEqual(fetched, ['audio/crownlands.mp3', 'audio/skyreach.mp3', 'audio/coast.mp3'])

  // Returning to Coast later does not refetch the missing 404 track.
  music.configure({ theme: 'crownlands' })
  music.configure({ theme: 'coast' })
  assert.equal(music.state().mode, 'synth')
  assert.deepEqual(fetched, ['audio/crownlands.mp3', 'audio/skyreach.mp3', 'audio/coast.mp3'])

  music.dispose()
})

test('multi-variant playlists lazy-load one variant at a time, crossfade to next, and enforce LRU cache', async () => {
  const { ctx } = mockAudioEnv()
  const doc = { hidden: false }
  const fetched = []
  const timers = []
  const fetcher = async (url) => {
    fetched.push(url)
    return { ok: true, async arrayBuffer() { return { duration: 40 } } }
  }
  const music = createMusic({
    getContext: () => ctx,
    getDestination: () => ctx.destination,
    maxCachedBuffers: 2,
    tracks: {
      crownlands: ['audio/crownlands.mp3', 'audio/crownlands-2.mp3'],
      skyreach: ['audio/skyreach.mp3'],
      coast: ['audio/coast.mp3'],
    },
    fetch: fetcher,
    document: doc,
    setInterval: () => 1,
    clearInterval() {},
    setTimeout(fn, ms) {
      const id = timers.length + 1
      timers.push({ id, fn, ms, cleared: false })
      return id
    },
    clearTimeout(id) {
      const t = timers.find((x) => x.id === id)
      if (t) t.cleared = true
    },
  })

  // Only variant 1 of Crownlands is fetched initially (true lazy loading!).
  music.configure({ enabled: true, theme: 'crownlands', season: 0 })
  await new Promise((r) => setTimeout(r, 10))
  assert.deepEqual(fetched, ['audio/crownlands.mp3'])
  assert.equal(music.state().track, 'audio/crownlands.mp3')
  assert.equal(ctx.bufferSources[0].loop, false)

  // Trigger prefetch timer -> variant 2 warms lazily before crossfade.
  const prefetch = timers.find((t) => !t.cleared && t.ms < 35000)
  assert.ok(prefetch)
  prefetch.fn()
  await new Promise((r) => setTimeout(r, 10))
  assert.deepEqual(fetched, ['audio/crownlands.mp3', 'audio/crownlands-2.mp3'])

  // Trigger playlist advance timer -> crossfades cleanly into variant 2.
  const advance = timers.find((t) => !t.cleared && t !== prefetch)
  assert.ok(advance)
  advance.fn()
  assert.equal(music.state().track, 'audio/crownlands-2.mp3')
  assert.equal(music.state().cachedCount, 2)

  // Load Skyreach and Coast: LRU limit (2) evicts oldest unused buffers while keeping active one.
  music.configure({ theme: 'skyreach' })
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(music.state().track, 'audio/skyreach.mp3')
  assert.equal(music.state().cachedCount, 2)

  music.configure({ theme: 'coast' })
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(music.state().track, 'audio/coast.mp3')
  assert.equal(music.state().cachedCount, 2)

  music.dispose()
})
