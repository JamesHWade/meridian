// When evening falls, the cities light their lamps. Each site has a second
// sheet laid out like its districts, holding only the windows, doors, fires and
// lanterns. A city's lights are drawn once onto one still picture, above the
// evening wash, with every district hiding the lights behind it. So nothing
// shines through a wall, and moving the map costs no more than moving a picture.

import { land, lightSheetOf, sheetOf, shining, site } from './cities.mjs'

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

// Halve a picture again and again, then add the copies back up. The sum is a
// soft glow, wide around many lights and small around one.
function glowOf(source) {
  const steps = [source.canvas]
  for (let k = 0; k < 5; k++) {
    const last = steps.at(-1)
    const next = board(last.width / 2, last.height / 2)
    next.drawImage(last, 0, 0, next.canvas.width, next.canvas.height)
    steps.push(next.canvas)
  }
  for (let k = steps.length - 2; k > 0; k--) {
    const g = steps[k].getContext('2d')
    g.globalAlpha = 0.86
    withOp(g, 'lighter', () => g.drawImage(steps[k + 1], 0, 0, g.canvas.width, g.canvas.height))
  }
  const glow = board(source.canvas.width, source.canvas.height)
  glow.drawImage(steps[1], 0, 0, glow.canvas.width, glow.canvas.height)
  return glow
}

// One still picture of the lights that `shows` keeps, and what they fall on.
function paint({ pieces, sheet, lights, ground, lamps, box: [left, top, w, h], shows, keep, veils }) {
  const each = (draw) => pieces.forEach((p) => draw(p, p[6], p[7], p[4], p[5], p[2] - left, p[3] - top, p[4], p[5]))
  const cores = board(w, h)
  each((p, ...at) => {
    withOp(cores, 'destination-out', () => cores.drawImage(sheet, ...at))
    if (shows(p[0])) cores.drawImage(lights, ...at)
  })
  // Lamps go out a street corner at a time.
  if (keep < 1)
    withOp(cores, 'destination-out', () => {
      for (let y = 0; y < h; y += 13) for (let x = 0; x < w; x += 13) if (order(x + left, y + top) >= keep) cores.fillRect(x, y, 13, 13)
    })
  for (const [x, y] of lamps) {
    cores.fillStyle = '#ffe9b0'
    cores.beginPath()
    cores.arc((x / 100) * WIDE - left, (y / 100) * HIGH - top, 1.6, 0, 7)
    cores.fill()
  }
  const glow = glowOf(cores)
  // The painting as it looks by lamplight, wherever the glow reaches it.
  const lit = board(w, h)
  lit.drawImage(ground, -left, -top)
  each((p, ...at) => lit.drawImage(sheet, ...at))
  withOp(lit, 'multiply', () => {
    lit.fillStyle = FIRE
    lit.fillRect(0, 0, w, h)
  })
  withOp(lit, 'destination-in', () => lit.drawImage(glow.canvas, 0, 0))
  lit.drawImage(cores.canvas, 0, 0)
  withOp(lit, 'destination-out', () => veils.forEach((veil) => veil(lit, left, top)))
  const { canvas } = lit
  canvas.style.cssText = `left:${(left / WIDE) * 100}%;top:${(top / HIGH) * 100}%;width:${(w / WIDE) * 100}%;height:${(h / HIGH) * 100}%`
  return canvas
}

// Light fades out toward the edge of anything that lies over the city.
const veilOver = ([x, y, wide, high, thick = 1]) => (g, left, top) => {
  const [cx, cy, rx, ry] = [(x / 100) * WIDE - left, (y / 100) * HIGH - top, (wide / 200) * WIDE, (high / 200) * HIGH]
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

function boxOf(pieces, lamps) {
  const across = [...pieces.flatMap((p) => [p[2], p[2] + p[4]]), ...lamps.map(([x]) => (x / 100) * WIDE)]
  const down = [...pieces.flatMap((p) => [p[3], p[3] + p[5]]), ...lamps.map(([, y]) => (y / 100) * HIGH)]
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
// rather than light up and go out again.
export function lightCities(layer, game, cities, { stageOf, veils = [], reduced = false }) {
  while (layer.children.length < cities.length) layer.append(document.createElement('span'))
  return Promise.all(cities.map((city, index) => lightCity(layer.children[index], game, city, index, { stage: city.id && stageOf(city.id), veils, reduced })))
}

async function lightCity(plot, game, { id, n, from, since, festival }, index, { stage, veils, reduced }) {
  const keep = share[stage] ?? 0
  const place = keep && (n || festival) ? site(game, id) : null
  const { pieces, lamps, lanterns } = place ? shining(place, n, { festival }) : { pieces: [], lamps: [], lanterns: '' }
  const box = boxOf(pieces, lamps.map((l) => l.spot))
  const over = veils.filter(reaches(box))
  const key = stage ? JSON.stringify([id, n, festival, stage, over]) : ''
  if ((plot.dataset.drawn || '') === key) return
  const was = plot.dataset.id === id ? plot.dataset.stage : ''
  Object.assign(plot.dataset, { drawn: key, id: id || '', stage: stage || '' })
  const fresh = []
  if (place) {
    const urls = [`art/${land(place.region)}.webp`, ...(pieces.length ? [sheetOf(place), lightSheetOf(place)] : [])]
    const [ground, sheet, lights] = await Promise.all(urls.map(picture)).catch(() => [])
    // The city may have changed again while its lights were loading.
    if (plot.dataset.drawn !== key) return
    // A picture is missing, so try again the next time the map is drawn.
    if (!ground) return void (plot.dataset.drawn = '')
    const burning = lamps.filter((l) => order(l.n, index) < keep)
    const light = (shows, delay) => {
      const spots = burning.filter((l) => shows(l.at))
      if (spots.length || pieces.some((p) => shows(p[0])))
        fresh.push([paint({ pieces, sheet, lights, ground, lamps: spots.map((l) => l.spot), box, shows, keep, veils: over.map(veilOver) }), delay])
      spots.forEach((l) => {
        const [el] = elements(l.html)
        el.classList.toggle('flickering', l.n % 4 === 0)
        fresh.push([el, delay])
      })
    }
    const wait = was === 'misted' || was === 'fading' ? PARTING : 0
    // New districts are dark until their walls are up.
    if (from < n) light((at) => at > from, Math.max(0, WALLS + (n - from > 1 ? 1.9 : 0) - since))
    light((at) => at <= from, wait)
    elements(lanterns).forEach((el, k) => order(k, index) < keep && fresh.push([el, wait]))
  }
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
