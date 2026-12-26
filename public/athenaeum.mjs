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
  const mergedDays = { ...(bucket?.days || {}) }
  const scannedByDay = new Map()
  for (const t of doneNotes) {
    const day = G.dayOf((t.updatedAt || 0) * 1000 || now)
    scannedByDay.set(day, (scannedByDay.get(day) || 0) + 1)
  }
  for (const [day, count] of scannedByDay) {
    if (bucket?.cutoff && day < bucket.cutoff) continue
    mergedDays[day] = Math.max(mergedDays[day] || 0, count)
  }
  const noteDoneTotal =
    (bucket?.olderCount || 0) + Object.values(mergedDays).reduce((sum, n) => sum + (n || 0), 0)
  const totalDone = noteDoneTotal + personalDone.length

  let stageInfo = ESTATE_STAGES[0]
  for (const row of ESTATE_STAGES) if (totalDone >= row.min) stageInfo = row

  const studyDaySet = new Set(Object.keys(mergedDays))
  for (const e of personalDone) if (e.time) studyDaySet.add(G.dayOf(e.time))
  for (const act of correspondents?.activity || []) {
    if (act.estate === id && act.at) studyDaySet.add(G.dayOf(act.at))
  }
  const studyDays = studyDaySet.size + (bucket?.olderDays || 0)

  const latestMs = Math.max(
    typeof estate === 'object' ? estate?.lastTouched || 0 : 0,
    bucket?.last || 0,
    ...personalDone.map((e) => e.time || 0),
    ...doneNotes.map((t) => (t.updatedAt || 0) * 1000),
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

const MAX_STUDY_DAYS_PER_ESTATE = 180

// Credit newly checked-off Obsidian tasks in compact per-estate daily aggregates
// so large vaults stay well within the save size limit and never store raw prose.
export function applyAthenaeum(game, correspondents = null, now = Date.now()) {
  if (!game || !correspondents?.tasks?.length) return []
  const study = (game.study ||= {})
  const byEstate = new Map()
  for (const task of correspondents.tasks) {
    if (task.status !== 'done' || !task.id || !task.estate) continue
    const at = task.updatedAt ? task.updatedAt * 1000 : now
    const day = G.dayOf(at)
    let info = byEstate.get(task.estate)
    if (!info) {
      info = { byDay: new Map(), latestAt: 0 }
      byEstate.set(task.estate, info)
    }
    info.byDay.set(day, (info.byDay.get(day) || 0) + 1)
    if (at > info.latestAt) info.latestAt = at
  }
  const credited = []
  for (const [estateId, info] of byEstate) {
    const bucket = (study[estateId] ||= { days: {}, olderCount: 0, olderDays: 0, last: 0 })
    bucket.days ||= {}
    let delta = 0
    for (const [day, count] of info.byDay) {
      if (bucket.cutoff && day < bucket.cutoff) continue
      const prev = bucket.days[day] || 0
      if (count > prev) {
        delta += count - prev
        bucket.days[day] = count
      }
    }
    if (info.latestAt > (bucket.last || 0)) bucket.last = info.latestAt
    const sortedDays = Object.keys(bucket.days).sort()
    if (sortedDays.length > MAX_STUDY_DAYS_PER_ESTATE) {
      const evict = sortedDays.slice(0, sortedDays.length - MAX_STUDY_DAYS_PER_ESTATE)
      for (const day of evict) {
        bucket.olderCount = (bucket.olderCount || 0) + (bucket.days[day] || 0)
        bucket.olderDays = (bucket.olderDays || 0) + 1
        delete bucket.days[day]
      }
      bucket.cutoff = sortedDays[sortedDays.length - MAX_STUDY_DAYS_PER_ESTATE]
    }
    if (delta > 0) {
      G.record(
        game,
        'study',
        delta === 1 ? 'Completed 1 note item' : `Completed ${delta} note items`,
        {
          time: info.latestAt || now,
          project: estateId,
          origin: 'notes',
          count: delta,
          gold: 0,
        },
      )
      credited.push(game.history[0])
    }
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
