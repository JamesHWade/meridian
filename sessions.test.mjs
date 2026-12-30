import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanupBrief, cleanupSteps } from './public/cleanup.mjs'
import { turnBrief } from './public/brief.mjs'
import {
  agentSelection,
  chooseSessionBackend,
  dispatchable,
  draftError,
  effectiveSessionMode,
  effortLevels,
  restoredDraft,
  SessionDrafts,
  sessionBrief,
  sessionMode,
  sessionStatus,
  threadUrl,
  withRepoChecks,
} from './public/sessions.mjs'

const project = { id: 'port', name: 'Port', path: 'lab/port' }
const task = {
  project: project.id,
  title: 'Review the chart',
  status: 'todo',
  source: 'local',
  ref: '.scratch/charts/issues/01.md',
  checklist: [{ text: 'Check the scale', done: false }],
  memo: 'Private memo',
}

test('draft only available for actionable work in an imported checkout', () => {
  const projects = new Map([[project.id, project]])
  assert.equal(dispatchable(task, projects), true)
  for (const change of [
    { project: 'other' },
    { archived: true },
    { status: 'done' },
    { status: 'blocked' },
    { missing: true },
    { role: 'needs-info' },
  ])
    assert.equal(dispatchable({ ...task, ...change }, projects), false)
  assert.equal(dispatchable(task, new Map([[project.id, { ...project, path: '' }]])), false)
})

test('a T3 draft includes sources and acceptance without the private memo or task mutation', () => {
  const before = structuredClone(task)
  const draft = sessionBrief(task, new Map([[project.id, project]]), new Map())
  assert.ok(draft.includes('lab/port/' + task.ref))
  assert.match(draft, /\[ \] Check the scale/)
  assert.ok(!draft.includes(task.memo))
  assert.deepEqual(task, before)
})

test('T3 links stay on the local host and encode session identifiers', () => {
  const host = { url: 'http://127.0.0.1:5042', environment: 'env' }
  assert.equal(threadUrl(host, 'mcp:one?x=1'), host.url + '/threads/env/mcp%3Aone%3Fx%3D1')
  assert.equal(threadUrl(host), host.url)
  for (const url of [
    'https://example.org',
    'http://127.0.0.1@evil.example:5042',
    'javascript:alert(1)',
  ])
    assert.throws(() => threadUrl({ ...host, url }, 'id'))
})

test('new sessions require a model pair or project default and never truncate long messages', () => {
  const draft = { message: 'Review the chart', provider: '', model: '' }
  assert.equal(draftError(draft, true), '')
  assert.ok(draftError(draft, false))
  assert.ok(draftError({ ...draft, provider: 'codex' }, true))
  assert.equal(draftError({ ...draft, provider: 'codex', model: 'example' }, false), '')
  assert.equal(draftError({ message: 'follow up' }, false), '')
  assert.ok(draftError({ message: 'x'.repeat(32001) }, true))
  assert.ok(draftError({ message: 'bad\0input' }, true))
})

test('pending questions take precedence over running status', () => {
  assert.equal(sessionStatus({ status: 'running', waiting: true }), 'Needs input')
  assert.equal(sessionStatus({ status: 'running', waiting: false }), 'Running')
})

test('new sessions use the project default or a matching provider and model', () => {
  const models = { claudeAgent: ['opus', 'sonnet'], codex: ['astra'] }
  assert.deepEqual(agentSelection(models, true), { provider: '', model: '', choices: [] })
  assert.deepEqual(agentSelection(models, false), {
    provider: 'claudeAgent', model: 'opus', choices: ['opus', 'sonnet'],
  })
  assert.equal(agentSelection(models, false, { provider: 'codex' }).model, 'astra')
  assert.deepEqual(agentSelection(models, true, { provider: 'claudeAgent' }), {
    provider: 'claudeAgent', model: 'opus', choices: ['opus', 'sonnet'],
  })
  assert.equal(agentSelection({ cursor: ['auto'] }, false).provider, 'cursor')
  assert.equal(agentSelection({}, false).model, '')
  const saved = { provider: 'local', model: 'my-model' }
  assert.deepEqual(agentSelection(models, true, saved), { ...saved, choices: [] })
})

test('effort follows the model, with the provider’s usual levels for a typed ID', () => {
  const efforts = { antigravity: { '': [], neon: ['low', 'xhigh'], planner: [] }, codex: { '': ['low'] } }
  assert.deepEqual(effortLevels(efforts, 'antigravity', 'neon'), ['low', 'xhigh'])
  assert.deepEqual(effortLevels(efforts, 'antigravity', 'planner'), [])
  assert.deepEqual(effortLevels(efforts, 'codex', 'typed'), ['low'])
  assert.deepEqual(effortLevels(efforts, 'cursor', 'auto'), [])
  // A server from before this change sends one list per provider.
  assert.deepEqual(effortLevels({ codex: ['low'] }, 'codex', 'astra'), [])
})

test('cleanup asks for substantial verified work even without recognized tooling', () => {
  const draft = cleanupBrief(project)
  for (const step of cleanupSteps) assert.ok(draft.includes(step))
  assert.match(draft, /removing dead code/)
  assert.match(draft, /Preserve other work/)
  assert.match(draft, /baseline failures/)
  assert.match(draft, /weaken assertions/)
  assert.doesNotMatch(draft, /one small|jarl check|uv run|packageManager/)
})

test('each cleanup uses only the relevant profiles, once each', () => {
  const r = cleanupBrief({ stacks: ['r-package'] })
  for (const tool of ['tidyverse', 'r-lib', 'air format --check', 'jarl check', 'devtools::check()'])
    assert.ok(r.includes(tool))
  assert.match(r, /Prefer S7/)
  assert.match(r, /Keep S3 or S4 only for a compelling reason/)
  assert.doesNotMatch(r, /uv run|packageManager/)
  const mixed = cleanupBrief({ stacks: ['python', 'javascript', 'unknown', 'python'] })
  assert.equal(mixed.match(/uv run --locked ty check/g).length, 1)
  assert.match(mixed, /ruff format --check/)
  assert.match(mixed, /packageManager/)
  assert.match(mixed, /browser/)
  assert.doesNotMatch(mixed, /devtools/)
})

test('saved cleanup tasks resolve current project checks in session and turn briefs', () => {
  const cleanup = { ...task, source: 'manual', template: 'cleanup', id: 'saved' }
  const tasks = new Map([[cleanup.id, cleanup]])
  const projects = new Map([[project.id, { ...project, stacks: ['python'] }]])
  const draft = () => sessionBrief(cleanup, projects, tasks)
  assert.match(draft(), /ty check/)
  assert.doesNotMatch(draft(), /Private memo/)
  projects.set(project.id, { ...project, stacks: ['r-package'] })
  assert.match(draft(), /jarl check/)
  assert.doesNotMatch(draft(), /ty check/)
  assert.match(turnBrief({ plan: ['saved'] }, projects, tasks), /jarl check/)
  const ordinary = sessionBrief({ ...task, title: 'Fix the chart' }, projects, tasks)
  assert.match(ordinary, /jarl check/)
  assert.match(ordinary, /Prefer S7/)
  assert.doesNotMatch(ordinary, /removing dead code|Private memo|git branch -d|git worktree remove/)
})

test('one project-scoped task follows its destination without overwriting replies', () => {
  const drafts = new SessionDrafts()
  drafts.save('a', 'thread', { message: 'Pending reply' })
  drafts.save('a', '', { task: true, message: 'Review', worktree: true, model: 'opus' })
  assert.equal(drafts.action('a', ''), 'start')
  assert.equal(drafts.action('a', 'thread'), 'dispatch')
  assert.equal(drafts.get('a', 'thread').message, 'Review')
  drafts.save('a', 'thread', { message: 'Edited task' })
  assert.equal(drafts.get('a', 'another').message, 'Edited task')
  assert.equal(drafts.get('a', '').model, 'opus')
  assert.equal(drafts.get('a', '').worktree, true)
  assert.equal(drafts.action('b', 'thread'), 'send')
  assert.deepEqual(drafts.get('b', 'thread'), {})
  drafts.sent('a', 'another')
  assert.equal(drafts.action('a', 'thread'), 'send')
  assert.equal(drafts.get('a', 'thread').message, 'Pending reply')
  assert.deepEqual(drafts.get('a', ''), {})
  drafts.clear()
  assert.deepEqual(drafts.get('a', 'thread'), {})
})

test('optional repo checks preserve freeform instructions and do not duplicate guidance', () => {
  const python = { ...project, stacks: ['python'] }
  const message = withRepoChecks('Investigate this test failure', python)
  assert.match(message, /^Investigate this test failure/)
  assert.match(message, /ty check/)
  assert.match(message, /Agent policy/)
  assert.equal(withRepoChecks(message, python), message)
  const draft = cleanupBrief(python)
  assert.equal(withRepoChecks(draft, python), draft)
})

test('cleanup targets integrated local branches and inactive worktrees with evidence', () => {
  const draft = cleanupBrief(project)
  for (const text of [
    'git branch -d', 'ancestors of the verified default branch', 'git worktree remove',
    'locked or dirty', 'valuable ignored data', 'git worktree prune --dry-run',
    'Never force removal or delete remote branches', 'commit IDs before removal',
  ]) assert.ok(draft.includes(text), text)
  assert.doesNotMatch(draft, /delete branches, commit or push/)
})

test('dispatchable admits vault-backed knowledge tasks and errands while excluding personal studies without checkouts', () => {
  const projects = new Map([
    ['athenaeum:v/essays', { id: 'athenaeum:v/essays', name: 'Essays', estate: true, vault: 'v' }],
    ['study:reading', { id: 'study:reading', name: 'Reading List', estate: true, vault: '' }],
  ])
  assert.equal(
    dispatchable({ project: 'athenaeum:v/essays', source: 'notes', status: 'todo', title: 'Outline ch 3' }, projects),
    true,
  )
  assert.equal(
    dispatchable({ project: 'athenaeum:v/essays', source: 'errand', kind: 'cooling_draft', status: 'todo', title: 'Tend draft' }, projects),
    true,
  )
  assert.equal(
    dispatchable({ project: 'study:reading', source: 'manual', status: 'todo', title: 'Read book' }, projects),
    false,
  )
  assert.equal(sessionMode(projects.get('athenaeum:v/essays'), 'build'), 'scout')
  assert.equal(sessionMode(projects.get('athenaeum:v/essays'), ''), 'scout')
  assert.equal(sessionMode({ id: 'tidepool', path: '/repos/tidepool' }, 'build'), 'build')
  assert.equal(sessionMode({ id: 'tidepool', path: '/repos/tidepool' }, 'scout'), 'scout')

  const backends = [
    { id: 't3', state: 'ready', capabilities: {} },
    { id: 'claude', state: 'ready', capabilities: { vaultReadOnly: true } },
    { id: 'codex', state: 'ready', capabilities: { vaultReadOnly: true } },
    { id: 'copilot', state: 'ready', capabilities: { vaultReadOnly: true } },
    { id: 'custom-cli', state: 'ready', capabilities: { vaultReadOnly: false } },
    { id: 'manual', state: 'ready', capabilities: {} },
  ]
  assert.equal(chooseSessionBackend(backends, { vault: true, preferred: 'manual' }), 'manual')
  assert.equal(chooseSessionBackend(backends, { vault: true, preferred: 'codex' }), 'codex')
  assert.equal(chooseSessionBackend(backends, { vault: true, preferred: 'copilot' }), 'copilot')
  assert.equal(chooseSessionBackend(backends, { vault: true, preferred: 't3' }), 'claude')
  assert.equal(chooseSessionBackend(backends, { vault: true, preferred: 'custom-cli' }), 'claude')
  assert.equal(chooseSessionBackend(backends, { vault: false, preferred: 't3' }), 't3')
  assert.equal(
    chooseSessionBackend(
      [
        { id: 'claude', state: 'missing', capabilities: { vaultReadOnly: true } },
        { id: 'codex', state: 'missing', capabilities: { vaultReadOnly: true } },
        { id: 'copilot', state: 'ready', capabilities: { vaultReadOnly: true } },
        { id: 'manual', state: 'ready', capabilities: {} },
      ],
      { vault: true, preferred: 't3' },
    ),
    'copilot',
  )
})

test('restoring a failed read-only session preserves scout and review mode without leaking to other drafts', () => {
  const drafts = new SessionDrafts()
  const checkout = { id: 'port', name: 'Port', path: 'lab/port' }
  const other = { id: 'cove', name: 'Cove', path: 'lab/cove' }

  for (const mode of ['scout', 'review']) {
    const restored = restoredDraft({
      thread: { id: 'local/copilot/1', status: 'failed', mode },
      messages: [
        { role: 'user', text: 'First prompt' },
        { role: 'user', text: 'Check calibration drift without editing files' },
      ],
    })
    assert.deepEqual(restored, {
      message: 'Check calibration drift without editing files',
      mode,
    })

    drafts.save(checkout.id, '', { task: false, mode: '', ...restored })
    // Editing the restored prompt keeps its preserved read-only mode.
    drafts.save(checkout.id, '', { message: 'Check calibration drift (edited)' })
    assert.equal(drafts.get(checkout.id, '').mode, mode)
    assert.equal(
      effectiveSessionMode(checkout, { draftMode: drafts.get(checkout.id, '').mode }),
      mode,
    )
    // Switching to another project does not inherit the restored read-only mode.
    assert.equal(
      effectiveSessionMode(other, { draftMode: drafts.get(other.id, '').mode }),
      'build',
    )
    // Sending clears the draft so the next new session returns to default build mode.
    drafts.sent(checkout.id, '')
    assert.equal(
      effectiveSessionMode(checkout, { draftMode: drafts.get(checkout.id, '').mode }),
      'build',
    )
  }

  // An explicit handoff job mode takes precedence, and invalid restored modes fall back to build.
  assert.equal(effectiveSessionMode(checkout, { jobMode: 'build', draftMode: 'scout' }), 'build')
  assert.equal(effectiveSessionMode(checkout, { draftMode: 'unknown' }), 'build')
  assert.deepEqual(
    restoredDraft({
      thread: { id: 'local/copilot/2', status: 'failed', mode: 'unexpected' },
      messages: [{ role: 'user', text: 'Retry this' }],
    }),
    { message: 'Retry this' },
  )
  assert.equal(restoredDraft({ thread: { mode: 'scout' }, messages: [] }), null)
})
