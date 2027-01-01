import { collectMarket, marketFrame, pulley, voyageLength } from './quay.mjs'
import { person, emoteBubble } from './townsfolk.mjs'
import { milestones } from './cities.mjs'
import { workParty } from './town-work.mjs'
import { marketSites } from './streets.mjs'
import { stallOpening } from './town-day.mjs'
import { contact as shadow, foot, terrace, drawSkyline } from './town-sites.mjs'
import { sceneryFor } from './world.mjs'
import {
  backdropFor,
  collectStageDrawables,
  councilVisitors,
  drawAdvisor,
  drawArrangeOverlay,
  drawAtmosphere,
  drawGroundDecals,
  drawPlotLife,
  drawReleasedLanterns,
  drawSkyStars,
  drawWaterEffects,
  lanternLight,
  lightFlames,
  resolveMood,
  resolveWeather,
} from './town-life.mjs'

// All backdrops share this coordinate system. Origins are on the ground
// (or on the waterline), so zooming never separates a person from a path.
export const width = 1672,
  height = 941
const { sin, cos, PI } = Math
const clamp = (n) => Math.max(0, Math.min(1, n))
const fade = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n))
export function scenery(place) {
  return sceneryFor(place)
}

export function plots(place, n) {
  const { style } = place
  const { lawn, pad } = terrace(place)
  // Draw from back to front. Keep these keys tied to the map's districts.
  const land = [
    [18, 'terraces', style, 634, lawn - 14, 201],
    [24, 'towers', style, 1038, lawn - 13, 199, true],
    [12, 'spires', style, 836, lawn, 265],
    n < 3 ? [1, 'cottages', style, 442, pad, 178] : [3, 'wards', style === 5 ? 1 : style, 442, pad, 287],
    n < 6
      ? [4, 'cottages', style, 1230, pad, 178, true]
      : [6, 'wards', style === 4 ? 4 : 3, 1230, pad, 287, true],
  ]
  const names = new Map(milestones(place))
  // The great landmark goes up over the town years, as it does on the map.
  names.set(12, names.get(24)).set(24, 'Guild towers')
  const raised = n < 24 ? 0.42 + (n - 12) * 0.035 : 1
  return land
    .filter(([at]) => n >= at)
    .map(([at, sheet, tile, x, y, size, mirror]) => ({
      at,
      sheet,
      tile,
      x,
      y,
      size: size * (0.84 + 0.16 * clamp((n - at) / 8)),
      mirror,
      raised: at === 12 ? raised : 1,
      name: names.get(at) || 'East cottages',
    }))
}

// The first cottages are replaced when a district opens. Keep them in the
// construction reel, even after they've disappeared from the present skyline.
export function construction(place, n) {
  return [1, 3, 4, 6, 12, 18, 24]
    .filter((at) => at <= n)
    .map((at) => plots(place, at).find((b) => b.at === at))
}

// Each ship spends a few seconds alongside the crane. On the way out it
// continues in the same direction, so the cargo can be traced to a single trip.
export { voyageLength }
export function voyageFrame(seconds) {
  const trip = Math.floor(seconds / voyageLength)
  const t = seconds % voyageLength
  const approach = 1 - clamp(t / 8)
  const departure = clamp((t - 15) / 8)
  const direction = trip % 2 ? -1 : 1
  const away = approach + departure
  return {
    trip,
    t,
    direction,
    x: 832 + 1030 * direction * (departure ** 1.65 - approach ** 1.65),
    y: 783 + 70 * away + 2.3 * sin(seconds * 2.1),
    speed: away ** 0.65,
    state: t < 8 ? 'Arriving' : t < 15 ? 'At the quay' : 'Departing',
  }
}

function oval(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.ellipse(x, y, w, h, 0, 0, 2 * PI)
  ctx.fill()
}
function line(ctx, x, y, u, v, color, w) {
  ctx.strokeStyle = color
  ctx.lineWidth = w
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(u, v)
  ctx.stroke()
}

// The artwork is packed in six-cell sheets. Row-1 spires begin 15 px inside row 0
// while y=492..496 is empty, so slicing at 494/495 keeps every finial intact.
function sprite(ctx, images, sheet, cell, x, y, w, h = w, flip = false) {
  if (!images[sheet]) return
  const bottom = sheet === 'guild' && cell === 2 ? 47 : 0
  const sy = sheet === 'spires' ? (cell >= 3 ? 495 : 0) : cell >= 3 ? 512 : 0
  const sh = sheet === 'spires' ? (cell >= 3 ? 529 : 494) : 512 - bottom
  ctx.save()
  ctx.translate(x, y)
  if (flip) ctx.scale(-1, 1)
  ctx.drawImage(
    images[sheet],
    (cell % 3) * 512,
    sy,
    512,
    sh,
    -w / 2,
    -h * foot(sheet, cell),
    w,
    h,
  )
  ctx.restore()
}

function drawDistrict(ctx, image, { x, y, size, col, row, rows, foot: ground }) {
  const [w, h] = [image.width / 3, image.height / rows]
  ctx.drawImage(image, col * w, row * h, w, h, x - size / 2, y - size * ground, size, size)
}
// The mist and the quiet watch keep the windows dark.
export const districtsShine = (env, mood = resolveMood(env)) =>
  (mood === 'night' || mood === 'dusk') && env.upkeepStage !== 'misted' && !env.scenes?.some((s) => s.kind === 'watch')

function timber(ctx) {
  return (a, b, c, d, r = 4) => {
    line(ctx, a, b, c, d, '#4b291b', r + 2)
    line(ctx, a, b - 1, c, d - 1, '#b77938', r)
    line(ctx, a, b - 2, c, d - 2, '#e1b270', 1.4)
  }
}

// Reuse the masons' timbers. People stand on the staging or either side of
// the supplies, so the platform paints just before the worker on the deck.
function stationFrame(ctx, { work, x, y }, hits) {
  const beam = timber(ctx)
  for (const side of [-1, 1]) {
    beam(x + side * 28, y, x + side * 28, y - 36)
    beam(x + side * 28, y, x - side * 28, y - 34, 2.4)
  }
  beam(x - 36, y - 34, x + 36, y - 34, 5)
  for (const side of [-1, 1]) beam(x + side * 28, y - 34, x + side * 28, y - 57, 3)
  beam(x - 32, y - 56, x + 32, y - 56, 3)
  hits.push({ kind: 'work', work, x, y: y - 18, r: 30 })
}

function stationBase(ctx, images, { work, x, y }, hits) {
  shadow(ctx, x, y, 68)
  sprite(ctx, images, 'cargo', 2, x, y, work.kind === 'build' ? 44 : 76)
  if (work.kind !== 'build') hits.push({ kind: 'work', work, x, y: y - 18, r: 30 })
}

// The roof stays above the masons' platform. Reveal courses of the building
// upwards from its foundation, without changing the shape of the finished art.
function build(ctx, images, plot, progress, time) {
  const { x, y, size, sheet, tile, mirror } = plot
  const h = sheet === 'spires' ? size * 0.98 : size * 0.9
  const amount = Math.min(1, progress * 1.14)
  shadow(ctx, x, y, size * (sheet === 'spires' ? 0.75 : 0.91))
  ctx.save()
  if (amount < 1) {
    ctx.beginPath()
    ctx.rect(x - size / 2, y - h * amount, size, h * amount + size * 0.1)
    ctx.clip()
  }
  sprite(ctx, images, sheet, tile, x, y, size, h, mirror)
  ctx.restore()
  if (progress >= 1) return
  const reach = size * 0.34
  const step = h * 0.15
  const deck = y - Math.max(0.12, amount * 0.81) * h
  ctx.save()
  ctx.globalAlpha = 1 - fade((progress - 0.86) / 0.14)
  const beam = timber(ctx)
  for (let j = -1; j <= 1; j++) beam(x + j * reach, y - 1, x + j * reach, deck - 17)
  for (let v = deck; v < y; v += step) {
    for (let k = -1; k < 1; k++) {
      const a = x + k * reach,
        b = a + reach
      beam(a, v, b, Math.min(y, v + step), 2.4)
      beam(b, v, a, Math.min(y, v + step), 2.4)
    }
    beam(x - reach - 8, v, x + reach + 8, v, 5)
  }
  beam(x - reach, deck - 14, x + reach, deck - 14, 2.4)
  for (let j of [-1, 1]) {
    person(ctx, images, {
      x: x + j * reach * 0.8,
      y: deck,
      height: 28,
      facing: -j,
      variant: j + 5,
      time: time + j * 0.44,
      action: 'hammer',
    })
    person(ctx, images, {
      x: x + j * reach * 1.21,
      y: y + 2,
      height: 31,
      facing: -j,
      variant: j + 6,
      time: time + j * 0.68,
      action: 'hammer',
    })
  }
  for (let k = 0; k < 22; k++) {
    const phase = (time * 0.74 + k * 0.491) % 1
    oval(
      ctx,
      x + cos(k * 7.7) * reach * (1 + phase * 0.4),
      deck + 4 - phase * 34,
      4 + phase * 9,
      3 + phase * 8,
      'rgba(255,226,164,' + (1 - phase) * 0.42 + ')',
    )
  }
  ctx.restore()
}

function marketDrawables(time, n, place, life, env) {
  const color = env.profile?.color
  const items = []
  if (n < 3) {
    // Frontier camp has modest supply crates rather than permanent market stalls.
    if (n >= 1) {
      items.push({
        z: 560,
        kind: 'crate',
        draw(ctx, images) {
          shadow(ctx, 1068, 560, 74)
          sprite(ctx, images, 'cargo', 2, 1068, 560, 74)
        },
      })
    }
    return items
  }
  const view = scenery(place)
  const left = (hasProps) =>
    hasProps && view === 'blossom'
      ? ['props', 1, 154, false]
      : hasProps && (view === 'lemon' || view === 'harbor')
        ? ['props', 2, 154, false]
        : ['cargo', 0, 151, false]
  const right = (hasProps) =>
    hasProps && (view === 'citadel' || view === 'skyport')
      ? ['props', 3, 156, true]
      : hasProps && view === 'blossom'
        ? ['props', 1, 154, true]
        : ['cargo', 1, 154, false]
  // Villages open with a single wooden fruit cart; Market Towns (12+) open both stalls.
  for (const entry of marketSites(n)) {
    const { x, y, size: span, side = '' } = entry
    const spec = !side ? () => ['cargo', 2, span, false]
      : n < 12 ? () => ['cargo', 0, span, false] : side === 'left' ? left : right
    items.push({
      z: y,
      kind: side ? 'stall' : 'crate',
      draw(ctx, images, hits) {
        const [sheet, tile, size, flip] = spec(!!images.props)
        const bounce = side && life ? sin(life.stallBounceAt(side, time) * PI) * 8 : 0
        const open = side ? stallOpening(env, side) : 1
        const span = size * (0.56 + open * 0.44)
        shadow(ctx, x, y, span)
        if (open < 1) {
          ctx.save()
          ctx.globalAlpha = 1 - open
          sprite(ctx, images, 'cargo', 2, x, y - bounce, size * 0.56)
          ctx.restore()
        }
        if (open > 0) {
          ctx.save()
          ctx.globalAlpha = open
          sprite(ctx, images, sheet, tile, x, y - bounce, size, size, flip)
          ctx.restore()
        }
        if (side) hits.push({ kind: 'stall', side, x, y: y - span * 0.45, r: span * 0.44 })
      },
    })
  }
  // A guild's colors fly over the stalls once the town has its own fleet.
  if (n >= 9) {
    const tint = color || '#bd3234'
    const rightTint = color || '#1a5a9d'
    for (const x of n >= 12 ? [381, 1290] : [418]) {
      const y = 500
      items.push({
        z: y,
        kind: 'guild-flag',
        draw(ctx) {
          shadow(ctx, x + 3, y + 1, 22)
          line(ctx, x, y, x, y - 102, '#4d2b18', 4.4)
          line(ctx, x - 0.8, y, x - 0.8, y - 102, '#b98348', 1.4)
          oval(ctx, x, y - 104, 4.2, 5.1, '#ffd872')
          const phase = time * 3.1 + x * 0.02
          const w1 = sin(phase) * 3.2
          const w2 = sin(phase - 1.4) * 4.4
          const cloth = x < 800 ? tint : rightTint
          ctx.save()
          ctx.beginPath()
          ctx.moveTo(x + 2, y - 100)
          ctx.bezierCurveTo(x + 17, y - 103 + w1, x + 32, y - 94 + w2, x + 48, y - 97 + w2 * 0.9)
          ctx.lineTo(x + 39, y - 87 + w2 * 0.65)
          ctx.lineTo(x + 48, y - 78 + w2 * 0.9)
          ctx.bezierCurveTo(x + 32, y - 77 + w2, x + 17, y - 81 + w1, x + 2, y - 76)
          ctx.closePath()
          ctx.fillStyle = cloth
          ctx.fill()
          // Painted fold shading & gold hem highlight.
          if (typeof ctx.createLinearGradient === 'function') {
            const fold = ctx.createLinearGradient(x + 2, y - 100, x + 48, y - 78)
            fold.addColorStop(0, 'rgba(255, 244, 200, 0.24)')
            fold.addColorStop(0.35, 'rgba(18, 28, 44, 0.22)')
            fold.addColorStop(0.68, 'rgba(255, 244, 200, 0.2)')
            fold.addColorStop(1, 'rgba(18, 28, 44, 0.28)')
            ctx.fillStyle = fold
            ctx.fill()
          }
          ctx.strokeStyle = '#ffd470'
          ctx.lineWidth = 1.4
          ctx.stroke()
          ctx.restore()
        },
      })
    }
  }
  return items
}

// Smooth reversals happen at stalls, doorways and steps. A returning porter
// walks empty-handed. Nobody changes costume or teleports mid-crossing.
export function pedestrians(n, time, freight) {
  const people = []
  function add(x, y, facing, action, variant, offset = 0, depth = 0) {
    people.push({
      x,
      y,
      facing,
      action,
      variant,
      depth,
      walking: action === 'walk' || action === 'carry',
      time: time + offset,
      height: 38 + (y - 340) * 0.084 + (variant % 3) * 1.35,
    })
  }
  add(399, 543, -1, 'sell', 3)
  add(1268, 545, 1, 'sell', 7, 0.73)
  add(291, 568, 1, 'idle', 2)
  add(1390, 565, -1, 'idle', 4)
  add(1130, 603, -1, 'hammer', 6)
  add(1160, 598, -1, 'idle', 2)
  const lanes = [
    [246, 431, 1431, 467],
    [1096, 371, 542, 393],
    [396, 532, 1252, 501],
    [688, 564, 972, 356],
    [1296, 421, 525, 531],
    [484, 392, 971, 575],
    [1170, 564, 717, 352],
    [636, 361, 1088, 422],
    [1220, 535, 439, 475],
    [560, 592, 180, 596],
    [1190, 595, 1512, 598],
    [975, 378, 655, 554],
    [206, 455, 1074, 407],
    [507, 550, 1165, 439],
    [606, 388, 1374, 431],
    [805, 545, 488, 429],
    [1202, 466, 861, 386],
    [493, 442, 911, 510],
    [730, 390, 1230, 541],
    [679, 558, 494, 422],
    [1304, 443, 236, 420],
    [316, 463, 1097, 420],
    [440, 544, 1121, 481],
    [1194, 552, 993, 363],
  ]
  for (let k = 0; k < Math.min(lanes.length, 7 + Math.floor(n * 0.55)); k++) {
    const [x, y, u, v] = lanes[k]
    const duration = Math.hypot(x - u, y - v) / (38 + ((k * 7) % 21))
    const phase = (time + (k * 13.17 + 4.2)) % ((duration + 2) * 2)
    const out = phase < duration + 2,
      leg = phase % (duration + 2)
    const p = out ? clamp(leg / duration) : 1 - clamp(leg / duration)
    const act = leg > duration ? 'idle' : k % 5 === 2 && out ? 'carry' : 'walk'
    add(
      x + (u - x) * p,
      y + (v - y) * p + sin(p * PI) * ((k % 3) - 1) * 17,
      (out ? 1 : -1) * Math.sign(u - x),
      act,
      k,
      k * 0.311,
      Math.abs(v - y) > Math.abs(u - x) * 0.35 ? (out ? 1 : -1) * Math.sign(v - y) : 0,
    )
  }
  if (freight) {
    for (const j of [-1, 1]) {
      const p = (time * 0.051 + (j === 1 ? 0.45 : 0)) % 1
      const r = clamp((p < 0.5 ? p : 1 - p) * 2.3)
      add(
        843 + j * (36 + 363 * r),
        610 - 138 * Math.min(1, r * 2.7) + 59 * r,
        p < 0.5 ? j : -j,
        p < 0.5 ? 'carry' : 'walk',
        j + 4,
        0.74 * j,
        r * 2.7 < 1 ? (p < 0.5 ? -1 : 1) : 0,
      )
    }
  }
  return people.sort((a, b) => a.y - b.y)
}

function liveCrowd(n, time, freight, trip, env, life, mood) {
  // Open land & Frontier camp have small pioneer crews instead of a crowded market.
  if (n === 0) {
    return [
      { x: 922, y: 492, height: 42, facing: -1, variant: 1, time, action: 'sketch' },
    ]
  }
  if (n < 3) {
    const walkP = (sin(time * 0.35) + 1) / 2
    return [
      { x: 752, y: 502, height: 43, facing: 1, variant: 5, time, action: 'idle' },
      { x: 1024, y: 562, height: 45, facing: 1, variant: 0, time, action: 'hammer' },
      {
        x: 620 + walkP * 340,
        y: 540 + sin(walkP * PI) * 16,
        height: 44,
        facing: cos(time * 0.35) >= 0 ? 1 : -1,
        variant: 2,
        time,
        walking: true,
        action: cos(time * 0.35) >= 0 ? 'carry' : 'walk',
      },
    ].sort((a, b) => a.y - b.y)
  }
  // In a village (3–11), trim the crowd slightly so it feels cozy and distinct from a metropolis.
  const raw = pedestrians(n, time, freight)
  const list = n < 12 ? raw.filter((_, idx) => idx !== 1 && idx !== 3).slice(0, 12) : raw
  const night = mood === 'night' || mood === 'dusk' || env?.upkeepStage === 'misted'
  const cheering = life?.isCheering(time)
  const speak = life?.speakAt(time)
  const shipNear = freight && trip.t > 5.5 && trip.t < 15.5
  const out = list.map((p, waveId) => {
    let { action, facing } = p
    if (life?.isWaving(waveId, time)) {
      action = 'wave'
    } else if (cheering && action === 'walk' && p.x > 420 && p.x < 1250) {
      action = 'cheer'
    } else if (shipNear && p.y > 570 && Math.abs(p.x - trip.x) < 280 && action === 'idle') {
      facing = trip.x >= p.x ? 1 : -1
      action = 'wave'
    } else if (night && action === 'walk' && p.variant % 3 === 0) {
      action = 'lantern'
    }
    if (speak && action === 'idle' && Math.hypot(p.x - speak.x, p.y - speak.y) < 260) {
      facing = speak.x >= p.x ? 1 : -1
    }
    return { ...p, waveId, action, facing }
  })
  // Add seated residents when Promenade Benches are commissioned!
  if (env?.profile?.props?.includes('benches')) {
    out.push(
      { x: 518, y: 622, height: 44, facing: 1, variant: 3, time, action: 'sit' },
      { x: 1152, y: 622, height: 44, facing: -1, variant: 5, time: time + 0.9, action: 'sit' },
    )
  }
  return out.sort((a, b) => a.y - b.y)
}

function drawTackle(ctx, { x: dx, y: lineY }) {
  line(ctx, pulley.x, pulley.y, dx, lineY, '#39231b', 2.7)
  line(ctx, pulley.x - 0.5, pulley.y, dx - 0.5, lineY, '#e6c084', 0.95)
  oval(ctx, dx, lineY, 3.6, 4.5, '#492d20')
  oval(ctx, dx - 0.6, lineY - 1, 2.3, 2.5, '#e6ad52')
  ctx.beginPath()
  ctx.arc(dx + 2.5, lineY + 5.5, 3, -PI * 0.2, PI, false)
  ctx.strokeStyle = '#39231b'
  ctx.lineWidth = 2
  ctx.stroke()
}

function drawShip(ctx, images, trip) {
  const { t, x, y, direction, speed } = trip
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(direction, 1)
  for (let i = 0; i < 38; i++) {
    const p = (i * 0.33 + t * 0.7) % 1
    const fx = 97 - 230 * p - speed * 125 * p
    const fy = cos(i * 8.21) * (5 + p * 20)
    line(
      ctx,
      fx,
      fy,
      fx + 8 + speed * 28,
      fy + sin(i + t * 2) * 3,
      'rgba(206,255,252,' + (1 - p) * 0.67 + ')',
      2,
    )
  }
  if (typeof ctx.createRadialGradient === 'function') {
    ctx.save()
    ctx.scale(1, 0.12)
    const hullShade = ctx.createRadialGradient(0, 0, 12, 0, 0, 114)
    hullShade.addColorStop(0, 'rgba(4, 40, 62, 0.62)')
    hullShade.addColorStop(0.65, 'rgba(4, 45, 70, 0.34)')
    hullShade.addColorStop(1, 'rgba(4, 45, 70, 0)')
    ctx.fillStyle = hullShade
    ctx.beginPath()
    ctx.arc(0, 0, 114, 0, 2 * PI)
    ctx.fill()
    ctx.restore()
  } else {
    oval(ctx, 0, 0, 108, 12, '#04314cab')
  }
  const hull = images.props ? trip.trip % 3 : trip.trip % 2
  const [sheet, tile, w, h] =
    hull === 2 ? ['props', 5, 224, 196] : hull === 1 ? ['cargo', 4, 220, 184] : ['cargo', 3, 202, 192]
  ctx.save()
  ctx.scale(1, -0.35)
  ctx.globalAlpha = 0.19
  sprite(ctx, images, sheet, tile, 0, 0, w, h)
  ctx.restore()
  ctx.rotate(0.015 * sin(t * 2.2))
  sprite(ctx, images, sheet, tile, 0, 0, w, h)
  ctx.restore()
}

function air(ctx, images, place, n, time, festival, life, lights) {
  const hits = []
  if (n >= 9 && place.ship !== 3) {
    const x = 836 + 470 * cos(1.07 + time * 0.071)
    const y = 146 + 30 * sin(time * 0.41)
    sprite(
      ctx,
      images,
      'guild',
      place.ship,
      x,
      y,
      place.ship === 1 ? 108 : 145,
      117,
      sin(1.07 + time * 0.071) < 0,
    )
    hits.push({ kind: 'airship', x, y: y - 48, r: 58 })
  }
  for (let k = 0; k < 6; k++) {
    const scale = 0.72 + (k % 3) * 0.16
    const speed = 28 + (k % 3) * 9
    const x = ((time * speed + k * 211 + 101) % (width + 120)) - 60,
      y = 66 + 22 * sin(time * 0.42 + k * 0.79) + (k % 3) * 14
    const wing = (5.5 * sin(time * (4.6 + (k % 3) * 0.5) + k * 1.4) + 2.5) * scale
    const span = 11 * scale
    ctx.beginPath()
    ctx.moveTo(x - span, y - wing)
    ctx.quadraticCurveTo(x - span * 0.48, y - 5 * scale, x, y)
    ctx.quadraticCurveTo(x + span * 0.48, y - 5 * scale, x + span, y - wing)
    ctx.strokeStyle = '#66483e66'
    ctx.lineWidth = 3.2 * scale
    ctx.stroke()
    ctx.strokeStyle = '#fffdeb'
    ctx.lineWidth = 2.0 * scale
    ctx.stroke()
  }
  // Draw luminous festival & released lanterns after the evening atmosphere wash
  // so night makes them glow instead of dimming them.
  const drawLanterns = (c) => {
    if (festival) {
      const theme = n >= 36 ? (Math.floor(n / 12) - 3) % 4 : 0
      const color = ['#ff9932', '#ee597c', '#6dfcd6', '#ff6749'][theme]
      for (let k = 0; k < 15 + (n % 12); k++) {
        const p = (time * 0.054 + k * 0.7234) % 1
        const x = 332 + ((k * 357) % 987) + 21 * sin(time + k * 4)
        const y = 386 - p * 416
        const r = 5 + 3 * sin(k * 67)
        oval(c, x, y, r * 1.9, r * 2.3, color + '44')
        oval(c, x, y, r, r * 1.3, color)
        oval(c, x, y + r * 0.4, r * 0.55, r * 0.7, '#fff8b6')
      }
    }
    if (life) drawReleasedLanterns(c, life, time)
  }
  if (lights) lights.push(drawLanterns)
  else drawLanterns(ctx)
  return hits
}

function drawHoverHalo(ctx, hovered, time) {
  if (!hovered || ['water', 'sky', 'spot'].includes(hovered.kind)) return
  let cx = hovered.x
  let cy = hovered.y
  let rx = Math.max(18, Math.min(48, (hovered.r || 28) * 0.78))
  let ry = rx * 0.34
  if (hovered.kind === 'plot' && hovered.plot) {
    cx = hovered.plot.x
    cy = hovered.plot.y + 2
    rx = Math.min(96, hovered.plot.size * 0.38)
    ry = rx * 0.28
  } else if (['person', 'advisor', 'musician'].includes(hovered.kind)) {
    cy = hovered.person ? hovered.person.y + 1 : hovered.advisor ? hovered.advisor.y + 1 : hovered.y + 22
    rx = 22
    ry = 7
  } else if (hovered.kind === 'stall' || hovered.kind === 'fountain' || hovered.kind === 'district') {
    cy = hovered.y + (hovered.r || 28) * 0.75
    rx = Math.min(64, (hovered.r || 32) * 0.92)
    ry = rx * 0.3
  }
  if (typeof cx !== 'number' || typeof cy !== 'number') return
  const pulse = 0.72 + 0.28 * sin(time * 4.2)
  ctx.save()
  if (typeof ctx.createRadialGradient === 'function') {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(1, ry / rx)
    const g = ctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx + 8)
    g.addColorStop(0, `rgba(255, 232, 152, ${0.26 * pulse})`)
    g.addColorStop(0.75, `rgba(255, 224, 128, ${0.38 * pulse})`)
    g.addColorStop(1, 'rgba(255, 224, 128, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, rx + 8, 0, 2 * PI)
    ctx.fill()
    ctx.restore()
  }
  ctx.strokeStyle = `rgba(255, 238, 174, ${0.48 + 0.24 * pulse})`
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.ellipse(cx, cy, rx + pulse * 2, ry + pulse * 0.8, 0, 0, 2 * PI)
  ctx.stroke()
  ctx.restore()
}

function drawPings(ctx, pings, time) {
  for (const ping of pings) {
    const age = time - ping.born
    if (age < 0 || age > 0.85) continue
    const p = age / 0.85
    const alpha = (1 - p) * (1 - p)
    ctx.save()
    ctx.strokeStyle = `rgba(255, 232, 152, ${alpha * 0.9})`
    ctx.lineWidth = 2.4 * (1 - p * 0.5)
    ctx.beginPath()
    ctx.arc(ping.x, ping.y - p * 16, 8 + p * (ping.radius || 28), 0, 2 * PI)
    ctx.stroke()
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * 2 * PI + p * 0.8
      const d = 10 + p * (ping.radius || 28) * 1.15
      const sx = ping.x + cos(a) * d
      const sy = ping.y - 8 - p * 18 + sin(a) * d * 0.55
      oval(ctx, sx, sy, 2.5 * (1 - p * 0.5), 2.5 * (1 - p * 0.5), `rgba(255, 246, 198, ${alpha})`)
    }
    ctx.restore()
  }
}

export function paint(ctx, images, model, time, trip, plot, progress, pings = [], env = null, life = null, hovered = null) {
  const { place, n, land, routes } = model
  const activeEnv = env || {
    n,
    place,
    name: '',
    season: 0,
    upkeepStage: '',
    festival: n >= 36,
    mood: 'auto',
    weather: 'season',
    profile: { props: [], motto: '', ware: '', color: '' },
    errands: [],
    envoys: [],
    pennants: [],
    openTasks: [],
    regionWonders: [],
    souvenirs: [],
  }
  const mood = resolveMood(activeEnv)
  const weather = resolveWeather(activeEnv)
  const bg = backdropFor(place, n)
  const img = images[bg] || images[scenery(place)]
  if (img) ctx.drawImage(img, 0, 0, width, height)

  // Draw night sky stars behind skyline wonders, ridges and spires.
  drawSkyStars(ctx, width, height, activeEnv, time, mood)

  const hits = []
  if (n >= 12) drawSkyline(ctx, images, activeEnv.regionWonders || [], hits, mood === 'night' || mood === 'dusk')

  const glintRgb =
    mood === 'golden' ? '255,232,168' : mood === 'night' ? '184,218,248' : mood === 'dusk' ? '218,208,244' : '212,255,255'
  for (let i = 0; i < 120; i++) {
    const x = 80 + ((i * 563) % 1510) + 6 * sin(i + time * 1.8)
    const y = 703 + ((i * 71) % 225) + 2.5 * sin(i * 37 + time)
    const a = sin(i * 2.7 + time * 1.4)
    if (a < 0.08) continue
    const len = (10 + (i % 4) * 5) * a
    line(ctx, x, y, x + len, y + 0.6, `rgba(${glintRgb},${(a * (mood === 'night' ? 0.34 : 0.48)).toFixed(3)})`, 1.4 + (i % 2) * 0.6)
  }
  if (life) drawWaterEffects(ctx, life, time)
  drawGroundDecals(ctx, activeEnv, time)

  // Unified 2.5D depth-sorted pass: every standing building, market stall, prop,
  // villager, advisor, crane, banner arch, swan, and ship sorts by ground/waterline y.
  const scene = []
  const emotes = []
  let order = 0
  const push = (z, kind, draw) => scene.push({ z, kind, order: order++, draw })

  // Terrace structures appear from Village (n >= 3). Open land & Camp use clearing/camp props.
  const shownPlots = n >= 3 ? land : []
  const quiet = activeEnv.scenes?.some((s) => s.kind === 'watch')
  // The districts a calling raised stand on the lawn, in front of the castle's wings.
  const districts = (activeEnv.districts || []).filter((d) => images[d.sheet])
  for (const d of districts) {
    push(d.y, 'district', () => {
      shadow(ctx, d.x, d.y, d.size * 0.9)
      drawDistrict(ctx, images[d.sheet], d)
      hits.push({ kind: 'district', label: d.label, x: d.x, y: d.y - d.size * 0.45, r: d.size * 0.45 })
    })
  }
  const stageItems = life ? collectStageDrawables(activeEnv, life, time, mood) : { ground: [], air: [], lights: [] }
  for (const b of shownPlots) {
    const amt = (b.at === plot?.at ? progress : 1) * b.raised
    push(b.y, 'plot', () => {
      build(ctx, images, b, amt, time)
      // On the quiet watch the workshops go dark, but the beacon stays lit.
      if (amt >= 1 && (!quiet || b.sheet === 'spires')) drawPlotLife(ctx, b, place, n, time, mood, stageItems.lights)
      const height = b.size * (b.sheet === 'spires' ? 0.98 : 0.9) * Math.min(1, amt * 1.14)
      hits.push({ kind: 'plot', plot: b, x: b.x, y: b.y - height / 2, w: b.size * 0.4, h: height / 2 })
    })
  }

  if (n >= 12 && images.props) {
    push(356, 'fountain-base', () => {
      shadow(ctx, 836, 356, 108)
      sprite(ctx, images, 'props', 0, 836, 356, 108)
    })
  }

  for (const item of marketDrawables(time, n, place, life, activeEnv)) {
    push(item.z, item.kind, () => item.draw(ctx, images, hits))
  }

  for (const item of stageItems.ground) {
    push(item.z, item.kind, () => item.draw(ctx, images, hits))
  }

  const hasTrade = routes.length > 0 && n >= 9
  const crowd = life?.getCrowd
    ? life.getCrowd(activeEnv, time, trip, hasTrade, mood, weather, plot && progress < 1 ? plot : null)
    : liveCrowd(n, time, hasTrade, trip, activeEnv, life, mood)
  const { people, stations } = workParty(activeEnv.scenes || [], shownPlots, terrace(place).pad, time, activeEnv.profile)
  for (const site of stations) {
    if (site.work.kind === 'build') push(site.y - 35, 'work-frame', () => stationFrame(ctx, site, hits))
    push(site.y, 'work', () => stationBase(ctx, images, site, hits))
  }
  for (const resident of [...crowd, ...people]) {
    push(resident.y, 'person', () => {
      if (resident.action === 'lantern') {
        const light = lanternLight(ctx, resident)
        if (mood === 'night' || mood === 'dusk') stageItems.lights.push(light)
      }
      // Bystanders turn to watch nearby work, leaving passersby on course.
      const nearby = resident.action === 'idle' && !resident.work &&
        people.find((p) => Math.hypot(p.x - resident.x, p.y - resident.y) < 125)
      if (nearby) {
        person(ctx, images, { ...resident, facing: nearby.x > resident.x ? 1 : -1,
          action: nearby.work.kind === 'parade' ? 'wave' : 'idle' })
      } else person(ctx, images, resident)
      hits.push({
        kind: 'person',
        work: resident.work,
        person: resident,
        x: resident.x,
        y: resident.y - resident.height * 0.5,
        r: resident.height * 0.68,
      })
      if (resident.emote && resident.emoteAlpha > 0.05) {
        emotes.push({
          x: resident.x,
          y: resident.y - resident.height - 14,
          kind: resident.emote,
          alpha: resident.emoteAlpha,
          time,
        })
      }
    })
  }

  for (const v of councilVisitors(activeEnv)) {
    push(v.y, 'advisor', () => drawAdvisor(ctx, images, v, time, hits))
  }

  if (activeEnv.festival && n >= 12 && images.props) {
    push(605, 'festival-arch', () => {
      shadow(ctx, 706, 605, 140)
      sprite(ctx, images, 'props', 4, 706, 605, 152)
    })
  }

  if (hasTrade) {
    const { incoming, cell } = trip.freight || { incoming: routes[trip.trip % routes.length].to === model.id }
    const market = marketFrame(trip, incoming)
    push(613, 'crane', () => {
      shadow(ctx, 990, 613, 171)
      sprite(ctx, images, 'cargo', 5, 990, 613, 171)
    })
    // A lowered rope crosses in front of the hull as it reaches the load.
    push(market.hook.y > 615 ? trip.y + 0.5 : 614, 'tackle', () => drawTackle(ctx, market.hook))
    if (cell != null && images.dockhands && images['quay-market'] && images['quay-crew'] && images.wares) {
      collectMarket(push, ctx, images, trip, market, cell, hits)
    }
    push(trip.y, 'ship', () => {
      drawShip(ctx, images, trip)
      hits.push({ kind: 'ship', trip, x: trip.x, y: trip.y - 68, r: 113 })
    })
  }

  scene.sort((a, b) => a.z - b.z || a.order - b.order)
  for (const item of scene) item.draw()

  // Overhead air pass: startled flying pigeons, shaken petals, airships, birds, sky lanterns.
  for (const item of stageItems.air) item.draw(ctx, images, hits)
  hits.push(...air(ctx, images, place, n, time, activeEnv.festival, life, stageItems.lights))

  drawAtmosphere(ctx, width, height, activeEnv, time, mood, weather)
  // A finished district's windows shine through the dark, as they do on the map.
  if (districtsShine(activeEnv, mood))
    for (const d of districts) {
      const lights = d.built === 3 && images[d.sheet + '-lights']
      if (!lights) continue
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      drawDistrict(ctx, lights, d)
      ctx.restore()
    }
  lightFlames(ctx, stageItems.lights)

  // Floating emotes, Arrange Plaza pads, hover halos, and click pings stay unobstructed above the scene.
  for (const emote of emotes) emoteBubble(ctx, emote)
  if (activeEnv.arranging) hits.push(...drawArrangeOverlay(ctx, activeEnv, time))
  if (hovered) drawHoverHalo(ctx, hovered, time)
  if (pings.length) drawPings(ctx, pings, time)

  return { crowd, hits }
}
