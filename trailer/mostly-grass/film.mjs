// Mostly Grass. Every shot is a function of time, so any frame can be drawn alone.
import {
  w, h, tau, gold, cream, clamp, mix, rise, smooth, ease, step, pop, rand, local, alpha, gradient, fill,
  glow, vignette, line, star, glint, label, serif, strokeOrnament, camera, image, piece, air, flock,
  blast, clouds, cloudCut,
} from '../draw.mjs' // prettier-ignore
import { act, keyed, kick, pulse, spot, within } from './acting.mjs'
import rigs from '../../public/rigs.mjs'
import builds from './builds.json' with { type: 'json' }
import districts from '../../public/districts.json' with { type: 'json' }

const WIDE = 1619
const HIGH = 971
const CUT = { tent: 6, castle: 11, dispatch: 12.96, desk: 15.42, badger: 16.82, wonder: 19, boom: 21, burnt: 21.5, golden: 24.4, title: 26.4 }
const sites = districts.kingdom
const capital = sites[0]
const done = new Map(builds)

// Interface -------------------------------------------------------------------

function plate(c, x, y, b, d, rad = 16) {
  const edge = (i) => {
    const l = x - b / 2 + i, r = x + b / 2 - i, top = y - d / 2 + i, low = y + d / 2 - i // prettier-ignore
    c.beginPath()
    c.moveTo(l + rad, top)
    for (const [cx, cy, X, Y] of [
      [r - rad * 0.9, top + rad * 0.9, r, top + rad],
      [r - rad * 0.9, low - rad * 0.9, r - rad, low],
      [l + rad * 0.9, low - rad * 0.9, l, low - rad],
      [l + rad * 0.9, top + rad * 0.9, l + rad, top],
    ]) {
      if (X === r) c.lineTo(r - rad, top)
      else if (Y === low) c.lineTo(r, low - rad)
      else if (X === l) c.lineTo(l + rad, low)
      else c.lineTo(l, top + rad)
      c.quadraticCurveTo(cx, cy, X, Y)
    }
    c.closePath()
  }
  c.save()
  edge(0)
  c.shadowColor = '#001120cd'
  c.shadowBlur = 34
  c.shadowOffsetY = 11
  c.fillStyle = gradient(c, x - b / 2, y - d / 2, x - b * 0.38, y + d * 0.55, '#224455', '#122b3c', '#071624')
  c.fill()
  c.shadowColor = 'transparent'
  c.strokeStyle = gradient(c, x - b / 2, y, x + b / 2, y, '#d69c50', '#ffe5a0', '#fff4c4', '#c38b45', '#fff2b9')
  c.lineWidth = 4
  c.stroke()
  edge(9)
  c.strokeStyle = '#f6cc8687'
  c.lineWidth = 1.5
  c.stroke()
  c.restore()
}

function check(c, x, y, s, k) {
  local(c, x, y, s, 0, () => {
    c.beginPath()
    c.roundRect(-38, -38, 76, 76, 15)
    c.fillStyle = k > 0 ? '#247558' : '#061624'
    c.fill()
    c.strokeStyle = k > 0 ? '#9bf1b9' : gold
    c.lineWidth = 4
    c.stroke()
    if (k <= 0) return
    c.lineCap = c.lineJoin = 'round'
    const a = clamp(k * 3), b = clamp((k - 0.3) / 0.7) // prettier-ignore
    c.beginPath()
    c.moveTo(-21, 0)
    c.lineTo(-21 + 15 * a, 16 * a)
    if (b > 0) c.lineTo(-6 + 40 * b, 16 - 48 * b)
    c.strokeStyle = '#dcffcf'
    c.lineWidth = 11
    c.stroke()
  })
}

function cursor(c, x, y, press) {
  local(c, x, y, 1 - 0.25 * press, -0.23, () => {
    const pointer = new Path2D('M0 0 L16 77 L31 57 L49 90 L66 81 L47 49 L74 45 Z')
    c.shadowColor = '#041527a9'
    c.shadowBlur = 7
    c.shadowOffsetY = 5
    c.strokeStyle = '#0e2030'
    c.lineWidth = 8
    c.lineJoin = 'round'
    c.stroke(pointer)
    c.shadowBlur = 0
    c.fillStyle = gradient(c, 0, 0, 65, 60, '#ffffff', '#ffefa7', '#e3ae46')
    c.fill(pointer)
  })
}

// The nameplate each city wears on the map.
function nameplate(c, x, y, s, name, note, count, bump = 0, bg = ['#2c8b64', '#125040']) {
  local(c, x, y, s * (1 + 0.09 * bump), 0, () => {
    c.save()
    c.font = '700 44px Cinzel'
    const a = c.measureText(name).width
    c.font = '700 31px Source'
    const b = c.measureText(note).width
    c.restore()
    const wide = Math.max(a, b) + (count === '' ? 170 : 250)
    plate(c, 0, 0, wide, 112, 14)
    // The pointer below the plate.
    local(c, 0, 58, 1, tau / 8, () => {
      c.fillStyle = gradient(c, -11, -11, 11, 11, '#fff3b8', '#e0aa50')
      c.fillRect(-11, -11, 22, 22)
    })
    const left = -wide / 2 + 20
    local(c, left, 0, 1.12, 0, () => {
      const crest = new Path2D('M0 -62 L48 -48 L45 14 L34 34 L0 60 L-34 34 L-45 14 L-48 -48 Z')
      c.fillStyle = gradient(c, -45, -60, 45, 60, '#f5d085', '#fff5bf', '#c78932', '#fae4a3')
      c.fill(crest)
      c.save()
      c.scale(0.86, 0.87)
      c.fillStyle = gradient(c, -40, -60, 40, 60, ...bg)
      c.fill(crest)
      c.restore()
      star(c, 0, -5, 31, '#fff3cb')
      star(c, 0, -5, 17, '#ffe08a', tau / 8)
    })
    const x0 = left + 74
    label(c, name, x0, -17, 44, cream, 'Cinzel', 'left')
    label(c, note, x0 + 1, 27, 31, '#a8dcd2', 'Source', 'left', 0.5)
    if (count !== '') {
      line(c, wide / 2 - 92, -34, wide / 2 - 92, 34, '#e7bd6966', 2)
      label(c, count, wide / 2 - 50, -2, 46, '#f8d68e', 'Source')
    }
  })
}

// One spoken line, set where the speaker is looking.
function quote(c, text, t, a, b, x, y, size, font = 'serif') {
  const p = ease((t - a) / 0.26)
  alpha(c, p * (1 - step(t, b - 0.18, b)), () => {
    c.shadowColor = '#00101fee'
    c.shadowBlur = 26
    if (font === 'serif') serif(c, text, x, y + 22 * (1 - p), size)
    else label(c, text, x, y + 22 * (1 - p), size, cream, 'Medium', 'center', 0.5, true)
  })
}

// The growing city ------------------------------------------------------------

const upTo = (t) => 1 + builds.filter(([, T]) => T <= t).length
const tally = (t) => (t < CUT.tent ? 0 : Math.max(1, ...builds.filter(([, T]) => T <= t).map(([at]) => at)))
const stage = (n) => ['Open land', 'Camp', 'Village', 'Town', 'City'][[1, 3, 12, 24].filter((k) => n >= k).length]

// Same rule as the game. A finished stage hides everything it was built over.
function standing(t) {
  const time = (p) => (p[0] === 1 ? CUT.tent : done.get(p[0]))
  const up = capital.pieces.filter((p) => time(p) - 0.34 <= t)
  const whole = (rank) => capital.pieces.every((p) => p[1] !== rank || time(p) + 0.05 <= t)
  const floor = Math.max(0, ...[1, 2, 3, 4].filter(whole))
  return up.filter((p) => p[1] >= floor).sort((p, q) => p[1] * 30 + p[0] - q[1] * 30 - q[0]).map((p) => [p, time(p)])
}

// The crew hammers in sixteenths and lands the last blow as the walls do.
function worker(c, a, x, y, s, k, j, flip) {
  const here = pop((j + 0.36) / 0.13) * (1 - rise(j, 0.5, 0.6))
  if (here <= 0) return
  const hit = j < -0.13 ? -0.167 : 0
  const since = j - hit
  const down = since >= 0 && since < 0.075
  const wind = !down && since < 0 ? clamp(1 + since / 0.09) : 0
  const cheer = j > 0.1 ? Math.abs(Math.sin(((j - 0.1) / 0.2) * Math.PI)) : 0
  const q = down ? 0.13 * (1 - since / 0.075) : cheer ? 0.12 * (0.35 - cheer) : -0.07 * wind
  local(c, x, y - s * 0.24 * cheer, s / 512, down ? 0.03 : -0.13 * wind + 0.1 * cheer * (k % 2 ? 1 : -1), () => {
    c.scale((flip ? -1 : 1) * here * (1 + q * 0.6), here * (1 - q))
    c.drawImage(a.crew, (k % 3) * 512, down ? 512 : 0, 512, 512, -200, -478, 512, 512)
    if (down) for (let i = 0; i < 6; i++) star(c, 212 + 70 * Math.cos(i * 1.05 - 2.6) * (0.6 + since * 9), 452 + 60 * Math.sin(i * 1.05 - 2.6) * (0.6 + since * 9), 17 * (1 - since / 0.08), '#fff2b8', i)
  })
}

function dust(c, x, y, wide, t, seed) {
  if (t < 0 || t > 0.95) return
  for (let i = 0; i < 9; i++) {
    const side = (i * 0.618 + seed * 0.37) % 1, k = clamp((t - i * 0.012) / 0.8) // prettier-ignore
    const r = wide * (0.08 + 0.15 * ease(k)) * (0.8 + 0.5 * rand(i + seed))
    glow(c, x + (side - 0.5) * wide * (0.9 + 0.75 * ease(k)), y - r * 0.5 - k * wide * 0.08, r, '#f7e6c2', 0.62 * Math.sin(Math.PI * clamp(k + 0.12)), 0.8)
  }
}

// Walls rise out of their foundations. Tents go up all at once, with a snap.
function district(c, sheet, [at, , x, y, b, d, u, v], T, t, pos, scale) {
  const [px, py] = pos(x / WIDE, y / HIGH)
  const W = b * scale, H = d * scale, j = t - T // prettier-ignore
  if (at === 1) {
    const k = clamp((j + 0.06) / 0.5)
    if (k <= 0) return
    const [sx, sy] = k < 0.35 ? [mix(0.7, 0.97, k / 0.35), mix(0.05, 1.24, smooth(k / 0.35))] : k < 0.65 ? [1.02, mix(1.24, 0.9, smooth((k - 0.35) / 0.3))] : [1, mix(0.9, 1, smooth((k - 0.65) / 0.35))]
    c.drawImage(sheet, u, v, b, d, px + (W * (1 - sx)) / 2, py + H * 0.92 * (1 - sy), W * sx, H * sy)
    return
  }
  const settle = j > 0 && j < 0.42 ? 0.085 * Math.exp(-j * 9) * Math.sin(j * 34) : 0
  const shown = clamp((j + 0.34) / 0.34)
  const Y = py + H * settle, tall = H * (1 - settle) // prettier-ignore
  if (shown >= 1) {
    c.drawImage(sheet, u, v, b, d, px, Y, W, tall)
    return
  }
  const soft = 0.14
  const from = (1 - smooth(shown)) * (1 + soft) - soft
  const strip = (a, z, o) => {
    a = clamp(a)
    z = clamp(z)
    if (z <= a) return
    alpha(c, o, () => c.drawImage(sheet, u, v + d * a, b, d * (z - a), px, py + H * a, W, H * (z - a) + 0.6))
  }
  strip(from + soft, 1, 1)
  for (let i = 0; i < 10; i++) strip(from + (soft * i) / 10, from + (soft * (i + 1)) / 10, (i + 0.5) / 10)
}

function pennant(c, x, y, s, t, k, tint = '#2f78c4') {
  local(c, x, y, s, 0, () => {
    line(c, 0, 0, 0, -36, '#4d2f1b', 2.8)
    line(c, 0, 0, 0, -36, '#c08a4c', 1.2)
    c.beginPath()
    for (let i = 0; i <= 12; i++) c.lineTo(i * 1.6, -35 + 1.9 * Math.sin(i * 0.62 - t * 9 + k) * (i / 12))
    for (let i = 12; i >= 0; i--) c.lineTo(i * 1.6 - (i === 12 ? 4 : 0), -23.5 + 1.9 * Math.sin(i * 0.62 - t * 9 + k) * (i / 12))
    c.fillStyle = tint
    c.fill()
    c.fillStyle = '#ffd76e'
    c.beginPath()
    c.arc(0, -37, 2.3, 0, tau)
    c.fill()
  })
}

function smoke(c, x, y, s, t, k) {
  for (let i = 0; i < 6; i++) {
    const u = (t * 0.5 + i / 6 + k * 0.29) % 1
    glow(c, x + s * (10 * u + 5 * Math.sin(u * 7 + k)), y - s * 62 * u, s * (4 + 13 * u), '#f4ecdd', 0.42 * Math.sin(Math.PI * u) ** 0.8)
  }
}

function lamps(c, spots, pos, s, t, power) {
  if (power <= 0) return
  c.save()
  c.globalCompositeOperation = 'screen'
  spots.forEach(([x, y], i) => {
    const [px, py] = pos(x / 100, y / 100)
    const f = power * (0.8 + 0.2 * Math.sin(t * 7 + i * 2.1))
    glow(c, px, py, 38 * s, '#ff8f24', 0.5 * f)
    glow(c, px, py, 9 * s, '#ffe9a0', f)
  })
  c.restore()
}

function shade(c, color, amount, mode = 'multiply') {
  if (amount <= 0) return
  c.save()
  c.globalCompositeOperation = mode
  c.globalAlpha = clamp(amount)
  c.fillStyle = color
  c.fillRect(-60, -60, w + 120, h + 120)
  c.restore()
}

// Cloud shadows give the painted land some weather.
function weather(c, t, pace = 1, amount = 0.34) {
  c.save()
  c.globalCompositeOperation = 'multiply'
  for (let i = 0; i < 7; i++) {
    const r = 260 + 260 * rand(i + 5)
    const x = ((rand(i) * 3000 + t * 95 * pace) % 3000) - 500
    glow(c, x, 130 + 850 * rand(i + 31), r, '#39608a', amount, 0.42)
  }
  c.restore()
}

const HOP = 0.27
function tumbleweed(c, a, t) {
  const j = (t - 2.42) / 1.95
  if (j < 0 || j > 1) return
  const x = mix(430, 2080, j ** 1.1)
  const n = (t - 2.42) / HOP, phase = n % 1 // prettier-ignore
  const up = Math.sin(phase * Math.PI) * (0.65 + 0.35 * rand(Math.floor(n)))
  const ground = 600 + 40 * Math.sin(j * 5)
  // It flattens as it lands and stretches as it leaves.
  const q = 0.2 * Math.max(0, 1 - Math.min(phase, 1 - phase) / 0.16) - 0.06
  glow(c, x + 8, ground + 74, 150 - 46 * up, '#08180c', 0.95 - 0.4 * up, 0.24)
  if (phase < 0.5) for (let i = 0; i < 5; i++) glow(c, x - 40 - 34 * i * phase, ground + 60 - 46 * phase * rand(i + n), 14 + 30 * phase, '#e8d6a2', 0.5 * (1 - phase * 2), 0.7)
  local(c, x, ground + 74, 1, 0, () => {
    c.scale(1 + q * 0.7, 1 - q)
    glow(c, 0, -84 - up * 124, 92, '#2a1606', 0.85)
    local(c, 0, -84 - up * 124, 0.32, j * 15.5, () => c.drawImage(a.tumbleweed, -320, -320))
  })
}

function butterflies(c, t) {
  for (let i = 0; i < 6; i++) {
    const x = 900 + 160 * i + 60 * Math.sin(t * (0.7 + 0.2 * rand(i)) + i * 2), y = 560 + 90 * Math.sin(t * 0.9 + i * 1.7) + 40 * (i % 3) // prettier-ignore
    const flap = Math.abs(Math.sin(t * 15 + i))
    local(c, x, y, 0.8 + 0.4 * rand(i), 0.3 * Math.sin(t * 2 + i), () => {
      c.fillStyle = ['#fff3b0', '#ff9d6e', '#c9a7ff'][i % 3]
      for (const d of [-1, 1]) {
        c.beginPath()
        c.ellipse(d * 6 * flap, -2, 7 * flap + 0.6, 8, d * 0.5, 0, tau)
        c.fill()
      }
    })
  }
}

const list = [
  'Fix the build', 'Close issue #12', 'Add dark mode', 'Merge the PR', 'Rename everything', 'Rename it all back',
  'Fix flaky test', 'Fix flaky test again', 'Delete old branches', 'Update the lockfile', 'Speed up search', 'Close 9 tabs',
  'Tag a release', 'Fix the release', 'Tag another release', 'Ship it',
] // prettier-ignore

function ledger(c, t) {
  const show = ease((t - 6.7) / 0.35) * (1 - step(t, 11.05, 11.4))
  if (show <= 0) return
  const pitch = 74
  // The list climbs one row for every finished task.
  const ticked = builds.reduce((sum, [, T]) => sum + ease((t - T - 0.04) / 0.2), 0)
  c.save()
  c.translate(520 * (1 - show), 0)
  fill(c, gradient(c, 1370, 0, 1920, 0, '#04162600', '#041626c4', '#041626ee'))
  c.beginPath()
  c.rect(1440, 150, 480, 640)
  c.clip()
  list.forEach((text, i) => {
    const y = 540 + (i - ticked) * pitch
    if (y < 110 || y > 830) return
    const k = rise(t, builds[i][1] - 0.02, builds[i][1] + 0.14)
    alpha(c, (0.35 + 0.65 * clamp(1.5 - Math.abs(y - 500) / 330)) * clamp((y - 150) / 90) * clamp((800 - y) / 90), () => {
      check(c, 1512, y, 0.54, k)
      label(c, text, 1548, y, 37, k > 0 ? '#aef0c6' : cream, 'Source', 'left')
      if (k > 0) {
        c.font = '700 37px Source'
        line(c, 1548, y + 2, 1548 + c.measureText(text).width * ease(k), y + 2, '#a7e8be', 3)
      }
    })
  })
  c.restore()
}

function city(c, a, t) {
  // One camera move carries the whole first act.
  const push = step(t, 4.1, 6), pull = step(t, 6.9, 10.9) // prettier-ignore
  const zoom = mix(mix(1.5 + 0.035 * t, 2.3, push), 1.42, pull) + 0.02 * rise(t, 11, 13)
  const fx = mix(mix(0.452, 0.5, push), 0.482, pull)
  const fy = mix(mix(0.455, 0.475, push), 0.408, pull)
  const jolt = t > 11 ? 14 * Math.exp(-(t - 11) * 6) : 0
  c.save()
  // Overscan follows the jolt, so it neither shows an edge nor ends with a pop.
  c.translate(w / 2 + jolt * Math.sin(t * 91), h / 2 + jolt * Math.cos(t * 73))
  c.scale(1 + jolt / 500, 1 + jolt / 500)
  c.translate(-w / 2, -h / 2)
  const pos = camera(c, a['kingdom-wild'], zoom, fx, fy)
  const scale = (zoom * w) / WIDE
  weather(c, t < 7 ? t : 7 + (t - 7) * 5, 1, 0.3)
  if (t < 5) {
    butterflies(c, t)
    tumbleweed(c, a, t)
  }
  const now = standing(t)
  for (const [p, T] of now) district(c, a['kingdom-0'], p, T, t, pos, scale)
  const n = tally(t)
  for (const [p, T] of now) {
    const [, , x, y, b, d] = p
    const [px, py] = pos((x + b / 2) / WIDE, (y + d * 0.92) / HIGH)
    dust(c, px, py, Math.min(b, 330) * scale * (p[0] === 1 ? 0.7 : 1), (t - T) * (p[0] === 1 ? 1.7 : 1), p[0])
  }
  // The crews stay just long enough to be seen working.
  for (const [p, T] of now) {
    const [, , x, y, b, d] = p
    const j = t - T
    if (p[0] === 1 || j > 0.6 || y + d < 475) continue
    for (let i = 0; i < (b > 170 ? 3 : 2); i++) {
      const [px, py] = pos((x + b * [0.16, 0.82, 0.5][i]) / WIDE, (y + d * 0.93) / HIGH)
      worker(c, a, px, py + 6 * i, 84 * scale, i + p[0], j - 0.015 * i, i === 1)
    }
  }
  const live = stage(n)
  if (t > 8.4) for (const [i, [x, y]] of capital.banners.entries()) alpha(c, rise(t, 8.6 + i * 0.3, 8.8 + i * 0.3), () => pennant(c, ...pos(x / 100, y / 100), scale * 0.72, t, i))
  const pipes = capital.smoke[['Camp', 'Village', 'Town', 'City'].indexOf(live)] || []
  if (t > CUT.tent + 0.35) pipes.forEach(([x, y], i) => smoke(c, ...pos(x / 100, y / 100), scale, t, i))
  // The first tent lights up.
  const [tx, ty] = pos(0.557, 0.46)
  if (t > 5.9 && t < 7.6) {
    blast(c, tx, ty - 30, t - 6.02, 0.72)
    glint(c, tx + 40, ty - 190, 46 * Math.sin(Math.PI * rise(t, 6.1, 6.7)))
  }
  // Carts keep to the painted roads.
  if (t > 8.2)
    capital.roads.forEach((road, i) => {
      const u = ((t - 8.2) * 0.36 + i * 0.4) % 1, k = u * (road.length - 1), j = Math.floor(k) // prettier-ignore
      const [x, y] = [0, 1].map((q) => mix(road[j][q], road[j + 1][q], k - j))
      const [px, py] = pos(x / 100, y / 100)
      piece(c, a, 'cargo', 0, px, py + Math.abs(Math.sin(t * 11)) * -2, 27 * scale, 0.86, 0.03 * Math.sin(t * 12), i === 1)
    })
  // Two days pass over the building site.
  const night = t > 7.6 && t < 10.75 ? Math.max(0, Math.sin(((t - 7.75) / 1.45) * tau - 0.6)) ** 0.8 * rise(t, 7.7, 8) * (1 - rise(t, 10.4, 10.75)) : 0
  const dusk = t > 7.6 && t < 10.9 ? Math.max(0, Math.cos(((t - 7.75) / 1.45) * tau - 0.6)) * (1 - rise(t, 10.5, 10.9)) : 0
  shade(c, '#26347c', 0.66 * night)
  shade(c, '#ff9a4a', 0.2 * dusk * rise(t, 7.7, 8), 'overlay')
  lamps(c, capital.lamps.slice(0, 4 + Math.round(n * 0.75)), pos, scale * 0.8, t, night)
  if (t > 10.98) {
    const j = t - 11
    const [cx, cy] = pos(0.505, 0.5)
    c.save()
    c.globalCompositeOperation = 'screen'
    const [sx, sy] = pos(0.505, 0.2)
    for (let i = 0; i < 16; i++) {
      const u = (i / 16) * tau + j * 0.12
      c.beginPath()
      c.moveTo(sx, sy)
      c.lineTo(sx + 1500 * Math.cos(u - 0.05), sy + 1500 * Math.sin(u - 0.05))
      c.lineTo(sx + 1500 * Math.cos(u + 0.05), sy + 1500 * Math.sin(u + 0.05))
      const g = c.createRadialGradient(sx, sy, 60, sx, sy, 900)
      g.addColorStop(0, `rgba(255,226,140,${0.34 * Math.exp(-j * 1.5)})`)
      g.addColorStop(1, 'rgba(255,226,140,0)')
      c.fillStyle = g
      c.fill()
    }
    c.restore()
    blast(c, cx, cy, j, 1.7, 7)
    dust(c, cx, cy + 80, 1120, j * 0.8, 3)
    glint(c, sx, sy - 40, 78 * Math.sin(Math.PI * rise(j, 0.04, 0.7)))
    flock(c, j * 2.2 + 0.4, 760, 210, 1, 9)
  }
  flock(c, t, 520, 190, 0.85, 6)
  c.restore()
  clouds(c, a, 1 + t * 0.22, 0.72)
  vignette(c, 0.5)
  air(c, t, 74)

  // Nameplate.
  const [px, py] = pos(0.505, t < 6.5 ? 0.578 : 0.592)
  const last = Math.max(CUT.tent, ...builds.filter(([, T]) => T <= t).map(([, T]) => T))
  const bump = t > CUT.tent ? 1 - ease((t - last) / 0.22) : 0
  const shown = t < 5 ? ease((t - 0.5) / 0.4) * (1 - step(t, 4.05, 4.3)) : ease((t - 6.85) / 0.3) * (1 - step(t, 11.2, 11.42))
  if (t < 5) alpha(c, shown, () => nameplate(c, 1235, 800 + 30 * (1 - shown), 1.12, 'Side Project', stage(n), n))
  else alpha(c, shown, () => nameplate(c, px, Math.min(py, 930) + 30 * (1 - shown), 1, 'Side Project', stage(n), n, bump))
  ledger(c, t)

  // First task.
  const open = pop((t - 4.42) / 0.36) * (1 - step(t, 6.62, 6.9))
  if (t > 4.42 && open > 0) {
    const y = 868 + 330 * (1 - open)
    const k = rise(t, 5.7, 5.88)
    local(c, 1290, y, 1 - 0.03 * Math.sin(Math.PI * rise(t, 5.64, 5.86)), 0, () => {
      plate(c, 0, 0, 850, 188, 20)
      check(c, -326, 8, 1.02, k)
      label(c, 'FIRST TASK', -248, -40, 29, gold, 'Source', 'left', 5)
      label(c, 'Make one commit', -252, 20, 66, k === 1 ? '#dcffdc' : cream, 'Source', 'left')
    })
    blast(c, 964, y + 8, t - 5.72, 0.5)
    alpha(c, 1 - step(t, 5.95, 6.15), () => {
      const m = step(t, 4.85, 5.62)
      cursor(c, mix(1800, 962, m), mix(1030, y + 6, m) - 96 * Math.sin(Math.PI * m), Math.sin(Math.PI * rise(t, 5.62, 5.84)))
    })
  }

  if (t < 4.6) alpha(c, step(t, 0.2, 0.6) * (1 - step(t, 4.2, 4.6)), () => fill(c, gradient(c, 0, 800, 0, h, '#04162600', '#041626b8', '#041626e6')))
  if (t < 4.6) {
    quote(c, 'This is your side project.', t, 0.34, 2.42, 1235, 968, 64)
    quote(c, 'It’s… mostly grass.', t, 2.62, 4.34, 1235, 968, 64)
  }
  alpha(c, step(t, 11.3, 11.55), () => fill(c, gradient(c, 0, 790, 0, h, '#04162600', '#041626b8', '#041626e6')))
  cityFox(c, a, t, pos)
  quote(c, 'Who ordered a castle?', t, 11.5, 13.2, 1130, 958, 82)
  if (t > 11 && t < 11.12) shade(c, '#fff6d0', 0.55 * (1 - rise(t, 11, 11.12)), 'screen')
}

// He starts large, then makes room for the view.
const SHOW = [-34, 5] // Where his eyes go to meet ours.
function cityFox(c, a, t, pos) {
  const small = step(t, 6.85, 7.4)
  const enter = ease((t + 0.25) / 0.5)
  const size = mix(890, 640, small)
  const X = mix(410, 306, small) - 40 * (1 - enter), Y = mix(1120, 1106, small) + 70 * (1 - enter) // prettier-ignore
  glow(c, X, Y - size * 0.45, size * 0.72, '#ffd182', 0.24)
  // During the montage he cannot look at everything at once, though he tries.
  const looks = builds.slice(0, -1).map(([at, T]) => {
    const [, , x, y, b, d] = capital.pieces.find((p) => p[0] === at)
    const [px, py] = pos((x + b / 2) / WIDE, (y + d / 2) / HIGH)
    return [T - 0.12, [within((px - 1000) / 26, -26, 4), within((py - 480) / 16, -12, 14)], 0.07]
  })
  const jolts = builds.map(([, T]) => T)
  if (t < 11)
    return act(c, a, 'fox', X, Y, size, t, (u) => ({
      tilt: keyed(u, 0.07, [[0.1, -0.035, 0.34, 1.5], [1.5, 0.01, 0.4], [2.5, -0.03, 0.16], [2.7, 0.015, 1.1], [3.16, 0.055, 0.2, 1.2], [4.28, -0.02, 0.24, 1.4], [5.1, 0.03, 0.2], [5.84, 0.075, 0.12], [5.98, -0.085, 0.15, 2.4], [6.5, 0, 0.4], [7.6, -0.025, 0.3], [8.5, 0.02, 0.3], [9.5, -0.03, 0.4], [10.4, -0.065, 0.4], [10.88, 0.05, 0.09]]),
      turn: keyed(u, [-12, 16], [[0.08, [8, -7], 0.32, 1.3], [1.12, [-10, 0], 0.18], [1.8, [6, -4], 0.3], [2.5, [-18, 4], 0.16], [2.66, [14, -1], 1.0], [3.2, [-15, 3], 0.18, 1.1], [4.3, [8, 6], 0.24], [5.08, [-12, 2], 0.18], [5.5, [8, 8], 0.2], [5.98, [18, -16], 0.16, 2], [6.7, [6, 0], 0.4], [10.4, [12, -14], 0.4], [10.88, [-6, 14], 0.09]]),
      gaze: keyed(u, [-16, 20], [[0.05, [0, -3], 0.09], [1.06, SHOW, 0.08], [1.74, [0, -2], 0.08], [2.4, [-42, 6], 0.07], [2.56, [4, 0], 0.95], [3.16, SHOW, 0.08], [4.3, [-6, 13], 0.08], [5.02, SHOW, 0.08], [5.44, [-6, 14], 0.08], [5.97, [2, -5], 0.05], [6.68, SHOW, 0.08], ...looks, [10.36, [1, -9], 0.1]]),
      lids: keyed(u, 0.5, [[0.05, 0, 0.12], [3.14, 0.4, 0.14], [4.26, 0, 0.12], [5.04, 0.2, 0.12], [5.42, 0, 0.1], [5.84, 0.65, 0.08], [5.98, 0, 0.05], [10.88, 0.85, 0.07]]),
      wide: keyed(u, 0, [[5.98, 8, 0.07], [6.7, 1, 0.5], [10.4, 7, 0.3]]),
      brows: keyed(u, [[-6, 0], [-6, 0]], [[0.08, [[9, 0], [8, 0]], 0.2, 1.4], [1.7, [[4, 0], [4, 0]], 0.3], [2.5, [[-4, -4], [6, 0]], 0.15], [3.16, [[17, 4], [-7, -3]], 0.16, 1.6], [4.28, [[12, 0], [11, 0]], 0.18, 1.4], [5.04, [[3, 0], [15, 2]], 0.15, 1.4], [5.84, [[-10, 0], [-9, 0]], 0.1], [5.98, [[24, 0], [20, 0]], 0.13, 1.8], [6.8, [[9, 0], [8, 0]], 0.5], [10.4, [[20, 5], [17, -5]], 0.3], [10.88, [[-12, 0], [-12, 0]], 0.08]]),
      smile: keyed(u, [0, 0], [[0.3, [8, 4], 0.3], [2.5, [0, 0], 0.2], [3.14, [-13, -7], 0.2], [4.28, [9, 5], 0.2], [5.04, [15, 8], 0.15], [5.98, [4, 2], 0.1], [6.7, [13, 7], 0.3], [10.4, [2, 2], 0.3]]),
      mouth: { ah: 0.42 * pulse(u, 5.97, 0.07, 0.16) + 0.16 * pulse(u, 9.02, 0.1, 0.4), ee: 0.5 * pulse(u, 6.66, 0.16, 0.7) * (u < 7.55 ? 1 : 0), oh: 0.6 * pulse(u, 10.44, 0.14, 0.5) },
      ears: keyed(u, [-0.12, 0.12], [[0.1, [0.06, -0.05], 0.2, 2], [2.5, [-0.05, -0.1], 0.2], [3.16, [-0.2, 0.17], 0.25, 1.4], [4.28, [0.05, -0.05], 0.2, 2], [5.84, [-0.2, 0.2], 0.1], [5.98, [0.12, -0.12], 0.14, 2.6], [6.7, [0, 0], 0.4], [10.88, [-0.42, 0.42], 0.09]]),
      squash: keyed(u, 0.02, [[0.08, 0, 0.3, 2], [5.82, 0.075, 0.13], [5.97, -0.08, 0.1], [6.09, 0.035, 0.11], [6.2, 0, 0.26, 1.7], [10.86, 0.2, 0.12]]) + jolts.reduce((k, T) => k - 0.018 * kick(u, T, 12, 38), 0),
      hop: 62 * Math.sin(Math.PI * clamp((u - 5.97) / 0.23)) + jolts.reduce((k, T) => k + 9 * kick(u, T, 11, 26), 0),
      prop: keyed(u, [0, 12, 0], [[0.1, [0, -6, 0], 0.4, 1.5], [3.16, [0, 14, 0], 0.3], [4.3, [0, -14, -0.02], 0.25, 1.6], [5.98, [8, -40, -0.05], 0.16, 1.8], [6.7, [0, 0, 0], 0.4, 1.4], [10.86, [0, 24, 0.02], 0.1]]),
    }), { blink: [1.0, 2.36, 3.84, 4.24, 5.4, 6.62, 7.56, 8.92, 10.3], flick: [1.44, 4.02, 7.33, 8.67, 9.83] }) // prettier-ignore
  // One castle later. The flash hides the change of pose, and he lands in it.
  act(c, a, 'shrug', X + 14, Y, size * 1.02, t, (u) => ({
    tilt: keyed(u, -0.05, [[11.4, 0.075, 0.2, 1.8], [12.14, -0.045, 0.24, 1.5], [12.62, 0.03, 0.3]]),
    turn: keyed(u, [14, -12], [[11.4, [-6, 4], 0.2, 1.4], [12.14, [10, -6], 0.24, 1.3], [12.7, [-4, 5], 0.2]]),
    gaze: keyed(u, [18, -11], [[11.36, [0, 0], 0.07], [12.08, [17, -10], 0.08], [12.42, [0, 1], 0.07], [12.8, [15, 2], 0.07]]),
    wide: keyed(u, 9, [[11.3, 3, 0.2], [12.8, 6, 0.1]]),
    brows: keyed(u, [[20, 0], [18, 0]], [[11.4, [[7, 8], [18, -4]], 0.18, 1.6], [12.1, [[20, 0], [19, 0]], 0.18, 1.5], [12.72, [[10, 13], [10, -13]], 0.15]]),
    mouth: { oh: 0.5 * pulse(u, 11.02, 0.05, 0.28), ee: 0.62 * rise(u, 12.76, 12.9) },
    ears: keyed(u, [-0.35, 0.35], [[11.05, [0.1, -0.1], 0.18, 2.6], [11.4, [-0.06, 0.02], 0.2, 1.6], [12.72, [-0.22, 0.22], 0.2]]),
    squash: keyed(u, 0.24, [[11.0, -0.13, 0.1], [11.1, 0.05, 0.11], [11.21, 0, 0.28, 1.8], [11.36, 0.03, 0.07], [11.43, -0.02, 0.09], [11.52, 0, 0.2]]),
    hop: 66 * Math.sin(Math.PI * clamp((u - 11.02) / 0.22)),
    prop: keyed(u, [0, 30, 0], [[11.02, [0, -42, 0], 0.13], [11.15, [0, 18, 0], 0.18], [11.39, [0, -34, 0], 0.18, 2.4], [11.95, [0, -4, 0], 0.2], [12.16, [0, -38, 0], 0.18, 2.4], [12.7, [0, 4, 0], 0.25]]),
  }), { blink: [11.33, 12.05, 12.4], flick: [12.3] }) // prettier-ignore
}

// Morning dispatch ------------------------------------------------------------

const orders = [
  { lane: 'BUILD', text: 'Fix the login bug', tint: '#9fe0d6', craft: 0, go: 14.02, to: [470, 690], size: 640 },
  { lane: 'BUILD', text: 'Speed up search', tint: '#9fe0d6', craft: 1, go: 14.18, to: [1010, 545], size: 470 },
  { lane: 'SCOUT', text: 'Why is CI so slow?', tint: '#ffd98f', craft: 2, go: 14.34, to: [1500, 560], size: 620 },
  { lane: 'YOU', text: 'Finish your coffee', tint: '#d9c9ef' },
]

function order(c, { lane, text, tint }, x, y, wide, sent = false) {
  c.save()
  c.beginPath()
  c.roundRect(x - wide / 2, y - 43, wide, 86, 13)
  c.fillStyle = sent ? '#10303ff2' : '#0a2231d9'
  c.fill()
  c.strokeStyle = tint + (sent ? 'dd' : '66')
  c.lineWidth = 2.4
  c.stroke()
  c.restore()
  label(c, lane, x - wide / 2 + 28, y, 27, tint, 'Source', 'left', 3)
  label(c, text, x - wide / 2 + 158, y - 1, 45, cream, 'Source', 'left')
}

function dispatch(c, a, t) {
  const j = t - CUT.dispatch
  const lift = step(t, 13.95, 15.42)
  camera(c, a.reach, 1.42 - 0.08 * lift, 0.53 + 0.02 * j, 0.5 - 0.17 * lift, 0)
  weather(c, t, 1.3, 0.22)
  // Dawn comes in low from the right.
  shade(c, '#ffab78', 0.5)
  fill(c, gradient(c, 0, 0, 0, 620, '#ff8f8a55', '#ffc98a26', '#ffd98a00'))
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, 1700, 120, 1000, '#ff9d45', 0.5)
  glow(c, 1700, 120, 330, '#ffe9b0', 0.75)
  for (let i = 0; i < 9; i++) {
    const u = 2.2 + i * 0.17 + 0.02 * Math.sin(t + i)
    c.beginPath()
    c.moveTo(1700, 120)
    c.lineTo(1700 + 2300 * Math.cos(u), 120 + 2300 * Math.sin(u))
    c.lineTo(1700 + 2300 * Math.cos(u + 0.07), 120 + 2300 * Math.sin(u + 0.07))
    c.fillStyle = `rgba(255,214,130,${0.1 + 0.05 * Math.sin(t * 2 + i * 2)})`
    c.fill()
  }
  c.restore()
  clouds(c, a, j * 1.5, 0.8)
  flock(c, j * 1.6, 200, 170, 0.9, 7)
  vignette(c, 0.42)

  // The falcon carries the orders.
  const salute = Math.sin(Math.PI * rise(t, 14, 14.5))
  const fy = 1120 + 220 * (1 - ease((j + 0.05) / 0.45))
  glow(c, 1560, 790, 430, '#ffd182', 0.34)
  const leaving = 260 * step(t, 14.5, 15)
  act(c, a, 'courier', 1560, fy + leaving * 0.6, 660, t, (u) => ({
    // A falcon looks in jerks.
    tilt: keyed(u, 0, [[13.24, 0.07, 0.08], [13.62, -0.05, 0.08], [13.96, 0.11, 0.12], [14.12, -0.09, 0.14, 1.8], [14.42, 0.06, 0.09], [14.9, -0.04, 0.09]]),
    turn: keyed(u, [0, 0], [[13.24, [-34, 4], 0.09], [13.62, [18, -4], 0.09], [13.96, [-10, 22], 0.12], [14.12, [14, -20], 0.14, 1.6], [14.42, [-26, -8], 0.09], [14.9, [22, -10], 0.09]]),
    squash: keyed(u, 0.1, [[12.96, -0.05, 0.16], [13.12, 0, 0.3, 1.8], [13.94, 0.05, 0.1], [14.06, -0.05, 0.12], [14.2, 0, 0.25, 1.6]]),
    hop: 40 * salute,
  }))

  const open = pop((j - 0.06) / 0.34)
  const x = 700, y = 520 + 760 * (1 - open) + 1150 * step(t, 14.36, 14.86) // prettier-ignore
  const pressed = Math.sin(Math.PI * rise(t, 13.88, 14.08))
  plate(c, x, y, 930, 740, 22)
  label(c, 'MORNING DISPATCH', x, y - 306, 35, gold, 'Source', 'center', 8)
  strokeOrnament(c, x, y - 260, 330, 1)
  const slot = (i) => y - 188 + i * 104
  orders.forEach((o, i) => {
    if (!o.go || t < o.go) order(c, o, x, slot(i), 830)
    else
      alpha(c, 0.55, () => {
        c.beginPath()
        c.roundRect(x - 415, slot(i) - 43, 830, 86, 13)
        c.setLineDash([12, 10])
        c.strokeStyle = o.tint + '88'
        c.lineWidth = 2
        c.stroke()
        c.setLineDash([])
        label(c, o.lane === 'SCOUT' ? 'Scouting' : 'Sent', x, slot(i), 36, '#8eefd0')
      })
  })
  // Steam. The coffee is the player's job.
  for (let i = 0; i < 4; i++) {
    const u = (t * 0.6 + i / 4) % 1
    glow(c, x + 372 + 9 * Math.sin(u * 8 + i), slot(3) - 14 - 42 * u, 9 + 12 * u, '#fff6e0', 0.4 * Math.sin(Math.PI * u))
  }
  local(c, x + 368, slot(3) + 6, 1, 0, () => {
    c.fillStyle = '#ffe9b8'
    c.beginPath()
    c.roundRect(-18, -16, 34, 32, [3, 3, 12, 12])
    c.fill()
    c.strokeStyle = '#ffe9b8'
    c.lineWidth = 5
    c.beginPath()
    c.arc(18, -2, 9, -1.4, 1.5)
    c.stroke()
  })
  local(c, x, y + 288, 1 - 0.05 * pressed, 0, () => {
    c.beginPath()
    c.roundRect(-235, -47, 470, 94, 12)
    c.shadowColor = '#000c'
    c.shadowBlur = 14
    c.fillStyle = gradient(c, 0, -47, 0, 47, '#fff0b0', '#f2c45d', '#c98a2c')
    c.fill()
    c.shadowBlur = 0
    c.strokeStyle = '#fff6cf'
    c.lineWidth = 3
    c.stroke()
    label(c, 'Send 2 and scout 1', 0, -2, 44, '#3a2408')
  })
  blast(c, x, y + 288, t - 13.98, 0.62)
  alpha(c, 1 - step(t, 14.15, 14.35), () => {
    const m = step(t, 13.3, 13.88)
    cursor(c, mix(1340, x + 120, m), mix(1010, y + 290, m) - 50 * Math.sin(Math.PI * m), pressed)
  })

  // Each order leaves under its own craft.
  orders.forEach((o, i) => {
    if (!o.go || t < o.go) return
    const k = t - o.go
    const e = ease(k / 0.95)
    const bob = 9 * Math.sin(k * 4 + i * 2)
    const X = mix(x, o.to[0], e) + 46 * k, Y = mix(520 - 188 + i * 104, o.to[1], e) - 75 * e * k + bob // prettier-ignore
    const s = o.size * mix(0.3, 1, e) * (1 + 0.06 * k)
    const tiny = mix(0.98, 0.7, ease(k / 0.35))
    const under = Y + s * [0.02, 0.05, 0.1][i] + 74
    glow(c, X, Y - s * 0.4, s * 0.62, '#ffe0a0', 0.3)
    for (const d of [-1, 1]) line(c, X + d * s * 0.1, Y - s * 0.06, X + d * 300 * tiny, under - 38 * tiny, '#5b3b1a', 3)
    piece(c, a, 'guild', o.craft, X, Y, s, o.craft === 2 ? 0.7 : 0.94, 0.04 * Math.sin(k * 4 + i), o.craft === 0)
    local(c, X, under, tiny, 0.03 * Math.sin(k * 5 + i), () => order(c, o, 0, 0, 690, true))
    for (let q = 0; q < 16; q++) {
      const u = (rand(q + i * 20) + k * 0.9) % 1
      alpha(c, (1 - u) * 0.8, () => star(c, X - 0.3 * s + rand(q + 5) * s * 0.6 - 90 * u, under + 40 + 190 * u, 11 * (1 - u), '#fff0a8', t * 3 + q))
    }
  })
  air(c, t, 90)
}

// Review desk -----------------------------------------------------------------

function hall(c, a, zoom, fx, t) {
  camera(c, a['council-hall'], zoom, fx, 0.5, 5)
  shade(c, '#31427c', 0.66)
  fill(c, gradient(c, 0, 0, 0, h, '#050c1c90', '#0a182a22', '#050c18c8'))
}

function owlAsks(c, a, t) {
  const j = t - CUT.desk
  const f = 0.86 + 0.08 * Math.sin(t * 9) + 0.06 * Math.sin(t * 23)
  hall(c, a, 1.42 + 0.03 * j, 0.4, t)
  // She leans in a little further than is comfortable.
  const lean = step(t, 15.98, 16.5)
  const size = 1150 + 30 * j + 105 * lean, x = 506 + 14 * lean, y = 1216 + 14 * j + 48 * lean // prettier-ignore
  const lx = x + size * 0.327, ly = y - size * 0.395 // prettier-ignore
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, lx, ly, 1050, '#ff9a3a', 0.5 * f)
  c.restore()
  act(c, a, 'owl', x, y, size, t, (u) => ({
    tilt: keyed(u, -0.06, [[15.5, -0.02, 0.2], [15.92, 0.09, 0.26, 1.3], [16.3, 0.17, 0.3, 1.5]]),
    turn: keyed(u, [-8, 12], [[15.5, [12, 0], 0.26, 1.2], [15.95, [22, 6], 0.3]]),
    gaze: keyed(u, [-8, 8], [[15.52, [8, 1], 0.08], [16.24, [10, 3], 0.1]]),
    lids: keyed(u, 0.95, [[15.46, 0.3, 0.2], [15.96, 0.42, 0.2], [16.36, [0.5, 0.16], 0.16]]),
    squint: keyed(u, 0, [[15.96, 5, 0.25]]),
    brows: keyed(u, [[0, 0], [0, 0]], [[15.5, [[-7, -8], [-7, 8]], 0.2], [16.34, [[-14, -10], [15, 0]], 0.16, 1.7]]),
    ears: keyed(u, [-0.1, 0.1], [[15.5, [0.06, -0.06], 0.2, 2], [16.34, [-0.08, -0.12], 0.2, 1.6]]),
    prop: keyed(u, [0, 6, 0], [[15.92, [6, -22, 0.03], 0.34, 1.5]]),
  }), { flick: [15.5] }) // prettier-ignore
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, lx, ly, 330, '#ffb74d', 0.58 * f)
  glow(c, lx, ly, 90, '#fff4c4', 0.65 * f)
  c.restore()
  vignette(c, 0.6)
  air(c, t, 40, true)
  quote(c, '“Did you run', t, 15.56, 19, 1462, 322, 90)
  quote(c, 'the tests?”', t, 15.78, 19, 1462, 428, 90)
  const k = ease((j - 0.02) / 0.3)
  local(c, 1462, 716 + 60 * (1 - k), 1, 0, () =>
    alpha(c, k, () => {
      plate(c, 0, 0, 740, 300, 18)
      label(c, 'REVIEW DESK', -330, -98, 29, gold, 'Source', 'left', 5)
      check(c, -300, -22, 0.72, 1)
      label(c, 'Fixes the login bug', -246, -23, 48, '#dcffdc', 'Source', 'left')
      check(c, -300, 72, 0.72, 0)
      label(c, 'Tests pass', -246, 71, 48, cream, 'Source', 'left')
      const nag = Math.max(0, Math.sin((t - 15.9) * 9)) * rise(t, 15.9, 16)
      c.beginPath()
      c.roundRect(-300 - 34, 72 - 34, 68, 68, 14)
      c.strokeStyle = `rgba(255,190,90,${nag})`
      c.lineWidth = 6
      c.stroke()
    }),
  )
}

function badgerAnswers(c, a, t) {
  const j = t - CUT.badger
  hall(c, a, 1.5 + 0.035 * j, 0.62, t)
  const size = 1090 + 66 * j, x = 1330, y = 1170 + 26 * j // prettier-ignore
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, 520, 620, 1150, '#ff9a3a', 0.42 + 0.03 * Math.sin(t * 9))
  c.restore()
  // Caught. Two blinks, a search of the ceiling for a better answer, and a grin.
  act(c, a, 'badger', x, y, size, t, (u) => ({
    tilt: keyed(u, 0.0, [[17.22, -0.075, 0.24, 1.3], [17.86, -0.03, 0.2], [18.14, 0.085, 0.16, 1.9], [18.66, 0.03, 0.2]]),
    turn: keyed(u, [6, 0], [[17.22, [-22, -10], 0.24, 1.2], [17.72, [8, -14], 0.24], [18.12, [20, 6], 0.18, 1.5], [18.64, [-8, 4], 0.18]]),
    gaze: keyed(u, [9, 0], [[17.16, [-13, -8], 0.07], [17.66, [7, -9], 0.07], [17.94, [-13, 2], 0.07], [18.12, [9, 1], 0.07], [18.56, [-13, 2], 0.07], [18.76, [10, 0], 0.07]]),
    wide: keyed(u, 7, [[17.2, 3, 0.2], [18.1, 7, 0.1]]),
    brows: keyed(u, [[14, 4], [13, -4]], [[17.2, [[5, 13], [5, -13]], 0.2], [18.12, [[20, 4], [18, -4]], 0.14, 1.8], [18.62, [[11, 14], [11, -14]], 0.15]]),
    mouth: { ee: 0.72 * rise(u, 18.6, 18.76) },
    smile: keyed(u, [0, 0], [[17.2, [-7, -3], 0.2], [18.6, [12, 5], 0.16]]),
    ears: keyed(u, [0.08, -0.08], [[17.2, [-0.16, 0.16], 0.24], [18.12, [0.1, -0.1], 0.14, 2.2], [18.62, [-0.26, 0.26], 0.2]]),
    squash: keyed(u, -0.03, [[16.9, 0, 0.2], [18.08, 0.035, 0.08], [18.17, -0.025, 0.1], [18.3, 0, 0.2]]),
    prop: keyed(u, [0, 0, 0], [[17.24, [0, -26, -0.03], 0.22, 1.7], [17.86, [0, 0, 0], 0.24], [18.12, [6, -36, -0.05], 0.16, 1.9], [18.6, [0, 8, 0], 0.25]]),
  }), { flip: true, blink: [16.94, 17.07, 17.6, 18.52], flick: [16.9, 18.3] }) // prettier-ignore
  // One bead of sweat.
  const run = rise(t, 17.1, 18.75)
  if (run > 0) {
    const k = size / 1254
    const sx = x - (478 - 627) * k + 10 * run, sy = y - (1254 - 262 - 175 * run ** 1.6) * k // prettier-ignore
    local(c, sx, sy, 1.5 * ease(run * 5), 0.08, () => {
      const drop = new Path2D('M0 -17 C4 -7 10 -1 10 6 A10 10 0 0 1 -10 6 C-10 -1 -4 -7 0 -17 Z')
      c.fillStyle = gradient(c, -8, -14, 8, 14, '#e9fbff', '#8fd4f2', '#4aa3d8')
      c.fill(drop)
      c.fillStyle = '#ffffffdd'
      c.beginPath()
      c.ellipse(-3.5, 3, 2.1, 4, 0.3, 0, tau)
      c.fill()
    })
  }
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, 760, 760, 620, '#ffae54', 0.16)
  c.restore()
  vignette(c, 0.62)
  air(c, t, 34, true)
  quote(c, '“…Define', t, 17.26, 19.4, 500, 420, 104)
  quote(c, '‘run.’”', t, 18.3, 19.4, 500, 546, 104)
}

// Wonder ----------------------------------------------------------------------

const SITE = [1290, 560]

function wonder(c, a, t) {
  const j = t - CUT.wonder
  const steps = [19, 19.5, 20]
  const hit = Math.max(...steps.filter((s) => s <= t + 1e-6))
  const since = t - hit
  const k = t - CUT.boom
  // The tremble grows until something gives.
  const uneasy = rise(t, 20.3, 21) ** 1.6
  const shake = 11 * Math.exp(-since * 10) + 7 * uneasy + (k > 0 ? 46 * Math.exp(-k * 4) : 0)
  c.save()
  // Overscan, so the shake never shows the edge of the grade.
  c.translate(960 + shake * Math.sin(t * 97), 540 + shake * Math.cos(t * 83))
  c.scale(1.03 + shake / 700, 1.03 + shake / 700)
  c.translate(-960, -540)
  camera(c, a.kingdom, 1.72 + 0.035 * j + 0.05 * uneasy, 0.3, 0.45, 1.2)
  weather(c, t, 2, 0.25)
  shade(c, '#2d3f86', 0.42 * step(t, 19.6, 20.7))
  shade(c, '#ff5a1e', 0.35 * uneasy, 'overlay')
  fill(c, gradient(c, 0, 420, 1000, 520, '#021a2fd0', '#0622398f', '#092a3700'))
  const x = SITE[0], y = 1000, size = 880 // prettier-ignore
  const sun = [x, y - size * 0.735]
  glow(c, x + 30, y - 22, 500, '#001e1f', 0.85, 0.17)
  // Foundations, walls, then a crown under canvas.
  const row = steps.indexOf(hit)
  const drop = since < 0.42 ? 0.1 * Math.exp(-since * 9) * Math.sin(since * 40 + 1.2) : 0
  const cell = (row) => {
    const s = a.works.width / 3
    return [a.works, 2 * s, row * s, s, s]
  }
  const stand = (from, grow) =>
    local(c, x + 9 * uneasy * Math.sin(t * 131), y, 1, 0.016 * uneasy * Math.sin(t * 77), () => {
      c.scale(1 + drop * 0.6 - 0.03 * uneasy * Math.sin(t * 61), (1 - drop) * grow * (1 + 0.05 * uneasy * Math.sin(t * 61)))
      c.drawImage(...from, -size / 2, -size * 0.93, size, size)
    })
  if (since < 0.16 && row > 0) stand(cell(row - 1), 1)
  alpha(c, rise(since, 0, 0.08), () => stand(cell(row), mix(0.6, 1, pop(since / 0.26))))
  // Light leaks from every seam. None of the plans mention this.
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, ...sun, 60 + 420 * uneasy, '#ff9a2a', 0.95 * uneasy * (0.8 + 0.2 * Math.sin(t * 41)))
  glow(c, x, y - size * 0.4, 520 * uneasy, '#ff5a1e', 0.6 * uneasy)
  for (let i = 0; i < 13; i++) {
    const u = -2.75 + i * 0.2 + 0.04 * Math.sin(t * 9 + i), far = 1150 * rise(t, 20.42 + 0.035 * i, 20.95) // prettier-ignore
    if (far <= 0) continue
    const g = c.createRadialGradient(x, y - size * 0.45, 30, x, y - size * 0.45, far)
    g.addColorStop(0, 'rgba(255,215,120,.75)')
    g.addColorStop(1, 'rgba(255,140,40,0)')
    c.beginPath()
    c.moveTo(x, y - size * 0.45)
    c.arc(x, y - size * 0.45, far, u - 0.035, u + 0.035)
    c.closePath()
    c.fillStyle = g
    c.fill()
  }
  c.restore()
  // Rivets go first.
  for (let i = 0; i < 16; i++) {
    const born = 20.34 + 0.62 * rand(i + 60), q = t - born // prettier-ignore
    if (q < 0 || q > 0.6) continue
    const u = -0.5 - 2.1 * rand(i + 12), v = 620 + 500 * rand(i + 31) // prettier-ignore
    const [px, py] = [x + Math.cos(u) * v * q, y - size * (0.25 + 0.5 * rand(i)) + Math.sin(u) * v * q + 900 * q * q]
    line(c, px, py, px - Math.cos(u) * 34, py - Math.sin(u) * 34 - 30 * q, '#ffcf7a', 5)
    star(c, px, py, 13, '#fff3c0', t * 9)
  }
  steps.forEach((s, i) => {
    dust(c, x, y - 24, 680, t - s, i * 5)
    blast(c, x, y - 60, t - s, 0.8 + 0.15 * i, i * 17)
  })
  if (k < 0) clouds(c, a, t - 18, 0.4)
  wonderFox(c, a, t)
  if (k >= 0) boom(c, a, k)
  c.restore()
  vignette(c, 0.5)
  if (k < 0) air(c, t, 88)
  else shade(c, '#fffaf0', 1 - rise(k, 0.034, 0.13), 'source-over')
  quote(c, 'Raise a wonder!', t, 19.34, 20.86, 1290, 132, 100)
}

// He conducts it. The building has other ideas, and he is the last to hear them.
function wonderFox(c, a, t) {
  const hits = [19, 19.5, 20]
  const blown = Math.max(0, t - CUT.boom)
  const X = 352 - 1500 * blown * blown - 260 * blown, Y = 1138 - 420 * blown // prettier-ignore
  glow(c, X, Y - 380, 620, '#ffb057', 0.24 + 0.4 * rise(t, 20.4, 21))
  act(c, a, 'fox', X, Y, 850, t, (u) => ({
    tilt: keyed(u, 0.04, [[19.0, -0.03, 0.14, 1.6], [19.34, -0.1, 0.18, 1.5], [19.9, -0.045, 0.2], [20.06, -0.135, 0.2, 1.7], [20.5, 0.02, 0.18, 1.3], [20.74, -0.05, 0.1], [20.88, 0.13, 0.09], [21, -0.5, 0.3]]),
    turn: keyed(u, [0, 6], [[19.34, [14, -12], 0.2, 1.3], [20.06, [18, -20], 0.2, 1.4], [20.48, [-18, 2], 0.16, 1.2], [20.72, [12, -8], 0.1], [20.87, [-26, 20], 0.09]]),
    gaze: keyed(u, [2, -6], [[20.44, SHOW, 0.07], [20.7, [3, -8], 0.05]]),
    lids: keyed(u, 0, [[19.96, 0.2, 0.1], [20.06, 0, 0.1], [20.5, [0.22, 0.32], 0.12], [20.7, 0, 0.05], [20.87, 1, 0.07]]),
    wide: keyed(u, 2, [[20.7, 9, 0.06]]),
    brows: keyed(u, [[8, 0], [8, 0]], [[19.34, [[16, 0], [14, 0]], 0.18, 1.4], [20.06, [[22, 0], [19, 0]], 0.16, 1.5], [20.46, [[4, 0], [17, 0]], 0.14, 1.4], [20.7, [[22, 12], [19, -12]], 0.08], [20.87, [[-14, 0], [-14, 0]], 0.07]]),
    smile: keyed(u, [12, 6], [[20.46, [18, 9], 0.14], [20.72, [-12, -8], 0.09]]),
    mouth: { ee: 0.55 * pulse(u, 20.5, 0.08, 0.18) + 0.85 * rise(u, 20.72, 20.8) },
    ears: keyed(u, [0, 0], [[19.34, [0.07, -0.06], 0.18, 2], [20.72, [-0.1, 0.12], 0.08], [20.87, [-0.6, 0.55], 0.1]]),
    squash: keyed(u, 0, [[19.99, 0.04, 0.05], [20.05, -0.045, 0.1], [20.2, 0, 0.25, 1.6], [20.85, 0.15, 0.1]]) - hits.reduce((k, T) => k - 0.03 * kick(u, T, 11, 34), 0),
    hop: hits.reduce((k, T) => k + 26 * kick(u, T + 0.01, 10, 22), 0) + 5 * rise(u, 20.4, 20.9) * Math.sin(u * 120),
    prop: keyed(u, [0, 0, 0], [[19.34, [6, -34, -0.04], 0.2, 1.7], [19.94, [0, 6, 0.02], 0.12], [20.05, [14, -64, -0.09], 0.18, 1.8], [20.72, [0, 10, 0], 0.12]]),
  }), { blink: [19.24, 19.72, 20.42], flick: hits }) // prettier-ignore
}

// Boom ------------------------------------------------------------------------

const debrisAt = (i) => ({
  part: i % 6,
  u: rand(i + 3) * tau,
  pace: 520 + 1150 * rand(i + 77),
  near: 0.35 + 2.6 * rand(i + 141) ** 3,
  spin: (rand(i + 9) - 0.5) * 26,
  born: 0.02 + 0.09 * rand(i + 50),
})

function shard(c, a, part, x, y, size, rot) {
  const s = a.debris.width / 3
  local(c, x, y, size / s, rot, () => c.drawImage(a.debris, (part % 3) * s, Math.floor(part / 3) * s, s, s, -s / 2, -s / 2, s, s))
}

function boom(c, a, k) {
  const [x, y] = SITE
  // White, then a fireball that keeps coming.
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, x, y, 2600, '#ffdf9a', 1 - rise(k, 0.1, 0.4))
  c.restore()
  for (const [born, dx, dy, size, turn] of [[0, 0, 0, 1, 0.5], [0.05, -260, 90, 0.78, -0.9], [0.07, 270, 60, 0.74, 1.1], [0.1, -40, -230, 0.8, 0.7]]) {
    const q = (k - born) / 0.42
    if (q <= 0) continue
    const s = (0.5 + 1.75 * ease(q)) * size
    alpha(c, 1 - rise(k, 0.3, 0.5), () => local(c, x + dx * ease(q) * 1.6, y + dy * ease(q) * 1.6, s, turn * q + born * 40, () => c.drawImage(a.fireball, -512, -512)))
  }
  // The shock runs ahead of the smoke.
  const q = k / 0.34
  if (q > 0 && q < 1) {
    const r = 1900 * ease(q)
    local(c, x, y + 60, 1, 0, () => {
      c.scale(1, 0.62)
      const g = c.createRadialGradient(0, 0, r * 0.72, 0, 0, r)
      g.addColorStop(0, 'rgba(255,240,205,0)')
      g.addColorStop(0.72, `rgba(255,240,205,${0.5 * (1 - q)})`)
      g.addColorStop(0.92, `rgba(255,255,246,${0.95 * (1 - q)})`)
      g.addColorStop(1, 'rgba(255,240,205,0)')
      c.fillStyle = g
      c.fillRect(-r, -r, 2 * r, 2 * r)
    })
  }
  smokeWall(c, a, k)
  for (let i = 0; i < 44; i++) {
    const d = debrisAt(i), q = k - d.born // prettier-ignore
    if (q <= 0) continue
    // Bits that fly at the lens grow as they come.
    const depth = 1 + d.near * q * 3.4
    for (let g = 2; g >= 0; g--) {
      const p = q - g * 0.013
      if (p <= 0) continue
      const X = x + Math.cos(d.u) * d.pace * p * depth, Y = y + Math.sin(d.u) * d.pace * 0.8 * p * depth + 700 * p * p // prettier-ignore
      alpha(c, g ? 0.25 : 1, () => shard(c, a, d.part, X, Y, (74 + 60 * rand(i)) * depth, d.u + d.spin * p))
    }
  }
}

// Soot rolls out to fill the frame and goes dark. Then it is swept aside, middle first,
// because that is where the joke is.
function smokeWall(c, a, k, reveal = () => {}) {
  const cover = rise(k, 0.14, 0.34) * (1 - rise(k, 1.0, 1.16))
  alpha(c, cover, () => fill(c, gradient(c, 0, 0, 0, h, '#4a3b42', '#33262c')))
  for (let i = 0; i < 70; i++) {
    const col = i % 10, row = Math.floor(i / 10) // prettier-ignore
    const goal = [(col + 0.5 + 0.7 * (rand(i) - 0.5)) * 205 - 60, (row + 0.5 + 0.7 * (rand(i + 80) - 0.5)) * 170 - 40]
    const born = 0.03 + 0.14 * rand(i + 21), q = (k - born) / 0.32 // prettier-ignore
    if (q <= 0) continue
    const [ox, oy] = [goal[0] - 940, goal[1] - 520]
    const near = Math.min(1, Math.hypot(ox / 1000, oy / 600))
    const gone = ease((k - 0.98 - 0.22 * near - 0.07 * rand(i + 9)) / 0.62)
    if (gone >= 1) continue
    const u = Math.atan2(oy - 60, ox || 1), push = (1250 - 500 * near) * gone // prettier-ignore
    const X = mix(SITE[0], goal[0], ease(q)) + Math.cos(u) * push + 26 * Math.sin(k * 1.6 + i), Y = mix(SITE[1], goal[1], ease(q)) + Math.sin(u) * push * 0.75 - 240 * gone - 26 * k // prettier-ignore
    const size = mix(130, 480 + 190 * rand(i + 5), ease(q)) * (1 + 0.1 * k) * (1 - 0.35 * gone)
    alpha(c, clamp(q * 4) * (1 - gone ** 5), () => local(c, X, Y, size / 640, (rand(i + 2) - 0.5) * 2 + (rand(i + 4) - 0.5) * (k * 0.7 + 3 * gone), () => c.drawImage(a['soot-' + (1 + (i % 4))], -320, -320)))
  }
  const night = rise(k, 0.28, 0.46) * (1 - rise(k, 0.98, 1.3))
  shade(c, '#0b070b', 0.93 * night, 'source-over')
  reveal(1 - rise(k, 1.13, 1.2))
}

// Before the smoke lifts, there are only eyes. They match the painting's to the pixel.
function eyesInTheDark(c, x, y, size, t, open, strength) {
  if (open <= 0.03 || strength <= 0) return
  const at = ([px, py]) => spot(x, y, size, px, py)
  const s = size / 1254
  alpha(c, strength, () =>
    rigs.burnt.eyes.forEach((eye) => {
      const [cx, cy, rx, ry] = eye.iris
      const lid = eye.top.map(([px, py]) => [px, mix(426, py - 5, open)])
      const shape = [...lid, ...eye.low.map(([px, py]) => [px, mix(426, py, Math.min(1, open * 1.5))]).reverse()].map(at)
      c.save()
      c.beginPath()
      shape.forEach((p) => c.lineTo(...p))
      c.closePath()
      c.fillStyle = '#f7ead9'
      c.shadowColor = '#ffd9a0'
      c.shadowBlur = 22
      c.fill()
      c.shadowBlur = 0
      c.clip()
      local(c, ...at([cx, cy]), s, 0, () => {
        c.beginPath()
        c.ellipse(0, 0, rx, ry, 0, 0, tau)
        c.fillStyle = gradient(c, 0, -ry, 0, ry, '#a8620c', '#f7b51c')
        c.fill()
        c.strokeStyle = '#4a2408'
        c.lineWidth = 3
        c.stroke()
        c.beginPath()
        c.ellipse(1, 0, rx * 0.5, ry * 0.52, 0, 0, tau)
        c.fillStyle = '#1c0d08'
        c.fill()
        c.beginPath()
        c.arc(4, -12, 6, 0, tau)
        c.fillStyle = '#fff'
        c.fill()
      })
      c.restore()
    }),
  )
}

// What the smoke was hiding ----------------------------------------------------

// Tongues of fire that lick and vanish. x, y is the seat of the flame.
function flame(c, x, y, s, t, seed = 0) {
  if (s <= 0) return
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, x, y - 26 * s, 120 * s, '#ff8a22', 0.55 + 0.12 * Math.sin(t * 21 + seed))
  c.restore()
  const tongue = (wide, tall, sway, ...colors) => {
    const lean = sway * Math.sin(t * 7.3 + seed), tip = tall * (0.86 + 0.14 * Math.sin(t * 17 + seed * 2) + 0.08 * Math.sin(t * 31 + seed)) // prettier-ignore
    c.beginPath()
    c.moveTo(x - wide * s, y)
    c.bezierCurveTo(x - wide * 1.25 * s, y - tip * 0.38 * s, x + (lean - wide * 0.5) * s, y - tip * 0.55 * s, x + lean * 1.8 * s, y - tip * s)
    c.bezierCurveTo(x + (lean * 1.2 + wide * 0.35) * s, y - tip * 0.6 * s, x + wide * 1.35 * s, y - tip * 0.42 * s, x + wide * s, y)
    c.quadraticCurveTo(x, y + wide * 0.55 * s, x - wide * s, y)
    c.fillStyle = gradient(c, 0, y, 0, y - tip * s, ...colors)
    c.fill()
  }
  tongue(20, 92, 10, '#ff7a14', '#ff5a12', '#e8380600')
  tongue(14, 66, 8, '#ffd04a', '#ff9d1e', '#ff7a1400')
  tongue(8, 38, 5, '#fffbe0', '#ffe884', '#ffc23a00')
  for (let i = 0; i < 6; i++) {
    const u = (t * 1.1 + i / 6 + seed) % 1
    star(c, x + s * (14 * Math.sin(i * 2.1 + t * 3) * (0.4 + u)), y - s * (30 + 150 * u), s * 5 * (1 - u), '#ffcf6a', t * 5 + i)
  }
}

// A thread of smoke, the kind that comes off a snuffed candle.
function wisp(c, x, y, s, t, seed, strength = 1) {
  for (let i = 0; i < 22; i++) {
    const u = (t * 0.42 + i / 22) % 1
    const bend = Math.sin(u * 6 - t * 2.1 + seed) * 26 * u + Math.sin(u * 13 - t * 3 + seed * 2) * 7 * u
    glow(c, x + s * bend, y - s * 210 * u, s * (5 + 22 * u), '#d9cfd0', strength * 0.34 * Math.sin(Math.PI * Math.min(1, u * 1.1)) ** 0.7)
  }
}

function burntFox(c, a, x, y, size, t, score, options) {
  const at = (px, py) => spot(x, y, size, px, py)
  const s = size / 1254
  act(c, a, 'burnt', x, y, size, t, score, options)
  const now = score(t)
  const [dx = 0, dy = 0] = now.prop || []
  const [fx, fy] = at(1048 + dx, 800 + dy)
  flame(c, fx, fy, s * (1.0 + (now.flare || 0)), t, 1)
  wisp(c, ...at(300, 30), s * 1.25, t, 0, 0.9)
  wisp(c, ...at(965, 24), s * 1.25, t + 0.4, 2, 0.8)
  wisp(c, ...at(596, 60), s, t + 0.9, 4, 0.7)
}

function aftermath(c, a, t) {
  const j = t - CUT.burnt
  camera(c, a.kingdom, 1.86 + 0.012 * j, 0.33, 0.47, 3)
  shade(c, '#6b4a3c', 0.72)
  fill(c, gradient(c, 0, 0, 0, h, '#1c1620d8', '#4b332b8a', '#1a1014e0'))
  // There was a wonder here a moment ago.
  c.save()
  c.filter = 'brightness(0.3) saturate(0.55) contrast(1.15)'
  const s = a.works.width / 3
  c.drawImage(a.works, 2 * s, 0, s, s, 60, 330, 620, 620)
  c.restore()
  for (const [x, y, z, q] of [[190, 800, 1.15, 3], [420, 770, 0.8, 5], [560, 842, 0.95, 8], [1690, 905, 1.0, 11], [1845, 850, 0.7, 14]]) flame(c, x, y, z, t, q)
  for (let i = 0; i < 16; i++) {
    const u = (t * 0.17 + rand(i)) % 1, right = i % 3 === 0 // prettier-ignore
    const x = (right ? 1740 : 330) + 90 * Math.sin(i * 3) + 130 * u * Math.sin(i + t * 0.5)
    alpha(c, 0.62 * Math.sin(Math.PI * u) ** 0.7, () => local(c, x, 830 - 900 * u, (0.28 + 0.65 * u) * (right ? 0.8 : 1), i + t * 0.2 * (i % 2 ? 1 : -1), () => c.drawImage(a['soot-' + (1 + (i % 4))], -320, -320)))
  }
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, 330, 880, 760, '#ff6a1e', 0.42 + 0.05 * Math.sin(t * 13))
  glow(c, 1780, 900, 520, '#ff7a2a', 0.34 + 0.05 * Math.sin(t * 11))
  c.restore()
  // One cog has places to be.
  const roll = clamp((t - 21.72) / 1.15)
  if (roll > 0) {
    const e = 1 - (1 - roll) ** 2
    const fall = rise(t, 22.72, 22.95)
    const x = mix(1370, 1712, e), y = 1000 - 62 * Math.abs(Math.sin(e * 9)) * (1 - e) // prettier-ignore
    glow(c, x, 1056, 80, '#0a0608', 0.7, 0.2)
    c.save()
    c.translate(x, 1052)
    c.scale(1, mix(1, 0.34, fall))
    c.translate(0, y - 1052)
    shard(c, a, 3, 0, 0, 138, e * 7.4)
    c.restore()
  }
  vignette(c, 0.62)

  const X = 930, Y = 1262, size = 1130 // prettier-ignore
  glow(c, X, Y - 560, 760, '#ffb067', 0.2)
  const score = (u) => ({
    // He does nothing, as hard as he can. Then a cough, a glance, and a decision.
    tilt: keyed(u, 0, [[22.7, 0.05, 0.07], [22.82, 0.0, 0.12], [22.94, 0.04, 0.06], [23.04, 0, 0.12], [23.14, -0.035, 0.18], [23.36, 0, 0.12], [23.86, 0.035, 0.16, 1.4]]),
    turn: keyed(u, [0, 0], [[22.62, [0, -9], 0.07], [22.7, [4, 30], 0.06], [22.81, [0, 6], 0.1], [22.93, [2, 22], 0.05], [23.02, [0, 0], 0.1], [23.12, [-24, 2], 0.18], [23.36, [0, 0], 0.14], [23.84, [0, 8], 0.12], [24.02, [0, 0], 0.2]]),
    gaze: keyed(u, [0, 0], [[23.06, [-27, 3], 0.06], [23.32, [0, 0], 0.06]]),
    lids: keyed(u, 0, [[22.64, 0.25, 0.05], [22.7, 0.96, 0.05], [22.84, 0.45, 0.07], [22.92, 0.92, 0.05], [23.02, 0.12, 0.08], [23.34, 0, 0.08], [24.06, 0.42, 0.16]]),
    wide: keyed(u, 5, [[22.64, 0, 0.05], [23.04, 3, 0.1], [24.06, 0, 0.1]]),
    brows: keyed(u, [[4, 0], [6, 0]], [[22.68, [[-12, 0], [-14, 0]], 0.06], [23.0, [[0, 0], [2, 0]], 0.1], [23.08, [[-4, 0], [14, 0]], 0.12], [23.36, [[2, 0], [4, 0]], 0.1], [23.86, [[17, -4], [9, 0]], 0.14, 1.6], [24.1, [[3, 0], [3, 0]], 0.2]]),
    ears: keyed(u, [0, 0], [[22.3, [0, 0.5], 0.2, 2.2], [22.7, [-0.18, 0.62], 0.07], [23.0, [0, 0.42], 0.25, 1.8], [23.84, [0.08, 0.3], 0.15, 2]]),
    squash: keyed(u, 0, [[22.62, -0.025, 0.07], [22.7, 0.05, 0.06], [22.82, 0, 0.12], [22.93, 0.03, 0.05], [23.02, 0, 0.2]]),
    prop: keyed(u, [0, 0, 0], [[22.69, [0, 16, 0.012], 0.06], [22.82, [0, 0, 0], 0.16, 1.6], [23.86, [0, -10, 0], 0.14, 1.6]]),
    flare: 0.35 * pulse(u, 22.5, 0.08, 0.3) + 0.25 * pulse(u, 23.9, 0.08, 0.4),
  }) // prettier-ignore
  burntFox(c, a, X, Y, size, t, score, { calm: 0.88, talk: t > 23.4 ? 1.5 : 1 })
  // The cough has a little cloud of its own.
  for (const [born, count, far] of [[22.71, 10, 1], [22.95, 6, 0.6]])
    for (let i = 0; i < count; i++) {
      const u = (t - born - i * 0.01) / 1.15
      if (u <= 0 || u >= 1) continue
      // It leaves from where the mouth is mid-cough, and clears the face before he is done.
      const [mx, my] = spot(X, Y, size, 676, 592)
      const e = 1 - Math.exp(-6.5 * u), v = 0.36 + 0.5 * (rand(i + born) - 0.5), reach = 640 * e * far * (0.62 + 0.5 * rand(i + 3)) // prettier-ignore
      c.save()
      c.filter = 'brightness(1.55) saturate(0.35)'
      alpha(c, 0.72 * (1 - u) ** 1.5, () => local(c, mx + Math.cos(v) * reach, my + Math.sin(v) * reach - 210 * u ** 1.5, far * (0.04 + 0.4 * e), i * 1.7 + u * 1.5, () => c.drawImage(a['soot-' + (1 + (i % 4))], -320, -320)))
      c.restore()
    }
  // Ash comes down like snow.
  for (let i = 0; i < 60; i++) {
    const d = 0.5 + rand(i + 210), y = (rand(i) * 1200 + 74 * d * t) % 1200 - 60 // prettier-ignore
    const x = (rand(i + 40) * 2000 + 40 * Math.sin(t * 1.1 + i)) % 2000 - 40
    alpha(c, 0.55, () => local(c, x, y, d, t + i, () => ((c.fillStyle = i % 5 ? '#b7a9a8' : '#ffa24a'), c.fillRect(-3.5, -2, 7, 4))))
  }
  quote(c, '…Ship it.', t, 23.56, 24.6, 1610, 430, 104)
  smokeWall(c, a, t - CUT.boom, (strength) => {
    // Pop. Blink. Blink.
    const shut = Math.max(...[21.78, 21.97].map((b) => (t < b ? 0 : t < b + 0.034 ? (t - b) / 0.034 : t < b + 0.07 ? 1 : 1 - rise(t, b + 0.07, b + 0.15))))
    eyesInTheDark(c, X, Y, size, t, pop((t - 21.54) / 0.16) * (1 - shut), strength)
  })
}

// Golden age ------------------------------------------------------------------

function firework(c, x, y, time, size, col, id, day = false) {
  if (time < -0.28 || time > 1.35) return
  c.save()
  // Bright sparks vanish against a daylight sky, so there they are painted on.
  c.globalCompositeOperation = day ? 'source-over' : 'screen'
  if (time < 0) {
    const b = y - time * 1900
    line(c, x, b, x - 3, b + 155, gradient(c, x, b, x, b + 155, '#fffed5', '#ffb72f00'), 5)
  } else {
    glow(c, x, y, size * (day ? 0.9 : 2), day ? '#fff2c4' : col, 0.7 * Math.exp(-time * 5))
    const k = clamp(time / 1.35)
    for (let i = 0; i < 110; i++) {
      const u = (tau * i) / 110 + rand(i + id) * 0.045, r = size * (0.3 + 0.78 * Math.sqrt(rand(i + id + 3))) // prettier-ignore
      c.globalAlpha = (1 - k) ** 0.86 * (0.63 + 0.37 * Math.abs(Math.cos(i + k * 17)))
      for (let j = 0; j < 5; j++) {
        const q = clamp(k - j * 0.022), out = 1 - Math.exp(-q * 5.7) // prettier-ignore
        c.fillStyle = j ? col : '#ffffcc'
        c.beginPath()
        c.arc(x + Math.cos(u) * r * out, y + Math.sin(u) * r * out + 171 * q * q, 5 - j * 0.99, 0, tau)
        c.fill()
      }
    }
  }
  c.restore()
}

function goldenAge(c, a, t) {
  const j = t - CUT.golden
  camera(c, a['golden-age'], 1.3 - 0.07 * j, 0.52 - 0.012 * j, 0.47)
  shade(c, '#ffb640', 0.22, 'overlay')
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, 1500, 330, 700, '#ffc04a', 0.16)
  c.restore()
  for (const [s, x, y, r, col] of [
    [0.02, 420, 250, 260, '#ff5d3d'],
    [0.42, 1490, 230, 280, '#1fb7d6'],
    [0.82, 1010, 190, 250, '#f0438a'],
  ])
    firework(c, x, y, j - s, r, col, s * 1000, true)
  piece(c, a, 'guild', 0, 1330 - 150 * j, 300 + 10 * Math.sin(t * 3), 380, 0.5, 0.03 * Math.sin(t * 2))
  piece(c, a, 'guild', 1, 1716 + 24 * j, 420 - 120 * j, 250, 0.5, 0.04 * Math.sin(t * 2.4))
  // Confetti at three depths.
  for (let i = 0; i < 130; i++) {
    const d = 0.5 + rand(i + 300)
    const x = (rand(i) * 2100 + 60 * Math.sin(t * 2 + i) - 90 * j * d + 2100) % 2100
    const y = ((rand(i + 90) * 1300 + 420 * d * j) % 1300) - 110
    local(c, x, y, d, t * 3 * (rand(i + 7) - 0.5) + i, () => {
      c.scale(1, Math.cos(t * 9 + i))
      c.fillStyle = ['#ffd75e', '#ff7a6b', '#6fe0c8', '#8fb6ff', '#fff3c4'][i % 5]
      c.fillRect(-9, -5, 18, 10)
    })
  }
  vignette(c, 0.4)
  fill(c, gradient(c, 0, 590, 0, h, '#03172c00', '#03172c9c', '#041320f0'))
  // It worked. He is as surprised as anyone, and it does not show.
  const up = pop((j - 0.12) / 0.34)
  burntFox(c, a, 322, 1112 + 660 * (1 - up), 640, t, (u) => ({
    gaze: keyed(u, [0, 0], [[24.86, [16, -13], 0.07], [25.34, [-12, -11], 0.07], [25.74, [0, 0], 0.07]]),
    turn: keyed(u, [0, 0], [[24.9, [12, -12], 0.16], [25.38, [-12, -9], 0.16], [25.78, [0, 0], 0.16]]),
    tilt: keyed(u, 0, [[24.9, 0.03, 0.16], [25.38, -0.03, 0.16], [25.78, 0, 0.16]]),
    lids: keyed(u, 0.12, [[25.9, 0.36, 0.12]]),
    wide: keyed(u, 2, [[24.86, 5, 0.1], [25.74, 0, 0.1]]),
    brows: keyed(u, [[2, 0], [2, 0]], [[24.86, [[12, 0], [12, 0]], 0.12], [25.92, [[15, 0], [0, 0]], 0.13, 1.6]]),
    smile: keyed(u, [0, 0], [[25.92, [2, 9], 0.16, 1.5]]),
    squash: keyed(u, -0.1, [[24.62, 0.06, 0.14], [24.78, 0, 0.26, 1.7]]),
    ears: keyed(u, [0, 0.2], [[24.5, [0, 0.45], 0.2, 2]]),
  }), { blink: [25.14, 25.7], talk: 0, calm: 0.6 }) // prettier-ignore
  const p = pop((j - 0.05) / 0.36)
  alpha(c, clamp(p), () =>
    local(c, 1130, 884, 0.8 + 0.2 * p, 0, () => {
      label(c, 'THE REALM ENTERS', 0, -84, 34, gold, 'Source', 'center', 8, true)
      serif(c, 'A Golden Age', 0, 10, 128, 'center', true)
      strokeOrnament(c, 0, 102, 420, 1.2)
    }),
  )
  air(c, t, 100)
}

// Title -----------------------------------------------------------------------

function title(c, a, t) {
  const j = t - CUT.title
  const open = ease((j + 0.08) / 0.55)
  camera(c, a.kingdom, 1.2 - 0.022 * j, 0.515, 0.46, 1.6)
  shade(c, '#ffb45a', 0.24, 'overlay')
  fill(c, gradient(c, 0, 0, 0, h, '#031426b0', '#061c2dc4', '#05192966', '#03233422'))
  glow(c, 960, 350, 900, '#0b3550', 0.75, 0.6)
  vignette(c, 0.7)
  piece(c, a, 'guild', 0, 1980 - 56 * j, 400 + 9 * Math.sin(t * 2.3), 300, 0.5, 0.03 * Math.sin(t * 2))
  piece(c, a, 'guild', 1, 118 + 8 * j, 470 - 46 * j, 215, 0.5, 0.04 * Math.sin(t * 2.4))
  local(c, 960, 350, 1, 0.06 * j, () => {
    for (let i = 0; i < 144; i++) {
      const span = i % 12 === 0 ? 61 : i % 3 === 0 ? 32 : 13
      line(c, 0, -554, 0, -554 + span, '#edcd7f38', i % 12 === 0 ? 3 : 1.25)
      c.rotate(tau / 144)
    }
    for (const r of [483, 560, 573]) {
      c.beginPath()
      c.arc(0, 0, r, 0, tau)
      c.strokeStyle = '#ddaa5d3c'
      c.lineWidth = 1.7
      c.stroke()
    }
  })
  local(c, 960, 352, 1 + 0.1 * (1 - open) + 0.008 * j, 0, () => {
    image(c, a.compass, 0, -226, 206, 0.5, -1.18 * (1 - open) + 0.016 * Math.sin(4 * j))
    for (const d of [-1, 1]) {
      line(c, d * 126, -226, d * 620, -226, gradient(c, d * 126, 0, d * 620, 0, '#fac96a', '#e9bc7160', '#ebaa4000'), 2)
      star(c, d * 146, -226, 10, gold)
    }
    c.save()
    c.font = '700 222px Cinzel'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.letterSpacing = '17px'
    c.translate(9, 6)
    c.shadowBlur = 34
    c.shadowColor = '#00090e'
    c.shadowOffsetY = 8
    c.lineJoin = 'round'
    c.strokeStyle = '#6b411b'
    c.lineWidth = 7
    c.strokeText('MERIDIAN', 0, 4)
    c.shadowBlur = c.shadowOffsetY = 0
    c.lineWidth = 3
    c.strokeStyle = '#ffe9aa'
    c.strokeText('MERIDIAN', 0, 0)
    c.fillStyle = gradient(c, 0, -90, 0, 66, '#fff8cc', '#fff2c3', '#f8d279', '#e2a049', '#fff0aa')
    c.fillText('MERIDIAN', 0, 0)
    // Light crosses the letters once.
    const sweep = mix(-900, 900, rise(j, 0.35, 1.25))
    c.restore()
    glint(c, sweep, -52, 52 * Math.sin(Math.PI * rise(j, 0.35, 1.25)))
    const u = ease((j - 1.16) / 0.35)
    alpha(c, u, () => label(c, 'Put your to-do list on the map.', 0, 158 + 22 * (1 - u), 64, cream, 'Medium', 'center', 1.2, true))
  })
  // Everyone takes a bow. One of them is still on fire.
  const others = [
    ['harbormaster', 196, 372, 0.34, false],
    ['courier', 432, 390, 0.26, false],
    ['chronicler', 1724, 402, 0.3, true],
    ['owl', 660, 452, 0.16, false],
    ['badger', 1432, 440, 0.2, true],
  ]
  for (const [who, x, size, wait, flip] of others) {
    const T = CUT.title + 0.1 + wait
    const p = pop((t - T) / 0.42)
    glow(c, x, 1108 - size * 0.4, size * 0.7, '#ffca7a', 0.2)
    // Sooner or later, everyone notices.
    const seen = 29.12 + wait * 0.5
    const side = who === 'owl' || who === 'badger'
    act(c, a, who, x, 1112 + 440 * (1 - p), size, t, (u) => ({
      hop: 26 * Math.abs(Math.sin(within(u - T, 0, 9) * Math.PI)) * (1 - rise(u, seen - 0.25, seen)),
      tilt: 0.02 * Math.sin((u - CUT.title) * Math.PI) + keyed(u, 0, [[seen, 0.05, 0.16, 1.5]]),
      turn: keyed(u, [0, 0], [[seen, [20, 4], 0.16, 1.2]]),
      gaze: keyed(u, [0, 0], side ? [[seen - 0.05, [11, 4], 0.07]] : []),
      lids: side ? keyed(u, 0, [[seen, who === 'owl' ? 0.42 : 0, 0.12]]) : 0,
      wide: who === 'badger' ? keyed(u, 1, [[seen, 7, 0.1]]) : 0,
      brows: keyed(u, [[4, 0], [4, 0]], side ? [[seen, who === 'owl' ? [[-10, -8], [12, 0]] : [[18, 8], [16, -8]], 0.14, 1.5]] : []),
      squash: keyed(u, -0.12, [[T + 0.16, 0.07, 0.14], [T + 0.3, 0, 0.26, 1.7]]),
    }), { flip, talk: 0, blink: [27.5 + wait * 2, 28.7 + wait], flick: [T + 0.2, 28.4 + wait] }) // prettier-ignore
  }
  const p = pop((j - 0.06) / 0.4)
  glow(c, 1046, 830, 520, '#ffb35c', 0.3)
  burntFox(c, a, 1046, 1172 + 660 * (1 - p), 588, t, (u) => ({
    tilt: keyed(u, 0, [[26.6, 0.035, 0.14, 1.4], [27.1, -0.02, 0.2], [27.66, 0.02, 0.16], [28.3, -0.03, 0.2], [29.0, 0.03, 0.14, 1.5], [29.44, 0.06, 0.12]]),
    turn: keyed(u, [0, 0], [[26.6, [0, 10], 0.12], [26.84, [0, -6], 0.16], [27.62, [6, 6], 0.14], [28.3, [-10, 0], 0.2], [29.06, [0, 12], 0.12], [29.42, [22, 14], 0.12]]),
    gaze: keyed(u, [0, 0], [[29.36, [22, 15], 0.06]]),
    lids: keyed(u, 0.16, [[29.3, 0, 0.06]]),
    wide: keyed(u, 0, [[29.34, 7, 0.06]]),
    brows: keyed(u, [[4, 0], [4, 0]], [[26.62, [[13, 0], [9, 0]], 0.14, 1.4], [27.3, [[3, 0], [3, 0]], 0.2], [28.24, [[12, 0], [4, 0]], 0.14, 1.4], [29.02, [[15, 0], [12, 0]], 0.12, 1.4], [29.36, [[21, 9], [18, -9]], 0.08]]),
    ears: keyed(u, [0, 0.4], [[26.62, [0.06, 0.26], 0.16, 2], [27.62, [0, 0.42], 0.2, 1.6], [29.36, [0.1, -0.06], 0.1, 2.4]]),
    squash: keyed(u, -0.12, [[26.62, 0.07, 0.13], [26.76, 0, 0.26, 1.7]]),
    // On "map", he shows us the map.
    prop: keyed(u, [0, 10, 0], [[28.98, [0, -44, -0.02], 0.16, 1.8], [29.42, [0, -20, 0], 0.2]]),
    flare: 1.5 * rise(u, 29.12, 29.24) + 0.25 * Math.sin(u * 40) * rise(u, 29.12, 29.24),
  }), { blink: [27.18, 27.56, 28.6], calm: 0.55, talk: 1.4 }) // prettier-ignore
  fill(c, gradient(c, 0, 900, 0, h, '#03142600', '#031426b0'))
  air(c, t, 90)
}

export function frame(c, a, t) {
  if (t < CUT.dispatch) city(c, a, t)
  else if (t < CUT.desk) dispatch(c, a, t)
  else if (t < CUT.badger) owlAsks(c, a, t)
  else if (t < CUT.wonder) badgerAnswers(c, a, t)
  else if (t < CUT.burnt) wonder(c, a, t)
  else if (t < CUT.golden) aftermath(c, a, t)
  else if (t < CUT.title) goldenAge(c, a, t)
  else title(c, a, t)
  cloudCut(c, a, t - CUT.dispatch, 0.5)
  for (const [at, x, y] of [
    [CUT.golden, 1270, 340],
    [CUT.title, 960, 420],
  ]) {
    const p = 1 - smooth(Math.abs(t - at) / 0.24)
    if (p <= 0) continue
    glow(c, x, y, 1900, '#ffdc82', p * 0.95)
    glow(c, x, y, 1700, '#fff9ce', p, 0.4)
  }
}
