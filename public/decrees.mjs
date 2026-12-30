import { counsels } from './dialogue.mjs'
import { rules } from './rules.mjs'
import { book } from './turns.mjs'

// One decree per turn. Each rewards a different way of spending your attention.
export const decrees = {
  lamps: {
    name: 'Night of Lanterns',
    icon: 'lantern',
    advisor: 'warden',
    rule: 'Bounties for lifting the mist pay double.',
    short: 'mist pays double',
  },
  harbor: {
    name: 'Clear the Harbors',
    icon: 'crate',
    advisor: 'harbormaster',
    rule: 'Repository errands earn 15 extra gold. Mist bounties stay the same.',
    short: 'errands +15',
  },
  roads: {
    name: 'Open the Roads',
    icon: 'branch',
    advisor: 'courier',
    rule: 'Finishing a task that unblocks other work, resupplying an upstream pin, or clearing a Keystone threat earns 20 extra gold.',
    short: 'roads +20',
  },
  tour: {
    name: 'The Grand Tour',
    icon: 'flag',
    advisor: 'chronicler',
    rule: 'Your first completion in each city earns 15 extra gold.',
    short: 'each new city +15',
  },
  focus: {
    name: 'One Great Work',
    icon: 'hammer',
    advisor: 'architect',
    rule: 'Each completion after the first in a city earns 5 extra gold, up to 40 a turn.',
    short: 'same city +5',
  },
  wager: {
    name: 'The Fox’s Wager',
    icon: 'crown',
    advisor: 'fox-wager',
    rule: 'Finish all three planned orders for 60 extra gold.',
    short: 'full plan +60',
  },
  bulwark: {
    name: 'Hold the Walls',
    icon: 'shield',
    advisor: 'architect',
    rule: 'Clearing CVEs, secrets, broken CI, CRAN checks or conflicts earns 25 extra gold.',
    short: 'defenses +25',
  },
  gates: {
    name: 'Open the Gates',
    icon: 'globe',
    advisor: 'courier',
    rule: 'Community milestones, Allied review duties, Foreign Port treaties, and Envoy replies earn 10 extra gold.',
    short: 'diplomacy +10',
  },
}

export function decree(game) {
  return game.decree?.turn === game.turn ? { id: game.decree.id, ...decrees[game.decree.id] } : null
}

// `wins` holds the completions already credited that day.
export function decreeBonus(id, t, wins) {
  if (id === 'lamps') return t.kind === 'quiet' ? t.bounty * rules.lamps : 0
  if (id === 'harbor') return t.source === 'errand' && t.kind !== 'quiet' ? rules.harbor : 0
  if (id === 'bulwark') return t.source === 'errand' && t.defense ? rules.bulwark : 0
  if (id === 'gates') return ['review_duty', 'envoy_reply'].includes(t.kind) || t.diplomacy ? rules.gates : 0
  if (id === 'roads') return t.unlocks?.length || t.kind === 'resupply' || t.keystone ? rules.roads : 0
  if (id === 'tour') return wins.some((e) => e.project === t.project) ? 0 : rules.tour
  if (id === 'focus') {
    const repeats = wins.length - new Set(wins.map((e) => e.project)).size
    const left = Math.max(0, rules.focusMost - repeats * rules.focus)
    return wins.some((e) => e.project === t.project) ? Math.min(rules.focus, left) : 0
  }
  return 0
}

function scoredCounsel(
  game,
  {
    misted = 0,
    errands = 0,
    roads = 0,
    busiest = '',
    threats = 0,
    publicCities = 0,
    supplyDrift = 0,
    alliedDuties = 0,
    foreignPorts = 0,
  } = {},
  { lastId = null } = {},
) {
  const roadCount = roads + supplyDrift
  const gateCount = publicCities + alliedDuties + foreignPorts
  const views = [
    ['bulwark', threats ? 8 + threats * 3 : 0, threats],
    ['lamps', misted * 4, misted],
    ['harbor', errands * 2, errands],
    ['roads', Math.min(6, roadCount) * 2, roadCount],
    ['tour', 7, busiest],
    ['focus', 6],
    ['wager', 5],
    ['gates', gateCount ? Math.min(10, 4 + alliedDuties * 2 + (foreignPorts ? 1 : 0)) : 0, gateCount],
  ]
  const last = lastId !== null ? lastId : game.decree?.turn === game.turn - 1 ? game.decree.id : ''
  return views
    .filter(([, score]) => score)
    .map(([id, score, about]) => ({ id, ...decrees[id], why: counsels[id](about), score: id === last ? score / 4 : score }))
    .sort((a, b) => b.score - a.score)
}

// The fox reads the realm and puts its favorite first. The previous decree
// drops down the list, so two turns rarely feel the same.
export function counsel(game, signals = {}) {
  return scoredCounsel(game, signals).slice(0, 3)
}

// Paper unlock (`fresh_decrees`): draw three decrees not currently on the table.
export function freshCounsel(game, signals = {}, excluded = []) {
  const skip = new Set(excluded)
  const ranked = scoredCounsel(game, signals)
  const fresh = ranked.filter((d) => !skip.has(d.id))
  if (fresh.length >= 3) return fresh.slice(0, 3)
  // Include other decrees (even if quieter today) before repeating current ones.
  const rest = Object.keys(decrees)
    .filter((id) => !skip.has(id) && !fresh.some((d) => d.id === id))
    .map((id) => ({ id, ...decrees[id], why: counsels[id](0), score: 0 }))
  const pool = [...fresh, ...rest]
  if (pool.length >= 3) return pool.slice(0, 3)
  return [...pool, ...ranked.filter((d) => !pool.some((p) => p.id === d.id))].slice(0, 3)
}

// Glass Lenses unlock (`preview_tomorrow_decrees`): preview tomorrow morning's
// three offered decrees, accounting for today's decree stepping down tomorrow.
export function tomorrowCounsel(game, signals = {}) {
  const current = decree(game)?.id || ''
  return scoredCounsel({ ...game, turn: game.turn + 1 }, signals, { lastId: current }).slice(0, 3)
}

// A decree can be swapped until something has been earned under it.
export function proclaim(game, id, earned) {
  if (!decrees[id]) return false
  if (decree(game) && game.decree.earned !== earned) return false
  book(game)
  game.decree = { id, turn: game.turn, earned, at: Date.now() }
  return true
}
