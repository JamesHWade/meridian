import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pins } from './fixtures.mjs'
import { CALLINGS } from './public/calling.mjs'
import { site } from './public/cities.mjs'
import { districtsView, face, litDistricts, mapDistricts, openNews, portraitDistricts, spotFor, squareDistricts } from './public/district-view.mjs'
import { districtsShine, paint, plots, voyageFrame } from './public/square.mjs'
import { createTownLife } from './public/town-life.mjs'
import { maps } from './public/world.mjs'

const city = 'tidepool'
const project = { id: city, name: 'Tidepool' }
const prices = [100, 200, 300]
// A finished city with a calling, some gold and the districts it is given.
const world = (districts = [], more = {}) => ({
  pins, region: 0, gold: 5000, wonders: [], callings: { [city]: { picked: 'forge' } }, districts: { [city]: districts },
  history: Array.from({ length: 36 }, (_, n) => ({ kind: 'complete', project: city, task: 't' + n, day: '2026-01-02', time: Date.UTC(2026, 0, 2), gold: 0 })),
  ...more,
})
const forge = (built) => ({ calling: 'forge', built, prices })
const library = (built) => ({ calling: 'library', built, prices })
const count = (html, text) => html.split(text).length - 1

test('each step has its own picture, and a finished district wears its region’s style', () => {
  for (const [region, map] of maps.entries()) {
    const seen = CALLINGS.map(({ id }) => face(id, 3, region))
    assert.equal(new Set(seen.map((f) => `${f.col},${f.row}`)).size, CALLINGS.length)
    assert.ok(seen.every((f) => f.sheet === map.districtSheet))
  }
  assert.notDeepEqual(face('forge', 1, 0), face('forge', 2, 0))
  assert.equal(face('forge', 1, 0).sheet, 'works')
})

test('the first district keeps its site when a second one is begun', () => {
  const { districtSpots } = maps[0].slots[0]
  assert.deepEqual(spotFor(world(), city, 'forge'), districtSpots[0])
  const game = world([forge(3)])
  assert.deepEqual(spotFor(game, city, 'library'), districtSpots[1])
  game.districts[city].push(library(1))
  assert.deepEqual([spotFor(game, city, 'forge'), spotFor(game, city, 'library')], districtSpots.slice(0, 2))
})

test('the map shows the districts of its own region, and they move with their city', () => {
  const game = world([forge(3), library(1)])
  assert.equal(count(mapDistricts(game, 0), 'class="quarter'), 2)
  assert.match(mapDistricts(game, 0), /height:[\d.]+%/, 'districts stretch with the 1619x971 map')
  assert.match(portraitDistricts(game, city), /class="shade"/, 'portrait districts keep their ground shadow')
  assert.equal(mapDistricts(game, 1), '')
  const moved = { ...game, pins: [pins[0].with(0, null), pins[1].with(0, city), pins[2]] }
  assert.equal(mapDistricts(moved, 0), '')
  assert.match(mapDistricts(moved, 1), new RegExp(maps[1].districtSheet))
  const away = { ...game, pins: [pins[0].with(0, null), pins[1], pins[2]] }
  assert.equal([0, 1, 2].map((r) => mapDistricts(away, r)).join(''), '')
  assert.equal(portraitDistricts(away, city), '')
  assert.deepEqual(litDistricts(away, city), [])
})

test('masons come for the step being built, and a preview builds nothing', () => {
  const game = world([forge(2)])
  assert.equal(count(mapDistricts(game, 0, { raising: { id: city, kind: 'forge', built: 2 } }), 'class="crew"'), 1)
  assert.equal(count(mapDistricts(game, 0), 'class="crew"'), 0)
  const preview = mapDistricts(world(), 0, { dream: { id: city, kind: 'forge' } })
  assert.equal(count(preview, 'dream'), 2)
  assert.equal(count(preview, 'data-step'), 0)
})

test('only a finished district has lights, and they wait for the masons to leave', () => {
  const lights = (built, raising) => litDistricts(world([forge(built)]), city, raising).map((d) => d.lights)
  assert.deepEqual([lights(1), lights(2)], [[''], ['']])
  assert.deepEqual(lights(3), [`art/${maps[0].districtSheet}-lights.webp`])
  assert.deepEqual(lights(3, { id: city, kind: 'forge', built: 3 }), [''])
  assert.deepEqual(lights(1, { id: city, kind: 'forge', built: 1 }), [], 'bare ground hides nothing')
  const undone = litDistricts(world([forge(2)]), city, { id: city, kind: 'forge', built: 3 })
  assert.deepEqual(undone, litDistricts(world([forge(2)]), city), 'an undone step is no longer being built')
})

test('the panel offers what can be built, and says what is missing', () => {
  const say = (game, more) => districtsView(game, project, more)
  assert.match(say(world()), /Break ground · 50/)
  assert.match(say(world([forge(1)])), /Raise the walls · 200/)
  assert.match(say(world([forge(2)])), /Finish the Forge · 300/)
  assert.match(say(world([forge(1)], { gold: 60 })), /disabled[^]*140 more gold needed/)
  assert.doesNotMatch(say(world([forge(3)])), /district-raise/)
  assert.match(say(world([], { history: [] })), /36 to go/)
  assert.match(say(world([], { callings: {} })), /Choose a calling/)
  const both = say(world([forge(3), library(3)], { callings: { [city]: { picked: 'academy' } } }))
  assert.match(both, /The Academy district[^]*Both sites are taken/)
  assert.doesNotMatch(both, /district-raise/)
  const away = say(world([forge(1)]), { placed: false })
  assert.match(away, /on the map/)
  assert.doesNotMatch(away, /district-raise|district-see/)
})

test('a district from a later version is kept, and its site stays taken', () => {
  const game = world([{ calling: 'observatory', built: 2, prices }, forge(3)])
  assert.equal(count(mapDistricts(game, 0), 'class="quarter'), 1)
  assert.deepEqual(spotFor(game, city, 'forge'), maps[0].slots[0].districtSpots[1])
  assert.equal(squareDistricts(game, city).length, 1)
  assert.doesNotThrow(() => districtsView(game, project))
})

test('one city’s news leads to its plan, and several share one notice', () => {
  const name = (id) => id.toUpperCase()
  assert.deepEqual(openNews(world(), [project], name), { text: 'TIDEPOOL can raise its Forge district', project: city })
  assert.deepEqual(openNews(world(), [project, { id: 'moth' }], name), { text: '2 cities can each raise a district' })
})

test('the square shows both districts, and at dusk lights only the finished one', () => {
  const game = world([forge(3), library(2)])
  const districts = squareDistricts(game, city)
  assert.ok(districts[0].x > districts[1].x, 'the first stands to the right of the steps, as on the map')
  const place = site(game, city)
  const model = { place, n: 36, land: plots(place, 36), routes: [], districts }
  const images = Object.fromEntries(['works', maps[0].districtSheet, maps[0].districtSheet + '-lights'].map((name) => [name, { name, width: 1536, height: 1024 }]))
  const draw = (mood, more = {}) => {
    const drawn = []
    const nothing = () => {}
    const ctx = new Proxy({ canvas: {}, drawImage: (image) => drawn.push(image.name), createLinearGradient: () => ({ addColorStop: nothing }), createRadialGradient: () => ({ addColorStop: nothing }), measureText: () => ({ width: 10 }) },
      { get: (g, key) => (key in g ? g[key] : nothing), set: (g, key, value) => ((g[key] = value), true) })
    const env = { n: 36, place, profile: { props: [] }, scenes: [], weather: 'clear', mood, districts, ...more }
    const { hits } = paint(ctx, images, model, 1, voyageFrame(10), null, 1, [], env, { ...createTownLife(), getCrowd: () => [] })
    return { lit: drawn.filter((name) => name?.endsWith('-lights')).length, hits: hits.filter((h) => h.kind === 'district') }
  }
  assert.deepEqual(draw('day').hits.map((h) => h.label), ['The Forge district · Finished', 'The Library district · The walls are up'])
  assert.deepEqual([draw('day').lit, draw('dusk').lit, draw('night').lit], [0, 1, 1])
  assert.equal(draw('night', { upkeepStage: 'misted' }).lit, 0)
  assert.equal(districtsShine({ scenes: [{ kind: 'watch' }] }, 'night'), false)
})
