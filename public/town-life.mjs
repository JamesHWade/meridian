// Living-city layer for the close-up city view: stage-specific backdrops and
// storytelling props, reactive wildlife, council visitors, distant regional
// wonders, seasonal weather, twilight/golden-hour lighting, and interactive
// micro-toys.

import { maps, sceneryFor } from './world.mjs'
import { cat, swan, pigeon, campfire, person } from './townsfolk.mjs'
import { cast } from './cast.mjs'

const { sin, cos, PI } = Math
const TAU = PI * 2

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

// Each city evolves through three distinct backdrop paintings:
// wild clearing (0–2) -> rustic village (3–11) -> bespoke royal square (12+).
export function backdropFor(place, n) {
  const regionId = maps[place?.region || 0]?.id || 'crownlands'
  if (n < 3) return `clearing-${regionId}`
  if (n < 12) return `village-${regionId}`
  return sceneryFor(place)
}

export function eraFraming(n) {
  if (n === 0) return { x: 836, y: 500, zoom: 1.18 }
  if (n < 3) return { x: 836, y: 495, zoom: 1.24 }
  if (n < 12) return { x: 836, y: 485, zoom: 1.08 }
  return { x: 836, y: 470, zoom: 1 }
}

export const VIEWPOINTS = [
  { id: 'plaza', name: 'Square', x: 836, y: 470, zoom: 1 },
  { id: 'terrace', name: 'Terrace', x: 836, y: 310, zoom: 1.55 },
  { id: 'quay', name: 'Quay', x: 836, y: 690, zoom: 1.5 },
]

// Decide which 1–2 council advisors are physically visiting this square right now.
export function councilVisitors(env) {
  const visitors = []
  const add = (who, x, y, facing, reason) => {
    if (visitors.length >= 2 || visitors.some((v) => v.who === who)) return
    visitors.push({ who, x, y, facing, reason })
  }
  const n = env.n || 0
  if (env.focusing) add('tolliver', 560, 566, 1, 'focus')
  if (env.envoys?.some((e) => e.yours)) add('wren', 1296, 514, -1, 'returned')
  else if (env.envoys?.length) add('wren', 1296, 514, -1, 'working')
  if (['misted', 'fading'].includes(env.upkeepStage)) add('maud', 418, 616, 1, 'mist')
  if (env.errands?.length && n >= 1) add('dabney', 1054, 620, -1, 'errands')
  if (n >= 12 && n < 24) add('ashlar', 738, 360, 1, 'building')
  if (n === 0) add('tolliver', 748, 466, 1, 'survey')
  if (n >= 1 && n < 3) add('ashlar', 926, 480, -1, 'camp')
  if (env.pennants?.length) add('hartley', 954, 412, -1, 'pennant')
  if (env.planned) add('tolliver', 540, 540, 1, 'planned')
  if (!visitors.length && n >= 3) add(n >= 24 ? 'hartley' : 'dabney', 1054, 620, -1, 'visit')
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

export function resolveMood(env) {
  const pref = env.mood || 'auto'
  if (pref !== 'auto') return pref
  if (env.focusing) return 'golden'
  if (env.festival) return 'night'
  if (env.upkeepStage === 'misted') return 'dusk'
  return 'day'
}

export function resolveWeather(env) {
  const pref = env.weather || 'season'
  if (pref !== 'season') return pref
  return ['spring', 'summer', 'autumn', 'winter'][env.season || 0] || 'spring'
}

// Stateful interactive life controller for one open town visit.
export function createTownLife() {
  const ripples = [] // { x, y, born, maxR }
  const splashes = [] // { x, y, born, kind }
  const lanterns = [] // { x, y, born, color, drift }
  const fish = [] // { x, y, born, dir }
  const waves = new Map() // variant -> until time
  const pigeons = [
    { x: 742, y: 506, homeX: 742, homeY: 506, facing: 1, flying: false, lift: 0, vx: 0, vy: 0, timer: 0 },
    { x: 786, y: 526, homeX: 786, homeY: 526, facing: -1, flying: false, lift: 0, vx: 0, vy: 0, timer: 0 },
    { x: 896, y: 514, homeX: 896, homeY: 514, facing: -1, flying: false, lift: 0, vx: 0, vy: 0, timer: 0 },
  ]
  let catPetUntil = 0
  let fireStokeUntil = 0
  let bellUntil = 0
  let fountainUntil = 0
  let cheerUntil = 0
  let stallBounce = { left: 0, right: 0 }
  let speakFocus = null // { x, y, until }

  function step(dt, time) {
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
    while (ripples.length && time - ripples[0].born > 1.7) ripples.shift()
    while (splashes.length && time - splashes[0].born > 1.2) splashes.shift()
    while (fish.length && time - fish[0].born > 1.1) fish.shift()
    while (lanterns.length && time - lanterns[0].born > 14) lanterns.shift()
  }

  return {
    step,
    pigeons,
    ripples,
    splashes,
    lanterns,
    fish,
    isCatPetted: (time) => Math.max(0, (catPetUntil - time) / 2.4),
    isFireStoked: (time) => Math.max(0, (fireStokeUntil - time) / 2.8),
    isBellRinging: (time) => Math.max(0, (bellUntil - time) / 2.0),
    isFountainSplashing: (time) => Math.max(0, (fountainUntil - time) / 1.6),
    isCheering: (time) => cheerUntil > time,
    isWaving: (variant, time) => (waves.get(variant) || 0) > time,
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
    wavePerson(variant, x, y, time) {
      waves.set(variant, time + 2.6)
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

// Draw distant silhouettes of Wonders built in this city's region on the far hills.
export function drawHorizonWonders(ctx, env, time, night) {
  const built = env.regionWonders || []
  if (!built.length || env.n < 12) return
  ctx.save()
  const spots = [
    [470, 146],
    [836, 126],
    [1202, 144],
  ]
  for (const type of built) {
    const [x, y] = spots[type % 3]
    ctx.save()
    ctx.translate(x, y)
    ctx.globalAlpha = night ? 0.52 : 0.32
    ctx.fillStyle = night ? '#1c3154' : '#3d6684'
    if (type === 0) {
      // Observatory dome silhouette.
      ctx.beginPath()
      ctx.arc(0, -14, 13, PI, 0)
      ctx.lineTo(13, 0)
      ctx.lineTo(-13, 0)
      ctx.closePath()
      ctx.fill()
      line(ctx, 4, -18, 17, -28, night ? '#ffd98a' : '#4a738f', 2.4)
    } else if (type === 1) {
      // Guildhall stepped gables.
      ctx.fillRect(-19, -14, 38, 14)
      ctx.beginPath()
      ctx.moveTo(-21, -14)
      ctx.lineTo(0, -28)
      ctx.lineTo(21, -14)
      ctx.closePath()
      ctx.fill()
    } else {
      // Sunspire tall beacon with a gentle sweeping light ray!
      ctx.beginPath()
      ctx.moveTo(-7, 0)
      ctx.lineTo(-3, -34)
      ctx.lineTo(3, -34)
      ctx.lineTo(7, 0)
      ctx.closePath()
      ctx.fill()
      const sweep = sin(time * 0.45) * 0.45
      ctx.save()
      ctx.translate(0, -35)
      ctx.rotate(sweep)
      ctx.globalAlpha = night ? 0.34 : 0.16
      ctx.fillStyle = '#ffe58d'
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(-140, -28)
      ctx.lineTo(-140, 22)
      ctx.closePath()
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(140, -28)
      ctx.lineTo(140, 22)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
      oval(ctx, 0, -35, 3.8, 3.8, '#fff2b0')
    }
    ctx.restore()
  }
  ctx.restore()
}

// Draw stage-specific foreground & mid-ground storytelling props and return
// clickable hotspots so town.mjs hitTest can react to every one of them!
export function drawStageProps(ctx, images, env, life, time, mood) {
  const { n, name, profile, errands = [], envoys = [], pennants = [], openTasks = [] } = env
  const night = mood === 'night' || mood === 'dusk'
  const hits = []

  // Open Land (n === 0): surveyor stakes, twine, wildflowers, rowboat, daydream camp glow.
  if (n === 0) {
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
    // Four surveyor stakes tied with twine.
    const stakes = [
      [718, 444],
      [956, 444],
      [924, 520],
      [748, 520],
    ]
    ctx.save()
    ctx.strokeStyle = '#efe0b4'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    stakes.forEach(([sx, sy], i) => (i ? ctx.lineTo(sx, sy - 16) : ctx.moveTo(sx, sy - 16)))
    ctx.closePath()
    ctx.stroke()
    for (const [sx, sy] of stakes) {
      line(ctx, sx, sy, sx, sy - 24, '#6d4425', 4.5)
      line(ctx, sx - 1, sy, sx - 1, sy - 24, '#b87d45', 1.6)
      oval(ctx, sx, sy - 25, 4, 2.8, '#e85545')
    }
    ctx.restore()
    // Unlit stone fire ring awaiting the first task.
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU
      oval(ctx, 836 + cos(a) * 16, 480 + sin(a) * 7, 4.2, 2.8, '#8c8a83', '#3a3430', 0.8)
    }
    hits.push({
      kind: 'stakes',
      x: 836,
      y: 480,
      r: 68,
      label: 'Surveyor stakes',
    })
  }

  // Camp (n = 1..2): pioneer canvas tents on the upper terrace, crackling campfire, town signpost.
  if (n >= 1 && n < 3) {
    const tents = n === 1 ? [[836, 336, 1]] : [[748, 338, 0.96], [924, 334, 1.04]]
    for (const [tx, ty, s] of tents) {
      ctx.save()
      ctx.translate(tx, ty)
      ctx.scale(s, s)
      oval(ctx, 4, 5, 58, 12, '#1d2b2244')
      // Back & front canvas triangles.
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
      // Sunlit side & flap opening.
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
      // Pennant at tent peak.
      line(ctx, 0, -64, 0, -82, '#5a3820', 2.4)
      ctx.fillStyle = profile.color || '#c9453b'
      ctx.beginPath()
      ctx.moveTo(0, -81)
      ctx.lineTo(22, -75 + sin(time * 3.8 + tx) * 2.5)
      ctx.lineTo(0, -70)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
    campfire(ctx, { x: 836, y: 492, time, stoked: life.isFireStoked(time), night })
    hits.push({ kind: 'campfire', x: 836, y: 484, r: 44, label: 'Stoke campfire' })
  }

  // Hand-painted wooden town signpost for Camp & Village.
  if (n >= 1 && n < 12) {
    const sx = 248,
      sy = 516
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
  }

  // Village (n = 3..11): swaying village bunting line between trees/cottages.
  if (n >= 3 && n < 12) {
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
  }

  // Town+ (n >= 12): Ornate Plaza Notice Board showing live open tasks!
  if (n >= 12) {
    const bx = 224,
      by = 532
    oval(ctx, bx, by + 3, 30, 7, '#16243644')
    line(ctx, bx - 22, by, bx - 22, by - 64, '#4c2c18', 5.5)
    line(ctx, bx + 22, by, bx + 22, by - 64, '#4c2c18', 5.5)
    // Board backing & wooden roof hood.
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
    // Pinned parchment task notes (up to 3).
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
  }

  // Harbor Bell post on the right seawall (Village+).
  if (n >= 3) {
    const hx = 1228,
      hy = 632
    const ring = life.isBellRinging(time)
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
  }

  // Commissioned Promenade Benches (n >= 3 or commissioned).
  if (profile.props.includes('benches')) {
    for (const [bx, by] of [
      [518, 622],
      [1152, 622],
    ]) {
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
    }
  }

  // Commissioned Brass Harbor Lamps (and default seawall lamps at Grand City+).
  const hasLamps = profile.props.includes('lamps') || n >= 24
  if (hasLamps) {
    const posts = profile.props.includes('lamps')
      ? [332, 668, 1004, 1340]
      : [484, 1188]
    for (const lx of posts) {
      const ly = 636
      line(ctx, lx, ly, lx, ly - 58, '#293545', 4.2)
      line(ctx, lx - 1, ly, lx - 1, ly - 58, '#6a7f91', 1.2)
      oval(ctx, lx, ly - 62, 6.2, 7.6, night ? '#fff2b0' : '#ffdf88', '#4c3820', 1.4)
      if (night || env.upkeepStage === 'misted' || env.upkeepStage === 'fading') {
        glowPool(ctx, lx, ly - 62, night ? 78 : 52, 'rgba(255, 212, 108, 0.9)', night ? 0.56 : 0.34)
        // Shimmering water reflection right under each harbor lamp!
        glowPool(ctx, lx, 718, 42, 'rgba(255, 208, 104, 0.55)', night ? 0.36 : 0.16)
      }
    }
  }

  // Emberhold Souvenir: Warm Harbor Braziers along the quay.
  if (env.souvenirs?.includes('hearth') && n >= 3) {
    for (const bx of [760, 912]) {
      const by = 638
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
    }
  }

  // Commissioned Guild Banner Walk + Earned Campaign Pennants along the promenade.
  const pennantSpots = []
  if (profile.props.includes('monument')) {
    pennantSpots.push({ x: 642, y: 400, color: profile.color || '#286093', title: name })
    pennantSpots.push({ x: 1030, y: 400, color: profile.color || '#286093', title: name })
  }
  pennants.slice(0, 4).forEach((p, idx) => {
    const xs = [558, 1114, 496, 1176]
    pennantSpots.push({ x: xs[idx], y: 404, color: profile.color || '#d69738', title: p.title, id: p.id })
  })
  for (const flag of pennantSpots) {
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
  }

  // Physical Git Errand props on the quay (clickable!).
  const errandSlots = {
    loose: [686, 626],
    unsent: [614, 624],
    idle: [1174, 578],
    beacon: [452, 636],
    behind: [1282, 632],
  }
  for (const err of errands) {
    const pos = errandSlots[err.kind]
    if (!pos) continue
    const [ex, ey] = pos
    const pulse = 0.55 + 0.45 * sin(time * 3.2 + ex)
    glowPool(ctx, ex, ey - 14, 34, 'rgba(255, 212, 108, 0.75)', 0.28 * pulse)
    if (err.kind === 'loose') {
      // Uncommitted changes: tilted dock crate stack.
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
      // Unpushed commits: bulging wax-sealed mailbag on a post.
      line(ctx, ex, ey, ex, ey - 36, '#4f2f19', 4)
      oval(ctx, ex + 8, ey - 18, 12, 14, '#a66b3a', '#3d2213', 1.8)
      oval(ctx, ex + 8, ey - 20, 4.5, 4.5, '#d43f35', '#ffd884', 1.2)
    } else if (err.kind === 'idle') {
      // Stale branches: stacked timber planks leaning together.
      line(ctx, ex - 16, ey, ex + 6, ey - 38, '#a66d38', 5)
      line(ctx, ex - 6, ey, ex + 16, ey - 36, '#c88c4b', 5)
      line(ctx, ex - 12, ey - 10, ex + 12, ey - 20, '#5a361a', 3.2)
    } else if (err.kind === 'beacon') {
      // Missing remote: dark unlit stone signal beacon.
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
      // Behind remote: coiled mooring rope + signal pennant.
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
  }

  // Live T3 Agent Sessions: Courier Lantern Post & Returned Wax-Sealed Satchel!
  if (envoys.length) {
    const cx = 1326,
      cy = 508
    const returned = envoys.find((e) => e.yours)
    const active = returned || envoys[0]
    const bob = sin(time * 3.4) * 3
    line(ctx, cx, cy, cx, cy - 58, '#4a2e1b', 4.5)
    line(ctx, cx, cy - 54, cx - 18, cy - 54, '#4a2e1b', 3.5)
    if (returned) {
      glowPool(ctx, cx - 18, cy - 38 + bob, 44, 'rgba(134, 247, 208, 0.9)', 0.55)
      // Wax-sealed returned dispatch packet.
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
    hits.push({ kind: 'envoy', x: cx - 12, y: cy - 34, r: 42, envoy: active })
  }

  // Harbor Cat (commissioned, or visits mature cities n >= 24).
  if (profile.props.includes('cat') || n >= 24) {
    const cx = 368,
      cy = 638
    cat(ctx, { x: cx, y: cy, time, petted: life.isCatPetted(time), scale: 1.05 })
    hits.push({ kind: 'cat', x: cx, y: cy - 8, r: 30, label: 'Pet harbor cat' })
  }

  // Commissioned Square Lute Player.
  if (profile.props.includes('musician')) {
    const mx = 758,
      my = 414
    person(ctx, { x: mx, y: my, height: 42, facing: 1, variant: 4, time, action: 'play' })
    hits.push({ kind: 'musician', x: mx, y: my - 22, r: 32, label: 'Listen to the bard' })
  }

  // Plaza Pigeons (Village+).
  if (n >= 3) {
    for (const bird of life.pigeons) {
      pigeon(ctx, {
        x: bird.x,
        y: bird.y,
        time: time + bird.homeX * 0.01,
        facing: bird.facing,
        flying: bird.flying,
        lift: bird.lift,
      })
    }
    hits.push({ kind: 'pigeons', x: 786, y: 516, r: 58, label: 'Plaza doves' })
  }

  // Commissioned Bay Swan Pair gliding peacefully across the water.
  if (profile.props.includes('swans')) {
    for (let k = 0; k < 2; k++) {
      const phase = time * 0.24 + k * 2.7
      const sx = 520 + k * 560 + sin(phase) * 140
      const sy = 768 + k * 42 + cos(phase * 1.4) * 14
      const facing = cos(phase) >= 0 ? 1 : -1
      swan(ctx, { x: sx, y: sy, time: time + k, facing, scale: 1.05 - k * 0.1 })
      hits.push({ kind: 'swan', x: sx, y: sy - 8, r: 30, label: 'Bay swans' })
    }
  }

  // Fountain water sparkle & Pearlstrand Conch upgrade (n >= 12).
  if (n >= 12) {
    const splash = life.isFountainSplashing(time)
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
  }

  // Overhead Festival Bunting Garlands when festival is active!
  if (env.festival && n >= 3) {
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
  }

  return hits
}

// Animated chimney smoke, warm window glows, and live landmark accents.
export function drawArchitectureLife(ctx, plots, place, n, time, mood) {
  const night = mood === 'night' || mood === 'dusk'
  for (const b of plots) {
    // Gentle curling chimney smoke from cottages, wards, and towers.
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
    // Warm amber window glows at twilight/night.
    if (night) {
      glowPool(ctx, b.x, b.y - b.size * 0.36, b.size * 0.38, 'rgba(255, 206, 108, 0.8)', 0.36)
    }
    // Live Spire accents once finished (n >= 24)!
    if (b.sheet === 'spires' && b.raised >= 1) {
      const topY = b.y - b.size * 0.78
      if (place.style === 0) {
        // Celestial Palace spinning orrery star glint.
        const pulse = 0.6 + 0.4 * sin(time * 2.8)
        glowPool(ctx, b.x, topY, 26, 'rgba(130, 246, 255, 0.95)', 0.55 * pulse)
      } else if (place.style === 3) {
        // Clock Hall hands ticking REAL local time!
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
        // Sun Beacon rotating warm harbor lighthouse beam.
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
}

// Draw miniature Council Advisors right in the town square using their painted portraits!
export function drawCouncil(ctx, images, visitors, time) {
  const hits = []
  for (const v of visitors) {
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
    // Subtle gold medallion glow under feet so players recognize an advisor.
    ctx.strokeStyle = 'rgba(255, 224, 138, 0.55)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.ellipse(0, 1, 21, 5.5, 0, 0, TAU)
    ctx.stroke()
    ctx.restore()
    hits.push({ kind: 'advisor', x: v.x, y: v.y - 30, r: 34, advisor: v })
  }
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
  // Lighting tint.
  ctx.save()
  if (mood === 'night') {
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
      ctx.globalAlpha = twinkle * 0.85
      oval(ctx, sx, sy, 1.8, 1.8, '#fff7cf')
      // Mirror a soft glint in the bay water.
      ctx.globalAlpha = twinkle * 0.25
      oval(ctx, sx, 720 + ((k * 43) % 180), 2.8, 1.2, '#e3f7ff')
    }
    // Warm pools around the edge shopfronts when night falls.
    if (env.n >= 12) {
      glowPool(ctx, 118, 430, 125, 'rgba(255, 198, 96, 0.72)', 0.34)
      glowPool(ctx, 1554, 430, 125, 'rgba(255, 198, 96, 0.72)', 0.34)
    }
  } else if (mood === 'dusk') {
    ctx.fillStyle = 'rgba(26, 38, 66, 0.26)'
    ctx.fillRect(0, 0, width, height)
  } else if (mood === 'golden') {
    const g = ctx.createLinearGradient(0, 0, width, height)
    g.addColorStop(0, 'rgba(255, 196, 88, 0.24)')
    g.addColorStop(0.55, 'rgba(255, 148, 64, 0.12)')
    g.addColorStop(1, 'rgba(62, 34, 78, 0.14)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, width, height)
  } else if (mood === 'morning') {
    const g = ctx.createLinearGradient(0, 0, width, height * 0.7)
    g.addColorStop(0, 'rgba(255, 224, 186, 0.18)')
    g.addColorStop(1, 'rgba(182, 232, 255, 0.08)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, width, height)
  }
  ctx.restore()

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
