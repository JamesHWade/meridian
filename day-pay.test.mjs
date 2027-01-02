import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { judgeBatch, judgeTeammateBatch, syncBatches } from './public/batches.mjs'
import { dayOutlook, isMade, payDays } from './public/day-pay.mjs'
import { dayPay, usualPay } from './public/breakthrough-rules.mjs'
import { proclaim } from './public/decrees.mjs'
import { tidyDailyAgent } from './public/daily-agent.mjs'
import { answerVerdict, settleVerdicts } from './public/outcomes.mjs'
import { rules } from './public/rules.mjs'

// Verdicts here are given on Monday, October 5.
const MONDAY = 5
const at = (date, hour = 9, minute = 0) => +new Date(2026, 9, date, hour, minute)
const name = (date) => `2026-10-${String(date).padStart(2, '0')}`
mock.timers.enable({ apis: ['Date'], now: at(MONDAY) })

const projects = ['tidepool', 'moth', 'kite'].map((id) => ({ id, name: id, repo: 'player/' + id }))
const inventory = { projects, tasks: [] }
const id = (n, project = 'tidepool') => `github:player/${project}#${n}`

// Three earlier days whose middle one earned 600, so a third is 200.
function realm() {
  mock.timers.setTime(at(MONDAY))
  const r = { game: { ...G.initial(inventory), gold: 0 } }
  for (const [date, gold] of [[2, 400], [3, 900], [4, 600]])
    r.game.history.push({ kind: 'complete', title: 'Work', project: 'tidepool', gold, time: at(date), turn: 1, day: name(date) })
  r.merge = (number, { date = MONDAY, hour = 9, project = 'tidepool' } = {}) =>
    syncBatches(r.game, inventory, [{
      kind: 'pr', project, repo: 'player/' + project, number, title: 'Change ' + number, personal: true,
      url: `https://github.com/player/${project}/pull/${number}`, at: new Date(at(date, hour, 0)).toISOString(),
    }])
  // Pull requests an hour apart, so each is a batch of its own.
  r.mergeMany = (count) => { for (let n = 1; n <= count; n++) r.merge(n, { hour: 8 + n }) }
  r.judge = (n, verdict = 'accept') => {
    judgeBatch(r.game, id(n), verdict)
    return r.pay()
  }
  r.pay = (heard = 0) => payDays(r.game, { heard: () => heard }).reduce((sum, e) => sum + e.gold, 0)
  r.go = (date, hour = 9) => { mock.timers.setTime(at(date, hour)); G.roll(r.game) }
  r.reload = () => (r.game = G.migrate(JSON.parse(JSON.stringify(r.game)), inventory))
  return r
}
const theirs = (n) => ({
  id: `teammate:github:team/kite#${n}`, project: 'kite', teammate: true, host: 'github', repo: 'team/kite',
  prs: [{ number: n, title: 'Secret plan', url: '', at: new Date(at(MONDAY)).toISOString() }],
})

test('the third verdict makes the day and pays once, whatever the verdicts are', () => {
  for (const verdicts of [['accept', 'accept', 'accept'], ['problem', 'accept', 'problem'], ['problem', 'problem', 'problem']]) {
    const r = realm()
    r.mergeMany(6)
    assert.equal(dayPay(r.game, name(MONDAY)), 200)
    assert.equal(r.judge(1, verdicts[0]), 0)
    assert.equal(r.judge(2, verdicts[1]), 0)
    assert.equal(isMade(r.game), false)
    assert.equal(r.judge(3, verdicts[2]), 200)
    assert.equal(isMade(r.game), true)
    // There is no limit on verdicts after that, and no more gold.
    for (const n of [4, 5, 6]) assert.equal(r.judge(n), 0)
    assert.equal(r.game.gold, 200)
    assert.equal(r.game.verdicts.days[name(MONDAY)].length, 6)

    // A reload, a second window or a new morning can't pay it again.
    r.reload()
    assert.equal(r.pay(at(MONDAY, 20)), 0)
    r.go(MONDAY + 1)
    assert.equal(r.pay(at(MONDAY + 1)), 0)
    assert.equal(r.game.gold, 200)
  }
})

test('a verdict that holds up pays nothing more', () => {
  const r = realm()
  r.game.dailyAgent = { ...tidyDailyAgent(), enabled: true }
  settleVerdicts(r.game)
  r.mergeMany(3)
  for (const b of r.game.batches) Object.assign(b, { kind: 'feature', sortedPrs: b.prs.map((p) => p.number) })
  for (const n of [1, 2, 3]) r.judge(n)
  r.reload()
  r.go(MONDAY + 3)
  settleVerdicts(r.game, { heard: () => at(MONDAY + 3, 8) })
  const given = r.game.verdicts.days[name(MONDAY)]
  assert.deepEqual(given.map((v) => [v.outcome.result, v.outcome.gold]), Array(3).fill(['held', 0]))
  assert.equal(r.game.gold, 200)
})

test('a short day is made the next morning, if all the player’s merged work was judged', () => {
  const r = realm()
  r.mergeMany(1)
  assert.equal(r.judge(1), 0, 'more could still merge today')
  assert.deepEqual(dayOutlook(r.game), { gold: 200, given: 1, made: false, paid: 0, short: true })
  r.go(MONDAY + 1)
  assert.equal(r.pay(at(MONDAY, 23)), 0, 'GitHub hasn’t answered since the day ended')
  assert.equal(r.pay(at(MONDAY + 1, 8)), 200)
  const [event] = r.game.history
  assert.deepEqual([event.kind, event.day, event.gold], ['made', name(MONDAY), 200])
  assert.equal(r.pay(at(MONDAY + 1, 8)), 0)
})

test('one early verdict doesn’t make a day when more merges later', () => {
  const r = realm()
  r.mergeMany(1)
  r.judge(1)
  r.merge(2, { hour: 15 })
  assert.equal(dayOutlook(r.game).short, false)
  r.go(MONDAY + 1)
  assert.equal(r.pay(at(MONDAY + 1, 8)), 0)
  assert.equal(r.game.batches.find((b) => b.id === id(2)).status, 'light_accept')
  assert.equal(r.game.gold, 0)
  // Work found late counts too, as long as it’s found before the day is paid.
  const late = realm()
  late.mergeMany(1)
  late.judge(1)
  late.go(MONDAY + 1)
  late.merge(2, { hour: 20 })
  G.roll(late.game)
  assert.equal(late.pay(at(MONDAY + 1, 8)), 0)
})

test('a short day waits a week for a silent host, then stays unpaid', () => {
  const r = realm()
  r.mergeMany(1)
  r.judge(1)
  r.go(MONDAY + 7)
  assert.equal(r.pay(at(MONDAY, 23)), 0)
  r.go(MONDAY + 8)
  assert.equal(r.pay(at(MONDAY + 8, 8)), 0)
  // A day with no verdict is never made.
  const idle = realm()
  idle.mergeMany(1)
  idle.go(MONDAY + 1)
  assert.equal(idle.pay(at(MONDAY + 1, 8)), 0)
})

test('every host that had work that week has to answer before a short day is paid', () => {
  const r = realm()
  r.mergeMany(1)
  r.game.batches.push({ ...r.game.batches[0], id: 'azure:org/kite#1', project: 'kite', host: 'azure', day: name(MONDAY - 2), status: 'light_accept' })
  r.judge(1)
  r.go(MONDAY + 1)
  const pay = (azure) => payDays(r.game, { heard: (host) => (host === 'azure' ? azure : at(MONDAY + 1, 8)) }).length
  assert.equal(pay(at(MONDAY, 12)), 0)
  assert.equal(pay(at(MONDAY + 1, 8)), 1)
})

test('teammates’ changes can make the day, and nothing about them enters the Chronicle', () => {
  const r = realm()
  for (const n of [1, 2, 3]) {
    judgeTeammateBatch(r.game, theirs(n), 'accept')
    r.pay()
  }
  assert.equal(r.game.gold, 200)
  assert.doesNotMatch(JSON.stringify(r.game.history), /kite|Secret|teammate/)

})

test('a short day rests on the player’s own work, because nothing records every teammate’s change', () => {
  const r = realm()
  judgeTeammateBatch(r.game, theirs(1), 'accept')
  assert.equal(dayOutlook(r.game).short, false, 'the desk doesn’t promise it')
  // Another teammate’s change merges later that day, and nobody judges it.
  r.reload()
  r.go(MONDAY + 1)
  assert.equal(r.pay(at(MONDAY + 1, 8)), 0)

  // The player’s own one batch is enough, with or without a teammate’s.
  for (const teammates of [[], [1]]) {
    const own = realm()
    own.mergeMany(1)
    own.judge(1)
    for (const n of teammates) judgeTeammateBatch(own.game, theirs(n), 'accept')
    own.reload()
    own.go(MONDAY + 1)
    assert.equal(own.pay(at(MONDAY + 1, 8)), 200)
  }
  // A teammate’s change can’t stand in for one of the player’s own.
  const left = realm()
  left.mergeMany(2)
  left.judge(1)
  judgeTeammateBatch(left.game, theirs(1), 'accept')
  left.go(MONDAY + 1)
  assert.equal(left.pay(at(MONDAY + 1, 8)), 0)
})

test('Hear the Court adds to the day’s pay, once, and only if it was in force', () => {
  const r = realm()
  r.mergeMany(4)
  assert.ok(proclaim(r.game, 'court', 0))
  for (const n of [1, 2]) assert.equal(r.judge(n), 0)
  assert.equal(r.judge(3), 200 + rules.court)
  assert.equal(r.judge(4), 0)
  assert.equal(G.decreeSummary(r.game, G.slotFor(r.game)).earned, rules.court)

  const plain = realm()
  plain.mergeMany(3)
  for (const n of [1, 2, 3]) plain.judge(n)
  assert.equal(plain.game.gold, 200)
})

test('the day’s pay counts as income but never raises the next one', () => {
  const r = realm()
  r.mergeMany(3)
  for (const n of [1, 2, 3]) r.judge(n)
  r.game.history.find((e) => e.kind === 'made').gold = 9000
  assert.equal(dayPay(r.game, name(MONDAY + 1)), 200)
  assert.equal(usualPay(r.game, name(MONDAY + 1)), 750, 'the middle of 400, 600, 900 and 9000')
})

test('the least a day pays is 30, and one earlier day is no guide', () => {
  const r = realm()
  r.game.history = []
  assert.equal(dayPay(r.game, name(MONDAY)), rules.dayLeast)
  r.game.history = [{ kind: 'complete', title: 'Work', gold: 900, time: at(4), day: name(4) }]
  assert.equal(dayPay(r.game, name(MONDAY)), rules.dayLeast)
})

// A save from when the desk paid for each verdict, and more for one that held up.
const older = (n, more = {}) => ({ id: id(n), project: 'tidepool', verdict: 'accept', gold: 5, at: at(MONDAY, 8, n), teammate: false, share: 150, ...more })

test('verdicts from before the change keep their promise, and their day isn’t paid twice', () => {
  const r = realm()
  r.mergeMany(4)
  r.game.verdicts = { since: name(MONDAY), days: { [name(MONDAY)]: [1, 2, 3].map((n) => older(n)) } }
  for (const b of r.game.batches.filter((b) => b.id !== id(4))) b.status = 'judged'
  r.reload()
  assert.equal(r.pay(), 0)
  assert.equal(r.judge(4), 0, 'a fourth verdict doesn’t make a day that already had three')
  r.go(MONDAY + 3)
  settleVerdicts(r.game)
  assert.equal(answerVerdict(r.game, id(1), true).outcome.gold, rules.dayLeast, 'the player’s word still pays 30')

  const proven = realm()
  proven.game.dailyAgent = { ...tidyDailyAgent(), enabled: true }
  proven.mergeMany(1)
  Object.assign(proven.game.batches[0], { status: 'judged', kind: 'feature', sortedPrs: [1] })
  proven.game.verdicts = { since: name(MONDAY), days: { [name(MONDAY)]: [older(1)] } }
  proven.go(MONDAY + 1)
  assert.equal(proven.pay(at(MONDAY + 1, 8)), 0, 'an old short day was never promised this pay')
  proven.go(MONDAY + 3)
  settleVerdicts(proven.game, { heard: () => at(MONDAY + 3, 8) })
  assert.equal(proven.game.gold, 150)
})

test('a day that began before the change is made by its third verdict', () => {
  const r = realm()
  r.mergeMany(3)
  r.game.verdicts = { since: name(MONDAY), days: { [name(MONDAY)]: [older(1), older(2)] } }
  for (const n of [1, 2]) r.game.batches.find((b) => b.id === id(n)).status = 'judged'
  assert.equal(r.judge(3), 200)
})

test('a save that lost its verdicts pays nothing', () => {
  const r = realm()
  r.mergeMany(1)
  delete r.game.verdicts
  r.go(MONDAY + 1)
  assert.equal(r.pay(at(MONDAY + 1, 8)), 0)
})
