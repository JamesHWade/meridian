import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial, migrate } from './public/game.mjs'
import { suggestLayout, applyLayout, undoLayout, canUndoLayout } from './public/layout.mjs'
import { layoutPanel } from './public/layout-panel.mjs'
import { maps } from './public/world.mjs'

function fixture(count = 18, edges = [[0, 6], [6, 12]]) {
  const list = Array.from({ length: count }, (_, n) => ({ id: 'p' + n }))
  const inventory = { projects: list, tasks: [], supplyLines: edges.map(([a, b]) => ({ from: 'p' + a, to: 'p' + b })) }
  return { game: initial(inventory), inventory, projects: new Map(list.map((p) => [p.id, p])),
    tasks: new Map(), light: new Map(), projectName: (id) => '<' + id + '>' }
}
const region = (draft, n) => Math.floor(draft.after.indexOf('p' + n) / 6)

test('a chain settles together, preserving a locked favorite, regardless of inventory order', () => {
  const world = fixture()
  const original = structuredClone(world.game)
  const draft = suggestLayout(world, ['p0'])
  assert.equal(draft.after[0], 'p0')
  assert.equal(region(draft, 12), 0)
  assert.equal(region(draft, 6), 0)
  assert.deepEqual(draft.after.slice().sort(), draft.before.slice().sort())
  assert.deepEqual(world.game, original)
  world.projects = new Map([...world.projects].reverse())
  world.inventory.supplyLines.reverse()
  assert.deepEqual(suggestLayout(world, ['p0']), draft)
  const html = layoutPanel(world, draft)[1]
  assert.equal(html.match(/class="futureMap"/g).length, 3)
  assert.match(html, /&lt;p0&gt; ↔ &lt;p6&gt; · Supply Line/)
  assert.match(html, /Swap|Move/)
})

test('shorter roads use coordinates, and cycles do not require an ordering', () => {
  const world = fixture(18, [[0, 1], [1, 0]])
  const draft = suggestLayout(world, ['p0'])
  const [[x, y], ...sites] = maps[0].sites
  const distances = sites.map(([u, v]) => Math.hypot((x - u) * 1.67, y - v))
  assert.equal(draft.after.indexOf('p1'), 1 + distances.indexOf(Math.min(...distances)))
  assert.equal(draft.reasons.length, 1)
  assert.equal(suggestLayout(world, draft.before).after.join(), draft.before.join())
})

test('one common supplier cannot break apart two established neighborhoods', () => {
  const world = fixture(18, [[12, 0], [12, 1], [12, 2], [12, 6], [12, 7], [12, 8]])
  world.game.leagues = [{ name: 'Ink', members: ['p0', 'p1', 'p2'] }]
  world.inventory.portfolio = { links: [{ from: 'p6', to: 'p7' }] }
  world.tasks.set('parent', { project: 'p7' })
  world.tasks.set('child', { project: 'p8', waiting: ['parent'] })
  const draft = suggestLayout(world)
  assert.equal(region(draft, 0), region(draft, 2))
  assert.equal(region(draft, 6), region(draft, 8))
  assert.notEqual(region(draft, 0), region(draft, 6))
  for (const why of ['Ink league', 'Portfolio link', 'Prerequisite'])
    assert.ok(draft.reasons.some((edge) => edge.why === why))
  // A name that already says so isn't given the word again.
  world.game.leagues[0].name = 'The Ink League'
  assert.ok(suggestLayout(world).reasons.some((edge) => edge.why === 'The Ink League'))
})

test('no churn without evidence, vacant plots accept eligible arrivals only', () => {
  const world = fixture(20, [])
  assert.equal(suggestLayout(world).changed, false)
  world.game.pins[1][0] = null
  world.game.custom.push({ id: 'p6' })
  world.light.set('p18', { stance: 'foreign' })
  world.projects.set('port', { id: 'port', watchport: true })
  world.light.set('p19', { stance: 'allied' })
  assert.equal(suggestLayout(world).after[6], 'p19')
  world.projects.delete('p19')
  assert.equal(suggestLayout(world).changed, false)
})

test('replacements are optional, require confirmation and reject stale evidence', () => {
  const world = fixture(20, [[0, 19]])
  assert.deepEqual(suggestLayout(world).overflow, ['p18', 'p19'])
  const draft = suggestLayout(world, ['p17'], true)
  assert.deepEqual(draft.departures, ['p16'])
  assert.equal(region(draft, 0), region(draft, 19))
  assert.equal(applyLayout(world, draft), false)
  world.inventory.supplyLines = []
  assert.equal(applyLayout(world, draft, true), false)
  assert.equal(world.game.pins.flat()[16], 'p16')
})

test('undo survives a save, reverts only the layout, and never clobbers a later move', () => {
  const world = fixture()
  const draft = suggestLayout(world, ['p6'])
  assert.ok(applyLayout(world, draft))
  const game = migrate(JSON.parse(JSON.stringify(world.game)), world.inventory)
  assert.deepEqual(game.pins.flat(), draft.after)
  game.gold += 20
  game.history.push({ kind: 'focus' })
  assert.ok(undoLayout(game))
  assert.equal(game.gold, 45)
  assert.equal(game.history.length, 1)
  assert.deepEqual(game.pins.flat(), draft.before)
  assert.ok(!canUndoLayout(game))
  world.game.pins[0].reverse()
  assert.ok(!undoLayout(world.game))
})
