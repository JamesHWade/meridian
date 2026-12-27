import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { brief, reviewBrief, scoutBrief } from './public/brief.mjs'
import { buildFrom, draftError } from './public/sessions.mjs'
import { envoys, finishLine, handoff, phase, returnVerified, returnedErrands, send, yours } from './public/handoff.mjs'

const checks = [{ text: 'The export opens in Excel', done: false }]
const lane = (fields) => handoff({ source: 'github', title: 'Add an export', ...fields }).lane

function setup(fields = {}) {
  const inventory = {
    projects: [
      { id: 'port', name: 'Port', path: 'lab/port', repo: 'owner/port' },
      { id: 'cove', name: 'Cove', path: 'lab/cove' },
    ],
    tasks: ['1', '2', '3'].map((n) => ({
      id: 'gh:owner/port#' + n,
      project: 'port',
      source: 'github',
      title: 'Add export ' + n,
      ref: '#' + n,
      url: 'https://github.com/owner/port/issues/' + n,
      status: 'todo',
      blockedBy: [],
      requires: '',
      checklist: [],
      ...fields,
    })),
  }
  const game = G.initial(inventory)
  const list = () => G.catalog(inventory, game)
  const task = (n) => list().tasks.get('gh:owner/port#' + n)
  return { game, inventory, list, task }
}

test('the lane follows what is missing, and labels a person set come first', () => {
  assert.equal(lane({ checklist: checks }), 'send')
  assert.equal(lane({ role: 'ready-for-agent' }), 'send')
  assert.equal(lane({ role: 'ready-for-human', checklist: checks }), 'self')
  assert.equal(lane({ role: 'needs-info' }), 'self')
  assert.equal(lane({ role: 'needs-triage' }), 'scout')
  assert.equal(lane({}), 'send')
  for (const title of ['Decide how exports work', 'Investigate slow loads', 'Should we drop CSV?', 'Is this still used?'])
    assert.equal(lane({ title }), 'scout', title)
  // A finish line answers the question the title asks.
  assert.equal(lane({ title: 'Investigate slow loads', checklist: checks }), 'send')
  assert.equal(handoff({ source: 'errand', kind: 'loose' }).lane, 'send')
  assert.equal(handoff({ source: 'errand', kind: 'beacon' }).lane, 'self')
})

test('a finish line is read from the last heading a scout wrote, not from examples above it', () => {
  const report = [
    'The issue has a list:', '- [ ] an old item', '', '## Finish line', '- [ ] `npm test` passes',
    '* [x] The export opens in Excel', '- a plain bullet', '',
  ].join('\n')
  assert.deepEqual(finishLine(report), ['`npm test` passes', 'The export opens in Excel'])
  assert.deepEqual(finishLine('**Finish line**\n- [ ] One'), ['One'])
  assert.deepEqual(finishLine('No list here'), [])
  assert.deepEqual(finishLine(), [])
})

test('sent work is followed by thread, sorted by what needs you, and never suggested again', () => {
  const { game, list, task } = setup()
  for (const [n, at] of [['1', 1], ['2', 2], ['3', 3]]) send(game, task(n), { thread: 't' + n, mode: 'build', now: at })
  // The save holds where the work went, and nothing that was said.
  assert.deepEqual(game.envoys['gh:owner/port#1'], { thread: 't1', project: 'port', mode: 'build', at: 1 })
  const reports = new Map([
    ['t1', { status: 'running' }],
    ['t2', { status: 'idle', pull: { number: 7 } }],
    ['t3', { status: 'running', waiting: true }],
  ])
  const team = envoys(game, list().tasks, reports)
  assert.deepEqual(team.map((e) => [e.thread, e.phase]), [['t3', 'asking'], ['t2', 'back'], ['t1', 'working']])
  assert.equal(team[1].pull.number, 7)
  assert.equal(yours(team), 2)
  assert.deepEqual(G.suggest(game, list().tasks), [])

  // Finishing or shelving the task ends the errand. A failed run stays yours.
  G.complete(game, task('2'))
  G.change(game, task('3'), { archived: true })
  assert.deepEqual(Object.keys(game.envoys), ['gh:owner/port#1'])
  assert.equal(phase({ status: 'failed' }), 'failed')
  assert.equal(phase({ missing: true }), 'lost')
  assert.equal(phase(undefined), 'sent')
})

test('the turn moves on to work you can start while an agent has the rest', () => {
  const { game, list, task } = setup()
  G.plan(game, task('1'))
  G.plan(game, task('2'))
  assert.equal(G.nextMove(game, list().tasks).id, task('1').id)
  send(game, task('1'), { thread: 't', mode: 'build' })
  assert.equal(G.nextMove(game, list().tasks).id, task('2').id)
  assert.equal(game.plan.length, 2, 'sent work keeps its place in the plan')
})

test('a brief points to the whole issue and says how the work comes back', () => {
  const { list, task } = setup()
  const { projects, tasks } = list()
  const text = brief(task('2'), projects, tasks)
  assert.match(text, /gh issue view 2 --repo owner\/port --comments/)
  assert.match(text, /one draft pull request/)
  assert.match(text, /"Closes #2"/)
  assert.match(text, /Leave the merge to me/)
  assert.match(text, /Finish line: none was written down/)
  assert.doesNotMatch(brief({ ...task('2'), checklist: checks }, projects, tasks), /none was written down/)

  // Other people's repositories and private checkouts get no pull request.
  assert.match(brief(task('2'), projects, tasks, null, { guest: true }), /do not push or open a pull request/)
  assert.doesNotMatch(brief({ ...task('2'), project: 'cove', source: 'manual' }, projects, tasks), /pull request/)
  // Work that can't start asks for nothing back.
  assert.doesNotMatch(brief({ ...task('2'), status: 'blocked' }, projects, tasks), /Deliver:/)
})

test('scouts and reviewers only read, and a builder starts from what the scout settled', () => {
  const { list, task } = setup()
  const { projects, tasks } = list()
  const scout = scoutBrief(task('1'), projects, tasks)
  assert.match(scout, /Do not change files or post anything/)
  assert.match(scout, /"Finish line"/)
  assert.doesNotMatch(scout, /Deliver:/)
  const review = reviewBrief(task('1'), projects, tasks, { branch: 't3/export' })
  assert.match(review, /t3\/export/)
  assert.match(review, /Do not edit files/)
  assert.doesNotMatch(review, /Deliver:/)

  const draft = buildFrom(brief(task('1'), projects, tasks), 'Report. '.repeat(9000))
  assert.match(draft, /Scout report/)
  assert.equal(draftError({ message: draft }, true), '', 'a long report still fits in one message')
})

test('returned errands batch projects and skip scouts and ordinary tasks', () => {
  const rows = [
    ['port', 'loose'], ['port', 'idle'], ['cove', 'ci'], ['cove', 'issues'],
    ['ally', 'review_duty'], ['ally', 'assigned_duty'], ['ally', 'own_pr_stale'], ['ext', 'envoy_reply'],
    ['bay', 'issues', 'scout'], ['hill', null],
  ].map(([project, kind, mode = 'build'], id) => ({
    id, project, mode, thread: String(id), phase: 'back', task: { source: kind ? 'errand' : 'github', kind },
  }))
  const reports = new Map(rows.map((e) => [e.thread, { status: 'completed' }]))
  const seen = new Map()
  assert.deepEqual(returnedErrands(rows, reports, seen), {
    local: ['port', 'cove', 'ally', 'ext'],
    remote: ['cove', 'ally', 'ext'],
  })
  assert.deepEqual(returnedErrands(rows, reports, seen), { local: [], remote: [] })
})

test('a failed or partial GitHub refresh leaves the return eligible for another poll', () => {
  const e = { project: 'port', task: { kind: 'issues' } }
  const result = (checkedAt, unread) => ({ cities: { port: { github: { checkedAt, unread, staleIssues: [] } } } })
  const old = result(10)
  assert.equal(returnVerified(e, old, old, false), false)
  assert.equal(returnVerified(e, old, old, true), false)
  assert.equal(returnVerified(e, old, result(11, ['staleIssues']), true), false)
  assert.equal(returnVerified(e, old, result(12, ['stalePrs']), true), true)

  // New collaborative/foreign duty kinds also check freshness and unread flags.
  const duty = { project: 'ext', task: { kind: 'envoy_reply' } }
  const oldExt = { cities: { ext: { github: { checkedAt: 10, waitingAtCourt: [] } } } }
  assert.equal(
    returnVerified(duty, oldExt, { cities: { ext: { github: { checkedAt: 11, unread: ['waitingAtCourt'], waitingAtCourt: [] } } } }, true),
    false,
  )
  assert.equal(
    returnVerified(duty, oldExt, { cities: { ext: { github: { checkedAt: 12, unread: [], waitingAtCourt: [] } } } }, true),
    true,
  )
})
