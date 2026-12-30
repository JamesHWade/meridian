// Foreign Shores: embassies for external open-source repositories,
// Waiting at Court PR tracking, clone-less Watchports, and Treaty Ratified Port Seals.

import * as G from './game.mjs'
import { decree } from './decrees.mjs'
import { milestonePay } from './renown.mjs'
import { rules } from './rules.mjs'

export const EMBASSY_TIERS = [
  { tier: 0, min: 0, name: 'Unvisited Shore', next: 1 },
  { tier: 1, min: 1, name: "Wayfarer's Camp", next: 3 },
  { tier: 2, min: 3, name: 'Consulate', next: 6 },
  { tier: 3, min: 6, name: 'Embassy', next: 12 },
  { tier: 4, min: 12, name: 'Honored Envoy', next: null },
]

function repoOfReceipt(e) {
  if (!e || typeof e !== 'object') return ''
  if (typeof e.repo === 'string' && e.repo.includes('/')) return e.repo.toLowerCase()
  if (typeof e.eventKey === 'string') {
    const m = e.eventKey.match(/^(?:pr|issue):([^#]+)#\d+$/i)
    if (m) return m[1].toLowerCase()
  }
  if (typeof e.task === 'string') {
    const m = e.task.match(/^gh:([^#]+)#\d+$/i)
    if (m) return m[1].toLowerCase()
  }
  if (typeof e.url === 'string') {
    const m = e.url.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:pull|issues)\/\d+/i)
    if (m) return m[1].toLowerCase()
  }
  if (typeof e.project === 'string' && e.project.startsWith('watchport:')) {
    return e.project.slice('watchport:'.length).toLowerCase()
  }
  return ''
}

export function embassyStanding(projectId, game, repo = '') {
  const repoLow = String(repo || '').toLowerCase()
  const count = G.earned(game).filter((e) => {
    if (e.project === projectId) return true
    if (repoLow && repoOfReceipt(e) === repoLow) return true
    return false
  }).length
  let current = EMBASSY_TIERS[0]
  for (const row of EMBASSY_TIERS) if (count >= row.min) current = row
  return { count, ...current }
}

// Assemble all external/foreign repositories plus clone-less Watchports.
export function foreignPorts(projects, lights, portfolio, survey, signals, game) {
  const ports = []
  const seenRepos = new Set()

  for (const p of projects.values()) {
    const l = lights?.get(p.id)
    if (l?.stance !== 'foreign' && !p.watchport) continue
    const repoLow = (p.repo || '').toLowerCase()
    if (repoLow) seenRepos.add(repoLow)
    const sig = signals?.cities?.[p.id]?.github || {}
    const court = Array.isArray(sig.waitingAtCourt) ? sig.waitingAtCourt : []
    ports.push({
      id: p.id,
      name: p.name || p.id,
      repo: p.repo || '',
      path: p.path || '',
      watchport: !!p.watchport,
      embassy: embassyStanding(p.id, game, p.repo),
      waitingAtCourt: court,
      needsReply: court.filter((pr) => pr.needsReply),
      fork: survey?.cities?.[p.id]?.fork || null,
      latestRelease: sig.releases?.latest || null,
      usedBy: [],
    })
  }

  for (const wp of portfolio?.watchports || []) {
    const repo = String(wp.repo || '').toLowerCase()
    if (!repo || seenRepos.has(repo)) continue
    seenRepos.add(repo)
    const id = 'watchport:' + repo
    const sig = signals?.cities?.[id]?.github || {}
    const court = Array.isArray(sig.waitingAtCourt) ? sig.waitingAtCourt : []
    ports.push({
      id,
      name: wp.name || repo.split('/').at(-1),
      repo,
      path: '',
      watchport: true,
      embassy: embassyStanding(id, game, repo),
      waitingAtCourt: court,
      needsReply: court.filter((pr) => pr.needsReply),
      fork: null,
      latestRelease: sig.releases?.latest || null,
      usedBy: Array.isArray(wp.usedBy) ? [...wp.usedBy] : [],
    })
  }

  return ports.sort(
    (a, b) =>
      b.needsReply.length - a.needsReply.length ||
      b.waitingAtCourt.length - a.waitingAtCourt.length ||
      b.embassy.count - a.embassy.count ||
      a.name.localeCompare(b.name),
  )
}

// Award a one-time Treaty Ratified Chronicle milestone and a Port Seal keepsake
// whenever a player's pull request merges into a foreign repository.
export function applyTreaties(game, projects, lights, now = Date.now()) {
  if (!game || !projects || !lights) return []
  const milestones = (game.milestones ||= {})
  const seals = (game.portSeals ||= [])
  const earned = []
  const gatesBonus = decree(game)?.id === 'gates' ? rules.gates : 0

  const projectByRepo = new Map()
  for (const p of projects.values()) {
    if (p?.repo) projectByRepo.set(p.repo.toLowerCase(), p)
  }

  for (const entry of game.history || []) {
    if (entry?.kind !== 'complete' || entry.origin !== 'pr' || !entry.project) continue
    const receiptRepo = repoOfReceipt(entry)
    const p = projects.get(entry.project) || (receiptRepo ? projectByRepo.get(receiptRepo) : null)
    const projectId = p?.id || entry.project
    const l = lights.get(projectId)
    if (l?.stance !== 'foreign') continue
    const repo = p?.repo || receiptRepo
    const repoLow = repo.toLowerCase()
    const key = `treaty:${projectId}`
    const repoKey = repoLow ? `treaty:repo:${repoLow}` : ''
    if (milestones[key] || (repoKey && milestones[repoKey])) continue
    const name = p?.name || projectId
    const gold = milestonePay(key) + gatesBonus
    milestones[key] = now
    if (repoKey) milestones[repoKey] = now
    game.gold += gold
    if (!seals.some((s) => s.id === projectId || (repoLow && s.repo?.toLowerCase() === repoLow))) {
      seals.push({
        id: projectId,
        name,
        repo,
        at: entry.time || now,
      })
    }
    G.record(game, 'renown', `Treaty ratified at ${name}`, {
      time: now,
      project: projectId,
      ...(repo ? { repo } : {}),
      gold,
      ...(gatesBonus ? { decree: 'gates', decreeGain: gatesBonus } : {}),
      milestone: key,
      diplomacy: true,
      treaty: true,
    })
    earned.push(game.history[0])
  }
  return earned
}
