import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { applyActivity } from './public/arrivals.mjs'

const repo = 'Owner/Repo'

function setup() {
  const projects = [
    { id: 'alpha', name: 'Alpha', repo },
    { id: 'beta', name: 'Beta', repo: 'Team/Other' },
  ]
  const task = (id, project = 'alpha', status = 'todo') => ({
    id,
    project,
    source: 'github',
    title: id,
    ref: id.slice(3),
    status,
    blockedBy: [],
    requires: '',
    checklist: [],
  })
  const inventory = {
    projects,
    tasks: [task('gh:Owner/Repo#41'), task('gh:Owner/Repo#42'), task('gh:Team/Other#7', 'beta')],
  }
  return { inventory, game: G.initial(inventory) }
}

const event = (overrides = {}) => ({
  kind: 'issue',
  project: 'alpha',
  repo,
  number: 41,
  title: 'Ship the thing',
  url: 'https://github.com/Owner/Repo/issues/41',
  at: '2026-01-01T00:00:00.000Z',
  personal: true,
  ...overrides,
})

function task(inventory, game, id) {
  return G.catalog(inventory, game).tasks.get(id)
}

test('activity is oldest-first, uses game rewards, and records event metadata', () => {
  const { inventory, game } = setup()
  G.plan(game, task(inventory, game, 'gh:Owner/Repo#41'))
  game.built = [0]

  const newer = event({ number: 41, at: '2026-01-01T13:00:00Z', title: 'Planned work' })
  const older = event({ number: 42, at: '2026-01-01T12:00:00Z', title: 'Blocked work' })
  const awarded = applyActivity(game, inventory, [newer, older])

  assert.deepEqual(
    awarded.map((entry) => entry.eventKey),
    ['issue:owner/repo#42', 'issue:owner/repo#41'],
  )
  assert.deepEqual(
    awarded.map((entry) => entry.title),
    ['Closed #42 · Blocked work', 'Closed #41 · Planned work'],
  )
  assert.deepEqual(
    awarded.map((entry) => entry.time),
    [Date.parse(older.at), Date.parse(newer.at)],
  )
  assert.equal(awarded[0].gold, 15) // 10 unplanned + Observatory
  assert.equal(awarded[1].gold, 15) // 15 planned; same city has no second city bonus
  assert.equal(game.gold, 25 + 30)
  assert.equal(game.history[0], awarded[1])
  assert.equal(game.history[1], awarded[0])
  assert.equal(task(inventory, game, 'gh:Owner/Repo#42').status, 'done')
})

test('team closures close imported blocked copies without reward and respect a later reopen', () => {
  const { inventory, game } = setup()
  const id = 'gh:Owner/Repo#42'
  game.changes[id] = { memo: 'keep this note', archived: true, status: 'blocked' }
  game.plan = [id]
  game.timer = { id, until: Date.now() + 1_000 }

  const closure = event({ number: 42, personal: false, title: 'Closed by a teammate' })
  assert.deepEqual(applyActivity(game, inventory, [closure]), [])
  assert.equal(game.history.length, 0)
  assert.equal(game.changes[id].memo, 'keep this note')
  assert.equal(game.changes[id].archived, true)
  assert.equal(task(inventory, game, id).status, 'done')
  assert.deepEqual(game.plan, [id])
  assert.equal(game.timer, null)

  G.change(game, task(inventory, game, id), { status: 'todo' })
  assert.equal(task(inventory, game, id).status, 'todo')
  assert.deepEqual(applyActivity(game, inventory, [closure]), [])
  assert.equal(task(inventory, game, id).status, 'todo')
})

test('manual completion, reopening, and replay never pay twice', () => {
  const { inventory, game } = setup()
  const id = 'gh:Owner/Repo#41'
  G.plan(game, task(inventory, game, id))
  assert.equal(G.complete(game, task(inventory, game, id)), true)
  const before = game.gold
  const history = game.history.length
  G.change(game, task(inventory, game, id), { status: 'todo' })

  const closure = event({ number: 41, title: 'Closed after manual work' })
  assert.deepEqual(applyActivity(game, inventory, [closure]), [])
  assert.equal(game.gold, before)
  assert.equal(game.history.length, history)
  assert.equal(task(inventory, game, id).status, 'done')
  assert.deepEqual(applyActivity(game, inventory, [closure]), [])
  assert.equal(game.gold, before)
})

test('a personal merged PR can reward without adding a task, and is replay-safe', () => {
  const { inventory, game } = setup()
  const merged = event({
    kind: 'pr',
    project: 'alpha',
    number: 99,
    title: 'A merged change',
    url: 'https://github.com/Owner/Repo/pull/99',
    personal: true,
    at: '2026-02-03T04:05:06.007Z',
  })
  const awarded = applyActivity(game, inventory, [merged])

  assert.equal(awarded.length, 1)
  assert.equal(awarded[0].kind, 'complete')
  assert.equal(awarded[0].origin, 'pr')
  assert.equal(awarded[0].task, 'gh:owner/repo#99')
  assert.equal(awarded[0].title, 'Merged #99 · A merged change')
  assert.equal(awarded[0].time, Date.parse(merged.at))
  assert.equal(game.gold, 35)
  assert.equal(Object.keys(game.copies).length, 0)
  assert.deepEqual(applyActivity(game, inventory, [merged]), [])
  assert.equal(game.gold, 35)
})

test('non-personal PRs do not earn credit', () => {
  const { inventory, game } = setup()
  const merged = event({ kind: 'pr', number: 99, personal: false })
  assert.deepEqual(applyActivity(game, inventory, [merged]), [])
  assert.equal(game.gold, 25)
  assert.equal(game.history.length, 0)
  assert.equal(game.arrivals, undefined)
})

test('repository and project binding are exact, while repository case is ignored', () => {
  const { inventory, game } = setup()
  const good = event({ repo: 'OWNER/repo', title: 'Case-insensitive repo' })
  assert.equal(applyActivity(game, inventory, [good]).length, 1)

  const before = game.gold
  const badProject = event({ number: 50, project: 'beta', repo: 'OWNER/repo' })
  const badRepo = event({ number: 51, repo: 'owner/other' })
  const malformed = event({ number: 52.5 })
  assert.deepEqual(applyActivity(game, inventory, [badProject, badRepo, malformed]), [])
  assert.equal(game.gold, before)
})

test('unknown team closures remain retryable until the imported copy exists', () => {
  const { inventory, game } = setup()
  const closure = event({ number: 88, personal: false })
  assert.deepEqual(applyActivity(game, inventory, [closure]), [])
  assert.equal(game.arrivals?.['issue:owner/repo#88'], undefined)

  inventory.tasks.push({
    id: 'gh:Owner/Repo#88',
    project: 'alpha',
    source: 'github',
    title: 'Later import',
    status: 'todo',
    blockedBy: [],
    requires: '',
    checklist: [],
  })
  assert.deepEqual(applyActivity(game, inventory, [closure]), [])
  assert.equal(task(inventory, game, 'gh:Owner/Repo#88').status, 'done')
  assert.equal(game.arrivals['issue:owner/repo#88'], 'gh:Owner/Repo#88')
})

test('a rewarded issue imported later is closed without a second reward', () => {
  const { inventory, game } = setup()
  const closure = event({ number: 88, personal: true })
  const awarded = applyActivity(game, inventory, [closure])
  assert.equal(awarded.length, 1)
  const gold = game.gold

  inventory.tasks.push({
    id: 'gh:Owner/Repo#88',
    project: 'alpha',
    source: 'github',
    title: 'Later import',
    status: 'todo',
    blockedBy: [],
    requires: '',
    checklist: [],
  })
  assert.deepEqual(applyActivity(game, inventory, [closure]), [])
  assert.equal(game.gold, gold)
  assert.equal(task(inventory, game, 'gh:Owner/Repo#88').status, 'done')
})

test('invalid events do not throw or mutate the game', () => {
  const { inventory, game } = setup()
  const before = structuredClone(game)
  const invalid = [
    null,
    {},
    event({ at: 'not a date' }),
    event({ number: true }),
    event({ repo: 'owner/repo/extra' }),
    event({ personal: 'yes' }),
  ]
  assert.doesNotThrow(() => applyActivity(game, inventory, invalid))
  assert.deepEqual(game, before)
})

test('merged evidence advances exact Markdown tickets, protects edits and pays once per PR', () => {
  const { game, inventory } = setup()
  const merge = event({ kind: 'pr', number: 77 })
  const snapshot = {
    id: 'local:alpha/x/01',
    project: 'alpha',
    repo,
    ref: '.scratch/x/issues/01.md',
    pr: 77,
    done: true,
    checklist: [{ text: 'Verify', done: true }],
  }
  const partial = { ...snapshot, id: 'local:alpha/x/02', ref: '.scratch/x/issues/02.md', done: false }
  for (const s of [snapshot, partial]) {
    const t = {
      id: s.id,
      project: 'alpha',
      ref: s.ref,
      source: 'local',
      status: 'todo',
      blockedBy: [],
      checklist: [{ text: 'Verify', done: false }],
    }
    inventory.tasks.push(t)
    G.plan(game, t)
  }
  game.timer = { id: snapshot.id }
  applyActivity(game, inventory, [merge], [snapshot, partial])
  assert.equal(game.timer, null)
  assert.equal(game.gold, 40)
  assert.equal(G.earned(game).length, 1)
  assert.equal(task(inventory, game, snapshot.id).status, 'done')
  assert.equal(task(inventory, game, partial.id).status, 'todo')
  assert.equal(task(inventory, game, partial.id).checklist[0].done, true)
  G.change(game, task(inventory, game, snapshot.id), { status: 'todo', memo: 'A further check' })
  applyActivity(game, inventory, [merge], [snapshot, partial])
  assert.equal(task(inventory, game, snapshot.id).status, 'todo')
  assert.equal(G.reward(game, task(inventory, game, snapshot.id)), 0)
  assert.equal(game.gold, 40)
})

test('a merge still counts when its ticket left the open list first', () => {
  const { game, inventory } = setup()
  const ticket = {
    id: 'local:alpha/x/01',
    project: 'alpha',
    title: 'Verify the export',
    ref: '.scratch/x/issues/01.md',
    source: 'local',
    status: 'todo',
    blockedBy: [],
    checklist: [{ text: 'Verify', done: false }],
  }
  const other = { ...ticket, id: 'local:alpha/x/02', ref: '.scratch/x/issues/02.md', title: 'Never opened here' }
  inventory.tasks.push(ticket)
  G.plan(game, ticket)
  const before = game.gold
  // A fetch brings the closed tickets before the watch sees the merge.
  inventory.tasks.pop()
  inventory.closed = [ticket, other].map(({ id, project, title, ref, source, status }) => ({ id, project, title, ref, source, status }))
  assert.equal(task(inventory, game, ticket.id).status, 'done')
  const seen = (t) => ({ id: t.id, project: 'alpha', repo, ref: t.ref, pr: 77, done: true, checklist: [{ text: 'Verify', done: true }] })
  const merge = event({ kind: 'pr', number: 77 })
  applyActivity(game, inventory, [merge], [seen(ticket), seen(other)])
  assert.equal(game.gold, before + 15, 'the merge pays, with the bonus for planned work')
  assert.deepEqual(G.earned(game)[0].links, [ticket.id, other.id])
  assert.equal(task(inventory, game, other.id).status, 'done')
  applyActivity(game, inventory, [merge], [seen(ticket), seen(other)])
  assert.equal(game.gold, before + 15)
  G.change(game, task(inventory, game, ticket.id), { status: 'todo' })
  assert.equal(task(inventory, game, ticket.id).status, 'todo', 'reopening it here stands')
})

test('work from another host is never paid as the GitHub work it resembles', () => {
  const { inventory, game } = setup()
  const gold = game.gold
  assert.deepEqual(applyActivity(game, inventory, [event({ host: 'azure' })]), [])
  assert.equal(game.gold, gold)
  assert.equal(task(inventory, game, 'gh:Owner/Repo#41').status, 'todo')
  assert.equal(applyActivity(game, inventory, [event({ host: 'azure' }), event()]).length, 1)
})

const quayKey = 'dev.azure.com/fjord/tide%20pool/quay'
function quayside() {
  const quay = { id: 'quay', name: 'Quay', repo: '', host: { kind: 'azure', name: 'Azure DevOps', key: quayKey, reads: false, merges: true } }
  const ticket = {
    id: 'local:quay/tides/01', project: 'quay', source: 'local', ref: '.scratch/tides/issues/01-moor.md',
    title: 'Moor the ferry', status: 'todo', blockedBy: [], requires: '', checklist: [{ text: 'Tie up', done: false }],
  }
  const inventory = { projects: [{ id: 'alpha', name: 'Alpha', repo }, quay], tasks: [ticket] }
  const done = event({
    host: 'azure', kind: 'pr', project: 'quay', repo: quayKey, number: 7, title: 'Moor the ferry',
    url: 'https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7',
  })
  return { inventory, game: G.initial(inventory), quay, ticket, done }
}

test('a completed Azure DevOps pull request grows its city as a GitHub one does, once', () => {
  const { inventory, game, quay, done } = quayside()
  const github = quayside()
  const [there] = applyActivity(github.game, github.inventory, [event({ kind: 'pr', number: 7 })])
  const [here] = applyActivity(game, inventory, [done])
  assert.equal(here.gold, there.gold)
  assert.equal(here.origin, 'pr')
  assert.equal(here.title, 'Completed #7 · Moor the ferry')
  assert.equal(here.url, done.url)
  assert.equal(G.earned(game).filter((e) => e.project === 'quay').length, 1)

  // A saved game replays the journal every time it opens.
  const reopened = G.migrate(JSON.parse(JSON.stringify(game)), inventory)
  assert.deepEqual(applyActivity(reopened, inventory, [done]), [])
  assert.equal(reopened.gold, game.gold)

  // Azure DevOps keeps the number when a repository is renamed.
  quay.host = { ...quay.host, key: 'dev.azure.com/fjord/tide%20pool/pier' }
  assert.deepEqual(applyActivity(game, inventory, [{ ...done, repo: quay.host.key }]), [])
  // Another organization can use the same number for other work.
  quay.host = { ...quay.host, key: 'dev.azure.com/atoll/reef/quay' }
  assert.equal(applyActivity(game, inventory, [{ ...done, repo: quay.host.key }]).length, 1)
})

test('Azure DevOps work is only paid where it belongs', () => {
  const { inventory, game, done } = quayside()
  const wrong = [
    { ...done, project: 'alpha' },
    { ...done, repo: 'dev.azure.com/fjord/tide%20pool/cove' },
    { ...done, repo: 'tide/quay' },
    { ...done, kind: 'issue' },
    { ...done, personal: false },
    { ...done, host: 'elsewhere' },
    { ...done, host: undefined },
  ]
  assert.deepEqual(applyActivity(game, inventory, wrong), [])
  assert.deepEqual(G.earned(game), [])
})

test('an Azure DevOps pull request finishes the ticket it changed without paying again', () => {
  const { inventory, game, ticket, done } = quayside()
  const seen = {
    id: ticket.id, project: 'quay', repo: quayKey, ref: ticket.ref, pr: 7, at: done.at,
    checklist: [{ text: 'Tie up', done: true }], done: true,
  }
  applyActivity(game, inventory, [done], [seen])
  assert.equal(task(inventory, game, ticket.id).status, 'todo', 'a ticket without its host proves nothing here')
  const gold = game.gold
  applyActivity(game, inventory, [done], [{ ...seen, host: 'azure' }])
  assert.equal(task(inventory, game, ticket.id).status, 'done')
  assert.equal(game.gold, gold)
  assert.deepEqual(G.earned(game)[0].links, [ticket.id])
})
