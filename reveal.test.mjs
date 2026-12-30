import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { sail } from './public/voyage.mjs'
import {
  acknowledgeIntro,
  allRevealed,
  anyRevealed,
  evaluateReveals,
  introCard,
  introMeta,
  isRevealed,
  linkedDestination,
  MODAL_HASHES,
  nextIntro,
  partsForAction,
  pendingIntros,
  REVEAL_PARTS,
  revealAll,
  revealPart,
  suggestedCity,
  tidyReveal,
  visibleTabs,
} from './public/reveal.mjs'
import { nightfall } from './fixtures.mjs'

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 5, 15, 12) })
const tomorrow = () => mock.timers.setTime(Date.now() + 24 * 60 * 60 * 1000)

function makeRealm() {
  const projects = ['tidepool', 'lanternfish', 'moth'].map((id) => ({ id, name: id }))
  const tasks = [
    { id: 't1', project: 'tidepool', source: 'local', title: 'Trim wick', status: 'todo', blockedBy: [], checklist: [] },
    { id: 't2', project: 'tidepool', source: 'local', title: 'Patch roof', status: 'todo', blockedBy: [], checklist: [] },
    { id: 't3', project: 'lanternfish', source: 'local', title: 'Sort crates', status: 'todo', blockedBy: [], checklist: [] },
    { id: 't4', project: 'moth', source: 'local', title: 'Ink chart', status: 'todo', blockedBy: [], checklist: [] },
  ]
  const inventory = { projects, tasks }
  const game = G.initial(inventory)
  const catalog = () => G.catalog(inventory, game)
  return { inventory, game, catalog }
}

test('a fresh game starts calm with only World map visible and one suggested city', () => {
  const { game, catalog } = makeRealm()
  assert.equal(game.reveal.all, false)
  assert.deepEqual(game.reveal.shown, [])
  assert.deepEqual(game.reveal.introduced, [])
  assert.equal(anyRevealed(game), false)
  assert.equal(allRevealed(game), false)
  for (const part of REVEAL_PARTS) {
    assert.equal(isRevealed(game, part), false, part + ' should start hidden')
  }
  assert.deepEqual([...visibleTabs(game)], ['world'])
  assert.deepEqual(pendingIntros(game), [])

  // Nothing reveals on turn 1 before the player acts, even if cross-repo links or estates exist.
  const newly = evaluateReveals(game, {
    wonderAffordable: false,
    crossRoutes: 3,
    supplyLines: 2,
    estates: 2,
    plannedProjects: 0,
  })
  assert.deepEqual(newly, [])
  assert.equal(anyRevealed(game), false)

  // Suggested city prefers prologue choice, then planned task, then top suggestion, then first pinned.
  const { tasks, projects } = catalog()
  assert.equal(suggestedCity(game, tasks, projects, [tasks.get('t3')]), 'lanternfish')
  game.plan.push('t4')
  assert.equal(suggestedCity(game, tasks, projects, [tasks.get('t3')]), 'moth')
  game.reveal.starter = 'tidepool'
  assert.equal(suggestedCity(game, tasks, projects, [tasks.get('t3')]), 'tidepool')
  // Empty portfolio returns empty string (slot 0 Settle).
  const empty = G.initial({ projects: [], tasks: [] })
  assert.equal(suggestedCity(empty, new Map(), new Map(), []), '')
})

test('triggers reveal parts progressively as they become useful', () => {
  const { game, catalog } = makeRealm()
  const task = (id) => catalog().tasks.get(id)

  // Completing one unplanned task (25 + 10 = 35 gold < 40) reveals Projects and Sessions,
  // while Wonders, Tasks, Breakthroughs, Explore, Chronicle, Routes, and Knowledge wait.
  assert.ok(G.complete(game, task('t1')))
  const afterFirst = evaluateReveals(game, { wonderAffordable: game.gold >= 40 })
  assert.deepEqual(afterFirst, ['projects', 'sessions'])
  assert.equal(isRevealed(game, 'projects'), true)
  assert.equal(isRevealed(game, 'sessions'), true)
  assert.equal(isRevealed(game, 'wonders'), false)
  assert.equal(isRevealed(game, 'tasks'), false)
  assert.equal(isRevealed(game, 'breakthroughs'), false)
  assert.equal(isRevealed(game, 'explore'), false)
  assert.equal(isRevealed(game, 'chronicle'), false)
  assert.equal(isRevealed(game, 'routes'), false)
  assert.equal(isRevealed(game, 'knowledge'), false)
  assert.deepEqual([...visibleTabs(game)], ['world', 'projects', 'sessions'])

  // Completing a second task reaches 45 gold (Observatory affordable) AND first landfall (2 leagues -> Rainfall Arch).
  assert.ok(G.complete(game, task('t2')))
  const landed = sail(game)
  assert.equal(landed.length, 1)
  const afterSecond = evaluateReveals(game, { wonderAffordable: game.gold >= 40 })
  assert.deepEqual(afterSecond, ['wonders', 'tasks', 'breakthroughs', 'explore'])
  assert.equal(isRevealed(game, 'chronicle'), false)
  assert.equal(isRevealed(game, 'routes'), false)
  assert.equal(isRevealed(game, 'knowledge'), false)

  // Closing the first day / reaching the first morning reveals Chronicle.
  nightfall(game)
  tomorrow()
  const afterMorning = evaluateReveals(game, { wonderAffordable: game.gold >= 40 })
  assert.deepEqual(afterMorning, ['chronicle'])

  // A cross-project route reveals Routes once past the opening.
  assert.deepEqual(evaluateReveals(game, { wonderAffordable: false, crossRoutes: 1 }), ['routes'])

  // Turn 3 reveals Knowledge even without an Obsidian vault.
  game.turn = 3
  assert.deepEqual(evaluateReveals(game, { wonderAffordable: false }), ['knowledge'])
  assert.equal(allRevealed(game), true)
})

test('situational triggers fire for planned first task, vaults, supply lines, and host arrivals', () => {
  // Planning the first task pays 15 gold -> 40 gold -> Wonders reveals right alongside Projects and Sessions.
  const planned = makeRealm()
  const t1 = planned.catalog().tasks.get('t1')
  assert.ok(G.plan(planned.game, t1))
  assert.ok(G.complete(planned.game, t1))
  assert.equal(planned.game.gold, 40)
  assert.deepEqual(evaluateReveals(planned.game, { wonderAffordable: true }), ['projects', 'sessions', 'wonders'])

  // Planning two tasks across projects reveals Projects and Tasks immediately.
  const twoPlanned = makeRealm()
  G.plan(twoPlanned.game, twoPlanned.catalog().tasks.get('t1'))
  G.plan(twoPlanned.game, twoPlanned.catalog().tasks.get('t3'))
  assert.deepEqual(
    evaluateReveals(twoPlanned.game, { wonderAffordable: false, plannedProjects: 2 }),
    ['projects', 'tasks'],
  )

  // Vault estates reveal Knowledge as soon as the player is past the opening task.
  const vault = makeRealm()
  G.complete(vault.game, vault.catalog().tasks.get('t1'))
  assert.ok(evaluateReveals(vault.game, { wonderAffordable: false, estates: 1 }).includes('knowledge'))

  // A personal study reveals Knowledge immediately.
  const study = makeRealm()
  study.game.custom.push({ id: 'personal:notes', name: 'Notes', study: true })
  assert.deepEqual(evaluateReveals(study.game, { wonderAffordable: false }), ['knowledge'])

  // A GitHub/Azure DevOps PR arrival reveals Chronicle as well.
  const host = makeRealm()
  G.record(host.game, 'complete', 'Merged PR', { project: 'tidepool', origin: 'pr', gold: 10 })
  assert.ok(evaluateReveals(host.game, { wonderAffordable: false }).includes('chronicle'))

  // Supply lines between mapped cities reveal Routes once past the opening.
  const supply = makeRealm()
  G.complete(supply.game, supply.catalog().tasks.get('t1'))
  assert.ok(evaluateReveals(supply.game, { wonderAffordable: false, supplyLines: 1 }).includes('routes'))
})

test('council introductions queue one part at a time and render cleanly', () => {
  const { game, catalog } = makeRealm()
  const t1 = catalog().tasks.get('t1')
  G.plan(game, t1)
  G.complete(game, t1)
  evaluateReveals(game, { wonderAffordable: true })

  assert.deepEqual(pendingIntros(game), ['projects', 'sessions', 'wonders'])
  assert.equal(nextIntro(game), 'projects')

  // First card advertises how many remain after it.
  const firstHtml = introCard('projects', 3)
  assert.match(firstHtml, /Tolliver/)
  assert.match(firstHtml, /Now open · Projects/)
  assert.match(firstHtml, /data-act="intro-open" data-id="projects"/)
  assert.match(firstHtml, /Next \(2 more\)/)

  // Acknowledging one advances strictly to the next.
  assert.equal(acknowledgeIntro(game, 'projects'), true)
  assert.equal(acknowledgeIntro(game, 'projects'), false)
  assert.equal(nextIntro(game), 'sessions')
  assert.match(introCard('sessions', 2), /Wren[\s\S]*Next \(1 more\)/)

  assert.equal(acknowledgeIntro(game, 'sessions'), true)
  assert.equal(nextIntro(game), 'wonders')
  assert.match(introCard('wonders', 1), /Ashlar[\s\S]*Got it/)

  assert.equal(acknowledgeIntro(game, 'wonders'), true)
  assert.equal(nextIntro(game), '')
  assert.deepEqual(pendingIntros(game), [])

  // Every part has valid metadata and highlight selector.
  for (const part of REVEAL_PARTS) {
    const meta = introMeta(part)
    assert.ok(meta && meta.who && meta.line && meta.cta && meta.act && meta.highlight, part)
  }
})

test('Settings -> Show everything reveals all parts immediately without queueing intros', () => {
  const { game } = makeRealm()
  revealPart(game, 'sessions')
  assert.deepEqual(pendingIntros(game), ['sessions'])

  assert.equal(revealAll(game), true)
  assert.equal(revealAll(game), false)
  assert.equal(allRevealed(game), true)
  assert.deepEqual(pendingIntros(game), [])
  assert.equal(nextIntro(game), '')
  assert.equal(visibleTabs(game).size, 7)
  for (const part of REVEAL_PARTS) {
    assert.equal(isRevealed(game, part), true)
  }
})

test('direct links and keyboard shortcuts map to and reveal hidden parts', () => {
  const cases = [
    ['#explore', ['explore']],
    ['#sessions', ['sessions']],
    ['#breakthroughs', ['breakthroughs']],
    ['#chronicle', ['chronicle']],
    ['#tasks', ['tasks']],
    ['#projects', ['projects']],
    ['#athenaeum', ['knowledge']],
    ['#foreign', ['projects']],
    ['#build', ['wonders']],
    ['#wonders', ['wonders']],
    ['#routes', ['routes']],
  ]
  for (const [hash, expected] of cases) {
    const dest = linkedDestination(hash)
    assert.ok(dest, hash)
    assert.deepEqual(dest.parts, expected, hash)
  }
  assert.equal(linkedDestination('#unknown'), null)
  assert.equal(linkedDestination(''), null)
  assert.ok(MODAL_HASHES.has('#breakthroughs'))
  assert.ok(MODAL_HASHES.has('#chronicle'))
  assert.ok(!MODAL_HASHES.has('#explore'))

  // Shortcut / action mappings.
  assert.deepEqual(partsForAction('breakthroughs'), ['breakthroughs'])
  assert.deepEqual(partsForAction('build'), ['wonders'])
  assert.deepEqual(partsForAction('morning'), ['sessions'])
  assert.deepEqual(partsForAction('explore'), ['explore'])
  assert.deepEqual(partsForAction('tasks'), ['tasks'])
  assert.deepEqual(partsForAction('pick'), [])
  assert.deepEqual(partsForAction('routes'), ['routes'])
  assert.deepEqual(partsForAction('athenaeum'), ['knowledge'])
  assert.deepEqual(partsForAction('prev'), ['projects'])
  // Sea chartering never accidentally reveals Sessions.
  assert.deepEqual(partsForAction('charter'), [])
  // Opening the starter city stays calm; opening another city reveals Projects; an Estate reveals Knowledge.
  assert.deepEqual(partsForAction('town', 'tidepool', { starter: 'tidepool' }), [])
  assert.deepEqual(partsForAction('town', 'moth', { starter: 'tidepool' }), ['projects'])
  assert.deepEqual(partsForAction('city', 'athenaeum:notes', { starter: 'tidepool', isEstate: true }), ['knowledge'])
})

test('migrate keeps existing pre-84 saves showing everything while preserving fresh progressive saves', () => {
  // Existing save without `reveal` field -> starts with everything shown and zero queued intros.
  const legacy = G.migrate({
    turn: 4,
    gold: 88,
    history: [{ kind: 'complete', project: 'tidepool', task: 'a', gold: 15, turn: 1, time: 1 }],
    pins: [['tidepool']],
  })
  assert.equal(legacy.reveal.all, true)
  assert.equal(allRevealed(legacy), true)
  assert.deepEqual(pendingIntros(legacy), [])

  // Even a turn-1 pre-existing save without `reveal` keeps everything shown.
  const oldTurnOne = G.migrate({ turn: 1, gold: 25, history: [] })
  assert.equal(oldTurnOne.reveal.all, true)

  // Fresh save from initial() round-trips through migrate() staying progressive.
  const { game, inventory } = makeRealm()
  game.reveal.starter = 'tidepool'
  revealPart(game, 'sessions')
  revealPart(game, 'wonders')
  acknowledgeIntro(game, 'sessions')
  const roundTripped = G.migrate(structuredClone(game), inventory)
  assert.equal(roundTripped.reveal.all, false)
  assert.equal(roundTripped.reveal.starter, 'tidepool')
  assert.deepEqual(roundTripped.reveal.shown, ['sessions', 'wonders'])
  assert.deepEqual(roundTripped.reveal.introduced, ['sessions'])
  assert.deepEqual(pendingIntros(roundTripped), ['wonders'])

  // Malformed reveal payloads fail open or strip invalid entries safely.
  assert.equal(tidyReveal('corrupt').all, true)
  assert.equal(tidyReveal(null).all, true)
  assert.equal(tidyReveal([]).all, true)
  const cleaned = tidyReveal({
    all: false,
    shown: ['sessions', 'bogus', 'sessions', 42],
    introduced: ['sessions', 'wonders', 'bogus'],
    starter: '  tidepool ',
  })
  assert.deepEqual(cleaned, {
    all: false,
    shown: ['sessions'],
    introduced: ['sessions'],
    starter: 'tidepool',
  })
})
