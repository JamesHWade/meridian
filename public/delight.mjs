// Cozy civic commissions, Veiled Sea keepsakes, city personalization, and
// Chronicle drift-bottle memories. Everything here adds delight, atmosphere,
// and self-expression without ever paying fake gold or changing core balance.

import { record, earned } from './game.mjs'
import { dateOf } from './say.mjs'
import { islands } from './voyage.mjs'

export const SOUVENIRS = [
  {
    island: 1,
    id: 'rain',
    name: 'Rainfall Arch Keepsake',
    short: 'Gentle Rain',
    kind: 'weather',
    icon: 'cloud',
    description: 'Unlocks soft rain showers and raindrop ambience in any city or Focus Sanctuary.',
  },
  {
    island: 2,
    id: 'shells',
    name: 'Pearlstrand Conch',
    short: 'Seashell Fountain',
    kind: 'style',
    icon: 'sparkle',
    description: 'Adorns city plaza fountains with pearlescent coral arches and iridescent spray.',
  },
  {
    island: 3,
    id: 'stars',
    idMood: 'night',
    name: 'Starglass Astrolabe',
    short: 'Starlight Night',
    kind: 'mood',
    icon: 'moon',
    description: 'Unlocks Starlight Night lighting with constellation reflections in every bay.',
  },
  {
    island: 4,
    id: 'blossoms',
    name: 'Bloomwake Lantern',
    short: 'Blossom Drift',
    kind: 'weather',
    icon: 'lantern',
    description: 'Unlocks drifting cherry petals and floating sailor lanterns for any city.',
  },
  {
    island: 5,
    id: 'hearth',
    name: 'Emberhold Brazier',
    short: 'Harbor Braziers',
    kind: 'ambience',
    icon: 'sparkle',
    description: 'Lights warm glowing braziers along city quays and unlocks cozy hearth crackle.',
  },
  {
    island: 6,
    id: 'solstice',
    idMood: 'golden',
    name: 'Sunspire Prism',
    short: 'Golden Hour',
    kind: 'mood',
    icon: 'sun',
    description: 'Unlocks warm Golden Hour sunlight and sunlit dust motes across your cities.',
  },
]

export const COMMISSIONS = [
  {
    id: 'benches',
    name: 'Promenade Benches',
    cost: 12,
    category: 'plaza',
    placeable: true,
    summary: 'Carved timber benches and flower boxes where townsfolk pause to rest.',
  },
  {
    id: 'trees',
    name: 'Courtyard Blossom Trees',
    cost: 14,
    category: 'plaza',
    placeable: true,
    summary: 'Potted blossom and citrus trees in glazed terracotta urns framing the square.',
  },
  {
    id: 'lamps',
    name: 'Brass Harbor Lamps',
    cost: 15,
    category: 'plaza',
    summary: 'Warm seawall lanterns that shimmer on the bay at dusk and in mist.',
  },
  {
    id: 'cat',
    name: 'Harbor Cat Basket',
    cost: 15,
    category: 'companion',
    placeable: true,
    summary: 'A sleepy ginger cat adopts your seawall. Pet it for a purr.',
  },
  {
    id: 'sundial',
    name: 'Brass Sundial',
    cost: 18,
    category: 'plaza',
    placeable: true,
    summary: 'A gilded garden sundial whose shadow follows real sunlight overhead.',
  },
  {
    id: 'swans',
    name: 'Bay Swan Pair',
    cost: 18,
    category: 'companion',
    summary: 'Two white swans glide serenely across the turquoise harbor.',
  },
  {
    id: 'musician',
    name: 'Square Lute Player',
    cost: 20,
    category: 'plaza',
    placeable: true,
    summary: 'A strolling bard plays beside the compass rose. Tap for a melody.',
  },
  {
    id: 'monument',
    name: 'Guild Banner Walk',
    cost: 22,
    category: 'plaza',
    summary: 'Ceremonial banners and a brass civic plaque opening your City Scrapbook.',
  },
  {
    id: 'gazebo',
    name: 'Harbor Teahouse Gazebo',
    cost: 24,
    category: 'plaza',
    placeable: true,
    summary: 'A lantern-lit timber pavilion where townsfolk shelter and share tea.',
  },
  {
    id: 'festival',
    name: 'Host a Lantern Night',
    cost: 25,
    category: 'event',
    repeatable: true,
    summary: 'Throws a glowing twilight lantern festival in this city for the rest of this turn.',
  },
]

export const COMMISSION_MAP = new Map(COMMISSIONS.map((c) => [c.id, c]))

// Scenic unobstructed anchor pads for arranging commissioned plaza props.
export const PLAZA_SPOTS = [
  { id: 'west-quay', name: 'West Quay', x: 368, y: 604 },
  { id: 'west-promenade', name: 'West Promenade', x: 518, y: 600 },
  { id: 'west-plaza', name: 'West Compass', x: 642, y: 468 },
  { id: 'north-left', name: 'Terrace West', x: 758, y: 414 },
  { id: 'north-right', name: 'Terrace East', x: 916, y: 414 },
  { id: 'east-plaza', name: 'East Compass', x: 1030, y: 468 },
  { id: 'east-promenade', name: 'East Promenade', x: 1152, y: 600 },
  { id: 'east-quay', name: 'East Quay', x: 1304, y: 604 },
]
export const PLAZA_SPOT_MAP = new Map(PLAZA_SPOTS.map((s) => [s.id, s]))

export const DEFAULT_LAYOUT = {
  cat: 'west-quay',
  benches: 'west-promenade',
  trees: 'west-plaza',
  musician: 'north-left',
  sundial: 'north-right',
  gazebo: 'east-plaza',
}

export function propSpot(profile, propId) {
  const chosen = profile?.layout?.[propId]
  return PLAZA_SPOT_MAP.get(chosen) || PLAZA_SPOT_MAP.get(DEFAULT_LAYOUT[propId]) || PLAZA_SPOTS[0]
}

export const CUSTOM_WARES = [
  'Star charts',
  'Blown glass',
  'Instruments',
  'Sealed letters',
  'Saplings',
  'Printing blocks',
  'Silk',
  'Sailcloth',
  'Brass scales',
  'Miniatures',
  'Indigo',
  'Spices',
  'Porcelain',
  'Tea',
  'Wool',
  'Saffron',
  'Honey',
]

export const CUSTOM_SIGILS = ['star', 'tree', 'shield', 'branch', 'flask', 'anchor', 'crown', 'lantern', 'compass', 'book']
export const CUSTOM_COLORS = ['#286093', '#177257', '#a43e36', '#966024', '#663f93', '#136977', '#2f6a4f', '#8e4162']

export const CITY_MOODS = [
  { id: 'auto', name: 'Natural', souvenir: null },
  { id: 'morning', name: 'Morning', souvenir: null },
  { id: 'golden', name: 'Golden Hour', souvenir: 'solstice' },
  { id: 'night', name: 'Starlight', souvenir: 'stars' },
]

export const CITY_WEATHERS = [
  { id: 'season', name: 'Seasonal', souvenir: null },
  { id: 'clear', name: 'Clear Skies', souvenir: null },
  { id: 'rain', name: 'Gentle Rain', souvenir: 'rain' },
  { id: 'blossoms', name: 'Blossom Drift', souvenir: 'blossoms' },
]

export function souvenirForIsland(n) {
  return SOUVENIRS.find((s) => s.island === n) || null
}

// Any island discovered on any voyage unlocks its keepsake permanently.
export function unlockedSouvenirs(game) {
  const discovered = new Set(
    (game?.history || []).filter((e) => e.kind === 'discovery' && Number.isInteger(e.island)).map((e) => e.island),
  )
  return SOUVENIRS.filter((s) => discovered.has(s.island))
}

export function hasSouvenir(game, id) {
  return unlockedSouvenirs(game).some((s) => s.id === id)
}

// The longest name a player can put on a nameplate. "Winter Lamps" just fits.
export const MAP_NAME_LIMIT = 12
// What a player typed for a nameplate, or '' to show the project's own name. A
// name that is too long isn't cut short, because half a name says less than the
// project's does. It never identifies a project, so two cities may share one.
export function tidyMapName(raw) {
  if (typeof raw !== 'string') return ''
  // Control marks could turn the plate's text around. The two joiners stay,
  // because Persian and some emoji need them.
  const clean = raw
    .replace(/\s/g, ' ')
    .replace(/(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}]/gu, '')
    .replace(/ +/g, ' ')
    .trim()
  return clean.length <= MAP_NAME_LIMIT && /[\p{L}\p{N}\p{P}\p{S}]/u.test(clean) ? clean : ''
}

export function cityProfile(game, id) {
  const raw = game?.cities?.[id]
  const layout = {}
  if (raw?.layout && typeof raw.layout === 'object') {
    for (const [k, v] of Object.entries(raw.layout)) {
      if (Object.hasOwn(DEFAULT_LAYOUT, k) && PLAZA_SPOT_MAP.has(v)) layout[k] = v
    }
  }
  return {
    props: Array.isArray(raw?.props) ? raw.props.filter((k) => COMMISSION_MAP.has(k) && k !== 'festival') : [],
    festivalTurn: Number.isInteger(raw?.festivalTurn) ? raw.festivalTurn : 0,
    motto: typeof raw?.motto === 'string' ? raw.motto : '',
    ware: typeof raw?.ware === 'string' && raw.ware ? raw.ware : '',
    sigil: typeof raw?.sigil === 'string' && CUSTOM_SIGILS.includes(raw.sigil) ? raw.sigil : '',
    color: typeof raw?.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '',
    mood: typeof raw?.mood === 'string' ? raw.mood : 'auto',
    weather: typeof raw?.weather === 'string' ? raw.weather : 'season',
    mapName: tidyMapName(raw?.mapName),
    layout,
  }
}

export function hasCommission(game, id, key) {
  const profile = cityProfile(game, id)
  if (key === 'festival') return profile.festivalTurn === game?.turn
  return profile.props.includes(key)
}

export function isFestivalActive(game, id, n = 0) {
  return n >= 36 || cityProfile(game, id).festivalTurn === game?.turn
}

export function buyCommission(game, id, key, cityName = id) {
  const item = COMMISSION_MAP.get(key)
  if (!item || !id || !game) return false
  if (hasCommission(game, id, key)) return false
  if ((game.gold || 0) < item.cost) return false
  game.gold -= item.cost
  const cities = (game.cities ||= {})
  const entry = (cities[id] ||= { props: [] })
  if (key === 'festival') {
    entry.festivalTurn = game.turn
  } else {
    entry.props = [...new Set([...(Array.isArray(entry.props) ? entry.props : []), key])]
  }
  record(game, 'commission', `${item.name} · ${cityName}`, {
    project: id,
    commission: key,
    gold: -item.cost,
  })
  return true
}

export function customizeCity(game, id, patch = {}) {
  if (!game || !id) return false
  const cities = (game.cities ||= {})
  const entry = (cities[id] ||= { props: [] })
  if (patch.motto !== undefined) {
    const clean = String(patch.motto || '').trim().slice(0, 72)
    if (clean) entry.motto = clean
    else delete entry.motto
  }
  if (patch.ware !== undefined) {
    const clean = String(patch.ware || '').trim().slice(0, 36)
    if (clean) entry.ware = clean
    else delete entry.ware
  }
  if (patch.sigil !== undefined) {
    if (CUSTOM_SIGILS.includes(patch.sigil)) entry.sigil = patch.sigil
    else delete entry.sigil
  }
  if (patch.color !== undefined) {
    if (/^#[0-9a-f]{6}$/i.test(patch.color)) entry.color = patch.color
    else delete entry.color
  }
  if (patch.mood !== undefined) {
    const allowed = CITY_MOODS.find((m) => m.id === patch.mood)
    if (allowed && (!allowed.souvenir || hasSouvenir(game, allowed.souvenir))) entry.mood = allowed.id
  }
  if (patch.weather !== undefined) {
    const allowed = CITY_WEATHERS.find((w) => w.id === patch.weather)
    if (allowed && (!allowed.souvenir || hasSouvenir(game, allowed.souvenir))) entry.weather = allowed.id
  }
  if (patch.mapName !== undefined) {
    const clean = tidyMapName(patch.mapName)
    if (clean) entry.mapName = clean
    else delete entry.mapName
  }
  if (patch.layout && typeof patch.layout === 'object') {
    const cur = { ...(entry.layout && typeof entry.layout === 'object' ? entry.layout : {}) }
    for (const [prop, spotId] of Object.entries(patch.layout)) {
      if (!Object.hasOwn(DEFAULT_LAYOUT, prop) || !PLAZA_SPOT_MAP.has(spotId)) continue
      const prevSpot = cur[prop] || DEFAULT_LAYOUT[prop]
      // Swap cleanly if another placed prop currently sits at spotId.
      for (const other of Object.keys(DEFAULT_LAYOUT)) {
        if (other === prop) continue
        const otherSpot = cur[other] || DEFAULT_LAYOUT[other]
        if (otherSpot === spotId) cur[other] = prevSpot
      }
      cur[prop] = spotId
    }
    const trimmed = Object.fromEntries(
      Object.entries(cur).filter(([k, v]) => Object.hasOwn(DEFAULT_LAYOUT, k) && PLAZA_SPOT_MAP.has(v) && v !== DEFAULT_LAYOUT[k]),
    )
    if (Object.keys(trimmed).length) entry.layout = trimmed
    else delete entry.layout
  }
  return true
}

export function tidyCities(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const out = {}
  for (const [id, entry] of Object.entries(raw)) {
    if (!id || !entry || typeof entry !== 'object') continue
    const clean = {}
    const props = Array.isArray(entry.props)
      ? [...new Set(entry.props.filter((k) => COMMISSION_MAP.has(k) && k !== 'festival'))]
      : []
    if (props.length) clean.props = props
    if (Number.isInteger(entry.festivalTurn) && entry.festivalTurn > 0) clean.festivalTurn = entry.festivalTurn
    if (typeof entry.motto === 'string' && entry.motto.trim()) clean.motto = entry.motto.trim().slice(0, 72)
    if (typeof entry.ware === 'string' && entry.ware.trim()) clean.ware = entry.ware.trim().slice(0, 36)
    if (typeof entry.sigil === 'string' && CUSTOM_SIGILS.includes(entry.sigil)) clean.sigil = entry.sigil
    if (typeof entry.color === 'string' && /^#[0-9a-f]{6}$/i.test(entry.color)) clean.color = entry.color
    if (typeof entry.mood === 'string' && CITY_MOODS.some((m) => m.id === entry.mood) && entry.mood !== 'auto')
      clean.mood = entry.mood
    if (typeof entry.weather === 'string' && CITY_WEATHERS.some((w) => w.id === entry.weather) && entry.weather !== 'season')
      clean.weather = entry.weather
    const mapName = tidyMapName(entry.mapName)
    if (mapName) clean.mapName = mapName
    if (entry.layout && typeof entry.layout === 'object' && !Array.isArray(entry.layout)) {
      const layout = {}
      for (const [k, v] of Object.entries(entry.layout)) {
        if (Object.hasOwn(DEFAULT_LAYOUT, k) && PLAZA_SPOT_MAP.has(v) && v !== DEFAULT_LAYOUT[k]) layout[k] = v
      }
      if (Object.keys(layout).length) clean.layout = layout
    }
    if (Object.keys(clean).length) out[id] = clean
  }
  return Object.keys(out).length ? out : undefined
}

// Pick a cherished Chronicle memory for a clickable drift bottle on the Veiled Sea.
export function driftBottle(game, projectName = (id) => id, seed = 0) {
  const worthy = (game?.history || []).filter((e) =>
    ['build', 'discovery', 'campaign', 'age', 'complete', 'commission'].includes(e.kind),
  )
  if (!worthy.length) {
    return {
      kicker: 'Drift bottle · Unwritten',
      title: 'A folded blank chart from Port Meridian',
      note: 'Finish a task, raise a wonder, or make landfall—future tides will bring those memories back to you.',
      date: '',
    }
  }
  const pick = worthy[Math.abs(Math.trunc(seed)) % worthy.length]
  const when = pick.time ? dateOf(pick.time) : ''
  const place = pick.project ? projectName(pick.project) : pick.island ? islands[pick.island]?.name : 'The Realm'
  const verb = {
    build: 'Wonder unveiled',
    discovery: 'Landfall remembered',
    campaign: 'Campaign completed',
    age: 'A new age dawned',
    commission: 'Civic craft',
    complete: 'Work finished in ' + place,
  }[pick.kind]
  return {
    kicker: `Drift bottle · Turn ${pick.turn || 1}${when ? ' · ' + when : ''}`,
    title: pick.title,
    note:
      pick.kind === 'complete'
        ? `Found corked in blue glass: “${pick.title}” — one stone in the rise of ${place}.`
        : `${verb}. Sealed by Hartley and entrusted to the tide.`,
    date: when,
    project: pick.project || '',
    kind: pick.kind,
    total: earned(game).length,
  }
}
