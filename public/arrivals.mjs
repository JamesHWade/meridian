import { eventHost, projectHost, syncBatches } from './batches.mjs'
import * as G from './game.mjs'
import { rules } from './rules.mjs'

const lower = (s) => (typeof s === 'string' ? s.toLowerCase() : '')
const AZURE_REPO = /^dev\.azure\.com(\/[^/\s]+){3}$/
const valid = (e) =>
  e &&
  // Work from any other host waits in the journal until there are rules for
  // paying it. It must never be paid as GitHub work with the same name.
  (eventHost(e) === 'github'
    ? ['pr', 'issue'].includes(e.kind) && /^[\w.-]+\/[\w.-]+$/.test(e.repo)
    : eventHost(e) === 'azure' && ['pr', 'workitem'].includes(e.kind) && AZURE_REPO.test(e.repo)) &&
  typeof e.personal === 'boolean' &&
  typeof e.title === 'string' &&
  typeof e.url === 'string' &&
  e.number > 0 &&
  Number.isSafeInteger(e.number) &&
  typeof e.at === 'string' &&
  Number.isFinite(Date.parse(e.at))

// Where a project is read from, in the words its host's events use.
const homeOf = (p) => lower(projectHost(p) === 'github' ? p?.repo : p?.host?.key)

// One receipt per piece of work. Azure DevOps numbers pull requests across a
// whole organization, so renaming a repository can't pay for one again.
const azureOrg = (repo) => lower(repo).split('/')[1] || ''
const refOf = (host, repo, number) =>
  (host === 'azure' ? lower(repo).split('/').slice(0, 2).join('/') : lower(repo)) + '#' + number
const receiptOf = (host, repo, number, kind = 'pr') =>
  host === 'azure' && kind === 'workitem'
    ? 'ado:' + azureOrg(repo) + '#' + number
    : (host === 'github' ? 'gh:' : host + ':') + refOf(host, repo, number)

// Process events oldest-first, ensuring any Azure work item that links a
// personal PR in the same batch runs after that PR so the PR pays once and
// the work item links to it without paying a second time.
function orderEvents(events) {
  const azurePrTime = new Map()
  for (const e of events) {
    if (eventHost(e) === 'azure' && e.kind === 'pr' && e.personal) {
      azurePrTime.set(receiptOf('azure', e.repo, e.number, 'pr'), Date.parse(e.at))
    }
  }
  const effectiveTime = (e) => {
    let time = Date.parse(e.at)
    if (eventHost(e) === 'azure' && e.kind === 'workitem' && Array.isArray(e.linkedPrs)) {
      for (const n of e.linkedPrs) {
        if (!Number.isSafeInteger(n) || n < 1) continue
        const prAt = azurePrTime.get(receiptOf('azure', e.repo, n, 'pr'))
        if (prAt !== undefined && prAt > time) time = prAt
      }
    }
    return time
  }
  return events.sort(
    (a, b) =>
      effectiveTime(a) - effectiveTime(b) ||
      Number(a.kind === 'workitem') - Number(b.kind === 'workitem') ||
      Date.parse(a.at) - Date.parse(b.at),
  )
}

const cleanPrNumbers = (list) => [
  ...new Set((Array.isArray(list) ? list : []).filter((n) => Number.isSafeInteger(n) && n > 0)),
]

// Every merged pull request that a receipt has paid for. On Azure DevOps a work
// item can pay before its pull request arrives, so one receipt can cover several.
// Receipts from before `pulls` don't say when those merged or what they're called.
export const pullsOn = (receipt) => [
  ...(receipt.origin === 'pr' ? [{ id: receipt.task, number: Number(receipt.task?.match(/#(\d+)$/)?.[1]) || 0, title: receipt.title.replace(/^(Merged|Completed) /, ''), merged: receipt.time }] : []),
  ...cleanPrNumbers(receipt.mergedPrs).map((number) => {
    const { title, time } = receipt.pulls?.[number] || {}
    return { id: receiptOf('azure', receipt.repo, number), number, title: '#' + number + (title ? ' · ' + title : ''), merged: time || 0 }
  }),
].map((pull) => ({ ...pull, time: pull.merged || receipt.time, receipt }))

// This pull request finished this task too. It has paid already, so the task
// adds only its planned bonus, and one pull request earns that once.
export function creditPull(game, receipt, t, finished = false) {
  receipt.links ||= []
  const slot = G.slotFor(game, receipt.time)
  if (!receipt.planned && G.planOf(game, slot).includes(t.id) && receipt.turn === slot.turn && !finished) {
    receipt.planned = true
    if (G.decreeCatchOn(game, slot, receipt.time) === 'harbor') {
      receipt.decree ||= 'harbor'
      receipt.decreeCost = (receipt.decreeCost || 0) + rules.planned
    } else {
      receipt.gold += rules.planned
      game.gold += rules.planned
    }
  }
  if (!receipt.links.includes(t.id)) receipt.links.push(t.id)
  // It may finish a plan whose day has already settled.
  if (slot.rec) slot.rec.owed = true
  G.strike(game, slot, receipt)
}

// The same for a pull request from `pullsOn`. One can merge on a later day than
// its receipt. That receipt's day may have settled, so it stays as it was, and the
// task finishes the plan of the day it merged.
export function joinPull(game, pull, t) {
  const { receipt, time } = pull
  if (G.slotFor(game, time).day === G.dayFor(game, receipt)) return creditPull(game, receipt, t)
  const slot = G.book(game, time)
  const planned = !receipt.planned && G.planOf(game, slot).includes(t.id)
  const harbor = planned && G.decreeCatchOn(game, slot, time) === 'harbor'
  const gold = planned && !harbor ? rules.planned : 0
  if (planned) receipt.planned = true
  game.gold += gold
  const entry = {
    kind: 'repeat', title: t.title, time, turn: slot.turn, day: slot.day, task: t.id, project: t.project, gold, joined: pull.id,
    ...(harbor ? { decree: 'harbor', decreeCost: rules.planned } : {}),
  }
  game.history.unshift(entry)
  G.strike(game, slot, entry)
}

// Only apply new evidence. Replaying a journal after a deliberate local reopen
// or checklist edit must leave that edit alone.
export function applyActivity(game, inventory, events, tickets = []) {
  const { tasks, projects } = G.catalog(inventory, game)
  const tracked = new Map(
    [...tasks.values()]
      .filter((t) => t.source === 'github' || t.source === 'azure')
      .map((t) => [lower(t.id), t]),
  )
  const receipts = new Map()
  // Track Azure PRs already covered by a paid receipt across polls:
  // `paidForPr` covers both PR receipts and paid work-item receipts that linked
  // the PR; `mergedPr` covers only PRs proven merged so an unmerged PR never
  // suppresses payment for a separate closed work item.
  const paidForPr = new Map()
  const mergedPr = new Map()
  const noteLinkedPr = (entry, repo, prNum, merged = false) => {
    if (!repo || !Number.isSafeInteger(prNum) || prNum < 1) return
    const prId = receiptOf('azure', repo, prNum, 'pr')
    if (!paidForPr.has(prId)) paidForPr.set(prId, entry)
    if (merged && !mergedPr.has(prId)) mergedPr.set(prId, entry)
  }
  for (const entry of G.earned(game)) {
    const taskKey = lower(entry.task)
    if (taskKey) receipts.set(taskKey, entry)
    if (entry.origin === 'pr' && taskKey.startsWith('azure:')) {
      paidForPr.set(taskKey, entry)
      mergedPr.set(taskKey, entry)
    }
    for (const linkId of entry.links || []) {
      const k = lower(linkId)
      if (k && !receipts.has(k)) receipts.set(k, entry)
    }
    if (entry.repo && Array.isArray(entry.linkedPrs)) {
      for (const n of cleanPrNumbers(entry.linkedPrs)) noteLinkedPr(entry, entry.repo, n, false)
    }
    if (entry.repo && Array.isArray(entry.mergedPrs)) {
      for (const n of cleanPrNumbers(entry.mergedPrs)) noteLinkedPr(entry, entry.repo, n, true)
    }
  }
  const azureArea = (repo) => {
    const parts = lower(repo).split('/')
    return parts.length === 4 && parts[0] === 'dev.azure.com' ? parts.slice(0, 3).join('/') : ''
  }
  const savedAzureCities = game.azure?.cities || {}
  const incoming = orderEvents(events.filter(valid)).flatMap((e) => {
    const host = eventHost(e)
    const home = projects.get(e.project)
    if (projectHost(home) !== host || homeOf(home) !== lower(e.repo)) return []
    if (host === 'azure' && e.kind === 'workitem') {
      const wiId = receiptOf('azure', e.repo, e.number, 'workitem')
      const chosen = savedAzureCities[wiId]
      if (chosen && chosen !== e.project) {
        const target = projects.get(chosen)
        const area = azureArea(e.repo)
        if (
          target &&
          projectHost(target) === 'azure' &&
          area &&
          azureArea(homeOf(target)) === area
        ) {
          return [{ ...e, project: chosen, repo: target.host.key }]
        }
      }
    }
    return [e]
  })
  // Reconcile links on already-paid work items before processing PRs in this
  // batch so a PR arriving in a later poll never pays a second time.
  for (const e of incoming) {
    if (eventHost(e) !== 'azure' || e.kind !== 'workitem') continue
    const wiId = receiptOf('azure', e.repo, e.number, 'workitem')
    const prior = receipts.get(wiId)
    const prs = cleanPrNumbers(e.linkedPrs)
    if (!prior || !prs.length) continue
    prior.repo ||= e.repo
    prior.linkedPrs = [...new Set([...cleanPrNumbers(prior.linkedPrs), ...prs])].sort((a, b) => a - b)
    for (const n of prs) noteLinkedPr(prior, prior.repo, n, false)
  }
  const awarded = []
  for (const e of incoming) {
    // Linkage-only updates reconcile linkedPrs onto already-paid work items in
    // the pre-pass above and must never earn new rewards or mutate unpaid tasks.
    if (e.linkOnly) continue
    const host = eventHost(e)
    const id = receiptOf(host, e.repo, e.number, e.kind),
      key = e.kind + ':' + refOf(host, e.repo, e.number)
    const t = e.kind === 'issue' || e.kind === 'workitem' ? tracked.get(id) : null
    const campaignStop =
      host === 'azure' && e.kind === 'workitem' && !t
        ? (game.campaign?.stops || []).find((s) => lower(s.id) === id && s.project === e.project)
        : null
    if ((t && t.project !== e.project) || (!e.personal && !t && !campaignStop)) continue
    const seen = game.arrivals?.[key]
    const time = Date.parse(e.at)
    const wasDone = t ? game.changes[t.id]?.status === 'done' : false
    const linkedPrs = host === 'azure' && e.kind === 'workitem' ? cleanPrNumbers(e.linkedPrs) : []

    // If a merged Azure DevOps PR already paid for this work item, finish the
    // task and attach it to that PR's receipt without paying a second time.
    let linkedPr = 0
    let linkedReceipt = null
    if (linkedPrs.length) {
      for (const n of linkedPrs) {
        const hit = mergedPr.get(receiptOf('azure', e.repo, n, 'pr'))
        if (hit) {
          linkedPr = n
          linkedReceipt = hit
          break
        }
      }
    }

    if (t && seen !== t.id) {
      G.change(
        game,
        t,
        t.status === 'done'
          ? { activityEventKey: key, ...(linkedPr ? { mergedPR: linkedPr } : {}) }
          : {
              activityEventKey: key,
              status: 'done',
              finished: time,
              ...(linkedPr ? { mergedPR: linkedPr } : {}),
            },
      )
      if (game.timer?.id === t.id) game.timer = null
    } else if (t && linkedPr && !t.mergedPR) {
      G.change(game, t, { mergedPR: linkedPr })
    } else if (campaignStop && seen !== campaignStop.id) {
      G.change(
        game,
        {
          id: campaignStop.id,
          project: campaignStop.project,
          title: campaignStop.title,
          source: 'azure',
          ref: '#' + e.number,
          url: e.url,
        },
        {
          activityEventKey: key,
          status: 'done',
          finished: time,
          ...(linkedPr ? { mergedPR: linkedPr } : {}),
        },
      )
    }
    // A later PR whose linked Azure work item already paid attaches to that
    // receipt instead of paying a second time.
    const priorWork = host === 'azure' && e.kind === 'pr' && !receipts.has(id) ? paidForPr.get(id) : null
    if (priorWork) {
      priorWork.repo ||= e.repo
      priorWork.mergedPrs = [...new Set([...cleanPrNumbers(priorWork.mergedPrs), e.number])].sort((a, b) => a - b)
      priorWork.pulls = { ...priorWork.pulls, [e.number]: { title: e.title, time } }
      noteLinkedPr(priorWork, priorWork.repo, e.number, true)
      receipts.set(id, priorWork)
      const workTask = tracked.get(lower(priorWork.task))
      if (workTask && !workTask.mergedPR) G.change(game, workTask, { mergedPR: e.number })
    } else if (linkedReceipt) {
      const linkTarget = t?.id || campaignStop?.id || id
      if (lower(linkedReceipt.task) !== id) {
        linkedReceipt.links ||= []
        if (!linkedReceipt.links.includes(linkTarget)) linkedReceipt.links.push(linkTarget)
      }
      if (t) {
        const slot = G.slotFor(game, linkedReceipt.time)
        if (
          !linkedReceipt.planned &&
          G.planOf(game, slot).includes(t.id) &&
          linkedReceipt.turn === slot.turn &&
          !wasDone
        ) {
          linkedReceipt.planned = true
          if (G.decreeCatchOn(game, slot, linkedReceipt.time) === 'harbor') {
            linkedReceipt.decree ||= 'harbor'
            linkedReceipt.decreeCost = (linkedReceipt.decreeCost || 0) + rules.planned
          } else {
            linkedReceipt.gold += rules.planned
            game.gold += rules.planned
          }
          if (slot.rec) slot.rec.owed = true
          G.strike(game, slot, linkedReceipt)
        }
      }
      receipts.set(id, linkedReceipt)
    } else if (e.personal && !receipts.has(id)) {
      const detail = G.payoutDetail(game, t || { id, project: e.project }, time)
      const gold = detail.gold
      game.gold += gold
      const done = host === 'azure' ? 'Completed' : e.kind === 'pr' ? 'Merged' : 'Closed'
      const title = `${done} #${e.number} · ${e.title}`
      const planned = !!(t && G.planOf(game, G.slotFor(game, time)).includes(t.id))
      G.record(game, 'complete', title, {
        time,
        project: e.project,
        repo: e.repo,
        task: t?.id || campaignStop?.id || id,
        gold,
        ...((detail.decreeGain || detail.decreeCost) && detail.decreeId ? { decree: detail.decreeId } : {}),
        ...(detail.decreeGain ? { decreeGain: detail.decreeGain } : {}),
        ...(detail.decreeCost ? { decreeCost: detail.decreeCost } : {}),
        url: e.url,
        origin: e.kind,
        eventKey: key,
        ...(planned ? { planned: true } : {}),
        ...(linkedPrs.length ? { linkedPrs } : {}),
        ...(t?.unlocks.length ? { opened: t.unlocks.length } : {}),
      })
      const created = game.history[0]
      receipts.set(id, created)
      if (host === 'azure' && e.kind === 'pr') {
        paidForPr.set(id, created)
        mergedPr.set(id, created)
      } else if (linkedPrs.length) {
        for (const n of linkedPrs) noteLinkedPr(created, e.repo, n, false)
      }
      awarded.push(created)
    }
    game.arrivals ||= {}
    game.arrivals[key] = t?.id || campaignStop?.id || seen || true
  }
  // A ticket can leave the open list before its merge is noticed.
  const closed = new Map(inventory.closed?.map((t) => [t.id, t]))
  for (const s of tickets) {
    const host = eventHost(s)
    const t = tasks.get(s.id) || closed.get(s.id)
    const prKey = receiptOf(host, s.repo, s.pr)
    const receipt = (host === 'azure' ? mergedPr.get(prKey) : null) || receipts.get(prKey)
    if (
      !t ||
      t.source !== 'local' ||
      t.ref !== s.ref ||
      t.project !== s.project ||
      projectHost(projects.get(t.project)) !== host ||
      homeOf(projects.get(t.project)) !== lower(s.repo) ||
      !(receipt?.origin === 'pr' || receipt?.mergedPrs?.includes(s.pr)) ||
      receipt.project !== t.project ||
      t.mergedPR === s.pr
    )
      continue
    // Partial progress follows identical criterion text, never a list index.
    const ticked = new Map((t.ticks || []).map((c) => [c.text, c]))
    for (const c of s.checklist) if (c.done && !ticked.has(c.text)) ticked.set(c.text, c)
    const change = { ticks: [...ticked.values()], mergedPR: s.pr }
    // A closed ticket already reads as done. Only a saved finish has been paid.
    const finished = game.changes[t.id]?.status === 'done'
    if (s.done) {
      if (!finished) Object.assign(change, { status: 'done', finished: receipt.time })
      if (game.timer?.id === t.id) game.timer = null
      creditPull(game, receipt, t, finished)
    }
    G.change(game, t, change)
  }
  syncBatches(game, inventory, events, { dayOn: (time) => G.dayOn(game, time) })
  return awarded
}
