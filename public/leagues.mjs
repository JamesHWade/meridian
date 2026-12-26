// Leagues unite related Sovereign cities, Allied cities, and Knowledge Estates
// around a shared backlog, cross-repo critical path, and Harmony lighting.

const slugOf = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')

// Merge configured portfolio.json leagues with player-edited game.leagues.
// In-game edits win by id so players can add or reshape leagues without editing JSON.
export function allLeagues(game = null, portfolio = null) {
  const byId = new Map()
  const add = (entry, source) => {
    if (!entry || typeof entry !== 'object') return
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    const id = slugOf(entry.id || name)
    const members = Array.isArray(entry.members)
      ? [...new Set(entry.members.filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim()))]
      : []
    if (!id || !name || !members.length) return
    byId.set(id, { id, name, members, source })
  }
  for (const entry of portfolio?.leagues || []) add(entry, 'config')
  for (const entry of game?.leagues || []) add(entry, 'save')
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function saveLeague(game, { id = '', name = '', members = [] }) {
  const cleanName = String(name || '').trim()
  const cleanId = slugOf(id || cleanName)
  const cleanMembers = [...new Set((members || []).filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim()))]
  if (!cleanId || !cleanName || !cleanMembers.length) return null
  const next = { id: cleanId, name: cleanName, members: cleanMembers }
  const current = Array.isArray(game.leagues) ? game.leagues.filter((l) => l.id !== cleanId) : []
  game.leagues = [...current, next]
  return next
}

export function removeLeague(game, id) {
  if (!Array.isArray(game?.leagues)) return false
  const before = game.leagues.length
  game.leagues = game.leagues.filter((l) => l.id !== id)
  return game.leagues.length !== before
}

export function leaguesOf(projectId, leagues = []) {
  if (!projectId) return []
  return leagues.filter((l) => l.members.includes(projectId))
}

// Harmony requires at least two awake members and every awake member lit.
export function leagueHarmony(league, lights) {
  if (!league?.members?.length || !lights) return { awake: 0, lit: 0, harmonious: false }
  let awake = 0
  let lit = 0
  for (const id of league.members) {
    const l = lights.get(id)
    if (!l || l.stage === 'resting') continue
    awake++
    if (l.stage === 'lit') lit++
  }
  return { awake, lit, harmonious: awake >= 2 && lit === awake }
}

// Compute topological upstream depth within a League using Supply Lines:
// upstream libraries get depth 0; downstream consumers sit at higher depths.
function supplyDepths(memberSet, supplyLines = []) {
  const upstream = new Map([...memberSet].map((id) => [id, new Set()]))
  for (const line of supplyLines || []) {
    if (!line?.from || !line?.to || line.from === line.to) continue
    if (!memberSet.has(line.from) || !memberSet.has(line.to)) continue
    upstream.get(line.to).add(line.from)
  }
  const memo = new Map()
  const depth = (id, seen = new Set()) => {
    if (memo.has(id)) return memo.get(id)
    if (seen.has(id)) return 0
    seen.add(id)
    let best = 0
    for (const parent of upstream.get(id) || []) best = Math.max(best, 1 + depth(parent, seen))
    seen.delete(id)
    memo.set(id, best)
    return best
  }
  for (const id of memberSet) depth(id)
  return memo
}

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 }

// Unified Joint Backlog across all member repositories and estates of a League,
// surfacing cross-repo blockers and upstream supply order.
export function jointBacklog(league, tasks, projects, supplyLines = []) {
  if (!league?.members?.length || !(tasks instanceof Map)) return []
  const members = new Set(league.members)
  const depths = supplyDepths(members, supplyLines)
  const rows = []
  for (const t of tasks.values()) {
    if (!t || t.archived || t.missing || t.status === 'done' || t.source === 'errand') continue
    if (!members.has(t.project)) continue
    const waitingCrossRepo = (t.waiting || [])
      .map((depId) => tasks.get(depId))
      .filter((dep) => dep && dep.project !== t.project)
      .map((dep) => ({ id: dep.id, project: dep.project, title: dep.title }))
    const unlocksCrossRepo = (t.unlocks || [])
      .map((childId) => tasks.get(childId))
      .filter((child) => child && child.project !== t.project && members.has(child.project))
      .map((child) => ({ id: child.id, project: child.project, title: child.title }))
    rows.push({
      task: t,
      project: projects?.get(t.project) || { id: t.project, name: t.project },
      upstreamDepth: depths.get(t.project) || 0,
      waitingCrossRepo,
      unlocksCrossRepo,
    })
  }
  rows.sort(
    (a, b) =>
      Number(a.task.status === 'blocked') - Number(b.task.status === 'blocked') ||
      b.unlocksCrossRepo.length - a.unlocksCrossRepo.length ||
      a.upstreamDepth - b.upstreamDepth ||
      (PRIORITY_RANK[a.task.priority] ?? 1) - (PRIORITY_RANK[b.task.priority] ?? 1) ||
      (a.task.due || '~').localeCompare(b.task.due || '~') ||
      a.task.id.localeCompare(b.task.id),
  )
  return rows
}
