import { test } from 'node:test'
import assert from 'node:assert/strict'
// Import decrees first to prove there is no ESM circular TDZ issue with game.mjs / play-report.mjs.
import { decrees, proclaim } from './public/decrees.mjs'
import * as G from './public/game.mjs'
import { applyActivity } from './public/arrivals.mjs'
import { judgeBatch, settleBatches } from './public/batches.mjs'
import { settingsPanel, chroniclePanel } from './public/panels.mjs'
import {
  GAME_PARTS,
  MAX_WEEKS,
  MORNING_BUCKETS,
  REPORT_FORMAT,
  REPORT_VERSION,
  VERDICT_TYPES,
  availableWeeks,
  bucketForDuration,
  buildWeeklyReport,
  createMorningClock,
  disablePlayReport,
  enablePlayReport,
  exportWeeklyReport,
  formatWeeklyReportJson,
  formatWeeklyReportText,
  partForScreen,
  playReportEnabled,
  playReportSettingsView,
  recordDecree,
  recordMorningFinished,
  recordPartOpened,
  recordVerdict,
  recordWorkDay,
  tidyPlayReport,
  weekOf,
  weekRange,
} from './public/play-report.mjs'

const TAGS = new Set(
  'button div h3 label option p path pre select small span strong svg'.split(' '),
)
const ATTRS = new Set(
  'class type value id role title tabindex selected data-act data-id data-play-report-week aria-label aria-labelledby aria-pressed aria-hidden viewBox fill stroke stroke-width stroke-linecap stroke-linejoin d width height'.split(' '),
)

function assertSafeHtml(html, label) {
  const rest = html.replace(/<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/g, (whole, _end, tag, attrs) => {
    assert.ok(TAGS.has(tag), `${label}: disallowed tag <${tag}> in ${whole}`)
    for (const [, key] of attrs.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
      assert.ok(ATTRS.has(key), `${label}: disallowed attr ${key} in ${whole}`)
    }
    return ''
  })
  assert.doesNotMatch(rest, /[<>]/, `${label}: loose markup in ${rest.slice(0, 200)}`)
}

test('play report defaults off on new and older saves, and disabled saves drop stale counts on migrate', () => {
  const inv = { projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] }
  const fresh = G.initial(inv)
  assert.equal(fresh.playReport, undefined)
  assert.equal(playReportEnabled(fresh), false)

  // Older save without playReport survives migrate unchanged.
  const older = G.migrate(
    {
      gold: 85,
      turn: 4,
      built: [0],
      pins: [['tidepool', null, null, null, null, null]],
      history: [{ kind: 'complete', title: 'Old task', project: 'tidepool', gold: 10, turn: 2, day: '2026-12-22', time: 1797940800000 }],
    },
    inv,
  )
  assert.equal(older.gold, 85)
  assert.equal(older.turn, 4)
  assert.deepEqual(older.built, [0])
  assert.equal(older.playReport, undefined)
  assert.equal(playReportEnabled(older), false)

  // Any save with enabled !== true has stored counts purged on migrate.
  const disabledWithStale = G.migrate(
    {
      ...older,
      playReport: {
        enabled: false,
        weeks: { '2026-12-28': { workDays: [0, 1], mornings: 2, decrees: { lamps: 2 } } },
      },
    },
    inv,
  )
  assert.equal(disabledWithStale.playReport, undefined)
  assert.equal(playReportEnabled(disabledWithStale), false)

  // Recording functions are strict no-ops while off.
  assert.equal(recordWorkDay(fresh, '2026-12-30'), false)
  assert.equal(recordMorningFinished(fresh, 45_000, '2026-12-30'), false)
  assert.equal(recordDecree(fresh, 'lamps', '2026-12-30'), false)
  assert.equal(recordVerdict(fresh, 'batch_accept', '2026-12-30'), false)
  assert.equal(recordPartOpened(fresh, 'desk', '2026-12-30'), false)
  assert.equal(fresh.playReport, undefined)
})

test('records all six weekly categories accurately and deletes all counts immediately when turned off', () => {
  const inv = {
    projects: [{ id: 'harbor', name: 'Harbor', repo: 'folk/harbor' }],
    tasks: [
      { id: 't1', project: 'harbor', source: 'manual', title: 'First task', status: 'todo' },
      { id: 't2', project: 'harbor', source: 'manual', title: 'Second task', status: 'todo' },
      { id: 't3', project: 'harbor', source: 'manual', title: 'Third task', status: 'todo' },
    ],
  }
  const game = G.initial(inv)
  enablePlayReport(game)
  assert.equal(playReportEnabled(game), true)

  // 1. Days worked: multiple completions on the same day count once; pulling commits ('behind') does not count.
  assert.equal(recordWorkDay(game, '2026-12-28'), true)
  assert.equal(recordWorkDay(game, '2026-12-28'), false)
  G.record(game, 'complete', 'Pulled commits', {
    project: 'harbor',
    errand: 'behind',
    gold: 5,
    time: +new Date(2026, 11, 29, 12, 0, 0),
  })
  assert.deepEqual(game.playReport.weeks['2026-12-28'].workDays, [0])
  G.record(game, 'complete', 'Shipped patch', {
    project: 'harbor',
    task: 't1',
    gold: 10,
    time: +new Date(2026, 11, 30, 12, 0, 0),
  })
  G.record(game, 'complete', 'Shipped second patch', {
    project: 'harbor',
    task: 't2',
    gold: 10,
    time: +new Date(2026, 11, 30, 15, 0, 0),
  })
  assert.deepEqual(game.playReport.weeks['2026-12-28'].workDays, [0, 2])

  // 2. Mornings finished & time per morning buckets (deduplicated per day).
  assert.equal(bucketForDuration(15_000), 'under1m')
  assert.equal(bucketForDuration(60_000), '1to3m')
  assert.equal(bucketForDuration(179_999), '1to3m')
  assert.equal(bucketForDuration(180_000), '3to5m')
  assert.equal(bucketForDuration(420_000), '5to10m')
  assert.equal(bucketForDuration(900_000), 'over10m')
  assert.equal(bucketForDuration(-50), 'under1m')

  assert.equal(recordMorningFinished(game, 40_000, '2026-12-28'), true)
  assert.equal(recordMorningFinished(game, 90_000, '2026-12-28'), false) // same day ignored
  assert.equal(recordMorningFinished(game, 110_000, '2026-12-29'), true)
  assert.equal(recordMorningFinished(game, 240_000, '2026-12-30'), true)

  // 3. Decrees chosen (including swapping before earning anything on the same turn).
  assert.equal(recordDecree(game, 'lamps', '2026-12-28'), true)
  assert.equal(recordDecree(game, 'tour', '2026-12-28', 'lamps'), true) // swapped lamps -> tour
  assert.equal(recordDecree(game, 'tour', '2026-12-28', 'tour'), false) // same decree no-op
  assert.equal(recordDecree(game, 'wager', '2026-12-29'), true)
  assert.equal(recordDecree(game, 'tour', '2026-12-30'), true)
  assert.equal(recordDecree(game, 'not-a-decree', '2026-12-30'), false)
  assert.equal(recordDecree(game, '__proto__', '2026-12-30'), false)

  // 4. Verdicts given (only allowlisted verdict types).
  assert.equal(recordVerdict(game, 'batch_accept', '2026-12-28'), true)
  assert.equal(recordVerdict(game, 'batch_accept', '2026-12-29'), true)
  assert.equal(recordVerdict(game, 'batch_problem', '2026-12-30'), true)
  assert.equal(recordVerdict(game, 'roadmap_compelling', '2026-12-30'), true)
  assert.equal(recordVerdict(game, 'teammate_approve', '2026-12-30'), false)
  assert.equal(recordVerdict(game, 'light_accept', '2026-12-30'), false)

  // 5. Parts of the game opened (screen keys mapped through strict allowlist).
  assert.equal(partForScreen('desk'), 'review_desk')
  assert.equal(partForScreen('town'), 'city_streets')
  assert.equal(partForScreen('city'), 'city_panel')
  assert.equal(partForScreen('world'), '')
  assert.equal(partForScreen('city/secret-project'), '')
  assert.equal(partForScreen('constructor'), '')

  assert.equal(recordPartOpened(game, 'report', '2026-12-28'), true)
  assert.equal(recordPartOpened(game, 'desk', '2026-12-28'), true)
  assert.equal(recordPartOpened(game, 'desk', '2026-12-30'), true)
  assert.equal(recordPartOpened(game, 'town', '2026-12-30'), true)
  assert.equal(recordPartOpened(game, 'breakthrough-story', '2026-12-30'), true)
  assert.equal(recordPartOpened(game, 'world', '2026-12-30'), false)

  const report = buildWeeklyReport(game, '2026-12-30', '2026-12-30')
  assert.equal(report.format, REPORT_FORMAT)
  assert.equal(report.version, REPORT_VERSION)
  assert.equal(report.week, '2026-12-28')
  assert.equal(report.weekEnd, '2027-01-03')
  assert.equal(report.daysWorked, 2)
  assert.equal(report.morningsFinished, 3)
  assert.deepEqual(
    {
      under1m: report.timePerMorning.under1m,
      '1to3m': report.timePerMorning['1to3m'],
      '3to5m': report.timePerMorning['3to5m'],
      '5to10m': report.timePerMorning['5to10m'],
      over10m: report.timePerMorning.over10m,
      withinThreeMinutes: report.timePerMorning.withinThreeMinutes,
      typicalBucket: report.timePerMorning.typicalBucket,
    },
    {
      under1m: 1,
      '1to3m': 1,
      '3to5m': 1,
      '5to10m': 0,
      over10m: 0,
      withinThreeMinutes: 2,
      typicalBucket: '1to3m',
    },
  )
  assert.deepEqual(report.decreesChosen.byId, { tour: 2, wager: 1 })
  assert.equal(report.decreesChosen.total, 3)
  assert.equal(report.verdictsGiven.total, 4)
  assert.deepEqual(report.verdictsGiven.byType, {
    batch_accept: 2,
    batch_problem: 1,
    roadmap_compelling: 1,
    roadmap_not_yet: 0,
  })
  assert.deepEqual(report.partsOpened.byPart, {
    review_desk: 2,
    breakthroughs: 1,
    city_streets: 1,
    morning_report: 1,
  })
  assert.equal(report.empty, false)

  // Turning off deletes all stored counts immediately; turning back on starts empty.
  disablePlayReport(game)
  assert.equal(game.playReport, undefined)
  assert.equal(playReportEnabled(game), false)
  enablePlayReport(game)
  assert.deepEqual(game.playReport, { enabled: true, weeks: {} })
  const freshReport = buildWeeklyReport(game, '2026-12-28', '2026-12-30')
  assert.equal(freshReport.empty, true)
  assert.equal(freshReport.daysWorked, 0)
  assert.equal(freshReport.morningsFinished, 0)
  assert.equal(freshReport.verdictsGiven.total, 0)
})

test('strictly leaves out project, repo, task, person, file names, and exact times even with rich populated state', () => {
  const secretProjectId = 'glass-harbor-engine'
  const secretProjectName = 'Glass Harbor Billing Engine'
  const secretRepo = 'meridian-folk/glass-harbor-engine'
  const secretTaskId = 'gh:meridian-folk/glass-harbor-engine#404'
  const secretTaskTitle = 'Repair Beacon Valve for Captain Rowan'
  const secretMemo = 'Private note with Mira Alvarez about salary review'
  const secretPersonA = 'Rowan Voss'
  const secretPersonB = 'Mira Alvarez'
  const secretTeammate = 'teammate-sam'
  const secretPath = '/srv/madeup/workspace/glass-harbor-engine/src/valve.py'
  const secretTicketFile = '.scratch/valve-fix/issues/07-beacon-valve.md'
  const exactDate = new Date(2026, 11, 30, 14, 14, 22, 456) // local 14:14:22 on Wed Dec 30, 2026
  const exactIso = exactDate.toISOString()
  const exactMs = String(+exactDate)
  const exactClock = '14:14:22'
  const exactDay = '2026-12-30' // Wednesday — week key must be Monday 2026-12-28 only
  const teammateIso = new Date(2026, 11, 31, 14, 22, 19, 0).toISOString()

  const inv = {
    projects: [
      {
        id: secretProjectId,
        name: secretProjectName,
        repo: secretRepo,
        path: '/srv/madeup/workspace/glass-harbor-engine',
      },
    ],
    tasks: [
      {
        id: secretTaskId,
        project: secretProjectId,
        source: 'github',
        title: secretTaskTitle,
        ref: secretTicketFile,
        memo: secretMemo,
        notes: `Touch ${secretPath} and coordinate with ${secretPersonA}`,
        status: 'todo',
      },
    ],
  }
  const game = G.initial(inv)
  game.custom.push({ id: 'personal-ledger', name: `${secretPersonB} Notes`, goal: secretMemo })
  game.dispatches = [{ title: `Talk by ${secretPersonA} on ${secretRepo}`, at: Date.parse(exactIso) }]
  game.roadmaps = {
    [secretProjectId]: { yes: true, at: Date.parse(exactIso), outline: 'abc123' },
  }

  enablePlayReport(game)

  // Personal merged PR + teammate closure via applyActivity:
  applyActivity(
    game,
    inv,
    [
      {
        kind: 'pr',
        personal: true,
        project: secretProjectId,
        repo: secretRepo,
        number: 404,
        title: `${secretTaskTitle} (${secretPath})`,
        url: `https://github.com/${secretRepo}/pull/404`,
        at: exactIso,
      },
      {
        kind: 'issue',
        personal: false, // teammate closure — must never count as player work or verdict
        project: secretProjectId,
        repo: secretRepo,
        number: 405,
        title: `Closed by ${secretTeammate}`,
        url: `https://github.com/${secretRepo}/issues/405`,
        at: teammateIso,
      },
    ],
  )
  // Judge the personal batch and also let another older batch settle as light_accept.
  const openBatch = game.batches[0]
  assert.ok(openBatch)
  assert.ok(judgeBatch(game, openBatch.id, 'accept', +exactDate))
  recordVerdict(game, 'batch_accept', exactDay)

  const priorDate = new Date(2026, 11, 29, 10, 11, 12, 0)
  game.batches.push({
    id: `github:${secretRepo}#399`,
    project: secretProjectId,
    host: 'github',
    repo: secretRepo,
    day: '2026-12-29',
    firstAt: +priorDate,
    lastAt: +priorDate,
    prs: [{ number: 399, title: `Merged by ${secretPersonB}`, url: `https://github.com/${secretRepo}/pull/399`, at: priorDate.toISOString() }],
    status: 'open',
  })
  settleBatches(game, exactDay, +exactDate) // settles as light_accept (not a player verdict)

  // Complete a task on the same Wednesday with sensitive fields and verify G.complete works too.
  G.record(game, 'complete', `${secretTaskTitle} ${secretPersonA}`, {
    time: +exactDate,
    project: secretProjectId,
    task: 'local:valve-7',
    gold: 10,
  })
  const todayGame = G.initial(inv)
  enablePlayReport(todayGame)
  assert.equal(
    G.complete(todayGame, {
      id: 'local:valve-8',
      project: secretProjectId,
      source: 'local',
      title: `${secretTaskTitle} ${secretPersonA}`,
      ref: secretTicketFile,
      status: 'todo',
    }),
    true,
  )
  assert.equal(buildWeeklyReport(todayGame).daysWorked, 1)
  assert.equal(JSON.stringify(todayGame.playReport).includes(secretProjectId), false)
  assert.equal(JSON.stringify(todayGame.playReport).includes(secretPersonA), false)

  // Record morning, decree, roadmap verdict, and screens (including adversarial screen inputs).
  proclaim(game, 'bulwark', 0)
  recordDecree(game, 'bulwark', exactDay)
  recordMorningFinished(game, 85_000, exactDay)
  recordVerdict(game, 'roadmap_compelling', exactDay)
  recordPartOpened(game, 'city', exactDay)
  recordPartOpened(game, 'town', exactDay)
  recordPartOpened(game, 'desk', exactDay)
  recordPartOpened(game, `city/${secretProjectId}`, exactDay)
  recordPartOpened(game, secretPath, exactDay)

  // Also test migrate() sanitizing an adversarial save that attempts to smuggle secrets inside playReport.
  const migrated = G.migrate(
    {
      ...game,
      playReport: {
        enabled: true,
        owner: secretPersonA,
        exactTime: exactIso,
        weeks: {
          [exactDay]: {
            ...game.playReport.weeks['2026-12-28'],
            project: secretProjectName,
            repo: secretRepo,
            task: secretTaskTitle,
            file: secretPath,
            timestamp: Date.parse(exactIso),
            decrees: { ...game.playReport.weeks['2026-12-28'].decrees, [secretProjectId]: 9 },
            verdicts: { ...game.playReport.weeks['2026-12-28'].verdicts, [secretTeammate]: 4 },
            opened: { ...game.playReport.weeks['2026-12-28'].opened, [secretPath]: 7 },
            morningBuckets: { ...game.playReport.weeks['2026-12-28'].morningBuckets, [exactClock]: 1 },
          },
          [secretRepo]: { mornings: 99 },
        },
      },
    },
    inv,
  )

  const report = buildWeeklyReport(migrated, '2026-12-28', exactDay)
  const md = formatWeeklyReportText(report)
  const json = formatWeeklyReportJson(report)
  const htmlMd = playReportSettingsView(migrated, { week: '2026-12-28', format: 'markdown', today: exactDay })
  const htmlJson = playReportSettingsView(migrated, { week: '2026-12-28', format: 'json', today: exactDay })

  const stored = JSON.stringify(migrated.playReport)
  const built = JSON.stringify(report)

  const forbidden = [
    secretProjectId,
    secretProjectName,
    secretRepo,
    secretTaskId,
    secretTaskTitle,
    secretMemo,
    secretPersonA,
    secretPersonB,
    secretTeammate,
    secretPath,
    secretTicketFile,
    exactIso,
    exactMs,
    exactClock,
    exactDay,
    '404',
    '405',
    '399',
    'valve',
    'Harbor Billing',
  ]

  for (const [label, blob] of [
    ['stored game.playReport', stored],
    ['buildWeeklyReport', built],
    ['Markdown export', md],
    ['JSON export', json],
    ['Settings HTML (Markdown)', htmlMd],
    ['Settings HTML (JSON)', htmlJson],
  ]) {
    for (const needle of forbidden) {
      assert.equal(
        blob.includes(needle),
        false,
        `${label} must not contain sensitive value "${needle}"`,
      )
    }
  }

  // Verify the sanitized counts themselves are intact and teammate/light_accept items stayed excluded.
  assert.equal(report.daysWorked, 1) // only Wednesday (personal PR/task), NOT Thursday teammate closure
  assert.equal(report.morningsFinished, 1)
  assert.equal(report.timePerMorning['1to3m'], 1)
  assert.deepEqual(report.decreesChosen.byId, { bulwark: 1 })
  assert.equal(report.verdictsGiven.total, 2) // 1 batch_accept + 1 roadmap_compelling (not light_accept!)
  assert.deepEqual(report.partsOpened.byPart, { city_panel: 1, city_streets: 1, review_desk: 1 })
})

test('createMorningClock tracks active morning time across pauses, tab hides, day changes, and resets', () => {
  let clock = 1_000_000
  const timer = createMorningClock({ now: () => clock })

  timer.enter('2026-12-30')
  clock += 35_000 // 35s in Morning report
  timer.pause() // user skipped to map or hid tab
  clock += 3_600_000 // 1 hour idle — must NOT count!
  timer.enter('2026-12-30') // user returns to Council & Plan the day
  clock += 55_000 // 55s more -> 90s total (1–3 min bucket)
  const elapsed = timer.finish('2026-12-30')
  assert.equal(elapsed, 90_000)
  assert.equal(bucketForDuration(elapsed), '1to3m')
  assert.equal(timer.activeDay(), '')

  // Finishing a different day yields 0 and clears stale day state.
  timer.enter('2026-12-30')
  clock += 20_000
  assert.equal(timer.finish('2026-12-31'), 0)

  // Reset discards in-progress duration (e.g. when play report is turned off).
  timer.enter('2026-12-31')
  clock += 120_000
  timer.reset()
  assert.equal(timer.finish('2026-12-31'), 0)
})

test('full report preview appears verbatim before Copy and Save controls, and HTML stays safe', () => {
  const game = G.initial({ projects: [], tasks: [] })

  // Off state: no preview, no copy/save controls.
  const offHtml = playReportSettingsView(game, { today: '2026-12-30' })
  assertSafeHtml(offHtml, 'playReportSettingsView off')
  assert.match(offHtml, /Turn on weekly play report/)
  assert.doesNotMatch(offHtml, /play-report-copy/)
  assert.doesNotMatch(offHtml, /play-report-save/)
  assert.doesNotMatch(offHtml, /playReportPreview/)

  // Chronicle hides Weekly play report button when off.
  const [, chronOff] = chroniclePanel({ game, tasks: new Map(), projectName: (id) => id, watchHtml: '' })
  assert.doesNotMatch(chronOff, /Weekly play report/)

  // Turn on and record sample events.
  enablePlayReport(game)
  recordWorkDay(game, '2026-12-28')
  recordMorningFinished(game, 95_000, '2026-12-28')
  recordDecree(game, 'lamps', '2026-12-28')
  recordVerdict(game, 'batch_accept', '2026-12-28')
  recordPartOpened(game, 'desk', '2026-12-28')

  // Chronicle shows Weekly play report link when on.
  const [, chronOn] = chroniclePanel({ game, tasks: new Map(), projectName: (id) => id, watchHtml: '' })
  assert.match(chronOn, /Weekly play report/)

  // Settings Saves section embeds the full report preview BEFORE Copy and Save buttons.
  for (const format of ['markdown', 'json']) {
    const exported = exportWeeklyReport(game, { week: '2026-12-28', format, today: '2026-12-30' })
    const onHtml = playReportSettingsView(game, { week: '2026-12-28', format, today: '2026-12-30' })
    assertSafeHtml(onHtml, `playReportSettingsView on (${format})`)

    const previewIdx = onHtml.indexOf('class="playReportPreview"')
    const copyIdx = onHtml.indexOf('data-act="play-report-copy"')
    const saveIdx = onHtml.indexOf('data-act="play-report-save"')
    assert.ok(previewIdx > 0, `${format}: preview element present`)
    assert.ok(copyIdx > previewIdx, `${format}: Copy button appears after full report preview`)
    assert.ok(saveIdx > previewIdx, `${format}: Save button appears after full report preview`)
    assert.match(onHtml, /Turn off &amp; delete counts/)

    // Exact text inside <pre> matches exported.text (with HTML entities decoded).
    const match = onHtml.match(/<pre class="playReportPreview"[^>]*>([\s\S]*?)<\/pre>/)
    assert.ok(match, `${format}: <pre> preview found`)
    const unescaped = match[1]
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&amp;', '&')
    assert.equal(unescaped, exported.text)

    if (format === 'json') {
      const parsed = JSON.parse(exported.text)
      assert.equal(parsed.format, REPORT_FORMAT)
      assert.equal(parsed.version, REPORT_VERSION)
      assert.equal(parsed.week, '2026-12-28')
      assert.equal(parsed.weekEnd, '2027-01-03')
      assert.equal(parsed.daysWorked, 1)
      assert.equal(parsed.morningsFinished, 1)
      assert.equal(parsed.timePerMorning['1to3m'], 1)
      assert.equal(parsed.decreesChosen.lamps, 1)
      assert.equal(parsed.verdictsGiven.total, 1)
      assert.equal(parsed.partsOpened.review_desk, 1)
      assert.equal(exported.filename, 'meridian-play-report-2026-12-28.json')
    } else {
      assert.match(exported.text, /# Meridian weekly play report/)
      assert.match(exported.text, /Night of Lanterns \(lamps\): 1/)
      assert.match(exported.text, /Batch accepted: 1/)
      assert.match(exported.text, /Review desk \(review_desk\): 1/)
      assert.equal(exported.filename, 'meridian-play-report-2026-12-28.md')
    }
  }

  // Settings panel integrates play report in the Saves and exports section.
  const [, settingsBody] = settingsPanel({
    key: 'settings',
    game,
    inventory: { projects: [], tasks: [], truncated: [], synced: {}, errors: {} },
    busy: false,
    projectName: (id) => id,
    watchHtml: '',
    setup: { section: 'saves', playReportWeek: '2026-12-28', playReportFormat: 'markdown', playReportToday: '2026-12-30' },
  })
  assert.match(settingsBody, /Weekly play report/)
  assert.match(settingsBody, /playReportPreview/)

  // Hostile week/format arguments stay escaped and safe.
  const hostileHtml = playReportSettingsView(game, {
    week: '"><script>alert(1)</script>',
    format: '<img src=x onerror=alert(1)>',
    today: '2026-12-30',
  })
  assertSafeHtml(hostileHtml, 'hostile args')
})

test('week boundaries normalize to Monday-Sunday, separate weeks, and prune beyond MAX_WEEKS', () => {
  assert.deepEqual(weekOf('2026-12-28'), { week: '2026-12-28', dayIndex: 0 }) // Monday
  assert.deepEqual(weekOf('2027-01-03'), { week: '2026-12-28', dayIndex: 6 }) // Sunday
  assert.deepEqual(weekOf('2027-01-04'), { week: '2027-01-04', dayIndex: 0 }) // Next Monday
  assert.equal(weekOf('2026-02-31'), null) // Invalid calendar date
  assert.equal(weekOf('not-a-date'), null)
  assert.deepEqual(weekRange('2026-12-30'), { start: '2026-12-28', end: '2027-01-03' })

  // tidyPlayReport merges non-Monday keys in the same week and caps at MAX_WEEKS.
  const manyWeeks = {}
  const base = Date.UTC(2025, 0, 6) // Monday 2025-01-06
  for (let i = 0; i < MAX_WEEKS + 8; i++) {
    const d = new Date(base + i * 7 * 86400000).toISOString().slice(0, 10)
    manyWeeks[d] = { workDays: [0], mornings: 1, morningDays: [0], morningBuckets: { under1m: 1 } }
  }
  const tidied = tidyPlayReport({ enabled: true, weeks: manyWeeks })
  assert.equal(Object.keys(tidied.weeks).length, MAX_WEEKS)

  const merged = tidyPlayReport({
    enabled: true,
    weeks: {
      '2026-12-28': { workDays: [0], decrees: { lamps: 1 } },
      '2026-12-30': { workDays: [2], decrees: { lamps: 1, tour: 1 } },
    },
  })
  assert.deepEqual(Object.keys(merged.weeks), ['2026-12-28'])
  assert.deepEqual(merged.weeks['2026-12-28'].workDays, [0, 2])
  assert.deepEqual(merged.weeks['2026-12-28'].decrees, { lamps: 2, tour: 1 })

  // Multiple weeks appear newest-first in availableWeeks and render a week selector.
  const game = G.initial({ projects: [], tasks: [] })
  enablePlayReport(game)
  recordWorkDay(game, '2026-12-22')
  recordWorkDay(game, '2026-12-30')
  const weeks = availableWeeks(game, '2026-12-30')
  assert.deepEqual(weeks, ['2026-12-28', '2026-12-21'])
  const html = playReportSettingsView(game, { week: '2026-12-21', today: '2026-12-30' })
  assert.match(html, /data-play-report-week/)
  assert.match(html, /2026-12-21 to 2026-12-27/)
  assert.match(html, /2026-12-28 to 2027-01-03/)

  // Sanity-check all documented constants remain populated.
  assert.equal(MORNING_BUCKETS.length, 5)
  assert.ok(Object.keys(decrees).length >= 6)
  assert.equal(Object.keys(VERDICT_TYPES).length, 4)
  assert.ok(Object.keys(GAME_PARTS).length >= 20)
})

test('backdated events older than all MAX_WEEKS retained buckets do not throw and leave retained weeks intact', () => {
  const inv = { projects: [{ id: 'harbor', name: 'Harbor' }], tasks: [] }
  const game = G.initial(inv)
  enablePlayReport(game)

  // Fill MAX_WEEKS (52) consecutive weekly buckets starting Monday 2026-01-05 through 2026-12-28.
  const firstRetained = Date.UTC(2026, 0, 5)
  const expectedWeeks = []
  for (let i = 0; i < MAX_WEEKS; i++) {
    const monday = new Date(firstRetained + i * 7 * 86400000).toISOString().slice(0, 10)
    expectedWeeks.push(monday)
    assert.equal(recordWorkDay(game, monday), true)
  }
  assert.equal(Object.keys(game.playReport.weeks).length, MAX_WEEKS)

  // A backdated event before all retained weeks must safely return false without throwing.
  const backdatedDay = '2025-12-17' // week 2025-12-15, older than 2026-01-05
  assert.equal(recordWorkDay(game, backdatedDay), false)
  assert.equal(recordMorningFinished(game, 45_000, backdatedDay), false)
  assert.equal(recordDecree(game, 'lamps', backdatedDay), false)
  assert.equal(recordVerdict(game, 'batch_accept', backdatedDay), false)
  assert.equal(recordPartOpened(game, 'desk', backdatedDay), false)

  // Completing work dated before all retained weeks must still record in history without throwing.
  const backdatedTime = +new Date(2025, 11, 17, 12, 0, 0)
  assert.doesNotThrow(() => {
    G.record(game, 'complete', 'Backdated completion', {
      project: 'harbor',
      task: 'manual:old-work',
      gold: 10,
      time: backdatedTime,
    })
  })
  assert.equal(game.history.some((e) => e.kind === 'complete' && e.task === 'manual:old-work'), true)
  assert.deepEqual(Object.keys(game.playReport.weeks).sort(), expectedWeeks)
})
