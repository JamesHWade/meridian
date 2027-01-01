import takes from './takes.json' with { type: 'json' }
import { captions } from './captions.mjs'
import { pen, gold, pale, ink, aqua, tau, noise, cycle, rise } from './engraving.mjs'
import { founding } from './founding.mjs'
import { golden } from './golden.mjs'
import { lanterns } from './lanterns.mjs'
import { sails } from './sails.mjs'
import { stars } from './stars.mjs'
import { legends } from './legends.mjs'

export const scenes = { ...founding, ...golden, ...lanterns, ...sails, ...stars, ...legends }
const beat = 6
export const duration = 5 * beat

// Choose a legible instant within each six-second cutaway. These exceptions
// catch short actions such as the clock releasing or the water leaving the mesh.
const stills = {
  'ammonia-from-air': [3.55, 3.7, 3.6],
  salt: [2.8, 3.0, 4.8],
  bronze: [1.6, 3, 4.5],
  iron: [2.8, 4, 5],
  glass: [2.2, 3.8, 4.6],
  'alkali-soap': [2.8, 3.0, 4.8],
  paper: [4.9, 3, 5],
  printing: [3.8, 2.8, 5.2],
  'mechanical-clock': [3.3, 3.78, 4.8],
  distillation: [3.2, 3.5, 5.2],
  'argand-lamp': [3.4, 3.2, 4.8],
  'steam-condenser': [2.2, 3.2, 4.8],
  'chlorine-bleaching': [4.8, 3, 3.8],
  'voltaic-pile': [3.2, 3.2, 4.8],
  'contact-sulfuric-acid': [2.3, 3, 5],
  superphosphate: [2.8, 2.6, 4],
  'submarine-telegraph': [3, 4, 1.5],
  'vulcanized-rubber': [2.7, 2.2, 4],
  'bromine-from-brine': [3.2, 3.2, 4.8],
  'hall-heroult-aluminum': [3.2, 3.0, 4.8],
  'solvay-soda': [3.2, 2.8, 4.8],
  'modern-catalysts': [2.8, 3, 3.2],
  'closed-loop-recycling': [3.5, 1, 4],
  'reverse-osmosis': [3.2, 3.0, 4.8],
  'lithium-ion': [2, 1.3, 2.4],
  photovoltaics: [2.8, 3.0, 4.8],
  'periodic-table': [5.2, 3, 4.9],
  'deep-tank-penicillin': [3.7, 3, 5],
}

// Each voice has its own pauses. Map the intervals between those pauses to
// the five equal beats on the drawing clock. Sound stays at its recorded speed.
export function shotAt(id, seconds, still = false) {
  const cuts = takes[id].cuts
  const time = Math.min(duration, Math.max(0, seconds))
  const index = cuts.filter((end) => time >= end).length
  const start = cuts[index - 1] ?? 0
  const end = cuts[index] ?? duration
  const offset = still
    ? index === 0
      ? 0
      : index === 4
        ? beat
        : (stills[id]?.[index - 1] ?? 4.6)
    : (beat * (time - start)) / (end - start)
  const t = beat * index + offset
  return { t, index, text: captions[id][index] }
}

// Positions of the light, fire, spray or steam on the original 16:9 paintings.
// Coordinates are in the same 600-wide space as the drawings.
const details = {
  salt: [375, 225, 'steam'],
  bronze: [178, 172, 'fire'],
  glass: [131, 192, 'fire'],
  iron: [173, 219, 'fire'],
  concrete: [390, 233, 'water'],
  'alkali-soap': [130, 227, 'steam'],
  paper: [389, 236, 'water'],
  printing: [213, 199],
  'mechanical-clock': [249, 159],
  distillation: [114, 272, 'fire'],
  'glass-lenses': [380, 229],
  'blast-furnace': [357, 62, 'fire'],
  'argand-lamp': [300, 165, 'fire'],
  oxygen: [340, 209, 'fire'],
  'soda-from-salt': [190, 224, 'fire'],
  'steam-condenser': [245, 130, 'steam'],
  'chlorine-bleaching': [316, 206],
  'voltaic-pile': [149, 148],
  'submarine-telegraph': [322, 134, 'water'],
  'contact-sulfuric-acid': [256, 111, 'steam'],
  'vulcanized-rubber': [210, 151],
  mauve: [381, 222],
  'bessemer-steel': [319, 114, 'fire'],
  superphosphate: [292, 124],
  'periodic-table': [186, 216],
  'bromine-from-brine': [93, 177, 'water'],
  'ammonia-from-air': [165, 165, 'steam'],
  'hall-heroult-aluminum': [276, 216, 'fire'],
  'solvay-soda': [329, 156, 'steam'],
  'deep-tank-penicillin': [343, 158],
  'modern-catalysts': [300, 235],
  'silicon-computing': [311, 218],
  'closed-loop-recycling': [389, 193, 'fire'],
  'reverse-osmosis': [80, 174, 'water'],
  'lithium-ion': [405, 200],
  photovoltaics: [236, 234],
}

function workshop(d, image, id, t, still = false) {
  const [x, y, effect] = details[id]
  const { ctx, glow, star, vapor, fade } = d
  if (still) {
    ctx.drawImage(image, 0, 0, 600, 337.5)
    return
  }
  const zoom = 1 + 0.24 * (t < 15 ? rise(t, -1, 9) : 1 - rise(t, 21, 31))
  ctx.save()
  ctx.translate(x * (1 - zoom), y * (1 - zoom))
  ctx.scale(zoom, zoom)
  ctx.drawImage(image, 0, 0, 600, 337.5)
  if (effect === 'steam') vapor(x, y, 48, 79, t, pale)
  if (effect === 'fire') glow(x, y, 62, '#ff9d27', 0.35 + 0.1 * Math.sin(t * 9) + 0.07 * Math.cos(t * 15))
  for (let i = 0; i < 27; i++) {
    const p = cycle(t * (effect === 'fire' ? 0.48 : 0.21) + noise(i))
    const a = Math.sin(Math.PI * p)
    const u = x + (noise(i + 32) - 0.5) * (effect === 'fire' ? 32 : 126) + Math.sin(i + t) * 5
    const v = effect === 'water' ? y + 29 * (noise(i + 75) - 0.5) : y + 13 - 86 * p
    fade(a * (effect ? 0.84 : 0.56), () => star(u, v, a * (effect === 'water' ? 2.3 : 1.35)))
  }
  ctx.restore()
}

function draftingTable(d, t) {
  const { ctx, oval, glow, line, at, star, box } = d
  box(0, 0, 600, 338, ink, null, 0)
  glow(292, 155, 336, '#267b7e', 0.52)
  for (let i = -10; i <= 10; i++) {
    const c = i % 4 ? '#88e4d416' : '#88e4d429'
    line([300 + i * 30, 0, 300 + i * 30, 338], c, 0.6)
    line([0, 169 + i * 30, 600, 169 + i * 30], c, 0.6)
  }
  for (const r of [144, 148, 204, 260]) oval(300, 169, r, r, null, '#c1dad22c', 0.7)
  for (let i = 0; i < 120; i++)
    at(300, 169, (tau * i) / 120, () => {
      line([0, 148, 0, i % 5 ? 151 : 157], '#efd38b70', 0.75)
    })
  for (let i = 0; i < 40; i++) {
    const x = noise(i) * 600,
      y = noise(i + 126) * 338
    glow(x, y, 4, aqua, 0.1 + 0.08 * Math.sin(i + t))
  }
  for (const x of [17, 583]) for (const y of [17, 320.5]) star(x, y, 4, gold)
  ctx.strokeStyle = '#e0b76c91'
  ctx.lineWidth = 0.8
  ctx.strokeRect(10, 10, 580, 317.5)
}

// A circular wipe moves between a painted workshop and the moving cutaway.
// Drawing is independent of playback, so the exact same frame can be printed.
export function drawFrame(ctx, image, id, seconds, still = false) {
  const { t } = shotAt(id, seconds, still)
  const open = rise(t, 5.3, 6.5) * (1 - rise(t, 23.5, 24.7))
  ctx.save()
  ctx.scale(ctx.canvas.width / 600, ctx.canvas.height / 337.5)
  ctx.lineCap = ctx.lineJoin = 'round'
  const d = pen(ctx)
  if (open < 1) workshop(d, image, id, t, still)
  if (open > 0) {
    ctx.save()
    const r = open * 350
    if (open < 1) {
      ctx.beginPath()
      ctx.arc(300, 169, r, 0, tau)
      ctx.clip()
    }
    draftingTable(d, t)
    // Clip cutaway art cleanly inside the gilded drafting frame border.
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(11, 11, 578, 315.5, 0)
    ctx.clip()
    scenes[id](d, Math.max(0, Math.min(18, t - beat)))
    ctx.restore()
    ctx.restore()
    const rim = Math.sin(Math.PI * open)
    if (open < 1 && rim > 0.01) d.fade(rim, () => d.oval(300, 169, r, r, null, gold, 3))
  }
  ctx.restore()
}
