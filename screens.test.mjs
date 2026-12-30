// The made-up saves used to look at every screen. `screens/look.py` opens the game
// itself. This needs no browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { NOW, saves } from './screens/saves.mjs'

test('the made-up saves hold what the screens are checked with', () => {
  const made = saves()
  assert.equal(made.new.game, null)
  const { week, late } = made
  assert.ok(week.game.plan.length && week.game.breakthroughs.active)
  assert.ok(late.game.gold >= 1000)
  assert.equal(late.game.breakthroughs.active, 'closed-loop-recycling')
  assert.ok(late.game.campaign && late.game.pennants.length)
  assert.ok(late.inventory.projects.some((p) => p.name.length > 50))
  assert.ok(late.inventory.tasks.some((t) => t.title.length > 100))
  assert.ok(Object.values(late.signals.cities).some((c) => c.github.alerts.length))
  // They are real saves: reading one again loses nothing that was earned.
  for (const { game, inventory } of [week, late, made['week-dusk'], made['late-dusk']]) {
    const read = G.migrate(structuredClone(game), inventory)
    for (const part of ['gold', 'turn', 'history', 'built', 'pins', 'batches', 'breakthroughs']) assert.deepEqual(read[part], game[part], part)
    assert.ok(game.history.every((e) => e.time <= NOW))
  }
  // Two runs make the same pictures.
  assert.deepEqual(saves(), made)
})
