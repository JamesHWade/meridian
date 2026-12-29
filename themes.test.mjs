import assert from 'node:assert/strict'
import test from 'node:test'
import * as G from './public/game.mjs'
import { portfolio } from './public/portfolio.mjs'
import { startComparison, preview, askOnce, addFromTheme, sendable, themeItems, themePanel } from './public/themes.mjs'

function realm() {
  const inventory = {
    projects: ['a', 'b', 'c'].map((id) => ({ id, name: 'Port ' + id })),
    tasks: [
      { id: 'export', project: 'a', title: 'Export crew', notes: 'omit', ref: 'file', memo: 'memo' },
      { id: 'roundtrip', project: 'a', title: 'Test trip', blockedBy: ['import', 'hold'] },
      { id: 'other', project: 'a', title: 'Do a private thing' },
      { id: 'import', project: 'b', title: 'Import crew', due: '2027-01-02' },
      { id: 'hold', project: 'c', title: 'Unselected blocker' },
    ].map((t) => ({ ...t, source: 'local', status: 'todo' })),
    errors: {}, synced: {}, truncated: [],
  }
  const game = G.initial(inventory)
  const read = () => portfolio({ inventory, game, ...G.catalog(inventory, game) })
  const c = startComparison(read())
  c.opus = true
  c.selected = new Set(['export', 'import', 'roundtrip'])
  return { game, inventory, read, c }
}

const theme = {
  outcome: 'Keep crew names intact',
  why: 'Both ends of the journey handle names.',
  refs: ['P1.1', 'P1.2', 'P2.1'],
}

test('the exact preview is the only task data sent, once and on request', async (t) => {
  const { read, c, game } = realm()
  const before = structuredClone(game)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, JSON.parse(options.body)])
    return Response.json({ themes: [theme] })
  })
  const empty = startComparison(read())
  empty.opus = true
  assert.match(themePanel(empty, read()), /may cost money/)
  await askOnce(empty, read())
  assert.deepEqual(calls, [])
  const { tasks } = preview(c.work, c.selected)
  assert.deepEqual(tasks, [
    { ref: 'P1.1', title: 'Export crew', state: 'available', due: '', waiting: [] },
    { ref: 'P1.2', title: 'Test trip', state: 'waiting', due: '', waiting: ['P2.1'] },
    { ref: 'P2.1', title: 'Import crew', state: 'available', due: '2027-01-02', waiting: [] },
  ])
  await Promise.all([askOnce(c, read()), askOnce(c, read())])
  assert.deepEqual(calls, [['/api/themes', { agent: 'opus', tasks }]])
  const html = themePanel(c, read(), false)
  assert.match(html, /Recorded prerequisite · Port b · Import crew/)
  assert.doesNotMatch(html, /Unselected blocker|private thing/)
  assert.deepEqual(game, before)
})

test('titles stay data and any change to what would be sent requires a fresh choice', async (t) => {
  const { read, c, inventory } = realm()
  t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected request'))
  inventory.tasks[0].title = 'Update https://example.org and folder/file with `inline code`'
  assert.equal(preview(read(), c.selected).tasks[0].title, 'Update [omitted] and [omitted] with [omitted]')
  await askOnce(c, read())
  assert.match(c.error, /changed/)
  assert.equal(c.selected.size, 0)
})

test('a failed call leaves a usable selection and does not retry on render', async (t) => {
  const { read, c } = realm()
  const request = t.mock.method(globalThis, 'fetch', async () => { throw Error('offline') })
  await askOnce(c, read())
  const html = themePanel(c, read(), false)
  assert.match(html, /Couldn’t compare/)
  assert.match(html, /Ask once/)
  assert.equal(c.selected.size, 3)
  assert.equal(request.mock.callCount(), 1)
})

function compared() {
  const world = realm()
  const { c } = world
  c.sources = preview(c.work, c.selected).sources
  c.themes = [theme]
  return world
}

test('an explicit choice fills only a free slot and keeps the day intact', () => {
  const { game, c, read } = compared()
  game.plan = ['hold', 'other']
  const before = structuredClone(game)
  assert.equal(addFromTheme(game, c, read(), 'roundtrip'), false)
  assert.equal(addFromTheme(game, c, read(), 'other'), false)
  assert.deepEqual(game, before)
  assert.equal(addFromTheme(game, c, read(), 'import'), true)
  assert.deepEqual(game.plan, ['hold', 'other', 'import'])
  for (const key of ['decree', 'gold', 'history', 'envoys']) assert.deepEqual(game[key], before[key])
  const full = structuredClone(game)
  assert.match(themePanel(c, read(), true), /Plan full/)
  assert.equal(addFromTheme(game, c, read(), 'export'), false)
  assert.deepEqual(game, full)
})

test('a theme offers to send together only what is ready in two projects', () => {
  const { game, c, read } = compared()
  const items = () => themeItems(c, read(), 0)
  const ids = (can = () => true, joined) => sendable(items(), can, joined).map((i) => i.task.id)
  // The round trip waits for the import, so it stays behind.
  assert.deepEqual(ids(), ['export', 'import'])
  const gather = (list) => ({ ready: sendable(list, () => true), group: null })
  const html = themePanel(c, read(), false, gather)
  assert.match(html, /data-act="theme-send"[^>]*>Send together · 2</)
  assert.match(html, /Add to turn/, 'planning one is still its own choice')
  assert.doesNotMatch(themePanel(c, read(), false), /Send together/)
  // Planned work can go. Work that is out can't, and one task is no group.
  G.plan(game, read().items.get('export').task)
  assert.deepEqual(ids(), ['export', 'import'])
  assert.deepEqual(ids((t) => t.id !== 'import'), [])
  assert.deepEqual(ids((t) => t.id !== 'export', { id: 'crew' }), ['import'], 'one can follow a group')
  c.themes = [{ ...theme, refs: ['P1.1', 'P1.2'] }]
  assert.deepEqual(items(), [])
})

test('a PR, closure, renamed task or lost source invalidates an old choice', () => {
  for (const change of [{ openPulls: [{ number: 3 }] }, { status: 'done' }, { title: 'Changed' }, { missing: true }]) {
    const { game, c, read, inventory } = compared()
    Object.assign(inventory.tasks[0], change)
    const html = themePanel(c, read(), false)
    if (change.openPulls) assert.match(html, /PR open/)
    else assert.doesNotMatch(html, /Keep crew names intact/)
    assert.equal(addFromTheme(game, c, read(), 'export'), false)
    assert.deepEqual(game.plan, [])
  }
})

test('unknown citations and dismissed suggestions cannot add work', () => {
  const { c, read, game } = compared()
  c.themes = [{ ...theme, refs: [...theme.refs, 'P9.1'] }]
  assert.doesNotMatch(themePanel(c, read(), false), /Add to turn/)
  c.themes = [{ ...theme, outcome: '<img>', why: '<script>' }]
  assert.doesNotMatch(themePanel(c, read(), false), /<img>|<script>/)
  c.themes = []
  assert.equal(addFromTheme(game, c, read(), 'import'), false)
})
