import { earned } from './game.mjs'

const DAY = 24 * 60 * 60 * 1000
const validId = (key) => typeof key === 'string' && key.length > 0
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

function time(event) {
  const t = event.time ?? event.at
  const ms = typeof t === 'string' ? Date.parse(t) : t
  return Number.isFinite(ms) ? ms : -Infinity
}

// A PR can finish several linked tickets. Only its original receipt grows
// the city, even when replaying an import with duplicate or late arrivals.
function cities(game) {
  const groups = new Map()
  for (const e of earned(game)) {
    if (!validId(e.project) || !validId(e.task)) continue
    if (!groups.has(e.project)) groups.set(e.project, new Map())
    const project = groups.get(e.project),
      prior = project.get(e.task)
    if (!prior || (time(e) !== -Infinity && (time(prior) === -Infinity || time(e) < time(prior))))
      project.set(e.task, e)
  }
  return groups
}

// Store identities only. No notes, activity titles or timestamps.
export function snapshot(game, cutoff = Infinity) {
  const projects = []
  for (const [project, events] of cities(game)) {
    const completions = [...events.values()]
      .filter((e) => time(e) < cutoff)
      .map((e) => e.task)
      .sort()
    if (completions.length) projects.push({ project, completions })
  }
  return { projects: projects.sort((a, b) => compare(a.project, b.project)) }
}

export function lastDay(game, now = Date.now()) {
  return snapshot(game, now - DAY)
}

export function changes(game, baseline) {
  if (!Array.isArray(baseline?.projects)) return []
  const previous = new Map()
  for (const entry of baseline.projects) {
    if (
      !validId(entry?.project) ||
      !Array.isArray(entry.completions) ||
      !entry.completions.every(validId)
    )
      return []
    previous.set(entry.project, new Set(entry.completions))
  }
  const rows = []
  for (const [project, receipts] of cities(game)) {
    const seen = previous.get(project)
    const events = [...receipts.values()].filter((e) => !seen?.has(e.task))
    if (!events.length) continue
    events.sort((a, b) => time(b) - time(a) || compare(a.task, b.task))
    rows.push({ project, before: receipts.size - events.length, after: receipts.size, events })
  }
  return rows.sort((a, b) => b.events.length - a.events.length || compare(a.project, b.project))
}
