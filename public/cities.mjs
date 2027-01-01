// Cities grow from open land. Each site has one sheet of districts cut from
// aligned paintings of the same map: a camp, a village, a half-built town and
// the finished city. The number of credited completions decides which stand.

import { maps, styles, vehicles, festivals } from './world.mjs'
import districts from './districts.json' with { type: 'json' }

const WIDE = 1619
const HIGH = 971
const tints = ['#2f78c4', '#1f8f55', '#cc3f30', '#a96a2a', '#8250c0', '#16939c']
const names = ['Open land', 'Camp', 'Village', 'Town', 'City', 'Festival city']

const festival = (n) => festivals[(Math.floor(n / 12) - 3) % festivals.length]
const round = (v) => +v.toFixed(3)

// The open country under a region's cities. A region whose stages have not
// been painted yet keeps its original map.
export const land = (region) => maps[region].art + (districts[maps[region].art] ? '-wild' : '')

export const stage = (n) => [1, 3, 12, 24, 36].filter((at) => n >= at).length
export const stageName = (n) => names[stage(n)]
// The market square opens once there is a village around it.
export const hasSquare = (n) => n >= 3

export function site(game, id) {
  const n = game.pins.flat().indexOf(id)
  // A project in the ledger can be previewed before it is pinned.
  const slot = n < 0 ? [...id].reduce((a, c) => a + c.codePointAt(0), 0) % 6 : n % 6
  const region = n < 0 ? 0 : Math.floor(n / 6)
  const plot = maps[region].slots[slot]
  const { style, keep, west, east, lane } = plot
  return {
    region,
    slot,
    style,
    ware: n < 0 ? '' : plot.ware || '',
    keep,
    west,
    east,
    lane,
    ship: slot === 5 ? 3 : styles[style].traffic,
    pinned: n >= 0,
  }
}

export const marketTown = [12, 'Market town']

export function milestones({ style, ship }) {
  return [
    [1, 'First camp'],
    [3, 'Village'],
    [6, 'Village green'],
    [9, vehicles[ship]],
    marketTown,
    [18, styles[style].borough],
    [24, styles[style].tower],
    [36, 'Festival of lights'],
  ]
}

export function milestone(place, n) {
  if (n >= 36) return [n - (n % 12), festival(n)]
  return milestones(place)
    .filter(([k]) => k <= n)
    .at(-1)
}

export function future(place, n) {
  const next = milestones(place).find(([k]) => k > n)
  if (next) return next
  const at = (Math.floor(n / 12) + 1) * 12
  return [at, festival(at)]
}

const art = ({ region, slot }) => {
  const sheet = districts[maps[region].art]?.[slot]
  return sheet && { ...sheet, url: `art/${maps[region].art}-${slot}.webp` }
}
export const sheetOf = (place) => art(place)?.url
export const lightSheetOf = (place) => art(place)?.url.replace('.webp', '-lights.webp')

// A finished stage hides everything it was built over. Until then, new
// districts stand among the old ones.
export function standing(pieces, n) {
  const up = pieces.filter(([at]) => at <= n)
  const whole = (rank) => up.some((p) => p[1] === rank) && !pieces.some((p) => p[1] === rank && p[0] > n)
  const floor = Math.max(0, ...[1, 2, 3, 4].filter(whole))
  return up.filter((p) => p[1] >= floor)
}

// Completions that raise no district bring one of these instead.
const signs = ['cart', 'banner', 'doves', 'banner', 'cart', 'banner', 'banner']
const plans = new Map()
function plan(place) {
  const key = place.region + ':' + place.slot
  if (plans.has(key)) return plans.get(key)
  const sheet = art(place)
  const { keep, lane } = place
  const built = new Set(sheet?.pieces.map(([at]) => at))
  const roads = sheet?.roads || [[lane, [lane[0] + 4, lane[1] + 3]]]
  const banners = sheet?.banners || [-1, 1, -1.7, 1.7].map((k) => [keep[0] + k * keep[2] * 0.3, keep[1] + 3])
  const lamps = sheet?.lamps?.length
    ? sheet.lamps
    : Array.from({ length: 22 }, (_, k) => [
        keep[0] + Math.sin(k * 2.4) * keep[2] * 0.4,
        keep[1] - keep[2] * (0.2 + 0.5 * ((k * 0.37) % 1)),
      ])
  const life = []
  const spare = []
  for (let at = 4; at < 24; at++) if (!built.has(at) && at !== 9) spare.push(at)
  const took = { cart: 0, banner: 0, doves: 0 }
  spare.slice(0, signs.length).forEach((at, k) => {
    const kind = signs[k]
    const n = took[kind]++
    const spot = kind === 'cart' ? roads[n % roads.length] : kind === 'banner' ? banners[n % banners.length] : keep
    life.push({ at, kind, n, spot })
  })
  for (const at of spare.slice(signs.length)) life.push({ at, kind: 'lamp', n: at, spot: lamps[at % lamps.length] })
  lamps.forEach((spot, k) => life.push({ at: 25 + (k >> 1), kind: 'lamp', n: 50 + k, spot }))
  const made = { sheet, life: life.filter((l) => l.at < 36), boat: !!sheet?.boat }
  plans.set(key, made)
  return made
}

const percent = ([x, y]) => `left:${round(x)}%;top:${round(y)}%`

const layer = ([at, rank]) => rank * 30 + at
function districtSpan([at, rank, x, y, w, h, u, v], { sheet: [W, H], url }, cls, wait) {
  const pos = (from, size, whole) => round((from / Math.max(1, whole - size)) * 100)
  return `<span class="district ${cls}" data-piece="d${at}" style="left:${round((x / WIDE) * 100)}%;top:${round((y / HIGH) * 100)}%;width:${round((w / WIDE) * 100)}%;height:${round((h / HIGH) * 100)}%;z-index:${layer([at, rank])};--delay:${wait}s;background:url(${url}) ${pos(u, w, W)}% ${pos(v, h, H)}% / ${round((W / w) * 100)}% ${round((H / h) * 100)}% no-repeat"></span>`
}

const mason = (k) =>
  `<svg class="mason" viewBox="0 0 26 34" style="--n:${k}"><ellipse cx="12" cy="32.4" rx="8" ry="1.6" fill="#23301b66"/><path d="M9 22l-1.6 9M14 22l1.8 9" stroke="#43301f" stroke-width="3.4" stroke-linecap="round"/><path d="M6.4 23.5C6 16 8 11.6 11.8 11.6s6.1 4.4 5.8 11.9z" fill="${['#c94a35', '#2f6ea8', '#d79a35'][k % 3]}" stroke="#3a2317" stroke-width="1.1"/><path d="M8.6 17.4h6.8l.6 6H8z" fill="#ead2a0"/><circle cx="12" cy="8" r="4.1" fill="#e9b98d" stroke="#3a2317" stroke-width="1"/><path d="M7.3 7.2C7.6 3.4 9.5 2 12 2s4.6 1.6 4.8 5.2z" fill="#e2b04a" stroke="#3a2317" stroke-width="1"/><g class="arm"><path d="M15.6 14.6L21 11" stroke="#e9b98d" stroke-width="2.8" stroke-linecap="round"/><path d="M20.2 13.4l1.9-8.6" stroke="#6d4626" stroke-width="1.9" stroke-linecap="round"/><path d="M18.9 3.6l7 1.6-.7 3.2-7-1.6z" fill="#b9c4c9" stroke="#2c3438" stroke-width=".9"/></g></svg>`

// Two seconds of work: the masons arrive, dust flies, the district rises
// out of its foundations and settles.
export function works([at, rank, x, y, w, h], wait) {
  const wide = Math.min(w, 300)
  const scale = round((25 / wide) * 100)
  const crew = w > 170 ? 3 : 2
  // On a hill the crew works higher up and clear of the nameplate.
  const high = rank > 2 && at !== 8 && at !== 10
  const dust = Array.from({ length: 9 }, (_, k) => {
    const side = (k * 0.618) % 1
    return `<i style="left:${round(4 + side * 92)}%;--n:${k};--drift:${round((side - 0.5) * 260)}%"></i>`
  }).join('')
  const people = Array.from(
    { length: crew },
    (_, k) => `<b style="left:${(high ? [27, 73, 50] : [10, 84, 48])[k]}%" class="${k === 1 ? 'left' : ''}">${mason(k + at)}</b>`,
  ).join('')
  return `<span class="works ${at === 1 ? 'first' : ''}" data-piece="w${at}" style="left:${round(((x + w / 2) / WIDE) * 100)}%;top:${round(((y + h * (high ? 0.76 : 0.87)) / HIGH) * 100)}%;width:${round((wide / WIDE) * 100)}%;--u:${scale}%;--delay:${wait}s"><em></em>${dust}${people}</span>`
}

function signSpan({ at, kind, n, spot }, { slot, boat, tint = '' }, cls, wait) {
  const open = (name, css, body = '') =>
    `<span class="life ${name} ${cls}" data-piece="${kind + n}" style="${css};--delay:${wait}s">${body}</span>`
  if (kind === 'cart') {
    // There and back again, so the traveller never jumps between ends.
    // cargo.webp cell (0,0) faces left and (0,1) faces right; align heading with outbound travel.
    const dx = spot.at(-1)[0] - spot[0][0]
    const flip = (boat ? dx < 0 : dx >= 0) ? -1 : 1
    const road = [...spot, ...[...spot].reverse().slice(1, -1)]
    return open(
      boat ? 'cart afloat' : 'cart',
      `offset-path:polygon(${road.map(([x, y]) => round(x) + '% ' + round(y) + '%').join(',')});--trip:${boat ? 46 : 38 + n * 7}s;--flip:${flip}`,
      '<b></b>',
    )
  }
  if (kind === 'banner')
    return open(
      'banner',
      percent(spot) + `;z-index:${Math.round(spot[1] * 10)};--tint:${tint || tints[slot]};--start:${-n * 0.7}s`,
      '<svg viewBox="0 0 22 40"><ellipse cx="4" cy="38.6" rx="4" ry="1.3" fill="#1e2a1866"/><path d="M4 38V3" stroke="#4d2f1b" stroke-width="2.6"/><path d="M3.6 38V3" stroke="#c08a4c" stroke-width="1.1"/><circle cx="4" cy="2.6" r="2" fill="#ffd76e" stroke="#6d4a16" stroke-width=".7"/><g><path d="M5 5c4-2.4 7 2.2 15-.4l-3.4 5.6L20 16c-7.6 2.6-11-1.8-15 .4z" fill="var(--tint)" stroke="#13222c" stroke-width=".8"/><path d="M5 6.4c4-2.2 7 2 13.6 0" stroke="#fff7" fill="none"/></g></svg>',
    )
  if (kind === 'doves')
    return open('doves', `left:${spot[0]}%;top:${round(spot[1] - spot[2] * 0.95)}%;width:${round(spot[2] * 0.7)}%`, '<i></i><i></i><i></i>')
  return open('streetlamp', percent(spot) + `;--start:${-(n * 0.77) % 5}s`)
}

function smoke({ smoke }, n) {
  if (!smoke || !n) return ''
  const [camp, village, town, city] = smoke
  const spots = [[], camp, village, town, city, city][stage(n)] || []
  return spots
    .map(
      (spot, k) =>
        `<span class="smoke ${n < 3 ? 'fire' : ''}" data-piece="s${stage(Math.min(n, 24))}${k}" style="${percent(spot)};--start:${-k * 1.3}s"><i></i><i></i><i></i></span>`,
    )
    .join('')
}

function lights(place, n, festival = false) {
  if (n < 36 && !festival) return ''
  const [x, y, w] = place.keep
  return `<span class="lamplight" data-piece="glow" style="left:${x}%;top:${y}%;width:${round(w * 1.9)}%;height:${round(w * 2)}%"></span>` + lanterns(place, n, festival)
}
function lanterns({ keep: [x, y, w] }, n, festival) {
  if (n < 36 && !festival) return ''
  const theme = n >= 36 ? (Math.floor(n / 12) - 3) % 4 : 0
  const count = n >= 36 ? 5 + (n % 12) : 7
  return Array.from({ length: count }, (_, k) => {
    const dx = (k % 2 ? -1 : 1) * (0.28 + 0.17 * (k % 4) + 0.1 * Math.sin(k * 1.77))
    return `<span class="skyLight ${theme === 2 ? 'starLight' : ''}" data-piece="l${theme}-${k}" style="left:${round(x + dx * w)}%;top:${round(y - w * (0.98 + Math.sin(k * 7) * 0.36))}%;--start:${round(-k * 0.73)}s;--tone:${[0, 325, 170, 25][theme]}deg"></span>`
  }).join('')
}

function flotilla({ keep: [x, y, w], lane, ship }, n, cls) {
  const flyer = (key, tile, [cx, cy, size], fly, born) =>
    `<span class="flotilla${fly ? ' flies' : ' sails'} ${born ? cls : ''}" data-piece="${key}" style="left:${round(cx)}%;top:${round(cy)}%;width:${round(size)}%;height:${round(size * 1.62)}%${fly ? '' : `;z-index:${Math.round(cy * 10)}`}"><b style="background-position:${(tile % 3) * 50}% ${tile >= 3 ? 100 : 0}%"></b></span>`
  if (n < 9) return ''
  const theme = (Math.floor(n / 12) - 3) % 4
  const side = lane[0] > x ? -1 : 1
  return (
    flyer('ship', ship, lane, ship !== 3, n === 9) +
    // A balloon or a dragon joins every other festival.
    (n >= 36 && theme % 2 ? flyer('parade' + theme, theme === 1 ? 1 : 2, [x + side * w * 0.64, y - w * 0.95, w * 0.46], true, n % 12 === 0) : '')
  )
}

// Generate the same city for the world, the portrait and the scrubber. The
// only input that changes it is the number of credited completions (plus an
// optional hosted festival night on the live map).
export function buildings(place, n, from = n, delay = 0, { festival = false, tint = '' } = {}) {
  if (!n) return festival ? lights(place, n, true) : ''
  const { sheet, life, boat } = plan(place)
  const grew = n > from
  // A long absence builds in one sweep. A single task gets the stage to itself.
  const wait = (at) => round(delay + (at > from ? Math.min(1.9, (1.75 * (at - from - 1)) / Math.max(1, n - from - 1)) : 0))
  const arrives = (at) => (grew && at > from ? 'rising' : '')
  const parts = []
  if (sheet) {
    const now = standing(sheet.pieces, n)
    const before = grew ? standing(sheet.pieces, from).filter((p) => !now.includes(p)) : []
    for (const p of [...before, ...now]) parts.push(districtSpan(p, sheet, arrives(p[0]) + (p[0] === 1 ? ' tents' : ''), wait(p[0])))
    if (grew) for (const p of now) if (p[0] > from) parts.push(works(p, wait(p[0])))
    parts.push(smoke(sheet, n))
  }
  for (const l of life) if (l.at <= n) parts.push(signSpan(l, { slot: place.slot, boat, tint }, arrives(l.at), wait(l.at)))
  parts.push(flotilla(place, n, grew ? 'rising' : ''), lights(place, n, festival))
  return parts.join('')
}

// What shines there after dark: its pieces from back to front, the lamps along
// its streets, and those lamps with any lanterns in its sky as elements.
export function shining(place, n, { festival = false } = {}) {
  const { sheet, life, boat } = plan(place)
  const lamps = life.filter((l) => l.kind === 'lamp' && l.at <= n)
  return {
    pieces: sheet ? standing(sheet.pieces, n).sort((a, b) => layer(a) - layer(b)) : [],
    lamps: lamps.map((l) => ({ ...l, html: signSpan(l, { slot: place.slot, boat }, '', 0) })),
    lanterns: lanterns(place, n, festival),
  }
}

// Bring a drawn city up to date without disturbing work already under way.
export function grow(layer, markup) {
  const template = document.createElement('template')
  template.innerHTML = markup
  const old = new Map([...layer.children].map((el) => [el.dataset.piece, el]))
  const rising = markup.includes('rising')
  for (const el of [...template.content.children]) {
    const now = old.get(el.dataset.piece)
    if (now) {
      old.delete(el.dataset.piece)
      delete now.dataset.leaving
      if (!rising) now.classList.remove('rising')
    } else layer.append(el)
  }
  for (const el of old.values()) {
    if (!rising) {
      el.remove()
      continue
    }
    // Old roofs stay until the new walls have hidden them.
    if (el.dataset.leaving) continue
    el.dataset.leaving = 'yes'
    setTimeout(() => el.dataset.leaving && el.remove(), 2600)
  }
}

const loaded = new Map()
// Fetch a city's art before its builders start.
export function prepare(urls) {
  const wanted = [...new Set(urls)].filter(Boolean)
  if (wanted.every((url) => loaded.get(url) === true)) return null
  return Promise.all(
    wanted.map((url) => {
      if (!loaded.has(url)) {
        const img = new Image()
        img.src = url
        loaded.set(
          url,
          img
            .decode()
            .catch(() => {})
            .then(() => loaded.set(url, true)),
        )
      }
      return loaded.get(url)
    }),
  )
}

// Where to look at each stage: close on the first tents, wide for a capital.
export function lens(place, n) {
  const {
    keep: [x, y, w],
    slot,
  } = place
  const full = slot === 0 ? 50 : slot === 4 || slot === 5 ? 40 : 35
  const pieces = art(place)?.pieces || []
  const rank = Math.min(3, Math.max(1, stage(n)))
  const seen = pieces.filter((p) => p[1] === rank)
  let [cx, cy, span] = [x, y - w * 0.64, full]
  if (seen.length) {
    const left = Math.min(...seen.map((p) => p[2]))
    const right = Math.max(...seen.map((p) => p[2] + p[4]))
    const top = Math.min(...seen.map((p) => p[3]))
    const bottom = Math.max(...seen.map((p) => p[3] + p[5]))
    cy = ((top + bottom) / 2 / HIGH) * 100
    if (rank < 3) {
      cx = ((left + right) / 2 / WIDE) * 100
      span = Math.min(full, Math.max(24, ((right - left) / WIDE) * (rank === 1 ? 240 : 165)))
    }
  }
  return {
    x: Math.min(100 - span / 2, Math.max(span / 2, cx)),
    y: Math.max(span * 0.44, Math.min(100 - span * 0.44, cy)),
    span,
  }
}
export const aim = ({ x, y, span }, base) => {
  const k = base / span
  return `translate(${round(-k * x)}%,${round(-k * y)}%) scale(${round(k)})`
}

// Keep the camera fixed while scrubbing so the work itself is the change.
export function vista(place, n, from = n, { view = lens(place, n), base = view.span, extra = '' } = {}) {
  return `<span class="vista" aria-hidden="true"><span class="panorama" style="width:${round(10000 / base)}%;transform:${aim(view, base)};background-image:url(art/${land(place.region)}.webp)"><span class="structures">${buildings(place, n, from)}</span>${extra}</span></span>`
}

// A small still picture of a region as it stands today, for the atlas.
export function thumbnail(game, region, counts) {
  const cities = game.pins[region].map((id) => {
    const n = (id && counts.get(id)) || 0
    const place = id && site(game, id)
    const sheet = n && art(place)
    return sheet ? standing(sheet.pieces, n).map((p) => districtSpan(p, sheet, '', 0)).join('') : ''
  })
  return `<span class="atlasView" aria-hidden="true"><span style="background-image:url(art/${land(region)}.webp)"><span class="structures">${cities.join('')}</span></span></span>`
}

// The next district, drawn like a plan over the ground it will stand on.
export function planned(place, n) {
  const sheet = art(place)
  const next = sheet?.pieces.filter(([at]) => at > n).sort((a, b) => a[0] - b[0])[0]
  return next ? { at: next[0], html: `<span class="structures">${districtSpan(next, sheet, 'daydream', 0)}</span>` } : null
}
