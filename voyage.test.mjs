import test from 'node:test'
import assert from 'node:assert/strict'
import { voyage, sail, steer, islands } from './public/voyage.mjs'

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
