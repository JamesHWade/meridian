import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, complete, migrate } from './public/game.mjs'
import { applyAthenaeum } from './public/athenaeum.mjs'
import { applyTreaties } from './public/foreign.mjs'
import { milestones, momentSummary } from './public/moments.mjs'
import { sail } from './public/voyage.mjs'

const name = (id) => id

test('one result for crossing a threshold in a batch, none for a redraw or an old save', () => {
  const game = initial({ projects: [{ id: 'mill' }] })
  const wins = []
  for (let i = 0; i < 13; i++) {
    assert.ok(complete(game, { id: 'task' + i, title: 'Open stall', project: 'mill', source: 'manual' }))
    if (i >= 10) wins.push(game.history[0])
  }
  const landed = sail(game)
  const batch = milestones(game, null, name, { wins, landed })
  assert.deepEqual(batch.map((e) => e.kind), ['market', 'landfall', 'landfall'])
  const summary = momentSummary(batch)
  assert.equal(summary.match(/class="vignette/g).length, 1)
  assert.equal(summary.match(/data-act="visit-moment"/g).length, 3)
  assert.match(summary, /2 more milestones/)
  assert.match(summary, /Rainfall Arch/)
  assert.match(summary, /Pearlstrand/)
  assert.deepEqual(milestones(game, null, name, { wins: wins.slice(-1) }), [])
  const restored = migrate(JSON.parse(JSON.stringify(game)))
  assert.deepEqual(milestones(restored, null, name, { landed: sail(restored) }), [])
})

test('only new study tiers count and notes never appear in the scene', () => {
  const game = initial({})
  game.custom.push({ id: 'desk', name: 'My desk' })
  assert.ok(complete(game, { project: 'desk', title: 'Secret title', id: 'book', source: 'manual' }))
  const personal = milestones(game, null, name, { wins: [game.history[0]] })
  assert.equal(personal[0].tier, 1)
  const feed = { estates: [{ id: 'ink', name: 'Ink & paper' }],
    tasks: [1, 2, 3].map((id) => ({ id: String(id), estate: 'ink', title: 'Secret note', status: 'done' })) }
  const result = () => milestones(game, feed, name, { studies: applyAthenaeum(game, feed) })
  const first = result()
  assert.equal(first.length, 1)
  const html = momentSummary(first)
  assert.match(html, /Ink &amp; paper/)
  assert.match(html, /Garden Cloister/)
  assert.doesNotMatch(html, /Secret/)
  assert.deepEqual(result(), [])
  feed.tasks.push({ ...feed.tasks[0], id: '4' })
  assert.deepEqual(result(), [])
})

test('post-baseline vault completions are not double-counted across study total and earned history', () => {
  const game = initial({})
  const feed = {
    estates: [{ id: 'athenaeum:v/field', name: 'Field Notes', source: 'obsidian' }],
    tasks: [{ id: 'note:v/field/a.md#0', estate: 'athenaeum:v/field', title: 'Old done', status: 'done' }],
  }
  // Baseline of 1 checked box reaches Study (min 1)
  const baseline = applyAthenaeum(game, feed)
  assert.equal(milestones(game, feed, name, { studies: baseline }).length, 1)
  // Second checked box brings real total to 2 (still Study, NOT Garden Cloister which needs 3)
  feed.tasks.push({ id: 'note:v/field/a.md#1', estate: 'athenaeum:v/field', title: 'Second done', status: 'done' })
  const second = applyAthenaeum(game, feed)
  assert.equal(second.length, 1)
  assert.equal(second[0].kind, 'complete')
  assert.equal(second[0].origin, 'notes')
  assert.deepEqual(milestones(game, feed, name, { wins: second }), [])
  // Third checked box crosses min 3 -> Garden Cloister fires once
  feed.tasks.push({ id: 'note:v/field/a.md#2', estate: 'athenaeum:v/field', title: 'Third done', status: 'done' })
  const third = applyAthenaeum(game, feed)
  const events = milestones(game, feed, name, { wins: third })
  assert.equal(events.length, 1)
  assert.equal(events[0].title, 'Estate grew · Garden Cloister')
})

test('only a newly awarded port seal gets a stamp', () => {
  const game = initial({})
  const projects = new Map([['port', { id: 'port', name: 'River', repo: 'owner/river' }]])
  const light = new Map([['port', { stance: 'foreign' }]])
  game.history.push({ kind: 'complete', origin: 'pr', project: 'port', time: 50 })
  function check() {
    const start = game.portSeals.length
    applyTreaties(game, projects, light, 60)
    return milestones(game, null, name, { seals: game.portSeals.slice(start) })
  }
  assert.match(momentSummary(check()), /Port Seal earned/)
  assert.deepEqual(check(), [])
})
