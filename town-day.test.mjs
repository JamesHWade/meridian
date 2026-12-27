import test from 'node:test'
import assert from 'node:assert/strict'
import { hours, townDay, population, stallOpening } from './public/town-day.mjs'
import { createTownLife, resolveMood } from './public/town-life.mjs'
import { voyageFrame } from './public/square.mjs'
import { chatter } from './public/dialogue.mjs'

function city(festival = false) {
  const life = createTownLife()
  const env = {
    n: 32, festival, mood: 'auto', weather: 'clear',
    profile: { props: ['trees', 'musician', 'gazebo', 'lamps', 'benches', 'sundial', 'cat', 'monument'] },
  }
  function frame(t, dt = 0.05, visit = 0) {
    env.day = townDay(t, festival, visit)
    const trip = voyageFrame(t)
    if (dt) life.step(dt, t, env, trip, true)
    return life.getCrowd(env, t, trip, true, resolveMood(env), env.weather)
  }
  return { env, life, frame }
}

test('the visit clock wraps and the player’s lighting, focus and quiet overrides still win', () => {
  assert.deepEqual(townDay(120), townDay(0))
  assert.deepEqual(townDay(-1), townDay(119))
  for (const hour of hours) {
    const day = townDay(hour.sample)
    assert.equal(resolveMood({ day }), hour.mood)
    assert.equal(resolveMood({ day, mood: 'morning' }), 'morning')
    assert.equal(resolveMood({ day, focusing: true }), 'golden')
    assert.equal(resolveMood({ day, upkeepStage: 'misted' }), 'dusk')
  }
  const sizes = [0, 1, 3, 12, 24, 36].map((n) => population({ n, day: townDay(40) }))
  assert.ok(sizes.every((n, i) => !i || n > sizes[i - 1]))
  assert.ok(population({ n: 36, festival: true, day: townDay(40, true) }) > sizes.at(-1) * 1.4)
})

test('the two stalls open in order, pack up at dusk and stay open for the festival', () => {
  const { frame, env } = city()
  assert.equal(frame(1, 0).filter((p) => p.action === 'hammer').length, 3)
  frame(6, 0)
  assert.equal(stallOpening(env, 'left'), 1)
  assert.ok(stallOpening(env, 'right') < 1)
  const noon = frame(48, 0, 1)
  assert.equal(noon.filter((p) => p.action === 'sell').length, 2)
  assert.deepEqual(frame(48, 0, 1), noon, 'redrawing a paused time leaves every resident in place')
  assert.equal(frame(83, 0, 2).filter((p) => p.waveId === 'east').length, 0)
  const night = frame(106, 0, 3)
  assert.ok(night.some((p) => p.action === 'lantern'))
  assert.ok(night.length < noon.length / 2)
  assert.equal(stallOpening(env, 'left'), 0)
  assert.equal(stallOpening(env, 'right'), 0)
  const festival = city(true).frame(106, 0)
  assert.ok(festival.length > noon.length)
  assert.equal(festival.filter((p) => p.action === 'sell').length, 2)
})

test('residents stock the market, leave and arrive together, take shelter and walk home', () => {
  const { env, life, frame } = city()
  const trips = new Set()
  const arrived = new Set()
  let carried = false, sheltered = false, returning = false, noon, rain = false
  for (let i = 0; i < 2400; i++) {
    const t = i / 20
    env.weather = t >= 30 && t < 76 ? 'rain' : 'clear'
    const crowd = frame(t)
    if (t === 50) noon = crowd.length
    if (t < 24 && crowd.some((p) => p.action === 'carry')) carried = true
    if (crowd.some((p) => p.umbrella)) rain = true
    if (t > 76 && crowd.some((p) => p.destination === 'home' && p.walking)) returning = true
    for (const a of life.agents) {
      if (!a.cell) continue
      if (a.goal?.seat?.shelter && a.state === 'pause' && env.weather === 'rain') {
        assert.equal(crowd.find((p) => p.waveId === a.id).umbrella, false)
        sheltered = true
      }
      const b = life.agents[a.friend]
      if (!b?.cell || a.id > b.id || Math.hypot(a.x - b.x, a.y - b.y) > 54) continue
      if (!a.goal || a.goal.kind !== b.goal?.kind) continue
      const trip = a.id + '/' + a.outing
      if (a.next && b.next) trips.add(trip)
      if (trips.has(trip) && a.state === 'pause' && b.state === 'pause') arrived.add(a.id)
    }
  }
  assert.ok(arrived.size > 1, 'several pairs finished a walk together')
  assert.ok(carried && rain && sheltered && returning)
  assert.ok(life.agents.filter((a) => a.cell).length < noon * 0.6)
})

test('a crowded festival keeps moving for the whole day and leaves the cart lane free', () => {
  const { env, frame } = city(true)
  env.n = 42
  for (let i = 0; i < 1200; i++) {
    const people = frame(i / 10, 0.1)
    if (i % 100 === 0 && i > 0) assert.ok(people.filter((p) => p.walking).length >= 5)
    for (const p of people) {
      assert.ok(p.y < 430 || p.x < 668 || p.x > 984)
      assert.ok(p.y <= 610, 'the last row stays on the paving')
    }
  }
})

test('companions talk about their shared destination', () => {
  const [greeting, response] = chatter(1, { walking: true, friend: 3, destination: 'fountain' }, {})
  assert.match(greeting, /coin/)
  assert.match(response, /wish/)
})
