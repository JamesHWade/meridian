import { errandTask } from './errands.mjs'
import { tidyAdvisor } from './advisor.mjs'
import { tidyDrafter } from './drafts.mjs'
import { tidyBatches, tidyVerdicts } from './batches.mjs'
import { tidyCallings } from './calling.mjs'
import { tidyDistricts, tidyTold } from './calling-districts.mjs'
import { tidyFollies, tidyFooting } from './follies.mjs'
import { tidyDailyAgent } from './daily-agent.mjs'
import { markUnlockUsed, planLimit, tidyBreakthroughs, wonderSiteLimit } from './breakthrough-rules.mjs'
import { isDay, today } from './calendar.mjs'
import { decree, decreeBonus, decrees } from './decrees.mjs'
import { tidyGroups } from './groups.mjs'
import { tidyBearing } from './bearing.mjs'
import { tidyTaskDrafts } from './task-drafts.mjs'
import { buildHold, handoff } from './handoff.mjs'
import { tidyAnswers } from './answers.mjs'
import { facts, tidyScouted } from './left.mjs'
import { march, tidy } from './campaigns.mjs'
import { tidyTalk } from './dialogue.mjs'
import { tidyCities } from './delight.mjs'
import { recordWorkDay, tidyPlayReport } from './play-report.mjs'
import { freshReveal, tidyReveal } from './reveal.mjs'
import { tidySeen } from './upkeep.mjs'
import { rules, estateStageFor } from './rules.mjs'
import { adoptDays, adoptMorning, book, dayFor, dayOn, decreeCatchOn, decreeOn, due, planOf, slotFor, strike, winsOf } from './turns.mjs'
import { maps, wonders, seasons } from './world.mjs'

export { maps, wonders, seasons }
export { dayOf, today } from './calendar.mjs'
export * from './turns.mjs'
export const ATHENAEUM_SLOTS = 5
export const totalWonders = maps.length * wonders.length
export const season = (game) => (game.turn - 1) % seasons.length
export const date = (game) => seasons[season(game)] + ', Year ' + Math.ceil(game.turn / seasons.length)
const numerals = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']
export const numeral = (n) => numerals[n] || String(n)

export function isEstate(game, id, correspondents = null) {
  if (!id || typeof id !== 'string') return false
  if (id.startsWith('athenaeum:')) return true
  if (Array.isArray(game?.athenaeumPins) && game.athenaeumPins.includes(id)) return true
  if (Array.isArray(game?.custom) && game.custom.some((c) => c?.id === id && c.study)) return true
  if (Array.isArray(correspondents?.estates) && correspondents.estates.some((e) => e?.id === id)) return true
  return false
}

export function estateTier(game, id, beforeDay = '') {
  const bucket = game?.study?.[id]
  const baseNotes = bucket?.total || 0
  const afterNotes = beforeDay
    ? earned(game).filter(
        (e) => e.project === id && e.origin === 'notes' && dayFor(game, e) > beforeDay,
      ).length
    : 0
  const afterBaseline = beforeDay
    ? (game?.history || [])
        .filter((e) => e.kind === 'study' && e.project === id)
        .reduce((sum, e) => {
          if (e.days && typeof e.days === 'object') {
            return (
              sum +
              Object.entries(e.days).reduce(
                (n, [d, count]) => (d > beforeDay ? n + (Number(count) || 0) : n),
                0,
              )
            )
          }
          return dayFor(game, e) > beforeDay ? sum + (Number(e.count) || 1) : sum
        }, 0)
    : 0
  const personal = earned(game).filter(
    (e) => e.project === id && e.origin !== 'notes' && (!beforeDay || dayFor(game, e) <= beforeDay),
  ).length
  return estateStageFor(Math.max(0, baseNotes - afterNotes - afterBaseline) + personal).tier
}

export function catalog(inventory, game, now = Date.now(), correspondents = null) {
  const projects = new Map(
    [
      ...inventory.projects,
      ...game.custom.map((p) => (p?.study ? { ...p, estate: true } : p)),
    ].map((p) => [p.id, p]),
  )
  for (const est of correspondents?.estates || []) {
    if (!est?.id) continue
    projects.set(est.id, {
      id: est.id,
      name: est.name || est.id,
      group: 'The Athenaeum',
      estate: true,
      source: est.source || 'obsidian',
      vault: est.vault || '',
      folder: est.folder || '',
      configured: !!est.configured,
      noteCount: est.noteCount || 0,
      lastTouched: (est.lastTouched || 0) * 1000,
    })
  }
  const clonedRepos = new Set(
    [...projects.values()].map((p) => p.repo?.toLowerCase()).filter(Boolean),
  )
  for (const wp of inventory.portfolio?.watchports || []) {
    const repo = typeof wp?.repo === 'string' ? wp.repo.toLowerCase() : ''
    if (!repo || clonedRepos.has(repo)) continue
    const id = 'watchport:' + repo
    if (!projects.has(id)) {
      projects.set(id, {
        id,
        name: wp.name || repo.split('/').at(-1),
        repo,
        group: 'Foreign',
        watchport: true,
      })
    }
  }
  const source = new Map(inventory.tasks.map((t) => [t.id, t]))
  const savedAzureCities = game.azure?.cities || {}
  for (const [id, task] of source) {
    if (task.source === 'azure') {
      const chosen = savedAzureCities[id]
      if (chosen && projects.has(chosen) && chosen !== task.project) {
        source.set(id, { ...task, project: chosen })
      }
    }
  }
  for (const item of inventory.azure?.ambiguous || []) {
    if (!item?.id || item.completed || source.has(item.id)) continue
    const chosen = savedAzureCities[item.id]
    if (chosen && projects.has(chosen)) {
      const resolved = { ...item, project: chosen }
      delete resolved.candidates
      source.set(item.id, resolved)
    }
  }
  const unassignedAzure = new Map(
    (inventory.azure?.unassigned || [])
      .filter((u) => u && typeof u.id === 'string')
      .map((u) => [u.id, u]),
  )
  const doneNotes = new Set()
  for (const nt of correspondents?.tasks || []) {
    if (!nt?.id || !nt.estate) continue
    if (nt.status === 'done') {
      doneNotes.add(nt.id)
      continue
    }
    source.set(nt.id, {
      id: nt.id,
      project: nt.estate,
      source: 'notes',
      title: nt.title || nt.id,
      status: 'todo',
      due: nt.due || '',
      ref: nt.ref || '',
      noteTitle: nt.noteTitle || '',
      uri: nt.uri || '',
      tags: Array.isArray(nt.tags) ? nt.tags : [],
      links: Array.isArray(nt.links) ? nt.links : [],
      leagues: Array.isArray(nt.leagues) ? nt.leagues : [],
      updatedAt: nt.updatedAt || 0,
      vault: nt.vault || '',
      blockedBy: [],
      checklist: [],
    })
  }
  const tasks = new Map()
  const closed = new Set(inventory.closed?.map((t) => t.id))
  // Preserve local notes and planned work if a refresh drops a ticket.
  for (const [id, copy] of Object.entries(game.copies)) {
    if (!source.has(id)) {
      if (copy.source === 'azure' && unassignedAzure.has(id)) {
        const fresh = unassignedAzure.get(id)
        const chosen = savedAzureCities[id]
        const project =
          (chosen && projects.has(chosen) ? chosen : '') || fresh.project || copy.project
        const merged = { ...copy, ...fresh, project, unassigned: true, missing: false }
        delete merged.candidates
        source.set(id, merged)
        continue
      }
      const done = copy.source === 'notes' && doneNotes.has(id)
      source.set(id, {
        ...copy,
        ...(done ? { status: 'done' } : {}),
        missing: copy.source !== 'manual' && copy.source !== 'notes' && !done,
      })
    }
  }
  for (const [id, e] of Object.entries(game.errands || {})) source.set(id, errandTask(id, e, now))
  for (const [id, t] of source) {
    const task = {
      ...t,
      ...game.changes[id],
      ...(game.scouted?.[id] && { scouted: game.scouted[id] }),
      unlocks: [],
      sourceBlocked: t.sourceBlocked ?? (t.status === 'blocked' && !t.blockedBy?.length && !t.requires),
    }
    // A local completion tick follows its acceptance text across a rescan.
    if (task.ticks)
      task.checklist = (task.checklist || []).map((c) => {
        const tick = task.ticks.find((x) => x.text === c.text)
        return tick ? { ...c, done: tick.done } : c
      })
    // A saved copy closes with its ticket, unless you reopened it here.
    if (task.missing && closed.has(id) && game.changes[id]?.status !== 'todo') task.status = 'done'
    if (!projects.has(t.project))
      projects.set(t.project, { id: t.project, name: t.project, group: 'Offline', offline: true })
    if (task.openPulls?.length && inventory.errors?.[t.project]) task.pullsStale = true
    tasks.set(id, task)
  }
  for (const t of tasks.values()) {
    const deps = [...(t.blockedBy || []), ...(t.dependency ? [t.dependency] : [])]
    t.waiting = deps.filter((id) => tasks.get(id)?.status !== 'done')
    if (t.status === 'done') continue
    // Also cover "Part of" links and older imports without a child count.
    const parent = t.parent && !t.missing && tasks.get(t.parent)
    if (parent && parent !== t) parent.hasOpenChildren = true
    const manualBlock =
      game.changes[t.id]?.status === 'blocked' || (t.source === 'manual' && t.status === 'blocked')
    const external = externalGate(t, tasks)
    const gate = external && t.clearance !== external
    const linked = t.waiting.filter((id) => tasks.has(id))
    if (manualBlock || linked.length || gate) t.status = 'blocked'
    else if (t.status === 'blocked') t.status = 'todo'
    if (!manualBlock && !gate && !t.archived && linked.length === 1) {
      tasks.get(linked[0]).unlocks.push(t.id)
    }
  }
  const campaign = march(game, tasks, inventory)
  if (campaign?.next?.state === 'ready') campaign.next.task.lead = true
  return { tasks, projects, campaign }
}

export function externalGate(t, tasks) {
  const unresolved = t.waiting
    .filter((id) => !tasks.has(id))
    .map((id) => id.replace(/^gh:/, '').replace(/^ado:[^#]+#/, 'Work item #'))
  const sourceLock = t.source !== 'manual' && t.sourceBlocked
  return [t.requires, ...unresolved, sourceLock ? 'Source marked blocked' : '']
    .filter(Boolean)
    .join(' · ')
}

// Store only deliberate edits so refreshes can still update imported fields.
export function edits(task, fields) {
  const defaults = { priority: 'normal', memo: '', due: '', dependency: '' }
  const delta = {}
  for (const [key, value] of Object.entries(fields)) {
    if (JSON.stringify(value) !== JSON.stringify(task[key] ?? defaults[key])) delta[key] = value
  }
  return delta
}

export const SCHEMA_VERSION = 1
export const FOCUS_PRESETS = [15, 25, 45]
export const focusMinutes = (game) => (FOCUS_PRESETS.includes(game?.focusMin) ? game.focusMin : 25)
const VALID_STANCES = new Set(['sovereign', 'allied', 'foreign'])

function tidyStances(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const clean = {}
  for (const [key, value] of Object.entries(raw)) {
    if (typeof key !== 'string' || typeof value !== 'string') continue
    const target = key.trim().toLowerCase()
    const stance = value.trim().toLowerCase()
    if (target && VALID_STANCES.has(stance)) clean[target] = stance
  }
  return clean
}

const AZURE_WI_ID = /^ado:[a-z0-9-]+#\d+$/i
const AZURE_SCOPE = /^[a-z0-9-]+\/[0-9a-f-]{36}$/i
const AZURE_GUID = /^[0-9a-f-]{36}$/i

function tidyAzure(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const cities = {}
  if (raw.cities && typeof raw.cities === 'object' && !Array.isArray(raw.cities)) {
    for (const [wiId, projectId] of Object.entries(raw.cities)) {
      if (
        typeof wiId === 'string' &&
        AZURE_WI_ID.test(wiId) &&
        typeof projectId === 'string' &&
        projectId.trim()
      ) {
        cities[wiId.toLowerCase()] = projectId.trim()
      }
    }
  }
  const teams = {}
  if (raw.teams && typeof raw.teams === 'object' && !Array.isArray(raw.teams)) {
    for (const [scope, ids] of Object.entries(raw.teams)) {
      if (typeof scope !== 'string' || !AZURE_SCOPE.test(scope) || !Array.isArray(ids)) continue
      const clean = [...new Set(ids.filter((x) => typeof x === 'string' && AZURE_GUID.test(x)).map((x) => x.toLowerCase()))]
      if (clean.length) teams[scope.toLowerCase()] = clean
    }
  }
  if (!Object.keys(cities).length && !Object.keys(teams).length) return null
  return {
    ...(Object.keys(cities).length ? { cities } : {}),
    ...(Object.keys(teams).length ? { teams } : {}),
  }
}

function tidyLeagues(raw) {
  if (!Array.isArray(raw)) return []
  const leagues = []
  const seen = new Set()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    const rawId = typeof entry.id === 'string' && entry.id.trim() ? entry.id : name
    const id = rawId.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
    if (!id || !name || seen.has(id)) continue
    const members = Array.isArray(entry.members)
      ? [...new Set(entry.members.filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim()))]
      : []
    if (!members.length) continue
    seen.add(id)
    leagues.push({ id, name, members })
  }
  return leagues
}

export function initial(inventory) {
  const stances = inventory.portfolio?.stances || {}
  const ids = (inventory.projects || [])
    .filter((p) => {
      if (p.watchport) return false
      const byId = stances[p.id?.toLowerCase()]
      const byRepo = p.repo ? stances[p.repo.toLowerCase()] : ''
      return (byId || byRepo) !== 'foreign'
    })
    .map((p) => p.id)
  return {
    schema: SCHEMA_VERSION,
    turn: 1,
    day: '',
    dawn: 0,
    since: { day: today(), turn: 0 },
    rise: { read: '', mark: 0 },
    gold: 25,
    region: 0,
    chatter: true,
    custom: [],
    changes: {},
    copies: {},
    plan: [],
    history: [],
    ageDayCredit: 0,
    batches: [],
    verdicts: tidyVerdicts(null),
    breakthroughs: tidyBreakthroughs(null),
    built: [],
    pins: maps.map((m) => m.slots.map(() => ids.shift() || null)),
    athenaeumPins: Array(ATHENAEUM_SLOTS).fill(null),
    stances: {},
    leagues: [],
    dismissedLeagues: [],
    portSeals: [],
    sound: false,
    ambience: true,
    music: true,
    reveal: freshReveal(),
  }
}

// Normalize older or partial saves cleanly without dropping player progress.
export function migrate(raw, inventory = { projects: [], tasks: [] }) {
  if (!raw || typeof raw !== 'object') return initial(inventory)
  const game = { ...raw }
  game.schema = Math.max(SCHEMA_VERSION, Number.isInteger(game.schema) ? game.schema : 0)
  game.turn = Number.isInteger(game.turn) && game.turn >= 1 ? game.turn : 1
  game.gold = Number.isFinite(game.gold) && game.gold >= 0 ? Math.round(game.gold) : 0
  game.region = Number.isInteger(game.region) ? ((game.region % maps.length) + maps.length) % maps.length : 0
  game.custom = Array.isArray(game.custom) ? game.custom : []
  game.changes = game.changes && typeof game.changes === 'object' ? game.changes : {}
  game.copies = game.copies && typeof game.copies === 'object' ? game.copies : {}
  game.breakthroughs = tidyBreakthroughs(game.breakthroughs)
  game.history = Array.isArray(game.history) ? game.history : []
  game.batches = tidyBatches(game.batches)
  game.verdicts = tidyVerdicts(game.verdicts)
  if (game.advisor !== undefined) game.advisor = tidyAdvisor(game.advisor)
  if (game.dailyAgent !== undefined) game.dailyAgent = tidyDailyAgent(game.dailyAgent)
  if (game.drafter !== undefined) game.drafter = tidyDrafter(game.drafter)
  if (game.bearing !== undefined) game.bearing = tidyBearing(game.bearing)
  if (game.taskDrafts !== undefined) game.taskDrafts = tidyTaskDrafts(game.taskDrafts)
  const playReport = tidyPlayReport(game.playReport)
  if (playReport) game.playReport = playReport
  else delete game.playReport
  const planDay = game.day || slotFor(game).day
  game.plan = Array.isArray(game.plan) ? game.plan.slice(0, Math.max(3, planLimit(game, planDay))) : []
  game.built = Array.isArray(game.built)
    ? [...new Set(game.built.filter((i) => Number.isInteger(i) && i >= 0 && i < maps.length * 3))]
    : []
  game.raised = Object.fromEntries(
    Object.entries(game.raised || {}).filter(([i, n]) => game.built.includes(+i) && Number.isInteger(n) && n > 0),
  )
  // A wonder with no memory of being watched has already been seen.
  const shown = Object.entries(game.shown && typeof game.shown === 'object' ? game.shown : {})
  game.shown = Object.fromEntries(
    shown.filter(([i, n]) => +i >= 0 && +i < totalWonders && Number.isInteger(n) && n >= 0 && n <= raisedTo(game, +i)),
  )
  const fallbackPins = maps.map((m) => m.slots.map(() => null))
  game.pins = maps.map((_, r) => {
    const row = Array.isArray(game.pins?.[r]) ? game.pins[r] : fallbackPins[r]
    return Array.from({ length: 6 }, (_, s) => (typeof row[s] === 'string' && row[s] ? row[s] : null))
  })
  const rawAthPins = Array.isArray(game.athenaeumPins) ? game.athenaeumPins : []
  const seenAthPins = new Set()
  game.athenaeumPins = Array.from({ length: ATHENAEUM_SLOTS }, (_, idx) => {
    const val = typeof rawAthPins[idx] === 'string' && rawAthPins[idx] ? rawAthPins[idx] : null
    if (!val || seenAthPins.has(val)) return null
    seenAthPins.add(val)
    return val
  })
  game.stances = tidyStances(game.stances)
  game.leagues = tidyLeagues(game.leagues)
  game.dismissedLeagues = Array.isArray(game.dismissedLeagues)
    ? [...new Set(game.dismissedLeagues.filter((key) => typeof key === 'string'))]
    : []
  game.portSeals = Array.isArray(game.portSeals)
    ? game.portSeals
        .filter((s) => s && typeof s.id === 'string' && s.id && typeof s.name === 'string' && s.name)
        .map((s) => ({ id: s.id, name: s.name, repo: typeof s.repo === 'string' ? s.repo : '', at: Number(s.at) || 0 }))
    : []
  game.sound = !!game.sound
  game.ambience = game.ambience !== false
  game.music = game.music !== false
  game.chatter = game.chatter !== false
  game.peril = game.peril === 'cozy' ? 'cozy' : 'standard'
  game.reveal = tidyReveal(Object.hasOwn(raw, 'reveal') ? raw.reveal : undefined)
  if (FOCUS_PRESETS.includes(game.focusMin)) game.focusMin = game.focusMin
  else delete game.focusMin
  if (game.milestones && typeof game.milestones === 'object' && !Array.isArray(game.milestones)) {
    const clean = {}
    for (const [k, v] of Object.entries(game.milestones)) {
      if (typeof k === 'string' && k && Number.isFinite(v)) clean[k] = v
    }
    game.milestones = clean
  } else if ('milestones' in game) {
    delete game.milestones
  }
  if (game.study && typeof game.study === 'object' && !Array.isArray(game.study)) {
    const clean = {}
    for (const [eid, rawBucket] of Object.entries(game.study)) {
      if (!eid || !rawBucket || typeof rawBucket !== 'object' || Array.isArray(rawBucket)) continue
      const days = Array.isArray(rawBucket.days)
        ? [...new Set(rawBucket.days.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))]
        : []
      const seen =
        typeof rawBucket.seen === 'string' && rawBucket.seen.length % 10 === 0 ? rawBucket.seen : ''
      const open =
        typeof rawBucket.open === 'string' && rawBucket.open.length % 10 === 0 ? rawBucket.open : ''
      const total = Number.isInteger(rawBucket.total) && rawBucket.total >= 0 ? rawBucket.total : 0
      const baselined =
        typeof rawBucket.baselined === 'boolean'
          ? rawBucket.baselined
          : total > 0 || seen.length > 0
      clean[eid] = {
        total,
        days,
        olderDays: Number.isInteger(rawBucket.olderDays) && rawBucket.olderDays > 0 ? rawBucket.olderDays : 0,
        seen,
        ...(open ? { open } : {}),
        ...(Number.isInteger(rawBucket.lastDone) && rawBucket.lastDone >= 0
          ? { lastDone: rawBucket.lastDone }
          : {}),
        last: Number.isFinite(rawBucket.last) && rawBucket.last > 0 ? rawBucket.last : 0,
        baselined,
        ...(typeof rawBucket.cutoff === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawBucket.cutoff)
          ? { cutoff: rawBucket.cutoff }
          : {}),
      }
    }
    game.study = clean
  } else if ('study' in game) {
    delete game.study
  }
  if (Array.isArray(game.dispatches)) {
    game.dispatches = game.dispatches
      .filter((d) => d && typeof d.title === 'string' && d.title.trim())
      .slice(0, 60)
  } else if ('dispatches' in game) {
    delete game.dispatches
  }
  adoptDays(game)
  if (!Number.isSafeInteger(game.ageDayCredit) || game.ageDayCredit < 0)
    game.ageDayCredit = legacyAgeCredit(game)
  adoptMorning(game)
  const { day: written, text } = game.entry || {}
  if (isDay(written) && typeof text === 'string') game.entry = { day: written, text }
  else delete game.entry
  game.seen = tidySeen(game.seen)
  if (!game.seen) delete game.seen
  game.talk = tidyTalk(game.talk)
  if (!game.talk) delete game.talk
  const cities = tidyCities(game.cities)
  if (cities) game.cities = cities
  else delete game.cities
  const callings = tidyCallings(game.callings)
  if (callings) game.callings = callings
  else delete game.callings
  const districts = tidyDistricts(game.districts)
  if (districts) game.districts = districts
  else delete game.districts
  const told = tidyTold(game.districtsTold)
  if (told) game.districtsTold = told
  else delete game.districtsTold
  const follies = tidyFollies(game.follies)
  if (follies) game.follies = follies
  else delete game.follies
  const footing = tidyFooting(game.footing, follies, game.history)
  if (footing) game.footing = footing
  else delete game.footing
  if (game.folliesTold !== true) delete game.folliesTold
  const { day, was } = game.morning || {}
  if (/^\d{4}-\d{2}-\d{2}$/.test(day) && ['sent', 'dismissed'].includes(was)) game.morning = { day, was }
  else delete game.morning
  if (game.waived && typeof game.waived === 'object' && !Array.isArray(game.waived)) {
    const clean = {}
    for (const [id, value] of Object.entries(game.waived)) {
      if (value === true) clean[id] = true
      else if (Array.isArray(value)) {
        const items = [...new Set(value.filter((x) => typeof x === 'string' && x))]
        if (items.length) clean[id] = items
      }
    }
    game.waived = clean
  } else if ('waived' in game) {
    delete game.waived
  }
  // A lookout means nothing unless its advisory is also set aside.
  const lookouts = {}
  for (const [id, keys] of Object.entries(game.lookouts || {})) {
    const aside = game.waived?.[id]
    const clean = Array.isArray(keys) && Array.isArray(aside) ? aside.filter((key) => keys.includes(key)) : []
    if (clean.length) lookouts[id] = clean
  }
  if (Object.keys(lookouts).length) game.lookouts = lookouts
  else delete game.lookouts
  const scouted = tidyScouted(game.scouted)
  if (scouted) game.scouted = scouted
  else delete game.scouted
  const answers = tidyAnswers(game.answers)
  if (answers) game.answers = answers
  else delete game.answers
  const groups = tidyGroups(game.groups, game.envoys)
  if (groups) game.groups = groups
  else delete game.groups
  if (
    game.decree &&
    typeof game.decree === 'object' &&
    !Array.isArray(game.decree) &&
    decrees[game.decree.id] &&
    Number.isInteger(game.decree.turn) &&
    game.decree.turn >= 1
  ) {
    const d = game.decree
    const stake = Number.isFinite(d.stake) && d.stake > 0 ? Math.round(d.stake) : 0
    const tracked = d.tracked === true || stake > 0
    game.decree = {
      id: d.id,
      turn: d.turn,
      earned: Number.isInteger(d.earned) && d.earned >= 0 ? d.earned : 0,
      ...(Number.isFinite(d.at) && d.at >= 0 ? { at: d.at } : {}),
      ...(stake > 0 ? { stake } : {}),
      ...(tracked ? { tracked: true } : { legacy: true }),
    }
  } else if ('decree' in game) {
    delete game.decree
  }
  const azure = tidyAzure(game.azure)
  if (azure) game.azure = azure
  else delete game.azure
  tidy(game)
  return game
}

// Errands live in their own ledger, so they need no saved copy.
// Vault tasks keep only minimal metadata so raw note prose never enters the save.
export function remember(game, t) {
  if (t.source !== 'errand' && !game.copies[t.id]) {
    if (t.source === 'notes') {
      game.copies[t.id] = {
        id: t.id,
        project: t.project,
        source: 'notes',
        title: t.title || t.id,
        due: t.due || '',
        ref: t.ref || '',
        noteTitle: t.noteTitle || '',
        uri: t.uri || '',
        vault: t.vault || '',
        status: t.status || 'todo',
      }
      return
    }
    const copy = { ...t }
    delete copy.waiting
    delete copy.unlocks
    delete copy.lead
    delete copy.hasOpenChildren
    delete copy.openPulls
    delete copy.pullsStale
    delete copy.merged
    delete copy.scouted
    delete copy.candidates
    game.copies[t.id] = copy
  }
}
export function plan(game, t) {
  const limit = planLimit(game)
  if (
    game.plan.includes(t.id) ||
    game.plan.length >= limit ||
    ['done', 'blocked'].includes(t.status) ||
    t.archived
  )
    return false
  remember(game, t)
  book(game)
  game.plan.push(t.id)
  if (game.plan.length > 3) markUnlockUsed(game, 'fourth_plan_slot')
  return true
}
export function change(game, t, fields) {
  remember(game, t)
  game.changes[t.id] = { ...game.changes[t.id], ...fields }
  // Finished or shelved work has nobody left to wait for.
  if (fields.archived || fields.status === 'done') {
    delete game.envoys?.[t.id]
    delete game.scouted?.[t.id]
  }
  if (fields.archived || fields.status === 'blocked') game.plan = game.plan.filter((id) => id !== t.id)
}
// Tick one thing a task lists, by its words, wherever the player found it.
export function tick(game, t, text, done) {
  change(game, t, { ticks: [...(t.ticks || []).filter((x) => x.text !== text), { text, done }] })
}
export const earned = (game) => game.history.filter((e) => e.kind === 'complete')
export const level = (game, id, test = () => true) =>
  1 + Math.floor(earned(game).filter((e) => e.project === id && test(e)).length / 3)
// Finished work puts its own day in play. Everything else only notes the day.
export function record(game, kind, title, details = {}) {
  const time = details.time ?? Date.now()
  if (kind !== 'complete')
    return void game.history.unshift({ kind, title, time, turn: slotFor(game).turn, day: dayOn(game, time), ...details })
  const slot = book(game, time)
  const { turn, day, before } = slot
  const paused = details.pausedWonder ?? decreeCatchOn(game, slot, time) === 'bulwark'
  // An old save's last long turn holds several days, so its work goes unnamed.
  const entry = {
    kind,
    title,
    time,
    turn,
    ...(before && turn ? {} : { day }),
    ...details,
    ...(paused ? { pausedWonder: true } : {}),
  }
  game.history.unshift(entry)
  strike(game, slot, entry)
  if (details.errand !== 'behind' && day) recordWorkDay(game, day)
}

// Voyages count each city once a day. Ages count the whole realm once.
// Both leave out study work and pulling other people's commits.
const tended = (e) =>
  e.kind === 'complete' &&
  e.project &&
  e.errand !== 'behind' &&
  !e.estate &&
  e.origin !== 'notes' &&
  !String(e.project).startsWith('athenaeum:')
export const days = (game, test = () => true) =>
  new Set(game.history.filter((e) => tended(e) && test(e)).map((e) => e.project + ' ' + dayFor(game, e))).size
export const activeDays = (game, test = () => true) =>
  new Set(game.history.filter((e) => tended(e) && test(e)).map((e) => dayFor(game, e))).size

export const DAYS_PER_AGE = 20

// Each old age took another 40, 80, 120, ... city-days. Convert each stretch
// separately so even work beyond the next goal carries over. Save only the
// difference once, so a busy day after the upgrade can never add extra credit.
function legacyAgeCredit(game) {
  let remaining = days(game)
  let converted = 0
  for (let span = 40; remaining > 0; span += 40) {
    converted += Math.ceil((Math.min(remaining, span) * DAYS_PER_AGE) / span)
    remaining -= span
  }
  return Math.max(0, converted - activeDays(game))
}

export const ageOf = (game) => 1 + game.history.filter((e) => e.kind === 'age').length
export const rank = (game, index) => (game.built.includes(index) ? 1 + (game.raised?.[index] || 0) : 0)
export const wonderTitle = (index, rank = 1) =>
  wonders[index % wonders.length].name +
  ' · ' +
  maps[Math.floor(index / wonders.length)].name +
  (rank > 1 ? ' · Rank ' + numeral(rank) : '')
export const count = (game, type) =>
  game.built.filter((i) => i % 3 === type).reduce((sum, i) => sum + rank(game, i), 0)
export const stones = (game) => game.built.reduce((sum, i) => sum + rank(game, i), 0)
// Upkeep recurs, so each errand carries its own receipt.
const receipt = (t) => t.receipt || t.id
export const credited = (e, t) =>
  (e.kind === 'complete' || !!e.joined) && (e.task === receipt(t) || !!e.links?.includes(receipt(t)))

// A city pays in full for three tasks a day, then half, then a token. Agents
// make volume cheap, so gold follows where your attention went.
function wage(game, t, { day }) {
  const n = earned(game).filter(
    (e) => e.project === t.project && e.origin !== 'errand' && dayFor(game, e) === day,
  ).length
  return n < 3 ? rules.taskFirst : n < 6 ? rules.taskNext : rules.taskRest
}

// Itemized, so the game can always say why something pays what it pays, and
// what a decree's catch gave up on this completion.
export function payoutDetail(game, t, now = Date.now(), slot = slotFor(game, now)) {
  if (game.history.some((e) => credited(e, t))) {
    return { parts: [], gold: 0, decreeId: '', decreeGain: 0, decreeCost: 0, pausedWonder: false }
  }
  const wins = winsOf(game, slot)
  const id = decreeOn(game, slot, now)
  const catchId = decreeCatchOn(game, slot, now)
  let decreeCost = 0
  let base = t.bounty || wage(game, t, slot)
  if (!t.bounty && catchId === 'tour' && wins.some((e) => e.project === t.project)) {
    decreeCost += Math.max(0, base - rules.taskRest)
    base = Math.min(base, rules.taskRest)
  }
  const parts = [[t.bounty ? 'Bounty' : 'Task', base]]
  const add = (label, gold) => gold && parts.push([label, gold])
  if (planOf(game, slot).includes(t.id)) {
    if (catchId === 'harbor') decreeCost += rules.planned
    else add('Planned', rules.planned)
  }
  if (!wins.length) {
    const obs = count(game, 0) * rules.observatory
    if (catchId === 'gates') decreeCost += obs
    else add('Observatory', obs)
  } else if (!wins.some((e) => e.project === t.project)) {
    const guild = count(game, 1) * rules.guildhall
    if (catchId === 'roads') decreeCost += guild
    else add('Guildhall', guild)
  }
  const decreeGain = decreeBonus(id, t, wins, { legacy: !!(id && !catchId) })
  add(decrees[id]?.name, decreeGain)
  const gold = parts.reduce((sum, [, g]) => sum + g, 0)
  return { parts, gold, decreeId: id, decreeGain, decreeCost, pausedWonder: catchId === 'bulwark' }
}
export const payout = (game, t, now = Date.now(), slot = slotFor(game, now)) =>
  payoutDetail(game, t, now, slot).parts
export const reward = (game, t, now = Date.now(), slot = slotFor(game, now)) =>
  payoutDetail(game, t, now, slot).gold
export function complete(game, t) {
  if (
    t.status === 'done' ||
    t.status === 'blocked' ||
    t.archived ||
    t.source === 'errand' ||
    t.source === 'notes'
  )
    return false
  const detail = payoutDetail(game, t)
  const gold = detail.gold
  game.gold += gold
  change(game, t, { status: 'done', finished: Date.now() })
  if (game.timer?.id === t.id) game.timer = null
  const estate = isEstate(game, t.project)
  record(game, gold ? 'complete' : 'repeat', t.title, {
    task: t.id,
    project: t.project,
    gold,
    ...((detail.decreeGain || detail.decreeCost) && detail.decreeId ? { decree: detail.decreeId } : {}),
    ...(detail.decreeGain ? { decreeGain: detail.decreeGain } : {}),
    ...(detail.decreeCost ? { decreeCost: detail.decreeCost } : {}),
    ...(estate ? { estate: true } : {}),
    ...(t.unlocks?.length ? { opened: t.unlocks.length } : {}),
  })
  return true
}
// Gold breaks the ground, and the next finished tasks raise the wonder. The
// history holds both, so progress survives reloads, imports and Undo without a
// counter of its own.
export const COURSES = 3
const siteRecord = (e) =>
  e.kind === 'ground' && Number.isInteger(e.wonder) && e.wonder >= 0 && e.wonder < totalWonders
export function works(game) {
  const sites = new Map()
  let wins = 0
  for (const e of game.history) {
    if (e.kind === 'complete' && !e.pausedWonder) wins++
    else if (siteRecord(e) && !sites.has(e.wonder) && e.rank === rank(game, e.wonder) + 1)
      sites.set(e.wonder, { wonder: e.wonder, rank: e.rank, done: Math.min(wins, COURSES) })
  }
  return [...sites.values()]
}
// How many of a type stood when a day ended. The dates of the ground and of the
// tasks decide, so it doesn't matter when either was imported.
export function countOn(game, type, day) {
  let total = count(game, type)
  let wins = 0
  for (const e of game.history) {
    if (e.kind !== 'complete' && !(siteRecord(e) && e.wonder % 3 === type)) continue
    const then = dayFor(game, e) <= day
    if (e.kind === 'complete') wins += then && !e.pausedWonder
    else total += (then && wins >= COURSES) - (e.rank <= rank(game, e.wonder))
  }
  return total
}
export const sitesIn = (game, region) =>
  works(game).filter((s) => Math.floor(s.wonder / wonders.length) === region)
export const siteIn = (game, region) => sitesIn(game, region)[0]

// Finished sites join the realm here and nowhere else.
export function settle(game) {
  const risen = works(game).filter((s) => s.done >= COURSES)
  for (const { wonder, rank: n } of risen) {
    if (n > 1) (game.raised ||= {})[wonder] = n - 1
    else game.built.push(wonder)
    record(game, 'build', wonderTitle(wonder, n), { wonder, rank: n })
  }
  return risen
}

const favourite = (region, type, taken) => {
  const free = maps[region].grounds.filter((g) => !taken.has(g))
  return free.find((g) => g.suits === type) || free[0]
}
// Where each wonder of a region stands. Wonders from before there was a choice
// take the ground that suits them.
export function standing(game, region) {
  const spots = new Map()
  const taken = new Set()
  const chosen = (index) => {
    const id = game.history.find((e) => siteRecord(e) && e.wonder === index)?.ground
    return maps[region].grounds.find((g) => g.id === id)
  }
  const activeSites = new Set(sitesIn(game, region).map((s) => s.wonder))
  const here = wonders
    .map((_, n) => region * wonders.length + n)
    .filter((index) => game.built.includes(index) || activeSites.has(index))
    .sort((a, b) => Number(!!chosen(b)) - Number(!!chosen(a)))
  for (const index of here) {
    const wish = chosen(index)
    const spot = wish && !taken.has(wish) ? wish : favourite(region, index % wonders.length, taken)
    taken.add(spot)
    spots.set(index, spot)
  }
  return spots
}
// The grounds a wonder could take, best first. One that stands stays put.
export function openGrounds(game, index) {
  const region = Math.floor(index / wonders.length)
  const spots = standing(game, region)
  if (spots.has(index)) return [spots.get(index)]
  const taken = new Set(spots.values())
  const best = favourite(region, index % wonders.length, taken)
  return [best, ...maps[region].grounds.filter((g) => g !== best && !taken.has(g))]
}

// What the player has already watched rise. The rest waits for the map.
export const raisedTo = (game, index) =>
  rank(game, index) * COURSES + (works(game).find((s) => s.wonder === index)?.done || 0)
export const shownTo = (game, index) => game.shown?.[index] ?? raisedTo(game, index)
export const unseen = (game) =>
  Array.from({ length: totalWonders }, (_, index) => index).filter(
    (index) => shownTo(game, index) < raisedTo(game, index),
  )

// Every wonder makes the next one dearer, from the day its ground is broken.
// Once all nine stand, raising them compounds, so gold keeps its meaning
// however fast it arrives.
export function price(game, index) {
  const n = stones(game) + works(game).length
  const scale = n < totalWonders ? 1 + n / 2 : (1 + totalWonders / 2) * 1.1 ** (n - totalWonders)
  return Math.round((wonders[index % 3].cost * scale) / 5) * 5
}
// Each age lets every wonder rise by one rank.
export const raisable = (game, index) => rank(game, index) < ageOf(game)
// Break ground. Each region keeps one site going (or two after Blast Furnace),
// and the price is paid here.
export function build(game, index, ground = '') {
  if (decreeCatchOn(game, slotFor(game)) === 'bulwark') return false
  if (!Number.isInteger(index) || index < 0 || index >= totalWonders || !raisable(game, index))
    return false
  const active = sitesIn(game, Math.floor(index / wonders.length))
  if (active.some((s) => s.wonder === index)) return false
  if (active.length >= wonderSiteLimit(game)) return false
  const cost = price(game, index)
  if (game.gold < cost) return false
  const grounds = openGrounds(game, index)
  const spot = grounds.find((g) => g.id === ground) || grounds[0]
  const next = rank(game, index) + 1
  game.gold -= cost
  ;(game.shown ||= {})[index] = (next - 1) * COURSES
  record(game, 'ground', 'Ground broken · ' + wonderTitle(index, next), {
    gold: -cost,
    wonder: index,
    rank: next,
    ground: spot.id,
  })
  return true
}

export function urgency(t, game) {
  const index = game.plan.indexOf(t.id)
  if (t.status === 'done') return 1000
  if (t.status === 'blocked') return 500
  if (index >= 0) return index
  if (t.source === 'errand') return 190 - t.bounty
  return (
    200 -
    Math.min(30, t.unlocks.length * 8) -
    (t.lead ? 18 : 0) -
    (t.status === 'doing' ? 80 : 0) -
    (t.priority === 'high' ? 40 : 0) -
    (t.due && t.due <= today() ? 60 : 0) -
    (handoff(t).lane === 'scout' ? 0 : 6) -
    (t.checklist?.length ? 6 : 0) -
    (game.pins[game.region].includes(t.project) || game.athenaeumPins?.includes(t.project) ? 15 : 0) -
    (t.source === 'manual' ? 20 : 0) +
    (t.priority === 'low' ? 30 : 0) +
    (t.missing ? 90 : 0) +
    (t.awaiting ? 90 : 0)
  )
}

const suggestionRoles = new Set(['needs-info', 'needs-triage', 'wontfix'])

function recentCompletions(game) {
  return new Set(
    (game.history || [])
      .filter((e) => e.kind === 'complete' && e.turn >= game.turn - 1)
      .flatMap((e) => [e.task, ...(e.links || [])]),
  )
}

function freshUnlock(t, recent) {
  return !t.waiting?.length && (recent.has(t.dependency) || t.blockedBy?.some((id) => recent.has(id)))
}

function dueDays(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null
  return Math.round((Date.parse(value) - Date.parse(today())) / 86400000)
}

function actionable(t) {
  return (
    t &&
    !t.missing &&
    !t.awaiting &&
    !buildHold(t) &&
    !t.stale &&
    !t.archived &&
    (t.status === 'todo' || t.status === 'doing') &&
    !suggestionRoles.has(t.role) &&
    !t.waiting?.length
  )
}

export const candidate = (game, t) => !!actionable(t) && !game.plan.includes(t.id) && !game.envoys?.[t.id]

// Keep one place for upkeep, or two under a decree that calls for it, and at
// most one slot for knowledge work when coding priorities are waiting.
export function suggest(game, tasks, limit = 3) {
  if (limit <= 0) return []
  const recent = recentCompletions(game)
  const isKnowledge = (t) => t.source === 'notes' || !!t.estate || isEstate(game, t.project)
  const candidates = [...tasks.values()]
    .filter((t) => candidate(game, t))
    .map((t) => ({ t, score: urgency(t, game) - (freshUnlock(t, recent) ? 35 : 0) }))
  const seen = new Set()
  let knowledgePicked = game.plan.filter((id) => {
    const t = tasks.get(id)
    return t && isKnowledge(t)
  }).length
  // Diversity only breaks ties. An urgent second task in a city still wins.
  const choose = (pool, size, capKnowledge = true) => {
    const picked = []
    while (picked.length < size && pool.length) {
      const eligible =
        capKnowledge && knowledgePicked >= 1 ? pool.filter(({ t }) => !isKnowledge(t)) : pool
      if (!eligible.length) break
      eligible.sort(
        (a, b) =>
          a.score - b.score ||
          (a.t.due || '~').localeCompare(b.t.due || '~') ||
          Number(seen.has(a.t.project)) - Number(seen.has(b.t.project)) ||
          a.t.id.localeCompare(b.t.id),
      )
      const chosen = eligible[0]
      pool.splice(pool.indexOf(chosen), 1)
      picked.push(chosen.t)
      seen.add(chosen.t.project)
      if (isKnowledge(chosen.t)) knowledgePicked++
    }
    return picked
  }
  const upkeep = (t) => t.source === 'errand'
  const errands = candidates.filter(({ t }) => upkeep(t))
  const work = candidates.filter(({ t }) => !upkeep(t))
  const id = decree(game)?.id
  const planned = game.plan.filter((id) => tasks.get(id) && upkeep(tasks.get(id))).length
  // Under these decrees, the matching errands come first.
  if (id === 'lamps') for (const e of errands) e.score -= e.t.kind === 'quiet' ? 100 : 0
  if (id === 'harbor') for (const e of errands) e.score += e.t.kind === 'quiet' ? 100 : 0
  if (id === 'bulwark') for (const e of errands) e.score -= e.t.defense ? 120 : 0
  const slots = Math.min(
    errands.length,
    limit,
    Math.max((id === 'lamps' || id === 'harbor' || id === 'bulwark' ? 2 : 1) - planned, limit - work.length, 0),
  )
  const orders = choose(work, limit - slots, true)
  const upkeepPicked = choose(errands, slots, true)
  const picked = [...orders, ...upkeepPicked]
  // When a knowledge errand was skipped for the cap, let waiting coding work fill its slot first.
  if (picked.length < limit) picked.push(...choose(work, limit - picked.length, true))
  if (picked.length < limit) picked.push(...choose(errands, limit - picked.length, true))
  // If coding work still cannot fill the turn (e.g. knowledge-only portfolio), fill with remaining knowledge items.
  if (picked.length < limit && upkeepPicked.length < slots) {
    picked.push(...choose(errands, Math.min(slots - upkeepPicked.length, limit - picked.length), false))
  }
  if (picked.length < limit) picked.push(...choose(work, limit - picked.length, false))
  if (picked.length < limit) picked.push(...choose(errands, limit - picked.length, false))
  return picked
}

export function reason(t, game = {}) {
  if (t.source === 'errand') return t.hint
  if (t.source === 'notes') {
    const due = dueDays(t.due)
    if (due < 0) return `Overdue by ${-due} day${due === -1 ? '' : 's'}`
    if (due === 0) return 'Due today'
    if (due === 1) return 'Due tomorrow'
    return t.noteTitle ? 'From ' + t.noteTitle : 'From your notes'
  }
  if (freshUnlock(t, recentCompletions(game))) return 'Newly unlocked'
  if (t.lead && !(t.due && t.due <= today())) return 'Next on your campaign'
  if (t.unlocks?.length) return `Unlocks ${t.unlocks.length} task${t.unlocks.length === 1 ? '' : 's'}`
  const due = dueDays(t.due)
  if (due < 0) return `Overdue by ${-due} day${due === -1 ? '' : 's'}`
  if (t.status === 'doing') return 'In progress'
  if (due === 0) return 'Due today'
  if (due === 1) return 'Due tomorrow'
  if (t.priority === 'high') return 'High priority'
  return handoff(t).why
}

// The small print under a task: why it is here, then how far along it is.
export function smallPrint(t, game, why = reason(t, game)) {
  const known = facts(t)
  const { why: lane, told } = handoff(t)
  return [told && known.length && why === lane ? '' : why, ...known].filter(Boolean).join(' · ')
}

export function nextMove(game, tasks) {
  const timer = game.timer?.id
  if (game.plan.includes(timer) && actionable(tasks.get(timer))) return tasks.get(timer)
  return game.plan.map((id) => tasks.get(id)).find((t) => actionable(t) && !game.envoys?.[t.id])
}
