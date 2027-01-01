import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { maps } from './public/game.mjs'
import {
  buildings,
  future,
  hasSquare,
  land,
  milestone,
  milestones,
  planned,
  sheetOf,
  shining,
  site,
  stage,
  stageName,
  vista,
} from './public/cities.mjs'
import { cityPortrait, firstSight, homecoming, replaySet } from './public/homecoming.mjs'
import { pins } from './fixtures.mjs'

const districts = JSON.parse(fs.readFileSync('public/districts.json', 'utf8'))
const game = { pins, region: 0, history: [] }
const event = (n, id = 'tidepool') => ({
  project: id,
  kind: 'complete',
  title: 'Finished work',
  task: 'task-' + n,
  time: 1000 * n,
})
const finished = (n, id) => Array.from({ length: n }, (_, k) => event(k + 1, id))
const names = (html) => [...html.matchAll(/data-piece="([^"]+)"/g)].map((m) => m[1])
const standing = (html) => names(html).filter((p) => /^d\d/.test(p))

test('every city starts as open land and every completion changes it', () => {
  for (const [i, id] of pins.flat().entries()) {
    const place = site(game, id)
    assert.equal(place.region, Math.floor(i / 6))
    assert.equal(place.slot, i % 6)
    assert.equal(buildings(place, 0), '')
    assert.deepEqual(standing(buildings(place, 1)), ['d1'])
    assert.doesNotMatch(buildings(place, 8), /data-piece="ship"/)
    assert.match(buildings(place, 9), /data-piece="ship"/)
    for (let n = 1; n <= 80; n++) {
      const now = names(buildings(place, n))
      assert.notDeepEqual(now, names(buildings(place, n - 1)), `${id} looks the same after task ${n}`)
      assert.equal(new Set(now).size, now.length, `${id} draws a piece twice at ${n}`)
      assert.ok(future(place, n)[0] > n)
      assert.ok(milestone(place, n)[0] <= n)
    }
    assert.ok(vista(place, 28).includes(buildings(place, 28)))
    assert.ok(planned(place, 0).html.includes(sheetOf(place)))
  }
})

test('after dark, a city shines from exactly what the map shows', () => {
  const html = (n, festival) => (place) => buildings(place, n, n, 0, { festival })
  const marked = (html, name) => [...html.matchAll(/class="(\w+)[^"]*" data-piece="([^"]+)"/g)].filter((m) => m[1] === name).map((m) => m[2])
  for (const id of pins.flat())
    for (let n = 0; n <= 60; n++)
      for (const festival of [false, true]) {
        const place = site(game, id)
        const day = html(n, festival)(place)
        const { pieces, lamps, lanterns } = shining(place, n, { festival })
        assert.deepEqual(pieces.map(([at]) => 'd' + at).sort(), standing(day).sort(), `${id} at ${n}`)
        assert.deepEqual(marked(lamps.map((l) => l.html).join(''), 'streetlamp'), marked(day, 'streetlamp'))
        assert.deepEqual(marked(lanterns, 'skyLight'), marked(day, 'skyLight'))
      }
})

test('a finished stage replaces the one before it', () => {
  for (const id of pins.flat()) {
    const place = site(game, id)
    assert.ok(standing(buildings(place, 2)).includes('d1'), 'the camp stays beside the first house')
    assert.ok(!standing(buildings(place, 6)).includes('d1'), 'the village has cleared the camp')
    assert.ok(standing(buildings(place, 12)).includes('d3'), 'the village stands around the works')
    assert.ok(!standing(buildings(place, 16)).includes('d3'), 'the town covers the village')
    assert.deepEqual(standing(buildings(place, 24)), standing(buildings(place, 80)))
  }
})

test('milestones follow the paintings', () => {
  const p = site(game, 'tidepool')
  assert.deepEqual(
    milestones(p).map(([at]) => at),
    [1, 3, 6, 9, 12, 18, 24, 36],
  )
  assert.deepEqual(
    [0, 1, 2, 3, 11, 12, 23, 24, 35, 36, 90].map(stageName),
    ['Open land', 'Camp', 'Camp', 'Village', 'Village', 'Town', 'Town', 'City', 'City', 'Festival city', 'Festival city'],
  )
  assert.deepEqual([0, 1, 3, 12, 24, 36].map(stage), [0, 1, 2, 3, 4, 5])
  assert.equal(milestone(p, 0), undefined)
  assert.deepEqual(milestone(p, 1), [1, 'First camp'])
  assert.equal(milestone(p, 24)[1], 'Celestial Palace')
  assert.equal(milestone(site(game, 'inkwell'), 24)[1], 'Lantern Temple')
  assert.equal(milestone(site(game, 'lanternfish'), 9)[1], 'Treasure fleet')
  assert.equal(hasSquare(2), false)
  assert.equal(hasSquare(3), true)
})

test('new pieces rise only once and the festival changes without erasing the city', () => {
  const p = site(game, 'tidepool')
  assert.match(buildings(p, 1, 0), /district rising tents/)
  assert.match(buildings(p, 12, 11), /class="works/)
  assert.match(buildings(p, 12), /--flip:(?:-1|1)/, 'carts align heading with their road direction')
  // Only the new district moves. Its neighbours stay as they are.
  assert.equal((buildings(p, 12, 11).match(/district rising/g) || []).length, 1)
  assert.doesNotMatch(buildings(p, 12), /rising|works/)
  assert.doesNotMatch(buildings(p, 10, 21), /rising/)
  assert.deepEqual(future(p, 35), [36, 'Festival of lights'])
  assert.doesNotMatch(buildings(p, 35), /skyLight/)
  for (const n of [36, 48, 60, 72, 84]) {
    assert.match(buildings(p, n), /skyLight/)
    assert.ok(standing(buildings(p, n)).includes('d24'))
    assert.equal(future(p, n - 1)[1], milestone(p, n)[1])
  }
})

test('a visit starts at the existing save, handles undo, and never writes the game', () => {
  const original = { ...game, history: [event(1), event(2)] }
  const now = { ...game, history: [...original.history, event(3), event(4, 'foxglove')] }
  const copy = structuredClone(now)
  const v = homecoming(original, 'offline')
  assert.equal(v.recent(now).length, 2)
  assert.match(v.map(now), /rising/)
  assert.doesNotMatch(v.map(now), /rising/)
  assert.deepEqual(v.recent(original), [])
  assert.equal(replaySet(now, 'all')[0].events.length, 3)
  assert.equal(replaySet(now, 'report', v.recent(now))[0].events.length, 1)
  assert.deepEqual(now, copy)
})

test('an unplaced project keeps its own count and never adds buildings to another city', () => {
  const now = { ...game, history: [event(1, 'new-project')] }
  const v = homecoming(game, 'offline')
  assert.equal(v.map(now), '')
  assert.equal(v.recent(now)[0].project, 'new-project')
  assert.equal(site(now, 'new-project').pinned, false)
})

test('the portrait of open land says what one task will do', () => {
  const button = (action, body, cls, id) => `<button data-action="${action}" data-id="${id}">${body}</button>`
  const bare = cityPortrait(game, 'moth', button)
  assert.match(bare, /Open land/)
  assert.match(bare, /Finish one task here to pitch the first camp/)
  assert.doesNotMatch(bare, /<button/)
  const camp = cityPortrait({ ...game, history: finished(1, 'moth') }, 'moth', button)
  assert.match(camp, /Village in 2 tasks/)
  assert.match(camp, /data-action="growth"/)
  assert.match(cityPortrait({ ...game, history: finished(2, 'moth') }, 'moth', button), /Village in 1 task</)
})

test('the open land is explained once, and only to a player who has built something', () => {
  const kept = new Map()
  const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
  const history = [...finished(4, 'brook'), ...finished(7, 'tidepool')]
  assert.equal(firstSight({ ...game, history }, store).id, 'tidepool')
  assert.equal(firstSight({ ...game, history }, store), null)
  kept.clear()
  assert.equal(firstSight(game, store), null)
  const locked = {
    getItem() {
      throw new Error('blocked')
    },
  }
  assert.equal(firstSight({ ...game, history }, locked), null)
})

test('the district sheets and the manifest agree', () => {
  // WebP keeps its size in the first header bytes.
  const size = (file) => {
    const b = fs.readFileSync(file)
    if (b.toString('latin1', 12, 16) === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
  }
  for (const [region, { art }] of maps.entries()) {
    const painted = !!districts[art]
    assert.equal(land(region), painted ? art + '-wild' : art)
    assert.ok(fs.existsSync(`public/art/${land(region)}.webp`))
    if (!painted) continue
    assert.equal(districts[art].length, 6)
    assert.deepEqual(size(`public/art/${art}-wild.webp`), [1619, 971])
    for (const [slot, { sheet, pieces, lamps, smoke, roads, banners }] of districts[art].entries()) {
      assert.deepEqual(size(`public/art/${art}-${slot}.webp`), sheet)
      assert.deepEqual(size(`public/art/${art}-${slot}-lights.webp`), sheet, 'its lights are laid out the same way')
      assert.ok(fs.readFileSync(`public/art/${art}-${slot}-lights.webp`)[20] & 16, 'and leave the rest clear')
      const ats = pieces.map(([at]) => at)
      assert.deepEqual(ats, [...ats].sort((a, b) => a - b))
      for (const at of [1, 3, 12, 24]) assert.ok(ats.includes(at), `${art} ${slot} has no patch for ${at}`)
      for (const [, , x, y, w, h, u, v] of pieces) {
        assert.ok(x >= 0 && y >= 0 && x + w <= 1619 && y + h <= 971)
        assert.ok(u >= 0 && v >= 0 && u + w <= sheet[0] && v + h <= sheet[1])
      }
      for (const [x, y] of [...lamps, ...smoke.flat(), ...roads.flat(), ...banners])
        assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100)
      assert.equal(smoke.length, 4)
      assert.equal(banners.length, 4)
    }
  }
})
