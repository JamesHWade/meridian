import { errandTask } from './errands.mjs'
import { decree, decreeBonus } from './decrees.mjs'
import { buildHold, handoff } from './handoff.mjs'
import { march, tidy } from './campaigns.mjs'
import { tidyTalk } from './dialogue.mjs'
import { tidyCities } from './delight.mjs'
import { rules } from './rules.mjs'
import { maps, wonders, seasons } from './world.mjs'

export { maps, wonders, seasons }
export const totalWonders = maps.length * wonders.length
export const season = (game) => (game.turn - 1) % seasons.length
export const date = (game) => seasons[season(game)] + ', Year ' + Math.ceil(game.turn / seasons.length)
export const dayOf = (time = Date.now()) => {
  const at = new Date(time)
  return new Date(+at - at.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
export const today = () => dayOf()
const numerals = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']
export const numeral = (n) => numerals[n] || String(n)

export function catalog(inventory, game, now = Date.now()) {
  const projects = new Map([...inventory.projects, ...game.custom].map((p) => [p.id, p]))
  const clonedRepos = new Set(
    [...projects.values()].map((p) => p.repo?.toLowerCase()).filter(Boolean),
  )
  for (const wp of inventory.portfolio?.watchports || []) {
    const repo = typeof wp?.repo === 'string' ? wp.repo.toLowerCase() : ''
    if (!repo || clonedRepos.has(repo)) continue
    const id = 'watchport:' + repo
    if (!projects.has(id)) {
      projects.set(id, {
        id,
        name: wp.name || repo.split('/').at(-1),
        repo,
        group: 'Foreign',
        watchport: true,
      })
    }
  }
  const source = new Map(inventory.tasks.map((t) => [t.id, t]))
  const tasks = new Map()
  const closed = new Set(inventory.closed?.map((t) => t.id))
  // Preserve local notes and planned work if a refresh drops a ticket.
  for (const [id, copy] of Object.entries(game.copies)) {
    if (!source.has(id)) source.set(id, { ...copy, missing: copy.source !== 'manual' })
  }
  for (const [id, e] of Object.entries(game.errands || {})) source.set(id, errandTask(id, e, now))
  for (const [id, t] of source) {
    const task = {
      ...t,
      ...game.changes[id],
      unlocks: [],
      sourceBlocked: t.sourceBlocked ?? (t.status === 'blocked' && !t.blockedBy?.length && !t.requires),
    }
    // A local completion tick follows its acceptance text across a rescan.
    if (task.ticks)
      task.checklist = (task.checklist || []).map((c) => {
        const tick = task.ticks.find((x) => x.text === c.text)
        return tick ? { ...c, done: tick.done } : c
      })
    // A saved copy closes with its ticket, unless you reopened it here.
    if (task.missing && closed.has(id) && game.changes[id]?.status !== 'todo') task.status = 'done'
    if (!projects.has(t.project))
      projects.set(t.project, { id: t.project, name: t.project, group: 'Offline' })
    if (task.openPulls?.length && inventory.errors?.[t.project]) task.pullsStale = true
    tasks.set(id, task)
  }
  for (const t of tasks.values()) {
    const deps = [...(t.blockedBy || []), ...(t.dependency ? [t.dependency] : [])]
    t.waiting = deps.filter((id) => tasks.get(id)?.status !== 'done')
    if (t.status === 'done') continue
    // Also cover "Part of" links and older imports without a child count.
    const parent = t.parent && !t.missing && tasks.get(t.parent)
    if (parent && parent !== t) parent.hasOpenChildren = true
    const manualBlock =
      game.changes[t.id]?.status === 'blocked' || (t.source === 'manual' && t.status === 'blocked')
    const external = externalGate(t, tasks)
    const gate = external && t.clearance !== external
    const linked = t.waiting.filter((id) => tasks.has(id))
    if (manualBlock || linked.length || gate) t.status = 'blocked'
    else if (t.status === 'blocked') t.status = 'todo'
    if (!manualBlock && !gate && !t.archived && linked.length === 1) {
      tasks.get(linked[0]).unlocks.push(t.id)
    }
  }
  const campaign = march(game, tasks, inventory)
  if (campaign?.next?.state === 'ready') campaign.next.task.lead = true
  return { tasks, projects, campaign }
}

export function externalGate(t, tasks) {
  const unresolved = t.waiting.filter((id) => !tasks.has(id)).map((id) => id.replace(/^gh:/, ''))
  const sourceLock = t.source !== 'manual' && t.sourceBlocked
  return [t.requires, ...unresolved, sourceLock ? 'Source marked blocked' : '']
    .filter(Boolean)
    .join(' · ')
}

// Store only deliberate edits so refreshes can still update imported fields.
export function edits(task, fields) {
  const defaults = { priority: 'normal', memo: '', due: '', dependency: '' }
  const delta = {}
  for (const [key, value] of Object.entries(fields)) {
    if (JSON.stringify(value) !== JSON.stringify(task[key] ?? defaults[key])) delta[key] = value
  }
  return delta
}

export const SCHEMA_VERSION = 1
export const FOCUS_PRESETS = [15, 25, 45]
export const focusMinutes = (game) => (FOCUS_PRESETS.includes(game?.focusMin) ? game.focusMin : 25)
const VALID_STANCES = new Set(['sovereign', 'allied', 'foreign'])

function tidyStances(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const clean = {}
  for (const [key, value] of Object.entries(raw)) {
    if (typeof key !== 'string' || typeof value !== 'string') continue
    const target = key.trim().toLowerCase()
    const stance = value.trim().toLowerCase()
    if (target && VALID_STANCES.has(stance)) clean[target] = stance
  }
  return clean
}

function tidyLeagues(raw) {
  if (!Array.isArray(raw)) return []
  const leagues = []
  const seen = new Set()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    const rawId = typeof entry.id === 'string' && entry.id.trim() ? entry.id : name
    const id = rawId.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
    if (!id || !name || seen.has(id)) continue
    const members = Array.isArray(entry.members)
      ? [...new Set(entry.members.filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim()))]
      : []
    if (!members.length) continue
    seen.add(id)
    leagues.push({ id, name, members })
  }
  return leagues
}

export function initial(inventory) {
  const stances = inventory.portfolio?.stances || {}
  const ids = (inventory.projects || [])
    .filter((p) => {
      if (p.watchport) return false
      const byId = stances[p.id?.toLowerCase()]
      const byRepo = p.repo ? stances[p.repo.toLowerCase()] : ''
      return (byId || byRepo) !== 'foreign'
    })
    .map((p) => p.id)
  return {
    schema: SCHEMA_VERSION,
    turn: 1,
    gold: 25,
    region: 0,
    chatter: true,
    custom: [],
    changes: {},
    copies: {},
    plan: [],
    history: [],
    built: [],
    pins: maps.map((m) => m.slots.map(() => ids.shift() || null)),
    stances: {},
    leagues: [],
    dismissedLeagues: [],
    portSeals: [],
    sound: false,
    ambience: true,
    music: true,
  }
}

// Normalize older or partial saves cleanly without dropping player progress.
export function migrate(raw, inventory = { projects: [], tasks: [] }) {
  if (!raw || typeof raw !== 'object') return initial(inventory)
  const game = { ...raw }
  game.schema = Math.max(SCHEMA_VERSION, Number.isInteger(game.schema) ? game.schema : 0)
  game.turn = Number.isInteger(game.turn) && game.turn >= 1 ? game.turn : 1
  game.gold = Number.isFinite(game.gold) && game.gold >= 0 ? Math.round(game.gold) : 0
  game.region = Number.isInteger(game.region) ? ((game.region % maps.length) + maps.length) % maps.length : 0
  game.custom = Array.isArray(game.custom) ? game.custom : []
  game.changes = game.changes && typeof game.changes === 'object' ? game.changes : {}
  game.copies = game.copies && typeof game.copies === 'object' ? game.copies : {}
  game.plan = Array.isArray(game.plan) ? game.plan.slice(0, 3) : []
  game.history = Array.isArray(game.history) ? game.history : []
  game.built = Array.isArray(game.built)
    ? [...new Set(game.built.filter((i) => Number.isInteger(i) && i >= 0 && i < maps.length * 3))]
    : []
  game.raised = Object.fromEntries(
    Object.entries(game.raised || {}).filter(([i, n]) => game.built.includes(+i) && Number.isInteger(n) && n > 0),
  )
  // A wonder with no memory of being watched has already been seen.
  const shown = Object.entries(game.shown && typeof game.shown === 'object' ? game.shown : {})
  game.shown = Object.fromEntries(
    shown.filter(([i, n]) => +i >= 0 && +i < totalWonders && Number.isInteger(n) && n >= 0 && n <= raisedTo(game, +i)),
  )
  const fallbackPins = maps.map((m) => m.slots.map(() => null))
  game.pins = maps.map((_, r) => {
    const row = Array.isArray(game.pins?.[r]) ? game.pins[r] : fallbackPins[r]
    return Array.from({ length: 6 }, (_, s) => (typeof row[s] === 'string' && row[s] ? row[s] : null))
  })
  game.stances = tidyStances(game.stances)
  game.leagues = tidyLeagues(game.leagues)
  game.dismissedLeagues = Array.isArray(game.dismissedLeagues)
    ? [...new Set(game.dismissedLeagues.filter((key) => typeof key === 'string'))]
    : []
  game.portSeals = Array.isArray(game.portSeals)
    ? game.portSeals
        .filter((s) => s && typeof s.id === 'string' && s.id && typeof s.name === 'string' && s.name)
        .map((s) => ({ id: s.id, name: s.name, repo: typeof s.repo === 'string' ? s.repo : '', at: Number(s.at) || 0 }))
    : []
  game.sound = !!game.sound
  game.ambience = game.ambience !== false
  game.music = game.music !== false
  game.chatter = game.chatter !== false
  game.peril = game.peril === 'cozy' ? 'cozy' : 'standard'
  if (FOCUS_PRESETS.includes(game.focusMin)) game.focusMin = game.focusMin
  else delete game.focusMin
  if (game.milestones && typeof game.milestones === 'object' && !Array.isArray(game.milestones)) {
    const clean = {}
    for (const [k, v] of Object.entries(game.milestones)) {
      if (typeof k === 'string' && k && Number.isFinite(v)) clean[k] = v
    }
    game.milestones = clean
  } else if ('milestones' in game) {
    delete game.milestones
  }
  if (game.study && typeof game.study === 'object' && !Array.isArray(game.study)) {
    const clean = {}
    for (const [eid, rawBucket] of Object.entries(game.study)) {
      if (!eid || !rawBucket || typeof rawBucket !== 'object' || Array.isArray(rawBucket)) continue
      const days = Array.isArray(rawBucket.days)
        ? [...new Set(rawBucket.days.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))]
        : []
      const seen =
        typeof rawBucket.seen === 'string' && rawBucket.seen.length % 10 === 0 ? rawBucket.seen : ''
      clean[eid] = {
        total: Number.isInteger(rawBucket.total) && rawBucket.total >= 0 ? rawBucket.total : 0,
        days,
        olderDays: Number.isInteger(rawBucket.olderDays) && rawBucket.olderDays > 0 ? rawBucket.olderDays : 0,
        seen,
        last: Number.isFinite(rawBucket.last) && rawBucket.last > 0 ? rawBucket.last : 0,
        ...(typeof rawBucket.cutoff === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawBucket.cutoff)
          ? { cutoff: rawBucket.cutoff }
          : {}),
      }
    }
    game.study = clean
  } else if ('study' in game) {
    delete game.study
  }
  if (Array.isArray(game.dispatches)) {
    game.dispatches = game.dispatches
      .filter((d) => d && typeof d.title === 'string' && d.title.trim())
      .slice(0, 60)
  } else if ('dispatches' in game) {
    delete game.dispatches
  }
  game.talk = tidyTalk(game.talk)
  if (!game.talk) delete game.talk
  const cities = tidyCities(game.cities)
  if (cities) game.cities = cities
  else delete game.cities
  const { day, was } = game.morning || {}
  if (/^\d{4}-\d{2}-\d{2}$/.test(day) && ['sent', 'dismissed'].includes(was)) game.morning = { day, was }
  else delete game.morning
  if (game.waived && typeof game.waived === 'object' && !Array.isArray(game.waived)) {
    const clean = {}
    for (const [id, value] of Object.entries(game.waived)) {
      if (value === true) clean[id] = true
      else if (Array.isArray(value)) {
        const items = [...new Set(value.filter((x) => typeof x === 'string' && x))]
        if (items.length) clean[id] = items
      }
    }
    game.waived = clean
  } else if ('waived' in game) {
    delete game.waived
  }
  tidy(game)
  return game
}

// Errands live in their own ledger, so they need no saved copy.
export function remember(game, t) {
  if (t.source !== 'errand' && !game.copies[t.id]) {
    const copy = { ...t }
    delete copy.waiting
    delete copy.unlocks
    delete copy.lead
    delete copy.hasOpenChildren
    delete copy.openPulls
    delete copy.pullsStale
    game.copies[t.id] = copy
  }
}
export function plan(game, t) {
  if (
    game.plan.includes(t.id) ||
    game.plan.length >= 3 ||
    ['done', 'blocked'].includes(t.status) ||
    t.archived
  )
    return false
  remember(game, t)
  game.plan.push(t.id)
  return true
}
export function change(game, t, fields) {
  remember(game, t)
  game.changes[t.id] = { ...game.changes[t.id], ...fields }
  // Finished or shelved work has nobody left to wait for.
  if (fields.archived || fields.status === 'done') delete game.envoys?.[t.id]
  if (fields.archived || fields.status === 'blocked') game.plan = game.plan.filter((id) => id !== t.id)
}
export const earned = (game) => game.history.filter((e) => e.kind === 'complete')
export const level = (game, id) =>
  1 + Math.floor(earned(game).filter((e) => e.project === id).length / 3)
export function record(game, kind, title, details = {}) {
  game.history.unshift({ kind, title, time: Date.now(), turn: game.turn, ...details })
}

// A city counts once a day, however much was finished there. Agents can close
// forty tasks in an afternoon, but only you can come back tomorrow.
const tended = (e) => e.kind === 'complete' && e.project && e.errand !== 'behind'
export const days = (game, test = () => true) =>
  new Set(game.history.filter((e) => tended(e) && test(e)).map((e) => e.project + ' ' + dayOf(e.time))).size

export const ageOf = (game) => 1 + game.history.filter((e) => e.kind === 'age').length
export const rank = (game, index) => (game.built.includes(index) ? 1 + (game.raised?.[index] || 0) : 0)
export const wonderTitle = (index, rank = 1) =>
  wonders[index % wonders.length].name +
  ' · ' +
  maps[Math.floor(index / wonders.length)].name +
  (rank > 1 ? ' · Rank ' + numeral(rank) : '')
export const count = (game, type) =>
  game.built.filter((i) => i % 3 === type).reduce((sum, i) => sum + rank(game, i), 0)
export const stones = (game) => game.built.reduce((sum, i) => sum + rank(game, i), 0)
// Upkeep recurs, so each errand carries its own receipt.
const receipt = (t) => t.receipt || t.id
const credited = (e, t) =>
  e.kind === 'complete' && (e.task === receipt(t) || !!e.links?.includes(receipt(t)))

// A city pays in full for three tasks a day, then half, then a token. Agents
// make volume cheap, so gold follows where your attention went.
function wage(game, t, now) {
  const day = dayOf(now)
  const n = earned(game).filter(
    (e) => e.project === t.project && e.origin !== 'errand' && dayOf(e.time) === day,
  ).length
  return n < 3 ? rules.taskFirst : n < 6 ? rules.taskNext : rules.taskRest
}

// Itemized, so the game can always say why something pays what it pays.
export function payout(game, t, now = Date.now()) {
  if (game.history.some((e) => credited(e, t))) return []
  const wins = earned(game).filter((e) => e.turn === game.turn)
  const parts = [[t.bounty ? 'Bounty' : 'Task', t.bounty || wage(game, t, now)]]
  const add = (label, gold) => gold && parts.push([label, gold])
  add('Planned', game.plan.includes(t.id) ? rules.planned : 0)
  if (!wins.length) add('Observatory', count(game, 0) * rules.observatory)
  else if (!wins.some((e) => e.project === t.project)) add('Guildhall', count(game, 1) * rules.guildhall)
  add(decree(game)?.name, decreeBonus(game, t, wins))
  return parts
}
export const reward = (game, t, now) => payout(game, t, now).reduce((sum, [, gold]) => sum + gold, 0)
export function complete(game, t) {
  if (t.status === 'done' || t.status === 'blocked' || t.archived || t.source === 'errand') return false
  const gold = reward(game, t)
  game.gold += gold
  change(game, t, { status: 'done', finished: Date.now() })
  if (game.timer?.id === t.id) game.timer = null
  record(game, gold ? 'complete' : 'repeat', t.title, {
    task: t.id,
    project: t.project,
    gold,
    ...(t.unlocks?.length ? { opened: t.unlocks.length } : {}),
  })
  return true
}
// Gold breaks the ground, and the next finished tasks raise the wonder. The
// history holds both, so progress survives reloads, imports and Undo without a
// counter of its own.
export const COURSES = 3
const siteRecord = (e) =>
  e.kind === 'ground' && Number.isInteger(e.wonder) && e.wonder >= 0 && e.wonder < totalWonders
export function works(game) {
  const sites = new Map()
  let wins = 0
  for (const e of game.history) {
    if (e.kind === 'complete') wins++
    else if (siteRecord(e) && !sites.has(e.wonder) && e.rank === rank(game, e.wonder) + 1)
      sites.set(e.wonder, { wonder: e.wonder, rank: e.rank, done: Math.min(wins, COURSES) })
  }
  return [...sites.values()]
}
export const siteIn = (game, region) =>
  works(game).find((s) => Math.floor(s.wonder / wonders.length) === region)

// Finished sites join the realm here and nowhere else.
export function settle(game) {
  const risen = works(game).filter((s) => s.done >= COURSES)
  for (const { wonder, rank: n } of risen) {
    if (n > 1) (game.raised ||= {})[wonder] = n - 1
    else game.built.push(wonder)
    record(game, 'build', wonderTitle(wonder, n), { wonder, rank: n })
  }
  return risen
}

const favourite = (region, type, taken) => {
  const free = maps[region].grounds.filter((g) => !taken.has(g))
  return free.find((g) => g.suits === type) || free[0]
}
// Where each wonder of a region stands. Wonders from before there was a choice
// take the ground that suits them.
export function standing(game, region) {
  const spots = new Map()
  const taken = new Set()
  const chosen = (index) => {
    const id = game.history.find((e) => siteRecord(e) && e.wonder === index)?.ground
    return maps[region].grounds.find((g) => g.id === id)
  }
  const site = siteIn(game, region)?.wonder
  const here = wonders
    .map((_, n) => region * wonders.length + n)
    .filter((index) => game.built.includes(index) || index === site)
    .sort((a, b) => Number(!!chosen(b)) - Number(!!chosen(a)))
  for (const index of here) {
    const wish = chosen(index)
    const spot = wish && !taken.has(wish) ? wish : favourite(region, index % wonders.length, taken)
    taken.add(spot)
    spots.set(index, spot)
  }
  return spots
}
// The grounds a wonder could take, best first. One that stands stays put.
export function openGrounds(game, index) {
  const region = Math.floor(index / wonders.length)
  const spots = standing(game, region)
  if (spots.has(index)) return [spots.get(index)]
  const taken = new Set(spots.values())
  const best = favourite(region, index % wonders.length, taken)
  return [best, ...maps[region].grounds.filter((g) => g !== best && !taken.has(g))]
}

// What the player has already watched rise. The rest waits for the map.
export const raisedTo = (game, index) =>
  rank(game, index) * COURSES + (works(game).find((s) => s.wonder === index)?.done || 0)
export const shownTo = (game, index) => game.shown?.[index] ?? raisedTo(game, index)
export const unseen = (game) =>
  Array.from({ length: totalWonders }, (_, index) => index).filter(
    (index) => shownTo(game, index) < raisedTo(game, index),
  )

// Every wonder makes the next one dearer, from the day its ground is broken.
// Once all nine stand, raising them compounds, so gold keeps its meaning
// however fast it arrives.
export function price(game, index) {
  const n = stones(game) + works(game).length
  const scale = n < totalWonders ? 1 + n / 2 : (1 + totalWonders / 2) * 1.1 ** (n - totalWonders)
  return Math.round((wonders[index % 3].cost * scale) / 5) * 5
}
// Each age lets every wonder rise by one rank.
export const raisable = (game, index) => rank(game, index) < ageOf(game)
// Break ground. Each region keeps one site going, and the price is paid here.
export function build(game, index, ground = '') {
  if (!Number.isInteger(index) || index < 0 || index >= totalWonders || !raisable(game, index))
    return false
  if (siteIn(game, Math.floor(index / wonders.length))) return false
  const cost = price(game, index)
  if (game.gold < cost) return false
  const grounds = openGrounds(game, index)
  const spot = grounds.find((g) => g.id === ground) || grounds[0]
  const next = rank(game, index) + 1
  game.gold -= cost
  ;(game.shown ||= {})[index] = (next - 1) * COURSES
  record(game, 'ground', 'Ground broken · ' + wonderTitle(index, next), {
    gold: -cost,
    wonder: index,
    rank: next,
    ground: spot.id,
  })
  return true
}

// Lit cities send tribute when a turn ends. Mist stops the caravans but takes
// nothing away. In standard peril mode, a besieged or raided city also halts
// tribute until defended, and a strained city sends half. A turn with nothing
// finished in it has nothing to celebrate. The caravans travel once a day, so
// ending turns faster brings no more gold.
export function tribute(game, lights, now = Date.now(), postures = null) {
  const cozy = game.peril === 'cozy'
  const cities = game.pins
    .flat()
    .filter((id) => id && lights?.has(id))
    .map((id) => {
      const { stage } = lights.get(id)
      const posture = cozy ? 'calm' : postures?.get(id)?.state || 'calm'
      const full = rules.tributeBase + Math.min(rules.tributeMost, level(game, id))
      let gold = stage === 'lit' ? full : stage === 'fading' ? Math.ceil(full / 2) : 0
      if (posture === 'besieged' || posture === 'raided') gold = 0
      else if (posture === 'strained' && stage === 'lit') gold = Math.ceil(full / 2)
      return { id, stage, posture, gold }
    })
  const awake = cities.filter((c) => c.stage !== 'resting')
  const radiant =
    awake.length >= 6 &&
    awake.every((c) => c.stage === 'lit' && c.posture !== 'besieged' && c.posture !== 'raided')
  const sum = cities.reduce((total, c) => total + c.gold, 0)
  const worked = earned(game).some((e) => e.turn === game.turn)
  const came = game.history.some((e) => e.kind === 'turn' && e.tribute && dayOf(e.time) === dayOf(now))
  const gold = worked && !came ? Math.round(sum * (radiant ? rules.radiant : 1)) : 0
  return { cities, radiant, worked, came, gold }
}
export function report(game, tasks, lights, postures = null) {
  const done = game.plan.filter((id) => tasks.get(id)?.status === 'done')
  const carry = game.plan.filter((id) => ['todo', 'doing'].includes(tasks.get(id)?.status))
  const perfect =
    done.length === 3 &&
    done.every((id) => game.history.some((e) => e.turn === game.turn && credited(e, tasks.get(id))))
  const wager = decree(game)?.id === 'wager' ? rules.wager : 0
  return {
    done,
    carry,
    gold: perfect ? rules.fullPlan + count(game, 2) * rules.treasury + wager : 0,
    tribute: tribute(game, lights, Date.now(), postures),
  }
}
export function endTurn(game, tasks, note, lights, postures = null) {
  const result = report(game, tasks, lights, postures)
  const { done, carry } = result
  const gold = result.gold + result.tribute.gold
  game.gold += gold
  record(
    game,
    'turn',
    date(game) + ' · ' + done.length + ' of ' + game.plan.length + ' planned tasks finished',
    {
      gold,
      note,
      tribute: result.tribute.gold,
      full: result.gold > 0,
      radiant: result.tribute.worked && result.tribute.radiant,
    },
  )
  game.plan = carry
  for (const [id, e] of Object.entries(game.errands || {})) if (e.done) delete game.errands[id]
  game.turn++
  return result
}

export function urgency(t, game) {
  const index = game.plan.indexOf(t.id)
  if (t.status === 'done') return 1000
  if (t.status === 'blocked') return 500
  if (index >= 0) return index
  if (t.source === 'errand') return 190 - t.bounty
  return (
    200 -
    Math.min(30, t.unlocks.length * 8) -
    (t.lead ? 18 : 0) -
    (t.status === 'doing' ? 80 : 0) -
    (t.priority === 'high' ? 40 : 0) -
    (t.due && t.due <= today() ? 60 : 0) -
    (handoff(t).lane === 'scout' ? 0 : 6) -
    (t.checklist?.length ? 6 : 0) -
    (game.pins[game.region].includes(t.project) ? 15 : 0) -
    (t.source === 'manual' ? 20 : 0) +
    (t.priority === 'low' ? 30 : 0) +
    (t.missing ? 90 : 0) +
    (t.awaiting ? 90 : 0)
  )
}

const suggestionRoles = new Set(['needs-info', 'needs-triage', 'wontfix'])

function recentCompletions(game) {
  return new Set(
    (game.history || [])
      .filter((e) => e.kind === 'complete' && e.turn >= game.turn - 1)
      .flatMap((e) => [e.task, ...(e.links || [])]),
  )
}

function freshUnlock(t, recent) {
  return !t.waiting?.length && (recent.has(t.dependency) || t.blockedBy?.some((id) => recent.has(id)))
}

function dueDays(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null
  return Math.round((Date.parse(value) - Date.parse(today())) / 86400000)
}

function actionable(t) {
  return (
    t &&
    !t.missing &&
    !t.awaiting &&
    !buildHold(t) &&
    !t.stale &&
    !t.archived &&
    (t.status === 'todo' || t.status === 'doing') &&
    !suggestionRoles.has(t.role) &&
    !t.waiting?.length
  )
}

export const candidate = (game, t) => !!actionable(t) && !game.plan.includes(t.id) && !game.envoys?.[t.id]

// Keep one place for upkeep, or two under a decree that calls for it. The
// busiest city would otherwise take every slot.
export function suggest(game, tasks, limit = 3) {
  if (limit <= 0) return []
  const recent = recentCompletions(game)
  const candidates = [...tasks.values()]
    .filter((t) => candidate(game, t))
    .map((t) => ({ t, score: urgency(t, game) - (freshUnlock(t, recent) ? 35 : 0) }))
  const seen = new Set()
  // Diversity only breaks ties. An urgent second task in a city still wins.
  const choose = (pool, size) => {
    const picked = []
    while (picked.length < size && pool.length) {
      pool.sort(
        (a, b) =>
          a.score - b.score ||
          (a.t.due || '~').localeCompare(b.t.due || '~') ||
          Number(seen.has(a.t.project)) - Number(seen.has(b.t.project)) ||
          a.t.id.localeCompare(b.t.id),
      )
      const { t } = pool.shift()
      picked.push(t)
      seen.add(t.project)
    }
    return picked
  }
  const upkeep = (t) => t.source === 'errand'
  const errands = candidates.filter(({ t }) => upkeep(t))
  const work = candidates.filter(({ t }) => !upkeep(t))
  const id = decree(game)?.id
  const planned = game.plan.filter((id) => tasks.get(id) && upkeep(tasks.get(id))).length
  // Under these decrees, the matching errands come first.
  if (id === 'lamps') for (const e of errands) e.score -= e.t.kind === 'quiet' ? 100 : 0
  if (id === 'harbor') for (const e of errands) e.score += e.t.kind === 'quiet' ? 100 : 0
  if (id === 'bulwark') for (const e of errands) e.score -= e.t.defense ? 120 : 0
  const slots = Math.min(
    errands.length,
    limit,
    Math.max((id === 'lamps' || id === 'harbor' || id === 'bulwark' ? 2 : 1) - planned, limit - work.length, 0),
  )
  const orders = choose(work, limit - slots)
  return [...orders, ...choose(errands, slots)]
}

export function reason(t, game = {}) {
  if (t.source === 'errand') return t.hint
  if (freshUnlock(t, recentCompletions(game))) return 'Newly unlocked'
  if (t.lead && !(t.due && t.due <= today())) return 'Next on your campaign'
  if (t.unlocks?.length) return `Unlocks ${t.unlocks.length} task${t.unlocks.length === 1 ? '' : 's'}`
  const due = dueDays(t.due)
  if (due < 0) return `Overdue by ${-due} day${due === -1 ? '' : 's'}`
  if (t.status === 'doing') return 'In progress'
  if (due === 0) return 'Due today'
  if (due === 1) return 'Due tomorrow'
  if (t.priority === 'high') return 'High priority'
  return handoff(t).why
}

export function nextMove(game, tasks) {
  const timer = game.timer?.id
  if (game.plan.includes(timer) && actionable(tasks.get(timer))) return tasks.get(timer)
  return game.plan.map((id) => tasks.get(id)).find((t) => actionable(t) && !game.envoys?.[t.id])
}
