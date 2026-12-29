import { syncBatches } from './batches.mjs'
import * as G from './game.mjs'
import { rules } from './rules.mjs'

const lower = (s) => (typeof s === 'string' ? s.toLowerCase() : '')
const valid = (e) =>
  e &&
  // Other hosts are kept in the journal until there are rules for paying them.
  // They must never be paid as the GitHub work with the same name and number.
  (e.host || 'github') === 'github' &&
  ['pr', 'issue'].includes(e.kind) &&
  typeof e.personal === 'boolean' &&
  typeof e.title === 'string' &&
  typeof e.url === 'string' &&
  e.number > 0 &&
  Number.isSafeInteger(e.number) &&
  typeof e.at === 'string' &&
  Number.isFinite(Date.parse(e.at)) &&
  /^[\w.-]+\/[\w.-]+$/.test(e.repo)

// Only apply new evidence. Replaying a journal after a deliberate local reopen
// or checklist edit must leave that edit alone.
export function applyActivity(game, inventory, events, tickets = []) {
  const { tasks, projects } = G.catalog(inventory, game)
  const issues = new Map(
    [...tasks.values()].filter((t) => t.source === 'github').map((t) => [lower(t.id), t]),
  )
  const receipts = new Map(G.earned(game).map((e) => [lower(e.task), e]))
  const awarded = []
  for (const e of events.filter(valid).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (lower(projects.get(e.project)?.repo) !== lower(e.repo)) continue
    const ref = lower(e.repo) + '#' + e.number
    const id = 'gh:' + ref,
      key = e.kind + ':' + ref
    const t = e.kind === 'issue' ? issues.get(id) : null
    if ((t && t.project !== e.project) || (!e.personal && !t)) continue
    const seen = game.arrivals?.[key]
    const time = Date.parse(e.at)
    if (t && seen !== t.id) {
      G.change(
        game,
        t,
        t.status === 'done'
          ? { activityEventKey: key }
          : { activityEventKey: key, status: 'done', finished: time },
      )
      if (game.timer?.id === t.id) game.timer = null
    }
    if (e.personal && !receipts.has(id)) {
      const gold = G.reward(game, t || { id, project: e.project }, time)
      game.gold += gold
      const title = `${e.kind === 'pr' ? 'Merged' : 'Closed'} #${e.number} · ${e.title}`
      G.record(game, 'complete', title, {
        time,
        project: e.project,
        repo: e.repo,
        task: t?.id || id,
        gold,
        url: e.url,
        origin: e.kind,
        eventKey: key,
        ...(t?.unlocks.length ? { opened: t.unlocks.length } : {}),
      })
      receipts.set(id, game.history[0])
      awarded.push(game.history[0])
    }
    game.arrivals ||= {}
    game.arrivals[key] = t?.id || seen || true
  }
  // A ticket can leave the open list before its merge is noticed.
  const closed = new Map(inventory.closed?.map((t) => [t.id, t]))
  for (const s of tickets) {
    if (s.host) continue
    const t = tasks.get(s.id) || closed.get(s.id)
    const receipt = receipts.get('gh:' + lower(s.repo) + '#' + s.pr)
    if (
      !t ||
      t.source !== 'local' ||
      t.ref !== s.ref ||
      t.project !== s.project ||
      lower(projects.get(t.project)?.repo) !== lower(s.repo) ||
      receipt?.origin !== 'pr' ||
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
      receipt.links ||= []
      // One PR can finish multiple tickets. It pays the planned bonus once.
      const slot = G.slotFor(game, receipt.time)
      if (!receipt.planned && G.planOf(game, slot).includes(t.id) && receipt.turn === slot.turn && !finished) {
        receipt.planned = true
        receipt.gold += rules.planned
        game.gold += rules.planned
      }
      if (!receipt.links.includes(t.id)) receipt.links.push(t.id)
      // It may finish a plan whose day has already settled.
      if (slot.rec) slot.rec.owed = true
      G.strike(game, slot, receipt)
    }
    G.change(game, t, change)
  }
  syncBatches(game, inventory, events, { dayOn: (time) => G.dayOn(game, time) })
  return awarded
}
