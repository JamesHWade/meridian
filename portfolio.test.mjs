import assert from 'node:assert/strict'
import test from 'node:test'
import * as G from './public/game.mjs'
import { portfolio, matchesWork, portfolioPanel, projectLabels } from './public/portfolio.mjs'

const now = Date.parse('2026-12-27T16:00Z')
const day = 86400000
function realm(items, more = {}) {
  const inventory = {
    projects: [
      { id: 'a', name: 'Tidepool', repo: 'crew/tidepool' },
      { id: 'b', name: 'Harbor' },
      { id: 'c', name: 'Beacon', repo: 'crew/beacon' },
    ],
    tasks: items.map(([id, fields]) => ({
      id, project: id[0], title: id, status: 'todo', source: 'local', ...fields,
    })),
    synced: { a: new Date(now).toISOString() }, truncated: [], errors: {}, ...more,
  }
  const game = G.initial(inventory)
  return { game, inventory, ...G.catalog(inventory, game), now }
}

test('the portfolio counts each open project task once and only offers turn candidates', () => {
  const world = realm([
    ['a1', { source: 'github' }], ['a2', { blockedBy: ['b1'] }], ['a3', { source: 'manual' }],
    ['b1'], ['b2', { openPulls: [{ number: 7 }] }], ['c1'],
    ['a4', { status: 'done' }], ['a5', { archived: true }], ['a6', { source: 'errand' }],
    ['a7', { source: 'notes' }], ['c2', { missing: true }],
  ])
  world.game.plan = ['a3', 'c1']
  world.game.pins = [['a','b']]
  const before = structuredClone(world)
  const data = portfolio(world)
  assert.deepEqual(data.rows.map((r) => [r.name, r.items.length, r.counts.available || 0]), [
    ['Harbor', 2, 1], ['Tidepool', 3, 1], ['Beacon', 1, 0],
  ])
  assert.deepEqual([...data.items.keys()].sort(), ['a1','a2','a3','b1','b2','c1'])
  assert.equal(data.items.get('a2').reason, 'Waiting on Harbor')
  assert.equal(data.items.get('b2').kind, 'covered')
  for (const row of data.rows) {
    for (const [kind, n] of Object.entries(row.counts)) {
      const hits = [...world.tasks.values()].filter((t) => t.project === row.id && matchesWork(data, kind, t))
      assert.equal(hits.length, n)
    }
  }
  const html = portfolioPanel(data)
  assert.match(html, /6 open/)
  assert.match(html, /2 ready to add/)
  assert.match(html, /1 source unread/)
  assert.match(html, /Off the map/)
  assert.deepEqual(world, before)
})

test('readiness follows the planner even for held, assigned and in-progress work', () => {
  const world = realm([
    ['a1', { role: 'needs-triage' }], ['b2', { status: 'doing' }], ['a3', { awaiting: 'patch' }],
    ['b3'], ['a4', { hasOpenChildren: true }], ['a5', { stale: true }], ['b4', { status: 'blocked' }],
  ])
  world.game.envoys = { b3: {} }
  const { items } = portfolio(world)
  for (const [id, { kind, task, reason }] of items) {
    assert.equal(kind === 'available', G.candidate(world.game, task), id)
    assert.ok(reason)
  }
  assert.equal(items.get('b3').kind, 'underway')
  assert.equal(items.get('a3').kind, 'covered')
  assert.match(items.get('b2').reason, /progress/)
})

test('a quiet realm distinguishes unread, failed, partial and older sources on return', () => {
  const world = realm([], { truncated: ['a'], errors: { a: '<offline>' } })
  const { rows, items } = portfolio(world)
  assert.equal(rows.length, 3)
  assert.equal(items.size, 0)
  const html = portfolioPanel(portfolio({ ...world, now: now + 3 * day }))
  for (const fact of ['100','Refresh failed','Over an hour old','&lt;offline&gt;', '1 source unread'])
    assert.ok(html.includes(fact), fact)
  assert.doesNotMatch(html, /<offline>/)
})

test('two projects with one display name keep their own work and source', () => {
  const world = realm([['a1'],['b1']], { projects: [
    { id: 'a', name: 'Port', repo: 'a/port', host: { name: 'GitHub', reads: true } },
    { id: 'b', name: 'Port', host: { name: 'Azure DevOps', reads: false } },
  ] })
  const labels = projectLabels(world.projects)
  assert.notEqual(labels.get('a'), labels.get('b'))
  const data = portfolio(world)
  assert.equal(data.rows.length, 2)
  assert.equal(data.unread, 1)
  assert.match(portfolioPanel(data), /Azure DevOps/)
})

test('a failed issue refresh holds only those issues, including on an older save', () => {
  const world = realm([['a1', { source: 'github' }], ['a2']], { errors: { a: 'offline' } })
  delete world.game.envoys
  const data = portfolio(world)
  assert.equal(data.available, 1)
  assert.equal(data.items.get('a1').reason, 'Refresh failed')
  assert.equal(data.items.get('a2').kind, 'available')
})
