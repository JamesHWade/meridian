import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { breakthroughs } from './public/breakthroughs.mjs'
import { cast } from './public/cast.mjs'
import { mountFilm } from './public/breakthrough-films.mjs'
import { captions } from './public/films/captions.mjs'
import { drawFrame, duration, scenes, shotAt } from './public/films/frame.mjs'
import takes from './public/films/takes.json' with { type: 'json' }

test('each built-in story has its own recording, cast member, captions and moving scene', () => {
  const ids = breakthroughs.map((b) => b.id).sort()
  for (const list of [scenes, captions, takes]) assert.deepEqual(Object.keys(list).sort(), ids)
  assert.equal(new Set(Object.values(scenes)).size, ids.length)
  assert.equal(new Set(Object.values(takes).map((t) => t.take)).size, ids.length)
  const dir = 'public/audio/narration/'
  assert.deepEqual(
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.mp3'))
      .sort(),
    ids.map((id) => id + '.mp3').sort(),
  )
  for (const id of ids) {
    const actor = cast[takes[id].who]
    assert.ok(actor && fs.existsSync('public/art/' + actor.art + '.webp'), id)
    assert.equal(captions[id].length, 5)
    assert.ok(captions[id].every((line) => line.trim().length > 0))
    assert.ok(fs.statSync(dir + id + '.mp3').size > 300000, id)
  }
  // A local story without an animation keeps its own illustration.
  for (const id of ['indigo-vats', 'constructor', '../paper']) {
    assert.doesNotThrow(() => mountFilm(null, id)())
  }
})

test('a seek follows the recorded pauses and reduced motion holds one drawing per caption', () => {
  assert.equal(duration, 30)
  for (const [id, { cuts }] of Object.entries(takes)) {
    assert.equal(cuts.length, 4)
    const times = [0, ...cuts, duration]
    for (let i = 0; i < 5; i++) {
      const a = times[i],
        b = times[i + 1]
      assert.ok(b - a > 2, id)
      assert.deepEqual(shotAt(id, a), { index: i, t: 6 * i, text: captions[id][i] })
      assert.equal(shotAt(id, b - 0.01).index, i)
      assert.deepEqual(shotAt(id, a, true), shotAt(id, b - 0.01, true))
    }
    assert.equal(shotAt(id, 31).t, 30)
    assert.equal(shotAt(id, -1).t, 0)
  }
})

// Exercise the actual draw calls at the scene changes, including the iris wipe.
// Node has no canvas. Capture numeric arguments and the paths a browser would draw.
function drawing(id, seconds) {
  const commands = []
  let depth = 0
  const ctx = { canvas: { width: 1024, height: 576 }, globalAlpha: 1 }
  for (const method of [
    'scale',
    'save',
    'restore',
    'translate',
    'rotate',
    'strokeRect',
    'drawImage',
    'beginPath',
    'clip',
    'arc',
    'ellipse',
    'roundRect',
    'moveTo',
    'lineTo',
    'fill',
    'stroke',
    'createRadialGradient',
    'createLinearGradient',
    'addColorStop',
  ]) {
    ctx[method] = (...args) => {
      if (method === 'save') depth++
      if (method === 'restore') depth--
      if (method === 'ellipse') assert.ok(args[2] >= 0 && args[3] >= 0)
      for (const arg of args) if (typeof arg === 'number') assert.ok(Number.isFinite(arg), id + ' ' + method)
      commands.push([method, ...args])
      return { addColorStop: ctx.addColorStop }
    }
  }
  drawFrame(ctx, 'plate', id, seconds)
  assert.equal(depth, 0)
  return commands
}

test('all 36 drawings move, survive every cut and reproduce a frame on rewind', (t) => {
  const old = globalThis.Path2D
  globalThis.Path2D = class {
    constructor(path) {
      assert.doesNotMatch(path, /NaN|Infinity|undefined/)
      this.path = path
    }
  }
  t.after(() => {
    if (old) globalThis.Path2D = old
    else delete globalThis.Path2D
  })
  for (const [id, { cuts }] of Object.entries(takes)) {
    for (const at of [0, ...cuts, duration]) assert.ok(drawing(id, at).length > 5)
    const a = drawing(id, 9)
    assert.notDeepEqual(drawing(id, 20), a, id)
    assert.deepEqual(drawing(id, 9), a, id)
  }
})

test('a resumed film plays from the chosen second and a late decode cannot outlive its panel', async (t) => {
  const before = {
    document: globalThis.document,
    matchMedia: globalThis.matchMedia,
    Image: globalThis.Image,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  }
  t.after(() => {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete globalThis[k]
      else globalThis[k] = v
    }
  })
  const play = {},
    mute = {},
    scrub = { setAttribute() {} }
  const figure = {
    setAttribute() {},
    remove() {},
    querySelectorAll: () => [play, mute],
    querySelector: (s) => (s === 'input' ? scrub : { getContext() {}, setAttribute() {} }),
  }
  globalThis.document = { createElement: () => figure, addEventListener() {}, removeEventListener() {} }
  globalThis.matchMedia = () => document
  globalThis.Image = class {}
  globalThis.requestAnimationFrame = () => 1
  globalThis.cancelAnimationFrame = () => {}
  const starts = []
  const voice = {
    ready: Promise.resolve(true),
    play({ at }) {
      starts.push(at)
      return true
    },
    stop() {},
    dip() {},
  }
  const dispose = mountFilm({ append() {} }, 'paper', { sound: { reel: () => voice } })
  await play.onclick()
  scrub.value = '29.9'
  scrub.oninput()
  await play.onclick()
  assert.deepEqual(starts, [0, 29.9])
  dispose()
  let finish
  voice.ready = new Promise((resolve) => {
    finish = resolve
  })
  const close = mountFilm({ append() {} }, 'paper', { sound: { reel: () => voice } })
  const pending = play.onclick()
  close()
  finish(true)
  await pending
  assert.deepEqual(starts, [0, 29.9])
})
