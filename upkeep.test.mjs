import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { nightfall } from './fixtures.mjs'
import {
  applySurvey,
  errandCheck,
  frontier,
  household,
  keepItems,
  keptOf,
  lights,
  postures,
  realmLight,
  stanceOf,
  unwaive,
  upstreamPerils,
  waive,
  waivedList,
} from './public/upkeep.mjs'
import { stancePicker } from './public/realm.mjs'
import { DAY, evidence, evidenceItems, kinds } from './public/errands.mjs'
import { counsel, decree, proclaim } from './public/decrees.mjs'

const NOW = Date.parse('2026-12-21T12:00:00Z')
// These tests play out around one fixed moment.
mock.timers.enable({ apis: ['Date'], now: NOW })
const sec = (daysAgo, now = NOW) => Math.floor((now - daysAgo * DAY) / 1000)

// A tidy, recently visited checkout. Tests change only what they are about.
const tidy = (fields = {}) => ({
  last: sec(1),
  mine: sec(1),
  weeks: Array(12).fill(0),
  branch: 'main',
  upstream: 'origin/main',
  remote: true,
  behind: 0,
  loose: { count: 0, oldest: 0, newest: 0, files: [] },
  unsent: { count: 0, since: 0, branches: [] },
  idle: { count: 0, since: 0, branches: [] },
  ...fields,
})
function realm(cities) {
  const inventory = {
    projects: Object.keys(cities).map((id) => ({ id, name: id, repo: 'player/' + id })),
    tasks: [],
  }
  const game = G.initial(inventory)
  game.pins = [Object.keys(cities), [], []]
  const survey = { cities }
  return {
    game,
    survey,
    inventory,
    tasks: (now = NOW) => G.catalog(inventory, game, now).tasks,
    projects: (now = NOW) => G.catalog(inventory, game, now).projects,
    look: (now = NOW) => applySurvey(game, survey, G.catalog(inventory, game, now).projects, 'player', now),
    lights: (now = NOW) => lights(game, survey, G.catalog(inventory, game).projects, 'player', now),
  }
}

test('a tidy city posts nothing, and work in progress is left alone', () => {
  const r = realm({
    tidy: tidy(),
    busy: tidy({
      loose: { count: 9, oldest: sec(20), newest: sec(0.1), files: ['a'] },
      unsent: { count: 2, since: sec(0.2), branches: [] },
      behind: 4,
    }),
  })
  assert.deepEqual(r.look(), { posted: [], cleared: [], shipped: [], changed: false })
  assert.equal(r.tasks().size, 0)
})

test('loose files pay once, when the tree is clean, even if you edit them first', () => {
  const r = realm({ brook: tidy({ loose: { count: 23, oldest: sec(8), newest: sec(5), files: ['a.md'] } }) })
  assert.deepEqual(r.look().posted, ['errand:brook/loose'])
  const t = r.tasks().get('errand:brook/loose')
  assert.equal(t.title, 'Commit or clear 23 changes')
  assert.equal(t.bounty, 16)
  assert.equal(G.complete(r.game, t), false, 'nobody can tick an errand off by hand')

  // Picking the work back up is not finishing it.
  r.survey.cities.brook.loose = { count: 23, oldest: sec(8), newest: sec(-0.1), files: ['a.md'] }
  const later = NOW + DAY / 10
  assert.equal(r.look(later).cleared.length, 0)
  assert.ok(r.game.errands['errand:brook/loose'])

  r.survey.cities.brook.loose = { count: 0, oldest: 0, newest: 0, files: [] }
  const { cleared } = r.look(later + 1000)
  assert.equal(cleared.length, 1)
  assert.equal(cleared[0].title, 'Put away 23 changes')
  assert.equal(r.game.gold, 25 + 16)
  assert.deepEqual(r.look(later + 2000).cleared, [])
  assert.equal(r.game.gold, 25 + 16)
})

test('new work does not hide that the old work was committed', () => {
  const r = realm({ brook: tidy({ loose: { count: 5, oldest: sec(8), newest: sec(5), files: [] } }) })
  r.look()
  const later = NOW + DAY
  Object.assign(r.survey.cities.brook, {
    last: sec(0, NOW + DAY / 2),
    loose: { count: 2, oldest: sec(0, NOW + DAY / 2), newest: sec(0, later), files: [] },
  })
  assert.equal(r.look(later).cleared.length, 1)
  // Touching every file without a commit is not enough.
  const s = realm({ brook: tidy({ loose: { count: 5, oldest: sec(8), newest: sec(5), files: [] } }) })
  s.look()
  s.survey.cities.brook.loose = { count: 5, oldest: sec(0, NOW + DAY / 2), newest: sec(0, later), files: [] }
  assert.equal(s.look(later).cleared.length, 0)
})

test('silence brings the mist, and a commit lifts it for a bounty that grew', () => {
  const r = realm({ pebble: tidy({ last: sec(102), mine: sec(102) }), moth: tidy({ last: sec(45) }) })
  assert.equal(r.lights().get('pebble').stage, 'misted')
  assert.equal(r.lights().get('moth').stage, 'fading')
  assert.deepEqual(realmLight(r.game, r.lights()), { awake: 2, lit: 0 })
  r.look()
  const t = r.tasks().get('errand:pebble/quiet')
  assert.equal(t.notes, 'No sign of you for 102 days. The mist came in behind you.')
  assert.ok(t.bounty > r.tasks().get('errand:moth/quiet').bounty)
  r.survey.cities.pebble.last = sec(0, NOW + DAY)
  const { cleared } = r.look(NOW + DAY)
  assert.deepEqual(
    cleared.map((e) => [e.project, e.errand, e.gold]),
    [['pebble', 'quiet', t.bounty]],
  )
  assert.equal(r.lights(NOW + DAY).get('pebble').stage, 'lit')
})

test('clearing an old errand counts as a visit, but only pulling does not', () => {
  const quiet = { last: sec(102), mine: sec(102) }
  const r = realm({
    a: tidy({ ...quiet, unsent: { count: 3, since: sec(102), branches: [] } }),
    b: tidy({ ...quiet, behind: 40 }),
  })
  r.look()
  r.survey.cities.a.unsent = { count: 0, since: 0, branches: [] }
  r.survey.cities.b.behind = 0
  const { cleared } = r.look(NOW + 60000)
  assert.deepEqual(cleared.map((e) => e.project + '/' + e.errand).sort(), ['a/quiet', 'a/unsent', 'b/behind'])
  assert.ok(r.game.errands['errand:b/quiet'] && !r.game.errands['errand:b/quiet'].done)
})

test('old branches come five at a time, and only again after the turn ends', () => {
  const r = realm({ saltmarsh: tidy({ idle: { count: 54, since: sec(300), branches: [] } }) })
  r.look()
  const id = 'errand:saltmarsh/idle'
  assert.equal(r.tasks().get(id).title, 'Finish or delete 5 old branches')
  r.survey.cities.saltmarsh.idle = { count: 51, since: sec(200), branches: [] }
  assert.equal(r.look(NOW + 1000).cleared.length, 0)
  assert.equal(r.tasks().get(id).hint, '2 of 5 to go')
  assert.match(r.tasks().get(id).clears, /^No more than 49 branches have/)
  r.survey.cities.saltmarsh.idle = { count: 40, since: sec(200), branches: [] }
  assert.equal(r.look(NOW + 2000).cleared.length, 1)
  assert.deepEqual(r.look(NOW + 3000).posted, [])
  nightfall(r.game, r.lights())
  assert.deepEqual(r.look(NOW + 4000).posted, [id])
  assert.equal(r.game.errands[id].goal, 35)
})

test('branches that grow old later never shrink the errand or its count', () => {
  const b = (name, daysAgo = 60) => ({ name, at: sec(daysAgo), subject: name, merged: false })
  const old = (...names) => ({ count: names.length, since: sec(60), branches: names.map((name) => b(name)) })
  const first = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']
  const later = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6']
  const r = realm({ inkwell: tidy({ idle: old(...first) }) })
  const id = 'errand:inkwell/idle'
  r.look()
  assert.equal(r.tasks().get(id).title, 'Finish or delete 5 old branches')

  // Six more pass the month mark while the errand is open.
  r.survey.cities.inkwell.idle = old(...first, ...later)
  assert.equal(r.look(NOW + 1000).cleared.length, 0)
  assert.equal(r.tasks().get(id).title, 'Finish or delete 5 old branches')
  assert.equal(r.tasks().get(id).notes, 'Scaffolding from 14 old projects still stands. Clearing 5 will do for now.')
  assert.match(r.tasks().get(id).clears, /^No more than 9 branches have/)

  // One branch gone is one of five, not the whole errand.
  r.survey.cities.inkwell.idle = old(...first.slice(1), ...later)
  assert.equal(r.look(NOW + 2000).cleared.length, 0)
  assert.equal(r.tasks().get(id).hint, '4 of 5 to go')
  assert.equal(r.game.gold, 25)

  // The Chronicle counts the branches that went, even past the five asked for.
  r.survey.cities.inkwell.idle = old(...first.slice(6), ...later)
  const { cleared } = r.look(NOW + 3000)
  assert.deepEqual(cleared.map((e) => e.title), ['Cleared 6 old branches'])
  assert.equal(r.game.gold, 25 + cleared[0].gold)
  assert.equal(r.tasks().get(id).title, 'Cleared 6 old branches')
  assert.deepEqual(r.look(NOW + 4000).cleared, [])
})

test('a branch errand saved with a runaway goal recovers and pays once', () => {
  // Older saves kept neither a target nor branch names, so each branch that
  // grew old raised the goal. This one asked for eight minus nine.
  const names = Array.from({ length: 10 }, (_, n) => 'wip/' + n)
  const old = (list) => ({ count: list.length, since: sec(60), branches: list.map((name) => ({ name, at: sec(60), subject: name, merged: false })) })
  const r = realm({ inkwell: tidy({ idle: old(names) }) })
  const id = 'errand:inkwell/idle'
  r.game.errands = { [id]: { kind: 'idle', project: 'inkwell', at: NOW - DAY, since: NOW - 60 * DAY, n: 8, goal: 9, left: 10, removed: 0 } }
  assert.equal(r.tasks().get(id).title, 'Finish or delete 5 old branches')

  r.survey.cities.inkwell.idle = old(names.slice(3))
  assert.deepEqual(r.look().cleared, [])
  assert.equal(r.tasks().get(id).hint, '2 of 5 to go')

  // Three had already gone since the last look, and two more finish it.
  r.survey.cities.inkwell.idle = old(names.slice(5))
  const { cleared } = r.look(NOW + 1000)
  assert.deepEqual(cleared.map((e) => e.title), ['Cleared 5 old branches'])
  assert.deepEqual(r.look(NOW + 2000).cleared, [])
})

test('an unreadable checkout neither pays nor posts', () => {
  const r = realm({ a: tidy({ remote: false }) })
  r.look()
  const before = structuredClone(r.game)
  r.survey.cities.a = { at: 1, error: 'Git did not answer' }
  assert.equal(r.look(NOW + 1000).changed, false)
  delete r.survey.cities.a
  assert.equal(r.look(NOW + 2000).changed, false)
  assert.deepEqual(r.game, before)
})

test('resting a city calls off its errands without pay, and waking it posts them again', () => {
  const r = realm({ a: tidy({ last: sec(200), remote: false }) })
  assert.equal(r.look().posted.length, 2)
  G.plan(r.game, r.tasks().get('errand:a/beacon'))
  r.game.rhythms = { a: 'resting' }
  assert.equal(r.look(NOW + 1000).cleared.length, 0)
  assert.deepEqual([r.game.errands, r.game.plan, r.game.gold], [{}, [], 25])
  assert.equal(r.lights().get('a').stage, 'resting')
  r.game.rhythms.a = 'quarterly'
  assert.equal(r.look(NOW + 2000).posted.length, 2)
})

test('a waived finding stays quiet until it goes away and comes back', () => {
  const r = realm({ a: tidy({ remote: false }) })
  r.look()
  assert.ok(waive(r.game, 'errand:a/beacon'))
  assert.deepEqual(r.look(NOW + 1000).posted, [])
  r.survey.cities.a.remote = true
  r.look(NOW + 2000)
  r.survey.cities.a.remote = false
  assert.deepEqual(r.look(NOW + 3000).posted, ['errand:a/beacon'])
})

test('only cities on the map post errands', () => {
  const r = realm({ a: tidy({ remote: false }), b: tidy({ remote: false }) })
  r.game.pins = [['a'], [], []]
  assert.deepEqual(r.look().posted, ['errand:a/beacon'])
  r.game.pins = [['b'], [], []]
  assert.deepEqual(r.look(NOW + 1000).posted, ['errand:b/beacon'])
  assert.deepEqual(Object.keys(r.game.errands), ['errand:b/beacon'])
})

test('someone else’s repository rests until you have worked in it', () => {
  const projects = new Map([
    ['bramble', { id: 'bramble', repo: 'tidyverse/bramble' }],
    ['thistle', { id: 'thistle', repo: 'tidyverse/thistle' }],
    ['mine', { id: 'mine', repo: 'player/mine' }],
    ['idea', { id: 'idea', founded: NOW - 3 * DAY }],
  ])
  const survey = {
    cities: { bramble: tidy({ mine: 0 }), thistle: tidy({ mine: sec(12) }), mine: tidy({ mine: 0 }) },
  }
  const seen = lights({ history: [] }, survey, projects, 'Player', NOW)
  assert.deepEqual(
    [...seen].map(([id, l]) => [id, l.stage, l.days]),
    [
      ['bramble', 'resting', null],
      ['thistle', 'lit', 1],
      ['mine', 'lit', 1],
      ['idea', 'lit', 3],
    ],
  )
  assert.equal(household(new Map([...projects, ['x', { repo: 'player/x' }], ['y', { repo: 'player/y' }]]), ''), 'player')
})

test('errands can be planned orders and count toward a full plan', () => {
  const r = realm({
    a: tidy({ remote: false }),
    b: tidy({ behind: 9 }),
    c: tidy({ unsent: { count: 1, since: sec(4), branches: [] } }),
  })
  r.look()
  for (const t of r.tasks().values()) assert.ok(G.plan(r.game, t))
  assert.equal(Object.keys(r.game.copies).length, 0)
  r.survey.cities.a.remote = true
  r.survey.cities.b.behind = 0
  r.survey.cities.c.unsent = { count: 0, since: 0, branches: [] }
  const { cleared } = r.look(NOW + 1000)
  assert.deepEqual(cleared.map((e) => e.gold).sort((a, b) => a - b), [10, 16, 35])
  const { done, gold } = G.due(r.game)
  assert.deepEqual([done.length, gold], [3, 15])
  nightfall(r.game)
  assert.deepEqual([r.game.plan, r.game.errands], [[], {}])
})

test('lit cities send tribute, mist stops it, and an empty turn earns none', () => {
  const r = realm({ a: tidy(), b: tidy({ last: sec(45) }), c: tidy({ last: sec(90) }) })
  assert.equal(G.due(r.game, G.slotFor(r.game), { lights: r.lights() }).tribute.gold, 0)
  G.record(r.game, 'complete', 'Merged', { task: 'x', project: 'a', gold: 10, time: NOW })
  const { cities, gold } = G.due(r.game, G.slotFor(r.game), { lights: r.lights() }).tribute
  assert.deepEqual(cities.map((c) => c.gold), [3, 2, 0])
  assert.equal(gold, 5)
  nightfall(r.game, r.lights())
  assert.equal(r.game.gold, 30)
  assert.equal(r.game.history[0].gold, 5)
})

test('a realm with every city lit sends half as much again', () => {
  const r = realm(Object.fromEntries([...'abcdef'].map((id) => [id, tidy()])))
  G.record(r.game, 'complete', 'Merged', { task: 'x', project: 'a', gold: 10, time: NOW })
  const { radiant, gold } = G.tribute(r.game, r.lights())
  assert.deepEqual([radiant, gold], [true, 27])
})

test('each decree rewards the work it names, and is fixed once it has paid', () => {
  const pay = (id, t, wins = []) => {
    const r = realm({ a: tidy(), b: tidy() })
    for (const [n, project] of wins.entries())
      G.record(r.game, 'complete', 'Merged', { task: 'w' + n, project, gold: 10 })
    assert.ok(proclaim(r.game, id, G.earned(r.game).length))
    return G.reward(r.game, { id: 't', project: 'a', ...t })
  }
  assert.equal(pay('tour', {}), 25)
  assert.equal(pay('tour', {}, ['a']), 2)
  assert.equal(pay('focus', {}, ['a']), 15)
  assert.equal(pay('focus', {}, ['b']), 10)
  // The bonus is spent, and so is the city's full wage for the day.
  assert.equal(pay('focus', {}, Array(9).fill('a')), 2)
  assert.equal(pay('roads', { unlocks: ['x'] }), 30)
  assert.equal(pay('lamps', { source: 'errand', kind: 'quiet', bounty: 40 }), 80)
  assert.equal(pay('harbor', { source: 'errand', kind: 'loose', bounty: 15 }), 30)
  assert.equal(pay('harbor', { source: 'errand', kind: 'quiet', bounty: 40 }), 40)

  const r = realm({ a: tidy() })
  assert.equal(decree(r.game), null)
  assert.ok(proclaim(r.game, 'tour', 0))
  assert.ok(proclaim(r.game, 'focus', 0))
  assert.equal(proclaim(r.game, 'tour', 1), false)
  assert.equal(proclaim(r.game, 'nonsense', 0), false)
  nightfall(r.game)
  assert.equal(decree(r.game), null)
})

test('the fox reads the realm, and rarely gives the same advice twice', () => {
  const game = { turn: 2 }
  const first = counsel(game, { misted: 9, errands: 3, roads: 1 })
  assert.equal(first.length, 3)
  assert.equal(first[0].id, 'lamps')
  assert.match(first[0].why, /^9 cities have gone quiet/)
  assert.equal(counsel({ turn: 3, decree: { id: 'lamps', turn: 2 } }, { misted: 3, errands: 6 })[0].id, 'harbor')
  assert.equal(counsel(game, {}).length, 3)
})

test('suggestions keep a place for upkeep beside the main work', () => {
  const r = realm({ a: tidy({ remote: false, last: sec(200) }), b: tidy({ behind: 9 }) })
  r.look()
  const work = (n) => ({ id: 'w' + n, project: 'a', source: 'manual', title: 'w' + n, status: 'todo', priority: 'high' })
  for (let n = 0; n < 5; n++) r.game.copies['w' + n] = work(n)
  const kindsOf = (limit) => G.suggest(r.game, r.tasks(), limit).map((t) => t.kind || 'work')
  assert.deepEqual(kindsOf(3), ['work', 'work', 'quiet'])
  proclaim(r.game, 'harbor', 0)
  assert.deepEqual(kindsOf(3), ['work', 'beacon', 'behind'])
  r.game.decree = null
  G.plan(r.game, r.tasks().get('errand:a/quiet'))
  assert.deepEqual(kindsOf(2), ['work', 'work'])
  r.game.copies = {}
  assert.deepEqual(kindsOf(2), ['beacon', 'behind'])
})

test('a busy project without a city is offered the quietest site', () => {
  const r = realm({ a: tidy(), old: tidy({ last: sec(312) }), new: tidy({ weeks: [...Array(10).fill(0), 47, 5] }) })
  r.game.pins = [['a', 'old'], [], []]
  assert.deepEqual(frontier(r.game, r.survey, r.projects(), r.lights()), {
    project: 'new',
    commits: 52,
    slot: 1,
    replaces: 'old',
    days: 312,
  })
  r.game.pins = [['a'], [], []]
  assert.equal(frontier(r.game, r.survey, r.projects(), r.lights()), null)
})

test('every kind of errand can show its evidence and says how it clears', () => {
  const city = tidy({
    behind: 9,
    loose: { count: 14, files: ['a.md', 'b.md'] },
    unsent: { count: 2, branches: [{ name: 'main', count: 2 }] },
    idle: { count: 3, branches: [{ name: 'x', at: sec(40), merged: true, subject: 's' }] },
  })
  for (const kind of Object.keys(kinds)) {
    assert.ok(evidence(kind, city, NOW).length, kind)
    assert.ok(kinds[kind].clears({ goal: 0 }) && kinds[kind].advice)
  }
  assert.deepEqual(evidence('loose', city, NOW), ['a.md', 'b.md', 'and 12 more'])
  assert.deepEqual(evidence('idle', city, NOW), ['x · 40 days ago · already merged', 'and 2 more'])
  assert.deepEqual(evidence('loose', { error: 'x' }), [])
})

test('keeping remaining old branches after real cleanup pays once and never returns for them', () => {
  const b = (name, daysAgo, merged = false) => ({ name, at: sec(daysAgo), subject: name, merged })
  const r = realm({
    inkwell: tidy({
      idle: {
        count: 4,
        since: sec(90),
        branches: [b('fix/a', 90, true), b('fix/b', 80, true), b('release/v1', 70), b('wip/idea', 60)],
      },
    }),
  })
  const id = 'errand:inkwell/idle'
  assert.deepEqual(r.look().posted, [id])
  // Agent deletes the 2 merged branches and leaves the 2 intentional ones.
  r.survey.cities.inkwell.idle = {
    count: 2,
    since: sec(70),
    branches: [b('release/v1', 70), b('wip/idea', 60)],
  }
  const check = errandCheck(r.game, id, r.survey, r.projects(), 'player', NOW + 1000)
  assert.equal(check.ready, false)
  assert.equal(check.removed, 2)
  assert.equal(check.remainingCount, 2)
  assert.equal(check.canKeep, true)
  assert.deepEqual(check.items.map((x) => x.key), ['release/v1', 'wip/idea'])

  // Keeping the remaining 2 proves real work happened and clears the errand.
  const settled = keepItems(r.game, id, null, r.survey, r.projects(), 'player', NOW + 2000)
  assert.equal(settled.cleared.length, 1)
  assert.equal(settled.cleared[0].title, 'Cleared 2 old branches')
  assert.equal(settled.waived, false)
  assert.ok(r.game.gold > 25)
  assert.deepEqual([...keptOf(r.game, id)], ['release/v1', 'wip/idea'])

  // Ending the turn and re-surveying never brings the errand back for the kept branches.
  nightfall(r.game, r.lights())
  assert.deepEqual(r.look(NOW + 3000).posted, [])
  assert.equal(r.game.errands[id], undefined)

  // A brand-new branch going stale later posts ONLY for that branch.
  r.survey.cities.inkwell.idle = {
    count: 3,
    since: sec(70),
    branches: [b('release/v1', 70), b('wip/idea', 60), b('feat/new-stale', 35)],
  }
  assert.deepEqual(r.look(NOW + 4000).posted, [id])
  assert.equal(r.tasks().get(id).title, 'Finish or delete 1 old branch')
  assert.deepEqual(
    evidenceItems('idle', r.survey.cities.inkwell, NOW + 4000, keptOf(r.game, id)).items.map((x) => x.key),
    ['feat/new-stale'],
  )

  // Deleting a kept branch from Git prunes it from the kept list automatically.
  r.survey.cities.inkwell.idle = {
    count: 2,
    since: sec(60),
    branches: [b('wip/idea', 60), b('feat/new-stale', 35)],
  }
  r.look(NOW + 5000)
  assert.deepEqual([...keptOf(r.game, id)], ['wip/idea'])
})

test('keeping branches without removing any earns no gold and cannot game a batch', () => {
  const b = (name) => ({ name, at: sec(60), subject: name, merged: false })
  const names = Array.from({ length: 10 }, (_, n) => `keep-${n}`)
  const r = realm({
    a: tidy({ idle: { count: 10, since: sec(60), branches: names.map(b) } }),
  })
  const id = 'errand:a/idle'
  r.look()
  const goldBefore = r.game.gold
  // Keeping 5 of 10 without deleting any must NOT clear the 5-branch errand.
  const half = keepItems(r.game, id, names.slice(0, 5), r.survey, r.projects(), 'player', NOW + 1000)
  assert.equal(half.cleared.length, 0)
  assert.equal(half.waived, false)
  assert.equal(r.game.gold, goldBefore)
  assert.equal(r.game.errands[id].left, 5)
  assert.equal(r.game.errands[id].goal, 0)

  // Keeping the remaining 5 with 0 deletions waives cleanly with 0 gold.
  const rest = keepItems(r.game, id, null, r.survey, r.projects(), 'player', NOW + 2000)
  assert.equal(rest.cleared.length, 0)
  assert.equal(rest.waived, true)
  assert.equal(r.game.gold, goldBefore)
  assert.equal(r.game.errands[id], undefined)
  assert.deepEqual(r.look(NOW + 3000).posted, [])
})

test('waiving with city evidence remembers exact items and unwaive restores them', () => {
  const r = realm({
    a: tidy({
      loose: { count: 2, oldest: sec(6), newest: sec(4), files: ['local.env', 'notes.txt'] },
    }),
  })
  const id = 'errand:a/loose'
  r.look()
  assert.ok(waive(r.game, id, r.survey.cities.a))
  assert.deepEqual([...keptOf(r.game, id)], ['local.env', 'notes.txt'])
  assert.equal(waivedList(r.game, 'a').length, 2)
  assert.deepEqual(r.look(NOW + 1000).posted, [])

  // Adding a new stale dirty file triggers an errand only for the new file.
  r.survey.cities.a.loose = {
    count: 3,
    oldest: sec(6),
    newest: sec(3),
    files: ['local.env', 'notes.txt', 'src/app.js'],
  }
  assert.deepEqual(r.look(NOW + 2000).posted, [id])
  assert.equal(r.tasks().get(id).title, 'Commit or clear 1 change')

  // Committing that one file clears and pays even while kept local files remain.
  r.survey.cities.a.loose = {
    count: 2,
    oldest: sec(6),
    newest: sec(4),
    files: ['local.env', 'notes.txt'],
  }
  const { cleared } = r.look(NOW + 3000)
  assert.equal(cleared.length, 1)
  assert.equal(cleared[0].title, 'Put away 1 change')

  // Restoring one kept file via unwaive brings it back into the survey.
  nightfall(r.game, r.lights())
  assert.ok(unwaive(r.game, id, 'notes.txt'))
  assert.deepEqual([...keptOf(r.game, id)], ['local.env'])
  assert.deepEqual(r.look(NOW + 4000).posted, [id])
  assert.equal(r.tasks().get(id).title, 'Commit or clear 1 change')
})

test('unsent commits only count as removed when a branch is actually pushed', () => {
  const r = realm({
    a: tidy({
      unsent: {
        count: 3,
        since: sec(3),
        branches: [
          { name: 'main', count: 2 },
          { name: 'local-wip', count: 1 },
        ],
      },
    }),
  })
  const id = 'errand:a/unsent'
  r.look()
  // Amending main from 2 commits to 1 without pushing is NOT pushing.
  r.survey.cities.a.unsent.branches[0].count = 1
  r.survey.cities.a.unsent.count = 2
  assert.equal(errandCheck(r.game, id, r.survey, r.projects(), 'player', NOW + 1000).removed, 0)

  // Pushing main removes it from unsent.branches; keeping local-wip clears & pays.
  r.survey.cities.a.unsent = { count: 1, since: sec(3), branches: [{ name: 'local-wip', count: 1 }] }
  const check = errandCheck(r.game, id, r.survey, r.projects(), 'player', NOW + 2000)
  assert.equal(check.removed, 2)
  const settled = keepItems(r.game, id, null, r.survey, r.projects(), 'player', NOW + 2000)
  assert.equal(settled.cleared.length, 1)
  assert.equal(settled.cleared[0].title, 'Sent 2 commits')
  nightfall(r.game, r.lights())
  assert.deepEqual(r.look(NOW + 3000).posted, [])
})

const unsent = (branches, aside = []) => ({
  count: branches.reduce((sum, b) => sum + b.count, 0),
  since: branches.length ? Math.min(...branches.map((b) => b.at || sec(3))) : 0,
  branches: branches.map(({ at, ...b }) => b),
  aside,
})

test('an unsent branch says where a push would go and when it has to be compared', () => {
  const branches = [
    { name: 'main', count: 2 },
    { name: 'sketch', count: 1, tracks: 'origin/main' },
    { name: 'harbor', count: 4, tracks: 'origin/harbor-2', behind: 12 },
    { name: 'quay', count: 1, tracks: 'origin/quay', behind: 1, merged: true },
  ]
  assert.deepEqual(evidence('unsent', tidy({ unsent: unsent(branches) }), NOW), [
    'main · 2 commits to push',
    'sketch · 1 commit to push under its own name. It tracks origin/main, so a plain push could go there',
    'harbor · 4 commits to compare with origin/harbor-2, which has 12 commits this branch lacks',
    'quay · 1 commit to compare with origin/quay, which has 1 commit this branch lacks and is already merged',
  ])
  const r = realm({ a: tidy({ unsent: unsent(branches.slice(2)) }), b: tidy({ unsent: unsent(branches) }) })
  r.look()
  const title = (id) => r.tasks().get(`errand:${id}/unsent`).title
  assert.equal(title('a'), 'Compare 5 commits with their remote')
  assert.equal(title('b'), 'Push 8 commits')
  // Once one of them can simply be pushed, the errand asks for that.
  r.survey.cities.a.unsent = unsent([branches[0], branches[3]])
  r.look(NOW + 1000)
  assert.equal(title('a'), 'Push 3 commits')
})

test('a branch that had nothing to send leaves the errand without pay', () => {
  const sketch = { name: 'sketch', count: 1, tracks: 'origin/main' }
  const quay = { name: 'quay', count: 2 }
  const id = 'errand:a/unsent'
  const aside = (why, ...list) => list.map(({ name, count }) => ({ name, count, why }))
  // `before` edits the errand as posted, to stand for a save from an older version.
  const later = (next, before = () => {}) => {
    const r = realm({ a: tidy({ unsent: unsent([sketch, quay]) }) })
    r.look()
    before(r.game.errands[id])
    const { gold } = r.game
    r.survey.cities.a.unsent = next
    const check = errandCheck(r.game, id, r.survey, r.projects(), 'player', NOW + 1000)
    const { cleared } = r.look(NOW + 1000)
    const e = r.game.errands[id]
    assert.equal(check.ready, cleared.length > 0, 'the desk says the same')
    assert.equal(cleared.length > 0, r.game.gold > gold)
    return cleared[0]?.title || (e ? `${e.left} left of ${e.n}` : 'dropped')
  }
  const old = (e) => delete e.basis
  const unnamed = (e) => ['basis', 'seen', 'commits', 'raw'].forEach((key) => delete e[key])

  // Pushing a branch under its own name is the work, whatever it tracks.
  assert.equal(later(unsent([], aside('sent', sketch, quay))), 'Sent 3 commits')
  assert.equal(later(unsent([], aside('same', sketch, quay))), 'dropped')
  assert.equal(later(unsent([quay], aside('same', sketch))), '2 left of 2')
  assert.equal(later(unsent([], aside('same', sketch))), 'Sent 2 commits', 'the other one was pushed')

  // An older version posted these for commits that a remote already had.
  assert.equal(later(unsent([], aside('sent', sketch, quay)), old), 'dropped')
  assert.equal(later(unsent([], aside('sent', sketch)), old), 'Sent 2 commits')
  assert.equal(later(unsent([quay], aside('sent', sketch)), old), '2 left of 2')
  assert.equal(later(unsent([{ name: 'new', count: 5 }], aside('sent', sketch, quay)), old), '5 left of 5')
  // Work begun since then is no reason to pay for the errand either.
  const fresh = { name: 'new', count: 1, at: sec(-0.01) }
  assert.equal(later(unsent([fresh], aside('sent', sketch, quay)), old), 'dropped')
  // A branch can hold commits a remote already had next to some that still have to go.
  const both = (real, had, at) => unsent([{ ...sketch, ...(at && { at }) }, { ...quay, count: real, ...(at && { at }) }], aside('part', { ...quay, count: had }))
  assert.equal(later(both(1, 1), old), '2 left of 2')
  assert.equal(later(both(1, 1)), '2 left of 3', 'pushing some of it is the work')
  const most = (e) => Object.assign(e, { n: 7, raw: 7, seen: ['quay'], commits: { quay: 7 }, basis: undefined })
  const next = { ...quay, count: 1, at: sec(-0.01) }
  assert.equal(later(unsent([next], aside('part', { ...quay, count: 7 })), most), 'dropped', 'one new commit sends nothing')
  assert.equal(later(unsent([next], aside('part', { ...quay, count: 7 })), (e) => (most(e), unnamed(e))), 'dropped')
  // The oldest saves kept a number and no names.
  assert.equal(later(unsent([], aside('sent', sketch, quay)), unnamed), 'dropped')
  assert.equal(later(unsent([], aside('sent', sketch)), unnamed), 'Sent 2 commits')
  // An older server can't say, so nothing changes until it restarts.
  const { aside: _, ...silent } = unsent([sketch, quay])
  assert.equal(later(silent, old), '3 left of 3')
})

test('an older errand pays only for the commits that had to be sent', () => {
  const r = realm({ a: tidy({ unsent: unsent([{ name: 'quay', count: 2 }], [{ name: 'quay', count: 5, why: 'part' }]) }) })
  const id = 'errand:a/unsent'
  const at = NOW - DAY
  r.game.errands = { [id]: { kind: 'unsent', project: 'a', at, goal: 0, n: 7, since: NOW - 3 * DAY, left: 7, raw: 7, seen: ['quay'], commits: { quay: 7 } } }
  for (let n = 1; n < 4; n++) r.look(NOW + n * 1000)
  const { n, commits, at: since } = r.game.errands[id]
  assert.deepEqual([n, commits, since], [2, { quay: 2 }, at], 'the same errand, with its age')
  r.survey.cities.a.unsent = unsent([])
  assert.equal(r.look(NOW + 9000).cleared[0].title, 'Sent 2 commits')
})

test('an errand settles its reading once, however often it is checked', () => {
  const r = realm({ a: tidy({ unsent: unsent([{ name: 'quay', count: 2 }], [{ name: 'sketch', count: 1, why: 'sent' }]) }) })
  const id = 'errand:a/unsent'
  r.game.errands = { [id]: { kind: 'unsent', project: 'a', at: NOW - DAY, goal: 0, n: 3, since: NOW - 3 * DAY, left: 3 } }
  for (let n = 1; n < 4; n++) r.look(NOW + n * 1000)
  assert.equal(r.game.errands[id].n, 2)
  r.survey.cities.a.unsent = unsent([])
  assert.equal(r.look(NOW + 9000).cleared[0].title, 'Sent 2 commits')
})

test('5-at-a-time batch cleared with remaining kept never returns on the next turn', () => {
  const b = (name) => ({ name, at: sec(50), subject: name, merged: false })
  const all = ['d1', 'd2', 'd3', 'd4', 'd5', 'keep1', 'keep2']
  const r = realm({
    a: tidy({ idle: { count: 7, since: sec(50), branches: all.map(b) } }),
  })
  const id = 'errand:a/idle'
  r.look()
  r.survey.cities.a.idle = { count: 2, since: sec(50), branches: ['keep1', 'keep2'].map(b) }
  const check = errandCheck(r.game, id, r.survey, r.projects(), 'player', NOW + 1000)
  assert.equal(check.ready, true)
  assert.equal(check.remainingCount, 2)
  assert.equal(check.canKeep, true)
  const settled = keepItems(r.game, id, null, r.survey, r.projects(), 'player', NOW + 1000)
  assert.equal(settled.cleared.length, 1)
  assert.equal(settled.cleared[0].title, 'Cleared 5 old branches')
  nightfall(r.game, r.lights())
  assert.deepEqual(r.look(NOW + 2000).posted, [])
})

test('diplomatic stances infer sovereign, allied, and foreign and honor portfolio and save overrides', () => {
  const projects = new Map([
    ['bramble', { id: 'bramble', repo: 'tidyverse/bramble' }],
    ['thistle', { id: 'thistle', repo: 'tidyverse/thistle' }],
    ['mine', { id: 'mine', repo: 'player/mine' }],
    ['lighthouse', { id: 'lighthouse', repo: 'upstream/lighthouse', watchport: true }],
    ['idea', { id: 'idea', founded: NOW - 3 * DAY }],
  ])
  const survey = {
    cities: {
      bramble: tidy({ mine: 0 }),
      thistle: tidy({ mine: sec(12) }),
      mine: tidy({ mine: 0 }),
    },
  }

  const inferred = lights({ history: [] }, survey, projects, 'Player', NOW)
  assert.deepEqual(
    [...inferred].map(([id, l]) => [id, l.stance, l.owned, l.guest, l.rhythm]),
    [
      ['bramble', 'foreign', false, true, 'resting'],
      ['thistle', 'allied', false, true, 'monthly'],
      ['mine', 'sovereign', true, false, 'monthly'],
      ['lighthouse', 'foreign', false, true, 'resting'],
      ['idea', 'sovereign', true, false, 'monthly'],
    ],
  )

  const portfolio = {
    stances: {
      'tidyverse/bramble': 'allied',
      thistle: 'foreign',
    },
  }
  const fromPortfolio = lights({ history: [], stances: {} }, survey, projects, 'Player', NOW, portfolio)
  assert.equal(fromPortfolio.get('bramble').stance, 'allied')
  assert.equal(fromPortfolio.get('bramble').rhythm, 'monthly')
  assert.equal(fromPortfolio.get('thistle').stance, 'foreign')
  assert.equal(fromPortfolio.get('thistle').rhythm, 'resting')

  const fromSave = lights(
    { history: [], stances: { bramble: 'foreign', thistle: 'allied' } },
    survey,
    projects,
    'Player',
    NOW,
    portfolio,
  )
  assert.equal(fromSave.get('bramble').stance, 'foreign')
  assert.equal(fromSave.get('thistle').stance, 'allied')
  assert.equal(
    stanceOf(projects.get('bramble'), survey.cities.bramble, 'player', { stances: { bramble: 'allied' } }, portfolio, NOW)
      .stance,
    'allied',
  )

  const option = (v, label, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${label}</option>`
  assert.equal(stancePicker('mine', inferred.get('mine'), option), '')
  const alliedHtml = stancePicker('thistle', inferred.get('thistle'), option)
  assert.match(alliedHtml, /data-stance="thistle"/)
  assert.match(alliedHtml, /value="allied" selected/)
  const foreignHtml = stancePicker('bramble', inferred.get('bramble'), option)
  assert.match(foreignHtml, /value="foreign" selected/)
})

test('resupply errands track upstream version drift, honor Keep waivers, and clear on update', () => {
  const projects = new Map([
    ['core', { id: 'core', name: 'Core', repo: 'player/core' }],
    ['app', { id: 'app', name: 'App', repo: 'player/app' }],
  ])
  const survey = { cities: { core: tidy(), app: tidy() } }
  const game = G.initial({ projects: [...projects.values()], tasks: [] })
  const supplyLines = [
    {
      from: 'core',
      to: 'app',
      kind: 'dependency',
      ecosystem: 'PyPI',
      package: 'core-lib',
      declaredVersion: '1.0.0',
      upstreamVersion: '1.2.0',
      manifest: 'pyproject.toml',
      source: 'manifest',
    },
  ]

  const first = applySurvey(game, survey, projects, 'player', NOW, null, null, supplyLines)
  assert.deepEqual(first.posted, ['errand:app/resupply'])
  const check = errandCheck(game, 'errand:app/resupply', survey, projects, 'player', NOW, null, null, supplyLines)
  assert.equal(check.remainingCount, 1)
  assert.equal(check.canKeep, true)
  assert.match(check.remaining[0], /core-lib pinned at 1\.0\.0 \(upstream core is 1\.2\.0\)/)

  // Updating the manifest clears and pays the resupply errand (boosted by Open the Roads).
  game.decree = { id: 'roads', turn: game.turn, earned: 0 }
  const updated = [{ ...supplyLines[0], declaredVersion: '1.2.0' }]
  const goldBefore = game.gold
  const second = applySurvey(game, survey, projects, 'player', NOW + 1000, null, null, updated)
  assert.equal(second.cleared.length, 1)
  assert.equal(game.gold - goldBefore, 40) // 20 base + 20 Open the Roads

  // Keep waives an intentional pin without paying gold.
  const game2 = G.initial({ projects: [...projects.values()], tasks: [] })
  applySurvey(game2, survey, projects, 'player', NOW, null, null, supplyLines)
  const kept = keepItems(game2, 'errand:app/resupply', ['core:core-lib'], survey, projects, 'player', NOW + 1000, null, null, supplyLines)
  assert.equal(kept.waived, true)
  assert.equal(kept.cleared.length, 0)
  assert.deepEqual(applySurvey(game2, survey, projects, 'player', NOW + 2000, null, null, supplyLines).posted, [])
})

test('resupply errands do not clear when consumer or upstream manifest is unread', () => {
  const projects = new Map([
    ['core', { id: 'core', name: 'Core', repo: 'player/core' }],
    ['app', { id: 'app', name: 'App', repo: 'player/app' }],
  ])
  const survey = { cities: { core: tidy(), app: tidy() } }
  const game = G.initial({ projects: [...projects.values()], tasks: [] })
  const supplyLines = [
    {
      from: 'core',
      to: 'app',
      kind: 'dependency',
      ecosystem: 'npm',
      package: 'core-lib',
      declaredVersion: '1.0.0',
      upstreamVersion: '1.2.0',
      manifest: 'package.json',
      source: 'manifest',
    },
  ]

  applySurvey(game, survey, projects, 'player', NOW, null, null, supplyLines, [])
  assert.ok(game.errands['errand:app/resupply'] && !game.errands['errand:app/resupply'].done)
  const goldBefore = game.gold

  // Malformed consumer manifest empties supplyLines and flags app in supplyUnread.
  const consumerUnread = applySurvey(game, survey, projects, 'player', NOW + 1000, null, null, [], ['app'])
  assert.equal(consumerUnread.cleared.length, 0)
  assert.equal(game.gold, goldBefore)
  assert.ok(game.errands['errand:app/resupply'] && !game.errands['errand:app/resupply'].done)
  const check = errandCheck(game, 'errand:app/resupply', survey, projects, 'player', NOW + 1000, null, null, [], ['app'])
  assert.equal(check.ready, false)
  assert.match(check.error, /manifest/i)

  // Malformed upstream manifest also holds the open resupply errand intact.
  const upstreamUnread = applySurvey(game, survey, projects, 'player', NOW + 2000, null, null, [], ['core'])
  assert.equal(upstreamUnread.cleared.length, 0)
  assert.equal(game.gold, goldBefore)
  assert.ok(game.errands['errand:app/resupply'] && !game.errands['errand:app/resupply'].done)
})

test('resupply pays only when a scan shows the pin was dealt with', () => {
  const published = (id, name) => ({ id, name: id, repo: 'player/' + id, path: id, packages: [{ ecosystem: 'npm', name, version: '1.2.0' }] })
  const core = published('core', 'Core-Lib')
  const tools = published('tools', 'tools-lib')
  const app = { id: 'app', name: 'App', repo: 'player/app', path: 'app' }
  const map = (...list) => new Map(list.map((p) => [p.id, p]))
  const everyone = map(core, tools, app)
  const line = (from, name, declaredVersion = '1.0.0') => ({
    from, to: 'app', kind: 'dependency', ecosystem: 'npm', package: name, declaredVersion, upstreamVersion: '1.2.0', manifest: 'package.json', source: 'manifest',
  })
  const survey = { cities: { core: tidy(), tools: tidy(), app: tidy() } }
  const both = [line('core', 'Core-Lib'), line('tools', 'tools-lib')]
  const later = (projects, lines, start = both) => {
    const game = G.initial({ projects: [core, tools, app], tasks: [] })
    applySurvey(game, survey, everyone, 'player', NOW, null, null, start, [])
    assert.equal(game.errands['errand:app/resupply'].left, start.length)
    const { gold } = game
    const check = errandCheck(game, 'errand:app/resupply', survey, projects, 'player', NOW + 1000, null, null, lines, [])
    const { cleared } = applySurvey(game, survey, projects, 'player', NOW + 1000, null, null, lines, [])
    const { done } = game.errands['errand:app/resupply'] || {}
    assert.equal(check.ready, !!done, 'the desk says the same')
    assert.equal(cleared.length > 0, game.gold > gold)
    return { paid: game.gold > gold, open: !done, error: check.error }
  }
  const held = { paid: false, open: true, error: 'This scan couldn’t read every manifest this errand needs.' }
  assert.deepEqual(later(map({ ...app, path: '' }), []), held, 'a scan that found nothing proves nothing')
  assert.deepEqual(later(map(app), []), held, 'nor does one without the upstream projects')
  assert.deepEqual(later(map(core, tools), []), held, 'nor one without the project itself')
  assert.deepEqual(later(map(core, app), [line('core', 'Core-Lib', '1.2.0')]), held, 'one pin was updated, but the other is unknown')
  assert.deepEqual(later(everyone, []), { paid: true, open: false, error: '' }, 'both were read, and neither pin is there')
  assert.deepEqual(later(everyone, [line('core', 'Core-Lib', '1.2.0')]), { paid: true, open: false, error: '' }, 'one updated and one removed')
  assert.deepEqual(later(everyone, [line('tools', 'tools-lib')]), { paid: false, open: true, error: '' }, 'one still to do')
})

test('leaving a pin alone after another was removed keeps only that pin quiet', () => {
  const upstream = (id) => ({ id, name: id, repo: 'player/' + id, path: id, packages: [{ ecosystem: 'npm', name: id + '-lib', version: '1.2.0' }] })
  const app = { id: 'app', name: 'App', repo: 'player/app', path: 'app' }
  const all = [upstream('core'), upstream('tools'), upstream('extra'), app]
  const projects = new Map(all.map((p) => [p.id, p]))
  const pin = (from) => ({
    from, to: 'app', kind: 'dependency', ecosystem: 'npm', package: from + '-lib', declaredVersion: '1.0.0', upstreamVersion: '1.2.0', manifest: 'package.json', source: 'manifest',
  })
  const survey = { cities: Object.fromEntries(all.map((p) => [p.id, tidy()])) }
  const game = G.initial({ projects: all, tasks: [] })
  const id = 'errand:app/resupply'
  const scan = (at, ...lines) => applySurvey(game, survey, projects, 'player', NOW + at, null, null, lines, [])
  scan(0, pin('core'), pin('tools'))
  assert.equal(game.errands[id].left, 2)
  assert.ok(waive(game, id, survey.cities.app, null, { supplyLines: [pin('tools')], supplyUnread: [], lights: lights(game, survey, projects, 'player', NOW), projects }))
  assert.deepEqual(game.waived[id], ['tools:tools-lib'])
  assert.deepEqual(scan(1000, pin('tools')).posted, [], 'the pin left alone stays quiet')
  assert.deepEqual(scan(2000, pin('tools'), pin('extra')).posted, [id], 'a new one still speaks up')
})

test('resupply respects constraint semantics regardless of clause order and drops without pay when upstream turns foreign', () => {
  const projects = new Map([
    ['core', { id: 'core', name: 'Core', repo: 'player/core' }],
    ['app', { id: 'app', name: 'App', repo: 'player/app' }],
  ])
  const survey = { cities: { core: tidy(), app: tidy() } }
  const game = G.initial({ projects: [...projects.values()], tasks: [] })
  const ordered = [
    {
      from: 'core',
      to: 'app',
      kind: 'dependency',
      ecosystem: 'PyPI',
      package: 'core',
      declaredVersion: '1.0.0',
      declaredSpec: '>=1.0.0,<2.0.0',
      upstreamVersion: '2.0.0',
      manifest: 'pyproject.toml',
      source: 'manifest',
    },
  ]

  applySurvey(game, survey, projects, 'player', NOW, null, null, ordered, [])
  assert.ok(game.errands['errand:app/resupply'] && !game.errands['errand:app/resupply'].done)
  const goldBefore = game.gold

  // Reordering the equivalent constraint (even if declaredVersion were empty or upper-bounded) must NOT clear.
  const reordered = [{ ...ordered[0], declaredVersion: '', declaredSpec: '<2.0.0,>=1.0.0' }]
  const stillOpen = applySurvey(game, survey, projects, 'player', NOW + 1000, null, null, reordered, [])
  assert.equal(stillOpen.cleared.length, 0)
  assert.equal(game.gold, goldBefore)
  assert.ok(game.errands['errand:app/resupply'] && !game.errands['errand:app/resupply'].done)

  // Changing upstream stance to Foreign drops the ineligible errand cleanly with zero gold.
  game.stances = { core: 'foreign' }
  const dropped = applySurvey(game, survey, projects, 'player', NOW + 2000, null, null, reordered, [])
  assert.equal(dropped.cleared.length, 0)
  assert.equal(game.gold, goldBefore)
  assert.equal(game.errands['errand:app/resupply'], undefined)
})

test('resupply retains prerelease pins and evaluates all declared specs across manifest sections', () => {
  const projects = new Map([
    ['core', { id: 'core', name: 'Core', repo: 'player/core' }],
    ['app', { id: 'app', name: 'App', repo: 'player/app' }],
  ])
  const survey = { cities: { core: tidy(), app: tidy() } }
  const game = G.initial({ projects: [...projects.values()], tasks: [] })
  const baseLine = {
    from: 'core',
    to: 'app',
    kind: 'dependency',
    ecosystem: 'npm',
    package: 'core',
    declaredVersion: '1.0.0',
    declaredSpec: '1.0.0',
    declaredSpecs: ['1.0.0'],
    upstreamVersion: '2.0.0',
    manifest: 'package.json',
    source: 'manifest',
  }

  applySurvey(game, survey, projects, 'player', NOW, null, null, [baseLine], [])
  const goldBefore = game.gold

  // Changing 1.0.0 to prerelease 2.0.0-beta.1 must NOT clear when upstream is stable 2.0.0.
  const prerelease = [{ ...baseLine, declaredVersion: '2.0.0-beta.1', declaredSpec: '2.0.0-beta.1', declaredSpecs: ['2.0.0-beta.1'] }]
  const afterPre = applySurvey(game, survey, projects, 'player', NOW + 1000, null, null, prerelease, [])
  assert.equal(afterPre.cleared.length, 0)
  assert.equal(game.gold, goldBefore)

  // Updating dependencies to 2.0.0 while peerDependencies still pins 1.0.0 must NOT clear.
  const partialUpdate = [{ ...baseLine, declaredVersion: '2.0.0', declaredSpec: '2.0.0', declaredSpecs: ['2.0.0', '1.0.0'] }]
  const afterPartial = applySurvey(game, survey, projects, 'player', NOW + 2000, null, null, partialUpdate, [])
  assert.equal(afterPartial.cleared.length, 0)
  assert.equal(game.gold, goldBefore)

  // Parenthesized PEP 508 specs like "(==1.0.0)" must still count as drifting.
  const parenSpec = [{ ...baseLine, declaredVersion: '', declaredSpec: '(==1.0.0)', declaredSpecs: ['(==1.0.0)'] }]
  const afterParen = applySurvey(game, survey, projects, 'player', NOW + 2500, null, null, parenSpec, [])
  assert.equal(afterParen.cleared.length, 0)
  assert.equal(game.gold, goldBefore)

  // pnpm workspace:1.0.0, unsupported protocols, and unknown/dynamic upstream versions must NOT clear Resupply.
  const wsPin = [{ ...baseLine, declaredVersion: '1.0.0', declaredSpec: 'workspace:1.0.0', declaredSpecs: ['workspace:1.0.0'] }]
  assert.equal(applySurvey(game, survey, projects, 'player', NOW + 2600, null, null, wsPin, []).cleared.length, 0)
  const catalogPin = [{ ...baseLine, declaredVersion: '', declaredSpec: 'catalog:default', declaredSpecs: ['catalog:default'] }]
  assert.equal(applySurvey(game, survey, projects, 'player', NOW + 2700, null, null, catalogPin, []).cleared.length, 0)
  const githubTagPin = [{ ...baseLine, declaredVersion: '', declaredSpec: 'github:player/core#v1.0.0', declaredSpecs: ['github:player/core#v1.0.0'] }]
  assert.equal(applySurvey(game, survey, projects, 'player', NOW + 2750, null, null, githubTagPin, []).cleared.length, 0)
  const dynamicUpstream = [{ ...baseLine, upstreamVersion: '' }]
  assert.equal(applySurvey(game, survey, projects, 'player', NOW + 2800, null, null, dynamicUpstream, []).cleared.length, 0)
  assert.equal(game.gold, goldBefore)

  // Waiving a Resupply errand with supply context records the specific dependency key, not `true`.
  const gameW = G.initial({ projects: [...projects.values(), { id: 'extra', name: 'Extra', repo: 'player/extra' }], tasks: [] })
  const projectsW = new Map([
    ...projects,
    ['extra', { id: 'extra', name: 'Extra', repo: 'player/extra' }],
  ])
  const surveyW = { cities: { core: tidy(), app: tidy(), extra: tidy() } }
  applySurvey(gameW, surveyW, projectsW, 'player', NOW, null, null, [baseLine], [])
  const lightW = lights(gameW, surveyW, projectsW, 'player', NOW)
  assert.equal(waive(gameW, 'errand:app/resupply', surveyW.cities.app, null, { supplyLines: [baseLine], supplyUnread: [], lights: lightW }), true)
  assert.deepEqual(gameW.waived['errand:app/resupply'], ['core:core'])
  const secondDep = { ...baseLine, from: 'extra', package: 'extra' }
  const afterSecond = applySurvey(gameW, surveyW, projectsW, 'player', NOW + 1000, null, null, [baseLine, secondDep], [])
  assert.deepEqual(afterSecond.posted, ['errand:app/resupply'])

  // Updating all sections to 2.0.0 clears and rewards cleanly.
  const fullUpdate = [{ ...baseLine, declaredVersion: '2.0.0', declaredSpec: '2.0.0', declaredSpecs: ['2.0.0'] }]
  const afterFull = applySurvey(game, survey, projects, 'player', NOW + 3000, null, null, fullUpdate, [])
  assert.equal(afterFull.cleared.length, 1)
  assert.ok(game.gold > goldBefore)
})

test('resupply asks only for a version limit that leaves the upstream version out', () => {
  const entries = (declaredSpec, upstreamVersion = '1.2.0', rest = {}) =>
    evidence('resupply', tidy(), NOW, null, null, {
      project: 'app',
      supplyLines: [{
        from: 'core', to: 'app', kind: 'dependency', ecosystem: 'PyPI', package: 'core-lib', manifest: 'pyproject.toml', source: 'manifest',
        declaredVersion: declaredSpec.match(/[\d.]+/)?.[0] || '', declaredSpec, declaredSpecs: [declaredSpec], upstreamVersion, ...rest,
      }],
    })
  const quiet = ['Update pinned upstream dependencies to the latest upstream version']
  // A minimum version already allows the newer one. There is nothing to raise.
  for (const allowed of ['>=1.0.0', '>1.0', '>= 1.1.0.9000', '^1.0.0', '~=1.0', '>=1.0,<2', '1.0.0 || ^1.1.0'])
    assert.deepEqual(entries(allowed), quiet, allowed)
  // The upstream checkout is the one that is behind here.
  for (const ahead of ['>=1.3.0', '==1.3.0', '^1.4.0']) assert.deepEqual(entries(ahead), quiet, ahead)
  assert.deepEqual(entries('==1.0.0'), ['core-lib pinned at 1.0.0 (upstream core is 1.2.0) · pyproject.toml'])
  assert.deepEqual(entries('1.0.0'), ['core-lib pinned at 1.0.0 (upstream core is 1.2.0) · pyproject.toml'])
  assert.deepEqual(entries('>=1.0,<1.2'), ['core-lib limited to >=1.0,<1.2 (upstream core is 1.2.0) · pyproject.toml'])
  assert.deepEqual(entries('~1.1.0'), ['core-lib limited to ~1.1.0 (upstream core is 1.2.0) · pyproject.toml'])
  // Allowing a later version as well doesn't free it from the earlier one.
  for (const either of ['1.0.0 || 3.0.0', '3.0.0 || 1.0.0', '^1.0.0 <1.2 || >=3'])
    assert.deepEqual(entries(either), [`core-lib limited to ${either} (upstream core is 1.2.0) · pyproject.toml`])
  assert.deepEqual(entries('1.3.0 || 3.0.0'), quiet)
})

test('a minimum version leaves an older resupply errand without pay', () => {
  const published = (id) => ({ id, name: id, repo: 'player/' + id, path: id, packages: [{ ecosystem: 'CRAN', name: id, version: '1.2.0' }] })
  const app = { id: 'app', name: 'App', repo: 'player/app', path: 'app' }
  const all = [published('core'), published('tools'), app]
  const projects = new Map(all.map((p) => [p.id, p]))
  const survey = { cities: Object.fromEntries(all.map((p) => [p.id, tidy()])) }
  const line = (from, spec) => ({
    from, to: 'app', kind: 'dependency', ecosystem: 'CRAN', package: from, declaredVersion: spec.match(/[\d.]+/)[0], declaredSpec: spec, declaredSpecs: [spec], upstreamVersion: '1.2.0', manifest: 'DESCRIPTION', source: 'manifest',
  })
  const id = 'errand:app/resupply'
  const later = (e, ...lines) => {
    const game = G.initial({ projects: all, tasks: [] })
    game.errands = { [id]: { kind: 'resupply', project: 'app', at: NOW - DAY, goal: 0, removed: 0, ...e } }
    const { gold } = game
    const check = errandCheck(game, id, survey, projects, 'player', NOW, null, null, lines, [])
    const { cleared } = applySurvey(game, survey, projects, 'player', NOW, null, null, lines, [])
    assert.equal(check.ready, cleared.length > 0, 'the desk says the same')
    assert.equal(cleared.length > 0, game.gold > gold)
    const left = game.errands[id]
    return cleared[0]?.title || (left ? `${left.left} left of ${left.n}` : 'dropped')
  }
  const one = { n: 1, raw: 1, left: 1, seen: ['core:core'] }
  const two = { n: 2, raw: 2, left: 2, seen: ['core:core', 'tools:tools'] }
  // Posted by a version that read a minimum as a pin. Nobody did anything.
  assert.equal(later(one, line('core', '>=1.0.0')), 'dropped')
  assert.equal(later(two, line('core', '>=1.0.0'), line('tools', '==1.0.0')), '1 left of 1')
  // Raising the minimum was the work that version asked for.
  assert.equal(later(one, line('core', '>=1.2.0')), 'Resupplied 1 dependency')
  assert.equal(later(two, line('core', '>=1.0.0'), line('tools', '>=1.2.0')), 'Resupplied 1 dependency')
  // Now that only real limits are posted, loosening one is the work.
  assert.equal(later({ ...one, basis: 'limits' }, line('core', '>=1.0.0')), 'Resupplied 1 dependency')
  assert.equal(later({ ...one, basis: 'limits' }, line('core', '1.0.0 || 3.0.0')), '1 left of 1')
})

test('a resupply errand pays for a changed limit, not for an upstream that moved', () => {
  const published = (id) => ({ id, name: id, repo: 'player/' + id, path: id, packages: [{ ecosystem: 'PyPI', name: id, version: '2.0.0' }] })
  const all = [published('core'), published('tools'), { id: 'app', name: 'App', repo: 'player/app', path: 'app' }]
  const projects = new Map(all.map((p) => [p.id, p]))
  const survey = { cities: Object.fromEntries(all.map((p) => [p.id, tidy()])) }
  const line = (from, declaredSpec, upstreamVersion = '2.0.0') => ({
    from, to: 'app', kind: 'dependency', ecosystem: 'PyPI', package: from, declaredVersion: '1.0.0', declaredSpec, declaredSpecs: [declaredSpec], upstreamVersion, manifest: 'pyproject.toml', source: 'manifest',
  })
  const later = (first, ...looks) => {
    const game = G.initial({ projects: all, tasks: [] })
    const look = (lines, n) => applySurvey(game, survey, projects, 'player', NOW + n, null, null, lines, [])
    look(first, 0)
    assert.ok(game.errands['errand:app/resupply'])
    const { gold } = game
    const cleared = looks.flatMap((lines, n) => look(lines, n + 1).cleared)
    assert.equal(cleared.length > 0, game.gold > gold)
    const left = game.errands['errand:app/resupply']
    return cleared[0]?.title || (left ? `${left.left} left of ${left.n}` : 'dropped')
  }
  const held = line('core', '==1.0.0')
  // Another branch of the upstream is checked out. The manifest still says the same.
  for (const moved of ['0.9.0', '1.0.0']) assert.equal(later([held], [line('core', '==1.0.0', moved)]), 'dropped')
  assert.equal(later([held, line('tools', '<2')], [line('core', '==1.0.0', '0.9.0'), line('tools', '<2')]), '1 left of 1')
  // A changed limit is the work, even when it is ahead of the upstream checkout.
  for (const spec of ['>=1.0.0', '==2.0.0', '>=2.1.0']) assert.equal(later([held], [line('core', spec)]), 'Resupplied 1 dependency')
  assert.equal(later([held], []), 'Resupplied 1 dependency')
})

test('upstream peril surfaces non-punitive tethers and clearing upstream threat pays capped Keystone bonus', () => {
  const projects = new Map([
    ['core', { id: 'core', name: 'Core', repo: 'player/core' }],
    ['a', { id: 'a', name: 'A', repo: 'player/a' }],
    ['b', { id: 'b', name: 'B', repo: 'player/b' }],
    ['c', { id: 'c', name: 'C', repo: 'player/c' }],
    ['d', { id: 'd', name: 'D', repo: 'player/d' }],
    ['e', { id: 'e', name: 'E', repo: 'player/e' }],
  ])
  const survey = { cities: Object.fromEntries([...projects.keys()].map((k) => [k, tidy()])) }
  const game = G.initial({ projects: [...projects.values()], tasks: [] })
  const supplyLines = ['a', 'b', 'c', 'd', 'e'].map((to) => ({
    from: 'core',
    to,
    kind: 'dependency',
    package: 'core',
    source: 'manifest',
  }))

  const failingSignals = { cities: { core: { github: { ci: { state: 'FAILURE', branch: 'main' } } } } }
  applySurvey(game, survey, projects, 'player', NOW, failingSignals, null, supplyLines)
  const pos = postures(game, lights(game, survey, projects, 'player', NOW))
  const perils = upstreamPerils(supplyLines, pos)
  assert.equal(perils.get('a')?.length, 1)
  assert.equal(perils.get('a')[0].from, 'core')
  assert.equal(pos.get('a').tier, 0) // Downstream city posture/tribute stays calm.

  // Fixing CI on core pays base 30 + capped Keystone 40 (5 dependents * 10, capped at 40).
  const fixedSignals = { cities: { core: { github: { ci: { state: 'SUCCESS', branch: 'main' } } } } }
  const beforeGold = game.gold
  const res = applySurvey(game, survey, projects, 'player', NOW + 1000, fixedSignals, null, supplyLines)
  assert.equal(res.cleared.length, 1)
  assert.equal(res.cleared[0].keystone, 5)
  assert.equal(res.cleared[0].keystoneGold, 40)
  assert.equal(game.gold - beforeGold, 70)
})

test('allied cities stay lit on teammate commits, post personal duty errands, and skip whole-repo maintainer blame', () => {
  const projects = new Map([
    ['teamapp', { id: 'teamapp', name: 'Team App', repo: 'org/teamapp' }],
  ])
  // Teammate committed yesterday (last=sec(1)), player hasn't committed in 45 days (mine=sec(45)).
  const survey = { cities: { teamapp: tidy({ last: sec(1), mine: sec(45) }) } }
  const game = G.initial({ projects: [...projects.values()], tasks: [] })
  game.stances = { teamapp: 'allied' }

  const lightMap = lights(game, survey, projects, 'player', NOW)
  assert.equal(lightMap.get('teamapp').stance, 'allied')
  assert.equal(lightMap.get('teamapp').stage, 'lit')
  assert.equal(lightMap.get('teamapp').days, 1) // Shared hearth uses teammate activity.

  const sigs = {
    cities: {
      teamapp: {
        github: {
          ci: { state: 'FAILURE', branch: 'main' },
          stalePrs: [{ number: 1, title: 'Someone else PR', days: 30 }],
          reviewDuties: [{ number: 12, title: 'Add caching', author: 'teammate', days: 2 }],
          assignedDuties: [{ number: 18, title: 'Fix timeout', author: 'pm', days: 10 }],
          ownPrFeedback: [{ number: 19, title: 'Refactor auth', reviewDecision: 'CHANGES_REQUESTED', days: 3 }],
        },
      },
    },
  }
  const posted = applySurvey(game, survey, projects, 'player', NOW, sigs)
  assert.deepEqual(posted.posted.sort(), [
    'errand:teamapp/assigned_duty',
    'errand:teamapp/own_pr_stale',
    'errand:teamapp/review_duty',
  ])

  // Resolving duties clears and pays automatically on the next refresh.
  const clearSigs = {
    cities: {
      teamapp: {
        github: {
          ci: { state: 'FAILURE', branch: 'main' },
          stalePrs: [{ number: 1, title: 'Someone else PR', days: 30 }],
          reviewDuties: [],
          assignedDuties: [],
          ownPrFeedback: [],
        },
      },
    },
  }
  const res = applySurvey(game, survey, projects, 'player', NOW + 1000, clearSigs)
  assert.equal(res.cleared.length, 3)
})
