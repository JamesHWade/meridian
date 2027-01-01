const TAU = Math.PI * 2
const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

function shape(ctx, fill, stroke, width, draw) {
  ctx.beginPath()
  draw(ctx)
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

function stroke(ctx, color, width, draw) {
  ctx.beginPath()
  draw(ctx)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function ovalPath(ctx, x, y, rx, ry) {
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU)
    return
  }
  // ellipse() is present in every browser Canvas 2D context; this fallback is
  // useful for the tiny recording contexts used by local smoke tests.
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(rx, ry)
  ctx.arc(0, 0, 1, 0, TAU)
  ctx.restore()
}

function oval(ctx, x, y, rx, ry, fill, outline = null, width = 0.7) {
  ctx.beginPath()
  ovalPath(ctx, x, y, rx, ry)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (outline) {
    ctx.strokeStyle = outline
    ctx.lineWidth = width
    ctx.stroke()
  }
}

function poly(ctx, points, fill, outline = null, width = 0.7) {
  shape(ctx, fill, outline, width, (path) => {
    path.moveTo(points[0][0], points[0][1])
    for (let i = 1; i < points.length; i++) path.lineTo(points[i][0], points[i][1])
    path.closePath()
  })
}

function line(ctx, x1, y1, x2, y2, color, width = 0.8) {
  stroke(ctx, color, width, (path) => {
    path.moveTo(x1, y1)
    path.lineTo(x2, y2)
  })
}

// Three rows per resident, side, back and front. Each row begins with
// three walking poses, two with a crate and two with a lantern.
export const residentCount = 8
const columns = 11, rows = 3, tile = 128
const poses = { idle: 7, wave: 8, cheer: 10, sit: 18, sell: 19, hammer: 20, sketch: 29, play: 30, lantern: 32 }
const steps = [0, 1, 2, 1]
const wrap = (n, m) => ((n % m) + m) % m

// Crop the head and shoulders from the same idle pose, even when the
// speaker is waving or carrying something. One portrait is half a cell.
export function residentPortrait({ variant = 0 } = {}) {
  const wide = columns * 2, high = residentCount * rows * 2
  const x = (poses.idle * 2 + 0.5) / (wide - 1)
  const y = wrap(variant, residentCount) * rows * 2 / (high - 1)
  return `background: url(art/residents.webp) no-repeat ${x * 100}% ${y * 100}% / ${wide * 100}% ${high * 100}%, radial-gradient(#345a6e, #122839)`
}

function poseFor({ action, walking, depth = 0 }, step, time) {
  const row = depth < 0 ? 1 : depth > 0 ? 2 : 0
  if (action === 'walk') return row * columns + steps[step]
  if (action === 'carry') return row * columns + 3 + (walking ? step % 2 : 0)
  if (action === 'lantern' && walking) return row * columns + 5 + step % 2
  if (action === 'play' && walking) return poses.play + step % 2
  if (action === 'hammer') return poses.hammer + Number(Math.sin(time * 4.5) < 0)
  if (action === 'wave') return poses.wave + Number(Math.sin(time * 10) < 0)
  return poses[action] ?? poses.idle
}

function softShadow(ctx, x, y, rx, ry) {
  let fill = '#23192966'
  if (typeof ctx.createRadialGradient === 'function') {
    const g = ctx.createRadialGradient(x, y, 0, x + rx * 0.08, y, rx)
    g.addColorStop(0, '#23192988')
    g.addColorStop(0.58, '#2d203552')
    g.addColorStop(1, '#39291900')
    fill = g
  }
  oval(ctx, x, y, rx, ry, fill)
}

// Ground coordinates and hit targets stay with the caller. Feet end four
// pixels above the bottom of the cell, including on a passing step.
export function person(ctx, images, resident = {}) {
  if (!ctx || typeof ctx.save !== 'function') return
  const { x = 0, y = 0, action, height = 42, variant = 0, time = 0, facing = 1, distance = x } = resident
  // Work parties patrol a horizontal line, so x measures their stride directly.
  const size = height * tile / 120
  const step = wrap(Math.floor(distance / 10), steps.length)
  const pose = poseFor(resident, step, time)
  const index = wrap(variant, residentCount)
  const row = index * rows + Math.floor(pose / columns)
  const jump = action === 'cheer' ? Math.max(0, Math.sin(time * 6.8)) * height * 0.08 : 0
  ctx.save()
  ctx.translate(x, y)
  softShadow(ctx, 1, 0, height * 0.28, height * 0.068)
  ctx.scale(facing, 1)
  ctx.translate(0, -jump)
  if (action === 'play' || action === 'sketch') ctx.rotate(Math.sin(time * 5) * 0.035)
  if (images?.residents) {
    ctx.drawImage(images.residents, (pose % columns) * tile, row * tile, tile, tile,
      -size / 2, -size * 124 / tile, size, size)
  }
  if (resident.umbrella && ['walk', 'idle', 'lantern', 'sit'].includes(action)) {
    const top = action === 'sit' ? 0.76 : 1
    // Carry the umbrella in the free hand.
    const side = action === 'lantern' && lanternOffset(resident) > 0 ? -0.24 : action === 'sit' ? 0.16 : 0.24
    streetProp(ctx, images, index % 2 ? 'crimson' : 'teal', height * side, height * (0.52 - top), height, height * 0.86)
  }
  ctx.restore()
}

// Flame center in each of the four lantern poses, relative to the feet.
function lanternOffset({ walking, depth }) {
  return !walking ? 0.32 : depth > 0 ? -0.23 : depth < 0 ? 0.28 : 0.36
}

export function flame({ x = 0, y = 0, facing = 1, height = 42, walking, depth } = {}) {
  const across = lanternOffset({ walking, depth })
  const above = !walking ? 0.72 : depth > 0 ? 0.41 : 0.46
  return { x: x + facing * height * across, y: y - height * above }
}

const props = {
  lamp: 0, bench: 1, board: 2, tree: 3,
  dial: 4, frame: 5, bell: 6, deck: 7,
  roof: 8, swan: 9, asleep: 10, awake: 11,
  teal: 12, crimson: 13, lantern: 14, tea: 15,
}

// Each prop is centered over its footprint on the last painted row.
export function streetProp(ctx, images, name, x, y, width, height = width) {
  const sheet = images?.['street-props']
  const cell = props[name]
  if (!sheet || cell == null) return
  ctx.drawImage(sheet, (cell % 4) * 192, Math.floor(cell / 4) * 192, 192, 192,
    x - width / 2, y - height * 187 / 192, width, height)
}

export function cat(ctx, images, { x = 0, y = 0, petted = 0, scale = 1 } = {}) {
  if (!ctx || typeof ctx.save !== 'function') return
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  softShadow(ctx, 0, 2, 18, 4.8)
  streetProp(ctx, images, petted ? 'awake' : 'asleep', 0, 4, 36)
  if (petted > 0) emoteBubble(ctx, { x: 0, y: -44 - (1 - petted) * 12, kind: 'heart', alpha: petted })
  ctx.restore()
}

export function swan(ctx, images, { x = 0, y = 0, time = 0, facing = 1, scale = 1 } = {}) {
  if (!ctx || typeof ctx.save !== 'function') return
  ctx.save()
  ctx.translate(x, y + Math.sin(time * 2.3) * 1.1)
  ctx.scale(facing * scale, scale)
  stroke(ctx, 'rgba(218, 255, 252, 0.55)', 1.4, (p) => {
    p.moveTo(-26, 3)
    p.quadraticCurveTo(-12, 6, 12, 2.5)
  })
  oval(ctx, -2, 3.2, 13, 3.1, '#083a5455')
  streetProp(ctx, images, 'swan', 0, 3, 34)
  ctx.restore()
}

const squareProps = {
  tent: 0,
  signpost: 1,
  brazier: 2,
  plaque: 3,
  post: 4,
  scaffold: 5,
  dovePerched: 6,
  doveFlying: 7,
}

// Painted Town Square props (1024x512, 4x2 cells of 256x256).
export function squareProp(ctx, images, name, x, y, width, height = width, flip = false) {
  const sheet = images?.['square-props']
  const cell = squareProps[name]
  if (!sheet || cell == null) return false
  const footY = name === 'doveFlying' ? 0.88 : 0.955
  ctx.save()
  ctx.translate(x, y)
  if (flip) ctx.scale(-1, 1)
  ctx.drawImage(sheet, (cell % 4) * 256, Math.floor(cell / 4) * 256, 256, 256, -width / 2, -height * footY, width, height)
  ctx.restore()
  return true
}

const tintedFlags = new Map()
function tintedFlagRow(sheet, color) {
  if (!color || typeof document === 'undefined' || !sheet?.width) return null
  let cached = tintedFlags.get(color)
  if (cached) return cached
  const w = 1024,
    h = 256
  const cloth = document.createElement('canvas')
  cloth.width = w
  cloth.height = h
  const cc = cloth.getContext('2d')
  if (!cc) return null
  cc.drawImage(sheet, 0, 256, w, h, 0, 0, w, h)
  cc.globalCompositeOperation = 'source-atop'
  cc.fillStyle = color
  for (let col = 0; col < 4; col++) cc.fillRect(col * 256 + 38, 0, 218, h)

  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const oc = out.getContext('2d')
  if (!oc) return null
  oc.drawImage(sheet, 0, 256, w, h, 0, 0, w, h)
  oc.globalCompositeOperation = 'multiply'
  oc.globalAlpha = 0.78
  oc.drawImage(cloth, 0, 0)
  oc.globalCompositeOperation = 'source-over'
  oc.globalAlpha = 1
  for (let col = 0; col < 4; col++) oc.drawImage(sheet, col * 256, 256, 38, h, col * 256, 0, 38, h)
  tintedFlags.set(color, out)
  return out
}

// Painted 4-frame waving banner (1024x512: row 0 crimson+gold star, row 1 neutral tintable silk).
// Pole base is aligned at (30, 246) in each 256x256 cell so x, y pins the flagpole foot cleanly.
export function paintedFlag(ctx, images, { x = 0, y = 0, height = 84, time = 0, color = '', star = false, flip = false } = {}) {
  const sheet = images?.flags
  if (!sheet) return false
  const frame = wrap(Math.floor(time * 4.5 + x * 0.03), 4)
  const tinted = !star && color ? tintedFlagRow(sheet, color) : null
  const src = tinted || sheet
  const sy = tinted ? 0 : star ? 0 : 256
  ctx.save()
  ctx.translate(x, y)
  if (flip) ctx.scale(-1, 1)
  ctx.drawImage(src, frame * 256, sy, 256, 256, -height * (30 / 256), -height * (246 / 256), height, height)
  ctx.restore()
  return true
}

// A plaza pigeon / dove that hops on cobbles and flutters away when startled.
export function pigeon(ctx, { x = 0, y = 0, time = 0, facing = 1, flying = false, lift = 0 } = {}, images = null) {
  if (!ctx || typeof ctx.save !== 'function') return
  if (images?.['square-props']) {
    ctx.save()
    ctx.translate(x, y)
    ctx.globalAlpha = Math.max(0.08, 0.24 - lift * 0.004)
    oval(ctx, 0, 0, 6.2, 1.8, '#182541')
    ctx.globalAlpha = 1
    ctx.translate(0, -lift)
    ctx.scale(facing, 1)
    if (flying) {
      const beat = Math.sin(time * 20)
      ctx.rotate(beat * 0.08 - 0.06)
      ctx.scale(1, 0.92 + beat * 0.1)
      squareProp(ctx, images, 'doveFlying', 0, 6, 26, 26)
    } else {
      const peck = Math.sin(time * 3.1) > 0.72 ? 0.18 : 0
      const hop = Math.max(0, Math.sin(time * 5.2)) * 1.4
      ctx.translate(0, -hop)
      if (peck) ctx.rotate(peck)
      squareProp(ctx, images, 'dovePerched', 0, 2, 20, 20)
    }
    ctx.restore()
    return
  }
  const outline = '#27314a'
  ctx.save()
  ctx.translate(x, y)
  ctx.globalAlpha = Math.max(0.08, 0.24 - lift * 0.004)
  oval(ctx, 0, 0, 5.2, 1.4, '#182541')
  ctx.globalAlpha = 1
  ctx.translate(0, -lift)
  ctx.scale(facing, 1)
  if (flying) {
    const flap = Math.sin(time * 22) * 8
    shape(ctx, '#d7e1ec', outline, 0.75, (p) => {
      p.moveTo(-2, -3)
      p.quadraticCurveTo(-7, -10 - flap, -11, -4 - flap)
      p.quadraticCurveTo(-5, -2, -2, -3)
    })
    oval(ctx, 0, -3.2, 5.2, 2.6, '#f4f7fb', outline, 0.8)
    shape(ctx, '#ffffff', outline, 0.75, (p) => {
      p.moveTo(0, -3)
      p.quadraticCurveTo(2, -11 + flap, -6, -9 + flap)
      p.quadraticCurveTo(-3, -3, 0, -3)
    })
    oval(ctx, 5.2, -4.6, 2.0, 1.7, '#eef3f9', outline, 0.7)
    poly(ctx, [[6.8, -4.9], [9.1, -4.2], [6.8, -3.7]], '#e7a047')
  } else {
    const peck = Math.sin(time * 3.1) > 0.72 ? 2.4 : 0
    const hop = Math.max(0, Math.sin(time * 5.2)) * 1.3
    ctx.translate(0, -hop)
    line(ctx, -1, 0, -1, -3, '#c86c4a', 0.9)
    line(ctx, 1.2, 0, 1.2, -3, '#c86c4a', 0.9)
    oval(ctx, -0.5, -5.2, 5.2, 3.2, '#dde5ef', outline, 0.8)
    oval(ctx, -2.5, -5.2, 3.2, 1.8, '#aebcd0')
    oval(ctx, 3.6 + peck * 0.4, -8.0 + peck, 2.2, 2.0, '#f3f7fc', outline, 0.75)
    poly(
      ctx,
      [
        [5.4 + peck * 0.4, -8.2 + peck],
        [7.5 + peck * 0.4, -7.5 + peck],
        [5.4 + peck * 0.4, -7.0 + peck],
      ],
      '#e7a047',
    )
    oval(ctx, 4.2 + peck * 0.4, -8.3 + peck, 0.45, 0.45, outline)
  }
  ctx.restore()
}

// Crackling frontier campfire with radial firelight and rising sparks.
export function campfire(ctx, { x = 0, y = 0, time = 0, stoked = 0, night = false } = {}) {
  if (!ctx || typeof ctx.save !== 'function') return
  const outline = '#321e18'
  const boost = 1 + Math.min(1.4, stoked) * 0.65
  const flicker = 0.92 + 0.08 * Math.sin(time * 11.3) + 0.05 * Math.cos(time * 17.1)
  ctx.save()
  ctx.translate(x, y)
  // Warm firelight pool on the grass.
  const glowR = (night ? 115 : 68) * boost * flicker
  if (typeof ctx.createRadialGradient === 'function') {
    const g = ctx.createRadialGradient(0, -8, 2, 0, -4, glowR)
    g.addColorStop(0, night ? 'rgba(255, 206, 102, 0.62)' : 'rgba(255, 198, 96, 0.34)')
    g.addColorStop(0.5, night ? 'rgba(255, 134, 48, 0.24)' : 'rgba(255, 138, 52, 0.1)')
    g.addColorStop(1, 'rgba(255, 110, 30, 0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ovalPath(ctx, 0, -4, glowR, glowR * 0.56)
    ctx.fill()
  }
  // Ring of fieldstones.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU
    oval(ctx, Math.cos(a) * 18, Math.sin(a) * 8.5, 4.8, 3.2, k % 2 ? '#8d8c86' : '#71716d', outline, 0.85)
  }
  // Crossed logs.
  line(ctx, -14, 3, 14, -4, '#5a321e', 4.6)
  line(ctx, -13, -4, 13, 3, '#724126', 4.4)
  // Multi-layered animated flame.
  const h = 24 * boost * flicker
  const lean = Math.sin(time * 7.4) * 3.5
  shape(ctx, '#ef5d26', '#8d2a12', 0.9, (p) => {
    p.moveTo(-11, 0)
    p.quadraticCurveTo(-13, -h * 0.55, lean, -h)
    p.quadraticCurveTo(13, -h * 0.55, 11, 0)
    p.closePath()
  })
  shape(ctx, '#ffaf34', null, 0, (p) => {
    p.moveTo(-7, 0)
    p.quadraticCurveTo(-8, -h * 0.45, lean * 0.7, -h * 0.76)
    p.quadraticCurveTo(8, -h * 0.45, 7, 0)
    p.closePath()
  })
  shape(ctx, '#fff3b0', null, 0, (p) => {
    p.moveTo(-3.5, 0)
    p.quadraticCurveTo(-4, -h * 0.28, lean * 0.4, -h * 0.45)
    p.quadraticCurveTo(4, -h * 0.28, 3.5, 0)
    p.closePath()
  })
  // Rising sparks.
  const sparkCount = stoked > 0 ? 11 : 5
  for (let k = 0; k < sparkCount; k++) {
    const p = (time * (0.55 + (k % 3) * 0.12) + k * 0.23) % 1
    const sx = Math.sin(k * 9 + time * 3.2) * (10 + p * 14)
    const sy = -10 - p * (54 * boost)
    ctx.globalAlpha = (1 - p) * 0.95
    oval(ctx, sx, sy, 1.8 * (1 - p * 0.4), 1.8 * (1 - p * 0.4), k % 2 ? '#fff4b4' : '#ff9f38')
  }
  ctx.globalAlpha = 1
  ctx.restore()
}

// Subtle floating visual emote icon above a chatting, listening, or happy villager.
export function emoteBubble(ctx, { x = 0, y = 0, kind = 'sparkle', alpha = 1, time = 0 } = {}) {
  if (!ctx || typeof ctx.save !== 'function' || alpha <= 0.02) return
  const bob = Math.sin(time * 3.8) * 2.2
  ctx.save()
  ctx.globalAlpha = clamp(alpha, 0, 1) * 0.92
  ctx.translate(x, y + bob)
  // Soft warm cream medallion pill with seamless pointer tail.
  oval(ctx, 0, 0, 10.5, 9.2, '#fff5d8ee', '#6c4923', 1.15)
  poly(
    ctx,
    [
      [-3.4, 7.2],
      [3.4, 7.2],
      [0, 12.2],
    ],
    '#fff5d8ee',
  )
  stroke(ctx, '#6c4923', 1.15, (p) => {
    p.moveTo(-3.2, 8.6)
    p.lineTo(0, 12.2)
    p.lineTo(3.2, 8.6)
  })
  if (kind === 'heart') {
    oval(ctx, -2.3, -1.1, 2.5, 2.5, '#e85a71')
    oval(ctx, 2.3, -1.1, 2.5, 2.5, '#e85a71')
    poly(
      ctx,
      [
        [-4.5, -0.2],
        [4.5, -0.2],
        [0, 4.8],
      ],
      '#e85a71',
    )
  } else if (kind === 'note') {
    oval(ctx, -2.2, 2.4, 2.2, 1.7, '#2d5c88')
    line(ctx, -0.4, 2.4, -0.4, -4.4, '#2d5c88', 1.4)
    line(ctx, -0.4, -4.4, 4.2, -3.0, '#2d5c88', 1.5)
    line(ctx, 4.2, -3.0, 4.2, 1.2, '#2d5c88', 1.2)
    oval(ctx, 2.6, 1.4, 1.8, 1.4, '#2d5c88')
  } else if (kind === 'chat') {
    oval(ctx, -3.6, 0, 1.4, 1.4, '#466178')
    oval(ctx, 0, 0, 1.4, 1.4, '#466178')
    oval(ctx, 3.6, 0, 1.4, 1.4, '#466178')
  } else {
    // 'sparkle' or 'wish': crisp four-point gold star.
    const color = kind === 'wish' ? '#2ba8a0' : '#d68a1c'
    poly(
      ctx,
      [
        [0, -5.2],
        [1.5, -1.5],
        [5.2, 0],
        [1.5, 1.5],
        [0, 5.2],
        [-1.5, 1.5],
        [-5.2, 0],
        [-1.5, -1.5],
      ],
      color,
    )
  }
  ctx.restore()
}


