import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, proposal, replay, typicalDay } from './replay.mjs'
import { sample } from './replay-sample.mjs'
import { decrees } from './public/decrees.mjs'
import { rules } from './public/rules.mjs'

// Most of these tests are about everything but verdicts.
const bare = () => sample({ verdicts: false })
const on = (result, day) => result.days.find((d) => d.day === day)
const cli = (...args) => spawnSync(process.execPath, ['replay.mjs', ...args], { cwd: import.meta.dirname, encoding: 'utf8' })

test('a replay pays each day as one turn under the game’s own rules', () => {
  const save = bare()
  const before = structuredClone(save)
  const result = replay(save)
  assert.deepEqual(save, before, 'the save is only read')
  assert.equal(result.days.length, 10, 'days without play are left out')

  // Four tasks in one city taper from 10 to 5, and two more start elsewhere.
  const monday = on(result, '2026-03-02')
  assert.deepEqual([monday.done, monday.cities], [6, 2])
  // Tribute is the base and a level: 2 + 2 for four finished tasks, 2 + 1 for two.
  assert.deepEqual(monday.paid, { tasks: 55, errands: 0, wonders: 0, plan: 30, tribute: 7, milestones: 0, verdicts: 0, held: 0 })
  // Decree totals are net of catches (Wager 60 - 20 stake; Tour 30 - 27 repeat cut; Focus 20 - 3 other tribute).
  assert.deepEqual(monday.decrees, { lamps: -3, harbor: -15, roads: 0, tour: 3, focus: 17, wager: 40, bulwark: 0, gates: 0, court: 0 })
  assert.deepEqual(monday.best, ['wager'])

  // A siege pays two defenses, and five cities in a day cap Tour at four (+60, no repeats).
  assert.equal(on(result, '2026-03-05').decrees.bulwark, 50)
  assert.equal(on(result, '2026-03-04').decrees.tour, 60)
  assert.deepEqual(on(result, '2026-03-04').best, ['tour'])
  // One Great Work gross stops at 40 however long the day; net also deducts lost tribute.
  assert.equal(on(result, '2026-03-13').decreeDetail.focus.earned, 40)
  assert.equal(on(result, '2026-03-13').decrees.focus, -3)
  // The Observatory rose on Friday, so Monday is the first day it pays.
  assert.equal(on(result, '2026-03-06').paid.wonders, 0)
  assert.equal(on(result, '2026-03-09').paid.wonders, 5)
  // Open the Roads beats Wager outright once Wager deducts its 20-gold stake.
  assert.deepEqual(on(result, '2026-03-09').best, ['roads'])
  // What happened is kept apart from what a replay would pay.
  assert.deepEqual(on(result, '2026-03-13').was, { tasks: 94, errands: 0, milestones: 0, voyages: 40, turns: 60, other: 0, spent: 0 })
  assert.equal(on(result, '2026-03-06').was.spent, 120)
})

test('proposed numbers change only the replay', () => {
  const usual = { ...rules }
  const now = replay(bare())
  const then = replay(bare(), { proposed: { wager: 20, taskFirst: 12 } })
  assert.deepEqual(rules, usual, 'the game’s rules are put back')
  assert.equal(on(then, '2026-03-02').decrees.wager, 0)
  assert.equal(on(then, '2026-03-02').paid.tasks, on(now, '2026-03-02').paid.tasks + 10)
  assert.deepEqual(on(then, '2026-03-02').best, ['focus'])
  assert.ok(then.best.wager < now.best.wager)

  assert.deepEqual(proposal({ tour: '10', radiant: 2 }), { tour: 10, radiant: 2 })
  for (const bad of [{ grandTour: 5 }, { toString: 1 }, { tour: -1 }, { tour: 'lots' }, { tour: '' }, { tour: null }])
    assert.throws(() => replay(bare(), { proposed: bad }), /no rule called|needs a number/)
  assert.deepEqual(rules, usual)
})

test('a milestone recorded under Open the Gates isn’t paid its bonus twice', () => {
  const usual = replay(bare())
  const save = bare()
  const noon = +new Date(2026, 2, 10, 12)
  save.history.find((e) => e.kind === 'renown').gold += rules.gates
  save.history.unshift({ kind: 'dispatch', title: 'dispatch', time: noon, turn: 1, gold: 10 + rules.gates, project: 'moth' })
  const tuesday = on(replay(save), '2026-03-10')
  assert.equal(tuesday.was.milestones, 40, 'the record is shown as it was')
  assert.equal(tuesday.paid.milestones, on(usual, '2026-03-10').paid.milestones + 10)
  assert.equal(tuesday.decreeDetail.gates.earned, 20)
  assert.equal(tuesday.decrees.gates, 15, 'net of the 5-gold Observatory catch')
})

test('One Great Work never pays past its limit', () => {
  const most = (proposed) => Math.max(...replay(bare(), { proposed }).days.map((d) => d.decreeDetail.focus.earned))
  assert.equal(most({ focus: 15 }), 40)
  assert.equal(most({ focus: 15, focusMost: 50 }), 50)
  assert.equal(most({ focusMost: 0 }), 0)
})

test('leaving plans out silences the Wager and the planned bonus', () => {
  const result = replay(bare(), { planned: false })
  assert.equal(result.best.wager, 0)
  assert.equal(result.paid.plan, 0)
})

test('an empty save says so, and the caveat is always printed', () => {
  assert.match(describe({ history: [] }), /nothing to replay/)
  assert.match(describe(bare()), /can’t predict that/)
})

test('the command reads a server save, writes nothing and names no projects', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-replay-'))
  try {
    const save = join(dir, 'save.json'), proposed = join(dir, 'rules.json')
    writeFileSync(save, JSON.stringify({ version: 4, game: bare() }))
    writeFileSync(proposed, JSON.stringify({ tour: 5, wager: 30 }))
    const before = readFileSync(save)
    const run = cli(save, '--rules', proposed, '--set', 'tour=10')
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(readFileSync(save), before)
    // A number on the command line outranks the file.
    assert.match(run.stdout, /tour 15 → 10, wager 60 → 30/)
    for (const name of ['tidepool', 'saltmarsh', 'foxglove', dir]) assert.ok(!run.stdout.includes(name), name)

    writeFileSync(proposed, '[1]')
    for (const [args, says] of [
      [[join(dir, 'missing.json')], /Can’t read/],
      [[proposed], /isn’t a Meridian save/],
      [[save, '--rules', proposed], /needs an object/],
      [[save, '--set', 'tour'], /should look like/],
      [[save, '--set', 'fox=3'], /Choose from: taskFirst/],
      [[save, '--plan', 'maybe'], /full/],
    ]) {
      const failed = cli(...args)
      assert.equal(failed.status, 1)
      assert.match(failed.stderr, says)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('each decree’s rule and catch name the numbers they use', () => {
  for (const id of ['harbor', 'roads', 'tour', 'focus', 'wager', 'bulwark', 'gates'])
    assert.match(decrees[id].rule, new RegExp(`\\b${rules[id]}\\b`), id)
  assert.match(decrees.focus.rule, new RegExp(`up to ${rules.focusMost}\\b`))
  assert.match(decrees.tour.rule, /up to four cities/)
  assert.match(decrees.court.rule, /third verdict pays double/i)
  for (const [id, d] of Object.entries(decrees)) assert.ok(d.catch && d.catch.length > 5, id)
  assert.match(decrees.harbor.catch, new RegExp(`\\b${rules.planned}-gold\\b`))
  assert.match(decrees.tour.catch, new RegExp(`\\b${rules.taskRest}-gold\\b`))
  assert.match(decrees.wager.catch, new RegExp(`\\b${rules.wagerStake} gold\\b`))
})

test('no decree pays best on more than 40% of days in the sample and diverse multi-day portfolios', () => {
  const checkShare = (label, save, opts = {}) => {
    const res = replay(save, opts)
    const played = res.days.filter((d) => d.best.length > 0).length
    assert.ok(played >= 10, `${label}: expected at least 10 active days`)
    for (const [id, wins] of Object.entries(res.best)) {
      const share = wins / played
      assert.ok(share <= 0.4, `${label}: ${id} won ${wins}/${played} (${Math.round(share * 100)}%) > 40%`)
    }
    return res
  }

  // 1. Built-in two-week sample portfolio.
  const sampleRes = checkShare('sample', bare())
  assert.equal(sampleRes.best.tour, 4)
  assert.equal(sampleRes.best.wager, 3)

  // 2. Deterministic 15-day multi-archetype portfolio with Observatory & Guildhall built.
  const at = (day, hour, minute = 0) => +new Date(2026, 4, 4 + day, hour, minute)
  const buildPortfolio = (spec) => {
    const history = []
    let n = 0
    const add = (day, hour, kind, fields = {}, minute = 0) =>
      history.push({ kind, title: kind, time: at(day, hour, minute), turn: 1, gold: 0, ...fields })
    const task = (day, hour, project, count = 1, fields = {}) => {
      for (let k = 0; k < count; k++)
        add(day, hour, 'complete', { project, task: `gh:player/${project}#${++n}`, origin: 'pr', gold: 10, ...fields }, k)
    }
    const errand = (day, hour, project, kind, gold, fields = {}) =>
      add(day, hour, 'complete', { project, task: `errand:${project}/${kind}@${at(day, 0)}`, origin: 'errand', errand: kind, gold, ...fields })
    spec({ add, task, errand })
    return {
      schema: 1,
      turn: 2,
      gold: 300,
      pins: [
        ['tidepool', 'moth', 'foxglove', 'saltmarsh', 'acorn', 'lanternfish'],
        ['kite', 'pebble', null, null, null, null],
        [null, null, null, null, null, null],
      ],
      plan: [],
      built: [],
      raised: {},
      history: history.reverse(),
    }
  }

  const diverse = buildPortfolio(({ add, task, errand }) => {
    // Day 0: full-plan mixed day (Wager)
    task(0, 9, 'tidepool', 4)
    task(0, 14, 'moth', 2)
    // Day 1: 4-city tour (Tour)
    task(1, 9, 'tidepool', 1)
    task(1, 10, 'moth', 1)
    task(1, 11, 'foxglove', 1)
    task(1, 12, 'saltmarsh', 1)
    // Day 2: siege defense (Hold the Walls)
    errand(2, 9, 'saltmarsh', 'ci', 35, { defense: true })
    errand(2, 10, 'saltmarsh', 'cve', 60, { defense: true })
    // Day 3: heavy harbor cleanup (4 errands in 2 cities -> Clear the Harbors +45 > Wager +40, Tour +30)
    errand(3, 9, 'moth', 'loose', 20)
    errand(3, 10, 'moth', 'unsent', 15)
    errand(3, 11, 'acorn', 'idle', 25)
    errand(3, 12, 'acorn', 'detritus', 20)
    // Day 4: mist lifting (Night of Lanterns)
    errand(4, 9, 'kite', 'quiet', 35)
    errand(4, 10, 'pebble', 'quiet', 45)
    task(4, 14, 'tidepool', 1)
    // Build Observatory + Guildhall at end of week 1
    add(4, 15, 'build', { wonder: 0, rank: 1 })
    add(4, 16, 'build', { wonder: 1, rank: 1 })
    // Day 5: unblocking roads (Open the Roads)
    task(5, 9, 'foxglove', 2, { opened: 1 })
    task(5, 11, 'moth', 1, { opened: 2 })
    // Day 6: diplomacy day (Open the Gates: 2 milestones + 1 review duty = +30 - 5 Obs = +25 > Tour +15)
    add(6, 9, 'renown', { project: 'tidepool', gold: 10, milestone: 'release:tidepool:v2', diplomacy: true })
    add(6, 10, 'dispatch', { project: 'tidepool', gold: 10, diplomacy: true })
    errand(6, 11, 'moth', 'review_duty', 15)
    // Day 7: another full-plan deep day (Wager)
    task(7, 9, 'tidepool', 6)
    // Day 8: 4-city sweep (Tour)
    task(8, 9, 'acorn', 1)
    task(8, 10, 'lanternfish', 1)
    task(8, 11, 'kite', 1)
    task(8, 12, 'pebble', 1)
    // Day 9: harbor cleanup (Clear the Harbors)
    errand(9, 9, 'foxglove', 'loose', 18)
    errand(9, 10, 'foxglove', 'stashes', 15)
    errand(9, 11, 'saltmarsh', 'idle', 25)
    errand(9, 12, 'saltmarsh', 'unsent', 15)
    // Day 10: defense + unblock (Walls)
    errand(10, 9, 'acorn', 'secret', 75, { defense: true })
    errand(10, 10, 'acorn', 'ci', 30, { defense: true })
    // Day 11: unblocking sprint (Roads)
    task(11, 9, 'tidepool', 2, { opened: 2 })
    task(11, 10, 'acorn', 1, { opened: 1 })
    // Day 12: mist return (Lanterns)
    errand(12, 9, 'lanternfish', 'quiet', 50)
    errand(12, 10, 'kite', 'quiet', 40)
    // Day 13: diplomacy + review duties (Gates)
    errand(13, 9, 'moth', 'review_duty', 15)
    errand(13, 10, 'moth', 'envoy_reply', 15)
    add(13, 11, 'dispatch', { project: 'moth', gold: 10, diplomacy: true })
    // Day 14: busy 2-city sprint (Wager)
    task(14, 9, 'foxglove', 4)
    task(14, 13, 'saltmarsh', 3)
  })
  const divRes = checkShare('diverse-15d', diverse)
  for (const id of ['lamps', 'harbor', 'roads', 'tour', 'wager', 'bulwark', 'gates']) {
    assert.ok(divRes.best[id] >= 1, `expected ${id} to win at least once in diverse portfolio`)
  }
  // And without plans, One Great Work wins deep single-city days too.
  const noPlan = replay(diverse, { planned: false })
  assert.ok(noPlan.best.focus >= 1, 'One Great Work wins deep single-city days without a full plan')
})

test('replay includes capped base verdict pay in income separately from Hear the Court', () => {
  const base = replay(bare())
  const save = bare()
  const mondayNoon = +new Date(2026, 2, 2, 13)
  // Four verdicts on Monday: base pay caps at 3 * verdict; Court adds 1 * verdict on top.
  for (let n = 0; n < 4; n++) {
    save.history.unshift({
      kind: 'verdict',
      title: `Verdict #${n + 1}`,
      project: 'tidepool',
      verdict: n === 1 ? 'problem' : 'accept',
      gold: n < 3 ? rules.verdict : 0,
      time: mondayNoon + n * 1000,
      turn: 1,
      day: '2026-03-02',
    })
  }
  // A verdict-only day on Saturday with one +5 verdict (no tasks finished).
  const satNoon = +new Date(2026, 2, 7, 13)
  save.history.unshift({
    kind: 'verdict',
    title: 'Verdict #5',
    project: 'tidepool',
    verdict: 'accept',
    gold: rules.verdict,
    time: satNoon,
    turn: 6,
    day: '2026-03-07',
  })

  const withVerdicts = replay(save)
  const monday = on(withVerdicts, '2026-03-02')
  const saturday = on(withVerdicts, '2026-03-07')
  assert.equal(monday.paid.verdicts, 3 * rules.verdict)
  assert.equal(monday.decrees.court, rules.verdict)
  assert.equal(saturday.paid.verdicts, rules.verdict)
  assert.equal(saturday.decrees.court, 0)
  assert.equal(withVerdicts.paid.verdicts, 4 * rules.verdict)

  // Baseline income used by unlock spending includes the verdict payouts.
  const baseMonIncome = base.breakthroughs.spendDays.find((d) => d.day === '2026-03-02').income
  const nextMonIncome = withVerdicts.breakthroughs.spendDays.find((d) => d.day === '2026-03-02').income
  const satIncome = withVerdicts.breakthroughs.spendDays.find((d) => d.day === '2026-03-07').income
  assert.equal(nextMonIncome, baseMonIncome + 3 * rules.verdict)
  assert.equal(satIncome, rules.verdict)

  // Proposed rules.verdict updates both capped base pay and the Court decree bonus.
  const usual = rules.verdict
  const raised = replay(save, { proposed: { verdict: 8 } })
  assert.equal(on(raised, '2026-03-02').paid.verdicts, 24)
  assert.equal(on(raised, '2026-03-02').decrees.court, 8)
  assert.equal(on(raised, '2026-03-07').paid.verdicts, 8)
  assert.equal(on(raised, '2026-03-07').decrees.court, 0)
  assert.equal(rules.verdict, usual)
})

test('replay includes local teammate verdicts without double-counting personal ones or printing details', () => {
  const base = replay(bare())
  const save = bare()
  const monNoon = +new Date(2026, 2, 2, 13)
  // Monday: 2 personal verdicts (present in BOTH history and verdicts.days) + 1 teammate verdict
  // (present ONLY in verdicts.days) => 3 total verdicts, qualifying for Hear the Court,
  // and 4th verdict (a 2nd teammate verdict) still respects the 3-verdict cap.
  for (const n of [1, 2]) {
    save.history.unshift({
      kind: 'verdict',
      title: `Verdict (Accepted) · #${n}`,
      project: 'tidepool',
      batch: `github:player/tidepool#${n}`,
      verdict: 'accept',
      gold: rules.verdict,
      time: monNoon + n * 1000,
      turn: 1,
      day: '2026-03-02',
    })
  }
  save.verdicts = {
    days: {
      '2026-03-02': [
        { id: 'github:player/tidepool#1', project: 'tidepool', verdict: 'accept', gold: rules.verdict, at: monNoon + 1000, teammate: false },
        { id: 'github:player/tidepool#2', project: 'tidepool', verdict: 'accept', gold: rules.verdict, at: monNoon + 2000, teammate: false },
        { id: 'teammate:github:team/quay#41', project: 'quay', verdict: 'problem', gold: rules.verdict, at: monNoon + 3000, teammate: true, prs: ['github:team/quay#41'] },
        { id: 'teammate:github:team/quay#42', project: 'quay', verdict: 'accept', gold: 0, at: monNoon + 4000, teammate: true, prs: ['github:team/quay#42'] },
      ],
      // Sunday: ledger-only day with 1 paid teammate verdict and zero history events.
      '2026-03-08': [
        { id: 'teammate:github:team/quay#43', project: 'quay', verdict: 'accept', gold: rules.verdict, at: +new Date(2026, 2, 8, 12), teammate: true, prs: ['github:team/quay#43'] },
      ],
    },
  }

  const res = replay(save)
  const monday = on(res, '2026-03-02')
  const sunday = on(res, '2026-03-08')
  assert.ok(sunday, 'ledger-only teammate verdict day is included in replay')
  // Personal verdicts are NOT double-counted; 2 personal + 2 teammate = 4 -> capped at 3 * verdict.
  assert.equal(monday.paid.verdicts, 3 * rules.verdict)
  assert.equal(monday.decrees.court, rules.verdict)
  assert.equal(monday.was.other, 3 * rules.verdict)
  assert.equal(sunday.paid.verdicts, rules.verdict)
  assert.equal(sunday.decrees.court, 0)
  assert.equal(sunday.was.other, rules.verdict)

  const baseMonIncome = base.breakthroughs.spendDays.find((d) => d.day === '2026-03-02').income
  assert.equal(
    res.breakthroughs.spendDays.find((d) => d.day === '2026-03-02').income,
    baseMonIncome + 3 * rules.verdict,
  )
  assert.equal(res.breakthroughs.spendDays.find((d) => d.day === '2026-03-08').income, rules.verdict)

  // Printed replay output contains totals only — never teammate project or PR identifiers.
  const printed = describe(save)
  assert.doesNotMatch(printed, /quay|teammate|#41|#42|#43/i)
  assert.match(printed, /Sun, Mar 8/)
})

test('verdicts that held up are the largest source of gold on a typical day', () => {
  const save = sample()
  const result = replay(save)
  const day = typicalDay(result)
  // The sample's assumption, which this comparison rests on.
  const list = Object.values(save.verdicts.days)
  assert.equal(list.flat().length / list.length, 2, 'two verdicts a day')
  assert.equal(list.flat().filter((v) => v.outcome.result === 'held').length / list.flat().length, 0.8)

  const { held, ...others } = day
  assert.equal(held, 2 * rules.verdictHeld)
  assert.ok(held > Math.max(...Object.values(others)), JSON.stringify(day))
  const { held: all, ...rest } = result.paid
  assert.ok(all > Math.max(...Object.values(rest)), 'and over the two weeks')
  assert.match(describe(save), /typical day, largest first\n\nHeld up 60, Tribute .*\nThis play had 2 verdicts on a typical day, and 2 of them held up/s)
})

test('two verdicts that held up still lead when a usual day pays far more', () => {
  // The made-up weeks again, with every finished task done five times over.
  const save = sample()
  save.history = save.history.flatMap((e) =>
    e.kind === 'complete' ? Array.from({ length: 5 }, (_, n) => ({ ...e, task: `${e.task}-${n}`, time: e.time + n })) : [e])
  const leads = (options) => {
    const { held, ...others } = typicalDay(replay(save, { held: 2, ...options }))
    return held > Math.max(...Object.values(others))
  }
  assert.ok(leads())
  assert.ok(!leads({ proposed: { verdictShare: 0 } }), 'a flat share would fall behind')
  // The player's own word pays the least there too.
  const most = replay(save).paid.held
  for (const v of Object.values(save.verdicts.days).flat()) if (v.outcome.result === 'held') v.outcome.by = 'player'
  const { days, paid } = replay(save)
  assert.equal(paid.held, days.reduce((n, d) => n + d.judged.held, 0) * rules.verdictHeld)
  assert.ok(paid.held < most)
})

test('a replay pays the larger share only for verdicts the save says held up', () => {
  const result = replay(sample())
  // Tuesday had three verdicts and one was wrong. Wednesday had one that nothing could prove.
  assert.deepEqual([on(result, '2026-03-03').paid.verdicts, on(result, '2026-03-03').paid.held], [3 * rules.verdict, 2 * rules.verdictHeld])
  assert.equal(on(result, '2026-03-04').paid.held, 35, 'a third of the 102 and 106 before it')
  const older = sample()
  for (const v of Object.values(older.verdicts.days).flat()) delete v.outcome
  assert.equal(replay(older).paid.held, 0, 'an older save doesn’t say')
  // Suppose a number instead, to compare a save from before outcomes.
  assert.equal(on(replay(older, { held: 1 }), '2026-03-03').paid.held, rules.verdictHeld)
  assert.equal(on(replay(bare(), { held: 3, proposed: { verdictHeld: 10 } }), '2026-03-03').paid.held, 30)
  assert.match(cli('--sample', '--held', '1').stdout, /supposes that 1 verdict held up/)
  assert.match(cli('--sample', '--held', '4').stderr, /from 0 to 3/)
})
