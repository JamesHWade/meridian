import { maps } from './game.mjs'

// Coordinates are in the painting, not the viewport. Each plot names the
// local roof style and the foundations of the keep, two suburbs and traffic.
// The last number of a foundation is its width as a percentage of the map.
const plots = [
  [
    [0, [51.5, 44.7, 19], [39.3, 43.3, 10.5], [64, 43.6, 10], [61.7, 25.5, 7.8]],
    [1, [20.4, 24.1, 10.3], [13.8, 27, 7.6], [27.1, 26, 8.2], [29.3, 18, 5.5]],
    [2, [80.7, 23.5, 11], [72.4, 26, 8.2], [88.3, 24, 8], [69, 17.5, 6.6]],
    [3, [20.9, 55.3, 10.2], [13.6, 56.7, 8.6], [27.9, 54.2, 8.4], [10.5, 44, 5.4]],
    [4, [88, 52.4, 14.3], [81.5, 54, 9], [94.8, 53.5, 8.6], [80.7, 40.7, 9.4]],
    [5, [58.6, 79, 11.5], [51, 81.4, 8.6], [65, 82, 9], [42.6, 85.4, 8.5]],
  ],
  [
    [1, [50, 38.6, 16], [37.9, 38.9, 10.7], [62.5, 39.6, 10.7], [61.9, 23.5, 7.4]],
    [2, [20.6, 22.3, 10.7], [14.4, 23.6, 7.1], [25.9, 24.6, 7.5], [31, 17.5, 7]],
    [0, [81.7, 20.8, 9.8], [74.1, 21, 7.9], [88.7, 20, 8.2], [68, 18, 6]],
    [3, [19.8, 54.7, 10.3], [11.8, 56.1, 8.7], [26.1, 55, 7.5], [30, 46, 6]],
    [0, [88.4, 52.6, 11.3], [80.7, 56, 8.7], [94.5, 53.3, 8.3], [77, 45, 6]],
    [5, [54.4, 76, 12.8], [47.2, 79.8, 9], [61.8, 81.2, 9], [71, 88, 8.4]],
  ],
  [
    [1, [51.4, 39.9, 16.6], [39, 45, 11.2], [63.1, 42.4, 10.4], [62.3, 27.2, 7.8]],
    [1, [21.6, 21.5, 10.8], [13.1, 22.9, 8.5], [27.8, 23.5, 8], [30, 16, 6.4]],
    [5, [78, 21, 10.9], [71.3, 23.8, 8.4], [86.5, 23.5, 9.6], [92, 34.2, 7]],
    [0, [17.1, 51.3, 11.4], [10.2, 52.5, 8.8], [24, 53, 8.2], [27.8, 42, 5.6]],
    [1, [89.3, 48.8, 12.2], [80.6, 52.4, 8.7], [95.3, 52, 8.1], [75.7, 42, 7]],
    [3, [56.1, 77.8, 10.6], [48, 79.4, 8.2], [63.7, 79.2, 8.7], [71.2, 87.6, 8]],
  ],
]
const towers = [
  'Celestial Palace',
  'Star Academy',
  'Lion Keep',
  'Clock Hall',
  'Lantern Temple',
  'Sun Beacon',
]
const boroughs = [
  'Jade Quarter',
  'Scholars’ Court',
  'The Ramparts',
  'Market Square',
  'Cherry Gardens',
  'Old Quay',
]
const vehicles = ['Skyship', 'Festival balloon', 'Dragon kite', 'Treasure fleet']
const traffic = [0, 1, 0, 1, 2, 3]
const festivals = ['Festival of lights', 'Balloon carnival', 'Festival of stars', 'Flight of dragons']
const festival = (n) => festivals[(Math.floor(n / 12) - 3) % festivals.length]

export function site(game, id) {
  const n = game.pins.flat().indexOf(id)
  // A project in the ledger can be previewed before it is pinned.
  const slot = n < 0 ? [...id].reduce((a, c) => a + c.codePointAt(0), 0) % 6 : n % 6
  const region = n < 0 ? 0 : Math.floor(n / 6)
  const [style, keep, west, east, lane] = plots[region][slot]
  return {
    region,
    slot,
    style,
    keep,
    west,
    east,
    lane,
    ship: slot === 5 ? 3 : traffic[style],
    pinned: n >= 0,
  }
}

export function milestones({ style, ship }) {
  return [
    [1, 'First cottages'],
    [3, boroughs[style]],
    [6, 'East Quarter'],
    [9, vehicles[ship]],
    [12, towers[style]],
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
    const h = sheet === 'wards' ? 1.43 : 1.62
    parts.push(
      `<span class="addition ${cls} ${arrive ? 'rising' : ''}" data-piece="${key}" style="left:${cx}%;top:${cy}%;width:${size}%;height:${size * h}%;--delay:${wait}s"><b class="${sheet} piece${index}" style="background-position:${(index % 3) * 50}% ${index >= 3 ? 100 : 0}%"></b></span>`,
    )
  }
  // Little roof clusters grow into wards, then frame the central monument.
  const rise = (start, end) => Math.min(1, Math.max(0, (n - start) / (end - start)))
  if (n < 3) add('cottage', 1, 'guild', 4, west, n === 1 ? 0.55 : 0.73)
  if (n < 6) add('terrace', 4, 'guild', style === 3 ? 5 : 4, east, n === 4 ? 0.59 : 0.8, 'mirrored')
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
    'wards',
    style,
    [x + w * 0.53, y - 2, w * 0.68],
    0.78 + 0.22 * rise(24, 36),
    'mirrored',
  )
  add('tower', 12, 'spires', style, keep, 0.82 + 0.18 * rise(12, 27), 'tower')
  add(
    'gardens',
    18,
    'wards',
    style === 4 ? 4 : style === 5 ? 5 : 1,
    [x - w * 0.45, y + 2.7, w * 0.54],
    0.75 + 0.25 * rise(18, 33),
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
