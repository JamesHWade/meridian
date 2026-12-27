import test from 'node:test'
import assert from 'node:assert/strict'
import { agentOptions, issueStatus, projectsSetup, lastRefresh } from './public/setup.mjs'
import { settingsPanel } from './public/panels.mjs'

test('all setup routes work without integrations and show only safe source summaries', () => {
  const game = { custom: [{ id: 'p', name: 'Study' }] }
  const inventory = { projects: [], errors: { a: 'SECRET' }, tasks: [], truncated: [] }
  const [, html] = settingsPanel({ game, inventory, setup: { section: 'projects',
    feed: { errors: ['SECRET'], tasks: [{ title: 'SECRET' }], estates: [] } } })
  assert.match(html, /Vault unavailable/)
  assert.match(html, /1 estate/)
  assert.match(html, /No watchports configured/)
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

test('agent setup shows readiness and the browser preference without diagnostic details', () => {
  const choices = [{ id: 't3', name: 'T3', state: 'stopped' },
    { id: 'manual', name: 'Copy brief', state: 'ready', debug: 'SECRET' }]
  const options = agentOptions(choices, 'manual')
  assert.match(options, /value="manual" selected/)
  assert.match(options, /Stopped/)
  assert.doesNotMatch(options, /SECRET/)
  assert.match(agentOptions(choices, 'removed'), /saved destination is unavailable/)
  assert.match(agentOptions(null), /unavailable/)
})
