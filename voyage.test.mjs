import test from 'node:test'
import assert from 'node:assert/strict'
import { charted, embark, voyage, sail, steer, islands } from './public/voyage.mjs'
import { DAY } from './public/errands.mjs'

function world(n) {
  return {
    turn: 1,
    gold: 25,
    history: Array.from({ length: n }, (_, task) => ({ kind: 'complete', task })),
  }
}
test('empty horizon, insufficient funds, and locked courses are safe', () => {
  const g = world(0)
  assert.equal(steer(g, 5), false)
  assert.deepEqual(sail(g), [])
  assert.deepEqual(sail(g, true), [1])
  assert.equal(g.gold, 10)
  assert.equal(voyage(g).miles, 0)
  assert.deepEqual(sail(g, true), [])
  assert.equal(g.gold, 10)
})
test('automatic crossings have no form to submit and reloading cannot pay twice', () => {
  const g = world(18)
  assert.deepEqual(sail(g), [1, 2])
  assert.equal(voyage(g).miles, 10)
  assert.equal(voyage(g).price, 20)
  assert.deepEqual(sail(g), [])
  assert.equal(g.gold, 40)
  assert.deepEqual(sail(g, true), [3])
  assert.equal(g.gold, 40)
  assert.equal(voyage(g).miles, 0)
})
test('chosen route persists through reload, spare distance carries and multiple islands can open', () => {
  let g = world(4)
  assert.equal(steer(g, 2), true)
  g = structuredClone(g)
  assert.equal(voyage(g).target, 2)
  g.history.push(...world(3).history)
  assert.deepEqual(sail(g), [2])
  assert.equal(voyage(g).miles, 1)
  assert.equal(steer(g, 4), true)
  g.history.push(...world(150).history)
  assert.deepEqual(sail(g), [4, 1, 3, 5, 6])
  assert.equal(voyage(g).ports.size, islands.length)
  assert.equal(steer(g, 1), false)
  assert.deepEqual(sail(g, true), [])
})

test('a charted sea can be sailed again, and then follows city-days instead of volume', () => {
  const g = world(0)
  assert.equal(embark(g), false)
  g.history = world(200).history
  sail(g)
  assert.ok(charted(g))
  const before = g.gold
  assert.ok(embark(g))
  assert.equal(embark(g), false, 'one voyage at a time')
  assert.deepEqual([voyage(g).lap, voyage(g).miles, voyage(g).ports.size], [2, 0, 1])
  assert.deepEqual(sail(g), [], 'leagues from the first voyage stay there')

  // Forty completions in one city on one day are one league.
  const start = Date.parse('2026-12-21T12:00:00')
  const finish = (project, day, n = 1) => {
    for (let k = 0; k < n; k++)
      g.history.unshift({ kind: 'complete', task: project + day + k, project, time: start + day * DAY })
  }
  finish('a', 0, 40)
  assert.equal(voyage(g).miles, 1)
  assert.deepEqual(sail(g), [])
  finish('b', 0)
  assert.deepEqual(sail(g), [1])
  assert.equal(g.gold - before, islands[1].loot * 10)
  assert.equal(g.history[0].lap, 2)
  assert.match(g.history[0].title, /^Returned to/)
  assert.deepEqual(sail(g), [], 'landfall pays once')
  assert.equal(voyage(g).miles, 0)

  // Buying the way there always costs more than it brings back.
  for (const n of voyage(g).available) {
    g.course = n
    const { price, loot } = voyage(g)
    assert.ok(price > loot(n))
  }
})
