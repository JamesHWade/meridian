import { settleBatches } from './batches.mjs'
import { dayBefore, dayEnd, dayOf, HOUR, isDay, midnightDay } from './calendar.mjs'
import { decrees } from './decrees.mjs'
import { countOn, date, estateTier, isEstate, level, works } from './game.mjs'
import { rules } from './rules.mjs'

// A turn is one real day, and it settles itself.
//
// `game.turn` numbers the day in play and `game.day` names it. The name stays
// empty until work lands, or the player plans or decrees something. When the
// day is over, a `turn` entry in the history keeps its plan, its decree and
// what it paid. Settling that entry again can only pay a difference, so late
// news, a restart or a second window never pays anything twice.
//
// The player can close the day before then. That writes the entry and pays it
// early, and `closed` says when. The day settles once more when it's over.

const earned = (game) => game.history.filter((e) => e.kind === 'complete')

// Days before the change keep the midnight they were counted by.
export const dayOn = (game, time) => (time < (game.dawn || 0) ? midnightDay(time) : dayOf(time))
export const dayFor = (game, e) => e.day || dayOn(game, e.time || 0)

export const isRecord = (e) => e.kind === 'turn' && !!e.day
const recordOf = (game, day) => game.history.find((e) => isRecord(e) && e.day === day)
// A clock that ran ahead can leave days that haven't happened. Look past them.
const lastDay = (game) => {
  const tomorrow = dayOf(Date.now() + 24 * HOUR)
  return game.history.reduce((last, e) => (isRecord(e) && e.day > last && e.day <= tomorrow ? e.day : last), '')
}
// A closed day stays in play until it's over. Nothing newer has a name yet.
const inPlay = (game) => {
  if (game.day) return game.day
  const day = lastDay(game)
  return day && recordOf(game, day).closed ? day : ''
}

// The day and turn that something belongs to. Nothing changes until `book`.
export function slotFor(game, time = Date.now()) {
  const today = dayOf()
  let day = dayOn(game, time)
  // Another computer's clock can run a little ahead of this one.
  const playing = inPlay(game)
  if (day > today) day = playing > today ? playing : today
  // What happens now belongs to the day in play, even after flying west.
  if (playing > today && time > Date.now() - HOUR) day = playing
  const { day: since = '', turn: old = 0 } = game.since || {}
  if (day < since) {
    if (old && game.turn === old) return { turn: old, day, before: true }
    const rec = game.history.find((e) => isRecord(e) && e.turn === old)
    return { turn: rec ? old : 0, day, before: true, rec }
  }
  if (day === game.day) return { turn: game.turn, day }
  if (game.day ? day > game.day : day > lastDay(game))
    return { turn: game.turn + (game.day ? 1 : 0), day, fresh: true }
  const rec = recordOf(game, day)
  if (rec) return { turn: rec.turn, day, rec }
  // Nothing was known of this day until now. It takes the number of the next.
  const [after] = game.history.filter((e) => isRecord(e) && e.day > day).sort((a, b) => (a.day < b.day ? -1 : 1))
  return { turn: after?.turn ?? game.turn, day, missed: true }
}

// Everything finished in one turn. Older entries know only their turn.
export const winsOf = (game, { turn, day }) =>
  earned(game).filter((e) => e.turn === turn && (!e.day || !day || e.day === day))

// An upkeep receipt carries the errand's id and when it was posted.
const finishes = (e, id) =>
  e.task === id || !!e.links?.includes(id) || (id.startsWith('errand:') && !!e.task?.startsWith(id + '@'))

export const planOf = (game, { rec, missed }) => (rec ? rec.plan || [] : missed ? [] : game.plan)
// A decree counts from the moment it was chosen.
export function decreeOn(game, { turn, rec, missed }, time = Date.now()) {
  const chosen = rec ? rec.decree : !missed && game.decree?.turn === turn ? game.decree : null
  return chosen && time >= (chosen.at || 0) ? chosen.id : ''
}

// Legacy pre-catch decrees (historical turn records without `tracked`/stake, or
// migrated open decrees flagged `legacy`) keep their bonus without applying new
// catch penalties retroactively.
function hasCatchRules(chosen, fromRecord) {
  if (!chosen || chosen.legacy) return false
  if (fromRecord) return !!(chosen.tracked || (Number.isFinite(chosen.stake) && chosen.stake > 0))
  return true
}

export function decreeCatchOn(game, { turn, rec, missed }, time = Date.now()) {
  const chosen = rec ? rec.decree : !missed && game.decree?.turn === turn ? game.decree : null
  return chosen && time >= (chosen.at || 0) && hasCatchRules(chosen, !!rec) ? chosen.id : ''
}

function newRecord(game, { turn, day }, details = {}) {
  const rec = { kind: 'turn', title: date({ turn }), time: dayEnd(day), turn, day, gold: 0, tribute: 0, bonus: 0, full: false, radiant: false, plan: [], owed: true, ...details }
  game.history.unshift(rec)
  return rec
}

// The day is over. Write down what it held, and carry the rest of the plan.
export function turnOver(game) {
  if (!game.day) return null
  const { turn, day, plan, decree, entry } = game
  const stake = decree?.turn === turn && Number.isFinite(decree.stake) && decree.stake > 0 ? decree.stake : 0
  const legacy = decree?.turn === turn && !!decree.legacy
  const rec = newRecord(game, { turn, day }, {
    plan: [...plan],
    ...(decree?.turn === turn
      ? {
          decree: {
            id: decree.id,
            at: decree.at || 0,
            ...(stake ? { stake } : {}),
            ...(legacy ? {} : { tracked: true }),
          },
        }
      : {}),
    ...(entry?.day === day && entry.text ? { note: entry.text } : {}),
  })
  const wins = winsOf(game, rec)
  game.plan = plan.filter((id) => !wins.some((e) => finishes(e, id))).slice(0, 3)
  for (const [id, e] of Object.entries(game.errands || {})) if (e.done) delete game.errands[id]
  delete game.entry
  game.turn++
  game.day = ''
  return rec
}

// Turn the page once the day in play has passed.
export function roll(game) {
  const today = dayOf()
  settleBatches(game, today)
  if (!game.day || game.day === today) return null
  // No journey gains more than a day. The clock was wrong, so start from here.
  if (game.day > dayOf(Date.now() + 24 * HOUR)) game.day = today
  return game.day < today ? turnOver(game) : null
}

// Make sure the right day is in play for something that counts.
export function book(game, time = Date.now()) {
  const slot = slotFor(game, time)
  if (slot.before) {
    // An older save still has its last long turn open. It stretches to fit.
    if (game.since.turn && game.turn === game.since.turn && (!game.day || game.day < slot.day)) game.day = slot.day
  } else if (slot.fresh) {
    if (game.day) turnOver(game)
    game.day = slot.day
  } else if (slot.missed) slot.rec = newRecord(game, slot)
  if (slot.rec) slot.rec.owed = true
  return slot
}

// Work found late may finish something that has since been carried over.
export function strike(game, slot, e) {
  if (slot.rec) game.plan = game.plan.filter((id) => !finishes(e, id))
}

// How the mapped cities stood. A settled day keeps what it was settled with, so
// a raid that ends or a city that joins the map later can't pay it again. Only
// late work changes that, by lighting its own city.
function standingAt(game, slot, lights, postures) {
  if (slot.rec?.stood) {
    // Pulling other people's commits is not a visit.
    const visited = new Set(winsOf(game, slot).filter((e) => e.errand !== 'behind').map((e) => e.project))
    return Object.entries(slot.rec.stood).map(([id, [stage, posture]]) => ({
      id,
      stage: visited.has(id) && stage !== 'resting' ? 'lit' : stage,
      posture,
    }))
  }
  const cozy = game.peril === 'cozy'
  const cityPins = game.pins
    .flat()
    .filter((id) => id && lights?.has(id))
    .map((id) => ({ id, stage: lights.get(id).stage, posture: cozy ? 'calm' : postures?.get(id)?.state || 'calm' }))
  const seen = new Set(cityPins.map((c) => c.id))
  const estatePins = (game.athenaeumPins || [])
    .filter((id) => id && !seen.has(id) && lights?.has(id))
    .map((id) => ({
      id,
      stage: lights.get(id).stage,
      posture: 'calm',
      estate: true,
      tier: lights.get(id).tier,
    }))
  return [...cityPins, ...estatePins]
}

function rawTributeCities(game, lights, postures, slot) {
  const past = slot.rec && !slot.before
  return standingAt(game, slot, lights, postures).map(({ id, stage, posture, estate, tier }) => {
    const isEst = estate || !!lights?.get(id)?.estate || isEstate(game, id)
    let full
    if (isEst) {
      const stageTier = tier ?? lights?.get(id)?.tier ?? estateTier(game, id, past ? slot.day : '')
      full = rules.tributeBase + stageTier
    } else {
      const height = level(game, id, past ? (e) => dayFor(game, e) <= slot.day : undefined)
      full = rules.tributeBase + Math.min(rules.tributeMost, height)
    }
    let gold = stage === 'lit' ? full : stage === 'fading' ? Math.ceil(full / 2) : 0
    if (!isEst) {
      if (posture === 'besieged' || posture === 'raided') gold = 0
      else if (posture === 'strained' && stage === 'lit') gold = Math.ceil(full / 2)
    }
    return { id, stage, posture, gold, ...(isEst ? { estate: true } : {}) }
  })
}

function radiantOf(cities) {
  const awake = cities.filter((c) => c.stage !== 'resting')
  return (
    awake.length >= 6 &&
    awake.every((c) => c.stage === 'lit' && c.posture !== 'besieged' && c.posture !== 'raided')
  )
}

function applyTributeCatch(rawCities, activeDecree, keptId) {
  let cities = rawCities
  let radiant = radiantOf(rawCities)
  if (activeDecree === 'lamps') {
    cities = rawCities.map((c) => {
      if (c.stage === 'lit' && c.gold > 0) {
        const next = Math.ceil(c.gold / 2)
        return { ...c, gold: next, decreeCut: c.gold - next }
      }
      return c
    })
  } else if (activeDecree === 'focus') {
    cities = rawCities.map((c) =>
      c.id === keptId
        ? c
        : { ...c, gold: 0, ...(c.gold > 0 ? { decreeCut: c.gold, heldByDecree: 'focus' } : {}) },
    )
    if (cities.some((c) => c.heldByDecree)) radiant = false
  }
  return { cities, radiant }
}

// Estimate today's tribute losses under Night of Lanterns and One Great Work
// assuming the player finishes work today.
export function tributeForecast(game, lights, postures = null, focusProject = '') {
  if (!lights) return { plain: 0, lampsLoss: 0, focusLoss: 0 }
  const rawCities = rawTributeCities(game, lights, postures, slotFor(game))
  const baseRadiant = radiantOf(rawCities)
  const baseSum = rawCities.reduce((total, c) => total + c.gold, 0)
  const plain = Math.round(baseSum * (baseRadiant ? rules.radiant : 1))
  const lampsRes = applyTributeCatch(rawCities, 'lamps', '')
  const lampsGold = Math.round(
    lampsRes.cities.reduce((total, c) => total + c.gold, 0) * (lampsRes.radiant ? rules.radiant : 1),
  )
  const preferred =
    (focusProject && rawCities.find((c) => c.id === focusProject)?.id) ||
    [...rawCities].sort((a, b) => b.gold - a.gold || a.id.localeCompare(b.id))[0]?.id ||
    ''
  const focusRes = applyTributeCatch(rawCities, 'focus', preferred)
  const focusGold = Math.round(
    focusRes.cities.reduce((total, c) => total + c.gold, 0) * (focusRes.radiant ? rules.radiant : 1),
  )
  return {
    plain,
    lampsLoss: Math.max(0, plain - lampsGold),
    focusLoss: Math.max(0, plain - focusGold),
  }
}

// Lit cities and Estates send tribute when a day ends. Mist stops the caravans
// but takes nothing away. In standard peril mode, a besieged or raided city also
// halts tribute until defended, and a strained city sends half. A day with
// nothing finished in it has nothing to celebrate.
export function tribute(game, lights, postures = null, slot = slotFor(game)) {
  const wins = winsOf(game, slot)
  const rawCities = rawTributeCities(game, lights, postures, slot)
  const baseRadiant = radiantOf(rawCities)
  const baseSum = rawCities.reduce((total, c) => total + c.gold, 0)
  const worked = wins.length > 0
  // Turns could once end several times a day. That tribute counts too.
  const came = game.history
    .filter((e) => e.kind === 'turn' && e !== slot.rec && e.tribute && dayFor(game, e) === slot.day)
    .reduce((total, e) => total + e.tribute, 0)
  const baseGold = worked ? Math.max(0, Math.round(baseSum * (baseRadiant ? rules.radiant : 1)) - came) : 0

  const activeDecree = decreeCatchOn(game, slot)
  let keptId = ''
  if (activeDecree === 'focus' && worked) {
    const counts = new Map()
    for (const e of wins) if (e.project) counts.set(e.project, (counts.get(e.project) || 0) + 1)
    const workedCities = rawCities
      .filter((c) => counts.has(c.id))
      .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0) || b.gold - a.gold || a.id.localeCompare(b.id))
    keptId = workedCities[0]?.id || ''
  }
  const { cities, radiant } = worked
    ? applyTributeCatch(rawCities, activeDecree, keptId)
    : { cities: rawCities, radiant: baseRadiant }
  const sum = cities.reduce((total, c) => total + c.gold, 0)
  const gold = worked ? Math.max(0, Math.round(sum * (radiant ? rules.radiant : 1)) - came) : 0
  const foregone = worked ? Math.max(0, baseGold - gold) : 0
  return { cities, radiant, worked, gold, foregone }
}

// What a day's decree earned and gave up, for the close-the-day screen and morning report.
export function decreeSummary(game, slot = slotFor(game), { lights = null, postures = null, tributeForegone = null } = {}) {
  const chosen = slot.rec ? slot.rec.decree : !slot.missed && game.decree?.turn === slot.turn ? game.decree : null
  if (!chosen || !decrees[chosen.id]) return null
  const id = chosen.id
  const dayEvents = game.history.filter((e) => e.turn === slot.turn && (!e.day || !slot.day || e.day === slot.day))
  const wins = dayEvents.filter((e) => e.kind === 'complete')
  const matches = (e) => !e.decree || e.decree === id
  const eventGain = dayEvents.reduce(
    (sum, e) => sum + (matches(e) && Number.isFinite(e.decreeGain) ? e.decreeGain : 0),
    0,
  )
  const eventCost = dayEvents.reduce(
    (sum, e) => sum + (matches(e) && Number.isFinite(e.decreeCost) ? e.decreeCost : 0),
    0,
  )
  const pausedTasks = id === 'bulwark' ? wins.filter((e) => e.pausedWonder).length : 0
  const stake = Number.isFinite(chosen.stake) && chosen.stake > 0 ? chosen.stake : 0
  const plan = planOf(game, slot)
  const done = plan.filter((tid) => wins.some((e) => finishes(e, tid)))
  const full = !!(slot.rec?.full || (plan.length >= 3 && done.length >= 3))
  const wagerGain = id === 'wager' && full ? rules.wager : 0
  // Local teammate verdicts stay out of history/Chronicle, so include any
  // Hear the Court bonus recorded on them in the local verdict ledger.
  const ledgerDay =
    id === 'court' && slot.day && Array.isArray(game.verdicts?.days?.[slot.day])
      ? game.verdicts.days[slot.day]
      : []
  const teammateCourtGain = ledgerDay.reduce((sum, v) => {
    if (!v?.teammate) return sum
    if (v.decree === 'court' && Number.isFinite(v.decreeGain) && v.decreeGain > 0) return sum + v.decreeGain
    if (!v.decree && Number.isFinite(v.gold) && v.gold > rules.verdict) return sum + (v.gold - rules.verdict)
    return sum
  }, 0)
  const earned = Math.max(
    eventGain + teammateCourtGain + wagerGain,
    slot.rec?.settled && Number.isFinite(chosen.earned) ? chosen.earned : 0,
  )

  let tributeCost = 0
  let tributePending = false
  if (id === 'lamps' || id === 'focus') {
    if (tributeForegone != null) {
      tributeCost = tributeForegone
    } else if (slot.rec?.settled && !slot.rec.owed && Number.isFinite(chosen.tributeCost)) {
      tributeCost = chosen.tributeCost
    } else if (lights) {
      tributeCost = tribute(game, lights, postures, slot).foregone
    } else if (wins.length > 0) {
      tributePending = true
    }
  }
  const risingWonders = Number.isInteger(chosen.rising) ? chosen.rising : works(game).length
  const tracked = hasCatchRules(chosen, !!slot.rec)
  const gaveUp = eventCost + stake + tributeCost
  const net = earned - gaveUp
  return {
    id,
    name: decrees[id].name,
    icon: decrees[id].icon,
    day: slot.day,
    earned,
    gaveUp,
    net,
    stake,
    tributeCost,
    tributePending,
    pausedTasks,
    risingWonders,
    tracked,
    worked: wins.length > 0,
  }
}

// What a day is due: a bonus for its full plan, and tribute.
export function due(game, slot = slotFor(game), { lights = null, postures = null } = {}) {
  const wins = winsOf(game, slot)
  const plan = planOf(game, slot)
  const done = plan.filter((id) => wins.some((e) => finishes(e, id)))
  const full = plan.length >= 3 && done.length >= 3
  const wager = full && decreeOn(game, slot) === 'wager' ? rules.wager : 0
  return {
    done,
    full,
    gold: full ? rules.fullPlan + countOn(game, 2, slot.day) * rules.treasury + wager : 0,
    tribute: tribute(game, lights, postures, slot),
  }
}

// Pay every finished day what it's still due, oldest first. `standing` says how
// the cities stood when a day ended, or nothing while that isn't known yet.
export function settleDays(game, standing) {
  settleBatches(game, slotFor(game).day)
  const paid = []
  const early = (rec) => !!rec.closed && rec.day >= dayOf()
  const owed = game.history
    .filter((e) => isRecord(e) && e.owed && !(early(e) && e.settled))
    .sort((a, b) => (a.day < b.day ? -1 : 1))
  for (const rec of owed) {
    const seen = rec.stood ? {} : standing(rec.day)
    const { done, full, gold, tribute: sent } = due(game, { turn: rec.turn, day: rec.day, rec }, seen || {})
    // Nothing already paid is ever taken back.
    const bonus = Math.max(0, gold - rec.bonus)
    const caravans = Math.max(0, sent.gold - rec.tribute)
    const late = !!rec.settled
    rec.bonus += bonus
    rec.tribute += caravans
    rec.full ||= full
    rec.radiant ||= sent.worked && sent.radiant
    rec.title = `${date({ turn: rec.turn })} · ${rec.plan?.length ? `${done.length} of ${rec.plan.length} planned tasks finished` : `${winsOf(game, rec).length || 'Nothing'} finished`}`
    game.gold += bonus + caravans
    if (!late) rec.gold += bonus + caravans
    else if (bonus + caravans)
      game.history.unshift({ kind: 'late', title: 'Late news settled', time: Date.now(), turn: rec.turn, day: rec.day, gold: bonus + caravans, tribute: caravans })
    if (seen) {
      // A day closed early can still change, so it's owed one more look.
      if (!early(rec)) {
        rec.stood ||= Object.fromEntries(sent.cities.map((c) => [c.id, [c.stage, c.posture]]))
        delete rec.owed
      }
      // Which cities sent what, for the morning report. A later difference has
      // an entry of its own.
      rec.sent ||= Object.fromEntries(sent.cities.filter((c) => c.gold && sent.gold).map((c) => [c.id, c.gold]))
      rec.settled = true
    }
    if (rec.decree && decrees[rec.decree.id]) {
      const summary = decreeSummary(game, { turn: rec.turn, day: rec.day, rec }, {
        ...(seen || {}),
        ...(seen ? { tributeForegone: sent.foregone } : {}),
      })
      if (summary?.tracked) {
        rec.decree.earned = summary.earned
        rec.decree.cost = summary.gaveUp
        if (seen) rec.decree.tributeCost = sent.foregone
        rec.decree.paused = summary.pausedTasks
        rec.decree.rising = summary.risingWonders
        rec.decree.tracked = true
      }
    }
    paid.push({ rec, late, bonus, caravans, cities: sent.cities })
  }
  return paid
}

// The closed day, until 4 a.m. brings the next one.
export function closedDay(game) {
  const { rec } = slotFor(game)
  return !game.day && rec?.closed ? rec : null
}
export const closable = (game) => !!game.day && slotFor(game).day === game.day
// End the day now and pay it. Leaving it open pays the same.
export function closeDay(game, standing) {
  if (!closable(game)) return null
  const rec = turnOver(game)
  rec.time = rec.closed = Date.now()
  settleDays(game, standing)
  return rec
}
// The day's Chronicle entry. Once the day has its turn, the turn keeps it. Until
// then an empty one is kept too, because clearing Hartley's draft is a choice.
export function jot(game, day, text) {
  const rec = recordOf(game, day)
  if (rec) {
    if (text) rec.note = text
    else delete rec.note
  } else game.entry = { day, text }
}

// Older saves have one long turn open. Close it once, then count by days.
export function adoptDays(game) {
  if (isDay(game.since?.day)) {
    if (!isDay(game.day)) game.day = ''
    return
  }
  const worked = earned(game).filter((e) => e.turn === game.turn && Number.isFinite(e.time))
  game.dawn = Date.now()
  game.since = { day: dayOf(), turn: game.turn }
  game.day = worked.length ? midnightDay(Math.max(...worked.map((e) => e.time))) : ''
}

// The morning report starts with an older save's last day of work. See
// morning.mjs for what `rise` holds.
export function adoptMorning(game) {
  const { rise } = game
  const amounts = (w) => Array.isArray(w) && w.length === 2 && w.every(Number.isFinite)
  const whole = (r) =>
    r && typeof r.read === 'string' && Number.isInteger(r.mark) && r.mark >= 0 && Object.values(r.waiting || {}).every(amounts)
  if (whole(rise) && (!rise.was || whole(rise.was))) return
  const today = dayOf()
  const worked = earned(game).map((e) => dayFor(game, e)).filter((day) => day < today)
  const last = worked.sort().at(-1) || dayBefore(today)
  game.rise = game.history.length ? { read: dayBefore(last), mark: game.history.length } : { read: '', mark: 0 }
}
