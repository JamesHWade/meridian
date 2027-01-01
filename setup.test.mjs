import test from 'node:test'
import assert from 'node:assert/strict'
import { agentOptions, checksSetup, issueStatus, projectsSetup, lastRefresh } from './public/setup.mjs'
import * as R from './public/realm.mjs'
import { button, esc } from './public/dom.mjs'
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

// What each section of Settings holds, by the name of its heading.
const sectionsOf = (html) => Object.fromEntries(html.split('<section class="setupSection"').slice(1).map((part) => [part.match(/<h2>(.*?)<\/h2>/)[1], part]))

test('each control in Settings has one home, whatever the code host', () => {
  const quay = { id: 'quay', name: 'Quay', host: { kind: 'azure', work: 'fjord/tide' } }
  const inventory = { projects: [quay], tasks: [], errors: {}, truncated: [] }
  const feed = { providers: ['obsidian'], estates: [] }
  const box = R.worldStageBox({}, {}, button, esc, '', { log: false })
  const [, html] = settingsPanel({ game: {}, inventory, watchHtml: 'WATCH', stageHtml: box, setup: { feed } })
  const sections = sectionsOf(html)
  assert.deepEqual(Object.keys(sections), ['Gameplay and sound', 'Projects and realms', 'Checks and refresh', 'Agents', 'Saves and exports'])
  const home = {
    'Gameplay and sound': ['sound', 'music', 'ambience', 'chatter', 'reveal-all'],
    'Projects and realms': ['projects', 'azure-teams', 'leagues', 'foreign', 'athenaeum', 'new-project'],
    'Checks and refresh': ['sync-all', 'rescan', 'rescan-notes', 'signals'],
    Agents: ['check-agents'],
    'Saves and exports': ['export', 'csv', 'play-report-toggle'],
  }
  for (const [name, acts] of Object.entries(home))
    for (const act of acts)
      for (const [other, part] of Object.entries(sections))
        assert.equal(part.split(`data-act="${act}"`).length - 1, other === name ? 1 : 0, `${act} in ${other}`)
  assert.match(sections['Checks and refresh'], /WATCH/)
  assert.doesNotMatch(html, /dispatch-form/, 'logging a dispatch is something to do, not a setting')
  assert.match(R.worldStageBox({}, {}, button, esc), /dispatch-form/, 'the Chronicle still offers it')
})

test('an empty or failed scan offers another from Projects, and no vault means no notes to rescan', () => {
  const empty = { projects: [], tasks: [], errors: {}, truncated: [] }
  const some = { ...empty, projects: [{ id: 'a' }] }
  const feed = { providers: [], estates: [] }
  const projects = (inventory, setup = {}) => projectsSetup({}, inventory, { feed, ...setup })
  assert.match(projects(empty), /data-act="rescan"/)
  assert.match(projects(some, { failed: true }), /Scan unavailable.*data-act="rescan"/s)
  assert.doesNotMatch(projects(some), /data-act="rescan"|azure-teams/)
  assert.doesNotMatch(checksSetup(empty, { feed }), /rescan-notes/)
  assert.match(checksSetup(empty, {}), /Vault unavailable.*rescan-notes/s)
  assert.match(checksSetup(some, { feed, failed: true }), /Scan unavailable/)
  assert.match(checksSetup(some, { feed, busy: true }), /data-act="rescan"[^>]*disabled[^>]*>Refreshing…/)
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
