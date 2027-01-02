import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import * as M from './public/morning.mjs'
import {
  applyAthenaeum,
  applyKnowledgeErrands,
  charterBrief,
  critiqueBrief,
  ensureAthenaeumPins,
  estatesOf,
  estateLights,
  estateRhythm,
  estateStanding,
  keepKnowledgeErrandItems,
  keepKnowledgeItem,
  knowledgeErrandCheck,
  knowledgeUpkeep,
  linkedNotesFor,
  pinEstate,
  triageBrief,
  waiveKnowledgeErrand,
} from './public/athenaeum.mjs'
import { applySurvey } from './public/upkeep.mjs'
import { errandId } from './public/errands.mjs'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-06-15T12:00:00Z')

test('The Athenaeum unites Obsidian estates and personal projects, tracks study-days, and honors Keep waivers', () => {
  const game = G.initial({ projects: [{ id: 'web-app', name: 'Web App' }], tasks: [] })
  game.custom.push({ id: 'personal:book', name: 'Book Notes', group: 'Personal', founded: NOW - 2 * DAY })

  const feed = {
    estates: [
      { id: 'athenaeum:strategy', name: 'Strategy', source: 'obsidian', folder: 'Strategy', noteCount: 4, lastTouched: Math.floor((NOW - DAY) / 1000) },
    ],
    tasks: [
      { id: 'note:main/Strategy/a.md#1', estate: 'athenaeum:strategy', title: 'Draft outline', status: 'done', updatedAt: Math.floor((NOW - 2 * DAY) / 1000) },
      { id: 'note:main/Strategy/a.md#2', estate: 'athenaeum:strategy', title: 'Review draft', status: 'done', updatedAt: Math.floor((NOW - DAY) / 1000) },
      { id: 'note:main/Strategy/a.md#3', estate: 'athenaeum:strategy', title: 'Share with team', status: 'done', updatedAt: Math.floor((NOW - DAY) / 1000) },
      { id: 'note:main/Strategy/a.md#4', estate: 'athenaeum:strategy', title: 'Follow up', status: 'todo', updatedAt: Math.floor((NOW - DAY) / 1000) },
    ],
    inquiries: [
      { id: 'inquiry:main/Strategy/a.md', estate: 'athenaeum:strategy', project: 'web-app', projects: ['web-app'], leagues: ['suite'], title: 'Q3 Architecture', kind: 'draft', ref: 'Strategy/a.md', source: 'obsidian' },
    ],
    signals: [
      { id: 'cooling_draft:main/Strategy/a.md', estate: 'athenaeum:strategy', kind: 'cooling_draft', title: 'Q3 Architecture', ref: 'Strategy/a.md', days: 25 },
      { id: 'loose_inbox:main/Inbox/raw.md', estate: 'athenaeum:strategy', kind: 'loose_inbox', title: 'Raw Note', ref: 'Inbox/raw.md', days: 9 },
    ],
    activity: [],
  }

  const estates = estatesOf(game, feed)
  assert.deepEqual(estates.map((e) => e.id), ['personal:book', 'athenaeum:strategy'])

  // Importing historical checked notes must NOT advance active wonder construction.
  game.gold = 200
  assert.equal(G.build(game, 0), true)
  assert.equal(G.works(game)[0].done, 0)

  const credited = applyAthenaeum(game, feed, NOW)
  assert.equal(credited.length, 1)
  assert.equal(credited[0].count, 3)
  assert.equal(G.works(game)[0].done, 0)
  assert.deepEqual(G.settle(game), [])
  // Private Obsidian checkbox text must never leak into saved history.
  const savedJson = JSON.stringify(game)
  assert.ok(!savedJson.includes('Draft outline'))
  assert.ok(!savedJson.includes('Review draft'))
  assert.ok(!savedJson.includes('Share with team'))
  // Re-applying is idempotent.
  assert.equal(applyAthenaeum(game, feed, NOW).length, 0)

  const standing = estateStanding(estates[1], game, feed, NOW)
  assert.equal(standing.stage.name, 'Garden Cloister')
  assert.equal(standing.studyDays, 2)
  assert.equal(standing.lightStage, 'lit')
  assert.equal(standing.openTasks.length, 1)

  // Personal study estates include effective open tasks from game.copies + game.changes.
  game.copies['manual:1'] = { id: 'manual:1', project: 'personal:book', title: 'Read chapter 4', status: 'todo', source: 'manual' }
  game.copies['manual:2'] = { id: 'manual:2', project: 'personal:book', title: 'Outline chapter 1', status: 'todo', source: 'manual' }
  game.copies['manual:3'] = { id: 'manual:3', project: 'personal:book', title: 'Old draft idea', status: 'todo', source: 'manual' }
  game.changes['manual:2'] = { status: 'done' }
  game.changes['manual:3'] = { archived: true }
  const personalStanding = estateStanding(estates[0], game, feed, NOW)
  assert.deepEqual(
    personalStanding.openTasks.map((t) => t.title),
    ['Read chapter 4'],
  )
  const { tasks } = G.catalog({ projects: [{ id: 'web-app', name: 'Web App' }], tasks: [] }, game, NOW)
  const personalFromCatalog = estateStanding(estates[0], game, feed, NOW, tasks)
  assert.deepEqual(
    personalFromCatalog.openTasks.map((t) => t.title),
    ['Read chapter 4'],
  )

  // Upkeep signals honor per-item Keep waivers and auto-clear when fixed in the vault.
  assert.equal(knowledgeUpkeep(feed, game).length, 2)
  assert.equal(keepKnowledgeItem(game, 'athenaeum:strategy', 'cooling_draft', 'Strategy/a.md'), true)
  assert.equal(knowledgeUpkeep(feed, game).length, 1)

  // Cross-links and chartering connect notes cleanly to coding cities.
  const linked = linkedNotesFor('web-app', feed, ['suite'])
  assert.equal(linked.length, 1)
  const brief = charterBrief(linked[0], { id: 'web-app', name: 'Web App', path: 'web-app' })
  assert.match(brief, /Charter from The Athenaeum · Q3 Architecture/)
  assert.match(brief, /Source note: Strategy\/a\.md/)
  assert.match(brief, /Do not modify the Obsidian vault/)
})

test('applyAthenaeum keeps save payload compact even for a 20,000-checkbox vault across years', () => {
  const game = G.initial({ projects: [], tasks: [] })
  const tasks = []
  for (let note = 0; note < 2000; note++) {
    const updatedAt = Math.floor((NOW - (note % 500) * DAY) / 1000)
    for (let item = 0; item < 10; item++) {
      tasks.push({
        id: `note:main/Archive/n${note}.md#${item}`,
        estate: 'athenaeum:main/archive',
        title: `Completed item ${note}-${item}`,
        status: 'done',
        updatedAt,
      })
    }
  }
  const feed = {
    estates: [{ id: 'athenaeum:main/archive', name: 'Archive', source: 'obsidian', folder: 'Archive', noteCount: 2000 }],
    tasks,
    inquiries: [],
    signals: [],
    activity: [],
  }
  const credited = applyAthenaeum(game, feed, NOW)
  assert.equal(credited.length, 1)
  assert.equal(credited[0].count, 20000)
  // Re-running is idempotent and save size stays tiny (well under 4 MiB server limit).
  assert.equal(applyAthenaeum(game, feed, NOW).length, 0)
  const migrated = G.migrate(JSON.parse(JSON.stringify(game)))
  assert.ok(JSON.stringify(migrated).length < 256 * 1024)
  const standing = estateStanding(feed.estates[0], migrated, null, NOW)
  assert.equal(standing.completions, 20000)
  assert.equal(standing.studyDays, 500)

  // Editing an already-imported note on a later day changes file mtime (`updatedAt`)
  // without inflating completion totals or study-days.
  const editedFeed = {
    ...feed,
    tasks: feed.tasks.map((t) => ({ ...t, updatedAt: Math.floor((NOW + DAY) / 1000) })),
    activity: [
      // Historical activity older than the 180-day cutoff must not be double-counted.
      { estate: 'athenaeum:main/archive', at: NOW - 499 * DAY },
      { estate: 'athenaeum:main/archive', at: NOW - 300 * DAY },
    ],
  }
  assert.equal(applyAthenaeum(migrated, editedFeed, NOW + DAY).length, 0)
  const afterEdit = estateStanding(feed.estates[0], migrated, editedFeed, NOW + DAY)
  assert.equal(afterEdit.completions, 20000)
  assert.equal(afterEdit.studyDays, 500)
})

test('first-scan baseline and older saves pay zero retroactive gold, then newly checked boxes pay tapered gold', () => {
  const game = G.initial({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
  const startGold = game.gold
  const historical = Array.from({ length: 500 }, (_, i) => ({
    id: `note:v/Field/old.md#${i}`,
    estate: 'athenaeum:v/field',
    vault: 'v',
    title: `Old item ${i}`,
    status: 'done',
    updatedAt: Math.floor((NOW - 30 * DAY) / 1000),
  }))
  const firstFeed = {
    estates: [
      {
        id: 'athenaeum:v/field',
        name: 'Field Notes',
        source: 'obsidian',
        vault: 'v',
        folder: 'Field',
        configured: true,
        noteCount: 10,
        lastTouched: Math.floor(NOW / 1000),
      },
    ],
    tasks: historical,
    inquiries: [],
    signals: [],
    activity: [],
  }

  // First scan establishes zero-gold baseline.
  const base = applyAthenaeum(game, firstFeed, NOW)
  assert.equal(base.length, 1)
  assert.equal(game.gold, startGold)
  assert.equal(game.study['athenaeum:v/field'].baselined, true)

  // Older save lacking `baselined` flag migrates safely with baselined=true and zero windfall.
  const olderSave = JSON.parse(JSON.stringify(game))
  delete olderSave.study['athenaeum:v/field'].baselined
  const migrated = G.migrate(olderSave)
  assert.equal(migrated.study['athenaeum:v/field'].baselined, true)
  assert.equal(applyAthenaeum(migrated, firstFeed, NOW).length, 0)
  assert.equal(migrated.gold, startGold)

  // Checking off 4 new vault boxes pays tapered 10 + 10 + 10 + 5 = 35 gold once.
  const fourNew = Array.from({ length: 4 }, (_, i) => ({
    id: `note:v/Field/today.md#${i}`,
    estate: 'athenaeum:v/field',
    vault: 'v',
    title: `Secret new note ${i}`,
    status: 'done',
    updatedAt: Math.floor((NOW + i * 60_000) / 1000),
  }))
  const nextFeed = { ...firstFeed, tasks: [...historical, ...fourNew] }
  const earnedEntries = applyAthenaeum(migrated, nextFeed, NOW + 5 * 60_000)
  assert.equal(earnedEntries.length, 4)
  assert.equal(migrated.gold, startGold + 35)
  assert.equal(applyAthenaeum(migrated, nextFeed, NOW + 10 * 60_000).length, 0)
  assert.equal(migrated.gold, startGold + 35)

  // Unplanned vault prose stays out of save.json, and study-days stay separate from coding city-days.
  assert.ok(!JSON.stringify(migrated).includes('Secret new note'))
  assert.equal(G.days(migrated), 0)
})

test('planning a vault task pays planned bonus on rescan, clears timer, and refuses manual completion', () => {
  const now = Date.now()
  const game = G.initial({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
  const feed = {
    estates: [
      {
        id: 'athenaeum:v/essays',
        name: 'Essays',
        source: 'obsidian',
        vault: 'v',
        folder: 'Essays',
        configured: true,
        noteCount: 3,
        lastTouched: Math.floor(now / 1000),
      },
    ],
    tasks: [
      {
        id: 'note:v/Essays/ch3.md#0',
        estate: 'athenaeum:v/essays',
        vault: 'v',
        title: 'Outline chapter 3',
        status: 'todo',
        due: '',
        ref: 'Essays/ch3.md',
        noteTitle: 'Chapter 3',
        uri: 'obsidian://open?vault=Notes&file=Essays/ch3.md',
        updatedAt: Math.floor(now / 1000),
      },
    ],
    inquiries: [],
    signals: [],
    activity: [],
  }

  // Baseline empty estate on scan 1.
  applyAthenaeum(game, feed, now)
  const { tasks } = G.catalog({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] }, game, now, feed)
  const noteTask = tasks.get('note:v/Essays/ch3.md#0')
  assert.ok(noteTask)
  assert.equal(noteTask.source, 'notes')

  // Vault tasks cannot be manually checked off inside Meridian, but can be planned and focused.
  assert.equal(G.complete(game, noteTask), false)
  assert.equal(G.plan(game, noteTask), true)
  game.timer = { id: noteTask.id, until: now + 25 * 60_000, duration: 25 }

  const beforeGold = game.gold
  const doneAt = now + 60_000
  const doneFeed = {
    ...feed,
    tasks: [{ ...feed.tasks[0], status: 'done', updatedAt: Math.floor(doneAt / 1000) }],
  }
  const credited = applyAthenaeum(game, doneFeed, doneAt)
  assert.equal(credited.length, 1)
  assert.equal(game.gold, beforeGold + 15) // 10 task + 5 planned bonus
  assert.equal(game.timer, null)
  assert.equal(game.changes[noteTask.id]?.status, 'done')

  // Turn rollover drops the finished planned vault task from carryover.
  G.turnOver(game)
  assert.equal(game.plan.includes(noteTask.id), false)
})

test('knowledge errands post, prove clearance, respect Keep waivers, survive Git survey, and pause on failed scan', () => {
  const game = G.initial({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
  const feed = {
    estates: [
      {
        id: 'athenaeum:v/field',
        name: 'Field Notes',
        source: 'obsidian',
        vault: 'v',
        folder: 'Field',
        configured: true,
        noteCount: 5,
        lastTouched: Math.floor(NOW / 1000),
      },
    ],
    tasks: [],
    inquiries: [],
    signals: [
      {
        id: 'cooling_draft:v/Field/a.md',
        estate: 'athenaeum:v/field',
        vault: 'v',
        kind: 'cooling_draft',
        title: 'Sensor drift',
        ref: 'Field/a.md',
        uri: 'obsidian://open?vault=Notes&file=Field/a.md',
        days: 24,
      },
      {
        id: 'cooling_draft:v/Field/b.md',
        estate: 'athenaeum:v/field',
        vault: 'v',
        kind: 'cooling_draft',
        title: 'Old outline',
        ref: 'Field/b.md',
        uri: 'obsidian://open?vault=Notes&file=Field/b.md',
        days: 22,
      },
    ],
    activity: [],
  }

  const first = applyKnowledgeErrands(game, feed, NOW)
  const eid = errandId('athenaeum:v/field', 'cooling_draft')
  assert.deepEqual(first.posted, [eid])
  assert.equal(game.athenaeumPins[0], 'athenaeum:v/field')

  // Git survey for coding cities must NOT wipe knowledge errands.
  applySurvey(game, { cities: { tidepool: { last: Math.floor(NOW / 1000), loose: { count: 0 }, unsent: { count: 0 }, idle: { count: 0 }, behind: 0, remote: true } } }, new Map([['tidepool', { id: 'tidepool', name: 'Tidepool' }]]), '', NOW)
  assert.ok(game.errands[eid])

  // Check returns note URIs and allows per-item Keep.
  const check = knowledgeErrandCheck(game, eid, feed, NOW)
  assert.equal(check.items.length, 2)
  assert.equal(check.items[0].uri, 'obsidian://open?vault=Notes&file=Field/a.md')
  assert.equal(check.canKeep, true)

  // Failed/incomplete scan must NOT clear or pay errands.
  const failedFeed = { ...feed, signals: [], errors: ['Vault unavailable'] }
  const failed = applyKnowledgeErrands(game, failedFeed, NOW + DAY)
  assert.equal(failed.cleared.length, 0)
  assert.ok(game.errands[eid] && !game.errands[eid].done)

  // Keeping all items without clearing any real draft waives with 0 gold.
  const goldBeforeWaive = game.gold
  const keptAll = keepKnowledgeErrandItems(game, eid, null, feed, NOW)
  assert.equal(keptAll.waived, true)
  assert.equal(keptAll.cleared.length, 0)
  assert.equal(game.gold, goldBeforeWaive)
  assert.equal(game.errands[eid], undefined)

  // Re-posting on a fresh estate, fixing 1 draft in Obsidian and keeping the 2nd pays once!
  delete game.waived[eid]
  applyKnowledgeErrands(game, feed, NOW)
  assert.ok(game.errands[eid])
  const oneFixedFeed = { ...feed, signals: [feed.signals[1]] }
  applyKnowledgeErrands(game, oneFixedFeed, NOW + DAY)
  const afterOne = knowledgeErrandCheck(game, eid, oneFixedFeed, NOW + DAY)
  assert.equal(afterOne.removed, 1)
  assert.equal(afterOne.remainingCount, 1)

  const goldBeforePartial = game.gold
  const finish = keepKnowledgeErrandItems(game, eid, ['Field/b.md'], oneFixedFeed, NOW + DAY)
  assert.equal(finish.cleared.length, 1)
  assert.ok(game.gold > goldBeforePartial)
  assert.equal(game.errands[eid].done, NOW + DAY)
})

test('Estate rhythms, tribute, suggestion cap, pin swapping, morning views, and read-only briefs work together', () => {
  const game = G.initial({
    projects: [
      { id: 'tidepool', name: 'Tidepool' },
      { id: 'harbor', name: 'Harbor Ledger' },
    ],
    tasks: [],
  })
  game.custom.push({ id: 'study:reading', name: 'Reading List', group: 'Personal', study: true, founded: NOW })
  const feed = {
    estates: [
      { id: 'athenaeum:v/field', name: 'Field Notes', source: 'obsidian', vault: 'v', configured: true, noteCount: 4, lastTouched: Math.floor(NOW / 1000) },
      { id: 'athenaeum:v/~archive-1234', name: 'Archive', source: 'obsidian', vault: 'v', configured: false, noteCount: 20, lastTouched: Math.floor((NOW - 90 * DAY) / 1000) },
    ],
    tasks: [
      { id: 'note:v/Field/a.md#0', estate: 'athenaeum:v/field', title: 'Draft notes', status: 'todo', updatedAt: Math.floor(NOW / 1000) },
      { id: 'note:v/Field/a.md#1', estate: 'athenaeum:v/field', title: 'Polish figures', status: 'todo', updatedAt: Math.floor(NOW / 1000) },
    ],
    inquiries: [],
    signals: [],
    activity: [],
  }
  const estates = estatesOf(game, feed)
  ensureAthenaeumPins(game, estates, feed)
  assert.equal(pinEstate(game, 'study:reading', 0), true)
  assert.equal(game.athenaeumPins[0], 'study:reading')

  // Auto-discovered folder with 0 open tasks defaults to resting; configured estate defaults to monthly.
  assert.equal(estateRhythm(estates.find((e) => e.id === 'athenaeum:v/~archive-1234'), game, 0), 'resting')
  assert.equal(estateRhythm(estates.find((e) => e.id === 'athenaeum:v/field'), game, 2), 'monthly')

  // Tribute includes lit Estates at 2 + stageTier, and resting Estates send 0.
  game.study = { 'athenaeum:v/field': { total: 6, days: ['2026-06-15'], olderDays: 0, seen: '', last: NOW, baselined: true } }
  const elights = estateLights(game, estates, feed, NOW)
  assert.equal(elights.get('athenaeum:v/field').tier, 3) // Scriptorium
  assert.equal(elights.get('athenaeum:v/~archive-1234').stage, 'resting')

  // Finish one coding task so the day has work and tribute pays.
  const { tasks } = G.catalog(
    {
      projects: [
        { id: 'tidepool', name: 'Tidepool' },
        { id: 'harbor', name: 'Harbor Ledger' },
      ],
      tasks: [
        { id: 't1', project: 'tidepool', title: 'Fix sync', status: 'todo', source: 'local' },
        { id: 't2', project: 'harbor', title: 'Ship check', status: 'todo', source: 'local' },
        { id: 't3', project: 'tidepool', title: 'Trim logs', status: 'todo', source: 'local' },
      ],
    },
    game,
    NOW,
    feed,
  )
  // Suggestion cap: at most 1 knowledge task suggested when coding tasks are waiting.
  const suggested = G.suggest(game, tasks, 3)
  assert.equal(suggested.length, 3)
  assert.ok(suggested.filter((t) => t.source === 'notes' || G.isEstate(game, t.project)).length <= 1)

  G.complete(game, tasks.get('t1'))
  const allLights = new Map([
    ['tidepool', { stage: 'lit' }],
    ['harbor', { stage: 'lit' }],
    ...elights,
  ])
  const trib = G.tribute(game, allLights)
  const fieldRow = trib.cities.find((c) => c.id === 'athenaeum:v/field')
  const archiveRow = trib.cities.find((c) => c.id === 'athenaeum:v/~archive-1234')
  assert.equal(fieldRow.gold, 5) // 2 base + 3 Scriptorium tier
  assert.equal(archiveRow.gold, 0) // resting

  // Morning dayPage renders an Estate task using estateVista cleanly.
  const dayHtml = M.dayPage({
    game,
    tasks,
    slots: ['note:v/Field/a.md#0', 't2', 't3'],
    crest: () => '<i></i>',
    projectName: (id) => id,
    short: (t) => t.title,
    light: allLights,
  }).body
  assert.match(dayHtml, /estateVista/)
  assert.match(dayHtml, /athenaeum\.webp/)

  // Read-only briefs never instruct editing the vault.
  const crit = critiqueBrief({ title: 'Sensor drift', ref: 'Field/a.md', kind: 'draft' }, { name: 'Field Notes' })
  assert.match(crit, /Critique draft · Sensor drift/)
  assert.match(crit, /Do not modify any file in the Obsidian vault/)
  const tri = triageBrief('loose_inbox', [{ ref: 'Inbox/raw.md', title: 'Raw' }], { name: 'Inbox' })
  assert.match(tri, /Triage loose inbox notes/)
  assert.match(tri, /Do not move, edit, or delete/)
  const ch = charterBrief({ title: 'Sensor drift', ref: 'Field/a.md' }, { name: 'Tidepool', path: 'tidepool' }, 'Key findings')
  assert.match(ch, /Critique notes/)
  assert.match(ch, /Key findings/)
  assert.equal(waiveKnowledgeErrand(game, 'missing', feed), false)
})

test('rewording an already-checked vault checkbox pays 0 gold while checking off an observed open box still pays', () => {
  const game = G.initial({ projects: [], tasks: [] })
  const feed = {
    estates: [{ id: 'athenaeum:v/essays', name: 'Essays', source: 'obsidian', vault: 'v', configured: true, noteCount: 2, lastTouched: Math.floor(NOW / 1000) }],
    tasks: [
      { id: 'note:v/Essays/ch1.md#read-chapter', estate: 'athenaeum:v/essays', title: 'Read chapter', status: 'done', updatedAt: Math.floor(NOW / 1000) },
      { id: 'note:v/Essays/ch1.md#outline-ch2', estate: 'athenaeum:v/essays', title: 'Outline ch 2', status: 'todo', updatedAt: Math.floor(NOW / 1000) },
    ],
    inquiries: [],
    signals: [],
    activity: [],
  }
  applyAthenaeum(game, feed, NOW)
  assert.equal(game.gold, 25)
  assert.equal(game.study['athenaeum:v/essays'].total, 1)

  // Reword already-checked box ("Read chapter" -> "Read first chapter") produces a new task ID without net new completions.
  feed.tasks[0] = {
    id: 'note:v/Essays/ch1.md#read-first-chapter',
    estate: 'athenaeum:v/essays',
    title: 'Read first chapter',
    status: 'done',
    updatedAt: Math.floor((NOW + 60_000) / 1000),
  }
  const rewordRes = applyAthenaeum(game, feed, NOW + 60_000)
  assert.equal(rewordRes.length, 0)
  assert.equal(game.gold, 25)
  assert.equal(game.study['athenaeum:v/essays'].total, 1)

  // Checking off the previously observed open box pays even if the old checked box is deleted in the same scan.
  feed.tasks = [
    {
      id: 'note:v/Essays/ch1.md#outline-ch2',
      estate: 'athenaeum:v/essays',
      title: 'Outline ch 2',
      status: 'done',
      updatedAt: Math.floor((NOW + 120_000) / 1000),
    },
  ]
  const doneRes = applyAthenaeum(game, feed, NOW + 120_000)
  assert.equal(doneRes.length, 1)
  assert.equal(game.gold, 35)
  assert.equal(game.study['athenaeum:v/essays'].total, 2)
})

test('historical estateLights excludes personal studies and Estates founded after the day being settled', () => {
  const today = Date.parse('2026-06-15T15:00:00Z')
  const yesterdayEnd = Date.parse('2026-06-15T03:59:59Z')
  const twoDaysAgo = Date.parse('2026-06-13T15:00:00Z')
  const game = G.initial({ projects: [], tasks: [] })
  game.custom.push(
    { id: 'study:new', name: 'New Study', group: 'Personal', study: true, founded: today },
    { id: 'study:old', name: 'Old Study', group: 'Personal', study: true, founded: twoDaysAgo },
  )
  const feed = {
    estates: [
      { id: 'athenaeum:v/future', name: 'Brand New Vault Folder', source: 'obsidian', configured: true, noteCount: 1, lastTouched: Math.floor(today / 1000) },
      { id: 'athenaeum:v/existing', name: 'Existing Notes', source: 'obsidian', configured: true, noteCount: 2, lastTouched: Math.floor(twoDaysAgo / 1000) },
    ],
    tasks: [],
    inquiries: [],
    signals: [],
    activity: [],
  }
  const estates = estatesOf(game, feed)
  const pastLights = estateLights(game, estates, feed, yesterdayEnd, null, true)
  assert.equal(pastLights.has('study:new'), false, 'Personal study founded today must be excluded from yesterday')
  assert.equal(pastLights.has('athenaeum:v/future'), false, 'Vault folder with no activity before cutoff must be excluded')
  assert.equal(pastLights.get('study:old')?.stage, 'lit')
  assert.equal(pastLights.get('athenaeum:v/existing')?.stage, 'lit')

  // An existing Reading Bench that earns its first completion TODAY still settles at tier 0 (2 gold) for yesterday.
  G.record(game, 'complete', 'Finished reading note', {
    time: today,
    project: 'study:old',
    task: 'manual-1',
    origin: 'manual',
    gold: 10,
  })
  const pastAfterCompletion = estateLights(game, estates, feed, yesterdayEnd, null, true)
  assert.equal(pastAfterCompletion.get('study:old')?.tier, 0)
  assert.equal(pastAfterCompletion.get('study:old')?.stageName, 'Reading Bench')
  const currentAfterCompletion = estateLights(game, estates, feed, today, null, false)
  assert.equal(currentAfterCompletion.get('study:old')?.tier, 1)
  assert.equal(currentAfterCompletion.get('study:old')?.stageName, 'Study')
})

test('morning report vista counts paid vault completions only once without inflating stage', () => {
  const game = G.initial({ projects: [], tasks: [] })
  const estId = 'athenaeum:v/essays'
  game.study = { [estId]: { total: 4, days: ['2026-06-15'], olderDays: 0, seen: '', last: NOW, baselined: true } }
  for (let idx = 0; idx < 4; idx++) {
    G.record(game, 'complete', 'Completed note item', {
      time: NOW - (4 - idx) * 60_000,
      project: estId,
      task: `note:${idx}`,
      origin: 'notes',
      estate: true,
      gold: 10,
    })
  }
  const html = M.reportPage({
    game,
    story: {
      since: '2026-06-14',
      days: [['2026-06-15', []]],
      cities: [],
      bonus: [],
      made: [],
      tribute: [],
      others: [],
      late: [],
      verdicts: { settled: [], asks: [], gold: 0 },
      total: 20,
      grown: [{ project: estId, before: 2, after: 4, events: [] }],
    },
    chosen: estId,
    crest: () => '<i></i>',
    projectName: () => 'Essays',
    light: new Map(),
    now: '2026-06-16',
  }).body
  assert.match(html, /Study → Garden Cloister/)
  assert.doesNotMatch(html, /Scriptorium/)
})

test('touching mtime on follow-up or inbox notes does not pay errands while checkboxes or inbox files remain', () => {
  const game = G.initial({ projects: [], tasks: [] })
  const estId = 'athenaeum:v/inbox'
  const feed = {
    estates: [
      {
        id: estId,
        name: 'Inbox',
        source: 'obsidian',
        vault: 'v',
        configured: true,
        noteCount: 1,
        lastTouched: Math.floor((NOW - 15 * DAY) / 1000),
        inboxRefs: ['Inbox/old.md'],
      },
    ],
    tasks: [
      {
        id: 'note:v/Inbox/old.md#0',
        estate: estId,
        title: 'Still open',
        status: 'todo',
        ref: 'Inbox/old.md',
        updatedAt: Math.floor((NOW - 15 * DAY) / 1000),
      },
    ],
    inquiries: [],
    signals: [
      { id: 'open_followups:v/Inbox/old.md', estate: estId, kind: 'open_followups', title: 'Old', ref: 'Inbox/old.md', days: 15 },
      { id: 'loose_inbox:v/Inbox/old.md', estate: estId, kind: 'loose_inbox', title: 'Old', ref: 'Inbox/old.md', days: 15 },
    ],
    activity: [],
  }
  const posted = applyKnowledgeErrands(game, feed, NOW)
  assert.equal(posted.posted.length, 2)
  const goldBefore = game.gold

  // Merely touching mtime removes age-based signals, while open checkbox & inbox membership stay true.
  feed.signals = []
  feed.estates[0].lastTouched = Math.floor(NOW / 1000)
  feed.tasks[0].updatedAt = Math.floor(NOW / 1000)
  const touched = applyKnowledgeErrands(game, feed, NOW + 1000)
  assert.equal(touched.cleared.length, 0)
  assert.equal(game.gold, goldBefore, 'Touching mtime alone must pay 0 gold')
  assert.ok(game.errands[errandId(estId, 'open_followups')] && !game.errands[errandId(estId, 'open_followups')].done)
  assert.ok(game.errands[errandId(estId, 'loose_inbox')] && !game.errands[errandId(estId, 'loose_inbox')].done)

  // Actually checking off the task and moving the note out of Inbox clears and pays both errands.
  feed.tasks[0].status = 'done'
  feed.estates[0].inboxRefs = []
  const resolved = applyKnowledgeErrands(game, feed, NOW + 2000)
  assert.equal(resolved.cleared.length, 2)
  assert.ok(game.gold > goldBefore)
})

test('historical estateTier excludes post-cutoff baseline study imports', () => {
  const today = Date.parse('2026-06-15T15:00:00Z')
  const yesterdayEnd = Date.parse('2026-06-15T03:59:59Z')
  const twoDaysAgo = Date.parse('2026-06-13T15:00:00Z')
  const game = G.initial({ projects: [], tasks: [] })
  const estId = 'athenaeum:v/field'
  const feed = {
    estates: [
      { id: estId, name: 'Field Notes', source: 'obsidian', configured: true, noteCount: 2, lastTouched: Math.floor(today / 1000) },
    ],
    tasks: [
      { id: 'note:v/Field/old.md#0', estate: estId, title: 'Older open', status: 'todo', updatedAt: Math.floor(twoDaysAgo / 1000) },
      ...Array.from({ length: 6 }, (_, idx) => ({
        id: `note:v/Field/new.md#${idx}`,
        estate: estId,
        title: `Checked today ${idx}`,
        status: 'done',
        updatedAt: Math.floor(today / 1000),
      })),
    ],
    inquiries: [],
    signals: [],
    activity: [],
  }
  applyAthenaeum(game, feed, today)
  const past = estateLights(game, estatesOf(game, feed), feed, yesterdayEnd, null, true)
  assert.equal(past.get(estId)?.tier, 0, 'Baseline completions dated today must not inflate yesterday tier to Scriptorium')
  const current = estateLights(game, estatesOf(game, feed), feed, today, null, false)
  assert.equal(current.get(estId)?.tier, 3)
})

test('oversized skipped notes and capped vault scans never clear or pay knowledge errands', () => {
  const game = G.initial({ projects: [], tasks: [] })
  const estId = 'athenaeum:v/essays'
  const feed = {
    estates: [
      { id: estId, name: 'Essays', source: 'obsidian', vault: 'v', configured: true, noteCount: 1, lastTouched: Math.floor((NOW - 25 * DAY) / 1000) },
    ],
    tasks: [
      { id: 'note:v/Essays/huge.md#0', estate: estId, title: 'Unchecked', status: 'todo', ref: 'Essays/huge.md', updatedAt: Math.floor((NOW - 25 * DAY) / 1000) },
    ],
    inquiries: [],
    signals: [
      { id: 'open_followups:v/Essays/huge.md', estate: estId, kind: 'open_followups', title: 'Huge', ref: 'Essays/huge.md', days: 25 },
    ],
    activity: [],
  }
  applyKnowledgeErrands(game, feed, NOW)
  const eid = errandId(estId, 'open_followups')
  assert.ok(game.errands[eid])
  const goldBefore = game.gold

  // Note grows past MAX_NOTE_BYTES: body skipped -> skippedRefs records it, errand must NOT clear or pay.
  feed.tasks = []
  feed.signals = []
  feed.estates[0].skippedRefs = ['Essays/huge.md']
  const oversized = applyKnowledgeErrands(game, feed, NOW + 1000)
  assert.equal(oversized.cleared.length, 0)
  assert.equal(game.gold, goldBefore)
  assert.ok(!game.errands[eid].done)

  // Vault hits MAX_NOTES_PER_VAULT cap: capped=true holds errand without clearing or paying.
  feed.estates[0].skippedRefs = []
  feed.estates[0].capped = true
  const capped = applyKnowledgeErrands(game, feed, NOW + 2000)
  assert.equal(capped.cleared.length, 0)
  assert.equal(game.gold, goldBefore)
  assert.ok(!game.errands[eid].done)
  const chk = knowledgeErrandCheck(game, eid, feed, NOW + 2000)
  assert.equal(chk.complete, false)
  assert.equal(chk.ready, false)
})

test('capped or oversized vault scans neither establish partial completion baselines nor pay on later complete scans', () => {
  const game = G.initial({ projects: [], tasks: [] })
  const estId = 'athenaeum:v/essays'
  const startGold = game.gold
  const noteA = {
    id: 'note:v/Essays/a.md#0',
    estate: estId,
    title: 'Historical item A',
    status: 'done',
    updatedAt: Math.floor((NOW - 10 * DAY) / 1000),
  }
  const noteB = {
    id: 'note:v/Essays/b.md#0',
    estate: estId,
    title: 'Historical item B',
    status: 'done',
    updatedAt: Math.floor((NOW - 9 * DAY) / 1000),
  }
  const openC = {
    id: 'note:v/Essays/c.md#0',
    estate: estId,
    title: 'Open item C',
    status: 'todo',
    updatedAt: Math.floor(NOW / 1000),
  }

  // First scan is capped at 1 note: must not establish a partial baseline or pay gold.
  const cappedFeed = {
    estates: [{ id: estId, name: 'Essays', source: 'obsidian', vault: 'v', configured: true, noteCount: 1, capped: true, lastTouched: Math.floor(NOW / 1000) }],
    tasks: [noteA],
    inquiries: [],
    signals: [],
    activity: [],
  }
  assert.equal(applyAthenaeum(game, cappedFeed, NOW).length, 0)
  assert.equal(game.gold, startGold)
  assert.equal(game.study[estId], undefined)

  // Oversized skipped note on first scan also defers baseline without paying.
  const skippedFeed = {
    estates: [{ id: estId, name: 'Essays', source: 'obsidian', vault: 'v', configured: true, noteCount: 1, skippedRefs: ['Essays/b.md'], lastTouched: Math.floor(NOW / 1000) }],
    tasks: [noteA],
    inquiries: [],
    signals: [],
    activity: [],
  }
  assert.equal(applyAthenaeum(game, skippedFeed, NOW + 1000).length, 0)
  assert.equal(game.gold, startGold)
  assert.equal(game.study[estId], undefined)

  // First complete scan baselines both historical checked notes at 0 gold.
  const completeFeed = {
    estates: [{ id: estId, name: 'Essays', source: 'obsidian', vault: 'v', configured: true, noteCount: 3, lastTouched: Math.floor(NOW / 1000) }],
    tasks: [noteA, noteB, openC],
    inquiries: [],
    signals: [],
    activity: [],
  }
  const baselined = applyAthenaeum(game, completeFeed, NOW + 2000)
  assert.equal(baselined.length, 1)
  assert.equal(baselined[0].gold, 0)
  assert.equal(game.gold, startGold)
  assert.equal(game.study[estId].total, 2)
  assert.equal(game.study[estId].lastDone, 2)

  // Later temporary capped scan must not drop lastDone or pay on subsequent complete scan.
  assert.equal(applyAthenaeum(game, cappedFeed, NOW + 3000).length, 0)
  assert.equal(game.study[estId].lastDone, 2)
  assert.equal(applyAthenaeum(game, completeFeed, NOW + 4000).length, 0)
  assert.equal(game.gold, startGold)

  // Genuinely checking off the observed open item still pays once on a complete scan.
  const doneFeed = {
    ...completeFeed,
    tasks: [noteA, noteB, { ...openC, status: 'done', updatedAt: Math.floor((NOW + 5000) / 1000) }],
  }
  const paid = applyAthenaeum(game, doneFeed, NOW + 5000)
  assert.equal(paid.length, 1)
  assert.equal(paid[0].gold, 10)
  assert.equal(game.gold, startGold + 10)
})

test('suggest enforces max 1 knowledge item across work and errand pools while filling knowledge-only portfolios', () => {
  const game = G.initial({
    projects: [
      { id: 'tidepool', name: 'Tidepool' },
      { id: 'harbor', name: 'Harbor' },
    ],
    tasks: [],
  })
  const estId = 'athenaeum:v/essays'
  const feed = {
    estates: [
      { id: estId, name: 'Essays', source: 'obsidian', vault: 'v', configured: true, noteCount: 2, lastTouched: Math.floor(NOW / 1000) },
    ],
    tasks: [
      { id: 'note:v/Essays/a.md#0', estate: estId, title: 'Overdue note', status: 'todo', due: '2026-06-01', updatedAt: Math.floor(NOW / 1000) },
      { id: 'note:v/Essays/a.md#1', estate: estId, title: 'Second note', status: 'todo', updatedAt: Math.floor(NOW / 1000) },
    ],
    inquiries: [],
    signals: [
      { id: 'cooling_draft:v/Essays/a.md', estate: estId, kind: 'cooling_draft', title: 'Draft', ref: 'Essays/a.md', days: 25 },
    ],
    activity: [],
  }
  applyKnowledgeErrands(game, feed, NOW)
  const { tasks } = G.catalog(
    {
      projects: [
        { id: 'tidepool', name: 'Tidepool' },
        { id: 'harbor', name: 'Harbor' },
      ],
      tasks: [
        { id: 'c1', project: 'tidepool', title: 'Code 1', status: 'todo', source: 'local' },
        { id: 'c2', project: 'harbor', title: 'Code 2', status: 'todo', source: 'local' },
        { id: 'c3', project: 'tidepool', title: 'Code 3', status: 'todo', source: 'local' },
        { id: 'c4', project: 'harbor', title: 'Code 4', status: 'todo', source: 'local' },
      ],
    },
    game,
    NOW,
    feed,
  )
  const isKnowledge = (t) => t.source === 'notes' || !!t.estate || G.isEstate(game, t.project)
  const picked = G.suggest(game, tasks, 3)
  assert.equal(picked.length, 3)
  assert.equal(picked.filter(isKnowledge).length, 1, 'Overdue note + cooling-draft errand must not both be suggested while coding tasks wait')
  assert.equal(picked.filter((t) => !isKnowledge(t)).length, 2)

  // With no coding tasks, a knowledge-only portfolio still fills all 3 slots including the errand.
  const knowledgeOnly = G.catalog({ projects: [], tasks: [] }, game, NOW, feed).tasks
  const onlyPicked = G.suggest(game, knowledgeOnly, 3)
  assert.equal(onlyPicked.length, 3)
  assert.ok(onlyPicked.some((t) => t.source === 'errand'))
})
