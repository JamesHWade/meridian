import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { plots } from './public/square.mjs'
import { drawSkyline, foot, skyline, terrace } from './public/town-sites.mjs'
import { site } from './public/cities.mjs'
import { PLAZA_SPOTS } from './public/delight.mjs'
import { landmarks } from './public/wonders.mjs'
import { pins } from './fixtures.mjs'

test('the full skyline fits the lawn, with the side wards and props on the paving', () => {
  for (const id of pins.flat()) {
    const place = site({ pins }, id)
    const { lawn, pad, ridges } = terrace(place)
    const land = plots(place, 36)
    const [left, right, center, west, east] = land
    assert.equal(center.y, lawn)
    assert.ok(left.y < lawn && right.y < lawn)
    assert.ok(west.y === pad && east.y === pad && pad < 390)
    assert.ok(foot(west.sheet, west.tile) < 0.94)
    for (const [x, y] of ridges) {
      assert.ok(y > 70 && y < 160)
      assert.ok(Math.abs(x - center.x) > center.size / 2 + 10)
    }
  }
  assert.ok(foot('cargo', 2) < foot('cargo', 0), 'the short crate has more transparent padding')
  for (const spot of PLAZA_SPOTS) assert.ok(spot.y <= 604)
})

test('all regional sites keep their position as neighbors arrive, independently of wonder type', () => {
  const game = G.initial({ projects: [] })
  for (const [region, map] of G.maps.entries()) {
    const place = site({ pins }, pins[region][0])
    let last = -1
    for (const ground of [...map.grounds].sort((a, b) => a.at[0] - b.at[0])) {
      const index = region * 3
      game.built = [index]
      game.history = [{ kind: 'ground', wonder: index, rank: 1, ground: ground.id }]
      const [first] = skyline(game, place)
      assert.equal(first.sheet, map.wonderSheet)
      assert.ok(first.label.includes(ground.name))
      assert.ok(first.x > last)
      last = first.x
      game.built.push(index + 1, index + 2)
      const all = skyline(game, place)
      assert.equal(new Set(all.map((s) => s.x)).size, 3)
      assert.deepEqual(all.find((s) => s.index === index), first)
    }
  }
})

test('a distant worksite follows the same unveiling as the map, without spending a step', () => {
  const game = G.initial({ projects: [] })
  const place = site({ pins }, pins[0][0])
  game.gold = 100
  assert.ok(G.build(game, 0, 'crossroads'))
  for (let i = 0; i < 3; i++) G.record(game, 'complete', 'Done', { task: 'task' + i })
  G.settle(game)
  let anchor
  for (let step = 0; step <= 3; step++) {
    game.shown = { 0: step }
    const before = structuredClone(game)
    const [s] = skyline(game, place)
    assert.equal(s.sheet, step === 3 ? 'wonders' : 'works')
    assert.equal(s.row, step % 3)
    assert.ok(landmarks(game, 0).includes(s.label.split(' · ')[0]))
    const images = { [s.sheet]: { width: 1536 } }
    const hits = []
    const noop = () => {}
    const ctx = { save: noop, restore: noop, translate: noop, scale: noop, fillRect: noop,
      createRadialGradient: () => ({ addColorStop: noop }),
      drawImage: (image, x, y) => assert.equal(y, s.row * 512) }
    drawSkyline(ctx, images, [s], hits, false)
    assert.equal(hits[0].label, s.label)
    anchor ??= [s.x, s.y]
    assert.deepEqual([s.x, s.y], anchor)
    assert.deepEqual(game, before)
  }
})
