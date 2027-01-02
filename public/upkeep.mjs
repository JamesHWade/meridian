import { dayEnd, HOUR, isDay } from './calendar.mjs'
import * as G from './game.mjs'
import {
  BRANCHES,
  DAY,
  DEFENSE_KINDS,
  ITEM_KINDS,
  KNOWLEDGE_ERRAND_KINDS,
  branchTarget,
  days,
  detritusEntries,
  itemName,
  oldStashes,
  errandId,
  errandTask,
  evidenceItems,
  kinds,
  mergedVulns,
  vulnKey,
  noFix,
  supplyAccounted,
  supplyAllowedKeys,
  supplyDriftEntries,
  supplyInconclusiveKeys,
  supplyLimits,
} from './errands.mjs'

// How often a city should hear from you. Resting is a decision, not a failure.
export const rhythms = {
  weekly: { name: 'Weekly', days: 7 },
  monthly: { name: 'Monthly', days: 30 },
  quarterly: { name: 'Quarterly', days: 90 },
  resting: { name: 'Resting', days: Infinity },
}

const waivedLabels = {
  quiet: 'Quiet city reminder',
  loose: 'Uncommitted changes',
  unsent: 'Unpushed commits',
  beacon: 'Missing remote backup',
  idle: 'Old branches',
  behind: 'Branch behind remote',
  cve: 'Security advisories',
  secret: 'Exposed secret alert',
  ci: 'Failing CI checks',
  cran: 'CRAN check alert',
  conflicts: 'Merge conflicts',
  prs: 'Stale pull requests',
  issues: 'Aging issues',
  detritus: 'Repo detritus',
  stashes: 'Forgotten stashes',
  resupply: 'Upstream version drift',
  review_duty: 'Requested PR reviews',
  assigned_duty: 'Assigned issues',
  own_pr_stale: 'PR feedback waiting on you',
  envoy_reply: 'Upstream maintainer replies',
  cooling_draft: 'Cooling drafts',
  open_followups: 'Aging follow-ups',
  loose_inbox: 'Inbox notes',
}
const keptItemLabels = {
  idle: 'Kept branch',
  loose: 'Kept file',
  unsent: 'Unpushed branch',
  detritus: 'Kept detritus',
  cve: 'Dismissed advisory',
  resupply: 'Pinned dependency',
  cooling_draft: 'Kept draft',
  open_followups: 'Kept follow-up note',
  loose_inbox: 'Kept inbox note',
}

const LOCAL_KINDS = new Set(['loose', 'unsent', 'beacon', 'idle', 'behind', 'detritus', 'stashes', 'conflicts', 'quiet'])
const REMOTE_KINDS = new Set(['cve', 'ci', 'cran', 'prs', 'issues'])
const ALLIED_DUTY_KINDS = new Set(['review_duty', 'assigned_duty', 'own_pr_stale'])

// Specific branches, files, detritus or advisories the player chose to leave alone.
export function keptOf(game, id) {
  const entry = game?.waived?.[id]
  return Array.isArray(entry) && entry.length ? new Set(entry) : null
}

// A lookout sets an advisory aside only until a release fixes it. Its key is
// kept like any other and listed here too, which is how a fix brings it back.
const lookoutsOf = (game, id) => game?.lookouts?.[id] || []
function setLookouts(game, id, keys) {
  if (keys.length) (game.lookouts ||= {})[id] = [...new Set(keys)]
  else if (game.lookouts) {
    delete game.lookouts[id]
    if (!Object.keys(game.lookouts).length) delete game.lookouts
  }
}

// Without a GitHub account to go by, the most common owner is probably you.
export function household(projects, viewer) {
  if (viewer) return viewer.toLowerCase()
  const owners = new Map()
  for (const p of projects.values()) {
    const owner = p.repo?.split('/')[0].toLowerCase()
    if (owner) owners.set(owner, (owners.get(owner) || 0) + 1)
  }
  return [...owners].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
}

export const STANCES = ['sovereign', 'allied', 'foreign']
export const stanceLabels = {
  sovereign: 'Sovereign',
  allied: 'Allied',
  foreign: 'Foreign',
}

function validStance(value) {
  return typeof value === 'string' && STANCES.includes(value.toLowerCase()) ? value.toLowerCase() : ''
}

// In-game overrides outrank portfolio.json entries; both accept project id or owner/repo.
export function configuredStance(p, game = null, portfolio = null) {
  const keys = [p?.id, p?.repo].filter((k) => typeof k === 'string' && k).map((k) => k.toLowerCase())
  for (const source of [game?.stances, portfolio?.stances]) {
    if (!source || typeof source !== 'object') continue
    for (const key of keys) {
      const hit = validStance(source[key])
      if (hit) return hit
    }
  }
  return ''
}

// Resolve a project's diplomatic stance from ownership, 90-day personal activity, and overrides.
export function stanceOf(p, city, owner, game = null, portfolio = null, now = Date.now()) {
  const owned = !p?.watchport && (!p?.repo || !owner || p.repo.split('/')[0].toLowerCase() === owner)
  const override = configuredStance(p, game, portfolio)
  const mineAt = (city?.mine || 0) * 1000
  const inferred = p?.watchport
    ? 'foreign'
    : owned
      ? 'sovereign'
      : mineAt > 0 && now - mineAt < 90 * DAY
        ? 'allied'
        : 'foreign'
  return { stance: override || inferred, owned, override: !!override }
}

// Someone else's foreign repository moves without you (only your commits count).
// Allied co-maintained cities share a hearth: teammate commits keep the city lit.
function reading(p, city, owner, now, game = null, portfolio = null) {
  const { stance, owned } = stanceOf(p, city, owner, game, portfolio, now)
  const guest = stance !== 'sovereign'
  const at = (stance === 'foreign' ? city?.mine : city?.last) * 1000 || 0
  return { stance, owned, guest, at, active: stance !== 'foreign' }
}

function withWatchports(projects, portfolio) {
  if (!portfolio?.watchports?.length) return projects
  const expanded = new Map(projects)
  const cloned = new Set([...expanded.values()].map((p) => p?.repo?.toLowerCase()).filter(Boolean))
  for (const wp of portfolio.watchports) {
    const repo = typeof wp?.repo === 'string' ? wp.repo.toLowerCase() : ''
    if (!repo || cloned.has(repo)) continue
    const id = 'watchport:' + repo
    if (!expanded.has(id)) {
      expanded.set(id, {
        id,
        name: wp.name || repo.split('/').at(-1),
        repo,
        group: 'Foreign',
        watchport: true,
      })
    }
  }
  return expanded
}

// The survey knows only the newest commit. When that came after the day being
// asked about, or couldn't be read, fall back on what an earlier look saw, then
// on the weekly counts. A city nobody can vouch for doesn't count as lit.
function touchedBy(end, at, city, seen, id, guest) {
  if (at && at <= end) return at
  const known = seen?.at <= end ? seen.tended?.[id] || 0 : 0
  const weeks = guest ? [] : city?.weeks || []
  const read = (city?.at || 0) * 1000
  for (let age = 0; age < weeks.length; age++) {
    if (weeks[weeks.length - 1 - age] && read - age * 7 * DAY <= end)
      return Math.max(known, read - (age + 1) * 7 * DAY)
  }
  return known || 1
}

// `past` asks how the cities stood at `now`, a moment that has already gone.
export function lights(game, survey, projects, viewer, now = Date.now(), portfolio = null, past = false) {
  const catalogProjects = withWatchports(projects, portfolio)
  const owner = household(catalogProjects, viewer)
  const visits = new Map()
  for (const e of G.earned(game)) {
    // Pulling other people's commits is not a visit.
    if (e.errand === 'behind' || (past && e.time > now)) continue
    visits.set(e.project, Math.max(visits.get(e.project) || 0, e.time || 0))
  }
  const result = new Map()
  for (const p of catalogProjects.values()) {
    const city = survey?.cities[p.id]
    const { stance, owned, guest, at, active } = reading(p, city, owner, now, game, portfolio)
    const rhythm = game.rhythms?.[p.id] || (active ? 'monthly' : 'resting')
    const touched = past ? touchedBy(now, at, city, game.seen, p.id, guest) : at
    const founded = past && p.founded > now ? 0 : p.founded || 0
    const tended = Math.max(touched, visits.get(p.id) || 0, founded)
    const quiet = tended ? days(tended, now) : null
    const ratio = quiet === null ? 0 : quiet / rhythms[rhythm].days
    const stage =
      rhythm === 'resting' ? 'resting' : ratio >= 2 ? 'misted' : ratio >= 1 ? 'fading' : 'lit'
    result.set(p.id, { stage, rhythm, tended, days: quiet, guest, stance, owned })
  }
  return result
}

// How the mapped cities stood when a day ended. Lights follow dated work. For
// attacks, use the last look taken that day, or this one if there was none.
export function standingOn(game, day, { survey, projects, viewer, portfolio, posture }) {
  const seen = game.seen?.day === day ? game.seen.posture : null
  return {
    lights: lights(game, survey, projects, viewer, dayEnd(day), portfolio, true),
    postures: seen ? new Map(Object.entries(seen).map(([id, state]) => [id, { state }])) : posture,
  }
}

// Remember what this look saw, in case nobody is watching when the day ends.
export function noteStanding(game, lights, posture, now = Date.now()) {
  const next = { day: G.dayOf(now), at: now, tended: {}, posture: {} }
  const mapped = [...new Set([...game.pins.flat(), ...(game.athenaeumPins || [])].filter(Boolean))]
  for (const id of mapped) {
    const { tended } = lights.get(id) || {}
    const { state } = posture.get(id) || {}
    if (tended) next.tended[id] = tended
    if (state && state !== 'calm') next.posture[id] = state
  }
  const facts = ({ day, tended, posture } = {}) => JSON.stringify([day, tended, posture])
  const changed = facts(game.seen) !== facts(next)
  game.seen = next
  return changed
}
export function tidySeen(seen) {
  if (!isDay(seen?.day) || !Number.isFinite(seen.at)) return undefined
  const keep = (row, test) => Object.fromEntries(Object.entries(row || {}).filter(([, value]) => test(value)))
  return { day: seen.day, at: seen.at, tended: keep(seen.tended, Number.isFinite), posture: keep(seen.posture, (s) => typeof s === 'string') }
}

export function realmLight(game, lights) {
  const mapped = [...new Set([...game.pins.flat(), ...(game.athenaeumPins || [])].filter(Boolean))]
  const awake = mapped.filter((id) => lights.get(id) && lights.get(id).stage !== 'resting')
  return { awake: awake.length, lit: awake.filter((id) => lights.get(id).stage === 'lit').length }
}

// Each city's current defense/decay posture derived from its active threats.
// Resting cities are always peaceful.
export function postures(game, lightMap) {
  const result = new Map()
  const errands = Object.values(game?.errands || {}).filter((e) => e && !e.done)
  const byProject = new Map()
  for (const e of errands) {
    if (!byProject.has(e.project)) byProject.set(e.project, [])
    byProject.get(e.project).push(e)
  }
  const ids = new Set([
    ...(game?.pins?.flat().filter(Boolean) || []),
    ...(lightMap ? [...lightMap.keys()] : []),
    ...byProject.keys(),
  ])
  for (const id of ids) {
    if (lightMap?.get(id)?.stage === 'resting') {
      result.set(id, { state: 'calm', tier: 0, label: '', count: 0 })
      continue
    }
    const list = byProject.get(id) || []
    let tier = 0
    let count = 0
    for (const e of list) {
      let t = 0
      if (e.kind === 'secret' || (e.kind === 'cve' && e.critical)) t = 4
      else if (e.kind === 'cve') t = 3
      else if (['ci', 'cran', 'conflicts', 'prs', 'issues'].includes(e.kind)) t = 2
      else if (['detritus', 'stashes'].includes(e.kind)) t = 1
      if (t > 0) count++
      if (t > tier) tier = t
    }
    const meta = [
      { state: 'calm', label: '' },
      { state: 'cluttered', label: 'Cluttered' },
      { state: 'strained', label: 'Walls strained' },
      { state: 'raided', label: 'Under raid' },
      { state: 'besieged', label: 'Under siege' },
    ][tier]
    result.set(id, { ...meta, tier, count })
  }
  return result
}

// Non-punitive upstream peril tethers for downstream projects whose shared
// upstream library has an active defense threat (tier >= 2).
export function upstreamPerils(supplyLines = [], postureMap = null) {
  const result = new Map()
  if (!Array.isArray(supplyLines) || !postureMap) return result
  for (const line of supplyLines) {
    if (!line?.from || !line?.to || line.from === line.to) continue
    const up = postureMap.get(line.from)
    if (!up || up.tier < 2) continue
    const list = result.get(line.to) || []
    if (!list.some((x) => x.from === line.from && x.package === (line.package || ''))) {
      list.push({ from: line.from, package: line.package || '', posture: up })
      result.set(line.to, list)
    }
  }
  return result
}

export function dependentCount(projectId, supplyLines = []) {
  if (!projectId || !Array.isArray(supplyLines)) return 0
  return new Set(
    supplyLines.filter((l) => l && l.from === projectId && l.to && l.to !== projectId).map((l) => l.to),
  ).size
}

const ms = (seconds) => seconds * 1000

function resupplyUnread({ project: projectId, projects, supplyUnread, errand, keptList }, supplyLines) {
  const unread =
    supplyUnread instanceof Set ? supplyUnread : new Set(Array.isArray(supplyUnread) ? supplyUnread : [])
  if (unread.size) {
    if (projectId && unread.has(projectId)) return true
    const keys = [
      ...(Array.isArray(errand?.seen) ? errand.seen : []),
      ...(Array.isArray(keptList) ? keptList : []),
    ]
    if (errand && !keys.length) return true
    for (const key of keys) {
      if (typeof key !== 'string') continue
      const sep = key.indexOf(':')
      if (sep > 0 && unread.has(key.slice(0, sep))) return true
    }
  }
  if (errand && Array.isArray(supplyLines)) {
    const seen = Array.isArray(errand.seen) ? errand.seen : []
    const inconclusive = supplyInconclusiveKeys(projectId, supplyLines)
    if (inconclusive.size && (!seen.length || seen.some((key) => inconclusive.has(key)))) return true
    if (!supplyAccounted(projectId, seen, supplyLines, projects)) return true
  }
  return false
}

function hasSource(kind, city, signal, supplyLines = null, supplyCtx = null) {
  if (kind === 'resupply') {
    return Array.isArray(supplyLines) && !(supplyCtx && resupplyUnread(supplyCtx, supplyLines))
  }
  if (kind === 'detritus') return !!city?.detritus && !city.error
  if (kind === 'conflicts') return !!city?.conflicts && !city.error
  if (LOCAL_KINDS.has(kind)) return !!city && !city.error
  // A source that failed to answer is null, which is not the same as "none left".
  if (kind === 'cve') return Array.isArray(signal?.github?.alerts) || Array.isArray(signal?.osv?.vulns)
  if (kind === 'cran') {
    const cran = (signal?.packages || []).filter((p) => p.ecosystem === 'CRAN')
    return cran.length > 0 && cran.every((p) => p.checkStatus)
  }
  if (kind === 'ci') return ['SUCCESS', 'FAILURE', 'ERROR'].includes(signal?.github?.ci?.state)
  if (kind === 'prs') return Array.isArray(signal?.github?.stalePrs)
  if (kind === 'issues') return Array.isArray(signal?.github?.staleIssues)
  if (kind === 'review_duty') return Array.isArray(signal?.github?.reviewDuties)
  if (kind === 'assigned_duty') return Array.isArray(signal?.github?.assignedDuties)
  if (kind === 'own_pr_stale') return Array.isArray(signal?.github?.ownPrFeedback)
  if (kind === 'envoy_reply') return Array.isArray(signal?.github?.waitingAtCourt)
  // `secret` combines local tracked filenames and GitHub secret scanning. With
  // the checkout unread, GitHub can prove a leak but not that there is none.
  if (kind === 'secret') {
    const remote = signal?.github?.secretAlerts
    return city?.error ? remote?.length > 0 : !!city || Array.isArray(remote)
  }
  return false
}

// Filter one finding against the items the player already decided to keep.
function errandView(kind, city, kept, signal = null, now = Date.now(), extraContext = null) {
  if (kind === 'resupply') {
    // Keep foreign upstreams in allNames/rawCount so switching an upstream to
    // Foreign drops the ineligible errand cleanly instead of rewarding it.
    const all = supplyDriftEntries(extraContext?.project, extraContext?.supplyLines, extraContext?.lights, {
      includeForeign: true,
    })
    const eligible = all.filter((x) => !x.foreign)
    const allNames = new Set(all.map((x) => x.key))
    const open = kept ? eligible.filter((x) => !kept.has(x.key)) : eligible
    const limits = supplyLimits(extraContext?.project, extraContext?.supplyLines)
    return {
      count: open.length,
      rawCount: all.length,
      since: 0,
      items: open.map((x) => x.key),
      limits: Object.fromEntries(open.map((x) => [x.key, limits[x.key]])),
      allNames,
      complete: true,
    }
  }
  if (kind === 'idle') {
    const raw = city?.idle || { count: 0, since: 0, branches: [] }
    const list = raw.branches || []
    const allNames = new Set(list.map((b) => b.name))
    const complete = list.length >= (raw.count || 0)
    const keptPresent = kept ? list.filter((b) => kept.has(b.name)) : []
    const open = kept ? list.filter((b) => !kept.has(b.name)) : list
    const count = Math.max(0, (raw.count || 0) - keptPresent.length)
    const since = open[0]?.at || (count ? raw.since || 0 : 0)
    return { count, rawCount: raw.count || 0, since, items: open.map((b) => b.name), allNames, complete }
  }
  if (kind === 'loose') {
    const raw = city?.loose || { count: 0, oldest: 0, newest: 0, files: [] }
    const list = raw.files || []
    const allNames = new Set(list)
    const complete = list.length >= (raw.count || 0)
    const keptPresent = kept ? list.filter((f) => kept.has(f)) : []
    const open = kept ? list.filter((f) => !kept.has(f)) : list
    const count = Math.max(0, (raw.count || 0) - keptPresent.length)
    return {
      count,
      rawCount: raw.count || 0,
      since: raw.newest || 0,
      oldest: raw.oldest || 0,
      items: open,
      allNames,
      complete,
    }
  }
  if (kind === 'unsent') {
    const raw = city?.unsent || { count: 0, since: 0, branches: [] }
    const list = raw.branches || []
    const allNames = new Set(list.map((b) => b.name))
    const listedCommits = list.reduce((sum, b) => sum + (b.count || 0), 0)
    const complete = listedCommits >= (raw.count || 0)
    const keptPresent = kept ? list.filter((b) => kept.has(b.name)) : []
    const keptCommits = keptPresent.reduce((sum, b) => sum + (b.count || 0), 0)
    const open = kept ? list.filter((b) => !kept.has(b.name)) : list
    const count = Math.max(0, (raw.count || 0) - keptCommits)
    const commits = Object.fromEntries(open.map((b) => [b.name, b.count || 1]))
    return {
      count,
      rawCount: raw.count || 0,
      since: raw.since || 0,
      items: open.map((b) => b.name),
      commits,
      apart: open.reduce((sum, b) => sum + (b.behind ? b.count || 0 : 0), 0),
      allNames,
      complete,
    }
  }
  if (kind === 'detritus') {
    const list = detritusEntries(city)
    const unlisted = Math.max(0, (city?.detritus?.count || 0) - list.length)
    const allNames = new Set(list.map((x) => x.key))
    const open = kept ? list.filter((x) => !kept.has(x.key)) : list
    return {
      count: open.length + unlisted,
      rawCount: list.length + unlisted,
      since: 0,
      items: open.map((x) => x.key),
      allNames,
      complete: !unlisted,
    }
  }
  if (kind === 'cve') {
    const list = mergedVulns(signal)
    // GitHub and OSV.dev list the first alerts and count the rest.
    const rest = (total, listed) => Math.max(0, (total || 0) - (listed?.length || 0))
    const unlisted =
      rest(signal?.github?.alertsTotal, signal?.github?.alerts) + rest(signal?.osv?.total, signal?.osv?.vulns)
    const allNames = new Set(list.map((v) => v.key))
    const open = kept ? list.filter((v) => !kept.has(v.key)) : list
    const alerts = new Set((signal?.github?.alerts || []).map(vulnKey))
    const critical = open.some((v) => v.severity === 'CRITICAL')
    const high = open.some((v) => v.severity === 'HIGH')
    return {
      stuck: open.filter(noFix).map((v) => v.key),
      count: open.length + unlisted,
      rawCount: list.length + unlisted,
      critical,
      high,
      since: 0,
      items: open.map((v) => v.key),
      // GitHub doesn't list these, so only OSV.dev can say when they go.
      onlyOsv: new Set(list.map((v) => v.key).filter((key) => !alerts.has(key))),
      allNames,
      complete: !unlisted,
    }
  }
  if (kind === 'secret') {
    const remoteCount = signal?.github?.secretAlerts?.length || 0
    const localCount = city?.secrets?.count || 0
    const count = remoteCount + localCount
    return { count, rawCount: count, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'ci') {
    const bad = ['FAILURE', 'ERROR'].includes(signal?.github?.ci?.state)
    return { count: bad ? 1 : 0, rawCount: bad ? 1 : 0, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'cran') {
    const bad = (signal?.packages || []).filter(
      (p) => p.ecosystem === 'CRAN' && ['ERROR', 'WARN'].includes(p.checkStatus),
    )
    const status = bad.some((p) => p.checkStatus === 'ERROR') ? 'ERROR' : bad.length ? 'WARN' : ''
    return { count: bad.length, rawCount: bad.length, status, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'conflicts') {
    const count = city?.conflicts?.count || 0
    return {
      count,
      rawCount: count,
      state: city?.conflicts?.state || '',
      items: [],
      allNames: new Set(),
      complete: true,
    }
  }
  if (kind === 'prs') {
    const count = signal?.github?.stalePrs?.length || 0
    return { count, rawCount: count, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'issues') {
    const count = signal?.github?.staleIssues?.length || 0
    return { count, rawCount: count, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'review_duty') {
    const count = signal?.github?.reviewDuties?.length || 0
    return { count, rawCount: count, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'assigned_duty') {
    const count = signal?.github?.assignedDuties?.length || 0
    return { count, rawCount: count, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'own_pr_stale') {
    const count = signal?.github?.ownPrFeedback?.length || 0
    return { count, rawCount: count, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'envoy_reply') {
    const listed = (signal?.github?.waitingAtCourt || []).filter((pr) => pr.needsReply).length
    const count = Math.max(listed, signal?.github?.waitingAtCourtNeedsReply || 0)
    return { count, rawCount: count, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'stashes') {
    const { count, since } = oldStashes(city, now)
    return { count, rawCount: count, since, items: [], allNames: new Set(), complete: true }
  }
  if (kind === 'beacon')
    return { count: city?.remote ? 0 : 1, rawCount: city?.remote ? 0 : 1, items: [], allNames: new Set(), complete: true }
  if (kind === 'behind')
    return { count: city?.behind || 0, rawCount: city?.behind || 0, items: [], allNames: new Set(), complete: true }
  return { count: 0, rawCount: 0, items: [], allNames: new Set(), complete: true }
}

// Work in progress is not an errand. Each of these has been left for a while or
// represents an active threat to the settlement.
function findingFor(kind, city, light, view, now) {
  if (kind === 'loose') {
    if (view.count && now - ms(view.since) >= 2 * DAY)
      return { n: view.count, since: ms(view.since), seen: view.items, raw: view.rawCount }
    return undefined
  }
  if (kind === 'unsent') {
    if (view.count && now - ms(view.since) >= DAY)
      return {
        n: view.count,
        since: ms(view.since),
        seen: view.items,
        commits: view.commits,
        raw: view.rawCount,
        ...(view.apart ? { apart: view.apart } : {}),
      }
    return undefined
  }
  if (kind === 'beacon')
    return !city.remote && (city.last || city.loose.count) ? { n: 1 } : undefined
  if (kind === 'idle') {
    // A long list is easier to face five branches at a time.
    if (view.count) {
      const target = Math.min(BRANCHES, view.count)
      return {
        n: view.count,
        since: ms(view.since),
        goal: Math.max(0, view.count - BRANCHES),
        target,
        seen: view.items,
        raw: view.rawCount,
      }
    }
    return undefined
  }
  if (kind === 'behind') return city.behind >= 5 ? { n: city.behind } : undefined
  if (kind === 'cve')
    return view.count
      ? {
          n: view.count,
          critical: !!view.critical,
          high: !!view.high,
          ...(view.stuck.length ? { unfixed: view.stuck.length } : {}),
          seen: view.items,
          onlyOsv: view.items.filter((key) => view.onlyOsv.has(key)),
          raw: view.rawCount,
        }
      : undefined
  if (kind === 'secret') return view.count ? { n: view.count } : undefined
  if (kind === 'ci') return view.count ? { n: 1 } : undefined
  if (kind === 'cran') return view.count ? { n: view.count, status: view.status } : undefined
  if (kind === 'conflicts') return view.count ? { n: view.count, state: view.state } : undefined
  if (kind === 'prs') return view.count ? { n: view.count } : undefined
  if (kind === 'issues') return view.count ? { n: view.count } : undefined
  if (kind === 'review_duty' || kind === 'assigned_duty' || kind === 'own_pr_stale' || kind === 'envoy_reply')
    return view.count ? { n: view.count } : undefined
  if (kind === 'detritus')
    return view.count ? { n: view.count, seen: view.items, raw: view.rawCount } : undefined
  if (kind === 'stashes')
    return view.count ? { n: view.count, since: ms(view.since) } : undefined
  if (kind === 'resupply')
    return view.count ? { n: view.count, seen: view.items, limits: view.limits, raw: view.rawCount } : undefined
  if (['fading', 'misted'].includes(light.stage))
    return {
      n: light.days,
      tended: light.tended,
      since: light.tended + rhythms[light.rhythm].days * DAY,
    }
  return undefined
}

// Errands from before targets were saved lost their count as branches grew old.
// Fix what they ask for, and measure from the most branches they ever saw.
function settleTarget(e) {
  e.target = branchTarget(e)
  e.n = Math.max(e.n, e.left || 0)
}

// What a finding is measured against. An older save doesn't say, and neither
// does a reading from a server that hasn't restarted since the update.
function basisOf(kind, { city, signal }) {
  if (kind === 'unsent') return city?.unsent?.aside ? 'remotes' : undefined
  if (kind === 'resupply') return 'limits'
  if (kind === 'ci') return signal?.github?.ci?.failing ? 'checks' : undefined
  const { vulns, ref } = signal?.osv || {}
  if (kind === 'cve' && Array.isArray(vulns) && ref !== undefined) return ref || 'checkout'
  return undefined
}

// Items that went quiet although nobody worked on them, and how much each one
// counted for. Either Meridian now reads them better or they needed nothing.
function lapsedItems(e, view, { city, signal, supplyLines }, stale) {
  if (e.kind === 'unsent') {
    // Only part of a branch may have been counted by mistake. The rest stays.
    const all = (b) => (b.why === 'part' ? 0 : e.commits?.[b.name] || 0)
    return new Map(
      (city.unsent.aside || [])
        .filter((b) => stale || b.why === 'same')
        .map((b) => [b.name, Math.max(b.count || 1, all(b))]),
    )
  }
  if (e.kind === 'resupply' && stale)
    return new Map([...supplyAllowedKeys(e.project, supplyLines)].map((key) => [key, 1]))
  if (e.kind === 'resupply' && e.limits) {
    // When the manifest says what it always said, it was the upstream that moved.
    const limits = supplyLimits(e.project, supplyLines)
    const same = Object.keys(e.limits).filter((key) => !view.allNames.has(key) && e.limits[key] === limits[key])
    return new Map(same.map((key) => [key, 1]))
  }
  if (e.kind === 'cve' && stale) {
    // The server says when main left each version an older one had listed. Those it
    // left before this was posted were only in the checkout. After any other move,
    // such as a lost remote, a missing advisory proves no patch unless GitHub had
    // listed it too, or an earlier look already saw it go.
    const doubted = e.basis
      ? e.onlyOsv || []
      : (signal.osv.strays || []).filter((v) => ms(v.left) < e.at).map(vulnKey)
    return new Map(doubted.filter((key) => !view.allNames.has(key)).map((key) => [key, 1]))
  }
  return new Map()
}

// Take those items off an errand, so it never pays for them. What is left to
// pay for is what the player did. Returns null when nothing is left of what it
// was posted for. Anything found since then can post an errand of its own.
function settled(e, view, source) {
  const basis = basisOf(e.kind, source)
  if (!basis) return e
  const lapsed = lapsedItems(e, view, source, e.basis !== basis)
  const named = e.seen?.length > 0
  const gone = named ? e.seen.filter((key) => lapsed.has(key)) : e.basis === basis ? [] : [...lapsed.keys()]
  if (!gone.length) return e.basis === basis ? e : { ...e, basis }
  const had = (key) => e.commits?.[key] || 1
  const still = (key) => had(key) - (lapsed.get(key) || 0)
  const size = gone.reduce((sum, key) => sum + (named ? Math.min(had(key), lapsed.get(key)) : lapsed.get(key)), 0)
  const seen = named ? e.seen.filter((key) => still(key) > 0) : undefined
  const n = e.n - size
  if (named ? !seen.length : n <= 0) return null
  return {
    ...e,
    basis,
    n: Math.max(1, n),
    ...(e.raw == null ? {} : { raw: Math.max(1, e.raw - size) }),
    ...(named ? { seen } : {}),
    ...(named && e.commits ? { commits: Object.fromEntries(seen.map((key) => [key, still(key)])) } : {}),
  }
}

// Measure real progress proven by Git/signals since this errand was posted.
// Keeping an item never counts as removing it on disk.
function removedCount(e, view) {
  if (['idle', 'loose', 'detritus', 'cve', 'resupply'].includes(e.kind)) {
    if (Array.isArray(e.seen) && e.seen.length) {
      const byName = e.seen.filter((name) => !view.allNames.has(name)).length
      if (e.seen.length < (e.n || 0))
        return Math.max(byName, Math.max(0, (e.raw ?? e.n) - view.rawCount))
      return byName
    }
    return Math.max(0, (e.raw ?? e.n) - view.rawCount)
  }
  if (e.kind === 'unsent') {
    if (Array.isArray(e.seen) && e.seen.length) {
      const gone = e.seen.filter((name) => !view.allNames.has(name))
      if (!gone.length) return 0
      return e.commits ? gone.reduce((sum, name) => sum + (e.commits[name] || 1), 0) : gone.length
    }
    return Math.max(0, (e.raw ?? e.n) - view.rawCount)
  }
  return 0
}

// Ask whether the original work is done, even if new work has started since.
function finished(e, city, light, view, removed) {
  if (e.kind === 'loose')
    return (
      !city.loose.count ||
      (view.count === 0 && removed > 0) ||
      (ms(city.loose.oldest) > e.at && ms(city.last) > e.at)
    )
  if (e.kind === 'unsent')
    return !city.unsent.count || (view.count === 0 && removed > 0) || ms(city.unsent.since) > e.at
  if (e.kind === 'beacon') return !!city.remote
  if (e.kind === 'idle') {
    const target = branchTarget(e)
    return !city.idle.count || removed >= target || (view.count === 0 && removed > 0)
  }
  if (e.kind === 'behind') return city.behind < 5
  if (e.kind === 'detritus' || e.kind === 'cve' || e.kind === 'resupply')
    return view.rawCount === 0 || (view.count === 0 && removed > 0)
  if (['secret', 'ci', 'cran', 'conflicts', 'prs', 'issues', 'stashes', 'review_duty', 'assigned_duty', 'own_pr_stale', 'envoy_reply'].includes(e.kind))
    return view.count === 0
  return light.tended > e.at
}

function clearErrand(game, id, e, now, clearedAmount = null, supplyLines = []) {
  if (clearedAmount != null) e.cleared = clearedAmount
  const dependents = DEFENSE_KINDS.has(e.kind) ? dependentCount(e.project, supplyLines) : 0
  const keystoneGold = dependents > 0 ? Math.min(40, dependents * 10) : 0
  const t = { ...errandTask(id, e, now), unlocks: [], keystone: dependents }
  const detail = G.payoutDetail(game, t, now)
  const gold = detail.gold + keystoneGold
  game.gold += gold
  e.done = now
  if (dependents > 0) {
    e.keystone = dependents
    e.keystoneGold = keystoneGold
  }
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
    ...(t.defense ? { defense: true } : {}),
    ...(dependents > 0 ? { keystone: dependents, keystoneGold } : {}),
  })
  return game.history[0]
}

function dropErrand(game, id) {
  delete game.errands[id]
  delete game.changes[id]
  delete game.envoys?.[id]
  game.plan = game.plan.filter((x) => x !== id)
  if (game.timer?.id === id) game.timer = null
}

// Compare a survey (and optional external signals) with the errands already
// posted. Only cities on the map post errands. Unread sources change nothing.
export function applySurvey(
  game,
  survey,
  projects,
  viewer,
  now = Date.now(),
  signals = null,
  portfolio = null,
  supplyLines = null,
  supplyUnread = null,
) {
  const allProjects = withWatchports(projects, portfolio)
  const posted = [],
    cleared = [],
    shipped = []
  let changed = false
  const errands = (game.errands ||= {})
  const waived = (game.waived ||= {})
  const pinned = new Set(game.pins.flat().filter(Boolean))
  const owner = household(allProjects, viewer)
  const allLights = lights(game, survey, allProjects, owner, now, portfolio)
  const foreignIds = new Set(
    [...allProjects.keys()].filter((id) => allLights.get(id)?.stance === 'foreign'),
  )
  const drop = (id) => {
    dropErrand(game, id)
    changed = true
  }
  for (const [id, e] of Object.entries(errands)) {
    if (e.done) continue
    if (e.estate || KNOWLEDGE_ERRAND_KINDS.has(e.kind)) continue
    if (e.kind === 'envoy_reply' && foreignIds.has(e.project)) continue
    if (!pinned.has(e.project)) drop(id)
  }
  const orderedKinds = [
    ...Object.keys(kinds).filter((k) => k !== 'quiet' && !KNOWLEDGE_ERRAND_KINDS.has(k)),
    'quiet',
  ]
  const targets = new Set([...pinned, ...foreignIds])
  for (const project of targets) {
    if (!allProjects.has(project)) continue
    const isPinned = pinned.has(project)
    const city = survey ? survey.cities?.[project] : { error: 'Not surveyed yet' }
    const signal = signals?.cities?.[project]
    if ((!city || city.error) && !signal && !Array.isArray(supplyLines)) continue
    // A long silence is judged last, because other errands can break it.
    for (const kind of orderedKinds) {
      if (!isPinned && kind !== 'envoy_reply') continue
      const id = errandId(project, kind)
      let e = errands[id]
      // Until the checks run, a real failure stays posted. An older version also
      // posted one when they had never run, and that one has nothing to repair.
      // GitHub must have refused them first, and a reading can be two hours old.
      const { state, refusedAt } = signal?.github?.ci || {}
      const refused = state === 'UNSTARTED' && refusedAt && ms(refusedAt) < e?.at - 2 * HOUR
      if (kind === 'ci' && e && !e.done && !e.basis && refused) {
        drop(id)
        continue
      }
      if (!hasSource(kind, city, signal, supplyLines, { project, projects, supplyUnread, errand: e, keptList: waived[id] }))
        continue
      const light = lights(game, survey, new Map([[project, allProjects.get(project)]]), owner, now, portfolio).get(project)
      // Repositories owned by someone else don't draft maintainer alerts for you.
      // Allied repos surface personal collaboration duties; foreign ports wake only on envoy_reply.
      const maintainerAlert = light.stance !== 'sovereign' && (REMOTE_KINDS.has(kind) || kind === 'secret' || kind === 'resupply')
      const wrongDutyStance = ALLIED_DUTY_KINDS.has(kind) && light.stance !== 'allied'
      const wrongEnvoyStance = kind === 'envoy_reply' && light.stance !== 'foreign'
      const awake = (kind === 'envoy_reply' ? !wrongEnvoyStance : light.rhythm !== 'resting') && !maintainerAlert && !wrongDutyStance && !wrongEnvoyStance
      if (e?.done) continue
      const ctx = { project, supplyLines, lights: allLights }
      // Prune kept items that have since left the repository or advisories.
      if (Array.isArray(waived[id]) && ITEM_KINDS.has(kind)) {
        const rawView = errandView(kind, city, null, signal, now, ctx)
        if (rawView.complete || rawView.rawCount === 0) {
          const next = waived[id].filter((name) => rawView.allNames.has(name))
          if (next.length !== waived[id].length) {
            if (next.length) waived[id] = next
            else delete waived[id]
            changed = true
          }
        }
      }
      // A fix calls its lookout home, and the errand is posted again below.
      const lookouts = awake && kind === 'cve' ? lookoutsOf(game, id) : []
      let home = []
      if (lookouts.length) {
        const fixed = new Set(mergedVulns(signal).filter((v) => v.fixed).map((v) => v.key))
        const aside = Array.isArray(waived[id]) ? waived[id] : []
        home = lookouts.filter((key) => aside.includes(key) && fixed.has(key))
        const still = lookouts.filter((key) => aside.includes(key) && !fixed.has(key))
        if (home.length) {
          waived[id] = aside.filter((key) => !home.includes(key))
          if (!waived[id].length) delete waived[id]
        }
        if (still.length !== lookouts.length) {
          setLookouts(game, id, still)
          changed = true
        }
      }
      const kept = keptOf(game, id)
      const view = errandView(kind, city, kept, signal, now, ctx)
      const finding = awake ? findingFor(kind, city, light, view, now) : undefined
      if (e) {
        const next = settled(e, view, { city, signal, supplyLines })
        if (next !== e) {
          changed = true
          if (next) Object.assign(e, next)
          else {
            drop(id)
            e = null
          }
        }
      }
      if (e) {
        if (kind === 'idle' && e.target == null) {
          settleTarget(e)
          changed = true
        }
        const removed = removedCount(e, view)
        if (awake && finished(e, city, light, view, removed)) {
          let amount = null
          if (kind === 'idle') {
            // Say how many really went, whether fewer or more than were asked for.
            if (removed > 0) amount = removed
          } else if (ITEM_KINDS.has(kind) && view.count === 0 && view.rawCount > 0 && removed > 0) {
            amount = removed
          }
          cleared.push(clearErrand(game, id, e, now, amount, supplyLines))
          changed = true
        } else if (!awake || (kind === 'quiet' && !finding) || (ITEM_KINDS.has(kind) && view.count === 0)) {
          // A new rhythm can call off an errand, and keeping every remaining
          // item without removing anything drops it cleanly with no pay.
          drop(id)
        } else if (kind !== 'quiet') {
          if (kind === 'idle') {
            const target = branchTarget(e)
            const need = Math.max(1, target - removed)
            const nextGoal = Math.max(0, view.count - need)
            // Names tell a branch that went from another that grew old.
            if (!e.seen?.length && view.items.length) {
              e.seen = view.items
              changed = true
            }
            if (e.left !== view.count || e.removed !== removed || e.goal !== nextGoal) {
              e.left = view.count
              e.removed = removed
              e.goal = nextGoal
              changed = true
            }
          } else {
            const onlyOsv = kind === 'cve' ? (e.seen || []).filter((key) => view.onlyOsv.has(key)) : []
            const extraChanged =
              (kind === 'cve' &&
                (!!e.critical !== !!view.critical ||
                  !!e.high !== !!view.high ||
                  (e.unfixed || 0) !== view.stuck.length ||
                  String(e.onlyOsv || []) !== String(onlyOsv))) ||
              (kind === 'cran' && e.status !== view.status) ||
              (kind === 'conflicts' && e.state !== view.state) ||
              (kind === 'unsent' && (e.apart || 0) !== view.apart)
            if (e.left !== view.count || (ITEM_KINDS.has(kind) && e.removed !== removed) || extraChanged) {
              e.left = view.count
              if (ITEM_KINDS.has(kind)) e.removed = removed
              if (kind === 'cve') {
                e.critical = !!view.critical
                e.high = !!view.high
                e.unfixed = view.stuck.length
                e.onlyOsv = onlyOsv
                if (e.shipped) e.shipped = e.shipped.filter((key) => view.items.includes(key))
              }
              if (kind === 'cran') e.status = view.status
              if (kind === 'conflicts') e.state = view.state
              if (kind === 'unsent') e.apart = view.apart
              e.n = Math.max(e.n, e.left)
              changed = true
            }
          }
        }
      } else if (waived[id] === true) {
        if (kind === 'quiet' ? light.stage === 'lit' : !view.rawCount) {
          delete waived[id]
          changed = true
        }
      } else if (finding) {
        const basis = basisOf(kind, { city, signal })
        errands[id] = { kind, project, at: now, goal: 0, ...finding, left: finding.n, ...(basis ? { basis } : {}) }
        posted.push(id)
        changed = true
      }
      if (home.length && errands[id] && !errands[id].done) {
        errands[id].shipped = home
        shipped.push(id)
      }
    }
  }
  return { posted, cleared, changed, shipped }
}

// Read-only live status of an open errand for the Review desk and errand page.
export function errandCheck(
  game,
  id,
  survey,
  projects,
  viewer,
  now = Date.now(),
  signals = null,
  portfolio = null,
  supplyLines = null,
  supplyUnread = null,
) {
  const e = game?.errands?.[id]
  if (!e || e.done) return null
  const t = { ...errandTask(id, e, now), unlocks: [] }
  const reward = G.reward(game, t, now)
  const city = survey?.cities?.[e.project]
  const signal = signals?.cities?.[e.project]
  const supplyCtx = { project: e.project, projects, supplyUnread, errand: e, keptList: game?.waived?.[id] }
  if (!hasSource(e.kind, city, signal, supplyLines, supplyCtx)) {
    const err =
      LOCAL_KINDS.has(e.kind) && city?.error
        ? city.error
        : e.kind === 'resupply' &&
            Array.isArray(supplyLines) &&
            resupplyUnread(supplyCtx, supplyLines)
          ? 'This scan couldn’t read every manifest this errand needs.'
          : ''
    return {
      loading: !err,
      kind: e.kind,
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
      error: err,
    }
  }
  const allProjects = withWatchports(projects, portfolio)
  const project = allProjects.get(e.project)
  const owner = household(allProjects, viewer)
  const allLights = lights(game, survey, allProjects, owner, now, portfolio)
  const light = project ? allLights.get(e.project) : null
  const ctx = { project: e.project, supplyLines, lights: allLights }
  const kept = keptOf(game, id)
  const view = errandView(e.kind, city, kept, signal, now, ctx)
  // The next survey drops an errand with nothing left to settle.
  const current = settled(e, view, { city, signal, supplyLines })
  const removed = current ? removedCount(current, view) : 0
  const ready = !!current && !!light && (e.kind === 'envoy_reply' ? light.stance === 'foreign' : light.rhythm !== 'resting') && finished(current, city, light, view, removed)
  const { items, extra } = evidenceItems(e.kind, city, now, kept, signal, ctx)
  const remaining = [...items.map((x) => x.text), ...(extra ? [`and ${extra} more`] : [])]
  return {
    loading: false,
    kind: e.kind,
    ready,
    removed,
    remainingCount: view.count,
    remaining,
    items,
    extra,
    canKeep: ITEM_KINDS.has(e.kind) && view.count > 0,
    stuck: view.stuck || [],
    complete: view.complete,
    reward,
    clears: t.clears,
    error: '',
  }
}

// Mark specific branches, files, detritus or advisories as intentionally kept.
export function keepItems(
  game,
  id,
  keys,
  survey,
  projects,
  viewer,
  now = Date.now(),
  signals = null,
  portfolio = null,
  supplyLines = null,
  supplyUnread = null,
) {
  const e = game?.errands?.[id]
  if (!e || e.done || !ITEM_KINDS.has(e.kind))
    return { cleared: [], waived: false, kept: 0, changed: false }
  const city = survey?.cities?.[e.project]
  const signal = signals?.cities?.[e.project]
  if (!hasSource(e.kind, city, signal, supplyLines, { project: e.project, projects, supplyUnread, errand: e, keptList: game?.waived?.[id] }))
    return { cleared: [], waived: false, kept: 0, changed: false }
  const waived = (game.waived ||= {})
  const owner = household(projects, viewer)
  const allLights = lights(game, survey, projects, owner, now, portfolio)
  const ctx = { project: e.project, supplyLines, lights: allLights }
  const existing = keptOf(game, id)
  const view = errandView(e.kind, city, existing, signal, now, ctx)
  const next = settled(e, view, { city, signal, supplyLines })
  if (!next) {
    dropErrand(game, id)
    return { cleared: [], waived: false, kept: 0, changed: true }
  }
  Object.assign(e, next)
  const all = !keys || !keys.length
  if (all && !view.complete) {
    const removed = removedCount(e, view)
    if (removed > 0) {
      const entry = clearErrand(game, id, e, now, e.kind === 'idle' || removed < e.n ? removed : null, supplyLines)
      waived[id] = true
      setLookouts(game, id, [])
      return { cleared: [entry], waived: false, kept: view.count, changed: true }
    }
    waive(game, id)
    return { cleared: [], waived: true, kept: view.count, changed: true }
  }
  const chosen = (all ? view.items : keys).filter((k) => k && view.allNames.has(k))
  if (!chosen.length) return { cleared: [], waived: false, kept: 0, changed: false }
  const merged = [...new Set([...(Array.isArray(waived[id]) ? waived[id] : []), ...chosen])]
  waived[id] = merged
  // Nobody can act on one without a fix, so keeping it always means waiting.
  const waiting = chosen.filter((key) => view.stuck?.includes(key))
  if (waiting.length) setLookouts(game, id, [...lookoutsOf(game, id), ...waiting])
  const lookouts = waiting.length
  if (Array.isArray(e.seen)) e.seen = e.seen.filter((k) => !chosen.includes(k))
  const after = errandView(e.kind, city, new Set(merged), signal, now, ctx)
  const removed = removedCount(e, after)
  if (after.count === 0 && removed === 0) {
    dropErrand(game, id)
    return { cleared: [], waived: true, kept: chosen.length, lookouts, changed: true }
  }
  if (after.count > 0) {
    if (e.raw == null) e.raw = e.n
    e.n = Math.max(after.count + removed, after.count)
    if (e.kind === 'idle') {
      const target = Math.min(e.target ?? BRANCHES, e.n)
      e.target = target
      e.goal = Math.max(0, after.count - Math.max(1, target - removed))
    }
  }
  const { cleared } = applySurvey(game, survey, projects, viewer, now, signals, portfolio, supplyLines, supplyUnread)
  return { cleared, waived: false, kept: chosen.length, lookouts, changed: true }
}

// Leave a finding alone. For item-based errands, remember the exact items
// currently present so they stay quiet while new ones still appear.
export function waive(game, id, city = null, signal = null, supply = null) {
  const e = game.errands?.[id]
  if (!e || e.done) return false
  const waived = (game.waived ||= {})
  const supplyLines = supply?.supplyLines ?? null
  const supplyUnread = supply?.supplyUnread ?? null
  const supplyCtx = { project: e.project, projects: supply?.projects, supplyUnread, errand: e, keptList: waived[id] }
  if (hasSource(e.kind, city, signal, supplyLines, supplyCtx) && ITEM_KINDS.has(e.kind)) {
    const ctx =
      e.kind === 'resupply'
        ? { project: e.project, supplyLines, lights: supply?.lights || null }
        : null
    const view = errandView(e.kind, city, keptOf(game, id), signal, Date.now(), ctx)
    if (view.complete && view.items.length) {
      waived[id] = [...new Set([...(Array.isArray(waived[id]) ? waived[id] : []), ...view.items])]
    } else {
      waived[id] = true
    }
  } else {
    waived[id] = true
  }
  if (waived[id] === true) setLookouts(game, id, [])
  dropErrand(game, id)
  return true
}

export function unwaive(game, id, key = '') {
  const entry = game?.waived?.[id]
  if (!entry) return false
  if (key && Array.isArray(entry)) {
    const next = entry.filter((x) => x !== key)
    if (next.length === entry.length) return false
    setLookouts(game, id, lookoutsOf(game, id).filter((x) => x !== key))
    if (next.length) game.waived[id] = next
    else delete game.waived[id]
    return true
  }
  delete game.waived[id]
  setLookouts(game, id, [])
  return true
}

export function waivedList(game, project) {
  const prefix = 'errand:' + project + '/'
  const rows = []
  for (const [id, entry] of Object.entries(game?.waived || {})) {
    if (!id.startsWith(prefix)) continue
    const kind = id.slice(prefix.length)
    if (!kinds[kind]) continue
    if (entry === true) rows.push({ id, kind, key: '', label: waivedLabels[kind] })
    else if (Array.isArray(entry))
      for (const key of entry) {
        const lookout = lookoutsOf(game, id).includes(key)
        const label = lookout ? `${itemName(kind, key)} · no fix yet` : `${keptItemLabels[kind]} · ${itemName(kind, key)}`
        rows.push({ id, kind, key, label, ...(lookout ? { lookout } : {}) })
      }
  }
  return rows
}

// Your attention moves before the map does. Offer the busiest project without
// a city the site of the one that has gone longest without you.
export function frontier(game, survey, projects, lights) {
  if (!survey) return null
  const pinned = game.pins.flat()
  const recent = (id) => (survey.cities[id]?.weeks || []).slice(-4).reduce((sum, n) => sum + n, 0)
  const newcomer = [...projects.values()]
    .filter((p) => !pinned.includes(p.id) && !lights.get(p.id)?.guest && recent(p.id) >= 5)
    .sort((a, b) => recent(b.id) - recent(a.id))[0]
  const quietest = pinned
    .map((id, slot) => ({ id, slot, days: id ? lights.get(id)?.days : Infinity }))
    .filter(({ id, days }) => !id || (days >= 60 && !recent(id)))
    .sort((a, b) => b.days - a.days)[0]
  return newcomer && quietest
    ? { project: newcomer.id, commits: recent(newcomer.id), slot: quietest.slot, replaces: quietest.id, days: quietest.days }
    : null
}
