import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, proposal, replay } from './replay.mjs'
import { sample } from './replay-sample.mjs'
import { decrees } from './public/decrees.mjs'
import { rules } from './public/rules.mjs'

const on = (result, day) => result.days.find((d) => d.day === day)
const cli = (...args) => spawnSync(process.execPath, ['replay.mjs', ...args], { cwd: import.meta.dirname, encoding: 'utf8' })

test('a replay pays each day as one turn under the game’s own rules', () => {
  const save = sample()
  const before = structuredClone(save)
  const result = replay(save)
  assert.deepEqual(save, before, 'the save is only read')
  assert.equal(result.days.length, 10, 'days without play are left out')

  // Four tasks in one city taper from 10 to 5, and two more start elsewhere.
  const monday = on(result, '2026-03-02')
  assert.deepEqual([monday.done, monday.cities], [6, 2])
  // Tribute is the base and a level: 2 + 2 for four finished tasks, 2 + 1 for two.
  assert.deepEqual(monday.paid, { tasks: 55, errands: 0, wonders: 0, plan: 30, tribute: 7, milestones: 0 })
  assert.deepEqual(monday.decrees, { lamps: 0, harbor: 0, roads: 0, tour: 30, focus: 20, wager: 60, bulwark: 0, gates: 0 })
  assert.deepEqual(monday.best, ['wager'])

  // A siege pays two defenses, and five cities in a day suit the Tour.
  assert.equal(on(result, '2026-03-05').decrees.bulwark, 50)
  assert.deepEqual(on(result, '2026-03-04').best, ['tour'])
  // One Great Work stops at 40 however long the day.
  assert.equal(on(result, '2026-03-13').decrees.focus, 40)
  // The Observatory rose on Friday, so Monday is the first day it pays.
  assert.equal(on(result, '2026-03-06').paid.wonders, 0)
  assert.equal(on(result, '2026-03-09').paid.wonders, 5)
  // Two decrees tie on that Monday, and both are named.
  assert.deepEqual(on(result, '2026-03-09').best, ['roads', 'wager'])
  // What happened is kept apart from what a replay would pay.
  assert.deepEqual(on(result, '2026-03-13').was, { tasks: 94, errands: 0, milestones: 0, voyages: 40, turns: 60, other: 0, spent: 0 })
  assert.equal(on(result, '2026-03-06').was.spent, 120)
})

test('proposed numbers change only the replay', () => {
  const usual = { ...rules }
  const now = replay(sample())
  const then = replay(sample(), { proposed: { wager: 20, taskFirst: 12 } })
  assert.deepEqual(rules, usual, 'the game’s rules are put back')
  assert.equal(on(then, '2026-03-02').decrees.wager, 20)
  assert.equal(on(then, '2026-03-02').paid.tasks, on(now, '2026-03-02').paid.tasks + 10)
  assert.deepEqual(on(then, '2026-03-02').best, ['tour'])
  assert.ok(then.best.wager < now.best.wager)

  assert.deepEqual(proposal({ tour: '10', radiant: 2 }), { tour: 10, radiant: 2 })
  for (const bad of [{ grandTour: 5 }, { toString: 1 }, { tour: -1 }, { tour: 'lots' }, { tour: '' }, { tour: null }])
    assert.throws(() => replay(sample(), { proposed: bad }), /no rule called|needs a number/)
  assert.deepEqual(rules, usual)
})

test('a milestone recorded under Open the Gates isn’t paid its bonus twice', () => {
  const usual = replay(sample())
  const save = sample()
  const noon = +new Date(2026, 2, 10, 12)
  save.history.find((e) => e.kind === 'renown').gold += rules.gates
  save.history.unshift({ kind: 'dispatch', title: 'dispatch', time: noon, turn: 1, gold: 10 + rules.gates, project: 'moth' })
  const tuesday = on(replay(save), '2026-03-10')
  assert.equal(tuesday.was.milestones, 40, 'the record is shown as it was')
  assert.equal(tuesday.paid.milestones, on(usual, '2026-03-10').paid.milestones + 10)
  assert.equal(tuesday.decrees.gates, 20)
})

test('One Great Work never pays past its limit', () => {
  const most = (proposed) => Math.max(...replay(sample(), { proposed }).days.map((d) => d.decrees.focus))
  assert.equal(most({ focus: 15 }), 40)
  assert.equal(most({ focus: 15, focusMost: 50 }), 50)
  assert.equal(most({ focusMost: 0 }), 0)
})

test('leaving plans out silences the Wager and the planned bonus', () => {
  const result = replay(sample(), { planned: false })
  assert.equal(result.best.wager, 0)
  assert.equal(result.paid.plan, 0)
})

test('an empty save says so, and the caveat is always printed', () => {
  assert.match(describe({ history: [] }), /nothing to replay/)
  assert.match(describe(sample()), /can’t predict that/)
})

test('the command reads a server save, writes nothing and names no projects', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-replay-'))
  try {
    const save = join(dir, 'save.json'), proposed = join(dir, 'rules.json')
    writeFileSync(save, JSON.stringify({ version: 4, game: sample() }))
    writeFileSync(proposed, JSON.stringify({ tour: 5, wager: 30 }))
    const before = readFileSync(save)
    const run = cli(save, '--rules', proposed, '--set', 'tour=10')
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(readFileSync(save), before)
    // A number on the command line outranks the file.
    assert.match(run.stdout, /tour 15 → 10, wager 60 → 30/)
    for (const name of ['tidepool', 'saltmarsh', 'foxglove', dir]) assert.ok(!run.stdout.includes(name), name)

    writeFileSync(proposed, '[1]')
    for (const [args, says] of [
      [[join(dir, 'missing.json')], /Can’t read/],
      [[proposed], /isn’t a Meridian save/],
      [[save, '--rules', proposed], /needs an object/],
      [[save, '--set', 'tour'], /should look like/],
      [[save, '--set', 'fox=3'], /Choose from: taskFirst/],
      [[save, '--plan', 'maybe'], /full/],
    ]) {
      const failed = cli(...args)
      assert.equal(failed.status, 1)
      assert.match(failed.stderr, says)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('each decree’s rule names the number it pays', () => {
  for (const id of ['harbor', 'roads', 'tour', 'focus', 'wager', 'bulwark', 'gates'])
    assert.match(decrees[id].rule, new RegExp(`\\b${rules[id]}\\b`), id)
  assert.match(decrees.focus.rule, new RegExp(`up to ${rules.focusMost}\\b`))
})
