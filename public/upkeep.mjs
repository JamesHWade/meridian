import * as G from './game.mjs'
import { DAY, days, errandId, errandTask, kinds } from './errands.mjs'

// How often a city should hear from you. Resting is a decision, not a failure.
export const rhythms = {
  weekly: { name: 'Weekly', days: 7 },
  monthly: { name: 'Monthly', days: 30 },
  quarterly: { name: 'Quarterly', days: 90 },
  resting: { name: 'Resting', days: Infinity },
}

// Without a GitHub account to go by, the most common owner is probably you.
export function household(projects, viewer) {
  if (viewer) return viewer.toLowerCase()
  const owners = new Map()
  for (const p of projects.values()) {
    const owner = p.repo?.split('/')[0].toLowerCase()
    if (owner) owners.set(owner, (owners.get(owner) || 0) + 1)
  }
  return [...owners].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
}

// Someone else's repository moves without you. Only your own commits count.
function reading(p, city, owner, now) {
  const guest = !!p?.repo && !!owner && p.repo.split('/')[0].toLowerCase() !== owner
  const at = (guest ? city?.mine : city?.last) * 1000 || 0
  return { guest, at, active: !guest || now - at < 90 * DAY }
}

export function lights(game, survey, projects, viewer, now = Date.now()) {
  const owner = household(projects, viewer)
  const visits = new Map()
  for (const e of G.earned(game)) {
    // Pulling other people's commits is not a visit.
    if (e.errand === 'behind') continue
    visits.set(e.project, Math.max(visits.get(e.project) || 0, e.time || 0))
  }
  const result = new Map()
  for (const p of projects.values()) {
    const city = survey?.cities[p.id]
    const { guest, at, active } = reading(p, city, owner, now)
    const rhythm = game.rhythms?.[p.id] || (active ? 'monthly' : 'resting')
    const tended = Math.max(at, visits.get(p.id) || 0, p.founded || 0)
    const quiet = tended ? days(tended, now) : null
    const ratio = quiet === null ? 0 : quiet / rhythms[rhythm].days
    const stage =
      rhythm === 'resting' ? 'resting' : ratio >= 2 ? 'misted' : ratio >= 1 ? 'fading' : 'lit'
    result.set(p.id, { stage, rhythm, tended, days: quiet, guest })
  }
  return result
}

export function realmLight(game, lights) {
  const awake = game.pins.flat().filter((id) => id && lights.get(id) && lights.get(id).stage !== 'resting')
  return { awake: awake.length, lit: awake.filter((id) => lights.get(id).stage === 'lit').length }
}

const ms = (seconds) => seconds * 1000

// Work in progress is not an errand. Each of these has been left for a while.
function findings(city, light, now) {
  const found = {}
  const { loose, unsent, idle } = city
  if (loose.count && now - ms(loose.newest) >= 2 * DAY)
    found.loose = { n: loose.count, since: ms(loose.newest) }
  if (unsent.count && now - ms(unsent.since) >= DAY)
    found.unsent = { n: unsent.count, since: ms(unsent.since) }
  if (!city.remote && (city.last || loose.count)) found.beacon = { n: 1 }
  // A long list is easier to face five branches at a time.
  if (idle.count) found.idle = { n: idle.count, since: ms(idle.since), goal: Math.max(0, idle.count - 5) }
  if (city.behind >= 5) found.behind = { n: city.behind }
  if (['fading', 'misted'].includes(light.stage))
    found.quiet = {
      n: light.days,
      tended: light.tended,
      since: light.tended + rhythms[light.rhythm].days * DAY,
    }
  return found
}

const size = (kind, city) =>
  ({
    loose: city.loose.count,
    unsent: city.unsent.count,
    beacon: city.remote ? 0 : 1,
    idle: city.idle.count,
    behind: city.behind,
  })[kind]

// Ask whether the original work is done, even if new work has started since.
function finished(e, city, light) {
  const { loose, unsent, idle } = city
  if (e.kind === 'loose')
    return !loose.count || (ms(loose.oldest) > e.at && ms(city.last) > e.at)
  if (e.kind === 'unsent') return !unsent.count || ms(unsent.since) > e.at
  if (e.kind === 'beacon') return city.remote
  if (e.kind === 'idle') return idle.count <= e.goal
  if (e.kind === 'behind') return city.behind < 5
  return light.tended > e.at
}

// Compare a survey with the errands already posted. Only cities on the map
// post errands. Unread checkouts change nothing.
export function applySurvey(game, survey, projects, viewer, now = Date.now()) {
  const posted = [],
    cleared = []
  let changed = false
  const errands = (game.errands ||= {})
  const waived = (game.waived ||= {})
  const pinned = new Set(game.pins.flat().filter(Boolean))
  const drop = (id) => {
    delete errands[id]
    delete game.changes[id]
    delete game.envoys?.[id]
    game.plan = game.plan.filter((x) => x !== id)
    if (game.timer?.id === id) game.timer = null
    changed = true
  }
  for (const [id, e] of Object.entries(errands)) if (!e.done && !pinned.has(e.project)) drop(id)
  for (const project of pinned) {
    const city = survey?.cities[project]
    if (!city || city.error || !projects.has(project)) continue
    // A long silence is judged last, because other errands can break it.
    for (const kind of [...Object.keys(kinds).filter((k) => k !== 'quiet'), 'quiet']) {
      const light = lights(game, survey, new Map([[project, projects.get(project)]]), household(projects, viewer), now).get(project)
      const awake = light.rhythm !== 'resting'
      const finding = awake ? findings(city, light, now)[kind] : undefined
      const id = errandId(project, kind)
      const e = errands[id]
      if (e?.done) continue
      if (e && awake && finished(e, city, light)) {
        const t = { ...errandTask(id, e, now), unlocks: [] }
        const gold = G.reward(game, t)
        game.gold += gold
        e.done = now
        delete game.changes[id]
        delete game.envoys?.[id]
        if (game.timer?.id === id) game.timer = null
        G.record(game, 'complete', kinds[kind].done(e, now), {
          time: now,
          task: t.receipt,
          project,
          gold,
          origin: 'errand',
          errand: kind,
        })
        cleared.push(game.history[0])
        changed = true
      } else if (e) {
        // A new rhythm can call off an errand. Picking up the work can't: the
        // finding may fade while you edit, but the errand waits for the result.
        if (!awake || (kind === 'quiet' && !finding)) drop(id)
        else if (kind !== 'quiet' && e.left !== size(kind, city)) {
          e.left = size(kind, city)
          e.n = Math.max(e.n, kind === 'idle' ? e.n : e.left)
          changed = true
        }
      } else if (id in waived) {
        if (kind === 'quiet' ? light.stage === 'lit' : !size(kind, city)) {
          delete waived[id]
          changed = true
        }
      } else if (finding) {
        errands[id] = { kind, project, at: now, goal: 0, ...finding, left: finding.n }
        posted.push(id)
        changed = true
      }
    }
  }
  return { posted, cleared, changed }
}

// Leave a finding alone until it goes away by itself and comes back.
export function waive(game, id) {
  if (!game.errands?.[id] || game.errands[id].done) return false
  ;(game.waived ||= {})[id] = true
  delete game.errands[id]
  delete game.changes[id]
  delete game.envoys?.[id]
  game.plan = game.plan.filter((x) => x !== id)
  if (game.timer?.id === id) game.timer = null
  return true
}

// Your attention moves before the map does. Offer the busiest project without
// a city the site of the one that has gone longest without you.
export function frontier(game, survey, projects, lights) {
  if (!survey) return null
  const pinned = game.pins.flat()
  const recent = (id) => (survey.cities[id]?.weeks || []).slice(-4).reduce((sum, n) => sum + n, 0)
  const newcomer = [...projects.values()]
    .filter((p) => !pinned.includes(p.id) && !lights.get(p.id)?.guest && recent(p.id) >= 5)
    .sort((a, b) => recent(b.id) - recent(a.id))[0]
  const quietest = pinned
    .map((id, slot) => ({ id, slot, days: id ? lights.get(id)?.days : Infinity }))
    .filter(({ id, days }) => !id || (days >= 60 && !recent(id)))
    .sort((a, b) => b.days - a.days)[0]
  return newcomer && quietest
    ? { project: newcomer.id, commits: recent(newcomer.id), slot: quietest.slot, replaces: quietest.id, days: quietest.days }
    : null
}
