// What a day at the review desk pays.
//
// The day's third verdict makes the day, and the day pays once. Verdicts after
// that are welcome and pay nothing. Nobody is paid more for saying yes, for
// finding a problem or for turning out to be right, so the only reason to read
// closely is to get it right.
//
// When fewer than three batches merge, judging all of them makes the day too.
// More could merge until the day is over, so that is settled the next morning.
//
// The Chronicle holds the payment, and that entry is how the game knows the day
// has been paid.

import { DAY_VERDICTS, decreeForDay, verdictsOnDay } from './batches.mjs'
import { dayPay } from './breakthrough-rules.mjs'
import { dayAfter, daysAfter, dayStart } from './calendar.mjs'
import { rules } from './rules.mjs'
import { isRecord, slotFor } from './turns.mjs'

// How long a short day can wait for a code host to answer.
const WAIT_DAYS = 7

const payment = (game, day) => (game.history || []).find((e) => e.kind === 'made' && e.day === day)
export const isMade = (game, day = slotFor(game).day) => !!payment(game, day)

const inOrder = (game, day) => verdictsOnDay(game, day).sort((a, b) => a.at - b.at)
// The desk used to pay for each verdict instead. Those keep what they were
// promised, and a verdict from now on is saved with a promise of nothing.
const paysForDay = (v) => v?.share === 0

// Was everything that merged on a day judged, with fewer than three verdicts?
function judgedAll(game, day, given) {
  const last = given.at(-1)
  if (!last || given.length >= DAY_VERDICTS || !paysForDay(last)) return false
  const merged = (game.batches || []).filter((b) => b.day === day)
  // Teammates' changes never enter the save, so the verdict says if more waited.
  return merged.length ? merged.every((b) => b.status === 'judged') : !!last.clear
}

// A day is complete only once every host with work that week has answered since.
function allHeard(game, day, heard) {
  const week = daysAfter(day, -WAIT_DAYS)
  const hosts = new Set((game.batches || []).filter((b) => b.day > week).map((b) => b.host || 'github'))
  for (const v of verdictsOnDay(game, day)) for (const key of v.prs || []) hosts.add(key.split(':')[0])
  return hosts.size > 0 && [...hosts].every((host) => heard(host) >= dayStart(dayAfter(day)))
}

function makes(game, day, today, heard) {
  const given = inOrder(game, day)
  if (given.length >= DAY_VERDICTS) return paysForDay(given[DAY_VERDICTS - 1])
  return day < today && judgedAll(game, day, given) && allHeard(game, day, heard)
}

// Pay every day that has been made and not paid yet. `heard` says when a code
// host last answered in full. Returns the Chronicle entries it added.
export function payDays(game, { day = slotFor(game).day, heard = () => 0, now = Date.now() } = {}) {
  const paid = []
  for (const on of Object.keys(game.verdicts?.days || {}).sort()) {
    if (on > day || daysAfter(on, WAIT_DAYS) < day || isMade(game, on) || !makes(game, on, day, heard)) continue
    const court = decreeForDay(game, on, now) === 'court' ? rules.court : 0
    const gold = dayPay(game, on) + court
    const entry = {
      kind: 'made',
      title: 'A day made at the review desk',
      gold,
      time: now,
      turn: game.history.find((e) => isRecord(e) && e.day === on)?.turn ?? slotFor(game).turn,
      day: on,
      ...(court ? { decree: 'court', decreeGain: court } : {}),
    }
    game.history.unshift(entry)
    game.gold = (game.gold || 0) + gold
    paid.push(entry)
  }
  return paid
}

// What the desk can say about a day so far: what making it pays, and what it has
// `paid`. `short` means it will be made in the morning if nothing else merges.
export function dayOutlook(game, day = slotFor(game).day, now = Date.now()) {
  const given = inOrder(game, day)
  const made = payment(game, day)
  return {
    gold: dayPay(game, day) + (decreeForDay(game, day, now) === 'court' ? rules.court : 0),
    given: given.length,
    made: !!made,
    paid: made?.gold || 0,
    short: !made && judgedAll(game, day, given),
  }
}
