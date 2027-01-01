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
function drawing(id, seconds, still = false) {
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
  drawFrame(ctx, 'plate', id, seconds, still)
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
    // Reduced motion should never freeze in the iris wipe or between two captions.
    for (const [index, start] of [0, ...cuts].entries()) {
      const frame = drawing(id, start, true)
      assert.equal(
        frame.some(([op]) => op === 'drawImage'),
        index === 0 || index === 4,
        id,
      )
      assert.deepEqual(drawing(id, start + 1, true), frame, id)
    }
    const a = drawing(id, 9)
    assert.notDeepEqual(drawing(id, 20), a, id)
    assert.deepEqual(drawing(id, 9), a, id)
    // Reduced-motion opening and closing stills show the uncropped resting plate cleanly.
    const openStill = drawing(id, 0, true)
    assert.deepEqual(
      openStill.filter(([op]) => op === 'drawImage' || op === 'translate'),
      [['drawImage', 'plate', 0, 0, 600, 337.5]],
      id + ' opening still should not crop or scatter sparks',
    )
    // Cutaway frames clip inside the gilded border and differentiate beats 1, 2 and 3.
    const [b1, b2, b3] = [0, 1, 2].map((i) => drawing(id, cuts[i] + 0.1, true))
    assert.ok(
      b1.some(([op, x, y, w, h]) => op === 'roundRect' && x === 11 && y === 11 && w === 578 && h === 315.5),
      id + ' cutaway must clip inside frame border',
    )
    assert.notDeepEqual(b1, b2, id + ' beat 1 and beat 2 stills should differ')
    assert.notDeepEqual(b2, b3, id + ' beat 2 and beat 3 stills should differ')
  }
})

test('the sorting desk leaves the three gaps in their historical positions', () => {
  const slots = []
  const pen = {
    box() {},
    at() {},
    star(x, y) {
      slots.push([x, y])
    },
  }
  scenes['periodic-table'](pen, 8)
  assert.equal(slots.length, 3)
  const [sc, ga, ge] = slots
  assert.equal(sc[0], ga[0])
  assert.ok(sc[1] < ga[1])
  assert.equal(ga[1], ge[1])
  assert.ok(ga[0] < ge[0])
})

test('charging and powering a lamp move electrons in opposite directions on the two outside wires', () => {
  function wires(t) {
    const streams = []
    const pen = {
      box() {},
      line() {},
      bead() {},
      glow() {},
      oval() {},
      fade(alpha, draw) {
        if (alpha > 0) draw()
      },
      flow(path, phase) {
        streams.push({ path, phase })
      },
    }
    scenes['lithium-ion'](pen, t)
    return streams
  }
  for (const [start, direction] of [
    [7, -1],
    [14, 1],
  ]) {
    const a = wires(start),
      b = wires(start + 0.1)
    assert.equal(a.length, 2)
    assert.ok(a[0].path.at(-2) < a[1].path[0], 'leave room for the charger or lamp')
    for (let i = 0; i < 2; i++) {
      assert.ok(a[i].path[0] < a[i].path.at(-2))
      assert.equal(Math.sign(b[i].phase - a[i].phase), direction)
    }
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
  const sound = {
    reel(url, options) {
      assert.ok(url.endsWith('/audio/narration/paper.mp3'))
      assert.equal(options.duck, true)
      return voice
    },
  }
  const dispose = mountFilm({ append() {} }, 'paper', { sound })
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
  const close = mountFilm({ append() {} }, 'paper', { sound })
  const pending = play.onclick()
  close()
  finish(true)
  await pending
  assert.deepEqual(starts, [0, 29.9])
})

test('with reduced motion, resizing the film canvas redraws the current still', (t) => {
  const before = {
    document: globalThis.document,
    matchMedia: globalThis.matchMedia,
    Image: globalThis.Image,
    devicePixelRatio: globalThis.devicePixelRatio,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  }
  t.after(() => {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete globalThis[k]
      else globalThis[k] = v
    }
  })
  let draws = 0
  const nothing = () => ({ addColorStop() {} })
  const canvas = {
    width: 1024,
    height: 576,
    clientWidth: 1024,
    getContext() {
      return new Proxy(
        {
          canvas,
          drawImage() {
            draws++
          },
        },
        { get: (g, key) => (key in g ? g[key] : nothing) },
      )
    },
  }
  const play = {},
    mute = {},
    scrub = { setAttribute() {} },
    caption = { setAttribute() {} }
  const figure = {
    setAttribute() {},
    remove() {},
    querySelectorAll: () => [play, mute],
    querySelector: (s) => (s === 'canvas' ? canvas : s === 'input' ? scrub : s === 'p' ? caption : {}),
  }
  let createdImage
  globalThis.document = { createElement: () => figure, addEventListener() {}, removeEventListener() {} }
  globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
  globalThis.devicePixelRatio = 2
  globalThis.Image = class {
    constructor() {
      createdImage = this
    }
  }
  globalThis.requestAnimationFrame = () => 1
  globalThis.cancelAnimationFrame = () => {}

  const dispose = mountFilm({ append() {} }, 'paper')
  createdImage.onload()
  assert.equal(draws, 1, 'initial still draws on load')
  assert.equal(canvas.width, 1920)
  // Seeking within the same caption without resizing skips redundant draws.
  scrub.value = '0.5'
  scrub.oninput()
  assert.equal(draws, 1)
  // Resizing clears the canvas bitmap and must force the current still to redraw.
  canvas.clientWidth = 640
  scrub.value = '0.8'
  scrub.oninput()
  assert.equal(canvas.width, 1280)
  assert.equal(draws, 2, 'resized canvas redraws the current still')
  dispose()
})
