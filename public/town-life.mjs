// Living-city layer for the close-up city view: stage-specific backdrops and
// storytelling props, reactive wildlife, council visitors, distant regional
// wonders, seasonal weather, twilight/golden-hour lighting, and interactive
// micro-toys.

import { maps, sceneryFor } from './world.mjs'
import { cat, swan, pigeon, campfire, person } from './townsfolk.mjs'
import { cast } from './cast.mjs'
import { PLAZA_SPOTS, propSpot } from './delight.mjs'
import { errandSlots, streets, streetsKey, benches } from './streets.mjs'
import { population, companion, household, doorstep, outing, stallOpening } from './town-day.mjs'

const { sin, cos, PI } = Math
const TAU = PI * 2

const THEME_FAMILY = {
  town: 'crownlands',
  skyport: 'skyreach',
  lemon: 'coast',
  blossom: 'blossom',
  citadel: 'citadel',
  harbor: 'harbor',
}

export const ERAS = [
  { id: 'open', name: 'Open land', min: 0 },
  { id: 'camp', name: 'Camp', min: 1 },
  { id: 'village', name: 'Village', min: 3 },
  { id: 'town', name: 'Market town', min: 12 },
  { id: 'city', name: 'Grand city', min: 24 },
  { id: 'festival', name: 'Festival city', min: 36 },
]

export function eraFor(n) {
  if (n >= 36) return ERAS[5]
  if (n >= 24) return ERAS[4]
  if (n >= 12) return ERAS[3]
  if (n >= 3) return ERAS[2]
  if (n >= 1) return ERAS[1]
  return ERAS[0]
}

// Each city evolves through three distinct biome-matched backdrop paintings:
// wild clearing (0–2) -> rustic village (3–11) -> bespoke royal square (12+).
export function backdropFor(place, n) {
  const view = sceneryFor(place)
  const family = THEME_FAMILY[view] || maps[place?.region || 0]?.id || 'crownlands'
  if (n < 3) return `clearing-${family}`
  if (n < 12) return `village-${family}`
  return view
}

export function eraFraming(n) {
  if (n === 0) return { x: 836, y: 500, zoom: 1.18 }
  if (n < 3) return { x: 836, y: 495, zoom: 1.24 }
  if (n < 12) return { x: 836, y: 485, zoom: 1.08 }
  return { x: 836, y: 470, zoom: 1 }
}

export const VIEWPOINTS = [
  { id: 'plaza', name: 'Overview', x: 836, y: 470, zoom: 1 },
  { id: 'terrace', name: 'Terrace', x: 836, y: 310, zoom: 1.55 },
  { id: 'quay', name: 'Harbor', x: 836, y: 690, zoom: 1.5 },
]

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

function oval(ctx, x, y, rx, ry, fill, stroke = null, width = 1) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = width
    ctx.stroke()
  }
}

function line(ctx, x1, y1, x2, y2, color, width = 2) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
}

function glowPool(ctx, x, y, r, color, alpha = 0.45) {
  if (typeof ctx.createRadialGradient !== 'function') return
  const g = ctx.createRadialGradient(x, y, 1, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(255, 180, 60, 0)')
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fill()
  ctx.restore()
}

// Light falls just ahead of the keeper. The flame and its reflection
// share a clock, even when the player pauses on a particular step.
export function lanternLight(ctx, keeper) {
  const x = keeper.x + keeper.facing * 10
  const flicker = 0.9 + sin(keeper.time * 5.2) * 0.1
  ctx.save()
  ctx.translate(x, keeper.y)
  ctx.scale(1, 0.34)
  glowPool(ctx, 0, 0, 48, '#ffd36a', 0.78 * flicker)
  ctx.restore()
  glowPool(ctx, x, keeper.y - 19, 30, '#ffaf36', 0.62 * flicker)
}

export function resolveMood(env) {
  const pref = env.mood || 'auto'
  if (pref !== 'auto') return pref
  if (env.focusing) return 'golden'
  if (env.upkeepStage === 'misted') return 'dusk'
  if (env.day) return env.day.hour.mood
  if (env.festival) return 'night'
  return 'day'
}

export function resolveWeather(env) {
  const pref = env.weather || 'season'
  if (pref !== 'season') return pref
  return ['spring', 'summer', 'autumn', 'winter'][env.season || 0] || 'spring'
}

// Stateful interactive life + autonomous crowd AI controller for one open town visit.
export function createTownLife() {
  const ripples = [] // { x, y, born, maxR }
  const splashes = [] // { x, y, born, kind }
  const lanterns = [] // { x, y, born, color, drift }
  const petals = [] // { x, y, vx, vy, born, color }
  const fish = [] // { x, y, born, dir }
  const waves = new Map() // individual resident -> until time
  const pigeons = [
    { x: 742, y: 506, homeX: 742, homeY: 506, facing: 1, flying: false, lift: 0, vx: 0, vy: 0, timer: 0, coolUntil: 0 },
    { x: 786, y: 526, homeX: 786, homeY: 526, facing: -1, flying: false, lift: 0, vx: 0, vy: 0, timer: 0, coolUntil: 0 },
    { x: 896, y: 514, homeX: 896, homeY: 514, facing: -1, flying: false, lift: 0, vx: 0, vy: 0, timer: 0, coolUntil: 0 },
  ]
  // Autonomous strolling townsfolk who pick meaningful goals around the square.
  const agents = []
  let seed = 137
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  let catPetUntil = 0
  let catHoverUntil = 0
  let fireStokeUntil = 0
  let bellUntil = 0
  let fountainUntil = 0
  let sundialUntil = 0
  let cheerUntil = 0
  let stallBounce = { left: 0, right: 0 }
  let speakFocus = null // { x, y, until }
  let lastWake = { x: 0, y: 0, time: -10 }

  function goalPool(env, trip, hasTrade, buildingPlot) {
    const n = env?.n ?? 12
    const props = env?.profile?.props || []
    const goals = []
    if (n === 0) {
      return [
        { x: 748, y: 478, kind: 'survey', action: 'sketch', emote: 'sparkle' },
        { x: 924, y: 492, kind: 'survey', action: 'sketch', emote: '' },
        { x: 836, y: 516, kind: 'survey', action: 'idle', emote: 'sparkle' },
      ]
    }
    if (n < 3) {
      return [
        { x: 766, y: 506, kind: 'fire', action: 'idle', emote: 'sparkle' },
        { x: 904, y: 504, kind: 'fire', action: 'idle', emote: '' },
        { x: 1018, y: 560, kind: 'crates', action: 'hammer', emote: '' },
        { x: 642, y: 548, kind: 'meadow', action: 'carry', emote: '' },
      ]
    }
    // Market stalls, compass plaza, and quay overlook.
    goals.push(
      { x: 378, y: 562, kind: 'stall', action: 'idle', emote: 'sparkle' },
      { x: 590, y: 486, kind: 'stroll', action: 'idle', emote: '' },
      { x: 836, y: hasTrade ? 408 : 518, kind: 'plaza', action: 'idle', emote: '' },
      { x: 1054, y: 526, kind: 'stroll', action: 'idle', emote: '' },
      { x: hasTrade ? 568 : 720, y: 604, kind: 'quay', action: 'idle', emote: '' },
      { x: hasTrade ? 1100 : 954, y: 604, kind: 'quay', action: 'idle', emote: '' },
    )
    for (const [x, y] of [[446, 420], [498, 526], [598, 452], [1084, 442], [1186, 523], [1232, 414]]) {
      goals.push({ x, y, kind: 'stroll', action: 'idle', emote: '' })
    }
    if (n >= 12) {
      goals.push(
        { x: 1296, y: 560, kind: 'stall', action: 'idle', emote: 'sparkle' },
        { x: 806, y: 374, kind: 'fountain', action: 'idle', emote: 'wish' },
        { x: 868, y: 376, kind: 'fountain', action: 'idle', emote: 'heart' },
      )
    }
    for (const seat of plan.seats)
      goals.push({ x: seat.x, y: seat.y, seat, kind: 'bench', action: 'sit', emote: '' })
    if (props.includes('musician')) {
      const spot = propSpot(env.profile, 'musician')
      goals.push({ x: spot.x + 42, y: spot.y + 14, kind: 'bard', action: 'idle', emote: 'note' })
    }
    if (props.includes('cat') || n >= 24) {
      const spot = propSpot(env.profile, 'cat')
      goals.push({ x: spot.x + 34, y: Math.min(614, spot.y - 8), kind: 'cat', action: 'idle', emote: 'heart' })
    }
    if (props.includes('trees')) {
      const spot = propSpot(env.profile, 'trees')
      goals.push({ x: spot.x + 28, y: Math.min(606, spot.y + 16), kind: 'trees', action: 'idle', emote: 'sparkle' })
    }
    if (props.includes('sundial')) {
      const spot = propSpot(env.profile, 'sundial')
      goals.push({ x: spot.x - 30, y: Math.min(606, spot.y + 12), kind: 'sundial', action: 'idle', emote: 'sparkle' })
    }
    if (hasTrade && trip && trip.t > 5 && trip.t < 15.5) {
      goals.push(
        { x: Math.max(480, Math.min(625, trip.x - 60)), y: 610, kind: 'ship', action: 'wave', emote: 'sparkle' },
        { x: Math.max(1080, Math.min(1190, trip.x + 60)), y: 610, kind: 'ship', action: 'wave', emote: 'heart' },
      )
    }
    if (buildingPlot) {
      goals.push({
        x: Math.max(360, Math.min(1310, buildingPlot.x + (rand() < 0.5 ? -56 : 56))),
        y: Math.min(540, buildingPlot.y + 52),
        kind: 'watchBuild',
        action: 'idle',
        emote: 'sparkle',
      })
    }
    return goals
  }

  let plan, layout, visit, stage

  function occupy(a, point, gather) {
    const cell = plan.nearest(point, true, gather)
    cell.owner = a
    Object.assign(a, { cell, x: cell.x, y: cell.y, state: 'pause', target: null, next: null, path: [] })
  }

  function retire(a) {
    if (a.target) a.target.guest = null
    a.cell.owner = null
    a.cell = null
    a.next = null
    a.target = null
    a.path = []
    a.state = 'inside'
  }

  let attendance
  function ensureAgents(n, time, env, trip, hasTrade, buildingPlot) {
    const key = streetsKey(env, hasTrade)
    const jump = visit !== env.day?.visit || stage !== eraFor(n)
    const count = population(env)
    const fresh = layout !== key || jump
    if (!fresh && attendance === count) return
    if (fresh) {
      plan = streets(env, hasTrade)
      layout = key
      visit = env.day?.visit
      stage = eraFor(n)
      // A new work site or a moved prop only displaces people standing
      // in the way. Changing the time or era explicitly sets a new scene.
      if (jump) agents.length = 0
      else {
        if (agents.length > count) agents.length = count
        for (const a of agents) {
          if (!a.cell) continue
          occupy(a, a, false)
          a.stateUntil = time + rand()
          a.goal = null
        }
      }
    }
    attendance = count
    const pool = goalPool(env, trip, hasTrade, buildingPlot)
    for (let id = 0; id < Math.max(count, agents.length); id++) {
      const a = agents[id]
      if (id >= count) {
        if (a.cell) a.goHome = true
        continue
      }
      if (a?.cell) {
        a.goHome = false
        continue
      }
      const house = household(id)
      const home = doorstep(id)
      const friend = companion(id)
      const pair = n >= 3 && friend != null
      const leader = pair && friend < id ? agents[friend] : null
      const opening = env.day?.hour.mood === 'morning'
      const start = !fresh || (n >= 3 && opening && house % 3 === 0) ? home
        : pool[(house + Math.floor(house / pool.length) * 3) % pool.length]
      const g = leader?.cell || start
      const spread = start === home ? 0 : 1
      const walker = {
        id, home, friend: pair ? friend : null, outing: 0,
        speed: 40 + (house % 4) * 6,
        facing: g.x < 836 ? 1 : -1, variant: id % 6,
        stateUntil: leader?.stateUntil ?? time + (start === home ? 0.18 : 0.6 + rand() * 4.4),
        goal: start.seat ? null : start,
        carry: house % 5 === 0,
        emote: id % 9 === 0 ? start.emote || '' : '',
        emoteUntil: time + 1.6,
      }
      occupy(walker, {
        x: g.x + (leader ? 22 : (rand() - 0.5) * 144 * spread),
        y: g.y + (leader ? 0 : (rand() - 0.5) * 68 * spread),
      }, !leader && start !== home)
      agents[id] = walker
    }
  }

  function rest(a, time, goal) {
    if (a.target) a.target.guest = null
    a.target = null
    if (goal?.kind === 'home' && a.goHome) return retire(a)
    a.goal = goal
    a.state = 'pause'
    a.stateUntil = time + (goal?.action === 'sit' ? 6.5 : 2.8) + rand() * 3.8
    if (goal?.emote && rand() < 0.28) {
      a.emote = goal.emote
      a.emoteUntil = time + 2.6
    }
  }

  function leave(a, next, time, together = false) {
    const target = next.seat || plan.nearest(next, true, !together && next.kind !== 'home')
    if (!target || target.owner || target.guest) return false
    const path = plan.path(a.cell, target)
    if (!path.length) return false
    target.guest = a
    Object.assign(a, { target, goal: next, path, state: 'walk', emote: '', emoteUntil: 0, waiting: time })
    return true
  }

  function walk(a, dt, time) {
    const friend = agents[a.friend]
    const ahead = friend?.target && a.path.length + 2 < friend.path.length
    let remaining = a.speed * dt * (ahead ? 0.68 : 1)
    while (remaining > 0) {
      if (!a.next) {
        const next = a.path[0]
        if (!next || !plan.reserve(a.cell, next, a)) {
          // Yield first. If the way is still blocked, go round the queue.
          const wait = time - a.waiting
          if (wait > 2.2) rest(a, time, null)
          else if (wait > 0.35 && time >= (a.retry || 0)) {
            a.path = plan.path(a.cell, a.target)
            a.retry = time + 0.3
          }
          return
        }
        a.next = a.path.shift()
        if (a.x !== next.x) a.facing = next.x > a.x ? 1 : -1
      }
      const dx = a.next.x - a.x, dy = a.next.y - a.y
      const distance = Math.hypot(dx, dy)
      if (remaining < distance) {
        a.x += dx * remaining / distance
        a.y += dy * remaining / distance
        return
      }
      remaining -= distance
      plan.release(a.cell, a.next)
      a.cell = a.next
      a.next = null
      a.x = a.cell.x
      a.y = a.cell.y
      a.waiting = time
      if (a.cell === a.target) return rest(a, time, a.goal)
    }
  }

  function stepAgents(dt, time, env, trip, hasTrade, buildingPlot) {
    if (!env) return
    ensureAgents(env.n ?? 12, time, env, trip, hasTrade, buildingPlot)
    let pool
    for (const a of agents) {
      if (!a.cell) continue
      if (a.state === 'walk') {
        walk(a, dt, time)
        continue
      }
      if (a.goHome) {
        if (Math.hypot(a.x - a.home.x, a.y - a.home.y) < 48) retire(a)
        else if (time >= (a.retry || 0)) {
          a.retry = time + 0.6
          if (!leave(a, a.home, time)) {
            // The other gate may be closer if the crowd has filled the lane.
            const local = { ...a.home, x: a.x < 836 ? 458 : 1214 }
            if (Math.hypot(a.x - local.x, a.y - local.y) < 54) retire(a)
            else leave(a, local, time)
          }
        }
        continue
      }
      const friend = agents[a.friend]
      if (time < a.stateUntil || (friend && (a.id > friend.id || friend.state !== 'pause' || time < friend.stateUntil))) continue
      pool ||= goalPool(env, trip, hasTrade, buildingPlot)
      a.stateUntil = time + 0.5
      const next = env.n < 3 ? pool[Math.floor(rand() * pool.length)] : outing(a, pool, env, trip)
      a.outing++
      if (!leave(a, next, time) || !friend) continue
      // Book the neighboring place before the pair sets off. If one side
      // is blocked, wait together and try a different stop.
      if (!leave(friend, { ...next, x: a.target.x + 22, y: a.target.y }, time, true)) {
        rest(a, time, null)
        a.path = []
      }
    }
    // Pausing neighbors can chat. Only check adjacent paving stones,
    // and give each conversation time to end before the next starts.
    for (const a of agents) {
      if (a.state !== 'pause' || a.goal?.seat || time < (a.chatUntil || 0)) continue
      for (const link of a.cell.links) {
        const b = link.owner
        if (!b || b.state !== 'pause' || b.goal?.seat || time < (b.chatUntil || 0)) continue
        a.facing = b.x >= a.x ? 1 : -1
        b.facing = -a.facing
        a.chatUntil = b.chatUntil = time + 9 + rand() * 7
        if (rand() < 0.25) {
          a.emote = 'chat'
          a.emoteUntil = time + 1.7
        }
        break
      }
    }
  }

  function step(dt, time, env = null, trip = null, hasTrade = false, buildingPlot = null) {
    for (const bird of pigeons) {
      if (bird.flying) {
        bird.timer += dt
        bird.x += bird.vx * dt
        bird.y += bird.vy * dt
        bird.lift = Math.sin(Math.min(1, bird.timer / 2.2) * PI) * 110
        if (bird.timer >= 2.2) {
          bird.flying = false
          bird.lift = 0
          bird.timer = 0
          bird.x = Math.max(540, Math.min(1120, bird.homeX + (Math.random() - 0.5) * 90))
          bird.y = Math.max(460, Math.min(570, bird.homeY + (Math.random() - 0.5) * 45))
        }
      }
    }
    stepAgents(dt, time, env, trip, hasTrade, buildingPlot)
    while (ripples.length && time - ripples[0].born > 1.7) ripples.shift()
    while (splashes.length && time - splashes[0].born > 1.2) splashes.shift()
    while (fish.length && time - fish[0].born > 1.1) fish.shift()
    while (lanterns.length && time - lanterns[0].born > 14) lanterns.shift()
    while (petals.length && time - petals[0].born > 3.2) petals.shift()
  }

  function hover(x, y, time, env = null) {
    // Startle nearby resting pigeons gently when the cursor brushes past.
    for (const bird of pigeons) {
      if (bird.flying || time < bird.coolUntil) continue
      if (Math.hypot(x - bird.x, y - bird.y) < 42) {
        bird.flying = true
        bird.timer = 0.55
        bird.coolUntil = time + 3.0
        const a = Math.atan2(bird.y - y, bird.x - x) + (Math.random() - 0.5) * 0.8
        bird.vx = cos(a) * 85
        bird.vy = sin(a) * 32 - 18
        bird.facing = bird.vx >= 0 ? 1 : -1
      }
    }
    // Excite the harbor cat's tail when hovering near its basket.
    if (env && (env.profile?.props?.includes('cat') || env.n >= 24)) {
      const spot = propSpot(env.profile, 'cat')
      if (Math.hypot(x - spot.x, y - (spot.y - 8)) < 38) {
        catHoverUntil = time + 0.55
      }
    }
    // Leave soft water wakes as the cursor sweeps across the bay.
    if (y > 688 && y < 930 && Math.hypot(x - lastWake.x, y - lastWake.y) > 54 && time - lastWake.time > 0.14) {
      lastWake = { x, y, time }
      ripples.push({ x, y, born: time, maxR: 26 })
    }
  }

  function getCrowd(env, time, trip, hasTrade, mood, weather, buildingPlot = null) {
    const n = env?.n ?? 12
    ensureAgents(n, time, env, trip, hasTrade, buildingPlot)
    const night = mood === 'night' || mood === 'dusk' || env?.upkeepStage === 'misted'
    const rain = weather === 'rain'
    const cheering = cheerUntil > time
    const speak = speakFocus && speakFocus.until > time ? speakFocus : null
    const shipNear = hasTrade && trip && trip.t > 5.5 && trip.t < 15.5
    const list = []
    const push = (entry) => {
      list.push({
        ...entry,
        action: (waves.get(entry.waveId) || 0) > time ? 'wave' : entry.action,
        height: entry.height || 38 + (entry.y - 340) * 0.084 + (entry.variant % 3) * 1.35,
      })
    }
    // Grounded shopkeepers & artisans anchor the square.
    const quiet = env?.scenes?.some((s) => s.kind === 'watch')
    const morning = env.day?.hour.mood === 'morning'
    const west = stallOpening(env, 'left'), east = stallOpening(env, 'right')
    if (!quiet && n >= 3 && (morning || west)) push({ waveId: 'west', x: 399, y: 543, facing: -1,
      action: west < 1 ? 'hammer' : 'sell', variant: 3, time, umbrella: false })
    if (!quiet && n >= 12 && (morning || east)) {
      push({ waveId: 'east', x: 1268, y: 545, facing: 1, action: east < 1 ? 'hammer' : 'sell', variant: 1, time: time + 0.73, umbrella: false })
      push({ waveId: 'dock', x: 1130, y: 603, facing: -1, action: 'hammer', variant: 0, time, umbrella: false })
    }
    for (const a of agents) {
      if (!a.cell) continue
      let action = a.state === 'pause' ? a.goal?.action || 'idle' : 'idle'
      if (a.next) action = a.carry && a.goal?.kind === 'stall' ? 'carry' : 'walk'
      let facing = a.facing
      let emote = a.emoteUntil > time ? a.emote : ''
      let emoteAlpha = a.emoteUntil > time ? Math.min(1, (a.emoteUntil - time) * 0.9) : 0
      if ((waves.get(a.id) || 0) > time) {
        emote = 'heart'
        emoteAlpha = 0.9
      } else if (cheering && action !== 'sit' && a.x > 360 && a.x < 1300) {
        action = 'cheer'
        emote = a.id % 2 ? 'sparkle' : 'heart'
        emoteAlpha = 0.9
      } else if (shipNear && a.y > 570 && Math.abs(a.x - trip.x) < 300 && action === 'idle') {
        facing = trip.x >= a.x ? 1 : -1
        action = 'wave'
      } else if (night && (action === 'walk' || action === 'idle') && a.id % 3 === 0) {
        action = 'lantern'
      }
      if (speak && action === 'idle' && Math.hypot(a.x - speak.x, a.y - speak.y) < 250) {
        facing = speak.x >= a.x ? 1 : -1
      }
      push({
        waveId: a.id,
        walking: !!a.next,
        friend: a.friend,
        destination: a.goal?.kind,
        x: a.x + (a.goal?.seat ? 0 : sin(a.id * 14) * 3),
        y: a.y + (a.goal?.seat ? 0 : sin(a.id * 8) * 2),
        facing,
        action,
        variant: a.variant,
        time: time + a.id * 0.37,
        umbrella: rain && !(a.state === 'pause' && a.goal?.seat?.shelter) &&
          ['walk', 'idle', 'lantern', 'sit'].includes(action),
        emote,
        emoteAlpha,
      })
    }
    return list.sort((a, b) => a.y - b.y)
  }

  return {
    step,
    hover,
    getCrowd,
    agents,
    pigeons,
    ripples,
    splashes,
    lanterns,
    petals,
    fish,
    isCatPetted: (time) => Math.max(0, (catPetUntil - time) / 2.4),
    isCatExcited: (time) => catHoverUntil > time,
    isFireStoked: (time) => Math.max(0, (fireStokeUntil - time) / 2.8),
    isBellRinging: (time) => Math.max(0, (bellUntil - time) / 2.0),
    isFountainSplashing: (time) => Math.max(0, (fountainUntil - time) / 1.6),
    isSundialChiming: (time) => Math.max(0, (sundialUntil - time) / 1.8),
    isCheering: (time) => cheerUntil > time,
    isWaving: (id, time) => (waves.get(id) || 0) > time,
    stallBounceAt: (side, time) => Math.max(0, (stallBounce[side] - time) / 0.55),
    speakAt: (time) => (speakFocus && speakFocus.until > time ? speakFocus : null),
    petCat(time) {
      catPetUntil = time + 2.4
    },
    stokeFire(time) {
      fireStokeUntil = time + 2.8
      lanterns.push({ x: 836, y: 452, born: time, color: '#ffae3c', drift: (Math.random() - 0.5) * 28 })
    },
    ringBell(time) {
      bellUntil = time + 2.0
      this.scatterBirds()
    },
    tossCoin(time) {
      fountainUntil = time + 1.6
      splashes.push({ x: 836, y: 318, born: time, kind: 'fountain' })
    },
    chimeSundial(time) {
      sundialUntil = time + 1.8
    },
    burstPetals(x, y, time) {
      const colors = ['#ffb5ce', '#ffe4ef', '#ffd57a', '#ff98bc']
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU + Math.random() * 0.4
        petals.push({
          x: x + cos(a) * 14,
          y: y - 34 + sin(a) * 8,
          vx: cos(a) * (24 + Math.random() * 28),
          vy: -18 - Math.random() * 22,
          born: time,
          color: colors[k % colors.length],
        })
      }
    },
    splashWater(x, y, time) {
      ripples.push({ x, y, born: time, maxR: 58 })
      if (Math.random() < 0.42) fish.push({ x, y, born: time, dir: Math.random() < 0.5 ? -1 : 1 })
    },
    releaseLantern(x, y, time) {
      const colors = ['#ff9c38', '#f46786', '#72f6d6', '#ffd257']
      lanterns.push({
        x,
        y,
        born: time,
        color: colors[lanterns.length % colors.length],
        drift: (Math.random() - 0.5) * 32,
      })
    },
    bounceStall(side, time) {
      stallBounce[side] = time + 0.55
    },
    wavePerson(id, x, y, time) {
      waves.set(id, time + 2.6)
      speakFocus = { x, y, until: time + 3.2 }
    },
    celebrate(time) {
      cheerUntil = time + 4.5
      for (let k = 0; k < 4; k++)
        this.releaseLantern(540 + k * 195, 420 + (k % 2) * 40, time + k * 0.15)
    },
    scatterBirds() {
      for (const bird of pigeons) {
        if (bird.flying) continue
        bird.flying = true
        bird.timer = 0
        const a = Math.random() * TAU
        bird.vx = cos(a) * (90 + Math.random() * 65)
        bird.vy = sin(a) * 35 - 25
        bird.facing = bird.vx >= 0 ? 1 : -1
      }
    },
  }
}

// Flat ground decals painted beneath all standing architecture, props, and actors.
export function drawGroundDecals(ctx, env, time) {
  if ((env.n || 0) === 0) {
    // Faint blueprint shimmer on the upper terrace.
    ctx.save()
    ctx.globalAlpha = 0.28 + 0.16 * sin(time * 1.6)
    ctx.strokeStyle = '#fff3be'
    ctx.setLineDash([7, 6])
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.ellipse(836, 336, 138, 34, 0, 0, TAU)
    ctx.stroke()
    ctx.restore()
  }
}

// Collect every stage prop and wildlife figure as an individually depth-sorted
// drawable so characters and objects naturally pass in front of or behind each
// other by ground/waterline y (2.5D painter's order).
export function collectStageDrawables(env, life, time, mood) {
  const { n, name, profile, errands = [], envoys = [], pennants = [], openTasks = [] } = env
  const night = mood === 'night' || mood === 'dusk'
  const ground = []
  const air = []
  const addGround = (z, kind, draw) => ground.push({ z, kind, draw })
  const addAir = (kind, draw) => air.push({ kind, draw })

  // Open Land (n === 0): surveyor stakes split back/middle/front so pioneers stand inside the twine.
  if (n === 0) {
    addGround(444, 'stakes-back', (ctx) => {
      ctx.save()
      ctx.strokeStyle = '#efe0b4'
      ctx.lineWidth = 1.6
      line(ctx, 718, 428, 956, 428, '#efe0b4', 1.6)
      for (const [sx, sy] of [
        [718, 444],
        [956, 444],
      ]) {
        line(ctx, sx, sy, sx, sy - 24, '#6d4425', 4.5)
        line(ctx, sx - 1, sy, sx - 1, sy - 24, '#b87d45', 1.6)
        oval(ctx, sx, sy - 25, 4, 2.8, '#e85545')
      }
      ctx.restore()
    })
    addGround(480, 'stakes', (ctx, _images, hits) => {
      // Side surveyor lines and unlit stone fire ring awaiting the first task.
      line(ctx, 718, 428, 748, 504, '#efe0b4', 1.6)
      line(ctx, 956, 428, 924, 504, '#efe0b4', 1.6)
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU
        oval(ctx, 836 + cos(a) * 16, 480 + sin(a) * 7, 4.2, 2.8, '#8c8a83', '#3a3430', 0.8)
      }
      hits.push({ kind: 'stakes', x: 836, y: 480, r: 68, label: 'Surveyor stakes' })
    })
    addGround(520, 'stakes-front', (ctx) => {
      ctx.save()
      line(ctx, 748, 504, 924, 504, '#efe0b4', 1.6)
      for (const [sx, sy] of [
        [748, 520],
        [924, 520],
      ]) {
        line(ctx, sx, sy, sx, sy - 24, '#6d4425', 4.5)
        line(ctx, sx - 1, sy, sx - 1, sy - 24, '#b87d45', 1.6)
        oval(ctx, sx, sy - 25, 4, 2.8, '#e85545')
      }
      ctx.restore()
    })
  }

  // Camp (n = 1..2): pioneer canvas tents on the upper terrace & crackling campfire.
  if (n >= 1 && n < 3) {
    const tents = n === 1 ? [[836, 336, 1]] : [[748, 338, 0.96], [924, 334, 1.04]]
    for (const [tx, ty, s] of tents) {
      addGround(ty, 'tent', (ctx) => {
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(s, s)
        oval(ctx, 4, 5, 58, 12, '#1d2b2244')
        ctx.fillStyle = '#e7d9b8'
        ctx.strokeStyle = '#483428'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(-48, 0)
        ctx.lineTo(0, -64)
        ctx.lineTo(48, 0)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = '#faf0d6'
        ctx.beginPath()
        ctx.moveTo(-46, -1)
        ctx.lineTo(0, -62)
        ctx.lineTo(-4, -1)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = '#332528'
        ctx.beginPath()
        ctx.moveTo(-10, 0)
        ctx.lineTo(0, -34)
        ctx.lineTo(12, 0)
        ctx.closePath()
        ctx.fill()
        line(ctx, 0, -64, 0, -82, '#5a3820', 2.4)
        ctx.fillStyle = profile.color || '#c9453b'
        ctx.beginPath()
        ctx.moveTo(0, -81)
        ctx.lineTo(22, -75 + sin(time * 3.8 + tx) * 2.5)
        ctx.lineTo(0, -70)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      })
    }
    addGround(492, 'campfire', (ctx, _images, hits) => {
      campfire(ctx, { x: 836, y: 492, time, stoked: life ? life.isFireStoked(time) : 0, night })
      hits.push({ kind: 'campfire', x: 836, y: 484, r: 44, label: 'Stoke campfire' })
    })
  }

  // Hand-painted wooden town signpost for Camp & Village.
  if (n >= 1 && n < 12) {
    const sx = 248,
      sy = 516
    addGround(sy, 'signpost', (ctx, _images, hits) => {
      oval(ctx, sx, sy + 2, 16, 4.5, '#19263440')
      line(ctx, sx, sy, sx, sy - 64, '#4e2e19', 6.5)
      line(ctx, sx - 1, sy, sx - 1, sy - 64, '#9a6537', 2.2)
      ctx.save()
      ctx.translate(sx, sy - 50)
      ctx.fillStyle = '#d7b278'
      ctx.strokeStyle = '#4e2e19'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(-44, -13)
      ctx.lineTo(36, -13)
      ctx.lineTo(48, 0)
      ctx.lineTo(36, 13)
      ctx.lineTo(-44, 13)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#3c2414'
      ctx.font = '700 11px Georgia, serif'
      ctx.textAlign = 'center'
      ctx.fillText((name || 'Camp').slice(0, 11), -2, 4)
      ctx.restore()
      hits.push({ kind: 'noticeboard', x: sx, y: sy - 38, r: 46, label: 'Town notice board' })
    })
  }

  // Village (n = 3..11): swaying overhead village bunting between upper cottages.
  if (n >= 3 && n < 12) {
    addGround(446, 'village-bunting', (ctx) => {
      const colors = ['#d9534f', '#f0b84c', '#3c8d8a', '#f7edd2']
      ctx.save()
      ctx.strokeStyle = '#6c4932'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(220, 405)
      ctx.quadraticCurveTo(340, 444 + sin(time * 2) * 3, 456, 412)
      ctx.stroke()
      for (let k = 1; k <= 6; k++) {
        const t = k / 7
        const bx = 220 + (456 - 220) * t
        const by = 405 + (412 - 405) * t + 4 * t * (1 - t) * (36 + sin(time * 2) * 3)
        ctx.fillStyle = colors[k % colors.length]
        ctx.beginPath()
        ctx.moveTo(bx - 6, by)
        ctx.lineTo(bx + 6, by + 1)
        ctx.lineTo(bx + sin(time * 3.5 + k) * 2.5, by + 15)
        ctx.closePath()
        ctx.fill()
      }
      ctx.restore()
    })
  }

  // Town+ (n >= 12): Ornate Plaza Notice Board showing live open tasks!
  if (n >= 12) {
    const bx = 224,
      by = 532
    addGround(by, 'noticeboard', (ctx, _images, hits) => {
      oval(ctx, bx, by + 3, 30, 7, '#16243644')
      line(ctx, bx - 22, by, bx - 22, by - 64, '#4c2c18', 5.5)
      line(ctx, bx + 22, by, bx + 22, by - 64, '#4c2c18', 5.5)
      ctx.fillStyle = '#734525'
      ctx.strokeStyle = '#331d10'
      ctx.lineWidth = 2.2
      ctx.fillRect(bx - 28, by - 62, 56, 38)
      ctx.strokeRect(bx - 28, by - 62, 56, 38)
      ctx.fillStyle = '#9b5c31'
      ctx.beginPath()
      ctx.moveTo(bx - 34, by - 60)
      ctx.lineTo(bx, by - 73)
      ctx.lineTo(bx + 34, by - 60)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      const slips = Math.min(3, Math.max(1, openTasks.length))
      for (let k = 0; k < slips; k++) {
        const px = bx - 20 + k * 15
        const py = by - 55 + (k % 2) * 5
        ctx.fillStyle = openTasks.length ? '#fff2cf' : '#cfe9db'
        ctx.fillRect(px, py, 12, 16)
        oval(ctx, px + 6, py + 1.5, 2, 2, openTasks.length ? '#cc483a' : '#2e8c68')
      }
      if (openTasks.length) {
        oval(ctx, bx + 28, by - 64, 11, 11, '#d4453a', '#ffe3a3', 1.6)
        ctx.fillStyle = '#fff7e0'
        ctx.font = '700 11px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(String(Math.min(99, openTasks.length)), bx + 28, by - 60)
      }
      hits.push({ kind: 'noticeboard', x: bx, y: by - 40, r: 46, label: 'Town notice board' })
    })
  }

  // Harbor Bell post on the right seawall (Village+).
  if (n >= 3) {
    const hx = 1228,
      hy = 596
    addGround(hy, 'bell', (ctx, _images, hits) => {
      const ring = life ? life.isBellRinging(time) : 0
      const swing = ring ? sin(time * 28) * 0.42 * ring : sin(time * 1.4) * 0.03
      oval(ctx, hx, hy + 2, 18, 4.5, '#13253844')
      line(ctx, hx - 10, hy, hx - 10, hy - 54, '#4c2e1c', 5)
      line(ctx, hx + 10, hy, hx + 10, hy - 54, '#4c2e1c', 5)
      line(ctx, hx - 15, hy - 54, hx + 15, hy - 54, '#6e4226', 6)
      ctx.save()
      ctx.translate(hx, hy - 51)
      ctx.rotate(swing)
      ctx.fillStyle = '#e8bd56'
      ctx.strokeStyle = '#5c3c16'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(-7, 2)
      ctx.quadraticCurveTo(-9, 14, -11, 17)
      ctx.lineTo(11, 17)
      ctx.quadraticCurveTo(9, 14, 7, 2)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      oval(ctx, 0, 18, 2.5, 2.5, '#7c5319')
      ctx.restore()
      if (ring > 0) {
        ctx.save()
        ctx.strokeStyle = `rgba(255, 232, 152, ${ring * 0.85})`
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.arc(hx, hy - 40, 14 + (1 - ring) * 44, 0, TAU)
        ctx.stroke()
        ctx.restore()
      }
      hits.push({ kind: 'bell', x: hx, y: hy - 34, r: 38, label: 'Ring harbor bell' })
    })
  }

  // Commissioned Promenade Benches (sorted at by - 0.5 so sitters at by sit on the seat).
  if (profile.props.includes('benches')) {
    for (const { x: bx, y: by } of benches(profile)) {
      addGround(by - 0.5, 'bench', (ctx) => {
        oval(ctx, bx, by + 3, 30, 5.5, '#16253844')
        ctx.fillStyle = '#8b532c'
        ctx.strokeStyle = '#3a2012'
        ctx.lineWidth = 1.6
        ctx.fillRect(bx - 26, by - 16, 52, 7)
        ctx.strokeRect(bx - 26, by - 16, 52, 7)
        ctx.fillStyle = '#b47441'
        ctx.fillRect(bx - 28, by - 8, 56, 6)
        ctx.strokeRect(bx - 28, by - 8, 56, 6)
        line(ctx, bx - 22, by - 2, bx - 22, by + 3, '#3a2012', 3)
        line(ctx, bx + 22, by - 2, bx + 22, by + 3, '#3a2012', 3)
      })
    }
  }

  // Commissioned Courtyard Blossom Trees in terracotta urns.
  if (profile.props.includes('trees')) {
    const spot = propSpot(profile, 'trees')
    const tx = spot.x,
      ty = spot.y
    addGround(ty, 'trees', (ctx, _images, hits) => {
      const sway = sin(time * 1.9 + spot.x) * 2.2
      oval(ctx, tx, ty + 3, 24, 6.5, '#16253844')
      ctx.fillStyle = '#bd5e38'
      ctx.strokeStyle = '#472318'
      ctx.lineWidth = 1.7
      ctx.beginPath()
      ctx.moveTo(tx - 13, ty - 16)
      ctx.lineTo(tx + 13, ty - 16)
      ctx.lineTo(tx + 9, ty + 1)
      ctx.lineTo(tx - 9, ty + 1)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#d97a4e'
      ctx.fillRect(tx - 15, ty - 20, 30, 5)
      ctx.strokeRect(tx - 15, ty - 20, 30, 5)
      line(ctx, tx, ty - 18, tx + sway * 0.4, ty - 42, '#5a361e', 5.5)
      line(ctx, tx, ty - 34, tx - 10 + sway * 0.6, ty - 46, '#5a361e', 3)
      line(ctx, tx, ty - 34, tx + 11 + sway * 0.6, ty - 47, '#5a361e', 3)
      oval(ctx, tx - 12 + sway, ty - 48, 15, 12, '#3d8b58', '#1e4234', 1.2)
      oval(ctx, tx + 12 + sway, ty - 49, 14, 11.5, '#4aa164', '#1e4234', 1.2)
      oval(ctx, tx + sway, ty - 58, 18, 13.5, '#f9a8c4', '#7a334e', 1.2)
      oval(ctx, tx - 6 + sway, ty - 61, 10, 7.5, '#ffd7e6')
      oval(ctx, tx + 9 + sway, ty - 51, 4, 4, '#ffd052')
      oval(ctx, tx - 11 + sway, ty - 48, 3.8, 3.8, '#ffe278')
      hits.push({ kind: 'trees', x: tx, y: ty - 34, r: 36, label: 'Shake blossom trees' })
    })
  }

  // Commissioned Brass Sundial tracking true local sunlight.
  if (profile.props.includes('sundial')) {
    const spot = propSpot(profile, 'sundial')
    const sx = spot.x,
      sy = spot.y
    addGround(sy, 'sundial', (ctx, _images, hits) => {
      const chime = life ? life.isSundialChiming(time) : 0
      oval(ctx, sx, sy + 2, 20, 5.5, '#16253844')
      ctx.fillStyle = '#e7dec8'
      ctx.strokeStyle = '#53473a'
      ctx.lineWidth = 1.6
      ctx.fillRect(sx - 12, sy - 6, 24, 7)
      ctx.strokeRect(sx - 12, sy - 6, 24, 7)
      ctx.fillRect(sx - 7, sy - 30, 14, 24)
      ctx.strokeRect(sx - 7, sy - 30, 14, 24)
      oval(ctx, sx, sy - 32, 16, 7.2, '#e5b752', '#5b3c14', 1.6)
      oval(ctx, sx, sy - 32.5, 11.5, 4.6, '#fff0b3')
      const now = new Date()
      const frac = ((now.getHours() + now.getMinutes() / 60) / 24) * TAU - PI / 2
      line(ctx, sx, sy - 32.5, sx + cos(frac) * 11, sy - 32.5 + sin(frac) * 4.2, '#5a3b14aa', 2)
      ctx.fillStyle = '#b97e24'
      ctx.beginPath()
      ctx.moveTo(sx - 1, sy - 32)
      ctx.lineTo(sx + 5, sy - 46)
      ctx.lineTo(sx + 4, sy - 32)
      ctx.closePath()
      ctx.fill()
      if (chime > 0 || night) {
        glowPool(ctx, sx, sy - 34, chime ? 48 : 28, 'rgba(255, 224, 128, 0.85)', chime ? chime * 0.6 : 0.25)
      }
      hits.push({ kind: 'sundial', x: sx, y: sy - 24, r: 32, label: 'Read brass sundial' })
    })
  }

  // Commissioned Harbor Teahouse Gazebo split into rear deck (gy - 2) and front
  // pillars + roof canopy (gy + 10) so townsfolk truly shelter under the eaves!
  if (profile.props.includes('gazebo')) {
    const spot = propSpot(profile, 'gazebo')
    const gx = spot.x,
      gy = spot.y
    addGround(gy - 2, 'gazebo-back', (ctx) => {
      oval(ctx, gx, gy + 5, 46, 12, '#13253848')
      oval(ctx, gx, gy, 42, 10, '#a66b3a', '#442616', 1.8)
      for (const dx of [-16, 16]) {
        line(ctx, gx + dx, gy - 4, gx + dx, gy - 46, '#4f2c1a', 3.8)
        line(ctx, gx + dx - 1, gy - 4, gx + dx - 1, gy - 46, '#844e2e', 1.2)
      }
      oval(ctx, gx, gy - 11, 12, 4.5, '#7a4526', '#331c10', 1.3)
      oval(ctx, gx - 4, gy - 13, 2.5, 2.2, '#f4f8f5')
      oval(ctx, gx + 4, gy - 12.5, 2.5, 2.2, '#f4f8f5')
    })
    addGround(gy + 10, 'gazebo-roof', (ctx, _images, hits) => {
      for (const dx of [-30, 30]) {
        line(ctx, gx + dx, gy + 2, gx + dx, gy - 44, '#5c331e', 4.2)
        line(ctx, gx + dx - 1, gy + 2, gx + dx - 1, gy - 44, '#9a5d37', 1.4)
      }
      ctx.fillStyle = '#257678'
      ctx.strokeStyle = '#183842'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(gx - 48, gy - 43)
      ctx.quadraticCurveTo(gx - 18, gy - 54, gx, gy - 72)
      ctx.quadraticCurveTo(gx + 18, gy - 54, gx + 48, gy - 43)
      ctx.quadraticCurveTo(gx, gy - 36, gx - 48, gy - 43)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      oval(ctx, gx, gy - 74, 4, 4, '#ffd770', '#5b3c14', 1)
      const lSway = sin(time * 2.2 + gx) * 2
      line(ctx, gx, gy - 44, gx + lSway, gy - 33, '#442616', 1.4)
      oval(ctx, gx + lSway, gy - 29, 5.2, 6.2, '#ffcf6a', '#6b3e17', 1.1)
      glowPool(ctx, gx + lSway, gy - 29, night ? 72 : 34, 'rgba(255, 206, 108, 0.85)', night ? 0.52 : 0.22)
      // Hit covers roof & hanging lantern so villagers seated underneath stay clickable.
      hits.push({ kind: 'gazebo', x: gx, y: gy - 50, r: 30, label: 'Harbor teahouse gazebo' })
    })
  }

  // Commissioned Brass Harbor Lamps (spaced clear of the Dock Crane and Festival Arch).
  const hasLamps = profile.props.includes('lamps') || n >= 24
  if (hasLamps) {
    const posts = profile.props.includes('lamps')
      ? [316, 614, 1076, 1356]
      : [468, 1204]
    for (const lx of posts) {
      const ly = 603
      addGround(ly, 'lamp', (ctx) => {
        line(ctx, lx, ly, lx, ly - 58, '#293545', 4.2)
        line(ctx, lx - 1, ly, lx - 1, ly - 58, '#6a7f91', 1.2)
        oval(ctx, lx, ly - 62, 6.2, 7.6, night ? '#fff2b0' : '#ffdf88', '#4c3820', 1.4)
        if (night || env.upkeepStage === 'misted' || env.upkeepStage === 'fading') {
          glowPool(ctx, lx, ly - 62, night ? 78 : 52, 'rgba(255, 212, 108, 0.9)', night ? 0.56 : 0.34)
          glowPool(ctx, lx, 718, 42, 'rgba(255, 208, 104, 0.55)', night ? 0.36 : 0.16)
        }
      })
    }
  }

  // Emberhold Souvenir: Warm Harbor Braziers flanking the central quay steps.
  if (env.souvenirs?.includes('hearth') && n >= 3) {
    for (const bx of [796, 876]) {
      const by = 604
      addGround(by, 'brazier', (ctx) => {
        ctx.fillStyle = '#3c3c44'
        ctx.strokeStyle = '#1b1d26'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(bx - 12, by - 14)
        ctx.lineTo(bx + 12, by - 14)
        ctx.lineTo(bx + 7, by)
        ctx.lineTo(bx - 7, by)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        const f = 8 + sin(time * 9 + bx) * 2.5
        oval(ctx, bx, by - 17, 7, f * 0.65, '#ff8d2c')
        oval(ctx, bx, by - 17, 3.6, f * 0.4, '#fff1a6')
        glowPool(ctx, bx, by - 18, night ? 56 : 32, 'rgba(255, 174, 72, 0.75)', night ? 0.44 : 0.2)
      })
    }
  }

  // Commissioned Guild Banner Walk + Brass Civic Plaque (opens City Scrapbook).
  const pennantSpots = []
  if (profile.props.includes('monument')) {
    pennantSpots.push({ x: 642, y: 400, color: profile.color || '#286093', title: name })
    pennantSpots.push({ x: 1030, y: 400, color: profile.color || '#286093', title: name })
    const px = 836,
      py = 408
    addGround(py, 'scrapbook', (ctx, _images, hits) => {
      oval(ctx, px, py + 2, 18, 4.5, '#16253844')
      ctx.fillStyle = '#d9b054'
      ctx.strokeStyle = '#4e3315'
      ctx.lineWidth = 1.8
      ctx.fillRect(px - 15, py - 24, 30, 20)
      ctx.strokeRect(px - 15, py - 24, 30, 20)
      line(ctx, px - 9, py - 17, px + 9, py - 17, '#5a3b14', 1.6)
      line(ctx, px - 7, py - 12, px + 7, py - 12, '#5a3b14', 1.4)
      hits.push({ kind: 'scrapbook', x: px, y: py - 14, r: 30, label: 'Open City Scrapbook' })
    })
  }
  pennants.slice(0, 4).forEach((p, idx) => {
    const xs = [558, 1114, 496, 1176]
    pennantSpots.push({ x: xs[idx], y: 404, color: profile.color || '#d69738', title: p.title, id: p.id })
  })
  for (const flag of pennantSpots) {
    addGround(flag.y, 'pennant', (ctx, _images, hits) => {
      line(ctx, flag.x, flag.y, flag.x, flag.y - 68, '#5a361e', 3.4)
      oval(ctx, flag.x, flag.y - 70, 3.6, 3.6, '#ffd872')
      const wave = sin(time * 3.4 + flag.x * 0.03) * 3.5
      ctx.fillStyle = flag.color
      ctx.strokeStyle = '#1b2634'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(flag.x + 1, flag.y - 67)
      ctx.lineTo(flag.x + 32, flag.y - 62 + wave)
      ctx.lineTo(flag.x + 25, flag.y - 54 + wave * 0.7)
      ctx.lineTo(flag.x + 32, flag.y - 46 + wave)
      ctx.lineTo(flag.x + 1, flag.y - 44)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      if (flag.id) {
        hits.push({ kind: 'pennant', x: flag.x + 12, y: flag.y - 48, r: 32, pennant: flag })
      }
    })
  }

  // Physical Git Errand props on the quay (spaced clear of arch, crane, bell, and benches).
  for (const err of errands) {
    const pos = errandSlots[err.kind]
    if (!pos) continue
    const [ex, ey] = pos
    addGround(ey, 'errand', (ctx, _images, hits) => {
      const pulse = 0.55 + 0.45 * sin(time * 3.2 + ex)
      glowPool(ctx, ex, ey - 14, 34, 'rgba(255, 212, 108, 0.75)', 0.28 * pulse)
      if (err.kind === 'loose') {
        ctx.fillStyle = '#9c6036'
        ctx.strokeStyle = '#3a2214'
        ctx.lineWidth = 1.8
        ctx.fillRect(ex - 16, ey - 22, 22, 22)
        ctx.strokeRect(ex - 16, ey - 22, 22, 22)
        ctx.fillStyle = '#b97744'
        ctx.fillRect(ex - 6, ey - 38, 20, 18)
        ctx.strokeRect(ex - 6, ey - 38, 20, 18)
        line(ctx, ex - 16, ey - 22, ex + 6, ey, '#3a2214', 1.4)
      } else if (err.kind === 'unsent') {
        line(ctx, ex, ey, ex, ey - 36, '#4f2f19', 4)
        oval(ctx, ex + 8, ey - 18, 12, 14, '#a66b3a', '#3d2213', 1.8)
        oval(ctx, ex + 8, ey - 20, 4.5, 4.5, '#d43f35', '#ffd884', 1.2)
      } else if (err.kind === 'idle') {
        line(ctx, ex - 16, ey, ex + 6, ey - 38, '#a66d38', 5)
        line(ctx, ex - 6, ey, ex + 16, ey - 36, '#c88c4b', 5)
        line(ctx, ex - 12, ey - 10, ex + 12, ey - 20, '#5a361a', 3.2)
      } else if (err.kind === 'beacon') {
        ctx.fillStyle = '#536270'
        ctx.strokeStyle = '#1e2832'
        ctx.lineWidth = 1.8
        ctx.beginPath()
        ctx.moveTo(ex - 12, ey)
        ctx.lineTo(ex - 8, ey - 30)
        ctx.lineTo(ex + 8, ey - 30)
        ctx.lineTo(ex + 12, ey)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        oval(ctx, ex, ey - 34, 9, 4, '#2a3642', '#9fb4c4', 1.2)
      } else if (err.kind === 'behind') {
        oval(ctx, ex, ey - 4, 14, 6, '#c8a062', '#52381c', 1.6)
        oval(ctx, ex, ey - 8, 10, 4.5, '#dfc084', '#52381c', 1.4)
        line(ctx, ex + 10, ey - 4, ex + 10, ey - 36, '#4c2c18', 3)
        ctx.fillStyle = '#4f96d6'
        ctx.beginPath()
        ctx.moveTo(ex + 10, ey - 36)
        ctx.lineTo(ex + 28, ey - 30)
        ctx.lineTo(ex + 10, ey - 24)
        ctx.closePath()
        ctx.fill()
      }
      hits.push({ kind: 'errand', x: ex, y: ey - 18, r: 34, errand: err })
    })
  }

  // Live T3 Agent Sessions: Courier Lantern Post clear of the right market stall.
  if (envoys.length) {
    const cx = 1238,
      cy = 494
    const returned = envoys.find((e) => e.yours)
    const active = returned || envoys[0]
    addGround(cy, 'envoy', (ctx, _images, hits) => {
      const bob = sin(time * 3.4) * 3
      line(ctx, cx, cy, cx, cy - 58, '#4a2e1b', 4.5)
      line(ctx, cx, cy - 54, cx - 18, cy - 54, '#4a2e1b', 3.5)
      if (returned) {
        glowPool(ctx, cx - 18, cy - 38 + bob, 44, 'rgba(134, 247, 208, 0.9)', 0.55)
        ctx.fillStyle = '#fff1cc'
        ctx.strokeStyle = '#6c451e'
        ctx.lineWidth = 1.8
        ctx.fillRect(cx - 32, cy - 48 + bob, 28, 20)
        ctx.strokeRect(cx - 32, cy - 48 + bob, 28, 20)
        oval(ctx, cx - 18, cy - 38 + bob, 4.5, 4.5, '#cc3d35', '#ffe194', 1.2)
      } else {
        glowPool(ctx, cx - 18, cy - 40, 38, 'rgba(122, 224, 255, 0.85)', 0.4 + 0.15 * sin(time * 4))
        oval(ctx, cx - 18, cy - 42, 7.5, 9, '#a6f4ff', '#275269', 1.6)
      }
      hits.push({ kind: 'envoy', x: cx - 12, y: cy - 34, r: 40, envoy: active })
    })
  }

  // Harbor Cat (commissioned, or visits mature cities n >= 24).
  if (profile.props.includes('cat') || n >= 24) {
    const spot = propSpot(profile, 'cat')
    const cx = spot.x,
      cy = spot.y
    addGround(cy, 'cat', (ctx, _images, hits) => {
      const petted = life ? Math.max(life.isCatPetted(time), life.isCatExcited(time) ? 0.35 : 0) : 0
      cat(ctx, { x: cx, y: cy, time, petted, scale: 1.05 })
      hits.push({ kind: 'cat', x: cx, y: cy - 8, r: 30, label: 'Pet harbor cat' })
    })
  }

  // Commissioned Square Lute Player.
  if (profile.props.includes('musician')) {
    const spot = propSpot(profile, 'musician')
    const mx = spot.x,
      my = spot.y
    addGround(my, 'musician', (ctx, _images, hits) => {
      person(ctx, { x: mx, y: my, height: 42, facing: mx > 836 ? -1 : 1, variant: 4, time, action: 'play' })
      hits.push({ kind: 'musician', x: mx, y: my - 22, r: 32, label: 'Listen to the bard' })
    })
  }

  // Plaza Pigeons (Village+): grounded doves Y-sort on the cobbles; startled
  // flying doves soar in the overhead air layer above stalls and heads!
  if (n >= 3 && life?.pigeons) {
    for (const bird of life.pigeons) {
      if (bird.flying) {
        addAir('pigeon-flying', (ctx) => {
          pigeon(ctx, {
            x: bird.x,
            y: bird.y,
            time: time + bird.homeX * 0.01,
            facing: bird.facing,
            flying: true,
            lift: bird.lift,
          })
        })
      } else {
        addGround(bird.y, 'pigeon', (ctx, _images, hits) => {
          pigeon(ctx, {
            x: bird.x,
            y: bird.y,
            time: time + bird.homeX * 0.01,
            facing: bird.facing,
            flying: false,
            lift: 0,
          })
          hits.push({ kind: 'pigeons', x: bird.x, y: bird.y - 4, r: 22, label: 'Plaza doves' })
        })
      }
    }
  }

  // Commissioned Bay Swan Pair sorted by waterline y against merchant ships.
  if (profile.props.includes('swans')) {
    for (let k = 0; k < 2; k++) {
      const phase = time * 0.24 + k * 2.7
      const sx = 520 + k * 560 + sin(phase) * 140
      const sy = 768 + k * 42 + cos(phase * 1.4) * 14
      const facing = cos(phase) >= 0 ? 1 : -1
      addGround(sy, 'swan', (ctx, _images, hits) => {
        swan(ctx, { x: sx, y: sy, time: time + k, facing, scale: 1.05 - k * 0.1 })
        hits.push({ kind: 'swan', x: sx, y: sy - 8, r: 30, label: 'Bay swans' })
      })
    }
  }

  // Fountain water sparkle & Pearlstrand Conch upgrade (n >= 12), right on top of fountain at 356.
  if (n >= 12) {
    addGround(356.1, 'fountain', (ctx, _images, hits) => {
      const splash = life ? life.isFountainSplashing(time) : 0
      const pearlescent = env.souvenirs?.includes('shells')
      ctx.save()
      if (pearlescent) {
        glowPool(ctx, 836, 312, 58, 'rgba(176, 255, 245, 0.85)', 0.34 + 0.1 * sin(time * 2.5))
      }
      for (let k = 0; k < (splash ? 14 : 6); k++) {
        const p = (time * 1.4 + k * 0.19) % 1
        const side = k % 2 ? 1 : -1
        const fx = 836 + side * p * (splash ? 34 : 20)
        const fy = 296 - sin(p * PI) * (splash ? 36 : 16) + p * 28
        ctx.globalAlpha = (1 - p) * (pearlescent ? 0.95 : 0.72)
        oval(ctx, fx, fy, splash ? 3 : 2, splash ? 3 : 2, pearlescent ? '#e4fffb' : '#d2f8ff')
      }
      ctx.restore()
      hits.push({ kind: 'fountain', x: 836, y: 318, r: 52, label: 'Toss a coin in the fountain' })
    })
  }

  // Overhead Festival Bunting Garlands draped above the upper square.
  if (env.festival && n >= 3) {
    addGround(446, 'festival-bunting', (ctx) => {
      const palette = ['#ff9838', '#f05a7d', '#6ef5d2', '#ffdf6b']
      for (const [x1, y1, x2, y2] of [
        [250, 355, 760, 392],
        [912, 392, 1422, 355],
      ]) {
        ctx.save()
        ctx.strokeStyle = '#6c4932aa'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + 42, x2, y2)
        ctx.stroke()
        for (let k = 1; k <= 8; k++) {
          const t = k / 9
          const gx = x1 + (x2 - x1) * t
          const gy = y1 + (y2 - y1) * t + 4 * t * (1 - t) * 42
          const color = palette[k % palette.length]
          if (night) glowPool(ctx, gx, gy + 8, 22, color, 0.35)
          oval(ctx, gx, gy + 7, 4.5, 5.5, color, '#5e371f', 0.8)
          oval(ctx, gx, gy + 7, 2.1, 2.6, '#fff8c8')
        }
        ctx.restore()
      }
    })
  }

  // Harbor Star Pennant: a gilded mast on the quay honoring open-source standing (stars, packages, contributors).
  const stand = env.standing
  if (n >= 3 && stand && (stand.stars > 0 || stand.packages?.length > 0 || stand.contributors > 0)) {
    const sx = 1312,
      sy = 606
    addGround(sy, 'harbor-star', (ctx, _images, hits) => {
      oval(ctx, sx, sy + 2, 16, 4.2, '#13253844')
      line(ctx, sx, sy, sx, sy - 76, '#5a361e', 4)
      line(ctx, sx - 1, sy, sx - 1, sy - 76, '#b88542', 1.4)
      oval(ctx, sx, sy - 78, 4.5, 4.5, '#ffe07d', '#5c3c16', 1.2)
      const wave = sin(time * 3.1) * 3.5
      ctx.fillStyle = '#c83c34'
      ctx.strokeStyle = '#ffd97a'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(sx + 1, sy - 74)
      ctx.lineTo(sx + 38, sy - 68 + wave)
      ctx.lineTo(sx + 29, sy - 59 + wave * 0.7)
      ctx.lineTo(sx + 38, sy - 50 + wave)
      ctx.lineTo(sx + 1, sy - 48)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      // Gold star emblem on the pennant.
      const gx = sx + 16,
        gy = sy - 60 + wave * 0.45
      ctx.fillStyle = '#fff2b0'
      ctx.beginPath()
      for (let k = 0; k < 10; k++) {
        const a = (k * PI) / 5 - PI / 2
        const rad = k % 2 === 0 ? 5.8 : 2.6
        const px = gx + cos(a) * rad
        const py = gy + sin(a) * rad
        if (k === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
      if (night || stand.stars >= 50) {
        glowPool(ctx, gx, gy, 34, 'rgba(255, 224, 128, 0.85)', night ? 0.42 : 0.22)
      }
      hits.push({ kind: 'harborStar', x: 1326, y: 588, r: 34, standing: stand, label: 'Harbor standing pennant' })
    })
  }

  // Drifting petals shaken from Courtyard Blossom Trees drift in the overhead air pass.
  if (life?.petals?.length) {
    addAir('petals', (ctx) => {
      ctx.save()
      for (const pt of life.petals) {
        const age = time - pt.born
        if (age < 0 || age > 3.2) continue
        const p = age / 3.2
        const px = pt.x + pt.vx * age + sin(age * 4 + pt.x) * 8
        const py = pt.y + pt.vy * age + 28 * age * age
        ctx.globalAlpha = (1 - p) * 0.9
        ctx.save()
        ctx.translate(px, py)
        ctx.rotate(age * 3.5)
        oval(ctx, 0, 0, 4.4, 2.5, pt.color)
        ctx.restore()
      }
      ctx.restore()
    })
  }

  return { ground, air }
}

// Interactive Arrange Plaza placement pads drawn above all actors & atmosphere
// so pads and labels are never obstructed by villagers, stalls, or advisors.
export function drawArrangeOverlay(ctx, env, time) {
  const hits = []
  if (!env?.arranging) return hits
  const activeSpot = propSpot(env.profile, env.arranging)
  const pulse = 0.65 + 0.35 * sin(time * 4.2)
  ctx.save()
  for (const spot of PLAZA_SPOTS) {
    const current = spot.id === activeSpot.id
    glowPool(
      ctx,
      spot.x,
      spot.y,
      current ? 46 : 36,
      current ? 'rgba(134, 247, 208, 0.9)' : 'rgba(255, 224, 128, 0.85)',
      (current ? 0.55 : 0.36) * pulse,
    )
    ctx.strokeStyle = current ? '#8ef5d0' : '#ffe38e'
    ctx.lineWidth = current ? 3 : 2.2
    ctx.setLineDash(current ? [] : [6, 5])
    ctx.beginPath()
    ctx.ellipse(spot.x, spot.y, 28, 12, 0, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#0c1f2eee'
    ctx.fillRect(spot.x - 52, spot.y + 14, 104, 18)
    ctx.strokeStyle = current ? '#8ef5d0' : '#d6ae68'
    ctx.lineWidth = 1.2
    ctx.strokeRect(spot.x - 52, spot.y + 14, 104, 18)
    ctx.fillStyle = current ? '#b4fce0' : '#fff2cf'
    ctx.font = '700 11px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(spot.name, spot.x, spot.y + 27)
    hits.push({ kind: 'spot', spot, x: spot.x, y: spot.y, r: 38, label: 'Place at ' + spot.name })
  }
  ctx.restore()
  return hits
}

// Legacy convenience wrapper preserved for any direct caller.
export function drawStageProps(ctx, images, env, life, time, mood) {
  const hits = []
  drawGroundDecals(ctx, env, time)
  const { ground, air } = collectStageDrawables(env, life, time, mood)
  ground.sort((a, b) => a.z - b.z)
  for (const item of ground) item.draw(ctx, images, hits)
  for (const item of air) item.draw(ctx, images, hits)
  if (env.arranging) hits.push(...drawArrangeOverlay(ctx, env, time))
  return hits
}

// Animated chimney smoke, warm window glows, and live landmark accents for one plot.
export function drawPlotLife(ctx, b, place, n, time, mood) {
  const night = mood === 'night' || mood === 'dusk'
  if (['cottages', 'wards', 'towers'].includes(b.sheet)) {
    const cx = b.x + (b.mirror ? -b.size * 0.16 : b.size * 0.16)
    const cy = b.y - b.size * 0.68
    for (let k = 0; k < 3; k++) {
      const p = (time * 0.24 + k * 0.33 + b.at * 0.17) % 1
      ctx.save()
      ctx.globalAlpha = sin(p * PI) * (night ? 0.24 : 0.34)
      oval(ctx, cx + p * 18 + sin(time + k) * 4, cy - p * 44, 4 + p * 11, 3 + p * 8, '#f8f5ec')
      ctx.restore()
    }
  }
  if (night) {
    glowPool(ctx, b.x, b.y - b.size * 0.36, b.size * 0.38, 'rgba(255, 206, 108, 0.8)', 0.36)
  }
  if (b.sheet === 'spires' && b.raised >= 1) {
    const topY = b.y - b.size * 0.78
    if (place.style === 0) {
      const pulse = 0.6 + 0.4 * sin(time * 2.8)
      glowPool(ctx, b.x, topY, 26, 'rgba(130, 246, 255, 0.95)', 0.55 * pulse)
    } else if (place.style === 3) {
      const now = new Date()
      const cx = b.x
      const cy = b.y - b.size * 0.48
      const r = b.size * 0.075
      const minA = ((now.getMinutes() + now.getSeconds() / 60) / 60) * TAU - PI / 2
      const hrA = (((now.getHours() % 12) + now.getMinutes() / 60) / 12) * TAU - PI / 2
      oval(ctx, cx, cy, r + 2, r + 2, '#1c3954', '#ffd872', 1.5)
      line(ctx, cx, cy, cx + cos(hrA) * r * 0.62, cy + sin(hrA) * r * 0.62, '#fff0b8', 2.2)
      line(ctx, cx, cy, cx + cos(minA) * r * 0.88, cy + sin(minA) * r * 0.88, '#ffd468', 1.6)
    } else if (place.style === 5) {
      ctx.save()
      ctx.translate(b.x, topY + 6)
      ctx.rotate(sin(time * 0.6) * 0.5)
      ctx.globalAlpha = night ? 0.36 : 0.16
      ctx.fillStyle = '#ffe994'
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(-150, -24)
      ctx.lineTo(-150, 24)
      ctx.closePath()
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(150, -24)
      ctx.lineTo(150, 24)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }
}

// Animated chimney smoke, warm window glows, and live landmark accents.
export function drawArchitectureLife(ctx, plots, place, n, time, mood) {
  for (const b of plots) drawPlotLife(ctx, b, place, n, time, mood)
}

// Draw one miniature Council Advisor at their ground y (depth-sorted in square.mjs).
export function drawAdvisor(ctx, images, v, time, hits) {
  const meta = cast[v.who]
  const img = meta && images[meta.art]
  const bob = sin(time * 2.1 + v.x * 0.02) * 2
  ctx.save()
  ctx.translate(v.x, v.y)
  oval(ctx, 0, 2, 22, 6, '#14243855')
  if (img) {
    ctx.save()
    ctx.translate(0, bob)
    ctx.scale(v.facing, 1)
    ctx.drawImage(img, -30, -64, 60, 60)
    ctx.restore()
  } else {
    oval(ctx, 0, -28 + bob, 16, 22, '#e2b25c', '#202846', 1.6)
  }
  ctx.strokeStyle = 'rgba(255, 224, 138, 0.55)'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.ellipse(0, 1, 21, 5.5, 0, 0, TAU)
  ctx.stroke()
  ctx.restore()
  hits.push({ kind: 'advisor', x: v.x, y: v.y - 30, r: 34, advisor: v })
}

// Draw miniature Council Advisors right in the town square using their painted portraits!
export function drawCouncil(ctx, images, visitors, time) {
  const hits = []
  for (const v of visitors) drawAdvisor(ctx, images, v, time, hits)
  return hits
}

// Interactive water ripples, leaping fish, and player-released sky lanterns.
export function drawWaterEffects(ctx, life, time) {
  for (const r of life.ripples) {
    const p = (time - r.born) / 1.7
    if (p < 0 || p > 1) continue
    ctx.save()
    ctx.strokeStyle = `rgba(218, 255, 252, ${(1 - p) * 0.78})`
    ctx.lineWidth = 2.2 * (1 - p * 0.5)
    ctx.beginPath()
    ctx.ellipse(r.x, r.y, 8 + p * r.maxR, (8 + p * r.maxR) * 0.34, 0, 0, TAU)
    ctx.stroke()
    ctx.restore()
  }
  for (const f of life.fish) {
    const p = (time - f.born) / 1.1
    if (p < 0 || p > 1) continue
    const fx = f.x + f.dir * (p - 0.5) * 48
    const fy = f.y - sin(p * PI) * 34
    const angle = (p - 0.5) * 1.4 * f.dir
    ctx.save()
    ctx.translate(fx, fy)
    ctx.rotate(angle)
    ctx.scale(f.dir, 1)
    oval(ctx, 0, 0, 8, 3.6, '#d2f6ff', '#1b536b', 1)
    ctx.beginPath()
    ctx.moveTo(-7, 0)
    ctx.lineTo(-13, -4)
    ctx.lineTo(-13, 4)
    ctx.closePath()
    ctx.fillStyle = '#9be8f5'
    ctx.fill()
    ctx.restore()
  }
}

export function drawReleasedLanterns(ctx, life, time) {
  for (const l of life.lanterns) {
    const age = time - l.born
    if (age < 0 || age > 14) continue
    const p = age / 14
    const x = l.x + l.drift * p * 4 + sin(age * 1.8 + l.x) * 14
    const y = l.y - p * 490
    const alpha = Math.min(1, age * 2) * (1 - p * 0.8)
    ctx.save()
    ctx.globalAlpha = alpha
    oval(ctx, x, y, 12, 15, l.color + '44')
    oval(ctx, x, y, 6.2, 8, l.color)
    oval(ctx, x, y + 2, 3.2, 4.2, '#fff8c0')
    ctx.restore()
  }
}

// Lighting grade + seasonal/souvenir weather particles across the whole square.
export function drawAtmosphere(ctx, width, height, env, time, mood, weather) {
  // Crossfade the sky wash as the square moves from one hour to the next.
  // A selected lighting mood and the mist or focus overrides stay steady.
  const blend = env.day && (!env.mood || env.mood === 'auto') && !env.focusing && env.upkeepStage !== 'misted'
    ? Math.min(1, env.day.phase / 4) : 1
  if (blend < 1) {
    const previous = { morning: 'night', day: 'morning', dusk: 'day', night: 'dusk' }
    tint(previous[mood], 1 - blend)
  }
  tint(mood, blend)

  function tint(light, amount) {
    if (light === 'day' || amount === 0) return
    ctx.save()
    ctx.globalAlpha = amount
    if (light === 'night') {
      const g = ctx.createLinearGradient(0, 0, 0, height)
      g.addColorStop(0, 'rgba(11, 20, 56, 0.62)')
      g.addColorStop(0.65, 'rgba(20, 26, 68, 0.42)')
      g.addColorStop(1, 'rgba(9, 24, 52, 0.56)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, width, height)
      // Twinkling stars in upper sky & subtle reflections in bay.
      for (let k = 0; k < 28; k++) {
        const sx = ((k * 313 + 97) % (width - 80)) + 40
        const sy = 14 + ((k * 71) % 108)
        const twinkle = 0.35 + 0.65 * ((sin(time * 2.1 + k * 1.9) + 1) / 2)
        ctx.globalAlpha = amount * twinkle * 0.85
        oval(ctx, sx, sy, 1.8, 1.8, '#fff7cf')
        // Mirror a soft glint in the bay water.
        ctx.globalAlpha = amount * twinkle * 0.25
        oval(ctx, sx, 720 + ((k * 43) % 180), 2.8, 1.2, '#e3f7ff')
      }
      // Warm pools around the edge shopfronts when night falls.
      if (env.n >= 12 && !env.scenes?.some((s) => s.kind === 'watch')) {
        glowPool(ctx, 118, 430, 125, 'rgba(255, 198, 96, 0.72)', amount * 0.34)
        glowPool(ctx, 1554, 430, 125, 'rgba(255, 198, 96, 0.72)', amount * 0.34)
      }
    } else if (light === 'dusk') {
      ctx.fillStyle = 'rgba(26, 38, 66, 0.26)'
      ctx.fillRect(0, 0, width, height)
    } else if (light === 'golden') {
      const g = ctx.createLinearGradient(0, 0, width, height)
      g.addColorStop(0, 'rgba(255, 196, 88, 0.24)')
      g.addColorStop(0.55, 'rgba(255, 148, 64, 0.12)')
      g.addColorStop(1, 'rgba(62, 34, 78, 0.14)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, width, height)
    } else if (light === 'morning') {
      const g = ctx.createLinearGradient(0, 0, width, height * 0.7)
      g.addColorStop(0, 'rgba(255, 224, 186, 0.18)')
      g.addColorStop(1, 'rgba(182, 232, 255, 0.08)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, width, height)
    }
    ctx.restore()
  }

  // Defense posture atmosphere: rising watchfire embers under siege/raid, or storm wisps when strained.
  const pState = env.posture?.state
  if (pState === 'besieged' || pState === 'raided') {
    ctx.save()
    const intense = pState === 'besieged'
    const count = intense ? 26 : 14
    for (let k = 0; k < count; k++) {
      const p = (time * (intense ? 0.22 : 0.15) + k * 0.271) % 1
      const edge = k % 2 === 0 ? 40 + ((k * 137) % 340) : width - 40 - ((k * 151) % 340)
      const ex = edge + sin(time * 2.2 + k * 1.9) * 28
      const ey = height - p * (height * 0.78)
      const alpha = sin(p * PI) * (intense ? 0.88 : 0.62)
      ctx.globalAlpha = alpha
      const r = intense ? 2.6 + (k % 2) * 1.2 : 2.1
      oval(ctx, ex, ey, r, r, k % 3 === 0 ? '#ffe082' : '#ff6b3d')
    }
    ctx.restore()
  } else if (pState === 'strained') {
    ctx.save()
    for (let k = 0; k < 6; k++) {
      const p = (time * 0.045 + k * 0.19) % 1
      const wx = p * (width + 260) - 130
      const wy = 72 + (k % 3) * 44 + sin(time * 0.9 + k) * 10
      ctx.globalAlpha = 0.12 + 0.05 * sin(time + k)
      oval(ctx, wx, wy, 120 + (k % 2) * 40, 16, '#cfdce8')
    }
    ctx.restore()
  }

  if (weather === 'clear') return

  // Weather & seasonal particles.
  ctx.save()
  if (weather === 'rain') {
    ctx.strokeStyle = 'rgba(208, 236, 255, 0.42)'
    ctx.lineWidth = 1.4
    for (let k = 0; k < 78; k++) {
      const p = (time * 1.15 + k * 0.137) % 1
      const rx = ((k * 197 + p * 180) % (width + 120)) - 60
      const ry = p * height
      ctx.beginPath()
      ctx.moveTo(rx, ry)
      ctx.lineTo(rx - 9, ry + 22)
      ctx.stroke()
    }
    // Raindrop rings on the bay surface.
    for (let k = 0; k < 14; k++) {
      const p = (time * 0.9 + k * 0.37) % 1
      const wx = 80 + ((k * 431) % (width - 160))
      const wy = 710 + ((k * 89) % 210)
      ctx.strokeStyle = `rgba(218, 248, 255, ${(1 - p) * 0.5})`
      ctx.beginPath()
      ctx.ellipse(wx, wy, 4 + p * 18, (4 + p * 18) * 0.34, 0, 0, TAU)
      ctx.stroke()
    }
  } else if (weather === 'winter') {
    for (let k = 0; k < 56; k++) {
      const p = (time * 0.085 + k * 0.213) % 1
      const sx = ((k * 257 + sin(time * 0.9 + k) * 44) % width + width) % width
      const sy = p * height
      ctx.globalAlpha = 0.52 + 0.35 * sin(k + time)
      oval(ctx, sx, sy, 2.2 + (k % 3), 2.2 + (k % 3), '#f2fbff')
    }
  } else if (weather === 'autumn') {
    const leaves = ['#e67838', '#f2b144', '#c94c38', '#d99036']
    for (let k = 0; k < 28; k++) {
      const p = (time * 0.11 + k * 0.31) % 1
      const lx = ((k * 283 + time * 38 + sin(time * 1.6 + k) * 32) % (width + 80)) - 40
      const ly = p * height
      ctx.save()
      ctx.translate(lx, ly)
      ctx.rotate(time * 1.8 + k)
      ctx.globalAlpha = 0.78
      oval(ctx, 0, 0, 5.5, 2.6, leaves[k % leaves.length])
      ctx.restore()
    }
  } else if (weather === 'blossoms' || (weather === 'spring' && env.place?.style === 4)) {
    for (let k = 0; k < 34; k++) {
      const p = (time * 0.095 + k * 0.29) % 1
      const px = ((k * 223 + time * 42 + sin(time * 1.4 + k) * 36) % (width + 80)) - 40
      const py = p * height
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(time * 1.4 + k)
      ctx.globalAlpha = 0.82
      oval(ctx, 0, 0, 4.6, 2.5, k % 3 ? '#ffb8cf' : '#ffe3ee')
      ctx.restore()
    }
  } else if (weather === 'spring') {
    // Gentle sunlit pollen motes + fluttering meadow butterflies in early stages.
    for (let k = 0; k < 18; k++) {
      const p = (time * 0.06 + k * 0.37) % 1
      const mx = ((k * 317 + sin(time + k) * 30) % width + width) % width
      const my = height - p * height
      ctx.globalAlpha = 0.35 + 0.3 * sin(time * 2 + k)
      oval(ctx, mx, my, 2.4, 2.4, '#fff4b6')
    }
    if (env.n < 12) {
      for (let k = 0; k < 4; k++) {
        const bx = 460 + k * 240 + sin(time * 0.9 + k * 2) * 85
        const by = 430 + cos(time * 1.3 + k * 1.7) * 52
        const wing = 3.5 + sin(time * 14 + k) * 2.5
        ctx.fillStyle = k % 2 ? '#ffe16e' : '#a8e8ff'
        oval(ctx, bx - wing, by, wing, 3.2, ctx.fillStyle)
        oval(ctx, bx + wing, by, wing, 3.2, ctx.fillStyle)
      }
    }
  } else if (weather === 'summer') {
    // Warm golden motes & fireflies when lighting dims.
    const firefly = mood === 'night' || mood === 'golden' || mood === 'dusk'
    for (let k = 0; k < 22; k++) {
      const fx = 220 + ((k * 271) % (width - 440)) + sin(time * 0.8 + k * 2.3) * 44
      const fy = 260 + ((k * 139) % 390) + cos(time * 1.1 + k * 1.7) * 26
      const pulse = (sin(time * 2.6 + k * 1.8) + 1) / 2
      ctx.globalAlpha = pulse * (firefly ? 0.88 : 0.35)
      if (firefly) glowPool(ctx, fx, fy, 16, 'rgba(255, 240, 128, 0.95)', pulse * 0.55)
      oval(ctx, fx, fy, 2.6, 2.6, '#fff7b0')
    }
  }
  ctx.restore()
}
