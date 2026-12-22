import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import * as P from './public/panels.mjs'
import { advance, ageName, deeds, horizon, nearest } from './public/ages.mjs'
import { DAY } from './public/errands.mjs'

const START = Date.parse('2026-01-05T12:00:00')
const at = (day, minute = 0) => START + day * DAY + minute * 60000

function realm() {
  const projects = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id }))
  const game = G.initial({ projects, tasks: [] })
  let n = 0
  const win = (project, time, fields = {}) => {
    G.record(game, 'complete', 'Done', { task: 'w' + n++, project, time, gold: 0, ...fields })
  }
  return { game, win }
}
const lit = (ids) => new Map(ids.map((id) => [id, { stage: 'lit' }]))

test('a city counts once a day, however much is finished there', () => {
  const { game, win } = realm()
  for (let k = 0; k < 40; k++) win('a', at(0, k))
  assert.equal(G.days(game), 1)
  win('b', at(0))
  win('a', at(1))
  assert.equal(G.days(game), 3)
  // Pulling other people's commits is not a visit, and focus finishes nothing.
  win('c', at(1), { origin: 'errand', errand: 'behind' })
  G.record(game, 'focus', 'Focus', { project: 'd', time: at(1) })
  assert.equal(G.days(game), 3)
  win('c', at(1), { origin: 'errand', errand: 'loose' })
  assert.equal(G.days(game), 4)
})

test('a city pays less for its fourth and seventh task of the day, and recovers overnight', () => {
  const { game, win } = realm()
  const pay = (project, time) => G.reward(game, { id: 'next', project }, time)
  win('d', at(0))
  const seen = []
  for (let k = 0; k < 8; k++) {
    seen.push(pay('a', at(0)))
    win('a', at(0, k))
  }
  assert.deepEqual(seen, [10, 10, 10, 5, 5, 5, 2, 2])
  assert.equal(pay('b', at(0)), 10, 'each city has its own day')
  assert.equal(pay('a', at(1)), 10)
  // Errands carry their own bounty and leave the wage alone.
  for (let k = 0; k < 5; k++) win('b', at(0, k), { origin: 'errand', errand: 'loose' })
  assert.equal(pay('b', at(0)), 10)
  // A plan bonus and an agreed bounty never shrink.
  game.plan = ['next']
  assert.equal(pay('a', at(0)), 7)
  assert.equal(G.reward(game, { id: 'e', project: 'a', bounty: 40 }, at(0)), 40)
})

test('caravans travel once a day, however many turns you end', () => {
  const { game, win } = realm()
  const lights = lit(['a', 'b'])
  game.pins = [['a', 'b'], [], []]
  const now = Date.now()
  win('a', now)
  assert.ok(G.tribute(game, lights, now).gold > 0)
  G.endTurn(game, new Map(), '', lights)
  win('b', now)
  const again = G.tribute(game, lights, now)
  assert.deepEqual([again.worked, again.came, again.gold], [true, true, 0])
  assert.ok(G.tribute(game, lights, now + DAY).gold > 0)
})

test('all nine wonders are only the first part of the way', () => {
  const { game, win } = realm()
  game.gold = 1e6
  const prices = []
  const raise = (k, day) => {
    assert.ok(G.build(game, k))
    for (let n = 0; n < G.COURSES; n++) win('a', at(day))
    assert.equal(G.settle(game).length, 1)
  }
  for (let k = 0; k < G.totalWonders; k++) {
    prices.push(G.price(game, k))
    raise(k, 0)
  }
  // Nothing about the first nine changed.
  assert.deepEqual(prices, [40, 85, 150, 100, 165, 265, 160, 250, 375])
  assert.equal(G.build(game, 0), false, 'wonders wait for the next age')
  let road = horizon(game)
  assert.ok(road.wonders.met)
  assert.equal(road.ready, false)
  // The work that raised them was all done in one day.
  assert.equal(nearest(road), '1 / 40 city-days')
  assert.equal(advance(game), false)

  // One burst of work is one day of attention.
  for (let k = 0; k < 500; k++) win('a', at(0), { opened: 1, origin: k < 60 ? 'errand' : 'pr' })
  assert.equal(horizon(game).days.count, 1)
  for (let d = 1; d < 40; d++) win('a', at(d))
  assert.equal(nearest(horizon(game)), '2 / 3 deeds')
  for (let d = 0; d < 5; d++) G.record(game, 'turn', 'Turn', { full: true, time: at(d) })
  road = horizon(game)
  assert.ok(road.ready)
  assert.ok(advance(game))
  assert.equal(G.ageOf(game), 2)
  assert.equal(advance(game), false, 'one age at a time')

  // The new age lets every wonder rise once, at a price that keeps climbing.
  const next = G.price(game, 0)
  assert.ok(next > prices[0] * 5)
  raise(0, 40)
  assert.equal(G.rank(game, 0), 2)
  assert.equal(G.build(game, 0), false)
  assert.ok(G.price(game, 3) > next)
  assert.match(game.history[0].title, /Observatory .* Rank II$/)
  // Its bonus counts again. Three regions of Observatory now stand at 1 + 1 + 2.
  assert.equal(G.payout({ ...game, turn: 99 }, { id: 'x', project: 'z' }).at(-1)[1], 20)
})

test('each age asks for more time, and ten times the output buys little of it', () => {
  // One player closes 40 tasks a day in four cities. Another closes four.
  const reach = (perCity) => {
    const { game, win } = realm()
    for (let d = 0; d < 100; d++) {
      for (const id of ['a', 'b', 'c', 'd'])
        for (let k = 0; k < perCity; k++) {
          game.gold += G.reward(game, { id: `${d}${id}${k}`, project: id }, at(d, k))
          win(id, at(d, k))
        }
    }
    return { gold: game.gold, days: G.days(game) }
  }
  const slow = reach(1),
    fast = reach(10)
  assert.equal(fast.days, slow.days)
  assert.ok(fast.gold < slow.gold * 6, `${fast.gold} vs ${slow.gold}`)
  const need = [1, 2, 3, 4].map((age) => {
    const history = Array.from({ length: age - 1 }, () => ({ kind: 'age' }))
    return horizon({ history, built: [] }).days.need
  })
  assert.deepEqual(need, [40, 120, 240, 400])
})

test('deeds read the chronicle, so older saves arrive with credit', () => {
  const count = (id, history) => deeds.find((d) => d.id === id).count({ history })
  const turn = (title, day, fields = {}) => ({ kind: 'turn', title, time: at(day), ...fields })
  assert.equal(count('plans', [turn('Winter, Year 1 · 3 of 3 planned tasks finished', 0)]), 1)
  assert.equal(count('plans', [turn('Winter, Year 1 · 2 of 3 planned tasks finished', 0)]), 0)
  // Ending ten turns in an evening is still one evening.
  assert.equal(count('plans', Array.from({ length: 10 }, () => turn('', 0, { full: true }))), 1)
  assert.equal(count('radiant', [turn('', 0, { radiant: true }), turn('', 1, { radiant: true })]), 2)
})

test('saves without ages open unchanged, and damaged ranks are dropped', () => {
  const save = { turn: 9, gold: 70, built: [0, 4], history: [], raised: { 0: 2, 7: 3, 4: 'x' } }
  const game = G.migrate(save)
  assert.deepEqual(game.raised, { 0: 2 })
  assert.deepEqual([G.rank(game, 0), G.rank(game, 4), G.rank(game, 7)], [3, 1, 0])
  assert.equal(G.ageOf(G.migrate({ turn: 3, history: [] })), 1)
})

test('the panels show the road ahead, the ceremony and an endless line of names', () => {
  const { game, win } = realm()
  win('a', at(0))
  let [, body, , kicker] = P.buildPanel({ game })
  assert.match(kicker, /Age of Founding/)
  assert.match(body, /The road to the Golden Age/)
  assert.match(body, /1 \/ 40/)
  assert.doesNotMatch(body, /data-act="advance"/)
  game.built = [0, 1, 2, 3, 4, 5, 6, 7, 8]
  for (let d = 1; d < 40; d++) win('a', at(d), { opened: 1, origin: 'errand', errand: 'quiet' })
  ;[, body] = P.buildPanel({ game })
  assert.match(body, /data-act="advance"/)
  assert.match(body, /Rank I</)
  assert.ok(advance(game))
  const [title, story] = P.agePanel({ game })
  assert.equal(title, 'The Golden Age begins')
  assert.match(story, /40 completions in 1 city over 40 city-days/)
  assert.match(P.buildPanel({ game })[1], /Raise to II/)
  assert.equal(ageName(6), 'Age of Legends')
  assert.equal(ageName(8), 'Age of Legends III')
})
