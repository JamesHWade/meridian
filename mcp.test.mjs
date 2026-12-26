import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { bridge, localApi } from './integrations/meridian-mcp.mjs'

const rpc = (method, params) => ({ jsonrpc: '2.0', method, id: 1, params })

function fixture(claims = false) {
  const task = { id: 'open', project: 'p', title: 'Build a jetty', status: 'todo', source: 'manual',
    memo: 'private', checklist: [{ text: 'Run the tests' }] }
  const inventory = {
    projects: [{ id: 'p', name: 'Port', path: 'port', repo: 'someone/port' }],
    tasks: [task, { ...task, id: 'blocked', status: 'blocked' }, { ...task, id: 'closed', status: 'done' },
      { ...task, id: 'waiting', dependency: 'open' }, { ...task, id: 'out' }, { ...task, id: 'manual', role: 'ready-for-human' }],
  }
  const save = { version: 4, game: { turn: 3, gold: 47, envoys: { out: { thread: 'unrelated' } }, plan: ['open'] } }
  const data = {
    inventory, save, activity: { viewer: 'mine' }, signals: {},
    survey: { cities: { p: { branch: 'main', loose: { count: 3, files: ['secret.txt'] } } } },
  }
  const sent = []
  const api = async (route, body) => {
    if (route !== 'sessions') return structuredClone(data[route])
    if (body.action === 'pending') return { tasks: [] }
    sent.push(body)
    return { id: 'local/desktop/test' }
  }
  const handle = bridge(api, { claims })
  return { handle, sent, call: (name, args) => handle(rpc('tools/call', { name, arguments: args })) }
}

test('read-only tools use the catalog, preserve privacy and never assign work', async () => {
  const { handle, call, sent } = fixture()
  const tools = (await handle(rpc('tools/list'))).result.tools
  assert.equal(tools.length, 5)
  assert.ok(tools.every((t) => t.annotations.readOnlyHint))
  assert.equal((await call('get_realm')).result.structuredContent.gold, 47)
  const { quests } = (await call('list_quests')).result.structuredContent
  assert.deepEqual(quests.map((q) => q.id), ['open', 'manual'])
  const city = (await call('get_city', { project: 'p' })).result.structuredContent
  assert.equal(city.available, 2)
  const { draft } = (await call('get_brief', { task: 'open' })).result.structuredContent
  assert.match(draft, /Run the tests/)
  assert.match(draft, /do not push/)
  assert.doesNotMatch(draft, /private/)
  for (const task of ['out', 'blocked', 'waiting', 'unknown'])
    assert.equal((await call('get_brief', { task })).result.isError, true)
  const git = await call('survey_project', { project: 'p' })
  assert.equal(git.result.structuredContent.changedFiles, 3)
  assert.doesNotMatch(JSON.stringify(git), /secret.txt/)
  assert.equal((await call('claim_task', { task: 'open', mode: 'build' })).error.code, -32602)
  assert.equal((await call('get_brief', { task: 'open', path: '/tmp' })).error.code, -32602)
  assert.equal((await call('survey_project', { project: '../p' })).result.isError, true)
  assert.deepEqual(sent, [])
})

test('claims and reports only use explicit inbox operations', async () => {
  const { call, sent } = fixture(true)
  assert.equal((await call('claim_task', { task: 'manual', mode: 'build' })).result.isError, true)
  assert.equal((await call('claim_task', { task: 'open', mode: 'execute' })).error.code, -32602)
  const { claim } = (await call('claim_task', { task: 'open', mode: 'scout' })).result.structuredContent
  await call('submit_report', { project: 'p', claim, report: 'A result' })
  assert.deepEqual(sent, [
    { backend: 'desktop', action: 'claim', project: 'p', task: 'open', mode: 'scout', version: 4 },
    { backend: 'desktop', action: 'report', project: 'p', thread: claim, message: 'A result' },
  ])
})

test('the board is the only resource and the bridge cannot change host', async () => {
  const { handle } = fixture()
  const tool = (await handle(rpc('tools/list'))).result.tools.find((t) => t.name === 'list_quests')
  const uri = tool._meta.ui.resourceUri
  const { contents } = (await handle(rpc('resources/read', { uri }))).result
  assert.match(contents[0].text, /ui\/initialize/)
  assert.doesNotMatch(contents[0].text, /innerHTML/)
  assert.equal((await handle(rpc('resources/read', { uri: 'file:///tmp' }))).error.code, -32002)
  assert.throws(() => localApi('7842@example.org'))
})

test('stdio negotiates versions, ignores notifications and recovers after malformed JSON', () => {
  const input = ['{', rpc('initialize', { protocolVersion: '2025-06-18' }),
    { jsonrpc: '2.0', method: 'notifications/initialized' }, rpc('ping')]
    .map((line) => typeof line === 'string' ? line : JSON.stringify(line)).join('\n')
  const result = spawnSync(process.execPath, ['integrations/meridian-mcp.mjs'], { input, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  const responses = result.stdout.trim().split('\n').map((s) => JSON.parse(s))
  assert.equal(responses.length, 3)
  assert.equal(responses[0].error.code, -32700)
  assert.equal(responses[1].result.protocolVersion, '2025-06-18')
  assert.deepEqual(responses[2].result, {})
})
