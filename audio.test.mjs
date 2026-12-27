import test from 'node:test'
import assert from 'node:assert/strict'
import { createAudio } from './public/audio.mjs'
import { cast } from './public/cast.mjs'

function fakeAudioContext() {
  const created = { oscillators: 0, buffers: 0, gains: 0, delays: 0, resumed: 0, started: 0, stopped: 0 }
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
    linearRampToValueAtTime() {},
    cancelScheduledValues() {},
  })
  const node = () => ({
    connect() {
      return this
    },
  })
  class MockContext {
    constructor() {
      this.currentTime = 1
      this.sampleRate = 24000
      this.state = 'suspended'
      this.destination = node()
    }
    resume() {
      created.resumed++
      this.state = 'running'
      return Promise.resolve()
    }
    createGain() {
      created.gains++
      return { ...node(), gain: param() }
    }
    createOscillator() {
      created.oscillators++
      return {
        ...node(),
        type: 'sine',
        frequency: param(),
        start() {
          created.started++
        },
        stop() {
          created.stopped++
        },
      }
    }
    createBuffer(channels, length) {
      created.buffers++
      const data = new Float32Array(length)
      return { getChannelData: () => data }
    }
    createBufferSource() {
      return {
        ...node(),
        buffer: null,
        loop: false,
        start() {
          created.started++
        },
        stop() {
          created.stopped++
        },
      }
    }
    createBiquadFilter() {
      return { ...node(), type: 'lowpass', frequency: param(), Q: param() }
    }
    createDelay() {
      created.delays++
      return { ...node(), delayTime: param() }
    }
    createStereoPanner() {
      return { ...node(), pan: param() }
    }
  }
  return { MockContext, created }
}

test('audio stays silent when muted and synthesizes all named cues when enabled', () => {
  const { MockContext, created } = fakeAudioContext()
  const doc = { hidden: false, addEventListener() {}, removeEventListener() {} }
  const audio = createAudio({ AudioContext: MockContext, document: doc })

  assert.equal(audio.play('complete', { gold: 15 }), false)
  assert.equal(created.oscillators, 0)

  audio.configure({ sound: true, ambience: true, scene: 'world' })
  const cues = [
    ['complete', { gold: 25 }],
    ['levelUp', {}],
    ['milestone', {}],
    ['wonder', { goldenAge: true }],
    ['stone', { step: 2, pan: -0.2 }],
    ['stone', { last: true }],
    ['flag', {}],
    ['hammer', { step: 1 }],
    ['crane', {}],
    ['hush', {}],
    ['ropes', {}],
    ['canvas', {}],
    ['unveil', {}],
    ['mistLift', {}],
    ['errand', {}],
    ['decree', {}],
    ...Object.keys(cast).map((who) => ['voice', { who }]),
    ['plan', {}],
    ['unplan', {}],
    ['tick', { allDone: true }],
    ['travel', {}],
    ['sea', {}],
    ['steer', {}],
    ['landfall', {}],
    ['turnEnd', { gold: 30 }],
    ['focusStart', {}],
    ['focusDone', {}],
    ['townTap', { variant: 3 }],
    ['townHammer', { step: 2 }],
    ['townShip', {}],
    ['city', {}],
    ['undo', {}],
    ['splash', { pan: 0.2, step: 1 }],
    ['bell', { pan: -0.2 }],
    ['purr', { pan: -0.3 }],
    ['ember', { pan: 0 }],
    ['quill', { step: 1 }],
    ['lamp', { step: 2, pan: 0.3 }],
    ['lamp', { big: true }],
    ['idea', { step: 3 }],
    ['sweep', { step: 7 }],
    ['popup', { step: 24, big: true }],
    ['fold', { step: 2 }],
    ['flutter', { pan: 0.1 }],
    ['airship', { pan: 0.3 }],
    ['whale', { pan: -0.4 }],
    ['bottle', { pan: 0.1 }],
    ['bard', { pan: 0 }],
    ['camera', {}],
    ['sunbeam', { pan: 0.2 }],
  ]
  for (const [name, opts] of cues) {
    assert.equal(audio.play(name, opts), true)
  }
  assert.equal(audio.chime([392, 587], 0.4), true)
  assert.ok(created.oscillators > 40)
  assert.equal(created.buffers, 1)
  assert.equal(audio.state().activeAmbience, 'world')
  audio.dispose()
})

test('ambience switches cleanly between scenes, respects toggle, and pauses when tab hides', () => {
  const { MockContext } = fakeAudioContext()
  const listeners = new Map()
  const doc = {
    hidden: false,
    addEventListener(type, fn) {
      listeners.set(type, fn)
    },
    removeEventListener(type) {
      listeners.delete(type)
    },
  }
  const audio = createAudio({
    AudioContext: MockContext,
    document: doc,
    setTimeout: () => 1,
    clearTimeout() {},
  })

  audio.configure({ sound: true, ambience: true, music: true, scene: 'world', musicTheme: 'crownlands', season: 0 })
  assert.equal(audio.unlock(), true)
  assert.equal(audio.state().activeAmbience, 'world')
  assert.equal(audio.state().musicPlaying, true)
  assert.equal(audio.state().musicTheme, 'crownlands')

  audio.configure({ scene: 'sea', musicTheme: 'sea', season: 2 })
  assert.equal(audio.state().activeAmbience, 'sea')
  assert.equal(audio.state().musicTheme, 'sea')

  doc.hidden = true
  listeners.get('visibilitychange')()
  assert.equal(audio.state().activeAmbience, null)
  assert.equal(audio.state().musicPlaying, false)

  doc.hidden = false
  listeners.get('visibilitychange')()
  assert.equal(audio.state().activeAmbience, 'sea')
  assert.equal(audio.state().musicPlaying, true)

  audio.configure({ music: false })
  assert.equal(audio.state().musicPlaying, false)
  assert.equal(audio.state().activeAmbience, 'sea')

  audio.configure({ ambience: false, music: true })
  assert.equal(audio.state().activeAmbience, null)
  assert.equal(audio.state().musicPlaying, true)

  audio.configure({ ambience: true, scene: 'town', musicTheme: 'town' })
  assert.equal(audio.state().activeAmbience, 'town')
  assert.equal(audio.state().musicTheme, 'town')

  audio.configure({ sound: false })
  assert.equal(audio.state().activeAmbience, null)
  assert.equal(audio.state().musicPlaying, false)
  audio.dispose()
  assert.equal(listeners.size, 0)
})

test('ambient soundscape mixer layers waves, rain, hearth, and birds cleanly and persists preference', () => {
  const { MockContext } = fakeAudioContext()
  const doc = { hidden: false, addEventListener() {}, removeEventListener() {} }
  const mem = new Map()
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }
  const audio = createAudio({
    AudioContext: MockContext,
    document: doc,
    storage,
    setTimeout: () => 1,
    clearTimeout() {},
  })
  audio.configure({ sound: true, ambience: true, music: false, scene: 'town' })
  assert.equal(audio.unlock(), true)
  const mixed = audio.setMix({ waves: true, rain: true, hearth: true, birds: true })
  assert.deepEqual(mixed, { waves: true, rain: true, hearth: true, birds: true })
  assert.deepEqual(audio.mix(), { waves: true, rain: true, hearth: true, birds: true })
  audio.setMix({ rain: false, birds: false })
  assert.deepEqual(audio.mix(), { waves: true, rain: false, hearth: true, birds: false })
  audio.dispose()

  const restored = createAudio({ AudioContext: MockContext, document: doc, storage })
  assert.deepEqual(restored.mix(), { waves: true, rain: false, hearth: true, birds: false })
  restored.dispose()
})

test('audio degrades safely when Web Audio is unavailable', () => {
  const audio = createAudio({ AudioContext: null, document: null })
  audio.configure({ sound: true, ambience: true, scene: 'world' })
  assert.equal(audio.unlock(), false)
  assert.equal(audio.play('complete'), false)
  assert.equal(audio.chime(), false)
  audio.dispose()
})

test('a reel tells the scene what time it is, waits politely and picks up where it left off', async () => {
  const { MockContext } = fakeAudioContext()
  let clock
  class Reel extends MockContext {
    constructor() {
      super()
      clock = this
    }
    createBiquadFilter() {
      const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} })
      return { connect: (n) => n, type: '', frequency: param(), Q: param(), gain: param() }
    }
    createGain() {
      return { connect: (n) => n, gain: { value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} } }
    }
    decodeAudioData() {
      return Promise.resolve({ duration: 48 })
    }
  }
  const sound = createAudio({
    AudioContext: Reel,
    document: null,
    fetch: () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
  })
  assert.equal(sound.reel('audio/anthem.mp3'), null, 'a muted game makes no music')
  sound.configure({ sound: true, music: false, ambience: false })
  assert.equal(sound.reel(''), null)
  const reel = sound.reel('audio/anthem.mp3')
  assert.equal(reel.time(), null)
  assert.equal(reel.play(), false, 'the scene keeps its own time while the recording loads')
  assert.equal(await reel.ready, true)
  assert.equal(reel.play({ at: 10 }), true)
  clock.currentTime += 5
  assert.equal(reel.time(), 15)
  reel.pause()
  clock.currentTime += 60
  assert.equal(reel.time(), null)
  reel.resume()
  assert.equal(reel.time(), 15)
  // A short recording must not leave the story waiting for a note that never comes.
  clock.currentTime += 40
  assert.equal(reel.time(), null)
  assert.equal(reel.play({ at: 50 }), false)
  // Wireless headphones play everything late, and lips have to wait for them.
  assert.equal(reel.heard(), reel.time())
  clock.outputLatency = 0.2
  reel.play({ at: 10 })
  clock.currentTime += 1
  assert.ok(Math.abs(reel.heard() - 10.8) < 1e-9)
  reel.stop()
  assert.equal(reel.heard(), null)
})

test('a voice is as loud as it is asked to be, and the music can step back for it', async () => {
  const { MockContext } = fakeAudioContext()
  const gains = []
  class Reel extends MockContext {
    createGain() {
      const node = { connect: (n) => n, sent: [], gain: { value: 0, setTargetAtTime: (...v) => node.sent.push(v), setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} } }
      gains.push(node)
      return node
    }
    createBiquadFilter() {
      const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {} })
      return { connect: (n) => n, type: '', frequency: param(), Q: param(), gain: param() }
    }
    decodeAudioData() {
      return Promise.resolve({ duration: 3 })
    }
  }
  const sound = createAudio({ AudioContext: Reel, document: null, fetch: () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }) })
  sound.configure({ sound: true, music: false, ambience: false })
  sound.reel('audio/voices/t-once.mp3', { gain: 1.35 })
  const voice = gains.at(-1)
  assert.equal(voice.gain.value, 1.35)
  const music = sound.reel('audio/anthem.mp3')
  const out = gains.at(-1)
  assert.equal(out.gain.value, 0.66)
  music.dip(0.3, 0.3)
  music.dip(0.3, 0.3)
  assert.deepEqual(out.sent.map(([to, , tau]) => [to, tau]), [[0.66 * 0.3, 0.3 / 3]], 'asking twice changes nothing')
})

test('milestone recordings wait for unlock and never replay when a download finishes', async () => {
  const { MockContext, created } = fakeAudioContext()
  const starts = []
  class Context extends MockContext {
    async decodeAudioData(data) { return { name: data } }
    createBufferSource() {
      const source = super.createBufferSource()
      source.start = () => starts.push(source.buffer.name)
      return source
    }
  }
  const doc = { hidden: false, addEventListener() {} }
  const fetch = async (name) => ({ ok: !name.includes('seal'), arrayBuffer: async () => name })
  const sound = createAudio({ AudioContext: Context, document: doc, fetch })
  sound.configure({ sound: true, ambience: false, music: false })
  assert.equal(sound.moment('study'), false)
  sound.unlock()
  assert.equal(sound.moment('study'), true)
  assert.ok(created.oscillators > 0)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(starts.filter(Boolean).length, 0)
  assert.ok(sound.moment('study'))
  assert.deepEqual(starts.filter(Boolean), ['audio/effects/study.mp3'])
  const before = created.oscillators
  assert.ok(sound.moment('seal'))
  assert.ok(created.oscillators > before)
  doc.hidden = true
  assert.equal(sound.moment('landfall'), false)
  doc.hidden = false
  sound.configure({ sound: false })
  assert.equal(sound.moment('landfall'), false)
  assert.equal(starts.filter(Boolean).length, 1)
})

test('unavailable sound devices leave the game playable', () => {
  class Missing { constructor() { throw new Error('device busy') } }
  const sound = createAudio({ AudioContext: Missing })
  sound.configure({ sound: true, music: false })
  assert.equal(sound.unlock(), false)
  assert.equal(sound.moment('market'), false)
})
