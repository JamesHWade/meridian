import assert from 'node:assert/strict'
import test from 'node:test'
import * as G from './public/game.mjs'
import { applyActivity } from './public/arrivals.mjs'
import { rules } from './public/rules.mjs'
import * as F from './public/task-drafts.mjs'
import { recentDays } from './public/bearing.mjs'

const NOW = Date.now()
const HOUR = 3600e3
const draft = (fields = {}) => ({
  id: 'd1', title: 'Warn when a lamp has had no oil check', why: 'Nothing records one yet.', done: ['A late lamp is named.', 'A checked one isn’t.'],
  file: 'ROADMAP.md', quote: 'Warn a keeper after 30 days.', size: 'half a day', tracked: true, ...fields,
})
const lantern = { id: 'lantern', name: 'Lantern', repo: 'player/lantern', path: '/made-up/lantern' }
function realm({ kept = [], tasks = [], projects = [lantern] } = {}) {
  const inventory = { projects, tasks, closed: [] }
  const game = G.migrate({}, inventory)
  for (const t of kept) game.copies[t.id] = t
  return { game, inventory, tasks: () => G.catalog(inventory, game).tasks }
}
const keep = (fields = {}, at = NOW - HOUR, id = 'task:kept') => F.taskFrom(draft(fields), { id, project: 'lantern', model: 'opus', at })
const merge = (number, time = NOW, fields = {}) => ({
  kind: 'pr', project: 'lantern', repo: 'player/lantern', number, title: 'Warn about late lamps', url: `https://github.com/player/lantern/pull/${number}`,
  at: new Date(time).toISOString(), personal: true, host: 'github', ...fields,
})

test('a kept draft is an ordinary task that pays nothing until it is finished', () => {
  const { game, tasks } = realm()
  const before = game.gold
  game.copies['task:kept'] = keep()
  const t = tasks().get('task:kept')
  assert.equal(game.gold, before)
  assert.equal(t.status, 'todo')
  assert.equal(t.source, 'manual')
  assert.deepEqual(t.checklist, [{ text: 'A late lamp is named.', done: false }, { text: 'A checked one isn’t.', done: false }])
  assert.match(t.notes, /“Warn a keeper after 30 days\.” \(ROADMAP\.md\)/)
  assert.equal(G.plan(game, t), true)
})

test('the pull request that did the work finishes the task without paying twice', () => {
  const { game, inventory, tasks } = realm({ kept: [keep()] })
  applyActivity(game, inventory, [merge(7)])
  const paid = game.gold
  const t = tasks().get('task:kept')
  assert.equal(F.asksWhich(game, t, lantern), true)
  const [pull] = F.pullsFor(game, t)
  assert.equal(F.finishWith(game, t, pull.id), true)
  assert.equal(game.gold, paid)
  const done = tasks().get('task:kept')
  assert.equal(done.status, 'done')
  assert.equal(done.mergedPR, 7)
  assert.equal(done.finished, pull.time)
  assert.equal(G.earned(game).length, 1)

  // Opened again and finished again, it still has nothing left to pay.
  G.change(game, done, { status: 'todo', finished: null })
  const again = tasks().get('task:kept')
  assert.equal(F.asksWhich(game, again, lantern), false)
  assert.equal(G.reward(game, again), 0)
  G.complete(game, again)
  assert.equal(game.gold, paid)
  // And so does reading the journal again.
  applyActivity(game, inventory, [merge(7)])
  assert.equal(game.gold, paid)
})

test('a planned draft earns its planned bonus once, however many tasks share the pull request', () => {
  const { game, inventory, tasks } = realm({ kept: [keep(), keep({ id: 'd2' }, NOW - HOUR, 'task:other')] })
  for (const id of ['task:kept', 'task:other']) assert.equal(G.plan(game, tasks().get(id)), true)
  applyActivity(game, inventory, [merge(7)])
  const paid = game.gold
  const [pull] = F.pullsFor(game, tasks().get('task:kept'))
  F.finishWith(game, tasks().get('task:kept'), pull.id)
  assert.equal(game.gold, paid + rules.planned)
  F.finishWith(game, tasks().get('task:other'), pull.id)
  assert.equal(game.gold, paid + rules.planned)
  assert.deepEqual(pull.receipt.links, ['task:kept', 'task:other'])
})

test('only pull requests merged in that city after the draft was kept are offered', () => {
  const other = { id: 'moth', name: 'Moth', repo: 'player/moth' }
  const { game, inventory, tasks } = realm({ kept: [keep()], projects: [lantern, other] })
  applyActivity(game, inventory, [merge(5, NOW - 2 * HOUR), merge(6), merge(8, NOW, { project: 'moth', repo: 'player/moth', url: 'https://github.com/player/moth/pull/8' })])
  const t = tasks().get('task:kept')
  assert.deepEqual(F.pullsFor(game, t).map((p) => p.id), ['gh:player/lantern#6'])
  assert.equal(F.finishWith(game, t, 'gh:player/lantern#5'), false)
  assert.equal(F.finishWith(game, t, 'gh:player/moth#8'), false)
  assert.equal(tasks().get('task:kept').status, 'todo')
})

test('a pull request that joined a paid work item can finish the task, and pays nothing more', () => {
  const key = 'dev.azure.com/fjord/harbor/lantern'
  const azure = { id: 'lantern', name: 'Lantern', path: '/made-up/lantern', host: { kind: 'azure', key, merges: true, work: true } }
  const { game, inventory, tasks } = realm({ kept: [keep()], projects: [azure] })
  const event = (kind, number, time, title, more) => ({ host: 'azure', kind, project: 'lantern', repo: key, number, title, url: '', at: new Date(time).toISOString(), personal: true, ...more })
  // The work item was paid before the task was kept. Its pull request merged after.
  applyActivity(game, inventory, [event('workitem', 80, NOW - 2 * HOUR, 'Lamp safety', { linkedPrs: [88] })])
  assert.deepEqual(F.pullsFor(game, tasks().get('task:kept')), [], 'nothing has merged yet')
  applyActivity(game, inventory, [event('pr', 88, NOW, 'Warn about late lamps')])
  const paid = game.gold
  const t = tasks().get('task:kept')
  const [pull, ...others] = F.pullsFor(game, t)
  assert.deepEqual([pull.id, pull.number, pull.title, pull.time, others.length], ['azure:dev.azure.com/fjord#88', 88, '#88 · Warn about late lamps', NOW, 0])
  assert.match(F.finishPage(game, t, { place: 'Lantern', pay: 85 }), /<strong>#88 · Warn about late lamps<\/strong><small>Merged today · paid \d+ gold with #80<\/small>/)
  assert.equal(F.finishWith(game, t, pull.id), true)
  const done = tasks().get('task:kept')
  assert.deepEqual([done.status, done.mergedPR, done.finished], ['done', 88, NOW])
  assert.equal(game.gold, paid)
  assert.equal(G.reward(game, { ...done, status: 'todo' }), 0)
  // A receipt from before the merge was written down still names its pull request.
  const receipt = G.earned(game)[0]
  delete receipt.pulls
  receipt.time = NOW
  const older = F.pullsFor(game, t)
  assert.deepEqual(older.map((p) => [p.number, p.title]), [[88, '#88']])
  assert.match(F.finishPage(game, t, { place: 'Lantern', pay: 0 }), /<strong>#88<\/strong><small>Paid \d+ gold with #80/)
})

// A work item pays on one day and its pull request merges on a later one. Returns a
// realm on that later day, with two drafted tasks that the pull request could finish.
function joinedLater(t, { plan = ['task:kept'], day = '2026-03-18' } = {}) {
  const key = 'dev.azure.com/fjord/harbor/lantern'
  const at = (text) => +new Date(text)
  t.mock.timers.enable({ apis: ['Date'], now: at('2026-03-16T09:00') })
  const mine = ['a', 'b'].map((id) => ({ id: 'task:' + id, project: 'lantern', source: 'manual', title: id, status: 'todo' }))
  const world = realm({
    kept: [keep({}, at('2026-03-16T09:00')), keep({ id: 'd2' }, at('2026-03-16T09:00'), 'task:other'), ...mine],
    projects: [{ id: 'lantern', name: 'Lantern', path: '/made-up/lantern', host: { kind: 'azure', key, merges: true, work: true } }],
  })
  const { game, inventory, tasks } = world
  const event = (kind, number, time, more) => ({ host: 'azure', kind, project: 'lantern', repo: key, number, title: 'Lamp safety', url: '', at: new Date(at(time)).toISOString(), personal: true, ...more })
  const go = (time) => { t.mock.timers.setTime(at(time)); G.roll(game) }
  go('2026-03-17T10:00')
  applyActivity(game, inventory, [event('workitem', 80, '2026-03-17T10:00', { linkedPrs: [88] })])
  go(day + 'T10:00')
  for (const id of plan) assert.equal(G.plan(game, tasks().get(id)), true)
  const merged = [event('pr', 88, day + 'T11:00')]
  go(day + 'T12:00')
  applyActivity(game, inventory, merged)
  return { ...world, go, merged, receipt: G.earned(game).find((e) => e.task === 'ado:fjord#80'), choose: (id) => F.finishWith(game, tasks().get(id), 'azure:dev.azure.com/fjord#88') }
}

test('a pull request that joins work paid on an earlier day finishes the plan of its own day', (t) => {
  const { game, inventory, tasks, go, merged, receipt, choose } = joinedLater(t, { plan: ['task:kept', 'task:a', 'task:b'] })
  for (const id of ['task:a', 'task:b']) G.complete(game, tasks().get(id))
  const before = { gold: game.gold, wins: G.earned(game).length, receipt: receipt.gold, count: G.winsOf(game, G.slotFor(game)).length }
  assert.equal(G.due(game).full, false)
  assert.equal(choose('task:kept'), true)
  assert.equal(game.gold, before.gold + rules.planned, 'the plan’s own bonus and nothing else')
  assert.deepEqual(G.due(game).done, ['task:kept', 'task:a', 'task:b'])
  assert.equal(G.due(game).full, true)
  assert.equal(receipt.gold, before.receipt, 'a settled day keeps what it paid')
  assert.equal(G.earned(game).length, before.wins, 'the same work isn’t a second win')
  assert.equal(G.winsOf(game, G.slotFor(game)).length, before.count)

  // The same work can't earn its planned bonus again through another task.
  assert.equal(choose('task:other'), true)
  assert.equal(game.gold, before.gold + rules.planned)
  // Nor by opening the task again, or by reading the journal again.
  G.change(game, tasks().get('task:kept'), { status: 'todo', finished: null })
  assert.equal(F.asksWhich(game, tasks().get('task:kept'), { id: 'lantern', host: { key: 'x' } }), false)
  assert.equal(G.reward(game, tasks().get('task:kept')), 0)
  applyActivity(game, inventory, merged)
  assert.equal(game.gold, before.gold + rules.planned)

  // The day closes with its full plan, and nothing is carried over.
  go('2026-03-19T10:00')
  assert.deepEqual(game.plan, [])
  const [{ rec, bonus }] = G.settleDays(game, () => null).filter(({ rec }) => rec.day === '2026-03-18')
  assert.equal(rec.full, true)
  assert.ok(bonus >= rules.fullPlan)
  const [day] = recentDays(game, tasks())
  assert.deepEqual(day.planned.map((p) => p.finished), [true, true, true])
  assert.equal(day.others, 0)
})

test('chosen a day late, it still finishes the plan of the day it merged', (t) => {
  const { game, tasks, go, choose } = joinedLater(t, { plan: ['task:kept', 'task:a', 'task:b'] })
  for (const id of ['task:a', 'task:b']) G.complete(game, tasks().get(id))
  go('2026-03-19T10:00')
  G.settleDays(game, () => ({}))
  assert.deepEqual(game.plan, ['task:kept'], 'it was carried over')
  const rec = game.history.find((e) => G.isRecord(e) && e.day === '2026-03-18')
  assert.equal(rec.full, false)
  const gold = game.gold
  assert.equal(choose('task:kept'), true)
  assert.deepEqual(game.plan, [])
  G.settleDays(game, () => ({}))
  assert.equal(rec.full, true)
  assert.equal(game.gold, gold + rules.planned + rec.bonus)
  G.settleDays(game, () => ({}))
  assert.equal(game.gold, gold + rules.planned + rec.bonus, 'and only once')
})

test('a decree that gives up the planned bonus gives it up here too', (t) => {
  const { game, choose } = joinedLater(t)
  const slot = G.slotFor(game)
  game.decree = { id: 'harbor', turn: slot.turn, at: 0 }
  const gold = game.gold
  assert.equal(choose('task:kept'), true)
  assert.equal(game.gold, gold)
  assert.equal(G.decreeSummary(game).gaveUp, rules.planned)
  assert.deepEqual(G.due(game).done, ['task:kept'])
})

test('work that wasn’t planned that day adds nothing when its pull request joins', (t) => {
  const { game, choose } = joinedLater(t, { plan: [] })
  const gold = game.gold
  assert.equal(choose('task:kept'), true)
  assert.equal(game.gold, gold)
})

test('however many pull requests have merged since, every one can be chosen', () => {
  const { game, inventory, tasks } = realm({ kept: [keep({}, NOW - 40 * HOUR)] })
  applyActivity(game, inventory, Array.from({ length: 20 }, (_, n) => merge(n + 1, NOW - (20 - n) * HOUR)))
  const t = tasks().get('task:kept')
  assert.deepEqual(F.pullsFor(game, t).map((p) => p.number), Array.from({ length: 20 }, (_, n) => 20 - n))
  const html = F.finishPage(game, t, { place: 'Lantern', pay: 85 })
  assert.equal(html.match(/data-act="finish-with"/g).length, 20)
  assert.match(html, /<summary>Show 8 earlier pull requests<\/summary>/)
  const paid = game.gold
  assert.equal(F.finishWith(game, t, 'gh:player/lantern#1'), true)
  assert.equal(game.gold, paid)
})

test('only drafted tasks with a code host ask which pull request', () => {
  const { game, tasks } = realm({ kept: [keep(), { id: 'task:mine', project: 'lantern', source: 'manual', title: 'Mine', status: 'todo' }] })
  assert.equal(F.asksWhich(game, tasks().get('task:mine'), lantern), false)
  assert.equal(F.asksWhich(game, tasks().get('task:kept'), { id: 'lantern', name: 'Lantern' }), false)
  assert.equal(F.asksWhich(game, tasks().get('task:kept'), { id: 'lantern', host: { kind: 'azure', key: 'dev.azure.com/org/project/lantern' } }), true)
  // A blocked task can't be finished this way either.
  G.change(game, tasks().get('task:kept'), { status: 'blocked' })
  assert.equal(F.finishWith(game, tasks().get('task:kept'), 'gh:player/lantern#6'), false)
})

test('the finish page lists the pull requests, or says there are none', () => {
  const { game, inventory, tasks } = realm({ kept: [keep()] })
  const show = (more) => F.finishPage(game, tasks().get('task:kept'), { place: 'Lantern', pay: 85, check: 'ready', ...more })
  assert.match(show(), /No pull request of yours has merged in Lantern/)
  assert.match(show(), /Check again/)
  assert.match(show({ check: 'running' }), /disabled>Checking…/)
  assert.doesNotMatch(show({ check: '' }), /data-act="watch"/)
  assert.match(show(), /It had no pull request · \+85 gold/)
  applyActivity(game, inventory, [merge(7, NOW, { title: '<b>Lamps</b>' })])
  assert.match(show(), /<strong>#7 · &lt;b&gt;Lamps&lt;\/b&gt;<\/strong>/)
})

test('the agent hears open, finished and dropped titles, and no private notes', () => {
  const issue = (n, fields = {}) => ({ id: `gh:player/lantern#${n}`, project: 'lantern', source: 'github', title: 'Issue ' + n, status: 'todo', notes: 'SECRET', ...fields })
  const { game, inventory, tasks } = realm({
    tasks: [issue(1), issue(2, { status: 'done' }), issue(3, { project: 'moth' })], kept: [{ ...keep(), memo: 'SECRET' }], projects: [lantern, { id: 'moth', name: 'Moth' }],
  })
  applyActivity(game, inventory, [merge(7)])
  F.setAside(game, 'lantern', draft({ id: 'x', title: 'Count the matches' }), 'dropped')
  F.setAside(game, 'lantern', draft({ id: 'y', title: 'Trim the wick' }), 'issue')
  F.setAside(game, 'moth', draft({ id: 'z', title: 'Not here' }), 'dropped')
  const sent = F.titlesFor(game, tasks(), 'lantern')
  assert.deepEqual(sent.open.toSorted(), ['Issue 1', 'Warn when a lamp has had no oil check'])
  assert.deepEqual(sent.finished, ['Merged #7 · Warn about late lamps', 'Issue 2'])
  assert.deepEqual(sent.dropped, ['Trim the wick', 'Count the matches'])
  assert.doesNotMatch(JSON.stringify(sent), /SECRET|Not here/)
})

test('a GitHub issue carries the reason, the quote and the finish line', () => {
  const url = new URL(F.issueUrl('player/lantern', draft({ title: 'Warn & name "late" lamps #1' })))
  assert.equal(url.origin + url.pathname, 'https://github.com/player/lantern/issues/new')
  assert.equal(url.searchParams.get('title'), 'Warn & name "late" lamps #1')
  assert.equal(url.searchParams.get('body'), 'Nothing records one yet.\n\nFrom `ROADMAP.md`:\n\n> Warn a keeper after 30 days.\n\n## Done when\n\n- [ ] A late lamp is named.\n- [ ] A checked one isn’t.')
  const quiet = F.issueUrl('player/lantern', draft({ tracked: false, file: 'notes/private.txt' }))
  assert.doesNotMatch(decodeURIComponent(quiet), /private\.txt|30 days/)
  assert.equal(F.issueUrl('dev.azure.com/org/project/repo', draft()), '')
  assert.equal(F.issueUrl('', draft()), '')
})

test('the save keeps consent and what was turned down, and mends the rest', () => {
  const { game, inventory } = realm()
  assert.equal(game.taskDrafts, undefined)
  assert.equal(F.agreedTo(game), false)
  F.agree(game, 'sonnet')
  F.setAside(game, 'lantern', draft(), 'dropped')
  const back = G.migrate(JSON.parse(JSON.stringify(game)), inventory)
  assert.equal(F.agreedTo(back), true)
  assert.equal(F.fillModel(back), 'sonnet')
  assert.deepEqual(back.taskDrafts.gone, [{ id: 'd1', project: 'lantern', title: draft().title, how: 'dropped' }])
  // Agreeing here is not agreeing to drafted briefs.
  assert.equal(back.drafter, undefined)
  for (const raw of [null, [], 'x', 3]) assert.equal(F.tidyTaskDrafts(raw), undefined)
  assert.deepEqual(F.tidyTaskDrafts({ agreed: 'yes', model: '--bad flag', gone: [null, { title: 'x' }, { project: 'a', title: '' }] }), { agreed: false, gone: [] })
  F.bringBack(back, 'd1')
  assert.deepEqual(back.taskDrafts.gone, [])
})

test('forgetting drops only what was dropped', () => {
  const { game } = realm()
  F.setAside(game, 'lantern', draft(), 'dropped')
  F.setAside(game, 'lantern', draft({ id: 'd2' }), 'issue')
  assert.match(F.fillSettings(game), /remembers 1 draft you dropped/)
  F.forgetDropped(game)
  assert.deepEqual(game.taskDrafts.gone.map((g) => g.id), ['d2'])
  assert.doesNotMatch(F.fillSettings(game), /remembers/)
})

test('the morning names one thin project that the player works in', () => {
  const task = (id, project) => [id, { id, project, source: 'github', status: 'todo' }]
  const tasks = new Map([...['a1', 'a2', 'a3'].map((id) => task(id, 'busy')), task('b1', 'one'), task('c1', 'two'), task('c2', 'two'),
    ['e', { id: 'e', project: 'one', source: 'errand', status: 'todo' }], ['d', { id: 'd', project: 'one', source: 'github', status: 'done' }]])
  const days = { busy: 0, one: 9, two: 1, old: 45, unknown: null }
  const pick = (ids, can = () => true) => F.thinnest(ids, { tasks, can, days: (id) => days[id] })
  assert.deepEqual(pick(Object.keys(days)), { id: 'one', open: 1, days: 9 })
  assert.equal(pick(Object.keys(days), (id) => id !== 'one').id, 'two')
  // An abandoned project and one nobody has looked at are left alone.
  assert.equal(pick(['busy', 'old', 'unknown']), null)
  assert.match(F.thinLine({ id: 'one', open: 1 }, 'Lantern', 0), /Lantern is down to its last task\..*Draft some more/)
  assert.match(F.thinLine({ id: 'one', open: 0 }, 'Lantern', 0), /Lantern has no open tasks\..*Draft some</)
  assert.match(F.thinLine({ id: 'one', open: 2 }, 'Lantern', 3), /Three drafted tasks for Lantern are waiting\./)
  assert.equal(F.thinLine(null, '', 0), '')
})

const page = (run, game, tasks, more = {}) => F.fillPage(run, { game, tasks, project: 'lantern', place: 'Lantern', ownRepo: 'player/lantern', model: 'opus', ...more })
const ready = (fields = {}) => ({ project: 'lantern', model: 'opus', state: 'ready', seconds: 12, cost: 0.06, ranOn: '', tasks: [draft()], question: '', leftOut: 0, error: '', ...fields })

test('the first visit explains what is read before anything runs', () => {
  const { game, tasks } = realm()
  const html = page(undefined, game, tasks(), { unread: 'Lantern’s issues haven’t been read, so a draft may repeat one.' })
  assert.match(html, /Claude Opus will read Lantern and suggest up to three tasks/)
  assert.match(html, /can’t change files, run commands or look outside the project/)
  assert.match(html, /titles of this project’s open, finished and dropped tasks/)
  assert.match(html, /haven’t been read/)
  F.agree(game, 'opus')
  assert.doesNotMatch(page(undefined, game, tasks()), /can’t change files/)
})

test('each draft can be kept, sent to GitHub, edited or dropped, and undone', () => {
  const { game, tasks } = realm()
  const run = ready({ leftOut: 2 })
  let html = page(run, game, tasks())
  for (const act of ['fill-keep', 'fill-edit', 'fill-drop']) assert.match(html, new RegExp(`data-act="${act}" data-id="d1"`))
  assert.match(html, /data-fill-issue="d1"[^>]*href="https:\/\/github\.com\/player\/lantern\/issues\/new\?/)
  assert.match(html, /two left out because they were repeats/)
  assert.match(html, /about 6¢ at API prices/)
  // A repository the player doesn't own, or one on Azure DevOps.
  assert.doesNotMatch(page(run, game, tasks(), { ownRepo: '' }), /GitHub issue/)
  assert.match(page(ready({ tasks: [draft({ tracked: false })] }), game, tasks()), /an issue leaves the quote out/)

  game.copies['task:kept'] = keep()
  assert.deepEqual(F.undecided(game, run), [])
  html = page(run, game, tasks())
  assert.match(html, /Kept in Meridian/)
  assert.match(html, /data-act="fill-undo"/)
  assert.doesNotMatch(html, /data-act="fill-keep"/)
  assert.equal(F.undoKeep(game, tasks(), draft()), true)
  assert.equal(game.copies['task:kept'], undefined)
  assert.equal(F.undecided(game, run).length, 1)

  F.setAside(game, 'lantern', draft(), 'dropped')
  assert.match(page(run, game, tasks()), /Dropped/)
  F.setAside(game, 'lantern', draft(), 'issue')
  assert.match(page(run, game, tasks()), /Opened on GitHub/)
})

test('undo stops once the kept task has a life of its own', () => {
  const { game, tasks } = realm({ kept: [keep()] })
  G.change(game, tasks().get('task:kept'), { memo: 'Ask Ana first' })
  assert.doesNotMatch(page(ready(), game, tasks()), /data-act="fill-undo"/)
  assert.equal(F.undoKeep(game, tasks(), draft()), false)
  assert.ok(game.copies['task:kept'])
})

test('a question, an empty answer, a failure and a wait each say what to do next', () => {
  const { game, tasks } = realm()
  const asked = page(ready({ tasks: [], question: 'What is <Lantern> for?' }), game, tasks(), { answer: 'Keepers & lamps' })
  assert.match(asked, /What is &lt;Lantern&gt; for\?/)
  assert.match(asked, />Keepers &amp; lamps<\/textarea>/)
  assert.match(asked, /Answer and try again/)
  assert.match(page(ready({ tasks: [] }), game, tasks()), /Lantern’s files don’t ask for anything more\./)
  assert.match(page({ project: 'lantern', model: 'opus', state: 'failed', error: 'Claude Code isn’t installed.', tasks: [] }, game, tasks()), /isn’t installed.*Try again/s)
  assert.match(page({ project: 'lantern', model: 'opus', state: 'reading', tasks: [] }, game, tasks()), /Reading Lantern….*Stop/s)
})

test('what an agent wrote is shown as text', () => {
  const { game, tasks } = realm()
  const nasty = '<img src=x onerror=alert(1)>"'
  const run = ready({ tasks: [draft({ title: nasty, why: nasty, done: [nasty, nasty], file: nasty, quote: nasty })], question: nasty })
  for (const html of [page(run, game, tasks()), page(run, game, tasks(), { editing: { d1: {} } })]) {
    assert.doesNotMatch(html, /<img/)
    assert.doesNotMatch(html, /="[^"]*onerror=alert\(1\)>"/)
  }
})

test('a redraw keeps what the player has typed in every open editor', () => {
  const { game, tasks } = realm()
  const run = ready({ tasks: [draft(), draft({ id: 'd2', title: 'Print the plan' }), draft({ id: 'd3', title: 'Settle early sunsets' })] })
  const html = page(run, game, tasks(), { editing: { d1: { title: 'Half a "title', why: '', done: 'One\nTwo' }, d2: {} } })
  assert.equal(html.match(/data-form="fill-edit"/g).length, 2)
  assert.match(html, /name="title"[^>]*value="Half a &quot;title"/)
  assert.match(html, /<textarea name="why"[^>]*><\/textarea>/) // Cleared on purpose, so the old reason stays out.
  assert.match(html, /<textarea name="done"[^>]*>One\nTwo<\/textarea>/)
  assert.match(html, /name="title"[^>]*value="Print the plan"/) // Opened, and nothing typed yet.
  assert.match(html, /id="draft-d3"/)
})

test('the keeper names the projects whose drafts changed', async () => {
  const moor = { project: 'moor', model: 'opus', state: 'reading', seconds: 1, tasks: [] }
  const replies = [{ runs: [ready(), moor] }, { runs: [ready(), { ...moor, seconds: 9 }] }, { runs: [ready(), { ...moor, state: 'failed', error: 'No.' }] }, { runs: [ready()] }]
  const moved = []
  const fills = F.createFills({ every: 1e6, changed: (ids) => moved.push(ids), ask: async () => replies.shift() })
  for (let n = 0; n < 4; n++) await fills.pull()
  assert.deepEqual(moved, [['lantern', 'moor'], ['moor'], ['moor']])
})

test('the keeper polls while an agent reads, holds edits and reports a failed start', async () => {
  const replies = [{ runs: [{ project: 'lantern', model: 'opus', state: 'reading', seconds: 1, tasks: [] }] }, { runs: [ready()] }]
  const asked = []
  let drawn = 0
  const fills = F.createFills({ every: 5, changed: () => drawn++, ask: async (action, job) => (asked.push([action, job]), replies.shift()) })
  await fills.start({ project: 'lantern', model: 'opus', open: [] })
  assert.equal(fills.get('lantern').state, 'reading')
  await new Promise((done) => setTimeout(done, 40))
  assert.equal(fills.get('lantern').state, 'ready')
  assert.deepEqual(asked.map(([a]) => a), ['start', 'list'])
  assert.ok(drawn >= 3)
  fills.edit('d1', { title: 'My words', why: '', done: [] })
  assert.equal(fills.draft('d1').draft.title, 'My words')
  assert.equal(fills.draft('d1').draft.quote, draft().quote)
  assert.equal(fills.draft('nope'), null)

  const down = F.createFills({ changed() {}, ask: async () => { throw new Error('Restart Meridian to draft tasks.') } })
  await down.start({ project: 'lantern', model: 'opus' })
  assert.equal(down.get('lantern').error, 'Restart Meridian to draft tasks.')
  await down.stop('lantern')
  assert.equal(down.get('lantern'), undefined)
})
