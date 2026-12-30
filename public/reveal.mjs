// Progressive interface disclosure (#84).
//
// A brand-new game starts calm: the map, one suggested city, today's turn, and
// Settings. Other destinations and HUD controls appear when they become useful,
// and a council member introduces each newly revealed part one at a time.
//
// Existing saves (which predate `game.reveal`) migrate with `all: true` so
// current players never lose controls, and Settings → Show everything reveals
// every part immediately. Direct links and keyboard shortcuts to hidden parts
// always work and reveal the target part automatically.

import { byline, face } from './cast.mjs'
import { introductions } from './dialogue.mjs'
import { button, esc, ib } from './dom.mjs'

// Canonical reveal order. When multiple triggers fire on the same action,
// introductions queue in this calm order one part at a time.
export const REVEAL_PARTS = [
  'projects',
  'sessions',
  'wonders',
  'tasks',
  'breakthroughs',
  'explore',
  'chronicle',
  'routes',
  'knowledge',
]

const VALID_PARTS = new Set(REVEAL_PARTS)

export const PART_DETAILS = {
  projects: {
    title: 'Projects',
    cta: 'Open Projects',
    act: 'projects',
    tab: 'projects',
    highlight: 'nav [data-act="projects"], [data-key="hud-region"]',
  },
  sessions: {
    title: 'Sessions',
    cta: 'Open Sessions',
    act: 'sessions',
    tab: 'sessions',
    highlight: 'nav [data-act="sessions"]',
  },
  wonders: {
    title: 'Wonders',
    cta: 'Build wonders',
    act: 'build',
    tab: '',
    highlight: '#hud .craft:not(.btHud)',
  },
  tasks: {
    title: 'Tasks',
    cta: 'Open Tasks',
    act: 'tasks',
    tab: 'tasks',
    highlight: 'nav [data-act="tasks"]',
  },
  breakthroughs: {
    title: 'Hall of Breakthroughs',
    cta: 'Open Hall',
    act: 'breakthroughs',
    tab: '',
    highlight: '[data-key="res-breakthrough"]',
  },
  explore: {
    title: 'Explore',
    cta: 'Open Explore',
    act: 'explore',
    tab: 'explore',
    highlight: 'nav [data-act="explore"], [data-key="hud-voyage"]',
  },
  chronicle: {
    title: 'Chronicle',
    cta: 'Open Chronicle',
    act: 'chronicle',
    tab: 'chronicle',
    highlight: 'nav [data-act="chronicle"], [data-key="res-renown"]',
  },
  routes: {
    title: 'Routes',
    cta: 'Show routes',
    act: 'routes',
    tab: '',
    highlight: '[data-key="hud-routes"]',
  },
  knowledge: {
    title: 'Knowledge',
    cta: 'Open Knowledge',
    act: 'athenaeum',
    tab: 'athenaeum',
    highlight: 'nav [data-act="athenaeum"]',
  },
}

export function freshReveal() {
  return { all: false, shown: [], introduced: [], starter: '' }
}

export function fullReveal(starter = '') {
  return {
    all: true,
    shown: [...REVEAL_PARTS],
    introduced: [...REVEAL_PARTS],
    starter: typeof starter === 'string' ? starter : '',
  }
}

// Existing saves created before progressive reveal lack `raw.reveal`; they open
// with everything shown so no player ever loses controls. Corrupt values fail
// open for the same reason. Fresh saves carry `{ all: false, ... }` and round-trip.
export function tidyReveal(raw) {
  if (raw === undefined || !raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fullReveal()
  }
  const starter = typeof raw.starter === 'string' ? raw.starter.trim() : ''
  if (raw.all) return fullReveal(starter)
  const cleanList = (arr) =>
    Array.isArray(arr)
      ? [...new Set(arr.filter((k) => typeof k === 'string' && VALID_PARTS.has(k)))]
      : []
  const shown = cleanList(raw.shown)
  const shownSet = new Set(shown)
  const introduced = cleanList(raw.introduced).filter((k) => shownSet.has(k))
  return { all: false, shown, introduced, starter }
}

export function ensureReveal(game) {
  if (!game || typeof game !== 'object') return fullReveal()
  if (!game.reveal || typeof game.reveal !== 'object') game.reveal = fullReveal()
  return game.reveal
}

export function isRevealed(game, part) {
  if (!VALID_PARTS.has(part)) return true
  const state = game?.reveal
  if (!state || state.all) return true
  return Array.isArray(state.shown) && state.shown.includes(part)
}

export function allRevealed(game) {
  const state = game?.reveal
  if (!state || state.all) return true
  return REVEAL_PARTS.every((p) => Array.isArray(state.shown) && state.shown.includes(p))
}

export function anyRevealed(game) {
  const state = game?.reveal
  if (!state || state.all) return true
  return Array.isArray(state.shown) && state.shown.length > 0
}

export function visibleTabs(game) {
  const tabs = new Set(['world'])
  for (const part of REVEAL_PARTS) {
    const tab = PART_DETAILS[part].tab
    if (tab && isRevealed(game, part)) tabs.add(tab)
  }
  return tabs
}

export function revealPart(game, part, { silent = false } = {}) {
  if (!VALID_PARTS.has(part)) return false
  const state = ensureReveal(game)
  if (state.all) return false
  let changed = false
  if (!state.shown.includes(part)) {
    state.shown.push(part)
    changed = true
  }
  if (silent && !state.introduced.includes(part)) {
    state.introduced.push(part)
    changed = true
  }
  return changed
}

export function revealAll(game) {
  const state = ensureReveal(game)
  if (state.all && state.shown.length === REVEAL_PARTS.length && state.introduced.length === REVEAL_PARTS.length) {
    return false
  }
  game.reveal = fullReveal(state.starter)
  return true
}

export function pendingIntros(game) {
  const state = game?.reveal
  if (!state || state.all) return []
  const done = new Set(Array.isArray(state.introduced) ? state.introduced : [])
  return (Array.isArray(state.shown) ? state.shown : []).filter(
    (part) => VALID_PARTS.has(part) && !done.has(part),
  )
}

export function nextIntro(game) {
  return pendingIntros(game)[0] || ''
}

export function acknowledgeIntro(game, part) {
  if (!VALID_PARTS.has(part)) return false
  const state = ensureReveal(game)
  if (state.all) return false
  if (!state.shown.includes(part)) return false
  if (state.introduced.includes(part)) return false
  state.introduced.push(part)
  return true
}

export function introMeta(part) {
  const details = PART_DETAILS[part]
  const entry = introductions[part]
  if (!details || !entry) return null
  const [who, line] = entry
  return { part, ...details, who, line }
}

export function introCard(part, remaining = 1) {
  const meta = introMeta(part)
  if (!meta) return ''
  const nextLabel = remaining > 1 ? `Next (${remaining - 1} more)` : 'Got it'
  return `${face(meta.who)}
    <div class="revealBody">
      <div class="revealHead">
        ${byline(meta.who)}
        <span class="revealTag">Now open · ${esc(meta.title)}</span>
      </div>
      <p>${esc(meta.line)}</p>
      <div class="revealActions">
        ${button('intro-open', esc(meta.cta), 'gold revealCta', part)}
        ${button('intro-next', esc(nextLabel), 'text', part)}
      </div>
    </div>
    ${ib('intro-next', 'cross', 'Dismiss introduction', part, 'bare revealClose', 16)}`
}

// Evaluate every automatic trigger against the current game state and live
// portfolio context. Returns the list of newly revealed part keys in canonical
// order. Safe to call repeatedly (idempotent).
export function evaluateReveals(
  game,
  {
    wonderAffordable = null,
    crossRoutes = 0,
    supplyLines = 0,
    estates = 0,
    plannedProjects = null,
    hasRisingWonder = false,
  } = {},
) {
  const state = ensureReveal(game)
  if (state.all) return []

  const history = Array.isArray(game.history) ? game.history : []
  const earnedCount = history.filter((e) => e.kind === 'complete').length
  const turn = Number.isInteger(game.turn) ? game.turn : 1
  const planLen = Array.isArray(game.plan) ? game.plan.length : 0
  const hasTurnRecord = history.some((e) => e.kind === 'turn')
  const hasDiscovery = history.some((e) => e.kind === 'discovery')
  const hasEmbark = history.some((e) => e.kind === 'embark')
  const hasHostArrival = history.some((e) => e.origin === 'pr' || e.origin === 'issue')
  const hasDispatchOrRenown = history.some((e) => e.kind === 'dispatch' || e.kind === 'renown')
  const hasEnvoys = Object.keys(game.envoys || {}).length > 0
  const hasBatches = Array.isArray(game.batches) && game.batches.length > 0
  const hasBuilt = Array.isArray(game.built) && game.built.length > 0
  const hasCustomProject = Array.isArray(game.custom) && game.custom.some((c) => c && !c.study)
  const hasPersonalStudy = Array.isArray(game.custom) && game.custom.some((c) => c?.study)
  const bt = game.breakthroughs || {}
  const hasBreakthroughState =
    !!bt.active ||
    Object.keys(bt.completed || {}).length > 0 ||
    Object.keys(bt.progress || {}).length > 0
  const canAffordWonder = wonderAffordable === null ? (game.gold || 0) >= 40 : !!wonderAffordable
  const pastOpening = earnedCount >= 1 || turn >= 2
  const distinctPlanned = plannedProjects ?? 0

  const triggers = {
    projects: earnedCount >= 1 || turn >= 2 || distinctPlanned >= 2 || hasCustomProject,
    sessions: earnedCount >= 1 || hasEnvoys || hasBatches,
    wonders: canAffordWonder || hasBuilt || hasRisingWonder,
    tasks: earnedCount >= 2 || planLen >= 2 || turn >= 2,
    breakthroughs: earnedCount >= 2 || turn >= 2 || hasBreakthroughState,
    explore: hasDiscovery || hasEmbark || game.course != null,
    chronicle: hasTurnRecord || turn >= 2 || earnedCount >= 3 || hasHostArrival || hasDispatchOrRenown,
    routes: pastOpening && (crossRoutes > 0 || supplyLines > 0),
    knowledge: hasPersonalStudy || (pastOpening && estates > 0) || turn >= 3,
  }

  const newlyRevealed = []
  for (const part of REVEAL_PARTS) {
    if (triggers[part] && revealPart(game, part)) {
      newlyRevealed.push(part)
    }
  }
  return newlyRevealed
}

// Which progressive part(s) a direct action, page navigation, or shortcut
// belongs to. Opening a hidden part via direct link or shortcut reveals it
// automatically so it stays visible afterward.
const ACTION_PARTS = {
  projects: ['projects'],
  choose: ['projects'],
  regions: ['projects'],
  pin: ['projects'],
  layout: ['projects'],
  foreign: ['projects'],
  leagues: ['projects'],
  league: ['projects'],
  'new-league': ['projects'],
  needs: ['projects'],
  prev: ['projects'],
  next: ['projects'],
  travel: ['projects'],
  'browse-projects': ['projects'],
  tasks: ['tasks'],
  campaigns: ['tasks'],
  campaign: ['tasks'],
  triumph: ['tasks'],
  away: ['tasks'],
  ready: ['tasks'],
  sessions: ['sessions'],
  dispatch: ['sessions'],
  morning: ['sessions'],
  together: ['sessions'],
  desk: ['sessions'],
  envoy: ['sessions'],
  follow: ['sessions'],
  cleanup: ['sessions'],
  roadmap: ['sessions'],
  'charter-note': ['sessions'],
  'charter-target': ['sessions'],
  'charter-pick': ['sessions'],
  critique: ['sessions'],
  build: ['wonders'],
  site: ['wonders'],
  age: ['wonders'],
  breakthroughs: ['breakthroughs'],
  'breakthrough-story': ['breakthroughs'],
  explore: ['explore'],
  chart: ['explore'],
  island: ['explore'],
  bottle: ['explore'],
  steer: ['explore'],
  embark: ['explore'],
  chronicle: ['chronicle'],
  'history-growth': ['chronicle'],
  'dispatch-form': ['chronicle'],
  routes: ['routes'],
  'route-list': ['routes'],
  athenaeum: ['knowledge'],
  estate: ['knowledge'],
  estates: ['knowledge'],
  'choose-estate': ['knowledge'],
  'pin-estate': ['knowledge'],
}

export function partsForAction(act, id = '', { starter = '', isEstate = false } = {}) {
  if ((act === 'city' || act === 'town') && id) {
    if (isEstate) return ['knowledge']
    if (starter && id !== starter) return ['projects']
    return []
  }
  if (act === 'town' && !id) return ['projects']
  return ACTION_PARTS[act] || []
}

// Parse direct URL hash destinations beyond city links and realms so links
// like #chronicle, #tasks, #projects, #build, #routes, #breakthroughs,
// #sessions, and #explore all work and reveal hidden parts.
const HASH_PAGES = {
  '#sessions': { page: 'sessions', parts: ['sessions'] },
  '#breakthroughs': { page: 'breakthroughs', parts: ['breakthroughs'] },
  '#chronicle': { page: 'chronicle', parts: ['chronicle'] },
  '#tasks': { page: 'tasks', parts: ['tasks'] },
  '#projects': { page: 'projects', parts: ['projects'] },
  '#build': { page: 'build', parts: ['wonders'] },
  '#wonders': { page: 'build', parts: ['wonders'] },
  '#routes': { page: 'route-list', parts: ['routes'] },
  '#explore': { sea: true, parts: ['explore'] },
  '#athenaeum': { athenaeum: true, parts: ['knowledge'] },
  '#foreign': { page: 'foreign', parts: ['projects'] },
}

export function linkedDestination(hash) {
  if (typeof hash !== 'string') return null
  return Object.hasOwn(HASH_PAGES, hash) ? HASH_PAGES[hash] : null
}

export const MODAL_HASHES = new Set([
  '#sessions',
  '#breakthroughs',
  '#chronicle',
  '#tasks',
  '#projects',
  '#build',
  '#wonders',
  '#routes',
])

// Pick the single suggested city to show on the Crownlands map before Projects
// is revealed. Honors a player's prologue choice first, then the active plan or
// top task suggestion, then the first pinned city with open work.
export function suggestedCity(game, tasks, projects, suggestions = []) {
  const row = Array.isArray(game?.pins?.[0]) ? game.pins[0] : []
  const onMap = (id) => !!id && row.includes(id) && (!projects || projects.has(id))
  if (onMap(game?.reveal?.starter)) return game.reveal.starter
  for (const tid of game?.plan || []) {
    const t = tasks?.get?.(tid)
    if (t && onMap(t.project)) return t.project
  }
  for (const t of suggestions || []) {
    if (t && onMap(t.project)) return t.project
  }
  if (tasks) {
    for (const id of row) {
      if (!onMap(id)) continue
      for (const t of tasks.values()) {
        if (
          t.project === id &&
          !t.archived &&
          t.status !== 'done' &&
          t.status !== 'blocked' &&
          t.source !== 'errand'
        ) {
          return id
        }
      }
    }
  }
  return row.find((id) => onMap(id)) || ''
}
