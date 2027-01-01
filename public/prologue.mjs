// The opening. It is dark until Maud brings a lamp. Tolliver draws the realm by it,
// your projects arrive as ideas, and she lights one for each. Ashlar asks where to
// build. Then Tuesday happens, and you sweep it away with Maud’s own lamp. The cities
// stand up like a pop-up book, turn out to be the brochure, and fold away to leave
// your map. Where you plant the flag is the answer Ashlar was waiting for.
//
// Each scene is a pure function of its own clock, so a click can move to the next
// line and a resize can happen anywhere. Only the lamp and the choice remember.

import { maps } from './world.mjs'
import { standing } from './cities.mjs'
import { cast } from './cast.mjs'
import { block, createTroupe, person, roles, standing as onstage, voice } from './prologue-cast.mjs'
import { button, esc } from './dom.mjs'
import { reducedMotion } from './fx.mjs'
import { prologue as words } from './dialogue.mjs'
import { ASPECT, HIGH, WIDE, createTable, lens } from './prologue-table.mjs'
import districts from './districts.json' with { type: 'json' }
import chart from './chart.json' with { type: 'json' }

const TAU = Math.PI * 2
const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n))
const mix = (a, b, t) => a + (b - a) * t
const ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const during = (t, from, to) => ease((t - from) / (to - from))
const spring = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + (t - 1) ** 2 * (2.9 * (t - 1) + 1.9))
const chance = (n) => {
  const k = Math.sin((n + 7.3) * 241.97) * 5638.714
  return k - Math.floor(k)
}

// Move through [time, value] marks, easing in and out of each.
export function follow(t, marks) {
  if (t <= marks[0][0]) return marks[0][1]
  for (let k = 1; k < marks.length; k++) {
    const [[from, a], [to, b]] = [marks[k - 1], marks[k]]
    if (t > to) continue
    const s = ease((t - from) / (to - from))
    return Array.isArray(a) ? a.map((v, n) => mix(v, b[n], s)) : mix(a, b, s)
  }
  return marks.at(-1)[1]
}

// The drawing goes from stroke to stroke, and a hand can't cross the sheet in one
// frame. So the ink waits while the pen is carried to where the next stroke starts.
// `nib` lists [x, y, how much is drawn]. The coast is done at `coast`. From there to
// `end` the hand roams about, filling in hills.
export function penmanship(nib, start, coast, end) {
  const hills = (s) => [50 + Math.sin(s * 7) * (20 + s * 12), mix(72, 14, s) + Math.sin(s * 30) * 4]
  const stops = [...nib, [...hills(0), nib.at(-1)[2]]]
  const legs = stops.slice(1).map((to, n) => {
    const far = Math.hypot(to[0] - stops[n][0], (to[1] - stops[n][1]) * ASPECT)
    return { from: stops[n], to, hop: far > 2.5 && 0.13 + 0.0065 * far, high: clamp(0.2 + far / 45) }
  })
  const carried = legs.reduce((sum, leg) => sum + (leg.hop || 0), 0)
  const pace = (coast - start - carried) / (nib.at(-1)[2] - nib[0][2])
  let at = start
  for (const leg of legs) {
    leg.start = at
    at += leg.hop || (leg.to[2] - leg.from[2]) * pace
    leg.end = at
  }
  // One spot a sixtieth of a second: x, y, how high and how much is drawn.
  const spots = Array.from({ length: Math.ceil((end - start) * 60) + 1 }, (_, k) => {
    const t = start + k / 60
    if (t >= coast) {
      const s = clamp((t - coast) / (end - coast))
      return [...hills(s), 0, mix(nib.at(-1)[2], 1.03, s)]
    }
    const { from, to, hop, high, ...leg } = legs.find((l) => t < l.end) || legs.at(-1)
    const s = clamp((t - leg.start) / Math.max(1e-6, leg.end - leg.start))
    const k2 = hop ? ease(s) : s
    return [mix(from[0], to[0], k2), mix(from[1], to[1], k2), hop ? Math.sin(Math.PI * s) * high : 0, mix(from[2], to[2], s)]
  })
  const read = (t) => spots[clamp(Math.round((t - start) * 60), 0, spots.length - 1)]
  return {
    at: read,
    /** Roughly where the hand is, for things that follow it at a distance. */
    near(t, reach) {
      let [x, y] = [0, 0]
      for (let k = -8; k <= 8; k++) {
        const spot = read(t + (k / 8) * reach)
        x += spot[0] / 17
        y += spot[1] / 17
      }
      return [x, y]
    },
  }
}

// ---------------------------------------------------------------------------
// The score. These are the story's own times. A recording may reach them sooner
// or later, so world.json says when it does and everything between is stretched.

export const score = { bloom: 0, tent: 7.5, castle: 19.5, cities: 22.5, hush: 33, golden: 35.25, end: 45 }
export function keepTime(marks = {}) {
  const pairs = Object.entries(score)
    .map(([name, story]) => [Number.isFinite(marks[name]) ? marks[name] : story, story])
    .sort((a, b) => a[1] - b[1])
  const usable = pairs.every(([heard], n) => !n || heard > pairs[n - 1][0])
  const table = usable ? pairs : pairs.map(([, story]) => [story, story])
  const read = (value, from, to) => {
    const n = clamp(table.findLastIndex((row) => row[from] <= value), 0, table.length - 2)
    const [a, b] = [table[n], table[n + 1]]
    return a[to] + ((value - a[from]) / (b[from] - a[from])) * (b[to] - a[to])
  }
  return { story: (heard) => read(heard, 0, 1), heard: (story) => read(story, 1, 0) }
}

// ---------------------------------------------------------------------------
// What stands when. The first city goes up piece by piece to the music. The
// others arrive a bar apart.

const capital = {
  1: 7.5, 2: 9, 3: 9.75, 4: 10.5, 5: 11.25, 6: 12, 8: 13.5, 10: 14.25, 12: 15, 14: 16.5, 16: 16.875,
  18: 17.25, 19: 17.625, 20: 18, 22: 18.375, 23: 18.75, 24: 19.5,
}
const others = [0, 22.5, 24, 25.5, 27, 28.5]
const monuments = [
  { cell: 0, at: maps[0].grounds.find((g) => g.suits === 0).at, born: 30 },
  { cell: 1, at: maps[0].grounds.find((g) => g.suits === 1).at, born: 30.75 },
  { cell: 2, at: maps[0].grounds.find((g) => g.suits === 2).at, born: 31.5 },
]
const sheets = districts[maps[0].art]

export const skyline = sheets.flatMap(({ pieces }, city) => {
  const hinge = Math.max(...pieces.map((p) => p[3] + p[5]))
  const whole = new Set(standing(pieces, 24))
  let turn = 0
  return pieces
    .filter((p) => city === 0 || whole.has(p))
    .map((piece) => {
      const born = city ? others[city] + 0.09 * turn++ : capital[piece[0]]
      // A finished stage hides the one it was built over, as it does in the game.
      const after = city === 0 && pieces.map((p) => p[0]).find((n) => n > piece[0] && !standing(pieces, n).includes(piece))
      return { city, piece, hinge, born, gone: after ? capital[after] + 0.55 : Infinity }
    })
})
const beats = [...skyline.map(({ born, city, piece }) => ({ born, city, piece })), ...monuments].sort((a, b) => a.born - b.born)

// ---------------------------------------------------------------------------

// Room for ideas that have no city of their own yet: x, y, size and tilt.
const margins = [
  [38, 24, 19, -3], [67, 17, 18, 4], [36.5, 71, 17, -4], [70, 64, 17, 3], [10, 45, 17, -5], [92, 38, 17, 4],
  [48, 30.5, 16, 2], [9, 79, 16, 5], [90, 73, 16, -4], [31, 41, 15, 4], [66, 33, 15, -5], [12, 14, 16, 3],
  [91, 12, 16, -3], [52, 17, 15, -2], [40, 61, 14, 6], [72, 78, 14, -6], [30, 90, 14, 4], [83, 91, 14, 3],
  [53, 65, 14, -3], [8, 62, 13, 4], [71, 49, 13, 5], [28, 11, 13, -4],
]

// One dropped request shouldn't cost someone the whole story.
const load = (src, tries = 3) =>
  new Promise((done) => {
    const img = new Image()
    img.onload = () => img.decode().catch(() => {}).then(() => done(img))
    img.onerror = () => (tries > 1 ? setTimeout(() => load(src, tries - 1).then(done), 250) : done(null))
    img.src = src
  })


const flag = (tint) =>
  `<svg viewBox="0 0 60 104" aria-hidden="true"><ellipse cx="12" cy="100" rx="11" ry="3" fill="#0006"/><path d="M12 100V7" stroke="#3b2110" stroke-width="6.5" stroke-linecap="round"/><path d="M11.2 99V8" stroke="#d09a55" stroke-width="2.6"/><g class="cloth"><path d="M14 11c12-6 22 5 42-1l-8 15 8 15c-20 6-30-5-42 1z" fill="${tint}" stroke="#14202a" stroke-width="1.6"/><path d="M14 15c12-6 22 5 38-.5" stroke="#fff8" fill="none" stroke-width="1.6"/><path d="M31 18l2.6 6 6 2.4-6 2.6-2.6 6-2.6-6-6-2.6 6-2.4z" fill="#ffe5a9"/></g><circle cx="12" cy="6" r="4.6" fill="#ffd76e" stroke="#6d4a16" stroke-width="1.4"/></svg>`

const compass = `<span class="needleBox"><svg viewBox="0 0 80 80" aria-hidden="true"><defs><g id="pro-tip"><path d="M40 0 47.2 33 40 40 32.8 33Z" fill="#ffe9ac"/><path d="M40 0V40L47.2 33Z" fill="#b47a30"/></g><g id="pro-cross"><use href="#pro-tip"/><use href="#pro-tip" transform="rotate(90 40 40)"/><use href="#pro-tip" transform="rotate(180 40 40)"/><use href="#pro-tip" transform="rotate(270 40 40)"/></g></defs><circle cx="40" cy="40" r="28" stroke="#dfb460" stroke-width="2" fill="#0c1a2688"/><circle cx="40" cy="40" r="24.5" stroke="#f7dc9d" fill="none"/><circle cx="40" cy="40" r="21" stroke="#dfb460" stroke-width="3" stroke-dasharray="1 4.5" fill="none"/><g class="needle"><use href="#pro-cross" transform="translate(40 40) rotate(45) scale(.73) translate(-40 -40)"/><use href="#pro-cross"/><path d="M40 -3 44 12 40 9.5 36 12Z" fill="#e8553a"/></g><circle cx="40" cy="40" r="6.4" fill="#10212d" stroke="#eabd6e" stroke-width="2"/><circle cx="40" cy="40" r="3" fill="#ffe7aa"/></svg></span>`

// `cities` is one entry per site in the first region, with an id and a name when
// a project lives there. `ideas` names every other project. `deeds` counts what
// has been finished in a city, because that is what will be standing at the end.
export function createPrologue({ cities, ideas = [], deeds = () => 0, sound, music = true, tracks = {}, marks, stage, onSound = () => {}, onChoose = () => {} }) {
  const still = reducedMotion()
  const node = document.createElement('dialog')
  node.className = 'prologue' + (still ? ' still' : '')
  node.setAttribute('aria-label', 'The opening of Meridian')
  node.tabIndex = -1
  node.innerHTML = `
    <canvas class="table" aria-hidden="true"></canvas>
    <img class="plainMap" src="art/kingdom-wild.webp" alt="" hidden>
    <canvas class="air" aria-hidden="true"></canvas>
    <div class="brochure" aria-hidden="true"><span class="view"><img src="art/golden-age.webp" alt="" draggable="false"></span><span class="sunbeams"></span>
      <div class="mark"><b>Meridian</b><i>${esc(words.motto)}</i></div></div>
    <i class="bar top"></i><i class="bar low"></i>
    <div class="plots" hidden></div>
    <div class="teller">${['left', 'right'].map((side) => `<div class="who ${side}"><img alt="" draggable="false"><canvas aria-hidden="true"></canvas></div>`).join('')}<p class="line" aria-live="polite"></p></div>
    <div class="lampHint" hidden><span>${esc(words.sweep)}</span>${button('lift', esc(words.lift), 'small')}</div>
    <div class="cover">${compass}<h1>Meridian</h1><p>${esc(words.motto)}</p>
      <div class="starts">${button('begin', esc(words.begin), 'gold')}${button('quiet', esc(words.quiet), 'text')}</div>
      <small>About two minutes · Click to move along · Esc to skip</small></div>
    ${button('skip', 'Skip', 'skipIt')}
    ${button('onward', 'Continue', 'gold onward')}`
  document.body.append(node)
  const $ = (s) => node.querySelector(s)
  const air = $('.air').getContext('2d')
  const caption = $('.line')
  const troupe = createTroupe({ wings: { left: $('.who.left'), right: $('.who.right') }, sound, load, still })

  const known = cities.filter((c) => c?.id)
  const count = known.length + ideas.length
  const grown = () => known.reduce((n, c) => n + deeds(c.id), 0)
  const time = keepTime(marks)

  let table = null
  let images = {}
  let finish
  let scene = null
  let clock = 0
  let now = 0
  let last = 0
  let frame = 0
  let spoken = null
  let over = false
  let struck = -1
  let picked = null
  let company = {}
  let hurry = null
  let width = 1
  let height = 1
  const pointer = { x: 0.5, y: 0.4, seen: false, at: -99 }
  const motes = []
  const lamp = { x: 0.5, y: 0.5, trail: null, from: [0.5, 0.5, 0.4, 1] }
  const met = new Set()
  const swept = { cells: new Uint8Array(30 * 18), share: 0, rung: 0, wave: 0, done: false }
  const reels = { overture: null, anthem: null }

  const view = { x: 0.5, y: 0.62, span: 0.9, pitch: 0.95, yaw: -0.06, aspect: ASPECT }
  const look = { time: 0, drawn: 0, frame: 0, mist: 0, day: 0, settle: 0, blank: 0, bloom: [0.5, 0.5, -1, 0.45], lamp: [0.5, 0.5, 0.3, 1] }
  const spot = (u, v, z) => lens(view, width, height).project(u, v, z)

  // --- names, a compass rose and a warning -------------------------------

  const entries = known.length || ideas.length
    ? [
        ...cities.map((c, n) => c?.id && { name: c.name, x: maps[0].sites[n][0], y: maps[0].sites[n][1] - 6.5, size: 37, tilt: 0, city: true }).filter(Boolean),
        ...ideas.slice(0, margins.length).map((name, n) => ({ name, x: margins[n][0], y: margins[n][1], size: margins[n][2] + 8, tilt: margins[n][3] })),
      ]
    : words.guesses.map((name, n) => ({ name, x: maps[0].sites[n][0], y: maps[0].sites[n][1] - 6.5, size: 34, tilt: (n % 2 ? 1 : -1) * 2 }))
  // The first few arrive one at a time. The rest all at once, as ideas do.
  const arrive = (n) => 0.9 + 4.7 * (1 - (1 - n / Math.max(1, entries.length)) ** 1.7)
  // How long each takes to letter, and how many he can keep up with.
  const lettering = (n) => Math.min(0.5, Math.max(0.2, (arrive(n + 1) - arrive(n)) * 0.6))
  const kept = entries.findIndex((_, n) => arrive(n + 1) - arrive(n) < 0.3)
  const byHand = kept < 0 ? entries.length : Math.max(1, kept)
  // Maud puts a lamp by every one of them.
  const lights = entries.map((e) => ({ x: e.x / 100, y: (e.y + (e.city || !known.length && !ideas.length ? 6.5 : 4.6)) / 100, big: e.size > 30 ? 1 : 0.7, met: 0 }))
  const kindled = (n) => 11.1 + n * Math.min(0.34, 2 / lights.length)

  function ink(text, x, y, size, { tilt = 0, shown = 1, italic = false, spacing = 0.04, wide = 230, tint = '#6d1d12' } = {}) {
    const c = table.letters
    c.save()
    c.translate((x / 100) * WIDE, (y / 100) * HIGH)
    c.rotate((tilt * Math.PI) / 180)
    c.font = `${italic ? 'italic ' : ''}700 ${size}px Cinzel, Georgia, serif`
    c.letterSpacing = size * spacing + 'px'
    const full = c.measureText(text).width
    const k = Math.min(1, wide / full)
    c.scale(k, k)
    c.beginPath()
    c.rect(-full / 2 - 12, -size * 1.2, (full + 24) * shown, size * 2.2)
    c.clip()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    // Rub the drawing out a little, then letter over it in red.
    c.strokeStyle = c.shadowColor = '#e9d6ab'
    c.shadowBlur = 16 * table.crisp // It ignores the scale of the sheet.
    c.lineWidth = size * 0.42
    c.strokeText(text, 0, 0)
    c.strokeText(text, 0, 0)
    c.shadowBlur = 0
    c.fillStyle = tint
    c.fillText(text, 0, 0)
    c.restore()
  }

  function rose(c, x, y, r, shown) {
    c.save()
    c.translate((x / 100) * WIDE, (y / 100) * HIGH)
    c.scale(shown, shown)
    c.rotate((1 - shown) * 2)
    c.strokeStyle = c.fillStyle = '#3a2011'
    c.lineWidth = 1.6
    for (const k of [0.62, 0.7]) {
      c.beginPath()
      c.arc(0, 0, r * k, 0, TAU)
      c.stroke()
    }
    for (let k = 0; k < 8; k++) {
      const long = k % 2 ? r * 0.6 : r
      c.beginPath()
      c.moveTo(0, -long)
      c.lineTo(r * 0.11, -r * 0.15)
      c.lineTo(0, 0)
      c.closePath()
      c.fill()
      c.beginPath()
      c.moveTo(0, -long)
      c.lineTo(-r * 0.11, -r * 0.15)
      c.lineTo(0, 0)
      c.closePath()
      c.stroke()
      c.rotate(TAU / 8)
    }
    c.restore()
  }

  // Every chart needs something large in the water.
  function serpent(c, x, y, shown) {
    c.save()
    c.translate((x / 100) * WIDE, (y / 100) * HIGH)
    c.beginPath()
    c.rect(-104, -60, 204 * shown, 90)
    c.clip()
    c.lineCap = c.lineJoin = 'round'
    const body = (width, colour) => {
      c.lineWidth = width
      c.strokeStyle = colour
      for (const [at, high] of [[-58, 15], [-22, 23], [18, 28]]) {
        c.beginPath()
        c.moveTo(at - 14, 10)
        c.bezierCurveTo(at - 12, -high, at + 12, -high, at + 14, 10)
        c.stroke()
      }
      c.beginPath()
      c.moveTo(47, 10)
      c.bezierCurveTo(44, -16, 50, -40, 66, -40)
      c.quadraticCurveTo(78, -39, 84, -31)
      c.stroke()
      c.beginPath()
      c.moveTo(-82, 9)
      c.quadraticCurveTo(-84, -8, -94, -10)
      c.stroke()
    }
    body(12, '#3a2011')
    body(8.5, '#e2cd9d')
    c.fillStyle = c.strokeStyle = '#3a2011'
    c.beginPath()
    c.arc(71, -41, 1.9, 0, TAU)
    c.fill()
    c.lineWidth = 1.5
    for (const [a, b] of [[62, -47], [57, -41], [53, -33]]) {
      c.beginPath()
      c.moveTo(a, b)
      c.lineTo(a - 7, b - 6)
      c.lineTo(a - 5, b + 4)
      c.stroke()
    }
    // Reading glasses, for the small print.
    c.beginPath()
    c.arc(72, -41, 4.6, 0, TAU)
    c.moveTo(81, -39)
    c.arc(80.5, -36, 3.6, 0, TAU)
    c.stroke()
    for (let k = 0; k < 7; k++) {
      c.beginPath()
      c.arc(-84 + k * 23, 13, 7, Math.PI * 1.15, Math.PI * 1.85)
      c.stroke()
    }
    c.restore()
  }

  let written = -1
  function write(t) {
    const step = Math.round(clamp(t, 0, 7.5) * 30)
    if (step === written || !table) return
    written = step
    const c = table.letters
    c.clearRect(0, 0, WIDE, HIGH)
    if (t > 0) {
      rose(c, 43, 80.5, 50, spring(t / 0.9))
      serpent(c, 57.5, 93, during(t, 3.4, 4.8))
      const warn = during(t, 4.5, 5.6)
      if (warn) ink(words.warning, 57.5, 97, 17, { shown: warn, spacing: 0.16, tint: '#3a2011' })
      entries.forEach((e, n) => {
        const shown = clamp((t - arrive(n)) / lettering(n))
        if (shown) ink(e.name, e.x, e.y, e.size, { tilt: e.tilt, shown, italic: !e.city, wide: e.city ? 270 : 215, tint: e.city ? '#7d1a10' : '#4a2210' })
      })
    }
    table.touch('letters')
  }

  // --- the lamp ----------------------------------------------------------

  function wipe(u, v) {
    if (swept.done) return
    const from = lamp.trail || [u, v]
    const steps = Math.max(1, Math.ceil(Math.hypot(u - from[0], (v - from[1]) * ASPECT) / 0.018))
    const reach = 0.105 * Math.max(1, Math.min(1.7, view.span))
    const c = table?.wash
    const [w, h] = c ? [c.canvas.width, c.canvas.height] : [0, 0]
    if (c) c.globalCompositeOperation = 'lighter'
    let fresh = 0
    for (let k = 1; k <= steps; k++) {
      const [a, b] = [mix(from[0], u, k / steps), mix(from[1], v, k / steps)]
      if (c) {
        const g = c.createRadialGradient(a * w, b * h, 0, a * w, b * h, reach * w)
        g.addColorStop(0, '#6a6a6a')
        g.addColorStop(0.55, '#3a3a3a')
        g.addColorStop(1, '#000')
        c.fillStyle = g
        c.fillRect((a - reach) * w, b * h - reach * w, reach * 2 * w, reach * 2 * w)
      }
      swept.cells.forEach((seen, n) => {
        if (seen) return
        const [x, y] = [((n % 30) + 0.5) / 30, (Math.floor(n / 30) + 0.5) / 18]
        if (Math.hypot(x - a, (y - b) * ASPECT) < reach * 0.74) {
          swept.cells[n] = 1
          fresh++
        }
      })
    }
    lamp.trail = [u, v]
    table?.touch('wash')
    if (!fresh) return
    swept.share = swept.cells.reduce((n, x) => n + x, 0) / swept.cells.length
    reels.overture?.tone(520 + 9000 * swept.share ** 1.6, 0.4)
    for (let k = 0; k < Math.min(3, fresh); k++) spark(u, v, k + now * 60)
    if (now - swept.rung > 0.13) {
      swept.rung = now
      sound.play('sweep', { step: Math.round(clamp(u) * 9 + swept.share * 5), pan: clamp(u) * 1.4 - 0.7 })
    }
    if (swept.share > 0.52) lift()
  }
  function lift() {
    if (swept.done) return
    swept.done = true
    enter('rise')
  }

  // --- sparks, dust and smoke -------------------------------------------

  function mote(kind, u, v, extra = {}) {
    if (still) return
    if (motes.length > 420) motes.splice(0, 60)
    motes.push({ kind, u, v, z: 0, vu: 0, vv: 0, vz: 0, age: 0, life: 1, size: 0.01, turn: 0, spin: 0, ...extra })
  }
  const spark = (u, v, seed) =>
    mote('spark', u + (chance(seed) - 0.5) * 0.09, v + (chance(seed + 3) - 0.5) * 0.12, { vz: 0.03 + chance(seed + 1) * 0.05, life: 0.7 + chance(seed + 2) * 0.6, size: 0.004 + chance(seed + 5) * 0.006 })
  function dust(u, v, reach, many = 9) {
    for (let k = 0; k < many; k++) {
      const side = (k / (many - 1) - 0.5) * 2
      mote('dust', u + side * reach * 0.5, v, { vu: side * 0.035, vz: 0.012 + chance(k + u * 90) * 0.02, life: 0.65 + chance(k * 3 + u) * 0.5, size: 0.011 + chance(k * 7) * 0.012 })
    }
  }
  function confetti(u, v, many = 46) {
    for (let k = 0; k < many; k++) {
      const a = chance(k * 3.1) * TAU
      mote('leaf', u, v, { z: 0.03, vu: Math.cos(a) * (0.05 + chance(k) * 0.13), vv: Math.sin(a) * 0.09, vz: 0.12 + chance(k + 9) * 0.16, life: 2 + chance(k + 4) * 1.5, size: 0.0045 + chance(k + 2) * 0.004, spin: (chance(k + 5) - 0.5) * 12, tone: k % 5 })
    }
  }
  const tones = ['#ffd76e', '#fff4cf', '#e8553a', '#2aa39a', '#f1a8c0']
  const soft = document.createElement('canvas')
  soft.width = soft.height = 64
  {
    const c = soft.getContext('2d')
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    for (const [at, a] of [[0, 1], [0.35, 0.62], [0.7, 0.18], [1, 0]]) g.addColorStop(at, `rgba(255,246,222,${a})`)
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  }
  const warm = document.createElement('canvas')
  warm.width = warm.height = 64
  {
    const c = warm.getContext('2d')
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    for (const [at, tint] of [[0, '255,226,150,1'], [0.3, '255,186,84,.55'], [0.65, '240,132,40,.16'], [1, '200,90,20,0']]) g.addColorStop(at, `rgba(${tint})`)
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  }
  function fly(dt) {
    for (let n = motes.length - 1; n >= 0; n--) {
      const m = motes[n]
      m.age += dt
      if (m.age > m.life) {
        motes.splice(n, 1)
        continue
      }
      m.u += m.vu * dt
      m.v += (m.vv * dt) / ASPECT
      m.z = Math.max(0, m.z + m.vz * dt)
      m.turn += m.spin * dt
      if (m.kind === 'leaf') {
        m.vz -= 0.2 * dt
        m.vz = Math.max(m.vz, -0.045)
        m.vu *= 0.985
      } else m.vu *= 0.96
      const t = m.age / m.life
      const { x, y, k } = spot(m.u, m.v, m.z)
      if (m.kind === 'dust') {
        const r = m.size * k * (0.6 + t * 1.5)
        air.globalAlpha = 0.6 * (1 - t) ** 1.3
        air.drawImage(soft, x - r, y - r, r * 2, r * 2)
      } else if (m.kind === 'spark') {
        const r = m.size * k * Math.sin(Math.PI * t)
        air.globalAlpha = 1
        air.globalCompositeOperation = 'lighter'
        air.drawImage(soft, x - r * 1.5, y - r * 1.5, r * 3, r * 3)
        air.globalCompositeOperation = 'source-over'
        star(x, y, r * 1.5, '#fff3c4')
      } else {
        const r = m.size * k
        air.save()
        air.globalAlpha = clamp((1 - t) * 3)
        air.translate(x, y)
        air.rotate(m.turn)
        air.scale(1, Math.cos(m.turn * 1.7))
        air.fillStyle = tones[m.tone]
        air.fillRect(-r, -r * 0.6, r * 2, r * 1.2)
        air.restore()
      }
    }
    air.globalAlpha = 1
  }
  function star(x, y, r, colour) {
    air.fillStyle = colour
    air.beginPath()
    for (let k = 0; k < 8; k++) {
      const a = (k * TAU) / 8
      const d = k % 2 ? r * 0.16 : r
      air.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d)
    }
    air.fill()
  }

  // --- things that cross the scene --------------------------------------

  function pen(x, y, high, bob, gone = 0) {
    if (!images.quill || gone >= 1) return
    const { x: px, y: py, k } = spot(x / 100, y / 100, high * 0.05)
    const tall = clamp(k * 0.24, 130, 460)
    const wide = tall / 2
    const under = spot(x / 100, y / 100)
    // Cast the shadow away from the lamp instead of running a per-frame canvas blur filter.
    const skew = look.lamp[3] > 0.05 ? clamp((x / 100 - look.lamp[0]) * 3.4, -1.25, 1.25) : -0.9
    if (images.quillShadow) {
      air.save()
      air.globalAlpha = (1 - gone ** 2) * (1 - 0.5 * clamp(high)) * 0.34
      air.translate(under.x, under.y)
      air.transform(1, 0, skew, 0.42, 0, 0)
      air.drawImage(images.quillShadow, -wide * 0.045 - 6, -tall * 0.995 - 6, wide + 12, tall + 12)
      air.restore()
    }
    air.save()
    air.globalAlpha = 1 - gone ** 2
    air.translate(px, py)
    air.rotate(0.1 + bob)
    air.drawImage(images.quill, -wide * 0.045, -tall * 0.995, wide, tall)
    air.restore()
  }
  function sprite(img, [sx, sy, sw, sh], x, y, wide, { tilt = 0, alpha = 1, flip = false } = {}) {
    if (!img || alpha <= 0) return
    const high = (wide * sh) / sw
    air.save()
    air.globalAlpha = alpha
    air.translate(x, y)
    air.rotate(tilt)
    if (flip) air.scale(-1, 1)
    air.drawImage(img, sx, sy, sw, sh, -wide / 2, -high, wide, high)
    air.restore()
  }
  function sail(t) {
    if (t < 21.5 || t > 36) return
    const s = (t - 21.5) / 13.5
    const [u, v] = [mix(0.24, 0.5, s), 0.93 - Math.sin(s * 2.2) * 0.035]
    const { x, y, k } = spot(u, v)
    const alpha = clamp((t - 21.5) * 1.4)
    air.save()
    air.globalAlpha = 0.5 * alpha
    air.strokeStyle = '#eafcff'
    air.lineWidth = 1.5
    for (let n = 1; n < 5; n++) {
      air.beginPath()
      air.ellipse(x - n * k * 0.011, y - k * 0.004, k * (0.016 + n * 0.006), k * (0.003 + n * 0.0012), 0, 0, TAU)
      air.globalAlpha = (0.4 * alpha) / n
      air.stroke()
    }
    air.restore()
    sprite(images.ship, [0, 0, 400, 400], x, y + k * 0.006 + Math.sin(t * 2.1) * 2, k * 0.115, { tilt: Math.sin(t * 1.5) * 0.045, alpha })
  }
  function skyships(t) {
    if (t < 23 || t > 36) return
    // The balloon passes close enough to wave at.
    const near = (t - 27.5) / 7
    if (near > 0 && near < 1)
      sprite(images.guild, [512, 0, 512, 512], width * mix(0.93, 0.8, near), mix(height * 1.42, -height * 0.05, near), Math.min(width, height) * 0.42, { tilt: Math.sin(t * 1.2) * 0.05 })
    const far = (t - 23) / 13
    const { x, y, k } = spot(mix(-0.1, 0.78, far), 0.3 - Math.sin(far * 3) * 0.05, 0.16)
    sprite(images.guild, [0, 0, 512, 512], x, y, k * 0.11, { tilt: Math.sin(t) * 0.035, flip: true })
    const kite = (t - 25) / 10
    if (kite > 0) {
      const p = spot(mix(1.1, 0.12, kite), 0.52 - Math.sin(kite * 5) * 0.1, 0.13)
      sprite(images.guild, [1024, 0, 512, 512], p.x, p.y, p.k * 0.1, { tilt: Math.sin(t * 2.4) * 0.14 })
    }
  }

  // --- what stands on the page ------------------------------------------

  function cards(state, t) {
    if (!images.sheets) return []
    const out = []
    const add = (item, grow, alpha, wide) => {
      const [, , x, y, w, h, u, v] = item.piece
      out.push({ art: images.sheets[item.city], size: sheets[item.city].sheet, from: [u, v, w, h], on: [x, y, w, h], hinge: item.hinge, grow, wide, alpha })
    }
    if (state === 'rise') {
      for (const item of skyline) {
        const age = (t - item.born) / 0.5
        if (age <= 0 || t > item.gone + 0.4) continue
        const grow = still ? 1 : spring(age)
        add(item, grow, clamp(age * 4) * (1 - clamp((t - item.gone) / 0.4)), still ? 1 : 0.72 + 0.28 * spring(age * 1.2))
      }
      for (const m of monuments) wonder(m, still ? 1 : spring((t - m.born) / 0.6), clamp((t - m.born) * 6))
    } else {
      // The brochure folds away. Whatever has been earned stays up.
      let turn = 0
      for (const item of skyline) {
        const id = cities[item.city]?.id
        const kept = id && deeds(id) >= 24 && standing(sheets[item.city].pieces, deeds(id)).includes(item.piece)
        if (item.gone < Infinity || kept) continue
        const fold = 1 - clamp((t - 2.9 - 0.035 * turn++) / 0.28) ** 2
        add(item, fold, clamp(fold * 5), 1)
      }
      for (const m of monuments) wonder(m, 1 - clamp((t - 2.75) / 0.3) ** 2, 1)
      cities.forEach((c, city) => {
        const n = c?.id ? deeds(c.id) : 0
        const hinge = skyline.find((s) => s.city === city).hinge
        for (const piece of standing(sheets[city].pieces, n)) {
          const age = n >= 24 ? 1 : (t - 4.2 - 0.07 * turn++ * 0.3) / 0.5
          if (age > 0) add({ city, piece, hinge }, still ? 1 : spring(age), clamp(age * 4), 1)
        }
      })
    }
    function wonder({ cell, at }, grow, alpha) {
      const w = 132
      const [x, y] = [(at[0] / 100) * WIDE - w / 2, (at[1] / 100) * HIGH + 14 - w]
      if (images.wonders && grow > 0) out.push({ art: images.wonders, from: [cell * 724, 0, 724, 724], on: [x, y, w, w], hinge: y + w, grow, wide: 0.7 + 0.3 * grow, alpha })
    }
    return out.sort((a, b) => a.hinge - b.hinge)
  }

  // --- the scenes --------------------------------------------------------

  // Tall screens see less of the sheet from side to side, so step back a little.
  // When there is a choice to make, though, everything has to be in sight.
  const roomy = (span, all) => span * clamp(width / height / 1.72, all ? 0.86 : 0.62, 1.12)

  const hand = penmanship(chart.nib, 5.9, 14.2, 17.3)
  const scenes = {
    title: {
      view: (t) => [0.5 + Math.sin(t * 0.13) * 0.012, 0.66, 0.92, 0.93, -0.05 + Math.sin(t * 0.17) * 0.02],
      look: (t) => ({ day: 0.02, blank: 0, drawn: 0, frame: 0, mist: 0, lamp: [0.5 + (pointer.x - 0.5) * 0.24, 0.52 + (pointer.y - 0.5) * 0.2, 0.4, 1.02 * clamp(t / 1.6)] }),
    },
    chart: {
      lasts: 18.8,
      lines: words.chart,
      // The fox is already at it before anybody mentions him.
      also: [[7.2, 9.5, 'scribe']],
      view(t) {
        const [x, y] = hand.near(t, 1)
        const back = during(t, 7, 18)
        const there = during(t, 3.9, 7)
        return [mix(0.5, mix(x / 100, 0.5, 0.25 + 0.75 * back), there), mix(0.64, mix(y / 100, 0.57, 0.2 + 0.8 * back), there), follow(t, [[0, 0.9], [3.9, 0.8], [7, 0.42], [12, 0.68], [18.5, 1.16]]), follow(t, [[0, 0.93], [4, 0.88], [7, 0.78], [18.5, 0.42]]), follow(t, [[0, -0.05], [10, 0.08], [18.5, 0]])]
      },
      look(t) {
        const [x, y] = hand.near(t, 0.3)
        // It goes out on "darkness" and comes back in with Maud.
        const out = during(t, 1.1, 3.5)
        const back = during(t, 3.9, 6.1)
        const [fx, fy, reach, bright] = lamp.from
        const at = t < 3.8 ? [fx, fy] : [mix(0.92, x / 100, back), mix(0.86, y / 100 - 0.05, back)]
        return {
          day: follow(t, [[0, 0.04], [6, 0.06], [18, 0.72]]),
          drawn: hand.at(t)[3] / 1.03,
          frame: during(t, 13, 17.6),
          mist: 0,
          blank: 0,
          lamp: [...at, mix(mix(reach, 0.12, out), 0.3, back), t < 3.8 ? bright * (1 - 0.96 * out) : 0.92 * during(t, 3.8, 5)],
        }
      },
      paint(t) {
        const dark = during(t, 1.1, 3.4) * (1 - during(t, 3.9, 5.2))
        air.fillStyle = `rgba(5,3,2,${0.84 * dark})`
        air.fillRect(0, 0, width, height)
        shade(1 - 0.76 * dark, 1 - 0.16 * dark)
        if (still) return
        if (t > 3.8 && !this.lit) sound.play('lamp', { pan: 0.5, big: true })
        this.lit = t > 3.8
        const [x, y, high] = hand.at(t)
        const busy = t > 5.9 && t < 17.3
        const gone = t < 9 ? 1 - during(t, 5.3, 5.9) : during(t, 17.4, 18.2)
        pen(x, y - gone * 9, Math.max(high, gone), busy ? Math.sin(t * 21) * 0.035 + Math.sin(t * 7.3) * 0.05 : 0, gone)
        if (busy && !high && now - (this.scratched || 0) > 0.17 + chance(Math.floor(t * 5)) * 0.2) {
          this.scratched = now
          sound.play('quill', { pan: (x / 100) * 1.2 - 0.6, step: Math.floor(t * 7) })
        }
      },
      next: 'ideas',
    },
    ideas: {
      lasts: 17,
      lines: words.ideas(count),
      also: [[0.05, 6, 'scribe']],
      view: (t) => [0.5, 0.57, follow(t, [[0, 1.16], [16, 1.08]]), follow(t, [[0, 0.42], [16, 0.32]]), follow(t, [[0, 0], [16, -0.035]])],
      // It is getting late by the time she has lit them all.
      look: (t) => ({ day: follow(t, [[7, 0.76], [13, 0.4]]), drawn: 1, frame: 1, mist: 0, lamp: [0.5, 0.45, 0.5, 0.5] }),
      paint(t) {
        write(t)
        glow((n) => clamp((t - kindled(n)) / 0.5))
        if (still) return
        const lit = lights.findLastIndex((_, n) => t >= kindled(n))
        if (lit >= 0 && lit !== this.lit) {
          this.lit = lit
          sound.play('lamp', { step: lit, pan: lights[lit].x * 1.2 - 0.6 })
        }
        const n = entries.findLastIndex((e, k) => t >= arrive(k))
        if (n >= 0 && n !== this.wrote) {
          this.wrote = n
          sound.play('idea', { step: n, pan: (entries[n].x / 100) * 1.2 - 0.6 })
        }
        // From one name to the next, until they come too fast for anybody.
        const on = clamp(n, 0, byHand - 1)
        const word = (k, s) => [entries[k].x + (s - 0.5) * Math.min(13, entries[k].name.length * entries[k].size * 0.05), entries[k].y + 0.8]
        const done = arrive(on) + lettering(on)
        const over = on < byHand - 1 ? clamp((t - done) / (arrive(on + 1) - done)) : 0
        const from = word(on, clamp((t - arrive(on)) / lettering(on)))
        const [x, y] = over ? word(on + 1, 0).map((v, k) => mix(from[k], v, ease(over))) : from
        const gone = t < arrive(0) ? 1 - during(t, 0.4, arrive(0)) : on === byHand - 1 ? during(t, done + 0.1, done + 0.9) : 0
        pen(x, y + (t < done ? Math.sin(t * 38) * 0.35 : 0) - gone * 8, Math.max(Math.sin(Math.PI * over) * 0.5, gone), Math.sin(t * 19) * 0.05, gone)
      },
      next: 'mist',
    },
    mist: {
      lasts: 12.6,
      lines: words.mist,
      view: (t) => [0.5, follow(t, [[0, 0.57], [11, 0.52]]), follow(t, [[0, 1.08], [11, 1.02]]), follow(t, [[0, 0.32], [11, 0.22]]), follow(t, [[0, -0.035], [11, 0]])],
      look: (t) => ({ day: follow(t, [[0.5, 0.4], [5.5, 0.14]]), drawn: 1, frame: 1, mist: during(t, 0.8, 6.2), lamp: [mix(0.5, 0.78, during(t, 1, 6)), mix(0.45, 0.72, during(t, 1, 6)), 0.24, follow(t, [[1, 0.5], [5.5, 0.12], [9.6, 0.12], [11.4, 0.9]])] }),
      paint(t) {
        write(9)
        const dim = clamp(0.54 + look.day * 0.75 + look.lamp[3] * 0.22, 0.54, 1)
        shade(dim, Math.min(1, dim + 0.14))
        glow(() => 1)
      },
      next: 'sweep',
    },
    sweep: {
      view: () => [0.5, 0.505, 1.02, 0.22, 0],
      look: () => ({ day: 0.16 + 0.42 * swept.share, drawn: 1, frame: 1, mist: 1, lamp: [lamp.x, lamp.y, 0.2, 1.25] }),
      paint(t, dt) {
        write(9)
        const seen = pointer.seen && now - pointer.at < 3.5
        let to
        if (seen) to = lens(view, width, height).unproject(pointer.x * width, pointer.y * height)
        else {
          const s = Math.max(0, t - 2.5) * 0.62
          to = still || t < 2.5 ? [0.5, 0.42] : [0.5 + Math.sin(s * 1.27) * 0.42, 0.5 + Math.sin(s * 2.03 + 0.4) * 0.38]
        }
        // Out of her hands gently, then as quick as yours.
        const k = still ? 1 : 1 - Math.exp(-dt * mix(0, seen ? 15 : 3, during(t, 0, 1.3)))
        lamp.x = mix(lamp.x, to[0], k)
        lamp.y = mix(lamp.y, to[1], k)
        if (t > 1) {
          lamp.x = clamp(lamp.x, -0.04, 1.04)
          lamp.y = clamp(lamp.y, -0.06, 1.06)
        }
        if (t > 0.5 && (seen || !still)) wipe(lamp.x, lamp.y)
        // Every lamp she lit flares up as you find it.
        lights.forEach((light, n) => {
          if (light.met || Math.hypot(light.x - lamp.x, (light.y - lamp.y) * ASPECT) > 0.1 || t < 0.5) return
          light.met = now
          sound.play('lamp', { step: n, pan: light.x * 1.2 - 0.6 })
        })
        glow(() => 1)
        if (t > 0.08 || still) carry(1, still ? 1 : mix(2.3, 1, during(t, 0, 1.1)))
      },
    },
    rise: {
      lasts: score.end,
      lines: words.rise,
      // Tolliver tries to keep the map up to date. Later he slips away with an idea.
      also: [[11, 19.4, 'scribe'], [23.6, 27.6, 'tolliver']],
      heard: true,
      view: (t) => follow(t, [
        [0, [0.5, 0.505, 1.02, 0.22, 0]],
        [2, [0.5, 0.5, 1.03, 0.3, 0]],
        [6.6, [0.515, 0.45, 0.44, 0.74, -0.1]],
        [12.5, [0.515, 0.41, 0.48, 0.72, 0.06]],
        [18.8, [0.515, 0.37, 0.56, 0.68, 0.14]],
        [19.5, [0.515, 0.33, 0.54, 0.66, 0.14]],
        [22.3, [0.51, 0.36, 0.72, 0.6, 0.08]],
        [25, [0.5, 0.46, 0.95, 0.52, 0]],
        [29, [0.53, 0.5, 1.0, 0.5, -0.07]],
        [33, [0.5, 0.48, 0.96, 0.46, -0.02]],
        [35.2, [0.5, 0.47, 0.93, 0.44, 0]],
      ]),
      look: (t) => ({ day: follow(t, [[0, 0.4], [1.6, 1]]), drawn: 1, frame: 1, mist: 1 - during(t, 0.7, 1.8), settle: during(t, 1.2, 4.2), lamp: [lamp.x, lamp.y, 0.2 + t * 0.2, 1.25 * (1 - during(t, 0.4, 1.8))] }),
      paint(t) {
        write(9)
        swept.wave = still ? 3 : clamp(t / 1.7) ** 1.4 * 1.5
        glow(() => 1 - during(t, 1.2, 3.4))
        if (t < 1.4) carry(1 - during(t, 0.3, 1.2))
        if (!still) {
          sail(t)
          skyships(t)
        }
        // Sounds and dust belong to the moment, so a skip leaves them out.
        const reached = beats.findLastIndex((b) => b.born <= t)
        if (reached > struck && !still)
          for (const beat of beats.slice(Math.max(struck + 1, reached - 1), reached + 1)) land(beat)
        struck = reached
      },
      next: 'yours',
    },
    yours: {
      lasts: 9,
      lines: words.yours(grown() > 0),
      view: (t) => follow(t, [[0, [0.5, 0.47, 0.98, 0.5, 0]], [2.6, [0.5, 0.47, 0.98, 0.5, 0]], [8.5, [0.5, 0.5, 1.03, 0.2, 0]]]),
      look: () => ({ day: 1, drawn: 1, frame: 1, mist: 0, settle: 1, lamp: [0.5, 0.5, 1, 0] }),
      paint(t) {
        swept.wave = 3
        if (still) return
        const n = Math.floor((t - 2.9) / 0.13)
        if (n >= 0 && n < 14 && n !== this.folded) {
          if (n % 2 === 0) sound.play('fold', { step: n, pan: chance(n) - 0.5 })
          const item = skyline[Math.min(skyline.length - 1, 14 + Math.floor(n * 3.7))]
          dust((item.piece[2] + item.piece[4] / 2) / WIDE, item.hinge / HIGH, 0.09, 6)
          this.folded = n
        }
      },
      next: 'choose',
    },
    choose: {
      // Lifted clear of the caption, so the southern city keeps its name.
      all: true,
      view: () => [0.5, width < height ? 0.54 : 0.6, 1.1, 0.2, 0],
      look: () => ({ day: 1, drawn: 1, frame: 1, mist: 0, settle: 1, lamp: [0.5, 0.5, 1, 0] }),
      paint: () => {
        swept.wave = 3
        place()
      },
    },
    home: {
      view: () => null,
      look: () => ({ day: 1, drawn: 1, frame: 1, mist: 0, settle: 1, lamp: [0.5, 0.5, 1, 0] }),
      paint: () => place(),
    },
  }

  // Who is on stage. Scenes that follow straight on share their entrances.
  const blocking = {}
  for (const act of [['chart', 'ideas', 'mist'], ['rise', 'yours']]) {
    let start = 0
    const cues = act.flatMap((name) => {
      const { lines, also = [], lasts } = scenes[name]
      const begins = start
      start += lasts
      return [...lines, ...also].sort((a, b) => a[0] - b[0]).map(([from, to, ...who]) => [from + begins, to + begins, ...who])
    })
    const spans = block(cues)
    act.reduce((begins, name) => {
      blocking[name] = (t) => ({ left: onstage(spans.left, t + begins), right: onstage(spans.right, t + begins) })
      return begins + scenes[name].lasts
    }, 0)
  }
  function places(t) {
    // A page shows the end of a line, when whoever is next may be on the way already.
    const page = still && scenes[scene].lines?.find(([from, to]) => t >= from && t < to)
    return blocking[scene]?.(page ? page[0] + 0.01 : t) || (scene === 'sweep' ? { right: 'calm' } : company)
  }
  // Whoever has no lamp is hard to see.
  const shaded = { left: 1, right: 1 }
  function shade(left, right = left) {
    for (const [side, lit] of [['left', left], ['right', right]]) {
      if (Math.abs(lit - shaded[side]) < 0.015 && lit !== 1) continue
      if (lit !== shaded[side]) $(`.who.${side}`).style.setProperty('--lit', lit.toFixed(2))
      shaded[side] = lit
    }
  }

  // The lamps she has lit, from 0 to 1 each.
  function glow(shown) {
    if (!images.lantern) return
    lights.forEach((light, n) => {
      const on = shown(n)
      if (on <= 0) return
      const { x, y, k } = spot(light.x, light.y)
      const high = clamp(k * 0.044, 30, 78) * light.big * spring(on)
      const flare = light.met ? 1 + 1.6 * Math.exp(-(now - light.met) * 2.2) : 0.85
      const reach = high * (1.9 + 0.5 * flare) * (still ? 1 : 1 + 0.05 * Math.sin(now * 7 + n * 2.4) + 0.03 * Math.sin(now * 17 + n))
      air.save()
      air.globalCompositeOperation = 'lighter'
      air.globalAlpha = clamp(on * 0.62 * flare)
      air.drawImage(warm, x - reach, y - high * 0.5 - reach, reach * 2, reach * 2)
      air.restore()
      sprite(images.lantern, [0, 0, 160, 240], x, y, high * 0.667, { alpha: clamp(on * 2) })
    })
  }

  function carry(shown, grow = 1) {
    if (!images.lantern) return
    const { x, y } = spot(lamp.x, lamp.y)
    const high = clamp(Math.min(width, height) * 0.13, 70, 120) * grow
    const wide = high * 0.667
    air.save()
    air.globalCompositeOperation = 'lighter'
    const glow = high * (2.9 + (still ? 0 : Math.sin(now * 8) * 0.12))
    air.globalAlpha = shown * 0.42
    air.drawImage(soft, x - glow, y - glow, glow * 2, glow * 2)
    air.restore()
    // Pivot from the top handle ring so the lantern hangs and swings like a pendulum.
    const tilt = still ? 0 : Math.sin(now * 2.6) * 0.09 + clamp((pointer.x - (lamp.px ?? pointer.x)) * 6, -0.4, 0.4)
    air.save()
    air.globalAlpha = shown
    air.translate(x, y - high * 0.45)
    air.rotate(tilt)
    air.drawImage(images.lantern, -wide / 2, 0, wide, high)
    air.restore()
    lamp.px = mix(lamp.px ?? pointer.x, pointer.x, 0.12)
  }

  function land(beat) {
    if (beat.cell != null) {
      const [x, y] = beat.at
      dust(x / 100, y / 100, 0.07, 9)
      confetti(x / 100, y / 100 - 0.05, 12)
      return sound.play('popup', { step: 9 + beat.cell, big: true, pan: x / 50 - 1 })
    }
    const [at, , x, y, w, h] = beat.piece
    const [u, v] = [(x + w / 2) / WIDE, (y + h * 0.94) / HIGH]
    dust(u, v, w / WIDE, at === 24 ? 18 : 8)
    if (at === 24) confetti(u, v - 0.08, beat.city ? 22 : 70)
    sound.play('popup', { step: at, big: at === 24, pan: u * 1.4 - 0.7 })
  }

  // --- telling -----------------------------------------------------------

  function tell(line) {
    // Compare the words. A list made afresh every frame would start the line again.
    if (line?.[3] === spoken?.[3]) return
    spoken = line
    const [, , who, text] = line || []
    const role = roles[who]
    const heard = troupe.cue(who, text, now)
    caption.className = 'line' + (role ? ' on ' + role.side : '')
    if (!role) return
    // Say what they do the first time you meet them.
    const { name, role: job } = cast[person(who)]
    const title = met.has(name) ? '' : `<small>${esc(job)}</small>`
    met.add(name)
    // Each word appears as it is said.
    const at = voice(text)?.words
    caption.innerHTML =
      `<b>${esc(name)}${title && ' ' + title}</b> <span>` +
      text
        .split(' ')
        .map((word, n) => `<i style="--at:${at ? Math.max(0, at[n] - 0.08).toFixed(2) : (0.1 + n * 0.062).toFixed(2)}s">${esc(word)}</i>`)
        .join(' ') +
      '</span>'
    if (!heard) sound.play('voice', { who: person(who) })
    if (who === 'burnt') sound.play('ember')
  }

  // The flags stay fixed to the ground while the camera moves.
  function place() {
    for (const plot of node.querySelectorAll('.plot')) {
      const { x, y } = spot(maps[0].sites[plot.dataset.slot][0] / 100, maps[0].sites[plot.dataset.slot][1] / 100)
      plot.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
    }
  }

  // --- moving through it -------------------------------------------------

  function enter(name, at = 0) {
    scene = name
    clock = at
    node.dataset.scene = name
    const brochure = $('.brochure')
    if (name !== 'rise' && name !== 'yours') brochure.className = 'brochure'
    $('.lampHint').hidden = name !== 'sweep'
    // A button that has just gone would take the keyboard with it.
    if (!node.contains(document.activeElement) || document.activeElement.closest('[hidden]')) node.focus({ preventScroll: true })
    if (name !== 'chart' && name !== 'mist') shade(1)
    if (name === 'chart') {
      lamp.from = [...look.lamp]
      reels.overture?.play({ loop: true, fade: 1.4 })
    }
    if (name === 'mist') reels.overture?.tone(520, 5)
    if (name === 'sweep') {
      lamp.trail = null
      pointer.at = -99
      // It starts where she is holding it out. See the painting in art/cast/offer.
      const hers = $('.who.right').getBoundingClientRect()
      if (!still) [lamp.x, lamp.y] = lens(view, width, height).unproject(hers.left + hers.width * 0.27, hers.top + hers.height * 0.66)
      if (still) $('.lampHint button').focus({ preventScroll: true })
    }
    if (name === 'rise') {
      swept.done = true
      struck = beats.findLastIndex((b) => b.born <= at)
      look.bloom[0] = lamp.x
      look.bloom[1] = lamp.y
      reels.overture?.stop(0.7)
      reels.anthem?.play({ at: time.heard(at), fade: at ? 0.25 : 0.01 })
      if (!at) sound.play('mistLift')
    }
    if (name === 'yours') reels.anthem?.stop(1.6)
    if (!scenes[name].lines) tell(null)
    company = {}
    if (name === 'choose') choose()
    // Without motion, open each scene with its first line already told.
    if (still && scenes[name].lasts && !at) clock = scenes[name].lines[0][1] - 0.05
  }

  // On to the next line, or the next scene when there isn't one.
  function onward() {
    const { lines = [], lasts, next } = scenes[scene]
    if (!lasts) return hurry?.()
    const n = lines.findIndex(([from]) => from > clock + 0.05)
    if (n < 0) return enter(next)
    const [from, to, who] = lines[n]
    // Someone reading each line at their own speed should see it finished.
    if (still) return seek(to - 0.05)
    // Give whoever is next a moment to get there.
    const ready = Object.values(places(clock)).includes(who)
    seek(ready ? from : Math.max(clock, lines[n - 1]?.[1] ?? 0, from - 0.3))
  }
  function seek(t) {
    clock = t
    troupe.hush(0.15)
    if (scenes[scene].heard) reels.anthem?.play({ at: time.heard(t), fade: 0.2 })
  }

  function choose() {
    const plots = $('.plots')
    plots.hidden = false
    plots.innerHTML =
      cities
        .map((c, n) =>
          button(
            'plant',
            `<span class="pole">${flag(c?.tint || '#8a7a5a')}</span><span class="nameplate">${esc(c?.name || words.open)}</span>`,
            'plot',
            n,
            c?.id ? 'Start with ' + c.name : 'Settle an empty spot',
            `data-slot="${n}" style="--n:${n}"`,
          ),
        )
        .join('') + `<div class="rather">${button('rather', esc(words.rather), 'text')}</div>`
    company = { right: 'tolliver' }
    tell([0, 0, 'tolliver', words.choose(grown() > 0)])
    place()
    plots.querySelector('.plot')?.focus({ preventScroll: true })
  }

  async function plant(n) {
    if (picked != null) return
    picked = n
    if (n >= 0) {
      const plot = node.querySelector(`.plot[data-slot="${n}"]`)
      plot.classList.add('planted')
      node.querySelector('.plots').classList.add('settled')
      sound.play('flag')
      sound.play('stone', { last: true })
      const [x, y] = maps[0].sites[n]
      dust(x / 100, y / 100, 0.05, 12)
      confetti(x / 100, y / 100 - 0.02, 30)
      const [first, then] = [words.chosen[n % words.chosen.length], words.builder(deeds(cities[n]?.id) > 0)]
      company = { right: 'tolliver' }
      tell([0, 0, 'tolliver', first])
      await pause(reading(first) - 400)
      if (over) return
      // Ashlar asked where. This is where.
      company = { left: 'mason', right: 'tolliver' }
      await pause(still ? 0 : 450)
      if (over) return
      tell([0, 0, 'mason', then])
      await pause(reading(then) + 150)
    }
    home()
  }
  // Long enough to read a line, or to hear it.
  const reading = (text) => Math.max(1500, (text.length / 15) * 1000, troupe.heard() ? voice(text).seconds * 1000 : 0)
  // A click cuts it short.
  const pause = (ms) => new Promise((done) => setTimeout((hurry = done), ms))

  // Line the sheet up with the real map underneath, then take it away.
  let glide = null
  function home() {
    if (over) return
    tell(null)
    if (picked >= 0) onChoose(picked)
    enter('home')
    glide = { from: { ...view }, at: now }
    node.classList.add('leaving')
    const wait = still ? 50 : 1500
    setTimeout(() => {
      if (over) return
      node.classList.add('gone')
      setTimeout(() => close(picked), still ? 60 : 850)
    }, wait)
  }
  function floor() {
    const box = stage.getBoundingClientRect()
    if (!box.width || !box.height) return { x: 0.5, y: 0.5, span: 1, pitch: 0, yaw: 0, aspect: ASPECT }
    const span = width / box.width
    return {
      x: 0.5 - ((box.left + box.width / 2 - width / 2) / width) * span,
      y: 0.5 - (box.top + box.height / 2 - height / 2) / box.height,
      span,
      pitch: 0,
      yaw: 0,
      aspect: box.height / box.width,
    }
  }

  function close(result) {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    for (const reel of Object.values(reels)) reel?.stop(0.8)
    removeEventListener('resize', measure)
    document.removeEventListener('visibilitychange', hide)
    node.close()
    node.remove()
    troupe.leave()
    table?.dispose()
    finish(result)
  }

  // Skipping early still lands softly, on whatever has been built so far.
  function skip() {
    if (scene === 'home' || over) return
    picked = -1
    for (const reel of Object.values(reels)) reel?.stop(0.5)
    troupe.hush(0.4)
    node.classList.add('gone')
    setTimeout(() => close(null), still ? 0 : 500)
  }

  async function begin(loud) {
    if (scene !== 'title') return
    onSound(loud)
    if (loud && music) {
      reels.overture = sound.reel?.(tracks.overture?.[0])
      reels.anthem = sound.reel?.(tracks.anthem?.[0])
    }
    if (loud) {
      const told = Object.values(scenes).flatMap((s) => s.lines || [])
      troupe.listen([...told.map(([, , , text]) => text), words.choose(grown() > 0), ...words.chosen, ...[false, true].map(words.builder)])
    }
    sound.play('steer')
    node.classList.add('begun')
    // The buttons are on their way out, so the story takes the keyboard.
    node.focus({ preventScroll: true })
    // The title card takes this long to leave. The harp can come in late.
    await pause(still ? 0 : 900)
    if (over || scene !== 'title') return
    enter('chart')
  }

  // --- every frame -------------------------------------------------------

  function tick(stamp) {
    if (over) return
    frame = requestAnimationFrame(tick)
    const dt = Math.min(0.05, Math.max(0, (stamp - last) / 1000 || 0))
    table?.pace((stamp - last) / 1000 || 0)
    last = stamp
    now += dt
    const s = scenes[scene]
    const heard = s.heard && reels.anthem?.time()
    if (still && s.lasts) {
      // Without motion the story waits for the reader.
    } else if (heard != null && heard !== false) clock = time.story(heard)
    else clock += dt
    if (s.lasts && clock >= s.lasts) {
      enter(s.next)
      return
    }

    const target = s.view(clock)
    if (target) {
      const [x, y, span, pitch, yaw] = target
      // A held camera drifts after its mark instead of snapping to it.
      const k = still ? 1 : 1 - Math.exp(-dt * (scene === 'title' ? 60 : 5.5))
      const flat = still || !table
      const goal = flat ? { x: 0.5, y: s.all ? y : 0.5, span: roomy(1.04, s.all), pitch: 0, yaw: 0 } : { x, y, span: roomy(span, s.all), pitch, yaw }
      for (const key in goal) view[key] = mix(view[key], goal[key], k)
    } else {
      const s = still ? 1 : ease((now - glide.at) / 1.45)
      const to = floor()
      for (const key in to) view[key] = mix(glide.from[key], to[key], s)
    }

    air.setTransform(1, 0, 0, 1, 0, 0)
    air.clearRect(0, 0, air.canvas.width, air.canvas.height)
    const ratio = air.canvas.width / width
    air.setTransform(ratio, 0, 0, ratio, 0, 0)
    const { bloom } = look
    Object.assign(look, { settle: 0, blank: 0 }, s.look(clock))
    s.paint?.(clock, dt)
    if (over) return
    look.bloom = bloom
    look.time = still ? 4 : now
    bloom[2] = swept.done || ['yours', 'choose', 'home'].includes(scene) ? swept.wave || 0.001 : -1
    const up = scene === 'rise' ? cards('rise', clock) : ['yours', 'choose', 'home'].includes(scene) ? cards('yours', scene === 'yours' ? clock : 99) : []
    if (table) table.draw(view, look, up, width, height)
    else plain()
    if (!still) fly(dt)
    if (scene === 'rise') shade(clamp(0.68 + look.day * 0.32, 0.68, 1))

    troupe.set(places(clock), now)
    if (s.lines) {
      // Nobody is cut off mid-word, even by a recording that runs a little fast.
      const line = s.lines.find(([from, to]) => clock >= from && clock < to)
      if (line || !troupe.busy(now)) tell(line || null)
    }
    troupe.draw(now, watching())
    // The music steps back a moment before anybody speaks.
    const speech = troupe.heard() || s.lines?.some(([from, , , text]) => clock < from && clock > from - 0.15 && voice(text))
    reels.overture?.dip(speech && troupe.voiced() ? 0.4 : 1, speech ? 0.3 : 0.9)
    if (scene === 'rise') {
      $('.brochure').className = 'brochure' + (clock > score.golden ? ' on' : '') + (clock > score.golden + 1.5 ? ' titled' : '')
      // It stops dead for the joke, and comes back all at once.
      if (clock > score.hush && clock < score.golden - 0.05) reels.anthem?.dip(0.02, 0.09)
      else if (clock >= score.golden - 0.05 && clock < score.golden + 0.1) reels.anthem?.dip(1, 0.024)
      else reels.anthem?.dip(speech && troupe.voiced() ? 0.3 : 1, speech ? 0.3 : 0.9)
    } else if (scene === 'yours') $('.brochure').className = 'brochure on titled' + (clock > (still ? 2.6 : 2.3) ? ' dropped' : '')
  }
  // While he waits for an answer, Tolliver watches the pointer. Maud watches her lamp.
  function watching() {
    if (scene === 'choose' && picked == null) return { tolliver: [clamp((pointer.x - 0.78) * 1.6, -1, 1), clamp((pointer.y - 0.7) * 1.4, -1, 1)] }
    if (scene !== 'sweep') return {}
    const { x, y } = spot(lamp.x, lamp.y)
    return { calm: [clamp((x / width - 0.86) * 1.5, -1, 1), clamp((y / height - 0.74) * 1.6, -1, 1)] }
  }
  function plain() {
    const img = $('.plainMap')
    const want = ['title', 'chart', 'ideas', 'mist', 'sweep'].includes(scene) ? 'art/chart.webp' : 'art/kingdom-wild.webp'
    if (img.getAttribute('src') !== want) img.src = want
    const [a, b] = [spot(0, 0), spot(1, 1)]
    Object.assign(img.style, { left: a.x + 'px', top: a.y + 'px', width: b.x - a.x + 'px', height: b.y - a.y + 'px' })
    const veil = clamp((1 - (look.day ?? 1)) * 0.58 + (look.mist || 0) * 0.34 * (1 - swept.share * 0.7), 0, 0.76)
    if (veil > 0.01) {
      air.save()
      air.globalCompositeOperation = 'destination-over'
      air.fillStyle = look.mist > 0.1 ? `rgba(18,28,44,${veil.toFixed(3)})` : `rgba(10,6,4,${veil.toFixed(3)})`
      air.fillRect(0, 0, width, height)
      air.restore()
    }
  }

  function measure() {
    width = node.clientWidth || innerWidth
    height = node.clientHeight || innerHeight
    const ratio = Math.min(devicePixelRatio || 1, 2)
    air.canvas.width = Math.round(width * ratio)
    air.canvas.height = Math.round(height * ratio)
    troupe.measure()
  }
  function hide() {
    for (const reel of [...Object.values(reels), troupe]) document.hidden ? reel?.pause() : reel?.resume()
  }

  node.addEventListener('cancel', (e) => {
    e.preventDefault()
    skip()
  })
  node.addEventListener('pointermove', (e) => {
    pointer.x = e.clientX / width
    pointer.y = e.clientY / height
    pointer.seen = true
    pointer.at = now
    const needle = $('.needle')
    if (scene === 'title' && needle && !still) {
      const box = $('.needleBox').getBoundingClientRect()
      const turn = Math.atan2(e.clientX - box.left - box.width / 2, box.top + box.height / 2 - e.clientY)
      // Take the short way round.
      const was = needle.turn || 0
      needle.turn = was + Math.atan2(Math.sin(turn - was), Math.cos(turn - was))
      needle.style.transform = `rotate(${needle.turn}rad)`
    }
  })
  node.addEventListener('pointerdown', (e) => {
    pointer.x = e.clientX / width
    pointer.y = e.clientY / height
    pointer.seen = true
    pointer.at = now
    if (scene === 'sweep') lamp.trail = null
  })
  node.addEventListener('click', (e) => {
    // The map would take these buttons for pages of its own.
    e.stopPropagation()
    const act = e.target.closest('button')?.dataset
    if (!act) return onward()
    if (act.act === 'begin') begin(true)
    if (act.act === 'quiet') begin(false)
    if (act.act === 'skip') skip()
    if (act.act === 'onward') onward()
    if (act.act === 'lift') lift()
    if (act.act === 'plant') plant(+act.id)
    if (act.act === 'rather') plant(-1)
  })
  node.addEventListener('keydown', (e) => {
    // The map's own shortcuts are asleep under here.
    e.stopPropagation()
    if (e.target.closest('button') && ['Enter', ' '].includes(e.key)) return
    if (['ArrowRight', 'Enter', ' '].includes(e.key) && scenes[scene].lasts) {
      e.preventDefault()
      onward()
    } else if (scene === 'sweep' && ['Enter', ' '].includes(e.key)) {
      e.preventDefault()
      lift()
    } else if (scene === 'sweep' && e.key.startsWith('Arrow')) {
      e.preventDefault()
      const { x, y } = spot(lamp.x, lamp.y)
      pointer.x = clamp(x / width + (e.key === 'ArrowRight' ? 0.08 : e.key === 'ArrowLeft' ? -0.08 : 0))
      pointer.y = clamp(y / height + (e.key === 'ArrowDown' ? 0.1 : e.key === 'ArrowUp' ? -0.1 : 0))
      pointer.seen = true
      pointer.at = now
    }
  })

  async function gather() {
    // The camera goes close, so anything bigger than a phone gets larger paintings.
    // See prologue/fine.py.
    const crisp = width > 1000
    const painting = async (src) => (crisp && (await load(src.replace('art/', 'art/fine/')))) || load(src)
    const [inkArt, order, land, ship, guild, wonders, feather, light, ...cut] = await Promise.all([
      painting('art/chart.webp'),
      load('art/chart-order.webp'),
      painting('art/kingdom-wild.webp'),
      load('art/caravel.webp'),
      load('art/guild.webp'),
      load('art/wonders.webp'),
      load('art/quill.svg'),
      load('art/lantern.svg'),
      ...sheets.map((_, n) => painting(`art/${maps[0].art}-${n}.webp`)),
      painting('art/golden-age.webp').then((art) => art && ($('.brochure img').src = art.src)),
      troupe.gather(),
      document.fonts?.load('700 24px Cinzel').catch(() => {}),
    ])
    let quillShadow = null
    if (feather) {
      const c = document.createElement('canvas')
      const [w, h] = [feather.naturalWidth || feather.width || 240, feather.naturalHeight || feather.height || 480]
      c.width = w + 16
      c.height = h + 16
      const s = c.getContext('2d')
      s.drawImage(feather, 8, 8, w, h)
      s.globalCompositeOperation = 'source-in'
      s.fillStyle = '#180c06'
      s.fillRect(0, 0, c.width, c.height)
      quillShadow = c
    }
    images = { ship, guild, wonders, quill: feather, quillShadow, lantern: light, sheets: cut.slice(0, sheets.length).every(Boolean) && cut.slice(0, sheets.length) }
    if (inkArt && order && land && images.sheets) {
      try {
        const tableCanvas = $('.table')
        tableCanvas.addEventListener('webglcontextlost', (e) => {
          e.preventDefault()
          table = null
          tableCanvas.hidden = true
          $('.plainMap').hidden = false
        })
        table = createTable(tableCanvas, { ink: inkArt, order, land, cutouts: [...images.sheets, wonders].filter(Boolean), crisp })
        table?.rehearse(width, height)
      } catch (err) {
        console.error(err)
      }
    }
    if (!table) {
      $('.table').hidden = true
      $('.plainMap').hidden = false
    }
  }

  return {
    node,
    play() {
      const ended = new Promise((done) => (finish = done))
      node.showModal()
      measure()
      addEventListener('resize', measure)
      document.addEventListener('visibilitychange', hide)
      const starts = node.querySelectorAll('.starts button')
      for (const b of starts) b.disabled = true
      starts[0].textContent = words.loading
      gather().then(() => {
        if (over) return
        for (const b of starts) b.disabled = false
        starts[0].textContent = words.begin
        starts[0].focus({ preventScroll: true })
        node.classList.add('ready')
        scene = 'title'
        node.dataset.scene = 'title'
        last = performance.now()
        frame = requestAnimationFrame(tick)
      })
      return ended
    },
  }
}
