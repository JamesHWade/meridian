import assert from 'node:assert/strict'
import test from 'node:test'
import { maps } from './public/game.mjs'
import { site, buildings, milestone, future, vista } from './public/cities.mjs'
import { homecoming, replaySet } from './public/homecoming.mjs'

const pins = maps.map((m) => m.cities)
const game = { pins, region: 0, history: [] }
const event = (n, id = 'parallax') => ({
  project: id,
  kind: 'complete',
  title: 'Finished work',
  task: 'task-' + n,
  time: 1000 * n,
})

test('all plots have a consistent panorama and incremental development', () => {
  for (const [i, id] of pins.flat().entries()) {
    const place = site(game, id)
    assert.equal(place.region, Math.floor(i / 6))
    assert.equal(place.slot, i % 6)
    assert.equal(buildings(place, 0), '')
    assert.match(buildings(place, 1), /cottage/)
    assert.match(buildings(place, 6), /east/)
    assert.doesNotMatch(buildings(place, 8), /data-piece="ship"/)
    assert.match(buildings(place, 9), /data-piece="ship"/)
    assert.match(buildings(place, 12), /spires/)
    for (let n = 1; n <= 80; n++) {
      assert.notEqual(buildings(place, n), buildings(place, n - 1))
      assert.ok(future(place, n)[0] > n)
      assert.ok(milestone(place, n)[0] <= n)
    }
    assert.ok(vista(place, 28).includes(buildings(place, 28)))
  }
})

test('new pieces rise only once and the festival changes without erasing the city', () => {
  const p = site(game, 'parallax')
  assert.equal((buildings(p, 21, 10).match(/rising/g) || []).length, 2)
  assert.doesNotMatch(buildings(p, 10, 21), /rising/)
  assert.equal(milestone(p, 12)[1], 'Celestial Palace')
  assert.equal(milestone(site(game, 'crucible'), 12)[1], 'Lantern Temple')
  assert.equal(milestone(site(game, 'dowbench'), 9)[1], 'Treasure fleet')
  assert.deepEqual(future(p, 35), [36, 'Festival of lights'])
  assert.doesNotMatch(buildings(p, 35), /skyLight/)
  for (const n of [36, 48, 60, 72, 84]) {
    assert.match(buildings(p, n), /skyLight/)
    assert.match(buildings(p, n), /tower/)
    assert.equal(future(p, n - 1)[1], milestone(p, n)[1])
  }
})

test('a visit starts at the existing save, handles undo, and never writes the game', () => {
  const original = { ...game, history: [event(1), event(2)] }
  const now = { ...game, history: [...original.history, event(3), event(4, 'deputy')] }
  const copy = structuredClone(now)
  const v = homecoming(original, 'offline')
  assert.equal(v.recent(now).length, 2)
  assert.match(v.map(now), /rising/)
  assert.doesNotMatch(v.map(now), /rising/)
  assert.deepEqual(v.recent(original), [])
  assert.equal(replaySet(now, 'all')[0].events.length, 3)
  assert.equal(replaySet(now, 'visit', v.recent(now))[0].events.length, 1)
  assert.deepEqual(now, copy)
})

test('an unplaced project keeps its own count and never adds buildings to another city', () => {
  const now = { ...game, history: [event(1, 'new-project')] }
  const v = homecoming(game, 'offline')
  assert.equal(v.map(now), '')
  assert.equal(v.recent(now)[0].project, 'new-project')
  assert.equal(site(now, 'new-project').pinned, false)
})
