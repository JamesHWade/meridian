// Came Tuesday (v2) — One coherent project story (`my-app`) from start to finish:
// Empty grass -> finish a task -> tent -> castle -> walk the living streets & Focus Sanctuary ->
// Morning Dispatch & Review Desk -> Tuesday hits (Broken CI / CVE siege) -> fix & golden sunbreak ->
// Harbor & World Standing -> Raise a Wonder -> KABOOM -> "...Ship it." -> Golden Age -> Meridian.
// Every shot is a pure function of time `t`, so frames can render in any order.

import {
  w, h, tau, gold, cream, clamp, mix, rise, smooth, ease, step, pop, rand, local, alpha, gradient, fill,
  glow, vignette, line, star, glint, label, serif, strokeOrnament, camera, image, piece, air, flock,
  blast, clouds, cloudCut,
} from '../draw.mjs' // prettier-ignore
import { act, keyed, kick, pulse, spot, within } from './acting.mjs'
import { paint as paintSquare, plots as squarePlots, voyageFrame, width as SQ_W, height as SQ_H } from '../../public/square.mjs'
import rigs from '../../public/rigs.mjs'
import builds from './builds.json' with { type: 'json' }
import districts from '../../public/districts.json' with { type: 'json' }

const WIDE = 1619
const HIGH = 971
const FINE_SHEET_BASE_W = 956

const CUT = {
  tent: 6.0,
  castle: 11.0,
  streets: 14.8,
  festival: 16.8,
  dispatch: 18.8,
  desk: 21.6,
  ashlar: 23.28,
  tuesday: 25.0,
  siege: 28.96,
  fixClick: 30.55,
  sunbreak: 30.65,
  harbor: 31.65,
  wonder: 33.4,
  boom: 35.4,
  burnt: 35.88,
  golden: 38.75,
  title: 41.4,
}

const sites = districts.kingdom
const capital = sites[0]
const done = new Map(builds)

// Shared UI & FX helpers ------------------------------------------------------

function plate(c, x, y, b, d, rad = 16, border = null) {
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
  c.strokeStyle =
    border || gradient(c, x - b / 2, y, x + b / 2, y, '#d69c50', '#ffe5a0', '#fff4c4', '#c38b45', '#fff2b9')
  c.lineWidth = 4
  c.stroke()
  edge(9)
  c.strokeStyle = border ? border + '88' : '#f6cc8687'
  c.lineWidth = 1.5
  c.stroke()
  c.restore()
}

function pill(c, x, y, text, accent = gold, bg = '#081b2be6', align = 'left') {
  c.save()
  c.font = '700 25px Source'
  c.letterSpacing = '2.4px'
  const tw = c.measureText(text).width
  const pw = tw + 68
  const ph = 54
  const lx = align === 'center' ? x - pw / 2 : align === 'right' ? x - pw : x
  c.shadowColor = '#000c18aa'
  c.shadowBlur = 18
  c.shadowOffsetY = 6
  c.beginPath()
  c.roundRect(lx, y - ph / 2, pw, ph, ph / 2)
  c.fillStyle = bg
  c.fill()
  c.shadowBlur = 0
  c.strokeStyle = accent + 'bb'
  c.lineWidth = 2.4
  c.stroke()
  label(c, text, lx + pw / 2, y, 25, cream, 'Source', 'center', 2.4)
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

function nameplate(c, x, y, s, name, note, count, bump = 0, bg = ['#2c8b64', '#125040'], border = null) {
  local(c, x, y, s * (1 + 0.09 * bump), 0, () => {
    c.save()
    c.font = '700 44px Cinzel'
    const a = c.measureText(name).width
    c.font = '700 31px Source'
    const b = c.measureText(note).width
    c.restore()
    const wide = Math.max(a, b) + (count === '' ? 170 : 250)
    plate(c, 0, 0, wide, 112, 14, border)
    local(c, 0, 58, 1, tau / 8, () => {
      c.fillStyle = border || gradient(c, -11, -11, 11, 11, '#fff3b8', '#e0aa50')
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

function quote(c, text, t, a, b, x, y, size, font = 'serif') {
  const p = ease((t - a) / 0.24)
  const fade = p * (1 - step(t, b - 0.16, b))
  if (fade <= 0) return
  alpha(c, fade, () => {
    c.shadowColor = '#00101fee'
    c.shadowBlur = 26
    if (font === 'serif') serif(c, text, x, y + 20 * (1 - p), size)
    else label(c, text, x, y + 20 * (1 - p), size, cream, 'Medium', 'center', 0.5, true)
  })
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

function weather(c, t, pace = 1, amount = 0.32) {
  c.save()
  c.globalCompositeOperation = 'multiply'
  for (let i = 0; i < 7; i++) {
    const r = 260 + 260 * rand(i + 5)
    const x = ((rand(i) * 3000 + t * 95 * pace) % 3000) - 500
    glow(c, x, 130 + 850 * rand(i + 31), r, '#39608a', amount, 0.42)
  }
  c.restore()
}

function dust(c, x, y, wide, t, seed) {
  if (t < 0 || t > 0.95) return
  for (let i = 0; i < 9; i++) {
    const side = (i * 0.618 + seed * 0.37) % 1, k = clamp((t - i * 0.012) / 0.8) // prettier-ignore
    const r = wide * (0.08 + 0.15 * ease(k)) * (0.8 + 0.5 * rand(i + seed))
    glow(c, x + (side - 0.5) * wide * (0.9 + 0.75 * ease(k)), y - r * 0.5 - k * wide * 0.08, r, '#f7e6c2', 0.62 * Math.sin(Math.PI * clamp(k + 0.12)), 0.8)
  }
}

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

function wisp(c, x, y, s, t, seed, strength = 1) {
  for (let i = 0; i < 20; i++) {
    const u = (t * 0.42 + i / 20) % 1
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

function firework(c, x, y, time, size, col, id, day = false) {
  if (time < -0.28 || time > 1.35) return
  c.save()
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

// Act 1: `my-app` from empty grass -> tent -> village -> town -> castle (0.00 - 14.80s)

const tally = (t) => (t < CUT.tent ? 0 : Math.max(1, ...builds.filter(([, T]) => T <= t).map(([at]) => at)))
const stageName = (n) => ['Open land', 'Camp', 'Village', 'Town', 'City'][[1, 3, 12, 24].filter((k) => n >= k).length]

function standingPieces(t) {
  const time = (p) => (p[0] === 1 ? CUT.tent : done.get(p[0]))
  const up = capital.pieces.filter((p) => time(p) - 0.34 <= t)
  const whole = (rank) => capital.pieces.every((p) => p[1] !== rank || time(p) + 0.05 <= t)
  const floor = Math.max(0, ...[1, 2, 3, 4].filter(whole))
  return up
    .filter((p) => p[1] >= floor)
    .sort((p, q) => p[1] * 30 + p[0] - q[1] * 30 - q[0])
    .map((p) => [p, time(p)])
}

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
    if (down)
      for (let i = 0; i < 6; i++)
        star(c, 212 + 70 * Math.cos(i * 1.05 - 2.6) * (0.6 + since * 9), 452 + 60 * Math.sin(i * 1.05 - 2.6) * (0.6 + since * 9), 17 * (1 - since / 0.08), '#fff2b8', i)
  })
}

function district(c, sheet, [at, , x, y, b, d, u, v], T, t, pos, scale) {
  const kFine = sheet.width / FINE_SHEET_BASE_W
  const su = u * kFine, sv = v * kFine, sb = b * kFine, sd = d * kFine // prettier-ignore
  const [px, py] = pos(x / WIDE, y / HIGH)
  const W = b * scale, H = d * scale, j = t - T // prettier-ignore
  if (at === 1) {
    const k = clamp((j + 0.06) / 0.5)
    if (k <= 0) return
    const [sx, sy] =
      k < 0.35
        ? [mix(0.7, 0.97, k / 0.35), mix(0.05, 1.24, smooth(k / 0.35))]
        : k < 0.65
          ? [1.02, mix(1.24, 0.9, smooth((k - 0.35) / 0.3))]
          : [1, mix(0.9, 1, smooth((k - 0.65) / 0.35))]
    c.drawImage(sheet, su, sv, sb, sd, px + (W * (1 - sx)) / 2, py + H * 0.92 * (1 - sy), W * sx, H * sy)
    return
  }
  const settle = j > 0 && j < 0.42 ? 0.085 * Math.exp(-j * 9) * Math.sin(j * 34) : 0
  const shown = clamp((j + 0.34) / 0.34)
  const Y = py + H * settle, tall = H * (1 - settle) // prettier-ignore
  if (shown >= 1) {
    c.drawImage(sheet, su, sv, sb, sd, px, Y, W, tall)
    return
  }
  const soft = 0.14
  const from = (1 - smooth(shown)) * (1 + soft) - soft
  const strip = (a, z, o) => {
    a = clamp(a)
    z = clamp(z)
    if (z <= a) return
    alpha(c, o, () => c.drawImage(sheet, su, sv + sd * a, sb, sd * (z - a), px, py + H * a, W, H * (z - a) + 0.6))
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

function tumbleweed(c, a, t) {
  const j = (t - 2.42) / 1.95
  if (j < 0 || j > 1) return
  const x = mix(430, 2080, j ** 1.1)
  const n = (t - 2.42) / 0.27, phase = n % 1 // prettier-ignore
  const up = Math.sin(phase * Math.PI) * (0.65 + 0.35 * rand(Math.floor(n)))
  const ground = 600 + 40 * Math.sin(j * 5)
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

const taskList = [
  'Fix the build', 'Close issue #12', 'Add dark mode', 'Merge PR #14', 'Shape roadmap', 'Rename it all back',
  'Fix flaky test', 'Fix flaky test again', 'Delete old branches', 'Update lockfile', 'Speed up search', 'Close 9 tabs',
  'Tag v1.0 release', 'Fix the release', 'Tag v1.0.1', 'Ship it',
] // prettier-ignore

function ledger(c, t) {
  const show = ease((t - 6.7) / 0.35) * (1 - step(t, 11.05, 11.35))
  if (show <= 0) return
  const pitch = 74
  const ticked = builds.reduce((sum, [, T]) => sum + ease((t - T - 0.04) / 0.2), 0)
  c.save()
  c.translate(520 * (1 - show), 0)
  fill(c, gradient(c, 1370, 0, 1920, 0, '#04162600', '#041626c4', '#041626ee'))
  c.beginPath()
  c.rect(1440, 150, 480, 640)
  c.clip()
  taskList.forEach((text, i) => {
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

const SHOW = [-34, 5]
function cityFox(c, a, t, pos) {
  const small = step(t, 6.85, 7.4)
  const enter = ease((t + 0.25) / 0.5)
  const size = mix(890, 640, small)
  const X = mix(410, 306, small) - 40 * (1 - enter), Y = mix(1120, 1106, small) + 70 * (1 - enter) // prettier-ignore
  glow(c, X, Y - size * 0.45, size * 0.72, '#ffd182', 0.24)
  const looks = builds.slice(0, -1).map(([at, T]) => {
    const [, , x, y, b, d] = capital.pieces.find((p) => p[0] === at)
    const [px, py] = pos((x + b / 2) / WIDE, (y + d / 2) / HIGH)
    return [T - 0.12, [within((px - 1000) / 26, -26, 4), within((py - 480) / 16, -12, 14)], 0.07]
  })
  const jolts = builds.map(([, T]) => T)
  if (t < CUT.castle)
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

  const out = step(t, 14.38, 14.78)
  act(c, a, 'shrug', X + 14 - 160 * out, Y + 100 * out, size * 1.02, t, (u) => ({
    tilt: keyed(u, -0.05, [[11.24, 0.075, 0.2, 1.8], [12.0, -0.045, 0.24, 1.5], [13.0, 0.04, 0.24]]),
    turn: keyed(u, [14, -12], [[11.24, [-6, 4], 0.2, 1.4], [12.0, [10, -6], 0.24, 1.3], [13.0, [20, 2], 0.22]]),
    gaze: keyed(u, [18, -11], [[11.24, [0, 0], 0.07], [12.0, [17, -10], 0.08], [12.95, [22, 2], 0.07]]),
    wide: keyed(u, 9, [[11.2, 3, 0.2], [13.0, 5, 0.12]]),
    brows: keyed(u, [[20, 0], [18, 0]], [[11.24, [[7, 8], [18, -4]], 0.18, 1.6], [12.0, [[20, 0], [19, 0]], 0.18, 1.5]]),
    ears: keyed(u, [-0.35, 0.35], [[11.05, [0.1, -0.1], 0.18, 2.6], [11.3, [-0.06, 0.02], 0.2, 1.6]]),
    squash: keyed(u, 0.24, [[11.0, -0.13, 0.1], [11.1, 0.05, 0.11], [11.21, 0, 0.28, 1.8]]),
    hop: 66 * Math.sin(Math.PI * clamp((u - 11.02) / 0.22)),
    prop: keyed(u, [0, 30, 0], [[11.02, [0, -42, 0], 0.13], [11.3, [0, -34, 0], 0.18, 2.4], [12.05, [0, -38, 0], 0.18, 2.4]]),
  }), { blink: [11.33, 12.1, 13.6], flick: [12.2] }) // prettier-ignore
}

function city(c, a, t) {
  const push = step(t, 4.1, 6.0)
  const pull = step(t, 6.9, 10.9)
  const dive = step(t, 14.35, 14.80)
  const zoom = mix(mix(1.5 + 0.035 * t, 2.3, push), 1.42, pull) + 0.78 * dive * dive
  const fx = mix(mix(0.452, 0.5, push), 0.488, pull)
  const fy = mix(mix(0.455, 0.475, push), 0.408, pull)
  const jolt = t > CUT.castle ? 14 * Math.exp(-(t - CUT.castle) * 6) : 0

  c.save()
  c.translate(w / 2 + jolt * Math.sin(t * 91), h / 2 + jolt * Math.cos(t * 73))
  c.scale(1 + jolt / 500, 1 + jolt / 500)
  c.translate(-w / 2, -h / 2)
  const pos = camera(c, a['kingdom-wild'], zoom, fx, fy)
  const scale = (zoom * w) / WIDE
  weather(c, t < 7 ? t : 7 + (t - 7) * 5, 1, 0.28)
  if (t < 5) {
    butterflies(c, t)
    tumbleweed(c, a, t)
  }

  const now = standingPieces(t)
  for (const [p, T] of now) district(c, a['kingdom-0'], p, T, t, pos, scale)
  const n = tally(t)
  for (const [p, T] of now) {
    const [, , x, y, b, d] = p
    const [px, py] = pos((x + b / 2) / WIDE, (y + d * 0.92) / HIGH)
    dust(c, px, py, Math.min(b, 330) * scale * (p[0] === 1 ? 0.7 : 1), (t - T) * (p[0] === 1 ? 1.7 : 1), p[0])
  }
  for (const [p, T] of now) {
    const [, , x, y, b, d] = p
    const j = t - T
    if (p[0] === 1 || j > 0.6 || y + d < 475) continue
    for (let i = 0; i < (b > 170 ? 3 : 2); i++) {
      const [px, py] = pos((x + b * [0.16, 0.82, 0.5][i]) / WIDE, (y + d * 0.93) / HIGH)
      worker(c, a, px, py + 6 * i, 84 * scale, i + p[0], j - 0.015 * i, i === 1)
    }
  }
  const live = stageName(n)
  if (t > 8.4) for (const [i, [x, y]] of capital.banners.entries()) alpha(c, rise(t, 8.6 + i * 0.3, 8.8 + i * 0.3), () => pennant(c, ...pos(x / 100, y / 100), scale * 0.72, t, i))
  const pipes = capital.smoke[['Camp', 'Village', 'Town', 'City'].indexOf(live)] || []
  if (t > CUT.tent + 0.35) pipes.forEach(([x, y], i) => smoke(c, ...pos(x / 100, y / 100), scale, t, i))

  const [tx, ty] = pos(0.557, 0.46)
  if (t > 5.9 && t < 7.6) {
    blast(c, tx, ty - 30, t - 6.02, 0.72)
    glint(c, tx + 40, ty - 190, 46 * Math.sin(Math.PI * rise(t, 6.1, 6.7)))
  }
  if (t > 8.2)
    capital.roads.forEach((road, i) => {
      const u = ((t - 8.2) * 0.36 + i * 0.4) % 1, k = u * (road.length - 1), j = Math.floor(k) // prettier-ignore
      const [x, y] = [0, 1].map((q) => mix(road[j][q], road[j + 1][q], k - j))
      const [px, py] = pos(x / 100, y / 100)
      piece(c, a, 'cargo', 0, px, py + Math.abs(Math.sin(t * 11)) * -2, 27 * scale, 0.86, 0.03 * Math.sin(t * 12), i === 1)
    })

  const night = t > 7.6 && t < 10.75 ? Math.max(0, Math.sin(((t - 7.75) / 1.45) * tau - 0.6)) ** 0.8 * rise(t, 7.7, 8) * (1 - rise(t, 10.4, 10.75)) : 0
  const dusk = t > 7.6 && t < 10.9 ? Math.max(0, Math.cos(((t - 7.75) / 1.45) * tau - 0.6)) * (1 - rise(t, 10.5, 10.9)) : 0
  shade(c, '#26347c', 0.64 * night)
  shade(c, '#ff9a4a', 0.18 * dusk * rise(t, 7.7, 8), 'overlay')
  lamps(c, capital.lamps.slice(0, 4 + Math.round(n * 0.75)), pos, scale * 0.8, t, night)

  if (t > CUT.castle - 0.02) {
    const j = t - CUT.castle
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

  clouds(c, a, 1 + t * 0.22, 0.7)
  vignette(c, 0.48)
  air(c, t, 74)

  // Clear repo context pill in top-right during opening so stranger immediately gets "my Git repo = this city!"
  const tagVis = ease((t - 0.2) / 0.35) * (1 - step(t, 4.15, 4.45))
  alpha(c, tagVis, () => pill(c, 1862, 66 - 20 * (1 - tagVis), '~/Projects/my-app  ·  YOUR REAL GIT REPO', '#8ef0d0', '#061a2ae6', 'right'))

  // Nameplate for `my-app`
  const [px, py] = pos(0.505, t < 6.5 ? 0.578 : 0.592)
  const last = Math.max(CUT.tent, ...builds.filter(([, T]) => T <= t).map(([, T]) => T))
  const bump = t > CUT.tent ? 1 - ease((t - last) / 0.22) : 0
  const shown = t < 5 ? ease((t - 0.45) / 0.4) * (1 - step(t, 4.05, 4.3)) : ease((t - 6.85) / 0.3) * (1 - step(t, 11.15, 11.4))
  if (t < 5) alpha(c, shown, () => nameplate(c, 1235, 792 + 30 * (1 - shown), 1.12, 'my-app', stageName(n), n))
  else alpha(c, shown, () => nameplate(c, px, Math.min(py, 926) + 30 * (1 - shown), 1, 'my-app', stageName(n), n, bump))
  ledger(c, t)

  // First task card
  const open = pop((t - 4.42) / 0.36) * (1 - step(t, 6.62, 6.9))
  if (t > 4.42 && open > 0) {
    const y = 858 + 330 * (1 - open)
    const k = rise(t, 5.7, 5.88)
    local(c, 1290, y, 1 - 0.03 * Math.sin(Math.PI * rise(t, 5.64, 5.86)), 0, () => {
      plate(c, 0, 0, 850, 188, 20)
      check(c, -326, 8, 1.02, k)
      label(c, 'FIRST TASK · my-app', -248, -40, 28, gold, 'Source', 'left', 4.5)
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
    quote(c, 'This is your side project.', t, 0.32, 2.40, 1235, 966, 64)
    quote(c, 'It’s… mostly grass.', t, 2.55, 4.35, 1235, 966, 64)
  }
  alpha(c, step(t, 11.18, 11.42), () => fill(c, gradient(c, 0, 790, 0, h, '#04162600', '#041626b8', '#041626e6')))
  cityFox(c, a, t, pos)

  // Ashlar (canonical female Scottish voice — mason with mallet!) answers Tolliver
  if (t >= 12.75) {
    const enter = ease((t - 12.75) / 0.28)
    const out = step(t, 14.38, 14.78)
    const ax = 1545 + 260 * (1 - enter) + 220 * out
    const ay = 1126 + 140 * (1 - enter) + 120 * out
    glow(c, ax, ay - 360, 480, '#ffd485', 0.24 * enter * (1 - out))
    act(c, a, 'mason', ax, ay, 750, t, (u) => ({
      tilt: keyed(u, 0, [[13.0, 0.055, 0.2, 1.3], [13.8, -0.04, 0.22, 1.4]]),
      turn: keyed(u, [-12, 0], [[13.0, [-16, 4], 0.2], [13.8, [-6, -6], 0.22]]),
      gaze: keyed(u, [-10, 0], [[13.0, [-12, 2], 0.08], [13.8, [0, -2], 0.08]]),
      brows: keyed(u, [[4, 0], [4, 0]], [[13.0, [[14, 0], [2, 0]], 0.18], [13.8, [[16, 0], [16, 0]], 0.2]]),
      smile: keyed(u, [2, 0], [[13.75, [14, 8], 0.2]]),
      prop: keyed(u, [0, 0, 0], [[13.75, [0, -20, -0.03], 0.22, 1.5]]),
    }), { flip: true, blink: [13.5, 14.3] }) // prettier-ignore
  }

  quote(c, '“Who ordered a castle?”', t, 11.28, 12.92, 980, 956, 76)
  quote(c, '“Nobody. It adds up.”', t, 12.98, 14.68, 960, 956, 72)

  if (t > CUT.castle && t < CUT.castle + 0.12) shade(c, '#fff6d0', 0.55 * (1 - rise(t, CUT.castle, CUT.castle + 0.12)), 'screen')
  if (dive > 0) shade(c, '#fff4cf', 0.85 * dive * dive, 'screen')
}

// Act 2: Walk the Streets of `my-app` & Focus Sanctuary (14.80 - 18.80s) ------

let sqCanvas = null
let sqCtx = null
const townPlace = { region: 0, slot: 0, style: 0, scenery: 'town', ware: 'Star charts' }
const townLand = squarePlots(townPlace, 36)
const townModel = {
  id: 'my-app',
  place: townPlace,
  n: 36,
  land: townLand,
  routes: [{ from: 'atlas', to: 'my-app', ware: 'Star charts' }],
}

function deterministicLife(time, festival) {
  const lanterns = []
  if (festival) {
    const colors = ['#ffb347', '#ffd97d', '#ff8c42', '#ffe599']
    for (let i = 0; i < 16; i++) {
      const cycle = 7.5 + (i % 5) * 1.1
      const age = (time + i * 0.93) % cycle
      lanterns.push({
        x: 240 + ((i * 211) % 1200),
        y: 620 - (i % 3) * 65,
        born: time - age,
        color: colors[i % colors.length],
        drift: ((i % 7) - 3) * 6,
      })
    }
  }
  return {
    getCrowd: null,
    stallBounceAt: () => 0,
    isBellRinging: () => false,
    isCatExcited: () => false,
    isCatPetted: () => false,
    isFireStoked: () => false,
    isFountainSplashing: () => true,
    isSundialChiming: () => false,
    isCheering: () => festival,
    isWaving: () => false,
    speakAt: () => null,
    fish: [],
    ripples: [],
    petals: [],
    pigeons: [],
    lanterns,
  }
}

function streets(c, a, t) {
  if (!sqCanvas) {
    sqCanvas = document.createElement('canvas')
    sqCanvas.width = SQ_W
    sqCanvas.height = SQ_H
    sqCtx = sqCanvas.getContext('2d')
  }
  const j = t - CUT.streets
  const festMix = step(t, CUT.festival - 0.16, CUT.festival + 0.46)
  const simTime = 4.2 + j * 1.4
  const trip = voyageFrame(10.5 + j * 1.4)

  const baseEnv = {
    n: 36,
    place: townPlace,
    name: 'my-app',
    season: 0,
    upkeepStage: 'lit',
    festival: false,
    mood: 'day',
    weather: 'spring',
    focusing: false,
    profile: {
      props: ['bench', 'blossom', 'lamps', 'cat', 'swans', 'musician', 'gazebo', 'sundial'],
      motto: 'Ship small, build tall',
      ware: 'Star charts',
      color: '#2b8a78',
    },
    errands: [],
    envoys: [],
    pennants: [{ id: 'p1', title: 'v1.0 Launch' }],
    openTasks: [],
    regionWonders: [0, 1, 2],
    souvenirs: ['compass'],
  }

  const drawTownToMain = (env, op) => {
    if (op <= 0) return
    sqCtx.clearRect(0, 0, SQ_W, SQ_H)
    paintSquare(sqCtx, a, townModel, simTime, trip, null, 1, [], env, deterministicLife(simTime, env.festival), null)
    const camZoom = 1.04 + 0.04 * smooth(j / 4.0)
    const dw = w * camZoom
    const dh = h * camZoom
    const ox = (w - dw) * mix(0.46, 0.54, smooth(j / 4.0))
    const oy = (h - dh) * mix(0.54, 0.42, smooth(j / 4.0))
    alpha(c, op, () => c.drawImage(sqCanvas, ox, oy, dw, dh))
  }

  if (festMix < 1) drawTownToMain(baseEnv, 1)
  if (festMix > 0) drawTownToMain({ ...baseEnv, festival: true, mood: 'night', focusing: true }, festMix)

  if (festMix > 0.05) {
    c.save()
    c.globalCompositeOperation = 'screen'
    for (let i = 0; i < 18; i++) {
      const u = ((t - CUT.festival) * 0.24 + i * 0.13) % 1
      const lx = 260 + ((i * 211) % 1460) + 28 * Math.sin(t * 1.4 + i)
      const ly = 960 - u * 980
      const sz = 14 + 14 * rand(i + 20)
      alpha(c, festMix * Math.sin(Math.PI * u), () => {
        glow(c, lx, ly, sz * 4.2, '#ff9d36', 0.48)
        glow(c, lx, ly, sz * 1.3, '#fff0b2', 0.9)
      })
    }
    c.restore()
  }

  vignette(c, mix(0.30, 0.44, festMix))
  alpha(c, 0.85, () => fill(c, gradient(c, 0, 810, 0, h, '#04162600', '#04162696', '#041626df')))

  // Self-explanatory chapter header — zero voiceover needed!
  const topIn = ease(j / 0.32)
  alpha(c, topIn, () => {
    const tag = festMix > 0.45 ? 'my-app  ·  TWILIGHT FOCUS SANCTUARY' : 'my-app  ·  STEP INSIDE ANY CITY'
    pill(c, 58, 66 - 22 * (1 - topIn), tag, festMix > 0.45 ? '#ffb85c' : '#8ef0d0', '#071b2be8', 'left')
  })

  // Top-right Era Lens pill stepping Village -> Capital -> Festival
  alpha(c, topIn, () => {
    const stages = ['Village', 'Capital', 'Festival']
    const active = t < 15.6 ? 0 : t < CUT.festival ? 1 : 2
    const rx = 1862, ry = 66 - 22 * (1 - topIn) // prettier-ignore
    c.save()
    c.beginPath()
    c.roundRect(rx - 442, ry - 27, 442, 54, 27)
    c.fillStyle = '#071b2be8'
    c.fill()
    c.strokeStyle = '#d9b169aa'
    c.lineWidth = 2.2
    c.stroke()
    stages.forEach((st, idx) => {
      const bx = rx - 434 + idx * 144
      if (idx === active) {
        c.beginPath()
        c.roundRect(bx, ry - 20, 138, 40, 20)
        c.fillStyle = '#d9a44a'
        c.fill()
      }
      label(c, st, bx + 69, ry, 23, idx === active ? '#1b1104' : '#d6e4ec', 'Source', 'center', 0.8)
    })
    c.restore()
  })

  // Crisp bottom story caption (no competing puppet dialogue)
  if (festMix < 0.5) {
    quote(c, 'Walk its streets. Craft the square.', t, 14.95, 16.85, 960, 968, 64)
  } else {
    quote(c, 'Or linger in Focus Sanctuary.', t, 16.85, 18.72, 660, 968, 60)
  }

  // Focus Sanctuary timer card in lower-right during twilight half
  if (festMix > 0.05) {
    const fs = pop((t - CUT.festival) / 0.36)
    local(c, 1520, 944 + 120 * (1 - fs), 0.94, 0, () =>
      alpha(c, festMix, () => {
        plate(c, 0, 0, 680, 114, 18, '#f0b85c')
        c.beginPath()
        c.arc(-278, 0, 26, 0, tau)
        c.strokeStyle = '#ffffff24'
        c.lineWidth = 5
        c.stroke()
        c.beginPath()
        c.arc(-278, 0, 26, -Math.PI / 2, -Math.PI / 2 + tau * 0.82)
        c.strokeStyle = '#ffd97a'
        c.lineWidth = 5
        c.stroke()
        label(c, '24:58', -234, -14, 34, '#ffe8a3', 'Source', 'left')
        label(c, 'FOCUS SANCTUARY · SOUNDSCAPE', -234, 22, 20, '#a8dcd2', 'Source', 'left', 2.2)
        label(c, '25m', 278, 0, 26, '#ffd97a', 'Source', 'center')
      }),
    )
  }

  if (j < 0.25) shade(c, '#fff4cf', 0.8 * (1 - j / 0.25), 'screen')
}

// Act 3: Morning Dispatch & Review Desk (18.80 - 25.00s) ----------------------

const orders = [
  { lane: 'BUILD', text: 'Fix the login bug', tint: '#9fe0d6', craft: 0, go: 19.94, to: [470, 690], size: 640 },
  { lane: 'BUILD', text: 'Speed up search', tint: '#9fe0d6', craft: 1, go: 20.10, to: [1010, 545], size: 470 },
  { lane: 'SCOUT', text: 'Shape the roadmap', tint: '#ffd98f', craft: 2, go: 20.26, to: [1500, 560], size: 620 },
  { lane: 'YOU', text: 'Finish your coffee', tint: '#d9c9ef' },
]

function orderRow(c, { lane, text, tint }, x, y, wide, sent = false) {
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
  const lift = step(t, 19.86, 21.6)
  camera(c, a.reach, 1.42 - 0.08 * lift, 0.53 + 0.02 * j, 0.5 - 0.17 * lift, 0)
  weather(c, t, 1.3, 0.22)
  shade(c, '#ffab78', 0.48)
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
  clouds(c, a, j * 1.5, 0.78)
  flock(c, j * 1.6, 200, 170, 0.9, 7)
  vignette(c, 0.42)

  // Wren salutes
  const salute = Math.sin(Math.PI * rise(t, 19.92, 20.42))
  const fy = 1120 + 220 * (1 - ease((j + 0.05) / 0.42))
  glow(c, 1560, 790, 430, '#ffd182', 0.34)
  const leaving = 260 * step(t, 20.46, 21.0)
  act(c, a, 'courier', 1560, fy + leaving * 0.6, 660, t, (u) => ({
    tilt: keyed(u, 0, [[19.1, 0.07, 0.08], [19.48, -0.05, 0.08], [19.88, 0.11, 0.12], [20.05, -0.09, 0.14, 1.8]]),
    turn: keyed(u, [0, 0], [[19.1, [-34, 4], 0.09], [19.48, [18, -4], 0.09], [19.88, [-10, 22], 0.12], [20.05, [14, -20], 0.14, 1.6]]),
    squash: keyed(u, 0.1, [[18.82, -0.05, 0.16], [18.98, 0, 0.3, 1.8], [19.86, 0.05, 0.1], [19.98, -0.05, 0.12]]),
    hop: 40 * salute,
  }))

  const open = pop((j - 0.04) / 0.34)
  const x = 680, y = 515 + 760 * (1 - open) + 1150 * step(t, 20.32, 20.84) // prettier-ignore
  const pressed = Math.sin(Math.PI * rise(t, 19.79, 19.99))
  plate(c, x, y, 930, 740, 22)
  label(c, 'MORNING DISPATCH · T3 CODE', x, y - 306, 33, gold, 'Source', 'center', 6)
  strokeOrnament(c, x, y - 260, 330, 1)
  const slot = (i) => y - 188 + i * 104
  orders.forEach((o, i) => {
    if (!o.go || t < o.go) orderRow(c, o, x, slot(i), 830)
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
  blast(c, x, y + 288, t - 19.89, 0.62)
  alpha(c, 1 - step(t, 20.06, 20.26), () => {
    const m = step(t, 19.22, 19.79)
    cursor(c, mix(1340, x + 120, m), mix(1010, y + 290, m) - 50 * Math.sin(Math.PI * m), pressed)
  })

  orders.forEach((o, i) => {
    if (!o.go || t < o.go) return
    const k = t - o.go
    const e = ease(k / 0.92)
    const bob = 9 * Math.sin(k * 4 + i * 2)
    const X = mix(x, o.to[0], e) + 46 * k, Y = mix(515 - 188 + i * 104, o.to[1], e) - 75 * e * k + bob // prettier-ignore
    const s = o.size * mix(0.3, 1, e) * (1 + 0.06 * k)
    const tiny = mix(0.98, 0.7, ease(k / 0.35))
    const under = Y + s * [0.02, 0.05, 0.1][i] + 74
    glow(c, X, Y - s * 0.4, s * 0.62, '#ffe0a0', 0.3)
    for (const d of [-1, 1]) line(c, X + d * s * 0.1, Y - s * 0.06, X + d * 300 * tiny, under - 38 * tiny, '#5b3b1a', 3)
    piece(c, a, 'guild', o.craft, X, Y, s, o.craft === 2 ? 0.7 : 0.94, 0.04 * Math.sin(k * 4 + i), o.craft === 0)
    local(c, X, under, tiny, 0.03 * Math.sin(k * 5 + i), () => orderRow(c, o, 0, 0, 690, true))
    for (let q = 0; q < 14; q++) {
      const u = (rand(q + i * 20) + k * 0.9) % 1
      alpha(c, (1 - u) * 0.8, () => star(c, X - 0.3 * s + rand(q + 5) * s * 0.6 - 90 * u, under + 40 + 190 * u, 11 * (1 - u), '#fff0a8', t * 3 + q))
    }
  })

  const pIn = ease(j / 0.35)
  alpha(c, pIn, () => pill(c, 1862, 66 - 20 * (1 - pIn), 'MORNING DISPATCH  ·  SEND AGENTS AT DAWN', '#ffd98f', '#071b2be6', 'right'))
  air(c, t, 85)
}

function hall(c, a, zoom, fx, t) {
  camera(c, a['council-hall'], zoom, fx, 0.5, 5)
  shade(c, '#31427c', 0.66)
  fill(c, gradient(c, 0, 0, 0, h, '#050c1c90', '#0a182a22', '#050c18c8'))
}

function reviewDesk(c, a, t) {
  const j = t - CUT.desk
  const f = 0.86 + 0.08 * Math.sin(t * 9) + 0.06 * Math.sin(t * 23)
  hall(c, a, 1.42 + 0.03 * j, 0.4, t)

  const lean = step(t, 22.25, 22.9)
  const size = 1140 + 28 * j + 105 * lean, x = 506 + 14 * lean, y = 1216 + 14 * j + 48 * lean // prettier-ignore
  const lx = x + size * 0.327, ly = y - size * 0.395 // prettier-ignore
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, lx, ly, 1050, '#ff9a3a', 0.5 * f)
  c.restore()
  act(c, a, 'owl', x, y, size, t, (u) => ({
    tilt: keyed(u, -0.06, [[21.74, -0.02, 0.2], [22.2, 0.09, 0.26, 1.3], [22.6, 0.17, 0.3, 1.5]]),
    turn: keyed(u, [-8, 12], [[21.74, [12, 0], 0.26, 1.2], [22.25, [22, 6], 0.3]]),
    gaze: keyed(u, [-8, 8], [[21.74, [8, 1], 0.08], [22.55, [10, 3], 0.1]]),
    lids: keyed(u, 0.95, [[21.66, 0.3, 0.2], [22.25, 0.42, 0.2], [22.7, [0.5, 0.16], 0.16]]),
    squint: keyed(u, 0, [[22.25, 5, 0.25]]),
    brows: keyed(u, [[0, 0], [0, 0]], [[21.74, [[-7, -8], [-7, 8]], 0.2], [22.65, [[-14, -10], [15, 0]], 0.16, 1.7]]),
    ears: keyed(u, [-0.1, 0.1], [[21.74, [0.06, -0.06], 0.2, 2], [22.65, [-0.08, -0.12], 0.2, 1.6]]),
    prop: keyed(u, [0, 6, 0], [[22.2, [6, -22, 0.03], 0.34, 1.5]]),
  }), { flick: [21.74] }) // prettier-ignore
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, lx, ly, 330, '#ffb74d', 0.58 * f)
  glow(c, lx, ly, 90, '#fff4c4', 0.65 * f)
  c.restore()
  vignette(c, 0.6)
  air(c, t, 40, true)

  quote(c, '“Did you run', t, 21.78, 23.28, 1462, 300, 88)
  quote(c, 'the tests?”', t, 22.02, 23.28, 1462, 404, 88)
  const k = ease((j - 0.02) / 0.3)
  local(c, 1462, 710 + 60 * (1 - k), 1, 0, () =>
    alpha(c, k, () => {
      plate(c, 0, 0, 760, 340, 18)
      label(c, 'REVIEW DESK', -340, -118, 28, gold, 'Source', 'left', 5)
      check(c, -306, -42, 0.70, 1)
      label(c, 'Fixes the login bug', -254, -42, 46, '#dcffdc', 'Source', 'left')
      check(c, -306, 48, 0.70, 0)
      label(c, 'Tests pass', -254, 48, 46, cream, 'Source', 'left')
      const nag = Math.max(0, Math.sin((t - 22.1) * 9)) * rise(t, 22.1, 22.2)
      c.beginPath()
      c.roundRect(-306 - 33, 48 - 33, 66, 66, 14)
      c.strokeStyle = `rgba(255,190,90,${nag})`
      c.lineWidth = 6
      c.stroke()
      label(c, 'Diff & checks ready  ·  Merging stays with you', -340, 122, 25, '#9ad9cd', 'Source', 'left', 0.6)
    }),
  )
}

function ashlarAnswers(c, a, t) {
  const j = t - CUT.ashlar
  hall(c, a, 1.5 + 0.035 * j, 0.62, t)
  const size = 1040 + 50 * j, x = 1350, y = 1165 + 22 * j // prettier-ignore
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, 520, 620, 1150, '#ff9a3a', 0.42 + 0.03 * Math.sin(t * 9))
  c.restore()

  // Ashlar (canonical female Scottish voice — mason!) dodges the test question deadpan!
  act(c, a, 'mason', x, y, size, t, (u) => ({
    tilt: keyed(u, 0, [[23.38, -0.06, 0.18, 1.3], [23.85, 0.07, 0.18, 1.6], [24.4, 0.03, 0.2]]),
    turn: keyed(u, [6, 0], [[23.38, [-18, -8], 0.18], [23.82, [16, 4], 0.18, 1.4], [24.35, [-6, 4], 0.2]]),
    gaze: keyed(u, [8, 0], [[23.36, [-12, -8], 0.06], [23.78, [8, -2], 0.06], [24.35, [0, 0], 0.06]]),
    brows: keyed(u, [[12, 4], [12, -4]], [[23.42, [[6, 10], [6, -10]], 0.16], [23.85, [[18, 0], [16, 0]], 0.14, 1.5]]),
    smile: keyed(u, [0, 0], [[23.4, [-6, -2], 0.16], [24.3, [14, 6], 0.16]]),
    ears: keyed(u, [0.06, -0.06], [[23.4, [-0.14, 0.14], 0.18], [23.85, [0.08, -0.08], 0.14, 2]]),
    prop: keyed(u, [0, 0, 0], [[23.82, [0, -28, -0.04], 0.18, 1.8], [24.4, [0, 6, 0], 0.22]]),
  }), { flip: true, blink: [23.34, 23.46, 24.28], flick: [23.36, 24.0] }) // prettier-ignore

  // Single nervous bead of sweat!
  const run = rise(t, 23.38, 24.85)
  if (run > 0) {
    const k = size / 1254
    const sx = x - (480 - 627) * k + 8 * run, sy = y - (1254 - 265 - 165 * run ** 1.6) * k // prettier-ignore
    local(c, sx, sy, 1.45 * ease(run * 5), 0.08, () => {
      const drop = new Path2D('M0 -17 C4 -7 10 -1 10 6 A10 10 0 0 1 -10 6 C-10 -1 -4 -7 0 -17 Z')
      c.fillStyle = gradient(c, -8, -14, 8, 14, '#e9fbff', '#8fd4f2', '#4aa3d8')
      c.fill(drop)
      c.fillStyle = '#ffffffdd'
      c.beginPath()
      c.ellipse(-3.5, 3, 2.1, 4, 0.3, 0, tau)
      c.fill()
    })
  }

  vignette(c, 0.62)
  air(c, t, 34, true)
  quote(c, '“It will stand.”', t, 23.46, 24.96, 515, 450, 96)
  // Unchecked `Tests pass` reminder right under her answer!
  const k = ease(j / 0.22)
  local(c, 515, 680 + 40 * (1 - k), 0.92, 0, () =>
    alpha(c, k, () => {
      plate(c, 0, 0, 480, 118, 16, '#f2b85b')
      check(c, -168, 0, 0.68, 0)
      label(c, 'Tests pass', -112, -12, 42, cream, 'Source', 'left')
      label(c, 'Still unchecked', -112, 26, 24, '#ffd27d', 'Source', 'left')
    }),
  )
}

// Act 4: Came Tuesday — `my-app` Under Siege -> Fix & Sunbreak -> Harbor Standing (25.00 - 33.40s)

function tuesdayAndHarbor(c, a, t) {
  if (t >= CUT.harbor) {
    // Part B: Harbor & World Standing + The Veiled Sea (31.65 - 33.40s)
    const j = t - CUT.harbor
    const pos = camera(c, a.isles, 1.18 + 0.05 * j, 0.44 + 0.04 * j, 0.52 - 0.02 * j)
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 227 + t * 28) % 1840) + 40
      const sy = 120 + ((i * 139) % 860)
      const p = Math.max(0, Math.sin(t * 4.5 + i * 1.9))
      star(c, sx, sy, 6 * p, '#dfffff', t + i)
    }
    const [x0, y0] = pos(0.16, 0.44)
    const [x1, y1] = pos(0.46, 0.36)
    const [x2, y2] = pos(0.75, 0.50)
    c.save()
    c.setLineDash([14, 14])
    c.lineDashOffset = -t * 40
    c.strokeStyle = '#ffe59c'
    c.lineWidth = 4
    c.beginPath()
    c.moveTo(x0, y0)
    c.quadraticCurveTo(x1, y1, x2, y2)
    c.stroke()
    c.restore()

    const sail = clamp(0.32 + j * 0.28)
    const u = 1 - sail
    const cx = u * u * x0 + 2 * u * sail * x1 + sail * sail * x2
    const cy = u * u * y0 + 2 * u * sail * y1 + sail * sail * y2
    glow(c, cx, cy + 28, 128, '#8af2ff', 0.36, 0.35)
    image(c, a.caravel, cx, cy + 7 * Math.sin(t * 4), 220, 0.68, 0.05 * Math.sin(t * 3.2))

    const mistClear = ease(j / 1.3)
    alpha(c, 0.85 * (1 - 0.72 * mistClear), () => {
      image(c, a.mist, x2 + 60 + 240 * mistClear, y2 - 20 - 100 * mistClear, 600, 0.5)
    })

    vignette(c, 0.38)
    air(c, t, 60)

    const pIn = ease(j / 0.3)
    alpha(c, pIn, () => pill(c, 1862, 66 - 20 * (1 - pIn), 'my-app  ·  HARBOR STANDING & VEILED SEA', '#8cf2e6', '#061c2ce8', 'right'))

    const hIn = pop((j - 0.08) / 0.34)
    local(c, 505, 845 + 180 * (1 - hIn), 0.94, 0, () =>
      alpha(c, clamp(hIn), () => {
        plate(c, 0, 0, 940, 276, 20, '#f3c66c')
        label(c, 'HARBOR & WORLD STANDING · my-app', -420, -90, 27, gold, 'Source', 'left', 4.2)
        label(c, 'Your real stars, downloads & contributors — on the map', -420, -48, 25, '#a8dcd2', 'Source', 'left')
        const metrics = [
          ['★ 1,420 Stars', '#ffe38a', -420],
          ['42k Downloads', '#98f0d4', -138],
          ['12 Contributors', '#b4d8ff', 158],
        ]
        for (const [txt, col, mx] of metrics) {
          c.beginPath()
          c.roundRect(mx, -12, 262, 56, 28)
          c.fillStyle = '#0e2839e0'
          c.fill()
          c.strokeStyle = col + '99'
          c.lineWidth = 2.2
          c.stroke()
          label(c, txt, mx + 131, 16, 26, col, 'Source', 'center')
        }
        const glowPulse = 0.75 + 0.25 * Math.sin(t * 7)
        c.beginPath()
        c.roundRect(-420, 62, 840, 54, 12)
        c.fillStyle = `rgba(110, 78, 22, ${0.42 * glowPulse})`
        c.fill()
        c.strokeStyle = '#ffd97a99'
        c.lineWidth = 2
        c.stroke()
        label(c, 'CHRONICLE MILESTONE  ·  First external contributor', -396, 89, 25, cream, 'Source', 'left')
        label(c, '+50 gold', 396, 89, 27, '#ffe082', 'Source', 'right')
      }),
    )

    const dIn = pop((j - 0.12) / 0.34)
    act(c, a, 'harbormaster', 1680, 1126 + 340 * (1 - dIn), 560, t, () => ({
      hop: 12 * Math.abs(Math.sin(t * 4)),
      tilt: 0.03 * Math.sin(t * 3),
    }), { flip: true })
    return
  }

  // Part A: Back on `my-app`! Tuesday hits -> Crimson Under Siege -> Click Fix -> Golden Sunbreak!
  const j = t - CUT.tuesday
  const storm = step(t, CUT.tuesday, CUT.tuesday + 1.4)
  const siegeOn = step(t, CUT.siege - 0.05, CUT.siege + 0.14)
  const fixed = step(t, CUT.sunbreak, CUT.sunbreak + 0.95)
  const threat = siegeOn * (1 - fixed)
  const jolt = t >= CUT.siege && t < CUT.siege + 0.5 ? 20 * Math.exp(-(t - CUT.siege) * 7) : 0

  c.save()
  c.translate(w / 2 + jolt * Math.sin(t * 97), h / 2 + jolt * Math.cos(t * 83))
  c.scale(1 + jolt / 450, 1 + jolt / 450)
  c.translate(-w / 2, -h / 2)
  const pos = camera(c, a.kingdom, 1.38 + 0.015 * j, 0.49, 0.44)

  shade(c, '#1c2b56', (0.56 * storm + 0.18 * siegeOn) * (1 - fixed))
  shade(c, '#3a0d16', 0.28 * threat, 'multiply')

  for (let i = 0; i < 6; i++) {
    const mx = 180 + i * 320 + 40 * Math.sin(t * 0.7 + i) - 420 * fixed
    const my = 260 + (i % 3) * 230 + 20 * Math.cos(t * 0.6 + i) - 180 * fixed
    alpha(c, (0.32 + 0.34 * storm) * (1 - fixed), () => image(c, a.mist, mx, my, 660 + 120 * (i % 2), 0.5))
  }

  // Pulsing crimson UNDER SIEGE aura over `my-app`!
  const [cx, cy] = pos(0.515, 0.445)
  if (threat > 0.02) {
    const pulseS = 0.86 + 0.14 * Math.sin(t * 11)
    c.save()
    c.globalCompositeOperation = 'screen'
    glow(c, cx, cy, 430 * pulseS, '#ff2c24', 0.64 * threat)
    glow(c, cx, cy, 240 * pulseS, '#ff7a22', 0.74 * threat)
    c.restore()
    alpha(c, 0.88 * threat, () => {
      c.save()
      c.strokeStyle = '#ff5442'
      c.lineWidth = 5
      c.setLineDash([18, 12])
      c.lineDashOffset = -t * 60
      c.beginPath()
      c.ellipse(cx, cy + 30, 225 * pulseS, 125 * pulseS, 0, 0, tau)
      c.stroke()
      c.restore()
    })
    for (let i = 0; i < 28; i++) {
      const u = (t * 0.8 + i * 0.17) % 1
      const ex = cx + (rand(i) - 0.5) * 420 + 22 * Math.sin(t * 5 + i)
      const ey = cy + 80 - u * 340
      alpha(c, threat * (1 - u), () => star(c, ex, ey, 7 + 6 * rand(i + 8), i % 2 ? '#ff6438' : '#ffd074', t * 5 + i))
    }
  }

  // GOLDEN SUNBREAK RING when PR #42 fixes the siege!
  if (fixed > 0.02 && fixed < 0.98) {
    const sr = 120 + 980 * ease(fixed)
    const sa = Math.sin(Math.PI * fixed)
    c.save()
    c.globalCompositeOperation = 'screen'
    glow(c, cx, cy, sr * 0.95, '#ffd97a', 0.68 * sa)
    c.strokeStyle = `rgba(255, 236, 165, ${0.9 * sa})`
    c.lineWidth = 11 * (1 - fixed * 0.6)
    c.beginPath()
    c.ellipse(cx, cy + 10, sr * 0.82, sr * 0.52, 0, 0, tau)
    c.stroke()
    c.restore()
    blast(c, cx, cy, t - CUT.sunbreak, 1.5, 11)
  }

  if (t >= CUT.siege - 0.03 && t < CUT.siege + 0.24) {
    shade(c, '#e8f4ff', 0.72 * Math.sin(Math.PI * rise(t, CUT.siege - 0.03, CUT.siege + 0.24)), 'screen')
  }
  c.restore()

  vignette(c, mix(0.54, 0.34, fixed))
  alpha(c, 0.9, () => fill(c, gradient(c, 0, 810, 0, h, '#04162600', '#041626b8', '#041626ec')))

  // Clear story top banner explaining cause & effect!
  const decIn = ease((t - (CUT.siege - 0.18)) / 0.32)
  alpha(c, decIn, () => {
    const txt = fixed > 0.35
      ? 'SIEGE LIFTED  ·  +240 GOLD BOUNTY EARNED'
      : 'REAL REPO ALERTS PUT CITIES UNDER SIEGE  ·  STANDARD OR COZY MODE'
    pill(c, 960, 66 - 24 * (1 - decIn), txt, fixed > 0.35 ? '#8ef0d0' : '#ff7b66', fixed > 0.35 ? '#07221de8' : '#210c14ec', 'center')
  })

  // Unified, super-readable `my-app` Siege -> Fix card on the right!
  const cardIn = pop((t - CUT.siege) / 0.32)
  if (t >= CUT.siege) {
    const cleared = t >= CUT.sunbreak
    const borderCol = cleared ? '#7cf0bc' : '#ff5b4d'
    const pressed = Math.sin(Math.PI * rise(t, CUT.fixClick - 0.08, CUT.fixClick + 0.12))
    local(c, 1500, 480 + 180 * (1 - cardIn), 1, 0, () => {
      plate(c, 0, 0, 680, 500, 20, borderCol)
      label(c, cleared ? 'my-app  ·  SIEGE LIFTED' : 'my-app  ·  UNDER SIEGE', -292, -196, 28, borderCol, 'Source', 'left', 3.5)
      strokeOrnament(c, 0, -156, 250, 0.85)
      const rows = [
        [cleared ? 'CI passing on main' : 'Broken CI on main', cleared ? '✓' : '✗', cleared ? '#8ef0c0' : '#f7b955', '+50g', -92],
        [cleared ? 'Critical CVE patched' : 'Critical CVE (OSV.dev)', cleared ? '✓' : '!', cleared ? '#8ef0c0' : '#ff6b5a', '+115g', -4],
        [cleared ? 'Exposed secret sealed' : 'Exposed secret file', cleared ? '✓' : '!', cleared ? '#8ef0c0' : '#ff6b5a', '+75g', 84],
      ]
      for (const [title, mark, col, bounty, ry] of rows) {
        c.beginPath()
        c.roundRect(-296, ry - 34, 592, 68, 12)
        c.fillStyle = cleared ? '#0f362ce0' : '#1b1620e0'
        c.fill()
        c.strokeStyle = col + '99'
        c.lineWidth = 2
        c.stroke()
        label(c, mark, -264, ry, 30, col, 'Source', 'center')
        label(c, title, -228, ry, 32, cream, 'Source', 'left')
        label(c, bounty, 272, ry, 28, '#ffd980', 'Source', 'right')
      }
      // Fix & merge button!
      local(c, 0, 184, 1 - 0.05 * pressed, 0, () => {
        c.beginPath()
        c.roundRect(-250, -40, 500, 80, 12)
        c.fillStyle = cleared
          ? gradient(c, 0, -40, 0, 40, '#8ef0c0', '#38a878', '#1d6b4e')
          : gradient(c, 0, -40, 0, 40, '#fff0b0', '#f2c45d', '#c98a2c')
        c.fill()
        c.strokeStyle = cleared ? '#c8ffe6' : '#fff6cf'
        c.lineWidth = 3
        c.stroke()
        label(c, cleared ? 'PR #42 Merged · +240g!' : 'Fix & merge PR #42', 0, -1, 36, cleared ? '#06261a' : '#3a2408')
      })
      blast(c, 0, 184, t - CUT.sunbreak, 0.7)
    })
    // Cursor glides over to click "Fix & merge PR #42"!
    if (t >= 29.85 && t < 30.85) {
      const m = step(t, 29.92, CUT.fixClick - 0.04)
      alpha(c, 1 - step(t, 30.68, 30.85), () => {
        cursor(c, mix(1840, 1570, m), mix(920, 668, m) - 45 * Math.sin(Math.PI * m), pressed)
      })
    }
  }

  // Hartley (rue pose) announces Tuesday on the left, exits right after "Tuesday" so the sunbreak shines!
  const rueOut = step(t, 30.0, 30.45)
  if (rueOut < 1) {
    const rIn = ease(j / 0.35)
    const hx = 340 - 200 * (1 - rIn) - 260 * rueOut
    const hy = 1124 + 120 * (1 - rIn)
    glow(c, hx, hy - 380, 460, '#8ba8df', 0.24 * rIn * (1 - rueOut))
    act(c, a, 'rue', hx, hy, 820, t, (u) => ({
      tilt: keyed(u, 0.04, [[25.6, -0.03, 0.3], [28.4, 0.08, 0.26, 1.4], [CUT.siege, -0.07, 0.12, 2.0]]),
      turn: keyed(u, [6, 8], [[25.8, [-10, 4], 0.35], [28.4, [16, 12], 0.25], [CUT.siege, [20, -10], 0.12]]),
      gaze: keyed(u, [4, 4], [[26.4, [-6, 2], 0.1], [CUT.siege, [16, -6], 0.06]]),
      brows: keyed(u, [[8, 10], [8, -10]], [[CUT.siege, [[20, 14], [20, -14]], 0.12]]),
      ears: keyed(u, [-0.12, 0.12], [[CUT.siege, [-0.4, 0.4], 0.12, 1.8]]),
      hop: 26 * kick(u, CUT.siege, 10, 26),
    }), { blink: [26.0, 27.6, 28.8] }) // prettier-ignore
  }

  quote(c, '“And then, as it must to every great work, came Tuesday.”', t, 25.15, 29.95, 1000, 964, 50)
}

// Act 5a: Raise a Wonder! -> KABOOM! (33.40 - 35.88s) -------------------------

const W_SITE = [1290, 560]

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

function smokeWall(c, a, k, reveal = () => {}) {
  const cover = rise(k, 0.14, 0.34) * (1 - rise(k, 0.92, 1.08))
  alpha(c, cover, () => fill(c, gradient(c, 0, 0, 0, h, '#4a3b42', '#33262c')))
  for (let i = 0; i < 70; i++) {
    const col = i % 10, row = Math.floor(i / 10) // prettier-ignore
    const goal = [(col + 0.5 + 0.7 * (rand(i) - 0.5)) * 205 - 60, (row + 0.5 + 0.7 * (rand(i + 80) - 0.5)) * 170 - 40]
    const born = 0.03 + 0.14 * rand(i + 21), q = (k - born) / 0.32 // prettier-ignore
    if (q <= 0) continue
    const [ox, oy] = [goal[0] - 940, goal[1] - 520]
    const near = Math.min(1, Math.hypot(ox / 1000, oy / 600))
    const gone = ease((k - 0.90 - 0.22 * near - 0.07 * rand(i + 9)) / 0.62)
    if (gone >= 1) continue
    const u = Math.atan2(oy - 60, ox || 1), push = (1250 - 500 * near) * gone // prettier-ignore
    const X = mix(W_SITE[0], goal[0], ease(q)) + Math.cos(u) * push + 26 * Math.sin(k * 1.6 + i), Y = mix(W_SITE[1], goal[1], ease(q)) + Math.sin(u) * push * 0.75 - 240 * gone - 26 * k // prettier-ignore
    const size = mix(130, 480 + 190 * rand(i + 5), ease(q)) * (1 + 0.1 * k) * (1 - 0.35 * gone)
    alpha(c, clamp(q * 4) * (1 - gone ** 5), () => local(c, X, Y, size / 640, (rand(i + 2) - 0.5) * 2 + (rand(i + 4) - 0.5) * (k * 0.7 + 3 * gone), () => c.drawImage(a['soot-' + (1 + (i % 4))], -320, -320)))
  }
  const night = rise(k, 0.28, 0.44) * (1 - rise(k, 0.90, 1.22))
  shade(c, '#0b070b', 0.93 * night, 'source-over')
  reveal(1 - rise(k, 1.05, 1.12))
}

function boom(c, a, k) {
  const [x, y] = W_SITE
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
    const depth = 1 + d.near * q * 3.4
    for (let g = 2; g >= 0; g--) {
      const p = q - g * 0.013
      if (p <= 0) continue
      const X = x + Math.cos(d.u) * d.pace * p * depth, Y = y + Math.sin(d.u) * d.pace * 0.8 * p * depth + 700 * p * p // prettier-ignore
      alpha(c, g ? 0.25 : 1, () => shard(c, a, d.part, X, Y, (74 + 60 * rand(i)) * depth, d.u + d.spin * p))
    }
  }
}

function wonder(c, a, t) {
  const j = t - CUT.wonder
  const steps = [33.50, 34.00, 34.50]
  const hit = Math.max(steps[0], ...steps.filter((s) => s <= t + 1e-6))
  const since = Math.max(0, t - hit)
  const k = t - CUT.boom
  const uneasy = rise(t, 34.72, CUT.boom) ** 1.6
  const shake = 11 * Math.exp(-since * 10) + 7 * uneasy + (k > 0 ? 46 * Math.exp(-k * 4) : 0)

  c.save()
  c.translate(960 + shake * Math.sin(t * 97), 540 + shake * Math.cos(t * 83))
  c.scale(1.03 + shake / 700, 1.03 + shake / 700)
  c.translate(-960, -540)
  camera(c, a.kingdom, 1.72 + 0.035 * j + 0.05 * uneasy, 0.3, 0.45, 1.2)
  weather(c, t, 2, 0.25)
  shade(c, '#2d3f86', 0.42 * step(t, 34.1, 35.1))
  shade(c, '#ff5a1e', 0.35 * uneasy, 'overlay')
  fill(c, gradient(c, 0, 420, 1000, 520, '#021a2fd0', '#0622398f', '#092a3700'))

  const x = W_SITE[0], y = 1000, size = 880 // prettier-ignore
  const sun = [x, y - size * 0.735]
  glow(c, x + 30, y - 22, 500, '#001e1f', 0.85, 0.17)
  const row = steps.indexOf(hit)
  const drop = since < 0.42 ? 0.1 * Math.exp(-since * 9) * Math.sin(since * 40 + 1.2) : 0
  const cell = (r) => {
    const s = a.works.width / 3
    return [a.works, 2 * s, r * s, s, s]
  }
  const stand = (from, grow) =>
    local(c, x + 9 * uneasy * Math.sin(t * 131), y, 1, 0.016 * uneasy * Math.sin(t * 77), () => {
      c.scale(1 + drop * 0.6 - 0.03 * uneasy * Math.sin(t * 61), (1 - drop) * grow * (1 + 0.05 * uneasy * Math.sin(t * 61)))
      c.drawImage(...from, -size / 2, -size * 0.93, size, size)
    })
  if (since < 0.16 && row > 0) stand(cell(row - 1), 1)
  alpha(c, rise(since, 0, 0.08), () => stand(cell(row), mix(0.6, 1, pop(since / 0.26))))

  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, ...sun, 60 + 420 * uneasy, '#ff9a2a', 0.95 * uneasy * (0.8 + 0.2 * Math.sin(t * 41)))
  glow(c, x, y - size * 0.4, 520 * uneasy, '#ff5a1e', 0.6 * uneasy)
  for (let i = 0; i < 13; i++) {
    const u = -2.75 + i * 0.2 + 0.04 * Math.sin(t * 9 + i), far = 1150 * rise(t, 34.82 + 0.035 * i, 35.35) // prettier-ignore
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

  for (let i = 0; i < 16; i++) {
    const born = 34.74 + 0.62 * rand(i + 60), q = t - born // prettier-ignore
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
  if (k < 0) clouds(c, a, t - 32, 0.4)

  // Tolliver conducts it until the blast blows him back!
  const blown = Math.max(0, t - CUT.boom)
  const X = 352 - 1500 * blown * blown - 260 * blown, Y = 1138 - 420 * blown // prettier-ignore
  glow(c, X, Y - 380, 620, '#ffb057', 0.24 + 0.4 * rise(t, 34.8, CUT.boom))
  act(c, a, 'fox', X, Y, 850, t, (u) => ({
    tilt: keyed(u, 0.04, [[33.4, -0.03, 0.14, 1.6], [33.74, -0.1, 0.18, 1.5], [34.45, -0.135, 0.2, 1.7], [34.9, 0.02, 0.18, 1.3], [35.14, -0.05, 0.1], [35.28, 0.13, 0.09], [CUT.boom, -0.5, 0.3]]),
    turn: keyed(u, [0, 6], [[33.74, [14, -12], 0.2, 1.3], [34.45, [18, -20], 0.2, 1.4], [34.88, [-18, 2], 0.16, 1.2], [35.12, [12, -8], 0.1], [35.27, [-26, 20], 0.09]]),
    gaze: keyed(u, [2, -6], [[34.84, SHOW, 0.07], [35.1, [3, -8], 0.05]]),
    lids: keyed(u, 0, [[34.36, 0.2, 0.1], [34.46, 0, 0.1], [34.9, [0.22, 0.32], 0.12], [35.1, 0, 0.05], [35.27, 1, 0.07]]),
    wide: keyed(u, 2, [[35.1, 9, 0.06]]),
    brows: keyed(u, [[8, 0], [8, 0]], [[33.74, [[16, 0], [14, 0]], 0.18, 1.4], [34.46, [[22, 0], [19, 0]], 0.16, 1.5], [35.1, [[22, 12], [19, -12]], 0.08], [35.27, [[-14, 0], [-14, 0]], 0.07]]),
    smile: keyed(u, [12, 6], [[34.86, [18, 9], 0.14], [35.12, [-12, -8], 0.09]]),
    ears: keyed(u, [0, 0], [[33.74, [0.07, -0.06], 0.18, 2], [35.12, [-0.1, 0.12], 0.08], [35.27, [-0.6, 0.55], 0.1]]),
    squash: keyed(u, 0, [[34.39, 0.04, 0.05], [34.45, -0.045, 0.1], [35.25, 0.15, 0.1]]) - steps.reduce((acc, T) => acc - 0.03 * kick(u, T, 11, 34), 0),
    hop: steps.reduce((acc, T) => acc + 26 * kick(u, T + 0.01, 10, 22), 0) + 5 * rise(u, 34.8, 35.3) * Math.sin(u * 120),
    prop: keyed(u, [0, 0, 0], [[33.74, [6, -34, -0.04], 0.2, 1.7], [34.45, [14, -64, -0.09], 0.18, 1.8], [35.12, [0, 10, 0], 0.12]]),
  }), { blink: [33.64, 34.12, 34.82], flick: steps }) // prettier-ignore

  if (k >= 0) boom(c, a, k)
  c.restore()
  vignette(c, 0.5)
  if (k < 0) air(c, t, 88)
  else shade(c, '#fffaf0', 1 - rise(k, 0.034, 0.13), 'source-over')
  quote(c, 'Raise a wonder!', t, 33.72, 35.25, 1290, 132, 100)
}

// Act 5b: Aftermath — Eyes in the dark -> "...Ship it." (35.88 - 38.75s) ------

function eyesInTheDark(c, x, y, size, open, strength) {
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

function aftermath(c, a, t) {
  const j = t - CUT.burnt
  camera(c, a.kingdom, 1.86 + 0.012 * j, 0.33, 0.47, 3)
  shade(c, '#6b4a3c', 0.72)
  fill(c, gradient(c, 0, 0, 0, h, '#1c1620d8', '#4b332b8a', '#1a1014e0'))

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

  const roll = clamp((t - 36.1) / 1.15)
  if (roll > 0) {
    const e = 1 - (1 - roll) ** 2
    const fall = rise(t, 37.05, 37.28)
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
    tilt: keyed(u, 0, [[37.0, 0.05, 0.07], [37.12, 0, 0.12], [37.24, 0.04, 0.06], [37.34, 0, 0.12], [37.44, -0.035, 0.18], [37.66, 0, 0.12], [38.16, 0.035, 0.16, 1.4]]),
    turn: keyed(u, [0, 0], [[36.92, [0, -9], 0.07], [37.0, [4, 30], 0.06], [37.11, [0, 6], 0.1], [37.23, [2, 22], 0.05], [37.32, [0, 0], 0.1], [37.42, [-24, 2], 0.18], [37.66, [0, 0], 0.14], [38.14, [0, 8], 0.12]]),
    gaze: keyed(u, [0, 0], [[37.36, [-27, 3], 0.06], [37.62, [0, 0], 0.06]]),
    lids: keyed(u, 0, [[36.94, 0.25, 0.05], [37.0, 0.96, 0.05], [37.14, 0.45, 0.07], [37.22, 0.92, 0.05], [37.32, 0.12, 0.08], [37.64, 0, 0.08], [38.36, 0.42, 0.16]]),
    wide: keyed(u, 5, [[36.94, 0, 0.05], [37.34, 3, 0.1], [38.36, 0, 0.1]]),
    brows: keyed(u, [[4, 0], [6, 0]], [[36.98, [[-12, 0], [-14, 0]], 0.06], [37.3, [[0, 0], [2, 0]], 0.1], [37.38, [[-4, 0], [14, 0]], 0.12], [38.16, [[17, -4], [9, 0]], 0.14, 1.6]]),
    ears: keyed(u, [0, 0], [[36.6, [0, 0.5], 0.2, 2.2], [37.0, [-0.18, 0.62], 0.07], [37.3, [0, 0.42], 0.25, 1.8], [38.14, [0.08, 0.3], 0.15, 2]]),
    squash: keyed(u, 0, [[36.92, -0.025, 0.07], [37.0, 0.05, 0.06], [37.12, 0, 0.12], [37.23, 0.03, 0.05], [37.32, 0, 0.2]]),
    prop: keyed(u, [0, 0, 0], [[36.99, [0, 16, 0.012], 0.06], [37.12, [0, 0, 0], 0.16, 1.6], [38.16, [0, -10, 0], 0.14, 1.6]]),
    flare: 0.35 * pulse(u, 36.8, 0.08, 0.3) + 0.25 * pulse(u, 38.2, 0.08, 0.4),
  }) // prettier-ignore
  burntFox(c, a, X, Y, size, t, score, { calm: 0.88, talk: t > 37.7 ? 1.5 : 1 })

  // Cough puffs
  for (const [born, count, far] of [[37.01, 10, 1], [37.25, 6, 0.6]])
    for (let i = 0; i < count; i++) {
      const u = (t - born - i * 0.01) / 1.15
      if (u <= 0 || u >= 1) continue
      const [mx, my] = spot(X, Y, size, 676, 592)
      const e = 1 - Math.exp(-6.5 * u), v = 0.36 + 0.5 * (rand(i + born) - 0.5), reach = 640 * e * far * (0.62 + 0.5 * rand(i + 3)) // prettier-ignore
      c.save()
      c.filter = 'brightness(1.55) saturate(0.35)'
      alpha(c, 0.72 * (1 - u) ** 1.5, () => local(c, mx + Math.cos(v) * reach, my + Math.sin(v) * reach - 210 * u ** 1.5, far * (0.04 + 0.4 * e), i * 1.7 + u * 1.5, () => c.drawImage(a['soot-' + (1 + (i % 4))], -320, -320)))
      c.restore()
    }

  for (let i = 0; i < 60; i++) {
    const d = 0.5 + rand(i + 210), y = (rand(i) * 1200 + 74 * d * t) % 1200 - 60 // prettier-ignore
    const x = (rand(i + 40) * 2000 + 40 * Math.sin(t * 1.1 + i)) % 2000 - 40
    alpha(c, 0.55, () => local(c, x, y, d, t + i, () => ((c.fillStyle = i % 5 ? '#b7a9a8' : '#ffa24a'), c.fillRect(-3.5, -2, 7, 4))))
  }
  quote(c, '…Ship it.', t, 37.86, 38.75, 1610, 430, 104)
  smokeWall(c, a, t - CUT.boom, (strength) => {
    const shut = Math.max(...[36.12, 36.30].map((b) => (t < b ? 0 : t < b + 0.034 ? (t - b) / 0.034 : t < b + 0.07 ? 1 : 1 - rise(t, b + 0.07, b + 0.15))))
    eyesInTheDark(c, X, Y, size, pop((t - 35.92) / 0.16) * (1 - shut), strength)
  })
}

// Act 5c: A Golden Age! (38.75 - 41.40s) --------------------------------------

function goldenAge(c, a, t) {
  const j = t - CUT.golden
  camera(c, a['golden-age'], 1.3 - 0.065 * j, 0.52 - 0.012 * j, 0.47)
  shade(c, '#ffb640', 0.22, 'overlay')
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, 1500, 330, 700, '#ffc04a', 0.16)
  c.restore()
  for (const [s, x, y, r, col] of [
    [0.02, 420, 250, 260, '#ff5d3d'],
    [0.45, 1490, 230, 280, '#1fb7d6'],
    [0.95, 1010, 190, 250, '#f0438a'],
    [1.45, 1320, 270, 240, '#ffcf48'],
  ])
    firework(c, x, y, j - s, r, col, s * 1000, true)

  piece(c, a, 'guild', 0, 1340 - 145 * j, 300 + 10 * Math.sin(t * 3), 380, 0.5, 0.03 * Math.sin(t * 2))
  piece(c, a, 'guild', 1, 1716 + 24 * j, 420 - 115 * j, 250, 0.5, 0.04 * Math.sin(t * 2.4))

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

  const up = pop((j - 0.10) / 0.34)
  burntFox(c, a, 322, 1112 + 660 * (1 - up), 630, t, (u) => ({
    gaze: keyed(u, [0, 0], [[39.2, [16, -13], 0.07], [39.9, [-12, -11], 0.07], [40.5, [0, 0], 0.07]]),
    turn: keyed(u, [0, 0], [[39.24, [12, -12], 0.16], [39.94, [-12, -9], 0.16], [40.54, [0, 0], 0.16]]),
    tilt: keyed(u, 0, [[39.24, 0.03, 0.16], [39.94, -0.03, 0.16], [40.54, 0, 0.16]]),
    lids: keyed(u, 0.12, [[40.7, 0.36, 0.12]]),
    wide: keyed(u, 2, [[39.2, 5, 0.1], [40.5, 0, 0.1]]),
    brows: keyed(u, [[2, 0], [2, 0]], [[39.2, [[12, 0], [12, 0]], 0.12], [40.72, [[15, 0], [0, 0]], 0.13, 1.6]]),
    smile: keyed(u, [0, 0], [[40.72, [2, 9], 0.16, 1.5]]),
    squash: keyed(u, -0.1, [[38.96, 0.06, 0.14], [39.12, 0, 0.26, 1.7]]),
    ears: keyed(u, [0, 0.2], [[38.85, [0, 0.45], 0.2, 2]]),
  }), { blink: [39.5, 40.4], talk: 0, calm: 0.6 }) // prettier-ignore

  const p = pop((j - 0.05) / 0.36)
  alpha(c, clamp(p), () =>
    local(c, 1130, 884, 0.8 + 0.2 * p, 0, () => {
      label(c, 'THE REALM ENTERS', 0, -84, 34, gold, 'Source', 'center', 8, true)
      serif(c, 'A Golden Age', 0, 10, 124, 'center', true)
      strokeOrnament(c, 0, 102, 420, 1.2)
    }),
  )
  air(c, t, 98)
}

// Act 5d: MERIDIAN Title & 6-Advisor Curtain Call (41.40 - 46.00s) ------------

function title(c, a, t) {
  const j = t - CUT.title
  const open = ease((j + 0.08) / 0.55)
  camera(c, a.kingdom, 1.2 - 0.02 * j, 0.515, 0.46, 1.6)
  shade(c, '#ffb45a', 0.24, 'overlay')
  fill(c, gradient(c, 0, 0, 0, h, '#031426b0', '#061c2dc4', '#05192966', '#03233422'))
  glow(c, 960, 320, 900, '#0b3550', 0.75, 0.6)
  vignette(c, 0.7)

  piece(c, a, 'guild', 0, 1980 - 52 * j, 390 + 9 * Math.sin(t * 2.3), 300, 0.5, 0.03 * Math.sin(t * 2))
  piece(c, a, 'guild', 1, 118 + 8 * j, 470 - 40 * j, 215, 0.5, 0.04 * Math.sin(t * 2.4))

  local(c, 960, 320, 1, 0.06 * j, () => {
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

  local(c, 960, 316, 1 + 0.1 * (1 - open) + 0.007 * j, 0, () => {
    image(c, a.compass, 0, -220, 204, 0.5, -1.18 * (1 - open) + 0.016 * Math.sin(4 * j))
    for (const d of [-1, 1]) {
      line(c, d * 126, -220, d * 620, -220, gradient(c, d * 126, 0, d * 620, 0, '#fac96a', '#e9bc7160', '#ebaa4000'), 2)
      star(c, d * 146, -220, 10, gold)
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
    const sweep = mix(-900, 900, rise(j, 0.35, 1.25))
    c.restore()
    glint(c, sweep, -52, 52 * Math.sin(Math.PI * rise(j, 0.35, 1.25)))
    const u = ease((j - 1.18) / 0.35)
    alpha(c, u, () => label(c, 'Put your to-do list on the map.', 0, 152 + 20 * (1 - u), 62, cream, 'Medium', 'center', 1.2, true))
    const u2 = ease((j - 1.95) / 0.42)
    alpha(c, u2, () =>
      label(c, 'YOUR REAL GIT REPOS, PRS & CODING AGENTS — AS A LIVING FANTASY REALM', 0, 218 + 14 * (1 - u2), 23, '#f3d48c', 'Source', 'center', 3.4, true),
    )
  })

  // All 6 council advisors take a bow!
  const others = [
    ['harbormaster', 190, 368, 0.34, false],
    ['courier', 426, 386, 0.26, false],
    ['owl', 660, 448, 0.16, false],
    ['mason', 1418, 434, 0.20, true],
    ['stag', 1712, 418, 0.30, true],
  ]
  for (const [who, x, size, wait, flip] of others) {
    const T = CUT.title + 0.1 + wait
    const p = pop((t - T) / 0.42)
    glow(c, x, 1108 - size * 0.4, size * 0.7, '#ffca7a', 0.2)
    const seen = 44.95 + wait * 0.4
    const hasRig = who === 'owl' || who === 'mason' || who === 'stag'
    act(c, a, who, x, 1112 + 440 * (1 - p), size, t, (u) => ({
      hop: 24 * Math.abs(Math.sin(within(u - T, 0, 9) * Math.PI)) * (1 - rise(u, seen - 0.25, seen)),
      tilt: 0.02 * Math.sin((u - CUT.title) * Math.PI) + keyed(u, 0, [[seen, 0.05, 0.16, 1.5]]),
      turn: keyed(u, [0, 0], [[seen, [20, 4], 0.16, 1.2]]),
      gaze: keyed(u, [0, 0], hasRig ? [[seen - 0.05, [11, 4], 0.07]] : []),
      lids: hasRig ? keyed(u, 0, [[seen, who === 'owl' ? 0.42 : 0, 0.12]]) : 0,
      wide: who === 'mason' || who === 'stag' ? keyed(u, 1, [[seen, 7, 0.1]]) : 0,
      brows: keyed(u, [[4, 0], [4, 0]], hasRig ? [[seen, who === 'owl' ? [[-10, -8], [12, 0]] : [[18, 8], [16, -8]], 0.14, 1.5]] : []),
      squash: keyed(u, -0.12, [[T + 0.16, 0.07, 0.14], [T + 0.3, 0, 0.26, 1.7]]),
    }), { flip, talk: 0, blink: [42.6 + wait * 2, 44.0 + wait], flick: [T + 0.2, 44.95 + wait] }) // prettier-ignore
  }

  const p = pop((j - 0.06) / 0.4)
  glow(c, 1044, 830, 520, '#ffb35c', 0.3)
  burntFox(c, a, 1044, 1172 + 660 * (1 - p), 584, t, (u) => ({
    tilt: keyed(u, 0, [[41.68, 0.035, 0.14, 1.4], [42.3, -0.02, 0.2], [43.0, 0.02, 0.16], [43.9, -0.03, 0.2], [44.95, 0.06, 0.12, 1.5]]),
    turn: keyed(u, [0, 0], [[41.68, [0, 10], 0.12], [42.0, [0, -6], 0.16], [42.8, [6, 6], 0.14], [44.2, [0, 12], 0.12], [45.05, [22, 14], 0.12]]),
    gaze: keyed(u, [0, 0], [[45.02, [22, 15], 0.06]]),
    lids: keyed(u, 0.14, [[44.95, 0, 0.06]]),
    wide: keyed(u, 0, [[45.0, 7, 0.06]]),
    brows: keyed(u, [[4, 0], [4, 0]], [[41.7, [[13, 0], [9, 0]], 0.14, 1.4], [43.5, [[14, 0], [10, 0]], 0.14], [45.0, [[21, 9], [18, -9]], 0.08]]),
    ears: keyed(u, [0, 0.4], [[41.7, [0.06, 0.26], 0.16, 2], [45.0, [0.1, -0.06], 0.1, 2.4]]),
    squash: keyed(u, -0.12, [[41.68, 0.07, 0.13], [41.82, 0, 0.26, 1.7]]),
    prop: keyed(u, [0, 10, 0], [[44.25, [0, -44, -0.02], 0.16, 1.8], [45.0, [0, -20, 0], 0.2]]),
    flare: 1.55 * rise(u, 44.95, 45.1) + 0.25 * Math.sin(u * 40) * rise(u, 44.95, 45.1),
  }), { blink: [42.3, 43.2, 44.4], calm: 0.55, talk: 1.4 }) // prettier-ignore

  fill(c, gradient(c, 0, 910, 0, h, '#03142600', '#031426b0'))
  air(c, t, 88)
}

// Master frame dispatcher -----------------------------------------------------

export function frame(c, a, t) {
  if (t < CUT.streets) city(c, a, t)
  else if (t < CUT.dispatch) streets(c, a, t)
  else if (t < CUT.desk) dispatch(c, a, t)
  else if (t < CUT.ashlar) reviewDesk(c, a, t)
  else if (t < CUT.tuesday) ashlarAnswers(c, a, t)
  else if (t < CUT.wonder) tuesdayAndHarbor(c, a, t)
  else if (t < CUT.burnt) wonder(c, a, t)
  else if (t < CUT.golden) aftermath(c, a, t)
  else if (t < CUT.title) goldenAge(c, a, t)
  else title(c, a, t)

  cloudCut(c, a, t - CUT.dispatch, 0.46)
  cloudCut(c, a, t - CUT.harbor, 0.44)

  for (const [at, x, y] of [
    [CUT.golden, 1270, 340],
    [CUT.title, 960, 420],
  ]) {
    const p = 1 - smooth(Math.abs(t - at) / 0.22)
    if (p <= 0) continue
    glow(c, x, y, 1900, '#ffdc82', p * 0.92)
    glow(c, x, y, 1700, '#fff9ce', p, 0.4)
  }
}
