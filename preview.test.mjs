import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { applyActivity } from './public/arrivals.mjs'
import { choices, comparison, forecast, planThird } from './public/preview.mjs'

const task = (id, project, more = {}) => ({
  id, project, source: 'local', title: id, status: 'todo', blockedBy: [], ...more,
})

function setup(...extra) {
  const projects = ['port', 'mill', 'cove', 'garden', 'hills', 'quay', 'library'].map((id) => ({ id, name: id }))
  const inventory = { projects, tasks: [task('one', 'port'), task('two', 'mill'), ...extra], errors: {} }
  const game = G.initial(inventory)
  game.plan = ['one', 'two']
  game.timer = { id: 'one', until: 10000 }
  const survey = { cities: Object.fromEntries(projects.map(({ id }) => [id, { last: 123 }])) }
  const light = new Map(projects.map(({ id }) => [id, { stage: 'lit' }]))
  const projectName = (id) => id
  const world = () => ({ game, inventory, survey, light, projectName, ...G.catalog(inventory, game) })
  return { world, game, inventory, survey, light }
}

test('only the last blocker counts, including work across regions and off the map', () => {
  const { world, game, inventory } = setup(
    task('build', 'mill', { title: '<Build> the mill' }),
    task('flour', 'port', { blockedBy: ['build'] }),
    task('bread', 'port', { dependency: 'build' }),
    task('guide', 'library', { blockedBy: ['build'] }),
    task('map', 'island', { blockedBy: ['build'] }),
    task('wait', 'garden', { blockedBy: ['one', 'build'] }),
    task('key', 'garden', { blockedBy: ['build'], requires: 'Access' }),
    task('held', 'garden', { blockedBy: ['build'] }),
    task('covered', 'garden', { blockedBy: ['build'], openPulls: [{ repo: 'me/p', number: 1 }] }),
    task('third', 'garden'),
  )
  game.changes.held = { status: 'blocked' }
  const w = world()
  const before = structuredClone({ game, inventory, tasks: w.tasks })
  const { opened } = forecast(w, w.tasks.get('build'))
  assert.deepEqual([...opened.keys()], ['port', 'library', 'island'])
  assert.deepEqual(opened.get('port').map((t) => t.id), ['flour', 'bread'])
  const [, html] = comparison(w)
  assert.match(html, /Opens 4 tasks/)
  assert.match(html, /&lt;Build&gt;/)
  assert.doesNotMatch(html, /<Build>/)
  assert.match(html, /Off the map/)
  assert.match(html, new RegExp(G.maps[1].name))
  assert.equal(html.match(/<line x1=/g).length, 1)
  assert.deepEqual({ game, inventory, tasks: w.tasks }, before)
})

test('lantern forecasts respect repeat receipts, survey errors, resting cities and real errands', () => {
  const { game, world, light, survey } = setup(task('third', 'cove'))
  const lamp = () => forecast(world(), world().tasks.get('third')).lamp
  assert.equal(lamp(), 'Stays lit')
  light.set('cove', { stage: 'resting' })
  assert.equal(lamp(), 'Stays at rest')
  light.set('cove', { stage: 'fading' })
  assert.equal(lamp(), 'Fading → lit')
  survey.cities.cove.error = 'unavailable'
  assert.equal(lamp(), 'Lantern unknown')
  delete survey.cities.cove.error
  light.set('cove', { stage: 'misted' })
  assert.match(lamp(), /Mist clears/)
  game.history.push({ kind: 'complete', task: 'other', links: ['third'], project: 'cove' })
  assert.equal(lamp(), 'No new visit')
  game.errands = { pull: { kind: 'behind', project: 'cove', n: 8, left: 8, at: Date.now() } }
  const w = world()
  assert.equal(forecast(w, w.tasks.get('pull')).lamp, 'No new visit')
  assert.match(comparison(w)[1], /After verification/)
  assert.equal(game.errands.pull.done, undefined)
})

test('suggestions come first, other choices remain selectable, and only one explicit add can succeed', () => {
  const { game, world } = setup(task('low', 'port', { priority: 'low' }), task('high', 'mill', { priority: 'high' }), task('third', 'cove'))
  const w = world()
  const pool = choices(w)
  assert.deepEqual(pool.slice(0, 2), G.suggest(game, w.tasks, 2))
  assert.equal(pool.length, 3)
  assert.equal(comparison(w)[1].match(/data-choice=/g).length, 2)
  assert.equal(game.plan.length, 2)
  assert.ok(planThird(w, 'low'))
  assert.deepEqual(game.plan, ['one', 'two', 'low'])
  assert.equal(planThird(w, 'high'), false)
  assert.deepEqual(choices(w), [])
  assert.equal(game.gold, 25)
  assert.deepEqual(game.timer, { id: 'one', until: 10000 })
  assert.deepEqual(game.history, [])
  assert.equal(game.envoys, undefined)
})

test('the initial pair respects upkeep already in the turn, without hiding extra errands', () => {
  const { game, world } = setup(task('other', 'cove'))
  game.errands = {
    first: { kind: 'behind', project: 'port', n: 1, left: 1, at: Date.now() },
    second: { kind: 'behind', project: 'mill', n: 2, left: 2, at: Date.now() },
  }
  game.plan = ['one', 'first']
  const w = world()
  const pool = choices(w)
  assert.deepEqual(pool.map((t) => t.id), ['other', 'two', 'second'])
  assert.deepEqual(pool.slice(0, 2), G.suggest(game, w.tasks, 2))
})

test('activity alone can finish both choices and free a new one for the last slot', () => {
  const repo = 'owner/port'
  const id = 'gh:' + repo + '#42'
  const ref = 'tickets/ship.md'
  const { game, inventory, world } = setup(
    task(id, 'port', { source: 'github' }), task('ship', 'port', { ref }),
    task('next', 'mill', { blockedBy: [id, 'ship'] }),
  )
  inventory.projects[0].repo = repo
  assert.deepEqual(choices(world()).map((t) => t.id), [id, 'ship'])

  // The issue list hasn't changed. A teammate closed the issue and our PR finished the ticket.
  const event = { project: 'port', repo, at: '2026-01-01T00:00:00Z', title: 'Ship', url: 'https://github.com/' + repo }
  applyActivity(game, inventory, [
    { ...event, kind: 'issue', number: 42, personal: false },
    { ...event, kind: 'pr', number: 43, personal: true },
  ], [{ id: 'ship', project: 'port', repo, ref, pr: 43, done: true, checklist: [] }])
  const updated = world()
  assert.equal(planThird(updated, id), false)
  assert.equal(planThird(updated, 'ship'), false)
  assert.deepEqual(game.plan, ['one', 'two'])
  assert.deepEqual(choices(updated).map((t) => t.id), ['next'])
  assert.equal(planThird(updated, 'next'), true)
  assert.equal(game.history.length, 1)
  assert.deepEqual(game.history[0].links, ['ship'])
})

test('a fresh check refuses stale, covered, busy, blocked or vanished choices', () => {
  const third = task('third', 'port', { source: 'github' })
  const { game, inventory, world } = setup(third)
  assert.match(comparison(world())[1], /Only one task/)
  for (const fields of [
    { stale: true }, { status: 'done' }, { missing: true }, { blockedBy: ['two'] },
    { archived: true }, { awaiting: 'draft' }, { hasOpenChildren: true }, { openPulls: [{ repo: 'me/a', number: 4 }] },
  ]) {
    inventory.tasks[2] = { ...third, ...fields }
    assert.deepEqual(choices(world()), [])
    assert.equal(planThird(world(), 'third'), false)
  }
  inventory.tasks[2] = third
  inventory.errors.port = 'offline'
  assert.equal(planThird(world(), 'third'), false)
  inventory.errors = {}
  game.envoys = { third: { thread: 't' } }
  assert.equal(planThird(world(), 'third'), false)
  inventory.tasks.pop()
  assert.equal(planThird(world(), 'third'), false)
  assert.match(comparison(world())[1], /No eligible tasks/)
  assert.deepEqual(game.plan, ['one', 'two'])
  assert.deepEqual(game.copies, {})
})
