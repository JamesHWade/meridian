// The Athenaeum (Knowledge Land): note-backed Estates, quiet architectural
// progression, study-days, knowledge-native upkeep, and note-to-city links.

import * as G from './game.mjs'
import { DAY, days } from './errands.mjs'

export const ESTATE_STAGES = [
  { tier: 0, min: 0, name: 'Reading Bench', next: 1 },
  { tier: 1, min: 1, name: 'Study', next: 3 },
  { tier: 2, min: 3, name: 'Garden Cloister', next: 6 },
  { tier: 3, min: 6, name: 'Scriptorium', next: 12 },
  { tier: 4, min: 12, name: 'Grand Archive', next: null },
]

export const KNOWLEDGE_KINDS = ['cooling_draft', 'open_followups', 'loose_inbox']

export function knowledgeWaiveKey(estateId, kind) {
  return `errand:${estateId}/${kind}`
}

// Combine Correspondent Feed estates with manual personal projects (game.custom)
// without removing any existing custom project data or coding city slots.
export function estatesOf(game, correspondents = null) {
  const byId = new Map()
  for (const e of correspondents?.estates || []) {
    if (!e?.id) continue
    byId.set(e.id, {
      id: e.id,
      name: e.name || e.id,
      source: e.source || 'obsidian',
      folder: e.folder || '',
      noteCount: e.noteCount || 0,
      lastTouched: (e.lastTouched || 0) * 1000,
    })
  }
  for (const custom of game?.custom || []) {
    if (!custom?.id || byId.has(custom.id)) continue
    byId.set(custom.id, {
      id: custom.id,
      name: custom.name || custom.id,
      source: 'personal',
      folder: '',
      noteCount: 0,
      lastTouched: custom.founded || 0,
      goal: custom.goal || '',
    })
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
}

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_'
const HASH_LEN = 10
const MAX_STUDY_DAYS_PER_ESTATE = 180
const MAX_SEEN_PER_ESTATE = 25000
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
    if (!raw || raw.project !== id || raw.source === 'errand') return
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

  let stageInfo = ESTATE_STAGES[0]
  for (const row of ESTATE_STAGES) if (totalDone >= row.min) stageInfo = row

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

  const latestMs = Math.max(
    typeof estate === 'object' ? estate?.lastTouched || 0 : 0,
    bucket?.last || 0,
    latestUnseenMs,
    ...personalDone.map((e) => e.time || 0),
  )
  const quiet = latestMs ? days(latestMs, now) : null
  const lightStage = quiet === null ? 'quiet' : quiet >= 60 ? 'misted' : quiet >= 30 ? 'fading' : 'lit'

  return {
    id,
    completions: totalDone,
    openTasks,
    doneTasks: doneNotes,
    studyDays,
    stage: stageInfo,
    lightStage,
    daysQuiet: quiet,
  }
}

// Credit newly checked-off Obsidian tasks once per stable task ID using compact
// packed 60-bit hashes so editing a note never double-counts completions and
// even very large vaults stay well within the save size limit without raw prose.
export function applyAthenaeum(game, correspondents = null, now = Date.now()) {
  if (!game || !correspondents?.tasks?.length) return []
  const study = (game.study ||= {})
  let totalSeenStored = Object.values(study).reduce(
    (sum, b) => sum + (typeof b?.seen === 'string' ? Math.floor(b.seen.length / HASH_LEN) : 0),
    0,
  )
  const byEstate = new Map()
  for (const task of correspondents.tasks) {
    if (task.status !== 'done' || !task.id || !task.estate) continue
    let list = byEstate.get(task.estate)
    if (!list) {
      list = []
      byEstate.set(task.estate, list)
    }
    list.push(task)
  }
  const credited = []
  for (const [estateId, list] of byEstate) {
    const bucket = (study[estateId] ||= { total: 0, days: [], olderDays: 0, seen: '', last: 0 })
    const seenSet = unpackSeen(bucket.seen)
    const daySet = new Set(Array.isArray(bucket.days) ? bucket.days : [])
    const appended = []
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
      if (!bucket.cutoff || day >= bucket.cutoff) daySet.add(day)
    }
    if (!delta) continue
    bucket.total = (bucket.total || 0) + delta
    bucket.seen = (typeof bucket.seen === 'string' ? bucket.seen : '') + appended.join('')
    if (latestAt > (bucket.last || 0)) bucket.last = latestAt
    const sortedDays = [...daySet].sort()
    if (sortedDays.length > MAX_STUDY_DAYS_PER_ESTATE) {
      const evictCount = sortedDays.length - MAX_STUDY_DAYS_PER_ESTATE
      bucket.olderDays = (bucket.olderDays || 0) + evictCount
      bucket.days = sortedDays.slice(evictCount)
      bucket.cutoff = bucket.days[0]
    } else {
      bucket.days = sortedDays
    }
    G.record(
      game,
      'study',
      delta === 1 ? 'Completed 1 note item' : `Completed ${delta} note items`,
      {
        time: latestAt || now,
        project: estateId,
        origin: 'notes',
        count: delta,
        gold: 0,
      },
    )
    credited.push(game.history[0])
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

// Draft a concise coding brief or roadmap charter citing an Athenaeum note or inquiry
// without copying private vault prose into save.json.
export function charterBrief(inquiry, targetProject) {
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
  return lines.filter((l) => l !== undefined).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
