import test from 'node:test'
import assert from 'node:assert/strict'
import { changes, lastDay, snapshot } from './public/visits.mjs'

const completion = (project, task, time, extra = {}) => ({
  kind: 'complete',
  project,
  task,
  time,
  title: `Title for ${task}`,
  ...extra,
})

test('snapshot is a JSON-safe, title-free set of unique task identities by project', () => {
  const game = {
    history: [
      completion('__proto__', 'z', 200),
      completion('__proto__', 'a', 100),
      completion('__proto__', 'a', 300, { title: 'reopened copy' }),
      completion('alpha', 'two', 10),
      completion('alpha', 'one', 20),
      { kind: 'build', project: 'alpha', task: 'ignored', time: 500 },
    ],
  }
  const result = snapshot(game)

  assert.deepEqual(result, {
    projects: [
      { project: '__proto__', completions: ['a', 'z'] },
      { project: 'alpha', completions: ['one', 'two'] },
    ],
  })
  assert.equal(Object.getPrototypeOf(result), Object.prototype)
  assert.doesNotThrow(() => JSON.stringify(result))
  assert.doesNotMatch(JSON.stringify(result), /Title|time|kind/)
})

test('changes uses stable identities, reports growth, and orders events newest first', () => {
  const baselineGame = {
    history: [completion('alpha', 'old', 100), completion('beta', 'kept', 200)],
  }
  const baseline = snapshot(baselineGame)
  const game = {
    history: [
      completion('beta', 'newer', 500),
      completion('alpha', 'newest', 900),
      completion('alpha', 'middle', 700),
      completion('alpha', 'old', 100),
      completion('beta', 'kept', 200),
    ],
  }

  assert.deepEqual(
    changes(game, baseline).map(({ project, before, after, events }) => ({
      project,
      before,
      after,
      tasks: events.map((event) => event.task),
    })),
    [
      { project: 'alpha', before: 1, after: 3, tasks: ['newest', 'middle'] },
      { project: 'beta', before: 1, after: 2, tasks: ['newer'] },
    ],
  )
})

test('null or malformed baselines are safe, while an actual empty snapshot is meaningful', () => {
  const game = { history: [completion('alpha', 'one', 100)] }
  assert.deepEqual(changes(game, null), [])
  assert.deepEqual(changes(game, undefined), [])
  assert.deepEqual(changes(game, {}), [])
  assert.deepEqual(changes(game, { projects: [{ project: 'alpha' }] }), [])
  assert.deepEqual(
    changes(game, { projects: [] }).map((change) => change.project),
    ['alpha'],
  )
})

test('duplicate completion and reopen records do not create another growth tick', () => {
  const old = completion('alpha', 'task', 100)
  const reopened = completion('alpha', 'task', 900, { gold: 0 })
  const game = { history: [reopened, old] }
  assert.deepEqual(snapshot(game), { projects: [{ project: 'alpha', completions: ['task'] }] })
  assert.deepEqual(
    changes(game, { projects: [] }).map((change) => change.events.map((event) => event.task)),
    [['task']],
  )
  assert.deepEqual(changes(game, snapshot({ history: [old] })), [])
})

test('linked tasks remain one completion and partial timestamps stay safe', () => {
  const game = {
    history: [
      completion('alpha', 'pr:7', 800, { links: ['local:one', 'local:two'] }),
      completion('alpha', 'missing-time'),
      completion('alpha', 'bad-time', 'not a date'),
    ],
  }
  const baseline = { projects: [{ project: 'alpha', completions: ['pr:7'] }] }
  const result = changes(game, baseline)
  assert.equal(result.length, 1)
  assert.equal(result[0].before, 1)
  assert.equal(result[0].after, 3)
  assert.deepEqual(
    result[0].events.map((event) => event.task),
    ['bad-time', 'missing-time'],
  )
})

test('lastDay creates a real old-work baseline and handles out-of-order arrivals', () => {
  const now = 10 * 24 * 60 * 60 * 1000
  const game = {
    history: [
      completion('alpha', 'recent-late', now - 1),
      completion('alpha', 'old', now - 3 * 24 * 60 * 60 * 1000),
      completion('beta', 'edge', now - 24 * 60 * 60 * 1000),
      completion('beta', 'recent-early', now - 2),
      completion('beta', 'unknown-time'),
    ],
  }
  const baseline = lastDay(game, now)
  assert.deepEqual(baseline, {
    projects: [
      { project: 'alpha', completions: ['old'] },
      { project: 'beta', completions: ['unknown-time'] },
    ],
  })
  assert.deepEqual(
    changes(game, baseline).map((change) => ({
      project: change.project,
      before: change.before,
      after: change.after,
      tasks: change.events.map((event) => event.task),
    })),
    [
      { project: 'beta', before: 1, after: 3, tasks: ['recent-early', 'edge'] },
      { project: 'alpha', before: 1, after: 2, tasks: ['recent-late'] },
    ],
  )
})

test('lastDay with no old work returns the valid empty snapshot', () => {
  const now = 1_000_000
  const game = { history: [completion('alpha', 'new', now - 1)] }
  assert.deepEqual(lastDay(game, now), { projects: [] })
  assert.deepEqual(
    changes(game, lastDay(game, now)).map((change) => change.after),
    [1],
  )
})
