import assert from 'node:assert/strict'
import test from 'node:test'
import { marketFrame, voyageLength } from './public/quay.mjs'
import { voyageFrame } from './public/square.mjs'
import { freightFor } from './public/town.mjs'
import { createTownLife } from './public/town-life.mjs'
import { framing } from './public/town-camera.mjs'

const gap = (a, b) => Math.hypot(b.x - a.x, b.y - a.y)

test('the same crate follows the deck, sling, barrow and counter in both directions', () => {
  for (const incoming of [true, false]) {
    for (const lap of [0, 1, 2]) {
      const frame = (t) => marketFrame(voyageFrame(lap * voyageLength + t), incoming)
      const stages = new Set()
      let prev = frame(0)
      for (let i = 1; i < voyageLength * 60; i++) {
        const next = frame(i / 60)
        stages.add(next.crate.on)
        // The fastest motion is the incoming hull at the edge of the bay.
        assert.ok(gap(prev.crate, next.crate) < 4, 'jump at frame ' + i)
        assert.ok(gap(prev.cart, next.cart) < 1.5)
        assert.ok(gap(prev.goods, next.goods) < 4)
        if (next.crate.on === 'hook') assert.equal(next.crate.x, next.hook.x)
        if (next.crate.on === 'cart') assert.equal(next.crate.x, next.cart.x)
        prev = next
      }
      const route = ['ship', 'hook', 'cart', 'vendor', 'stall']
      assert.deepEqual([...stages], incoming ? route : route.reverse())
      for (const boundary of [9, 12, 16.8, 18.1]) {
        const t = incoming ? boundary : voyageLength - boundary
        const left = frame(t - 0.0001)
        const right = frame(t + 0.0001)
        assert.ok(gap(left.crate, right.crate) < 0.002, 'supports meet at ' + boundary)
      }
      assert.equal(prev.payment, incoming ? 1 : 0)
      assert.equal(prev.sale, incoming ? 1 : 0)
      assert.ok(gap(prev.cart, frame(0).cart) < 0.001)
    }
  }
})

test('pausing, resuming or revisiting samples the same pose without pending timers', () => {
  const sample = (s) => marketFrame(voyageFrame(s), true)
  for (const time of [7.8, 9.5, 13.7, 15.7, 17.4, 19.6, 21.5]) {
    const now = sample(time)
    sample(time + 1000)
    assert.deepEqual(sample(time), now)
  }
  assert.ok(sample(13.7).cart.moving && sample(13.7).cart.rear)
  assert.ok(sample(15.7).cart.moving && !sample(15.7).cart.rear)
  assert.equal(sample(18).sale, 0)
  assert.ok(sample(19.6).sale > 0 && sample(19.6).payment > 0)
  assert.equal(sample(20.5).sale, 1)
  // Odd laps flip the hull so the crate sits on the port-side cargo deck rather than the canopy.
  const evenShip = voyageFrame(5)
  const oddShip = voyageFrame(voyageLength + 5)
  assert.ok(marketFrame(evenShip, true).crate.x > evenShip.x)
  assert.ok(marketFrame(oddShip, true).crate.x < oddShip.x)
})

test('trade starts at nine deeds and uses the sender’s ware, including a reordered export', () => {
  const game = { cities: { inkwell: { ware: 'Silk' }, tidepool: { ware: 'Blown glass' } } }
  const routes = [{ from: 'inkwell', to: 'tidepool' }, { from: 'tidepool', to: 'inkwell' }]
  const model = { id: 'tidepool', n: 9, routes }
  const trip = voyageFrame(10)
  assert.equal(freightFor({ ...model, n: 8 }, game, trip), undefined)
  assert.equal(freightFor({ ...model, routes: [] }, game, trip), undefined)
  assert.deepEqual(freightFor(model, game, trip), { route: routes[0], ware: 'Silk', cell: 3, incoming: true })
  const outbound = { route: routes[1], ware: 'Blown glass', cell: 1, incoming: false }
  assert.deepEqual(freightFor(model, game, voyageFrame(33)), outbound)
  assert.deepEqual(freightFor({ ...model, routes: [...routes].reverse() }, game, voyageFrame(33), 1), outbound)
})

test('the whole handoff stays inside the portrait harbor view', () => {
  const view = framing(390, 690, 1.5, 836, 690)
  for (let i = 8 * 60; i <= 21 * 60; i++) {
    const scene = marketFrame(voyageFrame(i / 60), true)
    for (const point of [scene.goods, scene.crate, scene.cart]) {
      assert.ok(Math.abs(point.x - view.x) * view.sx + 24 < view.w / 2)
      assert.ok(Math.abs(point.y - view.y) * view.sy + 44 < view.h / 2)
    }
  }
})

test('strollers leave the cart lane clear across successive voyages', () => {
  const life = createTownLife()
  const env = { n: 36, profile: { props: [] } }
  for (let i = 0; i < 90 * 30; i++) {
    const t = i / 30
    const trip = voyageFrame(t)
    life.step(1 / 30, t, env, trip, true)
    for (const p of life.getCrowd(env, t, trip, true, 'day', 'clear')) {
      assert.ok(p.x < 668 || p.x > 984 || p.y < 430, 'pedestrian in the working lane at ' + t)
    }
  }
})
