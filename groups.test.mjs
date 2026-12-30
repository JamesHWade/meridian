import assert from 'node:assert/strict'
import test from 'node:test'
import * as G from './public/game.mjs'
import { createMorning, crowding, startRequest } from './public/dispatch.mjs'
import { groupName, groupOf, groupWaiting, join, mates, NAME_LIMIT, outings, sharedNote, strayed, tidyGroups } from './public/groups.mjs'
import { envoys, send } from './public/handoff.mjs'
import { request } from './public/sessions.mjs'

const crew = { id: 'crew', name: 'Keep names intact', outcome: 'Keep names intact when moving a crew list' }
const names = { harbor: 'Harbor', tidepool: 'Tidepool', beacon: 'Beacon' }
const task = (id, project, title, fields = {}) =>
  ({ id, project, title, source: 'local', ref: id, status: 'todo', blockedBy: [], checklist: [{ text: 'Tests pass', done: false }], ...fields })
const input = (text) => JSON.parse(text.split('\n').find((line) => line.startsWith('{')))

// The connection drops, as the page's own request reports it.
async function lost(action, body) {
  const { fetch } = globalThis
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }
  try {
    return await request(action, body)
  } finally {
    globalThis.fetch = fetch
  }
}

// An invented realm with a T3 that answers, and a page without a browser.
function realm({ backend = 't3', t3 = 'ready', groups = [] } = {}) {
  const inventory = {
    projects: Object.entries(names).map(([id, name]) => ({ id, name, path: id })),
    tasks: [
      task('import', 'harbor', 'Import crew names'),
      task('export', 'tidepool', 'Quote crew names'),
      task('trip', 'tidepool', 'Test the round trip', { blockedBy: ['import'] }),
      task('lamps', 'beacon', 'Dim the lamps'),
    ],
  }
  const game = G.initial(inventory)
  const reports = new Map()
  const world = () => {
    const { tasks, projects } = G.catalog(inventory, game)
    return { game, tasks, projects, team: envoys(game, tasks, reports), supplyLines: inventory.supplyLines || [], day: G.today(), now: 0 }
  }
  const starts = [], checks = [], calls = [], reply = { fail: new Set(), lose: new Set(), found: '', groups, partial: false }, notices = []
  const app = {
    world,
    job: (id) => ({ id, task: world().tasks.get(id), project: world().tasks.get(id).project, mode: 'build', briefs: { build: 'Brief for ' + id }, worktree: true }),
    async request(action, body = {}) {
      if (action === 'started') return { starts: [] }
      if (action === 'backends') return { backends: [
        { id: 't3', name: 'T3 Code', state: t3 }, { id: 'claude', name: 'Claude Code', state: backend === 'claude' ? 'ready' : 'missing' }] }
      if (action === 'status' && t3 === 'stopped') return { state: 'stopped' }
      if (action === 'status')
        return { state: 'ready', url: 'http://127.0.0.1:1', environment: 'e', models: { codex: ['m'] }, defaults: Object.keys(names), linked: Object.keys(names), efforts: {} }
      if (action === 'groups') return await reply.hold, { groups: reply.groups, partial: reply.partial }
      if (action === 'check') return checks.push(body), reply.found ? { id: reply.found } : { unsure: 'No sign of it.' }
      if (action !== 'start') return {}
      starts.push(body)
      await reply.during?.(body.task)
      if (reply.fail.delete(body.task)) throw new Error('T3 refused.')
      if (reply.lose.delete(body.task)) return lost(action, body)
      return { id: 'thread-' + body.task }
    },
    sent(id, thread, mode, group) {
      send(game, world().tasks.get(id), { thread, mode, group: group?.id })
      join(game, id, group)
    },
    short: (t) => t.title,
    projectName: (id) => names[id],
    crest: () => '',
    current: async () => '',
    saved: async () => true,
    mark: (was) => calls.push(was),
    back: () => calls.push('back'),
    notify: (text) => notices.push(text),
    depart() {}, leave() {}, refresh() {}, sound() {}, plan() {},
  }
  const morning = createMorning(app)
  const root = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [], replaceChildren() {} }
  // Give a send time to finish, but don't wait on one that a test is holding.
  const settle = async () => {
    for (let n = 0; n < 40; n++) {
      await new Promise((done) => setTimeout(done, 5))
      if (!morning.busy()) return
    }
  }
  return {
    game, inventory, world, reports, starts, checks, calls, reply, notices, morning, root,
    async open(gathered) {
      const close = morning.open(root, gathered)
      await settle()
      return close
    },
    async press(name, id = '') {
      const el = { dataset: { morning: name, id, lane: 'send' } }
      root.onclick({ target: { closest: () => el }, stopPropagation() {} })
      await settle()
    },
    tick(id, checked = true) {
      const target = { checked, dataset: { member: id }, matches: () => false }
      root.onchange({ target, stopPropagation() {} })
    },
    into(value) {
      root.onchange({ target: { value, dataset: { groupInto: '' }, matches: () => false }, stopPropagation() {} })
    },
    type(value) {
      root.oninput({ target: { value, matches: () => true } })
    },
  }
}
const gathered = () => ({
  ...crew, rows: ['import', 'export'],
  later: [{ id: 'trip', why: 'Waiting for Harbor', follows: true }, { id: 'lamps', why: 'PR open', follows: false }],
})

test('a brief ends with the shared outcome and the exact group to join', () => {
  const others = [{ title: 'Import\n"names"', project: 'Harbor' }, { title: 'Light', project: 'Beacon', done: true }]
  const text = sharedNote(crew, others)
  assert.match(text, /^Shared outcome\nKeep names intact when moving a crew list\. Another session has "Import "names"" in Harbor\. Already done: "Light" in Beacon\./)
  assert.match(text, /Work only in this project, and don't wait for the other session\./)
  assert.match(text, /Keep other projects and their tasks out of your commits, issues and pull requests\./)
  assert.deepEqual(input(text), {
    action: 'group', group: { id: 'crew', name: 'Keep names intact', icon: { kind: 'lucide', name: 'link', color: 'teal' } },
  })
  assert.doesNotMatch(sharedNote(crew, [others[1]]), /Another session|don't wait/)
  const job = { id: 'x', project: 'p', mode: 'build', briefs: { build: 'Do it' }, worktree: true }
  const { message, title } = startRequest(job, {}, ['tidy'], { title: 'Crew · X', text })
  assert.ok(message.startsWith('Do it\n\nShared outcome\n'))
  assert.match(message.trimEnd().split('\n').at(-1), /\$tidy/, 'the skill line stays last')
  assert.equal(title, 'Crew · X')
  assert.equal('title' in startRequest(job, {}), false)
})

test('a long outcome is cut between words to name the group', () => {
  assert.equal(groupName('  Keep   names\nintact '), 'Keep names intact')
  const name = groupName('Keep every crew name intact when a list moves between two harbors')
  assert.ok(name.length <= NAME_LIMIT)
  assert.equal(name, 'Keep every crew name intact when a list moves')
  assert.equal(groupName('x'.repeat(90)).length, NAME_LIMIT)
})

test('two tasks go out as two sessions in one group, and the waiting one stays behind', async () => {
  const r = realm()
  const close = await r.open(gathered())
  assert.match(r.root.innerHTML, /Not yet/)
  assert.match(r.root.innerHTML, /Waiting for Harbor/)
  assert.match(r.root.innerHTML, /Send 2/)
  assert.deepEqual(r.starts, [], 'opening the page sends nothing')
  await r.press('approve')
  assert.deepEqual(r.starts.map((s) => [s.task, s.project, s.title]), [
    ['import', 'harbor', 'Keep names intact · Import crew names'],
    ['export', 'tidepool', 'Keep names intact · Quote crew names'],
  ])
  assert.deepEqual(input(r.starts[0].message), input(r.starts[1].message))
  assert.match(r.starts[0].message, /"Quote crew names" in Tidepool/)
  assert.match(r.starts[1].message, /"Import crew names" in Harbor/)
  const { crew: kept } = r.game.groups
  assert.deepEqual([kept.name, kept.sent, kept.later], ['Keep names intact', ['import', 'export'], ['trip']])
  assert.equal(r.game.envoys.import.group, 'crew')
  assert.deepEqual(r.calls, [], 'it leaves the morning dispatch for the day alone')
  close()
  await new Promise((done) => setTimeout(done, 5))
  assert.match(r.morning.entry('line'), /Morning dispatch/)
  assert.equal(r.morning.together, false)
})

test('a failed start is tried again in the same group, and never twice', async () => {
  const r = realm()
  r.reply.fail.add('export')
  await r.open(gathered())
  await r.press('approve')
  assert.match(r.root.innerHTML, /Try again/)
  assert.match(r.root.innerHTML, /Goes into <strong>Keep names intact/)
  assert.deepEqual([r.game.groups.crew.sent, r.game.groups.crew.later], [['import'], ['export', 'trip']])
  await r.press('again', 'export')
  assert.deepEqual(r.starts.map((s) => s.task), ['import', 'export', 'export'])
  assert.deepEqual(r.starts[2], r.starts[1])
  assert.deepEqual([r.game.groups.crew.sent, r.game.groups.crew.later], [['import', 'export'], ['trip']])
  await r.press('approve')
  assert.equal(r.starts.length, 3)
})

test('trying again never makes a group of one', async () => {
  const r = realm()
  r.reply.fail.add('import').add('export')
  await r.open(gathered())
  await r.press('approve')
  await r.press('drop', 'export')
  await r.press('again', 'import')
  assert.deepEqual(r.starts.map((s) => s.task), ['import', 'export'])
  assert.match(r.root.innerHTML, /A group needs tasks in two projects/)
})

test('a lost answer is looked for with the same words, and joins when found', async () => {
  const r = realm()
  r.reply.lose.add('import')
  await r.open(gathered())
  await r.press('approve')
  assert.deepEqual(r.starts.map((s) => s.task), ['import'], 'nothing more goes while one is in doubt')
  assert.equal(r.game.groups, undefined)
  // It may be in the group already, so the name can't change under it.
  assert.doesNotMatch(r.root.innerHTML, /data-group-name/)
  assert.match(r.root.innerHTML, /Goes into <strong>Keep names intact</)
  r.reply.found = 'thread-found'
  await r.press('check', 'import')
  assert.equal(r.checks.at(-1).message, r.starts[0].message)
  assert.equal(r.game.envoys.import.group, 'crew')
  assert.deepEqual(r.game.groups.crew.sent, ['import'])
})

test('without a chosen destination, a group starts with T3 even when it is closed', async () => {
  const r = realm({ backend: 'claude', t3: 'stopped' })
  await r.open(gathered())
  assert.match(r.root.innerHTML, /Start T3 Code/)
  assert.doesNotMatch(r.root.innerHTML, /You usually send/)
  assert.deepEqual(r.starts, [])
})

test('a group needs T3, and switching for it leaves the usual destination alone', async (t) => {
  const r = realm({ backend: 'claude' })
  globalThis.localStorage = { getItem: (key) => (key === 'meridian.destination' ? 'claude' : null), setItem: () => assert.fail('the choice is for this group only'), removeItem() {} }
  t.after(() => delete globalThis.localStorage)
  await r.open(gathered())
  assert.match(r.root.innerHTML, /Groups need T3 Code\. You usually send to Claude Code/)
  await r.press('use-t3')
  assert.match(r.root.innerHTML, /Send 2/)
  globalThis.localStorage.setItem = () => {}
  await r.press('approve')
  assert.deepEqual(r.starts.map((s) => s.backend), [undefined, undefined])
  assert.deepEqual(r.game.groups.crew.sent, ['import', 'export'])
})

test('a prerequisite project in the group does not hold up the other', async () => {
  const r = realm()
  r.inventory.supplyLines = [{ from: 'harbor', to: 'tidepool' }]
  await r.open(gathered())
  await r.press('approve')
  assert.deepEqual(Object.keys(r.game.envoys), ['import', 'export'])
})

test('ticked rows in the morning dispatch go out as a group beside the others', async () => {
  const r = realm()
  await r.open()
  assert.match(r.root.innerHTML, /Group related tasks/)
  await r.press('group')
  assert.match(r.root.innerHTML, /Tick tasks from at least two projects/)
  r.tick('import')
  r.tick('export')
  assert.match(r.root.innerHTML, /Name the group first/)
  r.type('Crew lists')
  assert.doesNotMatch(r.root.innerHTML, /Name the group first/)
  await r.press('approve')
  const [id] = Object.keys(r.game.groups)
  assert.deepEqual(new Set(r.game.groups[id].sent), new Set(['import', 'export']))
  assert.equal(r.game.envoys.lamps.group, undefined)
  const alone = r.starts.find((s) => s.task === 'lamps')
  assert.doesNotMatch(alone.message, /Shared outcome|t3_thread_group/)
  assert.equal('title' in alone, false)
  assert.deepEqual(r.calls, ['sent'], 'today’s dispatch is done')
})

test('leaving the group choice sends today’s list as before', async () => {
  const r = realm()
  await r.open()
  await r.press('group')
  r.tick('import')
  await r.press('ungroup')
  await r.press('approve')
  assert.equal(r.starts.length, 3)
  assert.equal(r.game.groups, undefined)
})

test('sessions in a group come back one at a time', () => {
  const r = realm()
  for (const id of ['import', 'export']) {
    send(r.game, r.world().tasks.get(id), { thread: id, mode: 'build', group: 'crew' })
    join(r.game, id, { ...crew, tasks: ['import', 'export', 'trip'] })
  }
  const standing = () => outings(r.game, r.world().tasks, r.world().team).map((g) => `${g.name} ${g.back}/${g.total}`)
  assert.deepEqual(standing(), ['Keep names intact 0/2'])
  r.reports.set('import', { status: 'idle' })
  assert.deepEqual(standing(), ['Keep names intact 1/2'])
  // Finished work leaves the desk but still counts as back.
  G.change(r.game, r.world().tasks.get('import'), { status: 'done' })
  assert.deepEqual(standing(), ['Keep names intact 1/2'])
  const { tasks, team } = r.world()
  assert.deepEqual(mates(r.game, groupOf(r.game, 'export'), 'export', tasks, team).map((m) => [m.id, m.done]), [['import', true]])
  assert.equal(groupWaiting(r.game, 'trip').id, 'crew')
  G.change(r.game, tasks.get('export'), { status: 'done' })
  assert.deepEqual(standing(), [], 'the line goes when nobody is out')
  assert.equal(groupWaiting(r.game, 'trip').id, 'crew', 'and the last task can still follow')
})

test('a task that goes out alone, or is detached, leaves its group', () => {
  const game = {}
  join(game, 'a', { ...crew, tasks: ['b', 'c'] })
  join(game, 'b', { ...crew, tasks: [] })
  join(game, 'c')
  assert.deepEqual([game.groups.crew.sent, game.groups.crew.later], [['a', 'b'], []])
  join(game, 'a')
  join(game, 'b')
  assert.equal('groups' in game, false)
})

test('older and damaged saves load without groups, and good ones survive', () => {
  const { game, inventory } = realm()
  const old = { ...game, envoys: { import: { thread: 'one', project: 'harbor', mode: 'build', at: 1 } } }
  const loaded = G.migrate(old, inventory)
  assert.equal('groups' in loaded, false)
  assert.deepEqual(loaded.envoys, old.envoys)
  assert.equal(groupOf(loaded, 'import'), null)
  assert.equal(groupWaiting(loaded, 'import'), null)
  assert.deepEqual(outings(loaded, new Map(), []), [])
  for (const groups of [null, 'x', [], { crew: null }, { crew: { name: 'x' } }, { crew: { name: '', sent: ['a'] } }, { crew: { name: 'x', sent: 'a' } }])
    assert.equal('groups' in G.migrate({ ...game, groups }, inventory), false)
  const good = { crew: { name: 'Crew', outcome: 'Lists', at: 5, sent: ['a', 'a', 3], later: null } }
  assert.deepEqual(G.migrate({ ...game, groups: good }, inventory).groups, { crew: { name: 'Crew', outcome: 'Lists', at: 5, sent: ['a'], later: [] } })
  // An envoy whose group is gone is simply ungrouped.
  assert.equal(groupOf({ envoys: { a: { group: 'gone' } } }, 'a'), null)
  const many = Object.fromEntries(Array.from({ length: 60 }, (_, n) => ['g' + n, { name: 'G' + n, at: n, sent: ['t' + n], later: [] }]))
  const kept = tidyGroups(many, { t0: { group: 'g0' } })
  assert.equal(Object.keys(kept).length, 40)
  assert.ok(kept.g0 && kept.g59 && !kept.g1, 'a group still out outlives newer ones')
})

test('only a known miss is called ungrouped', () => {
  const e = (joined, phase = 'back', at = 0) => ({ group: 'crew', joined, phase, at })
  assert.equal(strayed(e('crew')), false)
  assert.equal(strayed(e(undefined)), false, 'an older server says nothing about groups')
  assert.equal(strayed(e('')), true)
  assert.equal(strayed(e('', 'working', 1000), 61000), false, 'it may still be joining')
  assert.equal(strayed(e('', 'working', 1000), 400000), true)
  assert.equal(strayed({ joined: '', phase: 'back' }), false)
})

test('a group past a day’s review says so, and leaves the choice open', async () => {
  const rows = (n) => Array(n).fill({})
  assert.equal(crowding([], rows(3)), '')
  assert.match(crowding([], rows(4)), /4 sessions to review/)
  assert.match(crowding([{ phase: 'working' }, { phase: 'working' }], rows(2)), /2 sessions are already out, so this makes 4/)
  assert.match(crowding(Array(3).fill({ phase: 'back' }), rows(2)), /Look at those before you send more/)
  const r = realm()
  r.inventory.tasks.push(task('a', 'beacon', 'A'), task('b', 'beacon', 'B'))
  for (const id of ['a', 'b']) send(r.game, r.world().tasks.get(id), { thread: id, mode: 'build' })
  await r.open(gathered())
  assert.match(r.root.innerHTML, /Send 2 anyway/)
})

// Groups the player made in T3. One has a name longer than Meridian would give,
// and the other has no icon.
const rocket = { kind: 'lucide', name: 'rocket', color: 'orange' }
const release = { id: 'release', name: 'Autumn release: crew lists, lamps and every round trip', icon: rocket, projects: ['harbor'] }
const bare = { id: 'bare', name: 'Lamps & <crew>', icon: null, projects: ['harbor', 'tidepool'] }

test('a theme can go into a group T3 already has, exactly as T3 names it', async () => {
  const r = realm({ groups: [release, bare] })
  await r.open(gathered())
  assert.match(r.root.innerHTML, /<option value="release" >Autumn release: crew lists, lamps and every round trip · Harbor</)
  assert.match(r.root.innerHTML, /Lamps &amp; &lt;crew&gt; · Harbor and Tidepool</)
  r.into('release')
  assert.match(r.root.innerHTML, /<option value="release" selected>/)
  assert.doesNotMatch(r.root.innerHTML, /data-group-name/, 'T3 has already named it')
  await r.press('approve')
  assert.deepEqual(r.starts.map((s) => input(s.message).group), Array(2).fill({ id: 'release', name: release.name, icon: rocket }))
  assert.equal(r.starts[0].title, release.name + ' · Import crew names')
  assert.match(r.starts[0].message, /Keep names intact when moving a crew list\./, 'the theme still says what they share')
  assert.equal(r.game.envoys.export.group, 'release')
  const loaded = G.migrate(structuredClone(r.game), r.inventory).groups
  assert.deepEqual(Object.keys(loaded), ['release'])
  assert.deepEqual([loaded.release.name, loaded.release.icon, loaded.release.later], [release.name, rocket, ['trip']])
  // The one that waited follows with the same name and icon.
  assert.deepEqual(input(sharedNote(groupWaiting({ ...r.game, groups: loaded }, 'trip'), [])).group, { id: 'release', name: release.name, icon: rocket })
})

test('a group without an icon stays without one', async () => {
  const r = realm({ groups: [bare] })
  await r.open(gathered())
  r.into('bare')
  await r.press('approve')
  assert.deepEqual(input(r.starts[0].message).group, { id: 'bare', name: 'Lamps & <crew>' })
  const { groups } = G.migrate(structuredClone(r.game), r.inventory)
  assert.equal(groups.bare.icon, null)
  assert.deepEqual(input(sharedNote({ id: 'bare', ...groups.bare }, [])).group, { id: 'bare', name: 'Lamps & <crew>' })
})

test('one ticked task is enough for a group T3 already has', async () => {
  const r = realm({ groups: [release] })
  await r.open()
  await r.press('group')
  r.tick('lamps')
  assert.match(r.root.innerHTML, /A new group needs tasks from two projects/)
  r.into('release')
  r.tick('lamps', false)
  const held = /data-morning="approve"[^>]* disabled/
  assert.match(r.root.innerHTML, /Tick the tasks to add, or choose Don’t group/)
  assert.match(r.root.innerHTML, held)
  r.tick('lamps')
  assert.doesNotMatch(r.root.innerHTML, held)
  await r.press('approve')
  const joined = r.starts.filter((s) => s.message.includes('t3_thread_group'))
  assert.deepEqual(joined.map((s) => s.task), ['lamps'])
  assert.equal(input(joined[0].message).group.id, 'release')
  assert.equal(r.starts.length, 3, 'the rest go out as usual')
  assert.equal(r.game.envoys.import.group, undefined)
})

test('the choice can change until a session has gone', async () => {
  const r = realm({ groups: [release, bare] })
  r.reply.fail.add('import').add('export')
  await r.open(gathered())
  r.into('release')
  await r.press('approve')
  assert.match(r.root.innerHTML, /data-group-into/, 'nothing went, so it is still open')
  r.into('')
  assert.match(r.root.innerHTML, /value="Keep names intact"/, 'the new name was kept')
  r.into('bare')
  r.reply.fail.add('export')
  await r.press('approve')
  assert.match(r.root.innerHTML, /Goes into <strong>Lamps &amp; &lt;crew&gt;</)
  assert.doesNotMatch(r.root.innerHTML, /data-group-into/)
  await r.press('again', 'export')
  assert.deepEqual(r.game.groups.bare.sent, ['import', 'export'])
})

test('a lost answer is looked for in the group it was sent to', async () => {
  const r = realm({ groups: [bare] })
  r.reply.lose.add('import')
  await r.open(gathered())
  r.into('bare')
  await r.press('approve')
  assert.match(r.root.innerHTML, /Goes into <strong>Lamps/)
  r.reply.found = 'thread-found'
  await r.press('check', 'import')
  assert.equal(r.checks.at(-1).message, r.starts[0].message)
  assert.deepEqual([r.game.groups.bare.sent, r.game.groups.bare.icon], [['import'], null])
})

test('a group that has gone from T3 is not chosen for the player', async () => {
  const r = realm({ groups: [release] })
  const page = gathered()
  await r.open(page)
  r.into('release')
  // One project doesn't answer, so the group may still be there.
  Object.assign(r.reply, { groups: [], partial: true })
  await r.press('look')
  assert.match(r.root.innerHTML, /<option value="release" selected>/)
  assert.match(r.root.innerHTML, /a group may be missing/)
  assert.deepEqual(r.notices, [])
  // It was renamed there.
  Object.assign(r.reply, { groups: [{ ...release, name: 'Winter release' }], partial: false })
  await r.press('look')
  assert.match(r.root.innerHTML, /<option value="release" selected>Winter release · Harbor</)
  r.reply.groups = []
  await r.press('look')
  assert.match(r.notices[0], /Winter release” is no longer in T3 Code/)
  assert.match(r.root.innerHTML, /value="Keep names intact"/)
  await r.press('approve')
  assert.deepEqual(Object.keys(r.game.groups), ['crew'])
})

test('a later session uses the name the group now has in T3', async () => {
  const r = realm()
  join(r.game, 'import', { ...crew, tasks: ['trip'] })
  send(r.game, r.world().tasks.get('import'), { thread: 'one', mode: 'build', group: 'crew' })
  r.reply.groups = [{ id: 'crew', name: 'Crew lists', icon: rocket, projects: ['harbor'] }]
  await r.open({ ...groupWaiting(r.game, 'trip'), rows: ['export'], later: [] })
  assert.match(r.root.innerHTML, /Goes into <strong>Crew lists</)
  await r.press('approve')
  assert.deepEqual(input(r.starts[0].message).group, { id: 'crew', name: 'Crew lists', icon: rocket })
  assert.deepEqual([r.game.groups.crew.name, r.game.groups.crew.sent], ['Crew lists', ['import', 'export']])
})

test('a late answer from T3 never splits the sessions sent together', async () => {
  const r = realm()
  join(r.game, 'import', crew)
  send(r.game, r.world().tasks.get('import'), { thread: 'one', mode: 'build', group: 'crew' })
  // The group was renamed in T3, and the answer comes between two starts.
  r.reply.groups = [{ id: 'crew', name: 'Crew lists', icon: null, projects: ['harbor'] }]
  let answer
  r.reply.hold = new Promise((done) => (answer = done))
  r.reply.during = async (id) => {
    if (id !== 'export') return
    answer()
    await new Promise((done) => setTimeout(done, 5))
  }
  r.reply.fail.add('lamps')
  await r.open({ id: 'crew', ...r.game.groups.crew, rows: ['export', 'lamps'], later: [] })
  await r.press('approve')
  while (r.morning.busy()) await new Promise((done) => setTimeout(done, 5))
  assert.match(r.root.innerHTML, /Goes into <strong>Keep names intact</)
  await r.press('again', 'lamps')
  assert.deepEqual(r.starts.map((s) => s.task), ['export', 'lamps', 'lamps'])
  const [first, ...others] = r.starts.map((s) => input(s.message).group)
  assert.deepEqual([first.name, first.icon.name], ['Keep names intact', 'link'])
  for (const other of others) assert.deepEqual(other, first)
  assert.equal(r.game.groups.crew.name, 'Keep names intact')
})

test('the next visit uses the name a chosen group has by then', async () => {
  const r = realm({ groups: [release] })
  const close = await r.open()
  await r.press('group')
  r.into('release')
  r.tick('lamps')
  r.reply.fail.add('import')
  await r.press('approve')
  assert.match(r.root.innerHTML, /Goes into <strong>Autumn release/)
  close()
  await new Promise((done) => setTimeout(done, 5))
  r.reply.groups = [{ ...release, name: 'Winter release', icon: null }]
  await r.open()
  assert.match(r.root.innerHTML, /Goes into <strong>Winter release</)
  r.tick('import')
  await r.press('approve')
  assert.deepEqual(input(r.starts.at(-1).message).group, { id: 'release', name: 'Winter release' })
  assert.deepEqual(r.game.groups.release.sent, ['lamps', 'import'])
})

test('a group ID that JavaScript already uses is only an ID', async () => {
  for (const id of ['constructor', 'toString', '__proto__']) {
    const r = realm({ groups: [{ ...bare, id }] })
    await r.open(gathered())
    r.into(id)
    assert.match(r.root.innerHTML, /data-group-into/, 'nothing has gone into it yet')
    await r.press('approve')
    assert.deepEqual(r.starts.map((s) => input(s.message).group.id), [id, id])
    assert.doesNotMatch(r.root.innerHTML, /did not start/)
    // The save goes through JSON, and is tidied when it loads.
    const { groups } = G.migrate(JSON.parse(JSON.stringify(r.game)), r.inventory)
    assert.deepEqual(Object.entries(groups).map(([key, g]) => [key, g.name, g.sent]), [[id, 'Lamps & <crew>', ['import', 'export']]])
    assert.equal(groupOf({ ...r.game, groups }, 'import').id, id)
    // Another task can still join it, and one can leave.
    const later = { ...r.game, groups }
    join(later, 'lamps', { ...bare, id })
    join(later, 'import', null)
    assert.deepEqual(Object.entries(later.groups).map(([key, g]) => [key, g.sent]), [[id, ['export', 'lamps']]])
  }
})

test('without an answer about groups, a new one still works', async () => {
  for (const groups of [undefined, null, 'x']) {
    const r = realm({ groups: [] })
    r.reply.groups = groups
    await r.open(gathered())
    assert.doesNotMatch(r.root.innerHTML, /data-group-into/)
    await r.press('approve')
    assert.equal(r.starts.length, 2)
  }
})

test('a damaged icon in the save is dropped, and the group kept', () => {
  const of = (icon) => tidyGroups({ g: { name: 'G', at: 1, sent: ['a'], later: [], icon } }).g
  for (const icon of [undefined, 'x', 7, [], {}, { kind: 3 }]) assert.equal('icon' in of(icon), false)
  assert.equal(of(null).icon, null)
  assert.deepEqual(of({ ...rocket, extra: {} }).icon, rocket)
})

test('a long-lived group names only its latest finished work', () => {
  const others = ['A', 'B', 'C', 'D', 'E'].map((title) => ({ title, project: 'Harbor', done: true }))
  assert.match(sharedNote(crew, others), /Already done: "C" in Harbor, "D" in Harbor and "E" in Harbor\./)
  assert.doesNotMatch(sharedNote(crew, others), /"B"/)
})
