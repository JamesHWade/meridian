import test from 'node:test'
import assert from 'node:assert/strict'
import { agentOptions, issueStatus, projectsSetup, lastRefresh } from './public/setup.mjs'
import { settingsPanel } from './public/panels.mjs'
import { connectionPanel, connectionRequest } from './public/connections.mjs'

test('all setup routes work without integrations and show only safe source summaries', () => {
  const game = { custom: [{ id: 'p', name: 'Study' }] }
  const inventory = { projects: [], errors: { a: 'SECRET' }, tasks: [], truncated: [] }
  const [, html] = settingsPanel({ game, inventory, setup: { section: 'projects',
    feed: { errors: ['SECRET'], tasks: [{ title: 'SECRET' }], estates: [] } } })
  assert.match(html, /Vault unavailable/)
  assert.match(html, /1 estate/)
  assert.match(html, /No watchports configured/)
  assert.doesNotMatch(projectsSetup(game, inventory, {}), /portfolio\.json|VAULT_FOLDER|"watchports"/)
  assert.match(html, /data-act="connections" data-id="watchport"[^>]*>Add watchport/)
  assert.match(html, /data-act="connections" data-id="vault"[^>]*>Connect a vault/)
  assert.match(html, /Scan complete · No projects found/)
  assert.doesNotMatch(html, /SECRET/)
  for (const action of ['foreign', 'athenaeum', 'leagues', 'rescan', 'new-project', 'rescan-notes', 'export', 'csv', 'guide']) {
    assert.ok(html.includes('data-act="' + action + '"'))
  }
  const render = (providers) => projectsSetup(game, inventory, { feed: { providers, estates: [] } })
  assert.match(render([]), /No vault configured/)
  assert.match(render(['obsidian']), /Vault scanned · No estates found/)
  assert.match(lastRefresh('2020-01-01', 1000), /Stale/)
  assert.match(issueStatus({ projects: [], synced: { x: '2020-01-01' } }, 0), /0 open GitHub issues/)
})

test('realm settings lead back to the same controls after adding a source', () => {
  const inventory = { projects: [], portfolio: { watchports: [{ repo: 'team/app' }] } }
  const html = projectsSetup({}, inventory, { feed: { providers: ['obsidian'], estates: [] } })
  assert.match(html, /Manage watchports/)
  assert.match(html, /Manage vaults/)
  const port = connectionPanel('watchport', { connected: [{ key: 'one', name: 'team/app', custom: true }] })
  assert.match(port, /name="repo"/)
  assert.match(port, /team\/app/)
  assert.match(port, /Stop following/)
  assert.match(port, /custom portfolio settings/)
  assert.doesNotMatch(port, /name="path"/)
})

test('vaults use names, escape markup and only accept folder paths locally', () => {
  const vault = { key: 'abc', name: '<books>', path: '/SECRET' }
  const model = { connected: [vault], choices: [{ ...vault, key: 'def' }] }
  const remote = connectionPanel('vault', model)
  assert.match(remote, /value="def"\s*>&lt;books&gt;/)
  assert.match(remote, /name="key" value="abc"/)
  assert.match(remote, /Disconnect vault/)
  assert.doesNotMatch(remote, /SECRET|<books>|name="path"/)
  const local = connectionPanel('vault', { ...model, local: true })
  assert.match(local, /name="path"/)
  assert.doesNotMatch(local, /SECRET|<books>/)
  const empty = connectionPanel('vault', { choices: [], connected: [], local: true })
  assert.match(empty, /Connect folder/)
  assert.doesNotMatch(empty, /<select/)
})

test('connection changes only put paths in a same-origin JSON request and surface validation errors', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/connections')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers['X-Meridian-Connections'], '1')
    assert.deepEqual(JSON.parse(options.body), { source: 'vault', action: 'add', path: '/temporary' })
    return Response.json({ error: 'Already connected' }, { status: 400 })
  })
  await assert.rejects(connectionRequest('vault', 'add', { path: '/temporary' }), /Already connected/)
})

test('agent setup shows readiness and the browser preference without diagnostic details', () => {
  const choices = [
    { id: 't3', name: 'T3', state: 'stopped' },
    {
      id: 'copilot',
      name: 'GitHub Copilot',
      state: 'signed_out',
      setup: { login: 'Sign in first.', loginCommand: 'copilot login' },
    },
    { id: 'manual', name: 'Copy brief', state: 'ready', debug: 'SECRET' },
  ]
  const options = agentOptions(choices, 'manual')
  assert.match(options, /value="manual" selected/)
  assert.match(options, /Stopped/)
  assert.match(options, /Sign in required/)
  assert.doesNotMatch(options, /SECRET/)
  const signedOut = agentOptions(choices, 'copilot')
  assert.match(signedOut, /Sign in to GitHub Copilot/)
  assert.match(signedOut, /<code>copilot login<\/code>/)
  assert.match(agentOptions(choices, 'removed'), /saved destination is unavailable/)
  assert.match(agentOptions(null), /unavailable/)
})
