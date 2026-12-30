// Pull requests in one project that merged within ten minutes of the last form
// one batch for the review desk. Batches left unjudged settle overnight as
// light accepts without changing what merges pay.

import { dayOf, isDay, midnightDay } from './calendar.mjs'

export const BATCH_GAP = 10 * 60 * 1000
export const BATCH_PREFIX = 'batch:'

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

export function judgeBatch(game, id, verdict, now = Date.now()) {
  if (!['accept', 'problem'].includes(verdict)) return null
  const batch = findBatch(game, id)
  if (!batch || batch.status !== 'open') return null
  batch.status = 'judged'
  batch.verdict = verdict
  batch.judgedAt = now
  return batch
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
