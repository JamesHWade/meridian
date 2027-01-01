// All coordinates are feet on the 1672 × 941 painting. Use a smaller
// north/south stride to account for the foreshortening of the paving.
import { DEFAULT_LAYOUT, propSpot } from './delight.mjs'
import { workParty } from './town-work.mjs'
import { terrace } from './town-sites.mjs'

export const errandSlots = {
  loose: [576, 601], unsent: [624, 608], idle: [1174, 578], beacon: [452, 604], behind: [1268, 602],
}

// Decide which 1–2 council advisors are physically visiting this square right now.
export function councilVisitors(env) {
  const visitors = []
  const add = (who, x, y, facing, reason) => {
    if (visitors.length >= 2 || visitors.some((v) => v.who === who)) return
    visitors.push({ who, x, y, facing, reason })
  }
  const n = env.n || 0
  if (env.focusing) add('tolliver', 536, 556, 1, 'focus')
  if (env.envoys?.some((e) => e.yours)) add('wren', 1192, 514, 1, 'returned')
  else if (env.envoys?.length) add('wren', 1192, 514, 1, 'working')
  if (['misted', 'fading'].includes(env.upkeepStage)) add('maud', 418, 616, 1, 'mist')
  if (env.errands?.length && n >= 1) add('dabney', 1104, 618, -1, 'errands')
  if (n >= 12 && n < 24) add('ashlar', 738, 360, 1, 'building')
  if (n === 0) add('tolliver', 748, 466, 1, 'survey')
  if (n >= 1 && n < 3) add('ashlar', 926, 480, -1, 'camp')
  if (env.pennants?.length) add('hartley', 972, 412, -1, 'pennant')
  if (env.planned) add('tolliver', 536, 540, 1, 'planned')
  if (!visitors.length && n >= 3) add(n >= 24 ? 'hartley' : 'dabney', n >= 24 ? 972 : 1104, n >= 24 ? 412 : 618, -1, 'visit')
  return visitors
}

export function marketSites(n) {
  if (n < 3) return []
  const sites = n < 12
    ? [{ x: 342, y: 558, size: 134, side: 'left' }]
    : [
        { x: 316, y: 556, size: 151, side: 'left' },
        { x: 1355, y: 556, size: 154, side: 'right' },
        { x: 602, y: 583, size: 57 },
      ]
  sites.push({ x: 1087, y: 591, size: n < 12 ? 76 : 83 })
  return sites
}

export function benches(profile) {
  const spot = propSpot(profile, 'benches')
  return spot.id === 'west-promenade' ? [spot, { x: 1152, y: 600 }] : [spot]
}

export function streetsKey(env, trade) {
  const profile = env.profile
  return [env.n, trade, env.festival, env.place?.style, env.place?.region,
    env.upkeepStage, !!env.focusing, !!env.planned,
    env.souvenirs?.includes('hearth'),
    !!(env.standing && (env.standing.stars > 0 || env.standing.packages?.length > 0 || env.standing.contributors > 0)),
    profile?.props?.map((key) => key + (profile.layout?.[key] || '')),
    env.errands?.map((e) => e.kind), !!env.envoys?.length,
    env.scenes?.map((s) => s.kind + !!s.scout), env.pennants?.length].join('|')
}

// Leave an extra shoe's width around the base of each object. Walking
// behind an awning or a tree is fine. Walking through the trunk isn't.
function footprints(env, trade) {
  const { n, profile, scenes = [] } = env
  const obstacles = []
  const add = (x, y, rx, ry) => obstacles.push({ x, y, rx, ry })
  if (n < 3) add(836, n ? 492 : 480, 44, 23)
  if (n >= 12) add(836, 356, 66, 23)
  for (const { x, y, size, side } of marketSites(n))
    add(x, y - (side ? 32 : 15), size * 0.48 + 6, side ? 46 : 24)
  if (n >= 3) {
    add(399, 543, 15, 15)
    add(1228, 596, 17, 13)
    if (n >= 12) {
      add(1268, 545, 18, 14)
      add(1130, 603, 16, 13)
    }
  }
  if (trade) add(826, 535, 163, 105)
  if (env.festival && n >= 12) add(706, 597, 62, 23)
  if (env.envoys?.length) add(1238, 494, 19, 14)
  for (const { kind } of env.errands || []) {
    const slot = errandSlots[kind]
    if (slot) add(...slot, 25, 15)
  }
  const props = profile?.props || []
  for (const key of props) {
    if (!Object.hasOwn(DEFAULT_LAYOUT, key)) continue
    const { x, y } = propSpot(profile, key)
    if (key === 'benches') for (const b of benches(profile)) add(b.x, b.y, 37, 12)
    else if (key === 'gazebo') add(x, y, 55, 20)
    else add(x, y, key === 'sundial' ? 30 : 23, 16)
  }
  if (n >= 24 && !props.includes('cat')) {
    const cat = propSpot(profile, 'cat')
    add(cat.x, cat.y, 20, 12)
  }
  if (props.includes('monument')) {
    add(836, 408, 26, 12)
    for (const x of [642, 1030]) add(x, 400, 12, 12)
  }
  if (props.includes('lamps') || n >= 24)
    for (const x of props.includes('lamps') ? [316, 614, 1076, 1356] : [468, 1204]) add(x, 603, 13, 12)
  for (const x of [558, 1114, 496, 1176].slice(0, env.pennants?.length || 0)) add(x, 404, 12, 12)
  if (n >= 9) for (const x of n >= 12 ? [381, 1290] : [418]) add(x, 500, 12, 11)
  if (env.souvenirs?.includes('hearth') && n >= 3) for (const bx of [796, 876]) add(bx, 604, 16, 11)
  if (n >= 3 && env.standing && (env.standing.stars > 0 || env.standing.packages?.length > 0 || env.standing.contributors > 0))
    add(1312, 606, 14, 11)
  for (const v of councilVisitors(env)) add(v.x, v.y, 18, 12)
  if (scenes.length) {
    const pad = env.place ? terrace(env.place).pad : 378
    const { stations, people } = workParty(scenes, env.land || [], pad, 0, profile)
    for (const s of stations) {
      add(s.x, s.work.kind === 'build' ? s.y - 14 : s.y, 54, s.work.kind === 'build' ? 35 : 21)
      if (s.work.kind === 'build') add(s.x + (s.x < 836 ? -80 : 80), s.y + 5, 54, 14)
    }
    for (const p of people) {
      if (p.work.kind === 'parade' || p.work.kind === 'watch') add(836, 531, 169, 17)
      else if (p.work.kind === 'review' || p.work.scout) add(p.x + p.facing * 42, p.y, 58, 14)
    }
  }
  return obstacles
}

const stepX = 22, stepY = 16, columns = 49, rows = 16
const metric = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

export function streets(env, trade) {
  const blocks = footprints(env, trade)
  const cells = []
  const grid = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const x = 308 + col * stepX, y = 366 + row * stepY
      if (env.n < 3 && (x < 608 || x > 1064 || y < 414 || y > 574)) continue
      if (y < 398 && (x < 594 || x > 1078)) continue
      if (blocks.some((b) => Math.abs(x - b.x) <= b.rx && Math.abs(y - b.y) <= b.ry)) continue
      const index = row * columns + col
      const cell = { x, y, links: [], index }
      grid[index] = cell
      cells.push(cell)
    }
  }
  for (const cell of cells) {
    const { index } = cell
    const col = index % columns
    for (const offset of [-1, -columns, -columns - 1, -columns + 1]) {
      const side = offset + columns
      if ((!col && (offset === -1 || side === -1)) || (col === columns - 1 && side === 1)) continue
      const prev = grid[index + offset]
      if (!prev) continue
      // A diagonal requires both adjacent squares to be free of props.
      if (Math.abs(side) === 1 && !(grid[index + side] && grid[index - columns])) continue
      cell.links.push(prev)
      prev.links.push(cell)
    }
  }

  function nearest(point, free = true, gathering = false) {
    let best, d = Infinity
    for (const cell of cells) {
      if (!cell.links.length || (free && (cell.owner || cell.guest))) continue
      let dist = metric(cell, point)
      if (dist >= d) continue
      if (gathering) {
        // Gather on the broad paving, leaving the narrow crossing above
        // the barrow for people passing through. Spread out around a stop.
        if (trade && cell.x > 682 && cell.x < 990) dist += 40000
        if (cell.links.length < 5) dist += 3500
        for (const link of cell.links) if (link.owner || link.guest) dist += 4500
      }
      if (dist < d) {
        d = dist
        best = cell
      }
    }
    return best
  }

  // Seats are destinations, never shortcuts through a bench or teahouse.
  const seats = []
  function seat(x, y, shelter = false) {
    const step = nearest({ x, y: y + 16 })
    if (!step || metric(step, { x, y }) > 36 ** 2 || (trade && x >= 668 && x <= 984 && y >= 430)) return
    const end = { x, y, shelter, links: [step] }
    seats.push(end)
    step.links.push(end)
  }
  if (env.profile?.props?.includes('benches')) for (const b of benches(env.profile)) seat(b.x, b.y)
  if (env.profile?.props?.includes('gazebo')) {
    const { x, y } = propSpot(env.profile, 'gazebo')
    seat(x - 12, y + 3, true)
  }

  // Search backwards only on departure or when another walker blocks the
  // route. Reuse the queue and marks without allocating a map every step.
  let search = 0
  const queue = []
  function path(start, target) {
    search++
    if (start === target) return []
    target.mark = search
    target.steps = 0
    queue.length = 0
    queue.push(target)
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i]
      for (const near of cell.links) {
        if (near === start) {
          // Equal hop counts can include huge zigzags. Prefer the
          // shortest remaining distance, in either direction.
          const route = []
          let p = start
          for (let left = cell.steps; left >= 0; left--) {
            let best
            for (const option of p.links) {
              if (option.mark !== search || option.steps !== left) continue
              if (!best || metric(option, target) < metric(best, target)) best = option
            }
            route.push(best)
            p = best
          }
          return route
        }
        if (near.mark === search || near.owner) continue
        near.steps = cell.steps + 1
        near.mark = search
        queue.push(near)
      }
    }
    return []
  }
  // Two crossing diagonals share a midpoint even though all four
  // endpoints differ. A resident owns both feet of a step until arrival.
  const crossings = new Set()
  function cross(a, b) {
    return a.x !== b.x && a.y !== b.y && a.index != null && b.index != null ? a.index + b.index : null
  }
  function reserve(a, b, walker) {
    const key = cross(a, b)
    if (b.owner || (key !== null && crossings.has(key))) return false
    if (key !== null) crossings.add(key)
    b.owner = walker
    return true
  }
  function release(a, b) {
    crossings.delete(cross(a, b))
    a.owner = null
  }
  return { nearest, path, seats, reserve, release }
}
