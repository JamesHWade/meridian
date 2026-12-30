import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { applyActivity } from './public/arrivals.mjs'
import { deeds } from './public/ages.mjs'
import { dayAfter, dayBefore, dayEnd } from './public/calendar.mjs'
import { decree, proclaim } from './public/decrees.mjs'
import { rules } from './public/rules.mjs'
import { lights, noteStanding, postures, standingOn } from './public/upkeep.mjs'

const HOUR = 60 * 60 * 1000
const at = (date, hour = 12, minute = 0, month = 3) => +new Date(2026, month - 1, date, hour, minute)
const go = (...when) => mock.timers.setTime(at(...when))
// Mid-March has a clock change in the United States and none in most places.
mock.timers.enable({ apis: ['Date'], now: at(9) })

const repo = (id) => 'player/' + id
function realm(cities = ['tidepool', 'moth']) {
  const projects = cities.map((id) => ({ id, name: id, repo: repo(id) }))
  const issue = (id, n) => ({
    id: `gh:${repo(id)}#${n}`, project: id, source: 'github', title: `${id} ${n}`, ref: `#${n}`,
    status: 'todo', blockedBy: [], requires: '', checklist: [],
  })
  const inventory = { projects, tasks: cities.flatMap((id) => [1, 2, 3].map((n) => issue(id, n))) }
  const r = { inventory, game: G.initial(inventory) }
  r.task = (id, n) => G.catalog(inventory, r.game).tasks.get(`gh:${repo(id)}#${n}`)
  r.land = (id, n, time, kind = 'issue') =>
    applyActivity(r.game, inventory, [{
      kind, project: id, repo: repo(id), number: n, title: 'Work', personal: true,
      url: `https://github.com/${repo(id)}/issues/${n}`, at: new Date(time).toISOString(),
    }])
  // Open the game: turn the page if the day has passed, then pay what's owed.
  r.open = ({ posture = new Map() } = {}) => {
    G.roll(r.game)
    const known = new Map(projects.map((p) => [p.id, p]))
    return G.settleDays(r.game, (day) => standingOn(r.game, day, { survey: null, projects: known, viewer: 'player', posture }))
  }
  r.records = () => r.game.history.filter(G.isRecord).sort((a, b) => (a.day < b.day ? -1 : 1))
  r.earned = () => r.game.history.reduce((sum, e) => sum + (e.gold || 0), 0)
  return r
}
const reload = (r) => (r.game = G.migrate(JSON.parse(JSON.stringify(r.game)), r.inventory))

test('a day runs from 4 a.m. to 4 a.m., through a clock change', () => {
  assert.equal(G.dayOf(at(10, 3, 59)), '2026-03-09')
  assert.equal(G.dayOf(at(10, 4)), '2026-03-10')
  const zone = process.env.TZ
  try {
    // In New York, March 8 lasts 23 hours and November 1 lasts 25.
    process.env.TZ = 'America/New_York'
    for (const day of ['2026-03-07', '2026-03-08', '2026-10-31', '2026-11-01']) {
      const end = dayEnd(day)
      assert.equal(G.dayOf(end), day)
      assert.equal(new Date(end + 1).getHours(), 4)
      assert.notEqual(G.dayOf(end + 1), day)
    }
    assert.equal(dayEnd('2026-03-08') - dayEnd('2026-03-07'), 24 * HOUR)
    assert.equal(dayEnd('2026-03-07') - dayEnd('2026-03-06'), 23 * HOUR)
  } finally {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  }
})

test('a finished day settles once, however often the game opens', () => {
  go(9)
  const r = realm()
  assert.ok(G.complete(r.game, r.task('tidepool', 1)))
  assert.deepEqual([r.game.turn, r.game.day], [1, '2026-03-09'])
  go(10, 2)
  assert.deepEqual(r.open(), [], 'a late night still belongs to the day it began')
  assert.ok(G.complete(r.game, r.task('moth', 1)))
  go(10, 9)
  const [monday] = r.open()
  assert.deepEqual([r.game.turn, r.game.day, monday.rec.day], [2, '', '2026-03-09'])
  assert.equal(monday.caravans, 2 * (rules.tributeBase + 1))
  const { gold } = r.game
  for (let k = 0; k < 3; k++) {
    reload(r)
    assert.deepEqual(r.open(), [])
  }
  assert.equal(r.game.gold, gold)
  assert.equal(r.game.gold, 25 + r.earned(), 'the history accounts for every coin')
})

test('days without work or a decision create no turn and cost nothing', () => {
  go(9)
  const r = realm()
  G.complete(r.game, r.task('tidepool', 1))
  G.plan(r.game, r.task('moth', 1))
  go(10)
  r.open()
  const { gold, turn } = r.game
  for (const day of [11, 12, 16]) {
    go(day)
    assert.deepEqual(r.open(), [])
  }
  assert.deepEqual([r.game.gold, r.game.turn, r.records().length], [gold, turn, 1])
  assert.deepEqual(r.game.plan, [r.task('moth', 1).id], 'the plan is where it was left')
  G.plan(r.game, r.task('tidepool', 2))
  assert.equal(r.game.day, '2026-03-16', 'planning puts the day in play')
})

test('a week away settles each day that had work, in order', () => {
  go(9)
  const r = realm()
  G.complete(r.game, r.task('tidepool', 1))
  go(17)
  r.land('moth', 1, at(11))
  r.land('tidepool', 2, at(14))
  const paid = r.open()
  assert.deepEqual(r.records().map((e) => [e.day, e.turn]), [['2026-03-09', 1], ['2026-03-11', 2], ['2026-03-14', 3]])
  assert.ok(paid.every((p) => p.caravans > 0 && !p.late))
  assert.deepEqual([r.game.turn, r.game.day], [4, ''])
  assert.equal(G.date(r.game), 'Winter, Year 1')
})

test('late news joins its own day, pays that day’s rates and settles the difference', () => {
  go(9)
  const r = realm()
  for (const p of r.inventory.projects) p.founded = at(8)
  for (const n of [1, 2]) G.plan(r.game, r.task('tidepool', n))
  G.plan(r.game, r.task('moth', 1))
  G.complete(r.game, r.task('tidepool', 1))
  G.complete(r.game, r.task('tidepool', 2))
  go(10)
  const [first] = r.open()
  assert.equal(first.bonus, 0)
  assert.deepEqual(r.game.plan, [r.task('moth', 1).id])
  G.complete(r.game, r.task('moth', 2))
  const { gold } = r.game
  // GitHub reports Monday evening's work on Tuesday afternoon.
  const [e] = r.land('moth', 1, at(9, 20))
  assert.deepEqual([e.day, e.turn, e.gold], ['2026-03-09', 1, rules.taskFirst + rules.planned])
  assert.deepEqual(r.game.plan, [], 'it leaves today’s plan')
  const [late] = r.open()
  assert.deepEqual([late.late, late.bonus, late.caravans], [true, rules.fullPlan, 0])
  assert.equal(r.game.gold, gold + e.gold + rules.fullPlan)
  assert.deepEqual([r.game.turn, r.game.day], [2, '2026-03-10'], 'today carries on')
  assert.equal(r.records()[0].full, true)
  const receipt = r.game.history.find((x) => x.kind === 'late')
  assert.deepEqual([receipt.gold, receipt.tribute], [rules.fullPlan, 0], 'the receipt says how much was tribute')
  assert.deepEqual(r.open(), [])
  assert.equal(r.game.gold, 25 + r.earned())
})

test('late news can bring a day that had no turn', () => {
  go(9)
  const r = realm()
  G.complete(r.game, r.task('tidepool', 1))
  go(12)
  r.open()
  G.complete(r.game, r.task('tidepool', 2))
  r.land('moth', 1, at(10))
  const [missed] = r.open()
  assert.deepEqual([missed.rec.day, missed.late, r.game.turn, r.game.day], ['2026-03-10', false, 2, '2026-03-12'])
  assert.ok(missed.caravans > 0)
  go(13)
  assert.equal(r.open().length, 1)
  assert.equal(new Set(r.records().map((e) => e.day)).size, 3)
})

test('a decree counts from the moment it’s chosen and ends with its day', () => {
  go(9, 10)
  const r = realm()
  assert.ok(proclaim(r.game, 'tour', 0))
  assert.equal(r.game.day, '2026-03-09')
  const [before] = r.land('moth', 1, at(9, 8))
  const [after] = r.land('tidepool', 1, at(9, 10, 30))
  assert.deepEqual([before.gold, after.gold], [rules.taskFirst, rules.taskFirst + rules.tour])
  go(10)
  r.open()
  assert.equal(decree(r.game), null)
  const [late] = r.land('moth', 2, at(9, 22))
  assert.equal(late.gold, rules.taskRest, 'moth had its visit that morning, so later tasks under Tour pay the minimum')
})

test('tribute follows the cities as they stood when the day ended', () => {
  go(9)
  const r = realm()
  G.complete(r.game, r.task('tidepool', 1))
  const known = new Map(r.inventory.projects.map((p) => [p.id, p]))
  const sec = (time) => Math.floor(time / 1000)
  const survey = (last) => ({ cities: { moth: { at: sec(Date.now()), last: sec(last), mine: sec(last), weeks: Array(12).fill(0) } } })
  r.game.rhythms = { moth: 'weekly', tidepool: 'weekly' }
  const long = survey(at(20, 12, 0, 1))
  const light = lights(r.game, long, known, 'player')
  assert.equal(light.get('moth').stage, 'misted')
  noteStanding(r.game, light, new Map([['tidepool', { state: 'raided' }]]))
  // On Tuesday morning the raid is over and moth has a fresh commit.
  go(10)
  const now = { survey: survey(at(10, 8)), projects: known, viewer: 'player', posture: new Map() }
  assert.equal(lights(r.game, now.survey, known, 'player').get('moth').stage, 'lit')
  const then = standingOn(r.game, '2026-03-09', now)
  assert.equal(then.lights.get('moth').stage, 'misted', 'this morning’s commit came too late')
  assert.equal(then.postures.get('tidepool').state, 'raided')
  G.roll(r.game)
  const [monday] = G.settleDays(r.game, () => then)
  assert.equal(monday.caravans, 0)
  // With no look taken that day, this one has to do. Unknown light isn't lit.
  delete r.game.seen
  assert.equal(standingOn(r.game, '2026-03-09', now).postures, now.posture)
  assert.equal(standingOn(r.game, '2026-03-09', now).lights.get('moth').stage, 'misted')
})

test('a day waits for the survey before it sends tribute', () => {
  go(9)
  const r = realm()
  G.complete(r.game, r.task('tidepool', 1))
  go(10)
  G.roll(r.game)
  const [blind] = G.settleDays(r.game, () => null)
  assert.deepEqual([blind.caravans, blind.rec.owed], [0, true])
  const [seen] = r.open()
  assert.deepEqual([seen.late, seen.caravans > 0, seen.rec.owed], [false, true, undefined])
  assert.equal(seen.rec.gold, seen.caravans)
})

test('travel and wrong clocks never open a settled day or skip one', () => {
  const zone = process.env.TZ
  try {
    process.env.TZ = 'Asia/Tokyo'
    mock.timers.setTime(Date.parse('2026-03-10T01:00:00Z')) // Tuesday at 10 a.m. in Tokyo.
    const r = realm()
    G.complete(r.game, r.task('tidepool', 1))
    assert.equal(r.game.day, '2026-03-10')
    process.env.TZ = 'America/Los_Angeles'
    mock.timers.setTime(Date.parse('2026-03-10T03:00:00Z')) // Monday evening in Los Angeles.
    assert.deepEqual(r.open(), [])
    G.complete(r.game, r.task('moth', 1))
    assert.deepEqual([r.game.turn, r.game.day, r.game.history[0].day], [1, '2026-03-10', '2026-03-10'])
    mock.timers.setTime(Date.parse('2026-03-11T18:00:00Z')) // Wednesday morning.
    assert.equal(r.open().length, 1)
    assert.deepEqual([r.game.turn, r.records().length], [2, 1])
  } finally {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  }
  // A clock that ran a month ahead doesn't hold the game there.
  go(9, 12, 0, 4)
  const r = realm()
  G.complete(r.game, r.task('tidepool', 1))
  go(9)
  r.open()
  G.complete(r.game, r.task('moth', 1))
  assert.equal(r.game.day, '2026-03-09')
  go(10)
  assert.equal(r.open().length, 1)
})

test('an older save closes its long turn once and keeps everything', () => {
  go(9)
  const r = realm()
  const old = {
    ...r.game, turn: 2, gold: 400, plan: [r.task('moth', 1).id],
    history: [
      { kind: 'complete', title: 'c', project: 'moth', task: 'c', gold: 10, time: at(6, 1), turn: 2 },
      { kind: 'complete', title: 'b', project: 'tidepool', task: 'b', gold: 10, time: at(5), turn: 2 },
      { kind: 'turn', title: 'Spring, Year 1 · 3 of 3 planned tasks finished', time: at(4), turn: 1, gold: 20, tribute: 5, full: true, radiant: true },
      { kind: 'complete', title: 'a', project: 'tidepool', task: 'a', gold: 10, time: at(4), turn: 1 },
    ],
  }
  for (const key of ['day', 'dawn', 'since']) delete old[key]
  const counts = (game) => [G.days(game), G.level(game, 'tidepool'), ...deeds.map((d) => d.count(game))]
  const before = counts({ ...old, dawn: Date.now() })
  r.game = G.migrate(structuredClone(old), r.inventory)
  assert.deepEqual([r.game.gold, r.game.turn, r.game.plan], [400, 2, old.plan])
  assert.deepEqual(counts(r.game), before)
  assert.equal(G.dayFor(r.game, old.history[0]), '2026-03-06', 'one in the morning was Friday, and still is')
  // Work from before the change that arrives now stretches the same turn.
  r.land('moth', 2, at(7))
  const paid = r.open()
  assert.equal(paid.length, 1)
  assert.deepEqual([paid[0].rec.turn, paid[0].rec.day, r.game.turn, r.game.day], [2, '2026-03-07', 3, ''])
  assert.ok(paid[0].caravans > 0)
  assert.equal(G.days(r.game), before[0] + 1)
  assert.deepEqual(r.open(), [])
  reload(r)
  assert.deepEqual(r.open(), [])
  assert.equal(r.records().length, 1)
  // From here on, days are days.
  G.complete(r.game, r.task('tidepool', 1))
  go(10)
  assert.deepEqual(r.open().map((p) => p.rec.day), ['2026-03-09'])
})

test('a turn ended by hand and the day around it share one tribute', () => {
  go(9, 15)
  const r = realm()
  const old = {
    ...r.game, turn: 2,
    history: [
      { kind: 'turn', title: 'Spring, Year 1 · 0 of 0 planned tasks finished', time: at(9, 11), turn: 1, gold: 6, tribute: 6, full: false },
      { kind: 'complete', title: 'a', project: 'tidepool', task: 'a', gold: 10, time: at(9, 10), turn: 1 },
    ],
  }
  for (const key of ['day', 'dawn', 'since']) delete old[key]
  r.game = G.migrate(old, r.inventory)
  G.complete(r.game, r.task('tidepool', 1))
  go(10)
  assert.equal(r.open()[0].caravans, 0)
})

test('work from before a new game counts, without a turn of its own', () => {
  go(9)
  const r = realm()
  const [e] = r.land('moth', 1, at(8))
  assert.deepEqual([e.turn, e.day, e.gold], [0, '2026-03-08', rules.taskFirst])
  assert.deepEqual([r.game.turn, r.game.day, r.open()], [1, '', []])
})

test('two weeks pay the same however often the game is opened', () => {
  const play = (visits) => {
    go(1)
    const r = realm(['tidepool', 'moth', 'foxglove'])
    let n = 0
    for (let day = 1; day <= 14; day++) {
      if (day !== 7 && day !== 8) {
        const [id, k] = [['tidepool', 'moth', 'foxglove'][n % 3], 10 + n++]
        const time = at(day, 11)
        if (visits) {
          go(day, 12)
          r.open()
          r.land(id, k, time)
        } else (r.waiting ||= []).push([id, k, time])
      }
    }
    go(15)
    for (const w of r.waiting || []) r.land(...w)
    r.open()
    return [r.game.gold, r.game.turn, r.records().map((e) => [e.day, e.gold])]
  }
  assert.deepEqual(play(true), play(false))
})

test('late work never pays a settled day by later conditions', () => {
  go(9)
  const r = realm(['tidepool', 'moth', 'kite'])
  r.game.pins[0] = ['tidepool', 'moth', null, null, null, null]
  assert.ok(G.complete(r.game, r.task('tidepool', 1)))
  assert.ok(G.complete(r.game, r.task('moth', 1)))
  go(10, 9)
  const raid = new Map([['moth', { state: 'raided' }]])
  const [monday] = r.open({ posture: raid })
  assert.deepEqual(monday.cities.map((c) => [c.id, c.gold > 0]), [['tidepool', true], ['moth', false]])
  const { tribute } = monday.rec
  // The raid ends, Kite joins the map and the player chooses a cozier game.
  r.game.pins[0][2] = 'kite'
  r.game.peril = 'cozy'
  noteStanding(r.game, new Map(), new Map())
  r.land('tidepool', 9, at(9, 18))
  reload(r)
  const gold = r.game.gold
  assert.equal(r.open()[0].caravans, 0)
  assert.equal(r.game.gold, gold)
  assert.equal(r.records()[0].tribute, tribute)
})

test('late work can still light its own city on a settled day', () => {
  go(9)
  const r = realm()
  r.game.rhythms = { tidepool: 'weekly', moth: 'weekly' }
  for (const p of r.inventory.projects) p.founded = at(1, 12, 0, 1)
  assert.ok(G.complete(r.game, r.task('tidepool', 1)))
  go(10, 9)
  const [monday] = r.open()
  assert.deepEqual(monday.cities.map((c) => c.stage), ['lit', 'misted'])
  r.land('moth', 9, at(9, 18))
  const [again] = r.open()
  assert.deepEqual(again.cities.map((c) => c.stage), ['lit', 'lit'])
  assert.equal(again.caravans, again.cities[1].gold)
  assert.ok(again.caravans > 0)
})

test('a city founded later sends nothing for a day before it stood', () => {
  go(8)
  const r = realm()
  r.inventory.projects[0].founded = at(8)
  G.complete(r.game, r.task('tidepool', 2))
  go(10, 9)
  r.open()
  r.inventory.projects[1].founded = at(10, 8)
  // Monday had no turn until GitHub reported its work on Tuesday.
  r.land('tidepool', 1, at(9, 18))
  const [monday] = r.open()
  assert.deepEqual(monday.cities.map((c) => [c.id, c.stage, c.gold > 0]), [['tidepool', 'lit', true], ['moth', 'misted', false]])
  assert.equal(monday.caravans, monday.cities[0].gold)
})

test('a checkout that can’t be read never lights a past day by itself', () => {
  go(9)
  const r = realm()
  const known = new Map(r.inventory.projects.map((p) => [p.id, p]))
  const broken = { cities: { moth: { at: at(10) / 1000, error: 'Could not read this checkout' } } }
  const stage = () => standingOn(r.game, '2026-03-09', { survey: broken, projects: known, viewer: 'player' }).lights.get('moth').stage
  r.game.rhythms = { moth: 'weekly' }
  go(10, 9)
  assert.equal(stage(), 'misted', 'nothing vouches for it')
  for (const [day, expected] of [[8, 'lit'], [1, 'fading']]) {
    r.game.seen = { day: '2026-03-09', at: at(9, 18), tended: { moth: at(day) }, posture: {} }
    assert.equal(stage(), expected, 'an earlier look can')
  }
})

const full = rules.fullPlan
const TREASURY = 2
// Plan three tasks and break ground, before any of them are finished.
const planned = (r) => {
  for (const n of [1, 2, 3]) assert.ok(G.plan(r.game, r.task('tidepool', n)))
}
const ground = (r) => {
  r.game.gold += 1000
  assert.ok(G.build(r.game, TREASURY))
}

test('a Treasury built later adds nothing to an old full plan', () => {
  go(9)
  const r = realm()
  planned(r)
  for (const n of [1, 2, 3]) assert.ok(G.complete(r.game, r.task('tidepool', n)))
  go(10, 9)
  assert.equal(r.open()[0].bonus, full)
  ground(r)
  for (const n of [1, 2, 3]) assert.ok(G.complete(r.game, r.task('moth', n)))
  assert.equal(G.settle(r.game).length, 1)
  assert.equal(G.count(r.game, TREASURY), 1)
  r.land('moth', 9, at(9, 18))
  assert.equal(r.open()[0].bonus, 0)
  assert.equal(r.records()[0].bonus, full)
})

test('a Treasury counts for the day that raised it, however the news arrives', () => {
  const bonus = (arrive) => {
    go(9, 9)
    const r = realm()
    planned(r)
    ground(r)
    go(10, 9)
    arrive(r)
    G.settle(r.game)
    r.open()
    return r.records()[0].bonus
  }
  const monday = (r, n) => r.land('tidepool', n, at(9, 10 + n))
  const tuesday = (r) => r.land('moth', 1, at(10, 8))
  const all = full + rules.treasury
  assert.equal(bonus((r) => { [1, 2, 3].forEach((n) => monday(r, n)); G.settle(r.game); tuesday(r) }), all, 'one day at a time')
  assert.equal(bonus((r) => { [1, 2, 3].forEach((n) => monday(r, n)); tuesday(r) }), all, 'both days at once')
  assert.equal(bonus((r) => { monday(r, 1); monday(r, 2); tuesday(r); r.open(); monday(r, 3) }), all, 'the last of it late')
  assert.equal(bonus((r) => { monday(r, 1); monday(r, 2); tuesday(r); G.settle(r.game) }), 0, 'Tuesday’s work is not Monday’s')
})

test('a day counts each rank a Treasury had by then', () => {
  go(9)
  const r = realm()
  ground(r)
  for (const n of [1, 2, 3]) assert.ok(G.complete(r.game, r.task('tidepool', n)))
  assert.equal(G.countOn(r.game, TREASURY, '2026-03-09'), 1, 'a finished site counts before it joins the realm')
  G.settle(r.game)
  assert.equal(G.countOn(r.game, TREASURY, '2026-03-09'), 1)
  assert.equal(G.countOn(r.game, TREASURY, '2026-03-08'), 0)
  go(10, 9)
  r.open()
  // A new age lets it rise again.
  r.game.history.unshift({ kind: 'ground', title: '', time: Date.now(), day: '2026-03-10', wonder: TREASURY, rank: 2, gold: 0 })
  for (const n of [1, 2, 3]) assert.ok(G.complete(r.game, r.task('moth', n)))
  G.settle(r.game)
  assert.equal(G.count(r.game, TREASURY), 2)
  assert.deepEqual(['2026-03-09', '2026-03-10'].map((day) => G.countOn(r.game, TREASURY, day)), [1, 2])
  // Wonders from before ground was broken have always stood.
  r.game.built.push(TREASURY + 3)
  assert.equal(G.countOn(r.game, TREASURY, '2026-03-09'), 2)
})

test('the days before and after ignore clocks and month ends', () => {
  for (const [a, b] of [['2026-02-28', '2026-03-01'], ['2026-03-07', '2026-03-08'], ['2026-12-31', '2027-01-01'], ['2028-02-28', '2028-02-29']]) {
    assert.equal(dayAfter(a), b)
    assert.equal(dayBefore(b), a)
  }
})

// Close the day the way the page does, with how the cities stand right now.
const close = (r, { posture = new Map() } = {}) => {
  const known = new Map(r.inventory.projects.map((p) => [p.id, p]))
  G.roll(r.game)
  return G.closeDay(r.game, (day) => standingOn(r.game, day, { survey: null, projects: known, viewer: 'player', posture }))
}
const settled = (r) => r.inventory.projects.forEach((p) => { p.founded = at(1, 12, 0, 1) })

test('closing the day pays it at once, and the season turns', () => {
  go(9, 18)
  const r = realm()
  settled(r)
  for (const n of [1, 2]) assert.ok(G.plan(r.game, r.task('tidepool', n)))
  assert.ok(G.complete(r.game, r.task('tidepool', 1)))
  const { gold } = r.game
  const season = G.season(r.game)
  G.jot(r.game, '2026-03-09', 'A good day.')
  const rec = close(r)
  assert.ok(rec.tribute > 0)
  assert.equal(r.game.gold, gold + rec.tribute)
  assert.equal(rec.note, 'A good day.')
  assert.deepEqual([r.game.turn, r.game.day, G.season(r.game)], [2, '', season + 1])
  assert.deepEqual(r.game.plan, [r.task('tidepool', 2).id], 'the rest carries over')
  assert.equal(G.closedDay(r.game), rec)
  assert.equal(close(r), null, 'it closes only once')
  assert.deepEqual(r.open(), [], 'and pays only once')
  G.jot(r.game, '2026-03-09', 'A very good day.')
  assert.equal(rec.note, 'A very good day.')
  reload(r)
  assert.equal(G.closedDay(r.game).note, 'A very good day.')
  go(10, 3, 59)
  assert.ok(G.closedDay(r.game), 'the evening lasts until 4 a.m.')
  go(10, 4)
  assert.equal(G.closedDay(r.game), null)
  assert.equal(G.slotFor(r.game).turn, 2)
  assert.equal(close(r), null, 'a day that hasn’t started can’t be closed')
})

test('work after closing still counts for the day, and only the difference is paid', () => {
  const play = (closing) => {
    go(9, 17)
    const r = realm()
    settled(r)
    r.game.rhythms = { tidepool: 'weekly', moth: 'weekly' }
    for (const n of [1, 2, 3]) assert.ok(G.plan(r.game, r.task('tidepool', n)))
    for (const n of [1, 2]) assert.ok(G.complete(r.game, r.task('tidepool', n)))
    if (closing) assert.ok(close(r))
    const before = r.game.gold
    go(9, 22)
    assert.ok(G.complete(r.game, r.task('tidepool', 3)))
    assert.ok(G.complete(r.game, r.task('moth', 1)))
    assert.deepEqual(r.game.history.filter((e) => e.kind === 'complete').map((e) => [e.day, e.turn]), Array(4).fill(['2026-03-09', 1]))
    const late = r.game.gold
    assert.ok(late > before)
    assert.deepEqual(r.open(), [], 'nothing more until the day is over')
    assert.equal(r.game.gold, late)
    go(10, 9)
    r.open()
    const total = r.game.gold
    r.open()
    reload(r)
    r.open()
    assert.equal(r.game.gold, total)
    const [monday] = r.records()
    assert.ok(monday.full)
    assert.equal(r.game.gold, 25 + r.earned())
    return { total, plan: r.game.plan, turn: r.game.turn, bonus: monday.bonus, tribute: monday.tribute }
  }
  const closed = play(true)
  assert.deepEqual(closed, play(false))
  assert.equal(closed.bonus, rules.fullPlan)
})

test('two weeks pay the same whether each day is closed or left open', () => {
  const play = (closing) => {
    go(2, 9)
    const r = realm(['tidepool', 'moth', 'foxglove'])
    settled(r)
    r.game.rhythms = { moth: 'weekly' }
    let n = 10
    // The clock changes on March 8. The 5th is quiet and the 11th to 13th are away.
    for (let day = 2; day <= 15; day++) {
      if ([5, 11, 12, 13].includes(day)) continue
      go(day, 9)
      r.open()
      const id = ['tidepool', 'moth', 'foxglove'][day % 3]
      if (day % 2) proclaim(r.game, 'tour', 0)
      for (const k of [1, 2, 3]) G.plan(r.game, r.task(id, k))
      r.land(id, day < 9 ? 1 + Math.floor(day / 3) : n++, at(day, 11))
      go(day, 12 + (day % 10))
      if (closing) assert.ok(close(r))
      // Some nights go on after that, past midnight.
      if (day % 3 === 0) {
        go(day + 1, 1)
        r.land('foxglove', n++, at(day, 23))
        r.open()
      }
    }
    go(16, 9)
    r.open()
    return { gold: r.game.gold, turn: r.game.turn, days: r.records().map((e) => [e.day, e.turn, e.bonus, e.tribute, e.full, e.radiant]) }
  }
  const open = play(false)
  assert.equal(open.days.length, 10)
  assert.deepEqual(play(true), open)
})

test('a raid after closing takes nothing back, and a city lit later adds its share', () => {
  const evening = (later) => {
    go(9, 18)
    const r = realm()
    settled(r)
    r.game.rhythms = { moth: 'weekly' }
    assert.ok(G.complete(r.game, r.task('tidepool', 1)))
    const { tribute } = close(r)
    go(10, 9)
    later(r)
    return [tribute, r.records()[0].tribute, r.game.history.filter((e) => e.kind === 'late').length]
  }
  const [paid, kept, none] = evening((r) => r.open({ posture: new Map([['tidepool', { state: 'raided' }]]) }))
  assert.deepEqual([kept, none], [paid, 0])
  const [first, after, one] = evening((r) => { r.land('moth', 9, at(9, 21)); r.open() })
  assert.ok(after > first)
  assert.equal(one, 1)
})

test('a day closed before the survey gets its tribute that evening', () => {
  go(9, 18)
  const r = realm()
  settled(r)
  assert.ok(G.complete(r.game, r.task('tidepool', 1)))
  const rec = G.closeDay(r.game, () => null)
  assert.deepEqual([rec.tribute, !!rec.settled], [0, false])
  const [seen] = r.open()
  assert.ok(seen.caravans > 0)
  assert.deepEqual([seen.late, rec.gold], [false, seen.caravans])
  assert.deepEqual(r.open(), [])
})

test('flying west after closing keeps the evening closed', () => {
  const zone = process.env.TZ
  try {
    process.env.TZ = 'Asia/Tokyo'
    mock.timers.setTime(Date.parse('2026-03-10T10:00:00Z')) // Tuesday evening in Tokyo.
    const r = realm()
    settled(r)
    assert.ok(G.complete(r.game, r.task('tidepool', 1)))
    const rec = close(r)
    process.env.TZ = 'America/Los_Angeles' // Still early on Tuesday there, before 4 a.m.
    assert.equal(G.closedDay(r.game), rec)
    assert.ok(G.complete(r.game, r.task('tidepool', 2)))
    assert.equal(r.game.history[0].day, '2026-03-10')
    r.open()
    assert.equal(r.records().length, 1)
    mock.timers.setTime(Date.parse('2026-03-11T16:00:00Z'))
    r.open()
    assert.equal(G.closedDay(r.game), null)
    assert.ok(G.complete(r.game, r.task('tidepool', 3)))
    assert.deepEqual([r.game.history[0].day, r.game.history[0].turn], ['2026-03-11', 2])
  } finally {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  }
})
