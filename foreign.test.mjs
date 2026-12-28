import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { applyTreaties, embassyStanding, foreignPorts } from './public/foreign.mjs'
import { applySurvey, lights } from './public/upkeep.mjs'
import { chartPanel } from './public/sea.mjs'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-06-15T12:00:00Z')
// These tests play out around one fixed moment.
mock.timers.enable({ apis: ['Date'], now: NOW })

test('foreign repos and watchports stay off home slots and progress through Embassy tiers', () => {
  const inventory = {
    projects: [
      { id: 'mine', name: 'Mine', repo: 'me/mine' },
      { id: 'ext', name: 'Upstream Lib', repo: 'other/ext' },
    ],
    tasks: [],
    portfolio: {
      stances: { ext: 'foreign' },
      watchports: [{ repo: 'org/lighthouse', name: 'Lighthouse', usedBy: ['mine'] }],
    },
  }
  const game = G.initial(inventory)
  assert.ok(game.pins.flat().includes('mine'))
  assert.ok(!game.pins.flat().includes('ext'))

  const projects = new Map(inventory.projects.map((p) => [p.id, p]))
  const baseCity = {
    last: NOW / 1000,
    mine: NOW / 1000,
    remote: true,
    behind: 0,
    loose: { count: 0, oldest: 0, newest: 0, files: [] },
    unsent: { count: 0, since: 0, branches: [] },
    idle: { count: 0, since: 0, branches: [] },
  }
  const survey = {
    cities: {
      mine: baseCity,
      ext: { ...baseCity, mine: 0, fork: { remote: 'upstream', ref: 'upstream/main', ahead: 1, behind: 4 } },
    },
  }
  const lightMap = lights(game, survey, projects, 'me', NOW, inventory.portfolio)
  const signals = {
    cities: {
      ext: {
        github: {
          waitingAtCourt: [
            { number: 42, title: 'Fix edge case', url: 'https://github.com/other/ext/pull/42', days: 2, needsReply: false },
          ],
        },
      },
      'watchport:org/lighthouse': {
        github: {
          releases: { latest: { tag: 'v3.2.0', name: 'v3.2.0' } },
          waitingAtCourt: [],
        },
      },
    },
  }

  // Calm PR awaiting maintainer posts NO envoy_reply errand.
  const quiet = applySurvey(game, survey, projects, 'me', NOW, signals, inventory.portfolio)
  assert.deepEqual(quiet.posted, [])

  // Maintainer requesting changes wakes an envoy_reply errand off-grid.
  signals.cities.ext.github.waitingAtCourt[0].needsReply = true
  signals.cities.ext.github.waitingAtCourt[0].reviewDecision = 'CHANGES_REQUESTED'
  const woke = applySurvey(game, survey, projects, 'me', NOW + 1000, signals, inventory.portfolio)
  assert.deepEqual(woke.posted, ['errand:ext/envoy_reply'])

  // Clearing the reply under Open the Gates pays base 25 + 10 diplomacy bonus.
  game.decree = { id: 'gates', turn: game.turn, earned: 0 }
  signals.cities.ext.github.waitingAtCourt[0].needsReply = false
  const goldBefore = game.gold
  const cleared = applySurvey(game, survey, projects, 'me', NOW + 2000, signals, inventory.portfolio)
  assert.equal(cleared.cleared.length, 1)
  assert.equal(game.gold - goldBefore, 35)

  // Merged foreign PR ratifies a Treaty, awards Port Seal, and advances Embassy tier.
  G.record(game, 'complete', 'Merged PR #42', { project: 'ext', origin: 'pr', time: NOW + 3000, gold: 10 })
  const treaties = applyTreaties(game, projects, lightMap, NOW + 3000)
  assert.equal(treaties.length, 1)
  assert.equal(treaties[0].gold, 30) // 20 base + 10 Open the Gates
  assert.equal(game.portSeals.length, 1)
  assert.equal(game.portSeals[0].id, 'ext')
  assert.equal(embassyStanding('ext', game).name, "Wayfarer's Camp")

  // Sea chart renders unlocked Port Seals cleanly and escapes HTML/quotes.
  game.portSeals.push({
    id: 'xss',
    name: '<img src=x onerror="alert(1)">',
    repo: 'org/"quoted"&<repo>',
    at: NOW + 3500,
  })
  const chart = chartPanel(game, (a, label) => `<button>${label}</button>`)
  assert.match(chart, /Port Seals/)
  assert.match(chart, /Upstream Lib/)
  assert.doesNotMatch(chart, /<img src=x/)
  assert.match(chart, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/)
  assert.match(chart, /org\/&quot;quoted&quot;&amp;&lt;repo&gt;/)

  // foreignPorts lists both local foreign clone (with fork status) and clone-less watchport (with release).
  const ports = foreignPorts(projects, lightMap, inventory.portfolio, survey, signals, game)
  assert.equal(ports.length, 2)
  const extPort = ports.find((p) => p.id === 'ext')
  const wp = ports.find((p) => p.id === 'watchport:org/lighthouse')
  assert.equal(extPort.fork.behind, 4)
  assert.equal(wp.watchport, true)
  assert.equal(wp.latestRelease.tag, 'v3.2.0')

  // Clone-less watchports also post and clear envoy_reply errands when maintainers reply.
  signals.cities['watchport:org/lighthouse'].github.waitingAtCourt = [
    { number: 7, title: 'Upstream fix', url: 'https://github.com/org/lighthouse/pull/7', days: 1, needsReply: true },
  ]
  const wpPosted = applySurvey(game, survey, projects, 'me', NOW + 4000, signals, inventory.portfolio)
  assert.deepEqual(wpPosted.posted, ['errand:watchport:org/lighthouse/envoy_reply'])
  signals.cities['watchport:org/lighthouse'].github.waitingAtCourt[0].needsReply = false
  const wpCleared = applySurvey(game, survey, projects, 'me', NOW + 5000, signals, inventory.portfolio)
  assert.equal(wpCleared.cleared.length, 1)

  // Embassy credit and Treaties survive when a clone-less watchport gains a local checkout
  // (even for historical receipts that only recorded task/eventKey/url without `repo`).
  G.record(game, 'complete', 'Merged #9 · Fix docs', {
    project: 'watchport:org/lighthouse',
    task: 'gh:org/lighthouse#9',
    eventKey: 'pr:org/lighthouse#9',
    url: 'https://github.com/org/lighthouse/pull/9',
    origin: 'pr',
    time: NOW + 6000,
    gold: 10,
  })
  const clonedProjects = new Map([
    ...projects,
    ['lighthouse', { id: 'lighthouse', name: 'Lighthouse', repo: 'org/lighthouse' }],
  ])
  const clonedLights = lights(
    game,
    { cities: { ...survey.cities, lighthouse: { ...baseCity, mine: 0 } } },
    clonedProjects,
    'me',
    NOW + 6000,
    inventory.portfolio,
  )
  assert.equal(embassyStanding('lighthouse', game, 'org/lighthouse').name, "Wayfarer's Camp")
  assert.equal(embassyStanding('lighthouse', game, 'org/lighthouse').count, 2)
  const clonedTreaty = applyTreaties(game, clonedProjects, clonedLights, NOW + 6000)
  assert.equal(clonedTreaty.length, 1)
  // Running again never double-pays a Treaty across the watchport -> local transition.
  assert.equal(applyTreaties(game, clonedProjects, clonedLights, NOW + 7000).length, 0)
})
