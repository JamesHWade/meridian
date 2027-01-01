// A calling is what a city is known for, taken from the kind of work done there.
//
// The save keeps `game.callings[projectId]`, with two parts that never overwrite
// each other:
//   picked     the player's own choice. It wins until they change it.
//   suggested  what the daily agent's sorting pointed to at its last look, with
//              the numbers and examples as they were on that day.
// Read the result with callingOf(). It returns an id from CALLINGS, or ''.
//
// A calling pays nothing and changes no level, wonder, age or tribute.

import { batchDeskId, cleanOneLine, findBatch } from './batches.mjs'
import { dayOf, isDay } from './calendar.mjs'
import { aside } from './cast.mjs'
import {
  DAILY_MILESTONES,
  cityKindCounts,
  completedMilestone,
  dailyAgentEnabled,
  pendingCityMilestone,
  safeText,
} from './daily-agent.mjs'
import { callingLine } from './dialogue.mjs'
import { button, esc, option } from './dom.mjs'
import { count } from './errands.mjs'
import { earned, isEstate } from './game.mjs'
import { icon } from './icons.mjs'
import { dateOf } from './say.mjs'

// The order settles a tie between kinds when a city has no calling to keep.
export const CALLINGS = [
  { id: 'shipyard', name: 'Shipyard', kind: 'release', work: 'Releases', icon: 'anchor' },
  { id: 'workshop', name: 'Workshop', kind: 'feature', work: 'Features', icon: 'hammer' },
  { id: 'forge', name: 'Forge', kind: 'repair', work: 'Repairs', icon: 'flame' },
  { id: 'bastion', name: 'Bastion', kind: 'test_or_security', work: 'Tests and security', icon: 'shield' },
  { id: 'library', name: 'Library', kind: 'writing', work: 'Writing', icon: 'book' },
  { id: 'academy', name: 'Academy', kind: 'research_and_data', work: 'Research and data', icon: 'flask' },
]
const byId = new Map(CALLINGS.map((c) => [c.id, c]))
export const calling = (id) => byId.get(id) || null

// A kind of work needs this many batches before it says anything about a city.
export const ENOUGH = 3
const EXAMPLES = 3

const entryOf = (game, id) => (Object.hasOwn(game?.callings || {}, id) ? game.callings[id] : {})
export const callingOf = (game, id) => {
  const { picked, suggested } = entryOf(game, id)
  return picked || suggested?.calling || ''
}

// Estates and other people's ports are not cities of the player's own.
export const takesCalling = (game, project, light = null) =>
  !!project &&
  !project.estate &&
  !project.watchport &&
  !project.id.startsWith('watchport:') &&
  !isEstate(game, project.id) &&
  light?.get(project.id)?.stance !== 'foreign'

// ------------------------------------------------------------------- the save

const whole = (n) => (Number.isInteger(n) && n > 0 ? n : 0)

function tidySuggestion(raw) {
  if (!raw || !byId.has(raw.calling) || !DAILY_MILESTONES.includes(raw.looked)) return null
  const examples = (Array.isArray(raw.examples) ? raw.examples : [])
    .filter((e) => e && typeof e.batch === 'string' && isDay(e.day) && whole(e.number))
    .slice(0, EXAMPLES)
    .map((e) => ({ batch: e.batch, day: e.day, number: e.number, title: cleanOneLine(e.title, 120), more: whole(e.more) }))
  return {
    calling: raw.calling,
    looked: raw.looked,
    day: isDay(raw.day) ? raw.day : '',
    matched: whole(raw.matched),
    sorted: whole(raw.sorted),
    examples,
  }
}

export function tidyCallings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const clean = {}
  for (const [id, entry] of Object.entries(raw)) {
    if (!id || !entry || typeof entry !== 'object') continue
    const suggested = tidySuggestion(entry.suggested)
    if (!byId.has(entry.picked) && !suggested) continue
    clean[id] = {
      ...(byId.has(entry.picked) ? { picked: entry.picked } : {}),
      ...(suggested ? { suggested } : {}),
    }
  }
  return Object.keys(clean).length ? clean : undefined
}

// ---------------------------------------------------------- choosing by hand

// An empty choice hands the city back to the daily agent's suggestion.
export function pickCalling(game, id, picked) {
  if (!id || (picked && !byId.has(picked))) return false
  const { suggested } = entryOf(game, id)
  game.callings = tidyCallings({ ...game.callings, [id]: { picked, suggested } })
  if (!game.callings) delete game.callings
  return true
}

// ------------------------------------------------------ the daily agent's look

function suggest(game, id, looked, now) {
  const before = entryOf(game, id).suggested
  const counts = cityKindCounts(game, id)
  const most = Math.max(...CALLINGS.map((c) => counts[c.kind] || 0))
  if (most < ENOUGH) return before ? { ...before, looked } : null
  const leading = CALLINGS.filter((c) => counts[c.kind] === most)
  const chosen = leading.find((c) => c.id === before?.calling) || leading[0]
  const examples = game.batches
    .filter((b) => b.project === id && b.kind === chosen.kind && b.prs?.length)
    .sort((a, b) => b.lastAt - a.lastAt || a.id.localeCompare(b.id))
    .map((b) => ({ batch: b.id, day: b.day, number: b.prs[0].number, title: b.prs[0].title, more: b.prs.length - 1 }))
  return tidySuggestion({
    calling: chosen.id,
    looked,
    day: dayOf(now),
    matched: most,
    sorted: Object.values(counts).reduce((sum, n) => sum + n, 0),
    examples,
  })
}

// Take every look that is due: the city has reached 12, 24 or 36 completions, the
// daily agent has finished its sort for that point, and no look covers it yet.
// The save alone decides, so a look missed by an older version happens later and
// none happens twice. Without enough evidence a first look stays open.
export function settleCallings(game, projects, light = null, now = Date.now()) {
  if (!dailyAgentEnabled(game)) return []
  const done = new Map()
  for (const e of earned(game)) done.set(e.project, (done.get(e.project) || 0) + 1)
  const looks = []
  for (const project of projects) {
    if (!takesCalling(game, project, light)) continue
    const { id } = project
    const { picked, suggested } = entryOf(game, id)
    const point = DAILY_MILESTONES.findLast((n) => (done.get(id) || 0) >= n)
    if (!point || point <= (suggested?.looked || 0) || completedMilestone(game, id) < point) continue
    const next = suggest(game, id, point, now)
    if (!next) continue
    ;(game.callings ||= {})[id] = { ...(picked ? { picked } : {}), suggested: next }
    looks.push({ project: id, calling: next.calling, changed: !picked && next.calling !== suggested?.calling })
  }
  return looks
}

export const aCalling = (id) => `${/^[AEIOU]/.test(calling(id).name) ? 'an' : 'a'} ${calling(id).name}`

// What to tell the player after a look, or null when nothing they see changed.
export function callingNews(looks, projectName = (id) => id) {
  const fresh = looks.filter((l) => l.changed)
  if (!fresh.length) return null
  if (fresh.length > 1) return { text: `${count(fresh.length, 'city', 'cities')} have a new calling` }
  const [{ project, calling: id }] = fresh
  return { text: `${projectName(project)} is now known as ${aCalling(id)}`, project, calling: id }
}

// ------------------------------------------------------------- the city panel

// Why a city has no calling yet, and what would give it one.
function waitingFor(game, id, done) {
  if (!dailyAgentEnabled(game))
    return `Pick one yourself, or turn on the daily agent and it suggests one at ${DAILY_MILESTONES[0]} completions. ${button('settings', 'Daily agent settings', 'text', 'agents/dailyAgentOptions')}`
  const left = DAILY_MILESTONES[0] - done
  if (left > 0) return `The daily agent suggests one at ${DAILY_MILESTONES[0]} completions, with ${left} to go. You can pick one now.`
  if (pendingCityMilestone(game, id, done) && game.batches?.some((b) => b.project === id))
    return 'The daily agent can suggest one after its next run. You can pick one now.'
  return 'The daily agent suggests one once it has sorted three batches of the same kind here. You can pick one now.'
}

function reasons(game, suggested) {
  if (!suggested?.examples.length) return ''
  const { name, work } = calling(suggested.calling)
  return `<details class="extras"><summary>Why the daily agent suggested ${name}</summary>
    <p>${work} made up ${suggested.matched} of the ${count(suggested.sorted, 'batch', 'batches')} it had sorted here${suggested.day ? ` by ${esc(dateOf(suggested.day))}` : ''}. ${suggested.examples.length > 1 ? 'The latest were:' : 'One was:'}</p>
    <ul class="callingWork">${suggested.examples
      .map(
        (e) => `<li><span>${safeText(e.title || 'Merged batch')}<small>PR #${e.number}${e.more ? ` and ${e.more} more` : ''} · ${esc(dateOf(e.day))}</small></span>${
          findBatch(game, e.batch) ? button('desk', 'Open batch', 'text', batchDeskId(e.batch)) : ''
        }</li>`,
      )
      .join('')}</ul></details>`
}

// `more` goes under the calling, such as the district it can raise.
export function callingView(game, project, more = '') {
  const { id } = project
  const { picked, suggested } = entryOf(game, id)
  const now = calling(callingOf(game, id))
  const done = earned(game).filter((e) => e.project === id).length
  if (!now && !done) return ''
  const theirs = calling(suggested?.calling)
  const again = DAILY_MILESTONES.find((n) => n > (suggested?.looked || 0))
  const on = dailyAgentEnabled(game)
  const note = !now
    ? waitingFor(game, id, done)
    : picked
      ? theirs && theirs !== now
        ? `You chose this. The daily agent suggests ${theirs.name}. ${button('calling-follow', 'Use ' + theirs.name, 'text', id)}`
        : 'You chose this, and it stays until you change it.'
      : `The daily agent suggested this.${!again ? ' It won’t change unless you choose another.' : on ? ` It looks again ${again > done ? `at ${again} completions` : 'after its next run'}.` : ''}`
  const follow = theirs
    ? `Suggested · ${theirs.name}`
    : on
      ? 'Let the daily agent suggest'
      : 'No calling'
  return `<section id="cityCalling" class="calling ${now?.id || ''}" aria-label="Calling">
    <div class="callingHead"><span class="callingMark">${icon(now?.icon || 'compass', 20)}</span>
      <div><strong>${now?.name || 'No calling yet'}</strong><small>${now ? 'Known for ' + now.work.toLowerCase() : 'A calling is what a city is known for'}</small></div>
      <label class="rhythm">Calling <select name="calling" data-calling="${esc(id)}">${option('', follow, picked || '')}${CALLINGS.map((c) => option(c.id, `${c.name} · ${c.work}`, picked)).join('')}</select></label></div>
    <p class="subtle">${note}</p>
    ${now && game.chatter !== false ? aside(...callingLine(now.id)) : ''}
    ${reasons(game, suggested)}${more}
  </section>`
}
