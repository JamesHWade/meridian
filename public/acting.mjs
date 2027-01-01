// Turns a painted portrait into a performance. A score says what somebody means to do.
// This adds what a body does anyway: ears trail the head, eyes never sit quite still,
// lids follow the gaze, and the mouth says the line.
import { puppet } from './puppet.mjs'
import rigs from './rigs.mjs'

const tau = 2 * Math.PI
const clamp = (x) => Math.min(1, Math.max(0, x))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const rand = (n) => {
  const k = Math.sin((n + 7.3) * 241.97) * 5638.714
  return k - Math.floor(k)
}
export const within = (v, low, high) => Math.min(high, Math.max(low, v))
const blend = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => blend(v, b[i], k)) : mix(a, b, k))

/** A value that changes on cue. Keys are [when, value, how long, overshoot]. */
export function keyed(t, start, keys) {
  return keys.reduce((v, [at, to, over = 0.25, swing = 0]) => {
    if (t <= at) return v
    const k = Math.min(1, (t - at) / over)
    return blend(v, to, swing ? 1 + (swing + 1) * (k - 1) ** 3 + swing * (k - 1) ** 2 : smooth(k))
  }, start)
}

/** How far something on a spring trails behind what it hangs from, then swings past. */
export function trail(f, t, hz = 3.1, damp = 0.26) {
  const w = tau * hz, wd = w * Math.sqrt(1 - damp * damp), dt = 1 / 90 // prettier-ignore
  let sum = 0
  for (let u = dt / 2; u < 0.7; u += dt) sum += Math.exp(-damp * w * u) * Math.sin(wd * u) * f(t - u)
  return ((sum * dt * w * w) / wd - f(t)) * 1
}

/** A quick kick that dies away. */
export const kick = (t, at, fade = 9, speed = 30) => (t < at ? 0 : Math.exp(-(t - at) * fade) * Math.sin((t - at) * speed))
/** Up and gone again: 0 to 1 to 0. */
export const pulse = (t, at, up, down) => (t < at ? 0 : t < at + up ? smooth((t - at) / up) : 1 - smooth((t - at - up) / down))

// Two frames down, a beat shut, and a slower rise.
const blinks = (t, at) =>
  Math.max(0, ...at.map((b) => (t < b ? 0 : t < b + 0.067 ? (t - b) / 0.067 : t < b + 0.1 ? 1 : 1 - smooth((t - b - 0.1) / 0.17))))

function paint(a, name) {
  const of = (k) => a[`${name}-${k}`]
  return { still: of('neutral') || a[name], ah: of('ah'), ee: of('ee'), oh: of('oh'), lids: of('blink') }
}

/**
 * Draw somebody mid-performance, feet at x, y.
 *
 * score(t) returns any of: tilt, turn, gaze, lids, wide, squint, brows, smile, mouth, ears,
 * hop, squash, slide, prop, lean. Pixels are those of the painting. gaze [0, 0] is as painted.
 * say(part, t) answers for the mouth: how much of ah, ee, oh, press, tuck and loud there is.
 * blink and flick list the moments they happen. talk scales the spoken mouth. calm stills
 * the idle movement.
 */
export function act(c, a, name, x, y, size, t, score = () => ({}), { say = () => 0, flip = false, blink = [], flick = [], talk = 1, calm = 0 } = {}) {
  const seed = name.charCodeAt(0) + name.length
  const idle = 1 - calm
  const speech = (u) => (talk ? ((say('loud', u - 0.05) + say('loud', u) + say('loud', u + 0.05)) / 3) * talk : 0)
  const head = (u) => {
    const s = score(u)
    const [tx = 0, ty = 0] = s.turn || []
    const loud = speech(u)
    return {
      s,
      tilt: (s.tilt || 0) + idle * 0.011 * Math.sin(u * 1.9 + seed) - 0.022 * loud,
      x: tx + idle * 5 * Math.sin(u * 1.35 + seed),
      y: ty - 9 * loud + idle * 2.5 * Math.sin(u * 2.1 + seed * 2),
      up: s.hop || 0,
      side: s.slide || 0,
    }
  }
  const now = head(t)
  const s = now.s
  // Ears are the loosest thing on a fox. Sample the head once per step for all three springs.
  const w = tau * 3.1, wd = w * Math.sqrt(1 - 0.26 * 0.26), dt = 1 / 90, k = (dt * w * w) / wd // prettier-ignore
  let st = 0, sx = 0, sy = 0 // prettier-ignore
  for (let u = dt / 2; u < 0.7; u += dt) {
    const g = Math.exp(-0.26 * w * u) * Math.sin(wd * u)
    const h = head(t - u)
    st += g * h.tilt
    sx += g * (h.x + h.side)
    sy += g * (h.y - h.up)
  }
  const roll = (st * k - now.tilt) * 1.5 + (sx * k - (now.x + now.side)) / 330
  const drop = (sy * k - (now.y - now.up)) / 330
  const twitch = flick.reduce((sum, b) => sum + 0.17 * kick(t, b, 7, 34), 0)
  const [ea = 0, eb = 0] = s.ears || []
  const ears = [ea + roll - drop - twitch, eb + roll + drop + twitch * 0.6].map((v) => within(v, -0.75, 0.75))
  // Eyes hop to a new spot a little more than once a second, even when they stare.
  const beat = Math.floor(t * 1.45 + rand(seed)), jump = idle * 2.4 // prettier-ignore
  const [gx = 0, gy = 0] = s.gaze || []
  const gaze = [gx + jump * (rand(beat + seed) - 0.5) * 2, gy + jump * (rand(beat + seed + 40) - 0.5)]
  const down = within(gaze[1] / 70, 0, 0.3)
  const shut = (lag) => {
    const base = Array.isArray(s.lids) ? s.lids[lag] : s.lids || 0
    const b = blinks(t - lag * 0.011, blink)
    return clamp(Math.max(base + down * (1 - base), 0) * (1 - b) + b)
  }
  const lids = [shut(0), shut(1)]
  const brows = (s.brows || [[0, 0], [0, 0]]).map(([lift, slant], i) => [lift + 5 * speech(t) - 5 * lids[i] * blinks(t, blink), slant]) // prettier-ignore
  const extra = s.mouth || {}
  const mouth = Object.fromEntries(['ah', 'ee', 'oh'].map((k) => [k, Math.max(say(k, t) * talk, extra[k] || 0)]))
  mouth.ah += mouth.ee * (rigs[name].jaw || 0)
  const total = mouth.ah + mouth.ee + mouth.oh
  if (total > 1) for (const k in mouth) mouth[k] /= total
  const q = s.squash || 0
  puppet(c, name, paint(a, name), rigs[name], x + now.side * (size / 1254), y - now.up * (size / 1254), size, {
    mouth,
    press: Math.min(1, Math.max(say('press', t) * talk, s.press || 0)),
    tuck: Math.min(1, say('tuck', t) * talk),
    smile: s.smile,
    brows,
    lids,
    wide: (s.wide || 0) + within(-gaze[1] * 0.2, 0, 3),
    squint: s.squint,
    gaze,
    tilt: now.tilt,
    turn: [now.x, now.y],
    breath: idle * 6 * Math.sin(t * 2.6 + seed) + 2,
    ears,
    squash: [1 + 0.6 * q, 1 - q],
    lean: s.lean,
    prop: s.prop,
  }, flip) // prettier-ignore
}

/** Where a spot on a painting falls on screen, for things that hang in the air near it. */
export const spot = (x, y, size, px, py, flip = false) => [x + (px - 627) * (size / 1254) * (flip ? -1 : 1), y + (py - 1254) * (size / 1254)]
