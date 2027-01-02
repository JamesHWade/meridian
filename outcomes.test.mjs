import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { dailyBatches, heldVerdicts, judgeBatch, judgeTeammateBatch, syncBatches, tidyVerdicts } from './public/batches.mjs'
import { batchNeedsSorting, disputeRepairLink, restoreRepairLink, tidyDailyAgent } from './public/daily-agent.mjs'
import {
  answerVerdict,
  repairRates,
  settleVerdicts,
  tellVerdicts,
  verdictNews,
  waitingVerdicts,
} from './public/outcomes.mjs'
import { dayPay, recentDailyIncome } from './public/breakthrough-rules.mjs'
import { rules } from './public/rules.mjs'
import { heardFrom } from './public/watch.mjs'

// Every verdict here is given on Monday, October 5. Thursday is the third
// morning, and Monday the 12th is when the wait ends.
const MONDAY = 5, THURSDAY = 8
const at = (date, hour = 9, minute = 0) => +new Date(2026, 9, date, hour, minute)
const name = (date) => `2026-10-${String(date).padStart(2, '0')}`
mock.timers.enable({ apis: ['Date'], now: at(MONDAY) })

const projects = ['tidepool', 'moth', 'kite'].map((id) => ({ id, name: id, repo: 'player/' + id }))
const inventory = { projects, tasks: [] }

function realm({ agent = true } = {}) {
  mock.timers.setTime(at(MONDAY))
  const r = { game: { ...G.initial(inventory), gold: 0 }, heard: 0 }
  if (agent) r.game.dailyAgent = { ...tidyDailyAgent(), enabled: true }
  // Merge a pull request. The agent sorts it unless told otherwise.
  r.merge = (number, date, { project = 'tidepool', repairs = 0, sorted = true, hour = 9 } = {}) => {
    const [batch] = syncBatches(r.game, inventory, [{
      kind: 'pr', project, repo: 'player/' + project, number, title: 'Change ' + number, personal: true,
      url: `https://github.com/player/${project}/pull/${number}`, at: new Date(at(date, hour, number % 60)).toISOString(),
    }])
    if (sorted) r.sort(batch, repairs)
    return batch
  }
  r.sort = (batch, repairs = 0) => {
    batch.kind = repairs ? 'repair' : 'feature'
    batch.sortedPrs = batch.prs.map((p) => p.number)
    if (repairs) batch.repairOf = { batchId: typeof repairs === 'string' ? repairs : id(repairs, batch.project), reason: 'Fixes what it broke', at: Date.now(), by: 'practice', disputed: false }
  }
  // Arrive one morning, with the host having answered that morning by default.
  r.go = (date, { heard = at(date, 8) } = {}) => {
    mock.timers.setTime(at(date))
    G.roll(r.game)
    r.heard = heard
    return r.settle()
  }
  r.settle = () => settleVerdicts(r.game, { heard: () => r.heard })
  r.reload = () => (r.game = G.migrate(JSON.parse(JSON.stringify(r.game)), inventory))
  r.verdict = (n, project) => Object.values(r.game.verdicts.days).flat().find((v) => v.id === id(n, project))
  r.waits = () => waitingVerdicts(r.game, { heard: () => r.heard }).map((v) => v.why)
  r.finish = (task, date) => {
    mock.timers.setTime(at(date, 15))
    G.record(r.game, 'complete', 'Fix it', { task, project: 'tidepool', gold: 0 })
  }
  // The game settles as it opens, so a verdict is always followed from the start.
  r.settle()
  return r
}
const id = (n, project = 'tidepool') => `github:player/${project}#${n}`
// The desk used to pay 5 for a verdict and a share for one that held up. Turn a
// verdict into one from that time, with the share it was promised.
const LEAST = rules.dayLeast
const fromBefore = (v, share) => {
  Object.assign(v, { gold: 5 })
  if (share) v.share = share
  else delete v.share
  return v
}

test('an accept held up if nothing repaired it by the third morning, and being right pays nothing', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'accept')
  assert.equal(r.game.gold, 0)
  r.merge(2, MONDAY + 1)
  r.go(MONDAY + 1)
  r.go(MONDAY + 2)
  assert.equal(r.verdict(1).outcome, undefined, 'nothing is said before the third morning')

  const { settled } = r.go(THURSDAY)
  assert.equal(settled.length, 1)
  assert.deepEqual(r.verdict(1).outcome, { result: 'held', day: name(THURSDAY), gold: 0 })
  assert.equal(r.game.gold, 0)

  // Reading it again, on this day or any later one, changes nothing.
  r.settle()
  r.reload()
  r.settle()
  r.go(20)
  assert.equal(r.game.gold, 0)
  assert.equal(heldVerdicts(r.game).length, 1)
})

test('a repair makes an accept wrong, which takes nothing back', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'accept')
  r.merge(2, MONDAY + 2, { repairs: 1 })
  r.go(THURSDAY)
  assert.deepEqual(r.verdict(1).outcome, { result: 'wrong', day: name(THURSDAY), gold: 0 })
  assert.equal(r.game.gold, 0)
})

test('only repairs merged before the third morning count, whenever the game is opened', () => {
  const visit = (date) => {
    const r = realm()
    r.merge(1, MONDAY)
    judgeBatch(r.game, id(1), 'accept')
    r.merge(2, THURSDAY, { repairs: 1 })
    r.merge(3, MONDAY + 6, { project: 'moth', sorted: false })
    r.go(date)
    return r.verdict(1).outcome.result
  }
  assert.equal(visit(THURSDAY), 'held')
  assert.equal(visit(THURSDAY + 2), 'held')
  assert.equal(visit(25), 'held', 'evidence that is all there still counts after a long absence')
})

test('an unsorted batch or a silent host leaves the verdict waiting, then unproven after a week', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'accept')
  const later = r.merge(2, MONDAY + 1, { sorted: false })
  r.go(THURSDAY)
  assert.equal(r.verdict(1).outcome, undefined)
  assert.deepEqual(r.waits(), ['unsorted'])
  r.go(MONDAY + 6)
  assert.equal(r.verdict(1).outcome, undefined, 'the sixth day still waits')
  r.go(MONDAY + 7)
  assert.deepEqual(r.verdict(1).outcome, { result: 'unproven', day: name(12), gold: 0, why: 'unsorted' })
  // Evidence that turns up after that changes nothing.
  r.sort(later)
  r.settle()
  assert.equal(r.verdict(1).outcome.result, 'unproven')
  assert.equal(r.game.gold, 0)

  // The host last answered on Wednesday night, before the last work could land.
  const quiet = realm()
  quiet.merge(1, MONDAY)
  judgeBatch(quiet.game, id(1), 'accept')
  quiet.go(THURSDAY, { heard: at(THURSDAY, 3, 59) })
  assert.deepEqual(quiet.waits(), ['unheard'])
  quiet.go(THURSDAY, { heard: at(THURSDAY, 4) })
  assert.equal(quiet.verdict(1).outcome.result, 'held')

  // Unsorted work in another city, or merged later, is beside the point.
  const busy = realm()
  busy.merge(1, MONDAY)
  judgeBatch(busy.game, id(1), 'accept')
  busy.merge(2, MONDAY + 1, { project: 'moth', sorted: false })
  busy.merge(3, THURSDAY, { sorted: false })
  busy.go(THURSDAY)
  assert.equal(busy.verdict(1).outcome.result, 'held')
})

test('a batch that grew after it was sorted counts as unsorted', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'accept')
  const later = r.merge(2, MONDAY + 1)
  later.prs.push({ number: 9, title: 'More', url: '', at: later.prs[0].at })
  r.go(THURSDAY)
  assert.deepEqual(r.waits(), ['unsorted'])
})

test('without the daily agent the player says, and silence settles nothing for a week', () => {
  const setup = () => {
    const r = realm({ agent: false })
    r.merge(1, MONDAY, { sorted: false })
    judgeBatch(r.game, id(1), 'accept')
    return r
  }
  const yes = setup()
  yes.go(MONDAY + 2)
  assert.equal(verdictNews(yes.game).asks.length, 0)
  assert.equal(answerVerdict(yes.game, id(1), true), null, 'not asked yet')
  yes.go(THURSDAY)
  assert.deepEqual(verdictNews(yes.game).asks.map((v) => [v.id, v.given]), [[id(1), name(MONDAY)]])
  answerVerdict(yes.game, id(1), true)
  assert.equal(answerVerdict(yes.game, id(1), true), null, 'one answer')
  assert.deepEqual(yes.verdict(1).outcome, { result: 'held', day: name(THURSDAY), gold: 0, by: 'player' })
  assert.equal(yes.game.gold, 0)

  const no = setup()
  no.go(THURSDAY)
  answerVerdict(no.game, id(1), false)
  no.go(THURSDAY + 1)
  assert.deepEqual(no.verdict(1).outcome, { result: 'wrong', day: name(THURSDAY), gold: 0, by: 'player' })
  assert.equal(no.game.gold, 0)

  const silent = setup()
  silent.go(MONDAY + 6)
  assert.equal(verdictNews(silent.game).asks.length, 1)
  silent.go(MONDAY + 7)
  assert.equal(verdictNews(silent.game).asks.length, 0)
  assert.equal(silent.verdict(1).outcome.why, 'unanswered')
  assert.equal(silent.game.gold, 0)
})

test('a problem was real if its follow-up was finished', () => {
  const setup = (followUp = 'task:fix') => {
    const r = realm()
    r.merge(1, MONDAY)
    judgeBatch(r.game, id(1), 'problem', { followUp })
    return r
  }
  const soon = setup()
  soon.finish('task:fix', MONDAY + 1)
  soon.go(THURSDAY)
  assert.deepEqual(soon.verdict(1).outcome, { result: 'held', day: name(THURSDAY), gold: 0 })
  assert.equal(soon.game.gold, 0)

  // Finished on the last day of the week, it counts the next morning.
  const later = setup()
  later.go(THURSDAY)
  assert.deepEqual(later.waits(), ['unfinished'])
  later.finish('task:fix', MONDAY + 6)
  later.settle()
  assert.equal(later.verdict(1).outcome, undefined, 'the day could still see it reopened')
  later.go(MONDAY + 7)
  assert.equal(later.verdict(1).outcome.result, 'held')

  // A pull request can close the task under its own name.
  const linked = setup()
  mock.timers.setTime(at(MONDAY + 1, 15))
  G.record(linked.game, 'complete', 'Fix it', { task: 'gh:player/tidepool#7', links: ['task:fix'], project: 'tidepool', gold: 10 })
  linked.go(THURSDAY)
  assert.equal(linked.verdict(1).outcome.result, 'held')

  const late = setup()
  late.finish('task:fix', MONDAY + 7)
  late.go(MONDAY + 8)
  assert.equal(late.verdict(1).outcome.why, 'unfinished')

  const reopened = setup()
  reopened.finish('task:fix', MONDAY + 1)
  mock.timers.setTime(at(MONDAY + 2))
  G.record(reopened.game, 'reopen', 'Fix it', { task: 'task:fix', project: 'tidepool' })
  reopened.go(THURSDAY)
  assert.deepEqual(reopened.waits(), ['unfinished'])
  reopened.go(MONDAY + 7)
  assert.equal(reopened.verdict(1).outcome.why, 'unfinished')
  assert.equal(reopened.game.gold, 0)
})

test('a problem with no follow-up, or a deleted one, is never taken for finished', () => {
  const none = realm()
  none.merge(1, MONDAY)
  judgeBatch(none.game, id(1), 'problem')
  none.go(THURSDAY)
  assert.equal(none.verdict(1).outcome.why, 'no-followup')
  assert.equal(none.game.gold, 0)

  const deleted = realm()
  deleted.merge(1, MONDAY)
  judgeBatch(deleted.game, id(1), 'problem', { followUp: 'task:gone' })
  assert.equal(deleted.game.copies['task:gone'], undefined)
  deleted.go(THURSDAY)
  assert.deepEqual(deleted.waits(), ['unfinished'])
  deleted.go(MONDAY + 7)
  assert.equal(deleted.verdict(1).outcome.why, 'unfinished')

  // Before the verdict named its follow-up, only the task knew the batch.
  const older = realm()
  older.merge(1, MONDAY)
  judgeBatch(older.game, id(1), 'problem')
  older.game.copies['task:old'] = { id: 'task:old', project: 'tidepool', title: 'Fix it', status: 'todo', followupOf: id(1) }
  older.finish('task:old', MONDAY + 1)
  older.reload()
  older.go(THURSDAY)
  assert.equal(older.verdict(1).outcome.result, 'held')
})

test('a disputed repair turns a wrong verdict around once, and restoring it takes nothing back', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'accept')
  r.merge(2, MONDAY + 1, { repairs: 1 })
  r.merge(3, MONDAY + 2, { repairs: 1 })
  r.go(THURSDAY)
  assert.equal(r.verdict(1).outcome.result, 'wrong')

  disputeRepairLink(r.game, id(2))
  r.settle()
  assert.equal(r.verdict(1).outcome.result, 'wrong', 'the other repair still stands')
  disputeRepairLink(r.game, id(3))
  assert.equal(r.settle().settled.length, 1)
  assert.equal(r.verdict(1).outcome.result, 'held')
  assert.equal(r.game.gold, 0)

  for (let n = 0; n < 2; n++) {
    restoreRepairLink(r.game, id(3))
    r.settle()
    disputeRepairLink(r.game, id(3))
    r.settle()
  }
  restoreRepairLink(r.game, id(2))
  r.reload()
  r.go(THURSDAY + 1)
  assert.equal(r.verdict(1).outcome.result, 'held')
  assert.equal(r.game.gold, 0)
})

test('a dispute settles nothing while other work is still unsorted', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'accept')
  r.merge(2, MONDAY + 1, { repairs: 1 })
  const other = r.merge(3, MONDAY + 2, { sorted: false })
  r.go(THURSDAY)
  disputeRepairLink(r.game, id(2))
  assert.deepEqual([r.settle().changed, r.verdict(1).outcome, r.waits()], [true, undefined, ['unsorted']])
  r.sort(other, 1)
  r.settle()
  assert.equal(r.verdict(1).outcome.result, 'wrong')
  assert.equal(r.game.gold, 0)
})

test('with the agent switched off, disputing its link is the player’s answer', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'accept')
  r.merge(2, MONDAY + 1, { repairs: 1 })
  r.go(THURSDAY)
  r.game.dailyAgent.enabled = false
  r.settle()
  assert.equal(r.verdict(1).outcome.result, 'wrong', 'the link outlives the agent')
  mock.timers.setTime(at(20))
  disputeRepairLink(r.game, id(2))
  r.settle()
  assert.deepEqual(r.verdict(1).outcome, { result: 'held', day: name(20), gold: 0, by: 'player' })
})

test('each verdict settles on its own, in any order and from either window', () => {
  const r = realm()
  for (const [n, project] of [[1, 'tidepool'], [2, 'moth'], [3, 'kite']]) {
    r.merge(n, MONDAY, { project })
    judgeBatch(r.game, id(n, project), 'accept')
  }
  const slow = r.merge(4, MONDAY + 1, { project: 'tidepool', sorted: false })
  r.merge(5, MONDAY + 1, { project: 'moth', repairs: 2 })
  r.go(THURSDAY)
  assert.deepEqual([r.verdict(1).outcome?.result, r.verdict(2, 'moth').outcome.result, r.verdict(3, 'kite').outcome.result], [undefined, 'wrong', 'held'])

  // Two windows settle the same save. Whichever is kept has paid the same.
  r.sort(slow)
  const other = structuredClone(r.game)
  r.go(THURSDAY + 1)
  settleVerdicts(other, { heard: () => at(THURSDAY + 1) })
  assert.deepEqual(other.verdicts, r.game.verdicts)
  assert.equal(other.gold, r.game.gold)
  assert.equal(r.game.gold, 0)
})

// Three earlier days whose middle one earned 600, and verdicts from before the
// desk paid for the day.
const busy = (options) => {
  const r = realm(options)
  for (const [date, gold] of [[2, 400], [3, 900], [4, 600]])
    r.game.history.push({ kind: 'complete', title: 'Work', project: 'tidepool', gold, time: at(date), turn: 1, day: name(date) })
  r.judge = (n, verdict, { project = 'tidepool', share = 200, followUp } = {}) => {
    judgeBatch(r.game, id(n, project), verdict, { day: name(MONDAY), followUp })
    fromBefore(r.verdict(n, project), share)
  }
  return r
}
const paidFor = (r, n, project) => r.verdict(n, project).outcome.gold

test('an older verdict proven right still pays the share it was promised', () => {
  const r = busy()
  r.merge(1, MONDAY)
  r.merge(3, MONDAY, { project: 'moth' })
  r.game.copies['task:fix'] = { id: 'task:fix', project: 'moth', title: 'Fix it' }
  r.judge(1, 'accept')
  r.judge(3, 'problem', { project: 'moth', followUp: 'task:fix' })
  // A quiet stretch follows. The desk promised 200, so 200 it is.
  r.game.history = r.game.history.filter((e) => e.kind !== 'complete')
  r.finish('task:fix', MONDAY + 1)
  r.reload()
  r.go(THURSDAY)
  assert.deepEqual([paidFor(r, 1), paidFor(r, 3, 'moth')], [200, 200], 'both verdicts pay the same')
  r.go(THURSDAY + 1)
  assert.equal(r.game.gold, 400, 'once')
})

test('a day’s pay follows the usual day and leaves out what the desk paid before', () => {
  const r = busy()
  assert.equal(dayPay(r.game, name(MONDAY)), 200)
  assert.equal(dayPay(r.game, name(4)), 215, 'the middle of 400 and 900 is 650, to the nearest five')
  assert.equal(dayPay(r.game, name(3)), LEAST, 'one day is no guide')
  assert.equal(dayPay(realm().game, name(MONDAY)), LEAST)
  r.merge(1, MONDAY)
  r.judge(1, 'accept')
  r.go(THURSDAY)
  r.verdict(1).outcome.gold = 9000
  assert.equal(dayPay(r.game, name(THURSDAY + 1)), 165, 'the middle of 5, 400, 600 and 900')
  assert.equal(recentDailyIncome(r.game, name(MONDAY)), 240, 'prices still stop rising at their own limit')
})

test('the player’s word pays the least on an older verdict: an answer, a dispute or a teammate’s change', () => {
  const off = busy({ agent: false })
  const theirs = { id: 'teammate:kite#7', project: 'kite', teammate: true, prs: [{ number: 7, repo: 'player/kite', host: 'github' }] }
  off.merge(1, MONDAY)
  off.judge(1, 'accept')
  judgeTeammateBatch(off.game, theirs, 'accept', { day: name(MONDAY) })
  fromBefore(Object.values(off.game.verdicts.days).flat().find((v) => v.teammate))
  off.reload()
  off.go(THURSDAY)
  for (const v of ['teammate:kite#7', id(1)]) assert.equal(answerVerdict(off.game, v, true).outcome.gold, LEAST)

  const on = busy()
  on.merge(1, MONDAY)
  on.judge(1, 'accept')
  on.merge(2, MONDAY + 1, { repairs: 1 })
  on.go(THURSDAY)
  assert.equal(on.verdict(1).outcome.result, 'wrong')
  disputeRepairLink(on.game, id(2))
  on.settle()
  const { result, gold, by } = on.verdict(1).outcome
  assert.deepEqual({ result, gold, by }, { result: 'held', gold: LEAST, by: 'player' })
})

test('a verdict from before shares were saved is worked out from the day it was given', () => {
  const r = busy()
  r.merge(1, MONDAY)
  r.judge(1, 'accept', { share: null })
  assert.equal('share' in r.verdict(1), false)
  r.reload()
  r.go(THURSDAY)
  assert.equal(paidFor(r, 1), 200)
  // A share the game didn't write is no share at all. Zero is one it does write.
  const kept = (share) => tidyVerdicts({ days: { [name(MONDAY)]: [{ id: 'a', verdict: 'accept', share }] } }).days[name(MONDAY)][0]
  for (const share of [-5, '200', '0', null, Infinity, NaN]) assert.equal('share' in kept(share), false)
  assert.equal(kept(0).share, 0)
})

test('only the first three verdicts of a day are followed', () => {
  const r = realm()
  for (let n = 1; n <= 5; n++) {
    mock.timers.setTime(at(MONDAY, 10, n))
    r.merge(n, MONDAY, { hour: 9 - n + 5 })
    judgeBatch(r.game, id(n), 'accept')
  }
  assert.equal(r.game.verdicts.days[name(MONDAY)].length, 5)
  r.go(THURSDAY)
  assert.equal(heldVerdicts(r.game).length, 3)
  assert.equal(r.game.gold, 0)
})

test('an older save brings recent verdicts along and leaves old ones unknown', () => {
  const r = realm({ agent: false })
  const old = (n, date) => ({
    id: id(n), project: 'tidepool', host: 'github', repo: 'player/tidepool', day: name(date), status: 'judged', verdict: 'accept', judgedAt: at(date, 12, n),
    prs: [{ number: n, title: 'Change', url: '', at: new Date(at(date)).toISOString() }],
  })
  // Judged before the ledger existed, some long ago and nine of them on Monday.
  r.game.batches = [old(90, 1), old(91, 2), old(92, 3), ...Array.from({ length: 9 }, (_, n) => old(n + 1, MONDAY))]
  delete r.game.verdicts
  assert.equal(G.migrate(structuredClone(r.game), inventory).verdicts.since, undefined)
  const gold = r.game.gold
  mock.timers.setTime(at(10))
  r.reload()
  r.settle()
  assert.equal(r.game.gold, gold, 'no windfall')
  assert.equal(verdictNews(r.game).settled.length, 0, 'nothing is announced')
  assert.deepEqual(verdictNews(r.game).asks.map((v) => v.id), [1, 2, 3].map((n) => id(n)), 'three questions, not twelve')
  answerVerdict(r.game, id(2), true)
  r.reload()
  assert.equal(r.verdict(2).outcome.result, 'held')
  assert.equal(r.game.gold, gold + LEAST)

  // The three that had their week before now stay unknown for good.
  r.go(30)
  for (const n of [90, 91, 92]) assert.equal(r.verdict(n), undefined)
  assert.equal(r.verdict(1).outcome.why, 'unanswered')
  assert.equal(heldVerdicts(r.game).length, 1)
})

test('the day an older save begins to follow verdicts is saved, so a week away loses none', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'accept')
  delete r.game.verdicts.since
  // Nothing is ready to settle, but the save has something new to keep.
  assert.equal(r.go(MONDAY + 1).changed, true)
  assert.equal(r.settle().changed, false, 'only once')
  r.reload()
  r.go(MONDAY + 8)
  assert.equal(r.verdict(1).outcome.result, 'held')
})

test('a verdict on a teammate’s change is the player’s to settle and stays in the ledger', () => {
  const r = realm()
  const change = {
    id: 'teammate:github:player/moth#40', teammate: true, project: 'moth', host: 'github', repo: 'player/moth',
    prs: [{ number: 40, title: 'Their work', url: '', at: new Date(at(MONDAY)).toISOString(), author: 'robin' }],
  }
  judgeTeammateBatch(r.game, change, 'problem')
  const [history, batches] = [structuredClone(r.game.history), structuredClone(r.game.batches)]
  r.go(THURSDAY)
  assert.deepEqual(verdictNews(r.game).asks.map((v) => [v.teammate, v.verdict]), [[true, 'problem']], 'asked even with the agent on')
  answerVerdict(r.game, change.id, true)
  r.reload()
  assert.equal(r.game.gold, 0)
  assert.deepEqual([r.game.history, r.game.batches], [history, batches])
  assert.doesNotMatch(JSON.stringify(r.game), /robin|Their work/)
  assert.deepEqual(repairRates(r.game).random, { total: 0, repaired: 0 })
})

test('an outcome waits to be told, and is told once', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'accept')
  r.go(THURSDAY)
  const news = verdictNews(r.game)
  assert.deepEqual([news.settled.length, news.gold], [1, 0])
  tellVerdicts(r.game, name(THURSDAY))
  r.reload()
  assert.equal(verdictNews(r.game).settled.length, 0)
  assert.equal(verdictNews(r.game, { told: name(THURSDAY) }).settled.length, 1, 'a report can read it again')
  // One from an older save brings the gold it was promised.
  r.verdict(1).outcome.gold = LEAST
  assert.equal(verdictNews(r.game, { told: name(THURSDAY) }).gold, LEAST)
})

test('the saved ledger keeps outcomes and nothing it doesn’t know', () => {
  const day = name(MONDAY)
  const entry = { id: 'a', project: 'tidepool', verdict: 'accept', gold: 5, at: 1, teammate: false }
  const keep = (more) => tidyVerdicts({ days: { [day]: [{ ...entry, ...more }] } }).days[day][0]
  const outcome = { result: 'held', day, gold: 30, by: 'player', told: day, credited: true }
  assert.deepEqual(keep({ followUp: 'task:x', pick: 'random', outcome }), { ...entry, followUp: 'task:x', pick: 'random', outcome })
  assert.deepEqual(keep({ pick: 'riskiest', followUp: 7, author: 'robin' }), entry)
  assert.deepEqual(keep({ outcome: { result: 'wrong', day, gold: 30, note: 'x' } }).outcome, { result: 'wrong', day, gold: 0 })
  // A newer version's outcome was settled there, so it can't settle again here.
  assert.deepEqual(keep({ outcome: { result: 'splendid', gold: 90 } }).outcome, { result: 'unproven', day: '', gold: 0 })
  assert.deepEqual(tidyVerdicts({ since: day }), { days: {}, since: day })
  assert.deepEqual(tidyVerdicts({ since: 'soon' }), { days: {} })
})

test('the random pick is remembered, and only known evidence enters the rates', () => {
  const r = realm()
  for (const n of [1, 2, 3, 4]) r.merge(n, MONDAY, { hour: 9 - n + 5 })
  const slate = dailyBatches(r.game, r.game.batches)
  assert.equal(slate.offered[2].reason, 'random')
  for (const { batch, reason } of slate.offered) judgeBatch(r.game, batch.id, 'accept', { pick: reason })
  const picked = Object.values(r.game.verdicts.days).flat().filter((v) => v.pick)
  assert.deepEqual(picked.map((v) => v.id), [slate.offered[2].batch.id])

  // The batch nobody judged settles overnight, and Tuesday's work repairs both.
  const [light] = slate.extra
  r.go(MONDAY + 1)
  assert.equal(light.status, 'light_accept')
  r.merge(8, MONDAY + 1, { repairs: light.id })
  r.merge(9, MONDAY + 1, { repairs: picked[0].id, hour: 14 })
  const rates = (date) => (r.go(date), repairRates(r.game, { heard: () => r.heard }))
  assert.deepEqual(rates(MONDAY + 2), { light: { total: 0, repaired: 0 }, random: { total: 0, repaired: 0 } })
  assert.deepEqual(rates(THURSDAY), { light: { total: 1, repaired: 1 }, random: { total: 1, repaired: 1 } })
  // Tuesday's light accepts have no later work, so they held once the host answers.
  assert.deepEqual(rates(THURSDAY + 1).light, { total: 3, repaired: 1 })

  // Nothing is assumed about a batch the agent never sorted.
  r.merge(10, THURSDAY + 1, { sorted: false })
  assert.ok(batchNeedsSorting(r.game.batches.find((b) => b.id === id(10))))
  assert.equal(rates(20).light.total, 3)
})

test('a real problem in the random pick counts as needing repair', () => {
  const r = realm()
  r.merge(1, MONDAY)
  judgeBatch(r.game, id(1), 'problem', { followUp: 'task:fix', pick: 'random' })
  r.finish('task:fix', MONDAY + 1)
  r.go(THURSDAY)
  assert.deepEqual(repairRates(r.game).random, { total: 1, repaired: 1 })
})

test('a host is heard from under its own name', () => {
  const when = '2026-10-08T09:00:00+00:00'
  assert.equal(heardFrom({ lastSuccess: when, hosts: [] }, 'github'), Date.parse(when))
  assert.equal(heardFrom({ lastSuccess: when, hosts: [] }, 'azure'), 0, 'GitHub can’t answer for Azure DevOps')
  const hosts = [{ name: 'GitHub', lastSuccess: null }, { name: 'Azure DevOps', lastSuccess: when }]
  assert.equal(heardFrom({ lastSuccess: when, hosts }, 'github'), 0)
  assert.equal(heardFrom({ hosts }, 'azure'), Date.parse(when))
})
