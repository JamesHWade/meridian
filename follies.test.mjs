import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import {
  FOLLIES, footingOf, giveUp, isOpen, layFooting, markTold, moveFolly, news, openSpots, prospect, putAway, raiseFolly, spots, standingIn,
} from './public/follies.mjs'
import { usualPay } from './public/breakthrough-rules.mjs'
import { news as report } from './public/morning.mjs'
import { replay } from './replay.mjs'
import { maps } from './public/world.mjs'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.now()
const inv = { projects: [{ id: 'tidepool', name: 'Tidepool', repo: 'harbor/tidepool' }], tasks: [] }
const dayOf = (time) => new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const win = (n, ago, gold) => ({ kind: 'complete', project: 'tidepool', task: 't-' + n, title: 'Task ' + n, time: NOW - ago * DAY, day: dayOf(NOW - ago * DAY), turn: 1, gold })
// A realm with one wonder, whose usual day earns 200 gold.
function realm({ gold = 10000, built = [0], days = [100, 300, 200] } = {}) {
  const game = Object.assign(G.initial(inv), { gold, built })
  game.history = days.map((pay, n) => win(n, n + 1, pay))
  return game
}
const reload = (game) => G.migrate(JSON.parse(JSON.stringify(game)), inv)
const states = (game) => FOLLIES.map((f) => prospect(game, f.id).state)

test('each folly costs its usual days, and rises for good once it is paid for', () => {
  const game = realm()
  assert.deepEqual(FOLLIES.map((f) => prospect(game, f.id).price), [400, 600, 1000, 1600, 2400])
  assert.equal(raiseFolly(game, 'tree', 'fallsstrait'), 1000)
  assert.equal(game.gold, 9000)
  const again = reload(game)
  assert.deepEqual(again.follies, { tree: { spot: 'fallsstrait', day: G.slotFor(game).day } })
  assert.equal(raiseFolly(again, 'tree', 'archbay'), null, 'there is one of each')
  assert.equal(again.gold, 9000)
  const [entry] = again.history
  assert.deepEqual([entry.kind, entry.folly, entry.deed, entry.gold], ['folly', 'tree', 'raised', -1000])
})

test('follies wait for the first wonder', () => {
  const game = realm({ built: [] })
  assert.equal(isOpen(game), false)
  assert.equal(raiseFolly(game, 'tree', 'fallsstrait'), null)
  assert.equal(layFooting({ ...game, gold: 300 }, 'tree', 'fallsstrait'), null)
  assert.equal(news(game), null)
  assert.equal(game.gold, 10000)
})

test('a footing costs one usual day of the price, and sets it', () => {
  const game = realm({ gold: 300 })
  assert.deepEqual(states(game), Array(5).fill('footing'))
  assert.equal(raiseFolly(game, 'wheel', 'archbay'), null, 'it can’t rise before it is paid for')
  assert.equal(layFooting(game, 'wheel', 'archbay'), 200)
  assert.equal(game.gold, 100)
  for (let n = 0; n < 7; n++) game.history.unshift(win('more' + n, n + 1, 5000))
  assert.equal(prospect(game, 'gate').price, 8 * 5000)
  const { state, price, left, short } = footingOf(reload(game))
  assert.deepEqual([state, price, left, short], ['laid', 2400, 2200, 2100])
  assert.equal(raiseFolly(game, 'wheel', 'archbay'), null)
  game.gold = 2250
  assert.equal(raiseFolly(game, 'wheel', 'archbay'), 2200)
  assert.equal(game.gold, 50)
  assert.equal(game.footing, undefined)
  assert.equal(prospect(game, 'wheel').state, 'standing')
})

test('only one footing can be laid, and nobody can lay one without the gold', () => {
  const game = realm({ gold: 450 })
  layFooting(game, 'wheel', 'archbay')
  assert.equal(layFooting(game, 'gate', 'whalecove'), null)
  assert.deepEqual(states(game), ['waiting', 'waiting', 'waiting', 'waiting', 'laid'])
  game.gold = 700
  assert.equal(raiseFolly(game, 'fountain', 'whalecove'), 600, 'a folly the player can pay for needs no footing')
  const poor = realm({ gold: 150 })
  assert.equal(prospect(poor, 'sundial').footShort, 50)
  assert.equal(layFooting(poor, 'sundial', 'archbay'), null)
  assert.equal(poor.gold, 150)
})

test('giving a footing up returns its gold once, and never as earnings', () => {
  const game = realm({ gold: 300 })
  const before = [usualPay(game), prospect(game, 'wheel').price]
  layFooting(game, 'wheel', 'archbay')
  assert.equal(giveUp(game), 200)
  assert.equal(giveUp(game), null)
  assert.equal(game.gold, 300)
  assert.equal(game.footing, undefined)
  assert.ok(game.history.every((e) => e.kind !== 'folly' || !(e.gold > 0)))
  assert.equal(game.history[0].returned, 200)
  // Tomorrow, when today counts.
  for (const e of game.history.filter((e) => e.kind === 'folly')) e.day = dayOf(NOW - DAY)
  assert.deepEqual([usualPay(game), prospect(game, 'wheel').price], before)
  const told = report(game, { read: '', mark: 0 }, { day: dayOf(NOW) })
  assert.equal(told.total, 600)
  const paid = (g) => replay(g).days.map((d) => d.paid)
  assert.deepEqual(paid(game), paid({ ...game, history: game.history.filter((e) => e.kind !== 'folly') }))
})

test('moving and putting away are free, and no two follies share a spot', () => {
  const game = realm()
  raiseFolly(game, 'sundial', 'whalecove')
  raiseFolly(game, 'gate', 'archbay')
  const { gold } = game
  assert.equal(moveFolly(game, 'gate', 'whalecove'), false)
  assert.equal(raiseFolly(game, 'tree', 'archbay'), null)
  assert.equal(moveFolly(game, 'gate', 'veilpool'), true)
  assert.deepEqual([0, 1, 2].map((r) => standingIn(game, r).map((p) => p.id)), [['sundial'], ['gate'], []])
  assert.equal(putAway(game, 'gate'), true)
  assert.equal(putAway(game, 'gate'), false)
  assert.equal(prospect(game, 'gate').state, 'away')
  assert.ok(openSpots(game).some((s) => s.id === 'veilpool'))
  const back = reload(game)
  assert.equal(back.follies.gate.day, G.slotFor(game).day, 'it keeps the day it was raised')
  assert.equal(moveFolly(back, 'gate', 'stackwater'), true)
  assert.equal(back.gold, gold)
  assert.equal(moveFolly(back, 'wheel', 'archbay'), false, 'nothing stands there that was never paid for')
  // A footing moves the same way, and holds its spot.
  back.gold = 250
  layFooting(back, 'wheel', 'archbay')
  assert.equal(moveFolly(back, 'sundial', 'archbay'), false)
  assert.equal(moveFolly(back, 'wheel', 'middlewater'), true)
  assert.deepEqual([back.footing.spot, back.gold], ['middlewater', 50])
})

test('every region can hold a folly whatever stands there, and no spot has two names', () => {
  assert.equal(new Set(spots.map((s) => s.id)).size, spots.length)
  assert.ok(spots.length > FOLLIES.length)
  for (const map of maps) assert.equal(map.follySpots.length, 3)
  const game = realm({ gold: 1e6 })
  FOLLIES.forEach((f, n) => raiseFolly(game, f.id, spots[n].id))
  for (const f of FOLLIES) assert.equal(openSpots(game, f.id).length, spots.length - FOLLIES.length + 1)
})

test('the player hears once that there are follies, and once that there is enough', () => {
  const game = realm({ gold: 300 })
  assert.deepEqual(news(game), { kind: 'open' })
  markTold(game, news(game))
  assert.equal(news(reload(game)), null)
  layFooting(game, 'sundial', 'archbay')
  assert.equal(news(game), null)
  game.gold = 200
  assert.deepEqual(news(game), { kind: 'enough', id: 'sundial' })
  markTold(game, news(game))
  const back = reload(game)
  assert.equal(news(back), null)
  back.gold = 0
  back.gold = 900
  assert.equal(news(back), null)
})

test('a save from before follies, or a damaged one, keeps what was paid for', () => {
  const old = realm()
  const fresh = reload(old)
  assert.deepEqual([fresh.follies, fresh.footing, fresh.gold], [undefined, undefined, 10000])
  const odd = realm({ gold: 100 })
  odd.follies = {
    gate: { spot: 'archbay', day: 'soon' }, tree: { spot: 'archbay', day: '2026-12-01' }, sundial: {}, wheel: null,
    pagoda: { spot: 'moonbase', day: '2031-01-01' },
  }
  const { follies } = reload(odd)
  assert.deepEqual(follies, {
    gate: { spot: 'archbay', day: '' }, tree: { spot: '', day: '2026-12-01' }, sundial: { spot: '', day: '' },
    pagoda: { spot: 'moonbase', day: '2031-01-01' },
  })
  // A folly from a later version is kept, but this one can't show it.
  assert.deepEqual(standingIn({ ...odd, follies }, 0).map((p) => p.id), ['gate'])
  // A footing takes what it lost from the Chronicle and from today's prices.
  const game = realm({ gold: 300 })
  layFooting(game, 'wheel', 'archbay')
  game.footing = { folly: 'wheel', spot: 'archbay' }
  const back = reload(game)
  assert.equal(back.footing.paid, 200)
  assert.equal(footingOf(back).left, 2200)
  assert.equal(reload({ ...realm(), footing: { spot: 'archbay', paid: 200 } }).footing, undefined)
})

test('a folly pays nothing and changes no level, age or wonder', () => {
  const plain = realm({ gold: 1e5 })
  const grand = structuredClone(plain)
  for (const [n, f] of FOLLIES.entries()) raiseFolly(grand, f.id, spots[n].id)
  const worth = (g) => [G.level(g, 'tidepool'), G.ageOf(g), G.standing(g, 0).size, G.price(g, 1), G.tribute(g).gold, usualPay(g), G.activeDays(g)]
  assert.deepEqual(worth(grand), worth(plain))
})
