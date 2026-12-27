import assert from 'node:assert/strict'
import test from 'node:test'
import { backendPicker, chooseBackend, connect, destination, directNotice, statusReady } from './public/backends.mjs'
import { startRequest } from './public/dispatch.mjs'

const agents = ['t3', 'claude', 'codex', 'custom', 'manual'].map((id) => ({ id, name: id, state: 'ready' }))

test('an existing destination wins over the last choice or available alternatives', () => {
  assert.equal(destination('mcp:original'), 't3')
  assert.equal(chooseBackend(agents, 'manual', 'legacy-id'), 't3')
  assert.equal(chooseBackend(agents, 't3', 'local/claude/uuid'), 'claude')
  assert.equal(chooseBackend(agents, '', 'local/gone/123'), 'gone')
  assert.match(backendPicker(agents, 'gone'), /Unavailable agent/)
  assert.equal(chooseBackend(agents, 'codex'), 'codex')
  assert.equal(chooseBackend(agents), 't3')
  assert.equal(chooseBackend(agents.slice(1)), 'claude')
  assert.equal(chooseBackend(agents.slice(3)), 'manual')
})

test('copy is local, command names are escaped and direct starts omit T3 options', async () => {
  const manual = await connect(() => assert.fail(), 'manual', [{ id: 'test' }])
  assert.deepEqual(manual.linked, ['test'])
  assert.doesNotMatch(backendPicker([{ id: 'custom', name: '<b>agent' }], 'custom'), /<b>/)
  assert.match(directNotice('codex', true), /Read-only/)
  assert.match(directNotice('claude'), /Default Claude/)
  const body = startRequest({ project: 'test', id: 'job', briefs: { scout: 'Read' }, mode: 'scout', worktree: true }, { backend: 'codex' })
  assert.deepEqual(JSON.parse(JSON.stringify(body)), {
    project: 'test', mode: 'scout', task: 'job', backend: 'codex', worktree: false,
    thread: '', message: 'Read', skills: [],
  })
})

test('completed local and desktop reports can be reviewed immediately after recovery', () => {
  for (const backend of ['desktop', 'claude', 'codex', 'practice'])
    assert.equal(statusReady(`local/${backend}/uuid`, 500, 500), true)
  assert.equal(statusReady('legacy-t3', 500, 600), false)
  assert.equal(statusReady('legacy-t3', 500, 20501), true)
})
