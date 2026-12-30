import assert from 'node:assert/strict'
import test from 'node:test'
import { backendPicker, chooseBackend, connect, destination, directNotice, statusReady, unavailableGuide, unavailableNote } from './public/backends.mjs'
import { startRequest } from './public/dispatch.mjs'

const agents = ['t3', 'claude', 'codex', 'copilot', 'custom', 'manual'].map((id) => ({ id, name: id, state: 'ready' }))

test('an existing destination wins over the last choice or available alternatives', () => {
  assert.equal(destination('mcp:original'), 't3')
  assert.equal(chooseBackend(agents, 'manual', 'legacy-id'), 't3')
  assert.equal(chooseBackend(agents, 't3', 'local/claude/uuid'), 'claude')
  assert.equal(chooseBackend(agents, 't3', 'local/copilot/uuid'), 'copilot')
  assert.equal(chooseBackend(agents, '', 'local/gone/123'), 'gone')
  assert.match(backendPicker(agents, 'gone'), /Unavailable agent/)
  assert.equal(chooseBackend(agents, 'codex'), 'codex')
  assert.equal(chooseBackend(agents, 'copilot'), 'copilot')
  assert.equal(chooseBackend(agents), 't3')
  assert.equal(chooseBackend(agents.slice(1)), 'claude')
  assert.equal(chooseBackend(agents.slice(3)), 'copilot')
  assert.equal(chooseBackend(agents.slice(4)), 'manual')
  assert.equal(
    chooseBackend([
      { id: 't3', name: 'T3 Code', state: 'missing' },
      { id: 'copilot', name: 'GitHub Copilot', state: 'signed_out' },
      { id: 'manual', name: 'Copy brief', state: 'ready' },
    ]),
    'manual',
  )
})

test('copy is local, command names are escaped and direct starts omit T3 options', async () => {
  const manual = await connect(() => assert.fail(), 'manual', [{ id: 'test' }])
  assert.deepEqual(manual.linked, ['test'])
  assert.doesNotMatch(backendPicker([{ id: 'custom', name: '<b>agent' }], 'custom'), /<b>/)
  assert.match(backendPicker([{ id: 'copilot', name: 'GitHub Copilot', state: 'signed_out' }], 'copilot'), /Sign in required/)
  assert.match(directNotice('codex', true), /Read-only/)
  assert.match(directNotice('claude'), /Default Claude/)
  assert.match(directNotice('copilot', true), /view, grep, glob.*denied/)
  assert.match(directNotice('copilot', false), /File edits allowed.*Copilot permissions/)
  const body = startRequest({ project: 'test', id: 'job', briefs: { scout: 'Read' }, mode: 'scout', worktree: true }, { backend: 'copilot' })
  assert.deepEqual(JSON.parse(JSON.stringify(body)), {
    project: 'test', mode: 'scout', task: 'job', backend: 'copilot', worktree: false,
    thread: '', message: 'Read', skills: [],
  })
})

test('missing and signed-out destinations explain exact install or sign-in commands safely', () => {
  const missing = unavailableGuide({
    id: 'copilot',
    name: 'GitHub Copilot',
    state: 'missing',
    setup: {
      install: 'Install GitHub Copilot CLI.',
      installCommand: 'brew install --cask copilot-cli',
      docsUrl: 'https://docs.github.com/en/copilot',
    },
  })
  assert.equal(missing.title, 'GitHub Copilot is not installed')
  assert.equal(missing.command, 'brew install --cask copilot-cli')
  assert.equal(missing.docsUrl, 'https://docs.github.com/en/copilot')

  const signedOut = unavailableGuide({
    id: 'copilot',
    name: 'GitHub Copilot',
    state: 'signed_out',
    setup: {
      login: 'Sign in with GitHub Copilot.',
      loginCommand: 'copilot login',
      docsUrl: 'javascript:alert(1)',
    },
  })
  assert.equal(signedOut.title, 'Sign in to GitHub Copilot')
  assert.equal(signedOut.command, 'copilot login')
  assert.equal(signedOut.docsUrl, '')
  assert.match(
    unavailableNote({
      id: 'copilot',
      name: 'GitHub Copilot',
      state: 'signed_out',
      setup: { loginCommand: 'copilot login' },
    }),
    /copilot login/,
  )
})

test('completed local and desktop reports can be reviewed immediately after recovery', () => {
  for (const backend of ['desktop', 'claude', 'codex', 'copilot', 'practice'])
    assert.equal(statusReady(`local/${backend}/uuid`, 500, 500), true)
  assert.equal(statusReady('legacy-t3', 500, 600), false)
  assert.equal(statusReady('legacy-t3', 500, 20501), true)
})
