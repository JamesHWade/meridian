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

const memberKey = (members) => JSON.stringify([...new Set(members)].sort())

// Follow suppliers toward each end product. A shared library can support
// several leagues without tying all of its consumers together.
export function suggestLeagues(game, inventory, projects, tasks) {
  const upstream = new Map()
  const suppliers = new Set()
  function connect(from, to, reason) {
    if (from === to || !projects.has(from) || !projects.has(to)) return
    if (!upstream.has(to)) upstream.set(to, new Map())
    upstream.get(to).set(from, reason)
    suppliers.add(from)
  }
  for (const line of inventory.supplyLines || []) connect(line.from, line.to, 'Supply Line')
  for (const line of inventory.portfolio?.links || []) connect(line.from, line.to, 'Portfolio link')
  for (const task of tasks.values()) {
    if (task.missing || task.archived || task.status === 'done') continue
    const prerequisites = task.waiting ?? [...(task.blockedBy || []), task.dependency]
    for (const id of prerequisites) {
      const parent = tasks.get(id)
      if (parent && !parent.missing && !parent.archived && parent.status !== 'done')
        connect(parent.project, task.project, 'Prerequisite')
    }
  }
  const existing = allLeagues(game, inventory.portfolio)
  const seen = new Set([...existing.map((l) => memberKey(l.members)), ...(game.dismissedLeagues || [])])
  const groups = []
  const covered = new Set()
  const roots = [...upstream.keys()].sort()
  // Visit remaining nodes after sinks so cycles also have a stable entry.
  for (const root of [...roots.filter((id) => !suppliers.has(id)), ...roots]) {
    if (covered.has(root)) continue
    const members = new Set([root])
    const reasons = []
    for (const to of members) {
      const inputs = upstream.get(to)
      if (!inputs) continue
      for (const from of [...inputs.keys()].sort()) {
        if (members.has(from)) continue
        members.add(from)
        reasons.push({ from, to, reason: inputs.get(from) })
        if (members.size === 6) break
      }
      if (members.size === 6) break
    }
    for (const id of members) covered.add(id)
    const key = memberKey(members)
    if (seen.has(key) || members.size < 2) continue
    seen.add(key)
    const name = uniqueName(projects.get(root).name + ' League', [...existing, ...groups])
    groups.push({ key, name, members: [...members], reasons })
  }
  return groups
}

function uniqueName(name, leagues) {
  const used = new Set(leagues.flatMap((l) => [l.id, slugOf(l.name)]))
  const base = name.trim().slice(0, 65)
  let candidate = base
  for (let n = 2; used.has(slugOf(candidate)); n++) {
    const suffix = ' ' + n
    candidate = base.slice(0, 65 - suffix.length) + suffix
  }
  return candidate
}

export function skipLeague(game, key) {
  const skipped = (game.dismissedLeagues ||= [])
  if (!key || skipped.includes(key)) return false
  skipped.push(key)
  return true
}

// Keep a narrow undo record so later task edits and unrelated progress survive.
export function formLeagues(game, portfolio, drafts) {
  const leagues = allLeagues(game, portfolio)
  const sets = new Set(leagues.map((l) => memberKey(l.members)))
  const created = []
  for (const draft of drafts) {
    const key = memberKey(draft.members)
    if (sets.has(key) || new Set(draft.members).size < 2 || !draft.name.trim()) continue
    const name = uniqueName(draft.name, leagues)
    let id = slugOf(name) || 'league'
    for (let n = 2; leagues.some((l) => l.id === id); n++) id = 'league-' + n
    const league = saveLeague(game, { id, name, members: draft.members })
    sets.add(key)
    leagues.push(league)
    const skipped = draft.key && draft.key !== key && skipLeague(game, draft.key)
    created.push({ ...league, members: [...league.members], skipped: skipped ? draft.key : null })
  }
  return created
}

export function undoLeagues(game, created) {
  for (const { id, name, members, skipped } of created) {
    const current = game.leagues.find((l) => l.id === id)
    if (current?.name !== name || memberKey(current.members) !== memberKey(members)) continue
    removeLeague(game, id)
    if (skipped) game.dismissedLeagues = game.dismissedLeagues.filter((key) => key !== skipped)
  }
}
