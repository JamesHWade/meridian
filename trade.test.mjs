import test from 'node:test'
import assert from 'node:assert/strict'
import { tradeRoutes } from './public/trade.mjs'

const projects = (...ids) => new Map(ids.map((id) => [id, { id, name: id }]))
const task = (id, project, extra = {}) => ({
  id,
  project,
  status: 'todo',
  blockedBy: [],
  ...extra,
})
const completion = (project, task, time) => ({ kind: 'complete', project, task, time })
const history = (project, start, n) =>
  Array.from({ length: n }, (_, i) => completion(project, `${project}-${start + i}`, start + i))

test('dependency routes use real links, prefer unresolved work, and skip archived or unknown tasks', () => {
  const ps = projects('alpha', 'beta', 'gamma')
  const tasks = new Map([
    ['open', task('open', 'alpha')],
    ['supplied', task('supplied', 'alpha', { status: 'done' })],
    ['waiting-open', task('waiting-open', 'beta', { blockedBy: ['open', 'supplied'] })],
    ['waiting-archived', task('waiting-archived', 'beta', { blockedBy: ['open'], archived: true })],
    ['archived-source', task('archived-source', 'alpha', { archived: true })],
    [
      'waiting-archived-source',
      task('waiting-archived-source', 'beta', { blockedBy: ['archived-source'] }),
    ],
    ['waiting-missing', task('waiting-missing', 'beta', { blockedBy: ['missing'] })],
    ['same-project', task('same-project', 'alpha', { blockedBy: ['open'] })],
  ])
  const game = { pins: [['alpha', 'beta', 'gamma']], history: history('alpha', 0, 9) }
  const before = structuredClone(game)

  const routes = tradeRoutes(game, tasks, ps, 'alpha')

  assert.deepEqual(routes, [
    {
      partner: 'beta',
      from: 'alpha',
      to: 'beta',
      kind: 'dependency',
      task: 'open',
      target: 'waiting-open',
    },
  ])
  assert.deepEqual(game, before)
})

test('activity routes are based on unique completions, preserve actual events, and point incoming', () => {
  const ps = projects('alpha', 'beta', 'young')
  const betaOld = completion('beta', 'beta-new', 100)
  const betaRecent = completion('beta', 'beta-new', 500)
  const game = {
    pins: [['alpha', 'beta', 'young']],
    history: [
      ...history('alpha', 0, 9),
      ...history('beta', 0, 9),
      betaOld,
      betaRecent,
      ...history('young', 0, 2),
    ],
  }
  const routes = tradeRoutes(game, new Map(), ps, 'young')
  assert.deepEqual(
    routes.map(({ partner, from, to, kind, event }) => ({ partner, from, to, kind, event })),
    [
      { partner: 'beta', from: 'beta', to: 'young', kind: 'activity', event: betaOld },
      { partner: 'alpha', from: 'alpha', to: 'young', kind: 'activity', event: game.history[8] },
    ],
  )

  const matureRoutes = tradeRoutes(game, new Map(), ps, 'alpha')
  assert.equal(matureRoutes.find((route) => route.partner === 'beta').from, 'beta')
  assert.equal(matureRoutes.find((route) => route.partner === 'young').from, 'alpha')
})

test('no city at the trade threshold means no routes, even when a link exists', () => {
  const ps = projects('alpha', 'beta')
  const tasks = new Map([
    ['a', task('a', 'alpha')],
    ['b', task('b', 'beta', { blockedBy: ['a'] })],
  ])
  const game = {
    pins: [['alpha', 'beta']],
    history: [...history('alpha', 0, 8), ...history('beta', 0, 8)],
  }
  assert.deepEqual(tradeRoutes(game, tasks, ps, 'alpha'), [])
})

test('a lone mature city can use one explicit coastal route to a real neighbor', () => {
  const ps = projects('alpha', 'beta', 'gamma')
  const game = { pins: [['alpha', 'beta', 'gamma']], history: history('alpha', 0, 9) }
  assert.deepEqual(tradeRoutes(game, new Map(), ps, 'alpha'), [
    { partner: 'beta', from: 'alpha', to: 'beta', kind: 'coast' },
  ])
  assert.deepEqual(tradeRoutes({ pins: game.pins, history: [] }, new Map(), ps, 'alpha'), [])
})

test('supply line routes prioritize real upstream package cargo and versions', () => {
  const ps = projects('core', 'app')
  const game = { pins: [['core', 'app']], history: history('app', 0, 9) }
  const supplyLines = [
    {
      from: 'core',
      to: 'app',
      kind: 'dependency',
      package: 'coreR',
      declaredVersion: '1.0.0',
      upstreamVersion: '1.4.0',
      source: 'manifest',
    },
  ]
  const routes = tradeRoutes(game, new Map(), ps, 'app', supplyLines)
  assert.deepEqual(routes, [
    { partner: 'core', from: 'core', to: 'app', kind: 'supply', package: 'coreR', version: '1.4.0' },
  ])
})
