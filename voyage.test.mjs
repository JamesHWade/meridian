import test from 'node:test'
import assert from 'node:assert/strict'
import { charted, embark, voyage, sail, steer, islands } from './public/voyage.mjs'
import { DAY } from './public/errands.mjs'
import { button } from './public/dom.mjs'
import { lightShores, ocean, seaStage, shoreLights, veil } from './public/sea.mjs'

function world(n) {
  return {
    turn: 1,
    gold: 25,
    history: Array.from({ length: n }, (_, task) => ({ kind: 'complete', task })),
  }
}
test('empty horizon, insufficient funds, and locked courses are safe', () => {
  const g = world(0)
  assert.equal(steer(g, 5), false)
  assert.deepEqual(sail(g), [])
  assert.deepEqual(sail(g, true), [1])
  assert.equal(g.gold, 10)
  assert.equal(voyage(g).miles, 0)
  assert.deepEqual(sail(g, true), [])
  assert.equal(g.gold, 10)
})
test('automatic crossings have no form to submit and reloading cannot pay twice', () => {
  const g = world(18)
  assert.deepEqual(sail(g), [1, 2])
  assert.equal(voyage(g).miles, 10)
  assert.equal(voyage(g).price, 20)
  assert.deepEqual(sail(g), [])
  assert.equal(g.gold, 40)
  assert.deepEqual(sail(g, true), [3])
  assert.equal(g.gold, 40)
  assert.equal(voyage(g).miles, 0)
})
test('chosen route persists through reload, spare distance carries and multiple islands can open', () => {
  let g = world(4)
  assert.equal(steer(g, 2), true)
  g = structuredClone(g)
  assert.equal(voyage(g).target, 2)
  g.history.push(...world(3).history)
  assert.deepEqual(sail(g), [2])
  assert.equal(voyage(g).miles, 1)
  assert.equal(steer(g, 4), true)
  g.history.push(...world(150).history)
  assert.deepEqual(sail(g), [4, 1, 3, 5, 6])
  assert.equal(voyage(g).ports.size, islands.length)
  assert.equal(steer(g, 1), false)
  assert.deepEqual(sail(g, true), [])
})

test('a charted sea can be sailed again, and then follows city-days instead of volume', () => {
  const g = world(0)
  assert.equal(embark(g), false)
  g.history = world(200).history
  sail(g)
  assert.ok(charted(g))
  const before = g.gold
  assert.ok(embark(g))
  assert.equal(embark(g), false, 'one voyage at a time')
  assert.deepEqual([voyage(g).lap, voyage(g).miles, voyage(g).ports.size], [2, 0, 1])
  assert.deepEqual(sail(g), [], 'leagues from the first voyage stay there')

  // Forty completions in one city on one day are one league.
  const start = Date.parse('2026-12-21T12:00:00')
  const finish = (project, day, n = 1) => {
    for (let k = 0; k < n; k++)
      g.history.unshift({ kind: 'complete', task: project + day + k, project, time: start + day * DAY })
  }
  finish('a', 0, 40)
  assert.equal(voyage(g).miles, 1)
  assert.deepEqual(sail(g), [])
  finish('b', 0)
  assert.deepEqual(sail(g), [1])
  assert.equal(g.gold - before, islands[1].loot * 10)
  assert.equal(g.history[0].lap, 2)
  assert.match(g.history[0].title, /^Returned to/)
  assert.deepEqual(sail(g), [], 'landfall pays once')
  assert.equal(voyage(g).miles, 0)

  // Buying the way there always costs more than it brings back.
  for (const n of voyage(g).available) {
    g.course = n
    const { price, loot } = voyage(g)
    assert.ok(price > loot(n))
  }
})

const drawn = (html, key) => [...html.matchAll(new RegExp(`data-key="${key}-(\\d)"`, 'g'))].map((m) => +m[1])

test('in the evening only the harbor and the islands reached have lights', () => {
  const g = world(0)
  const check = (reached, why) => {
    assert.deepEqual(drawn(shoreLights(g), 'lights'), reached, why)
    assert.deepEqual(drawn(veil(g), 'fog'), islands.map((_, n) => n).filter((n) => !reached.includes(n)), why)
    // A picture that is fetched but not shown would still give the island away.
    const all = shoreLights(g) + veil(g) + ocean(g, button)
    for (const [n] of islands.entries()) assert.equal(all.includes(`isle-${n}-lights`), reached.includes(n), why)
  }
  check([0], 'a new game')
  g.history = world(18).history
  sail(g)
  check([0, 1, 2], 'two islands in')
  g.history.push(...world(200).history)
  sail(g)
  check([0, 1, 2, 3, 4, 5, 6], 'the whole chart, with the golden beacon')
  embark(g)
  check([0], 'the mist closes behind a new voyage')
})

test('a new island is lit once its mist has parted', () => {
  const g = world(18)
  const landfalls = sail(g)
  assert.deepEqual(landfalls, [1, 2])
  assert.match(veil(g, [2]), /class="fog bank2 lift"/)
  assert.doesNotMatch(veil(g, [2]), /fog-1/)
  assert.match(shoreLights(g, [2]), /data-key="lights-2" class="kindling"/)
  assert.match(shoreLights(g, [2]), /data-key="lights-1" class=""/)
  assert.doesNotMatch(shoreLights(g), /kindling/)
})

// Just enough of the layer to hold pictures. Each keeps what became of its fade.
const shore = ({ loaded = false, missing = false } = {}) => ({
  html: '',
  pictures: [],
  set innerHTML(html) {
    this.html = html
    this.pictures = [...html.matchAll(/class="(\w*)"/g)].map(([, name]) => {
      const fade = []
      const did = (what) => () => fade.push(what)
      return { name, fade, complete: loaded, decode: async () => { if (missing) throw new Error('missing') }, animate: () => ({ pause: did('dark'), play: did('fading in'), cancel: did('left') }) }
    })
  },
  querySelectorAll(selector) {
    assert.equal(selector, 'img:not(.kindling)')
    return this.pictures.filter((img) => img.name !== 'kindling')
  },
})
const fades = (layer) => layer.pictures.map((img) => img.fade.join(', '))

test('the sea asks for its lights only once evening falls', async () => {
  const g = world(18)
  sail(g)
  const layer = shore()
  await lightShores(layer, g, [], { evening: false })
  assert.equal(layer.html, '', 'nothing by day')
  const lit = lightShores(layer, g, [], { evening: true })
  assert.deepEqual(drawn(layer.html, 'lights'), [0, 1, 2])
  assert.deepEqual(fades(layer), ['dark', 'dark', 'dark'], 'none flashes up as it loads')
  await lit
  assert.deepEqual(fades(layer), Array(3).fill('dark, fading in'))

  // By day the last evening's pictures only fade out. A landfall adds none.
  g.history.push(...world(200).history)
  sail(g)
  await lightShores(layer, g, [], { evening: false })
  assert.deepEqual(drawn(layer.html, 'lights'), [0, 1, 2])
  await lightShores(layer, g, [], { evening: true })
  assert.deepEqual(drawn(layer.html, 'lights'), [0, 1, 2, 3, 4, 5, 6], 'the next evening catches up')
  await lightShores(null, g, [], { evening: true })
})

test('an island still waits for its mist when the lights are slow to load', async () => {
  const g = world(18)
  const layer = shore()
  await lightShores(layer, g, sail(g).slice(-1), { evening: true })
  assert.match(layer.html, /data-key="lights-2" class="kindling"/)
  assert.deepEqual(fades(layer), ['dark, fading in', 'dark, fading in', ''], 'its own light has a longer wait')
})

test('lights already loaded, or drawn with reduced motion, simply show', async () => {
  const g = world(18)
  sail(g)
  for (const [layer, reduced] of [[shore({ loaded: true }), false], [shore(), true]]) {
    await lightShores(layer, g, [], { evening: true, reduced })
    assert.deepEqual(fades(layer), ['', '', ''])
  }
  const layer = shore({ missing: true })
  await lightShores(layer, g, [], { evening: true })
  assert.deepEqual(fades(layer), Array(3).fill('dark, left'), 'a missing picture breaks nothing')
})

test('evening falls on the sea and its mist, and stays under what the player reads', () => {
  const order = ['<img', '<canvas', 'id="veil"', 'id="dusk"', 'id="shoreLights"', 'id="ocean"', 'id="fx"'].map((part) => seaStage.indexOf(part))
  assert.ok(order.every((at, k) => at >= 0 && (!k || at > order[k - 1])), order.join())
  const above = ocean(world(4), button)
  for (const part of ['class="paths"', 'class="vessel"', 'driftBottle', 'medallion', 'harbour']) assert.ok(above.includes(part), part)
  assert.doesNotMatch(above, /class="fog/)
})
