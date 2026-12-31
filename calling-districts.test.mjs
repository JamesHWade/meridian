import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { ageOf } from './public/game.mjs'
import { CALLINGS, pickCalling } from './public/calling.mjs'
import {
  districtsOf,
  finishedOn,
  markTold,
  newlyOpen,
  pricesToday,
  prospects,
  raiseDistrict,
} from './public/calling-districts.mjs'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.now()
const project = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1), repo: 'harbor/' + id })
const inv = { projects: [project('tidepool'), project('moth')], tasks: [] }
const [tidepool, moth] = inv.projects
const dayOf = (time) => new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0, 10)

// A city with `done` completions, and what each of the last days earned.
function world({ done = 36, calling = 'forge', days = [100, 300, 200], gold = 10000 } = {}) {
  const game = G.initial(inv)
  Object.assign(game, { gold, pins: [['tidepool', 'moth', null, null, null, null], Array(6).fill(null), Array(6).fill(null)] })
  const event = (n, time, pay) => ({ kind: 'complete', project: 'tidepool', task: `t-${n}`, title: `Task ${n}`, time, day: dayOf(time), turn: 1, gold: pay })
  game.history = Array.from({ length: done }, (_, n) =>
    n < days.length ? event(n, NOW - (n + 1) * DAY, days[n]) : event(n, NOW - 60 * DAY, 0))
  if (calling) pickCalling(game, 'tidepool', calling)
  return game
}
const reload = (game) => G.migrate(JSON.parse(JSON.stringify(game)), inv)
const earn = (game, gold, ago = 1) =>
  game.history.unshift({ kind: 'complete', project: 'moth', task: 'm-' + game.history.length, title: 'More', time: NOW - ago * DAY, day: dayOf(NOW - ago * DAY), turn: 1, gold })
const state = (game, p = tidepool, more) => prospects(game, p, more).next.state

test('a district costs one, two and three usual days, and each payment builds a step', () => {
  const game = world()
  assert.deepEqual(pricesToday(game), [200, 400, 600])
  for (const [built, gold] of [[1, 9800], [2, 9400], [3, 8800]]) {
    assert.equal(raiseDistrict(game, tidepool, 'forge').built, built)
    assert.equal(game.gold, gold)
    assert.deepEqual(districtsOf(reload(game), 'tidepool'), [{ calling: 'forge', built, prices: [200, 400, 600] }])
  }
  assert.equal(raiseDistrict(game, tidepool, 'forge'), null, 'a finished one can’t be paid for again')
  assert.equal(game.gold, 8800)
  assert.deepEqual(game.history.slice(0, 3).map((e) => [e.kind, e.district, e.step, e.gold]), [
    ['district', 'forge', 3, -600], ['district', 'forge', 2, -400], ['district', 'forge', 1, -200],
  ])
  assert.equal(finishedOn(game, 'tidepool', 'forge'), G.slotFor(game).day)
})

test('earning more after breaking ground doesn’t raise the price', () => {
  const game = world()
  raiseDistrict(game, tidepool, 'forge')
  for (let n = 0; n < 7; n++) earn(game, 5000, n + 1)
  assert.ok(pricesToday(game)[1] > 400)
  assert.equal(prospects(game, tidepool).begun[0].price, 400)
  const before = game.gold
  raiseDistrict(reload(game), tidepool, 'forge')
  raiseDistrict(game, tidepool, 'forge')
  assert.equal(before - game.gold, 400)
})

test('today’s gold doesn’t change today’s prices, and a quiet player still pays something', () => {
  const game = world()
  earn(game, 9000, 0)
  assert.deepEqual(pricesToday(game), [200, 400, 600])
  assert.deepEqual(pricesToday(world({ days: [] })), [50, 100, 150])
})

test('a city needs 36 completions, a calling, a place on the map and the gold', () => {
  assert.equal(state(world({ done: 35 })), 'early')
  assert.equal(prospects(world({ done: 35 }), tidepool).next.left, 1)
  assert.equal(state(world({ calling: '' })), 'choose')
  assert.equal(state(world(), tidepool, { placed: false }), 'unplaced')
  assert.equal(state(world()), 'open')
  const poor = world({ gold: 199 })
  assert.equal(prospects(poor, tidepool).next.short, 1)
  for (const [game, more] of [[world({ done: 35 })], [world({ calling: '' })], [world(), { placed: false }], [poor]]) {
    const { gold } = game
    assert.equal(raiseDistrict(game, tidepool, 'forge', more), null)
    assert.equal(game.gold, gold)
    assert.equal(game.districts, undefined)
  }
  assert.equal(raiseDistrict(world(), tidepool, 'library'), null, 'only its own calling’s district')
  assert.equal(raiseDistrict(world(), tidepool, 'harbor'), null, 'and only one there is')
})

test('when the calling changes, the old district can be finished and the new one built beside it', () => {
  const game = world()
  raiseDistrict(game, tidepool, 'forge')
  pickCalling(game, 'tidepool', 'library')
  assert.equal(state(game), 'open')
  assert.equal(raiseDistrict(game, tidepool, 'library').built, 1)
  for (const kind of ['forge', 'forge', 'library', 'library']) assert.ok(raiseDistrict(game, tidepool, kind))
  assert.deepEqual(districtsOf(reload(game), 'tidepool').map((d) => [d.calling, d.built]), [['forge', 3], ['library', 3]])
  pickCalling(game, 'tidepool', 'academy')
  assert.equal(state(game), 'full')
  assert.equal(raiseDistrict(game, tidepool, 'academy'), null)
  pickCalling(game, 'tidepool', 'forge')
  assert.equal(state(game), 'begun', 'going back to an old calling offers no second copy')
})

test('one that is under way can be finished even if the city drops below 36', () => {
  const game = world()
  raiseDistrict(game, tidepool, 'forge')
  game.history = game.history.filter((e) => e.task !== 't-0')
  assert.equal(raiseDistrict(game, tidepool, 'forge').built, 2)
})

test('districts change no level, wonder, age, tribute or pay', () => {
  const task = { id: 'gh:harbor/tidepool#1', project: 'tidepool', title: 'More', status: 'todo', unlocks: [], waiting: [] }
  const about = (game) => ({
    level: G.level(game, 'tidepool'), age: ageOf(game), built: game.built, wonders: [0, 1, 2].map((n) => G.price(game, n)),
    renown: G.earned(game).length, pay: G.reward(game, task), prices: pricesToday(game),
  })
  const game = world()
  const before = about(game)
  for (let n = 0; n < 3; n++) raiseDistrict(game, tidepool, 'forge')
  assert.deepEqual(about(game), before)
})

test('a save from before districts loads as it was, and a damaged one keeps what was paid for', () => {
  const old = reload(world())
  assert.ok(!('districts' in old) && !('districtsTold' in old))
  assert.equal(state(old), 'open')
  const tidy = (districts) => reload({ ...world(), districts }).districts
  for (const junk of [null, [], 'x', { tidepool: {} }, { tidepool: [null, { calling: 'forge' }, { calling: 'forge', built: 0 }] }]) assert.equal(tidy(junk), undefined)
  assert.deepEqual(tidy({ tidepool: [{ calling: 'forge', built: 9, prices: [1, 2, 3] }, { calling: 'forge', built: 1 }] }), {
    tidepool: [{ calling: 'forge', built: 3, prices: [1, 2, 3] }],
  })
  assert.deepEqual(tidy({ tidepool: [{ calling: 'a later calling', built: 2, prices: [5, 5, 5] }] }).tidepool[0].built, 2)
  // Without its prices, the steps that are left cost what they would today.
  const game = reload({ ...world(), districts: { tidepool: [{ calling: 'forge', built: 1, prices: [200] }] } })
  assert.equal(prospects(game, tidepool).begun[0].price, 400)
  assert.equal(raiseDistrict(game, tidepool, 'forge').built, 2)
  assert.deepEqual(districtsOf(game, 'tidepool')[0].prices, [200, 400, 600])
})

test('a city is announced once, when it can first break ground', () => {
  const game = world({ done: 35 })
  assert.deepEqual(newlyOpen(game, inv.projects), [])
  game.history.push({ ...game.history[0], task: 'one-more', gold: 0 })
  assert.deepEqual(newlyOpen(game, inv.projects), [tidepool])
  markTold(game, [tidepool])
  assert.deepEqual(newlyOpen(reload(game), inv.projects), [])
  const begun = world()
  raiseDistrict(begun, tidepool, 'forge')
  pickCalling(begun, 'tidepool', 'library')
  assert.deepEqual(newlyOpen(begun, inv.projects), [], 'a player who has built one needs no telling')
})

test('every calling has a district', () => {
  for (const { id } of CALLINGS) assert.equal(raiseDistrict(world({ calling: id }), tidepool, id).built, 1)
  assert.equal(raiseDistrict(world(), moth, 'forge'), null)
})
