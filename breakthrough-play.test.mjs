import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import * as W from './public/wonders.mjs'
import * as P from './public/panels.mjs'
import { horizon } from './public/ages.mjs'
import { catalog, mergeStoryPacks, shuffledChoices } from './public/breakthroughs.mjs'
import {
  DAY_STEP,
  GOAL,
  QUIZ_STEP,
  SPARK_STEP,
  VERDICT_STEP,
  answerQuestion,
  buyUnlock,
  canBuyUnlock,
  canSwapBatch,
  checkCountSparks,
  daysRemainingText,
  extraBuildSlots,
  hasUnlock,
  markUnlockUsed,
  orderedOpenBatches,
  pendingQuestion,
  planLimit,
  progressOf,
  recentDailyIncome,
  selectBreakthrough,
  skipQuestion,
  sparkKindsForTask,
  swapBatch,
  syncBreakthroughs,
  triggerSparks,
  undoUnlock,
  undoablePurchase,
  unlockPrice,
  wonderSiteLimit,
} from './public/breakthrough-rules.mjs'
import { counsel, freshCounsel, tomorrowCounsel } from './public/decrees.mjs'
import { replay } from './replay.mjs'
import { sample } from './replay-sample.mjs'

const inv = () => ({
  projects: [
    { id: 'alpha', name: 'Alpha' },
    { id: 'beta', name: 'Beta' },
    { id: 'gamma', name: 'Gamma' },
  ],
  tasks: [],
})

const completeOn = (game, day, project, title = 'Ship work', extra = {}) => {
  const time = Date.parse(day + 'T14:00:00Z')
  game.history.unshift({
    kind: 'complete',
    title,
    project,
    task: `${project}:${day}:${game.history.length}`,
    gold: 10,
    day,
    turn: game.turn,
    time,
    ...extra,
  })
}

test('older saves without game.breakthroughs migrate cleanly and do not auto-complete past days', () => {
  const oldSave = {
    schema: 1,
    turn: 8,
    gold: 120,
    region: 0,
    plan: [],
    built: [],
    pins: [
      ['alpha', 'beta', null, null, null, null],
      [null, null, null, null, null, null],
      [null, null, null, null, null, null],
    ],
    history: [
      { kind: 'complete', title: 'Old work 1', project: 'alpha', day: '2026-01-01', gold: 10, time: Date.parse('2026-01-01T12:00:00Z'), turn: 1 },
      { kind: 'complete', title: 'Old work 2', project: 'alpha', day: '2026-01-02', gold: 10, time: Date.parse('2026-01-02T12:00:00Z'), turn: 2 },
      { kind: 'complete', title: 'Old work 3', project: 'alpha', day: '2026-01-03', gold: 10, time: Date.parse('2026-01-03T12:00:00Z'), turn: 3 },
      { kind: 'complete', title: 'Old work 4', project: 'alpha', day: '2026-01-04', gold: 10, time: Date.parse('2026-01-04T12:00:00Z'), turn: 4 },
    ],
  }
  const game = G.migrate(oldSave, inv())
  assert.ok(game.breakthroughs)
  assert.equal(game.breakthroughs.active, '')
  const pick = selectBreakthrough(game, 'paper', { day: '2026-03-10' })
  assert.equal(pick.ok, true)
  assert.equal(pick.completed, null)
  assert.equal(progressOf(game, 'paper'), 0)
  assert.equal(daysRemainingText(0), 'About 4 working days')
})

test('one breakthrough advances at a time, switching preserves progress, and project count does not speed it up', () => {
  const game = G.migrate(G.initial(inv()), inv())
  selectBreakthrough(game, 'paper', { day: '2026-03-10' })

  // Day 1: 12 completions across 3 projects still counts as ONE working day (3 units).
  for (let i = 0; i < 4; i++) {
    completeOn(game, '2026-03-10', 'alpha', `Task A${i}`)
    completeOn(game, '2026-03-10', 'beta', `Task B${i}`)
    completeOn(game, '2026-03-10', 'gamma', `Task C${i}`)
  }
  const r1 = syncBreakthroughs(game, { day: '2026-03-10' })
  assert.equal(r1.advanced, DAY_STEP)
  assert.equal(progressOf(game, 'paper'), 3)
  assert.equal(daysRemainingText(progressOf(game, 'paper')), '3 days left')

  // Syncing the same day again is idempotent.
  assert.equal(syncBreakthroughs(game, { day: '2026-03-10' }).advanced, 0)

  // Switch to Printing — Paper keeps its progress.
  selectBreakthrough(game, 'printing', { day: '2026-03-11' })
  completeOn(game, '2026-03-11', 'alpha', 'One task')
  syncBreakthroughs(game, { day: '2026-03-11' })
  assert.equal(progressOf(game, 'paper'), 3)
  assert.equal(progressOf(game, 'printing'), 3)

  // Switch back to Paper and finish across 3 more working days (4 working days total).
  selectBreakthrough(game, 'paper', { day: '2026-03-12' })
  completeOn(game, '2026-03-12', 'alpha', 'Day 2')
  syncBreakthroughs(game, { day: '2026-03-12' })
  assert.equal(progressOf(game, 'paper'), 6)

  // Missed days (Mar 13–15) cost nothing.
  completeOn(game, '2026-03-16', 'alpha', 'Day 3')
  syncBreakthroughs(game, { day: '2026-03-16' })
  assert.equal(progressOf(game, 'paper'), 9)
  assert.equal(daysRemainingText(9), 'About 1 day left')

  completeOn(game, '2026-03-17', 'alpha', 'Day 4')
  const finish = syncBreakthroughs(game, { day: '2026-03-17' })
  assert.equal(finish.completed.length, 1)
  assert.equal(finish.completed[0].id, 'paper')
  assert.equal(hasUnlock(game, 'fresh_decrees'), true)
  assert.equal(game.breakthroughs.active, '')
  assert.equal(game.history[0].kind, 'breakthrough')
})

test('sparks jump a breakthrough a third of the way once without a daily agent', () => {
  const game = G.migrate(G.initial(inv()), inv())
  selectBreakthrough(game, 'paper', { day: '2026-03-10' })

  const kinds = sparkKindsForTask({ title: 'Write README guide', project: 'alpha' })
  assert.ok(kinds.includes('writing'))
  const s1 = triggerSparks(game, kinds, { day: '2026-03-10' })
  assert.equal(s1.sparked.map((b) => b.id).includes('paper'), true)
  assert.equal(progressOf(game, 'paper'), SPARK_STEP)
  assert.equal(daysRemainingText(SPARK_STEP), 'About 3 days left')

  // Firing the same spark again does nothing.
  const s2 = triggerSparks(game, ['writing'], { day: '2026-03-11' })
  assert.equal(s2.sparked.length, 0)
  assert.equal(progressOf(game, 'paper'), SPARK_STEP)

  // Clearing a repair errand gives Blast Furnace a head start even while Paper is active.
  const errandKinds = sparkKindsForTask({ source: 'errand', kind: 'ci', title: 'Repair broken CI' })
  assert.ok(errandKinds.includes('repair_errand'))
  const s3 = triggerSparks(game, errandKinds, { day: '2026-03-11' })
  assert.ok(s3.sparked.some((b) => b.id === 'blast-furnace'))
  assert.equal(progressOf(game, 'blast-furnace'), SPARK_STEP)

  // Closing 3 days lights Mechanical Clock's spark.
  game.history.unshift(
    { kind: 'turn', day: '2026-03-08', closed: 1000 },
    { kind: 'turn', day: '2026-03-09', closed: 2000 },
    { kind: 'turn', day: '2026-03-10', closed: 3000 },
  )
  const s4 = checkCountSparks(game, { day: '2026-03-11' })
  assert.ok(s4.sparked.some((b) => b.id === 'mechanical-clock'))
})

test('held-up verdicts and next-morning questions advance progress, and wrong answers cost nothing', () => {
  const game = G.migrate(G.initial(inv()), inv())
  selectBreakthrough(game, 'paper', { day: '2026-03-10' })
  const verdict = { id: 'gh:o/r#1', project: 'alpha', verdict: 'accept', gold: 5, at: 1, teammate: false }
  game.verdicts = { days: { '2026-03-10': [verdict] } }
  // Time alone proves nothing. A verdict counts once its outcome is saved.
  assert.equal(syncBreakthroughs(game, { day: '2026-03-20' }).advanced, 0)
  verdict.outcome = { result: 'wrong', day: '2026-03-13', gold: 0 }
  assert.equal(syncBreakthroughs(game, { day: '2026-03-20' }).advanced, 0)
  verdict.outcome = { result: 'held', day: '2026-03-13', gold: 30 }
  assert.equal(syncBreakthroughs(game, { day: '2026-03-13' }).advanced, VERDICT_STEP)
  assert.equal(progressOf(game, 'paper'), VERDICT_STEP)
  // Idempotent on repeat check, and after a reload.
  assert.equal(syncBreakthroughs(game, { day: '2026-03-13' }).advanced, 0)
  assert.equal(syncBreakthroughs(G.migrate(structuredClone(game), inv()), { day: '2026-03-14' }).advanced, 0)

  // Complete Paper on Mar 12.
  game.breakthroughs.progress.paper = GOAL - 1
  completeOn(game, '2026-03-12', 'alpha', 'Finish paper')
  syncBreakthroughs(game, { day: '2026-03-12' })
  assert.equal(hasUnlock(game, 'fresh_decrees'), true)

  // Same day: no next-morning question yet.
  assert.equal(pendingQuestion(game, '2026-03-12'), null)
  // Next morning (Mar 13): question offered!
  const q = pendingQuestion(game, '2026-03-13')
  assert.equal(q?.entry.id, 'paper')

  // Shuffled choices preserve the right answer cleanly.
  const shuffled = shuffledChoices(q.entry)
  assert.equal(shuffled.items[shuffled.correctDisplayIndex].index, q.entry.question.answer)

  // Answer right before picking next breakthrough: bonus is banked cleanly!
  const right = answerQuestion(game, 'paper', q.entry.question.answer, { day: '2026-03-13' })
  assert.equal(right.correct, true)
  assert.equal(right.bonus, QUIZ_STEP)
  assert.equal(right.banked, true)

  // Selecting Printing applies the banked bonus immediately.
  selectBreakthrough(game, 'printing', { day: '2026-03-13' })
  assert.equal(progressOf(game, 'printing'), QUIZ_STEP)

  // Test wrong answer costs nothing and reveals right answer.
  game.breakthroughs.completed.printing = { day: '2026-03-14', turn: 5, time: 5000, seen: true, unlock: 'fourth_plan_slot', set: 'golden' }
  const goldBefore = game.gold
  const wrongIdx = (catalog.byId('printing').question.answer + 1) % 4
  const wrong = answerQuestion(game, 'printing', wrongIdx, { day: '2026-03-15' })
  assert.equal(wrong.correct, false)
  assert.equal(wrong.bonus, 0)
  assert.equal(wrong.rightIndex, catalog.byId('printing').question.answer)
  assert.ok(wrong.explanation.length > 10)
  assert.equal(game.gold, goldBefore)

  // Skip question works without penalty.
  game.breakthroughs.completed.distillation = { day: '2026-03-15', turn: 6, time: 6000, seen: true, unlock: 'swap_batch', set: 'golden' }
  assert.equal(skipQuestion(game, 'distillation', '2026-03-16'), true)
  assert.equal(pendingQuestion(game, '2026-03-16'), null)
})

test('unlock prices scale with income, rise within a day, reset next morning, and undo until used', () => {
  const quietGame = G.migrate(G.initial(inv()), inv())
  quietGame.gold = 200
  quietGame.breakthroughs.completed.paper = { day: '2026-03-09', turn: 1, time: 1, seen: true, unlock: 'fresh_decrees', set: 'golden' }
  quietGame.breakthroughs.completed.printing = { day: '2026-03-09', turn: 1, time: 1, seen: true, unlock: 'fourth_plan_slot', set: 'golden' }
  quietGame.breakthroughs.completed['mechanical-clock'] = { day: '2026-03-09', turn: 1, time: 1, seen: true, unlock: 'extra_dispatch_build', set: 'golden' }

  // Quiet player (~35g/day) gets affordable prices.
  quietGame.history = [
    { kind: 'complete', day: '2026-03-08', gold: 35 },
    { kind: 'complete', day: '2026-03-09', gold: 35 },
  ]
  assert.equal(recentDailyIncome(quietGame, '2026-03-10'), 35)
  const quietPrice = unlockPrice(quietGame, 'fresh_decrees', '2026-03-10')
  assert.equal(quietPrice, 10)

  // High-income player (~150g/day) pays proportionally more.
  const richGame = structuredClone(quietGame)
  richGame.gold = 500
  richGame.history = [
    { kind: 'complete', day: '2026-03-08', gold: 150 },
    { kind: 'complete', day: '2026-03-09', gold: 150 },
  ]
  const p1 = unlockPrice(richGame, 'fresh_decrees', '2026-03-10')
  assert.ok(p1 > quietPrice)

  // Buying raises the next purchase price on the same day.
  const r1 = buyUnlock(richGame, 'fresh_decrees', { day: '2026-03-10' })
  assert.ok(r1)
  assert.equal(richGame.gold, 500 - p1)
  const p2 = unlockPrice(richGame, 'fresh_decrees', '2026-03-10')
  assert.ok(p2 > p1)

  // Undo refunds gold and restores price while unused.
  assert.ok(undoablePurchase(richGame, 'fresh_decrees', '2026-03-10'))
  const undone = undoUnlock(richGame, 'fresh_decrees', { day: '2026-03-10' })
  assert.equal(undone.gold, p1)
  assert.equal(richGame.gold, 500)
  assert.equal(unlockPrice(richGame, 'fresh_decrees', '2026-03-10'), p1)

  // Once marked used, undo is refused.
  buyUnlock(richGame, 'fresh_decrees', { day: '2026-03-10' })
  assert.equal(markUnlockUsed(richGame, 'fresh_decrees', '2026-03-10'), true)
  assert.equal(undoUnlock(richGame, 'fresh_decrees', { day: '2026-03-10' }), null)

  // Next morning resets prices.
  assert.equal(unlockPrice(richGame, 'fresh_decrees', '2026-03-11'), p1)
})

test('recentDailyIncome and unlockPrice include local teammate verdicts without double-counting personal ones', () => {
  const game = G.migrate(G.initial(inv()), inv())
  game.gold = 300
  game.breakthroughs.completed.printing = {
    day: '2026-03-07',
    turn: 1,
    time: 1,
    seen: true,
    unlock: 'fourth_plan_slot',
    set: 'golden',
  }

  // Day 1: 200-gold workday in history.
  // Day 2: 15-gold teammate-only day in game.verdicts.days (zero history entries).
  game.history = [{ kind: 'complete', day: '2026-03-08', gold: 200, time: +new Date(2026, 2, 8, 12) }]
  game.verdicts = {
    days: {
      '2026-03-09': [
        { id: 'teammate:github:team/alpha#1', project: 'alpha', verdict: 'accept', gold: 5, at: 100, teammate: true },
        { id: 'teammate:github:team/alpha#2', project: 'alpha', verdict: 'problem', gold: 5, at: 200, teammate: true },
        { id: 'teammate:github:team/alpha#3', project: 'alpha', verdict: 'accept', gold: 5, at: 300, teammate: true },
      ],
      // Current day's teammate verdict must NOT affect today's own unlock price.
      '2026-03-10': [
        { id: 'teammate:github:team/alpha#4', project: 'alpha', verdict: 'accept', gold: 5, at: 400, teammate: true },
      ],
    },
  }

  // Median of [15, 200] = 107.5 -> fourth_plan_slot (0.22 * 107.5 = 23.65) rounds to 25 (not 45).
  assert.equal(recentDailyIncome(game, '2026-03-10'), 107.5)
  assert.equal(unlockPrice(game, 'fourth_plan_slot', '2026-03-10'), 25)
  assert.equal(game.history.length, 1, 'teammate verdicts never enter Chronicle history')

  // Mixed day (2026-03-07): 30g task + 5g personal verdict (in BOTH history and verdicts.days)
  // + 5g teammate verdict (verdicts.days only) = 40g total, NOT 45g.
  game.history.push(
    { kind: 'complete', day: '2026-03-07', gold: 30, time: +new Date(2026, 2, 7, 11) },
    {
      kind: 'verdict',
      day: '2026-03-07',
      batch: 'github:player/alpha#9',
      gold: 5,
      time: +new Date(2026, 2, 7, 12),
    },
  )
  game.verdicts.days['2026-03-07'] = [
    { id: 'github:player/alpha#9', project: 'alpha', verdict: 'accept', gold: 5, at: 50, teammate: false },
    { id: 'teammate:github:team/alpha#5', project: 'alpha', verdict: 'accept', gold: 5, at: 60, teammate: true },
  ]

  // Sorted 3-day incomes: [15, 40, 200] -> exact median is 40 (would be 45 if personal verdict double-counted).
  assert.equal(recentDailyIncome(game, '2026-03-10'), 40)
})

test('all six starter unlocks work cleanly and stay absent before unlocking', () => {
  const game = G.migrate(G.initial(inv()), inv())
  game.gold = 500

  // Locked before completion.
  assert.equal(canBuyUnlock(game, 'fresh_decrees', { day: '2026-03-10' }).ok, false)
  assert.equal(planLimit(game, '2026-03-10'), 3)
  assert.equal(extraBuildSlots(game, '2026-03-10'), 0)
  assert.equal(wonderSiteLimit(game), 1)

  // 1. Paper: fresh decrees draw 3 different decrees.
  const initialOffers = counsel(game, { misted: 2, errands: 3, roads: 2 })
  const freshOffers = freshCounsel(game, { misted: 2, errands: 3, roads: 2 }, initialOffers.map((d) => d.id))
  assert.equal(freshOffers.length, 3)
  assert.ok(freshOffers.every((d) => !initialOffers.some((o) => o.id === d.id)))

  // 2. Printing: fourth plan slot opens a 4th slot and survives migrate().
  game.breakthroughs.completed.printing = { day: '2026-03-09', turn: 1, time: 1, seen: true, unlock: 'fourth_plan_slot', set: 'golden' }
  const day = G.slotFor(game).day
  buyUnlock(game, 'fourth_plan_slot', { day })
  assert.equal(planLimit(game, day), 4)
  for (let n = 1; n <= 4; n++) {
    assert.equal(G.plan(game, { id: `t${n}`, project: 'alpha', title: `Task ${n}`, status: 'todo' }), true)
  }
  assert.equal(game.plan.length, 4)
  assert.equal(G.migrate(game, inv()).plan.length, 4)
  // Using slot 4 marks the unlock used so it can no longer be undone.
  assert.equal(undoablePurchase(game, 'fourth_plan_slot', day), null)

  // 3. Mechanical Clock: extra dispatch build slot.
  game.breakthroughs.completed['mechanical-clock'] = { day: '2026-03-09', turn: 1, time: 1, seen: true, unlock: 'extra_dispatch_build', set: 'golden' }
  buyUnlock(game, 'extra_dispatch_build', { day })
  assert.equal(extraBuildSlots(game, day), 1)

  // 4. Distillation: swap batch works, but cannot avoid the riskiest batch two days in a row.
  game.breakthroughs.completed.distillation = { day: '2026-03-09', turn: 1, time: 1, seen: true, unlock: 'swap_batch', set: 'golden' }
  const batches = [
    { id: 'b-risky', project: 'alpha', day: '2026-03-10', lastAt: 200, status: 'open', prs: [{ number: 1 }, { number: 2 }, { number: 3 }] },
    { id: 'b-small', project: 'beta', day: '2026-03-10', lastAt: 100, status: 'open', prs: [{ number: 4 }] },
  ]
  const sw1 = swapBatch(game, 'b-risky', batches, { day: '2026-03-10' })
  assert.equal(sw1.ok, true)
  assert.equal(sw1.isRiskiest, true)
  assert.equal(orderedOpenBatches(game, batches, '2026-03-10')[0].id, 'b-small')

  // Next day: swapping the riskiest batch again is blocked!
  const nextBatches = [
    { id: 'b-risky-2', project: 'alpha', day: '2026-03-11', lastAt: 400, status: 'open', prs: [{ number: 5 }, { number: 6 }] },
    { id: 'b-small-2', project: 'beta', day: '2026-03-11', lastAt: 300, status: 'open', prs: [{ number: 7 }] },
  ]
  const blocked = canSwapBatch(game, 'b-risky-2', nextBatches, { day: '2026-03-11' })
  assert.equal(blocked.ok, false)
  assert.match(blocked.reason, /two days in a row/)
  // Swapping a non-riskiest batch on day 2 is still allowed.
  assert.equal(canSwapBatch(game, 'b-small-2', nextBatches, { day: '2026-03-11' }).ok, true)

  // 5. Glass Lenses: tomorrow's decree preview steps down today's active decree.
  game.decree = { id: 'tour', turn: game.turn, earned: 0, at: Date.now() }
  const tomorrow = tomorrowCounsel(game, { misted: 1, errands: 1 })
  assert.equal(tomorrow.length, 3)
  assert.notEqual(tomorrow[0].id, 'tour')

  // 6. Blast Furnace: raise two wonders in one region simultaneously.
  assert.equal(G.build(game, 0), true)
  assert.equal(G.build(game, 1), false)
  game.breakthroughs.completed['blast-furnace'] = { day: '2026-03-09', turn: 1, time: 1, seen: true, unlock: 'two_wonders_region', set: 'golden' }
  assert.equal(wonderSiteLimit(game), 2)
  assert.equal(G.build(game, 1), true)
  assert.equal(G.sitesIn(game, 0).length, 2)
  assert.equal(G.standing(game, 0).size, 2)
  assert.equal(G.build(game, 2), false)
})

test('finishing 4 of a set counts as a deed toward the next age, and removed packs keep earned progress', () => {
  const game = G.migrate(G.initial(inv()), inv())
  for (const id of ['paper', 'printing', 'mechanical-clock']) {
    game.breakthroughs.completed[id] = { day: '2026-03-10', turn: 1, time: 1, seen: true, unlock: catalog.byId(id).unlock.id, set: 'golden' }
  }
  assert.equal(horizon(game).deeds.find((d) => d.id === 'breakthroughs').met, false)

  // Complete a 4th in the same set via a private pack or starter.
  game.breakthroughs.completed.distillation = { day: '2026-03-11', turn: 2, time: 2, seen: true, unlock: 'swap_batch', set: 'golden' }
  assert.equal(horizon(game).deeds.find((d) => d.id === 'breakthroughs').met, true)

  // Private story pack merging, progress survival on removal.
  const merged = mergeStoryPacks([
    {
      id: 'guild-notes',
      title: 'Guild Notes',
      breakthroughs: [
        {
          id: 'indigo',
          title: 'Indigo Vats',
          era: 'Ancient',
          place: 'Harbor',
          hook: 'Cloth turns blue in air.',
          nugget: 'Oxidation locks indigo.',
          story: 'Indigo dyers mastered alkaline reduction.',
          unlock: { id: 'two_wonders_region', title: 'Two wonders', summary: 'Raise two wonders.' },
          spark: { kind: 'writing', text: 'Finish a writing task' },
          art: 'art/indigo.webp',
          question: { prompt: 'Why blue?', choices: ['Air', 'Salt'], answer: 0, explanation: 'Oxygen oxidizes it.' },
          sources: [
            { title: 'A', publisher: 'B', url: 'https://example.org/a', free: true },
            { title: 'C', publisher: 'D', url: 'https://example.org/c', free: true },
          ],
        },
      ],
    },
  ])
  const packId = 'pack:guild-notes:indigo'
  assert.ok(merged.byId(packId))
  selectBreakthrough(game, packId, { cat: merged, day: '2026-03-12' })
  game.breakthroughs.progress[packId] = GOAL - 1
  completeOn(game, '2026-03-12', 'alpha', 'Pack win')
  syncBreakthroughs(game, { cat: merged, day: '2026-03-12' })
  assert.equal(hasUnlock(game, 'two_wonders_region', merged), true)

  // After removing the pack, its story is gone from catalog, but unlock & progress survive!
  assert.equal(catalog.byId(packId), null)
  assert.equal(hasUnlock(game, 'two_wonders_region', catalog), true)
  // Next-morning question skips the removed pack entry cleanly.
  assert.notEqual(pendingQuestion(game, '2026-03-13', catalog)?.entry.id, packId)
  // When only the removed pack entry had an unanswered question, none is returned.
  for (const id of ['paper', 'printing', 'mechanical-clock', 'distillation']) {
    game.breakthroughs.quizzes[id] = { day: '2026-03-12', choice: 0, correct: true, skipped: false, bonus: 1 }
  }
  assert.equal(pendingQuestion(game, '2026-03-13', catalog), null)
})

test('replay shows >= 2 breakthroughs per month and sensible unlock spending share', () => {
  const result = replay(sample())
  assert.ok(result.breakthroughs.perMonthSteady >= 2, `Expected >= 2/mo, got ${result.breakthroughs.perMonthSteady}`)
  assert.ok(
    result.breakthroughs.unlockShare >= 0.2 && result.breakthroughs.unlockShare <= 0.5,
    `Expected unlock spend share near one-third, got ${result.breakthroughs.unlockShare}`,
  )
})

test('migrate preserves yesterday’s fourth plan slot through overnight turn settlement', () => {
  const data = inv()
  const game = G.migrate(G.initial(data), data)
  game.gold = 200
  game.day = '2026-03-10'
  game.breakthroughs.completed.printing = {
    day: '2026-03-09',
    turn: 1,
    time: 1,
    seen: true,
    unlock: 'fourth_plan_slot',
    set: 'golden',
  }
  buyUnlock(game, 'fourth_plan_slot', { day: '2026-03-10' })
  game.plan = ['t1', 't2', 't3', 't4']
  // Player completed tasks 1, 2, and 4 on yesterday's open turn.
  for (const id of ['t1', 't2', 't4']) {
    game.history.unshift({
      kind: 'complete',
      task: id,
      title: id,
      project: 'alpha',
      turn: game.turn,
      day: '2026-03-10',
      time: Date.parse('2026-03-10T15:00:00Z'),
      gold: 10,
    })
  }
  // Reload the next morning: migrate runs before roll() settles yesterday.
  const reloaded = G.migrate(structuredClone(game), data)
  assert.deepEqual(reloaded.plan, ['t1', 't2', 't3', 't4'])
  // roll() settles yesterday's turn preserving all 4 tasks so tasks 1, 2, 4 earn full-plan bonus!
  const rec = G.roll(reloaded)
  assert.ok(rec)
  assert.deepEqual(rec.plan, ['t1', 't2', 't3', 't4'])
  assert.equal(G.due(reloaded, { turn: rec.turn, day: rec.day, rec }).full, true)
  assert.deepEqual(reloaded.plan, ['t3'])
})

test('wonders.prospect and panels.buildPanel expose two concurrent sites once Blast Furnace is earned', () => {
  const data = inv()
  const game = G.migrate(G.initial(data), data)
  game.gold = 500
  assert.equal(G.build(game, 0), true)
  assert.equal(W.prospect(game, 0).state, 'rising')
  assert.equal(W.prospect(game, 1).state, 'waiting')

  // Unlock Blast Furnace: wonder 1 becomes ready while wonder 0 is still rising.
  game.breakthroughs.completed['blast-furnace'] = {
    day: '2026-03-10',
    turn: 1,
    time: 1,
    seen: true,
    unlock: 'two_wonders_region',
    set: 'golden',
  }
  assert.equal(W.prospect(game, 1).state, 'ready')
  assert.equal(G.build(game, 1), true)
  assert.equal(W.prospect(game, 0).state, 'rising')
  assert.equal(W.prospect(game, 1).state, 'rising')
  assert.equal(W.prospect(game, 2).state, 'waiting')
  const [, html] = P.buildPanel({ game })
  assert.match(html, /2 rising/)
  assert.match(W.craft(game, 0), /2 rising/)
})

test('removing an unfinished private pack never consumes working-day or verdict credits', () => {
  const data = inv()
  const game = G.migrate(G.initial(data), data)
  const merged = mergeStoryPacks([
    {
      id: 'guild-notes',
      title: 'Guild Notes',
      breakthroughs: [
        {
          id: 'tidal',
          title: 'Tidal Mills',
          era: 'Medieval',
          place: 'Estuary',
          hook: 'Tides turn stone wheels.',
          nugget: 'Sluices trap high tide.',
          story: 'Millers ground grain on every ebb.',
          unlock: { id: 'preview_tomorrow_decrees', title: 'Preview', summary: 'Preview tomorrow.' },
          spark: { kind: 'close_days', text: 'Close three days' },
          art: 'art/tidal.webp',
          question: { prompt: 'Power?', choices: ['Tide', 'Wind'], answer: 0, explanation: 'Ebb tide.' },
          sources: [
            { title: 'A', publisher: 'B', url: 'https://example.org/a', free: true },
            { title: 'C', publisher: 'D', url: 'https://example.org/c', free: true },
          ],
        },
      ],
    },
  ])
  const packId = 'pack:guild-notes:tidal'
  selectBreakthrough(game, packId, { cat: merged, day: '2026-03-10' })

  // Pack is temporarily removed while player works on 2026-03-10 and a verdict holds up.
  completeOn(game, '2026-03-10', 'alpha', 'Work while pack removed')
  game.batches = [
    {
      id: 'b-held',
      project: 'alpha',
      host: 'github',
      repo: 'org/alpha',
      day: '2026-03-10',
      firstAt: 1,
      lastAt: 2,
      status: 'judged',
      verdict: 'accept',
      prs: [{ number: 1, title: 'Fix', url: 'https://github.com/org/alpha/pull/1', at: '2026-03-10T10:00:00Z' }],
    },
  ]
  const outcome = { result: 'held', day: '2026-03-12', gold: 30 }
  game.verdicts = { days: { '2026-03-10': [{ id: 'b-held', project: 'alpha', verdict: 'accept', gold: 5, at: 1, teammate: false, outcome }] } }
  const resMissing = syncBreakthroughs(game, { cat: catalog, day: '2026-03-12' })
  assert.equal(resMissing.advanced, 0)
  assert.deepEqual(game.breakthroughs.creditedDays, [])
  assert.equal(outcome.credited, undefined)

  // Answering a built-in quiz while the active private pack is missing banks the bonus instead of losing it.
  game.breakthroughs.completed.paper = { day: '2026-03-09', turn: 1, time: 1, seen: true, unlock: 'fresh_decrees', set: 'golden' }
  const paper = catalog.byId('paper')
  const qRes = answerQuestion(game, 'paper', paper.question.answer, { cat: catalog, day: '2026-03-12' })
  assert.equal(qRes.correct, true)
  assert.equal(qRes.banked, true)
  assert.equal(game.breakthroughs.banked, 1)

  // When the pack returns (or player switches), banked quiz credit + day/verdict credits all apply!
  const resRestored = syncBreakthroughs(game, { cat: merged, day: '2026-03-12' })
  assert.equal(resRestored.advanced, 4) // 3 (day) + 1 (verdict)
  assert.equal(progressOf(game, packId), 4)
  selectBreakthrough(game, 'printing', { cat: catalog, day: '2026-03-12' })
  assert.equal(progressOf(game, 'printing'), 1)
  assert.equal(game.breakthroughs.banked, 0)
})

test('verdicts credited before outcomes were saved keep their credit and never count twice', () => {
  const game = G.migrate(G.initial(inv()), inv())
  selectBreakthrough(game, 'paper', { day: '2026-03-10' })
  game.breakthroughs.creditedVerdicts = ['a', 'b']
  game.breakthroughs.progress.paper = 2 * VERDICT_STEP
  const verdict = (id, result, more = {}) => ({ id, project: 'alpha', verdict: 'accept', gold: 5, at: 1, teammate: false, outcome: { result, day: '2026-03-13', gold: 0 }, ...more })
  // One of the two held up and the other didn't. A teammate's change is new.
  game.verdicts = { days: { '2026-03-10': [verdict('a', 'held'), verdict('b', 'wrong'), verdict('teammate:c', 'held', { teammate: true })] } }
  assert.equal(syncBreakthroughs(game, { day: '2026-03-13' }).advanced, VERDICT_STEP)
  assert.equal(progressOf(game, 'paper'), 3 * VERDICT_STEP)
  assert.deepEqual(game.breakthroughs.creditedVerdicts, ['a', 'b'], 'a teammate’s change stays in the ledger')
})

test('three verdicts that held up light a Spark, whoever wrote the change', () => {
  const game = G.migrate(G.initial(inv()), inv())
  const verdict = (id, result, teammate = false) => ({ id, project: 'alpha', verdict: 'accept', gold: 5, at: 1, teammate, outcome: { result, day: '2026-03-13', gold: 0 } })
  const list = [verdict('a', 'held'), verdict('b', 'held', true), verdict('c', 'unproven')]
  game.verdicts = { days: { '2026-03-10': list } }
  // No starter asks for this Spark yet, so lend it to one.
  const breakthroughs = catalog.breakthroughs.map((b) => (b.id === 'paper' ? { ...b, spark: { kind: 'verdicts_held', text: 'Have three verdicts hold up' } } : b))
  const cat = { ...catalog, breakthroughs, byId: (id) => breakthroughs.find((b) => b.id === id) }
  assert.ok(!checkCountSparks(game, { cat, day: '2026-03-13' }).sparked.length)
  list[2].outcome.result = 'held'
  assert.deepEqual(checkCountSparks(game, { cat, day: '2026-03-13' }).sparked.map((b) => b.id), ['paper'])
})

test('a held-up share counts as income on the day that paid it', () => {
  const verdict = { id: 'a', project: 'alpha', verdict: 'accept', gold: 0, at: 1, teammate: false, outcome: { result: 'held', day: '2026-03-13', gold: 100 } }
  const game = { history: [{ kind: 'complete', day: '2026-03-12', gold: 40 }], verdicts: { days: { '2026-03-10': [verdict] } } }
  assert.equal(recentDailyIncome(game, '2026-03-14'), 70, 'the middle of 40 and 100')
  assert.equal(recentDailyIncome(game, '2026-03-13'), 40, 'today isn’t over yet')
})
