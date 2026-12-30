import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { backlog, backlogTable, notesView, overdue, pullLinks, summary } from './public/backlog.mjs'
import { brief } from './public/brief.mjs'
import { campaigns } from './public/campaigns.mjs'
import { rank } from './public/dispatch.mjs'
import { handoff } from './public/handoff.mjs'

const HOUR = 3600000
test('open PRs have a one-tap shortcut, full cross-repo links and a visible stale state', () => {
  const t = { openPulls: [{ repo: 'owner/port', number: 3 }, { repo: 'owner/app', number: 5 }] }
  assert.match(pullLinks(t, true), /href="https:\/\/github.com\/owner\/port\/pull\/3"/)
  assert.doesNotMatch(pullLinks(t, true), /app\/pull/)
  assert.match(pullLinks(t), /PR open[\s\S]*owner\/port#3[\s\S]*owner\/app#5/)
  assert.match(pullLinks({ ...t, pullsStale: true }), /stale.*Last issue refresh failed/s)
  assert.equal(pullLinks({ ...t, status: 'done' }), '')
  assert.equal(pullLinks({}), '')
})
const port = { id: 'port', name: 'Port <1>', path: 'port', repo: 'player/port' }
const cove = { id: 'cove', name: 'Cove', path: 'cove', repo: 'someone/cove' }
const reef = { id: 'reef', name: 'Reef', path: 'reef', repo: '' }
const ticket = (n, more = {}) => ({
  id: `local:port/loop/0${n}`,
  project: 'port',
  source: 'local',
  title: 'Step ' + n,
  ref: `.scratch/loop/issues/0${n}-step.md`,
  role: 'ready-for-agent',
  status: 'todo',
  blockedBy: [],
  requires: '',
  checklist: [{ text: 'It works', done: false }],
  ...more,
})
const issue = { ...ticket(1), id: 'gh:player/port#5', source: 'github', ref: '#5', url: 'https://github.com/player/port/issues/5' }

function setup(tasks, more = {}) {
  const inventory = { projects: [port, cove, reef], tasks, efforts: [], synced: {}, errors: {}, truncated: [], ...more }
  const game = G.initial(inventory)
  return { inventory, game, ...G.catalog(inventory, game) }
}

test('a project says how much open work it has and where each part was read', () => {
  const waits = { awaiting: 'agent/loop' }
  const { inventory, tasks } = setup([ticket(1), ticket(2, waits), ticket(3, waits), issue], {
    synced: { port: '2026-12-22T15:00:00Z' },
    sources: { port: { branch: 'origin/main', behind: 109, aside: { questions: 9, unnumbered: 1 } } },
  })
  const b = backlog(port, tasks, inventory, 'Player')
  assert.equal(summary(b, port), '3 tickets · 1 GitHub issue')
  assert.deepEqual(b.notes, [
    'Tickets come from origin/main, which is 109 commits ahead of this folder.',
    '2 tickets are already closed on agent/loop, which has not merged.',
    '9 open questions in .scratch are not counted as work.',
    '1 ticket in .scratch has no number in the file name, so it is not counted.',
  ])
  assert.match(notesView(b), /GitHub read .*2026/)
  assert.equal(summary(backlog(reef, tasks, inventory, 'player'), reef), 'No tickets')
  const other = backlog(cove, tasks, inventory, 'player')
  assert.equal(summary(other, cove), 'No tickets · GitHub not read')
  assert.match(other.notes[0], /someone owns this repository/)

  const projects = new Map(inventory.projects.map((p) => [p.id, p]))
  const table = backlogTable({ projects, tasks, inventory, viewer: 'player', mapped: ['cove'] })
  assert.ok(table.includes('Port &lt;1&gt;') && !table.includes('Reef'))
  assert.ok(table.indexOf('Cove') < table.indexOf('Port'), 'mapped projects come first')
  assert.match(table, /<td>3<\/td><td>1<\/td>/)
})

test('a project on a host Meridian cannot read says what is missing and stays playable', () => {
  const host = { kind: 'azure', name: 'Azure DevOps', key: 'dev.azure.com/fjord/tide%20pool/quay', reads: false }
  const quay = { id: 'port', name: 'Quay', path: 'quay', repo: '', host }
  const { inventory, tasks } = setup([ticket(1)], { projects: [quay] })
  const b = backlog(quay, tasks, inventory, 'player')
  assert.equal(summary(b, quay), '1 ticket · Azure DevOps not read')
  assert.match(b.notes[0], /^Azure DevOps hosts this project, .*Pull requests, issues and checks from there are missing/)
  assert.ok(!notesView(b).includes('fjord'))
  const followed = { ...quay, host: { ...host, merges: true } }
  const f = backlog(followed, tasks, inventory, 'player')
  assert.equal(summary(f, followed), '1 ticket · Azure DevOps work items not read')
  assert.match(f.notes[0], /pull requests from Azure DevOps.*checks and changes on the review desk.*earn gold.*can’t read work items/)
  const own = { ...quay, host: { kind: 'other', name: 'Azure DevOps Server', key: 'x/_git/y', reads: false, merges: false } }
  assert.match(backlog(own, tasks, inventory, 'player').notes[0], /Azure DevOps Server.*only the cloud service/)
  assert.match(notesView(backlog({ ...quay, host: { ...host, name: '<b>' } }, tasks, inventory, '')), /&lt;b&gt; hosts/)
  assert.equal(overdue(quay, inventory, 'player'), false)
  // GitHub projects, local ones and older inventories have nothing to explain.
  const readable = { ...port, host: { kind: 'github', name: 'GitHub', key: 'github.com/player/port', reads: true } }
  for (const p of [readable, reef, { ...reef, host: null }])
    assert.ok(!backlog(p, tasks, inventory, 'player').notes.some((n) => /hosts this project/.test(n)))
})

test('issues refresh for your own projects, and for others only once you ask', () => {
  const now = Date.parse('2026-12-22T18:00:00Z')
  const at = (hours) => ({ synced: { port: new Date(now - hours * HOUR).toISOString(), cove: new Date(now - hours * HOUR).toISOString() } })
  assert.equal(overdue(port, { synced: {} }, 'Player', now), true)
  assert.equal(overdue(cove, { synced: {} }, 'Player', now), false)
  assert.equal(overdue(port, { synced: {} }, '', now), false)
  assert.equal(overdue(port, at(0.5), 'player', now), false)
  assert.equal(overdue(port, at(2), 'player', now), true)
  assert.equal(overdue(cove, at(2), 'player', now), true)
  assert.equal(overdue(reef, { synced: {} }, 'player', now), false)
  assert.equal(overdue(undefined, { synced: {} }, 'player', now), false)
})

test('a ticket closed on an unmerged branch is not handed out again', () => {
  const { game, tasks, projects, inventory } = setup([ticket(1, { awaiting: 'agent/loop' }), ticket(2), ticket(3)])
  const closed = tasks.get(ticket(1).id)
  assert.deepEqual(handoff(closed), { lane: 'self', why: 'Closed on agent/loop, not merged yet' })
  assert.ok(!G.suggest(game, tasks).includes(closed))
  const pools = rank({ game, tasks, projects, now: 0 })
  assert.deepEqual([pools.send.length, pools.self.length], [2, 0])
  const [effort] = campaigns(game, tasks, inventory)
  assert.equal(effort.stops.find((s) => s.id === closed.id).needs, 'agent/loop to merge')
  assert.notEqual(effort.next.id, closed.id)
  assert.match(brief(closed, projects, tasks), /Already closed on agent\/loop, which has not merged/)
})

test('a brief points at the copy the ticket was read from', () => {
  const { tasks, projects } = setup([ticket(1, { branch: 'origin/main' }), ticket(2)])
  assert.match(brief(tasks.get(ticket(1).id), projects, tasks), /git show "origin\/main:\.scratch\/loop\/issues\/01-step\.md"/)
  assert.match(brief(tasks.get(ticket(2).id), projects, tasks), /uncommitted/)
})
