import assert from 'node:assert/strict'
import fs from 'node:fs'
import test, { beforeEach, mock } from 'node:test'
import { lightCities } from './public/lamps.mjs'
import { lightSheetOf, sheetOf, shining, site } from './public/cities.mjs'
import { pins } from './fixtures.mjs'

const game = { pins, region: 0, history: [] }
const [city, second] = pins[0]
const place = site(game, city)

// Just enough of a page to light a lamp on. Each canvas keeps what was drawn
// on it, and `asked` keeps which pictures were fetched.
const asked = []
const missing = new Set()
class Element {
  constructor(tag) {
    Object.assign(this, { tag, children: [], dataset: {}, drawn: [], names: new Set() })
    this.style = { setProperty: (name, value) => (this.style[name] = value) }
    this.classList = {
      add: (name) => this.names.add(name),
      toggle: (name, on) => (on ? this.names.add(name) : this.names.delete(name)),
    }
    this.content = this
  }
  append(...all) {
    for (const el of all) this.children.push(Object.assign(el, { parent: this }))
  }
  remove() {
    this.parent.children.splice(this.parent.children.indexOf(this), 1)
  }
  querySelectorAll() {
    return this.children.filter((el) => !el.names.has('dying'))
  }
  set innerHTML(html) {
    for (const [, names] of html.matchAll(/<span class="([^"]*)"/g)) {
      const el = new Element('span')
      names.split(' ').forEach((name) => el.names.add(name))
      this.append(el)
    }
  }
  getContext() {
    const nothing = () => {}
    return (this.context ||= new Proxy(
      { canvas: this, globalCompositeOperation: 'source-over', drawImage: (image, ...at) => this.drawn.push({ url: image.src, image, at, op: this.context.globalCompositeOperation }), createRadialGradient: () => ({ addColorStop: nothing }) },
      { get: (g, key) => (key in g ? g[key] : nothing) },
    ))
  }
}
globalThis.document = { createElement: (tag) => new Element(tag) }
globalThis.Image = class {
  decode() {
    asked.push(this.src)
    return missing.has(this.src) ? Promise.reject(new Error('missing')) : Promise.resolve()
  }
}

// Every canvas drawn on the way to this one. A glow is copied back and forth.
const under = (canvas, seen = new Set()) => {
  if (canvas.drawn && !seen.has(canvas)) {
    seen.add(canvas)
    canvas.drawn.forEach((d) => under(d.image, seen))
  }
  return [...seen]
}
const sources = (canvas) => under(canvas).flatMap((c) => c.drawn.filter((d) => d.url))
const lightsOn = (plot, sheet = lightSheetOf(place)) =>
  plot.children.filter((el) => el.tag === 'canvas').map((el) => [...new Set(sources(el).filter((d) => d.url === sheet).map((d) => d.at.slice(0, 4).join()))])
const cut = (pieces) => pieces.map((p) => [p[6], p[7], p[4], p[5]].join())
const shows = (n, more = {}) => ({ id: city, n, from: n, since: Infinity, festival: false, ...more })
const count = (plot, name) => plot.children.filter((el) => el.names.has(name)).length

let layer
const light = (cities, stage, more = {}) => lightCities(layer, game, cities, { stageOf: () => stage, ...more })
beforeEach(() => {
  layer = new Element('div')
  asked.length = 0
  missing.clear()
})

test('a city lights the pieces it has built, and nothing else', async () => {
  for (const n of [1, 7, 17, 26, 40]) {
    layer = new Element('div')
    await light([shows(n)], 'lit')
    const { pieces, lamps } = shining(place, n)
    assert.deepEqual(lightsOn(layer.children[0]), [cut(pieces)], `after ${n} tasks`)
    assert.equal(count(layer.children[0], 'streetlamp'), lamps.length)
  }
})

test('each building hides the lights behind it', async () => {
  await light([shows(17)], 'lit')
  const { drawn } = under(layer.children[0].children[0]).find((c) => c.drawn.some((d) => d.url === lightSheetOf(place)))
  const { pieces } = shining(place, 17)
  assert.deepEqual(
    drawn.map((d) => [d.url, d.op, d.at.slice(0, 4).join()]),
    cut(pieces).flatMap((at) => [[sheetOf(place), 'destination-out', at], [lightSheetOf(place), 'source-over', at]]),
  )
})

test('open land, a city under the mist and one nobody has heard from stay dark', async () => {
  for (const [cities, stage] of [[[shows(0)], 'lit'], [[shows(26)], 'misted'], [[shows(26)], undefined], [[{ id: null, n: 0 }], 'lit']]) {
    layer = new Element('div')
    await light(cities, stage)
    assert.equal(layer.children[0].children.length, 0)
  }
  assert.deepEqual(asked, [], 'and ask for no pictures')
})

test('a fading city keeps some of its lamps, a resting one fewer, and always the same ones', async () => {
  const lamps = async (stage) => {
    layer = new Element('div')
    await light([shows(40), { ...shows(40), id: second }], stage)
    return layer.children.reduce((sum, plot) => sum + count(plot, 'streetlamp') + count(plot, 'skyLight'), 0)
  }
  const [lit, fading, resting] = [await lamps('lit'), await lamps('fading'), await lamps('resting')]
  assert.ok(lit > fading && fading > resting && resting > 0, [lit, fading, resting].join(' > '))
  assert.equal(await lamps('fading'), fading)
})

test('a new district stays dark until its walls are up', async () => {
  const from = 11
  await light([shows(12, { from, since: 0.5 })], 'lit')
  const [fresh, old] = layer.children[0].children.filter((el) => el.tag === 'canvas')
  const { pieces } = shining(place, 12)
  assert.deepEqual(lightsOn(layer.children[0]), [cut(pieces.filter(([at]) => at > from)), cut(pieces.filter(([at]) => at <= from))])
  assert.ok(parseFloat(fresh.style['--wait']) > 1)
  assert.equal(parseFloat(old.style['--wait']), 0)
})

test('a redraw leaves the lights alone until something changes', async () => {
  await light([shows(17)], 'lit')
  const [before] = layer.children[0].children
  await light([shows(17)], 'lit')
  assert.equal(layer.children[0].children[0], before)
  mock.timers.enable({ apis: ['setTimeout'] })
  await light([shows(18)], 'lit')
  assert.ok(before.names.has('dying'), 'the old lights go out as the new ones come up')
  mock.timers.tick(1500)
  assert.ok(!layer.children[0].children.includes(before))
  await light([shows(17)], 'misted')
  mock.timers.tick(1500)
  mock.timers.reset()
  assert.equal(layer.children[0].children.length, 0, 'the mist puts them out')
})

test('a picture that fails to load is asked for again', async () => {
  const other = { ...shows(17), id: pins[0][3] }
  const sheet = lightSheetOf(site(game, other.id))
  missing.add(sheet)
  await light([other], 'lit')
  assert.equal(layer.children[0].children.length, 0)
  missing.clear()
  await light([other], 'lit')
  assert.equal(lightsOn(layer.children[0], sheet).length, 1)
})

test('with reduced motion, lights change at once', async () => {
  await light([shows(17)], 'lit', { reduced: true })
  await light([shows(18)], 'lit', { reduced: true })
  const all = layer.children[0].children
  assert.equal(all.filter((el) => el.tag === 'canvas').length, 1)
  assert.ok(all.every((el) => !el.names.has('kindling') && !el.names.has('dying')))
})

test('no lamp can shine through a nameplate', () => {
  // Street lamps carry a layer of their own, which has to stay inside this one.
  const [, rules] = fs.readFileSync('public/evening.css', 'utf8').match(/^#cityLights \{([^}]*)\}/m)
  assert.match(rules, /isolation: isolate/)
})
