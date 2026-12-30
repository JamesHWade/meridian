// Pull requests in one project that merged within ten minutes of the last form
// one batch for the review desk. Batches left unjudged settle overnight as
// light accepts without changing what merges pay.

import { dayOf, isDay, midnightDay } from './calendar.mjs'
import { rules } from './rules.mjs'
import { dayOn, decreeOn, slotFor } from './turns.mjs'

export const BATCH_GAP = 10 * 60 * 1000
export const BATCH_PREFIX = 'batch:'
export const DAILY_VERDICT_CAP = 3
export const COURT_MIN_BATCHES = 3

export const BATCH_KINDS = [
  { id: 'release', label: 'Release' },
  { id: 'feature', label: 'Feature' },
  { id: 'repair', label: 'Repair' },
  { id: 'test_or_security', label: 'Test or security' },
  { id: 'writing', label: 'Writing' },
  { id: 'research_and_data', label: 'Research and data' },
  { id: 'not_sure', label: 'Not sure' },
]
export const VALID_BATCH_KINDS = new Set(BATCH_KINDS.map((k) => k.id))
const KIND_LABELS = Object.fromEntries(BATCH_KINDS.map((k) => [k.id, k.label]))
export const kindLabel = (kind) => KIND_LABELS[kind] || ''

const UNSEEN_TEXT = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g
export function cleanOneLine(text, limit = 240) {
  if (typeof text !== 'string') return ''
  const cleaned = text.replace(UNSEEN_TEXT, '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  return cleaned.length <= limit ? cleaned : cleaned.slice(0, limit - 1).trimEnd() + '…'
}
const BACKEND_ID_RE = /^[a-z][a-z0-9-]{0,39}$/

const lower = (s) => (typeof s === 'string' ? s.toLowerCase() : '')

export const batchDeskId = (id) => BATCH_PREFIX + id
export const batchIdFromDesk = (deskId) =>
  typeof deskId === 'string' && deskId.startsWith(BATCH_PREFIX) ? deskId.slice(BATCH_PREFIX.length) : ''

export const projectHost = (project) => project?.host?.kind || (project?.repo ? 'github' : '')
export const eventHost = (event) => (typeof event?.host === 'string' && event.host ? event.host : 'github')

export function validPull(e) {
  if (
    !e ||
    e.kind !== 'pr' ||
    typeof e.personal !== 'boolean' ||
    typeof e.project !== 'string' ||
    !e.project ||
    typeof e.title !== 'string' ||
    typeof e.url !== 'string' ||
    typeof e.repo !== 'string' ||
    !e.repo ||
    !Number.isSafeInteger(e.number) ||
    e.number < 1 ||
    typeof e.at !== 'string' ||
    !Number.isFinite(Date.parse(e.at))
  )
    return false
  return eventHost(e) !== 'github' || /^[\w.-]+\/[\w.-]+$/.test(e.repo)
}

export function matchesProject(e, project) {
  if (!project) return false
  const host = eventHost(e)
  if (projectHost(project) !== host) return false
  if (host === 'github') return lower(project.repo) === lower(e.repo)
  if (project.repo) return lower(project.repo) === lower(e.repo)
  return project.id === e.project
}

const compactPr = (e) => ({
  number: e.number,
  title: e.title,
  url: e.url,
  at: e.at,
})

const sortPrs = (prs) =>
  [...prs].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.number - b.number)

// Group pull requests in one project when each merged within ten minutes of the
// last. A stack or chain that crosses 4 a.m. stays one batch and belongs to the
// day its last pull request finished merging.
export function groupPulls(events, { dayOf: toDay = dayOf, personalOnly = true } = {}) {
  const buckets = new Map()
  for (const e of events || []) {
    if (!validPull(e) || (personalOnly && !e.personal)) continue
    const host = eventHost(e)
    const key = `${host}\0${e.project}\0${e.personal ? 1 : 0}`
    let byNumber = buckets.get(key)
    if (!byNumber) buckets.set(key, (byNumber = new Map()))
    const prev = byNumber.get(e.number)
    if (!prev || Date.parse(e.at) >= Date.parse(prev.at)) byNumber.set(e.number, e)
  }

  const groups = []
  for (const byNumber of buckets.values()) {
    const ordered = [...byNumber.values()].sort(
      (a, b) => Date.parse(a.at) - Date.parse(b.at) || a.number - b.number,
    )
    let current = null
    for (const e of ordered) {
      const time = Date.parse(e.at)
      if (current && time - current.lastAt <= BATCH_GAP) {
        current.prs.push(compactPr(e))
        current.lastAt = time
      } else {
        if (current) groups.push(finishGroup(current, toDay))
        current = {
          project: e.project,
          host: eventHost(e),
          repo: e.repo,
          firstAt: time,
          lastAt: time,
          prs: [compactPr(e)],
        }
      }
    }
    if (current) groups.push(finishGroup(current, toDay))
  }

  return groups.sort(
    (a, b) =>
      a.lastAt - b.lastAt ||
      a.project.localeCompare(b.project) ||
      a.prs[0].number - b.prs[0].number,
  )
}

function finishGroup(group, toDay) {
  const prs = sortPrs(group.prs)
  const firstAt = Date.parse(prs[0].at)
  const lastAt = Date.parse(prs[prs.length - 1].at)
  return {
    id: `${group.host}:${lower(group.repo)}#${prs[0].number}`,
    project: group.project,
    host: group.host,
    repo: group.repo,
    day: toDay(lastAt),
    firstAt,
    lastAt,
    prs,
  }
}

function projectIndex(inventory, game) {
  const projects = new Map([...(inventory?.projects || []), ...(game?.custom || [])].map((p) => [p.id, p]))
  const cloned = new Set([...projects.values()].map((p) => lower(p.repo)).filter(Boolean))
  for (const wp of inventory?.portfolio?.watchports || []) {
    const repo = lower(wp?.repo?.trim?.())
    if (!repo || cloned.has(repo)) continue
    const id = 'watchport:' + repo
    if (!projects.has(id)) {
      projects.set(id, { id, name: wp.name || repo.split('/').at(-1), repo, watchport: true })
    }
  }
  return projects
}

// Keep game.batches up to date with personal merged PRs from every supported
// host. Already-judged and settled batches stay untouched so past verdicts and
// overnight settlements never shift silently.
export function syncBatches(game, inventory, events, { dayOn } = {}) {
  if (!Array.isArray(events) || !events.length) return []
  const toDay = dayOn || ((time) => (time < (game.dawn || 0) ? midnightDay(time) : dayOf(time)))
  const projects = projectIndex(inventory, game)
  const existing = Array.isArray(game.batches) ? game.batches : []

  const known = new Set()
  for (const b of existing) {
    for (const pr of b.prs || []) known.add(`${b.host}\0${b.project}\0${pr.number}`)
  }

  const fresh = events.filter((e) => {
    if (!validPull(e) || !e.personal) return false
    if (!matchesProject(e, projects.get(e.project))) return false
    return !known.has(`${eventHost(e)}\0${e.project}\0${e.number}`)
  })
  if (!fresh.length) return []

  if (!Array.isArray(game.batches)) game.batches = []
  const grouped = groupPulls(fresh, { dayOf: toDay, personalOnly: true })
  const changed = []

  for (const g of grouped) {
    const matches = game.batches.filter(
      (b) =>
        b.status === 'open' &&
        b.project === g.project &&
        b.host === g.host &&
        g.firstAt <= b.lastAt + BATCH_GAP &&
        b.firstAt <= g.lastAt + BATCH_GAP,
    )
    if (matches.length) {
      matches.sort((a, b) => a.firstAt - b.firstAt || a.id.localeCompare(b.id))
      const [target, ...bridged] = matches
      const byNum = new Map()
      for (const pr of [...target.prs, ...bridged.flatMap((b) => b.prs), ...g.prs]) {
        const prev = byNum.get(pr.number)
        if (!prev || Date.parse(pr.at) >= Date.parse(prev.at)) byNum.set(pr.number, pr)
      }
      target.prs = sortPrs([...byNum.values()])
      target.firstAt = Date.parse(target.prs[0].at)
      target.lastAt = Date.parse(target.prs[target.prs.length - 1].at)
      target.day = toDay(target.lastAt)
      if (bridged.length) {
        const drop = new Set(bridged)
        game.batches = game.batches.filter((b) => !drop.has(b))
      }
      if (!changed.includes(target)) changed.push(target)
      continue
    }

    let id = g.id
    if (game.batches.some((b) => b.id === id)) id = `${g.id}@${g.firstAt}`
    const created = { ...g, id, status: 'open' }
    game.batches.push(created)
    changed.push(created)
  }

  game.batches.sort((a, b) => b.lastAt - a.lastAt || a.id.localeCompare(b.id))
  return changed
}

// Any batch still open after its day ends settles overnight as a light accept
// and keeps what its merges already paid. Keep a recent batch open until its
// ten-minute grouping window expires so a stack crossing 4 a.m. stays whole.
export function settleBatches(game, currentDay = dayOf(), now = Date.now()) {
  if (!Array.isArray(game?.batches) || !isDay(currentDay)) return []
  const settled = []
  for (const b of game.batches) {
    if (b.status !== 'open' || !isDay(b.day) || b.day >= currentDay) continue
    if (Number.isFinite(b.lastAt) && b.lastAt > 0 && now - b.lastAt <= BATCH_GAP) continue
    b.status = 'light_accept'
    b.settledAt = now
    settled.push(b)
  }
  return settled
}

const RISKY_TITLE_RE =
  /\b(auth|login|oauth|token|perm(?:ission)?s?|rbac|secret|security|cve|migrat\w*|schema|sql|workflow|deploy|release|delete|drop|remove|breaking|hotfix|revert|payment|billing|crypto|encrypt|hook|sandbox|sudo)\b/i
const QUIET_TITLE_RE =
  /^\s*(docs?|readme|typo|chore|style|lint|format|comment|copy)\b/i

export function batchRisk(batch) {
  const prs = Array.isArray(batch?.prs) ? batch.prs : []
  const countScore = Math.min(prs.length || 1, 20) * 10
  const titles = prs.map((p) => String(p?.title || '').trim()).filter(Boolean)
  let titleScore = 0
  if (titles.some((t) => RISKY_TITLE_RE.test(t))) titleScore = 8
  else if (titles.length && titles.every((t) => QUIET_TITLE_RE.test(t))) titleScore = -3
  return countScore + titleScore
}

export function compareBatchRisk(a, b) {
  return (
    batchRisk(b) - batchRisk(a) ||
    (b.prs?.length || 0) - (a.prs?.length || 0) ||
    (b.lastAt || 0) - (a.lastAt || 0) ||
    String(a.id || '').localeCompare(String(b.id || ''))
  )
}

function hash32(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

// Deterministically pick one batch from a pool for a given day using
// rendezvous hashing so the pick stays stable as earlier slots are judged.
export function pickRandomBatch(batches, day) {
  if (!Array.isArray(batches) || !batches.length) return null
  const seed = String(day || '')
  let best = batches[0]
  let bestScore = hash32(`${seed}\0${best.id}`)
  for (let i = 1; i < batches.length; i++) {
    const cand = batches[i]
    const score = hash32(`${seed}\0${cand.id}`)
    if (
      score < bestScore ||
      (score === bestScore && String(cand.id || '').localeCompare(String(best.id || '')) < 0)
    ) {
      best = cand
      bestScore = score
    }
  }
  return best
}

// What became of a verdict. `held` paid the larger share, `wrong` paid nothing
// more, and `unproven` ran out of time with `why` naming what was missing. An
// entry without an outcome is still unknown.
export const UNPROVEN = ['unsorted', 'unheard', 'unanswered', 'unfinished', 'no-followup']
function tidyOutcome(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  // An outcome this version can't read was still settled, so it never pays again.
  const result = ['held', 'wrong'].includes(raw.result) ? raw.result : 'unproven'
  return {
    result,
    day: isDay(raw.day) ? raw.day : '',
    gold: result === 'held' && Number.isFinite(raw.gold) && raw.gold > 0 ? Math.round(raw.gold) : 0,
    ...(raw.by === 'player' ? { by: 'player' } : {}),
    ...(result === 'unproven' && UNPROVEN.includes(raw.why) ? { why: raw.why } : {}),
    ...(isDay(raw.told) ? { told: raw.told } : {}),
    ...(raw.credited === true ? { credited: true } : {}),
  }
}

// Strictly allowlist compact daily verdict records in save.json.
// Never store diffs, notes, titles, or teammate author identities.
export function tidyVerdicts(raw) {
  const days = {}
  const rawDays = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw.days : null
  if (rawDays && typeof rawDays === 'object' && !Array.isArray(rawDays)) {
    for (const [day, list] of Object.entries(rawDays)) {
      if (!isDay(day) || !Array.isArray(list)) continue
      const seen = new Set()
      const clean = []
      for (const item of list) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue
        const id = typeof item.id === 'string' && item.id ? item.id.slice(0, 240) : ''
        if (!id || seen.has(id)) continue
        const verdict =
          item.verdict === 'problem' ? 'problem' : item.verdict === 'accept' ? 'accept' : ''
        if (!verdict) continue
        seen.add(id)
        const prs = []
        const seenPrs = new Set()
        for (const k of Array.isArray(item.prs) ? item.prs : []) {
          if (typeof k !== 'string') continue
          const norm = normalizeTeammatePrKey(k).slice(0, 240)
          if (!norm || seenPrs.has(norm)) continue
          seenPrs.add(norm)
          prs.push(norm)
          if (prs.length >= 50) break
        }
        const entry = {
          id,
          project: typeof item.project === 'string' ? item.project.slice(0, 160) : '',
          verdict,
          gold: Number.isFinite(item.gold) && item.gold >= 0 ? Math.round(item.gold) : 0,
          at: Number.isFinite(item.at) && item.at > 0 ? item.at : 0,
          teammate: !!item.teammate,
        }
        if (prs.length) entry.prs = prs
        if (item.decree === 'court') entry.decree = 'court'
        if (Number.isFinite(item.decreeGain) && item.decreeGain > 0) {
          entry.decreeGain = Math.round(item.decreeGain)
        }
        if (!entry.teammate) {
          if (typeof item.followUp === 'string' && item.followUp) entry.followUp = item.followUp.slice(0, 240)
          if (item.pick === 'random') entry.pick = 'random'
          if (Number.isFinite(item.share) && item.share > 0) entry.share = Math.round(item.share)
        }
        const outcome = tidyOutcome(item.outcome)
        if (outcome) entry.outcome = outcome
        clean.push(entry)
      }
      if (clean.length) days[day] = clean
    }
  }
  // `since` is the day this save began to follow what became of its verdicts.
  return { days, ...(isDay(raw?.since) ? { since: raw.since } : {}) }
}

export function ensureVerdicts(game) {
  if (!game.verdicts || typeof game.verdicts !== 'object' || !game.verdicts.days) {
    game.verdicts = tidyVerdicts(game.verdicts)
  }
  return game.verdicts
}

// Older saves kept the time of a verdict on its batch, but not its day.
export const judgedDayOf = (game, batch) =>
  isDay(batch.judgedDay)
    ? batch.judgedDay
    : Number.isFinite(batch.judgedAt) && batch.judgedAt > 0
      ? dayOn(game, batch.judgedAt)
      : batch.day

// Every verdict that held up, a teammate's change included. Breakthroughs,
// Sparks and the ages all count these.
export const heldVerdicts = (game) =>
  Object.values(game?.verdicts?.days || {})
    .flat()
    .filter((v) => v?.outcome?.result === 'held')

// Count verdicts recorded on a day, including any legacy judged batches from
// saves created before `game.verdicts` existed.
export function verdictsOnDay(game, day = slotFor(game).day) {
  if (!game || !isDay(day)) return []
  const recorded = Array.isArray(game.verdicts?.days?.[day]) ? game.verdicts.days[day] : []
  const seen = new Set(recorded.map((v) => v.id))
  const legacy = []
  for (const b of Array.isArray(game.batches) ? game.batches : []) {
    if (b?.status !== 'judged' || !b.id || seen.has(b.id)) continue
    if (judgedDayOf(game, b) === day) {
      seen.add(b.id)
      legacy.push({
        id: b.id,
        project: b.project || '',
        verdict: b.verdict === 'problem' ? 'problem' : 'accept',
        gold: Number.isFinite(b.verdictGold) ? b.verdictGold : 0,
        at: Number.isFinite(b.judgedAt) ? b.judgedAt : 0,
        teammate: false,
      })
    }
  }
  return [...recorded, ...legacy]
}

export const isDayJudged = (game, day = slotFor(game).day) => verdictsOnDay(game, day).length >= 1
export const isJudgingDone = (game, day = slotFor(game).day) =>
  verdictsOnDay(game, day).length >= DAILY_VERDICT_CAP

// Azure DevOps numbers pull requests across a whole organization, so key Azure
// teammate PRs by org + PR number (`azure:dev.azure.com/{org}#{number}`),
// matching public/arrivals.mjs so renaming a repository can't offer or pay twice.
const teammatePrRef = (host, repo) =>
  host === 'azure' ? lower(repo).split('/').slice(0, 2).join('/') : lower(repo)

const teammatePrKey = (host, repo, number) => {
  const h = lower(host) || 'github'
  return `${h}:${teammatePrRef(h, repo)}#${number}`
}

function normalizeTeammatePrKey(raw) {
  if (typeof raw !== 'string') return ''
  let s = raw.trim().toLowerCase()
  if (!s) return ''
  if (s.startsWith('teammate:')) s = s.slice('teammate:'.length)
  const colon = s.indexOf(':')
  const hash = s.lastIndexOf('#')
  if (colon <= 0 || hash <= colon + 1) return s
  const host = s.slice(0, colon)
  const repo = s.slice(colon + 1, hash)
  const num = s.slice(hash + 1)
  if (!num) return s
  return `${host}:${teammatePrRef(host, repo)}#${num}`
}

function teammateBatchPrKeys(batch) {
  if (!batch || typeof batch !== 'object') return []
  const host = batch.host || 'github'
  const repo = batch.repo || ''
  const keys = new Set()
  for (const pr of Array.isArray(batch.prs) ? batch.prs : []) {
    if (Number.isSafeInteger(pr?.number) && pr.number >= 1 && repo) {
      keys.add(teammatePrKey(host, repo, pr.number))
    }
  }
  if (!keys.size && typeof batch.id === 'string' && batch.id.startsWith('teammate:')) {
    const norm = normalizeTeammatePrKey(batch.id)
    if (norm) keys.add(norm)
  }
  return [...keys].sort()
}

function judgedTeammatePrs(game) {
  const judged = new Set()
  if (!game?.verdicts?.days) return judged
  for (const list of Object.values(game.verdicts.days)) {
    if (!Array.isArray(list)) continue
    for (const v of list) {
      if (!v?.teammate) continue
      if (Array.isArray(v.prs) && v.prs.length) {
        for (const k of v.prs) {
          const norm = normalizeTeammatePrKey(k)
          if (norm) judged.add(norm)
        }
      } else if (typeof v.id === 'string' && v.id.startsWith('teammate:')) {
        const norm = normalizeTeammatePrKey(v.id)
        if (norm) judged.add(norm)
      }
    }
  }
  return judged
}

export function isTeammateBatchJudged(game, batchOrId) {
  if (!batchOrId || !game?.verdicts?.days) return false
  const id = typeof batchOrId === 'string' ? batchOrId : batchOrId.id
  if (id) {
    for (const list of Object.values(game.verdicts.days)) {
      if (Array.isArray(list) && list.some((v) => v.id === id)) return true
    }
  }
  const judgedPrs = judgedTeammatePrs(game)
  if (!judgedPrs.size) return false
  if (typeof batchOrId === 'object') {
    const keys = teammateBatchPrKeys(batchOrId)
    return keys.length > 0 && keys.every((k) => judgedPrs.has(k))
  }
  return typeof id === 'string' && id.startsWith('teammate:')
    ? judgedPrs.has(normalizeTeammatePrKey(id))
    : false
}

function resolveVerdictContext(game, optionsOrNow) {
  const opts =
    typeof optionsOrNow === 'number'
      ? { now: optionsOrNow }
      : optionsOrNow && typeof optionsOrNow === 'object'
        ? optionsOrNow
        : {}
  const now = Number.isFinite(opts.now) ? opts.now : Date.now()
  const slot = slotFor(game, now)
  const day = isDay(opts.day) ? opts.day : slot.day
  let activeDecree = ''
  if (day === slot.day) {
    activeDecree = decreeOn(game, slot, now)
  } else {
    const rec = (game.history || []).find((e) => e.kind === 'turn' && e.day === day)
    if (rec) activeDecree = rec.decree?.id || ''
    else if (game.day === day && game.decree?.turn === game.turn) activeDecree = game.decree.id || ''
  }
  return { now, slot, day, activeDecree }
}

// Both Accept and Found a problem pay the same small amount right away, up to
// three verdicts a day. Under Hear the Court, the third verdict pays double.
export function verdictPayout(game, optionsOrNow = Date.now()) {
  const { day, activeDecree } = resolveVerdictContext(game, optionsOrNow)
  const prior = verdictsOnDay(game, day).length
  if (prior >= DAILY_VERDICT_CAP) return { gold: 0, doubled: false, nth: prior + 1 }
  const base = rules.verdict
  const doubled = prior === DAILY_VERDICT_CAP - 1 && activeDecree === 'court'
  return { gold: doubled ? base * 2 : base, doubled, nth: prior + 1 }
}

// `followUp` names the task drafted from a problem, and `pick` says how the
// batch was offered. Both are needed later to tell whether the verdict held up.
export function judgeBatch(game, id, verdict, optionsOrNow = Date.now()) {
  if (!['accept', 'problem'].includes(verdict)) return null
  const batch = findBatch(game, id)
  if (!batch || batch.status !== 'open') return null
  const { now, slot, day } = resolveVerdictContext(game, optionsOrNow)
  const { gold, doubled, nth } = verdictPayout(game, { now, day })
  batch.status = 'judged'
  batch.verdict = verdict
  batch.judgedAt = now
  batch.judgedDay = day
  batch.verdictGold = gold
  const ledger = ensureVerdicts(game)
  ;(ledger.days[day] ||= []).push({
    id: batch.id,
    project: batch.project,
    verdict,
    gold,
    at: now,
    teammate: false,
    ...(verdict === 'problem' && optionsOrNow?.followUp ? { followUp: optionsOrNow.followUp } : {}),
    ...(optionsOrNow?.pick === 'random' ? { pick: 'random' } : {}),
    // What the desk promised if this proves right.
    ...(optionsOrNow?.share > 0 ? { share: optionsOrNow.share } : {}),
  })
  game.gold = (game.gold || 0) + gold
  if (Array.isArray(game.history)) {
    const label = verdict === 'problem' ? 'Found a problem' : 'Accepted'
    const first = batch.prs?.[0]
    const ref =
      batch.prs?.length > 1
        ? `${batch.prs.length} PRs`
        : first
          ? `#${first.number}`
          : 'batch'
    game.history.unshift({
      kind: 'verdict',
      title: `Verdict (${label}) · ${ref}`,
      project: batch.project,
      batch: batch.id,
      verdict,
      gold,
      time: now,
      turn: slot.turn,
      day,
      ...(doubled ? { decree: 'court', decreeGain: rules.verdict } : {}),
    })
  }
  return batch
}

// Record a local-only verdict on a teammate's merged change. Never adds to
// game.batches, game.history, play reports, or any external service, and never
// stores the teammate's identity or private note.
export function judgeTeammateBatch(game, batch, verdict, optionsOrNow = Date.now()) {
  if (!['accept', 'problem'].includes(verdict)) return null
  if (!batch || typeof batch.id !== 'string' || !batch.id || !batch.teammate) return null
  if (isTeammateBatchJudged(game, batch)) return null
  const { now, day } = resolveVerdictContext(game, optionsOrNow)
  const { gold, doubled, nth } = verdictPayout(game, { now, day })
  const prs = teammateBatchPrKeys(batch)
  const ledger = ensureVerdicts(game)
  ;(ledger.days[day] ||= []).push({
    id: batch.id,
    project: batch.project || '',
    verdict,
    gold,
    at: now,
    teammate: true,
    ...(prs.length ? { prs } : {}),
    ...(doubled ? { decree: 'court', decreeGain: rules.verdict } : {}),
  })
  game.gold = (game.gold || 0) + gold
  return {
    ...batch,
    status: 'judged',
    verdict,
    judgedAt: now,
    judgedDay: day,
    verdictGold: gold,
    doubled,
    nth,
  }
}

// Total Hear the Court bonus paid on local teammate verdicts for a day.
// Shared by decreeSummary and decreeLocked so teammate verdicts stay out of history.
export function teammateCourtBonus(game, day, since = 0) {
  if (!day || !Array.isArray(game?.verdicts?.days?.[day])) return 0
  return game.verdicts.days[day].reduce((sum, v) => {
    if (!v?.teammate) return sum
    if (since && Number.isFinite(v.at) && v.at < since) return sum
    if (v.decree === 'court' && Number.isFinite(v.decreeGain) && v.decreeGain > 0) return sum + v.decreeGain
    if (!v.decree && Number.isFinite(v.gold) && v.gold > rules.verdict) return sum + (v.gold - rules.verdict)
    return sum
  }, 0)
}

// Build ephemeral teammate batches from shared (non-foreign, non-watchport)
// projects. Never mutates game.batches and never stores author identities.
export function teammateBatches(
  events,
  inventory,
  game,
  { dayOn: toDayFn, stances = null, lights = null } = {},
) {
  if (!Array.isArray(events) || !events.length) return []
  const toDay =
    toDayFn || ((time) => (time < (game?.dawn || 0) ? midnightDay(time) : dayOf(time)))
  const projects = projectIndex(inventory, game)
  const portfolioStances = inventory?.portfolio?.stances || {}
  const gameStances = game?.stances || {}
  const judgedPrs = judgedTeammatePrs(game)

  const isSharedProject = (project) => {
    if (!project || project.watchport || project.estate) return false
    if (lights?.has(project.id)) return lights.get(project.id)?.stance !== 'foreign'
    const keys = [project.id, project.repo, project.host?.key].filter(Boolean).map(lower)
    for (const map of [stances, gameStances, portfolioStances]) {
      if (!map || typeof map !== 'object') continue
      for (const k of keys) {
        const val = lower(map[k])
        if (val === 'foreign') return false
        if (val === 'allied' || val === 'sovereign') return true
      }
    }
    return true
  }

  const eligible = events.filter((e) => {
    if (!validPull(e) || e.personal !== false) return false
    const proj = projects.get(e.project)
    if (!isSharedProject(proj)) return false
    if (!matchesProject(e, proj)) return false
    return !judgedPrs.has(teammatePrKey(eventHost(e), e.repo, e.number))
  })
  if (!eligible.length) return []

  return groupPulls(eligible, { dayOf: toDay, personalOnly: false })
    .map((g) => {
      const candidate = {
        ...g,
        id: `teammate:${g.id}`,
        teammate: true,
        personal: false,
      }
      return {
        ...candidate,
        status: isTeammateBatchJudged(game, candidate) ? 'judged' : 'open',
      }
    })
    .filter((b) => b.status === 'open')
    .sort(compareBatchRisk)
}

// Choose up to three batches for today: riskiest first, then another risky
// batch from a different city if possible, then one picked deterministically
// at random from the rest. Falls back to teammate changes from shared projects
// when none of the player's own batches are waiting. Preserves Distillation's
// batch swap state cleanly.
export function dailyBatches(
  game,
  openList,
  { day = slotFor(game).day, teammateList = [] } = {},
) {
  const todayVerdicts = verdictsOnDay(game, day)
  const judgedCount = todayVerdicts.length
  const remainingSlots = Math.max(0, DAILY_VERDICT_CAP - judgedCount)
  const done = remainingSlots === 0

  const personalOpen = Array.isArray(openList)
    ? openList.filter((b) => b && b.status === 'open' && !b.teammate)
    : []
  const teamOpen = Array.isArray(teammateList)
    ? teammateList.filter(
        (b) => b && b.status === 'open' && !isTeammateBatchJudged(game, b),
      )
    : []
  const source = personalOpen.length ? 'personal' : teamOpen.length ? 'teammate' : 'none'
  const pool = source === 'personal' ? personalOpen : source === 'teammate' ? teamOpen : []

  const swappedIds =
    game?.breakthroughs?.swapped?.day === day
      ? new Set(game.breakthroughs.swapped.batchIds || [])
      : new Set()

  const unswapped = pool.filter((b) => !swappedIds.has(b.id)).sort(compareBatchRisk)
  const swapped = pool.filter((b) => swappedIds.has(b.id)).sort(compareBatchRisk)
  const allRanked = [...unswapped, ...swapped]

  if (done || !pool.length) {
    return {
      offered: [],
      offeredBatches: [],
      extra: allRanked,
      done,
      judgedCount,
      remainingSlots,
      source,
      allOpen: allRanked,
    }
  }

  const primary = [...unswapped]
  const fallback = [...swapped]
  const takeFrom = (picker) => {
    const hit = picker(primary)
    if (hit) {
      primary.splice(primary.indexOf(hit), 1)
      return hit
    }
    const fb = picker(fallback)
    if (fb) {
      fallback.splice(fallback.indexOf(fb), 1)
      return fb
    }
    return null
  }

  const offered = []
  const usedCities = new Set(todayVerdicts.map((v) => v.project).filter(Boolean))

  for (let slot = judgedCount; slot < DAILY_VERDICT_CAP; slot++) {
    let picked = null
    let reason = ''
    if (slot === 0) {
      picked = takeFrom((list) => list[0] || null)
      reason = 'riskiest'
    } else if (slot === 1) {
      const diffCity = takeFrom(
        (list) => list.find((b) => b.project && !usedCities.has(b.project)) || null,
      )
      if (diffCity) {
        picked = diffCity
        reason = 'other-city'
      } else {
        picked = takeFrom((list) => list[0] || null)
        reason = 'risky'
      }
    } else {
      picked = takeFrom((list) => pickRandomBatch(list, day))
      reason = 'random'
    }
    if (!picked) break
    if (picked.project) usedCities.add(picked.project)
    offered.push({ batch: picked, slot: slot + 1, reason })
  }

  const offeredSet = new Set(offered.map((o) => o.batch.id))
  const extra = allRanked.filter((b) => !offeredSet.has(b.id))
  return {
    offered,
    offeredBatches: offered.map((o) => o.batch),
    extra,
    done: false,
    judgedCount,
    remainingSlots,
    source,
    allOpen: allRanked,
  }
}

export const findBatch = (game, id) =>
  (Array.isArray(game?.batches) ? game.batches : []).find((b) => b.id === id) || null

export const openBatches = (game) =>
  (Array.isArray(game?.batches) ? game.batches : [])
    .filter((b) => b.status === 'open')
    .sort((a, b) => b.lastAt - a.lastAt || a.id.localeCompare(b.id))

// Strictly allowlist compact metadata when loading saves so diffs, patches or
// raw host bodies can never persist in save.json.
export function tidyBatches(raw) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const clean = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const id = typeof item.id === 'string' && item.id ? item.id : ''
    const project = typeof item.project === 'string' && item.project ? item.project : ''
    const host = typeof item.host === 'string' && item.host ? item.host : 'github'
    const repo = typeof item.repo === 'string' ? item.repo : ''
    const day = isDay(item.day) ? item.day : ''
    if (!id || !project || !day || seen.has(id)) continue
    const rawPrs = Array.isArray(item.prs) ? item.prs : []
    const prs = []
    const seenNums = new Set()
    for (const pr of rawPrs) {
      if (
        !pr ||
        typeof pr !== 'object' ||
        !Number.isSafeInteger(pr.number) ||
        pr.number < 1 ||
        seenNums.has(pr.number) ||
        typeof pr.at !== 'string' ||
        !Number.isFinite(Date.parse(pr.at))
      )
        continue
      seenNums.add(pr.number)
      prs.push({
        number: pr.number,
        title: typeof pr.title === 'string' ? pr.title.slice(0, 400) : '',
        url: typeof pr.url === 'string' ? pr.url : '',
        at: pr.at,
      })
    }
    if (!prs.length) continue
    const ordered = sortPrs(prs)
    const firstAt = Number.isFinite(item.firstAt) ? item.firstAt : Date.parse(ordered[0].at)
    const lastAt = Number.isFinite(item.lastAt) ? item.lastAt : Date.parse(ordered[ordered.length - 1].at)
    const status = ['open', 'judged', 'light_accept'].includes(item.status) ? item.status : 'open'
    const entry = { id, project, host, repo, day, firstAt, lastAt, prs: ordered, status }
    if (status === 'judged') {
      entry.verdict = item.verdict === 'problem' ? 'problem' : 'accept'
      if (Number.isFinite(item.judgedAt)) entry.judgedAt = item.judgedAt
      if (isDay(item.judgedDay)) entry.judgedDay = item.judgedDay
      if (Number.isFinite(item.verdictGold) && item.verdictGold >= 0) {
        entry.verdictGold = Math.round(item.verdictGold)
      }
    } else if (status === 'light_accept') {
      if (Number.isFinite(item.settledAt)) entry.settledAt = item.settledAt
    }
    if (typeof item.kind === 'string' && VALID_BATCH_KINDS.has(item.kind)) {
      entry.kind = item.kind
      if (Number.isFinite(item.sortedAt)) entry.sortedAt = item.sortedAt
      if (typeof item.sortedBy === 'string' && BACKEND_ID_RE.test(item.sortedBy)) {
        entry.sortedBy = item.sortedBy
      }
      if (Array.isArray(item.sortedPrs)) {
        const sortedPrs = [...new Set(item.sortedPrs.filter((n) => Number.isSafeInteger(n) && n >= 1))].sort(
          (a, b) => a - b,
        )
        if (sortedPrs.length) entry.sortedPrs = sortedPrs
      }
      const rawRepair = item.repairOf
      if (
        entry.kind === 'repair' &&
        rawRepair &&
        typeof rawRepair === 'object' &&
        !Array.isArray(rawRepair)
      ) {
        const targetId = typeof rawRepair.batchId === 'string' ? rawRepair.batchId.trim() : ''
        const reason = cleanOneLine(rawRepair.reason, 240)
        if (targetId && targetId !== id && reason) {
          const disputed = rawRepair.disputed === true
          const repairOf = {
            batchId: targetId,
            reason,
            ...(Number.isFinite(rawRepair.at) ? { at: rawRepair.at } : {}),
            ...(typeof rawRepair.by === 'string' && BACKEND_ID_RE.test(rawRepair.by) ? { by: rawRepair.by } : {}),
            disputed,
          }
          if (disputed) {
            if (Number.isFinite(rawRepair.disputedAt)) repairOf.disputedAt = rawRepair.disputedAt
            const note = cleanOneLine(rawRepair.disputeNote, 240)
            if (note) repairOf.disputeNote = note
          }
          entry.repairOf = repairOf
        }
      }
    }
    seen.add(id)
    clean.push(entry)
  }
  return clean.sort((a, b) => b.lastAt - a.lastAt || a.id.localeCompare(b.id))
}

// Gather every task and finish line linked to the pull requests in a batch,
// combining Meridian's own receipts/tickets with linked issues or work items
// returned by the code host.
export function linkedTasks(
  batch,
  { game = null, inventory = null, tasks = new Map(), tickets = [], hostLinked = [] } = {},
) {
  if (!batch) return []
  const nums = new Set((batch.prs || []).map((p) => p.number))
  const urls = new Set((batch.prs || []).map((p) => p.url).filter(Boolean))
  const ghTaskIds = new Set(
    batch.host === 'github' && batch.repo
      ? [...nums].map((n) => `gh:${lower(batch.repo)}#${n}`)
      : batch.host === 'azure' && batch.repo
        ? [...nums].map((n) => `azure:${lower(batch.repo).split('/').slice(0, 2).join('/')}#${n}`)
        : [],
  )
  const closedById = new Map((inventory?.closed || []).map((t) => [t.id, t]))
  const tasksLower = new Map([...tasks.values()].map((t) => [lower(t.id), t]))
  const copiesLower = new Map(Object.entries(game?.copies || {}).map(([id, c]) => [lower(id), c]))

  const resolveTask = (id) => {
    if (!id) return null
    return tasks.get(id) || tasksLower.get(lower(id)) || closedById.get(id) || copiesLower.get(lower(id)) || null
  }

  const byKey = new Map()
  const add = (item, prNum) => {
    const key = lower(item.id || item.url || item.ref || item.title)
    if (!key) return
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, {
        id: item.id || '',
        ref: item.ref || '',
        title: item.title || item.id || item.ref || 'Linked task',
        url: item.url || '',
        inMeridian: !!item.inMeridian,
        meridianChecklist: !!item.meridianChecklist,
        notes: item.notes || '',
        checklist: (item.checklist || []).map((c) => ({ text: c.text, done: !!c.done })),
        prs: prNum ? [prNum] : [...(item.prs || [])],
      })
      return
    }
    for (const n of prNum ? [prNum] : item.prs || []) {
      if (n && !existing.prs.includes(n)) existing.prs.push(n)
    }
    if (!existing.url && item.url) existing.url = item.url
    if (!existing.ref && item.ref) existing.ref = item.ref
    if (!existing.notes && item.notes) existing.notes = item.notes
    if (item.inMeridian) existing.inMeridian = true
    if (item.meridianChecklist) existing.meridianChecklist = true
    if (!existing.checklist.length && item.checklist?.length) {
      existing.checklist = item.checklist.map((c) => ({ text: c.text, done: !!c.done }))
    } else if (item.checklist?.length) {
      for (const c of item.checklist) {
        const hit = existing.checklist.find((x) => x.text === c.text)
        if (hit) hit.done = hit.done || !!c.done
      }
    }
  }

  // 1. Receipts in game.history (e.g. merged PRs that closed local .scratch tickets).
  for (const e of game?.history || []) {
    if (e.kind !== 'complete' || e.origin !== 'pr' || e.project !== batch.project) continue
    const match = ghTaskIds.has(lower(e.task)) || (e.url && urls.has(e.url))
    if (!match) continue
    const prNum = Number(String(e.task || '').split('#').pop()) || 0
    for (const linkId of e.links || []) {
      const t = resolveTask(linkId)
      if (t) {
        add(
          {
            id: t.id,
            ref: t.ref || '',
            title: t.title || t.id,
            url: t.url || '',
            inMeridian: tasks.has(t.id),
            meridianChecklist: !!(tasks.has(t.id) && tasks.get(t.id)?.checklist?.length),
            notes: t.notes || '',
            checklist: t.checklist || t.ticks || [],
          },
          prNum,
        )
      }
    }
  }

  // 2. Tasks in Meridian catalog or closed inventory pointing to one of these PRs.
  for (const t of [...tasks.values(), ...(inventory?.closed || [])]) {
    if (!t || t.project !== batch.project) continue
    let prNum = 0
    if (nums.has(t.mergedPR)) prNum = t.mergedPR
    else if (Array.isArray(t.openPulls)) {
      const hit = t.openPulls.find(
        (p) => nums.has(p.number) && (!batch.repo || !p.repo || lower(p.repo) === lower(batch.repo)),
      )
      if (hit) prNum = hit.number
    }
    if (!prNum) continue
    add(
      {
        id: t.id,
        ref: t.ref || '',
        title: t.title || t.id,
        url: t.url || '',
        inMeridian: tasks.has(t.id),
        meridianChecklist: !!(tasks.has(t.id) && tasks.get(t.id)?.checklist?.length),
        notes: t.notes || '',
        checklist: t.checklist || t.ticks || [],
      },
      prNum,
    )
  }

  // 3. Local ticket snapshots from the activity journal.
  for (const s of tickets || []) {
    if (!s || s.project !== batch.project || !nums.has(s.pr)) continue
    if ((s.host || 'github') !== batch.host) continue
    const t = resolveTask(s.id)
    add(
      {
        id: s.id,
        ref: s.ref || t?.ref || '',
        title: t?.title || s.ref || s.id,
        url: t?.url || '',
        inMeridian: !!(t && tasks.has(t.id)),
        meridianChecklist: !!(t && tasks.has(t.id) && tasks.get(t.id)?.checklist?.length),
        notes: t?.notes || '',
        checklist: t?.checklist?.length ? t.checklist : s.checklist || [],
      },
      s.pr,
    )
  }

  // 4. Linked issues or work items read directly from the code host.
  for (const link of hostLinked || []) {
    if (!link || typeof link !== 'object') continue
    const local = resolveTask(link.id)
    add({
      id: local?.id || link.id || '',
      ref: link.ref || local?.ref || '',
      title: link.title || local?.title || link.ref || 'Linked task',
      url: link.url || local?.url || '',
      inMeridian: !!(local && tasks.has(local.id)),
      meridianChecklist: !!(local && tasks.has(local.id) && tasks.get(local.id)?.checklist?.length),
      notes: local?.notes || link.notes || '',
      checklist: local?.checklist?.length ? local.checklist : link.checklist || [],
      prs: Array.isArray(link.prs) ? link.prs : [],
    })
  }

  return [...byKey.values()].map((item) => ({
    ...item,
    prs: [...item.prs].sort((a, b) => a - b),
  }))
}
