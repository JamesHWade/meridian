import test from 'node:test'
import assert from 'node:assert/strict'
import { streets } from './public/streets.mjs'
import { createTownLife } from './public/town-life.mjs'
import { voyageFrame } from './public/square.mjs'

const furnished = { n: 32, profile: { props: ['trees', 'gazebo', 'benches', 'lamps', 'sundial', 'cat', 'musician'] } }

test('a clear crossing stays straight in either direction, while a moved tree changes the route', () => {
  const from = { x: 440, y: 462 }, to = { x: 1210, y: 462 }
  for (const [left, right] of [[from, to], [to, from]]) {
    const empty = streets({ n: 28 }, false)
    const direct = empty.path(empty.nearest(left), empty.nearest(right))
    assert.equal(direct.length, 35)
    assert.ok(direct.every((p) => p.y === 462))
    for (const [position, x] of [['west-plaza', 642], ['east-plaza', 1030]]) {
      const plan = streets({ n: 28, profile: { props: ['trees'], layout: { trees: position } } }, false)
      const path = plan.path(plan.nearest(left), plan.nearest(right))
      assert.equal(path.at(-1).x, right.x)
      for (const p of path) assert.ok(Math.abs(p.x - x) > 23 || Math.abs(p.y - 468) > 16)
    }
  }
})

test('the central crossing stays open above a working freight lane', () => {
  const s = streets(furnished, true)
  const route = s.path(s.nearest({ x: 412, y: 564 }), s.nearest({ x: 1242, y: 556 }))
  assert.ok(route.length > 32)
  for (const p of route) {
    assert.ok(p.y < 430 || p.x < 668 || p.x > 984)
    assert.ok(p.y >= 380 || Math.abs(p.x - 836) > 66)
    assert.ok(Math.abs(p.x - 1030) > 55 || Math.abs(p.y - 468) > 20)
  }
  for (const seat of s.seats) assert.equal(seat.links.length, 1)
})

test('walkers cannot swap places or cross the same diagonal until the other person clears it', () => {
  const s = streets({ n: 28 }, false)
  const cell = (x, y) => s.nearest({ x, y }, false)
  const a = cell(506, 462), b = cell(528, 478), c = cell(528, 462), d = cell(506, 478)
  a.owner = 'left'
  assert.ok(s.reserve(a, b, 'left'))
  assert.ok(!s.reserve(b, a, 'right'))
  assert.ok(!s.reserve(c, d, 'other'))
  s.release(a, b)
  assert.ok(s.reserve(c, d, 'other'))
})

test('foot traffic clears both stalls, fountain and neighbors while the occupied square changes', () => {
  const life = createTownLife()
  const env = { ...furnished, scenes: [] }
  const moved = new Set()
  for (let frame = 0; frame < 1800; frame++) {
    if (frame === 800) env.profile = { ...env.profile, layout: { gazebo: 'west-plaza', trees: 'east-plaza' } }
    if (frame === 1260) env.scenes = [{ kind: 'repair' }]
    const time = frame / 20
    life.step(1 / 20, time, env, voyageFrame(time), false)
    for (const a of life.agents) {
      if (a.next) moved.add(a.id)
      assert.ok(a.y >= 380 || Math.abs(a.x - 836) > 58)
      assert.ok(a.y < 481 || a.y > 566 || (a.x > 383 && a.x < 1284))
      for (const b of life.agents) {
        if (a.id >= b.id) continue
        assert.ok((a.x - b.x) ** 2 + (a.y - b.y) ** 2 > 11 ** 2, 'walkers collided at ' + time)
      }
    }
  }
  assert.equal(moved.size, life.agents.length)
})

test('walkers keep their appearance and turn and step with the paving they actually cross', () => {
  const life = createTownLife()
  const crowd = (time) => life.getCrowd(furnished, time, null, false, 'day', 'clear')
  const residents = new Map(crowd(0).filter((p) => Number.isInteger(p.waveId)).map((p) => [p.waveId, p.variant]))
  assert.ok(new Set(residents.values()).size > 6)
  const seen = new Set()
  for (let frame = 1; frame <= 160; frame++) {
    const time = frame / 20
    const before = life.agents.map(({ x, y, distance }) => ({ x, y, distance }))
    life.step(0.05, time, furnished)
    for (const p of crowd(time)) {
      if (!residents.has(p.waveId)) continue
      const a = life.agents[p.waveId], prev = before[p.waveId]
      assert.equal(p.variant, residents.get(p.waveId))
      if (!p.walking) continue
      const depth = Math.sign(a.next.y - a.y)
      seen.add(depth)
      assert.equal(p.depth, depth)
      if (a.next.x !== a.x) assert.equal(p.facing, Math.sign(a.next.x - a.x))
      if (Math.hypot(a.x - prev.x, a.y - prev.y) > 0) {
        assert.ok(p.distance > prev.distance)
        assert.ok(p.distance - prev.distance <= a.speed * 0.05 + 1e-8)
      }
    }
  }
  assert.deepEqual(seen, new Set([-1, 0, 1]))
})

test('waving and cheering walkers pause on the cobbles instead of sliding with planted feet', () => {
  const life = createTownLife()
  const crowd = (time) => life.getCrowd(furnished, time, null, false, 'day', 'clear')
  for (let frame = 0; frame < 80; frame++) life.step(0.05, frame / 20, furnished)
  const tapped = crowd(4).find((p) => p.walking && Number.isInteger(p.waveId))
  assert.ok(tapped)
  const walker = life.agents[tapped.waveId]
  const atWave = [walker.x, walker.y, walker.distance]
  life.wavePerson(tapped.waveId, tapped.x, tapped.y, 4)
  for (let frame = 1; frame <= 20; frame++) life.step(0.05, 4 + frame / 20, furnished)
  assert.deepEqual([walker.x, walker.y, walker.distance], atWave, 'tapped walker stops while waving')
  const waving = crowd(5).find((p) => p.waveId === tapped.waveId)
  assert.equal(waving.action, 'wave')
  assert.equal(waving.walking, false)
  for (let frame = 1; frame <= 50; frame++) life.step(0.05, 5 + frame / 20, furnished)
  assert.ok(walker.distance > atWave[2], 'walker resumes after waving finishes')

  const movers = life.agents.filter((a) => a.next && a.x > 360 && a.x < 1300)
  assert.ok(movers.length > 0)
  const beforeCheer = movers.map((a) => [a.x, a.y, a.distance])
  life.celebrate(8)
  for (let frame = 1; frame <= 20; frame++) life.step(0.05, 8 + frame / 20, furnished)
  assert.deepEqual(movers.map((a) => [a.x, a.y, a.distance]), beforeCheer, 'cheering walkers stop while celebrating')
  for (let frame = 1; frame <= 90; frame++) life.step(0.05, 9 + frame / 20, furnished)
  assert.ok(movers.some((a, i) => a.distance > beforeCheer[i][2]), 'walkers resume after cheering finishes')
})

test('startled pigeons take off from ground level and glide smoothly back to touchdown', () => {
  const life = createTownLife()
  const bird = life.pigeons[0]
  life.hover(bird.x, bird.y, 1, furnished)
  assert.equal(bird.flying, true)
  assert.equal(bird.timer, 0)
  assert.equal(bird.lift, 0)
  let prev = { x: bird.x, y: bird.y, lift: bird.lift }
  for (let i = 1; i <= 45; i++) {
    life.step(0.05, 1 + i * 0.05, furnished)
    assert.ok(Math.hypot(bird.x - prev.x, bird.y - prev.y) < 35, 'no landing teleport jump at step ' + i)
    assert.ok(Math.abs(bird.lift - prev.lift) < 20, 'smooth lift curve at step ' + i)
    prev = { x: bird.x, y: bird.y, lift: bird.lift }
  }
  assert.equal(bird.flying, false)
  assert.equal(bird.lift, 0)
})
