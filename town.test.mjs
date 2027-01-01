import { craneFrame, pulley } from './public/quay.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { townModel, goods, cityClock } from './public/town.mjs'
import { framing, magnify } from './public/town-camera.mjs'
import {
  construction,
  paint,
  plots,
  pedestrians,
  voyageFrame,
  voyageLength,
  width,
  height,
} from './public/square.mjs'
import { site } from './public/cities.mjs'
import { createTownLife } from './public/town-life.mjs'
import { pins } from './fixtures.mjs'

const game = { history: [], pins }
const place = site(game, 'tidepool')
const projects = new Map(game.pins.flat().map((id) => [id, { id }]))

test('a city paints up to 60 frames per second without changing the time spent at sea', () => {
  for (const hz of [30, 60, 90, 120, 144]) {
    const tick = cityClock()
    let sailing = 0, frames = 0
    for (let i = 0; i <= hz * 10; i++) {
      const dt = tick(Math.round(i * 10000 / hz) / 10)
      if (dt === null) continue
      sailing += dt
      frames++
    }
    assert.equal(frames, 1 + 10 * Math.min(hz, 60), hz + ' Hz')
    assert.ok(Math.abs(sailing - 10) < 1e-8)
    assert.equal(voyageFrame(sailing).state, 'At the quay')
    assert.equal(tick(60000), 0.12, 'a stalled tab cannot jump a whole voyage')
    assert.equal(cityClock()(60000), 0, 'resuming starts with a fresh clock')
  }
})

test('the crane reels in the empty hook and swings from the painted sheave between ships', () => {
  assert.ok(Math.abs(pulley.x - 918) < 1 && Math.abs(pulley.y - 496) < 1)
  const length = ({ x, y }) => Math.hypot(x - pulley.x, y - pulley.y)
  for (const incoming of [true, false]) {
    const idle = craneFrame(voyageFrame(2), incoming)
    assert.ok(length(idle) < 35)
    assert.ok(length(craneFrame(voyageFrame(incoming ? 9 : 14), incoming)) > 200)
    assert.notEqual(idle.x, craneFrame(voyageFrame(3), incoming).x)
    const a = craneFrame(voyageFrame(voyageLength - 0.001), incoming)
    const b = craneFrame(voyageFrame(voyageLength), !incoming)
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 0.02)
  }
})

test('building sites follow unique receipts, not linked tickets, duplicates or other cities', () => {
  const receipts = Array.from({ length: 12 }, (_, i) => ({
    project: 'tidepool',
    task: 'fix-' + i,
    time: i + 100,
    title: 'fix ' + i,
    kind: 'complete',
  }))
  receipts[0].links = ['a', 'b']
  const saved = {
    ...game,
    history: [
      { ...receipts[0], time: 567, title: 'duplicate' },
      ...[...receipts].reverse(),
      { ...receipts[1], project: 'inkwell' },
      { ...receipts[1], kind: 'build', task: 'guild' },
    ],
  }
  const prior = structuredClone(saved)
  const model = townModel(saved, new Map(), projects, 'tidepool')
  assert.equal(model.n, 12)
  assert.deepEqual(model.events, receipts)
  assert.deepEqual(model.current, [12, 'Market town'])
  assert.deepEqual(model.next, [18, 'Jade Quarter'])
  assert.equal(model.land.find((b) => b.at === 12).name, 'Celestial Palace')
  assert.deepEqual(saved, prior)
})

test('construction shows earlier cottages, then replaces them on the same plot', () => {
  assert.deepEqual(plots(place, 0), [])
  assert.deepEqual(construction(place, 0), [])
  assert.deepEqual(
    plots(place, 2).map((b) => b.at),
    [1],
  )
  assert.deepEqual(
    plots(place, 4).map((b) => b.at),
    [3, 4],
  )
  assert.deepEqual(
    plots(place, 6).map((b) => b.at),
    [3, 6],
  )
  assert.deepEqual(
    construction(place, 23).map((b) => b.at),
    [1, 3, 4, 6, 12, 18],
  )
  const all = construction(place, 100)
  assert.equal(all[0].x, all[1].x)
  assert.equal(all[2].x, all[3].x)
  assert.equal(all.at(-1).name, 'Guild towers')
  // The landmark stands half built until the map finishes it too.
  const raised = (n) => plots(place, n).find((b) => b.at === 12).raised
  assert.ok(raised(12) > 0.3 && raised(12) < raised(23) && raised(23) < 0.86)
  assert.equal(raised(24), 1)
  for (const id of game.pins.flat()) {
    const land = plots(site(game, id), 52)
    assert.equal(land.length, 5)
    assert.equal(new Set(land.map((b) => b.x)).size, 5)
    for (const b of land)
      assert.ok(b.x > b.size / 2 && width - b.x > b.size / 2 && b.y > b.size * 0.8)
  }
})

test('ships approach, moor, depart, then another ship arrives from the other direction', () => {
  const frame = voyageFrame
  assert.ok(frame(0).x < 0)
  assert.ok(frame(6).x < frame(8).x)
  assert.equal(frame(8).state, 'At the quay')
  assert.equal(frame(8).x, frame(14).x)
  assert.equal(frame(13).speed, 0)
  assert.equal(frame(18).state, 'Departing')
  assert.ok(frame(22.99).x > width)
  assert.equal(frame(voyageLength).trip, 1)
  assert.ok(frame(voyageLength).x > width)
  assert.equal(frame(voyageLength).direction, -1)
  // The land has a speciality, whoever settles on it.
  assert.equal(goods('inkwell', game), 'Blown glass')
  assert.equal(goods('moth', { ...game, pins: [[null, null, null, null, 'moth', null]] }), 'Blown glass')
  assert.equal(goods('inkwell', { ...game, cities: { inkwell: { ware: 'Tea' } } }), 'Tea')
  assert.equal(goods('nowhere', game), goods('nowhere'))
  assert.equal(typeof goods('constructor'), 'string')
})

test('the square changes with work and time while foot traffic stays on land', () => {
  assert.ok(pedestrians(0, 0, false).length < pedestrians(30, 0, true).length)
  assert.notDeepEqual(
    pedestrians(18, 0, true).map((p) => p.x),
    pedestrians(18, 1, true).map((p) => p.x),
  )
  const actions = new Set()
  for (let t = 0; t < 120; t += 0.31) {
    for (const p of pedestrians(65, t, true)) {
      assert.ok(p.y >= 340 && p.y <= 615 && p.x > 0 && p.x < width)
      actions.add(p.action)
    }
  }
  assert.deepEqual(actions, new Set(['walk', 'carry', 'hammer', 'sell', 'idle']))
})

test('pointer zoom preserves the location under the cursor and clamps the camera to all four edges', () => {
  for (const [w, h] of [
    [390, 680],
    [1440, 835],
    [2560, 820],
    [844, 340],
  ]) {
    const start = framing(w, h)
    const px = w * 0.58,
      py = h * 0.61
    const close = magnify(start, 2, px, py)
    const at = (v) => [v.x + (px - w / 2) / v.sx, v.y + (py - h / 2) / v.sy]
    assert.ok(at(start).every((n, i) => Math.abs(n - at(close)[i]) < 1e-5))
    assert.equal(magnify(close, 5).zoom, 2.8)
    assert.equal(magnify(close, 0.05).zoom, 1)
    for (const edge of [-1000, 3000]) {
      const { x, y, sx, sy } = framing(w, h, 2, edge, edge)
      assert.equal(sx, sy, `uniform aspect scale at ${w}x${h}`)
      assert.ok(x >= w / 2 / sx - 1e-5 && x <= width - w / 2 / sx + 1e-5)
      assert.ok(y >= h / 2 / sy - 1e-5 && y <= height - h / 2 / sy + 1e-5)
    }
  }
})

test('spires row slice preserves row-1 finials and grounds row-0 palaces cleanly', () => {
  const place = site(game, 'tidepool')
  const model = { place, n: 36, land: plots(place, 36), routes: [] }
  const draws = []
  const noop = () => {}
  const ctx = {
    save: noop, restore: noop, translate: noop, scale: noop, rotate: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, bezierCurveTo: noop,
    quadraticCurveTo: noop, arc: noop, ellipse: noop, rect: noop, clip: noop,
    fill: noop, stroke: noop, fillRect: noop, strokeRect: noop, fillText: noop,
    setLineDash: noop, createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    drawImage: (img, sx, sy, sw, sh) => draws.push({ img, sx, sy, sw, sh }),
  }
  const images = { spires: { tag: 'spires' }, errands: { tag: 'errands' } }
  const env = {
    n: 36, place, profile: { props: [] }, errands: [{ kind: 'loose', id: 'e1', title: 'Loose' }],
    standing: { stars: 42 }, mood: 'day', weather: 'clear',
  }
  const life = createTownLife()
  const { hits } = paint(ctx, images, model, 1, voyageFrame(10), null, 1, [], env, life)
  const spireDraw = draws.find((d) => d.img === images.spires)
  assert.equal(spireDraw.sy, 0)
  assert.equal(spireDraw.sh, 494)
  // Row-1 spires start at y=495 so the 15 px tips extending above 512 are never cropped.
  const placeRow1 = site(game, 'birdsong')
  draws.length = 0
  paint(ctx, images, { place: placeRow1, n: 36, land: plots(placeRow1, 36), routes: [] }, 1, voyageFrame(10), null, 1, [], { ...env, place: placeRow1 }, life)
  const row1Draw = draws.find((d) => d.img === images.spires)
  assert.equal(row1Draw.sy, 495)
  assert.equal(row1Draw.sh, 529)
  // Quay errands use the painted errands.webp sheet and Harbor Star hit covers the waving flag.
  assert.ok(draws.some((d) => d.img === images.errands))
  const starHit = hits.find((h) => h.kind === 'harborStar')
  assert.ok(starHit && starHit.y <= 558, 'Harbor Star hit circle covers the waving pennant')
})
