import assert from 'node:assert/strict'
import test from 'node:test'
import {
  agreedList, askNewList, askPanel, asOfMorning, bearingCard, bearingSettings, buildList, course, createBearings, createVisit, dueNow, fateOf, follow, holdFor, LIST,
  nextMorning, notYet, pace, recentDays, standout, tidyBearing, toPlan, turnLine,
} from './public/bearing.mjs'
import * as G from './public/game.mjs'
import { dayPage } from './public/morning.mjs'

const ids = ['crewlist', 'tidepool', 'market', 'lantern', 'kite']
const projects = ids.map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), path: id, repo: 'player/' + id }))
const issue = (project, n, title, more = {}) => ({
  id: `gh:player/${project}#${n}`, project, source: 'github', ref: '#' + n, title, status: 'todo', priority: '', due: '',
  url: `https://github.com/player/${project}/issues/${n}`, notes: '', checklist: [], blockedBy: [], dependency: '', role: '', requires: '', ...more,
})
const after = (...at) => ({ blockedBy: at.map((x) => 'gh:player/' + x) })
const leagues = [
  { id: 'harbor', name: 'Harbor League', members: ['crewlist', 'tidepool'] },
  { id: 'trade', name: 'Trade League', members: ['market'] },
]
const commas = 'gh:player/crewlist#12', quote = 'gh:player/tidepool#8', accept = 'gh:player/market#31', oil = 'gh:player/lantern#3'
const names = (id) => projects.find((p) => p.id === id)?.name || ''
const DAY = '2026-03-18'
const clock = (t, day = DAY) => t.mock.timers.enable({ apis: ['Date'], now: new Date(day + 'T09:00') })

function realm(extra = []) {
  const inventory = {
    projects, efforts: [], supplyLines: [], portfolio: { leagues }, closed: [], synced: {}, errors: {}, truncated: [],
    tasks: [
      issue('crewlist', 12, 'Read names that contain commas', { notes: 'See https://example.com/a?b and /Users/ana/crew.csv or ask ana@example.com.', checklist: [{ text: 'A quoted name stays whole', done: false }, { text: 'Old', done: true }] }),
      issue('tidepool', 8, 'Quote crew names on export'),
      issue('tidepool', 9, 'Test a crew list both ways', after('crewlist#12', 'tidepool#8')),
      issue('market', 31, 'Accept crew lists', after('crewlist#12')),
      issue('lantern', 3, 'Choose the lamp oil supplier', { status: 'doing', priority: 'high', due: '2026-03-20' }),
      ...extra,
    ],
  }
  const game = G.initial(inventory)
  const { tasks } = G.catalog(inventory, game)
  return { game, tasks, inventory, projects: new Map(projects.map((p) => [p.id, p])), leagues }
}
const entry = (more = {}, answer = {}) => ({
  day: DAY, at: +new Date(DAY + 'T07:42'), agent: 'opus', tasks: 5, projects: 4, unread: [], kept: false, fate: '', reason: '', mark: 'm', ...more,
  answer: {
    decision: 'recommend', outcome: 'Crew names survive the trip', why: 'One fix frees work in two leagues.', enough: '“Reed, Ana” is one person.', unsure: 'Who tests it.',
    tasks: [
      { id: commas, title: 'Read names that contain commas', project: 'Crewlist', part: 'first', why: 'It frees the most.' },
      { id: quote, title: 'Quote crew names on export', project: 'Tidepool', part: 'alongside', why: 'The other half.' },
      { id: accept, title: 'Accept crew lists', project: 'Market', part: 'after', why: 'It can follow.' },
    ],
    leagues: [{ name: 'Harbor League', part: 'leads', why: 'Both halves.', task: null }, { name: 'Trade League', part: 'can wait', why: '', task: null }],
    instead: { id: oil, title: 'Choose the lamp oil supplier', project: 'Lantern', when: 'An offer is about to expire.' },
    ...answer,
  },
})
const turn = (day, n, plan = [], wins = []) => [
  { kind: 'turn', title: '', time: +new Date(day + 'T23:00'), turn: n, day, gold: 0, tribute: 0, plan },
  ...wins.map((w) => ({ kind: 'complete', title: w.title || w.task, time: +new Date(day + 'T12:00'), turn: n, day, project: 'kite', gold: 5, origin: 'issue', ...w })),
]

test('the list holds what helps to choose, and keeps addresses, paths and private words here', (t) => {
  clock(t)
  const world = realm([issue('kite', 1, 'Secret plans', { memo: 'Ask Ana first' })])
  const made = buildList({
    ...world, day: DAY, aim: 'Crews move before the spring fair.', unread: [{ id: 'kite', why: 'its issues haven’t been read' }],
    roads: (id) => (id === 'crewlist' ? 'Names arrive whole' : ''), lastWorked: (id) => (id === 'kite' ? 64 : 0),
  })
  const text = JSON.stringify(made.sent)
  for (const secret of ['example.com', '/Users', 'gh:player', 'github.com', 'Ask Ana', 'path']) assert.equal(text.replace('(path)', '').includes(secret), false, secret)
  const row = (title) => made.sent.tasks.find((x) => x.title.startsWith(title))
  const first = row('Read names')
  assert.equal(first.state, 'ready')
  assert.deepEqual(first.left, ['A quoted name stays whole'], 'one of its two items is ticked')
  assert.deepEqual(first.frees, [row('Accept').ref], 'the other one waits for two')
  assert.deepEqual(row('Test a crew').waitsFor.toSorted(), [first.ref, row('Quote').ref].toSorted())
  assert.deepEqual(row('Accept').waitsFor, [first.ref])
  assert.deepEqual([row('Choose').state, row('Choose').priority, row('Choose').due], ['underway', 'high', '2026-03-20'])
  assert.equal(made.ids[first.ref], commas)
  assert.deepEqual(made.sent.leagues[0], { name: 'Harbor League', members: ['Crewlist', 'Tidepool'] })
  assert.deepEqual(made.sent.projects.find((p) => p.name === 'Crewlist'), { name: 'Crewlist', leagues: ['Harbor League'], next: 'Names arrive whole', lastWorked: 'today' })
  assert.equal(made.sent.projects.find((p) => p.name === 'Kite').lastWorked, '64 days ago')
  assert.deepEqual(made.sent.unread, ['Kite: its issues haven’t been read'])
  assert.deepEqual([made.tasks, made.projects], [6, 5])
})

// Five ways a task can stand, and what the agent hears about each.
const pulls = (count) => ({ merged: { count, pulls: [], at: '' } })
const standing = () => [
  issue('kite', 1, 'Ring the bell', { checklist: [{ text: 'Cast it', done: true }, { text: 'Hear it from the pier', done: false }], ...pulls(3) }),
  issue('kite', 2, 'Name the lamp', { checklist: [{ text: 'The bell names the lamp', done: false }], ...pulls(0) }),
  issue('kite', 3, 'Keep a year of readings', { checklist: [{ text: 'A year is kept', done: false }], ...pulls(5) }),
  issue('kite', 4, 'Say when a boat is late', { checklist: [{ text: 'The page says so', done: true }], ...pulls(1) }),
  issue('kite', 5, 'Mark the shallow water'),
]
const told = (made, title) => {
  const row = made.sent.tasks.find((x) => x.title === title)
  return Object.fromEntries(['left', 'leftUnknown', 'finishLine', 'merged'].filter((key) => key in row).map((key) => [key, row[key]]))
}

test('the list tells what is left from what done looks like', (t) => {
  clock(t)
  const made = buildList({ ...realm(standing()), day: DAY })
  assert.deepEqual(told(made, 'Ring the bell'), { left: ['Hear it from the pier'], merged: 3 })
  assert.deepEqual(told(made, 'Name the lamp'), { finishLine: ['The bell names the lamp'], merged: 0 })
  assert.deepEqual(told(made, 'Keep a year of readings'), { finishLine: ['A year is kept'], leftUnknown: true, merged: 5 })
  assert.deepEqual(told(made, 'Say when a boat is late'), { left: [], merged: 1 })
  assert.deepEqual(told(made, 'Mark the shallow water'), {}, 'a reading that failed is never sent as nothing merged')
})

test('a long list of what is left says that there is more, and a scout’s list counts', (t) => {
  clock(t)
  const world = realm([issue('kite', 1, 'Sort the charts', { remaining: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => 'Chart ' + n) }), issue('kite', 2, 'Oil the hinge', pulls(4))])
  world.tasks.get('gh:player/kite#2').scouted = { at: Date.now(), left: ['Oil the top one, see https://example.com/hinge'] }
  const made = buildList({ ...world, day: DAY })
  assert.deepEqual(told(made, 'Sort the charts').left, ['Chart 1', 'Chart 2', 'Chart 3', 'Chart 4', 'Chart 5', 'and 3 more'])
  assert.deepEqual(told(made, 'Oil the hinge'), { left: ['Oil the top one, see (link)'], merged: 4 })
})

test('whoever agreed to the first list keeps sending exactly that', (t) => {
  clock(t)
  const world = realm(standing())
  const before = buildList({ ...world, day: DAY, holds: 1 })
  assert.doesNotMatch(JSON.stringify(before.sent), /"(left|leftUnknown|merged)"/)
  assert.deepEqual(told(before, 'Ring the bell'), { finishLine: ['Hear it from the pier'] })
  for (const row of world.tasks.values()) delete row.merged
  assert.equal(buildList({ ...world, day: DAY, holds: 1 }).mark, before.mark, 'a merge is not news to a list that doesn’t hold it')
  const agreedTo = (agreed) => agreedList({ bearing: { when: 'morning', agreed } })
  assert.deepEqual([agreedTo(0), agreedTo(1), agreedTo(LIST), agreedTo(LIST + 5), agreedList({})], [0, 1, LIST, LIST, 0])
})

test('Meridian asks once about the new list, and only whoever sends one each morning', () => {
  const ask = (bearing) => askNewList({ bearing })
  const html = ask({ when: 'morning', agreed: 1 })
  assert.match(html, /See the new list/)
  assert.match(html, /Keep the old one/)
  assert.equal(ask({ when: 'morning', agreed: 1, declined: LIST }), '', 'an answer is kept')
  assert.equal(ask({ when: 'asked', agreed: 1 }), '', 'the page shows them the list every time')
  assert.equal(ask({ when: 'morning', agreed: LIST }), '')
  assert.equal(ask(undefined), '')
  assert.deepEqual(tidyBearing({ when: 'morning', agreed: 1, declined: LIST }), { when: 'morning', aim: '', agreed: 1, out: [], declined: LIST })
  assert.equal('declined' in tidyBearing({ when: 'morning', agreed: LIST, declined: LIST }), false, 'agreeing later settles it')
})

test('ordinary words that look a little like paths are left alone', () => {
  const world = realm([issue('kite', 2, 'Cut ~5 minutes and/or 10% from the import, see ~/notes/plan.md')])
  const title = buildList({ ...world, day: DAY }).sent.tasks.find((x) => x.project === 'Kite').title
  assert.equal(title, 'Cut ~5 minutes and/or 10% from the import, see (path)')
})

test('finished, archived and private work is never listed, and what is left out leaves everywhere', (t) => {
  clock(t)
  const world = realm([issue('kite', 1, 'Done already', { status: 'done' })])
  world.tasks.set('note:1', { id: 'note:1', project: 'athenaeum:reading', source: 'notes', title: 'A private note', status: 'todo' })
  world.game.history = turn('2026-03-17', 1, [commas, 'note:1'])
  const all = buildList({ ...world, day: DAY })
  assert.equal(JSON.stringify(all.sent).includes('Done already') || JSON.stringify(all.sent).includes('private note'), false)
  assert.equal(all.sent.recent[0].planned.length, 1)
  const less = buildList({ ...world, day: DAY, out: ['crewlist', quote] })
  assert.equal(JSON.stringify(less.sent).includes('commas'), false)
  assert.equal(JSON.stringify(less.sent).includes('Quote crew'), false)
  assert.deepEqual(less.sent.recent[0].planned, [])
  assert.equal('waitsFor' in less.sent.tasks.find((x) => x.title === 'Accept crew lists'), false)
})

test('a project that is left out leaves the history too, even once its work has left the backlog', (t) => {
  clock(t)
  const world = realm()
  const errand = 'errand:kite/siege'
  world.game.history = turn('2026-03-17', 1, [errand, commas], [{ task: errand + '@9', title: 'Broke the siege of Kite', origin: 'errand' }])
  const gone = { id: 'gh:player/kite#9', title: 'Mend the kite', project: 'Kite', part: 'first', why: '' }
  const past = [entry({ day: '2026-03-17' }, { outcome: 'Kite flies again', tasks: [gone] })]
  const sent = (out) => JSON.stringify(buildList({ ...world, day: DAY, past, out }).sent.recent)
  assert.match(sent([]), /siege of Kite.*Kite flies again/)
  assert.doesNotMatch(sent(['kite']), /Kite/)
  assert.match(sent(['kite']), /commas/, 'the rest of that day stays')
  assert.doesNotMatch(sent([gone.id]), /flies/, 'one task left out takes its bearing with it')
  assert.match(sent(['lantern']), /Kite flies again/)
})

test('the last days count what was planned, not everything that was finished', (t) => {
  clock(t)
  const { game, tasks } = realm()
  const errand = 'errand:kite/quiet'
  game.history = [
    ...turn('2026-03-17', 3, [commas, errand], [{ task: errand + '@99', title: 'Ended 23 quiet days', origin: 'errand' }, { task: 'pr:1' }, { task: 'pr:2' }]),
    ...turn('2026-03-16', 2, [commas, quote], [{ task: 'pr:3', links: [quote], title: 'Quote names' }]),
    ...turn('2026-03-14', 1, [commas]),
  ]
  const days = recentDays(game, tasks, { before: DAY })
  assert.deepEqual(days.map((d) => [d.day, d.planned.map((p) => [p.finished, p.carried || 0]), d.others]), [
    ['2026-03-17', [[false, 2], [true, 0]], 2],
    ['2026-03-16', [[false, 1], [true, 0]], 0],
    ['2026-03-14', [[false, 0]], 0],
  ])
  assert.deepEqual(pace(days), { days: 3, planned: 5, finished: 2 })
  assert.equal(recentDays(game, tasks, { before: '2026-03-16' }).length, 1)
  assert.deepEqual(recentDays(G.initial({ projects, tasks: [] }), tasks), [])
})

test('the next list says what the player did with the last bearing', (t) => {
  clock(t)
  const world = realm()
  world.game.history = turn('2026-03-17', 1, [oil])
  const past = [entry({ day: '2026-03-17' })]
  assert.deepEqual(buildList({ ...world, day: DAY, past }).sent.recent[0].bearing, { outcome: 'Crew names survive the trip', did: 'took the other choice' })
  past[0] = { ...past[0], fate: 'away', reason: 'not ready' }
  assert.deepEqual(buildList({ ...world, day: DAY, past }).sent.recent[0].bearing, { outcome: 'Crew names survive the trip', did: 'put it away', reason: 'not ready' })
  world.game.history = turn('2026-03-17', 1, [])
  assert.equal(fateOf(world.game, entry({ day: '2026-03-17' })), '')
  world.game.history = turn('2026-03-17', 1, [], [{ task: commas }])
  assert.equal(fateOf(world.game, entry({ day: '2026-03-17' })), 'planned')
})

test('without an agent, only a ready task that two others wait for stands out', () => {
  const { game, tasks } = realm()
  const best = standout(game, tasks, leagues)
  assert.deepEqual([best.task.id, best.waiters, best.leagues], [commas, 2, 2])
  game.envoys = { [commas]: { thread: 'x' } }
  assert.equal(standout(game, tasks, leagues), null)
})

test('a bearing follows the tasks as they change', (t) => {
  clock(t)
  const { game, tasks } = realm()
  const now = entry()
  let view = course(game, tasks, now)
  assert.deepEqual(view.rows.map((r) => [r.now, r.can]), [['ready', true], ['ready', true], ['waiting', false]])
  assert.deepEqual(toPlan(view).map((r) => r.id), [commas, quote])
  G.plan(game, tasks.get(commas))
  assert.deepEqual(toPlan(course(game, tasks, now)).map((r) => r.id), [quote])
  // GitHub drops a closed issue from the list. The history still knows.
  tasks.delete(commas)
  assert.equal(course(game, tasks, now), null)
  game.history.unshift({ kind: 'complete', task: 'pr:9', links: [commas], project: 'crewlist', time: Date.now() })
  view = course(game, tasks, now)
  assert.deepEqual([view.rows[0].now, view.done, view.state], ['done', 1, 'open'])
  assert.equal(course(game, tasks, { ...now, fate: 'away' }), null)
  assert.equal(course(game, tasks, null), null)
})

test('sending a bearing together lists each task once, as going or as not yet', (t) => {
  clock(t)
  const { game, tasks } = realm()
  const ready = course(game, tasks, entry()).rows.filter((r) => r.can)
  const later = notYet(course(game, tasks, entry()), ready)
  assert.deepEqual(ready.map((r) => r.id), [commas, quote])
  assert.deepEqual(later, [{ id: accept, why: 'Waiting for another task', follows: true }])
  tasks.get(quote).status = 'done'
  assert.deepEqual(notYet(course(game, tasks, entry()), []).map((r) => r.id), [commas, accept], 'finished work isn’t listed')
})

test('an errand in a bearing counts only if it was done since', (t) => {
  clock(t)
  const { game, tasks } = realm()
  const errand = 'errand:kite/quiet'
  tasks.set(errand, { id: errand, project: 'kite', source: 'errand', title: 'End the quiet', status: 'todo', waiting: [] })
  const now = entry({}, { tasks: [{ id: errand, title: 'End the quiet', project: 'Kite', part: 'first', why: '' }] })
  game.history.unshift({ kind: 'complete', task: errand + '@1', project: 'kite', time: now.at - 86400000 })
  assert.equal(follow(game, tasks, now).done, 0)
  game.history.unshift({ kind: 'complete', task: errand + '@2', project: 'kite', time: now.at + 1000 })
  assert.equal(follow(game, tasks, now).done, 1)
})

test('an issue that was finished long ago and opened again is still to do', (t) => {
  clock(t)
  const { game, tasks } = realm()
  const now = entry()
  game.history.unshift({ kind: 'complete', task: commas, project: 'crewlist', time: now.at - 40 * 86400000 })
  assert.equal(follow(game, tasks, now).first.now, 'ready')
  tasks.delete(commas)
  assert.equal(follow(game, tasks, now).first.now, 'done', 'a closed issue leaves the list, and its receipt says why')
})

test('with three or fewer tasks ready, they are the plan and no agent is asked', () => {
  const game = { bearing: { when: 'morning', agreed: LIST } }
  const status = { state: 'idle', automatic: true, days: [] }
  assert.equal(dueNow(game, status, { day: DAY, list: { tasks: 30, ready: 3, mark: 'm', sent: { slots: 3 } } }), '')
  assert.equal(dueNow(game, status, { day: DAY, list: { tasks: 30, ready: 4, mark: 'm', sent: { slots: 3 } } }), 'ask')
})

test('when nothing can start, the card points to what holds the most back', (t) => {
  clock(t)
  const { game, tasks, leagues } = realm()
  for (const row of tasks.values()) if (!row.waiting.length) row.role = 'needs-info'
  const best = standout(game, tasks, leagues)
  assert.deepEqual([best.task.id, best.stuck], [commas, 'needs a decision'])
  const html = bearingCard({ game, tasks, projectName: names, entry: null, local: best })
  assert.match(html, /Nothing is ready to start/)
  assert.doesNotMatch(html, /bearing-take/, 'it can’t be planned yet')
})

test('a bearing kept from an earlier day says which day it was read', (t) => {
  clock(t, '2026-03-19')
  const { game, tasks } = realm()
  const html = bearingCard({ game, tasks, projectName: names, entry: entry({ day: '2026-03-19', kept: true }), local: null })
  assert.match(html, /on Wednesday, March 18/)
})

test('an early bearing says how old its list was', (t) => {
  clock(t)
  const { game, tasks } = realm()
  const card = bearingCard({ game, tasks, projectName: names, entry: entry({ ahead: +new Date('2026-03-17T23:12'), kept: true }) })
  assert.match(card, /Claude Opus read 5 tasks in 4 projects before you arrived, as they stood on Tuesday at 11:12/)
  assert.doesNotMatch(card, /Nothing has changed since/)
})

test('a day going by is not a change, but a fix for a siege is', (t) => {
  clock(t)
  const world = realm()
  const chore = (notes) => world.tasks.set('errand:kite/quiet', { id: 'errand:kite/quiet', project: 'kite', source: 'errand', title: 'End the quiet', notes, status: 'todo', waiting: [] })
  const mark = (day = DAY) => buildList({ ...world, day }).mark
  chore('Nobody has worked here for 23 days. No fix yet.')
  const before = mark()
  chore('Nobody has worked here for 24 days. No fix yet.')
  world.game.plan = [commas]
  assert.equal(mark('2026-03-19'), before)
  chore('Nobody has worked here for 24 days. A fix is ready.')
  assert.notEqual(mark('2026-03-19'), before)
})

test('Meridian asks by itself only after the player agreed to this list', (t) => {
  clock(t)
  const { game } = realm()
  const list = { tasks: 5, ready: 5, mark: 'm', sent: { slots: 3 } }
  const status = { state: 'idle', automatic: true, days: [] }
  const due = (more = {}, now = status) => {
    game.bearing = { when: 'morning', agreed: LIST, aim: '', out: [], ...more }
    return dueNow(game, now, { day: DAY, list })
  }
  assert.equal(due(), 'ask')
  assert.equal(due({ when: 'asked' }), '')
  assert.equal(due({ agreed: 0 }), '')
  assert.equal(due({ agreed: 1 }), 'ask', 'an older list can still go out as it was')
  assert.equal(due({}, { ...status, automatic: false }), '')
  assert.equal(due({}, { ...status, state: 'weighing', day: DAY }), '')
  assert.equal(due({}, { ...status, state: 'failed', day: DAY }), '', 'it tries once a day')
  assert.equal(due({}, { ...status, state: 'failed', day: '2026-03-17' }), 'ask', 'yesterday’s failure is over')
  assert.equal(due({}, { ...status, days: [entry()] }), '')
  const last = entry({ day: '2026-03-17' })
  assert.equal(due({}, { ...status, days: [last] }), 'keep')
  assert.equal(due({}, { ...status, days: [{ ...last, mark: 'other' }] }), 'ask')
  assert.equal(due({}, { ...status, days: [{ ...last, fate: 'away' }] }), 'ask')
  delete game.bearing
  assert.equal(dueNow(game, status, { day: DAY, list }), '')
})

test('the list for the next morning counts today as over', (t) => {
  clock(t)
  const { game, tasks, ...world } = realm()
  game.turn = 4
  game.day = DAY
  game.plan = [commas, quote]
  game.history = turn('2026-03-17', 3, [commas], [{ task: oil, project: 'lantern' }])
  game.history.unshift({ kind: 'complete', task: quote, title: 'Quote crew names on export', time: Date.now(), turn: 4, day: DAY, project: 'tidepool', gold: 10, origin: 'issue' })
  const before = structuredClone(game)
  const then = asOfMorning(game, '2026-03-19')
  const { sent } = buildList({ game: then, tasks, ...world, day: '2026-03-19' })
  assert.deepEqual(game, before, 'the game in play is left alone')
  assert.equal(sent.today, 'Thursday, March 19')
  assert.equal(sent.recent[0].day, 'Wednesday, March 18')
  assert.deepEqual(sent.recent[0].planned.map((p) => [p.title, p.finished, p.carriedDays]), [['Read names that contain commas', false, 1], ['Quote crew names on export', true, undefined]])
  assert.deepEqual(asOfMorning(game, DAY), before, 'a morning that has begun needs nothing')
})

test('the server gets ready for tomorrow, or for today if nobody is here yet', () => {
  assert.equal(nextMorning({ ahead: true, days: [] }, '2026-12-31', true), '2027-01-01')
  assert.equal(nextMorning({ ahead: true, days: [] }, DAY, false), DAY)
  assert.equal(nextMorning({ ahead: false, days: [] }, DAY, false), '', 'it has looked already')
  assert.equal(nextMorning({ ahead: true, days: [entry()] }, DAY, false), '', 'one is waiting')
})

test('nothing is left for the morning unless the player chose that', (t) => {
  clock(t)
  const { game } = realm()
  const job = { day: '2026-03-19', list: {} }
  const made = { ready: 5, sent: { slots: 3 } }
  assert.deepEqual(holdFor(game, made, job), {})
  game.bearing = { when: 'morning', agreed: LIST }
  assert.deepEqual(holdFor(game, made, job), job)
  assert.deepEqual(holdFor(game, { ...made, ready: 3 }, job), {}, 'three ready tasks are simply the plan')
  game.bearing = { when: 'morning', agreed: 0 }
  assert.deepEqual(holdFor(game, made, job), {})
  game.bearing = { when: 'asked', agreed: LIST }
  assert.deepEqual(holdFor(game, made, job), {})
})

test('an early bearing is read again only if the night overtook it', (t) => {
  clock(t)
  const { game, tasks } = realm()
  game.bearing = { when: 'morning', agreed: LIST, aim: '', out: [] }
  const list = { ready: 5, mark: 'other', sent: { slots: 3 } }
  const due = (more = {}, arriving = true, status = {}) =>
    dueNow(game, { state: 'idle', automatic: true, days: [entry({ ahead: 1, ...more })], ...status }, { day: DAY, list, tasks, arriving })
  assert.equal(due(), '', 'other news can wait')
  tasks.get(commas).openPulls = [1]
  assert.equal(due(), 'ask')
  assert.equal(due({}, false), '', 'what the player does today is not news')
  assert.equal(due({ ahead: 0 }), '')
  assert.equal(due({ fate: 'away' }), '')
  assert.equal(due({}, true, { automatic: false }), '')
  tasks.delete(commas)
  assert.equal(due(), 'ask')
})

// What the server says, in the order the page might hear it.
const said = (held, state = 'idle') => ({ held, state })
test('the player has just arrived while the server still holds today’s list', () => {
  const just = (held) => {
    const visit = createVisit()
    visit.wake(DAY)
    assert.equal(visit.just(), false, 'nothing is known yet')
    visit.hear(said(held), DAY)
    return visit.just()
  }
  assert.equal(just(DAY), true)
  assert.equal(just('2026-03-15'), true, 'after days away')
  assert.equal(just('2026-03-19'), false, 'they have been here and left tomorrow’s')
  assert.equal(just(''), false)
  assert.equal(just(true), false, 'a server from before this')
})

test('arriving is over once the refreshed backlog was compared with a finished bearing', () => {
  const visit = createVisit()
  visit.wake(DAY)
  assert.equal(visit.here(DAY), true)
  assert.equal(visit.here('2026-03-19'), false)
  visit.hear(null, DAY)
  visit.compared(null)
  visit.hear(said(DAY), DAY)
  assert.equal(visit.just(), true, 'a server that was slow to answer changes nothing')
  visit.hear(said('2026-03-19'), DAY)
  assert.equal(visit.just(), true, 'nor does leaving tomorrow’s list first')
  assert.equal(visit.again(said(DAY)), false)
  visit.compared(said(DAY))
  assert.equal(visit.just(), false)
  visit.wake(DAY)
  visit.hear(said(DAY), DAY)
  assert.equal(visit.just(), false, 'looking back at the page isn’t arriving')
  visit.wake('2026-03-19')
  visit.hear(said('2026-03-19'), '2026-03-19')
  assert.equal(visit.just(), true)
})

test('arriving while an early run is going waits for its answer', () => {
  const visit = createVisit()
  visit.wake(DAY)
  const going = said(DAY, 'weighing')
  visit.hear(going, DAY)
  visit.compared(going)
  assert.equal(visit.just(), true)
  assert.equal(visit.again(going), false)
  assert.equal(visit.again(said(DAY)), true, 'compare again as soon as it ends')
  assert.equal(visit.again(said(DAY)), false, 'once')
  visit.compared(said(DAY))
  assert.equal(visit.just(), false)
  // A new day forgets what the last one was waiting for.
  visit.wake('2026-03-19')
  visit.compared(going)
  visit.wake('2026-03-20')
  assert.equal(visit.again(said('2026-03-20')), false)
})

test('the mark changes with the work and not with the day', (t) => {
  clock(t)
  const world = realm()
  const mark = (more = {}) => buildList({ ...world, day: DAY, ...more }).mark
  const first = mark()
  world.game.history = turn('2026-03-17', 1, [commas])
  assert.equal(mark({ day: '2026-03-19' }), first)
  assert.notEqual(mark({ aim: 'The fair' }), first)
  world.tasks.get(quote).status = 'doing'
  assert.notEqual(mark(), first)
})

test('an older save never agreed to anything', () => {
  assert.equal('bearing' in G.migrate({ schema: 1 }), false)
  assert.deepEqual(G.migrate({ schema: 1, bearing: { when: 'hourly', aim: 7, out: ['a', 'a', 4, ''], agreed: 'yes' } }).bearing, { when: 'asked', aim: '', agreed: 0, out: ['a'] })
  assert.equal(tidyBearing([]), undefined)
})

const card = (world, more = {}) => bearingCard({ game: world.game, tasks: world.tasks, projectName: names, entry: null, local: null, run: null, ...more })

test('the card says what to do, what can wait and who said so', (t) => {
  clock(t)
  const world = realm()
  const html = card(world, { entry: entry({ unread: ['Beacon: its issues haven’t been read'] }), shown: [commas, quote, accept] })
  for (const words of ['Crew names survive the trip', 'Enough for today', 'Plan these', 'Harbor League</b> leads', 'can wait', 'Or instead', 'Claude Opus read 5 tasks in 4 projects at', 'Not read: Beacon.']) assert.ok(html.includes(words), words)
  assert.equal(html.includes('class="legs"'), false, 'the cards below already show these tasks')
  const alone = card(world, { entry: entry() })
  assert.ok(alone.includes('Waits for Crewlist · Read names that contain commas') && alone.includes('Two tasks wait for this'))
})

test('reasons are marked as the agent’s, and checked facts are not', (t) => {
  clock(t)
  const html = card(realm(), { entry: entry(), why: true, sendable: 2 })
  assert.ok(html.includes('<cite>Claude Opus</cite> It frees the most.'))
  assert.ok(html.includes('<p>Two tasks wait for this.</p>'))
  for (const words of ['Send together', 'Ask again', 'Not today?', 'so how much fits is a guess', 'What it couldn’t tell']) assert.ok(html.includes(words), words)
})

test('nothing the agent or a task says can become markup', (t) => {
  clock(t)
  const world = realm()
  const bad = '<img src=x onerror=alert(1)>'
  world.tasks.get(commas).title = bad
  const row = (id, part) => ({ id, title: bad, project: bad, part, why: bad })
  const now = entry({ unread: [bad + ': ' + bad], reason: '' }, {
    outcome: bad, why: bad, enough: bad, unsure: bad, tasks: [row(commas, 'first'), row('gone', 'alongside')],
    leagues: [{ name: bad, part: 'leads', why: bad, task: { id: 'gone', title: bad } }], instead: { ...row(oil), when: bad },
  })
  world.game.history = turn('2026-03-17', 1, [commas])
  for (const html of [card(world, { entry: now, why: true }), card(world, { local: standout(world.game, world.tasks, leagues) }), turnLine(world.game, world.tasks, now, 3), bearingSettings(world.game, { days: [now] }, DAY), card(world, { run: { state: 'failed', error: bad } })])
    assert.equal(html.includes('<img src=x'), false)
})

test('every state of the card offers a way on', (t) => {
  clock(t)
  const world = realm()
  const local = standout(world.game, world.tasks, leagues)
  assert.ok(card(world, { local }).includes('Nothing was sent anywhere'))
  assert.ok(card(world, { local }).includes('data-act="weigh"'))
  assert.equal(card(world, { local, canAsk: false }).includes('data-act="weigh"'), false)
  const busy = card(world, { local, run: { state: 'weighing' } })
  assert.ok(busy.includes('Weighing everything') && busy.includes('bearing-stop') && !busy.includes('data-act="weigh"'))
  assert.ok(card(world, { local, run: { state: 'failed', error: 'Claude Opus didn’t answer.' } }).includes('Try again'))
  assert.ok(card(world, { entry: entry({ fate: 'away' }) }).includes('bearing-back'))
  const quiet = entry({}, { decision: 'abstain', outcome: '', tasks: [], leagues: [], instead: null, why: 'Everything can wait.' })
  assert.ok(card(world, { entry: quiet }).includes('Nothing stands out today'))
  world.tasks.delete(commas)
  assert.ok(card(world, { entry: entry() }).includes('no longer open'))
  assert.ok(card(world, {}).includes('data-act="weigh"'))
  assert.equal(card(world, { canAsk: false }), '')
})

test('a task that comes after has a card, but can’t be added', (t) => {
  clock(t)
  const { game, tasks } = realm()
  const view = course(game, tasks, entry())
  const { body, foot } = dayPage({
    game, tasks, slots: [commas, quote, accept], crest: () => '', projectName: names, short: (x) => x.title, light: new Map(), bearing: '<section></section>', course: view,
  })
  for (const part of ['First', 'Alongside', 'After']) assert.ok(body.includes(`<b class="when">${part}</b>`), part)
  assert.ok(body.includes('Not ready yet') && !body.includes(`data-act="plan" data-id="${accept}"`))
  assert.ok(foot.includes('Fill the open slots'))
})

test('the turn panel offers the next task once the first is done', (t) => {
  clock(t)
  const { game, tasks } = realm()
  assert.ok(turnLine(game, tasks, entry(), 3).includes('0 of 3 done'))
  assert.equal(turnLine(game, tasks, entry(), 3).includes('Add the next one'), false)
  G.change(game, tasks.get(commas), { status: 'done' })
  tasks.get(commas).status = 'done'
  Object.assign(tasks.get(accept), { waiting: [], status: 'todo' })
  game.plan = [quote]
  const line = turnLine(game, tasks, entry(), 3)
  assert.ok(line.includes('1 of 3 done') && line.includes('Add Accept crew lists'))
  assert.equal(turnLine(game, tasks, null, 3), '')
})

test('the page shows the very list that is sent', (t) => {
  clock(t)
  const world = realm()
  const made = buildList({ ...world, day: DAY })
  const draft = { agent: 'opus', aim: '', out: new Set(), daily: false, open: new Set() }
  const html = askPanel({ made, draft, agents: null, groups: [{ id: 'kite', tasks: [] }], days: [], projectName: names })
  const shown = html.match(/<pre[^>]*>([\s\S]*)<\/pre>/)[1].replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
  assert.deepEqual(JSON.parse(shown), made.sent)
  assert.ok(html.includes('can’t open files') && html.includes('Have this ready each morning'))
  const astra = askPanel({ made, draft: { ...draft, agent: 'astra' }, agents: [{ id: 'astra', state: 'missing', setup: { installCommand: 'brew install --cask codex' } }], groups: [], days: [], projectName: names })
  assert.ok(astra.includes('can’t be kept from opening other files') && !astra.includes('Have this ready each morning'))
  assert.ok(astra.includes('brew install --cask codex') && astra.includes('disabled'))
})

test('the page names what is new, and sends it only if the box is ticked', () => {
  const made = buildList({ ...realm(), day: DAY })
  const page = (more) => askPanel({ made, draft: { agent: 'opus', aim: '', out: new Set(), daily: true, open: new Set(), left: true, offer: '', ...more }, agents: null, groups: [], days: [], projectName: names })
  const box = /<input type="checkbox" data-weigh="left"( checked)?>/
  assert.doesNotMatch(page(), box, 'a first visit has one list to agree to')
  assert.match(page(), /what’s left or its finish line, and how many merged pull requests mention it/)
  assert.equal(page({ offer: 'morning' }).match(box)[1], ' checked')
  assert.match(page({ offer: 'morning' }), /Use it from tomorrow/)
  assert.doesNotMatch(page({ offer: 'asked' }), /Use it from tomorrow/)
  const old = page({ offer: 'morning', left: false })
  assert.equal(old.match(box)[1], undefined)
  assert.doesNotMatch(old, /how many merged pull requests mention it\. Your leagues|Use it from tomorrow/)
})

test('the page keeps up with the server while an agent works', async (t) => {
  let state = { state: 'idle', day: '', days: [], automatic: true, error: '', seconds: 0 }
  const calls = []
  let changes = 0
  const store = createBearings({
    every: 5, changed: () => changes++,
    ask: async (action, body) => {
      calls.push(action)
      if (action === 'ask' && body.refuse) throw new Error('Not now.')
      if (action === 'ask') state = { ...state, state: 'weighing', day: body.day }
      return { ...state }
    },
  })
  t.after(() => (state = { ...state, state: 'idle' }))
  await store.pull()
  const first = changes
  await store.pull()
  assert.equal(changes, first, 'the same news is not news')
  await store.start({ day: DAY, agent: 'opus' })
  assert.equal(store.get().state, 'weighing')
  state = { ...state, state: 'idle', days: [entry()] }
  await new Promise((done) => setTimeout(done, 40))
  assert.equal(store.get().days.length, 1)
  await store.start({ day: DAY, agent: 'opus', refuse: true })
  assert.deepEqual([store.get().state, store.get().error, store.get().days.length], ['failed', 'Not now.', 1])
  await store.start({ day: DAY, agent: 'opus', refuse: true, automatic: true })
  assert.equal(store.get().error, '', 'an automatic run that was refused is not the player’s problem')
})
