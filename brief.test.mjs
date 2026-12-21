import test from 'node:test'
import assert from 'node:assert/strict'
import { brief, turnBrief } from './public/brief.mjs'

function catalog() {
  const projects = new Map([
    ['heron', { id: 'heron', name: 'Heron', path: 'heron' }],
    ['kilnhouse', { id: 'kilnhouse', name: 'Kilnhouse', path: 'atelier/kilnhouse' }],
  ])
  const prerequisite = {
    id: 'local:kilnhouse/first-outing/01',
    project: 'kilnhouse',
    title: 'Start the draft',
    source: 'local',
    ref: '.scratch/first-outing/issues/01-start.md',
    status: 'todo',
    waiting: [],
  }
  const task = {
    id: 'local:heron/first-outing/02',
    project: 'heron',
    title: 'Start and reopen a draft',
    source: 'local',
    ref: '.scratch/first-outing/issues/02-start-and-reopen.md',
    notes: 'A developer starts Heron with Kilnhouse closed.',
    memo: 'Check the existing SQLite receipt before editing the worker.',
    status: 'blocked',
    role: 'ready-for-agent',
    priority: 'high',
    due: '2026-12-31',
    waiting: [prerequisite.id],
    requires: 'An approved local sandbox with R.',
    checklist: [
      { text: 'Start and reopen by draft ID.', done: false },
      { text: 'Preserve exact run and receipt references.', done: true },
    ],
  }
  return {
    projects,
    tasks: new Map([
      [task.id, task],
      [prerequisite.id, prerequisite],
    ]),
    task,
    prerequisite,
  }
}

test('brief preserves local source paths, notes, metadata, ticks, and cross-project prerequisites', () => {
  const { projects, tasks, task } = catalog()
  const output = brief(task, projects, tasks)

  assert.match(output, /^BLOCKED —/)
  assert.match(output, /Heron · Start and reopen a draft/)
  assert.match(output, /Project: heron/)
  assert.match(
    output,
    /Tracker: heron\/\.scratch\/first-outing\/issues\/02-start-and-reopen\.md/,
  )
  assert.match(output, /Notes:\n  A developer starts Heron with Kilnhouse closed\./)
  assert.match(
    output,
    /Meridian notes \(local-only\):\n  Check the existing SQLite receipt before editing the worker\./,
  )
  assert.match(output, /Status: blocked · Triage: ready-for-agent · Priority: high · Due: 2026-12-31/)
  assert.match(
    output,
    /Kilnhouse \(atelier\/kilnhouse\): Start the draft — atelier\/kilnhouse\/\.scratch\/first-outing\/issues\/01-start\.md/,
  )
  assert.match(output, /Requirements:\n  An approved local sandbox with R\./)
  assert.match(output, /- \[ \] Start and reopen by draft ID\./)
  assert.match(output, /- \[x\] Preserve exact run and receipt references\./)
  assert.match(output, /before implementation/)
})

test('brief distinguishes GitHub excerpts and local-only saved state', () => {
  const projects = new Map([['graft', { id: 'graft', name: 'Graft', path: 'atelier/graft' }]])
  const task = {
    id: 'gh:JamesHWade/graft#42',
    project: 'graft',
    title: 'Review artifact retention',
    source: 'github',
    ref: '#42',
    url: 'https://github.com/JamesHWade/graft/issues/42',
    notes: 'This is an imported body excerpt…',
    memo: 'Local follow-up only.',
    missing: true,
    status: 'blocked',
    role: 'needs-info',
    checklist: [],
  }
  const output = brief(task, projects, new Map([[task.id, task]]))

  assert.match(output, /GitHub: https:\/\/github\.com\/JamesHWade\/graft\/issues\/42/)
  assert.doesNotMatch(output, /Tracker:/)
  assert.match(output, /Notes \(GitHub excerpt\):/)
  assert.match(output, /Meridian notes \(local-only\):\n  Local follow-up only\./)
  assert.match(output, /Saved copy in Meridian. The current import no longer includes this task\./)
  assert.match(output, /BLOCKED — information is missing/)
})

test('confirmed requirements and completed tasks are not presented as blocked', () => {
  const { projects, tasks, task } = catalog()
  const cleared = {
    ...task,
    status: 'todo',
    role: 'ready-for-agent',
    waiting: [],
    requires: 'Access to the approved local sandbox.',
    clearance: 'Access to the approved local sandbox.',
  }
  const done = { ...cleared, status: 'done', role: 'needs-info', title: 'Finished task' }

  assert.doesNotMatch(brief(cleared, projects, tasks), /^BLOCKED —/)
  assert.doesNotMatch(brief(done, projects, tasks), /^BLOCKED —/)
  assert.match(brief(done, projects, tasks), /Status: done/)
})

test('turnBrief keeps planned order, omits done and archived tasks, and reports blockers first', () => {
  const { projects, tasks, task, prerequisite } = catalog()
  const done = {
    id: 'done',
    project: 'heron',
    title: 'Already finished',
    source: 'local',
    ref: 'first-outing/issues/00-done.md',
    status: 'done',
  }
  const archived = {
    id: 'archived',
    project: 'heron',
    title: 'Archived task',
    source: 'manual',
    status: 'todo',
    archived: true,
  }
  tasks.set(done.id, done)
  tasks.set(archived.id, archived)
  const game = { plan: [task.id, done.id, archived.id, prerequisite.id] }
  const output = turnBrief(game, projects, tasks)

  assert.match(output, /^Turn handoff · 2 open tasks/)
  assert.match(output, /1 task is blocked in this handoff\./)
  assert.ok(
    output.indexOf('Start and reopen a draft') < output.indexOf('Start the draft'),
  )
  assert.doesNotMatch(output, /Already finished/)
  assert.doesNotMatch(output, /Archived task/)
  assert.match(output, /Leave blocked work on hold\./)
})

test('turnBrief is useful for an empty plan', () => {
  assert.equal(turnBrief({ plan: [] }, new Map(), new Map()), 'No open tasks in this turn.')
})

test('a ready task names the work it opens without duplicating downstream notes', () => {
  const { projects, tasks, task, prerequisite } = catalog()
  const output = brief({ ...prerequisite, unlocks: [task.id] }, projects, tasks)
  assert.match(output, /Unblocks:\n- Heron · Start and reopen a draft/)
  assert.doesNotMatch(output, /SQLite receipt/)
})
