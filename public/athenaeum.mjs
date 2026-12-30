// The Athenaeum (Knowledge Land): note-backed Estates, architectural
// progression, study-days, playable knowledge errands, read-only briefs,
// and note-to-city links.

import * as G from './game.mjs'
import { dayEnd } from './calendar.mjs'
import {
  DAY,
  KNOWLEDGE_ERRAND_KINDS,
  days,
  errandId,
  errandTask,
  evidenceItems,
  kinds,
} from './errands.mjs'
import { ESTATE_STAGES, estateStageFor } from './rules.mjs'
import { keptOf, rhythms } from './upkeep.mjs'

export { ESTATE_STAGES, estateStageFor }
export const KNOWLEDGE_KINDS = ['cooling_draft', 'open_followups', 'loose_inbox']

export function knowledgeWaiveKey(estateId, kind) {
  return errandId(estateId, kind)
}

// Combine Correspondent Feed estates with manual personal studies (game.custom)
// without removing any existing custom project data or coding city slots.
export function estatesOf(game, correspondents = null) {
  const byId = new Map()
  for (const e of correspondents?.estates || []) {
    if (!e?.id) continue
    byId.set(e.id, {
      id: e.id,
      name: e.name || e.id,
      source: e.source || 'obsidian',
      vault: e.vault || '',
      folder: e.folder || '',
      configured: !!e.configured,
      noteCount: e.noteCount || 0,
      lastTouched: (e.lastTouched || 0) * 1000,
    })
  }
  const codingPins = new Set((game?.pins || []).flat().filter(Boolean))
  for (const custom of game?.custom || []) {
    if (!custom?.id || byId.has(custom.id)) continue
    if (codingPins.has(custom.id) && !custom.study && !game?.athenaeumPins?.includes(custom.id)) continue
    byId.set(custom.id, {
      id: custom.id,
      name: custom.name || custom.id,
      source: 'personal',
      vault: '',
      folder: '',
      configured: true,
      study: !!custom.study,
      noteCount: 0,
      lastTouched: custom.founded || 0,
      goal: custom.goal || '',
    })
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
}

// Seat up to five Estates on open Athenaeum garden pads without displacing
// already-pinned Estates. Returns true if game.athenaeumPins changed.
export function ensureAthenaeumPins(game, estates = [], correspondents = null) {
  if (!game || !Array.isArray(estates) || !estates.length) return false
  const pins = Array.isArray(game.athenaeumPins)
    ? Array.from({ length: G.ATHENAEUM_SLOTS }, (_, i) => game.athenaeumPins[i] || null)
    : Array(G.ATHENAEUM_SLOTS).fill(null)
  const existing = new Set(pins.filter(Boolean))
  const openCountByEstate = new Map()
  for (const t of correspondents?.tasks || []) {
    if (t?.estate && t.status !== 'done') {
      openCountByEstate.set(t.estate, (openCountByEstate.get(t.estate) || 0) + 1)
    }
  }
  const ranked = estates
    .filter((e) => e?.id && !existing.has(e.id))
    .sort((a, b) => {
      const aActive = Number(a.source === 'personal' || a.configured || (openCountByEstate.get(a.id) || 0) > 0)
      const bActive = Number(b.source === 'personal' || b.configured || (openCountByEstate.get(b.id) || 0) > 0)
      return (
        bActive - aActive ||
        (openCountByEstate.get(b.id) || 0) - (openCountByEstate.get(a.id) || 0) ||
        (b.lastTouched || 0) - (a.lastTouched || 0) ||
        a.name.localeCompare(b.name)
      )
    })
  let changed = !Array.isArray(game.athenaeumPins) || game.athenaeumPins.length !== G.ATHENAEUM_SLOTS
  for (let i = 0; i < G.ATHENAEUM_SLOTS && ranked.length; i++) {
    if (pins[i]) continue
    pins[i] = ranked.shift().id
    changed = true
  }
  if (changed) game.athenaeumPins = pins
  return changed
}

export function pinEstate(game, estateId, slot) {
  if (!game || !estateId || !Number.isInteger(slot) || slot < 0 || slot >= G.ATHENAEUM_SLOTS) return false
  const pins = Array.isArray(game.athenaeumPins)
    ? Array.from({ length: G.ATHENAEUM_SLOTS }, (_, i) => game.athenaeumPins[i] || null)
    : Array(G.ATHENAEUM_SLOTS).fill(null)
  const current = pins.indexOf(estateId)
  if (current === slot) return false
  if (current >= 0) pins[current] = pins[slot]
  pins[slot] = estateId
  game.athenaeumPins = pins
  return true
}

export function estateRhythm(estate, game, openCount = 0) {
  const id = typeof estate === 'string' ? estate : estate?.id
  if (id && game?.rhythms?.[id] && rhythms[game.rhythms[id]]) return game.rhythms[id]
  if (typeof estate === 'object' && estate) {
    if (estate.source === 'personal' || estate.configured || openCount > 0) return 'monthly'
    return 'resting'
  }
  return 'monthly'
}

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_'
const HASH_LEN = 10
const MAX_STUDY_DAYS_PER_ESTATE = 180
const MAX_SEEN_PER_ESTATE = 25000
const MAX_OPEN_PER_ESTATE = 5000
const MAX_TOTAL_SEEN = 50000

function hashTaskId(id) {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b1
  for (let idx = 0; idx < id.length; idx++) {
    const c = id.charCodeAt(idx)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 ^ (c + idx), 0x85ebca6b)
  }
  h1 = (h1 ^ (h1 >>> 16)) >>> 0
  h2 = (h2 ^ (h2 >>> 16)) >>> 0
  let out = ''
  for (let i = 0; i < 5; i++) {
    out += B64[h1 & 63]
    h1 >>>= 6
  }
  for (let i = 0; i < 5; i++) {
    out += B64[h2 & 63]
    h2 >>>= 6
  }
  return out
}

function unpackSeen(packed) {
  const set = new Set()
  if (typeof packed !== 'string' || !packed.length) return set
  for (let i = 0; i + HASH_LEN <= packed.length; i += HASH_LEN) {
    set.add(packed.slice(i, i + HASH_LEN))
  }
  return set
}

export function estateStanding(estate, game, correspondents = null, now = Date.now(), catalogTasks = null) {
  const id = typeof estate === 'string' ? estate : estate?.id
  const tasks = (correspondents?.tasks || []).filter((t) => t.estate === id)
  const doneNotes = tasks.filter((t) => t.status === 'done')
  const openNotes = tasks.filter((t) => t.status !== 'done')
  const personalOpen = []
  const seenPersonal = new Set()
  const pushPersonal = (raw) => {
    if (!raw || raw.project !== id || raw.source === 'errand' || raw.source === 'notes') return
    if (raw.id && seenPersonal.has(raw.id)) return
    if (raw.archived || raw.status === 'done') return
    if (raw.id) seenPersonal.add(raw.id)
    personalOpen.push({
      id: raw.id,
      estate: id,
      title: raw.title || raw.id,
      status: raw.status || 'todo',
      due: raw.due || '',
      source: raw.source || 'manual',
      taskId: raw.id,
    })
  }
  if (catalogTasks instanceof Map) {
    for (const t of catalogTasks.values()) pushPersonal(t)
  } else {
    for (const [tid, copy] of Object.entries(game?.copies || {})) {
      if (!copy || copy.project !== id) continue
      pushPersonal({ id: tid, ...copy, ...(game?.changes?.[tid] || {}) })
    }
  }
  const openTasks = [...openNotes, ...personalOpen]
  const personalDone = G.earned(game).filter((e) => e.project === id && e.origin !== 'notes')
  const bucket = game?.study?.[id]
  const seenSet = unpackSeen(bucket?.seen)
  const studyDaySet = new Set(Array.isArray(bucket?.days) ? bucket.days : [])
  let unseenNoteCount = 0
  let latestUnseenMs = 0
  const cutoff = bucket?.cutoff || ''
  for (const t of doneNotes) {
    const h = t.id ? hashTaskId(t.id) : ''
    if (h && seenSet.has(h)) continue
    if (h) seenSet.add(h)
    unseenNoteCount++
    const at = t.updatedAt ? t.updatedAt * 1000 : 0
    if (at) {
      const day = G.dayOn(game, at)
      if (!cutoff || day >= cutoff) studyDaySet.add(day)
      if (at > latestUnseenMs) latestUnseenMs = at
    }
  }
  const totalDone = (bucket?.total || 0) + unseenNoteCount + personalDone.length
  const stageInfo = estateStageFor(totalDone)

  for (const e of personalDone) {
    if (!e.time) continue
    const day = G.dayFor(game, e)
    if (!cutoff || day >= cutoff) studyDaySet.add(day)
  }
  for (const act of correspondents?.activity || []) {
    if (act.estate !== id || !act.at) continue
    const day = G.dayOn(game, act.at)
    if (!cutoff || day >= cutoff) studyDaySet.add(day)
  }
  const studyDays = studyDaySet.size + (bucket?.olderDays || 0)

  const rhythm = estateRhythm(estate, game, openTasks.length)
  const latestMs = Math.max(
    typeof estate === 'object' ? estate?.lastTouched || 0 : 0,
    bucket?.last || 0,
    latestUnseenMs,
    ...personalDone.map((e) => e.time || 0),
  )
  const quiet = latestMs ? days(latestMs, now) : null
  const ratio = quiet === null ? 0 : quiet / rhythms[rhythm].days
  const lightStage =
    rhythm === 'resting'
      ? 'resting'
      : quiet === null
        ? 'lit'
        : ratio >= 2
          ? 'misted'
          : ratio >= 1
            ? 'fading'
            : 'lit'

  return {
    id,
    completions: totalDone,
    openTasks,
    doneTasks: doneNotes,
    studyDays,
    stage: stageInfo,
    rhythm,
    tended: latestMs,
    lightStage,
    daysQuiet: quiet,
  }
}

export function estateLights(game, estates = [], correspondents = null, now = Date.now(), catalogTasks = null, past = false) {
  const result = new Map()
  for (const est of estates) {
    if (!est?.id) continue
    const s = estateStanding(est, game, correspondents, now, catalogTasks)
    let tended = s.tended
    if (past) {
      if (est.source === 'personal' && est.lastTouched > now) {
        const priorWin = G.earned(game).some((e) => e.project === est.id && e.time && e.time <= now)
        if (!priorWin) continue
      }
      const cutoffDay = G.dayOn(game, now)
      const bucket = game?.study?.[est.id]
      const studyTimes = (bucket?.days || [])
        .filter((d) => d <= cutoffDay)
        .map((d) => Math.min(now, dayEnd(d)))
      const seenAt = game?.seen?.at <= now ? game.seen.tended?.[est.id] || 0 : 0
      const visits = G.earned(game)
        .filter((e) => e.project === est.id && e.time && e.time <= now)
        .map((e) => e.time)
      const taskTimes = (correspondents?.tasks || [])
        .filter((t) => t.estate === est.id && t.updatedAt && t.updatedAt * 1000 <= now)
        .map((t) => t.updatedAt * 1000)
      const actTimes = (correspondents?.activity || [])
        .filter((a) => a.estate === est.id && a.at && a.at <= now)
        .map((a) => a.at)
      const founded = est.source === 'personal' && est.lastTouched && est.lastTouched <= now ? est.lastTouched : 0
      const touched = est.lastTouched && est.lastTouched <= now ? est.lastTouched : 0
      tended = Math.max(touched, seenAt, founded, ...visits, ...studyTimes, ...taskTimes, ...actTimes)
      if (!tended) continue
    }
    const quiet = tended ? days(tended, now) : null
    const ratio = quiet === null ? 0 : quiet / rhythms[s.rhythm].days
    const stage =
      s.rhythm === 'resting'
        ? 'resting'
        : quiet === null
          ? 'lit'
          : ratio >= 2
            ? 'misted'
            : ratio >= 1
              ? 'fading'
              : 'lit'
    const tier = past ? G.estateTier(game, est.id, G.dayOn(game, now)) : s.stage.tier
    const stageName = ESTATE_STAGES[tier]?.name || s.stage.name
    result.set(est.id, {
      stage,
      rhythm: s.rhythm,
      tended,
      days: quiet,
      estate: true,
      tier,
      stageName,
      completions: s.completions,
      studyDays: s.studyDays,
      openCount: s.openTasks.length,
      owned: true,
      stance: 'sovereign',
      guest: false,
    })
  }
  return result
}

function updateStudyDays(bucket, daySet) {
  const sortedDays = [...daySet].sort()
  if (sortedDays.length > MAX_STUDY_DAYS_PER_ESTATE) {
    const evictCount = sortedDays.length - MAX_STUDY_DAYS_PER_ESTATE
    bucket.olderDays = (bucket.olderDays || 0) + evictCount
    bucket.days = sortedDays.slice(evictCount)
    bucket.cutoff = bucket.days[0]
  } else {
    bucket.days = sortedDays
  }
}

// Credit newly checked-off Obsidian tasks once per stable task ID using compact
// packed 60-bit hashes.
// - First scan of an Estate establishes a zero-gold baseline so historical
//   checked boxes never create a windfall or leak raw note text into save.json.
// - Subsequent scans credit newly checked boxes with real tapered gold (10/5/2),
//   planned bonuses, decrees, and Morning report entries.
export function applyAthenaeum(game, correspondents = null, now = Date.now()) {
  if (!game || !correspondents || correspondents.errors?.length) return []
  const study = (game.study ||= {})
  let totalSeenStored = Object.values(study).reduce(
    (sum, b) => sum + (typeof b?.seen === 'string' ? Math.floor(b.seen.length / HASH_LEN) : 0),
    0,
  )
  const estateById = new Map()
  const byEstate = new Map()
  const openByEstate = new Map()
  for (const est of correspondents.estates || []) {
    if (est?.id) {
      estateById.set(est.id, est)
      if (!byEstate.has(est.id)) byEstate.set(est.id, [])
    }
  }
  for (const task of correspondents.tasks || []) {
    if (!task.id || !task.estate) continue
    if (task.status === 'done') {
      let list = byEstate.get(task.estate)
      if (!list) {
        list = []
        byEstate.set(task.estate, list)
      }
      list.push(task)
    } else {
      let openList = openByEstate.get(task.estate)
      if (!openList) {
        openList = []
        openByEstate.set(task.estate, openList)
      }
      openList.push(task)
      if (!byEstate.has(task.estate)) byEstate.set(task.estate, [])
    }
  }
  const updateOpenHashes = (bucket, estateId, seenSet) => {
    const nextOpen = new Set()
    for (const task of openByEstate.get(estateId) || []) {
      const h = hashTaskId(task.id)
      if (!seenSet.has(h) && nextOpen.size < MAX_OPEN_PER_ESTATE) nextOpen.add(h)
    }
    for (const h of unpackSeen(bucket.open)) {
      if (!seenSet.has(h) && nextOpen.size < MAX_OPEN_PER_ESTATE) nextOpen.add(h)
    }
    if (nextOpen.size) bucket.open = [...nextOpen].join('')
    else delete bucket.open
  }
  const credited = []
  for (const [estateId, list] of byEstate) {
    const est = estateById.get(estateId)
    if (est?.capped || (Array.isArray(est?.skippedRefs) && est.skippedRefs.length > 0)) {
      continue
    }
    const existed = !!study[estateId]
    const bucket = (study[estateId] ||= {
      total: 0,
      days: [],
      olderDays: 0,
      seen: '',
      last: 0,
      baselined: false,
    })
    const alreadyBaselined =
      bucket.baselined === true ||
      (existed && bucket.baselined !== false && (bucket.total > 0 || (bucket.seen || '').length > 0))
    const seenSet = unpackSeen(bucket.seen)
    const daySet = new Set(Array.isArray(bucket.days) ? bucket.days : [])

    if (!alreadyBaselined) {
      const appended = []
      const dayCounts = new Map()
      let delta = 0
      let latestAt = 0
      for (const task of list) {
        const h = hashTaskId(task.id)
        if (seenSet.has(h)) continue
        if (seenSet.size >= MAX_SEEN_PER_ESTATE || totalSeenStored >= MAX_TOTAL_SEEN) break
        seenSet.add(h)
        appended.push(h)
        totalSeenStored++
        delta++
        const at = task.updatedAt ? task.updatedAt * 1000 : now
        if (at > latestAt) latestAt = at
        const day = G.dayOn(game, at)
        dayCounts.set(day, (dayCounts.get(day) || 0) + 1)
        if (!bucket.cutoff || day >= bucket.cutoff) daySet.add(day)
      }
      bucket.baselined = true
      bucket.lastDone = list.length
      updateOpenHashes(bucket, estateId, seenSet)
      if (!delta) continue
      bucket.total = (bucket.total || 0) + delta
      bucket.seen = (typeof bucket.seen === 'string' ? bucket.seen : '') + appended.join('')
      if (latestAt > (bucket.last || 0)) bucket.last = latestAt
      updateStudyDays(bucket, daySet)
      const recentDays = Object.fromEntries(
        [...dayCounts.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-MAX_STUDY_DAYS_PER_ESTATE),
      )
      G.record(
        game,
        'study',
        delta === 1 ? 'Completed 1 note item' : `Completed ${delta} note items`,
        {
          time: latestAt || now,
          project: estateId,
          origin: 'notes',
          estate: true,
          count: delta,
          days: recentDays,
          gold: 0,
        },
      )
      credited.push(game.history[0])
      continue
    }

    bucket.baselined = true
    const openSet = unpackSeen(bucket.open)
    const prevDone = Number.isInteger(bucket.lastDone) ? bucket.lastDone : bucket.total || 0
    const fresh = list
      .filter((task) => {
        const h = hashTaskId(task.id)
        return !seenSet.has(h)
      })
      .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0) || a.id.localeCompare(b.id))

    if (!fresh.length) {
      bucket.lastDone = list.length
      updateOpenHashes(bucket, estateId, seenSet)
      continue
    }

    const provenOpen = []
    const unobserved = []
    for (const task of fresh) {
      const h = hashTaskId(task.id)
      const tracked = openSet.has(h) || game.plan.includes(task.id) || !!game.copies?.[task.id]
      if (tracked) provenOpen.push(task)
      else unobserved.push(task)
    }
    let extraAllowance = Math.max(0, list.length - prevDone - provenOpen.length)
    const paidIds = new Set(provenOpen.map((t) => t.id))
    for (const task of unobserved) {
      if (extraAllowance <= 0) break
      paidIds.add(task.id)
      extraAllowance--
    }

    const appended = []
    let delta = 0
    let latestAt = 0
    for (const task of fresh) {
      const h = hashTaskId(task.id)
      if (seenSet.has(h)) continue
      if (seenSet.size >= MAX_SEEN_PER_ESTATE || totalSeenStored >= MAX_TOTAL_SEEN) break
      seenSet.add(h)
      appended.push(h)
      totalSeenStored++
      if (!paidIds.has(task.id)) continue
      delta++
      const at = task.updatedAt ? task.updatedAt * 1000 : now
      if (at > latestAt) latestAt = at
      const day = G.dayOn(game, at)
      if (!bucket.cutoff || day >= bucket.cutoff) daySet.add(day)

      const slot = G.slotFor(game, at)
      const planned = G.planOf(game, slot).includes(task.id)
      const title = planned && task.title ? task.title : 'Completed note item'
      const tempTask = { id: task.id, project: estateId, source: 'notes', title, unlocks: [] }
      const detail = G.payoutDetail(game, tempTask, at, slot)
      const gold = detail.gold
      game.gold += gold
      if (game.copies[task.id] || game.plan.includes(task.id)) {
        G.change(game, tempTask, { status: 'done', finished: at })
      }
      if (game.timer?.id === task.id) game.timer = null
      G.record(game, 'complete', title, {
        time: at,
        task: task.id,
        project: estateId,
        origin: 'notes',
        estate: true,
        gold,
        ...((detail.decreeGain || detail.decreeCost) && detail.decreeId ? { decree: detail.decreeId } : {}),
        ...(detail.decreeGain ? { decreeGain: detail.decreeGain } : {}),
        ...(detail.decreeCost ? { decreeCost: detail.decreeCost } : {}),
      })
      credited.push(game.history[0])
    }
    bucket.lastDone = list.length
    if (appended.length) {
      bucket.seen = (typeof bucket.seen === 'string' ? bucket.seen : '') + appended.join('')
    }
    updateOpenHashes(bucket, estateId, seenSet)
    if (!delta) continue
    bucket.total = (bucket.total || 0) + delta
    if (latestAt > (bucket.last || 0)) bucket.last = latestAt
    updateStudyDays(bucket, daySet)
  }
  return credited
}

// Filter Knowledge upkeep signals (cooling_draft, open_followups, loose_inbox)
// against player Keep waivers. Anything resolved in Obsidian vanishes automatically.
export function knowledgeUpkeep(correspondents = null, game = null, estateId = '') {
  const result = []
  const waived = game?.waived || {}
  for (const sig of correspondents?.signals || []) {
    if (!sig || !sig.kind || !sig.estate) continue
    if (estateId && sig.estate !== estateId) continue
    const wKey = knowledgeWaiveKey(sig.estate, sig.kind)
    const entry = waived[wKey]
    if (entry === true) continue
    const itemKey = sig.ref || sig.id
    if (Array.isArray(entry) && entry.includes(itemKey)) continue
    result.push({ ...sig, waiveKey: wKey, itemKey })
  }
  return result
}

export function keepKnowledgeItem(game, estateId, kind, itemKey) {
  if (!game || !estateId || !kind || !itemKey) return false
  const waived = (game.waived ||= {})
  const wKey = knowledgeWaiveKey(estateId, kind)
  const existing = Array.isArray(waived[wKey]) ? waived[wKey] : []
  if (existing.includes(itemKey)) return false
  waived[wKey] = [...existing, itemKey]
  return true
}

function activeNoteRefs(kind, estateId, correspondents) {
  const refs = new Set()
  if (kind === 'open_followups') {
    for (const t of correspondents?.tasks || []) {
      if (t && t.estate === estateId && t.status !== 'done' && t.ref) refs.add(t.ref)
    }
  } else if (kind === 'loose_inbox') {
    const est = (correspondents?.estates || []).find((x) => x && x.id === estateId)
    for (const ref of est?.inboxRefs || []) {
      if (typeof ref === 'string' && ref) refs.add(ref)
    }
  }
  return refs
}

function knowledgeSignalView(kind, estateId, correspondents, kept, tracked = []) {
  const raw = (correspondents?.signals || []).filter(
    (s) => s && s.estate === estateId && s.kind === kind,
  )
  const est = (correspondents?.estates || []).find((x) => x && x.id === estateId)
  const skipped = new Set((est?.skippedRefs || []).filter((ref) => typeof ref === 'string' && ref))
  const complete = !est?.capped
  const allNames = new Set(raw.map((s) => s.ref || s.id))
  if (Array.isArray(tracked) && tracked.length) {
    const present =
      kind === 'open_followups' || kind === 'loose_inbox'
        ? activeNoteRefs(kind, estateId, correspondents)
        : null
    for (const key of tracked) {
      if (!key) continue
      if (skipped.has(key) || (present && present.has(key))) allNames.add(key)
    }
  }
  const items = [...allNames].filter((key) => !kept || !kept.has(key))
  const open = raw.filter((s) => !kept || !kept.has(s.ref || s.id))
  return {
    raw,
    open,
    items,
    count: items.length,
    rawCount: allNames.size,
    allNames,
    complete,
    oldestDays: open.length ? Math.max(...open.map((s) => s.days || 0)) : 0,
  }
}

function knowledgeRemovedCount(e, view) {
  if (Array.isArray(e.seen) && e.seen.length) {
    return e.seen.filter((key) => !view.allNames.has(key)).length
  }
  return Math.max(0, (e.raw ?? e.n) - view.rawCount)
}

function clearKnowledgeErrand(game, id, e, now, clearedAmount = null) {
  if (clearedAmount != null) e.cleared = clearedAmount
  const t = { ...errandTask(id, e, now), unlocks: [] }
  const detail = G.payoutDetail(game, t, now)
  const gold = detail.gold
  game.gold += gold
  e.done = now
  delete game.changes[id]
  delete game.envoys?.[id]
  if (game.timer?.id === id) game.timer = null
  G.record(game, 'complete', kinds[e.kind].done(e, now), {
    time: now,
    task: t.receipt,
    project: e.project,
    gold,
    ...((detail.decreeGain || detail.decreeCost) && detail.decreeId ? { decree: detail.decreeId } : {}),
    ...(detail.decreeGain ? { decreeGain: detail.decreeGain } : {}),
    ...(detail.decreeCost ? { decreeCost: detail.decreeCost } : {}),
    origin: 'errand',
    errand: e.kind,
    estate: true,
  })
  return game.history[0]
}

function dropKnowledgeErrand(game, id) {
  delete game.errands[id]
  delete game.changes[id]
  delete game.envoys?.[id]
  game.plan = game.plan.filter((x) => x !== id)
  if (game.timer?.id === id) game.timer = null
}

// Reconcile playable knowledge errands (cooling_draft, open_followups,
// loose_inbox, and quiet) for pinned Estates. Incomplete scans change nothing.
export function applyKnowledgeErrands(game, correspondents = null, now = Date.now(), catalogTasks = null) {
  const posted = []
  const cleared = []
  let changed = false
  if (!game || !correspondents || correspondents.errors?.length) {
    return { posted, cleared, changed }
  }
  const errands = (game.errands ||= {})
  const waived = (game.waived ||= {})
  const estates = estatesOf(game, correspondents)
  const estateMap = new Map(estates.map((e) => [e.id, e]))
  if (ensureAthenaeumPins(game, estates, correspondents)) changed = true
  const pinned = new Set((game.athenaeumPins || []).filter(Boolean))
  const elights = estateLights(game, estates, correspondents, now, catalogTasks)

  for (const [id, e] of Object.entries(errands)) {
    if (e.done) continue
    if (!e.estate && !KNOWLEDGE_ERRAND_KINDS.has(e.kind)) continue
    if (!pinned.has(e.project) || !estateMap.has(e.project)) {
      dropKnowledgeErrand(game, id)
      changed = true
    }
  }

  for (const estateId of pinned) {
    const est = estateMap.get(estateId)
    if (!est) continue
    const light = elights.get(estateId)
    const awake = !!light && light.rhythm !== 'resting'

    for (const kind of [...KNOWLEDGE_KINDS, 'quiet']) {
      if (kind !== 'quiet' && est.source === 'personal') continue
      const id = errandId(estateId, kind)
      const e = errands[id]
      if (e?.done) continue

      if (kind === 'quiet') {
        const finding =
          awake && ['fading', 'misted'].includes(light.stage)
            ? {
                n: light.days || 0,
                tended: light.tended,
                since: light.tended + rhythms[light.rhythm].days * DAY,
              }
            : undefined
        if (e) {
          if (awake && light.tended > e.at) {
            cleared.push(clearKnowledgeErrand(game, id, e, now))
            changed = true
          } else if (!awake || !finding) {
            dropKnowledgeErrand(game, id)
            changed = true
          }
        } else if (waived[id] === true) {
          if (light.stage === 'lit') {
            delete waived[id]
            changed = true
          }
        } else if (finding) {
          errands[id] = {
            kind: 'quiet',
            project: estateId,
            estate: true,
            at: now,
            goal: 0,
            ...finding,
            left: finding.n,
          }
          posted.push(id)
          changed = true
        }
        continue
      }

      const tracked = [
        ...(Array.isArray(e?.seen) ? e.seen : []),
        ...(Array.isArray(waived[id]) ? waived[id] : []),
      ]
      const rawView = knowledgeSignalView(kind, estateId, correspondents, null, tracked)
      if (rawView.complete && Array.isArray(waived[id])) {
        const next = waived[id].filter((key) => rawView.allNames.has(key))
        if (next.length !== waived[id].length) {
          if (next.length) waived[id] = next
          else delete waived[id]
          changed = true
        }
      }
      const kept = keptOf(game, id)
      const view = knowledgeSignalView(kind, estateId, correspondents, kept, tracked)

      if (e) {
        const removed = knowledgeRemovedCount(e, view)
        if (!awake) {
          dropKnowledgeErrand(game, id)
          changed = true
        } else if (!view.complete) {
          // A capped vault scan cannot prove clearance; hold existing errand unchanged.
        } else if (view.rawCount === 0 || (view.count === 0 && removed > 0)) {
          const amount = view.count === 0 && view.rawCount > 0 && removed > 0 ? removed : null
          cleared.push(clearKnowledgeErrand(game, id, e, now, amount))
          changed = true
        } else if (view.count === 0) {
          dropKnowledgeErrand(game, id)
          changed = true
        } else {
          if (!e.seen?.length && view.items.length) {
            e.seen = view.items
            changed = true
          }
          if (e.left !== view.count || e.removed !== removed) {
            e.left = view.count
            e.removed = removed
            e.n = Math.max(e.n, e.left)
            changed = true
          }
        }
      } else if (waived[id] === true) {
        if (view.rawCount === 0) {
          delete waived[id]
          changed = true
        }
      } else if (awake && view.count > 0) {
        const since = view.oldestDays ? now - view.oldestDays * DAY : now
        errands[id] = {
          kind,
          project: estateId,
          estate: true,
          at: now,
          since,
          goal: 0,
          n: view.count,
          left: view.count,
          raw: view.rawCount,
          seen: view.items,
        }
        posted.push(id)
        changed = true
      }
    }
  }
  return { posted, cleared, changed }
}

export function knowledgeErrandCheck(game, id, correspondents = null, now = Date.now(), catalogTasks = null) {
  const e = game?.errands?.[id]
  if (!e || e.done || (!e.estate && !KNOWLEDGE_ERRAND_KINDS.has(e.kind))) return null
  const t = { ...errandTask(id, e, now), unlocks: [] }
  const reward = G.reward(game, t, now)
  if (!correspondents || correspondents.errors?.length) {
    return {
      loading: !correspondents,
      kind: e.kind,
      estate: true,
      ready: false,
      removed: e.removed || 0,
      remainingCount: e.left || 0,
      remaining: [],
      items: [],
      extra: 0,
      canKeep: false,
      complete: false,
      reward,
      clears: t.clears,
      error: correspondents?.errors?.length ? 'Vault scan incomplete. Rescan notes to verify.' : '',
    }
  }
  const estates = estatesOf(game, correspondents)
  const light = estateLights(game, estates, correspondents, now, catalogTasks).get(e.project)
  const awake = !!light && light.rhythm !== 'resting'
  if (e.kind === 'quiet') {
    const ready = awake && light.tended > e.at
    return {
      loading: false,
      kind: 'quiet',
      estate: true,
      ready,
      removed: ready ? 1 : 0,
      remainingCount: ready ? 0 : 1,
      remaining: [],
      items: [],
      extra: 0,
      canKeep: false,
      complete: true,
      reward,
      clears: t.clears,
      error: '',
    }
  }
  const kept = keptOf(game, id)
  const view = knowledgeSignalView(e.kind, e.project, correspondents, kept, e.seen || [])
  const removed = knowledgeRemovedCount(e, view)
  const ready = awake && view.complete && (view.rawCount === 0 || (view.count === 0 && removed > 0))
  const { items: sigItems, extra } = evidenceItems(e.kind, null, now, kept, null, {
    project: e.project,
    correspondents,
  })
  const seenKeys = new Set(sigItems.map((x) => x.key))
  const items = [
    ...sigItems,
    ...view.items
      .filter((key) => !seenKeys.has(key))
      .map((key) => ({ key, text: key, uri: '' })),
  ]
  const remaining = [...items.map((x) => x.text), ...(extra ? [`and ${extra} more`] : [])]
  return {
    loading: false,
    kind: e.kind,
    estate: true,
    ready,
    removed,
    remainingCount: view.count,
    remaining,
    items,
    extra,
    canKeep: KNOWLEDGE_ERRAND_KINDS.has(e.kind) && view.complete && view.count > 0,
    complete: view.complete,
    reward,
    clears: t.clears,
    error: view.complete ? '' : 'Vault note limit reached; cannot verify clearance automatically.',
  }
}

export function keepKnowledgeErrandItems(
  game,
  id,
  keys,
  correspondents = null,
  now = Date.now(),
  catalogTasks = null,
) {
  const e = game?.errands?.[id]
  if (!e || e.done || !KNOWLEDGE_ERRAND_KINDS.has(e.kind) || !correspondents || correspondents.errors?.length) {
    return { cleared: [], waived: false, kept: 0, changed: false }
  }
  const waived = (game.waived ||= {})
  const existing = keptOf(game, id)
  const view = knowledgeSignalView(e.kind, e.project, correspondents, existing, e.seen || [])
  const all = !keys || !keys.length
  const chosen = (all ? view.items : keys).filter((k) => k && view.allNames.has(k))
  if (!chosen.length) return { cleared: [], waived: false, kept: 0, changed: false }
  const merged = [...new Set([...(Array.isArray(waived[id]) ? waived[id] : []), ...chosen])]
  waived[id] = merged
  if (Array.isArray(e.seen)) e.seen = e.seen.filter((k) => !chosen.includes(k))
  const after = knowledgeSignalView(e.kind, e.project, correspondents, new Set(merged), e.seen || [])
  const removed = knowledgeRemovedCount(e, after)
  if (after.count === 0 && removed === 0) {
    dropKnowledgeErrand(game, id)
    return { cleared: [], waived: true, kept: chosen.length, changed: true }
  }
  if (after.count > 0) {
    if (e.raw == null) e.raw = e.n
    e.n = Math.max(after.count + removed, after.count)
  }
  const { cleared } = applyKnowledgeErrands(game, correspondents, now, catalogTasks)
  return { cleared, waived: false, kept: chosen.length, changed: true }
}

export function waiveKnowledgeErrand(game, id, correspondents = null) {
  const e = game?.errands?.[id]
  if (!e || e.done) return false
  const waived = (game.waived ||= {})
  if (KNOWLEDGE_ERRAND_KINDS.has(e.kind) && correspondents && !correspondents.errors?.length) {
    const view = knowledgeSignalView(e.kind, e.project, correspondents, keptOf(game, id), e.seen || [])
    if (view.items.length) {
      waived[id] = [...new Set([...(Array.isArray(waived[id]) ? waived[id] : []), ...view.items])]
    } else {
      waived[id] = true
    }
  } else {
    waived[id] = true
  }
  dropKnowledgeErrand(game, id)
  return true
}

// Find all Obsidian notes and `.scratch` inquiries linked to a coding city or its Leagues.
export function linkedNotesFor(projectId, correspondents = null, leagueIds = []) {
  if (!projectId || !correspondents) return []
  const leagueSet = new Set(leagueIds || [])
  const hits = []
  const seen = new Set()
  for (const inq of correspondents.inquiries || []) {
    if (!inq?.id || seen.has(inq.id)) continue
    const matchesProject =
      inq.project === projectId ||
      (Array.isArray(inq.projects) && inq.projects.includes(projectId)) ||
      (Array.isArray(inq.links) && inq.links.includes(projectId))
    const matchesLeague =
      leagueSet.size > 0 && Array.isArray(inq.leagues) && inq.leagues.some((l) => leagueSet.has(l))
    if (!matchesProject && !matchesLeague) continue
    seen.add(inq.id)
    hits.push(inq)
  }
  return hits
}

// Draft a read-only critique brief for a cooling draft, inquiry, or vault task.
export function critiqueBrief(item, estate) {
  const title = item?.title || item?.noteTitle || 'Draft note'
  const ref = item?.ref || ''
  const lines = [
    `Critique draft · ${title}`,
    estate?.name ? `Estate: ${estate.name}` : '',
    ref ? `Note path: ${ref}` : '',
    item?.kind ? `Kind: ${item.kind}` : '',
    '',
    'Read the referenced note carefully in read-only mode.',
    '1. Identify unclear claims, missing evidence, or structural gaps.',
    '2. Propose three concrete edits I can make next to move this draft forward (or say plainly if it should be archived).',
    '3. If any part belongs in a software project, name the concrete scope so I can charter it.',
    '',
    'Run read-only. Do not modify any file in the Obsidian vault.',
  ]
  return lines.filter((l) => l !== undefined).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

// Draft a read-only triage brief for loose inbox notes or aging follow-ups.
export function triageBrief(kind, items, estate) {
  const heading =
    kind === 'loose_inbox'
      ? 'Triage loose inbox notes'
      : kind === 'open_followups'
        ? 'Triage aging follow-ups'
        : 'Review cooling drafts'
  const list = (items || [])
    .slice(0, 12)
    .map((item) => `- ${item.ref || item.key || item.title}${item.title && item.ref ? ` (${item.title})` : ''}`)
  const lines = [
    `${heading}${estate?.name ? ' · ' + estate.name : ''}`,
    '',
    list.length ? 'Notes to inspect:\n' + list.join('\n') : 'Inspect the flagged notes in this Estate.',
    '',
    'For each note, recommend:',
    '1. Where it belongs (which Estate folder to file into, or whether to archive it).',
    '2. Which open checkboxes look stale, already answered, or still worth doing.',
    '3. Which actionable items should be chartered into a coding city.',
    '',
    'Run read-only. Do not move, edit, or delete any file in the Obsidian vault.',
  ]
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

// Draft a concise coding brief or roadmap charter citing an Athenaeum note or inquiry
// without copying private vault prose into save.json.
export function charterBrief(inquiry, targetProject, extraReport = '') {
  const lines = [
    `Charter from The Athenaeum · ${inquiry.title}`,
    targetProject?.name ? `Target city: ${targetProject.name}` : '',
    targetProject?.path ? `Project: ${targetProject.path}` : '',
    inquiry.ref ? `Source note: ${inquiry.ref}` : '',
    inquiry.kind ? `Inquiry kind: ${inquiry.kind}` : '',
    '',
    'Read the referenced note first for background context, then propose a clear scope, acceptance criteria, and small first milestone (or roadmap update) for this repository.',
    'Do not modify the Obsidian vault or copy private notes verbatim into public issues.',
  ]
  const base = lines.filter((l) => l !== undefined).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!extraReport?.trim()) return base
  const room = Math.max(0, 31000 - base.length)
  if (room < 300) return base
  const note = extraReport.trim()
  return (
    base +
    '\n\nCritique notes\n' +
    (note.length > room ? note.slice(0, room) + '…' : note)
  )
}
