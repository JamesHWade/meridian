import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { send, envoys } from './public/handoff.mjs'
import { dispatchable } from './public/sessions.mjs'
import { proclaim } from './public/decrees.mjs'
import { agentFor, approval, choose, createMorning, createRun, crowded, levelsFor, rank, retryTarget, room, startRequest, swap } from './public/dispatch.mjs'

const checks = [
  { text: 'The export opens in Excel', done: false },
  { text: 'The tests pass', done: false },
]
const id = (project, n) => `gh:owner/${project}#${n}`
const issue = (project, n, fields = {}) => ({
  id: id(project, n),
  project,
  source: 'github',
  title: `Add export ${n}`,
  ref: '#' + n,
  url: `https://github.com/owner/${project}/issues/${n}`,
  status: 'todo',
  blockedBy: [],
  requires: '',
  checklist: checks,
  ...fields,
})
const scout = { role: 'needs-triage', checklist: [] }

function setup(...list) {
  const inventory = {
    projects: ['port', 'cove', 'fjord', 'reef'].map((name) => ({
      id: name,
      name,
      path: 'code/' + name,
      repo: 'owner/' + name,
    })),
    tasks: list,
  }
  const game = G.initial(inventory)
  const world = () => ({ game, ...G.catalog(inventory, game), now: 0 })
  return { game, inventory, world, ranked: () => rank(world()), list: (team = []) => choose({ ...world(), team }) }
}
const team = (...kinds) => kinds.map((phase) => ({ phase }))
const lane = (rows, name) => rows.filter((r) => r.lane === name).map((r) => r.id)

test('a parent and covered work stay visible without consuming a build or unlocking a dependent', () => {
  const parent = issue('port', 1)
  const child = issue('port', 2, { parent: parent.id, openPulls: [{ repo: 'owner/code', number: 35 }] })
  const waiting = issue('port', 3, { blockedBy: [child.id] })
  const free = issue('port', 4)
  const { game, world, inventory, ranked, list } = setup(parent, child, waiting, free)
  const suggestions = () => G.suggest(game, world().tasks).map((t) => t.id)
  assert.deepEqual(ranked().send, [free.id])
  assert.deepEqual(suggestions(), [free.id])
  assert.deepEqual(list().rows, [{ lane: 'send', id: free.id }])
  assert.equal(list().own, '')
  assert.equal(world().tasks.size, 4)
  assert.equal(world().tasks.get(waiting.id).status, 'blocked')
  assert.equal(game.gold, 25)
  assert.deepEqual(game.history, [])
  for (const t of [child, parent]) assert.equal(dispatchable(world().tasks.get(t.id), world().projects), false)
  G.plan(game, world().tasks.get(child.id))
  assert.equal(G.nextMove(game, world().tasks), undefined)
  assert.equal(list().own, '')
  assert.equal(game.copies[child.id].openPulls, undefined)
  inventory.errors = { port: 'offline' }
  assert.deepEqual(ranked().send, [free.id])
  assert.equal(world().tasks.get(child.id).pullsStale, true)
  inventory.errors = {}
  child.openPulls = []
  assert.deepEqual(ranked().send, [free.id], 'planned work is left out of the dispatch')
  assert.equal(G.nextMove(game, world().tasks).id, child.id)
  assert.equal(world().tasks.get(waiting.id).status, 'blocked')
  child.status = 'done'
  assert.ok(suggestions().includes(waiting.id))
})

test('a parent whose open children are outside the imported page is still held', () => {
  const { game, world, ranked } = setup(issue('port', 1, { hasOpenChildren: true }))
  assert.deepEqual(ranked().send, [])
  assert.deepEqual(G.suggest(game, world().tasks), [])
})

test('only open, unsent work with a checkout goes to an agent', () => {
  const { game, inventory, ranked, world } = setup(
    issue('port', 1),
    issue('port', 2),
    issue('port', 3, { status: 'done' }),
    issue('port', 4, { blockedBy: [id('port', 1)], status: 'blocked' }),
    issue('port', 5, { missing: true }),
    issue('cove', 6),
  )
  inventory.projects[1].path = ''
  send(game, world().tasks.get(id('port', 2)), { thread: 't2', mode: 'build', now: 1 })
  assert.deepEqual(ranked().send, [id('port', 1)])
})

test('a dependency in prose holds a task back and lifts the one it waits for', () => {
  const { ranked } = setup(
    issue('port', 1),
    issue('port', 2),
    issue('port', 3, { notes: 'Some context. Depends on #2.' }),
    issue('cove', 4, { notes: 'Blocked by owner/port#2' }),
    issue('cove', 5, { notes: 'See #4 for the story.' }),
  )
  const { send, why } = ranked()
  assert.equal(send[0], id('port', 2))
  assert.equal(why.get(id('port', 2)), '2 tasks wait for it')
  assert.ok(!send.includes(id('port', 3)) && !send.includes(id('cove', 4)))
  assert.ok(send.includes(id('cove', 5)), 'a mention is not a dependency')
})

test('a closed prerequisite holds nothing back', () => {
  const { ranked } = setup(issue('port', 1, { status: 'done' }), issue('port', 2, { notes: 'Depends on #1.' }))
  assert.deepEqual(ranked().send, [id('port', 2)])
})

test('roadmaps, parents and parked issues are never suggested', () => {
  const { ranked } = setup(
    issue('port', 1, { title: 'Roadmap for exports' }),
    issue('port', 2),
    issue('port', 3, { notes: 'Part of #2.' }),
    issue('port', 4, { title: 'Defer the old format' }),
    issue('port', 5, { notes: '**On hold** until spring' }),
    issue('port', 6, { checklist: [{ text: '#7 parser' }, { text: '#8 writer' }] }),
  )
  assert.deepEqual(ranked().send, [id('port', 3)])
})

test('releases, choices and work in progress stay with the player', () => {
  const { ranked } = setup(
    issue('port', 1, { title: 'Release 2.0', role: 'ready-for-agent' }),
    issue('port', 2, { status: 'doing' }),
    issue('port', 3, { role: 'ready-for-human' }),
    issue('port', 4, { role: 'needs-info' }),
    issue('port', 5),
  )
  const { send, scout, self } = ranked()
  assert.deepEqual([send, scout], [[id('port', 5)], []])
  assert.deepEqual(new Set(self), new Set([id('port', 1), id('port', 2), id('port', 3)]))
})

test('an agent label, a due date and a finish line each come first', () => {
  for (const better of [{ role: 'ready-for-agent' }, { due: '2020-01-01' }, { priority: 'high' }]) {
    const { ranked } = setup(issue('port', 1), issue('port', 2, better))
    assert.equal(ranked().send[0], id('port', 2), JSON.stringify(better))
  }
  const { ranked } = setup(issue('port', 1, { checklist: [] }), issue('port', 2))
  assert.equal(ranked().send[0], id('port', 2))
})

test('a full list is three builds in three projects and two scouts', () => {
  const tasks = ['port', 'cove', 'fjord', 'reef'].flatMap((p) => [issue(p, 1), issue(p, 2), issue(p, 3, scout)])
  const { list } = setup(...tasks)
  const { rows, note, own } = list()
  const project = (id) => id.split(/[/#]/)[1]
  assert.equal(new Set(lane(rows, 'send').map(project)).size, 3)
  assert.equal(new Set(lane(rows, 'scout').map(project)).size, 2)
  assert.equal(rows.length, 5)
  assert.equal(note, '')
  assert.ok(!rows.some((r) => r.id === own))
})

test('the same portfolio gives the same list in any order', () => {
  const tasks = ['port', 'cove', 'fjord'].flatMap((p) => [issue(p, 1), issue(p, 2), issue(p, 3, scout)])
  const one = setup(...tasks).list()
  const two = setup(...tasks.reverse()).list()
  assert.deepEqual([one.rows, one.own], [two.rows, two.own])
})

test('every session already out takes a place, and three waiting stop the builds', () => {
  assert.deepEqual(room([]), { builds: 3, scouts: 2, note: '' })
  const size = (...kinds) => {
    const { builds, scouts, note } = room(team(...kinds))
    assert.ok(note)
    return [builds, scouts]
  }
  assert.deepEqual(size('back'), [2, 1])
  assert.deepEqual(size('working', 'asking'), [1, 1])
  assert.deepEqual(size('working', 'working', 'sent'), [0, 0])
  assert.deepEqual(size('back', 'failed', 'asking', 'back'), [0, 0])
  assert.match(room(team('back', 'back', 'back')).note, /^3 sessions are waiting for you\./)
  const { list } = setup(issue('port', 1), issue('cove', 2, scout))
  assert.deepEqual(list(team('back', 'back', 'back')).rows, [])
})

test('what came back is listed from the envoys the save already holds', () => {
  const { game, world } = setup(issue('port', 1), issue('cove', 2))
  const { tasks } = world()
  for (const n of [id('port', 1), id('cove', 2)]) send(game, tasks.get(n), { thread: 't' + n, mode: 'build', now: 1 })
  const reports = new Map([['t' + id('port', 1), { status: 'idle' }], ['t' + id('cove', 2), { status: 'running' }]])
  const { back } = choose({ ...world(), team: envoys(game, tasks, reports) })
  assert.deepEqual(back.map((e) => e.id), [id('port', 1)])
})

test('your one task is planned work first, then something only you can settle', () => {
  const { game, list } = setup(issue('port', 1), issue('port', 2, { role: 'ready-for-human' }), issue('cove', 3, { role: 'ready-for-human' }))
  const first = list().own
  assert.ok([id('port', 2), id('cove', 3)].includes(first))
  const other = first === id('port', 2) ? id('cove', 3) : id('port', 2)
  game.plan = [other]
  assert.equal(list().own, other)
})

test('a full turn is never asked to take more', () => {
  const { game, list, world } = setup(...[1, 2, 3, 4].map((n) => issue('port', n, { role: 'ready-for-human' })))
  game.plan = [1, 2, 3].map((n) => id('port', n))
  for (const n of [1, 2, 3]) send(game, world().tasks.get(id('port', n)), { thread: 't' + n, mode: 'build', now: 1 })
  assert.equal(list().own, '')
})

test('swap keeps moving, avoids projects already in the lane and comes round again', () => {
  const { list, world } = setup(issue('port', 1, { priority: 'high' }), issue('port', 2), issue('port', 3), issue('cove', 4, { priority: 'high' }), issue('cove', 5))
  const { pools, own } = list()
  const rows = [{ id: id('port', 1), lane: 'send' }, { id: id('cove', 4), lane: 'send' }]
  const st = { ...world(), pools, rows, own: '', passed: new Set() }
  assert.ok(own)
  const seen = []
  for (let k = 0; k < 4; k++) {
    const next = swap(st, 'send', rows[0].id)
    st.passed.add(rows[0].id)
    rows[0].id = next
    seen.push(next)
  }
  assert.deepEqual(new Set(seen), new Set([1, 2, 3].map((n) => id('port', n))))
  assert.equal(swap({ ...st, pools: { ...pools, scout: [] } }, 'scout', 'x'), '')
})

test('only a second build in one project gets the note', () => {
  const { world } = setup(issue('port', 1), issue('port', 2), issue('port', 3), issue('cove', 4))
  const rows = [['port', 1, 'send'], ['cove', 4, 'send'], ['port', 2, 'send'], ['port', 3, 'scout']].map(([p, n, lane]) => ({ id: id(p, n), lane }))
  assert.deepEqual([...crowded(rows, world().tasks)], [id('port', 2)])
})

test('the button says exactly what will happen', () => {
  const rows = (s, c) => [...Array(s).fill({ lane: 'send' }), ...Array(c).fill({ lane: 'scout' })]
  assert.equal(approval(rows(3, 2)), 'Send 3 and scout 2')
  assert.equal(approval(rows(1, 0)), 'Send 1')
  assert.equal(approval(rows(0, 2)), 'Scout 2')
})

test('a start request is what the composer sends, plus the task it belongs to', () => {
  const job = { id: 'a', project: 'port', mode: 'scout', worktree: true, briefs: { build: 'Build it', scout: 'Look at it' } }
  assert.deepEqual(startRequest(job, { provider: 'codex', model: 'm', effort: 'high' }), {
    project: 'port',
    thread: '',
    message: 'Look at it',
    skills: [],
    provider: 'codex',
    model: 'm',
    effort: 'high',
    worktree: true,
    task: 'a',
    mode: 'scout',
  })
})

test('a chosen skill ends the prompt, where T3 reads it, and a scout stays read-only', () => {
  const job = { id: 'a', project: 'port', mode: 'build', worktree: true, briefs: { build: 'Build it', scout: 'Look at it' } }
  const build = startRequest(job, {}, ['diagnosing-bugs'])
  assert.deepEqual(build.skills, ['diagnosing-bugs'])
  assert.match(build.message, /^Build it\n\nUse this skill: \$diagnosing-bugs$/)
  assert.match(startRequest({ ...job, mode: 'scout' }, {}, ['research']).message, /Stay read-only and use this skill: \$research$/)
})

test('one agent takes the list, and an old choice T3 no longer offers is dropped', () => {
  const host = { defaults: ['port'], models: { codex: ['m1', 'm2'], claudeAgent: [] }, efforts: { codex: ['low', 'high'] } }
  const saved = { provider: 'codex', model: 'm2', effort: 'high' }
  assert.deepEqual(agentFor(host, ['port'], saved).agent, saved)
  assert.equal(agentFor(host, ['port', 'cove'], { provider: '' }).agent.provider, 'codex')
  assert.equal(agentFor(host, ['port'], { provider: '' }).agent.provider, '')
  assert.equal(agentFor(host, ['cove'], { provider: 'gone', model: 'x', effort: 'max' }).agent.model, 'm1')
  assert.equal(agentFor(host, ['cove'], { ...saved, effort: 'max' }).agent.effort, '')
})

test('effort levels are read per provider or per model', () => {
  const flat = { efforts: { codex: ['low', 'high'] } }
  const nested = { efforts: { codex: { m1: ['high'], '': ['low'] } } }
  assert.deepEqual(levelsFor(flat, 'codex', 'm1'), ['low', 'high'])
  assert.deepEqual(levelsFor(nested, 'codex', 'm1'), ['high'])
  assert.deepEqual(levelsFor(nested, 'codex', 'typed'), ['low'])
  for (const host of [flat, nested, {}]) assert.deepEqual(levelsFor(host, 'other', 'm'), [])
  const host = { ...nested, defaults: [], models: { codex: ['m1', 'm2'] } }
  assert.equal(agentFor(host, ['port'], { provider: 'codex', model: 'm2', effort: 'high' }).agent.effort, '')
})

function runner(replies = {}, healthy = true) {
  const calls = []
  let changes = 0
  const run = createRun({
    changed: () => changes++,
    healthy: async () => healthy,
    async start(id) {
      calls.push(id)
      await null
      const reply = replies[id]?.shift?.()
      if (reply) throw reply
    },
  })
  const states = () => Object.fromEntries([...run.marks].map(([id, m]) => [id, m.state]))
  return { run, calls, states, changes: () => changes }
}

test('a double click starts each task once', async () => {
  const { run, calls } = runner()
  const both = await Promise.all([run.send(['a', 'b']), run.send(['a', 'b'])])
  assert.deepEqual(both, [true, false])
  assert.deepEqual(calls, ['a', 'b'])
  assert.equal(await run.send(['a', 'b']), false, 'sent tasks stay sent')
  assert.equal(calls.length, 2)
})

test('a failure in the middle marks its own row, and a retry sends only that one', async () => {
  const { run, calls, states } = runner({ b: [new Error('No provider')] })
  await run.send(['a', 'b', 'c'])
  assert.deepEqual(states(), { a: 'sent', b: 'failed', c: 'sent' })
  assert.equal(run.marks.get('b').error, 'No provider')
  await run.send(['a', 'b', 'c'])
  assert.deepEqual(calls, ['a', 'b', 'c', 'b'])
  assert.deepEqual(states(), { a: 'sent', b: 'sent', c: 'sent' })
})

test('the rest wait when T3 has closed or the save is behind', async () => {
  const closed = runner({ a: [new Error('T3 closed')] }, false)
  await closed.run.send(['a', 'b'])
  assert.deepEqual(closed.calls, ['a'])
  const behind = runner({ a: [Object.assign(new Error('Newer save'), { halt: true })] })
  await behind.run.send(['a', 'b'])
  assert.deepEqual(behind.states(), { a: 'failed' })
  assert.equal(behind.run.under, null)
})

test('a start with no clear answer stops the list and is never sent again unasked', async () => {
  const unsure = () => Object.assign(new Error('T3 did not say'), { unsure: true })
  const { run, calls, states } = runner({ a: [unsure(), unsure()] })
  await run.send(['a', 'b'])
  assert.deepEqual(states(), { a: 'unsure' })
  await run.send(['a', 'b'])
  assert.deepEqual(calls, ['a', 'b'], 'the next send leaves it out')
  assert.equal(await run.send(['a']), false)
  await run.send(['a'], true)
  assert.deepEqual(states(), { a: 'unsure', b: 'sent' })
  await run.send(['a'], true)
  assert.deepEqual(calls, ['a', 'b', 'a', 'a'])
  assert.equal(states().a, 'sent')
})

test('stop lets the current start finish and sends no more', async () => {
  const { run, calls, states } = runner()
  const going = run.send(['a', 'b', 'c'])
  run.stop()
  await going
  assert.deepEqual(calls, ['a'])
  assert.deepEqual(states(), { a: 'sent' })
})

test('a slow start says so while it waits', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let answer
  const run = createRun({ changed() {}, healthy: async () => true, start: () => new Promise((done) => (answer = done)) })
  const going = run.send(['a'])
  t.mock.timers.tick(5900)
  assert.ok(!run.marks.get('a').slow)
  t.mock.timers.tick(200)
  assert.ok(run.marks.get('a').slow)
  answer()
  await going
  assert.deepEqual(run.marks.get('a'), { state: 'sent' })
})

test('the save keeps the day and the answer, and survives a damaged one', () => {
  const { game, inventory } = setup(issue('port', 1))
  const after = (morning) => G.migrate({ ...game, gold: 7, morning }, inventory)
  assert.deepEqual(after({ day: '2026-12-22', was: 'sent', extra: 1 }).morning, { day: '2026-12-22', was: 'sent' })
  for (const bad of [undefined, null, 'sent', 7, [], {}, { day: '2026-12-22' }, { day: 'today', was: 'sent' }, { day: '2026-12-22', was: '<b>' }]) {
    const saved = after(bad)
    assert.ok(!('morning' in saved), JSON.stringify(bad))
    assert.equal(saved.gold, 7)
  }
})

test('uncertain retries reconnect to the recorded destination, including legacy T3 starts', async () => {
  const requests = []
  const request = async (action, { backend }) => {
    requests.push([action, backend])
    if (backend === 'copilot') {
      return {
        state: 'signed_out',
        id: 'copilot',
        name: 'GitHub Copilot',
        setup: { loginCommand: 'copilot login' },
      }
    }
    return { state: backend === 'gone' ? 'missing' : 'ready', id: backend }
  }
  const direct = await retryTarget(request, { backend: 'claude', skills: [] }, [])
  assert.equal(direct.host.id, 'claude')
  assert.equal(direct.backend, 'claude')
  const legacy = await retryTarget(request, { skills: ['diagnosing-bugs'] }, [])
  assert.equal(legacy.backend, 't3')
  assert.deepEqual(legacy.skills, ['diagnosing-bugs'])
  await assert.rejects(retryTarget(request, { backend: 'gone' }, []), /original agent is unavailable/)
  await assert.rejects(retryTarget(request, { backend: 'copilot' }, []), /copilot login/)
  assert.deepEqual(requests, [['status', 'claude'], ['status', 't3'], ['status', 'gone'], ['status', 'copilot']])
})

function morning(...tasks) {
  const { game, world } = setup(...tasks)
  const server = { starts: [] }
  const app = {
    world: () => ({ ...world(), team: envoys(game, world().tasks, new Map()), supplyLines: [], day: G.today() }),
    job: (id) => ({ id, project: world().tasks.get(id).project, mode: 'build', briefs: { build: 'Do it' }, worktree: true }),
    request: async (action) => (action === 'started' ? { starts: server.starts } : {}),
    sent: (id, thread, mode) => send(game, world().tasks.get(id), { thread, mode }),
    saved: async () => true,
    refresh() {},
    notify() {},
  }
  return { game, server, morning: createMorning(app) }
}

test('a start made in Sessions counts on every screen until the save has it', async () => {
  const task = issue('port', 1)
  const { game, morning: m } = morning(task)
  assert.equal(m.sending(task.id), '')
  assert.match(m.entry('line'), /1 to send/)
  m.track(task.id, 'starting', { skills: [], backend: 't3' })
  assert.equal(m.sending(task.id), 'starting')
  assert.doesNotMatch(m.entry('line'), /to send/, 'the morning dispatch leaves it out')

  // The answer was lost. It stays in doubt until something settles it.
  m.track(task.id, 'unsure')
  assert.equal(m.sending(task.id), 'unsure')
  m.track(task.id, '')
  assert.equal(m.sending(task.id), '')
  assert.match(m.entry('line'), /1 to send/)

  m.track(task.id, 'starting', { skills: [], backend: 't3' })
  send(game, task, { thread: 'one', mode: 'build' })
  await m.file(task.id, 'one')
  assert.equal(m.sending(task.id), '', 'the save answers from here')
})

test('a start from another window shows here, and so does one nobody confirmed', async () => {
  const [port, cove] = [issue('port', 1), issue('cove', 2)]
  const { game, server, morning: m } = morning(port, cove)
  server.starts = [
    { task: port.id, thread: '', mode: 'build', state: 'starting', age: 0 },
    { task: cove.id, thread: '', mode: 'build', state: 'unsure', age: 40 },
  ]
  await m.recover(true)
  assert.equal(m.sending(port.id), 'starting')
  assert.equal(m.sending(cove.id), 'unsure')
  server.starts = [{ task: port.id, thread: 'one', mode: 'build', state: 'started', age: 5 }]
  await m.recover(true)
  assert.equal(m.sending(port.id), '')
  assert.equal(game.envoys[port.id].thread, 'one')
})

test('Hear the Court decree reduces Morning dispatch suggested builds by one', () => {
  const tasks = ['port', 'cove', 'fjord', 'reef'].flatMap((p) => [issue(p, 1), issue(p, 2, scout)])
  const { game, list } = setup(...tasks)

  // Normal day: 3 builds and 2 scouts.
  assert.equal(lane(list().rows, 'send').length, 3)
  assert.equal(lane(list().rows, 'scout').length, 2)

  // Proclaim Hear the Court: suggests 1 fewer build (2 builds, still 2 scouts), and explains why.
  assert.ok(proclaim(game, 'court', 0))
  const underCourt = list()
  assert.equal(lane(underCourt.rows, 'send').length, 2)
  assert.equal(lane(underCourt.rows, 'scout').length, 2)
  assert.match(underCourt.note, /Hear the Court.*one fewer build/)

  // With 1 session already out under Hear the Court, builds drop to 1; with 2 out, 0.
  assert.equal(room(team('working'), 0, { buildReduction: 1 }).builds, 1)
  assert.equal(room(team('working', 'working'), 0, { buildReduction: 1 }).builds, 0)
  // Mechanical Clock extra build still adds +1 on top of the reduced cap (2 + 1 = 3).
  assert.equal(room([], 1, { buildReduction: 1 }).builds, 3)
})
