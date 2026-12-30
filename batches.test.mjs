import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { applyActivity } from './public/arrivals.mjs'
import {
  BATCH_GAP,
  COURT_MIN_BATCHES,
  DAILY_VERDICT_CAP,
  dailyBatches,
  findBatch,
  groupPulls,
  isDayJudged,
  isJudgingDone,
  isTeammateBatchJudged,
  judgeBatch,
  judgeTeammateBatch,
  linkedTasks,
  openBatches,
  settleBatches,
  syncBatches,
  teammateBatches,
  tidyBatches,
  tidyVerdicts,
  verdictPayout,
  verdictsOnDay,
} from './public/batches.mjs'
import { canSwapBatch, swapBatch } from './public/breakthrough-rules.mjs'
import { counsel, decreeEarnedCount, decreeLocked, describeDecreeSummary, freshCounsel, proclaim } from './public/decrees.mjs'
import { buildWeeklyReport, enablePlayReport } from './public/play-report.mjs'
import { rules } from './public/rules.mjs'
import { standingOn } from './public/upkeep.mjs'

const at = (date, hour = 12, minute = 0, second = 0, month = 3) =>
  +new Date(2026, month - 1, date, hour, minute, second)
const iso = (...args) => new Date(at(...args)).toISOString()

mock.timers.enable({ apis: ['Date'], now: at(9, 15) })

const ghRepo = (id) => `player/${id}`

function prEvent(project, number, timestamp, extra = {}) {
  const repo = extra.repo ?? ghRepo(project)
  const host = extra.host
  const url =
    extra.url ??
    (host === 'azure'
      ? `https://dev.azure.com/fjord/tide%20pool/_git/${project}/pullrequest/${number}`
      : `https://github.com/${repo}/pull/${number}`)
  return {
    kind: 'pr',
    project,
    repo,
    number,
    title: `PR #${number}`,
    url,
    at: typeof timestamp === 'string' ? timestamp : new Date(timestamp).toISOString(),
    personal: true,
    ...(host ? { host } : {}),
    ...extra,
  }
}

function realm() {
  const projects = [
    { id: 'tidepool', name: 'Tidepool', repo: ghRepo('tidepool') },
    { id: 'moth', name: 'Moth', repo: ghRepo('moth') },
    {
      id: 'quay',
      name: 'Quay',
      repo: '',
      host: {
        kind: 'azure',
        name: 'Azure DevOps',
        key: 'dev.azure.com/fjord/tide%20pool/quay',
        reads: true,
      },
    },
  ]
  const inventory = { projects, tasks: [] }
  const game = G.initial(inventory)
  return { inventory, game }
}

test('groups a stack in one project into one batch and separates different projects', () => {
  const groups = groupPulls([
    prEvent('tidepool', 12, iso(9, 10, 1, 20)),
    prEvent('tidepool', 10, iso(9, 10, 0, 0)),
    prEvent('tidepool', 11, iso(9, 10, 0, 35)),
    prEvent('moth', 3, iso(9, 10, 0, 50)),
  ])
  assert.equal(groups.length, 2)
  const tidepool = groups.find((g) => g.project === 'tidepool')
  const moth = groups.find((g) => g.project === 'moth')
  assert.deepEqual(
    tidepool.prs.map((p) => p.number),
    [10, 11, 12],
  )
  assert.deepEqual(
    moth.prs.map((p) => p.number),
    [3],
  )
})

test('chains a long sequence when each PR merges within ten minutes of the last', () => {
  const events = [
    prEvent('tidepool', 1, iso(9, 10, 0, 0)),
    prEvent('tidepool', 2, iso(9, 10, 8, 0)),
    prEvent('tidepool', 3, iso(9, 10, 17, 0)),
    prEvent('tidepool', 4, iso(9, 10, 27, 0)), // exact 10-minute gap stays in chain
    prEvent('tidepool', 5, iso(9, 10, 35, 0)),
    prEvent('tidepool', 6, iso(9, 10, 45, 1)), // 10m01s later starts a new batch
  ]
  assert.equal(BATCH_GAP, 10 * 60 * 1000)
  const groups = groupPulls(events)
  assert.equal(groups.length, 2)
  assert.deepEqual(
    groups[0].prs.map((p) => p.number),
    [1, 2, 3, 4, 5],
  )
  assert.deepEqual(
    groups[1].prs.map((p) => p.number),
    [6],
  )
})

test('a merge stack crossing 4 a.m. stays one batch on the new day, while a wider gap splits', () => {
  // 3:55 a.m. (Monday) + 4:03 a.m. (Tuesday): 8 minutes apart -> one batch on Tuesday.
  const crossed = groupPulls([
    prEvent('tidepool', 20, iso(10, 3, 55, 0)),
    prEvent('tidepool', 21, iso(10, 4, 3, 0)),
  ])
  assert.equal(crossed.length, 1)
  assert.deepEqual(
    crossed[0].prs.map((p) => p.number),
    [20, 21],
  )
  assert.equal(crossed[0].day, '2026-03-10')

  // 3:54 a.m. (Monday) + 4:06 a.m. (Tuesday): 12 minutes apart -> two batches on separate days.
  const split = groupPulls([
    prEvent('tidepool', 30, iso(10, 3, 54, 0)),
    prEvent('tidepool', 31, iso(10, 4, 6, 0)),
  ])
  assert.equal(split.length, 2)
  assert.deepEqual(
    split.map((g) => [g.day, g.prs.map((p) => p.number)]),
    [
      ['2026-03-09', [30]],
      ['2026-03-10', [31]],
    ],
  )
})

test('running across 4 a.m. waits for the ten-minute grouping window before settling a batch', () => {
  mock.timers.setTime(at(10, 3, 56, 0))
  const { inventory, game } = realm()
  syncBatches(game, inventory, [
    prEvent('tidepool', 20, iso(10, 3, 55, 0)),
    prEvent('moth', 40, iso(10, 3, 55, 0)),
  ])
  assert.equal(openBatches(game).length, 2)

  // At 4:00 a.m. the day rolls over, but both batches are still inside their 10-minute window.
  mock.timers.setTime(at(10, 4, 0, 0))
  G.roll(game)
  assert.equal(openBatches(game).length, 2)

  // A follow-up PR in Tidepool at 4:03 a.m. extends PR #20 into one open batch on the new day.
  mock.timers.setTime(at(10, 4, 3, 30))
  syncBatches(game, inventory, [prEvent('tidepool', 21, iso(10, 4, 3, 0))])
  G.roll(game)
  const tideBatch = openBatches(game).find((b) => b.project === 'tidepool')
  assert.ok(tideBatch)
  assert.deepEqual(
    tideBatch.prs.map((p) => p.number),
    [20, 21],
  )
  assert.equal(tideBatch.day, '2026-03-10')

  // At 4:05:00 (exact 10-minute boundary) Moth is still inside the window; at 4:05:01 it settles.
  mock.timers.setTime(at(10, 4, 5, 0))
  G.roll(game)
  assert.equal(game.batches.find((b) => b.project === 'moth').status, 'open')

  mock.timers.setTime(at(10, 4, 5, 1))
  G.roll(game)
  assert.equal(game.batches.find((b) => b.project === 'moth').status, 'light_accept')
  assert.equal(findBatch(game, tideBatch.id).status, 'open')
})

test('unjudged batches settle overnight as light accepts and pay exact existing merge gold', () => {
  mock.timers.setTime(at(9, 15, 0))
  const { inventory, game } = realm()
  const before = game.gold
  const events = [
    prEvent('tidepool', 10, iso(9, 11, 0)),
    prEvent('tidepool', 11, iso(9, 11, 4)),
    prEvent('moth', 4, iso(9, 14, 0)),
  ]
  const awarded = applyActivity(game, inventory, events)
  assert.equal(awarded.length, 3)
  const mergeGold = game.gold - before
  assert.equal(mergeGold, 30) // 10 + 10 + 10, identical to merge pay today
  assert.equal(openBatches(game).length, 2)

  // Judge moth's batch, leave tidepool's stack unjudged.
  const mothBatch = openBatches(game).find((b) => b.project === 'moth')
  const tideBatch = openBatches(game).find((b) => b.project === 'tidepool')
  assert.ok(judgeBatch(game, mothBatch.id, 'accept'))
  assert.equal(
    game.gold,
    before + mergeGold + rules.verdict,
    'judging pays the small immediate verdict reward once',
  )
  assert.deepEqual(
    openBatches(game).map((b) => b.id),
    [tideBatch.id],
  )

  // At 3:30 a.m. next calendar morning, it is still Monday — nothing settles yet.
  mock.timers.setTime(at(10, 3, 30))
  G.roll(game)
  assert.equal(findBatch(game, tideBatch.id).status, 'open')

  // After 4 a.m., Monday settles overnight: unjudged batch becomes a light accept.
  mock.timers.setTime(at(10, 9, 0))
  G.roll(game)
  const settledGold = game.gold
  const known = new Map(inventory.projects.map((p) => [p.id, p]))
  const nights = G.settleDays(game, (day) =>
    standingOn(game, day, { survey: null, projects: known, viewer: 'player', posture: new Map() }),
  )
  assert.equal(nights.length, 1)
  assert.equal(findBatch(game, tideBatch.id).status, 'light_accept')
  assert.equal(findBatch(game, mothBatch.id).status, 'judged')
  assert.equal(findBatch(game, mothBatch.id).verdict, 'accept')
  assert.equal(openBatches(game).length, 0)
  // Overnight settlement only adds normal turn tribute, never altering merge gold.
  assert.equal(game.gold - settledGold, nights[0].caravans + nights[0].bonus)

  // Replaying the same activity journal after reload never duplicates or reopens settled batches.
  const reloaded = G.migrate(JSON.parse(JSON.stringify(game)), inventory)
  applyActivity(reloaded, inventory, events)
  settleBatches(reloaded, G.slotFor(reloaded).day)
  assert.equal(reloaded.batches.length, 2)
  assert.equal(findBatch(reloaded, tideBatch.id).status, 'light_accept')
  assert.equal(findBatch(reloaded, mothBatch.id).status, 'judged')
  assert.equal(reloaded.gold, game.gold)
})

test('late-arriving PR joins an open batch, bridges gaps, and never mutates judged or settled batches', () => {
  mock.timers.setTime(at(9, 15, 0))
  const { inventory, game } = realm()

  // PR #1 and PR #3 arrive first (14 min apart -> 2 open batches).
  syncBatches(game, inventory, [
    prEvent('tidepool', 1, iso(9, 10, 0)),
    prEvent('tidepool', 3, iso(9, 10, 14)),
  ])
  assert.equal(openBatches(game).length, 2)

  // PR #2 at 10:07 arrives and bridges both open batches into one.
  syncBatches(game, inventory, [prEvent('tidepool', 2, iso(9, 10, 7))])
  assert.equal(openBatches(game).length, 1)
  assert.deepEqual(
    openBatches(game)[0].prs.map((p) => p.number),
    [1, 2, 3],
  )

  // Once judged, a later PR #4 at 10:18 starts its own batch instead of altering the verdict.
  const firstId = openBatches(game)[0].id
  assert.ok(judgeBatch(game, firstId, 'problem'))
  syncBatches(game, inventory, [prEvent('tidepool', 4, iso(9, 10, 18))])
  assert.equal(game.batches.length, 2)
  assert.deepEqual(
    findBatch(game, firstId).prs.map((p) => p.number),
    [1, 2, 3],
  )
  assert.deepEqual(
    openBatches(game).map((b) => b.prs.map((p) => p.number)),
    [[4]],
  )
})

test('multi-host projects batch identically and stay isolated by host', () => {
  mock.timers.setTime(at(9, 15, 0))
  const { inventory, game } = realm()
  const azureEvents = [
    prEvent('quay', 7, iso(9, 12, 0), { host: 'azure', repo: 'fjord/tide pool/quay' }),
    prEvent('quay', 8, iso(9, 12, 5), { host: 'azure', repo: 'fjord/tide pool/quay' }),
    // Mismatched host for a GitHub project is ignored.
    prEvent('tidepool', 9, iso(9, 12, 1), { host: 'azure', repo: ghRepo('tidepool') }),
  ]
  const goldBefore = game.gold
  applyActivity(game, inventory, azureEvents)
  // Azure merge pay remains guarded until #87, while the batch still reaches the review desk.
  assert.equal(game.gold, goldBefore)
  const open = openBatches(game)
  assert.equal(open.length, 1)
  assert.equal(open[0].project, 'quay')
  assert.equal(open[0].host, 'azure')
  assert.deepEqual(
    open[0].prs.map((p) => p.number),
    [7, 8],
  )
})

test('save migration preserves older saves and strips any diff or body data from batches', () => {
  const { inventory, game } = realm()
  delete game.batches
  const migratedOld = G.migrate(game, inventory)
  assert.deepEqual(migratedOld.batches, [])

  migratedOld.batches = [
    {
      id: 'github:player/tidepool#5',
      project: 'tidepool',
      host: 'github',
      repo: 'player/tidepool',
      day: '2026-03-09',
      firstAt: at(9, 10, 0),
      lastAt: at(9, 10, 0),
      status: 'open',
      files: [{ path: 'secret.py', patch: '+SECRET=1' }],
      diff: '@@ -1 +1 @@\n+leak',
      checks: { state: 'passed' },
      prs: [
        {
          number: 5,
          title: 'Ship it',
          url: 'https://github.com/player/tidepool/pull/5',
          at: iso(9, 10, 0),
          body: 'Long PR body',
          patch: '+diff',
        },
      ],
    },
  ]
  const clean = tidyBatches(migratedOld.batches)
  assert.equal(clean.length, 1)
  const json = JSON.stringify(clean)
  assert.doesNotMatch(json, /patch|diff|SECRET|Long PR body|files|checks/)
  assert.deepEqual(Object.keys(clean[0].prs[0]).sort(), ['at', 'number', 'title', 'url'])
})

test('linkedTasks combines local tickets, receipts, and host-reported issues without duplicates', () => {
  mock.timers.setTime(at(9, 15, 0))
  const { inventory, game } = realm()
  const ticket = {
    id: 'local:tidepool/loop/01',
    project: 'tidepool',
    source: 'local',
    title: 'Wire batching',
    ref: '.scratch/loop/issues/01.md',
    status: 'todo',
    blockedBy: [],
    checklist: [{ text: 'Group within ten minutes', done: false }],
  }
  const ghIssue = {
    id: 'gh:player/tidepool#91',
    project: 'tidepool',
    source: 'github',
    title: 'Bring every merged batch to the review desk',
    ref: '#91',
    url: 'https://github.com/player/tidepool/issues/91',
    status: 'todo',
    blockedBy: [],
    checklist: [{ text: 'Test a stack', done: true }],
  }
  inventory.tasks.push(ticket, ghIssue)

  const pr = prEvent('tidepool', 10, iso(9, 12, 0))
  const snapshot = {
    id: ticket.id,
    project: 'tidepool',
    repo: ghRepo('tidepool'),
    ref: ticket.ref,
    pr: 10,
    done: true,
    checklist: [{ text: 'Group within ten minutes', done: true }],
  }
  applyActivity(game, inventory, [pr], [snapshot])
  const { tasks } = G.catalog(inventory, game)
  const batch = openBatches(game)[0]

  const linked = linkedTasks(batch, {
    game,
    inventory,
    tasks,
    tickets: [snapshot],
    hostLinked: [
      {
        id: 'gh:player/tidepool#91',
        ref: '#91',
        title: 'Bring every merged batch to the review desk',
        url: 'https://github.com/player/tidepool/issues/91',
        checklist: [{ text: 'Test a stack', done: false }],
        prs: [10],
      },
      {
        id: 'gh:player/tidepool#99',
        ref: '#99',
        title: 'Closed upstream issue',
        url: 'https://github.com/player/tidepool/issues/99',
        checklist: [{ text: 'Handle large batches', done: false }],
        prs: [10],
      },
    ],
  })

  assert.equal(linked.length, 3)
  const localHit = linked.find((t) => t.id === ticket.id)
  assert.equal(localHit.inMeridian, true)
  assert.equal(localHit.checklist[0].done, true)
  const ghHit = linked.find((t) => t.id === ghIssue.id)
  assert.equal(ghHit.inMeridian, true)
  assert.equal(ghHit.checklist[0].done, true, 'keeps Meridian tick state over host copy')
  const closedHit = linked.find((t) => t.id === 'gh:player/tidepool#99')
  assert.equal(closedHit.inMeridian, false)
  assert.equal(closedHit.checklist[0].text, 'Handle large batches')
})

test('dailyBatches offers riskiest first, then another risky city, then deterministic random from the rest', () => {
  mock.timers.setTime(at(10, 10, 0))
  const projects = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((id) => ({
    id,
    name: id,
    repo: ghRepo(id),
  }))
  const inventory = { projects, tasks: [] }
  const game = G.initial(inventory)

  // Build 32 open batches: two huge risky ones in alpha, one risky in beta, and 29 smaller batches.
  const open = [
    {
      id: 'gh:player/alpha#1',
      project: 'alpha',
      host: 'github',
      repo: 'player/alpha',
      day: '2026-03-10',
      firstAt: at(10, 9, 0),
      lastAt: at(10, 9, 5),
      status: 'open',
      prs: [
        { number: 1, title: 'Harden OAuth permissions', url: '', at: iso(10, 9, 0) },
        { number: 2, title: 'Rotate session tokens', url: '', at: iso(10, 9, 3) },
        { number: 3, title: 'Add RBAC checks', url: '', at: iso(10, 9, 5) },
      ],
    },
    {
      id: 'gh:player/alpha#4',
      project: 'alpha',
      host: 'github',
      repo: 'player/alpha',
      day: '2026-03-10',
      firstAt: at(10, 8, 0),
      lastAt: at(10, 8, 4),
      status: 'open',
      prs: [
        { number: 4, title: 'Update database schema migration', url: '', at: iso(10, 8, 0) },
        { number: 5, title: 'Add index migration', url: '', at: iso(10, 8, 4) },
      ],
    },
    {
      id: 'gh:player/beta#10',
      project: 'beta',
      host: 'github',
      repo: 'player/beta',
      day: '2026-03-10',
      firstAt: at(10, 9, 10),
      lastAt: at(10, 9, 12),
      status: 'open',
      prs: [
        { number: 10, title: 'Update release workflow', url: '', at: iso(10, 9, 10) },
      ],
    },
  ]
  for (let n = 0; n < 29; n++) {
    const city = ['gamma', 'delta', 'epsilon'][n % 3]
    open.push({
      id: `gh:player/${city}#${100 + n}`,
      project: city,
      host: 'github',
      repo: `player/${city}`,
      day: '2026-03-10',
      firstAt: at(10, 7, n),
      lastAt: at(10, 7, n),
      status: 'open',
      prs: [{ number: 100 + n, title: `Docs: tidy note ${n}`, url: '', at: iso(10, 7, n) }],
    })
  }
  game.batches = open

  const slate1 = dailyBatches(game, openBatches(game), { day: '2026-03-10' })
  assert.equal(slate1.offered.length, DAILY_VERDICT_CAP)
  assert.equal(slate1.offered[0].batch.id, 'gh:player/alpha#1', 'riskiest batch first')
  assert.equal(slate1.offered[0].reason, 'riskiest')
  assert.equal(slate1.offered[1].batch.id, 'gh:player/beta#10', 'riskiest batch from a different city second')
  assert.equal(slate1.offered[1].reason, 'other-city')
  assert.equal(slate1.offered[2].reason, 'random')
  assert.notEqual(slate1.offered[2].batch.id, 'gh:player/alpha#1')
  assert.notEqual(slate1.offered[2].batch.id, 'gh:player/beta#10')

  // Same day gives the exact same deterministic random 3rd batch.
  const slateRepeat = dailyBatches(game, openBatches(game), { day: '2026-03-10' })
  assert.deepEqual(
    slateRepeat.offeredBatches.map((b) => b.id),
    slate1.offeredBatches.map((b) => b.id),
  )

  // Different days pick different random 3rd batches across the remaining pool.
  const randomPicks = new Set()
  for (let d = 10; d < 25; d++) {
    const dayStr = `2026-03-${String(d).padStart(2, '0')}`
    randomPicks.add(dailyBatches(game, openBatches(game), { day: dayStr }).offered[2].batch.id)
  }
  assert.ok(randomPicks.size >= 4, 'random third slot varies deterministically across days')

  // Judging slot 1 keeps slot 2 (beta) and the same deterministic slot 3 in place.
  const thirdId = slate1.offered[2].batch.id
  assert.ok(judgeBatch(game, 'gh:player/alpha#1', 'accept', { day: '2026-03-10' }))
  assert.equal(isDayJudged(game, '2026-03-10'), true)
  assert.equal(isJudgingDone(game, '2026-03-10'), false)
  const after1 = dailyBatches(game, openBatches(game), { day: '2026-03-10' })
  assert.deepEqual(
    after1.offeredBatches.map((b) => b.id),
    ['gh:player/beta#10', thirdId],
  )

  // Judging slot 2 leaves slot 3; judging slot 3 finishes daily judging.
  assert.ok(judgeBatch(game, 'gh:player/beta#10', 'problem', { day: '2026-03-10' }))
  assert.ok(judgeBatch(game, thirdId, 'accept', { day: '2026-03-10' }))
  assert.equal(isJudgingDone(game, '2026-03-10'), true)
  const after3 = dailyBatches(game, openBatches(game), { day: '2026-03-10' })
  assert.equal(after3.done, true)
  assert.equal(after3.offered.length, 0)
  assert.equal(after3.extra.length, 29, 'extra batches remain openable voluntarily')

  // Opening and judging a 4th batch still works, but pays 0 extra gold.
  const goldBefore4th = game.gold
  const fourth = judgeBatch(game, after3.extra[0].id, 'accept', { day: '2026-03-10' })
  assert.ok(fourth)
  assert.equal(fourth.verdictGold, 0)
  assert.equal(game.gold, goldBefore4th)

  // Missed days have zero penalty and break no streak.
  const goldBeforeQuiet = game.gold
  mock.timers.setTime(at(14, 10, 0))
  G.roll(game)
  assert.equal(game.gold, goldBeforeQuiet)
  assert.equal(isDayJudged(game, '2026-03-14'), false)
})

test('single-city queue falls back cleanly when no different city exists and preserves Distillation swap', () => {
  mock.timers.setTime(at(10, 10, 0))
  const { inventory, game } = realm()
  game.breakthroughs.completed.distillation = {
    day: '2026-03-09',
    turn: 1,
    time: 1,
    seen: true,
    unlock: 'swap_batch',
    set: 'golden',
  }
  game.batches = [
    {
      id: 'b1',
      project: 'tidepool',
      host: 'github',
      repo: 'player/tidepool',
      day: '2026-03-10',
      firstAt: at(10, 9),
      lastAt: at(10, 9, 5),
      status: 'open',
      prs: [
        { number: 1, title: 'Auth change', url: '', at: iso(10, 9) },
        { number: 2, title: 'Token check', url: '', at: iso(10, 9, 5) },
      ],
    },
    {
      id: 'b2',
      project: 'tidepool',
      host: 'github',
      repo: 'player/tidepool',
      day: '2026-03-10',
      firstAt: at(10, 8),
      lastAt: at(10, 8),
      status: 'open',
      prs: [{ number: 3, title: 'Refactor', url: '', at: iso(10, 8) }],
    },
    {
      id: 'b3',
      project: 'tidepool',
      host: 'github',
      repo: 'player/tidepool',
      day: '2026-03-10',
      firstAt: at(10, 7),
      lastAt: at(10, 7),
      status: 'open',
      prs: [{ number: 4, title: 'Docs: typo', url: '', at: iso(10, 7) }],
    },
    {
      id: 'b4',
      project: 'moth',
      host: 'github',
      repo: 'player/moth',
      day: '2026-03-10',
      firstAt: at(10, 6),
      lastAt: at(10, 6),
      status: 'open',
      prs: [{ number: 5, title: 'Small fix', url: '', at: iso(10, 6) }],
    },
  ]

  // Single-city subset falls back to 'risky' for slot 2.
  const singleCity = dailyBatches(
    game,
    game.batches.filter((b) => b.project === 'tidepool'),
    { day: '2026-03-10' },
  )
  assert.equal(singleCity.offered[0].batch.id, 'b1')
  assert.equal(singleCity.offered[1].reason, 'risky')

  // Distillation swap moves b1 (riskiest) out of today's offered slate and blocks skipping riskiest tomorrow.
  const sw = swapBatch(game, 'b1', openBatches(game), { day: '2026-03-10' })
  assert.equal(sw.ok, true)
  assert.equal(sw.isRiskiest, true)
  const afterSwap = dailyBatches(game, openBatches(game), { day: '2026-03-10' })
  assert.equal(afterSwap.offered.some((o) => o.batch.id === 'b1'), false)
  assert.equal(afterSwap.offered[0].batch.id, 'b2')

  // Tomorrow: cannot skip the riskiest batch two days in a row.
  const nextDayCheck = canSwapBatch(game, 'b1', openBatches(game), { day: '2026-03-11' })
  assert.equal(nextDayCheck.ok, false)
  assert.match(nextDayCheck.reason, /two days in a row/)
  assert.ok(inventory)
})

test('teammate merged change fallback counts as day verdict and stays strictly private/local', () => {
  mock.timers.setTime(at(10, 12, 0))
  const projects = [
    { id: 'shared-app', name: 'Shared App', repo: 'team/shared-app' },
    { id: 'foreign-lib', name: 'Foreign Lib', repo: 'upstream/foreign-lib' },
  ]
  const inventory = {
    projects,
    tasks: [],
    portfolio: {
      stances: { 'team/shared-app': 'allied', 'upstream/foreign-lib': 'foreign' },
      watchports: [{ repo: 'upstream/watched', name: 'Watched' }],
    },
  }
  const game = G.initial(inventory)

  const teamEvents = [
    {
      kind: 'pr',
      project: 'shared-app',
      repo: 'team/shared-app',
      number: 42,
      title: 'Fix auth retry',
      url: 'https://github.com/team/shared-app/pull/42',
      at: iso(10, 11, 0),
      personal: false,
      author: 'teammate-secret-handle',
    },
    {
      kind: 'pr',
      project: 'foreign-lib',
      repo: 'upstream/foreign-lib',
      number: 77,
      title: 'Foreign upstream PR',
      url: 'https://github.com/upstream/foreign-lib/pull/77',
      at: iso(10, 11, 5),
      personal: false,
    },
    {
      kind: 'pr',
      project: 'watchport:upstream/watched',
      repo: 'upstream/watched',
      number: 88,
      title: 'Watchport PR',
      url: 'https://github.com/upstream/watched/pull/88',
      at: iso(10, 11, 10),
      personal: false,
    },
  ]

  const teamOpen = teammateBatches(teamEvents, inventory, game)
  assert.equal(teamOpen.length, 1, 'excludes foreign and watchport projects')
  assert.equal(teamOpen[0].project, 'shared-app')
  assert.equal(teamOpen[0].teammate, true)
  assert.doesNotMatch(JSON.stringify(teamOpen), /teammate-secret-handle/, 'strips author identity')

  // When no personal batches are waiting, dailyBatches offers the teammate change.
  const slate = dailyBatches(game, openBatches(game), { day: '2026-03-10', teammateList: teamOpen })
  assert.equal(slate.source, 'teammate')
  assert.equal(slate.offered.length, 1)
  assert.equal(slate.offered[0].batch.id, teamOpen[0].id)

  // Judging it counts as the day's verdict and pays the small immediate gold,
  // while NEVER entering game.batches, game.history, playReport, or storing author info.
  enablePlayReport(game)
  const goldBefore = game.gold
  const judged = judgeTeammateBatch(game, teamOpen[0], 'problem', { day: '2026-03-10' })
  assert.ok(judged)
  assert.equal(judged.verdictGold, rules.verdict)
  assert.equal(game.gold, goldBefore + rules.verdict)
  assert.equal(isDayJudged(game, '2026-03-10'), true)
  assert.equal(game.batches.length, 0, 'never enters game.batches')
  assert.equal(game.history.length, 0, 'never enters game.history / play reports')
  assert.equal(
    buildWeeklyReport(game, '', '2026-03-10').verdictsGiven.total,
    0,
    'never enters weekly play report',
  )
  assert.doesNotMatch(JSON.stringify(game), /teammate-secret-handle/)

  // Cannot be judged or paid twice, even after save migration/reload.
  const reloaded = G.migrate(JSON.parse(JSON.stringify(game)), inventory)
  assert.equal(judgeTeammateBatch(reloaded, teamOpen[0], 'accept', { day: '2026-03-10' }), null)
  assert.equal(teammateBatches(teamEvents, inventory, reloaded).length, 0)
  assert.equal(reloaded.gold, game.gold)

  // When personal work IS waiting, personal batches take priority over teammate batches.
  syncBatches(reloaded, inventory, [
    prEvent('shared-app', 50, iso(10, 11, 30), { repo: 'team/shared-app', personal: true }),
  ])
  const teamEvents2 = [
    {
      kind: 'pr',
      project: 'shared-app',
      repo: 'team/shared-app',
      number: 51,
      title: 'Teammate follow-up',
      url: 'https://github.com/team/shared-app/pull/51',
      at: iso(10, 11, 35),
      personal: false,
    },
  ]
  const personalFirst = dailyBatches(reloaded, openBatches(reloaded), {
    day: '2026-03-10',
    teammateList: teammateBatches(teamEvents2, inventory, reloaded),
  })
  assert.equal(personalFirst.source, 'personal')
  assert.equal(personalFirst.offered[0].batch.prs[0].number, 50)
})

test('teammate verdict remembers judged PRs when the bounded journal trims the first PR', () => {
  mock.timers.setTime(at(10, 14, 0))
  const inventory = {
    projects: [{ id: 'app', name: 'App', repo: 'team/app' }],
    tasks: [],
    portfolio: { stances: { 'team/app': 'allied' } },
  }
  const game = G.initial(inventory)

  // PRs #1-#5 merge two minutes apart and form one teammate batch.
  const firstFive = [1, 2, 3, 4, 5].map((n) => ({
    kind: 'pr',
    project: 'app',
    repo: 'team/app',
    number: n,
    title: `Shared PR #${n}`,
    url: `https://github.com/team/app/pull/${n}`,
    at: iso(10, 10, n * 2),
    personal: false,
  }))
  const initialBatches = teammateBatches(firstFive, inventory, game)
  assert.equal(initialBatches.length, 1)
  assert.equal(initialBatches[0].id, 'teammate:github:team/app#1')
  assert.deepEqual(
    initialBatches[0].prs.map((p) => p.number),
    [1, 2, 3, 4, 5],
  )

  // Player judges the 5-PR batch and saves/reloads.
  const goldBefore = game.gold
  const judged = judgeTeammateBatch(game, initialBatches[0], 'accept', { day: '2026-03-10' })
  assert.ok(judged)
  assert.equal(game.gold, goldBefore + rules.verdict)
  const reloaded = G.migrate(JSON.parse(JSON.stringify(game)), inventory)

  // Later, an unrelated PR #6 arrives and _bound_teammates trims PR #1,
  // leaving #2-#6 in the journal.
  const trimmedWithNew = [
    ...firstFive.slice(1),
    {
      kind: 'pr',
      project: 'app',
      repo: 'team/app',
      number: 6,
      title: 'Later unrelated PR #6',
      url: 'https://github.com/team/app/pull/6',
      at: iso(10, 12, 0),
      personal: false,
    },
  ]
  const afterTrim = teammateBatches(trimmedWithNew, inventory, reloaded)
  assert.equal(afterTrim.length, 1, 'already-judged #2-#5 are not re-offered under #2')
  assert.equal(afterTrim[0].id, 'teammate:github:team/app#6')
  assert.deepEqual(
    afterTrim[0].prs.map((p) => p.number),
    [6],
  )

  // Even if only trimmed PRs #2-#5 are present or regrouped manually, they are
  // treated as already judged and never earn another verdict payment.
  assert.equal(teammateBatches(firstFive.slice(1), inventory, reloaded).length, 0)
  const manualRegroup = {
    ...initialBatches[0],
    id: 'teammate:github:team/app#2',
    prs: initialBatches[0].prs.slice(1),
  }
  assert.equal(judgeTeammateBatch(reloaded, manualRegroup, 'accept', { day: '2026-03-10' }), null)
  assert.equal(reloaded.gold, goldBefore + rules.verdict)
  const slateManual = dailyBatches(reloaded, [], {
    day: '2026-03-10',
    teammateList: [manualRegroup],
  })
  assert.equal(slateManual.offered.length, 0)
})

test('Azure teammate verdicts survive repository rename and recognize legacy saved keys', () => {
  mock.timers.setTime(at(10, 12, 0))
  const makeInventory = (repoKey) => ({
    projects: [
      {
        id: 'harbor',
        name: 'Harbor',
        host: { kind: 'azure', key: repoKey },
      },
      {
        id: 'other-org',
        name: 'Other Org',
        host: { kind: 'azure', key: 'dev.azure.com/fabrikam/web/app' },
      },
    ],
    tasks: [],
    portfolio: { stances: { harbor: 'allied', 'other-org': 'allied' } },
  })

  const oldRepo = 'dev.azure.com/contoso/web/old-repo'
  const newRepo = 'dev.azure.com/contoso/web/new-repo'
  const oldInv = makeInventory(oldRepo)
  const newInv = makeInventory(newRepo)
  const game = G.initial(oldInv)

  const oldEvent = {
    host: 'azure',
    kind: 'pr',
    project: 'harbor',
    repo: oldRepo,
    number: 7,
    title: 'Fix harbor lock',
    url: 'https://dev.azure.com/contoso/web/_git/old-repo/pullrequest/7',
    at: iso(10, 9, 0),
    personal: false,
  }
  const initial = teammateBatches([oldEvent], oldInv, game)
  assert.equal(initial.length, 1)

  const goldBefore = game.gold
  const judged = judgeTeammateBatch(game, initial[0], 'accept', { day: '2026-03-10' })
  assert.ok(judged)
  assert.equal(game.gold, goldBefore + rules.verdict)
  assert.deepEqual(game.verdicts.days['2026-03-10'][0].prs, ['azure:dev.azure.com/contoso#7'])

  // After renaming the Azure repo while PR #7 remains in the polling window,
  // it must not be offered again or earn a second verdict payment.
  const renamedEvent = {
    ...oldEvent,
    repo: newRepo,
    url: 'https://dev.azure.com/contoso/web/_git/new-repo/pullrequest/7',
  }
  const reloaded = G.migrate(JSON.parse(JSON.stringify(game)), newInv)
  assert.equal(teammateBatches([renamedEvent], newInv, reloaded).length, 0)
  const renamedCandidate = {
    ...initial[0],
    id: `teammate:azure:${newRepo}#7`,
    repo: newRepo,
  }
  assert.equal(isTeammateBatchJudged(reloaded, renamedCandidate), true)
  assert.equal(isTeammateBatchJudged(reloaded, `teammate:azure:${newRepo}#7`), true)
  assert.equal(judgeTeammateBatch(reloaded, renamedCandidate, 'accept', { day: '2026-03-10' }), null)
  assert.equal(reloaded.gold, goldBefore + rules.verdict)

  // Same PR number in a different Azure organization is distinct and still offered.
  const otherOrgEvent = {
    host: 'azure',
    kind: 'pr',
    project: 'other-org',
    repo: 'dev.azure.com/fabrikam/web/app',
    number: 7,
    title: 'Other org PR #7',
    url: 'https://dev.azure.com/fabrikam/web/_git/app/pullrequest/7',
    at: iso(10, 9, 30),
    personal: false,
  }
  assert.equal(teammateBatches([otherOrgEvent], newInv, reloaded).length, 1)

  // Legacy saves that stored full repo-qualified keys (in `prs` or only `id`)
  // still recognize PR #7 after rename, both before and after G.migrate.
  for (const legacyEntry of [
    {
      id: `teammate:azure:${oldRepo}#7`,
      project: 'harbor',
      verdict: 'accept',
      gold: rules.verdict,
      at: at(10, 10, 0),
      teammate: true,
      prs: [`azure:${oldRepo}#7`],
    },
    {
      id: `teammate:azure:${oldRepo}#7`,
      project: 'harbor',
      verdict: 'accept',
      gold: rules.verdict,
      at: at(10, 10, 0),
      teammate: true,
    },
  ]) {
    const legacy = G.initial(newInv)
    legacy.verdicts = { days: { '2026-03-10': [legacyEntry] } }
    assert.equal(teammateBatches([renamedEvent], newInv, legacy).length, 0)
    assert.equal(judgeTeammateBatch(legacy, renamedCandidate, 'accept', { day: '2026-03-10' }), null)

    const migratedLegacy = G.migrate(JSON.parse(JSON.stringify(legacy)), newInv)
    assert.equal(teammateBatches([renamedEvent], newInv, migratedLegacy).length, 0)
    assert.equal(judgeTeammateBatch(migratedLegacy, renamedCandidate, 'accept', { day: '2026-03-10' }), null)
    if (legacyEntry.prs) {
      assert.deepEqual(migratedLegacy.verdicts.days['2026-03-10'][0].prs, [
        'azure:dev.azure.com/contoso#7',
      ])
    }
  }
})

test('both verdicts pay the same small amount, and accepting everything never earns more than careful judging', () => {
  mock.timers.setTime(at(10, 10, 0))
  const makeWorld = (useCourt = false) => {
    const { inventory, game } = realm()
    if (useCourt) assert.ok(proclaim(game, 'court', 0))
    for (let n = 1; n <= 32; n++) {
      const city = n % 2 ? 'tidepool' : 'moth'
      game.batches.push({
        id: `gh:player/${city}#${n}`,
        project: city,
        host: 'github',
        repo: ghRepo(city),
        day: '2026-03-10',
        firstAt: at(10, 8, n),
        lastAt: at(10, 8, n),
        status: 'open',
        prs: [{ number: n, title: `Change #${n}`, url: '', at: iso(10, 8, n) }],
      })
    }
    return game
  }

  for (const useCourt of [false, true]) {
    // Strategy A: rubber-stamp Accept on all 32 batches.
    const rubberStamp = makeWorld(useCourt)
    const startGold = rubberStamp.gold
    for (const b of [...openBatches(rubberStamp)]) {
      judgeBatch(rubberStamp, b.id, 'accept', { day: '2026-03-10' })
    }
    const rubberEarned = rubberStamp.gold - startGold

    // Strategy B: careful judging on 3 batches (mixed Accept and Found a problem).
    const carefulMixed = makeWorld(useCourt)
    const slateB = dailyBatches(carefulMixed, openBatches(carefulMixed), { day: '2026-03-10' })
    const verdictsB = ['accept', 'problem', 'problem']
    slateB.offeredBatches.forEach((b, idx) => {
      judgeBatch(carefulMixed, b.id, verdictsB[idx], { day: '2026-03-10' })
    })
    const carefulMixedEarned = carefulMixed.gold - startGold

    // Strategy C: careful judging finding problems on all 3.
    const carefulProblems = makeWorld(useCourt)
    const slateC = dailyBatches(carefulProblems, openBatches(carefulProblems), { day: '2026-03-10' })
    for (const b of slateC.offeredBatches) {
      judgeBatch(carefulProblems, b.id, 'problem', { day: '2026-03-10' })
    }
    const carefulProblemsEarned = carefulProblems.gold - startGold

    const expected = useCourt ? rules.verdict * 4 : rules.verdict * 3
    assert.equal(rubberEarned, expected)
    assert.equal(carefulMixedEarned, expected)
    assert.equal(carefulProblemsEarned, expected)
    assert.ok(rubberEarned <= carefulMixedEarned, 'accepting everything never earns more than careful mixed judging')
    assert.ok(rubberEarned <= carefulProblemsEarned, 'accepting everything never earns more than finding problems')
  }
})

test('Hear the Court is offered only when enough batches wait, locks on verdict, and doubles the 3rd verdict', () => {
  mock.timers.setTime(at(10, 10, 0))
  const { game } = realm()

  // Fewer than 3 batches: never offered in counsel or freshCounsel.
  for (const n of [0, 1, 2]) {
    assert.equal(counsel(game, { batches: n }).some((d) => d.id === 'court'), false)
    assert.equal(
      freshCounsel(game, { batches: n }, ['tour', 'focus', 'wager', 'lamps', 'harbor', 'roads', 'bulwark']).some(
        (d) => d.id === 'court',
      ),
      false,
    )
  }

  // 3 or more waiting batches: Hear the Court is offered and counsel shows no count.
  const offered = counsel(game, { batches: COURT_MIN_BATCHES })
  const court = offered.find((d) => d.id === 'court')
  assert.ok(court, 'Hear the Court offered when 3+ batches wait')
  assert.doesNotMatch(court.why, /\d/, 'counsel never displays a count of unjudged batches')

  // Proclaiming Hear the Court doubles the 3rd verdict and locks after a verdict is recorded.
  assert.ok(proclaim(game, 'court', decreeEarnedCount(game)))
  for (let n = 1; n <= 4; n++) {
    game.batches.push({
      id: `gh:player/tidepool#${n}`,
      project: 'tidepool',
      host: 'github',
      repo: ghRepo('tidepool'),
      day: '2026-03-10',
      firstAt: at(10, 9, n),
      lastAt: at(10, 9, n),
      status: 'open',
      prs: [{ number: n, title: `PR ${n}`, url: '', at: iso(10, 9, n) }],
    })
  }
  assert.deepEqual(verdictPayout(game, { day: '2026-03-10' }), { gold: rules.verdict, doubled: false, nth: 1 })
  assert.equal(judgeBatch(game, 'gh:player/tidepool#1', 'accept', { day: '2026-03-10' }).verdictGold, rules.verdict)
  // Decree is now locked against swapping because a verdict was earned.
  assert.equal(proclaim(game, 'tour', decreeEarnedCount(game)), false)
  assert.equal(judgeBatch(game, 'gh:player/tidepool#2', 'problem', { day: '2026-03-10' }).verdictGold, rules.verdict)
  assert.deepEqual(verdictPayout(game, { day: '2026-03-10' }), { gold: rules.verdict * 2, doubled: true, nth: 3 })
  assert.equal(judgeBatch(game, 'gh:player/tidepool#3', 'problem', { day: '2026-03-10' }).verdictGold, rules.verdict * 2)
  assert.deepEqual(verdictPayout(game, { day: '2026-03-10' }), { gold: 0, doubled: false, nth: 4 })
  assert.equal(judgeBatch(game, 'gh:player/tidepool#4', 'accept', { day: '2026-03-10' }).verdictGold, 0)

  // Day report records Hear the Court's +5 bonus and its non-gold catch cleanly.
  const summary = describeDecreeSummary(G.decreeSummary(game, G.slotFor(game)), { open: true })
  assert.equal(summary.earnedText, `Earned +${rules.verdict} gold`)
  assert.match(summary.gaveUpText, /one fewer build/)

  // Three teammate verdicts under Hear the Court also report the +5 decree
  // bonus in Close the day and Morning report without entering game.history.
  const { game: teamGame, inventory: teamInv } = realm()
  assert.ok(proclaim(teamGame, 'court', decreeEarnedCount(teamGame)))
  for (let n = 1; n <= 3; n++) {
    const res = judgeTeammateBatch(
      teamGame,
      {
        id: `teammate:github:team/tidepool#${n}`,
        project: 'tidepool',
        host: 'github',
        repo: 'team/tidepool',
        teammate: true,
        prs: [{ number: n, title: `Teammate #${n}`, url: '', at: iso(10, 9, n) }],
      },
      'accept',
      { day: '2026-03-10' },
    )
    assert.equal(res.verdictGold, n === 3 ? rules.verdict * 2 : rules.verdict)
  }
  assert.equal(teamGame.history.length, 0, 'teammate verdicts never enter history')
  assert.equal(decreeLocked(teamGame, 0), true, 'teammate Court bonus locks Hear the Court even with earned=0')
  assert.equal(proclaim(teamGame, 'tour', 0), false, 'cannot swap away after teammate Court bonus')
  const migratedTeam = G.migrate(JSON.parse(JSON.stringify(teamGame)), teamInv)
  assert.equal(decreeLocked(migratedTeam, 0), true)
  const teamRawSummary = G.decreeSummary(migratedTeam, G.slotFor(migratedTeam))
  assert.equal(teamRawSummary.earned, rules.verdict)
  const teamSummary = describeDecreeSummary(teamRawSummary, { open: true })
  assert.equal(teamSummary.earnedText, `Earned +${rules.verdict} gold`)
  assert.match(teamSummary.gaveUpText, /one fewer build/)
})

test('older saves without game.verdicts migrate cleanly and recognize legacy judged batches', () => {
  mock.timers.setTime(at(10, 12, 0))
  const { inventory, game } = realm()
  delete game.verdicts
  game.batches = [
    {
      id: 'github:player/tidepool#1',
      project: 'tidepool',
      host: 'github',
      repo: 'player/tidepool',
      day: '2026-03-10',
      firstAt: at(10, 9),
      lastAt: at(10, 9),
      status: 'judged',
      verdict: 'accept',
      judgedAt: at(10, 10),
      prs: [{ number: 1, title: 'Legacy judged', url: '', at: iso(10, 9) }],
    },
  ]
  const migrated = G.migrate(game, inventory)
  assert.deepEqual(migrated.verdicts, { days: {} })
  assert.equal(verdictsOnDay(migrated, '2026-03-10').length, 1)
  assert.equal(isDayJudged(migrated, '2026-03-10'), true)

  // tidyVerdicts strips any unauthorized private fields like author, notes, or diff.
  const dirty = tidyVerdicts({
    days: {
      '2026-03-10': [
        {
          id: 'teammate:github:org/app#5',
          project: 'app',
          verdict: 'problem',
          gold: 5,
          at: at(10, 11),
          teammate: true,
          author: 'secret-user',
          notes: 'private note',
          patch: '+leak',
        },
      ],
    },
  })
  assert.doesNotMatch(JSON.stringify(dirty), /secret-user|private note|\+leak/)
  assert.deepEqual(Object.keys(dirty.days['2026-03-10'][0]).sort(), [
    'at',
    'gold',
    'id',
    'project',
    'teammate',
    'verdict',
  ])
})
