// A draft contains only geography. Nothing here advances a turn or edits a league.
import { maps } from './world.mjs'
import { allLeagues } from './leagues.mjs'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const rows = (flat) => maps.map((_, r) => flat.slice(r * 6, r * 6 + 6))
const region = (slot) => Math.floor(slot / 6)

function connections({ game, inventory, tasks }, eligible) {
  const links = new Map()
  function add(a, b, why) {
    if (a === b || !eligible.has(a) || !eligible.has(b)) return
    const pair = [a, b].sort()
    const key = JSON.stringify(pair)
    if (!links.has(key)) links.set(key, { a: pair[0], b: pair[1], why })
  }
  for (const line of inventory.supplyLines || []) add(line.from, line.to, 'Supply Line')
  for (const link of inventory.portfolio?.links || []) add(link.from, link.to, 'Portfolio link')
  for (const task of tasks.values()) {
    if (task.archived || task.missing || task.status === 'done') continue
    for (const id of task.waiting || []) {
      const parent = tasks.get(id)
      if (parent && !parent.archived && !parent.missing && parent.status !== 'done')
        add(parent.project, task.project, 'Prerequisite')
    }
  }
  for (const league of allLeagues(game, inventory.portfolio)) {
    league.members.forEach((a, i) => {
      for (const b of league.members.slice(i + 1)) add(a, b, /league$/i.test(league.name) ? league.name : league.name + ' league')
    })
  }
  const degree = new Map()
  for (const { a, b } of links.values())
    for (const id of [a, b]) degree.set(id, (degree.get(id) || 0) + 1)
  // A shared utility's many weak ties mustn't outweigh a close pair.
  return [...links.keys()].sort().map((key) => {
    const link = links.get(key)
    const fanout = Math.max(degree.get(link.a), degree.get(link.b))
    return { ...link, weight: 1 / Math.max(1, fanout / 2) ** 2 }
  })
}

function distance(a, b) {
  const sites = maps[region(a)].sites
  const [x, y] = sites[a % 6]
  const [u, v] = sites[b % 6]
  return Math.hypot((x - u) * 1.67, y - v)
}

// Optimize in two stages: bring neighbors into one region, then shorten roads
// within it. Only accept a strict gain, breaking ties in favor of fewer moves.
function improve(pins, links, fixed, before, local) {
  function score(plan) {
    const positions = new Map(plan.map((id, i) => [id, i]))
    let value = 0
    for (const { a, b, weight } of links) {
      const x = positions.get(a), y = positions.get(b)
      if (region(x) === region(y)) value += weight * (local ? -distance(x, y) : 1)
    }
    return Math.round(value * 1000)
  }
  const moves = (plan) => plan.filter((id, i) => id !== before[i]).length
  for (;;) {
    let best = pins, high = score(pins)
    for (let i = 0; i < pins.length; i++) {
      if (fixed.has(pins[i])) continue
      for (let j = i + 1; j < pins.length; j++) {
        if (fixed.has(pins[j]) || pins[i] === pins[j] || local !== (region(i) === region(j))) continue
        const trial = pins.slice()
        trial[i] = pins[j]
        trial[j] = pins[i]
        const value = score(trial)
        if (value > high || (value === high && moves(trial) < moves(best))) {
          best = trial
          high = value
        }
      }
    }
    if (best === pins) return best
    pins = best
  }
}

export function layoutLocks(game) {
  const pins = game.pins.flat()
  return Array.isArray(game.layoutLocks) ? game.layoutLocks.filter((id) => typeof id === 'string' && pins.includes(id)) : []
}

export function suggestLayout(world, locks = layoutLocks(world.game), replacements = false) {
  const { game, projects, light } = world
  const before = game.pins.flat()
  const personal = new Set(game.custom.map((p) => p.id))
  const eligible = new Set([...projects.values()].filter((p) =>
    p.group !== 'Offline' && !personal.has(p.id) && !p.watchport && light.get(p.id)?.stance !== 'foreign',
  ).map((p) => p.id))
  locks = [...locks].filter((id) => before.includes(id)).sort()
  const fixed = new Set([...locks, ...before.filter((id) => id && !eligible.has(id))])
  const links = connections(world, eligible)
  const pins = before.slice()
  const candidates = [...eligible].filter((id) => !pins.includes(id)).sort()
  const neighbors = new Map()
  for (const { a, b, weight } of links) {
    for (const [id, other] of [[a, b], [b, a]]) {
      if (!neighbors.has(id)) neighbors.set(id, [])
      neighbors.get(id).push({ other, weight })
    }
  }
  // Fill gaps first. Optionally offer to trade an unconnected town for a
  // project linked to a resident. Every departing town needs confirmation.
  const departures = []
  while (candidates.length) {
    let slot = pins.indexOf(null)
    if (slot < 0 && replacements)
      slot = pins.findLastIndex((id) => before.includes(id) && !fixed.has(id) && !neighbors.has(id))
    if (slot < 0) break
    const relevance = (id) => (neighbors.get(id) || []).reduce((n, edge) =>
      n + edge.weight * (pins.includes(edge.other) ? 1 : 0), 0)
    const next = candidates.reduce((a, b) => relevance(b) > relevance(a) ? b : a)
    if (pins[slot]) {
      if (!relevance(next)) break
      departures.push(pins[slot])
    }
    pins[slot] = next
    candidates.splice(candidates.indexOf(next), 1)
  }
  const placed = links.filter(({ a, b }) => pins.includes(a) && pins.includes(b))
  const grouped = improve(pins, placed, fixed, before, false)
  const after = improve(grouped, placed, fixed, before, true)
  const reasons = placed.filter(({ a, b }) => region(after.indexOf(a)) === region(after.indexOf(b)))
  return { before, after, locks, replacements, departures, reasons,
    overflow: candidates.concat(departures), changed: !same(before, after) || !same(layoutLocks(game).sort(), locks) }
}

export function applyLayout(world, draft, confirmed = false) {
  if (!draft.changed || (draft.departures.length && !confirmed)) return false
  if (!same(draft, suggestLayout(world, draft.locks, draft.replacements))) return false
  const { game } = world
  game.layoutUndo = { before: draft.before, after: draft.after, locks: layoutLocks(game) }
  game.pins = rows(draft.after)
  game.layoutLocks = draft.locks
  return true
}

export function canUndoLayout(game) {
  const undo = game.layoutUndo
  return Array.isArray(undo?.before) && undo.before.length === maps.length * 6 &&
    undo.before.every((id) => id === null || typeof id === 'string') &&
    Array.isArray(undo.locks) && same(game.pins.flat(), undo.after)
}

export function undoLayout(game) {
  if (!canUndoLayout(game)) return false
  game.pins = rows(game.layoutUndo.before)
  game.layoutLocks = game.layoutUndo.locks
  delete game.layoutUndo
  return true
}
