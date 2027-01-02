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
  assert.deepEqual(monday.paid, { tasks: 55, errands: 0, wonders: 0, plan: 30, tribute: 7, milestones: 0, desk: 0 })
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
  for (const id of ['harbor', 'roads', 'tour', 'focus', 'wager', 'bulwark', 'gates', 'court'])
    assert.match(decrees[id].rule, new RegExp(`\\b${rules[id]}\\b`), id)
  assert.match(decrees.focus.rule, new RegExp(`up to ${rules.focusMost}\\b`))
  assert.match(decrees.tour.rule, /up to four cities/)
  for (const id of ['court', 'harbor']) assert.ok(decrees[id].short.includes(String(rules[id])), id)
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
  // Hear the Court has to leave room for the others even when every day is made.
  for (const [label, save] of [['sample', bare()], ['diverse-15d', diverse]]) {
    const { best } = checkShare(`${label}, three verdicts a day`, save, { verdicts: 3 })
    assert.ok(best.court >= 1, label)
  }
  for (const id of ['lamps', 'harbor', 'roads', 'tour', 'wager', 'bulwark', 'gates']) {
    assert.ok(divRes.best[id] >= 1, `expected ${id} to win at least once in diverse portfolio`)
  }
  // And without plans, One Great Work wins deep single-city days too.
  const noPlan = replay(diverse, { planned: false })
  assert.ok(noPlan.best.focus >= 1, 'One Great Work wins deep single-city days without a full plan')
})

// Verdicts on the day of `noon`, as the desk records them now.
const MONDAY = '2026-03-02'
const verdictsAt = (noon, day, count) =>
  Array.from({ length: count }, (_, n) => ({
    kind: 'verdict', title: `Verdict #${n + 1}`, project: 'tidepool', batch: `github:player/tidepool#${n + 1}`,
    verdict: n === 1 ? 'problem' : 'accept', gold: 0, time: noon + n * 1000, turn: 1, day,
  }))
const incomeOn = (result, day) => result.breakthroughs.spendDays.find((d) => d.day === day).income

test('three verdicts pay for the day once, and Hear the Court adds to it', () => {
  const base = replay(bare())
  const judged = (count) => {
    const save = bare()
    save.history.unshift(...verdictsAt(+new Date(2026, 2, 2, 13), MONDAY, count))
    return replay(save)
  }
  for (const [count, desk, court] of [[2, 0, 0], [3, rules.dayLeast, rules.court], [8, rules.dayLeast, rules.court]]) {
    const result = judged(count), monday = on(result, MONDAY)
    assert.deepEqual([monday.verdicts, monday.made, monday.paid.desk, monday.decrees.court], [count, count >= 3, desk, court])
    assert.equal(result.paid.desk, desk, 'other days had no verdicts')
    assert.equal(incomeOn(result, MONDAY), incomeOn(base, MONDAY) + desk, 'the day’s pay counts as income')
  }
  const usual = rules.court
  const raised = replay(bare(), { verdicts: 3, proposed: { court: 8, dayLeast: 50 } })
  assert.deepEqual([on(raised, MONDAY).paid.desk, on(raised, MONDAY).decrees.court], [50, 8])
  assert.equal(rules.court, usual)
})

test('an answer about the last thing left on a task counts toward the day in a replay', () => {
  const noon = +new Date(2026, 2, 2, 13)
  const save = bare()
  const given = (n, choice) => ({ kind: 'left', task: `gh:player/tidepool#${n}`, pull: `https://github.com/player/tidepool/pull/${n}`, project: 'tidepool', asked: 'Hear it ring', choice, at: noon + n })
  save.history.unshift(...verdictsAt(noon, MONDAY, 2))
  save.answers = { days: { [MONDAY]: [given(1, 'later')] } }
  assert.equal(on(replay(save), MONDAY).made, false, 'putting it off is no answer')
  save.answers.days[MONDAY].push(given(2, 'done'))
  const monday = on(replay(save), MONDAY)
  assert.deepEqual([monday.verdicts, monday.made, monday.paid.desk], [3, true, rules.dayLeast])
})

test('judging everything that merged makes a short day in a replay too', () => {
  const save = bare()
  save.history.unshift(...verdictsAt(+new Date(2026, 2, 2, 13), MONDAY, 1))
  const batch = (n, status) => ({ id: `github:player/tidepool#${n}`, project: 'tidepool', day: MONDAY, status, prs: [] })
  save.batches = [batch(1, 'judged')]
  assert.equal(on(replay(save), MONDAY).paid.desk, rules.dayLeast)
  save.batches.push(batch(2, 'light_accept'))
  assert.equal(on(replay(save), MONDAY).paid.desk, 0)
})

test('a replay counts teammates’ changes once each and prints nothing about them', () => {
  const save = bare()
  const noon = +new Date(2026, 2, 2, 13)
  // Monday has two of the player's own, in the Chronicle and the ledger, and two
  // teammates', which only the ledger holds. Sunday has one teammate's alone.
  save.history.unshift(...verdictsAt(noon, MONDAY, 2))
  const theirs = (n, at) => ({ id: `teammate:github:team/quay#${n}`, project: 'quay', verdict: 'accept', gold: 0, at, teammate: true, prs: [`github:team/quay#${n}`], share: 0 })
  save.verdicts = {
    days: {
      [MONDAY]: [
        ...[1, 2].map((n) => ({ id: `github:player/tidepool#${n}`, project: 'tidepool', verdict: 'accept', gold: 0, at: noon + n, teammate: false, share: 0 })),
        theirs(41, noon + 3000), theirs(42, noon + 4000),
      ],
      '2026-03-08': [theirs(43, +new Date(2026, 2, 8, 12))],
    },
  }
  const result = replay(save)
  assert.deepEqual([on(result, MONDAY).verdicts, on(result, MONDAY).paid.desk], [4, rules.dayLeast])
  const sunday = on(result, '2026-03-08')
  assert.ok(sunday, 'a day with only a teammate’s change is included')
  assert.deepEqual([sunday.verdicts, sunday.made, sunday.paid.desk], [1, false, 0])
  const printed = describe(save)
  assert.doesNotMatch(printed, /quay|teammate|#41|#42|#43/i)
  assert.match(printed, /Sun, Mar 8/)
})

test('what older verdicts paid is shown as it was, and isn’t paid again', () => {
  const save = bare()
  const noon = +new Date(2026, 2, 3, 13), day = '2026-03-03'
  const old = { project: 'tidepool', verdict: 'accept', gold: 5, teammate: false }
  save.verdicts = { days: { [day]: [
    { ...old, id: 'a', at: noon, share: 40, outcome: { result: 'held', day: '2026-03-06', gold: 40 } },
    { ...old, id: 'b', at: noon + 1, share: 40, outcome: { result: 'wrong', day: '2026-03-06', gold: 0 } },
  ] } }
  const tuesday = on(replay(save), day)
  assert.equal(tuesday.was.other, 50)
  assert.equal(tuesday.paid.desk, 0, 'two verdicts don’t make a day now')
})

test('making the day keeps pace with the other ways to earn', () => {
  const save = sample()
  const result = replay(save)
  const lists = Object.values(save.verdicts.days)
  assert.equal(lists.filter((list) => list.length >= 3).length, 7, 'the sample makes seven of its ten days')
  const { desk, ...others } = typicalDay(result)
  assert.equal(desk, rules.dayLeast)
  assert.ok(desk >= others.tasks && desk >= others.plan && desk < 2 * Math.max(...Object.values(others)), JSON.stringify(others))
  assert.match(describe(save), /typical day, largest first\n\nTribute 43, .*Review desk 30.*\nThis play had 3 answers at the desk on a typical day, and 7 of 10 days were made/s)

  // A usual day that pays far more raises it too, where a flat amount would fall behind.
  const busy = bare()
  busy.history = busy.history.flatMap((e) =>
    e.kind === 'complete' ? Array.from({ length: 5 }, (_, n) => ({ ...e, task: `${e.task}-${n}`, time: e.time + n })) : [e])
  const typical = (proposed) => typicalDay(replay(busy, { verdicts: 3, proposed })).desk
  assert.ok(typical({}) > rules.dayLeast)
  assert.equal(typical({ dayShare: 0 }), rules.dayLeast)
})

test('--verdicts supposes a number of verdicts on every day with work', () => {
  const played = replay(bare()).days
  const supposed = replay(bare(), { verdicts: 3 }).days
  assert.ok(played.every((d) => !d.made) && supposed.every((d) => d.made))
  assert.ok(replay(sample(), { verdicts: 0 }).days.every((d) => !d.paid.desk), 'none at all is a fair question')
  assert.match(cli('--sample', '--verdicts', '1').stdout, /supposes 1 verdict on every day with work, so 0 of 10 days were made/)
  assert.equal(cli('--sample', '--verdicts', '9').status, 0, 'there is no most')
  assert.match(cli('--sample', '--verdicts', 'some').stderr, /whole number/)
})
