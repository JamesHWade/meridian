import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { applyActivity } from './public/arrivals.mjs'
import {
  BATCH_GAP,
  findBatch,
  groupPulls,
  judgeBatch,
  linkedTasks,
  openBatches,
  settleBatches,
  syncBatches,
  tidyBatches,
} from './public/batches.mjs'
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
  assert.equal(game.gold, before + mergeGold, 'judging pays no extra gold here')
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
