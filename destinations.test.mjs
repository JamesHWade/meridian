import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, initial, remember } from './public/game.mjs'
import { navigation, knowledgeMatch, studyAction, studyDesk, linkedCity, unavailableCity, linkedRealm, realmPreviews, returningFromRealm } from './public/destinations.mjs'
import { projectLabels } from './public/portfolio.mjs'
import { townModel } from './public/town.mjs'
import { regionPanel } from './public/panels.mjs'
import { seaControls } from './public/sea.mjs'
import { button, ib } from './public/dom.mjs'

const ports = [
  { id: 'port', name: 'Port', path: 'lab/port', repo: 'lab/port', host: { name: 'GitHub' } },
  { id: 'port-2', name: 'Port', path: 'azure/port', host: { name: 'Azure DevOps', reads: false } },
]

test('an unknown or malformed city link needs recovery, while other destinations stay alone', () => {
  const projects = new Map(ports.map((p) => [p.id, p]))
  for (const hash of ['#city/', '#city/Port', '#city/port-9', '#city/%ZZ', '#city/port/extra', '#city/port?focus=yes'])
    assert.equal(linkedCity(hash, projects), '', hash)
  for (const hash of ['', '#explore', '#sessions', '#brief/port/task', '#athenaeum'])
    assert.equal(linkedCity(hash, projects), null, hash)
  projects.set('a/b c', { id: 'a/b c' })
  assert.equal(linkedCity('#city/a%2Fb%20c', projects), 'a/b c')
})

test('city recovery describes the failure and offers a focused way back to projects', () => {
  for (const scanUnavailable of [false, true]) {
    const [title, html] = unavailableCity(scanUnavailable)
    assert.equal(title, 'City unavailable')
    assert.match(html, scanUnavailable ? /read the projects folder/ : /find this city/)
    assert.match(html, /id="cityProblem" role="status"/)
    assert.match(html, /data-act="browse-projects"[^>]*autofocus aria-describedby="cityProblem"/)
    assert.match(html, /Browse projects/)
    assert.match(html, /data-act="world"[^>]*>World map/)
  }
})

test('visits to the two Ports resolve by saved id and leave work and rewards alone', () => {
  const inventory = { projects: ports, tasks: ports.map(({ id }) => ({
    project: id, id: 'local:' + id + '/one', source: 'local', title: 'Chart the channel', status: 'todo',
  })) }
  const game = initial(inventory)
  const { projects, tasks } = catalog(inventory, game)
  const before = structuredClone({ game, projects, tasks })
  const names = projectLabels(projects)
  for (const [id, host] of [['port-2', 'Azure DevOps'], ['port', 'GitHub'], ['port-2', 'Azure DevOps']]) {
    const selected = linkedCity('#city/' + id, projects)
    assert.equal(selected, id)
    assert.equal(names.get(selected), 'Port · ' + host + ' · ' + id)
    const town = townModel(game, tasks, projects, selected)
    assert.equal(town.id, id)
    assert.equal(town.open, 1)
    assert.equal(town.n, 0)
  }
  assert.deepEqual({ game, projects, tasks }, before)
})

test('a saved task keeps its own offline city until its checkout returns', () => {
  const ticket = { id: 'local:port-2/one', project: 'port-2', source: 'local', title: 'Chart the shoal', status: 'todo' }
  const game = initial({ projects: ports, tasks: [ticket] })
  remember(game, ticket)
  const before = structuredClone(game)
  const { projects, tasks } = catalog({ projects: [{ ...ports[0], group: 'Offline' }], tasks: [] }, game)
  const id = linkedCity('#city/port-2', projects)
  assert.equal(id, 'port-2')
  assert.equal(tasks.get(ticket.id).missing, true)
  assert.equal(townModel(game, tasks, projects, id).open, 1)
  assert.equal(projectLabels(projects).get(id), 'port-2 · Offline')
  assert.equal(projectLabels(projects).get('port'), 'Port')
  const back = catalog({ projects: ports, tasks: [ticket] }, game)
  assert.equal(projectLabels(back.projects).get(id), 'Port · Azure DevOps · port-2')
  assert.deepEqual(game, before)
})

test('realms have exact links and stay outside city selection and voyage progress', () => {
  const game = initial({ projects: [], tasks: [] })
  const hud = seaControls(game, button, ib)
  const before = structuredClone(game)
  const previews = realmPreviews([], [], null, new Map())
  const [, atlas] = regionPanel({ game, key: 'regions', previews })
  const [, picker] = regionPanel({ game, key: 'pin', projectName: () => 'App' })
  for (const key of ['athenaeum', 'foreign']) {
    assert.equal(linkedRealm('#' + key), key)
    assert.ok(hud.includes('data-act="' + key + '"'))
    assert.ok(atlas.includes(previews[key]))
    assert.ok(!picker.includes('data-act="' + key + '"'))
  }
  for (const hash of ['#foreign/', '#city/foreign', '#explore', '#constructor', '']) assert.equal(linkedRealm(hash), null)
  assert.equal(atlas.match(/data-act="choose"/g).length, 18)
  assert.equal(atlas.match(/data-act="travel"/g).length, 3)
  assert.deepEqual(game, before)
})

test('atlas counts replies and estates with work across vaults and personal studies', () => {
  const previews = realmPreviews(
    [{ needsReply: [1, 2] }, { needsReply: [] }],
    [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    { tasks: [{ estate: 'a' }, { estate: 'a' }, { estate: 'c', status: 'done' }] },
    new Map([['local', { project: 'b', status: 'todo' }]]),
  )
  assert.match(previews.foreign, /2 ports · 2 awaiting reply/)
  assert.match(previews.athenaeum, /3 estates · 2 with open work/)
})

test('returning through Settings recognizes the underlying realm hash, including at sea', () => {
  const state = { page: 'athenaeum', sea: true, stack: [{ page: 'foreign' }, { page: 'settings' }] }
  assert.ok(returningFromRealm(state, '#foreign'))
  assert.ok(!returningFromRealm(state, '#explore'))
  state.stack = [{ page: 'projects' }]
  assert.ok(returningFromRealm(state, '#explore'))
  assert.ok(!returningFromRealm(state, '#foreign'))
  state.sea = false
  assert.ok(returningFromRealm(state, ''))
  state.page = 'settings'
  assert.ok(!returningFromRealm(state, ''))
})

test('browser Back from a child restores the panel below the realm and keeps its scroll', () => {
  const atlas = { page: 'regions', scroll: 128 }
  const state = { page: 'settings', stack: [atlas, { page: 'foreign' }] }
  const leaving = returningFromRealm(state, '')
  assert.deepEqual(leaving, { depth: 1, page: 'foreign' })
  assert.equal(state.stack[leaving.depth - 1], atlas)
  state.stack.push({ page: 'settings' }, { page: 'athenaeum' })
  state.page = 'new-project'
  assert.deepEqual(returningFromRealm(state, '#foreign'), { depth: 3, page: 'athenaeum' })
  assert.equal(returningFromRealm(state, '#explore'), null)
})

test('realm history remembers the exact link beneath Settings and its child panels', () => {
  const settings = { page: 'settings', id: 'projects', scroll: 315 }
  const state = {
    page: 'foreign', realmOrigin: '#sessions',
    stack: [{ page: 'sessions' }, settings],
  }
  assert.deepEqual(returningFromRealm(state, '#sessions'), { depth: 2, page: 'foreign' })
  assert.equal(returningFromRealm(state, ''), null)
  const child = {
    page: 'new-project',
    stack: [...state.stack, { page: 'foreign', realmOrigin: '#sessions' }, { page: 'settings' }],
  }
  assert.deepEqual(returningFromRealm(child, '#sessions'), { depth: 2, page: 'foreign' })
  assert.equal(child.stack[1].scroll, 315)
  assert.equal(returningFromRealm({ ...state, realmOrigin: '' }, '').depth, 2)
  assert.equal(returningFromRealm({ ...state, realmOrigin: '#brief/quest' }, '#brief/quest').depth, 2)
})

test('knowledge search uses familiar words without putting note text in the results', () => {
  for (const term of [' notes ', 'Study', 'KNOWLEDGE', 'Athenaeum', 'obsidian', 'the athenaeum'])
    assert.match(knowledgeMatch(term), /data-act="athenaeum"/)
  for (const term of ['', 'a', 'task', 'notes from work']) assert.equal(knowledgeMatch(term), '')
})

test('the study desk offers setup, a specific item, or an honest scan status', () => {
  assert.match(studyDesk([], {}), /without a repository or Obsidian/)
  const personal = { title: '<paper>', taskId: 'personal-1' }
  const vault = { title: 'Read', uri: 'obsidian://open?vault=a&file=b' }
  const desk = studyDesk([{ openTasks: [personal] }, { openTasks: [vault] }], {})
  assert.match(desk, /2 open items/)
  assert.match(desk, /&lt;paper&gt;/)
  assert.match(desk, /data-act="task" data-id="personal-1".*>Resume/)
  assert.match(studyAction(vault), /obsidian:.*&amp;file=b.*Open note/)
  const quiet = [{ openTasks: [] }]
  assert.match(studyDesk(quiet, {}), /desk is clear/)
  for (const feed of [null, { errors: ['private path'] }]) {
    assert.match(studyDesk(quiet, feed), /incomplete/)
    assert.doesNotMatch(studyDesk(quiet, feed), /desk is clear|private path/)
  }
})

test('compact navigation treats every destination alike, including Knowledge', () => {
  for (const file of readdirSync('public').filter((name) => name.endsWith('.css'))) {
    const css = readFileSync('public/' + file, 'utf8')
    const overrides = css.match(/\bnav\b[^{}]*\[data-act=[^{}]*\{[^}]*\b(?:display|width|flex)\s*:[^}]*\}/g)
    assert.equal(overrides, null, file + ' gives one destination its own layout')
  }
})

test('each destination keeps its accessible name and exactly one marks the current place', () => {
  for (const page of ['world', 'explore', 'projects', 'tasks', 'athenaeum', 'sessions', 'chronicle', 'estate', 'desk']) {
    const { title, html } = navigation(page)
    const buttons = html.match(/<button [^>]+>/g)
    assert.equal(buttons.length, 7)
    for (const item of buttons) assert.match(item, /aria-label="[^"]+"/)
    const active = buttons.filter((item) => item.includes('aria-current="page"'))
    assert.equal(active.length, 1)
    assert.ok(active[0].includes(`aria-label="${title}"`))
    const expected = { estate: 'athenaeum', desk: 'sessions' }[page] || page
    assert.ok(active[0].includes(`data-act="${expected}"`))
  }
  assert.equal(navigation('athenaeum').title, 'Knowledge')

  // Progressive reveal filters hidden destinations while always keeping World map and the active page.
  const calm = navigation('world', new Set(['world']))
  const calmButtons = calm.html.match(/<button [^>]+>/g)
  assert.equal(calmButtons.length, 1)
  assert.ok(calmButtons[0].includes('data-act="world"'))
  assert.ok(calmButtons[0].includes('aria-current="page"'))

  const partial = navigation('sessions', new Set(['world', 'projects']))
  const partialButtons = partial.html.match(/<button [^>]+>/g)
  assert.equal(partialButtons.length, 3)
  assert.equal(partial.title, 'Sessions')
  assert.equal(partialButtons.filter((b) => b.includes('aria-current="page"')).length, 1)
})
