// Feet on the 1672 × 941 town paintings. The grass stops at the coping of
// the retaining wall. Keep the wings below it and leave the stairs visible.
import { maps, numeral, standing, wonders } from './game.mjs'
import { sceneryFor } from './world.mjs'
import { look, plinths } from './wonders.mjs'

// Upper lawn, lower building pads, then five distant ridges from west to
// east. A ridge belongs to a particular ground even if its neighbors are empty.
const settings = {
  town:    [282, 378, [[348, 87], [525, 122], [660, 144], [1105, 113], [1302, 114]]],
  skyport: [281, 377, [[352, 137], [543, 114], [665, 116], [1127, 118], [1244, 111]]],
  citadel: [278, 374, [[343, 98], [523, 127], [690, 134], [1092, 114], [1278, 109]]],
  lemon:   [280, 374, [[380, 137], [513, 124], [666, 143], [1194, 82], [1295, 122]]],
  blossom: [281, 376, [[350, 100], [469, 135], [656, 153], [1031, 97], [1229, 140]]],
  harbor:  [279, 371, [[328, 134], [434, 123], [529, 96], [1203, 111], [1351, 137]]],
}

export function terrace(place) {
  const [lawn, pad, ridges] = settings[sceneryFor(place)] || settings.town
  return { lawn, pad, ridges }
}

// Resolve the player's choice and the last construction course they actually
// saw on the map once per town refresh. Never advance an unveiling here.
export function skyline(game, place) {
  if (!game.built) return []
  const map = maps[place.region]
  const grounds = [...map.grounds].sort((a, b) => a.at[0] - b.at[0])
  const { ridges } = terrace(place)
  return [...standing(game, place.region)].map(([index, ground]) => {
    const [x, y] = ridges[grounds.indexOf(ground)]
    const type = index % wonders.length
    const { rank, rising, row, left } = look(game, index)
    const works = rising && (!rank || row === 2)
    const name = wonders[type].name + ' at ' + ground.name
    const detail = rising ? left + (left === 1 ? ' task' : ' tasks') + ' to go' : 'Rank ' + numeral(rank)
    return {
      index, type, x, y, size: 58 + ground.at[1] * 0.28,
      sheet: works ? 'works' : map.wonderSheet, row: works ? row : 0,
      label: name + ' · ' + detail,
    }
  })
}

export function drawSkyline(ctx, images, sites, hits, night) {
  for (const site of sites) {
    const { x, y, sheet, type, size, row, label } = site
    const image = images[sheet]
    if (!image) continue
    const side = image.width / 3
    const [center, span, bottom] = plinths[sheet][type]
    const w = size * plinths.wonders[type][1] / span
    ctx.save()
    ctx.globalAlpha = night ? 0.98 : 0.93
    contact(ctx, x, y, w * span)
    ctx.drawImage(image, side * type, side * row, side, side, x - center * w, y - bottom * w, w, w)
    ctx.restore()
    hits.push({ kind: 'wonder', x, y: y - w * (sheet === 'works' && !row ? 0.15 : 0.4), r: w * 0.43, label })
  }
}

// A close contact shadow and diffuse shade cast to the right. Fade both
// into the existing grass or paving instead of leaving a hard oval edge.
export function contact(ctx, x, y, width) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(width, width * 0.21)
  const shade = ctx.createRadialGradient(0, -0.32, 0, 0.065, -0.32, 0.64)
  shade.addColorStop(0, '#23192999')
  shade.addColorStop(0.58, '#2d203560')
  shade.addColorStop(1, '#39291900')
  ctx.fillStyle = shade
  ctx.fillRect(-0.6, -1, 1.32, 1.36)
  ctx.restore()
}

// Bottom of the visible paint in 512-pixel cells, including the different
// transparent margins around the wards, trade goods and two rows of spires.
const feet = {
  wards: [462, 470, 463, 448, 449, 466],
  spires: [484, 480, 484, 484, 494, 496],
  towers: [485, 484, 485, 485, 485, 483],
  terraces: [480, 478, 479, 479, 479, 478],
  cottages: [479, 480, 479, 479, 480, 479],
  cargo: [461, 465, 437, 478, 458, 470],
  errands: [480, 480, 472, 484, 478, 476],
  'calling-crownlands': [486, 486, 486, 486, 486, 486],
  'calling-skyreach': [486, 486, 486, 486, 486, 486],
  'calling-coast': [486, 486, 486, 486, 486, 486],
}

export function foot(sheet, tile) {
  // Row-1 spires extend 15 px above y=512 while y=492..496 is empty, so row 0
  // slices [0, 494] and row 1 slices [495, 1024] with zero finial cropping.
  if (sheet === 'spires') return tile < 3 ? feet.spires[tile] / 494 : (feet.spires[tile] + 17) / 529
  // The hoist needs to line up with the pulley, and vessels use their waterline.
  if (sheet === 'guild' || (sheet === 'cargo' && tile === 5)) return 0.94
  return (feet[sheet]?.[tile] ?? 480) / 512
}
