import test from 'node:test'
import assert from 'node:assert/strict'
import { envoys } from './public/handoff.mjs'
import { site } from './public/cities.mjs'
import { plots } from './public/square.mjs'
import { createTownLife } from './public/town-life.mjs'
import { terrace } from './public/town-sites.mjs'
import { observeSessions, workScenes, workParty } from './public/town-work.mjs'
import { pins } from './fixtures.mjs'

const now = Date.UTC(2026, 0, 15, 14)
const checkedAt = now / 1000
const task = { id: 'a', project: 'mill', title: 'Raise the roof', status: 'todo' }
const game = { envoys: { a: { project: 'mill', thread: 'first', mode: 'build', at: now - 90000 } } }
const tasks = new Map([[task.id, task]])
const errands = ['ci', 'conflicts', 'quiet'].map((kind) => ({ kind, title: kind, id: 'fix-' + kind, status: 'todo' }))
const github = {
  checkedAt,
  ci: { state: 'FAILURE' },
  reviewDuties: [{ number: 1, draft: true }, { number: 7, url: 'https://example.org' }],
  releases: { latest: { tag: 'rc/2', at: new Date(now - 30000).toISOString() } },
}
function scenes(data, reports = new Map(), at = now) {
  return workScenes({ repo: 'forge/mill', errands, envoys: envoys(game, tasks, reports), reports, ...data }, at)
}
const kinds = (list) => list.map((s) => s.kind)

test('the two most urgent groups open real work and yield the square on the next check', () => {
  const reports = new Map([['first', { status: 'running', observedAt: now }]])
  const busy = scenes({ github }, reports)
  assert.deepEqual(kinds(busy), ['repair', 'review'])
  assert.equal(busy[0].id, 'fix-ci')
  assert.equal(busy[1].href, 'https://github.com/forge/mill/pull/7')
  const fixed = { ...github, ci: { state: 'SUCCESS' } }
  assert.deepEqual(kinds(scenes({ github: fixed }, reports)), ['review', 'build'])
  const [build, parade] = scenes({ github: { ...fixed, reviewDuties: [] } }, reports)
  assert.equal(build.act, 'envoy')
  assert.equal(build.id, 'a')
  assert.equal(parade.href, 'https://github.com/forge/mill/releases/tag/rc%2F2')
  assert.equal(errands[0].status, 'todo', 'the projection cannot resolve an errand')
})

test('missing, expired and partially unread observations cannot revive cached work', () => {
  assert.deepEqual(scenes({}), [])
  for (const extra of [{ checkedAt: checkedAt - 3601 }, { checkedAt: checkedAt + 1 }, { error: 'offline' }])
    assert.deepEqual(scenes({ github: { ...github, ...extra } }), [])
  assert.deepEqual(kinds(scenes({ github: { ...github, unread: ['reviewDuties'] } })), ['repair', 'parade'])
  assert.deepEqual(scenes({ github, repo: 'forge/..', errands: [] }), [])
  assert.deepEqual(scenes({ github, repo: 'https://example.org/project', errands: [] }), [])
  const old = { tag: 'v1', at: new Date(now - 86400001).toISOString() }
  assert.deepEqual(scenes({ github: { checkedAt, releases: { latest: old } } }), [])
  const local = { at: checkedAt, conflicts: { count: 1 } }
  assert.equal(scenes({ local, github })[0].id, 'fix-conflicts')
  assert.deepEqual(scenes({ local: { ...local, at: checkedAt - 1801 } }), [])
  assert.deepEqual(scenes({ local, errands: [{ ...errands[1], status: 'done' }] }), [])
})

test('dispatch alone is not evidence of work and an incomplete poll preserves the review desk', () => {
  const reports = new Map([['first', { status: 'running' }]])
  const asked = [{ thread: 'first' }]
  assert.deepEqual(scenes({}, reports), [])
  observeSessions(reports, asked, { first: { status: 'running' } }, now)
  const crew = scenes({}, reports)
  assert.deepEqual(kinds(crew), ['build'])
  assert.deepEqual(scenes({}, reports, now + 110000), crew)
  assert.deepEqual(scenes({}, reports, now + 120001), [])
  observeSessions(reports, [{ thread: 'second' }], {}, now)
  assert.deepEqual(scenes({}, reports), crew)
  for (const state of [null, {}, { first: { status: 'idle' } }, { first: { status: 'running', waiting: true } },
    { first: { status: 'running', missing: true } }, { first: { status: 'unknown' } }]) {
    observeSessions(reports, asked, { first: { status: 'running' } }, now)
    observeSessions(reports, asked, state, now)
    assert.deepEqual(scenes({}, reports), [])
    if (!state?.first) assert.equal(reports.get('first').status, 'running')
  }
})

test('crews stay on the paving and share the city clock at every stage', () => {
  for (const id of pins.flat()) {
    const place = site({ pins }, id)
    for (const n of [0, 3, 4, 6, 12, 36]) {
      const land = plots(place, n)
      const { pad } = terrace(place)
      for (const pair of [['repair', 'build'], ['review', 'build'], ['review', 'parade']]) {
        const groups = pair.map((kind) => ({ kind }))
        const at = (t) => workParty(groups, land, pad, t)
        const first = at(0)
        assert.deepEqual(first, at(0))
        for (const t of [0, 3, 7, 11]) {
          const { people, stations } = at(t)
          for (const p of people) {
            assert.ok(p.y > pad && p.y < 555 && p.x > 510 && p.x < 1120)
            assert.ok(groups.includes(p.work))
          }
          for (const s of stations) {
            assert.equal(s.y, pad + 69)
            assert.ok(Math.abs(s.x - 836) > 118)
            const workers = people.filter((p) => p.work === s.work)
            if (s.work.kind === 'build') assert.equal(workers[0].y, s.y - 34)
            else assert.ok(workers[0].x < s.x && workers[1].x > s.x)
          }
        }
        assert.notDeepEqual(at(4).people.map((p) => p.x), first.people.map((p) => p.x))
      }
    }
  }
  const survey = workParty([{ kind: 'build', scout: true }], [], 375, 0)
  assert.equal(survey.stations.length, 0)
  assert.equal(survey.people[0].action, 'sketch')
  assert.equal(survey.people[0].walking, false)
  const movingSurvey = workParty([{ kind: 'build', scout: true }], [], 375, 4)
  assert.equal(movingSurvey.people[0].action, 'walk')
  assert.equal(movingSurvey.people[0].walking, true)
  const carrierAt = (t) => workParty([{ kind: 'build' }], [], 375, t).people[1]
  assert.equal(carrierAt(0).walking, false)
  const carrying = [2, 4, 6, 8].map(carrierAt).find((p) => p.action === 'carry')
  assert.ok(carrying?.walking, 'the patrolling crate carrier marks itself walking')
})

test('only the tapped resident waves and the watch leaves a quieter square', () => {
  const life = createTownLife()
  const env = { n: 36, profile: { props: [] } }
  const crowd = (time) => life.getCrowd(env, time, null, false, 'day', 'clear')
  const ordinary = crowd(0)
  const walker = ordinary.find((p) => p.waveId === 0)
  assert.ok(ordinary.some((p) => p.waveId !== 0 && p.variant === walker.variant))
  for (const [id, time] of [[0, 1], ['west', 6]]) {
    life.wavePerson(id, walker.x, walker.y, time)
    assert.deepEqual(crowd(time + 1).filter((p) => p.action === 'wave').map((p) => p.waveId), [id])
    assert.ok(crowd(time + 3).every((p) => p.action !== 'wave'))
  }
  const data = { stage: 'misted', local: { at: checkedAt } }
  assert.deepEqual(scenes({ ...data, local: { error: 'missing', at: checkedAt } }), [])
  env.scenes = scenes(data)
  assert.deepEqual(kinds(env.scenes), ['watch'])
  assert.equal(env.scenes[0].id, 'fix-quiet')
  assert.ok(crowd(11).length < ordinary.length / 2)
  const { people } = workParty(env.scenes, [], 375, 0)
  assert.equal(people[0].action, 'lantern')
  env.scenes = scenes({ ...data, stage: 'lit' })
  assert.equal(crowd(12).length, ordinary.length)
})

test('the staging follows the free side of a furnished plaza without moving the player’s props', () => {
  const groups = [{ kind: 'repair' }, { kind: 'build' }]
  const staging = (profile) => workParty(groups, [], 375, 0, profile).stations.map((s) => s.y)
  assert.deepEqual(staging({ props: ['trees'] }), [444, 544])
  assert.deepEqual(staging({ props: ['trees'], layout: { trees: 'east-plaza' } }), [544, 444])
  assert.deepEqual(staging({ props: ['trees', 'gazebo'] }), [544, 544])
  assert.deepEqual(staging({ props: ['trees'], layout: { trees: 'west-quay' } }), [444, 444])
})
