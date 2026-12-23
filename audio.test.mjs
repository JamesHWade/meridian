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
