// Cozy civic commissions, Veiled Sea keepsakes, city personalization, and
// Chronicle drift-bottle memories. Everything here adds delight, atmosphere,
// and self-expression without ever paying fake gold or changing core balance.

import { record, earned } from './game.mjs'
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
    summary: 'Carved timber benches and flower boxes where townsfolk pause to rest.',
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
    summary: 'A sleepy ginger cat adopts your seawall. Pet it for a purr.',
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
    summary: 'A strolling bard plays beside the compass rose. Tap for a melody.',
  },
  {
    id: 'monument',
    name: 'Guild Banner Walk',
    cost: 22,
    category: 'plaza',
    summary: 'Ceremonial banners and a brass civic plaque honoring your city’s craft.',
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

export function cityProfile(game, id) {
  const raw = game?.cities?.[id]
  return {
    props: Array.isArray(raw?.props) ? raw.props.filter((k) => COMMISSION_MAP.has(k) && k !== 'festival') : [],
    festivalTurn: Number.isInteger(raw?.festivalTurn) ? raw.festivalTurn : 0,
    motto: typeof raw?.motto === 'string' ? raw.motto : '',
    ware: typeof raw?.ware === 'string' && raw.ware ? raw.ware : '',
    sigil: typeof raw?.sigil === 'string' && CUSTOM_SIGILS.includes(raw.sigil) ? raw.sigil : '',
    color: typeof raw?.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '',
    mood: typeof raw?.mood === 'string' ? raw.mood : 'auto',
    weather: typeof raw?.weather === 'string' ? raw.weather : 'season',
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
  const when = pick.time ? new Date(pick.time).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : ''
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
