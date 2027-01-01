// Opt-in read-only Daily agent: classifies each merged batch by kind of work
// and links repair batches to the earlier batch they fixed, with a one-line
// reason the player can read and dispute.
//
// Off by default. Runs at most once a day, plus once when a city reaches 12,
// 24 or 36 completions. Never stores diffs, raw prompts or transcripts in
// save.json or activity.json, and never awards gold.

import { callHost } from './host.mjs'
import {
  BATCH_KINDS,
  VALID_BATCH_KINDS,
  batchDeskId,
  cleanOneLine,
  findBatch,
  kindLabel,
} from './batches.mjs'
import { isDay } from './calendar.mjs'
import { button, esc } from './dom.mjs'
import { count } from './errands.mjs'
import { icon as i } from './icons.mjs'

export { BATCH_KINDS, VALID_BATCH_KINDS, cleanOneLine, kindLabel }

export const DAILY_MILESTONES = [12, 24, 36]
export const MAX_RUN_HISTORY = 30

const BACKEND_RE = /^[a-z][a-z0-9-]{0,39}$/
const MODEL_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/
const UNSEEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g
const reveal = (text) =>
  String(text ?? '').replace(UNSEEN, (c) => `[U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}]`)
export const safeText = (text) => esc(reveal(text))

const batchPrNumbers = (batch) =>
  [...new Set((batch?.prs || []).map((p) => p?.number).filter((n) => Number.isSafeInteger(n) && n >= 1))].sort(
    (a, b) => a - b,
  )

export const batchOrderBefore = (earlier, later) => {
  const eLast = Number.isFinite(earlier?.lastAt) ? earlier.lastAt : 0
  const lLast = Number.isFinite(later?.lastAt) ? later.lastAt : 0
  if (eLast !== lLast) return eLast < lLast
  const eFirst = Number.isFinite(earlier?.firstAt) ? earlier.firstAt : eLast
  const lFirst = Number.isFinite(later?.firstAt) ? later.firstAt : lLast
  if (eFirst !== lFirst) return eFirst < lFirst
  const ePr = batchPrNumbers(earlier)[0] || 0
  const lPr = batchPrNumbers(later)[0] || 0
  if (ePr !== lPr) return ePr < lPr
  return String(earlier?.id || '') < String(later?.id || '')
}

export function tidyDailyAgent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { enabled: false, backend: '', model: '', lastDailyDay: '', milestones: {}, runs: [] }
  }
  const enabled = raw.enabled === true
  const backend = typeof raw.backend === 'string' && BACKEND_RE.test(raw.backend) ? raw.backend : ''
  const rawModel = typeof raw.model === 'string' ? raw.model.trim() : ''
  const model = rawModel && MODEL_RE.test(rawModel) ? rawModel : ''
  const lastDailyDay = isDay(raw.lastDailyDay) ? raw.lastDailyDay : ''

  const milestones = {}
  if (raw.milestones && typeof raw.milestones === 'object' && !Array.isArray(raw.milestones)) {
    for (const [pid, level] of Object.entries(raw.milestones)) {
      if (typeof pid === 'string' && pid && DAILY_MILESTONES.includes(level)) {
        milestones[pid] = level
      }
    }
  }

  const runs = []
  const seenRunIds = new Set()
  if (Array.isArray(raw.runs)) {
    for (const item of raw.runs) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const trigger = item.trigger === 'milestone' ? 'milestone' : item.trigger === 'daily' ? 'daily' : ''
      const day = isDay(item.day) ? item.day : ''
      const status = item.status === 'ok' ? 'ok' : item.status === 'error' ? 'error' : ''
      const agent = typeof item.agent === 'string' && BACKEND_RE.test(item.agent) ? item.agent : 'practice'
      const at = Number.isFinite(item.at) && item.at > 0 ? item.at : 0
      if (!trigger || !day || !status || !at) continue
      const id =
        typeof item.id === 'string' && item.id
          ? cleanOneLine(item.id, 100)
          : `${trigger}:${day}:${at}`
      if (!id || seenRunIds.has(id)) continue
      seenRunIds.add(id)
      const entry = {
        id,
        trigger,
        day,
        at,
        agent,
        agentName: cleanOneLine(item.agentName, 80) || agent,
        status,
        sorted: Number.isInteger(item.sorted) && item.sorted >= 0 ? item.sorted : 0,
        linked: Number.isInteger(item.linked) && item.linked >= 0 ? item.linked : 0,
      }
      const runModel = typeof item.model === 'string' ? item.model.trim() : ''
      if (runModel && MODEL_RE.test(runModel)) entry.model = runModel
      if (trigger === 'milestone') {
        const project = typeof item.project === 'string' ? item.project.trim() : ''
        if (!project || !DAILY_MILESTONES.includes(item.milestone)) continue
        entry.project = project
        entry.milestone = item.milestone
      }
      if (status === 'error') {
        const err = cleanOneLine(item.error, 200)
        if (err) entry.error = err
      }
      runs.push(entry)
      if (runs.length >= MAX_RUN_HISTORY) break
    }
  }
  runs.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
  return { enabled, backend, model, lastDailyDay, milestones, runs }
}

export const dailyAgentEnabled = (game) => game?.dailyAgent?.enabled === true

export function chosenDailyBackend(game, backends = []) {
  const saved = game?.dailyAgent?.backend || ''
  if (saved && backends.some((b) => b.id === saved)) return saved
  const ready = backends.find((b) => b.id !== 'practice' && b.state === 'ready')
  return ready?.id || 'practice'
}

export function batchNeedsSorting(batch) {
  if (!batch || !VALID_BATCH_KINDS.has(batch.kind)) return true
  if (Array.isArray(batch.sortedPrs)) {
    const current = batchPrNumbers(batch)
    const prev = [...new Set(batch.sortedPrs.filter((n) => Number.isSafeInteger(n) && n >= 1))].sort(
      (a, b) => a - b,
    )
    if (current.length !== prev.length || current.some((n, idx) => n !== prev[idx])) return true
  }
  return false
}

export function completedMilestone(game, projectId) {
  const cfg = tidyDailyAgent(game?.dailyAgent)
  const fromMap = cfg.milestones[projectId] || 0
  const fromRuns = cfg.runs
    .filter((r) => r.trigger === 'milestone' && r.project === projectId && r.status === 'ok')
    .reduce((max, r) => Math.max(max, r.milestone || 0), 0)
  return Math.max(fromMap, fromRuns)
}

export function pendingCityMilestone(game, projectId, deedsCount) {
  if (!projectId || !Number.isFinite(deedsCount) || deedsCount < 12) return 0
  const reached = [...DAILY_MILESTONES].reverse().find((m) => deedsCount >= m) || 0
  if (!reached) return 0
  return reached > completedMilestone(game, projectId) ? reached : 0
}

export function dailyRanToday(game, day) {
  if (!isDay(day)) return false
  const cfg = tidyDailyAgent(game?.dailyAgent)
  return (
    cfg.lastDailyDay === day ||
    cfg.runs.some((r) => r.trigger === 'daily' && r.day === day && r.status === 'ok')
  )
}

export function dailyAttemptedToday(game, day) {
  if (!isDay(day)) return false
  const cfg = tidyDailyAgent(game?.dailyAgent)
  return cfg.lastDailyDay === day || cfg.runs.some((r) => r.trigger === 'daily' && r.day === day)
}

// Decide the next eligible Daily agent job under the strict cadence:
// at most once per day, plus once when a city reaches 12, 24 or 36 completions.
export function nextDailyJob(game, { day, projects = [], deeds = () => 0, automatic = true } = {}) {
  if (!dailyAgentEnabled(game) || !isDay(day)) return null
  const cfg = tidyDailyAgent(game.dailyAgent)
  const batches = Array.isArray(game.batches) ? game.batches : []

  const unsorted = batches.filter(batchNeedsSorting)
  const dailyBlocked = automatic ? dailyAttemptedToday(game, day) : dailyRanToday(game, day)
  if (!dailyBlocked && unsorted.length > 0) {
    return { trigger: 'daily', day, count: unsorted.length }
  }

  const projectIds = [...new Set(
    (Array.isArray(projects) ? projects : [...projects.values()])
      .filter((p) => p && typeof p.id === 'string' && !p.estate && !p.id.startsWith('athenaeum:'))
      .map((p) => p.id),
  )].sort()

  for (const pid of projectIds) {
    const milestone = pendingCityMilestone(game, pid, deeds(pid))
    if (!milestone) continue
    const cityBatches = batches.filter((b) => b.project === pid)
    if (!cityBatches.length) continue
    if (
      automatic &&
      cfg.runs.some(
        (r) =>
          r.trigger === 'milestone' &&
          r.project === pid &&
          r.milestone === milestone &&
          r.day === day,
      )
    ) {
      continue
    }
    return { trigger: 'milestone', day, project: pid, milestone, count: cityBatches.length }
  }

  return null
}

// Apply a validated response from POST /api/daily-agent to game state.
// Preserves player disputes on existing repair links and never touches gold.
export function applyDailyRun(game, response, now = Date.now()) {
  if (!response || typeof response !== 'object') return null
  const trigger = response.trigger === 'milestone' ? 'milestone' : response.trigger === 'daily' ? 'daily' : ''
  const day = isDay(response.day) ? response.day : ''
  const list = Array.isArray(response.classifications) ? response.classifications : null
  if (!trigger || !day || !list) return null

  const cfg = tidyDailyAgent(game.dailyAgent)
  const backendId =
    typeof response.backend?.id === 'string' && BACKEND_RE.test(response.backend.id)
      ? response.backend.id
      : cfg.backend || 'practice'
  const backendName = cleanOneLine(response.backend?.name, 80) || backendId
  const rawModel = typeof response.backend?.model === 'string' ? response.backend.model.trim() : ''
  const model = rawModel && MODEL_RE.test(rawModel) ? rawModel : ''

  const byId = new Map((game.batches || []).map((b) => [b.id, b]))
  let sorted = 0
  let linked = 0

  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const batch = byId.get(item.batchId)
    if (!batch || typeof item.kind !== 'string' || !VALID_BATCH_KINDS.has(item.kind)) continue

    const livePrs = batchPrNumbers(batch)
    const liveSet = new Set(livePrs)
    const hasSnapshot = Array.isArray(item.prs)
    const classifiedPrs = hasSnapshot
      ? [...new Set(item.prs.filter((n) => Number.isSafeInteger(n) && n >= 1))].sort((a, b) => a - b)
      : livePrs
    if (!classifiedPrs.length || !classifiedPrs.every((n) => liveSet.has(n))) continue

    // Never downgrade if the batch already has a classification covering a strictly larger PR set
    // that already includes every PR in this response.
    const prevSorted = Array.isArray(batch.sortedPrs)
      ? [...new Set(batch.sortedPrs.filter((n) => Number.isSafeInteger(n) && n >= 1 && liveSet.has(n)))].sort(
          (a, b) => a - b,
        )
      : []
    const prevSet = new Set(prevSorted)
    if (
      prevSorted.length > classifiedPrs.length &&
      classifiedPrs.every((n) => prevSet.has(n))
    ) {
      continue
    }

    // Union previously examined live PRs with newly examined PRs so cumulative
    // examination coverage grows monotonically across budget-trimmed passes
    // while still keeping unexamined PRs eligible until covered.
    const coveredPrs = [...new Set([...prevSorted, ...classifiedPrs])].sort((a, b) => a - b)
    const partialContinuation = prevSorted.length > 0 && classifiedPrs.length < livePrs.length

    // Respect a player's recorded dispute: never overwrite a disputed repair batch.
    if (batch.repairOf?.disputed === true) {
      batch.sortedPrs = coveredPrs
      sorted++
      continue
    }

    // On a partial continuation pass, never let an uncertain slice erase a
    // specific kind or valid repair link found on earlier PRs in the same batch.
    if (
      partialContinuation &&
      item.kind === 'not_sure' &&
      VALID_BATCH_KINDS.has(batch.kind) &&
      batch.kind !== 'not_sure'
    ) {
      batch.sortedAt = now
      batch.sortedBy = backendId
      batch.sortedPrs = coveredPrs
      sorted++
      continue
    }

    const priorRepair = batch.repairOf
    batch.kind = item.kind
    batch.sortedAt = now
    batch.sortedBy = backendId
    batch.sortedPrs = coveredPrs

    const rawRepair = item.repairOf
    if (item.kind === 'repair' && rawRepair && typeof rawRepair === 'object') {
      const target = byId.get(rawRepair.batchId)
      const reason = cleanOneLine(rawRepair.reason, 240)
      if (
        target &&
        target.id !== batch.id &&
        target.project === batch.project &&
        batchOrderBefore(target, batch) &&
        reason
      ) {
        const keepDispute =
          priorRepair?.batchId === target.id && priorRepair.disputed === true
        batch.repairOf = {
          batchId: target.id,
          reason,
          at: now,
          by: backendId,
          disputed: keepDispute,
          ...(keepDispute && Number.isFinite(priorRepair.disputedAt)
            ? { disputedAt: priorRepair.disputedAt }
            : {}),
          ...(keepDispute && priorRepair.disputeNote
            ? { disputeNote: priorRepair.disputeNote }
            : {}),
        }
        linked++
      } else if (!(partialContinuation && priorRepair)) {
        delete batch.repairOf
      }
    } else if (!(partialContinuation && item.kind === 'repair' && priorRepair)) {
      delete batch.repairOf
    }
    sorted++
  }

  const run = {
    id:
      trigger === 'milestone'
        ? `milestone:${response.project}:${response.milestone}@${now}`
        : `daily:${day}@${now}`,
    trigger,
    day,
    at: now,
    agent: backendId,
    agentName: backendName,
    ...(model ? { model } : {}),
    status: 'ok',
    sorted,
    linked,
    ...(trigger === 'milestone' && typeof response.project === 'string' && DAILY_MILESTONES.includes(response.milestone)
      ? { project: response.project, milestone: response.milestone }
      : {}),
  }

  if (trigger === 'daily') {
    cfg.lastDailyDay = day
  } else if (
    trigger === 'milestone' &&
    typeof response.project === 'string' &&
    DAILY_MILESTONES.includes(response.milestone)
  ) {
    cfg.milestones[response.project] = Math.max(
      cfg.milestones[response.project] || 0,
      response.milestone,
    )
  }

  cfg.runs = [run, ...cfg.runs].slice(0, MAX_RUN_HISTORY)
  game.dailyAgent = tidyDailyAgent(cfg)
  return { run, sorted, linked }
}

export function recordDailyRunError(
  game,
  { trigger = 'daily', day = '', agent = 'practice', agentName = '', model = '', project = '', milestone = 0, error = '' },
  now = Date.now(),
) {
  if (!isDay(day)) return null
  const cfg = tidyDailyAgent(game.dailyAgent)
  const cleanAgent = BACKEND_RE.test(agent) ? agent : 'practice'
  const cleanModel = typeof model === 'string' && MODEL_RE.test(model.trim()) ? model.trim() : ''
  const run = {
    id: `${trigger === 'milestone' ? `milestone:${project}:${milestone}` : `daily:${day}`}:err@${now}`,
    trigger: trigger === 'milestone' ? 'milestone' : 'daily',
    day,
    at: now,
    agent: cleanAgent,
    agentName: cleanOneLine(agentName, 80) || cleanAgent,
    ...(cleanModel ? { model: cleanModel } : {}),
    status: 'error',
    sorted: 0,
    linked: 0,
    ...(trigger === 'milestone' && project && DAILY_MILESTONES.includes(milestone)
      ? { project, milestone }
      : {}),
    error: cleanOneLine(error, 200) || 'The daily agent could not finish this run.',
  }
  cfg.runs = [run, ...cfg.runs].slice(0, MAX_RUN_HISTORY)
  game.dailyAgent = tidyDailyAgent(cfg)
  return run
}

// ------------------------------------------------ repair links & disputes

export function disputeRepairLink(game, repairBatchId, { note = '', now = Date.now() } = {}) {
  const batch = findBatch(game, repairBatchId)
  if (!batch?.repairOf) return null
  batch.repairOf.disputed = true
  batch.repairOf.disputedAt = now
  const cleanNote = cleanOneLine(note, 240)
  if (cleanNote) batch.repairOf.disputeNote = cleanNote
  else delete batch.repairOf.disputeNote
  return batch
}

export function restoreRepairLink(game, repairBatchId) {
  const batch = findBatch(game, repairBatchId)
  if (!batch?.repairOf) return null
  batch.repairOf.disputed = false
  delete batch.repairOf.disputedAt
  delete batch.repairOf.disputeNote
  return batch
}

export function repairsOfBatch(game, targetBatchId) {
  if (!targetBatchId) return []
  return (Array.isArray(game?.batches) ? game.batches : []).filter(
    (b) => b?.repairOf?.batchId === targetBatchId,
  )
}

// Only undisputed repairs count against an earlier batch's verdict.
export function activeRepairsOfBatch(game, targetBatchId) {
  return repairsOfBatch(game, targetBatchId).filter((b) => b.repairOf?.disputed !== true)
}

// The evidence for a city's calling: its named kinds of work, leaving out "not_sure".
export function cityKindCounts(game, projectId) {
  const counts = {}
  for (const b of game?.batches || []) {
    if (b?.project !== projectId) continue
    if (!VALID_BATCH_KINDS.has(b.kind) || b.kind === 'not_sure') continue
    counts[b.kind] = (counts[b.kind] || 0) + 1
  }
  return counts
}

export async function dailyAgentRequest(body, signal) {
  const response = await callHost('/api/daily-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
    body: JSON.stringify(body),
    signal,
  })
  if (response.status === 404) throw new Error('Restart Meridian to use the daily agent.')
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not run the daily agent.')
  return result
}

function jobAlreadyRecorded(game, job) {
  if (!game || !job) return false
  if (job.trigger === 'daily') return dailyRanToday(game, job.day)
  if (job.trigger === 'milestone') {
    return completedMilestone(game, job.project) >= (job.milestone || 0)
  }
  return false
}

// Flush current in-memory batches/settings to save.json before asking the server
// to run /api/daily-agent (which reads batches from disk), then apply or record
// error onto the current live game object (reconciling if adopt() replaced game).
export async function runDailyJob({
  game,
  getGame = () => game,
  job,
  backendId = 'practice',
  backendName = '',
  model = '',
  automatic = false,
  persist,
  request = dailyAgentRequest,
  // Runs on the game that is about to be saved, so its changes land in the same save.
  afterApply = () => {},
  now = () => Date.now(),
}) {
  const initial = getGame()
  if (!job || !initial || !dailyAgentEnabled(initial)) return { ok: false, skipped: true }
  const cfg = tidyDailyAgent(initial.dailyAgent)
  const chosenId = cfg.backend || backendId || 'practice'
  if (cfg.backend !== chosenId) {
    initial.dailyAgent = { ...cfg, backend: chosenId }
  }
  const flushed = await persist(automatic, initial)
  if (!flushed || getGame() !== initial) {
    return {
      ok: false,
      saveFailed: true,
      error: 'Save changes before running the daily agent.',
    }
  }
  try {
    const res = await request({
      action: 'run',
      trigger: job.trigger,
      day: job.day,
      automatic,
      ...(job.trigger === 'milestone' ? { project: job.project, milestone: job.milestone } : {}),
    })
    for (let attempt = 0; attempt < 2; attempt++) {
      const target = getGame()
      if (!target || !dailyAgentEnabled(target)) {
        return { ok: false, skipped: true }
      }
      if (jobAlreadyRecorded(target, job)) {
        return { ok: false, superseded: true }
      }
      const applied = applyDailyRun(target, res, now())
      if (!applied) throw new Error('The daily agent reply could not be applied.')
      afterApply(target)
      const savedOk = await persist(automatic, target)
      if (savedOk && getGame() === target) {
        return { ok: true, applied }
      }
      const next = getGame()
      if (!next || next === target) {
        return {
          ok: false,
          saveFailed: true,
          error: 'Could not save the daily agent results.',
        }
      }
      // Another window's save was adopted during persist; reconcile once onto
      // the newly adopted live game so classifications and run history survive.
    }
    return {
      ok: false,
      saveFailed: true,
      error: 'Could not save the daily agent results.',
    }
  } catch (err) {
    const message = err?.message || 'Could not run the daily agent.'
    const errPayload = {
      trigger: job.trigger,
      day: job.day,
      agent: chosenId,
      agentName:
        backendName ||
        (chosenId === 'practice' ? 'Practice daily agent (offline)' : chosenId),
      model: model || cfg.model,
      project: job.project || '',
      milestone: job.milestone || 0,
      error: message,
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const target = getGame()
      if (!target || !dailyAgentEnabled(target) || jobAlreadyRecorded(target, job)) break
      recordDailyRunError(target, errPayload, now())
      const savedOk = await persist(automatic, target)
      if (savedOk && getGame() === target) break
      const next = getGame()
      if (!next || next === target) break
    }
    return { ok: false, error: message }
  }
}

// ------------------------------------------------------------------- views

function shortBatchLabel(batch) {
  const prs = batch?.prs || []
  if (!prs.length) return 'Merged batch'
  if (prs.length === 1) {
    const title = cleanOneLine(prs[0].title, 90)
    return title ? `PR #${prs[0].number} · ${title}` : `PR #${prs[0].number}`
  }
  return `${count(prs.length, 'PR')} (${prs.slice(0, 3).map((p) => '#' + p.number).join(', ')})`
}

const kindMood = (kind) =>
  kind === 'repair'
    ? 'warn'
    : kind === 'release' || kind === 'test_or_security'
      ? 'good'
      : ''

export function kindBadge(kind) {
  const label = kindLabel(kind)
  if (!label) return ''
  return `<span class="advTag dailyKind ${kindMood(kind)}">${esc(label)}</span>`
}

function disputeBlock(repairBatch, { disputing = false, compact = false } = {}) {
  const link = repairBatch?.repairOf
  if (!link) return ''
  if (link.disputed) {
    return `<div class="dailyDisputeState">
      <span class="advTag good">Disputed by you</span>
      ${link.disputeNote ? `<span class="dailyDisputeNote">Your note: ${safeText(link.disputeNote)}</span>` : ''}
      <button type="button" class="text" data-daily-restore="${esc(repairBatch.id)}">Undo dispute</button>
    </div>`
  }
  if (disputing) {
    return `<form class="dailyDisputeForm" data-daily-dispute-form="${esc(repairBatch.id)}">
      <label>Why wasn’t this a repair of that batch? (optional)
        <input type="text" name="note" maxlength="240" placeholder="Optional note — e.g. unrelated legacy issue" />
      </label>
      <div class="row">
        <button type="submit" class="gold small">Confirm dispute</button>
        <button type="button" class="secondary small" data-daily-dispute-cancel>Cancel</button>
      </div>
    </form>`
  }
  return `<div class="dailyDisputeActs">
    <button type="button" class="${compact ? 'text' : 'secondary small'}" data-daily-dispute="${esc(repairBatch.id)}">Dispute link</button>
  </div>`
}

// Shown on a merged batch's Review desk: displays its kind, any earlier batch
// it was linked as repairing, and any later batch linked as repairing it.
export function batchClassificationView(
  batch,
  game,
  { disputingId = '' } = {},
) {
  if (!batch) return ''
  const incoming = repairsOfBatch(game, batch.id)
  const hasKind = VALID_BATCH_KINDS.has(batch.kind)
  const outgoing = batch.repairOf || null
  if (!hasKind && !outgoing && !incoming.length) return ''

  const targetBatch = outgoing ? findBatch(game, outgoing.batchId) : null
  const outgoingHtml = outgoing
    ? `<div class="dailyLinkBox ${outgoing.disputed ? 'disputed' : ''}">
        <div class="dailyLinkHead">
          <strong>${outgoing.disputed ? 'Repair link disputed' : 'Linked as a repair'}</strong>
          <span>${outgoing.disputed ? '· ' : 'of '}${targetBatch ? safeText(shortBatchLabel(targetBatch)) : 'an earlier batch'}</span>
          ${targetBatch ? button('desk', 'Open earlier batch', 'text', batchDeskId(targetBatch.id)) : ''}
        </div>
        <p class="dailyReason">${safeText(outgoing.reason)}</p>
        ${disputeBlock(batch, { disputing: disputingId === batch.id })}
      </div>`
    : ''

  const incomingHtml = incoming.length
    ? `<div class="dailyIncoming">
        ${incoming
          .map(
            (rep) => `<div class="dailyLinkBox ${rep.repairOf.disputed ? 'disputed' : ''}">
              <div class="dailyLinkHead">
                <strong>${rep.repairOf.disputed ? 'Later repair disputed' : 'Later repair linked'}</strong>
                <span>${safeText(shortBatchLabel(rep))}</span>
                ${button('desk', 'Open repair batch', 'text', batchDeskId(rep.id))}
              </div>
              <p class="dailyReason">${safeText(rep.repairOf.reason)}</p>
              ${disputeBlock(rep, { disputing: disputingId === rep.id })}
            </div>`,
          )
          .join('')}
      </div>`
    : ''

  return `<section class="dailyBatchCard" aria-label="Daily agent classification">
    <div class="dailyBatchHead">
      <span class="dailyBatchTitle">${i('scroll', 15)} Daily agent</span>
      ${hasKind ? kindBadge(batch.kind) : '<span class="subtle">Unsorted</span>'}
      ${batch.sortedBy ? `<small class="subtle">${batch.sortedBy === 'practice' ? 'Practice daily agent (offline)' : esc(batch.sortedBy)}</small>` : ''}
    </div>
    ${outgoingHtml}
    ${incomingHtml}
  </section>`
}

function formatRunTrigger(run, projectName) {
  if (run.trigger === 'milestone' && run.project) {
    return `City milestone · ${projectName(run.project)} (${run.milestone})`
  }
  return 'Daily sort'
}

export function dailyAgentSettingsView(
  game,
  backends = [],
  {
    day = '',
    projects = [],
    deeds = () => 0,
    busy = false,
    error = '',
    disputingId = '',
    projectName = (id) => id,
  } = {},
) {
  const cfg = tidyDailyAgent(game?.dailyAgent)
  const selected = chosenDailyBackend(game, backends)
  const current = backends.find((b) => b.id === selected) || {
    id: 'practice',
    name: 'Practice daily agent (offline)',
    state: 'ready',
    offline: true,
    custom: false,
    supportsModel: false,
    readOnlyEnforced: true,
  }
  const options = backends.length
    ? backends
        .map((b) => {
          const suffix =
            b.state === 'missing'
              ? ' · Not installed'
              : b.state === 'signed_out'
                ? ' · Sign in required'
                : b.offline
                  ? ' · Zero tokens'
                  : ''
          return `<option value="${esc(b.id)}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)}${suffix}</option>`
        })
        .join('')
    : '<option value="practice" selected>Practice daily agent (offline) · Zero tokens</option>'

  const manualJob = cfg.enabled
    ? nextDailyJob(game, { day, projects, deeds, automatic: false })
    : null
  const ranToday = day ? dailyRanToday(game, day) : false
  const unsortedCount = (game?.batches || []).filter(batchNeedsSorting).length
  const missingCli = current.state === 'missing'
  const signedOutCli = current.state === 'signed_out'
  const unavailableCli = missingCli || signedOutCli
  const setupCmd = signedOutCli
    ? current.setup?.loginCommand || ''
    : missingCli
      ? current.setup?.installCommand || ''
      : ''

  let statusLine = ''
  if (cfg.enabled) {
    if (busy) {
      statusLine = 'Sorting merged batches in read-only mode…'
    } else if (signedOutCli) {
      statusLine = `${current.name} is not signed in.${setupCmd ? ` Run ${setupCmd} in a terminal, then check destinations.` : ' Sign in or pick another agent above.'}`
    } else if (missingCli) {
      statusLine = `${current.name} is not installed.${setupCmd ? ` Run ${setupCmd} in a terminal, or pick another agent above.` : ' Pick another agent above.'}`
    } else if (manualJob?.trigger === 'daily') {
      statusLine = `Ready to sort ${count(manualJob.count, 'unsorted batch', 'unsorted batches')} today.`
    } else if (manualJob?.trigger === 'milestone') {
      statusLine = `Ready for ${projectName(manualJob.project)}’s ${manualJob.milestone}-completion milestone.`
    } else if (ranToday) {
      statusLine = 'Already ran today. Next automatic run is tomorrow (or when a city reaches 12, 24 or 36 completions).'
    } else if (unsortedCount === 0) {
      statusLine = 'All merged batches are sorted. Runs automatically once new batches land.'
    }
  }

  const runBtnLabel = busy
    ? 'Running daily agent…'
    : manualJob?.trigger === 'milestone'
      ? `Run milestone sort (${projectName(manualJob.project)} · ${manualJob.milestone})`
      : 'Run daily sort now'

  const recentRuns = cfg.runs.slice(0, 8)
  const runsHtml = recentRuns.length
    ? `<div class="dailySection">
        <h4>Recent runs</h4>
        <ul class="dailyRuns">${recentRuns
          .map((r) => {
            const summary =
              r.status === 'ok'
                ? `Sorted ${count(r.sorted, 'batch', 'batches')}${r.linked ? ` · ${count(r.linked, 'repair link')}` : ''}`
                : r.error || 'Run failed'
            const when = new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
            return `<li class="${r.status}">
              <div>
                <strong>${safeText(formatRunTrigger(r, projectName))}</strong>
                <small>${esc(r.day)} · ${esc(when)} · ${safeText(r.agentName)}${r.model ? ` (${esc(r.model)})` : ''}</small>
                <span class="dailyRunNote">${safeText(summary)}</span>
              </div>
              <span class="advTag ${r.status === 'ok' ? 'good' : 'bad'}">${r.status === 'ok' ? 'OK' : 'Failed'}</span>
            </li>`
          })
          .join('')}</ul>
      </div>`
    : ''

  const sortedBatches = (game?.batches || []).filter((b) => VALID_BATCH_KINDS.has(b.kind)).slice(0, 10)
  const sortedHtml = sortedBatches.length
    ? `<details class="extras dailySection" data-fold="daily-sorted"${sortedBatches.some((b) => b.id === disputingId) ? ' open' : ''}>
        <summary>Sorted batches &amp; repair links · ${sortedBatches.length}</summary>
        <ul class="dailySorted">${sortedBatches
          .map((b) => {
            const target = b.repairOf ? findBatch(game, b.repairOf.batchId) : null
            const repairHtml = b.repairOf
              ? `<div class="dailyLinkInline ${b.repairOf.disputed ? 'disputed' : ''}">
                  <p class="dailyReason"><strong>${b.repairOf.disputed ? 'Disputed link' : 'Repair of'} ${target ? safeText(shortBatchLabel(target)) : 'earlier batch'}:</strong> ${safeText(b.repairOf.reason)}</p>
                  ${disputeBlock(b, { disputing: disputingId === b.id, compact: true })}
                </div>`
              : ''
            return `<li>
              <div class="dailySortedTop">
                <div>
                  <strong>${safeText(shortBatchLabel(b))}</strong>
                  <small>${safeText(projectName(b.project))} · ${esc(b.day)}</small>
                </div>
                <div class="dailySortedRight">
                  ${kindBadge(b.kind)}
                  ${button('desk', 'Open batch', 'text', batchDeskId(b.id))}
                </div>
              </div>
              ${repairHtml}
            </li>`
          })
          .join('')}</ul>
      </details>`
    : ''

  const costLine = current.offline
    ? 'Practice daily agent runs locally offline with zero tokens and no network calls. Switching to Claude Code, Codex, GitHub Copilot, or a custom CLI may use provider tokens and cost money.'
    : `${current.name} may use provider tokens and cost money. Switch to Practice daily agent (offline) for zero-cost local sorting.`

  return `<div class="dailySetup">
    <h3>Daily agent</h3>
    <p>Names each merged batch’s kind of work (release, feature, repair, test or security, writing, research and data, or not sure) and links a repair batch to the earlier batch it fixed with a one-line reason you can dispute. At 12, 24 and 36 completions, those kinds also suggest the city’s calling, which you can change in the city’s panel.</p>
    ${cfg.enabled ? '<details class="extras" data-fold="daily-terms"><summary>What it reads, when it runs and what it costs</summary>' : ''}
    <dl class="dailyDisclosures">
      <div><dt>What it reads</dt><dd>Merged pull request titles, linked issue or task titles, and bounded changed file paths and diffs for batches being sorted, plus earlier batch titles in the same project. Private task memos, Obsidian notes, and local checkout paths stay out. Diffs, prompts, and transcripts are never saved to <code>save.json</code> or <code>activity.json</code>. A suggested calling saves up to three pull request titles as its examples.</dd></div>
      <div><dt>Which agent runs it</dt><dd><strong>${safeText(current.name)}</strong>${cfg.model && current.supportsModel ? ` · <code>${esc(cfg.model)}</code>` : ''} — strict read-only mode in an empty temporary folder with tools disabled. It cannot edit files, run project code, or write to GitHub or Azure DevOps.</dd></div>
      <div><dt>Cadence &amp; cost</dt><dd>Runs at most once a day, plus once when a city reaches 12, 24 or 36 completions. ${esc(costLine)}</dd></div>
      <div><dt>How to stop it</dt><dd>Off by default. Turn it off below at any time to stop all future runs immediately. Meridian stays fully playable with the daily agent off, offline, or failing.</dd></div>
    </dl>${cfg.enabled ? '</details>' : ''}
    <div class="advisorFields">
      <label>Daily agent runner
        <select data-daily-backend>${options}</select>
      </label>
      ${
        current.supportsModel
          ? `<label>Model override (optional)
              <input type="text" data-daily-model value="${esc(cfg.model)}" maxlength="128" placeholder="Leave blank for default, or a fast model ID" />
            </label>`
          : ''
      }
    </div>
    ${current.custom ? '<p class="subtle">Custom commands run in an empty temp folder; inspect their permissions before turning this on.</p>' : ''}
    <div class="row dailyActions">
      ${button('daily-agent-toggle', i('scroll', 16) + (cfg.enabled ? 'Daily agent: On' : 'Daily agent: Off'), cfg.enabled ? 'gold' : 'secondary')}
      ${
        cfg.enabled
          ? `<button type="button" class="secondary" data-act="daily-agent-run" ${busy || unavailableCli || !manualJob ? 'disabled' : ''}>${i('repeat', 15)}${esc(runBtnLabel)}</button>`
          : ''
      }
    </div>
    ${statusLine ? `<p class="subtle" role="status">${esc(statusLine)}</p>` : ''}
    ${error ? `<p class="caution" role="alert">${safeText(error)}</p>` : ''}
    ${runsHtml}
    ${sortedHtml}
  </div>`
}
