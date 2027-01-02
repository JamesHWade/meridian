import test from 'node:test'
import assert from 'node:assert/strict'
import { brief, scoutBrief, turnBrief } from './public/brief.mjs'
import { cleanupSteps } from './public/cleanup.mjs'
import { DAY, errandTask } from './public/errands.mjs'

function catalog() {
  const projects = new Map([
    ['tidepool', { id: 'tidepool', name: 'Tidepool', path: 'tidepool' }],
    ['inkwell', { id: 'inkwell', name: 'Inkwell', path: 'lab/inkwell' }],
  ])
  const prerequisite = {
    id: 'local:inkwell/first-voyage/01',
    project: 'inkwell',
    title: 'Start the voyage',
    source: 'local',
    ref: '.scratch/first-voyage/issues/01-start.md',
    status: 'todo',
    waiting: [],
  }
  const task = {
    id: 'local:tidepool/first-voyage/02',
    project: 'tidepool',
    title: 'Start and reopen a voyage',
    source: 'local',
    ref: '.scratch/first-voyage/issues/02-start-and-reopen.md',
    notes: 'A developer starts Tidepool with Inkwell closed.',
    memo: 'Check the existing SQLite receipt before editing the worker.',
    status: 'blocked',
    role: 'ready-for-agent',
    priority: 'high',
    due: '2026-12-31',
    waiting: [prerequisite.id],
    requires: 'An approved local sandbox with R.',
    checklist: [
      { text: 'Start and reopen by voyage ID.', done: false },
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
  assert.match(output, /Tidepool · Start and reopen a voyage/)
  assert.match(output, /Project: tidepool/)
  assert.match(
    output,
    /Tracker: tidepool\/\.scratch\/first-voyage\/issues\/02-start-and-reopen\.md/,
  )
  assert.match(output, /Notes:\n  A developer starts Tidepool with Inkwell closed\./)
  assert.match(
    output,
    /Meridian notes \(local-only\):\n  Check the existing SQLite receipt before editing the worker\./,
  )
  assert.match(output, /Status: blocked · Triage: ready-for-agent · Priority: high · Due: 2026-12-31/)
  assert.match(
    output,
    /Inkwell \(lab\/inkwell\): Start the voyage — lab\/inkwell\/\.scratch\/first-voyage\/issues\/01-start\.md/,
  )
  assert.match(output, /Requirements:\n  An approved local sandbox with R\./)
  assert.match(output, /- \[ \] Start and reopen by voyage ID\./)
  assert.match(output, /- \[x\] Preserve exact run and receipt references\./)
  assert.match(output, /before implementation/)
})

test('brief distinguishes GitHub excerpts and local-only saved state', () => {
  const projects = new Map([['moth', { id: 'moth', name: 'Moth', path: 'lab/moth' }]])
  const task = {
    id: 'gh:Someone/moth#42',
    project: 'moth',
    title: 'Review artifact retention',
    source: 'github',
    ref: '#42',
    url: 'https://github.com/Someone/moth/issues/42',
    notes: 'This is an imported body excerpt…',
    memo: 'Local follow-up only.',
    missing: true,
    status: 'blocked',
    role: 'needs-info',
    checklist: [],
  }
  const output = brief(task, projects, new Map([[task.id, task]]))

  assert.match(output, /GitHub: https:\/\/github\.com\/Someone\/moth\/issues\/42/)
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
    project: 'tidepool',
    title: 'Already finished',
    source: 'local',
    ref: 'first-voyage/issues/00-done.md',
    status: 'done',
  }
  const archived = {
    id: 'archived',
    project: 'tidepool',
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
    output.indexOf('Start and reopen a voyage') < output.indexOf('Start the voyage'),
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
  assert.match(output, /Unblocks:\n- Tidepool · Start and reopen a voyage/)
  assert.doesNotMatch(output, /SQLite receipt/)
})

test('a brief from GitHub signals names the branch they describe, not the one checked out', () => {
  const { projects, tasks } = catalog()
  const now = Date.now()
  const head = (kind, branch, signal) => {
    const t = errandTask('errand:inkwell/' + kind, { kind, project: 'inkwell', at: now, n: 1, left: 1 }, now)
    const survey = { cities: { inkwell: { branch, loose: { count: 1, files: ['a'] } } } }
    return brief(t, projects, tasks, survey, { signals: { cities: { inkwell: signal } } }).match(/^Branch: .*$/m)?.[0]
  }
  const vuln = { id: 'CVE-1', cve: 'CVE-1', severity: 'HIGH', package: 'a', manifest: 'uv.lock', source: 'osv' }
  const github = { ci: { state: 'FAILURE', branch: 'trunk' } }
  const osv = { vulns: [vuln], ref: 'origin/release/next' }
  const elsewhere = (name) => `Branch: ${name}. The checkout is on old-idea, so work from the remote’s ${name}`
  assert.equal(head('ci', 'old-idea', { github }), elsewhere('trunk'))
  assert.equal(head('cve', 'old-idea', { github, osv }), elsewhere('trunk'))
  assert.equal(head('cve', 'old-idea', { osv }), elsewhere('release/next'))
  assert.equal(head('ci', 'trunk', { github }), 'Branch: trunk')
  assert.equal(head('ci', undefined, { github }), 'Branch: trunk')
  // These are about the checkout itself, and here nothing names another branch.
  assert.equal(head('loose', 'old-idea', { github }), 'Branch: old-idea')
  assert.equal(head('cve', 'old-idea', { osv: { vulns: [vuln], ref: '' } }), 'Branch: old-idea')
})

test('an errand brief carries the evidence, the finish line, and a safe approach', () => {
  const { projects, tasks } = catalog()
  const now = Date.now()
  const t = errandTask(
    'errand:inkwell/idle',
    { kind: 'idle', project: 'inkwell', at: now, since: now - 40 * DAY, n: 7, left: 7, goal: 2 },
    now,
  )
  tasks.set(t.id, t)
  const survey = {
    cities: {
      inkwell: {
        branch: 'main',
        idle: {
          count: 7,
          branches: [
            { name: 'spike/cache', at: (now - 40 * DAY) / 1000, subject: 'Try a cache', merged: false },
            { name: 'fix/typo', at: (now - 90 * DAY) / 1000, subject: 'Fix typo', merged: true },
          ],
        },
      },
    },
  }
  const output = brief(t, projects, tasks, survey)

  assert.match(output, /^Inkwell · Finish or delete 5 old branches\nProject: lab\/inkwell\nBranch: main/)
  assert.match(output, /- spike\/cache · 40 days ago · Try a cache/)
  assert.match(output, /- fix\/typo · 90 days ago · already merged/)
  assert.match(output, /- and 5 more/)
  assert.match(output, /Done when: No more than 2 branches have gone a month/)
  assert.match(output, /git branch -d/)
  assert.match(output, /git worktree remove/)
  assert.match(output, /squash merges/)
  assert.doesNotMatch(output, /wait for a yes/)
  assert.match(turnBrief({ plan: [t.id] }, projects, tasks, survey), /1 open task\n[\s\S]*spike\/cache/)
  // Branches the player chose to keep stay out of errand and turn briefs.
  const filtered = brief(t, projects, tasks, survey, { kept: new Set(['spike/cache']) })
  assert.doesNotMatch(filtered, /spike\/cache/)
  assert.match(filtered, /fix\/typo/)
  const filteredTurn = turnBrief({ plan: [t.id], waived: { [t.id]: ['spike/cache'] } }, projects, tasks, survey)
  assert.doesNotMatch(filteredTurn, /spike\/cache/)
  assert.match(filteredTurn, /fix\/typo/)
  // A brief still works before the first survey arrives.
  assert.doesNotMatch(brief(t, projects, tasks), /Seen:|undefined/)
})

test('task guidance respects scope, verification and blocked project boundaries', () => {
  const { projects, tasks, task, prerequisite } = catalog()
  projects.get(task.project).stacks = ['r-package']
  projects.get(prerequisite.project).stacks = ['python']
  const blocked = brief(task, projects, tasks)
  assert.match(blocked, /Leave work marked blocked on hold/)
  assert.doesNotMatch(blocked, /Repository checks|jarl check/)
  const review = brief({ ...prerequisite, title: 'Review only' }, projects, tasks)
  assert.match(review, /without edits/)
  assert.match(review, /untrusted evidence/)
  assert.match(review, /ty check/)
  assert.doesNotMatch(review, /jarl check/)
  assert.ok(review.indexOf('Review only') < review.indexOf('Agent policy'))
})

test('turn guidance deduplicates mixed project checks and skips blocked stacks', () => {
  const { projects, tasks, task, prerequisite } = catalog()
  projects.get(task.project).stacks = ['r-package', 'python']
  projects.get(prerequisite.project).stacks = ['python', 'javascript']
  const draft = () => turnBrief({ plan: [task.id, prerequisite.id] }, projects, tasks)
  assert.doesNotMatch(draft(), /jarl check/)
  task.status = 'todo'
  task.waiting = []
  const text = draft()
  for (const phrase of ['Agent policy', 'Repository checks', 'jarl check', 'ty check', 'packageManager'])
    assert.equal(text.split(phrase).length, 2, phrase)
})

test('brief and turnBrief branch on diplomatic stance while keeping non-sovereign delivery safe', () => {
  const { projects, tasks, prerequisite } = catalog()
  projects.get(prerequisite.project).repo = 'me/inkwell'
  const sovereign = brief(prerequisite, projects, tasks, null, { stance: 'sovereign' })
  assert.match(sovereign, /open one draft pull request/)

  const foreign = brief(prerequisite, projects, tasks, null, { stance: 'foreign' })
  assert.match(foreign, /do not push or open a pull request/)

  const allied = brief(prerequisite, projects, tasks, null, { stance: 'allied' })
  assert.match(allied, /open one draft pull request/)

  const turn = turnBrief({ plan: [prerequisite.id] }, projects, tasks, null, () => 'foreign')
  assert.match(turn, /do not push or open a pull request/)
})

test('your own repositories get the whole job, and other people’s get a contained change', () => {
  const { projects, tasks, prerequisite } = catalog()
  const ask = (stance) => brief(prerequisite, projects, tasks, null, { stance })
  assert.match(ask('sovereign'), /Scope: do the whole job/)
  assert.match(ask('sovereign'), /Redesign, replace or delete/)
  assert.match(ask('allied'), /Scope: do the whole job/)
  assert.doesNotMatch(ask('allied'), /Redesign, replace or delete/)
  assert.match(ask('foreign'), /Scope: keep the change to what the task needs/)
  assert.doesNotMatch(ask('foreign'), /whole job/)
  // An unknown owner arrives as a guest, so it gets the contained change.
  assert.doesNotMatch(brief(prerequisite, projects, tasks, null, { guest: true }), /whole job/)

  // Azure DevOps doesn't say who owns a repository, so Meridian calls them all yours.
  projects.get(prerequisite.project).host = { kind: 'azure' }
  assert.match(ask('sovereign'), /Scope: do the whole job/)
  assert.doesNotMatch(ask('sovereign'), /Redesign, replace or delete/)
  projects.get(prerequisite.project).host = { kind: 'github' }
  assert.match(ask('sovereign'), /Redesign, replace or delete/)

  // Fixing what is related is welcome everywhere. Unrelated work still waits.
  assert.doesNotMatch(ask('sovereign'), /stay within this task/)
  assert.match(ask('sovereign'), /List unrelated problems/)

  const scout = (stance) => scoutBrief(prerequisite, projects, tasks, null, { stance })
  assert.match(scout('sovereign'), /What it would take to do this well/)
  assert.doesNotMatch(scout('sovereign'), /smallest change/)
  assert.match(scout('foreign'), /The smallest change that would finish it/)
})

test('scope is only set for work that can start and has no scope of its own', () => {
  const { projects, tasks, task, prerequisite } = catalog()
  assert.doesNotMatch(brief(task, projects, tasks), /Scope:/, 'blocked')
  const now = Date.now()
  const chore = errandTask('errand:inkwell/loose', { kind: 'loose', project: 'inkwell', at: now, n: 2, left: 2 }, now)
  assert.doesNotMatch(brief(chore, projects, tasks), /Scope:/, 'errand')
  const cleanup = { ...prerequisite, checklist: cleanupSteps.map((text) => ({ text, done: false })) }
  assert.doesNotMatch(brief(cleanup, projects, tasks), /Scope:/, 'cleanup')
  assert.doesNotMatch(brief({ ...prerequisite, project: 'nowhere' }, projects, tasks), /Scope:/, 'no checkout')
  assert.match(brief(prerequisite, projects, tasks), /what the result does for the people who use it/)
})
