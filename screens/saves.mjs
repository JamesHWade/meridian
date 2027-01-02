// Made-up saves, and what the server would say about each, for looking at
// every screen. The game's own rules play them, so they hold what a real save
// holds. Every project, person and number here is invented.
//
// `node screens/saves.mjs` prints them all as JSON for look.py.
import { pathToFileURL } from 'node:url'
import { advance } from '../public/ages.mjs'
import { BATCH_KINDS, judgeBatch, settleBatches, syncBatches } from '../public/batches.mjs'
import { payDays } from '../public/day-pay.mjs'
import { markSeen, selectBreakthrough, syncBreakthroughs } from '../public/breakthrough-rules.mjs'
import { breakthroughs } from '../public/breakthroughs.mjs'
import { LIST } from '../public/bearing.mjs'
import { dayOf } from '../public/calendar.mjs'
import { pickCalling } from '../public/calling.mjs'
import { raiseDistrict } from '../public/calling-districts.mjs'
import { layFooting, putAway, raiseFolly } from '../public/follies.mjs'
import { campaigns, conclude, follow } from '../public/campaigns.mjs'
import { customizeCity } from '../public/delight.mjs'
import { taskFrom } from '../public/task-drafts.mjs'
import * as G from '../public/game.mjs'
import { send } from '../public/handoff.mjs'
import { applyActivity } from '../public/arrivals.mjs'
import { read as readReport } from '../public/morning.mjs'
import { settleVerdicts } from '../public/outcomes.mjs'
import { revealAll } from '../public/reveal.mjs'
import { embark, sail } from '../public/voyage.mjs'
import { saveLeague } from '../public/leagues.mjs'
import { isRecord } from '../public/turns.mjs'

// A Wednesday morning. look.py sets the browser to the same moment, in UTC.
export const NOW = Date.UTC(2026, 2, 18, 10, 30)
const DAY = 24 * 60 * 60 * 1000
const HOUR = DAY / 24
const iso = (time) => new Date(time).toISOString().replace('.000', '')
const seconds = (time) => Math.round(time / 1000)

// The rules read the clock, so lend them another one while a save is played.
function clock(start) {
  const Real = Date
  let now = start
  globalThis.Date = class extends Real {
    constructor(...args) {
      super(...(args.length ? args : [now]))
    }
    static now() {
      return now
    }
  }
  return { set: (time) => (now = time), stop: () => (globalThis.Date = Real) }
}

const LONG = 'the-very-long-lighthouse-keepers-almanac-and-tide-tables'
const names = {
  tidepool: 'Tidepool', moth: 'Moth', foxglove: 'Foxglove', birdsong: 'Birdsong', inkwell: 'Inkwell',
  lanternfish: 'Lanternfish', saltmarsh: 'Saltmarsh', kite: 'Kite', pebble: 'Pebble', thistle: 'Thistle',
  comet: 'Comet', brook: 'Brook', acorn: 'Acorn', bramble: 'Bramble', quartz: 'Quartz',
  'paper-boats': 'Paper Boats', [LONG]: 'The Very Long Lighthouse Keeper’s Almanac and Tide Tables',
  'acorn-service': 'Acorn Service', driftwood: 'Driftwood', marigold: 'Marigold',
}
const goals = {
  tidepool: 'Watch the tide from any window',
  foxglove: 'Keep a garden journal that writes its own index',
  [LONG]: 'Tell every keeper on the coast when to light the lamp, when to trim it and when to go to bed',
}
const project = (id) => ({
  id, name: names[id], path: '/made-up/' + id, repo: 'player/' + id, group: 'Player',
  goal: goals[id] || '', branch: 'main', host: { kind: 'github', name: 'GitHub', reads: true },
})

const titles = [
  'Show the next high tide on the front page', 'Remember which lamp was lit last', 'Draft the spring release notes',
  'Fix the drifting clock on slow days', 'Let readers search by season', 'Trim the welcome page to one screen',
  'Explain what a missing reading means', 'Teach the index to skip empty days', 'Benchmark the import with a year of notes',
  'Write a guide for first-time keepers', 'Stop losing the last line when the lantern goes out',
  'Give every chart a title people can read aloud without having to look at the legend first', 'Ship v2.1 to the harbor',
]
const issue = (project, number, fields = {}) => ({
  id: `gh:player/${project}#${number}`, project, source: 'github', title: titles[number % titles.length],
  status: 'todo', due: '', priority: '', ref: '#' + number, url: `https://github.com/player/${project}/issues/${number}`,
  notes: 'A made-up task.\n\nIt has a finish line, a reason and a place to start.', blockedBy: [], dependency: '',
  checklist: [], role: '', requires: '', tags: [], updatedAt: iso(NOW - DAY), ...fields,
})
const merge = (project, number, time, fields = {}) => ({
  kind: 'pr', project, repo: 'player/' + project, number, title: titles[number % titles.length],
  url: `https://github.com/player/${project}/pull/${number}`, at: iso(time), personal: true, host: 'github', ...fields,
})

// The merged pull requests that mention a task: number, title and how many days ago.
const mentioned = (project, ...pulls) => ({
  merged: {
    count: pulls.length, at: iso(NOW - 20 * 60000),
    pulls: pulls.map(([number, title, ago]) => ({ repo: 'player/' + project, number, title, url: `https://github.com/player/${project}/pull/${number}`, at: iso(NOW - ago * DAY) })),
  },
})

// What the survey found in each project's folder.
const calm = (id, days = 0) => ({
  last: seconds(NOW - days * DAY - 2 * HOUR), mine: seconds(NOW - days * DAY - 2 * HOUR),
  weeks: [2, 0, 3, 1, 4, 2, 5, 3, 1, 4, 6, 3], branch: 'main', upstream: 'origin/main', remote: true, behind: 0,
  loose: { count: 0, oldest: 0, newest: 0, files: [] }, unsent: { count: 0, since: 0, branches: [] },
  idle: { count: 0, branches: [] }, stashes: { count: 0, since: 0, items: [] },
  detritus: { count: 0, files: [], large: [], worktrees: [], drift: [] }, secrets: { count: 0, files: [] },
  conflicts: { count: 0, state: '', files: [] },
  hygiene: { readme: true, license: true, gitignore: true, contributing: false, packages: [], lockfiles: [], coauthors: [], posts: 0 },
  at: seconds(NOW - HOUR),
})
const outline = (at) => ({ path: 'docs/roadmap.md', at: seconds(at), outline: 'made-up', links: [], parts: { goal: 'Who it is for', next: 'The next milestone' } })
const quietSignals = { checked: iso(NOW - HOUR), running: false, errors: [], lastSuccess: iso(NOW - HOUR), cities: {}, outreach: {} }
const watching = (events, teammates = []) => ({
  enabled: true, paused: false, running: false, checked: iso(NOW - 4 * 60000), lastSuccess: iso(NOW - 4 * 60000),
  viewer: 'player', hosts: [{ name: 'GitHub', viewer: 'player', lastSuccess: iso(NOW - 4 * 60000), failing: false, problems: [] }],
  errors: [], events, teammates, tickets: [],
})
const inventory = (ids, tasks = [], more = {}) => ({
  projects: ids.map(project), tasks, closed: [], efforts: [], truncated: [],
  synced: Object.fromEntries(ids.map((id) => [id, iso(NOW - 20 * 60000)])), errors: {}, scannedAt: iso(NOW - 5 * 60000),
  supplyLines: [], supplyUnread: [], portfolio: { watchports: [], stances: {}, leagues: [] }, ...more,
})
const noNotes = { estates: [], tasks: [], inquiries: [], signals: [], activity: [], providers: [], errors: [], lastSuccess: null }
const agents = [
  { id: 't3', name: 'T3 Code', state: 'ready', capabilities: { threads: true, worktrees: true } },
  { id: 'manual', name: 'Copy brief', state: 'ready', capabilities: {} },
]
const passes = [
  { id: 'practice', name: 'Practice', state: 'ready', offline: true, custom: false, supportsModel: false, readOnlyEnforced: true },
  { id: 'claude', name: 'Claude Code', state: 'ready', offline: false, custom: false, supportsModel: true, readOnlyEnforced: true },
]

const lit = (game) => ({ lights: new Map(game.pins.flat().filter(Boolean).map((id) => [id, { stage: 'lit' }])), postures: null })

// Play one working day: read the morning, plan, finish work, judge it, build.
function playDay(game, time, { cities, inv, judge = 2, errands = 0, full = true, tick }) {
  tick(time)
  G.roll(game)
  G.settleDays(game, () => lit(game))
  settleVerdicts(game, { heard: () => time })
  readReport(game)
  const n = game.history.length
  const jobs = cities.map((id, k) => ({ ...issue(id, 100 + ((n + k * 7) % 800)), unlocks: k % 3 ? [] : ['one'], waiting: [] }))
  if (full) for (const t of jobs.slice(0, 3)) G.plan(game, t)
  jobs.forEach((t, k) => {
    tick(time + (1 + k) * 20 * 60000)
    const e = merge(t.project, 1000 + n + k, Date.now(), { title: t.title })
    const gold = G.reward(game, t)
    game.gold += gold
    G.record(game, 'complete', t.title, { task: t.id, project: t.project, gold, origin: 'pr', url: e.url, repo: e.repo, ...(t.unlocks.length ? { opened: 1 } : {}) })
    syncBatches(game, inv, [e])
  })
  for (let k = 0; k < errands; k++)
    G.record(game, 'complete', 'Ended 23 quiet days', {
      project: cities[k % cities.length], task: `errand:${cities[k % cities.length]}/quiet@${time}`, origin: 'errand',
      errand: k ? 'ci' : 'quiet', gold: 30, ...(k ? { defense: true } : {}),
    })
  for (const batch of game.batches.filter((b) => b.status === 'open').slice(0, judge)) judgeBatch(game, batch.id, 'accept')
  payDays(game, { heard: () => time })
  for (const batch of game.batches.filter((b) => !b.kind && b.status !== 'open')) {
    batch.kind = BATCH_KINDS[batch.prs[0].number % BATCH_KINDS.length].id
    batch.sortedBy = 'practice'
  }
  // The hosts list open work only, so finished work leaves the save's copies.
  for (const t of jobs) delete game.copies[t.id]
  G.settle(game)
  sail(game)
  embark(game)
  const done = syncBreakthroughs(game).completed
  for (const entry of done) markSeen(game, entry.id)
}

// ----------------------------------------------------------------- a new game
function newGame() {
  const inv = inventory(['tidepool', 'moth', 'foxglove'], [issue('tidepool', 3), issue('tidepool', 5), issue('moth', 1)])
  return {
    game: null,
    inventory: inv,
    survey: { cities: Object.fromEntries(inv.projects.map((p, n) => [p.id, calm(p.id, n * 9)])) },
    signals: quietSignals,
    activity: watching([]),
    correspondents: noNotes,
  }
}

// ----------------------------------------------------------- an ordinary week
function ordinaryWeek(tick) {
  const ids = ['tidepool', 'moth', 'foxglove', 'birdsong', 'saltmarsh', 'kite', 'acorn']
  const tasks = [
    issue('tidepool', 14, {
      title: 'Ring the bell when the lamp goes out', role: 'ready-for-human', remaining: ['Hear it ring from the pier'],
      ...mentioned('tidepool', [44, 'Ring twice for the west lamp', 4], [39, 'Ring the bell from the keeper’s desk', 12], [36, 'Notice a dark lamp within a minute', 16]),
    }),
    issue('tidepool', 15, { blockedBy: ['gh:player/tidepool#14'] }),
    issue('tidepool', 24, {
      title: 'Keep a year of tide readings', notes: 'Keepers want to compare this spring with the last one. Store every hourly reading for a year and show it on one page.',
      ...mentioned('tidepool', [47, 'Keep readings through a restart', 3], [41, 'Draw the year as one line', 9], [38, 'Read old tide files', 14], [34, 'Store readings by the hour', 21], [31, 'Add a page for the year', 28]),
    }),
    issue('moth', 17),
    issue('moth', 19, {
      due: '2026-03-20', checklist: [{ text: 'Say so on the tide page', done: true }, { text: 'Say so in the weekly letter', done: true }, { text: 'Say so on the printed page', done: false }],
      ...mentioned('moth', [52, 'Explain a gap in the weekly letter', 2], [49, 'Mark a missing reading on the tide page', 6]),
    }),
    issue('foxglove', 20, { priority: 'high', status: 'doing' }),
    issue('birdsong', 21, { title: 'Print the songs in larger type', checklist: [{ text: 'A keeper can read the page from across the room', done: false }], ...mentioned('birdsong') }),
    issue('saltmarsh', 22), issue('acorn', 25, mentioned('acorn')),
  ]
  const inv = inventory(ids, tasks, { supplyLines: [{ from: 'acorn', to: 'tidepool', package: 'acorn-kit' }] })
  tick(NOW - 12 * DAY)
  const game = G.initial(inv)
  game.dawn = 1
  revealAll(game)
  G.build(Object.assign(game, { gold: 120 }), 0)
  selectBreakthrough(game, 'paper')
  const week = [12, 9, 8, 7, 6, 5, 2, 1]
  week.forEach((ago, n) => playDay(game, NOW - ago * DAY - 2 * HOUR, {
    cities: [ids[n % 5], ids[(n + 1) % 5], ids[n % 3], ...(n % 2 ? [ids[0]] : [])], inv, judge: n % 4, full: n % 3 !== 1, tick,
  }))
  tick(NOW - HOUR)
  selectBreakthrough(game, 'printing')
  for (const id of Object.keys(game.breakthroughs.completed)) markSeen(game, id)
  selectBreakthrough(game, 'glass-lenses')
  game.breakthroughs.progress['glass-lenses'] = 6
  game.breakthroughs.startedDay = dayOf()
  game.breakthroughs.creditedDays.push(dayOf())
  game.gold = 185
  G.build(game, 1)
  const today = [merge('tidepool', 2101, NOW - 70 * 60000), merge('tidepool', 2102, NOW - 66 * 60000), merge('moth', 2103, NOW - 40 * 60000), merge('foxglove', 2104, NOW - 30 * 60000), merge('kite', 2105, NOW - 20 * 60000)]
  syncBatches(game, inv, today)
  game.envoys = { 'gh:player/moth#17': { thread: 'made-up-thread', project: 'moth', mode: 'scout', at: NOW - 3 * HOUR } }
  G.remember(game, tasks[3])
  game.plan = []
  for (const t of [tasks[0], tasks[5]]) G.plan(game, t)
  const survey = { cities: Object.fromEntries(ids.map((id, n) => [id, calm(id, [0, 0, 3, 8, 24, 11, 1][n])])) }
  Object.assign(survey.cities.tidepool, {
    loose: { count: 4, oldest: seconds(NOW - 6 * DAY), newest: seconds(NOW - 5 * DAY), files: ['notes.md', 'tide.mjs', 'chart.css', 'a/very/long/path/to/a/file/that/nobody/has/opened/in/years.txt'] },
    roadmap: outline(NOW - 12 * DAY),
  })
  survey.cities.birdsong.unsent = { count: 3, since: seconds(NOW - 9 * DAY), branches: [{ name: 'second-verse', count: 3, tracks: 'origin/second-verse', behind: 4, merged: true }], aside: [] }
  return {
    game, inventory: inv, survey, signals: quietSignals,
    activity: watching(today, [merge('acorn', 88, NOW - 26 * HOUR, { personal: false, author: 'robin' })]),
    correspondents: noNotes,
  }
}

// The same week once scouts have been sent to find what is left. One came back
// with two things and one with none. A third list is from Monday.
function scouted(save) {
  const game = structuredClone(save.game)
  const merges = (project, first) => mentioned(project, ...[2, 5, 9].map((ago, n) => [first - n * 4, titles[(first + n) % titles.length], ago]))
  const more = {
    'gh:player/saltmarsh#22': { title: 'Read the old harbor logs', ...merges('saltmarsh', 63) },
    'gh:player/acorn#25': merges('acorn', 90),
  }
  const inv = { ...save.inventory, tasks: save.inventory.tasks.map((t) => ({ ...t, ...more[t.id] })) }
  const sent = { 'gh:player/tidepool#24': 'made-up-some', 'gh:player/saltmarsh#22': 'made-up-none' }
  game.envoys = {}
  for (const [id, thread] of Object.entries(sent)) {
    const t = inv.tasks.find((t) => t.id === id)
    G.remember(game, t)
    send(game, t, { thread, mode: 'scout', now: NOW - 20 * HOUR })
  }
  game.scouted = { 'gh:player/acorn#25': { at: NOW - 2 * DAY, left: ['The harbor’s own page names the new version', 'An old chart still opens'] } }
  const reports = {
    'made-up-some': `**Two things are left.** The five merged pull requests store a year of readings and draw them on one page. The tests cover both.

- The leap day is missing. \`year.mjs\` counts 365 days, so the last day of a leap year is dropped.
- The page takes four seconds with a full year. Nobody has tried it with more than a month.

**Found:** The code counts 365 days, so a leap year loses its last day. A full year takes four seconds to open.
**The catch:** Opening faster means storing daily totals, so old files are converted once.
**Not checked:** How long the page takes on a phone.

## Finish line

- [x] Every reading is kept for a year
- [x] One page shows them all
- [ ] A reading from the leap day shows on the year page
- [ ] The year page opens within a second with 8,760 readings`,
    'made-up-none': `I checked each thing the issue asks for against the code on \`main\`.

- Every log since 1998 opens. Pull requests #55 and #59 did this, and \`logs.test.mjs\` covers it.
- A torn page says so instead of stopping the import. Pull request #63 did this.

The issue is still open because no pull request said it closed it.

## Finish line

Nothing is left.`,
  }
  return { ...save, game, inventory: inv, reports }
}

// The same week once agents have brought work back, each ending its own way. The
// facts are what the code host or Git would say about each session.
function returned(save) {
  const game = structuredClone(save.game)
  const ask = {
    'gh:player/tidepool#24': { checklist: ['Every hourly reading is kept for a year', 'One page shows the whole year', 'It’s easy to read on a phone'].map((text) => ({ text, done: false })) },
    'gh:player/moth#19': { checklist: ['A gap in the chart says why it’s there', 'A test covers a lost reading'].map((text) => ({ text, done: false })) },
  }
  const inv = { ...save.inventory, tasks: save.inventory.tasks.map((t) => ({ ...t, ...ask[t.id] })) }
  const pull = (project, number, title, extra = {}) => ({
    number, url: `https://github.com/player/${project}/pull/${number}`, title, body: 'Closes #24.', state: 'open', draft: false, mergeable: 'yes', decision: '', base: 'main', branch: 'keep-a-year', reviewers: [], ...extra,
  })
  const file = (path, patch, [added, deleted], group = 'then', reasons = ['Small edit']) => ({ path, was: '', kind: 'changed', patch, added, deleted, group, reasons, shown: '', anchor: '' })
  const year = [
    file('src/year.mjs', "@@ -12,6 +12,7 @@ export function year(readings) {\n   const days = group(readings)\n-  return days.slice(-365)\n+  const leap = days.length > 365\n+  return days.slice(leap ? -366 : -365)\n }\n", [58, 9], 'first', ['Large change']),
    file('src/store.mjs', "@@ -3,3 +3,4 @@\n const file = open(path)\n+convert(file)\n export default file\n", [31, 4]),
    file('year.test.mjs', '@@ -1 +1,2 @@\n test()\n+test()\n', [44, 0], 'test', ['Test']),
  ]
  const change = (pull, files, checks) => ({
    source: 'pull', host: { kind: 'github', name: 'GitHub' }, files, notes: [], problems: {}, checks,
    pull: { ...pull, changed: files.length, added: files.reduce((n, f) => n + f.added, 0), deleted: files.reduce((n, f) => n + f.deleted, 0) },
  })
  const checks = (state, counts, failed = []) => ({ state, failed, running: [], counts: { failed: 0, running: 0, passed: 0, skipped: 0, ...counts }, more: false })
  const sent = [
    ['gh:player/tidepool#24', {
      facts: change(pull('tidepool', 52, 'Keep a year of readings', { draft: true, linked: [{ url: 'https://github.com/player/tidepool/issues/24' }] }), year, checks('running', { running: 2, passed: 12 })),
      report: `Readings are now kept for a year and drawn on one page. I ran \`node --test\`, and all 214 tests passed.

| Page | Before | After |
| --- | ---: | ---: |
| One month | 0.4 s | 0.4 s |
| One year | 4.1 s | 0.8 s |

Changed: The tide page shows a whole year, where it used to stop after a month.
The catch: Files from before March are converted once, and the old copies are deleted.
Look at first: \`src/year.mjs:13\` now counts 366 days in a leap year.
Not checked: How the page feels on a phone in bright sun.

## Finish line

- [x] Every hourly reading is kept for a year — A test fills 8,784 hours and reads them all back.
- [x] One page shows the whole year — I opened it with last year’s readings.
- [ ] It’s easy to read on a phone`,
    }],
    ['gh:player/moth#19', {
      facts: change(pull('moth', 31, 'Say why a reading is missing', { body: '', mergeable: 'no' }), year.slice(0, 2), checks('failed', { failed: 1, passed: 14 }, [{ name: 'Read old tide files', url: 'https://github.com/player/moth/actions', word: 'Failed' }])),
      report: `A gap in the chart now has a reason beside it.

Changed: Each gap says whether the lamp was dark, the gauge froze or nobody wrote it down.
The catch: Gaps from before 2020 all say “Nobody knows”, because the old logs don’t give a reason.
Not checked: The wording for a frozen gauge.

## Finish line

- [x] A gap in the chart says why it’s there — A test draws one gap of each kind.`,
    }],
    ['errand:birdsong/unsent', {
      facts: { source: 'branch', branch: 'main', base: 'origin/main', files: [], notes: [], changed: 0, shared: false, loose: 0, note: 'Nothing here differs from origin/main.' },
      report: `I read the three commits on \`second-verse\`.

Changed: Nothing yet. All three commits are still only on this computer.
The catch: Two of them rewrite the chorus, so pushing them would replace what is on GitHub.
Not checked: Whether you still want the old chorus.`,
    }],
    ['gh:player/saltmarsh#22', {
      facts: { source: 'branch', branch: 'keepers-guide', base: 'main', files: year.slice(1), notes: [], changed: 2, added: 75, deleted: 4, shared: false, loose: 1 },
      report: 'The guide now covers a keeper’s first week, one evening at a time. I left the old notes at the end.\n\nNothing else changed.',
    }],
    ['gh:player/foxglove#20', { status: 'failed', trouble: 'The local agent reached its one-hour limit.', facts: { source: 'branch', branch: 'skip-empty-days', base: 'main', files: [], notes: [], changed: 0, shared: false, loose: 0, note: 'Nothing here differs from main.' }, report: 'The index skips empty days in spring and summer. I ran out of time before the winter pages.' }],
  ]
  game.envoys = {}
  const reports = {}, facts = {}, ended = {}, troubles = {}
  for (const [n, [id, back]] of sent.entries()) {
    const t = inv.tasks.find((t) => t.id === id)
    const thread = 'made-up-back-' + n
    if (t) G.remember(game, t)
    game.envoys[id] = { thread, project: id.match(/(?:player\/|errand:)([\w-]+)/)[1], mode: 'build', at: NOW - (20 - n) * HOUR }
    Object.assign(reports, { [thread]: back.report })
    Object.assign(facts, { [thread]: back.facts })
    if (back.status) ended[thread] = back.status
    if (back.trouble) troubles[thread] = back.trouble
  }
  return { ...save, game, inventory: inv, reports, facts, ended, troubles }
}

// --------------------------------------------------------------- a late game
function lateGame(tick) {
  const map = [
    ['tidepool', LONG, 'foxglove', 'birdsong', 'inkwell', 'lanternfish'],
    ['saltmarsh', 'kite', 'pebble', 'thistle', 'comet', 'brook'],
    ['acorn', 'bramble', 'quartz', 'paper-boats', 'moth', 'acorn-service'],
  ]
  const ids = map.flat()
  const all = [...ids, 'driftwood', 'marigold']
  const parent = 'gh:player/foxglove#40'
  const tasks = [
    ...all.flatMap((id, n) => [issue(id, 30 + n), issue(id, 60 + n, n % 4 ? {} : { priority: 'high', due: '2026-03-19' })]),
    issue('foxglove', 40, { title: 'A garden journal that writes its own index' }),
    ...[41, 42, 43, 44].map((n) => issue('foxglove', n, { parent, blockedBy: n > 42 ? ['gh:player/foxglove#' + (n - 1)] : [] })),
    issue(LONG, 90, { title: 'Move every tide table printed before the great storm of last winter into the new almanac without losing a single footnote', due: '2026-03-11', priority: 'high' }),
  ]
  const inv = inventory(all, tasks, {
    supplyLines: [
      { from: 'acorn', to: 'acorn-service', package: 'acorn-kit', declared: '^1.2.0', upstream: '2.0.1' },
      { from: 'tidepool', to: LONG, package: 'tide-math' }, { from: 'quartz', to: 'comet', package: 'quartz-clock' },
    ],
    portfolio: {
      watchports: [{ repo: 'harbor-guild/beacon', name: 'Beacon' }, { repo: 'harbor-guild/' + LONG, name: 'The Harbor Guild’s Extremely Long Shared Almanac' }],
      stances: {}, leagues: [{ id: 'coast', name: 'The Coastal League', members: ['tidepool', LONG, 'saltmarsh'] }],
    },
    errors: { brook: 'Could not reach GitHub' },
  })
  const start = NOW - 151 * DAY
  tick(start)
  const game = G.initial(inv)
  Object.assign(game, { dawn: 1, pins: structuredClone(map), dailyAgent: { enabled: true, backend: 'practice' }, advisor: { enabled: true, backend: 'practice' } })
  revealAll(game)
  // Leave the longest name for last, so it is the one under way.
  const order = breakthroughs.filter((b) => b.id !== 'closed-loop-recycling').sort((a, b) => Number(b.starter) - Number(a.starter))
  for (let ago = 150, n = 0; ago > 0; ago--) {
    const time = NOW - ago * DAY - 2 * HOUR
    if ([0, 6].includes(new Date(time).getUTCDay())) continue
    n++
    if (!game.breakthroughs.active) {
      const next = ago > 6 && order.find((b) => !game.breakthroughs.completed[b.id])
      selectBreakthrough(game, next ? next.id : 'closed-loop-recycling')
    }
    playDay(game, time, { cities: Array.from({ length: 4 + (n % 3) }, (_, k) => ids[(n * 5 + k * 7) % ids.length]), inv, errands: n % 2 ? 2 : 0, full: n % 4 !== 0, judge: 3, tick })
    // This player's treasury never runs dry while an age is under way.
    const next = Array.from({ length: G.totalWonders }, (_, w) => w).sort((a, b) => G.rank(game, a) - G.rank(game, b)).find((w) => G.raisable(game, w))
    if (next !== undefined && ago > 12) {
      game.gold = Math.max(game.gold, G.price(game, next))
      G.build(game, next)
    }
    advance(game)
  }
  tick(NOW - HOUR)
  // Today's merges are already in the save, so the map opens without news.
  const today = [
    ...[0, 1, 2, 3].map((n) => merge(LONG, 3100 + n, NOW - (90 - n * 4) * 60000)),
    merge('tidepool', 3110, NOW - 80 * 60000), merge('kite', 3111, NOW - 70 * 60000), merge('acorn', 3112, NOW - 65 * 60000),
  ]
  applyActivity(game, inv, today)
  syncBatches(game, inv, today)
  G.settle(game)
  sail(game)
  game.breakthroughs.active = 'closed-loop-recycling'
  delete game.breakthroughs.completed['closed-loop-recycling']
  game.breakthroughs.progress['closed-loop-recycling'] = 7
  game.breakthroughs.startedDay = dayOf()
  game.breakthroughs.creditedDays.push(dayOf())
  game.history = game.history.filter((e) => e.breakthrough !== 'closed-loop-recycling')
  game.gold = G.price(game, 0)
  G.build(game, 0)
  game.gold = 4820
  const away = tasks.filter((t) => ['gh:player/kite#37', 'gh:player/thistle#39', 'gh:player/comet#40'].includes(t.id))
  game.envoys = {}
  for (const t of away) {
    G.remember(game, t)
    game.envoys[t.id] = { thread: 'made-up-' + t.project, project: t.project, mode: 'build', at: NOW - 3 * HOUR }
  }
  game.plan = []
  for (const id of ['tidepool#30', LONG + '#90', 'foxglove#41']) G.plan(game, tasks.find((t) => t.id === 'gh:player/' + id))
  // One campaign has been told as a story, and the next is under way.
  const trip = [51, 52, 53].map((n, k) => ({ ...issue('birdsong', n), done: NOW - (9 - k) * DAY }))
  follow(game, { id: 'gh:player/birdsong#51', title: 'Sing every song in the book', project: 'birdsong', stops: trip }, NOW - 20 * DAY)
  conclude(game, new Map(trip.map((t) => [t.id, { ...t, status: 'done', finished: t.done }])), inv, NOW - 7 * DAY)
  game.pennants[0].sung = true
  follow(game, campaigns(game, new Map(tasks.map((t) => [t.id, t])), inv).find((c) => c.id === parent), NOW - 5 * DAY)
  game.athenaeumPins = ['athenaeum:field-notes', 'athenaeum:reading', null, null, null]
  game.callings = { tidepool: { picked: 'harbor' } }
  const survey = { cities: Object.fromEntries(all.map((id, n) => [id, calm(id, n % 6 === 4 ? 30 : n % 6 === 2 ? 12 : n % 3)])) }
  Object.assign(survey.cities.tidepool, {
    loose: { count: 128, oldest: seconds(NOW - 16 * DAY), newest: seconds(NOW - 5 * DAY), files: ['tide.mjs'] }, behind: 12, roadmap: outline(NOW - 200 * DAY),
  })
  survey.cities.moth.error = 'Could not read this project'
  survey.cities.quartz.stashes = { count: 2, since: seconds(NOW - 40 * DAY), items: [] }
  const github = (fields = {}) => ({ github: { isPrivate: false, stars: 1280, forks: 64, watchers: 21, contributors: 9, releases: { count: 12, latest: { tag: 'v2.1.0', at: iso(NOW - 20 * DAY) }, downloads: 48210 }, community: { health: 85 }, ci: { state: 'success', branch: 'main' }, alerts: [], secretAlerts: [], stalePrs: [], staleIssues: [], reviewDuties: [], assignedDuties: [], ownPrFeedback: [], waitingAtCourt: [], checkedAt: iso(NOW - HOUR), ...fields } })
  const signals = {
    ...quietSignals,
    cities: {
      tidepool: github(),
      // Under siege, and no release fixes it yet.
      quartz: github({ stars: 42, alerts: [{ id: 'GHSA-made-up-too', cve: 'CVE-2026-0001', severity: 'CRITICAL', package: 'lens-grinder', ecosystem: 'npm', manifest: 'package-lock.json', fixed: '', unfixed: true, summary: 'A cracked lens lets anyone read the letters' }], alertsTotal: 1 }),
      kite: github({ ci: { state: 'failure', branch: 'main', url: 'https://github.com/player/kite/actions' } }),
      [LONG]: github({ ci: { state: 'failure', branch: 'main', url: 'https://github.com/player/almanac/actions' }, alerts: [{ id: 'GHSA-made-up', cve: 'CVE-2026-0000', severity: 'HIGH', package: 'lamp-oil', ecosystem: 'npm', manifest: 'package-lock.json', fixed: '1.2.3', summary: 'The lamp can be blown out from outside' }] }),
      'watchport:harbor-guild/beacon': github({ stars: 20512, waitingAtCourt: [{ number: 12, title: 'Light the beacon earlier in winter', url: 'https://github.com/harbor-guild/beacon/pull/12', needsReply: true }] }),
    },
  }
  const estate = (id, name, noteCount, days) => ({ id: 'athenaeum:' + id, name, source: 'obsidian', folder: id, vault: 'Notebook', configured: true, noteCount, lastTouched: seconds(NOW - days * DAY) })
  const note = (n, estateId, title) => ({ id: 'note:' + n, estate: 'athenaeum:' + estateId, title, status: 'todo', due: '', ref: `${estateId}/${n}.md`, noteTitle: 'Notes on tides', uri: 'obsidian://open?vault=Notebook', vault: 'Notebook', updatedAt: seconds(NOW - 3 * DAY) })
  return {
    game, inventory: inv, survey, signals,
    activity: watching(today, [merge('saltmarsh', 91, NOW - 26 * HOUR, { personal: false, author: 'robin' })]),
    correspondents: {
      ...noNotes, providers: ['obsidian'], lastSuccess: seconds(NOW - HOUR),
      estates: [estate('field-notes', 'Field Notes', 128, 1), estate('reading', 'Everything I Mean to Read Before the Winter Lamps Are Lit', 42, 25), estate('letters', 'Letters', 7, 60)],
      tasks: [note(1, 'field-notes', 'Copy the spring tide readings'), note(2, 'field-notes', 'Ask the keeper about the missing week'), note(3, 'reading', 'Finish the chapter on fog signals')],
      inquiries: [{ id: 'q1', estate: 'athenaeum:field-notes', project: 'tidepool', projects: ['tidepool'], title: 'Why do the autumn readings drift?', kind: 'question', ref: 'field-notes/q.md', uri: 'obsidian://open?vault=Notebook' }],
      signals: [{ id: 's1', estate: 'athenaeum:reading', kind: 'cooling_draft', title: 'An essay about lamps', ref: 'reading/lamps.md', days: 31 }],
    },
  }
}

// The late game with its last island reached, so the whole sea is on the chart.
function charted(save) {
  const game = structuredClone(save.game)
  const { gold } = game
  game.gold = 1e6
  while (sail(game, true).length);
  return { ...save, game: Object.assign(game, { gold }) }
}

// The late game on a morning with no plan yet. One task frees work in two
// leagues, and an agent has named it today's bearing. All that's left of it is for
// a person to check.
function bearing(save) {
  const game = structuredClone(save.game)
  const at = (project, number, title, fields = {}) => issue(project, number, { title, ...fields })
  const after = (...ids) => ({ blockedBy: ids.map((id) => 'gh:player/' + id) })
  const added = [
    at('tidepool', 9001, 'Ring the bell when the lamp goes out', { role: 'ready-for-human', notes: 'The bell is cast and wired to the lamp.', checklist: [{ text: 'The bell rings when the lamp goes out', done: true }, { text: 'Hear it ring from the pier', done: false }], ...mentioned('tidepool', [9028, 'Ring twice in fog', 2], [9024, 'Wire the bell to the lamp', 6], [9021, 'Cast the bell', 9]) }),
    at('moth', 9002, 'Say which lamp went out', { checklist: [{ text: 'The bell names the lamp', done: false }], ...mentioned('moth') }),
    at('quartz', 9003, 'Send a boat when the bell rings', after('tidepool#9001')),
    at('foxglove', 9004, 'Log every bell in the keeper’s book', after('tidepool#9001')),
    at('moth', 9005, 'Practice a night with no lamps', after('tidepool#9001', 'moth#9002')),
    at('pebble', 9006, 'Choose the lamp oil supplier before the longest night of the year'),
  ]
  const inventory = { ...save.inventory, tasks: [...added, ...save.inventory.tasks] }
  game.plan = []
  // One task was planned on each of the last two days and is still open.
  for (const day of game.history.filter(isRecord).slice(0, 2)) day.plan = [...day.plan.slice(0, 2), added[1].id]
  for (const [name, members] of [['The Harbor League', ['tidepool', 'moth']], ['The Trade League', ['quartz', 'foxglove', 'tidepool']], ['The Lamp League', ['pebble', LONG]]]) saveLeague(game, { name, members })
  const row = (n, part, why) => ({ id: added[n].id, title: added[n].title, project: names[added[n].project], part, why })
  const today = {
    day: dayOf(NOW), at: NOW - HOUR, agent: 'opus', ranOn: 'claude-opus-5-6', seconds: 15, cost: 0.31, mark: 'made-up', tasks: 58, projects: 21,
    unread: ['Kite: its issues haven’t been read'], kept: false, fate: '', reason: '',
    answer: {
      decision: 'recommend', outcome: 'Keepers on the pier know when a lamp goes out', why: 'The bell is built and merged. What’s left is to hear it from the pier, and only a person can do that.',
      enough: 'You stood on the pier and heard it ring.',
      tasks: [row(0, 'first', 'Two tasks open up once someone has heard it, and the practice night needs it too.'), row(1, 'alongside', 'Keepers will want the name as soon as they hear the bell. It can slip to tomorrow if the day runs short.'), row(2, 'after', 'This is the step that lets the market act on the bell.')],
      leagues: [
        { name: 'The Harbor League', part: 'leads', why: 'The bell hangs in this harbor.', task: row(0) },
        { name: 'The Trade League', part: 'helps', why: 'It can send a boat once the bell is trusted.', task: row(2) },
        { name: 'The Lamp League', part: 'can wait', why: 'Nothing here is late.', task: null },
      ],
      instead: { id: added[5].id, title: added[5].title, project: names.pebble, when: 'Choose this if an offer is about to expire.' },
      unsure: 'I couldn’t tell whether anyone is waiting for the market to open. Nobody has read Kite.',
    },
  }
  // It was read overnight, from the list as the player left it.
  today.ahead = NOW - 10 * HOUR
  const before = (n, outcome, more = {}) => ({ ...today, ahead: 0, day: dayOf(NOW - n * DAY), at: NOW - n * DAY, answer: { ...today.answer, outcome }, ...more })
  const days = [today, before(1, 'Keepers can find the winter tables'), before(2, 'The lamp relights itself after a storm', { fate: 'away', reason: 'not ready' })]
  game.bearing = { when: 'morning', aim: '', agreed: LIST, out: [] }
  return { ...save, game, inventory, bearing: { state: 'idle', day: '', agent: '', seconds: 0, error: '', automatic: true, days } }
}

// The same morning for a player who agreed to the first list, before it held what's
// left. Here nobody has marked the bell for a person, so two tasks can go together.
function agreed(save) {
  const tasks = save.inventory.tasks.map((t) => (t.id === 'gh:player/tidepool#9001' ? { ...t, role: '' } : t))
  return {
    ...save, inventory: { ...save.inventory, tasks },
    game: { ...structuredClone(save.game), bearing: { when: 'morning', aim: '', agreed: 1, out: [] } },
  }
}

// The same morning in a project with one task left. An agent has drafted more. The
// player kept three of its earlier drafts, and one has pull requests to choose from.
function thin(save) {
  const game = structuredClone(save.game)
  const inventory = { ...save.inventory, tasks: save.inventory.tasks.filter((t) => t.project !== 'lanternfish' || t === save.inventory.tasks.find((x) => x.project === 'lanternfish')) }
  const draft = (id, title, fields = {}) => ({
    id, title, why: 'Nothing in Lanternfish records an oil check yet.', done: ['A lamp last checked 31 days ago is named in a warning. One checked yesterday isn’t.'],
    file: 'ROADMAP.md', quote: 'Warn a keeper when a lamp has had no oil check for 30 days.', size: 'half a day', tracked: true, ...fields,
  })
  const drafts = [
    draft('d1', 'Warn when a lamp has had no oil check for 30 days'),
    draft('d2', 'Make the README’s command print the plan for every lamp on the coast, in the order a keeper would light them', {
      why: 'The README tells keepers to run it, but it prints nothing.', file: 'docs/keepers/before-the-longest-night-of-the-year/how-to-light-every-lamp-on-the-coast.md', quote: 'python lanternfish.py plan.json --every-lamp-on-the-coast',
      done: ['The command lists each lamp and when to light it.', 'A lamp with no oil is marked.', 'An empty plan says so.'], size: 'an hour',
    }),
    draft('d3', 'Settle how Lanternfish handles sunsets before 4 p.m.', { why: 'The notes ask, and no code answers.', file: 'notes/winter.txt', quote: 'What happens when the sun sets before four?', done: ['The README says which day such a lamp belongs to.'], size: '', tracked: false }),
  ]
  const older = [draft('d4', 'Light the harbor lamp first'), draft('d5', 'Say when the next lamp is due'), draft('d6', 'Count the matches')]
  const keep = (d, project, at, fields = {}) => {
    const id = 'task:' + d.id
    game.copies[id] = { ...taskFrom(d, { id, project, model: 'opus', at }), ...fields }
    return id
  }
  const tidepool = keep(draft('d7', 'Show the tide on the lock screen'), 'tidepool', NOW - 2 * DAY)
  keep(draft('d8', 'Name the marsh birds'), 'saltmarsh', NOW - HOUR / 2)
  keep(older[0], 'lanternfish', NOW - HOUR)
  // Kept long ago, in a busy city. Many pull requests have merged there since.
  keep(draft('d9', 'Count acorns by the sack'), 'acorn', NOW - 300 * DAY)
  game.plan = [tidepool]
  game.taskDrafts = { agreed: true, model: 'opus', gone: [{ id: 'd5', project: 'lanternfish', title: older[1].title, how: 'issue' }, { id: 'd6', project: 'lanternfish', title: older[2].title, how: 'dropped' }] }
  const run = (state, fields = {}) => ({ project: 'lanternfish', model: 'opus', state, seconds: 14, ranOn: 'claude-opus-5-6', cost: 0.06, tasks: [], question: '', leftOut: 0, error: '', ...fields })
  return {
    ...save, game, inventory, bearing: undefined,
    fills: {
      reading: run('reading', { cost: null }), failed: run('failed', { error: 'Claude took more than 3 minutes, so it was stopped.' }),
      question: run('ready', { question: 'What is Lanternfish meant to do for a keeper that the almanac doesn’t already do?' }), nothing: run('ready'),
      ready: run('ready', { tasks: drafts, leftOut: 1 }), decided: run('ready', { tasks: older }),
    },
  }
}

// The day is closed in each of these, so the map keeps its evening light.
function closed(save) {
  const game = structuredClone(save.game)
  G.record(game, 'complete', 'Show the next high tide on the front page', { task: 'gh:player/tidepool#999', project: 'tidepool', gold: 10, origin: 'pr' })
  G.closeDay(game, () => lit(game))
  return { ...save, game }
}

const thread = (id, title, waiting) => ({
  id, title, status: waiting ? 'idle' : 'running', waiting, resumable: true, provider: 'codex', model: 'made-up-model', mode: 'build',
  branch: 'keep-the-lamp-lit', worktree: true, pull: null, updatedAt: iso(NOW - 2 * HOUR),
})
// The late game after the player has named places on the map. Two cities share a
// name, and most names are as long as they may be.
function named(save) {
  const game = structuredClone(save.game)
  const [first, second, third, fourth, fifth, sixth] = game.pins[0]
  const names = {
    [first]: 'Winter Lamps', [second]: 'Tide Tables', [third]: 'Garden Notes', [fourth]: 'Morning Hymn',
    [fifth]: 'Winter Lamps', [sixth]: 'Night Harbor', 'athenaeum:reading': 'Winter Shelf',
  }
  for (const [id, mapName] of Object.entries(names)) customizeCity(game, id, { mapName })
  return { ...save, game }
}

// The late game with follies: some standing, one put away, and a footing for the
// dearest, which is a good way from paid.
function follies(save) {
  const game = structuredClone(save.game)
  const { gold } = game
  game.gold = 1e6
  raiseFolly(game, 'tree', 'fallsstrait')
  raiseFolly(game, 'fountain', 'whalecove')
  raiseFolly(game, 'gate', 'longgap')
  raiseFolly(game, 'sundial', 'crescentbay')
  putAway(game, 'sundial')
  game.gold = gold
  layFooting(game, 'wheel', 'archbay')
  return { ...save, game }
}
// The same with the footing in another region, and enough gold to finish it.
function paidUp(save) {
  const game = structuredClone(save.game)
  Object.assign(game.footing, { spot: 'middlewater', told: true })
  game.follies.gate.spot = 'stackwater'
  game.follies.sundial.spot = 'veilpool'
  game.gold = game.footing.price
  return { ...save, game }
}

// The late game with every city at its own stage, from open land and a first
// camp to a festival. The third city of each region is fading and the fifth is
// under the mist. One more is at rest. The finished cities have districts: one
// done with a second begun, one with its walls up and one done. The garden has an Estate at every stage
// of building, one of them fading and one at rest.
function stages(save) {
  const game = structuredClone(save.game)
  const tasks = [[40, 4, 26, 1, 16, 18], [1, 26, 18, 40, 9, 5], [40, 3, 18, 0, 9, 26]]
  const left = new Map(game.pins.flatMap((pins, r) => pins.map((id, n) => [id, tasks[r][n]])))
  // Each city keeps the first tasks it finished.
  game.history = game.history.toReversed().filter((e) => {
    if (e.kind !== 'complete' || !left.has(e.project)) return true
    left.set(e.project, left.get(e.project) - 1)
    return left.get(e.project) >= 0
  }).reverse()
  game.rhythms = { ...game.rhythms, [game.pins[2][5]]: 'resting' }
  const { gold } = game
  game.gold = 1e6
  for (const [id, kind, steps] of [['tidepool', 'forge', 3], ['thistle', 'academy', 2], ['acorn', 'shipyard', 3], ['acorn', 'library', 1]]) {
    pickCalling(game, id, kind)
    for (let n = 0; n < steps; n++) raiseDistrict(game, { id }, kind, { name: names[id] })
  }
  game.gold = gold
  const quiet = game.pins.flatMap((pins) => [[pins[2], calm(pins[2], 40)], [pins[4], calm(pins[4], 75)]])
  // Each Estate, the notes it has finished and the days since anyone opened it.
  const estates = [['field-notes', 'Field Notes', 14, 1], ['star-charts', 'Star Charts', 8, 40], ['herbal', 'Herbal', 4, 2], ['recipes', 'Recipes', 2, 9], ['letters', 'Letters', 0, 3]]
    .map(([id, name, done, ago]) => ({ ...save.correspondents.estates[0], id: 'athenaeum:' + id, folder: id, name, noteCount: 20 + done, lastTouched: seconds(NOW - ago * DAY), done }))
  game.athenaeumPins = estates.map((e) => e.id)
  game.rhythms['athenaeum:recipes'] = 'resting'
  game.study = Object.fromEntries(estates.map((e) => [e.id, { total: e.done, seen: '', days: [], open: '', cutoff: dayOf() }]))
  const correspondents = { ...save.correspondents, estates: estates.map(({ done, ...e }) => e), tasks: save.correspondents.tasks.slice(0, 2), inquiries: [], signals: [] }
  return { ...save, game, correspondents, survey: { ...save.survey, cities: { ...save.survey.cities, ...Object.fromEntries(quiet) } } }
}

export function saves() {
  const time = clock(NOW)
  try {
    const made = {}
    for (const [name, make] of Object.entries({
      new: newGame, week: ordinaryWeek, scouted: () => scouted(made.week), returned: () => returned(made.week), late: lateGame,
      named: () => named(made.late), 'named-dusk': () => closed(made.named),
      stages: () => stages(made.late), 'stages-dusk': () => closed(made.stages),
      bearing: () => bearing(made.late),
      agreed: () => agreed(made.bearing),
      thin: () => thin(made.bearing),
      follies: () => follies(made.late), 'follies-dusk': () => closed(made.follies), paid: () => paidUp(made.follies),
    })) {
      made[name] = make(time.set)
      time.set(NOW)
    }
    made.charted = charted(made.late)
    for (const name of ['week', 'late', 'charted', 'bearing']) made[name + '-dusk'] = closed(made[name])
    for (const save of Object.values(made)) {
      // Every wonder has been seen, so none is unveiled over another screen.
      if (save.game) save.game.shown = {}
      const threads = Object.entries(save.game?.envoys || {}).map(([id, e], n) =>
        save.reports
          ? { ...thread(e.thread, save.game.copies[id]?.title || 'Upkeep', false), status: save.ended?.[e.thread] || 'idle', pull: save.facts?.[e.thread]?.pull || null }
          : thread(e.thread, save.game.copies[id].title, n === 0))
      Object.assign(save, { agents, passes, threads, today: dayOf(NOW) })
    }
    return made
  } finally {
    time.stop()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.stdout.write(JSON.stringify({ now: NOW, saves: saves() }))
