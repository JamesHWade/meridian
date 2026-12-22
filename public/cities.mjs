import { maps, styles, vehicles, festivals } from './world.mjs'

const festival = (n) => festivals[(Math.floor(n / 12) - 3) % festivals.length]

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
    keep,
    west,
    east,
    lane,
    ship: slot === 5 ? 3 : styles[style].traffic,
    pinned: n >= 0,
  }
}

export function milestones({ style, ship }) {
  return [
    [1, 'First cottages'],
    [3, styles[style].borough],
    [6, 'East Quarter'],
    [9, vehicles[ship]],
    [12, styles[style].tower],
    [18, 'Garden terraces'],
    [24, 'Guild towers'],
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

// Generate the same skyline for the world and the scrubber. The only
// input that changes is the number of credited completions for this city.
export function buildings(place, n, from = n, delay = 0) {
  if (!n) return ''
  const { keep, west, east, lane, style, ship } = place
  const [x, y, w] = keep
  const parts = []
  const add = (key, at, sheet, index, [cx, cy, width], scale = 1, cls = '') => {
    if (n < at) return
    const size = width * scale
    const arrive = at > from && n > from
    const wait = arrive ? delay + Math.min(1.9, (1.75 * (at - from - 1)) / Math.max(1, n - from - 1)) : 0
    const h = sheet === 'wards' || sheet === 'terraces' || sheet === 'cottages' ? 1.43 : 1.62
    parts.push(
      `<span class="addition ${cls} ${arrive ? 'rising' : ''}" data-piece="${key}" style="left:${cx}%;top:${cy}%;width:${size}%;height:${size * h}%;--delay:${wait}s"><b class="${sheet} piece${index}" style="background-position:${(index % 3) * 50}% ${index >= 3 ? 100 : 0}%"></b></span>`,
    )
  }
  // Little roof clusters grow into wards, then frame the central monument.
  const rise = (start, end) => Math.min(1, Math.max(0, (n - start) / (end - start)))
  if (n < 3) add('cottage', 1, 'cottages', style, west, n === 1 ? 0.62 : 0.8)
  if (n < 6)
    add(
      'terrace',
      4,
      style === 3 ? 'guild' : 'cottages',
      style === 3 ? 5 : style,
      east,
      n === 4 ? 0.64 : 0.84,
      'mirrored',
    )
  add('west', 3, 'wards', style, west, 0.8 + 0.2 * rise(3, 12))
  add(
    'east',
    6,
    'wards',
    style === 4 ? 4 : style === 5 ? 5 : 3,
    east,
    0.77 + 0.23 * rise(6, 15),
    'mirrored',
  )
  add(
    'wings',
    24,
    'towers',
    style,
    [x + w * 0.53, y - 2, w * 0.68],
    0.78 + 0.22 * rise(24, 36),
    'mirrored',
  )
  add('tower', 12, 'spires', style, keep, 0.82 + 0.18 * rise(12, 27), 'tower')
  add(
    'gardens',
    18,
    'terraces',
    style,
    [x - w * 0.45, y + 2.7, w * 0.56],
    0.76 + 0.24 * rise(18, 33),
  )
  add('ship', 9, 'guild', ship, lane, 0.87 + 0.13 * rise(9, 19), ship === 3 ? 'sails' : 'flies')
  if (n >= 36) {
    const theme = (Math.floor(n / 12) - 3) % 4
    const lights = 5 + (n % 12)
    const sign = lane[0] > x ? -1 : 1
    if (theme === 1 || theme === 3)
      add(
        'parade',
        n - (n % 12),
        'guild',
        theme === 1 ? 1 : 2,
        [x + sign * w * 0.64, y - w * 0.95, w * 0.46],
        1,
        'flies',
      )
    parts.push(
      `<span class="lamplight" style="left:${x}%;top:${y}%;width:${w * 1.9}%;height:${w * 2}%"></span>`,
    )
    for (let k = 0; k < lights; k++) {
      const dx = (k % 2 ? -1 : 1) * (0.28 + 0.17 * (k % 4) + 0.1 * Math.sin(k * 1.77))
      parts.push(
        `<span class="skyLight ${theme === 2 ? 'starLight' : ''}" style="left:${x + dx * w}%;top:${y - w * (0.98 + Math.sin(k * 7) * 0.36)}%;--start:${-k * 0.73}s;--tone:${[0, 325, 170, 25][theme]}deg"></span>`,
      )
    }
  }
  return parts.join('')
}

// Use a tighter crop for a small hillside town than for the capital.
// Keep the camera fixed while scrubbing so the work itself is the change.
export function vista(place, n, from = n) {
  const {
    keep: [x, y, w],
    region,
    slot,
  } = place
  const span = slot === 0 ? 50 : slot === 4 || slot === 5 ? 40 : 35
  const cx = Math.min(100 - span / 2, Math.max(span / 2, x))
  const cy = Math.max(span * 0.44, Math.min(100 - span * 0.44, y - w * 0.64))
  return `<span class="vista" aria-hidden="true"><span class="panorama" style="width:${10000 / span}%;left:${50 - (100 * cx) / span}%;transform:translateY(-${cy}%);background-image:url(art/${maps[region].art}.webp)"><span class="structures">${buildings(place, n, from)}</span></span></span>`
}
