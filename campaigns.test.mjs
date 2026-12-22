import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import * as C from './public/campaigns.mjs'
import { belongs, campaignPage, campaignsPage, pennants, ribbon, triumphPage } from './public/journey.mjs'

const DAY = 86400000
const local = (id, blockedBy = [], more = {}) => ({
  id: 'local:' + id,
  project: id.split('/')[0],
  source: 'local',
  title: id.split('/').at(-1),
  ref: 'task.md',
  status: 'todo',
  blockedBy: blockedBy.map((x) => 'local:' + x),
  requires: '',
  checklist: [],
  ...more,
})
const issue = (n, parent = '', more = {}) => ({
  id: 'gh:me/app#' + n,
  project: 'app',
  source: 'github',
  title: 'Issue ' + n,
  ref: '#' + n,
  url: 'https://github.com/me/app/issues/' + n,
  status: 'todo',
  parent: parent && 'gh:me/app#' + parent,
  blockedBy: [],
  requires: '',
  checklist: [],
  ...more,
})
function world(tasks, more = {}) {
  const projects = [...new Set(tasks.map((t) => t.project))].map((id) => ({ id, name: id.toUpperCase(), repo: id === 'app' ? 'me/app' : '' }))
  const inventory = { projects, tasks, efforts: [], synced: {}, errors: {}, truncated: [], ...more }
  const game = G.initial(inventory)
  const now = () => G.catalog(inventory, game).tasks
  return {
    game,
    inventory,
    now,
    task: (id) => now().get(id),
    find: () => C.campaigns(game, now(), inventory),
    march: () => C.march(game, now(), inventory),
    finish: (id) => G.complete(game, now().get(id)),
    conclude: (at) => C.conclude(game, now(), inventory, at),
  }
}
const chain = () => world([local('a/move/01'), local('a/move/02', ['a/move/01']), local('a/move/03', ['a/move/02'])])
const states = (c) => Object.fromEntries(c.stops.map((s) => [s.id.split('/').at(-1), s.state]))

test('a ticket folder is a campaign, but a shared project or a backlog is not', () => {
  const w = world(
    [
      local('a/new-reader/01'), local('a/new-reader/02'), local('a/new-reader/03'),
      local('a/issues/01'), local('a/issues/02'), local('a/issues/03'),
      local('b/pair/01'), local('b/pair/02'),
      ...[1, 2, 3, 4].map((n) => ({ ...local('c/x/' + n), id: 'task:' + n, source: 'manual' })),
    ],
    { efforts: [{ id: 'local:a/new-reader', project: 'a', title: 'Spec: a calmer reader', goal: 'Read in peace.', finished: [] }] },
  )
  const list = w.find()
  assert.deepEqual(list.map((c) => c.id), ['local:a/new-reader'])
  assert.equal(list[0].title, 'A calmer reader')
  assert.equal(list[0].goal, 'Read in peace.')
  w.inventory.efforts = []
  assert.equal(w.find()[0].title, 'New reader')
})

test('finished tickets count towards an effort, and abandoned ones do not', () => {
  const finished = [
    { id: 'local:a/move/01', title: '01: Pack' },
    { id: 'local:a/move/02', title: '02: Lift' },
    { id: 'local:a/move/09', title: 'Never mind', dropped: true },
  ]
  const w = world([local('a/move/03')], { efforts: [{ id: 'local:a/move', project: 'a', title: 'Move', goal: '', finished }] })
  const [c] = w.find()
  assert.deepEqual([c.done, c.total, c.route.length], [2, 3, 1])
  assert.equal(c.stops[0].title, 'Pack')
})

test('the same folder in two projects is one effort only when a ticket crosses over', () => {
  const both = (dep) => world([
    local('a/launch/01'), local('a/launch/02'), local('a/launch/03'),
    local('b/launch/01', dep), local('b/launch/02'), local('b/launch/03'),
  ]).find()
  assert.equal(both([]).length, 2)
  const [joined, ...rest] = both(['a/launch/01'])
  assert.equal(rest.length, 0)
  assert.deepEqual(joined.cities, [{ id: 'a', n: 3 }, { id: 'b', n: 3 }])
})

test('a parent issue leads its children, small parents roll up, and nothing is counted twice', () => {
  const w = world([
    issue(1, '', { title: 'Roadmap: ship the app' }),
    issue(2, 1), issue(3, 1), issue(4, 1), issue(5, 4), issue(6, 4),
    issue(8), issue(9, 8),
    // An import from before parents were read still says so in its first words.
    issue(7, '', { parent: undefined, notes: 'Part of #1. Do the thing.' }),
  ])
  const list = w.find()
  assert.deepEqual(list.map((c) => c.title), ['Ship the app'])
  const [c] = list
  assert.equal(c.total, 7)
  assert.equal(c.last, 'gh:me/app#1')
  const four = c.stops.find((s) => s.id.endsWith('#4'))
  assert.deepEqual([four.state, four.inside.length], ['waits', 2])
  assert.equal(c.stops.find((s) => s.id.endsWith('#1')).state, 'waits')
  const ids = list.flatMap((c) => c.stops.map((s) => s.id))
  assert.equal(new Set(ids).size, ids.length)
})

test('loose tasks become a campaign when they lead to one last task', () => {
  const manual = (id, dependency = '') => ({ ...local('a/x/' + id), id: 'task:' + id, source: 'manual', dependency: dependency && 'task:' + dependency })
  const w = world([manual('one'), manual('two', 'one'), manual('three', 'two'), manual('apart'), manual('also', 'apart')])
  const list = w.find()
  assert.deepEqual(list.map((c) => [c.id, c.total]), [['road:task:three', 3]])
})

test('the order puts first what opens the most', () => {
  const w = world([
    local('a/move/01', [], { requires: 'A key from the landlord' }),
    local('a/move/02'), local('a/move/03'),
    local('a/move/04', ['a/move/03']), local('a/move/05', ['a/move/04']), local('a/move/06', ['a/move/02']),
  ])
  const [c] = w.find()
  assert.deepEqual(states(c), { '01': 'needs', '02': 'ready', '03': 'ready', '04': 'waits', '05': 'waits', '06': 'waits' })
  assert.equal(c.next.id, 'local:a/move/03')
  assert.deepEqual([c.next.reach, c.next.opens], [2, 1])
  assert.deepEqual(c.route.map((s) => s.leg), [0, 0, 0, 1, 2, 1])
  assert.equal(c.route[0].loose, true)
  w.game.envoys = { 'local:a/move/03': { thread: 't' } }
  assert.equal(w.find()[0].next.id, 'local:a/move/02')
})

test('a loop of prerequisites still draws a road', () => {
  const w = world([local('a/move/01', ['a/move/02']), local('a/move/02', ['a/move/01']), local('a/move/03')])
  const [c] = w.find()
  assert.equal(c.next.id, 'local:a/move/03')
  assert.ok(c.route.every((s) => Number.isFinite(s.leg)))
})

test('following fixes the end, and new tickets wait to be invited', () => {
  const w = chain()
  C.follow(w.game, w.find()[0], 5)
  w.inventory.tasks.push(local('a/move/04'))
  assert.equal(w.march().total, 3)
  const fresh = C.recruits(w.game, w.now(), w.inventory)
  assert.deepEqual(fresh.map((s) => s.id), ['local:a/move/04'])
  C.enlist(w.game, fresh)
  assert.equal(w.march().total, 4)
  assert.deepEqual(C.recruits(w.game, w.now(), w.inventory), [])
})

test('a vanished ticket counts as finished only on evidence', () => {
  const w = world([issue(1), issue(2, 1), issue(3, 1), issue(4, 1)])
  const since = Date.parse('2026-12-01')
  C.follow(w.game, w.find()[0], since)
  w.inventory.tasks = w.inventory.tasks.filter((t) => !t.id.endsWith('#2') && !t.id.endsWith('#3'))
  const state = (n) => w.march().stops.find((s) => s.id.endsWith('#' + n)).state
  assert.equal(state(2), 'lost')
  w.inventory.efforts = [{ id: 'gh:me/app#1', project: 'app', finished: [
    { id: 'gh:me/app#2', title: 'Issue 2', at: '2026-12-05T10:00:00Z' },
    { id: 'gh:me/app#3', title: 'Issue 3', at: '2026-12-05T10:00:00Z', dropped: true },
  ] }]
  assert.deepEqual([state(2), state(3)], ['done', 'left'])
  // A complete reading of the open issues says the same. A partial one says nothing.
  w.inventory.efforts = []
  w.inventory.synced = { app: '2026-12-06T10:00:00Z' }
  w.inventory.truncated = ['app']
  assert.equal(state(2), 'lost')
  w.inventory.truncated = []
  assert.equal(state(2), 'done')
  w.inventory.synced = { app: '2026-11-06T10:00:00Z' }
  assert.equal(state(2), 'lost')
})

test('a ticket missing with its checkout is lost, and one removed from its folder is left', () => {
  const w = chain()
  C.follow(w.game, w.find()[0])
  w.inventory.tasks = w.inventory.tasks.slice(0, 2)
  assert.equal(states(w.march())['03'], 'lost')
  w.inventory.efforts = [{ id: 'local:a/move', project: 'a', finished: [] }]
  assert.equal(states(w.march())['03'], 'left')
  assert.equal(w.march().total, 2)
})

test('the last task ends a campaign once, pays nothing extra, and Undo takes it all back', () => {
  const w = chain()
  C.follow(w.game, w.find()[0])
  w.finish('local:a/move/01')
  assert.equal(w.conclude(), null)
  w.finish('local:a/move/02')
  w.conclude()
  const prior = structuredClone(w.game)
  w.finish('local:a/move/03')
  const { gold } = w.game
  const story = w.conclude()
  assert.equal(w.game.gold, gold)
  assert.equal(w.game.campaign, undefined)
  assert.deepEqual([story.count, story.before, story.left, story.last.title], [3, 0, 0, '03'])
  assert.equal(w.conclude(), null)
  assert.equal(w.game.history.filter((e) => e.kind === 'campaign').length, 1)
  assert.equal(C.unsung(w.game), w.game.pennants[0])
  story.sung = true
  assert.equal(C.unsung(w.game), undefined)

  Object.keys(w.game).forEach((k) => delete w.game[k])
  Object.assign(w.game, prior)
  assert.equal(w.conclude(), null)
  assert.equal(w.march().open, 1)
  assert.equal(w.game.pennants, undefined)
})

test('closing the parent issue ends the effort, and leaving a step behind can too', () => {
  const w = world([issue(1), issue(2, 1), issue(3, 1), issue(4, 1)])
  C.follow(w.game, w.find()[0])
  assert.equal(w.march().over, false)
  G.change(w.game, w.task('gh:me/app#1'), { status: 'done', finished: 9 })
  assert.equal(w.march().over, true)
  assert.deepEqual([w.conclude().count, w.game.pennants[0].left], [1, 3])

  const u = world([issue(1), issue(2, 1), issue(3, 1), issue(4, 1)])
  C.follow(u.game, u.find()[0])
  for (const n of [3, 2, 4, 1]) G.change(u.game, u.task('gh:me/app#' + n), { status: 'done', finished: 10 - n })
  assert.equal(u.conclude().last.title, 'Issue 2', 'the last work, not the closing of its parent')

  const v = chain()
  C.follow(v.game, v.find()[0])
  for (const n of ['01', '02', '03']) C.leave(v.game, 'local:a/move/' + n)
  assert.equal(C.leave(v.game, 'local:a/move/nope'), false)
  assert.equal(v.march().over, true)
  assert.equal(v.conclude(), null, 'an effort with nothing finished has no ending to celebrate')
  assert.equal('campaign' in v.game || 'pennants' in v.game, false)
})

test('the story keeps to what the save can prove', () => {
  const name = (id) => id.toUpperCase()
  const day = (n) => Date.parse('2026-12-0' + n + 'T12:00:00')
  const p = { cities: ['a', 'b'], count: 5, before: 2, left: 1, pulls: 3, since: day(2), first: day(1), last: { title: 'Ship it', at: day(4) } }
  const [start, middle, end] = C.saga(p, name)
  assert.equal(start, 'You took it up on December 2, when 2 tasks were already finished.')
  assert.equal(middle, 'In all, 5 tasks were finished across A and B over 4 days. 3 pull requests carried the work. 1 step was left behind along the way.')
  assert.equal(end, 'The last piece was “Ship it”, on December 4.')
  const undated = C.saga({ ...p, first: undefined, left: 0, pulls: 0, before: 0, cities: ['a'], began: day(1), issue: '#7' }, name)
  assert.equal(undated[0], 'It began on December 1 with issue #7. You took it up on December 2, before any of it was finished.')
  assert.equal(undated[1], 'In all, 5 tasks were finished in A.')

  // Local tickets finished before the game was watching have no date to boast about.
  const w = world([local('a/move/03')], { efforts: [{ id: 'local:a/move', project: 'a', title: 'Move', finished: [{ id: 'local:a/move/01', title: 'x' }, { id: 'local:a/move/02', title: 'y' }] }] })
  C.follow(w.game, w.find()[0])
  w.finish('local:a/move/03')
  assert.equal(w.conclude().first, undefined)
})

test('the nudge breaks ties but never outranks work that is due, urgent or under way', () => {
  const w = world([local('a/move/01'), local('a/move/02', ['a/move/01']), local('a/move/03', ['a/move/02']), local('b/odd/01'), local('b/odd/02')])
  const plain = w.task('local:a/move/01')
  C.follow(w.game, w.find()[0])
  w.game.plan = []
  const lead = w.task('local:a/move/01')
  assert.equal(lead.lead, true)
  assert.equal(G.urgency(plain, w.game) - G.urgency(lead, w.game), 18)
  assert.equal(G.reason(lead, w.game), 'Next on your campaign')
  assert.equal(G.suggest(w.game, w.now(), 1)[0].id, lead.id)
  assert.equal(G.reason({ ...lead, unlocks: [], due: G.today() }, w.game), 'Due today')
  for (const rush of [{ due: G.today() }, { priority: 'high' }, { status: 'doing' }]) {
    w.game.changes = { 'local:b/odd/01': rush }
    assert.equal(G.suggest(w.game, w.now(), 1)[0].id, 'local:b/odd/01')
  }
  G.remember(w.game, w.task('local:a/move/01'))
  assert.equal('lead' in w.game.copies['local:a/move/01'], false)
})

test('old and damaged saves load with everything sound still in place', () => {
  const w = chain()
  C.follow(w.game, w.find()[0], 7)
  w.finish('local:a/move/01')
  const load = (extra) => G.migrate({ ...structuredClone(w.game), ...extra }, w.inventory)
  assert.deepEqual(load({}).campaign, w.game.campaign)
  const bare = load({ campaign: undefined, pennants: undefined })
  assert.equal('campaign' in bare, false)
  assert.equal(bare.gold, w.game.gold)
  for (const campaign of [7, 'x', [], {}, { id: 'a' }, { ...w.game.campaign, stops: null }, { ...w.game.campaign, stops: [null, 4, { id: 3 }] }])
    assert.equal('campaign' in load({ campaign }), false)
  const mended = load({ campaign: { ...w.game.campaign, goal: {}, since: 'x', stops: [...w.game.campaign.stops, null, { id: 'z', title: 'Z', project: 'a', after: 'nope' }] } })
  assert.equal(mended.campaign.stops.length, 4)
  assert.ok(C.march(mended, G.catalog(w.inventory, mended).tasks, w.inventory).total)
  const good = { id: 'p', title: 'P', project: 'a', cities: ['a'], count: 3, last: { title: 'x', at: 5 } }
  assert.deepEqual(load({ pennants: [good, null, { id: 'q' }, { ...good, last: null }] }).pennants, [good])
  assert.equal('pennants' in load({ pennants: 'x' }), false)
})

test('every page escapes what it is given and copes with an ended campaign', () => {
  const bad = '<img src=x onerror=alert(1)>"'
  const w = world([local('a/move/01', [], { title: bad }), local('a/move/02', ['a/move/01'], { title: bad }), local('a/move/03', [], { title: bad, requires: bad })], {
    efforts: [{ id: 'local:a/move', project: 'a', title: bad, goal: bad, finished: [] }],
  })
  const ctx = () => ({ game: w.game, tasks: w.now(), projectName: () => bad, crest: () => '', dispatchButton: () => '', tint: () => '#123456', placed: () => true, land: () => 'kingdom' })
  const safe = (html) => assert.doesNotMatch(html[1], /<img src=x|>"/)
  safe(campaignPage(w.find()[0], [], ctx()))
  C.follow(w.game, w.find()[0])
  safe(campaignPage(w.march(), w.march().stops, ctx()))
  safe(campaignsPage(w.find(), w.march(), '', ctx()))
  safe(['', ribbon(w.march(), ctx())])
  safe(['', belongs(w.task('local:a/move/01'), [null, w.march()])])
  assert.equal(ribbon(null, ctx()), '')
  w.game.changes = Object.fromEntries(['01', '02', '03'].map((n) => ['local:a/move/' + n, { status: 'done', finished: DAY }]))
  // Work that finished on GitHub is over before the save has caught up.
  assert.equal(w.march().over, true)
  safe(campaignPage(w.march(), [], ctx()))
  safe(campaignsPage([], w.march(), '', ctx()))
  assert.match(ribbon(w.march(), ctx()), /The end is reached/)
  const story = w.conclude()
  assert.equal(pennants(w.game, 'a', '#123456'), '', 'the pennant waits for its story')
  story.sung = true
  safe(['', pennants(w.game, 'a', '#123456')])
  safe(triumphPage(story, true, ctx()))
})
