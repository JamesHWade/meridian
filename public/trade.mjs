import { changes } from './visits.mjs'

const TRADE = 9
const validId = (value) => typeof value === 'string' && value.length > 0
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

function eventTime(event) {
  const value = event?.time ?? event?.at
  const ms = typeof value === 'string' ? Date.parse(value) : value
  return Number.isFinite(ms) ? ms : -Infinity
}

function pinned(game, projects) {
  return [
    ...new Set(
      (Array.isArray(game?.pins) ? game.pins.flat() : []).filter(
        (project) => validId(project) && projects.has(project),
      ),
    ),
  ]
}

function dependencies(task) {
  const ids = [
    ...(Array.isArray(task?.blockedBy) ? task.blockedBy : []),
    ...(validId(task?.dependency) ? [task.dependency] : []),
  ]
  return [...new Set(ids.filter(validId))]
}

function neighbors(game, id) {
  for (const row of Array.isArray(game?.pins) ? game.pins : []) {
    const slots = Array.isArray(row) ? row : [row]
    const index = slots.indexOf(id)
    if (index < 0) continue
    return [slots[index - 1], slots[index + 1]].filter(validId)
  }
  return []
}

export function tradeRoutes(game, tasks, projects, id, supplyLines = []) {
  if (!validId(id) || !(tasks instanceof Map) || !(projects instanceof Map) || !projects.has(id))
    return []

  const source = Array.isArray(game?.history) ? game : { ...(game || {}), history: [] }
  const growth = changes(source, { projects: [] }).filter((row) => projects.has(row.project))
  const counts = new Map(growth.map((row) => [row.project, row.after]))
  const recent = new Map(growth.map((row) => [row.project, row.events[0]]))
  const count = (project) => counts.get(project) || 0
  const trading = (project) => count(project) >= TRADE
  const routes = []
  const used = new Set()

  // Real Supply Lines (upstream library -> downstream repo) sail first with
  // real package cargo names and versions.
  if (Array.isArray(supplyLines)) {
    const supplies = supplyLines
      .filter(
        (line) =>
          line &&
          validId(line.from) &&
          validId(line.to) &&
          line.from !== line.to &&
          (line.from === id || line.to === id) &&
          projects.has(line.from) &&
          projects.has(line.to) &&
          (trading(line.from) || trading(line.to)),
      )
      .sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to) || compare(a.package || '', b.package || ''))
    for (const line of supplies) {
      const partner = line.from === id ? line.to : line.from
      if (used.has(partner)) continue
      routes.push({
        partner,
        from: line.from,
        to: line.to,
        kind: 'supply',
        package: line.package || '',
        version: line.upstreamVersion || line.declaredVersion || '',
      })
      used.add(partner)
    }
  }

  // A dependency is an actual edge in the catalog. Keep completed prerequisites
  // too: the edge remains useful context after the work has been supplied.
  const links = []
  for (const [targetKey, target] of tasks) {
    const targetId = validId(target?.id) ? target.id : targetKey
    if (!validId(targetId) || !target || target.archived || !validId(target.project)) continue
    for (const taskId of dependencies(target)) {
      const source = tasks.get(taskId)
      if (!source || source.archived || !validId(source.project)) continue
      if (source.project === target.project) continue
      if (!projects.has(source.project) || !projects.has(target.project)) continue
      if (source.project !== id && target.project !== id) continue
      if (!trading(source.project) && !trading(target.project)) continue
      const unresolved = source.status !== 'done'
      links.push({
        source: source.project,
        target: target.project,
        task: taskId,
        targetTask: targetId,
        unresolved,
      })
    }
  }
  links.sort(
    (a, b) =>
      Number(b.unresolved) - Number(a.unresolved) ||
      compare(a.source, b.source) ||
      compare(a.target, b.target) ||
      compare(a.task, b.task) ||
      compare(a.targetTask, b.targetTask),
  )
  for (const link of links) {
    const partner = link.source === id ? link.target : link.source
    if (used.has(partner)) continue
    routes.push({
      partner,
      from: link.source,
      to: link.target,
      kind: 'dependency',
      task: link.task,
      target: link.targetTask,
    })
    used.add(partner)
  }

  // A mature city can visit a younger city. If both are mature, prefer the
  // incoming visit so this city's scene reads as a living exchange.
  const activity = pinned(game, projects)
    .filter((partner) => partner !== id && recent.has(partner))
    .filter((partner) => trading(id) || trading(partner))
    .map((partner) => {
      const incoming = trading(partner)
      const from = incoming ? partner : id
      const to = incoming ? id : partner
      return { partner, from, to, event: recent.get(from), activity: recent.get(partner) }
    })
    .sort((a, b) => eventTime(b.activity) - eventTime(a.activity) || compare(a.partner, b.partner))
  for (const route of activity) {
    if (used.has(route.partner)) continue
    const output = { partner: route.partner, from: route.from, to: route.to, kind: 'activity' }
    if (route.event) output.event = route.event
    routes.push(output)
    used.add(route.partner)
  }

  if (!routes.length) {
    const partner = neighbors(game, id).find(
      (candidate) =>
        projects.has(candidate) && candidate !== id && (trading(id) || trading(candidate)),
    )
    if (partner) {
      const incoming = trading(partner)
      routes.push({
        partner,
        from: incoming ? partner : id,
        to: incoming ? id : partner,
        kind: 'coast',
      })
    }
  }
  return routes
}
