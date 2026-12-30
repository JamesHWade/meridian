// What became of each verdict.
//
// On the third morning after a verdict, the game looks at what happened to the
// work since. A verdict that held up pays the larger share, once. One that
// didn't pays nothing more and takes nothing back. The outcome is saved beside
// the verdict in `game.verdicts`, and everything else reads it from there.
//
// The share follows the player's usual day when the save can prove the verdict.
// When it rests on the player's word, it pays the least a share can.
//
// Missing evidence never pays. The game waits up to a week for it, then leaves
// the verdict with what it already paid and says what was missing.

import { DAILY_VERDICT_CAP, ensureVerdicts, findBatch, judgedDayOf, verdictsOnDay } from './batches.mjs'
import { heldShare } from './breakthrough-rules.mjs'
import { daysAfter, dayStart } from './calendar.mjs'
import { activeRepairsOfBatch, batchNeedsSorting, batchOrderBefore, dailyAgentEnabled, repairsOfBatch } from './daily-agent.mjs'
import { rules } from './rules.mjs'
import { dayFor, slotFor } from './turns.mjs'

export const HOLD_DAYS = 3
export const WAIT_DAYS = 7

const readyOn = (given) => daysAfter(given, HOLD_DAYS)
const lateOn = (given) => daysAfter(given, WAIT_DAYS)

// Days whose verdicts are old enough to settle. Any that had already had their
// week when this save began to follow them stay unknown for good.
function daysOf(game, day) {
  const since = game.verdicts?.since || day
  const given = new Set(Object.keys(game.verdicts?.days || {}))
  for (const b of game.batches || []) if (b?.status === 'judged') given.add(judgedDayOf(game, b))
  return [...given].filter((d) => readyOn(d) <= day && lateOn(d) > since).sort()
}
// Only the first three verdicts of a day pay, so only those are followed.
const followedOn = (game, given) =>
  verdictsOnDay(game, given).sort((a, b) => a.at - b.at).slice(0, DAILY_VERDICT_CAP)

// Did later work in the same project have to repair this batch? "No repair
// linked" says something only once the daily agent has sorted all of that work,
// and the host has answered since the last of it could have merged.
function repairEvidence(batch, near, ready, heard) {
  const soon = near.filter((b) => b.project === batch.project && b.day < ready)
  if (activeRepairsOfBatch({ batches: soon }, batch.id).length) return { result: 'wrong' }
  const disputed = repairsOfBatch({ batches: soon }, batch.id).length > 0
  if (soon.some((b) => batchOrderBefore(batch, b) && batchNeedsSorting(b))) return { why: 'unsorted', disputed }
  if (!(heard(batch.host) >= dayStart(ready))) return { why: 'unheard', disputed }
  return { result: 'held', disputed }
}

// The day a task was finished, unless it has been reopened since. This reads
// the Chronicle, so a task that was archived or deleted can't pass for done.
function finishedOn(game, ids) {
  const steps = game.history.filter(
    (e) => ['complete', 'repeat', 'reopen'].includes(e.kind) && (ids.includes(e.task) || e.links?.some((id) => ids.includes(id))),
  )
  const last = steps.reduce((a, b) => (!a || b.time > a.time ? b : a), null)
  return last && last.kind !== 'reopen' ? dayFor(game, last) : ''
}

function followUpEvidence(game, v, given, day) {
  // Older saves named the batch on the task, but not the task on the verdict.
  const ids = v.followUp
    ? [v.followUp]
    : Object.entries(game.copies || {}).filter(([, t]) => t?.followupOf === v.id).map(([id]) => id)
  if (!ids.length) return { why: 'no-followup', final: true }
  const done = finishedOn(game, ids)
  // Today isn't over, and the task could still be reopened.
  return done && done < day && done < lateOn(given) ? { result: 'held' } : { why: 'unfinished' }
}

// What the save can prove about a verdict so far. Without a `result`, `why`
// names what is missing and `ask` says the player can supply it.
function evidence(game, v, given, { day, heard = () => 0 }) {
  // The daily agent never sees a teammate's change, so only the player can say.
  if (v.teammate) return { why: 'unanswered', ask: true }
  if (v.verdict === 'problem') return followUpEvidence(game, v, given, day)
  const batch = findBatch(game, v.id)
  const found = batch ? repairEvidence(batch, game.batches, readyOn(given), heard) : {}
  const on = batch && dailyAgentEnabled(game)
  if (found.result === 'wrong' || (on && !(found.result && found.disputed))) return found
  // Disputing a link is the player's word. Without the agent, it's all there is.
  return found.disputed ? { result: 'held', by: 'player' } : { why: 'unanswered', ask: true }
}

// What the desk can promise for a verdict given on `day`, if it turns out right.
// Nothing but the player's word can settle a teammate's change, or, with the
// daily agent off, an accept.
export const promised = (game, batch, day = slotFor(game).day) => ({
  share: batch.teammate ? rules.verdictHeld : heldShare(game, day),
  provable: dailyAgentEnabled(game),
})

function write(game, v, given, day, result, { by, why } = {}) {
  const gold = result !== 'held' ? 0 : by ? rules.verdictHeld : v.share || heldShare(game, given)
  v.outcome = {
    result,
    day,
    gold,
    ...(by ? { by } : {}),
    ...(result === 'unproven' ? { why } : {}),
  }
  // Batches judged before the ledger existed join it here.
  const list = (game.verdicts.days[given] ||= [])
  if (!list.includes(v)) list.push(v)
  game.gold = (game.gold || 0) + gold
}

// Settle every verdict whose evidence is in, and give up on those that have had
// their week. `heard` says when a host last answered in full. An outcome is
// final, except that "wrong" rests on a repair link and falls with it.
export function settleVerdicts(game, { day = slotFor(game).day, heard } = {}) {
  const ledger = ensureVerdicts(game)
  // The day it began is worth saving too, or a later load would begin again.
  let changed = !ledger.since
  ledger.since ||= day
  const settled = []
  for (const given of daysOf(game, day))
    for (const v of followedOn(game, given)) {
      const was = v.outcome
      if (was && (was.result !== 'wrong' || was.by)) continue
      const found = evidence(game, v, given, { day, heard })
      if (was && found.result === 'wrong') continue
      delete v.outcome
      const result = found.result || (found.final || lateOn(given) <= day ? 'unproven' : '')
      if (result) {
        write(game, v, given, day, result, found)
        settled.push(v)
      }
      changed ||= !!was || !!result
    }
  return { settled, changed }
}

// Verdicts still open on the third morning or later.
function openOn(game, day, options = {}) {
  return daysOf(game, day)
    .filter((given) => lateOn(given) > day)
    .flatMap((given) =>
      followedOn(game, given)
        .filter((v) => !v.outcome)
        .map((v) => ({ v, given, found: evidence(game, v, given, { day, ...options }) })),
    )
}
export const waitingVerdicts = (game, { day = slotFor(game).day, heard } = {}) =>
  openOn(game, day, { heard })
    .filter(({ found }) => !found.ask && !found.result)
    .map(({ v, given, found }) => ({ ...v, given, why: found.why }))

// The player's answer, when nothing else can say whether a verdict held up.
export function answerVerdict(game, id, heldUp, { day = slotFor(game).day } = {}) {
  const open = openOn(game, day).find(({ v, found }) => v.id === id && found.ask)
  if (!open) return null
  ensureVerdicts(game)
  write(game, open.v, open.given, day, heldUp ? 'held' : 'wrong', { by: 'player' })
  return open.v
}

// What the morning report has to tell: outcomes nobody has read yet, or those
// told in the report of the day in `told`, and the questions still open.
export function verdictNews(game, { day = slotFor(game).day, told = '' } = {}) {
  const settled = Object.entries(game.verdicts?.days || {})
    .flatMap(([given, list]) => list.filter((v) => v.outcome && (v.outcome.told || '') === told).map((v) => ({ ...v, given })))
    .sort((a, b) => (a.given < b.given ? -1 : a.given > b.given ? 1 : a.at - b.at))
  return {
    settled,
    asks: openOn(game, day).filter(({ found }) => found.ask).map(({ v, given }) => ({ ...v, given })),
    gold: settled.reduce((sum, v) => sum + v.outcome.gold, 0),
  }
}
export function tellVerdicts(game, day) {
  for (const v of Object.values(game.verdicts?.days || {}).flat()) if (v.outcome && !v.outcome.told) v.outcome.told = day
}

// How often work the player didn't choose to look at needed repair: batches
// nobody judged, and the daily random pick. Only what the evidence settles
// counts, and a random pick from an older save isn't known to be one.
export function repairRates(game, { day = slotFor(game).day, heard = () => 0 } = {}) {
  const light = { total: 0, repaired: 0 }
  const random = { total: 0, repaired: 0 }
  const cities = Map.groupBy(game.batches || [], (b) => b.project)
  for (const b of game.batches || []) {
    if (b.status !== 'light_accept' || batchNeedsSorting(b) || readyOn(b.day) > day) continue
    const { result } = repairEvidence(b, cities.get(b.project), readyOn(b.day), heard)
    if (!result) continue
    light.total++
    if (result === 'wrong') light.repaired++
  }
  for (const v of Object.values(game.verdicts?.days || {}).flat()) {
    if (v.pick !== 'random' || !['held', 'wrong'].includes(v.outcome?.result)) continue
    random.total++
    // A real problem needed repair, and so did an accept that was wrong.
    if ((v.verdict === 'problem') === (v.outcome.result === 'held')) random.repaired++
  }
  return { light, random }
}
