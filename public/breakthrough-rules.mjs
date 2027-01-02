// Pure gameplay rules for Meridian's history-of-science breakthroughs (#76, #96, #97, #99).
//
// Pacing:
// - One breakthrough is in progress at a time; switching keeps all progress.
// - Each breakthrough takes 12 internal units (4 working days at 3 units/day).
//   The UI always displays remaining time in days, never in points.
// - A working day counts once regardless of how many projects the player runs.
// - Each verdict that held up advances the active breakthrough by +1 unit (~1/3 day).
// - Each breakthrough's Spark (one kind of real work, earned without the daily
//   agent) moves it a third of the way (+4 units), once.
// - The next morning after completion, an optional question about the story
//   gives +1 unit on a right answer; a wrong answer reveals the right one and
//   costs nothing.
// - Gold can never buy breakthrough progress. Missed days cost nothing.

import { compareBatchRisk, heldVerdicts, tidyVerdicts } from './batches.mjs'
import { catalog, LIVE_UNLOCKS } from './breakthroughs.mjs'
import { dayBefore, isDay, today } from './calendar.mjs'
import { rules } from './rules.mjs'
import { num } from './say.mjs'
import { dayFor, slotFor } from './turns.mjs'

export const GOAL = 12
export const DAY_STEP = 3
export const SPARK_STEP = 4
export const VERDICT_STEP = 1
export const QUIZ_STEP = 1
export const DEED_SET_NEED = 4

export const PURCHASE_UNLOCKS = {
  fresh_decrees: { ratio: 0.18, min: 10, maxPerDay: 4, label: 'Draw fresh decrees' },
  fourth_plan_slot: { ratio: 0.22, min: 10, maxPerDay: 1, label: 'Open a fourth plan slot' },
  extra_dispatch_build: { ratio: 0.22, min: 10, maxPerDay: 3, label: 'Open one more build slot' },
}

const VALID_UNLOCK_IDS = new Set([...LIVE_UNLOCKS, ...catalog.breakthroughs.map((b) => b.unlock.id)])

// Display progress strictly in working days, never points (#96).
export function daysRemainingText(progress = 0) {
  const done = Math.max(0, Math.min(GOAL, Number(progress) || 0))
  const left = GOAL - done
  if (left <= 0) return 'Complete'
  if (left <= 2) return 'Less than a day left'
  if (left === 3) return 'About 1 day left'
  if (left <= 5) return 'About 2 days left'
  if (left === 6) return '2 days left'
  if (left <= 8) return 'About 3 days left'
  if (left === 9) return '3 days left'
  if (left <= 11) return 'About 4 days left'
  return 'About 4 working days'
}

export function progressFraction(progress = 0) {
  return Math.max(0, Math.min(1, (Number(progress) || 0) / GOAL))
}

function defaultState() {
  return {
    active: '',
    startedDay: '',
    banked: 0,
    progress: {},
    sparked: {},
    completed: {},
    quizzes: {},
    creditedDays: [],
    // Only read now. Verdicts credited since keep the mark on their outcome.
    creditedVerdicts: [],
    purchases: { day: '', items: [] },
    swapped: { day: '', batchIds: [], lastRiskiestDay: '' },
    rerolledDecrees: { day: '', excluded: [], offers: [] },
  }
}

// Normalize saved breakthrough state cleanly so older saves (which lack
// `game.breakthroughs` entirely) start with valid defaults and never lose data.
export function tidyBreakthroughs(raw) {
  const base = defaultState()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  if (typeof raw.active === 'string' && raw.active.length <= 120) base.active = raw.active
  if (isDay(raw.startedDay)) base.startedDay = raw.startedDay
  if (Number.isInteger(raw.banked) && raw.banked > 0) base.banked = Math.min(GOAL - 1, raw.banked)

  if (raw.progress && typeof raw.progress === 'object' && !Array.isArray(raw.progress)) {
    for (const [id, val] of Object.entries(raw.progress)) {
      if (typeof id === 'string' && id && Number.isFinite(val) && val > 0) {
        base.progress[id] = Math.min(GOAL, Math.round(val))
      }
    }
  }
  if (raw.sparked && typeof raw.sparked === 'object' && !Array.isArray(raw.sparked)) {
    for (const [id, val] of Object.entries(raw.sparked)) {
      if (typeof id === 'string' && id && val) {
        base.sparked[id] = isDay(val) ? val : true
      }
    }
  }
  if (raw.completed && typeof raw.completed === 'object' && !Array.isArray(raw.completed)) {
    for (const [id, rec] of Object.entries(raw.completed)) {
      if (!id || !rec || typeof rec !== 'object' || Array.isArray(rec)) continue
      base.completed[id] = {
        day: isDay(rec.day) ? rec.day : '',
        turn: Number.isInteger(rec.turn) && rec.turn >= 1 ? rec.turn : 1,
        time: Number.isFinite(rec.time) && rec.time > 0 ? rec.time : 0,
        seen: !!rec.seen,
        ...(typeof rec.unlock === 'string' && VALID_UNLOCK_IDS.has(rec.unlock) ? { unlock: rec.unlock } : {}),
        ...(typeof rec.set === 'string' && rec.set ? { set: rec.set } : {}),
        ...(typeof rec.title === 'string' && rec.title ? { title: rec.title.slice(0, 120) } : {}),
      }
    }
  }
  if (raw.quizzes && typeof raw.quizzes === 'object' && !Array.isArray(raw.quizzes)) {
    for (const [id, rec] of Object.entries(raw.quizzes)) {
      if (!id || !rec || typeof rec !== 'object' || Array.isArray(rec)) continue
      base.quizzes[id] = {
        day: isDay(rec.day) ? rec.day : '',
        choice: Number.isInteger(rec.choice) ? rec.choice : -1,
        correct: !!rec.correct,
        skipped: !!rec.skipped,
        bonus: Number.isInteger(rec.bonus) && rec.bonus >= 0 ? Math.min(QUIZ_STEP, rec.bonus) : 0,
      }
    }
  }
  if (Array.isArray(raw.creditedDays)) {
    base.creditedDays = [...new Set(raw.creditedDays.filter(isDay))].sort()
  }
  if (Array.isArray(raw.creditedVerdicts)) {
    base.creditedVerdicts = [...new Set(raw.creditedVerdicts.filter((x) => typeof x === 'string' && x))]
  }
  if (raw.purchases && typeof raw.purchases === 'object' && !Array.isArray(raw.purchases)) {
    const pday = isDay(raw.purchases.day) ? raw.purchases.day : ''
    const items = Array.isArray(raw.purchases.items)
      ? raw.purchases.items
          .filter(
            (it) =>
              it &&
              typeof it === 'object' &&
              Object.hasOwn(PURCHASE_UNLOCKS, it.kind) &&
              Number.isFinite(it.gold) &&
              it.gold >= 0,
          )
          .map((it) => ({
            id: typeof it.id === 'string' && it.id ? it.id : `${it.kind}:${Math.round(it.gold)}`,
            kind: it.kind,
            gold: Math.round(it.gold),
            used: !!it.used,
            ...(Array.isArray(it.prevOffers)
              ? { prevOffers: it.prevOffers.filter((x) => typeof x === 'string') }
              : {}),
            ...(Array.isArray(it.prevExcluded)
              ? { prevExcluded: it.prevExcluded.filter((x) => typeof x === 'string') }
              : {}),
          }))
      : []
    base.purchases = { day: pday, items }
  }
  if (raw.swapped && typeof raw.swapped === 'object' && !Array.isArray(raw.swapped)) {
    base.swapped = {
      day: isDay(raw.swapped.day) ? raw.swapped.day : '',
      batchIds: Array.isArray(raw.swapped.batchIds)
        ? [...new Set(raw.swapped.batchIds.filter((x) => typeof x === 'string' && x))]
        : [],
      lastRiskiestDay: isDay(raw.swapped.lastRiskiestDay) ? raw.swapped.lastRiskiestDay : '',
    }
  }
  if (raw.rerolledDecrees && typeof raw.rerolledDecrees === 'object' && !Array.isArray(raw.rerolledDecrees)) {
    base.rerolledDecrees = {
      day: isDay(raw.rerolledDecrees.day) ? raw.rerolledDecrees.day : '',
      excluded: Array.isArray(raw.rerolledDecrees.excluded)
        ? [...new Set(raw.rerolledDecrees.excluded.filter((x) => typeof x === 'string' && x))]
        : [],
      offers: Array.isArray(raw.rerolledDecrees.offers)
        ? raw.rerolledDecrees.offers.filter((x) => typeof x === 'string' && x).slice(0, 3)
        : [],
    }
  }
  if (base.active && base.completed[base.active]) base.active = ''
  return base
}

export function ensureBreakthroughs(game) {
  if (!game.breakthroughs || typeof game.breakthroughs !== 'object') {
    game.breakthroughs = defaultState()
  }
  return game.breakthroughs
}

function entryById(id, cat = catalog) {
  if (!id) return null
  if (typeof cat?.byId === 'function') return cat.byId(id)
  if (Array.isArray(cat)) return cat.find((b) => b.id === id) || null
  return catalog.byId(id)
}

function allEntries(cat = catalog) {
  if (Array.isArray(cat)) return cat
  return cat?.breakthroughs || catalog.breakthroughs
}

// Which breakthroughs the player can actively pursue right now.
// The first six starter breakthroughs are open to every player regardless of
// age (#76), along with any valid private story pack entries (#99).
// Additional ages open as the player advances (or once the starter six finish).
export function availableBreakthroughs(game, cat = catalog) {
  const entries = allEntries(cat)
  const bt = ensureBreakthroughs(game)
  const age = 1 + (game.history || []).filter((e) => e.kind === 'age').length
  const starterAll = entries.filter((b) => b.starter)
  const starterDone = starterAll.filter((b) => !b.isPack && bt.completed[b.id]).length
  return entries.filter((b) => b.starter || b.age <= age || starterDone >= 6)
}

export function isCompleted(game, id) {
  return !!game?.breakthroughs?.completed?.[id]
}

export function progressOf(game, id) {
  if (isCompleted(game, id)) return GOAL
  return Math.max(0, Math.min(GOAL, Number(game?.breakthroughs?.progress?.[id]) || 0))
}

export function hasUnlock(game, unlockId, cat = catalog) {
  const completed = game?.breakthroughs?.completed
  if (!completed) return false
  for (const [id, rec] of Object.entries(completed)) {
    if (rec?.unlock === unlockId) return true
    const entry = entryById(id, cat)
    if (entry?.unlock?.id === unlockId) return true
  }
  return false
}

export function activeEntry(game, cat = catalog) {
  const id = game?.breakthroughs?.active
  if (!id || isCompleted(game, id)) return null
  return entryById(id, cat)
}

export function unseenCompletions(game, cat = catalog) {
  const completed = game?.breakthroughs?.completed || {}
  return Object.entries(completed)
    .filter(([, rec]) => rec && !rec.seen)
    .sort(([, a], [, b]) => (a.time || 0) - (b.time || 0))
    .map(([id]) => entryById(id, cat))
    .filter(Boolean)
}

export function markSeen(game, id) {
  const rec = game?.breakthroughs?.completed?.[id]
  if (!rec || rec.seen) return false
  rec.seen = true
  return true
}

function finishBreakthrough(game, entry, { day, turn, time }) {
  const bt = ensureBreakthroughs(game)
  bt.progress[entry.id] = GOAL
  bt.completed[entry.id] = {
    day,
    turn,
    time,
    seen: false,
    unlock: entry.unlock.id,
    set: entry.packId ? 'pack:' + entry.packId : entry.ageId,
    title: entry.title,
  }
  if (bt.active === entry.id) bt.active = ''
  if (Array.isArray(game.history)) {
    game.history.unshift({
      kind: 'breakthrough',
      breakthrough: entry.id,
      title: entry.title,
      unlock: entry.unlock.id,
      time,
      turn,
      day,
    })
  }
  return entry
}

function addProgress(game, id, delta, { cat = catalog, day = slotFor(game).day, time = Date.now() } = {}) {
  if (!id || delta <= 0) return null
  const bt = ensureBreakthroughs(game)
  if (bt.completed[id]) return null
  const entry = entryById(id, cat)
  if (!entry) return null
  const next = Math.min(GOAL, (bt.progress[id] || 0) + delta)
  bt.progress[id] = next
  if (next >= GOAL) {
    return finishBreakthrough(game, entry, { day, turn: slotFor(game, time).turn, time })
  }
  return null
}

// Choose (or switch to) a breakthrough. Switching preserves progress on the
// previous breakthrough and applies any banked quiz head-start immediately.
export function selectBreakthrough(game, id, { cat = catalog, day = slotFor(game).day, time = Date.now() } = {}) {
  const bt = ensureBreakthroughs(game)
  const entry = entryById(id, cat)
  if (!entry || bt.completed[id]) return { ok: false, completed: null }
  bt.active = id
  if (!bt.startedDay) bt.startedDay = day
  let completed = null
  if (bt.banked > 0) {
    const bank = bt.banked
    bt.banked = 0
    completed = addProgress(game, id, bank, { cat, day, time })
  }
  // If today already has proven work and hasn't credited a breakthrough yet,
  // count today right away so choosing a breakthrough mid-day still honors today.
  if (!completed) {
    const synced = syncBreakthroughs(game, { cat, day, time })
    completed = synced.completed[0] || null
  }
  return { ok: true, completed }
}

const realWork = (e) =>
  e?.kind === 'complete' && e.errand !== 'behind' && !e.repeated

// Advance the active breakthrough from working days and held-up verdicts.
// Idempotent by day and by verdict so progress is never doubled or reordered,
// and project count never speeds it up. A verdict credited before outcomes were
// saved keeps its credit, whatever its outcome turned out to be.
export function syncBreakthroughs(game, { cat = catalog, day = slotFor(game).day, time = Date.now() } = {}) {
  const bt = ensureBreakthroughs(game)
  const completed = []
  let advanced = 0
  if (!bt.active || bt.completed[bt.active] || !activeEntry(game, cat)) return { advanced, completed }
  if (!bt.startedDay) bt.startedDay = day

  const creditedDays = new Set(bt.creditedDays)
  const workDays = [
    ...new Set(
      (game.history || [])
        .filter(realWork)
        .map((e) => dayFor(game, e))
        .filter((d) => isDay(d) && d >= bt.startedDay && d <= day && !creditedDays.has(d)),
    ),
  ].sort()

  for (const workDay of workDays) {
    if (!bt.active || bt.completed[bt.active] || !activeEntry(game, cat)) break
    creditedDays.add(workDay)
    bt.creditedDays.push(workDay)
    advanced += DAY_STEP
    const finished = addProgress(game, bt.active, DAY_STEP, { cat, day: workDay, time })
    if (finished) completed.push(finished)
  }

  const creditedVerdicts = new Set(bt.creditedVerdicts)
  const held = Object.entries(game.verdicts?.days || {})
    .filter(([given]) => given >= bt.startedDay)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([, list]) => list.filter((v) => v.outcome?.result === 'held' && !v.outcome.credited && !creditedVerdicts.has(v.id)))

  for (const verdict of held) {
    if (!bt.active || bt.completed[bt.active] || !activeEntry(game, cat)) break
    // Marked on the verdict, so a teammate's change stays in the ledger.
    verdict.outcome.credited = true
    advanced += VERDICT_STEP
    const finished = addProgress(game, bt.active, VERDICT_STEP, { cat, day, time })
    if (finished) completed.push(finished)
  }

  return { advanced, completed }
}

// ---------------------------------------------------------------------------
// Sparks — daily-agent-free real work triggers (#96, #97).

const WRITING_RE =
  /\b(doc|docs|documentation|readme|guide|walkthrough|write|writing|draft|essay|blog|post|article|rfc|adr|spec|notes?|changelog|glossary|manual|copy|prose)\b/i
const RELEASE_RE =
  /\b(release|publish|ship|deploy|launch|cran|pypi|npm|crates\.io|submission|v\d+\.\d+)\b/i
const RESEARCH_RE =
  /\b(scout|research|investigate|spike|audit|explore|benchmark|profile|compare|measure|evaluate|study|experiment|survey|triage|prototype)\b/i
const REPAIR_ERRANDS = new Set([
  'ci',
  'cran',
  'conflicts',
  'cve',
  'secret',
  'stale_pr',
  'aging_issue',
  'resupply',
  'detritus',
  'stashes',
  'loose',
  'unsent',
  'branches',
  'remote',
])

export function sparkKindsForTask(task, historyEntry = null) {
  const kinds = new Set()
  const title = String(task?.title || historyEntry?.title || '')
  const tags = (task?.tags || []).map((t) => String(t).toLowerCase())
  const errand = task?.kind || historyEntry?.errand || ''
  const isErrand = task?.source === 'errand' || historyEntry?.origin === 'errand'
  const isKnowledge =
    task?.source === 'notes' ||
    !!task?.estate ||
    !!historyEntry?.estate ||
    historyEntry?.origin === 'notes' ||
    String(task?.project || historyEntry?.project || '').startsWith('athenaeum:')

  if (isKnowledge || WRITING_RE.test(title) || tags.some((t) => ['docs', 'documentation', 'writing'].includes(t))) {
    kinds.add('writing')
  }
  if (RELEASE_RE.test(title) || tags.some((t) => ['release', 'publish'].includes(t))) {
    kinds.add('release')
  }
  if (
    isKnowledge ||
    RESEARCH_RE.test(title) ||
    tags.some((t) => ['research', 'scout', 'investigation', 'spike'].includes(t))
  ) {
    kinds.add('scout_or_research')
    kinds.add('explore_task')
  }
  if (isErrand && REPAIR_ERRANDS.has(errand)) {
    kinds.add('repair_errand')
    kinds.add('clear_errands')
  }
  if (isErrand && errand === 'quiet') kinds.add('return_quiet')
  if (isErrand && ['detritus', 'stashes'].includes(errand)) kinds.add('clear_detritus')
  if (isErrand && ['ci', 'cran'].includes(errand)) kinds.add('clear_ci')
  if (isErrand && errand === 'branches') kinds.add('clear_branches')
  if (isErrand && errand === 'resupply') kinds.add('clear_resupply')
  if (isErrand && ['cve', 'secret'].includes(errand)) kinds.add('clear_cve')
  if (isErrand && errand === 'conflicts') kinds.add('clear_conflict')
  if (isErrand && errand === 'unsent') kinds.add('push_commits')
  if ((task?.unlocks?.length || 0) > 0 || (historyEntry?.opened || 0) > 0) kinds.add('unblock_cross')
  return [...kinds]
}

// Fire matching one-time Sparks (+4 units = 1/3 of a breakthrough).
// Fires for the active breakthrough AND can give a head start (capped at
// SPARK_STEP) to any other currently available starter/pack breakthrough.
export function triggerSparks(game, sparkKinds, { cat = catalog, day = slotFor(game).day, time = Date.now() } = {}) {
  const kinds = new Set(Array.isArray(sparkKinds) ? sparkKinds : [sparkKinds])
  if (!kinds.size) return { sparked: [], completed: [] }
  const bt = ensureBreakthroughs(game)
  const pool = availableBreakthroughs(game, cat)
  const sparked = []
  const completed = []

  // Prioritize the active breakthrough first, then other starter/pack choices.
  const ordered = [
    ...pool.filter((b) => b.id === bt.active),
    ...pool.filter((b) => b.id !== bt.active && b.starter),
  ]

  for (const entry of ordered) {
    if (bt.completed[entry.id] || bt.sparked[entry.id]) continue
    if (!kinds.has(entry.spark?.kind)) continue
    bt.sparked[entry.id] = day
    sparked.push(entry)
    if (entry.id === bt.active) {
      const finished = addProgress(game, entry.id, SPARK_STEP, { cat, day, time })
      if (finished) completed.push(finished)
    } else {
      // Head start for an unstarted breakthrough — never completes it on its own.
      const before = bt.progress[entry.id] || 0
      bt.progress[entry.id] = Math.min(GOAL - 1, before + SPARK_STEP)
    }
  }
  return { sparked, completed }
}

// Check count-based sparks (e.g., closing 3 days for Mechanical Clock).
export function checkCountSparks(game, { cat = catalog, day = slotFor(game).day, time = Date.now() } = {}) {
  const triggers = []
  const closedDays = new Set(
    (game.history || []).filter((e) => e.kind === 'turn' && e.closed && isDay(e.day)).map((e) => e.day),
  ).size
  if (closedDays >= 3) triggers.push('close_days')

  const fullPlans = (game.history || []).filter((e) => e.kind === 'turn' && e.full).length
  if (fullPlans >= 1) triggers.push('full_plan')

  const radiantDays = (game.history || []).filter((e) => e.kind === 'turn' && e.radiant).length
  if (radiantDays >= 1) triggers.push('radiant_day')

  if (heldVerdicts(game).length >= 3) triggers.push('verdicts_held')

  if (!triggers.length) return { sparked: [], completed: [] }
  return triggerSparks(game, triggers, { cat, day, time })
}

// ---------------------------------------------------------------------------
// Next-morning question (#96).

export function pendingQuestion(game, currentDay = slotFor(game).day, cat = catalog) {
  const bt = game?.breakthroughs
  if (!bt?.completed) return null
  const eligible = Object.entries(bt.completed)
    .filter(([id, rec]) => rec?.day && rec.day < currentDay && !bt.quizzes?.[id])
    .sort(([, a], [, b]) => (b.time || 0) - (a.time || 0))
  for (const [id, rec] of eligible) {
    const entry = entryById(id, cat)
    if (entry?.question) return { entry, completed: rec }
  }
  return null
}

export function answerQuestion(
  game,
  id,
  choiceIndex,
  { cat = catalog, day = slotFor(game).day, time = Date.now() } = {},
) {
  const bt = ensureBreakthroughs(game)
  const entry = entryById(id, cat)
  if (!entry?.question || !bt.completed[id] || bt.quizzes[id]) return null
  const rightIndex = entry.question.answer
  const correct = choiceIndex === rightIndex
  bt.quizzes[id] = {
    day,
    choice: choiceIndex,
    correct,
    skipped: false,
    bonus: correct ? QUIZ_STEP : 0,
  }
  const hasActiveStory = !!(bt.active && !bt.completed[bt.active] && activeEntry(game, cat))
  let completed = null
  if (correct) {
    if (hasActiveStory) {
      completed = addProgress(game, bt.active, QUIZ_STEP, { cat, day, time })
    } else {
      bt.banked = Math.min(GOAL - 1, (bt.banked || 0) + QUIZ_STEP)
    }
  }
  return {
    correct,
    rightIndex,
    rightText: entry.question.choices[rightIndex],
    explanation: entry.question.explanation,
    bonus: correct ? QUIZ_STEP : 0,
    banked: correct && !hasActiveStory,
    completed,
  }
}

export function skipQuestion(game, id, day = slotFor(game).day) {
  const bt = ensureBreakthroughs(game)
  if (!bt.completed[id] || bt.quizzes[id]) return false
  bt.quizzes[id] = { day, choice: -1, correct: false, skipped: true, bonus: 0 }
  return true
}

// ---------------------------------------------------------------------------
// Income-scaled rising daily purchases with undo-until-used (#97).

// What each day before `currentDay` earned, oldest first.
function goldByDay(game, currentDay, { desk = true } = {}) {
  const byDay = new Map()
  const historyVerdictIdsByDay = new Map()
  const historyUnnamedVerdictsByDay = new Map()
  for (const e of game?.history || []) {
    if (!e || !(e.gold > 0)) continue
    if (!['complete', 'turn', 'late', 'renown', 'dispatch', 'verdict'].includes(e.kind) && !(desk && e.kind === 'made')) continue
    const d = dayFor(game, e)
    if (!isDay(d) || (isDay(currentDay) && d >= currentDay)) continue
    byDay.set(d, (byDay.get(d) || 0) + e.gold)
    if (e.kind === 'verdict') {
      if (typeof e.batch === 'string' && e.batch) {
        let ids = historyVerdictIdsByDay.get(d)
        if (!ids) historyVerdictIdsByDay.set(d, (ids = new Set()))
        ids.add(e.batch)
      } else {
        historyUnnamedVerdictsByDay.set(d, (historyUnnamedVerdictsByDay.get(d) || 0) + 1)
      }
    }
  }
  // Include local verdict ledger payments (such as teammate verdicts kept out
  // of history/Chronicle), deduplicating personal verdicts already in history.
  const ledgerDays = tidyVerdicts(game?.verdicts).days
  // Older verdicts paid a share for holding up. It belongs to the day that paid it.
  for (const { outcome } of heldVerdicts({ verdicts: { days: ledgerDays } })) {
    if (desk && outcome.gold && isDay(outcome.day) && !(isDay(currentDay) && outcome.day >= currentDay))
      byDay.set(outcome.day, (byDay.get(outcome.day) || 0) + outcome.gold)
  }
  for (const [d, list] of Object.entries(ledgerDays)) {
    if (isDay(currentDay) && d >= currentDay) continue
    const histIds = historyVerdictIdsByDay.get(d)
    let unnamedRemaining = historyUnnamedVerdictsByDay.get(d) || 0
    for (const v of list) {
      if (!(v.gold > 0)) continue
      if (!v.teammate) {
        if (histIds?.has(v.id)) continue
        if (unnamedRemaining > 0) {
          unnamedRemaining--
          continue
        }
      }
      byDay.set(d, (byDay.get(d) || 0) + v.gold)
    }
  }
  return [...byDay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, gold]) => gold)
}

// The middle of the last seven days that earned anything.
export function usualDay(earned) {
  const days = earned.slice(-7).sort((a, b) => a - b)
  const mid = days.length >> 1
  return days.length % 2 ? days[mid] : (days[mid - 1] + days[mid]) / 2 || 0
}

// What a usual day has earned lately. Today counts once it is over.
export const usualPay = (game, currentDay = slotFor(game).day) => usualDay(goldByDay(game, currentDay))
// What something worth that many usual days costs today. For a player whose
// recent days earned next to nothing, a usual day counts as this much.
const LEAST = 50
export const priceIn = (game, days) => Math.round((days * Math.max(LEAST, usualPay(game))) / 5) * 5

export function recentDailyIncome(game, currentDay = slotFor(game).day) {
  const earned = goldByDay(game, currentDay)
  return earned.length ? Math.max(25, Math.min(240, usualDay(earned))) : 45
}

// What making `day` at the review desk pays. It leaves out what the desk paid
// before, or each day made would raise the next.
export const dayPay = (game, day) => dayPayFrom(goldByDay(game, day, { desk: false }))
export const dayPayFrom = (earned) =>
  Math.max(rules.dayLeast, earned.length < 2 ? 0 : Math.round((usualDay(earned) * rules.dayShare) / 5) * 5)

function dayPurchases(game, day) {
  const bt = ensureBreakthroughs(game)
  if (bt.purchases.day !== day) bt.purchases = { day, items: [] }
  return bt.purchases.items
}

export function purchasesToday(game, kind, day = slotFor(game).day) {
  const items = game?.breakthroughs?.purchases?.day === day ? game.breakthroughs.purchases.items : []
  return kind ? items.filter((it) => it.kind === kind) : items
}

export function unlockPrice(game, kind, day = slotFor(game).day) {
  const spec = PURCHASE_UNLOCKS[kind]
  if (!spec) return 0
  const income = recentDailyIncome(game, day)
  const all = purchasesToday(game, null, day)
  const same = all.filter((it) => it.kind === kind).length
  const other = all.length - same
  const raw = income * spec.ratio * (1 + 0.5 * same + 0.25 * other)
  return Math.max(spec.min, Math.round(raw / 5) * 5)
}

export function canBuyUnlock(game, kind, { day = slotFor(game).day, cat = catalog } = {}) {
  const spec = PURCHASE_UNLOCKS[kind]
  if (!spec || !hasUnlock(game, kind, cat)) return { ok: false, price: 0, reason: 'Locked' }
  const count = purchasesToday(game, kind, day).length
  if (count >= spec.maxPerDay) return { ok: false, price: 0, reason: 'Already bought today' }
  const price = unlockPrice(game, kind, day)
  if ((game.gold || 0) < price) return { ok: false, price, reason: `Need ${num(price - (game.gold || 0))} more gold` }
  return { ok: true, price, count }
}

export function buyUnlock(game, kind, { day = slotFor(game).day, cat = catalog, meta = {}, time = Date.now() } = {}) {
  const check = canBuyUnlock(game, kind, { day, cat })
  if (!check.ok) return null
  const items = dayPurchases(game, day)
  const receipt = {
    id: `${kind}:${day}:${items.length + 1}`,
    kind,
    gold: check.price,
    used: false,
    ...meta,
  }
  game.gold -= check.price
  items.push(receipt)
  if (Array.isArray(game.history)) {
    game.history.unshift({
      kind: 'unlock_buy',
      unlock: kind,
      receipt: receipt.id,
      title: PURCHASE_UNLOCKS[kind].label,
      gold: -check.price,
      time,
      turn: slotFor(game, time).turn,
      day,
    })
  }
  return receipt
}

export function undoablePurchase(game, kind, day = slotFor(game).day) {
  const items = purchasesToday(game, kind, day)
  const last = items.at(-1)
  return last && !last.used ? last : null
}

export function undoUnlock(game, kind, { day = slotFor(game).day } = {}) {
  const bt = ensureBreakthroughs(game)
  if (bt.purchases.day !== day) return null
  for (let i = bt.purchases.items.length - 1; i >= 0; i--) {
    const item = bt.purchases.items[i]
    if (item.kind !== kind) continue
    if (item.used) return null
    bt.purchases.items.splice(i, 1)
    game.gold += item.gold
    if (Array.isArray(game.history)) {
      const idx = game.history.findIndex((e) => e.kind === 'unlock_buy' && e.receipt === item.id)
      if (idx >= 0) game.history.splice(idx, 1)
    }
    return item
  }
  return null
}

export function markUnlockUsed(game, kind, day = slotFor(game).day) {
  const bt = ensureBreakthroughs(game)
  if (bt.purchases.day !== day) return false
  for (let i = bt.purchases.items.length - 1; i >= 0; i--) {
    const item = bt.purchases.items[i]
    if (item.kind === kind && !item.used) {
      item.used = true
      return true
    }
  }
  return false
}

export function planLimit(game, day = slotFor(game).day) {
  return 3 + purchasesToday(game, 'fourth_plan_slot', day).length
}

export function extraBuildSlots(game, day = slotFor(game).day) {
  return purchasesToday(game, 'extra_dispatch_build', day).length
}

export function wonderSiteLimit(game, cat = catalog) {
  return hasUnlock(game, 'two_wonders_region', cat) ? 2 : 1
}

// ---------------------------------------------------------------------------
// Distillation unlock: Swap one batch on the review desk (#97).
// Cannot be used to avoid the riskiest batch two days in a row.

export function riskiestBatch(openBatches) {
  if (!Array.isArray(openBatches) || !openBatches.length) return null
  return [...openBatches].sort(compareBatchRisk)[0]
}

export function canSwapBatch(game, batchId, openBatches, { day = slotFor(game).day, cat = catalog } = {}) {
  if (!hasUnlock(game, 'swap_batch', cat)) return { ok: false, reason: 'Locked' }
  if (!Array.isArray(openBatches) || openBatches.length < 2) {
    return { ok: false, reason: 'No other waiting batch to swap in.' }
  }
  const bt = ensureBreakthroughs(game)
  const todayIds = bt.swapped.day === day ? bt.swapped.batchIds : []
  if (todayIds.length >= 1) {
    return { ok: false, reason: 'You already swapped a batch today.' }
  }
  const riskiest = riskiestBatch(openBatches)
  const isRiskiest = riskiest?.id === batchId
  const yesterday = dayBefore(day)
  if (isRiskiest && bt.swapped.lastRiskiestDay === yesterday) {
    return {
      ok: false,
      reason: 'You swapped the riskiest batch yesterday. You can’t avoid the riskiest one two days in a row.',
    }
  }
  const ranked = [...openBatches].sort(compareBatchRisk)
  const replacement = ranked.find((b) => b.id !== batchId && !todayIds.includes(b.id))
  if (!replacement) return { ok: false, reason: 'No other waiting batch to swap in.' }
  return { ok: true, isRiskiest, replacement }
}

export function swapBatch(game, batchId, openBatches, { day = slotFor(game).day, cat = catalog } = {}) {
  const check = canSwapBatch(game, batchId, openBatches, { day, cat })
  if (!check.ok) return { ok: false, reason: check.reason }
  const bt = ensureBreakthroughs(game)
  if (bt.swapped.day !== day) {
    bt.swapped = { day, batchIds: [], lastRiskiestDay: bt.swapped.lastRiskiestDay }
  }
  bt.swapped.batchIds.push(batchId)
  if (check.isRiskiest) bt.swapped.lastRiskiestDay = day
  return { ok: true, replacement: check.replacement, isRiskiest: check.isRiskiest }
}

// Order open batches so swapped-away batches move to the back of today's desk.
export function orderedOpenBatches(game, openBatches, day = slotFor(game).day) {
  const swapped = game?.breakthroughs?.swapped?.day === day ? new Set(game.breakthroughs.swapped.batchIds) : new Set()
  const ranked = [...openBatches].sort(
    (a, b) => Number(swapped.has(a.id)) - Number(swapped.has(b.id)) || compareBatchRisk(a, b),
  )
  return ranked
}

// ---------------------------------------------------------------------------
// Age deed: finishing 4 of a set's 6 counts as a deed toward the next age (#96).

export function breakthroughSetProgress(game, cat = catalog) {
  const completed = game?.breakthroughs?.completed || {}
  const bySet = new Map()
  for (const [id, rec] of Object.entries(completed)) {
    const entry = entryById(id, cat)
    const setId = rec?.set || (entry?.packId ? 'pack:' + entry.packId : entry?.ageId) || 'golden'
    bySet.set(setId, (bySet.get(setId) || 0) + 1)
  }
  let setsMet = 0
  let bestCount = 0
  for (const count of bySet.values()) {
    if (count >= DEED_SET_NEED) setsMet++
    if (count > bestCount) bestCount = count
  }
  return {
    totalCompleted: Object.keys(completed).length,
    setsMet,
    bestCount,
    starterCount: bySet.get('golden') || 0,
    bySet,
  }
}
