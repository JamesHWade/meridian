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

test('deduplicates linked work item and personal PR across separate watch polls', () => {
  const t42 = wiTask(42, { status: 'todo' })
  const t45 = wiTask(45, { status: 'todo' })
  const t46 = wiTask(46, { status: 'todo' })
  const t47 = wiTask(47, { status: 'todo' })
  const inventory = { projects: [quay], tasks: [t42, t45, t46, t47] }
  const game = G.initial(inventory)
  G.plan(game, t47)
  const startGold = game.gold

  const wi42 = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 42,
    title: 'Work item 42',
    url: t42.url,
    at: '2026-03-09T10:00:00Z',
    personal: true,
    linkedPrs: [7],
  }
  const pr7 = {
    host: 'azure',
    kind: 'pr',
    project: 'quay',
    repo: QUAY_KEY,
    number: 7,
    title: 'Fix cleat',
    url: 'https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7',
    at: '2026-03-09T10:05:00Z',
    personal: true,
  }

  // Poll 1: completed work item arrives before its linked PR.
  const poll1 = applyActivity(game, inventory, [wi42])
  assert.equal(poll1.length, 1)
  assert.equal(poll1[0].task, 'ado:fjord#42')
  assert.deepEqual(poll1[0].linkedPrs, [7])
  assert.equal(game.gold, startGold + 10)

  // Poll 2: linked personal PR arrives in a separate poll -> must NOT pay again.
  const poll2 = applyActivity(game, inventory, [pr7])
  assert.deepEqual(poll2, [])
  assert.equal(game.gold, startGold + 10)
  assert.equal(G.earned(game).length, 1)
  assert.deepEqual(G.earned(game)[0].mergedPrs, [7])
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#42').mergedPR, 7)

  // Poll 3: replaying both events stays idempotent and never self-links.
  assert.deepEqual(applyActivity(game, inventory, [wi42, pr7]), [])
  assert.equal(game.gold, startGold + 10)
  assert.equal(G.earned(game)[0].links, undefined)

  // Poll 4: a second work item linked to the same already-merged PR #7 finishes with no duplicate reward.
  const wi45 = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 45,
    title: 'Second work item on PR 7',
    url: t45.url,
    at: '2026-03-09T10:10:00Z',
    personal: true,
    linkedPrs: [7],
  }
  assert.deepEqual(applyActivity(game, inventory, [wi45]), [])
  assert.equal(game.gold, startGold + 10)
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#45').status, 'done')
  assert.deepEqual(G.earned(game)[0].links, ['ado:fjord#45'])

  // Late PR link: Poll A pays WI #46 before PR #9 was linked; Poll B brings updated WI #46 + PR #9.
  const wi46First = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 46,
    title: 'Linked later',
    url: t46.url,
    at: '2026-03-09T11:00:00Z',
    personal: true,
  }
  assert.equal(applyActivity(game, inventory, [wi46First]).length, 1)
  assert.equal(game.gold, startGold + 20)
  const wi46Linked = { ...wi46First, linkedPrs: [9] }
  const pr9 = {
    host: 'azure',
    kind: 'pr',
    project: 'quay',
    repo: QUAY_KEY,
    number: 9,
    title: 'Late linked PR',
    url: 'https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/9',
    at: '2026-03-09T11:05:00Z',
    personal: true,
  }
  assert.deepEqual(applyActivity(game, inventory, [wi46Linked, pr9]), [])
  assert.equal(game.gold, startGold + 20)

  // Reverse cross-poll order: PR #11 arrives in Poll 1, planned WI #47 arrives in Poll 2.
  const pr11 = {
    host: 'azure',
    kind: 'pr',
    project: 'quay',
    repo: QUAY_KEY,
    number: 11,
    title: 'PR before work item',
    url: 'https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/11',
    at: '2026-03-09T12:00:00Z',
    personal: true,
  }
  const wi47 = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 47,
    title: 'Planned work item',
    url: t47.url,
    at: '2026-03-09T12:05:00Z',
    personal: true,
    linkedPrs: [11],
  }
  assert.equal(applyActivity(game, inventory, [pr11]).length, 1)
  const goldAfterPr11 = game.gold
  assert.deepEqual(applyActivity(game, inventory, [wi47]), [])
  // Receives only the +5 planned bonus once, never a second task base reward.
  assert.equal(game.gold, goldAfterPr11 + 5)
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#47').status, 'done')
})

test('reassigned Azure campaign stop does not complete on disappearance, requires completion evidence', () => {
  const initialTasks = [
    wiTask(301, { title: 'Step one', parent: 'ado:fjord#300', status: 'todo' }),
    wiTask(302, { title: 'Step two', parent: 'ado:fjord#300', status: 'todo' }),
    wiTask(303, { title: 'Step three', parent: 'ado:fjord#300', status: 'todo' }),
  ]
  const inventory = {
    projects: [quay],
    tasks: [...initialTasks],
    efforts: [
      {
        id: 'ado:fjord#300',
        project: 'quay',
        title: 'Epic: North seawall',
        began: '2026-03-01T09:00:00Z',
        finished: [],
      },
    ],
    synced: { quay: '2026-03-09T10:00:00Z' },
    errors: {},
    truncated: [],
  }
  const game = G.initial(inventory)
  const [effort] = C.campaigns(game, G.catalog(inventory, game).tasks, inventory)
  C.follow(game, effort, Date.parse('2026-03-09T10:00:00Z'))

  // Player finishes #301 and #302.
  G.complete(game, G.catalog(inventory, game).tasks.get('ado:fjord#301'))
  G.complete(game, G.catalog(inventory, game).tasks.get('ado:fjord#302'))

  // #303 is reassigned away to a teammate while still open: it disappears from
  // the assigned refresh and inventory.synced advances cleanly.
  inventory.tasks = initialTasks.slice(0, 2)
  inventory.synced = { quay: '2026-03-09T12:00:00Z' }
  const afterReassign = C.march(game, G.catalog(inventory, game).tasks, inventory)
  const stop303 = afterReassign.stops.find((s) => s.id === 'ado:fjord#303')
  assert.equal(stop303.done, undefined)
  assert.equal(stop303.state, 'lost')
  assert.equal(afterReassign.open, 1)
  assert.equal(afterReassign.over, false)
  assert.equal(C.conclude(game, G.catalog(inventory, game).tasks, inventory), null)
  assert.ok(game.campaign)
  assert.equal(game.pennants, undefined)

  // Explicit completion evidence (teammate completes #303 in Azure DevOps)
  // finishes the stop without awarding gold and allows conclude() to end the campaign.
  const goldBefore = game.gold
  const wi303Done = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 303,
    title: 'Step three',
    url: initialTasks[2].url,
    at: '2026-03-09T14:00:00Z',
    personal: false,
  }
  assert.deepEqual(applyActivity(game, inventory, [wi303Done]), [])
  assert.equal(game.gold, goldBefore)
  const afterEvidence = C.march(game, G.catalog(inventory, game).tasks, inventory)
  assert.equal(afterEvidence.over, true)
  const story = C.conclude(game, G.catalog(inventory, game).tasks, inventory)
  assert.ok(story)
  assert.equal(story.id, 'ado:fjord#300')
  assert.equal(game.campaign, undefined)
  assert.equal(game.pennants.length, 1)

  // Likewise, a parent-owned Azure campaign whose parent vanishes when reassigned
  // stays open until explicit completion evidence arrives (e.g. effort.finished or receipt).
  const parentTasks = [
    wiTask(400, { title: 'Parent work item', status: 'todo' }),
    wiTask(401, { title: 'Child one', parent: 'ado:fjord#400', status: 'todo' }),
    wiTask(402, { title: 'Child two', parent: 'ado:fjord#400', status: 'todo' }),
    wiTask(403, { title: 'Child three', parent: 'ado:fjord#400', status: 'todo' }),
  ]
  const parentInv = {
    projects: [quay],
    tasks: [...parentTasks],
    efforts: [{ id: 'ado:fjord#400', project: 'quay', title: 'Parent work item', began: '2026-03-01T00:00:00Z', finished: [] }],
    synced: { quay: '2026-03-09T10:00:00Z' },
    errors: {},
    truncated: [],
  }
  const parentGame = G.initial(parentInv)
  const [parentEffort] = C.campaigns(parentGame, G.catalog(parentInv, parentGame).tasks, parentInv)
  C.follow(parentGame, parentEffort, Date.parse('2026-03-09T10:00:00Z'))
  // Parent #400 is reassigned away while children are still open.
  parentInv.tasks = parentTasks.slice(1)
  parentInv.synced = { quay: '2026-03-09T15:00:00Z' }
  assert.equal(C.march(parentGame, G.catalog(parentInv, parentGame).tasks, parentInv).over, false)
  assert.equal(C.conclude(parentGame, G.catalog(parentInv, parentGame).tasks, parentInv), null)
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

test('linkOnly work item update reconciles late PR link without paying old work or double-paying PR', () => {
  const t80 = wiTask(80, { status: 'todo' })
  const t81 = wiTask(81, { status: 'todo' })
  const inventory = { projects: [quay], tasks: [t80, t81] }
  const game = G.initial(inventory)
  const startGold = game.gold

  // Poll 1: #80 completes and is paid with no PR link yet.
  const wi80 = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 80,
    title: 'Repair east beacon',
    url: t80.url,
    at: '2026-03-09T08:00:00Z',
    personal: true,
  }
  assert.equal(applyActivity(game, inventory, [wi80]).length, 1)
  assert.equal(game.gold, startGold + 10)

  // Poll 2 (after overlap window): #80 arrives as a linkOnly update carrying PR #88
  // alongside merged PR #88, while unpaid old #81 arrives as linkOnly carrying PR #89.
  const wi80Link = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 80,
    title: 'Repair east beacon',
    url: t80.url,
    at: '2026-03-09T08:00:00Z',
    personal: false,
    linkOnly: true,
    linkedPrs: [88],
  }
  const pr88 = {
    host: 'azure',
    kind: 'pr',
    project: 'quay',
    repo: QUAY_KEY,
    number: 88,
    title: 'East beacon fix',
    url: 'https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/88',
    at: '2026-03-09T12:00:00Z',
    personal: true,
  }
  const wi81Link = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 81,
    title: 'Ancient unpaid work item',
    url: t81.url,
    at: '2026-03-09T08:00:00Z',
    personal: false,
    linkOnly: true,
    linkedPrs: [89],
  }
  const pr89 = {
    host: 'azure',
    kind: 'pr',
    project: 'quay',
    repo: QUAY_KEY,
    number: 89,
    title: 'New work linked to ancient item',
    url: 'https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/89',
    at: '2026-03-09T12:05:00Z',
    personal: true,
  }

  const awarded2 = applyActivity(game, inventory, [wi80Link, pr88, wi81Link, pr89])
  // PR #88 is deduplicated against already-paid #80 (0 gold); PR #89 pays once
  // because #81 was never paid; linkOnly #81 neither pays nor marks #81 done.
  assert.deepEqual(
    awarded2.map((e) => e.task),
    ['azure:dev.azure.com/fjord#89'],
  )
  assert.equal(game.gold, startGold + 20)
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#81').status, 'todo')
  const receipt80 = G.earned(game).find((e) => e.task === 'ado:fjord#80')
  assert.deepEqual(receipt80.linkedPrs, [88])
  assert.deepEqual(receipt80.mergedPrs, [88])
})

test('completed unresolved work item in ambiguous banner stays out of open catalog once chosen', () => {
  const completedPending = wiTask(50, {
    project: '',
    title: 'Completed without links',
    sourceState: 'Shipped',
    completed: true,
    candidates: ['cove', 'quay'],
  })
  const inventory = {
    projects: [quay, cove],
    tasks: [],
    azure: { teams: [], unassigned: [], ambiguous: [completedPending] },
  }
  const game = G.initial(inventory)
  const projects = new Map([[quay.id, quay], [cove.id, cove]])
  const banner = ambiguousBanner(unresolvedAmbiguous(inventory, game, projects), projects, (id) => id)
  assert.match(banner, /Completed · User Story · Shipped/)

  chooseCity(game, 'ado:fjord#50', 'cove')
  assert.deepEqual(unresolvedAmbiguous(inventory, game, projects), [])
  // Completed pending items must NOT appear as open todo tasks in catalog().
  assert.equal(G.catalog(inventory, game).tasks.has('ado:fjord#50'), false)
})

test('applyActivity reconciles journaled Azure completion when player changes city to sibling repo', () => {
  const t55 = wiTask(55, { project: 'quay', status: 'todo' })
  const otherOrg = {
    id: 'harbor',
    name: 'Harbor',
    repo: '',
    host: { kind: 'azure', name: 'Azure DevOps', key: 'dev.azure.com/other/proj/harbor', reads: false, merges: true, work: true },
  }
  const inventory = { projects: [quay, cove, otherOrg], tasks: [t55] }
  const game = G.initial(inventory)
  const startGold = game.gold

  // Player moves #55 from Quay to sibling city Cove before receiving the
  // completion event already journaled for Quay.
  chooseCity(game, 'ado:fjord#55', 'cove')
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#55').project, 'cove')

  const quayEvent = {
    host: 'azure',
    kind: 'workitem',
    project: 'quay',
    repo: QUAY_KEY,
    number: 55,
    title: 'Moved between sibling cities',
    url: t55.url,
    at: '2026-03-09T10:00:00Z',
    personal: true,
  }
  const awarded = applyActivity(game, inventory, [quayEvent])
  assert.equal(awarded.length, 1)
  assert.equal(awarded[0].project, 'cove')
  assert.equal(awarded[0].repo, COVE_KEY)
  assert.equal(game.gold, startGold + 10)
  assert.equal(G.catalog(inventory, game).tasks.get('ado:fjord#55').status, 'done')
  // Replay stays idempotent.
  assert.deepEqual(applyActivity(game, inventory, [quayEvent]), [])
  assert.equal(game.gold, startGold + 10)

  // A cross-org override must NEVER redirect an event from fjord to another org.
  const t56 = wiTask(56, { project: 'quay', status: 'todo' })
  const inv2 = { projects: [quay, cove, otherOrg], tasks: [t56] }
  const game2 = G.initial(inv2)
  chooseCity(game2, 'ado:fjord#56', 'harbor')
  const start2 = game2.gold
  const ev56 = { ...quayEvent, number: 56, url: t56.url }
  assert.deepEqual(applyActivity(game2, inv2, [ev56]), [])
  assert.equal(game2.gold, start2)
})

test('historical linkOnly event promoted after city choice awards 0 gold', () => {
  const inventory = { projects: [quay, cove], tasks: [] }
  const game = G.initial(inventory)
  const startGold = game.gold
  chooseCity(game, 'ado:fjord#90', 'cove')
  const historicalLinkOnly = {
    host: 'azure',
    kind: 'workitem',
    project: 'cove',
    repo: COVE_KEY,
    number: 90,
    title: 'Dec 1 completed item',
    url: 'https://dev.azure.com/fjord/Tide%20Pool/_workitems/edit/90',
    at: '2026-12-01T10:00:00Z',
    personal: false,
    linkOnly: true,
    linkedPrs: [91, 92],
  }
  assert.deepEqual(applyActivity(game, inventory, [historicalLinkOnly]), [])
  assert.equal(game.gold, startGold)
  assert.equal(G.earned(game).length, 0)
})
