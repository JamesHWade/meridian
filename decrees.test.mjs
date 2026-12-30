import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as E from './public/evening.mjs'
import * as G from './public/game.mjs'
import * as M from './public/morning.mjs'
import * as P from './public/panels.mjs'
import * as R from './public/realm.mjs'
import * as W from './public/wonders.mjs'
import { applyActivity } from './public/arrivals.mjs'
import { tomorrowDecreesPreview } from './public/breakthroughs-ui.mjs'
import {
  canProclaim,
  counsel,
  decree,
  decreeLocked,
  decrees,
  describeOffers,
  forecastDecree,
  freshCounsel,
  proclaim,
  tomorrowCounsel,
} from './public/decrees.mjs'
import { button, esc } from './public/dom.mjs'
import { logDispatch } from './public/renown.mjs'
import { rules } from './public/rules.mjs'
import { pins } from './fixtures.mjs'

const at = (date, hour = 12, minute = 0) => +new Date(2026, 9, date, hour, minute)
mock.timers.enable({ apis: ['Date'], now: at(5) })

const cities = pins[0]
const title = (id) => id[0].toUpperCase() + id.slice(1)
const words = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

function makeRealm({ gold = 100, built = [] } = {}) {
  mock.timers.setTime(at(5))
  const projects = cities.map((id) => ({ id, name: title(id), repo: 'player/' + id }))
  const inventory = {
    projects,
    tasks: cities.flatMap((id) =>
      [1, 2, 3, 4].map((n) => ({
        id: `${id}${n}`,
        project: id,
        source: 'local',
        title: `${title(id)} task ${n}`,
        ref: `.scratch/work/0${n}-${id}.md`,
        status: 'todo',
        blockedBy: [],
        requires: '',
        checklist: [],
      })),
    ),
  }
  const game = G.initial(inventory)
  game.gold = gold
  game.built = [...built]
  const task = (id) => G.catalog(inventory, game).tasks.get(id)
  const lights = new Map(cities.map((id) => [id, { stage: 'lit' }]))
  return { inventory, game, task, lights }
}

test('Night of Lanterns doubles mist bounties and halves tribute from lit cities', () => {
  const { game, lights } = makeRealm()
  lights.set('moth', { stage: 'fading' })
  assert.ok(proclaim(game, 'lamps', 0))

  // Mist bounty pays double.
  const mist = { id: 'errand:tidepool/quiet', project: 'tidepool', source: 'errand', kind: 'quiet', bounty: 30 }
  assert.equal(G.reward(game, mist), 60)

  G.record(game, 'complete', 'Lifted mist', {
    task: mist.id,
    project: 'tidepool',
    gold: 60,
    decreeGain: 30,
    origin: 'errand',
    errand: 'quiet',
  })

  // Plain tribute without lamps vs with lamps: lit cities halve (Math.ceil(3/2)=2), fading stays 2.
  const withLamps = G.tribute(game, lights)
  const plain = G.tribute({ ...game, decree: null }, lights)
  assert.equal(withLamps.cities.find((c) => c.id === 'tidepool').gold, 2)
  assert.equal(withLamps.cities.find((c) => c.id === 'moth').gold, 2, 'fading city is not halved twice')
  assert.ok(withLamps.gold < plain.gold)
  assert.equal(withLamps.foregone, plain.gold - withLamps.gold)
})

test('Clear the Harbors pays +15 per errand and removes planned-task bonuses, including merged tickets', () => {
  const { game, inventory, task } = makeRealm()
  assert.ok(G.plan(game, task('tidepool1')))
  assert.ok(G.plan(game, task('moth1')))
  assert.ok(proclaim(game, 'harbor', 0))

  // Errand gets +15; planned regular task loses its +5 bonus.
  const errand = { id: 'errand:tidepool/loose', project: 'tidepool', source: 'errand', kind: 'loose', bounty: 15 }
  assert.equal(G.reward(game, errand), 30)
  const detail = G.payoutDetail(game, task('tidepool1'))
  assert.equal(detail.gold, rules.taskFirst)
  assert.equal(detail.decreeCost, rules.planned)
  assert.ok(G.complete(game, task('tidepool1')))

  // A merged PR that closes a planned Markdown ticket also respects Clear the Harbors.
  const before = game.gold
  const landed = applyActivity(
    game,
    inventory,
    [
      {
        kind: 'pr',
        project: 'moth',
        repo: 'player/moth',
        number: 7,
        title: 'Finish moth',
        url: 'https://github.com/player/moth/pull/7',
        at: new Date(at(5, 13)).toISOString(),
        personal: true,
      },
    ],
    [{ id: 'moth1', project: 'moth', repo: 'player/moth', pr: 7, ref: task('moth1').ref, checklist: [], done: true }],
  )
  assert.equal(landed.length, 1)
  assert.equal(game.gold - before, rules.taskFirst, 'no planned bonus added on linked ticket')
  assert.equal(landed[0].decreeCost, rules.planned)
})

test('Open the Roads pays +20 for unblocking work and disables Guildhall bonuses without removing ranks', () => {
  const { game, task } = makeRealm({ built: [1, 4] }) // Two Guildhalls -> +10 normally
  assert.ok(proclaim(game, 'roads', 0))
  assert.ok(G.complete(game, task('tidepool1')))

  const unblocker = { ...task('moth1'), unlocks: ['moth2'] }
  const detail = G.payoutDetail(game, unblocker)
  assert.equal(detail.decreeGain, rules.roads)
  assert.equal(detail.decreeCost, 2 * rules.guildhall)
  assert.equal(detail.gold, rules.taskFirst + rules.roads)
  assert.ok(!detail.parts.some(([label]) => label === 'Guildhall'))
  assert.equal(G.count(game, 1), 2, 'Guildhall ranks stay intact')
})

test('The Grand Tour caps at four new cities and drops later tasks in the same city to the minimum', () => {
  const { game, task } = makeRealm()
  assert.ok(proclaim(game, 'tour', 0))

  // First 4 cities each pay 10 + 15 = 25.
  for (const id of cities.slice(0, 4)) {
    const d = G.payoutDetail(game, task(id + '1'))
    assert.equal(d.decreeGain, rules.tour)
    assert.equal(d.decreeCost, 0)
    assert.ok(G.complete(game, task(id + '1')))
  }
  // 5th new city receives no Tour bonus (capped at four).
  const fifth = G.payoutDetail(game, task(cities[4] + '1'))
  assert.equal(fifth.decreeGain, 0)
  assert.equal(fifth.gold, rules.taskFirst)

  // A second task in an already-visited city pays the 2-gold minimum and tracks the 8-gold catch.
  const repeat = G.payoutDetail(game, task(cities[0] + '2'))
  assert.equal(repeat.gold, rules.taskRest)
  assert.equal(repeat.decreeCost, rules.taskFirst - rules.taskRest)

  // Errand bounties in a visited city are not reduced to taskRest.
  const errand = { id: 'errand:tidepool/loose', project: 'tidepool', source: 'errand', kind: 'loose', bounty: 20 }
  assert.equal(G.reward(game, errand), 20)
})

test('One Great Work pays +5 per repeat up to 40 and stops tribute from other cities', () => {
  const { game, task, lights } = makeRealm()
  assert.ok(proclaim(game, 'focus', 0))
  assert.ok(G.complete(game, task('tidepool1')))
  assert.ok(G.complete(game, task('tidepool2')))
  assert.ok(G.complete(game, task('moth1')))

  const withFocus = G.tribute(game, lights)
  const plain = G.tribute({ ...game, decree: null }, lights)
  assert.equal(withFocus.radiant, false, 'radiant bonus stops when other cities are silenced')
  assert.equal(withFocus.cities.find((c) => c.id === 'tidepool').gold, 3, 'busiest city keeps tribute')
  for (const other of cities.slice(1)) {
    const row = withFocus.cities.find((c) => c.id === other)
    assert.equal(row.gold, 0)
    assert.equal(row.heldByDecree, 'focus')
  }
  assert.equal(withFocus.foregone, plain.gold - withFocus.gold)
  // Caravans UI renders held cities with 0 instead of a mist icon.
  const html = R.caravans(withFocus, () => '', title, esc)
  assert.match(html, /heldDecree/)
  assert.doesNotMatch(html, /mist/)
})

test('The Fox’s Wager stakes 20 gold upfront, guards negative gold, and refunds cleanly on swap before earning', () => {
  // Insufficient gold: cannot enter, no negative gold, nothing mutated.
  const broke = makeRealm({ gold: 15 })
  const check = canProclaim(broke.game, 'wager', 0)
  assert.equal(check.ok, false)
  assert.match(check.reason, /Need 5 more gold/)
  assert.equal(proclaim(broke.game, 'wager', 0), false)
  assert.equal(broke.game.gold, 15)
  assert.equal(decree(broke.game), null)

  // Enough gold: stakes 20g upfront, keeping doesn't double-charge, swapping before earning refunds 20g.
  const { game, task } = makeRealm({ gold: 25 })
  assert.ok(proclaim(game, 'wager', 0))
  assert.equal(game.gold, 5)
  assert.equal(decree(game).stake, rules.wagerStake)
  assert.equal(game.history.filter((e) => e.kind === 'decree').length, 1)

  // Clicking "Keep it" does not charge again.
  assert.ok(proclaim(game, 'wager', 0))
  assert.equal(game.gold, 5)
  assert.equal(game.history.filter((e) => e.kind === 'decree').length, 1)

  // Swapping before earning anything refunds the stake cleanly and removes the stake entry.
  assert.ok(proclaim(game, 'tour', 0))
  assert.equal(game.gold, 25)
  assert.equal(game.history.filter((e) => e.kind === 'decree').length, 0)

  // Re-entering Wager and finishing a task locks it; missing the full plan removes no extra gold.
  assert.ok(proclaim(game, 'wager', 0))
  assert.equal(game.gold, 5)
  assert.ok(G.complete(game, task('tidepool1')))
  assert.equal(proclaim(game, 'tour', 1), false, 'locked after earning something')
  const goldBeforeClose = game.gold
  const rec = G.closeDay(game, () => ({ lights: new Map() }))
  assert.equal(game.gold, goldBeforeClose, 'missing the wager removes no additional gold')
  assert.equal(rec.decree.stake, rules.wagerStake)
  assert.equal(rec.decree.earned, 0)
})

test('Hold the Walls pays +25 per defense and pauses wonder building without losing prior courses', () => {
  const { game, task } = makeRealm({ gold: 200 })
  assert.ok(G.build(game, 0))
  assert.ok(G.complete(game, task('tidepool1')))
  assert.equal(G.siteIn(game, 0).done, 1, 'one course laid before Hold the Walls')

  assert.ok(proclaim(game, 'bulwark', 1))
  // New ground breaking is paused while Hold the Walls is active.
  assert.equal(G.build(game, 3), false)
  assert.equal(W.prospect(game, 3).state, 'paused')
  assert.equal(W.prospect(game, 0).paused, true)
  const [, buildHtml] = P.buildPanel({ game })
  assert.match(words(buildHtml), /paused under Hold the Walls/i)

  // Completions during Hold the Walls do not advance rising wonders or erase existing courses.
  assert.ok(G.complete(game, task('tidepool2')))
  assert.ok(G.complete(game, task('tidepool3')))
  assert.equal(G.siteIn(game, 0).done, 1, 'courses stayed paused at 1')
  assert.deepEqual(G.settle(game), [])

  // Next day: Hold the Walls ends and wonder building resumes cleanly from course 1.
  mock.timers.setTime(at(6, 9))
  G.roll(game)
  assert.equal(decree(game), null)
  assert.ok(G.complete(game, task('moth1')))
  assert.ok(G.complete(game, task('moth2')))
  assert.equal(G.siteIn(game, 0).done, 3)
  assert.deepEqual(G.settle(game).map((s) => s.wonder), [0])
})

test('Open the Gates pays +10 for diplomacy and skips the Observatory bonus', () => {
  const { game, task } = makeRealm({ built: [0, 3] }) // Two Observatories -> +10 normally
  assert.ok(proclaim(game, 'gates', 0))

  const first = G.payoutDetail(game, task('tidepool1'))
  assert.equal(first.decreeCost, 2 * rules.observatory)
  assert.equal(first.gold, rules.taskFirst)
  assert.ok(!first.parts.some(([label]) => label === 'Observatory'))
  assert.ok(G.complete(game, task('tidepool1')))

  const d = logDispatch(game, { title: 'Release post', channel: 'blog', project: 'tidepool' }, at(5, 13))
  assert.equal(d.gold, 10 + rules.gates)
  assert.equal(d.event.decreeGain, rules.gates)
  assert.equal(G.count(game, 0), 2, 'Observatory ranks stay intact')
})

test('decree cards show pay, catch, explicit estimate forecast, and clear Wager stake', () => {
  const { game } = makeRealm({ gold: 100 })
  const sig = { misted: 1, mistBounties: [40], errands: 2, openCities: 3, maxCityTasks: 2, readyTasks: 5, lampsLoss: 10 }
  const offers = counsel(game, sig)
  assert.equal(offers.length, 3)
  const [, body] = P.councilPanel({ game, offers })
  const text = words(body)

  for (const d of offers) {
    assert.ok(d.catch, `${d.id} has a catch`)
    assert.match(d.forecast.summary, /^Estimate:/, `${d.id} forecast explicitly says Estimate`)
    assert.ok(text.includes(d.rule), `${d.id} rule rendered`)
    assert.ok(text.includes('Catch: ' + d.catch), `${d.id} catch rendered`)
    assert.ok(text.includes(d.forecast.summary), `${d.id} estimate rendered`)
    // Catch and forecast sit under the rule on each card.
    const ruleAt = body.indexOf(d.rule)
    const catchAt = body.indexOf(d.catch)
    const estAt = body.indexOf(d.forecast.summary)
    assert.ok(ruleAt < catchAt && catchAt < estAt, `${d.id}: catch and forecast sit under rule`)
  }

  // Wager card explicitly shows the stake on its button, and disables cleanly when short on gold.
  const wagerOffer = describeOffers(['wager', 'tour', 'focus'], game, { readyTasks: 4, openCities: 2 })
  const cardsRich = R.decreeCards(wagerOffer, '', button, esc, { gold: 50 })
  assert.match(cardsRich, /Stake <span class="amount">20</)
  assert.doesNotMatch(cardsRich, /disabled/)
  const cardsPoor = R.decreeCards(wagerOffer, '', button, esc, { gold: 10 })
  assert.match(cardsPoor, /Need 20 gold/)
  assert.match(cardsPoor, /disabled/)
})

test('council offers choices suited to today’s board including the best affordable forecast, and works with Paper & Glass Lenses', () => {
  const boards = [
    { name: 'misted', game: { turn: 2, gold: 100 }, sig: { misted: 2, mistBounties: [45, 35], lampsLoss: 12, readyTasks: 5, openCities: 3 } },
    { name: 'harbor', game: { turn: 3, gold: 100, decree: { id: 'lamps', turn: 2 } }, sig: { misted: 2, mistBounties: [40, 35], lampsLoss: 10, errands: 4, readyTasks: 5, openCities: 2 } },
    { name: 'roads', game: { turn: 2, gold: 100 }, sig: { roads: 3, openCities: 2, readyTasks: 4, guildhall: 5 } },
    { name: 'tour', game: { turn: 2, gold: 100 }, sig: { openCities: 4, maxCityTasks: 1, readyTasks: 4 } },
    { name: 'threats', game: { turn: 2, gold: 100 }, sig: { threats: 2, readyTasks: 4, openCities: 2 } },
    { name: 'low-gold', game: { turn: 2, gold: 5 }, sig: { openCities: 1, maxCityTasks: 5, readyTasks: 5, focusLoss: 4 } },
    { name: 'low-gold-negative-active', game: { turn: 2, gold: 5 }, sig: { openCities: 1, maxCityTasks: 3, readyTasks: 3, focusLoss: 20, lampsLoss: 20 } },
  ]
  for (const { name, game, sig } of boards) {
    const offers = counsel(game, sig)
    assert.equal(offers.length, 3, name)
    const all = Object.keys(decrees)
      .map((id) => ({ id, f: forecastDecree(id, game, sig) }))
      .filter((x) => x.f.affordable)
    const bestNet = Math.max(...all.map((x) => x.f.net))
    assert.ok(
      offers.some((o) => o.forecast.net === bestNet),
      `${name}: offered [${offers.map((o) => `${o.id}:${o.forecast.net}`)}] should include best net ${bestNet}`,
    )
  }

  // Regression: when all active board-fit picks are negative or unaffordable (Wager),
  // the guaranteed best affordable decree is chosen from the full ranking (0-net over -1/-10).
  const tightOffers = counsel(
    { turn: 2, gold: 5 },
    { openCities: 1, maxCityTasks: 3, readyTasks: 3, focusLoss: 20, lampsLoss: 20 },
  )
  assert.equal(tightOffers.length, 3)
  assert.ok(
    tightOffers.some((o) => o.forecast.affordable && o.forecast.net === 0),
    `expected a 0-net affordable decree from the full ranking, got ${tightOffers.map((o) => `${o.id}:${o.forecast.net}`).join(', ')}`,
  )
  assert.ok(
    !tightOffers.some((o) => o.id === 'wager'),
    'unaffordable Wager is replaced by the best affordable decree',
  )

  // Paper (freshCounsel) returns 3 distinct decrees with catch + forecast.
  const game = { turn: 2, gold: 100, decree: { id: 'tour', turn: 2, earned: 0 } }
  const sig = { misted: 1, errands: 2, roads: 2, openCities: 3, readyTasks: 5 }
  const first = counsel(game, sig)
  const fresh = freshCounsel(game, sig, first.map((d) => d.id))
  assert.equal(fresh.length, 3)
  assert.ok(fresh.every((d) => !first.some((o) => o.id === d.id)))
  assert.ok(fresh.every((d) => d.catch && d.forecast?.summary.startsWith('Estimate:')))

  // Glass Lenses (tomorrowCounsel) steps down today's active decree and renders catch & estimate.
  const tomorrow = tomorrowCounsel(game, sig)
  assert.equal(tomorrow.length, 3)
  assert.notEqual(tomorrow[0].id, 'tour')
  const previewHtml = tomorrowDecreesPreview(tomorrow)
  assert.match(previewHtml, /Catch:/)
  assert.match(previewHtml, /Estimate:/)
})

test('close the day and morning report show what the decree earned and what it gave up without double counting', () => {
  const { game, task, lights } = makeRealm({ gold: 100 })
  assert.ok(proclaim(game, 'tour', 0))
  assert.ok(G.complete(game, task('tidepool1'))) // 10 + 15 = 25 (+15 decree)
  assert.ok(G.complete(game, task('tidepool2'))) // 2 (-8 catch)
  assert.ok(G.complete(game, task('moth1'))) // 10 + 15 = 25 (+15 decree)

  // Close the day (before closing): shows live decree earned +30, gave up 8.
  const standing = { lights }
  const openClose = E.closePage({ game, standing, text: '', ghost: false, crest: () => '', projectName: title, hour: 18 })
  const openText = words(openClose.body)
  assert.match(openText, /The Grand Tour/)
  assert.match(openText, /Earned \+30 gold/)
  assert.match(openText, /Gave up 8 gold on repeat tasks in the same city/)
  assert.match(openText, /Net \+22 gold/)

  // Close the day: persists on the turn record.
  const rec = G.closeDay(game, () => standing)
  assert.equal(rec.decree.earned, 30)
  assert.equal(rec.decree.cost, 8)
  const closedText = words(
    E.closePage({ game, standing, text: '', ghost: false, crest: () => '', projectName: title, hour: 19 }).body,
  )
  assert.match(closedText, /Earned \+30 gold/)
  assert.match(closedText, /Gave up 8 gold/)

  // Next morning: morning report shows decree earned +30 and gave up 8, without double-counting into total!
  mock.timers.setTime(at(6, 9))
  G.roll(game)
  G.settleDays(game, () => standing)
  M.read(game)
  const story = M.lastReport(game)
  const paidGold = game.history.reduce((n, e) => n + Math.max(0, e.gold || 0), 0)
  assert.equal(story.total, paidGold, 'decree summary never double-counts into report total')
  assert.equal(story.decrees.length, 1)
  const reportHtml = M.reportPage({ game, story, crest: () => '', projectName: title, light: lights }).body
  const reportText = words(reportHtml)
  assert.match(reportText, /Decree · The Grand Tour/)
  assert.match(reportText, /Earned \+30 gold/)
  assert.match(reportText, /Gave up 8 gold on repeat tasks in the same city/)
})

test('a missed Fox’s Wager with zero completions still reports its stake next morning', () => {
  const { game, lights } = makeRealm({ gold: 50 })
  // Make sure this is not day 1 (first day has no council/report).
  game.turn = 2
  game.history.push({ kind: 'turn', day: '2026-10-04', turn: 1, gold: 10, tribute: 0, bonus: 0, settled: true, time: at(4, 23) })
  game.rise = { read: '2026-10-04', mark: 1, on: '2026-10-05' }

  assert.ok(proclaim(game, 'wager', 0))
  assert.equal(game.gold, 30)
  mock.timers.setTime(at(6, 9))
  G.roll(game)
  G.settleDays(game, () => ({ lights }))
  assert.equal(M.stepOf(game), 'report')
  M.read(game)
  const story = M.lastReport(game)
  const text = words(M.reportPage({ game, story, crest: () => '', projectName: title, light: lights }).body)
  assert.match(text, /The Fox’s Wager/)
  assert.match(text, /Earned \+0 gold/)
  assert.match(text, /Gave up 20 gold for the entry stake/)
})

test('older saves lacking decree catch, stake, and pausedWonder fields migrate and render safely', () => {
  const { inventory, lights } = makeRealm()
  const oldSave = {
    schema: 1,
    turn: 4,
    day: '2026-10-05',
    gold: 10,
    pins: structuredClone(pins),
    plan: [],
    built: [],
    decree: { id: 'wager', turn: 4, earned: 0, at: at(5, 8) }, // pre-#83 wager without `stake`
    history: [
      { kind: 'complete', title: 'Old task', time: at(4, 14), turn: 3, day: '2026-10-04', project: 'tidepool', task: 't1', gold: 25 },
      { kind: 'ground', title: 'Ground broken', time: at(4, 10), turn: 3, day: '2026-10-04', wonder: 0, rank: 1, gold: -40 },
      {
        kind: 'turn',
        title: 'Autumn, Year 1',
        time: at(4, 23),
        turn: 3,
        day: '2026-10-04',
        gold: 10,
        tribute: 10,
        bonus: 0,
        plan: [],
        settled: true,
        decree: { id: 'tour', at: at(4, 9) }, // pre-#83 turn record without earned/cost/tracked
      },
    ],
    rise: { read: '2026-10-03', mark: 0 },
  }

  const migrated = G.migrate(structuredClone(oldSave), inventory)
  assert.equal(migrated.gold, 10)
  assert.equal(migrated.decree.id, 'wager')
  assert.equal(migrated.decree.stake, undefined, 'no retroactive stake invented')
  assert.equal(G.siteIn(migrated, 0).done, 1, 'old completion without pausedWonder still counts toward wonder')

  // Keeping or swapping pre-#83 wager neither charges nor fabricates a 20g refund.
  assert.ok(proclaim(migrated, 'wager', 0))
  assert.equal(migrated.gold, 10)
  assert.ok(proclaim(migrated, 'tour', 0))
  assert.equal(migrated.gold, 10)

  // Morning report renders the pre-#83 turn record cleanly without fabricating catch costs.
  const story = M.news(migrated, migrated.rise, { day: '2026-10-05' })
  assert.equal(story.decrees.length, 1)
  assert.equal(story.decrees[0].tracked, false)
  const html = M.reportPage({ game: migrated, story, crest: () => '', projectName: title, light: lights }).body
  assert.match(words(html), /Catch not recorded on this older turn/)

  // Malformed decrees in old/corrupt saves are dropped safely.
  const corrupt = G.migrate({ ...oldSave, decree: { id: 'nonsense', turn: 4 } }, inventory)
  assert.equal(corrupt.decree, undefined)
})

test('late work from a legacy pre-upgrade Hold the Walls day preserves wonder credit', () => {
  const { inventory, lights } = makeRealm()
  const legacySave = {
    schema: 1,
    turn: 4,
    day: '',
    dawn: at(1, 0),
    since: { day: '2026-10-01', turn: 1 },
    gold: 100,
    pins: structuredClone(pins),
    plan: [],
    built: [],
    history: [
      {
        kind: 'turn',
        title: 'Autumn, Year 1 · 2 finished',
        time: at(4, 23),
        turn: 3,
        day: '2026-10-04',
        gold: 10,
        tribute: 10,
        bonus: 0,
        plan: [],
        settled: true,
        // Pre-catch Hold the Walls turn (no `tracked` field): did not pause wonders.
        decree: { id: 'bulwark', at: at(4, 9) },
      },
      { kind: 'complete', title: 'Task 2', time: at(4, 14), turn: 3, day: '2026-10-04', project: 'tidepool', task: 'seed:2', gold: 10 },
      { kind: 'complete', title: 'Task 1', time: at(4, 11), turn: 3, day: '2026-10-04', project: 'tidepool', task: 'seed:1', gold: 10 },
      { kind: 'ground', title: 'Ground broken', time: at(4, 10), turn: 3, day: '2026-10-04', wonder: 0, rank: 1, gold: -40 },
    ],
    rise: { read: '2026-10-04', mark: 4 },
  }

  const migrated = G.migrate(structuredClone(legacySave), inventory)
  assert.equal(G.siteIn(migrated, 0).done, 2)

  // Delayed PR from that historical legacy Bulwark afternoon arrives on Oct 5.
  const arrived = applyActivity(migrated, inventory, [
    {
      kind: 'pr',
      project: 'tidepool',
      repo: 'player/tidepool',
      number: 42,
      title: 'Delayed fix',
      url: 'https://github.com/player/tidepool/pull/42',
      at: new Date(at(4, 16)).toISOString(),
      personal: true,
    },
  ])
  assert.equal(arrived.length, 1)
  assert.equal(arrived[0].turn, 3)
  assert.equal(arrived[0].day, '2026-10-04')
  assert.equal(arrived[0].pausedWonder, undefined, 'legacy Bulwark day does not pause wonder building')
  assert.equal(G.siteIn(migrated, 0).done, 3, 'late work from legacy Bulwark day completes the 3rd course')
  assert.deepEqual(G.settle(migrated).map((s) => s.wonder), [0])
  assert.equal(G.countOn(migrated, 0, '2026-10-04'), 1, 'countOn credits the completed wonder on that day')
  // Settling the legacy turn after late work keeps it marked legacy (never turns on catch tracking).
  G.settleDays(migrated, () => ({ lights }))
  assert.equal(migrated.history.find((e) => e.kind === 'turn' && e.day === '2026-10-04').decree.tracked, undefined)

  // A migrated open pre-upgrade Hold the Walls decree also keeps wonder building unpaused.
  const openLegacy = G.migrate(
    { ...structuredClone(legacySave), gold: 200, day: '2026-10-05', decree: { id: 'bulwark', turn: 4, earned: 0, at: at(5, 8) } },
    inventory,
  )
  assert.equal(openLegacy.decree.legacy, true)
  assert.equal(W.prospect(openLegacy, 3).state, 'ready')
  assert.ok(G.build(openLegacy, 3))

  // Contrast: a post-upgrade Bulwark turn (created via proclaim -> turnOver with tracked: true)
  // DOES pause wonder credit for delayed work on that day.
  const modern = makeRealm({ gold: 200 })
  assert.ok(G.build(modern.game, 0))
  assert.ok(proclaim(modern.game, 'bulwark', 0, at(5, 9)))
  mock.timers.setTime(at(6, 9))
  G.roll(modern.game)
  const lateModern = applyActivity(modern.game, modern.inventory, [
    {
      kind: 'pr',
      project: 'tidepool',
      repo: 'player/tidepool',
      number: 99,
      title: 'Evening PR under modern Bulwark',
      url: 'https://github.com/player/tidepool/pull/99',
      at: new Date(at(5, 18)).toISOString(),
      personal: true,
    },
  ])
  assert.equal(lateModern.length, 1)
  assert.equal(lateModern[0].pausedWonder, true)
  assert.equal(G.siteIn(modern.game, 0).done, 0, 'modern Bulwark turn still pauses wonder progress')
})

test('late work from a legacy pre-upgrade Grand Tour day preserves uncapped new-city bonus', () => {
  mock.timers.setTime(at(5, 10))
  const cities = ['tidepool', 'hearth', 'quarry', 'orchard', 'beacon']
  const inventory = {
    projects: cities.map((id) => ({ id, name: id, repo: `player/${id}` })),
    tasks: [],
  }
  const legacySave = {
    schema: 1,
    turn: 4,
    day: '2026-10-05',
    dawn: at(1, 0),
    since: { day: '2026-10-01', turn: 1 },
    gold: 100,
    region: 0,
    pins: [
      ['tidepool', 'hearth', 'quarry', 'orchard', 'beacon', null],
      Array(6).fill(null),
      Array(6).fill(null),
    ],
    plan: [],
    built: [],
    history: [
      {
        kind: 'turn',
        title: 'Autumn, Year 1 · 4 finished',
        time: at(4, 23),
        turn: 3,
        day: '2026-10-04',
        gold: 10,
        tribute: 10,
        bonus: 0,
        plan: [],
        settled: true,
        // Pre-catch Grand Tour turn (no `tracked` field): uncapped new-city bonus and no repeat penalty.
        decree: { id: 'tour', at: at(4, 9) },
      },
      { kind: 'complete', title: 'City 4', time: at(4, 15), turn: 3, day: '2026-10-04', project: 'orchard', task: 'seed:4', gold: 25 },
      { kind: 'complete', title: 'City 3', time: at(4, 13), turn: 3, day: '2026-10-04', project: 'quarry', task: 'seed:3', gold: 25 },
      { kind: 'complete', title: 'City 2', time: at(4, 12), turn: 3, day: '2026-10-04', project: 'hearth', task: 'seed:2', gold: 25 },
      { kind: 'complete', title: 'City 1', time: at(4, 11), turn: 3, day: '2026-10-04', project: 'tidepool', task: 'seed:1', gold: 25 },
    ],
    rise: { read: '2026-10-04', mark: 4 },
  }

  const migrated = G.migrate(structuredClone(legacySave), inventory)
  const arrived = applyActivity(migrated, inventory, [
    {
      kind: 'pr',
      project: 'beacon',
      repo: 'player/beacon',
      number: 5,
      title: 'Fifth city PR on legacy Tour day',
      url: 'https://github.com/player/beacon/pull/5',
      at: new Date(at(4, 17)).toISOString(),
      personal: true,
    },
    {
      kind: 'pr',
      project: 'beacon',
      repo: 'player/beacon',
      number: 6,
      title: 'Repeat PR on legacy Tour day',
      url: 'https://github.com/player/beacon/pull/6',
      at: new Date(at(4, 18)).toISOString(),
      personal: true,
    },
  ])
  assert.equal(arrived.length, 2)
  assert.equal(arrived[0].turn, 3)
  assert.equal(arrived[0].day, '2026-10-04')
  assert.equal(arrived[0].gold, 25, 'delayed 5th-city PR on legacy Tour day still earns 10 + 15')
  assert.equal(arrived[0].decreeGain, 15)
  assert.equal(arrived[0].decreeCost, undefined)
  assert.equal(arrived[1].gold, 10, 'repeat PR on legacy Tour day keeps normal wage without new 2g catch')
  assert.equal(arrived[1].decreeCost, undefined)

  // Migrated open pre-upgrade Grand Tour decree also stays uncapped.
  const openLegacy = G.migrate(
    {
      ...structuredClone(legacySave),
      day: '2026-10-05',
      decree: { id: 'tour', turn: 4, earned: 0, at: at(5, 8) },
      history: [
        { kind: 'complete', title: 'City 4', time: at(5, 13), turn: 4, day: '2026-10-05', project: 'orchard', task: 'open:4', gold: 25 },
        { kind: 'complete', title: 'City 3', time: at(5, 12), turn: 4, day: '2026-10-05', project: 'quarry', task: 'open:3', gold: 25 },
        { kind: 'complete', title: 'City 2', time: at(5, 11), turn: 4, day: '2026-10-05', project: 'hearth', task: 'open:2', gold: 25 },
        { kind: 'complete', title: 'City 1', time: at(5, 10), turn: 4, day: '2026-10-05', project: 'tidepool', task: 'open:1', gold: 25 },
      ],
    },
    inventory,
  )
  assert.equal(openLegacy.decree.legacy, true)
  const fifthOpen = G.payoutDetail(openLegacy, { id: 'open:5', project: 'beacon', title: 'City 5' }, at(5, 15))
  assert.equal(fifthOpen.gold, 25)
  assert.equal(fifthOpen.decreeGain, 15)

  // Contrast: a modern Grand Tour turn caps at four cities and applies the repeat-task catch.
  const modern = makeRealm({ gold: 100 })
  assert.ok(proclaim(modern.game, 'tour', 0, at(5, 9)))
  for (let i = 0; i < 4; i++) {
    G.complete(modern.game, { id: `m:${i}`, project: cities[i], title: `Modern ${i}` })
  }
  const fifthModern = G.payoutDetail(modern.game, { id: 'm:4', project: 'beacon', title: 'Modern 5th' }, at(5, 16))
  assert.equal(fifthModern.gold, 10, 'modern Tour caps bonus at four cities')
  assert.equal(fifthModern.decreeGain, 0)
  const repeatModern = G.payoutDetail(modern.game, { id: 'm:r', project: 'tidepool', title: 'Modern repeat' }, at(5, 17))
  assert.equal(repeatModern.gold, 2, 'modern Tour applies 2g repeat catch')
  assert.equal(repeatModern.decreeCost, 8)
})

test('Open the Gates dispatch bonus locks swapping and is never attributed to another decree', () => {
  const { game, lights } = makeRealm({ gold: 100 })
  assert.ok(proclaim(game, 'gates', 0, at(5, 9)))
  assert.equal(decreeLocked(game, 0), false)

  const posted = logDispatch(game, {
    title: 'Release notes',
    channel: 'blog',
    project: 'tidepool',
    now: at(5, 10),
  })
  assert.equal(posted.gold, 20)
  assert.equal(posted.event.decree, 'gates')
  assert.equal(posted.event.decreeGain, rules.gates)

  // Once Open the Gates has paid a dispatch bonus, the decree locks for the day.
  assert.equal(decreeLocked(game, 0), true)
  assert.equal(canProclaim(game, 'tour', 0).ok, false)
  assert.equal(proclaim(game, 'tour', 0, at(5, 11)), false)
  assert.equal(decree(game).id, 'gates')

  const [, councilBody] = P.councilPanel({ game, offers: describeOffers(counsel(game, {}), game, {}) })
  assert.match(words(councilBody), /Open the Gates stands until the day ends/)
  assert.match(words(councilBody), /Earned \+10 gold/)

  // Even if another decree is recorded on a turn containing a Gates dispatch receipt,
  // decreeSummary and the persisted turn record never attribute Gates's bonus to it.
  const swapped = makeRealm({ gold: 100 })
  assert.ok(proclaim(swapped.game, 'gates', 0, at(5, 9)))
  logDispatch(swapped.game, { title: 'Post', channel: 'blog', project: 'tidepool', now: at(5, 10) })
  swapped.game.decree = { id: 'tour', turn: swapped.game.turn, earned: 0, at: at(5, 11), tracked: true }

  const openSummary = G.decreeSummary(swapped.game, G.slotFor(swapped.game))
  assert.equal(openSummary.id, 'tour')
  assert.equal(openSummary.earned, 0, 'Gates dispatch bonus is not attributed to Tour')

  const rec = G.closeDay(swapped.game, () => ({ lights: swapped.lights }))
  assert.equal(rec.decree.id, 'tour')
  assert.equal(rec.decree.earned, 0, 'closing the day persists 0 earned for Tour')
})
