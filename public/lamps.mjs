// When evening falls, the cities light their lamps. Each site has a second
// sheet laid out like its districts, holding only the windows, doors, fires and
// lanterns. A city's lights are drawn once onto one still picture, above the
// evening wash, with every district hiding the lights behind it. So nothing
// shines through a wall, and moving the map costs no more than moving a picture.
// The districts a calling raised stand in front of their city, and light with it.
// The Athenaeum's hall and its Estates light up the same way.

import { land, lightSheetOf, sheetOf, shining, site } from './cities.mjs'
import { realms } from './world.mjs'

const WIDE = 1619
const HIGH = 971
const FIRE = '#ffc06a'
// How far the light spills over the ground around a city.
const SPILL = 70
// The walls of a new district are up this long after its builders start.
const WALLS = 2.3
// The mist takes this long to part from a city.
const PARTING = 2.4

// A city at rest keeps a few night lamps. One under the mist is dark.
const share = { lit: 1, fading: 0.45, resting: 0.16, misted: 0 }
// Which lamps go out first. The same ones every evening.
const order = (a, b) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return v - Math.floor(v)
}

const pictures = new Map()
function picture(url) {
  if (!pictures.has(url)) {
    const img = new Image()
    img.src = url
    pictures.set(url, img.decode().then(() => img))
    pictures.get(url).catch(() => pictures.delete(url))
  }
  return pictures.get(url)
}

function board(w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w))
  canvas.height = Math.max(1, Math.round(h))
  return canvas.getContext('2d')
}
const withOp = (g, op, draw) => {
  g.globalCompositeOperation = op
  draw()
  g.globalCompositeOperation = 'source-over'
}

// A picture, then half its size, and so on.
function halves(canvas, times) {
  const steps = [canvas]
  for (let k = 0; k < times; k++) {
    const last = steps.at(-1)
    const next = board(last.width / 2, last.height / 2)
    next.drawImage(last, 0, 0, next.canvas.width, next.canvas.height)
    steps.push(next.canvas)
  }
  return steps
}

// Halve a picture again and again, then add the copies back up. The sum is a
// soft glow, wide around many lights and small around one.
function glowOf(source) {
  const steps = halves(source.canvas, 5)
  for (let k = steps.length - 2; k > 0; k--) {
    const g = steps[k].getContext('2d')
    g.globalAlpha = 0.86
    withOp(g, 'lighter', () => g.drawImage(steps[k + 1], 0, 0, g.canvas.width, g.canvas.height))
  }
  const glow = board(source.canvas.width, source.canvas.height)
  glow.drawImage(steps[1], 0, 0, glow.canvas.width, glow.canvas.height)
  return glow
}

// What shines, and the scene around it as it looks by that light.
function lamplit(cores, scene) {
  const { width: w, height: h } = cores.canvas
  const glow = glowOf(cores)
  const lit = board(w, h)
  scene(lit)
  withOp(lit, 'multiply', () => {
    lit.fillStyle = FIRE
    lit.fillRect(0, 0, w, h)
  })
  withOp(lit, 'destination-in', () => lit.drawImage(glow.canvas, 0, 0))
  return lit
}

// Lay a still picture where it belongs on a map this wide and high.
function lay({ canvas }, [left, top, w, h], [wide, high]) {
  canvas.style.cssText = `left:${(left / wide) * 100}%;top:${(top / high) * 100}%;width:${(w / wide) * 100}%;height:${(h / high) * 100}%`
  return canvas
}

// One still picture of the lights that `shows` keeps, and what they fall on.
function paint({ pieces, sheet, lights, ground, lamps, raised, box: [left, top, w, h], shows, occludes = () => true, keep, veils }) {
  const each = (draw) => pieces.forEach((p) => draw(p, p[6], p[7], p[4], p[5], p[2] - left, p[3] - top, p[4], p[5]))
  const cut = ({ cell: [x, y, wide, high], box: at }, { width, height }) =>
    [x * width, y * height, wide * width, high * height, at[0] - left, at[1] - top, at[2], at[3]]
  const cores = board(w, h)
  each((p, ...at) => {
    if (occludes(p[0])) withOp(cores, 'destination-out', () => cores.drawImage(sheet, ...at))
    if (shows(p[0])) cores.drawImage(lights, ...at)
  })
  for (const d of raised) {
    withOp(cores, 'destination-out', () => cores.drawImage(d.picture, ...cut(d, d.picture)))
    if (d.shines && shows(0)) cores.drawImage(d.shines, ...cut(d, d.shines))
  }
  // Lamps go out softly a corner at a time rather than punching hard grid squares.
  if (keep < 1)
    withOp(cores, 'destination-out', () => {
      const step = 15
      for (let y = 0; y < h + step; y += step) {
        const shift = ((y / step) % 2) * (step / 2)
        for (let x = -shift; x < w + step; x += step) {
          if (order(x + left, y + top) < keep) continue
          const cx = x + step / 2,
            cy = y + step / 2,
            r = step * 0.78
          const mask = cores.createRadialGradient(cx, cy, r * 0.25, cx, cy, r)
          mask.addColorStop(0, 'rgb(0 0 0 / 1)')
          mask.addColorStop(0.62, 'rgb(0 0 0 / 0.85)')
          mask.addColorStop(1, 'rgb(0 0 0 / 0)')
          cores.fillStyle = mask
          cores.beginPath()
          cores.arc(cx, cy, r, 0, Math.PI * 2)
          cores.fill()
        }
      }
    })
  for (const [x, y] of lamps) {
    cores.fillStyle = '#ffe9b0'
    cores.beginPath()
    cores.arc((x / 100) * WIDE - left, (y / 100) * HIGH - top, 1.6, 0, 7)
    cores.fill()
  }
  const lit = lamplit(cores, (g) => {
    g.drawImage(ground, -left, -top)
    each((p, ...at) => g.drawImage(sheet, ...at))
    for (const d of raised) g.drawImage(d.picture, ...cut(d, d.picture))
  })
  lit.drawImage(cores.canvas, 0, 0)
  withOp(lit, 'destination-out', () => veils.forEach((veil) => veil(lit, left, top)))
  return lay(lit, [left, top, w, h], [WIDE, HIGH])
}

// Light fades out toward the edge of anything that lies over the city.
const veilOver = ([x, y, wide, high, thick = 1], [across, down] = [WIDE, HIGH]) => (g, left, top) => {
  const [cx, cy, rx, ry] = [(x / 100) * across - left, (y / 100) * down - top, (wide / 200) * across, (high / 200) * down]
  const fade = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  fade.addColorStop(0.48, `rgb(0 0 0 / ${thick})`)
  fade.addColorStop(1, 'rgb(0 0 0 / 0)')
  g.save()
  g.translate(cx, cy)
  g.scale(rx, ry)
  g.fillStyle = fade
  g.fillRect(-1, -1, 2, 2)
  g.restore()
}

function boxOf(pieces, lamps, raised) {
  const across = [...pieces.flatMap((p) => [p[2], p[2] + p[4]]), ...raised.flatMap(({ box: [x, , w] }) => [x, x + w]), ...lamps.map(([x]) => (x / 100) * WIDE)]
  const down = [...pieces.flatMap((p) => [p[3], p[3] + p[5]]), ...raised.flatMap(({ box: [, y, , h] }) => [y, y + h]), ...lamps.map(([, y]) => (y / 100) * HIGH)]
  if (!across.length || !down.length) return [0, 0, 1, 1]
  const [left, top] = [Math.max(0, Math.min(...across) - SPILL), Math.max(0, Math.min(...down) - SPILL)]
  return [left, top, Math.min(WIDE, Math.max(...across) + SPILL) - left, Math.min(HIGH, Math.max(...down) + SPILL) - top].map(Math.round)
}

const elements = (html) => {
  const template = document.createElement('template')
  template.innerHTML = html
  return [...template.content.children]
}

// Does anything lying over the map reach this city?
const reaches = ([left, top, w, h]) => ([x, y, wide, high]) =>
  Math.abs((x / 100) * WIDE - left - w / 2) < (wide / 200) * WIDE + w / 2 && Math.abs((y / 100) * HIGH - top - h / 2) < (high / 200) * HIGH + h / 2

// Bring a region's lights up to date. `cities` is what the map shows now, and
// `stageOf` how each one stands. While that is unknown a city waits in the dark
// rather than light up and go out again. `raisedIn` lists the districts it raised.
// `follies` and `wonders` stand in the region too, and light whatever the cities do.
// `hidden` is where landmarks hide the city lights behind them.
export function lightCities(layer, game, cities, { stageOf, raisedIn = () => [], follies = [], wonders = [], veils = [], hidden = [], reduced = false }) {
  const plot = (name) => {
    const old = [...layer.children].find((el) => el.dataset.plot === name)
    if (old) return old
    const el = document.createElement('span')
    el.dataset.plot = name
    layer.append(el)
    return el
  }
  const shiningFollies = new Set(follies.map((f) => 'folly-' + f.id))
  const shiningWonders = new Set(wonders.map((w) => 'wonder-' + w.id))
  for (const el of layer.children) {
    if (el.dataset.plot?.startsWith('folly-') && !shiningFollies.has(el.dataset.plot)) lightFolly(el, game, null, { reduced })
    if (el.dataset.plot?.startsWith('wonder-') && !shiningWonders.has(el.dataset.plot)) lightFolly(el, game, null, { reduced })
  }
  return Promise.all([
    ...cities.map((city, index) =>
      lightCity(plot('city-' + index), game, city, index, { stage: city.id && stageOf(city.id), raisedIn, veils: [...veils, ...hidden], reduced })),
    ...follies.map((folly) => lightFolly(plot('folly-' + folly.id), game, folly, { veils, reduced })),
    ...wonders.map((wonder) => lightFolly(plot('wonder-' + wonder.id), game, wonder, { veils, reduced })),
  ])
}

// A folly's lamps, and the water or the rock they fall on. Its `parts` are drawn
// from back to front, and `moving` holds the lamps that travel. Without a folly
// the plot goes dark.
async function lightFolly(plot, game, folly, { veils = [], reduced }) {
  const box = folly && boxOf([], [], folly.parts)
  const over = folly ? veils.filter(reaches(box)) : []
  const key = folly ? JSON.stringify([game.region, folly, over]) : ''
  if ((plot.dataset.drawn || '') === key) return
  plot.dataset.drawn = key
  if (!folly) return relight(plot, [], reduced)
  const [ground, raised] = await Promise.all([
    picture(`art/${land(game.region)}.webp`),
    Promise.all(folly.parts.map(async (p) => ({ ...p, picture: await picture(p.sheet), shines: await picture(p.lights) }))),
  ]).catch(() => [])
  if (plot.dataset.drawn !== key) return
  if (!ground) return void (plot.dataset.drawn = '')
  const still = paint({ pieces: [], ground, raised, lamps: [], box, shows: () => true, keep: 1, veils: over.map((veil) => veilOver(veil)) })
  relight(plot, [still, ...elements(folly.moving || '')].map((el) => [el, 0]), reduced)
}

const settling = new WeakMap()

async function lightCity(plot, game, { id, n, from, since, festival }, index, { stage, raisedIn, veils, reduced }) {
  const keep = share[stage] ?? 0
  const place = keep && (n || festival) ? site(game, id) : null
  const { pieces, lamps, lanterns } = place ? shining(place, n, { festival }) : { pieces: [], lamps: [], lanterns: '' }
  const districts = place ? raisedIn(id) : []
  const box = boxOf(pieces, lamps.map((l) => l.spot), districts)
  const over = veils.filter(reaches(box))
  const key = stage ? JSON.stringify([id, n, festival, stage, over, districts.map((d) => [d.sheet, d.lights, d.cell, d.box])]) : ''
  if ((plot.dataset.drawn || '') === key) return
  clearTimeout(settling.get(plot))
  settling.delete(plot)
  const was = plot.dataset.id === id ? plot.dataset.stage : ''
  Object.assign(plot.dataset, { drawn: key, id: id || '', stage: stage || '' })
  const fresh = []
  let settle
  if (place) {
    const urls = [`art/${land(place.region)}.webp`, ...(pieces.length ? [sheetOf(place), lightSheetOf(place)] : [])]
    const [[ground, sheet, lights], raised] = await Promise.all([
      Promise.all(urls.map(picture)),
      Promise.all(districts.map(async (d) => ({ ...d, picture: await picture(d.sheet), shines: d.lights && (await picture(d.lights)) }))),
    ]).catch(() => [[]])
    // The city may have changed again while its lights were loading.
    if (plot.dataset.drawn !== key) return
    // A picture is missing, so try again the next time the map is drawn.
    if (!ground) return void (plot.dataset.drawn = '')
    const burning = lamps.filter((l) => order(l.n, index) < keep)
    const light = (shows, delay, occludes = () => true) => {
      const spots = burning.filter((l) => shows(l.at))
      const canvas =
        spots.length || pieces.some((p) => shows(p[0]))
          ? paint({ pieces, sheet, lights, ground, raised, lamps: spots.map((l) => l.spot), box, shows, occludes, keep, veils: over.map((veil) => veilOver(veil)) })
          : null
      if (canvas) fresh.push([canvas, delay])
      spots.forEach((l) => {
        const [el] = elements(l.html)
        el.classList.toggle('flickering', l.n % 4 === 0)
        fresh.push([el, delay])
      })
      return canvas
    }
    const wait = was === 'misted' || was === 'fading' ? PARTING : 0
    const riseWait = from < n ? Math.max(0, WALLS + (n - from > 1 ? 1.9 : 0) - since) : 0
    const rising = from < n && !reduced && riseWait > wait
    // New districts are dark until their walls are up, and do not hide existing windows early.
    if (from < n) light((at) => at > from, riseWait)
    const oldCanvas = light((at) => at <= from, wait, rising ? (at) => at <= from : () => true)
    elements(lanterns).forEach((el, k) => order(k, index) < keep && fresh.push([el, wait]))
    if (rising && oldCanvas) {
      const oldSpots = burning.filter((l) => l.at <= from).map((l) => l.spot)
      settle = () => {
        settling.set(
          plot,
          setTimeout(() => {
            settling.delete(plot)
            if (plot.dataset.drawn !== key) return
            const settled = paint({ pieces, sheet, lights, ground, raised, lamps: oldSpots, box, shows: (at) => at <= from, keep, veils: over.map((veil) => veilOver(veil)) })
            settled.classList.add('kindling')
            settled.style.setProperty('--wait', '0s')
            plot.append(settled)
            oldCanvas.classList.add('dying')
            setTimeout(() => oldCanvas.remove(), 1500)
          }, Math.round(riseWait * 1000)),
        )
      }
    }
  }
  relight(plot, fresh, reduced)
  settle?.()
}

// The old lights die down as the new ones come up.
function relight(plot, fresh, reduced) {
  for (const el of plot.querySelectorAll(':not(.dying)')) {
    if (reduced) el.remove()
    else {
      el.classList.add('dying')
      setTimeout(() => el.remove(), 1500)
    }
  }
  for (const [el, delay] of fresh) {
    if (!reduced) el.classList.add('kindling')
    el.style.setProperty('--wait', delay.toFixed(2) + 's')
    plot.append(el)
  }
}

// ---------------------------------------------------------------- The Athenaeum

// An Estate's picture leaves this much room around the building for its glow.
const ROOM = 48
// Pixels of the garden behind each pixel of a building, at the usual sizes.
const GRASS = 0.9
const art = (name) => `art/realms/${name}.webp`
const bare = (plot) => {
  if (!plot) return
  plot.replaceChildren()
  delete plot.dataset.drawn
  delete plot.dataset.of
}
// Morning takes every light down.
export function clearLights(layer, plots = []) {
  for (const el of layer.children) {
    clearTimeout(settling.get(el))
    settling.delete(el)
  }
  layer.replaceChildren()
  plots.forEach(bare)
}

// Bring the garden's lights up to date. The hall and the bridges lie on `layer`,
// and so does the light each Estate throws on the grass. Its own windows belong
// to its building, in `plots`, because an Estate in front hides them.
// `estates` holds what each pad shows: nothing, or an Estate's stage of building
// and how it stands.
export function lightGarden(layer, plots, estates, { veils = [], reduced = false }) {
  // An empty plate holds each building's light at the height of the building.
  if (!layer.firstChild)
    layer.innerHTML =
      '<span></span>' +
      realms.athenaeum.sites
        .map(([x, y]) => `<span class="site estateSite ${y > 78 ? 'low' : ''}" style="left:${x}%;top:${y}%"><span class="plate"></span><span class="estateBuilding"></span></span>`)
        .join('')
  const [hall, ...sites] = layer.children
  return Promise.all([
    lightHall(hall, veils, reduced),
    ...estates.map((estate, n) => lightEstate(sites[n].lastElementChild, plots[n], estate, veils, reduced)),
  ])
}

async function lightHall(plot, veils, reduced) {
  const key = JSON.stringify(veils)
  if (plot.dataset.drawn === key) return
  plot.dataset.drawn = key
  const { art: name, lights } = realms.athenaeum
  const [ground, sheet] = await Promise.all([art(name), art(name + '-lights')].map(picture)).catch(() => [])
  if (plot.dataset.drawn !== key) return
  if (!ground) return void (plot.dataset.drawn = '')
  const size = [ground.width, ground.height]
  const fresh = lights.map((frame) => {
    const box = frame.map((v, k) => Math.round((v / 100) * size[k % 2]))
    const [left, top, w, h] = box
    const cores = board(w, h)
    cores.drawImage(sheet, -left, -top)
    const lit = lamplit(cores, (g) => g.drawImage(ground, -left, -top))
    lit.drawImage(cores.canvas, 0, 0)
    withOp(lit, 'destination-out', () => veils.forEach((veil) => veilOver(veil, size)(lit, left, top)))
    return [lay(lit, box, size), 0]
  })
  relight(plot, fresh, reduced)
}

async function lightEstate(ground, plot, estate, veils, reduced) {
  if (!estate || !plot) return [plot, ground].forEach(bare)
  const { id, tier, stage, at } = estate
  const shown = JSON.stringify([id, tier])
  // Another building's windows can't linger on this one.
  if (plot.dataset.of !== shown) [plot, ground].forEach(bare)
  plot.dataset.of = shown
  const keep = share[stage] ?? 0
  const near = veils.filter(([vx, vy, vw, vh]) => Math.abs(vx - at[0]) < vw / 2 + 12 && Math.abs(vy - at[1]) < vh / 2 + 18)
  const key = keep ? shown + stage + (near.length ? JSON.stringify(near) : '') : ''
  if ((plot.dataset.drawn || '') === key) return
  plot.dataset.drawn = key
  if (!keep) return [plot, ground].forEach((spot) => relight(spot, [], reduced))
  const { art: garden, stages, lamps } = realms.athenaeum
  const urls = [garden, stages[tier], stages[tier] + '-lights'].map(art)
  const [painting, building, sheet] = await Promise.all(urls.map(picture)).catch(() => [])
  if (plot.dataset.drawn !== key) return
  if (!painting) return void (plot.dataset.drawn = '')
  const side = building.width
  const whole = side + 2 * ROOM
  const cores = board(whole, whole)
  // The lamps that burn longest are listed first.
  const kept = keep < 1 ? lamps[tier].slice(0, Math.max(1, Math.floor(lamps[tier].length * keep))) : [[0, 0, 100, 100]]
  for (const lamp of kept) {
    const [x, y, w, h] = lamp.map((v) => (v / 100) * side)
    cores.drawImage(sheet, x, y, w, h, ROOM + x, ROOM + y, w, h)
  }
  const walls = lamplit(cores, (g) => g.drawImage(building, ROOM, ROOM))
  walls.drawImage(cores.canvas, 0, 0)
  const windows = board(side, side)
  windows.drawImage(building, 0, 0)
  withOp(windows, 'source-in', () => windows.drawImage(walls.canvas, -ROOM, -ROOM))
  relight(plot, [[windows.canvas, 0]], reduced)
  const grass = board(whole, whole)
  const across = whole * GRASS
  const left = (at[0] / 100) * painting.width - across / 2
  const top = (at[1] / 100) * painting.height - (side + ROOM) * GRASS
  grass.drawImage(painting, left, top, across, across, 0, 0, whole, whole)
  const soft = halves(grass.canvas, 4).at(-1)
  const pool = lamplit(cores, (g) => g.drawImage(soft, 0, 0, whole, whole))
  if (near.length) {
    const scaleX = whole / Math.max(1, across)
    withOp(pool, 'destination-out', () => {
      for (const [vx, vy, vw, vh, thick = 1] of near) {
        const cx = ((vx / 100) * painting.width - left) * scaleX
        const cy = ((vy / 100) * painting.height - top) * scaleX
        const rx = ((vw / 200) * painting.width) * scaleX
        const ry = ((vh / 200) * painting.height) * scaleX
        const fade = pool.createRadialGradient(0, 0, 0, 0, 0, 1)
        fade.addColorStop(0.48, `rgb(0 0 0 / ${thick})`)
        fade.addColorStop(1, 'rgb(0 0 0 / 0)')
        pool.save()
        pool.translate(cx, cy)
        pool.scale(rx, ry)
        pool.fillStyle = fade
        pool.fillRect(-1, -1, 2, 2)
        pool.restore()
      }
    })
  }
  if (ground.style?.setProperty) ground.style.setProperty('--tier', String(tier))
  relight(ground, [[pool.canvas, 0]], reduced)
}
