import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import * as C from './public/campaigns.mjs'
import { applyActivity } from './public/arrivals.mjs'
import { backlog, backlogTable, notesView, overdue, pullLinks, summary } from './public/backlog.mjs'
import { brief } from './public/brief.mjs'
import { portfolio } from './public/portfolio.mjs'
import { campaignPage } from './public/journey.mjs'
import { issueStatus } from './public/setup.mjs'
import { settingsPanel } from './public/panels.mjs'
import {
  ambiguousBanner,
  azurePrUrl,
  azureUrl,
  chooseCity,
  setTeamChoices,
  teamWorkPanel,
  unresolvedAmbiguous,
} from './public/azure-work-items.mjs'

const AREA = '11111111-1111-4111-8111-111111111111'
const TEAM_A = '66666666-6666-4666-8666-666666666666'
const SCOPE = `fjord/${AREA}`
const QUAY_KEY = 'dev.azure.com/fjord/tide%20pool/quay'
const COVE_KEY = 'dev.azure.com/fjord/tide%20pool/cove'

const quay = {
  id: 'quay',
  name: 'Quay',
  path: 'quay',
  repo: '',
  host: { kind: 'azure', name: 'Azure DevOps', key: QUAY_KEY, reads: false, merges: true, work: true },
}
const cove = {
  id: 'cove',
  name: 'Cove',
  path: 'cove',
  repo: '',
  host: { kind: 'azure', name: 'Azure DevOps', key: COVE_KEY, reads: false, merges: true, work: true },
}

const wiTask = (num, overrides = {}) => ({
  id: `ado:fjord#${num}`,
  project: 'quay',
  source: 'azure',
  title: `Work item ${num}`,
  ref: `#${num}`,
  url: `https://dev.azure.com/fjord/Tide%20Pool/_workitems/edit/${num}`,
  workItemType: 'User Story',
  sourceState: 'Ready for QA',
  stateCategory: 'Resolved',
  priority: 'normal',
  sourcePriority: 2,
  due: '2026-04-20',
  status: 'doing',
  blockedBy: [],
  parent: '',
  requires: '',
  checklist: [{ text: 'Verify harbor beam', done: false }],
  notes: 'Check lantern housing.',
  org: 'fjord',
  areaId: AREA,
  areaName: 'Tide Pool',
  ...overrides,
})

test('legacy saves without Azure fields migrate cleanly without altering GitHub-only saves', () => {
  const ghInv = { projects: [{ id: 'alpha', name: 'Alpha', repo: 'me/alpha' }], tasks: [] }
  const oldSave = G.initial(ghInv)
  delete oldSave.azure
  const migrated = G.migrate(oldSave, ghInv)
  assert.equal('azure' in migrated, false)

  // Malformed azure entries are dropped while valid ones survive.
  const mixed = G.migrate(
    {
      ...oldSave,
      azure: {
        cities: { 'ado:fjord#42': 'quay', 'bad-key': 'quay', 'ado:fjord#43': '' },
        teams: {
          [SCOPE]: [TEAM_A, TEAM_A, 'not-a-guid'],
          'bad/scope': [TEAM_A],
        },
      },
    },
    { projects: [quay, cove], tasks: [] },
  )
  assert.deepEqual(mixed.azure, {
    cities: { 'ado:fjord#42': 'quay' },
    teams: { [SCOPE]: [TEAM_A] },
  })
})

test('choosing a city once promotes an ambiguous work item and clears it from pending', () => {
  const pending = wiTask(50, { project: '', candidates: ['cove', 'quay'] })
  const inventory = {
    projects: [quay, cove],
    tasks: [],
    efforts: [],
    synced: { quay: '2026-03-09T10:00:00Z', cove: '2026-03-09T10:00:00Z' },
    errors: {},
    truncated: [],
    azure: { teams: [], unassigned: [], ambiguous: [pending] },
  }
  const game = G.initial(inventory)
  let cat = G.catalog(inventory, game)
  assert.equal(cat.tasks.has('ado:fjord#50'), false)
  assert.equal(unresolvedAmbiguous(inventory, game, cat.projects).length, 1)

  assert.equal(chooseCity(game, 'ado:fjord#50', 'cove'), true)
  cat = G.catalog(inventory, game)
  assert.equal(cat.tasks.get('ado:fjord#50')?.project, 'cove')
  assert.equal(unresolvedAmbiguous(inventory, game, cat.projects).length, 0)
})

test('adding an unassigned team work item stays local and merges smoothly if later assigned', () => {
  const unassigned = wiTask(60, {
    project: 'quay',
    unassigned: true,
    teamId: TEAM_A,
    teamName: 'Harbor Crew',
  })
  const inventory = {
    projects: [quay, cove],
    tasks: [],
    efforts: [],
    synced: { quay: '2026-03-09T10:00:00Z' },
    errors: {},
    truncated: [],
    azure: { teams: [], unassigned: [unassigned], ambiguous: [] },
  }
  const game = G.initial(inventory)
  G.remember(game, unassigned)
  assert.equal(G.plan(game, unassigned), true)

  // Still unassigned in Azure -> stays live (not marked missing) and flagged unassigned.
  const whileUnassigned = G.catalog(inventory, game).tasks.get('ado:fjord#60')
  assert.equal(whileUnassigned.missing, false)
  assert.equal(whileUnassigned.unassigned, true)

  // Later assigned to the player in Azure DevOps -> seamlessly moves to assigned tasks.
  inventory.tasks.push(wiTask(60, { title: 'Updated title' }))
  inventory.azure.unassigned = []
  const onceAssigned = G.catalog(inventory, game).tasks.get('ado:fjord#60')
  assert.equal(onceAssigned.title, 'Updated title')
  assert.equal(onceAssigned.unassigned, undefined)
  assert.equal(game.plan.includes('ado:fjord#60'), true)
})

test('completed work item pays once standalone, and does NOT pay twice when linked PR already paid', () => {
  const t42 = wiTask(42, { status: 'todo' })
  const t43 = wiTask(43, { status: 'todo' })
  const t44 = wiTask(44, { status: 'todo' })
  const inventory = { projects: [quay], tasks: [t42, t43, t44] }
  const game = G.initial(inventory)
  G.plan(game, t42)
  const startGold = game.gold

  const pr7 = {
    host: 'azure',
    kind: 'pr',
    project: 'quay',
    repo: QUAY_KEY,
    number: 7,
    title: 'Fix cleat',
    url: 'https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7',
    at: '2026-03-09T10:00:05Z',
    personal: true,
  }
  // Even when work item ClosedDate is 2 seconds BEFORE PR closedDate in the same poll,
  // PR #7 pays once and #42 links to PR #7 without paying a second task reward.
  const wi42 = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 42,
    title: 'Work item 42',
    url: t42.url,
    at: '2026-03-09T10:00:03Z',
    personal: true,
    linkedPrs: [7],
  }
  const awarded1 = applyActivity(game, inventory, [wi42, pr7])
  assert.equal(awarded1.length, 1)
  assert.equal(awarded1[0].origin, 'pr')
  // 10 base for PR #7 + 5 planned bonus from linked planned work item #42 (no second 10g task reward!).
  assert.equal(game.gold, startGold + 15)
  assert.equal(G.earned(game).length, 1)
  assert.deepEqual(G.earned(game)[0].links, ['ado:fjord#42'])
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#42').status, 'done')
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#42').mergedPR, 7)
  // Manual completion / replay pays zero more gold.
  assert.equal(G.reward(game, G.catalog(inventory, game).tasks.get('ado:fjord#42')), 0)
  assert.deepEqual(applyActivity(game, inventory, [wi42, pr7]), [])
  assert.equal(game.gold, startGold + 15)

  // Standalone completed work item #43 (no linked PR) finishes and pays once.
  const wi43 = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 43,
    title: 'Harbor inspection',
    url: t43.url,
    at: '2026-03-09T11:00:00Z',
    personal: true,
  }
  const awarded2 = applyActivity(game, inventory, [wi43])
  assert.equal(awarded2.length, 1)
  assert.equal(awarded2[0].origin, 'workitem')
  assert.equal(awarded2[0].task, 'ado:fjord#43')
  assert.equal(game.gold, startGold + 25)
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#43').status, 'done')
  assert.deepEqual(applyActivity(game, inventory, [wi43]), [])
  assert.equal(game.gold, startGold + 25)

  // Teammate-closed work item #44 closes the task without gold, and respects local reopen.
  const wi44 = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 44,
    title: 'Teammate finished this',
    url: t44.url,
    at: '2026-03-09T12:00:00Z',
    personal: false,
  }
  assert.deepEqual(applyActivity(game, inventory, [wi44]), [])
  assert.equal(game.gold, startGold + 25)
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#44').status, 'done')
  G.change(game, G.catalog(inventory, game).tasks.get('ado:fjord#44'), { status: 'todo' })
  assert.deepEqual(applyActivity(game, inventory, [wi44]), [])
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#44').status, 'todo')
})

test('work item #7 and PR #7 in the same Azure DevOps org never collide', () => {
  const t7 = wiTask(7, { status: 'todo' })
  const inventory = { projects: [quay], tasks: [t7] }
  const game = G.initial(inventory)
  const pr7 = {
    host: 'azure',
    kind: 'pr',
    project: 'quay',
    repo: QUAY_KEY,
    number: 7,
    title: 'Unrelated PR 7',
    url: 'https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7',
    at: '2026-03-09T10:00:00Z',
    personal: true,
  }
  const wi7 = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 7,
    title: 'Unrelated Work Item 7',
    url: t7.url,
    at: '2026-03-09T11:00:00Z',
    personal: true,
  }
  const awarded = applyActivity(game, inventory, [pr7, wi7])
  assert.equal(awarded.length, 2)
  assert.deepEqual(
    awarded.map((e) => e.task),
    ['azure:dev.azure.com/fjord#7', 'ado:fjord#7'],
  )
})

test('Azure parent/child and predecessor work items drive campaigns and blockers', () => {
  const tasks = [
    wiTask(101, { title: 'Pour foundation', parent: 'ado:fjord#100', status: 'todo' }),
    wiTask(102, {
      title: 'Set masonry',
      parent: 'ado:fjord#100',
      blockedBy: ['ado:fjord#101'],
      status: 'blocked',
    }),
    wiTask(103, {
      title: 'Mount lanterns',
      parent: 'ado:fjord#100',
      blockedBy: ['ado:fjord#999'], // Unfetched external predecessor
      status: 'blocked',
    }),
  ]
  const inventory = {
    projects: [quay],
    tasks,
    efforts: [
      {
        id: 'ado:fjord#100',
        project: 'quay',
        title: 'Epic: Harbor overhaul',
        goal: 'Rebuild the north seawall.',
        began: '2026-03-01T09:00:00Z',
        finished: [
          { id: 'ado:fjord#104', title: 'Survey seabed', at: '2026-03-05T14:00:00Z', project: 'quay' },
          { id: 'ado:fjord#105', title: 'Dropped item', at: '2026-03-06T12:00:00Z', project: 'quay', dropped: true },
        ],
      },
    ],
    synced: { quay: '2026-03-09T12:00:00Z' },
    errors: {},
    truncated: [],
  }
  const game = G.initial(inventory)
  const cat = G.catalog(inventory, game)
  assert.equal(cat.tasks.get('ado:fjord#102').status, 'blocked')
  assert.equal(G.externalGate(cat.tasks.get('ado:fjord#103'), cat.tasks), 'Work item #999')

  const list = C.campaigns(game, cat.tasks, inventory)
  assert.equal(list.length, 1)
  const [effort] = list
  assert.equal(effort.id, 'ado:fjord#100')
  assert.equal(effort.title, 'Harbor overhaul')
  assert.equal(effort.total, 4) // 3 open + 1 completed (dropped #105 excluded)
  assert.equal(effort.done, 1)
  assert.equal(effort.next.id, 'ado:fjord#101')

  // Parent assigned to player uses "Work item" wording in campaign goal & saga.
  const ownedParent = wiTask(200, { title: 'Rebuild pier', status: 'todo' })
  const ownedInv = {
    ...inventory,
    tasks: [
      ownedParent,
      wiTask(201, { parent: 'ado:fjord#200', status: 'todo' }),
      wiTask(202, { parent: 'ado:fjord#200', status: 'todo' }),
      wiTask(203, { parent: 'ado:fjord#200', status: 'todo' }),
    ],
    efforts: [{ id: 'ado:fjord#200', project: 'quay', title: 'Rebuild pier', began: '2026-03-01T00:00:00Z', finished: [] }],
  }
  const ownedGame = G.initial(ownedInv)
  const ownedTasks = G.catalog(ownedInv, ownedGame).tasks
  const [ownedEffort] = C.campaigns(ownedGame, ownedTasks, ownedInv)
  const [, html] = campaignPage(ownedEffort, [], {
    game: ownedGame,
    tasks: ownedTasks,
    projectName: () => 'Quay',
    crest: () => '',
    dispatchButton: () => '',
    tint: () => '#123456',
    placed: () => true,
    land: () => 'kingdom',
  })
  assert.match(html, /Close work item #200/)
  C.follow(ownedGame, ownedEffort, Date.parse('2026-03-02T00:00:00Z'))
  for (const n of [201, 202, 203, 200]) G.complete(ownedGame, G.catalog(ownedInv, ownedGame).tasks.get(`ado:fjord#${n}`))
  const story = C.conclude(ownedGame, G.catalog(ownedInv, ownedGame).tasks, ownedInv)
  assert.match(C.saga(story, () => 'Quay')[0], /with work item #200/)
})

test('UI helpers escape hostile strings, validate URLs, and keep Work item wording', () => {
  const xss = '<img src=x onerror=alert(1)>"'
  assert.equal(azureUrl('https://dev.azure.com/fjord/Tide%20Pool/_workitems/edit/42'), 'https://dev.azure.com/fjord/Tide%20Pool/_workitems/edit/42')
  assert.equal(azureUrl('javascript:alert(1)'), '')
  assert.equal(azureUrl('https://evil.example/fjord/_workitems/edit/42'), '')
  assert.equal(azurePrUrl(quay, 7), 'https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7')

  const projects = new Map([[quay.id, quay], [cove.id, cove]])
  const label = (id) => (id === 'quay' ? xss : 'Cove')
  const amb = wiTask(50, {
    project: '',
    title: xss,
    sourceState: xss,
    url: 'javascript:alert(1)',
    candidates: ['cove', 'quay'],
  })
  const banner = ambiguousBanner([amb], projects, label)
  assert.doesNotMatch(banner, /<img src=x|javascript:/)
  assert.match(banner, /Work items waiting for a city/)
  assert.match(banner, /data-form="azure-city"/)

  const game = G.initial({ projects: [quay, cove], tasks: [] })
  setTeamChoices(game, [SCOPE], [`${SCOPE}|${TEAM_A}`])
  assert.deepEqual(game.azure.teams, { [SCOPE]: [TEAM_A] })

  const unItem = wiTask(60, {
    project: '',
    title: xss,
    teamId: TEAM_A,
    teamName: xss,
    unassigned: true,
    candidates: ['cove', 'quay'],
  })
  const [, panelHtml] = teamWorkPanel({
    inventory: {
      projects: [quay, cove],
      azure: {
        teams: [{ id: TEAM_A, name: xss, org: 'fjord', areaId: AREA, areaName: xss, scope: SCOPE, projects: ['quay', 'cove'] }],
        unassigned: [unItem],
        ambiguous: [],
      },
    },
    game,
    projects,
    projectLabel: label,
  })
  assert.doesNotMatch(panelHtml, /<img src=x/)
  assert.match(panelHtml, /never assigns or edits the work item in Azure DevOps/)
  assert.match(panelHtml, /Open in Azure DevOps/)
  assert.match(panelHtml, /data-form="azure-add-unassigned"/)

  // Backlog, portfolio, brief, setup, and settings integrate Azure work items cleanly.
  const open = wiTask(41, { openPulls: [{ repo: QUAY_KEY, number: 7, url: azurePrUrl(quay, 7) }] })
  const inv = {
    projects: [quay],
    tasks: [open],
    synced: { quay: '2026-03-09T12:00:00Z' },
    errors: {},
    truncated: [],
  }
  const tasks = new Map([[open.id, open]])
  const b = backlog(quay, tasks, inv, 'me@example.com')
  assert.equal(summary(b, quay), 'No tickets · 1 work item')
  assert.match(notesView(b), /Azure DevOps read/)
  assert.match(backlogTable({ projects: new Map([[quay.id, quay]]), tasks, inventory: inv, viewer: 'me@example.com', mapped: ['quay'] }), /Work items/)
  assert.match(pullLinks(open, true), /dev\.azure\.com\/fjord\/tide%20pool\/_git\/quay\/pullrequest\/7/)
  assert.equal(overdue(quay, { synced: {} }, 'me@example.com'), true)
  assert.equal(portfolio({ projects: new Map([[quay.id, quay]]), game, tasks, inventory: inv, viewer: 'me@example.com', now: Date.parse('2026-03-09T12:05:00Z') }).items.get(open.id).source, 'Work item')
  assert.match(brief(open, projects, tasks), /Work item: https:\/\/dev\.azure\.com.*State: Ready for QA.*Priority: normal \(P2\)/s)
  assert.match(issueStatus(inv, 0, 1), /1 open Azure DevOps work item/)
  const [, settingsHtml] = settingsPanel({ game, inventory: inv, projectName: label, setup: { section: 'refresh' } })
  assert.match(settingsHtml, /1 open Azure DevOps work item/)
  assert.match(settingsHtml, /Team work items/)
})
