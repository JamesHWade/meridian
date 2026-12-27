import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { allLeagues, jointBacklog, leagueHarmony, leaguesOf, removeLeague, saveLeague, suggestLeagues, formLeagues, skipLeague, undoLeagues } from './public/leagues.mjs'
import { campaigns, conclude, follow } from './public/campaigns.mjs'
import { choose, rank } from './public/dispatch.mjs'

test('leagues merge config and save edits, compute harmony, and order the joint backlog by critical path', () => {
  const game = G.initial({ projects: [], tasks: [] })
  const portfolio = {
    leagues: [{ id: 'verse-suite', name: 'Verse Suite', members: ['core', 'web'] }],
  }
  assert.equal(allLeagues(game, portfolio).length, 1)
  saveLeague(game, { name: 'Verse Suite', members: ['core', 'web', 'docs'] })
  const merged = allLeagues(game, portfolio)
  assert.equal(merged.length, 1)
  assert.deepEqual(merged[0].members, ['core', 'web', 'docs'])
  assert.equal(leaguesOf('web', merged).length, 1)

  const lights = new Map([
    ['core', { stage: 'lit' }],
    ['web', { stage: 'lit' }],
    ['docs', { stage: 'resting' }],
  ])
  assert.deepEqual(leagueHarmony(merged[0], lights), { awake: 2, lit: 2, harmonious: true })
  lights.set('web', { stage: 'fading' })
  assert.equal(leagueHarmony(merged[0], lights).harmonious, false)

  const projects = new Map([
    ['core', { id: 'core', name: 'Core' }],
    ['web', { id: 'web', name: 'Web' }],
    ['docs', { id: 'docs', name: 'Docs' }],
  ])
  const tasks = new Map([
    ['t1', { id: 't1', project: 'core', title: 'Ship v2 API', status: 'todo', waiting: [], unlocks: ['t2'] }],
    ['t2', { id: 't2', project: 'web', title: 'Adopt v2 API', status: 'blocked', waiting: ['t1'], unlocks: [] }],
    ['t3', { id: 't3', project: 'web', title: 'Polish footer', status: 'todo', waiting: [], unlocks: [] }],
  ])
  const supplyLines = [{ from: 'core', to: 'web', kind: 'dependency', package: 'core' }]
  const backlog = jointBacklog(merged[0], tasks, projects, supplyLines)
  assert.deepEqual(
    backlog.map((r) => r.task.id),
    ['t1', 't3', 't2'],
  )
  assert.equal(backlog[0].unlocksCrossRepo.length, 1)
  assert.equal(backlog[2].waitingCrossRepo.length, 1)

  assert.equal(removeLeague(game, 'verse-suite'), true)
  assert.deepEqual(game.leagues, [])
})

test('cross-repo league campaigns emit a shared League Pennant upon completion', () => {
  const inventory = {
    projects: [
      { id: 'core', name: 'Core' },
      { id: 'web', name: 'Web' },
    ],
    tasks: [
      { id: 'gh:me/core#1', project: 'core', source: 'github', title: 'API schema', status: 'todo', blockedBy: [] },
      { id: 'gh:me/core#2', project: 'core', source: 'github', title: 'API endpoint', status: 'todo', blockedBy: ['gh:me/core#1'] },
      { id: 'gh:me/web#1', project: 'web', source: 'github', title: 'UI wiring', status: 'todo', blockedBy: ['gh:me/core#2'] },
    ],
    supplyLines: [{ from: 'core', to: 'web', kind: 'dependency', package: 'core' }],
    portfolio: { leagues: [{ id: 'suite', name: 'Suite Launch', members: ['core', 'web'] }] },
  }
  const game = G.initial(inventory)
  const { tasks } = G.catalog(inventory, game)
  const found = campaigns(game, tasks, inventory)
  const leagueCamp = found.find((c) => c.id === 'league:suite') || found[0]
  assert.ok(leagueCamp)
  follow(game, leagueCamp, 1000)
  for (const id of ['gh:me/core#1', 'gh:me/core#2', 'gh:me/web#1']) {
    G.complete(game, G.catalog(inventory, game).tasks.get(id), 2000)
  }
  const story = conclude(game, G.catalog(inventory, game).tasks, inventory, 3000)
  assert.ok(story)
  assert.equal(story.leaguePennant, true)
  assert.deepEqual(story.cities.sort(), ['core', 'web'])
})

test('Morning Dispatch holds downstream builds while an upstream supply-line agent is out', () => {
  const projects = new Map([
    ['core', { id: 'core', name: 'Core', path: 'core' }],
    ['web', { id: 'web', name: 'Web', path: 'web' }],
    ['other', { id: 'other', name: 'Other', path: 'other' }],
  ])
  const tasks = new Map([
    ['c1', { id: 'c1', project: 'core', source: 'local', title: 'Update core', status: 'todo', role: 'ready-for-agent', unlocks: [], checklist: [{ text: 'done', done: false }] }],
    ['w1', { id: 'w1', project: 'web', source: 'local', title: 'Update web', status: 'todo', role: 'ready-for-agent', unlocks: [], checklist: [{ text: 'done', done: false }] }],
    ['o1', { id: 'o1', project: 'other', source: 'local', title: 'Update other', status: 'todo', role: 'ready-for-agent', unlocks: [], checklist: [{ text: 'done', done: false }] }],
  ])
  const supplyLines = [{ from: 'core', to: 'web', kind: 'dependency', package: 'core' }]
  const game = G.initial({ projects: [...projects.values()], tasks: [] })
  // With an agent out on core, web must not be dispatched in send lane.
  game.envoys = { c1: { project: 'core', thread: 't-1', mode: 'build', at: Date.now() } }
  const pools = rank({ game, tasks, projects, supplyLines })
  assert.ok(!pools.send.includes('w1'))
  assert.ok(pools.send.includes('o1'))

  // When no agent is out, upstream core ranks ahead of unrelated/downstream work,
  // and choose() must not batch downstream web alongside upstream core.
  game.envoys = {}
  const picked = choose({ game, tasks, projects, team: [], supplyLines, now: Date.now() })
  assert.equal(picked.rows[0].id, 'c1')
  assert.deepEqual(
    picked.rows.filter((r) => r.lane === 'send').map((r) => r.id),
    ['c1', 'o1'],
  )
})

test('league drafts explain mixed upstream evidence, stay stable and exclude isolated cities', () => {
  const inventory = {
    projects: ['lib', 'api', 'app', 'other', 'assets'].map((id) => ({ id, name: id })),
    tasks: [
      { id: 'icon', project: 'assets', status: 'todo' },
      { id: 'launch', project: 'app', blockedBy: ['icon'], status: 'todo' },
    ],
    portfolio: { links: [{ from: 'api', to: 'app' }] },
    supplyLines: [{ from: 'lib', to: 'api' }, { from: 'api', to: 'app' }],
  }
  const game = G.initial(inventory)
  const { projects, tasks } = G.catalog(inventory, game)
  const scan = () => suggestLeagues(game, inventory, projects, tasks)
  const [draft] = scan()
  assert.deepEqual(draft.members, ['app', 'api', 'assets', 'lib'])
  assert.deepEqual(draft.reasons.map((r) => r.reason), ['Portfolio link', 'Prerequisite', 'Supply Line'])
  inventory.supplyLines.reverse()
  assert.deepEqual(scan(), [draft])
  const created = formLeagues(game, {}, [{ ...draft, name: 'Edited', members: ['app', 'api'] }])
  assert.deepEqual(scan(), [])
  assert.deepEqual(suggestLeagues(G.migrate(game, inventory), inventory, projects, tasks), [])
  undoLeagues(game, created)
  assert.deepEqual(scan(), [draft])
  skipLeague(game, draft.key)
  assert.deepEqual(suggestLeagues(G.migrate(game, inventory), inventory, projects, tasks), [])
})

test('shared suppliers allow overlap without swallowing all projects or overwriting names', () => {
  const projects = new Map(['lib', 'one', 'two', 'three', 'four'].map((id) => [id, { id, name: 'Studio' }]))
  const inventory = { supplyLines: ['one', 'two', 'three'].map((to) => ({ from: 'lib', to })),
    portfolio: { leagues: [{ id: 'studio-league', name: 'Studio League', members: ['one', 'lib'] }] } }
  const game = { leagues: [{ id: 'old', name: 'Old', members: ['four', 'lib'] }] }
  const scan = () => suggestLeagues(game, inventory, projects, new Map())
  const drafts = scan()
  assert.deepEqual(drafts.map((d) => d.members), [['three', 'lib'], ['two', 'lib']])
  const created = formLeagues(game, inventory.portfolio, [...drafts, ...drafts])
  assert.deepEqual(created.map((l) => l.name), ['Studio League 2', 'Studio League 3'])
  assert.deepEqual(scan(), [])
  game.turn = 42
  game.plan = ['next']
  assert.equal(allLeagues(game, inventory.portfolio).length, 4)
  undoLeagues(game, created)
  assert.equal(game.turn, 42)
  assert.deepEqual(game.plan, ['next'])
  assert.deepEqual(allLeagues(game, inventory.portfolio).map((l) => l.name), ['Old', 'Studio League'])
  assert.deepEqual(scan(), drafts)
  assert.deepEqual(suggestLeagues(game, {}, projects, new Map()), [])
})

test('edited league names survive rescans and undo only removes unchanged creations', () => {
  const game = { leagues: [{ id: 'first', name: 'First', members: ['a', 'b'] }] }
  const config = { leagues: [{ id: 'other', name: 'Second', members: ['d', 'a'] }] }
  const created = formLeagues(game, config, [
    { name: 'First', members: ['b', 'c'] },
    { name: 'Second', members: ['b', 'd'] },
    { name: 'Repeated', members: ['a', 'd'] },
  ])
  assert.deepEqual(created.map((l) => l.name), ['First 2', 'Second 2'])
  saveLeague(game, { ...created[0], name: 'My version' })
  undoLeagues(game, created)
  assert.deepEqual(allLeagues(game, config).map((l) => l.name), ['First', 'My version', 'Second'])
})
