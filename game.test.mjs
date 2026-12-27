import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { nightfall } from './fixtures.mjs'

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 5, 15, 12) })
const tomorrow = () => mock.timers.setTime(Date.now() + 24 * 60 * 60 * 1000)

function setup() {
  const projects = ['tidepool', 'lanternfish', 'moth'].map((id) => ({ id, name: id }))
  const tasks = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'].map((id, n) => ({
    id,
    project: projects[n % 3].id,
    source: 'local',
    title: id,
    ref: 'task.md',
    status: 'todo',
    blockedBy: [],
    requires: '',
    checklist: [],
  }))
  const inventory = { projects, tasks }
  const game = G.initial(inventory)
  const list = () => G.catalog(inventory, game).tasks
  const task = (id) => list().get(id)
  return { game, inventory, list, task }
}

// Break ground, then finish the work that raises the wonder.
function raise(game, index) {
  if (!G.build(game, index)) return false
  for (let k = 0; k < G.COURSES; k++) G.record(game, 'complete', 'Stone', { project: 'quarry', turn: 0, time: 0 })
  return G.settle(game).length === 1
}

test('the three-task plan pays a single bonus, with no gold for reopening', () => {
  const { game, list, task } = setup()
  for (const id of ['alpha', 'beta', 'gamma']) assert.ok(G.plan(game, task(id)))
  assert.equal(G.plan(game, task('alpha')), false)
  assert.equal(G.plan(game, task('delta')), false)
  assert.equal(G.build(game, 0), false)
  assert.ok(G.complete(game, task('alpha')))
  assert.equal(game.gold, 40)
  assert.equal(G.complete(game, task('alpha')), false)
  assert.ok(G.build(game, 0))
  for (const id of ['beta', 'gamma']) G.complete(game, task(id))
  nightfall(game)
  assert.deepEqual(game.plan, [])
  assert.equal(game.turn, 2)
  assert.equal(game.gold, 45)
  tomorrow()
  assert.equal(G.build(game, 0), false)
  G.change(game, task('alpha'), { status: 'todo' })
  G.complete(game, task('alpha'))
  assert.equal(game.gold, 45)
  assert.equal(G.earned(game).length, 3)
  // The Observatory is still in its scaffolding, so the first task of this
  // turn earns only its wage. This is the third since ground was broken.
  G.complete(game, task('delta'))
  assert.equal(game.gold, 55)
  assert.equal(G.settle(game).length, 1)
  assert.equal(G.reward({ ...game, turn: 3 }, { id: 'later', project: 'elsewhere' }), 15)
})
test('turns carry only unfinished actionable tasks through a season change', () => {
  const { game, list, task } = setup()
  game.turn = 4
  G.plan(game, task('alpha'))
  G.plan(game, task('beta'))
  G.change(game, task('beta'), { status: 'blocked' })
  nightfall(game)
  assert.deepEqual(game.plan, ['alpha'])
  assert.equal(G.date(game), 'Spring, Year 2')
  assert.equal(game.gold, 25)
})
test('notes and refreshed titles do not freeze computed blockers or prerequisites', () => {
  const { game, inventory, task } = setup()
  Object.assign(inventory.tasks[1], { status: 'blocked', blockedBy: ['alpha'] })
  assert.deepEqual(task('alpha').unlocks, ['beta'])
  assert.equal(G.plan(game, task('beta')), false)
  const delta = G.edits(task('beta'), {
    memo: 'Note',
    title: 'beta',
    status: 'blocked',
    priority: 'normal',
  })
  assert.deepEqual(delta, { memo: 'Note' })
  G.change(game, task('beta'), delta)
  inventory.tasks[1].title = 'Renamed'
  G.complete(game, task('alpha'))
  assert.equal(task('beta').title, 'Renamed')
  assert.equal(task('beta').status, 'todo')
  G.change(game, task('alpha'), { status: 'todo' })
  assert.equal(task('beta').status, 'blocked')
  inventory.tasks[1].requires = 'Access'
  assert.deepEqual(task('alpha').unlocks, [])
  G.complete(game, task('alpha'))
  assert.equal(task('beta').status, 'blocked')
  G.change(game, task('beta'), { clearance: 'Access', status: 'todo' })
  assert.equal(task('beta').status, 'todo')
  inventory.tasks[1].requires = 'New condition'
  assert.equal(task('beta').status, 'blocked')
})
test('a saved copy survives removal from a source, and checklist edits follow text', () => {
  const { game, inventory, task } = setup()
  const item = { text: 'One', done: false }
  inventory.tasks[0].checklist = [item]
  G.change(game, task('alpha'), { ticks: [{ ...item, done: true }] })
  inventory.tasks[0].checklist = [{ text: 'Two', done: false }, item]
  assert.deepEqual(
    task('alpha').checklist.map((c) => c.done),
    [false, true],
  )
  inventory.tasks.shift()
  assert.ok(task('alpha').missing)
  assert.equal(task('alpha').checklist[0].done, true)
})
test('bonuses stack by region, not by repeat completions', () => {
  const { game, list, task } = setup()
  game.gold = 1000
  assert.deepEqual([G.price(game, 0), G.price(game, 1), G.price(game, 2)], [40, 55, 75])
  for (let n = 0; n < 6; n++) assert.ok(raise(game, n))
  // Each wonder raises the price of the next, so gold keeps its meaning.
  assert.equal(game.gold, 195)
  assert.equal(G.price(game, 8), 300)
  assert.equal(G.build(game, 8), false)
  game.gold = 1000
  for (let n = 6; n < 9; n++) assert.ok(raise(game, n))
  assert.equal(G.reward(game, task('alpha')), 25)
  for (const id of ['alpha', 'beta', 'gamma']) {
    G.plan(game, task(id))
    assert.equal(G.reward(game, task(id)), 30)
    G.complete(game, task(id))
  }
  assert.equal(G.reward(game, task('delta')), 10)
  assert.equal(G.report(game, list()).gold, 75)
})

function catalogFor(tasks) {
  const inventory = {
    projects: [
      { id: 'alpha', name: 'Alpha' },
      { id: 'beta', name: 'Beta' },
    ],
    tasks,
  }
  const game = G.initial(inventory)
  game.pins = [['alpha', 'beta']]
  return { game, tasks: G.catalog(inventory, game).tasks }
}

test('suggest uses catalog actionability and skips planned or saved work', () => {
  const { game, tasks } = catalogFor([
    { id: 'ready', project: 'alpha', title: 'Ready', status: 'todo', blockedBy: [], checklist: [] },
    { id: 'planned', project: 'alpha', title: 'Planned', status: 'todo', blockedBy: [], checklist: [] },
    {
      id: 'blocked',
      project: 'alpha',
      title: 'Blocked',
      status: 'blocked',
      blockedBy: ['ready'],
      checklist: [],
    },
    {
      id: 'info',
      project: 'alpha',
      title: 'Info',
      status: 'todo',
      role: 'needs-info',
      blockedBy: [],
      checklist: [],
    },
    {
      id: 'stale',
      project: 'alpha',
      title: 'Stale',
      status: 'todo',
      stale: true,
      blockedBy: [],
      checklist: [],
    },
  ])
  game.plan = ['planned']
  assert.deepEqual(
    G.suggest(game, tasks, 10).map((t) => t.id),
    ['ready'],
  )
})

test('suggest favors a recent active-region unlock and balances equal projects', () => {
  const { game, tasks } = catalogFor([
    {
      id: 'finished',
      project: 'alpha',
      title: 'Finished',
      status: 'done',
      blockedBy: [],
      checklist: [],
    },
    {
      id: 'follow-up',
      project: 'alpha',
      title: 'Follow up',
      status: 'todo',
      blockedBy: ['finished'],
      checklist: [],
    },
    {
      id: 'same-project',
      project: 'alpha',
      title: 'Same project',
      status: 'todo',
      blockedBy: [],
      checklist: [],
    },
    {
      id: 'other-project',
      project: 'beta',
      title: 'Other project',
      status: 'todo',
      blockedBy: [],
      checklist: [],
    },
  ])
  game.turn = 2
  game.history = [{ kind: 'complete', task: 'finished', turn: 1 }]
  assert.equal(G.suggest(game, tasks, 1)[0].id, 'follow-up')
  assert.deepEqual(
    G.suggest({ ...game, history: [] }, tasks, 3).map((t) => t.id),
    ['follow-up', 'other-project', 'same-project'],
  )
})

test('reason explains compact signals and nextMove stays in plan order', () => {
  const { game, tasks } = catalogFor([
    {
      id: 'saved',
      project: 'alpha',
      title: 'Saved copy',
      status: 'todo',
      missing: true,
      blockedBy: [],
      checklist: [],
    },
    { id: 'first', project: 'alpha', title: 'First', status: 'todo', blockedBy: [], checklist: [] },
    { id: 'focused', project: 'alpha', title: 'Focused', status: 'doing', blockedBy: [], checklist: [] },
    {
      id: 'blocked',
      project: 'alpha',
      title: 'Blocked',
      status: 'blocked',
      blockedBy: ['first'],
      checklist: [],
    },
  ])
  game.plan = ['saved', 'first', 'focused']
  game.timer = { id: 'focused' }
  assert.equal(G.nextMove(game, tasks).id, 'focused')
  assert.equal(G.reason({ unlocks: ['a', 'b', 'c'] }), 'Unlocks 3 tasks')
  assert.equal(G.reason({ status: 'doing' }), 'In progress')
  assert.equal(G.reason({ role: 'ready-for-agent' }), 'Marked ready for an agent')
  game.timer = null
  assert.equal(G.nextMove(game, tasks).id, 'first')
})

test('fresh unlocks last through the next turn, including personal cross-project links', () => {
  const { game, list, task } = setup()
  G.change(game, task('beta'), { dependency: 'alpha' })
  assert.ok(!G.suggest(game, list(), 10).some((t) => t.id === 'beta'))
  G.complete(game, task('alpha'))
  nightfall(game)
  assert.equal(G.suggest(game, list(), 1)[0].id, 'beta')
  assert.equal(G.reason(task('beta'), game), 'Newly unlocked')
  nightfall(game)
  assert.equal(G.reason(task('beta'), game), 'No finish line yet')
})

test('a second deadline beats project variety and suggestions never commit to the plan', () => {
  const { game, list, task } = setup()
  for (const id of ['alpha', 'delta']) G.change(game, task(id), { due: G.today() })
  G.change(game, task('zeta'), { archived: true })
  assert.deepEqual(
    G.suggest(game, list(), 2).map((t) => t.id),
    ['alpha', 'delta'],
  )
  assert.deepEqual(G.suggest(game, list(), 0), [])
  assert.deepEqual(game.plan, [])
})

test('suggestions skip a planned item that disappeared from its tracker', () => {
  const { game, inventory, task, list } = setup()
  G.plan(game, task('alpha'))
  G.plan(game, task('beta'))
  inventory.tasks.shift()
  assert.equal(G.nextMove(game, list()).id, 'beta')
  game.plan = []
  assert.ok(!G.suggest(game, list(), 10).some((t) => t.id === 'alpha'))
})

test('migrate upgrades older or partial saves without dropping progress', () => {
  const legacy = {
    turn: 4,
    gold: 88,
    region: 1,
    history: [{ kind: 'complete', project: 'tidepool', task: 'a', gold: 15, turn: 1, time: 1 }],
    built: [0, 0, 99, 2],
    pins: [['tidepool']],
  }
  const migrated = G.migrate(legacy)
  assert.equal(migrated.schema, G.SCHEMA_VERSION)
  assert.equal(migrated.turn, 4)
  assert.equal(migrated.gold, 88)
  assert.equal(migrated.region, 1)
  assert.deepEqual(migrated.built, [0, 2])
  assert.equal(migrated.pins.length, G.maps.length)
  assert.equal(migrated.pins[0].length, 6)
  assert.equal(migrated.pins[0][0], 'tidepool')
  assert.equal(migrated.pins[0][1], null)
  assert.deepEqual(migrated.custom, [])
  assert.deepEqual(migrated.changes, {})
  assert.deepEqual(migrated.copies, {})
  assert.deepEqual(migrated.plan, [])
  assert.equal(migrated.sound, false)
  assert.equal(migrated.ambience, true)
  assert.equal(migrated.music, true)
  // Explicit opt-outs of ambience and music are respected.
  assert.equal(G.migrate({ ...legacy, ambience: false, music: false }).ambience, false)
  assert.equal(G.migrate({ ...legacy, ambience: false, music: false }).music, false)
  // Null or corrupt save falls back to a fresh game.
  const fresh = G.migrate(null, { projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
  assert.equal(fresh.turn, 1)
  assert.equal(fresh.gold, 25)
  assert.equal(fresh.schema, G.SCHEMA_VERSION)
  // Waived findings preserve booleans and deduplicated string lists while dropping junk.
  const waived = G.migrate({
    ...legacy,
    waived: {
      'errand:tidepool/beacon': true,
      'errand:tidepool/idle': ['release/v1', 'release/v1', '', 42, 'wip'],
      'errand:tidepool/loose': [],
      'errand:tidepool/bad': 'nope',
    },
  }).waived
  assert.deepEqual(waived, {
    'errand:tidepool/beacon': true,
    'errand:tidepool/idle': ['release/v1', 'wip'],
  })
})

test('a new game settles whatever the player has, in order, and plans nothing', () => {
  const projects = Array.from({ length: 20 }, (_, n) => ({ id: 'p' + n, name: 'P' + n }))
  const game = G.initial({ projects, tasks: [] })
  assert.deepEqual(game.pins.flat(), projects.slice(0, 18).map((p) => p.id))
  assert.deepEqual(game.plan, [])
  assert.deepEqual(game.stances, {})
  assert.deepEqual(game.leagues, [])
  assert.deepEqual(G.initial({ projects: projects.slice(0, 2), tasks: [] }).pins[0], ['p0', 'p1', null, null, null, null])
})

test('migrate preserves legacy saves while initializing and validating stances and leagues', () => {
  const legacy = G.migrate({ turn: 5, gold: 120, pins: [['tidepool']] })
  assert.equal(legacy.turn, 5)
  assert.equal(legacy.gold, 120)
  assert.deepEqual(legacy.stances, {})
  assert.deepEqual(legacy.leagues, [])

  const migrated = G.migrate({
    turn: 2,
    gold: 50,
    stances: {
      'Org/Shared': 'ALLIED',
      upstream: 'foreign',
      mine: 'sovereign',
      bogus: 'neutral',
      '': 'allied',
      num: 7,
    },
    leagues: [
      { id: 'Verse Suite', name: 'Verse Suite', members: ['core', 'web', 'core', ''] },
      { id: 'verse-suite', name: 'Duplicate', members: ['x'] },
      { name: 'Solo', members: [] },
      null,
    ],
  })
  assert.deepEqual(migrated.stances, {
    'org/shared': 'allied',
    upstream: 'foreign',
    mine: 'sovereign',
  })
  assert.deepEqual(migrated.leagues, [
    { id: 'verse-suite', name: 'Verse Suite', members: ['core', 'web'] },
  ])
})
