import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { syncBatches, tidyBatches } from './public/batches.mjs'
import {
  BATCH_KINDS,
  DAILY_MILESTONES,
  activeRepairsOfBatch,
  applyDailyRun,
  batchClassificationView,
  batchNeedsSorting,
  chosenDailyBackend,
  cityKindCounts,
  dailyAgentEnabled,
  dailyAgentSettingsView,
  disputeRepairLink,
  kindLabel,
  nextDailyJob,
  pendingCityMilestone,
  recordDailyRunError,
  repairsOfBatch,
  restoreRepairLink,
  runDailyJob,
  tidyDailyAgent,
} from './public/daily-agent.mjs'

const hostile = [
  '<img src=x onerror=alert(1)>',
  '"><script>alert(1)</script>',
  "' onmouseover='alert(1)",
  '</summary></details></div><svg onload=alert(1)>',
  'Fixes\u202e hidden\u200b bug',
]

const TAGS = new Set(
  'article b button code dd details div dl dt form h3 h4 input label li option p path section select small span strong summary svg ul'.split(
    ' ',
  ),
)
const ATTRS = new Set(
  'class type name value maxlength placeholder checked disabled open role title data-act data-id data-fold data-daily-backend data-daily-model data-daily-dispute data-daily-dispute-form data-daily-dispute-cancel data-daily-restore selected viewBox fill stroke stroke-width stroke-linecap stroke-linejoin d width height aria-hidden aria-label'.split(
    ' ',
  ),
)

function safe(html, label) {
  const rest = html.replace(
    /<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/g,
    (whole, end, tag, attrs) => {
      assert.ok(TAGS.has(tag), `${label}: disallowed tag <${tag}> in ${whole}`)
      for (const [, key] of attrs.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
        assert.ok(ATTRS.has(key), `${label}: disallowed attr ${key} in ${whole}`)
      }
      return ''
    },
  )
  assert.doesNotMatch(rest, /[<>]/, `${label}: loose markup in ${rest.slice(0, 200)}`)
}

function makeWorld() {
  const inv = {
    projects: [
      { id: 'tidepool', name: 'Tidepool', repo: 'harbor/tidepool' },
      { id: 'moth', name: 'Moth', repo: 'harbor/moth' },
    ],
    tasks: [],
  }
  const game = G.initial(inv)
  game.batches = [
    {
      id: 'github:harbor/tidepool#41',
      project: 'tidepool',
      host: 'github',
      repo: 'harbor/tidepool',
      day: '2026-03-09',
      firstAt: Date.parse('2026-03-09T10:00:00Z'),
      lastAt: Date.parse('2026-03-09T10:00:00Z'),
      status: 'judged',
      verdict: 'accept',
      judgedAt: Date.parse('2026-03-09T11:00:00Z'),
      prs: [
        {
          number: 41,
          title: 'Add streaming calibration reader',
          url: 'https://github.com/harbor/tidepool/pull/41',
          at: '2026-03-09T10:00:00Z',
        },
      ],
    },
    {
      id: 'github:harbor/tidepool#42',
      project: 'tidepool',
      host: 'github',
      repo: 'harbor/tidepool',
      day: '2026-03-10',
      firstAt: Date.parse('2026-03-10T10:00:00Z'),
      lastAt: Date.parse('2026-03-10T10:00:00Z'),
      status: 'open',
      prs: [
        {
          number: 42,
          title: 'Fix calibration reader crash',
          url: 'https://github.com/harbor/tidepool/pull/42',
          at: '2026-03-10T10:00:00Z',
        },
      ],
    },
  ]
  return { inv, game }
}

test('daily agent defaults off on new and older saves, and sanitizes settings and runs', () => {
  const { inv } = makeWorld()
  const older = G.migrate(
    { gold: 40, pins: [['tidepool', null, null, null, null, null]], history: [] },
    inv,
  )
  assert.equal(older.dailyAgent, undefined)
  assert.equal(dailyAgentEnabled(older), false)
  assert.deepEqual(tidyDailyAgent(older.dailyAgent), {
    enabled: false,
    backend: '',
    model: '',
    lastDailyDay: '',
    milestones: {},
    runs: [],
  })

  const dirty = tidyDailyAgent({
    enabled: true,
    backend: 'bad backend!',
    model: 'rm -rf /',
    lastDailyDay: 'not-a-day',
    milestones: { tidepool: 12, moth: 15, empty: 99 },
    prompt: 'RAW_PROMPT_MUST_DROP',
    transcript: 'RAW_TRANSCRIPT_MUST_DROP',
    runs: [
      {
        id: 'daily:2026-03-10',
        trigger: 'daily',
        day: '2026-03-10',
        at: 1741600000000,
        agent: 'practice',
        agentName: 'Practice daily agent (offline)',
        status: 'ok',
        sorted: 2,
        linked: 1,
        diff: '+SECRET_DIFF',
        prompt: 'RAW_PROMPT',
      },
      {
        id: 'bad-milestone',
        trigger: 'milestone',
        day: '2026-03-10',
        at: 1741600001000,
        agent: 'practice',
        status: 'ok',
        project: 'tidepool',
        milestone: 99,
      },
    ],
  })
  assert.equal(dirty.enabled, true)
  assert.equal(dirty.backend, '')
  assert.equal(dirty.model, '')
  assert.equal(dirty.lastDailyDay, '')
  assert.deepEqual(dirty.milestones, { tidepool: 12 })
  assert.equal(dirty.runs.length, 1)
  const serialized = JSON.stringify(dirty)
  assert.doesNotMatch(serialized, /RAW_PROMPT|RAW_TRANSCRIPT|SECRET_DIFF/)
})

test('all seven kinds are defined and tidyBatches preserves classification and disputes without leaking diffs', () => {
  assert.deepEqual(
    BATCH_KINDS.map((k) => k.id),
    ['release', 'feature', 'repair', 'test_or_security', 'writing', 'research_and_data', 'not_sure'],
  )
  assert.equal(kindLabel('test_or_security'), 'Test or security')
  assert.equal(kindLabel('research_and_data'), 'Research and data')
  assert.equal(kindLabel('not_sure'), 'Not sure')
  assert.equal(kindLabel('unknown'), '')

  const cleaned = tidyBatches([
    {
      id: 'github:harbor/tidepool#42',
      project: 'tidepool',
      host: 'github',
      repo: 'harbor/tidepool',
      day: '2026-03-10',
      firstAt: 2000,
      lastAt: 2000,
      status: 'open',
      kind: 'repair',
      sortedAt: 3000,
      sortedBy: 'practice',
      sortedPrs: [42],
      diff: '+SECRET',
      prompt: 'PROMPT',
      repairOf: {
        batchId: 'github:harbor/tidepool#41',
        reason: 'Fixes\u202e crash\nfrom PR #41.',
        at: 3000,
        by: 'practice',
        disputed: true,
        disputedAt: 4000,
        disputeNote: 'Unrelated legacy code.',
        transcript: 'RAW',
      },
      prs: [{ number: 42, title: 'Fix crash', url: '', at: '2026-03-10T10:00:00Z' }],
    },
    {
      id: 'github:harbor/tidepool#43',
      project: 'tidepool',
      host: 'github',
      repo: 'harbor/tidepool',
      day: '2026-03-10',
      firstAt: 5000,
      lastAt: 5000,
      status: 'open',
      kind: 'feature',
      repairOf: { batchId: 'github:harbor/tidepool#41', reason: 'Should drop on non-repair' },
      prs: [{ number: 43, title: 'Add panel', url: '', at: '2026-03-10T11:00:00Z' }],
    },
  ])
  assert.equal(cleaned.length, 2)
  const b42 = cleaned.find((b) => b.id === 'github:harbor/tidepool#42')
  const b43 = cleaned.find((b) => b.id === 'github:harbor/tidepool#43')
  assert.equal(b42.kind, 'repair')
  assert.deepEqual(b42.repairOf, {
    batchId: 'github:harbor/tidepool#41',
    reason: 'Fixes crash from PR #41.',
    at: 3000,
    by: 'practice',
    disputed: true,
    disputedAt: 4000,
    disputeNote: 'Unrelated legacy code.',
  })
  assert.equal(b43.kind, 'feature')
  assert.equal(b43.repairOf, undefined)
  assert.doesNotMatch(JSON.stringify(cleaned), /SECRET|PROMPT|RAW/)
})

test('cadence enforces once per day, city 12/24/36 milestones, and no auto-retry on errors', () => {
  const { inv, game } = makeWorld()
  assert.deepEqual(DAILY_MILESTONES, [12, 24, 36])
  assert.equal(
    nextDailyJob(game, { day: '2026-03-10', projects: inv.projects, deeds: () => 0 }),
    null,
    'returns null while off',
  )

  game.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  const job = nextDailyJob(game, { day: '2026-03-10', projects: inv.projects, deeds: () => 4 })
  assert.deepEqual(job, { trigger: 'daily', day: '2026-03-10', count: 2 })

  // Applying a run records it, sorts batches, never alters gold, and blocks a second daily run today.
  const goldBefore = game.gold
  const applied = applyDailyRun(
    game,
    {
      trigger: 'daily',
      day: '2026-03-10',
      backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
      classifications: [
        { batchId: 'github:harbor/tidepool#41', kind: 'feature', repairOf: null },
        {
          batchId: 'github:harbor/tidepool#42',
          kind: 'repair',
          repairOf: {
            batchId: 'github:harbor/tidepool#41',
            reason: 'Fixes calibration work merged earlier in PR #41.',
          },
        },
      ],
    },
    1741600000000,
  )
  assert.equal(applied.sorted, 2)
  assert.equal(applied.linked, 1)
  assert.equal(game.gold, goldBefore)
  assert.equal(game.dailyAgent.lastDailyDay, '2026-03-10')
  assert.equal(game.dailyAgent.runs.length, 1)
  assert.equal(
    nextDailyJob(game, { day: '2026-03-10', projects: inv.projects, deeds: () => 4 }),
    null,
  )

  // Reaching 12 completions triggers a city milestone run even after today's daily run finished.
  assert.equal(pendingCityMilestone(game, 'tidepool', 11), 0)
  assert.equal(pendingCityMilestone(game, 'tidepool', 12), 12)
  assert.equal(pendingCityMilestone(game, 'tidepool', 27), 24)
  const mJob = nextDailyJob(game, {
    day: '2026-03-10',
    projects: inv.projects,
    deeds: (pid) => (pid === 'tidepool' ? 12 : 0),
  })
  assert.deepEqual(mJob, {
    trigger: 'milestone',
    day: '2026-03-10',
    project: 'tidepool',
    milestone: 12,
    count: 2,
  })

  // Existing city at 27 completions runs once for 24, covering 12 and 24.
  applyDailyRun(
    game,
    {
      trigger: 'milestone',
      day: '2026-03-10',
      project: 'tidepool',
      milestone: 24,
      backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
      classifications: [],
    },
    1741600010000,
  )
  assert.equal(pendingCityMilestone(game, 'tidepool', 27), 0)
  assert.equal(pendingCityMilestone(game, 'tidepool', 36), 36)

  // Failed daily run blocks automatic retries today while allowing explicit manual retry.
  const { inv: inv2, game: game2 } = makeWorld()
  game2.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'claude' }
  recordDailyRunError(
    game2,
    { trigger: 'daily', day: '2026-03-10', agent: 'claude', agentName: 'Claude Code', error: 'Offline' },
    1741600000000,
  )
  assert.equal(game2.dailyAgent.runs[0].status, 'error')
  assert.equal(
    nextDailyJob(game2, { day: '2026-03-10', projects: inv2.projects, deeds: () => 0, automatic: true }),
    null,
  )
  assert.deepEqual(
    nextDailyJob(game2, { day: '2026-03-10', projects: inv2.projects, deeds: () => 0, automatic: false }),
    { trigger: 'daily', day: '2026-03-10', count: 2 },
  )
})

test('late PR extending an open batch marks it for re-sorting while preserving player disputes', () => {
  const { inv, game } = makeWorld()
  game.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  applyDailyRun(game, {
    trigger: 'daily',
    day: '2026-03-10',
    backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
    classifications: [
      { batchId: 'github:harbor/tidepool#41', kind: 'feature', repairOf: null },
      {
        batchId: 'github:harbor/tidepool#42',
        kind: 'repair',
        repairOf: { batchId: 'github:harbor/tidepool#41', reason: 'Fixes calibration reader.' },
      },
    ],
  })
  const b42 = game.batches.find((b) => b.id === 'github:harbor/tidepool#42')
  assert.equal(batchNeedsSorting(b42), false)

  // Dispute persists across migration, excludes from activeRepairsOfBatch, and survives later runs.
  disputeRepairLink(game, b42.id, { note: 'Unrelated edge case' })
  assert.equal(repairsOfBatch(game, 'github:harbor/tidepool#41').length, 1)
  assert.equal(activeRepairsOfBatch(game, 'github:harbor/tidepool#41').length, 0)
  assert.deepEqual(cityKindCounts(game, 'tidepool'), { feature: 1, repair: 1 })

  const migrated = G.migrate(JSON.parse(JSON.stringify(game)), inv)
  assert.equal(activeRepairsOfBatch(migrated, 'github:harbor/tidepool#41').length, 0)
  const m42 = migrated.batches.find((b) => b.id === b42.id)
  assert.equal(m42.repairOf.disputed, true)
  assert.equal(m42.repairOf.disputeNote, 'Unrelated edge case')

  // Even a later milestone run respects the player's dispute.
  applyDailyRun(migrated, {
    trigger: 'milestone',
    day: '2026-03-11',
    project: 'tidepool',
    milestone: 12,
    backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
    classifications: [
      {
        batchId: b42.id,
        kind: 'repair',
        repairOf: { batchId: 'github:harbor/tidepool#41', reason: 'Agent tried again.' },
      },
    ],
  })
  assert.equal(m42.repairOf.disputed, true)
  assert.equal(m42.repairOf.disputeNote, 'Unrelated edge case')

  // Restore clears the dispute cleanly.
  restoreRepairLink(migrated, b42.id)
  assert.equal(activeRepairsOfBatch(migrated, 'github:harbor/tidepool#41').length, 1)

  // A new PR merging within 10 minutes extends the open batch and flags it for re-sorting.
  syncBatches(migrated, inv, [
    {
      kind: 'pr',
      personal: true,
      project: 'tidepool',
      repo: 'harbor/tidepool',
      number: 43,
      title: 'Add follow-up check',
      url: 'https://github.com/harbor/tidepool/pull/43',
      at: '2026-03-10T10:05:00Z',
    },
  ])
  const extended = migrated.batches.find((b) => b.id === b42.id)
  assert.equal(extended.prs.length, 2)
  assert.equal(batchNeedsSorting(extended), true)
})

test('PR joining an open batch while daily agent request is in flight stays unsorted until re-examined', () => {
  const { inv, game } = makeWorld()
  game.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  const b42Id = 'github:harbor/tidepool#42'

  // Simulate an activity poll extending open batch #42 with PR #43 while the
  // request (which only examined PR #42) is still in flight.
  syncBatches(game, inv, [
    {
      kind: 'pr',
      personal: true,
      project: 'tidepool',
      repo: 'harbor/tidepool',
      number: 43,
      title: 'Add follow-up docs',
      url: 'https://github.com/harbor/tidepool/pull/43',
      at: '2026-03-10T10:05:00Z',
    },
  ])
  const liveBatch = game.batches.find((b) => b.id === b42Id)
  assert.deepEqual(
    liveBatch.prs.map((p) => p.number),
    [42, 43],
  )

  // Response returns the snapshot of PRs actually classified by the server ([42]).
  applyDailyRun(game, {
    trigger: 'daily',
    day: '2026-03-10',
    backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
    classifications: [
      { batchId: 'github:harbor/tidepool#41', kind: 'feature', repairOf: null, prs: [41] },
      {
        batchId: b42Id,
        kind: 'repair',
        repairOf: { batchId: 'github:harbor/tidepool#41', reason: 'Fixes calibration reader.' },
        prs: [42],
      },
    ],
  })

  // Batch #41 matched its snapshot so it is done; batch #42 recorded only [42]
  // so batchNeedsSorting() remains true and the next daily run picks it up.
  const b41 = game.batches.find((b) => b.id === 'github:harbor/tidepool#41')
  assert.equal(batchNeedsSorting(b41), false)
  assert.deepEqual(liveBatch.sortedPrs, [42])
  assert.equal(batchNeedsSorting(liveBatch), true)

  const nextDayJob = nextDailyJob(game, {
    day: '2026-03-11',
    projects: inv.projects,
    deeds: () => 2,
  })
  assert.deepEqual(nextDayJob, { trigger: 'daily', day: '2026-03-11', count: 1 })

  // Once the full [42, 43] snapshot is classified, batchNeedsSorting() clears.
  applyDailyRun(game, {
    trigger: 'daily',
    day: '2026-03-11',
    backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
    classifications: [
      {
        batchId: b42Id,
        kind: 'repair',
        repairOf: { batchId: 'github:harbor/tidepool#41', reason: 'Fixes calibration reader.' },
        prs: [42, 43],
      },
    ],
  })
  assert.deepEqual(liveBatch.sortedPrs, [42, 43])
  assert.equal(batchNeedsSorting(liveBatch), false)

  // A stale response covering only [42] or a mismatched PR never downgrades [42, 43].
  applyDailyRun(game, {
    trigger: 'milestone',
    day: '2026-03-11',
    project: 'tidepool',
    milestone: 12,
    backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
    classifications: [
      { batchId: b42Id, kind: 'feature', repairOf: null, prs: [42] },
      { batchId: b42Id, kind: 'writing', repairOf: null, prs: [999] },
    ],
  })
  assert.equal(liveBatch.kind, 'repair')
  assert.deepEqual(liveBatch.sortedPrs, [42, 43])
})

test('runDailyJob flushes newly collected batches to disk before calling /api/daily-agent', async () => {
  const { inv, game } = makeWorld()
  // Mark existing batches already sorted and backend already configured ('practice').
  game.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  for (const b of game.batches) {
    b.kind = 'feature'
    b.sortedAt = 1000
    b.sortedBy = 'practice'
    b.sortedPrs = b.prs.map((p) => p.number)
  }
  let persistedBatches = structuredClone(game.batches)

  // Activity poll discovers a new batch in memory without having saved yet.
  syncBatches(game, inv, [
    {
      kind: 'pr',
      personal: true,
      project: 'tidepool',
      repo: 'harbor/tidepool',
      number: 44,
      title: 'Fix calibration crash',
      url: 'https://github.com/harbor/tidepool/pull/44',
      at: '2026-03-10T14:00:00Z',
    },
  ])
  const newId = 'github:harbor/tidepool#44'
  assert.ok(game.batches.some((b) => b.id === newId))
  assert.ok(!persistedBatches.some((b) => b.id === newId), 'disk save does not have batch #44 yet')

  const job = nextDailyJob(game, { day: '2026-03-10', projects: inv.projects, deeds: () => 2, automatic: true })
  assert.deepEqual(job, { trigger: 'daily', day: '2026-03-10', count: 1 })

  const events = []
  const outcome = await runDailyJob({
    game,
    job,
    backendId: 'practice',
    automatic: true,
    persist: async (yields) => {
      events.push(['persist', yields, game.batches.some((b) => b.id === newId)])
      persistedBatches = structuredClone(game.batches)
      return true
    },
    request: async (body) => {
      events.push(['request', body.trigger, persistedBatches.some((b) => b.id === newId)])
      // Server reads from persistedBatches (simulating load_save()).
      const target = persistedBatches.find((b) => b.id === newId)
      assert.ok(target, 'server must see the newly collected batch on disk before running')
      return {
        trigger: 'daily',
        day: '2026-03-10',
        backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
        classifications: [
          {
            batchId: newId,
            kind: 'repair',
            repairOf: { batchId: 'github:harbor/tidepool#41', reason: 'Fixes calibration.' },
            prs: [44],
          },
        ],
      }
    },
    now: () => 1741600000000,
  })

  assert.equal(outcome.ok, true)
  assert.deepEqual(events, [
    ['persist', true, true],
    ['request', 'daily', true],
    ['persist', true, true],
  ])
  assert.equal(game.batches.find((b) => b.id === newId).kind, 'repair')
  assert.equal(game.dailyAgent.runs[0].status, 'ok')

  // If the pre-run save fails (e.g. another tab saved concurrently), bail out
  // without calling the endpoint or recording a failed daily attempt.
  const { inv: inv2, game: game2 } = makeWorld()
  game2.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  const job2 = nextDailyJob(game2, { day: '2026-03-10', projects: inv2.projects, deeds: () => 2, automatic: true })
  let called = false
  const aborted = await runDailyJob({
    game: game2,
    job: job2,
    backendId: 'practice',
    automatic: true,
    persist: async () => false,
    request: async () => {
      called = true
      throw new Error('must not be called')
    },
  })
  assert.equal(aborted.ok, false)
  assert.equal(aborted.saveFailed, true)
  assert.equal(called, false)
  assert.equal(game2.dailyAgent.runs.length, 0, 'save abort must not burn today’s automatic attempt')
})

test('runDailyJob preserves classifications and run history when adopt() swaps game mid-request', async () => {
  const { inv, game: initialGame } = makeWorld()
  initialGame.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  let liveGame = initialGame
  let diskGame = structuredClone(initialGame)

  const persist = async (yields, expected) => {
    if (!expected || liveGame !== expected) return false
    diskGame = structuredClone(liveGame)
    return true
  }

  const job = nextDailyJob(liveGame, { day: '2026-03-10', projects: inv.projects, deeds: () => 2, automatic: true })
  const b41Id = 'github:harbor/tidepool#41'
  const b42Id = 'github:harbor/tidepool#42'

  // 1. Mid-request adopt() replaces liveGame (simulating catchUp() from another window).
  const outcome = await runDailyJob({
    getGame: () => liveGame,
    job,
    backendId: 'practice',
    automatic: true,
    persist,
    request: async () => {
      // Another window advances gold and saves; catchUp() adopts the replacement game.
      const adopted = structuredClone(diskGame)
      adopted.gold = (adopted.gold || 0) + 25
      liveGame = adopted
      return {
        trigger: 'daily',
        day: '2026-03-10',
        backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
        classifications: [
          { batchId: b41Id, kind: 'feature', repairOf: null, prs: [41] },
          {
            batchId: b42Id,
            kind: 'repair',
            repairOf: { batchId: b41Id, reason: 'Fixes calibration reader regression.' },
            prs: [42],
          },
        ],
      }
    },
    now: () => 1741600000000,
  })

  assert.equal(outcome.ok, true)
  assert.notEqual(liveGame, initialGame)
  assert.equal(initialGame.dailyAgent.runs.length, 0, 'stale game reference must not be mutated')
  assert.equal(liveGame.gold, (initialGame.gold || 0) + 25, 'adopted progress survives')
  assert.equal(liveGame.batches.find((b) => b.id === b41Id).kind, 'feature')
  assert.equal(liveGame.batches.find((b) => b.id === b42Id).kind, 'repair')
  assert.equal(liveGame.dailyAgent.lastDailyDay, '2026-03-10')
  assert.equal(liveGame.dailyAgent.runs.length, 1)
  assert.equal(diskGame.dailyAgent.lastDailyDay, '2026-03-10', 'persisted save carries classifications and run log')
  assert.equal(
    nextDailyJob(liveGame, { day: '2026-03-10', projects: inv.projects, deeds: () => 2, automatic: true }),
    null,
    'today’s daily run must not fire a second time after mid-request adopt()',
  )

  // 2. Post-run persist hits a 409 conflict and adopts yet another game -> reconciles once and saves.
  const { inv: inv2, game: g2 } = makeWorld()
  g2.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  let live2 = g2
  let disk2 = structuredClone(g2)
  let postPersistCalls = 0
  let requestFinished = false
  const outcome2 = await runDailyJob({
    getGame: () => live2,
    job: nextDailyJob(live2, { day: '2026-03-10', projects: inv2.projects, deeds: () => 2, automatic: true }),
    backendId: 'practice',
    automatic: true,
    persist: async (yields, expected) => {
      if (!expected || live2 !== expected) return false
      if (requestFinished) {
        postPersistCalls++
        if (postPersistCalls === 1) {
          // Simulate store(true) 409 conflict adopting another window's newer save.
          const newer = structuredClone(disk2)
          newer.gold = (newer.gold || 0) + 40
          live2 = newer
          return false
        }
      }
      disk2 = structuredClone(live2)
      return true
    },
    request: async () => {
      requestFinished = true
      return {
        trigger: 'daily',
        day: '2026-03-10',
        backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
        classifications: [
          { batchId: b41Id, kind: 'feature', repairOf: null, prs: [41] },
          { batchId: b42Id, kind: 'repair', repairOf: null, prs: [42] },
        ],
      }
    },
    now: () => 1741600001000,
  })
  assert.equal(outcome2.ok, true)
  assert.equal(postPersistCalls, 2)
  assert.equal(disk2.gold, (g2.gold || 0) + 40)
  assert.equal(disk2.dailyAgent.lastDailyDay, '2026-03-10')
  assert.equal(disk2.batches.find((b) => b.id === b42Id).kind, 'repair')

  // 3. If the adopted game already recorded today's run from the other window, skip without overwriting.
  const { inv: inv3, game: g3 } = makeWorld()
  g3.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  let live3 = g3
  let disk3 = structuredClone(g3)
  let savesAfterRequest = 0
  let reqDone3 = false
  const outcome3 = await runDailyJob({
    getGame: () => live3,
    job: nextDailyJob(live3, { day: '2026-03-10', projects: inv3.projects, deeds: () => 2, automatic: true }),
    backendId: 'practice',
    automatic: true,
    persist: async (yields, expected) => {
      if (!expected || live3 !== expected) return false
      if (reqDone3) savesAfterRequest++
      disk3 = structuredClone(live3)
      return true
    },
    request: async () => {
      reqDone3 = true
      const alreadyDone = structuredClone(disk3)
      alreadyDone.batches.find((b) => b.id === b41Id).kind = 'writing'
      alreadyDone.dailyAgent.lastDailyDay = '2026-03-10'
      alreadyDone.dailyAgent.runs = [
        {
          id: 'daily:2026-03-10@1741599999000',
          trigger: 'daily',
          day: '2026-03-10',
          at: 1741599999000,
          agent: 'practice',
          agentName: 'Practice daily agent (offline)',
          status: 'ok',
          sorted: 2,
          linked: 0,
        },
      ]
      live3 = alreadyDone
      return {
        trigger: 'daily',
        day: '2026-03-10',
        backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
        classifications: [{ batchId: b41Id, kind: 'feature', repairOf: null, prs: [41] }],
      }
    },
    now: () => 1741600002000,
  })
  assert.equal(outcome3.ok, false)
  assert.equal(outcome3.superseded, true)
  assert.equal(savesAfterRequest, 0)
  assert.equal(live3.batches.find((b) => b.id === b41Id).kind, 'writing', 'other window’s run stays intact')
  assert.equal(live3.dailyAgent.runs.length, 1)

  // 4. Error while adopt() swapped liveGame records the failed attempt on the live game, not the stale one.
  const { inv: inv4, game: g4 } = makeWorld()
  g4.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  let live4 = g4
  let disk4 = structuredClone(g4)
  const outcome4 = await runDailyJob({
    getGame: () => live4,
    job: nextDailyJob(live4, { day: '2026-03-10', projects: inv4.projects, deeds: () => 2, automatic: true }),
    backendId: 'practice',
    automatic: true,
    persist: async (yields, expected) => {
      if (!expected || live4 !== expected) return false
      disk4 = structuredClone(live4)
      return true
    },
    request: async () => {
      live4 = structuredClone(disk4)
      throw new Error('Daily agent timed out.')
    },
    now: () => 1741600003000,
  })
  assert.equal(outcome4.ok, false)
  assert.equal(g4.dailyAgent.runs.length, 0)
  assert.equal(live4.dailyAgent.runs.length, 1)
  assert.equal(live4.dailyAgent.runs[0].status, 'error')
  assert.equal(disk4.dailyAgent.runs.length, 1)
})

test('budget-trimmed partial runs accumulate sortedPrs monotonically and converge in two runs', () => {
  const { inv, game } = makeWorld()
  game.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  const b41 = game.batches.find((b) => b.id === 'github:harbor/tidepool#41')
  b41.kind = 'feature'
  b41.sortedPrs = [41]

  const hugePrs = Array.from({ length: 300 }, (_, idx) => ({
    number: idx + 101,
    title: idx === 299 ? 'Fix calibration reader regression from #41' : `Part ${idx + 1}`,
    url: `https://github.com/harbor/tidepool/pull/${idx + 101}`,
    at: '2026-03-10T10:00:00Z',
  }))
  const hugeId = 'github:harbor/tidepool#101'
  game.batches = [
    b41,
    {
      id: hugeId,
      project: 'tidepool',
      host: 'github',
      repo: 'harbor/tidepool',
      day: '2026-03-10',
      firstAt: Date.parse('2026-03-10T10:00:00Z'),
      lastAt: Date.parse('2026-03-10T10:00:00Z'),
      status: 'open',
      prs: hugePrs,
    },
  ]

  // Pass 1 examines PRs 251..400 (second half) and classifies the batch as a repair of #41.
  const slice1 = Array.from({ length: 150 }, (_, idx) => idx + 251)
  applyDailyRun(game, {
    trigger: 'daily',
    day: '2026-03-10',
    backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
    classifications: [
      {
        batchId: hugeId,
        kind: 'repair',
        repairOf: { batchId: b41.id, reason: 'Fixes calibration reader regression.' },
        prs: slice1,
      },
    ],
  })
  const huge = game.batches.find((b) => b.id === hugeId)
  assert.equal(huge.sortedPrs.length, 150)
  assert.equal(batchNeedsSorting(huge), true)

  // Pass 2 examines the remaining PRs 101..250 (vague titles -> not_sure on that slice alone).
  const slice2 = Array.from({ length: 150 }, (_, idx) => idx + 101)
  applyDailyRun(game, {
    trigger: 'daily',
    day: '2026-03-11',
    backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
    classifications: [{ batchId: hugeId, kind: 'not_sure', repairOf: null, prs: slice2 }],
  })
  assert.equal(huge.sortedPrs.length, 300)
  assert.deepEqual(
    huge.sortedPrs,
    Array.from({ length: 300 }, (_, idx) => idx + 101),
  )
  assert.equal(batchNeedsSorting(huge), false, 'cumulative coverage converges after pass 2')
  assert.equal(huge.kind, 'repair', 'uncertain continuation slice must not erase earlier specific kind')
  assert.equal(huge.repairOf.batchId, b41.id)
  assert.equal(
    nextDailyJob(game, { day: '2026-03-12', projects: inv.projects, deeds: () => 2 }),
    null,
    'converged batch is not scheduled again on subsequent days',
  )
})

test('dailyAgentSettingsView renders signed-out Copilot state with login hint and disables Run', () => {
  const { inv, game } = makeWorld()
  game.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'copilot' }
  const backends = [
    {
      id: 'copilot',
      name: 'GitHub Copilot',
      state: 'signed_out',
      offline: false,
      supportsModel: true,
      custom: false,
      setup: { loginCommand: 'copilot login' },
    },
    { id: 'practice', name: 'Practice daily agent (offline)', state: 'ready', offline: true, supportsModel: false, custom: false },
  ]
  const html = dailyAgentSettingsView(game, backends, { day: '2026-03-10', projects: inv.projects })
  assert.match(html, /Sign in required/)
  assert.match(html, /copilot login/)
  assert.match(html, /data-act="daily-agent-run"[^>]*disabled/)
})

test('settings disclosures, chosenDailyBackend, and review desk classification views work cleanly', () => {
  const backends = [
    { id: 'claude', name: 'Claude Code', state: 'ready', offline: false, supportsModel: true, custom: false },
    { id: 'practice', name: 'Practice daily agent (offline)', state: 'ready', offline: true, supportsModel: false, custom: false },
  ]
  assert.equal(chosenDailyBackend({ dailyAgent: { backend: 'practice' } }, backends), 'practice')
  assert.equal(chosenDailyBackend({}, backends), 'claude')

  const { inv, game } = makeWorld()
  const offHtml = dailyAgentSettingsView(game, backends, { day: '2026-03-10', projects: inv.projects })
  assert.match(offHtml, /Daily agent: Off/)
  assert.match(offHtml, /What it reads/)
  assert.match(offHtml, /Which agent runs it/)
  assert.match(offHtml, /may use provider tokens and cost money/)
  assert.match(offHtml, /How to stop it/)
  assert.match(offHtml, /12, 24 or 36 completions/)
  assert.doesNotMatch(offHtml, /data-act="daily-agent-run"/)

  game.dailyAgent = { ...tidyDailyAgent(null), enabled: true, backend: 'practice' }
  const onPracticeHtml = dailyAgentSettingsView(game, backends, { day: '2026-03-10', projects: inv.projects })
  assert.match(onPracticeHtml, /Daily agent: On/)
  assert.match(onPracticeHtml, /data-act="daily-agent-run"/)
  assert.doesNotMatch(onPracticeHtml, /data-daily-model/)

  applyDailyRun(game, {
    trigger: 'daily',
    day: '2026-03-10',
    backend: { id: 'practice', name: 'Practice daily agent (offline)', model: '' },
    classifications: [
      { batchId: 'github:harbor/tidepool#41', kind: 'feature', repairOf: null },
      {
        batchId: 'github:harbor/tidepool#42',
        kind: 'repair',
        repairOf: { batchId: 'github:harbor/tidepool#41', reason: 'Fixes calibration reader crash.' },
      },
    ],
  })

  // Both the repair batch and the earlier target batch show the repair link and dispute control.
  const b41 = game.batches.find((b) => b.id === 'github:harbor/tidepool#41')
  const b42 = game.batches.find((b) => b.id === 'github:harbor/tidepool#42')
  const repairDeskHtml = batchClassificationView(b42, game)
  assert.match(repairDeskHtml, /Repair/)
  assert.match(repairDeskHtml, /Fixes calibration reader crash\./)
  assert.match(repairDeskHtml, /data-daily-dispute="github:harbor\/tidepool#42"/)

  const targetDeskHtml = batchClassificationView(b41, game, { disputingId: b42.id })
  assert.match(targetDeskHtml, /Feature/)
  assert.match(targetDeskHtml, /Later repair linked/)
  assert.match(targetDeskHtml, /data-daily-dispute-form="github:harbor\/tidepool#42"/)
})

test('hostile strings in settings and batch classification views stay escaped plain text', () => {
  const { inv, game } = makeWorld()
  for (const bad of hostile) {
    game.dailyAgent = {
      enabled: true,
      backend: 'claude',
      model: '',
      lastDailyDay: '2026-03-10',
      milestones: {},
      runs: [
        {
          id: 'run1',
          trigger: 'milestone',
          day: '2026-03-10',
          at: 1741600000000,
          agent: 'claude',
          agentName: bad,
          status: 'error',
          sorted: 0,
          linked: 0,
          project: 'tidepool',
          milestone: 12,
          error: bad,
        },
      ],
    }
    game.batches[0].prs[0].title = bad
    game.batches[0].kind = 'feature'
    game.batches[1].prs[0].title = bad
    game.batches[1].kind = 'repair'
    game.batches[1].repairOf = {
      batchId: game.batches[0].id,
      reason: bad,
      at: 1741600000000,
      by: 'claude',
      disputed: true,
      disputedAt: 1741600001000,
      disputeNote: bad,
    }
    const backends = [
      { id: 'claude', name: bad, state: 'ready', offline: false, supportsModel: true, custom: true },
    ]
    safe(
      dailyAgentSettingsView(game, backends, {
        day: '2026-03-10',
        projects: inv.projects,
        error: bad,
        projectName: () => bad,
      }),
      'daily settings',
    )
    safe(batchClassificationView(game.batches[1], game), 'batch classification repair')
    safe(batchClassificationView(game.batches[0], game), 'batch classification target')

    game.batches[1].repairOf.disputed = false
    safe(
      dailyAgentSettingsView(game, backends, {
        day: '2026-03-10',
        projects: inv.projects,
        disputingId: game.batches[1].id,
        projectName: () => bad,
      }),
      'daily settings disputing',
    )
    safe(
      batchClassificationView(game.batches[1], game, { disputingId: game.batches[1].id }),
      'batch classification disputing',
    )
  }
})
