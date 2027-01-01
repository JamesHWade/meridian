import assert from 'node:assert/strict'
import fs from 'node:fs'
import test, { beforeEach, mock } from 'node:test'
import { clearLights, lightCities, lightGarden } from './public/lamps.mjs'
import { lightSheetOf, sheetOf, shining, site } from './public/cities.mjs'
import { realms } from './public/world.mjs'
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
  replaceChildren() {
    this.children = []
  }
  get firstChild() {
    return this.children[0]
  }
  get lastElementChild() {
    return this.children.at(-1)
  }
  set innerHTML(html) {
    let inside = this
    for (const [tag, names = ''] of html.matchAll(/<span(?: class="([^"]*)")?|<\/span>/g)) {
      if (tag === '</span>') inside = inside.parent
      else {
        const el = new Element('span')
        names.split(' ').forEach((name) => el.names.add(name))
        inside.append(el)
        inside = el
      }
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
  // So a lamp's place in percent is also its place in pixels.
  width = 100
  height = 100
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

test('a new district stays dark until its walls are up, then restores full occlusion', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const from = 11
  await light([shows(12, { from, since: 0.5 })], 'lit')
  const [fresh, old] = layer.children[0].children.filter((el) => el.tag === 'canvas')
  const { pieces } = shining(place, 12)
  assert.deepEqual(lightsOn(layer.children[0]), [cut(pieces.filter(([at]) => at > from)), cut(pieces.filter(([at]) => at <= from))])
  const riseWait = parseFloat(fresh.style['--wait'])
  assert.ok(riseWait > 1)
  assert.equal(parseFloat(old.style['--wait']), 0)
  // The rising piece must not punch a dark silhouette out of existing lit buildings before its walls rise.
  const oldCores = under(old).find((c) => c.drawn.some((d) => d.url === lightSheetOf(place)))
  const freshCut = cut(pieces.filter(([at]) => at > from))
  assert.ok(
    !oldCores.drawn.some((d) => d.op === 'destination-out' && freshCut.includes(d.at.slice(0, 4).join())),
    'rising walls must not occlude old lamps early',
  )
  // Once the new walls are up, full occlusion is restored so old windows stop shining through them.
  t.mock.timers.tick(Math.round(riseWait * 1000))
  assert.ok(old.names.has('dying'), 'unoccluded old lights retire once the walls finish rising')
  t.mock.timers.tick(1500)
  const settledCanvases = layer.children[0].children.filter((el) => el.tag === 'canvas')
  assert.equal(settledCanvases.length, 2)
  assert.ok(!settledCanvases.includes(old))
  const settledCores = under(settledCanvases[1]).find((c) => c.drawn.some((d) => d.url === lightSheetOf(place)))
  assert.ok(
    settledCores.drawn.some((d) => d.op === 'destination-out' && freshCut.includes(d.at.slice(0, 4).join())),
    'new walls occlude existing windows behind them after rising',
  )
  // If walls already finished rising before this draw, full occlusion applies immediately.
  layer = new Element('div')
  await light([shows(12, { from, since: 5 })], 'lit')
  const [, doneOld] = layer.children[0].children.filter((el) => el.tag === 'canvas')
  const doneCores = under(doneOld).find((c) => c.drawn.some((d) => d.url === lightSheetOf(place)))
  assert.ok(doneCores.drawn.some((d) => d.op === 'destination-out' && freshCut.includes(d.at.slice(0, 4).join())))
})

test('a hosted lantern night on open land produces finite bounds without crashing', async () => {
  await light([shows(0, { festival: true })], 'lit')
  assert.ok(count(layer.children[0], 'skyLight') > 0)
})

test('a district a calling raised lights with its city, in front of it, once it is finished', async () => {
  const district = (built, more) => ({ sheet: 'art/raised.webp', lights: built === 3 ? 'art/raised-lights.webp' : '', cell: [1 / 3, 0, 1 / 3, 1 / 2], box: [700, 300, 80, 80], ...more })
  const drawn = async (raisedIn, stage = 'lit') => {
    layer = new Element('div')
    await light([shows(17)], stage, { raisedIn })
    return under(layer.children[0].children[0] || {}).find((c) => c.drawn.some((d) => d.url === lightSheetOf(place)))?.drawn.map((d) => [d.url, d.op])
  }
  const bare = await drawn(() => [])
  const front = ['art/raised.webp', 'destination-out']
  assert.deepEqual(await drawn(() => [district(3)]), [...bare, front, ['art/raised-lights.webp', 'source-over']])
  assert.deepEqual(await drawn(() => [district(2)]), [...bare, front], 'walls hide the windows behind them and have none')
  assert.equal(await drawn(() => [district(3)], 'misted'), undefined)
  // Its lights come on when it is finished, without another change to the city.
  await light([shows(17)], 'lit', { raisedIn: () => [district(2)] })
  asked.length = 0
  await light([shows(17)], 'lit', { raisedIn: () => [district(3)] })
  const burning = layer.children[0].querySelectorAll().filter((el) => el.tag === 'canvas')
  assert.ok(burning.flatMap(sources).some((d) => d.url === 'art/raised-lights.webp'))
})

test('a folly lights on its own, whatever the cities do, and goes dark when it leaves', async () => {
  const part = { sheet: 'art/folly.webp', lights: 'art/folly-lights.webp', cell: [0, 1 / 2, 1 / 3, 1 / 2], box: [900, 400, 140, 140] }
  const folly = { id: 'gate', parts: [part] }
  layer = new Element('div')
  await light([shows(17)], 'misted', { follies: [folly] })
  const plot = layer.children.find((el) => el.dataset.plot === 'folly-gate')
  assert.equal(lightsOn(plot, part.lights).length, 1)
  const [before] = plot.children
  await light([shows(17)], 'misted', { follies: [folly] })
  assert.equal(plot.children[0], before, 'a redraw leaves it alone')
  await light([shows(17)], 'misted', { follies: [], reduced: true })
  assert.equal(plot.children.length, 0)
  await light([shows(17)], 'misted', { follies: [folly], reduced: true })
  assert.equal(lightsOn(plot, part.lights).length, 1, 'and lights again when it is back')
})

test('a standing wonder lights on its own after dusk and goes dark when removed', async () => {
  const part = { sheet: 'art/wonders.webp', lights: 'art/wonders-lights.webp', cell: [2 / 3, 0, 1 / 3, 1], box: [960, 260, 112, 112] }
  const wonder = { id: 2, parts: [part] }
  layer = new Element('div')
  await light([shows(17)], 'misted', { wonders: [wonder] })
  const plot = layer.children.find((el) => el.dataset.plot === 'wonder-2')
  assert.equal(lightsOn(plot, part.lights).length, 1)
  await light([shows(17)], 'misted', { wonders: [], reduced: true })
  assert.equal(plot.children.length, 0)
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

// ---------------------------------------------------------------- The Athenaeum

const garden = realms.athenaeum
const art = (name) => `art/realms/${name}.webp`
const hallLights = art(garden.art + '-lights')
const buildingLights = garden.stages.map((name) => art(name + '-lights'))
const estate = (tier, stage = 'lit', more = {}) => ({ id: 'vault:notes', at: garden.sites[0], tier, stage, ...more })
let plots
const evening = (pads, more = {}) => {
  plots ||= pads.map(() => new Element('span'))
  return lightGarden(layer, plots, pads, more)
}
beforeEach(() => (plots = null))
const alight = (plot) => plot.children.filter((el) => !el.names.has('dying'))
const pool = (n) => layer.children[n + 1].lastElementChild
// Which lamps of its sheet a building shows.
const lampsOn = (plot, tier) => sources(alight(plot)[0] || {}).filter((d) => d.url === buildingLights[tier]).map((d) => places([d.at.slice(0, 4)])[0])
const places = (lamps) => lamps.map((lamp) => lamp.map((v) => v.toFixed(2)).join())

test('the hall and every stage of an Estate have lights', async () => {
  await evening(garden.stages.map((_, tier) => estate(tier)))
  assert.deepEqual(asked.filter((url) => url.includes('-lights')).sort(), [hallLights, ...buildingLights].sort())
  assert.equal(layer.children[0].children.length, garden.lights.length)
  garden.stages.forEach((_, tier) => {
    assert.deepEqual(lampsOn(plots[tier], tier), places([[0, 0, 100, 100]]), garden.stages[tier])
    assert.equal(alight(pool(tier)).length, 1, 'and throw some on the grass')
  })
})

test('an empty pad and an Estate under the mist stay dark, and ask for nothing', async () => {
  plots = [undefined, new Element('span')]
  await evening([null, estate(3, 'misted')])
  assert.equal(plots[1].children.length + pool(0).children.length + pool(1).children.length, 0)
  assert.ok(!asked.some((url) => garden.stages.some((name) => url.includes(name))), asked.join())
})

test('a fading Estate keeps some of its lamps, a resting one fewer, and always the same ones', async () => {
  for (const [tier, lamps] of garden.lamps.entries()) {
    const kept = async (stage) => {
      ;[layer, plots] = [new Element('div'), null]
      await evening([estate(tier, stage)])
      return lampsOn(plots[0], tier)
    }
    const [fading, resting] = [await kept('fading'), await kept('resting')]
    assert.ok(lamps.length > fading.length && fading.length > resting.length && resting.length > 0, garden.stages[tier])
    assert.deepEqual(fading, places(lamps.slice(0, fading.length)))
    assert.deepEqual(resting, places(lamps.slice(0, resting.length)))
  }
})

test("a redraw leaves an Estate's lights alone until it changes", async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  await evening([estate(3)])
  const [before] = plots[0].children
  await evening([estate(3)])
  assert.deepEqual(plots[0].children, [before])
  await evening([estate(3, 'misted')])
  assert.ok(before.names.has('dying'), 'the mist puts them out')
  mock.timers.tick(1500)
  mock.timers.reset()
  assert.equal(plots[0].children.length + pool(0).children.length, 0)
})

test("another building never wears the last one's windows", async () => {
  for (const next of [estate(4), estate(3, 'lit', { id: 'vault:letters' }), estate(3, 'misted', { id: 'vault:letters' })]) {
    ;[layer, plots] = [new Element('div'), null]
    await evening([estate(3)])
    const [before] = plots[0].children
    const drawn = evening([next])
    assert.ok(!plots[0].children.includes(before), 'not even while its own are loading')
    await drawn
    assert.equal(alight(plots[0]).length, next.stage === 'misted' ? 0 : 1)
  }
})

test('mist over the garden dims the hall behind it', async () => {
  const veils = [[27, 63, 22, 25, 1]]
  await evening([estate(3, 'misted')], { veils })
  const [clear] = layer.children[0].children
  await evening([estate(3, 'misted')], { veils })
  assert.equal(layer.children[0].children[0], clear)
  await evening([estate(3)], { reduced: true })
  assert.ok(!layer.children[0].children.includes(clear), 'and it lights up again when the mist parts')
})

test('a garden picture that fails to load is asked for again', async () => {
  const wanted = garden.stages
  garden.stages = ['elsewhere', ...wanted.slice(1)]
  missing.add(art('elsewhere-lights'))
  await evening([estate(0)])
  assert.equal(plots[0].children.length, 0)
  missing.clear()
  await evening([estate(0)])
  assert.equal(plots[0].children.length, 1)
  garden.stages = wanted
})

test('an Estate vacating a persistent pad clears both its windows and grass glow', async () => {
  await evening([estate(3)])
  assert.equal(alight(plots[0]).length, 1)
  assert.equal(alight(pool(0)).length, 1)
  await evening([null])
  assert.equal(plots[0].children.length, 0, 'vacated pad must not leave floating lit windows')
  assert.equal(pool(0).children.length, 0, 'vacated pad must not leave ground glow')
  await evening([estate(3)])
  assert.equal(alight(plots[0]).length, 1, 're-pinning the same Estate lights it again')
  assert.equal(alight(pool(0)).length, 1)
})

test('with reduced motion the garden changes at once, and morning clears it', async () => {
  await evening([estate(3)], { reduced: true })
  await evening([estate(3, 'fading')], { reduced: true })
  assert.equal(plots[0].children.length, 1)
  assert.ok([...plots[0].children, ...layer.children[0].children].every((el) => !el.names.has('kindling')))
  clearLights(layer, [...plots, undefined])
  assert.equal(layer.children.length + plots[0].children.length, 0)
  await evening([estate(3, 'fading')], { reduced: true })
  assert.equal(plots[0].children.length, 1, 'and they light again the next evening')
})
