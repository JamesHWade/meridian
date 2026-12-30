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

test('one, two, three and ten active projects reach the same age goals on the same weekdays', () => {
  for (const size of [1, 2, 3, 10]) {
    const { game, win } = realm()
    const reached = []
    for (let d = 0; d < 100; d++) {
      const time = at(d + 2 * Math.floor(d / 5))
      for (let city = 0; city < size; city++) win('city' + city, time)
      // Isolate the time requirement from building costs and the choice of deeds.
      const road = horizon(game)
      if (road.days.met) {
        assert.equal(road.days.need, d + 1)
        reached.push(d + 1)
        G.record(game, 'age', road.next, { time, age: road.age + 1 })
      }
    }
    assert.deepEqual(reached, [20, 40, 60, 80, 100], `${size} projects`)
    assert.equal(G.days(game), size * 100, 'voyages still count each city')
  }
})

test('only days with city work count, even when work arrives late or across dawn', () => {
  const { game, win } = realm()
  win('a', at(0), { origin: 'errand', errand: 'behind' })
  win('b', at(1), { estate: true })
  win('c', at(2), { origin: 'notes' })
  win('athenaeum:desk', at(3))
  G.record(game, 'repeat', 'Again', { project: 'd', time: at(4) })
  assert.equal(horizon(game).days.count, 0)
  win('a', at(6))
  win('b', at(7, -481)) // 3:59 a.m. still belongs to the previous day.
  assert.equal(horizon(game).days.count, 1)
  win('c', at(7, -480))
  win('d', at(5), { origin: 'errand', errand: 'loose' })
  win('a', at(6))
  assert.equal(horizon(game).days.count, 3)
})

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
  assert.equal(nearest(road), '1 / 20 active days')
  assert.equal(advance(game), false)

  // One burst of work is one day of attention.
  for (let k = 0; k < 500; k++)
    win('city' + (k % 50), at(0), { opened: 1, origin: k < 60 ? 'errand' : 'pr' })
  assert.equal(horizon(game).days.count, 1)
  assert.equal(horizon(G.migrate(structuredClone(game))).days.count, 1)
  for (let d = 1; d < 20; d++) win('a', at(d))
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

test('ten times the output buys no extra days and less than six times the gold', () => {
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
    return { gold: game.gold, days: G.days(game), active: G.activeDays(game) }
  }
  const slow = reach(1),
    fast = reach(10)
  assert.equal(fast.days, slow.days)
  assert.equal(fast.active, slow.active)
  assert.equal(fast.active, 100)
  assert.ok(fast.gold < slow.gold * 6, `${fast.gold} vs ${slow.gold}`)
})

test('a legacy save keeps partial progress once and earns only one day at a time afterward', () => {
  const { game, win } = realm()
  for (let d = 0; d < 8; d++) {
    for (let city = 0; city < 10; city++) win('city' + city, at(d))
    if (d === 3) G.record(game, 'age', 'The Golden Age began', { age: 2, time: at(d) })
  }
  const { history, gold } = game
  const restored = G.migrate({ history: structuredClone(history), gold })
  assert.deepEqual(restored.history, history)
  assert.equal(restored.gold, gold)
  assert.equal(G.ageOf(restored), 2)
  // 40 city-days to reach Golden, then 40 of the 80 more needed for Lanterns.
  assert.deepEqual(horizon(restored).days, { count: 30, need: 40, met: false })
  assert.match(P.buildPanel({ game: restored })[1], /Active days \(22 carried over\)/)
  for (let city = 0; city < 50; city++)
    G.record(restored, 'complete', 'Done', { project: 'more' + city, time: at(8) })
  assert.equal(horizon(G.migrate(structuredClone(restored))).days.count, 31)
})

test('legacy work beyond the next goal carries through advancement without losing active days', () => {
  const { game, win } = realm()
  for (let d = 0; d < 12; d++)
    for (let city = 0; city < 10; city++)
      win('city' + city, at(d), { origin: 'errand', errand: 'quiet', opened: 1 })
  const built = Array.from({ length: G.totalWonders }, (_, i) => i)
  const restored = G.migrate({ history: game.history, built })
  assert.ok(advance(restored))
  assert.ok(horizon(restored).days.met, '120 city-days had already covered Lanterns')
  assert.equal(advance(restored), false, 'the wonders still have to rise')
  const single = G.migrate({ history: game.history.filter((e) => e.project === 'city0') })
  assert.equal(horizon(single).days.count, 12, 'one project keeps all its real days')
})

test('an older save rounds partial days up and keeps the midnight boundary it used', () => {
  const history = Array.from({ length: 9 }, (_, n) => ({
    kind: 'complete', project: 'city' + n, time: at(0),
  }))
  const restored = G.migrate({ history })
  assert.equal(horizon(restored).days.count, 5, '9 of 40 city-days rounds up to 5 of 20')
  G.record(restored, 'complete', 'Late news', { project: 'city0', time: at(1, -660) })
  assert.equal(horizon(restored).days.count, 6, '1 a.m. was a new day')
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

// One verdict each day with work, given on day 0, 1, 2 and so on.
const judged = (results, fields = {}) => ({
  since: '2026-01-05',
  days: Object.fromEntries(
    results.map((result, d) => {
      const day = new Date(at(d)).toISOString().slice(0, 10)
      const outcome = result && { outcome: { result, day, gold: result === 'held' ? 30 : 0 } }
      return [day, [{ id: 'github:player/tidepool#' + d, project: 'a', verdict: d % 3 ? 'accept' : 'problem', gold: 5, at: at(d), teammate: false, ...outcome, ...fields }]]
    }),
  ),
})
const deedOf = (game, id = 'judgment') => horizon(game).deeds.find((d) => d.id === id)

test('the judgment deed counts verdicts that held up, and only those', () => {
  const { game } = realm()
  assert.deepEqual([deedOf(game).count, deedOf(game).need, deedOf(game).text], [0, 8, 'Give 8 verdicts that hold up'])
  game.verdicts = judged(['held', 'wrong', 'unproven', undefined, 'held', 'held'])
  assert.equal(deedOf(game).count, 3)
  assert.equal(deedOf(G.migrate(structuredClone(game))).count, 3, 'a reload keeps them')
  game.verdicts = judged(['held'], { teammate: true })
  assert.equal(deedOf(game).count, 1, 'judging a teammate’s change counts too')
  game.verdicts = judged(Array(8).fill('held'))
  assert.ok(deedOf(game).met)
})

test('one verdict a day keeps up with the judgment deed in every age', () => {
  const { game } = realm()
  for (let age = 1; age <= 12; age++) {
    const days = G.DAYS_PER_AGE * age
    // Half hold up, and the last three days are still waiting.
    game.verdicts = judged(Array.from({ length: days }, (_, d) => (d >= days - 3 ? undefined : d % 2 ? 'wrong' : 'held')))
    assert.equal(deedOf(game).need, 8 * age)
    assert.ok(deedOf(game).met, `age ${age}`)
    G.record(game, 'age', 'Next', { age: age + 1 })
  }
})

test('the judgment deed is only ever a choice, and no other deed changes', () => {
  const { game, win } = realm()
  const others = () => horizon(game).deeds.filter((d) => d.id !== 'judgment').map((d) => [d.id, d.count, d.need])
  // No verdicts, no agent and no GitHub.
  game.built = [0, 1, 2, 3, 4, 5, 6, 7, 8]
  for (let d = 0; d < 20; d++) {
    win('a', at(d), { opened: 1 })
    G.record(game, 'turn', 'Turn', { full: true, radiant: true, time: at(d) })
  }
  const before = others()
  assert.deepEqual(before, [
    ['plans', 5, 5], ['errands', 0, 10], ['roads', 4, 4], ['radiant', 3, 3],
    ['returns', 0, 3], ['defend', 0, 2], ['diplomacy', 0, 3], ['breakthroughs', 0, 4],
  ])
  assert.equal(deedOf(game).count, 0)
  assert.ok(horizon(game).ready, 'any three others will do')
  game.verdicts = judged(Array(20).fill('held'))
  assert.deepEqual(others(), before)
  assert.ok(advance(game))
})

test('an older save starts the judgment deed at nothing and keeps the rest', () => {
  const { game, win } = realm()
  for (let d = 0; d < 6; d++) win('a', at(d), { opened: 1 })
  const save = structuredClone(game)
  save.batches = Array.from({ length: 12 }, (_, d) => {
    const day = new Date(at(d)).toISOString().slice(0, 10)
    return { id: 'github:player/tidepool#' + d, project: 'a', host: 'github', repo: 'player/tidepool', day, firstAt: at(d), lastAt: at(d), prs: [{ number: d, title: 'Work', url: '', at: '' }], status: 'judged', verdict: 'accept', judgedAt: at(d), gold: 5 }
  })
  delete save.verdicts
  const old = G.migrate(save)
  assert.equal(deedOf(old).count, 0, 'nobody checked whether those held up')
  assert.equal(deedOf(old, 'roads').count, 4)
  assert.equal(old.gold, game.gold)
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
  assert.match(body, /1 \/ 20/)
  assert.match(body, /Active days/)
  assert.doesNotMatch(body, /carried over/)
  for (const page of [body, P.settingsPanel({ key: 'guide' })[1]])
    assert.match(page, /Finish work in one city or ten and the day counts once toward the next age\./)
  assert.doesNotMatch(body, /data-act="advance"/)
  game.built = [0, 1, 2, 3, 4, 5, 6, 7, 8]
  for (let d = 0; d < 20; d++) {
    if (d) win('a', at(d))
    win('b', at(d), { opened: 1, origin: 'errand', errand: 'quiet' })
    if (d === 18) assert.equal(advance(game), false, '19 days cannot open the Golden Age')
  }
  ;[, body] = P.buildPanel({ game })
  assert.match(body, /data-act="advance"/)
  assert.match(body, /Rank I</)
  assert.ok(advance(game))
  const [title, story] = P.agePanel({ game })
  assert.equal(title, 'The Golden Age begins')
  assert.match(story, /40 completions in 2 cities over 20 active days/)
  assert.match(P.buildPanel({ game })[1], /Raise to II/)
  assert.equal(ageName(6), 'Age of Legends')
  assert.equal(ageName(8), 'Age of Legends III')
})
