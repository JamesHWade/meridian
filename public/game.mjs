import { errandTask } from './errands.mjs'
import { decree, decreeBonus } from './decrees.mjs'
import { maps, wonders, seasons } from './world.mjs'

export { maps, wonders, seasons }
export const totalWonders = maps.length * wonders.length
export const season = (game) => (game.turn - 1) % seasons.length
export const date = (game) => seasons[season(game)] + ', Year ' + Math.ceil(game.turn / seasons.length)
export const today = () => {
  const now = new Date()
  return new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function catalog(inventory, game, now = Date.now()) {
  const projects = new Map([...inventory.projects, ...game.custom].map((p) => [p.id, p]))
  const source = new Map(inventory.tasks.map((t) => [t.id, t]))
  const tasks = new Map()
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
    if (!projects.has(t.project))
      projects.set(t.project, { id: t.project, name: t.project, group: 'Offline' })
    tasks.set(id, task)
  }
  for (const t of tasks.values()) {
    const deps = [...(t.blockedBy || []), ...(t.dependency ? [t.dependency] : [])]
    t.waiting = deps.filter((id) => tasks.get(id)?.status !== 'done')
    if (t.status === 'done') continue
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
  return { tasks, projects }
}

export function externalGate(t, tasks) {
  const unresolved = t.waiting.filter((id) => !tasks.has(id))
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

export function initial(inventory) {
  const available = new Set(inventory.projects.map((p) => p.id))
  const extras = inventory.projects
    .map((p) => p.id)
    .filter((id) => !maps.some((m) => m.cities.includes(id)))
  const game = {
    schema: SCHEMA_VERSION,
    turn: 1,
    gold: 25,
    region: 0,
    custom: [],
    changes: {},
    copies: {},
    plan: [],
    history: [],
    built: [],
    pins: maps.map((m) => m.cities.map((id) => (available.has(id) ? id : extras.shift() || null))),
    sound: false,
    ambience: true,
    music: true,
  }
  const { tasks } = catalog(inventory, game)
  // Start from the first-build sequence in Parallax's tracker.
  const picks = [
    ['parallax', '02'],
    ['parallax', '05'],
    ['dowbench', '01'],
  ]
  for (const [project, n] of picks) {
    const t = [...tasks.values()].find(
      (t) =>
        t.project === project &&
        t.status === 'todo' &&
        t.ref.includes('first-investigation/issues/' + n + '-'),
    )
    if (t) plan(game, t)
  }
  return game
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
  const fallbackPins = maps.map((m) => m.cities.map(() => null))
  game.pins = maps.map((_, r) => {
    const row = Array.isArray(game.pins?.[r]) ? game.pins[r] : fallbackPins[r]
    return Array.from({ length: 6 }, (_, s) => (typeof row[s] === 'string' && row[s] ? row[s] : null))
  })
  game.sound = !!game.sound
  game.ambience = game.ambience !== false
  game.music = game.music !== false
  return game
}

// Errands live in their own ledger, so they need no saved copy.
export function remember(game, t) {
  if (t.source !== 'errand' && !game.copies[t.id]) {
    const copy = { ...t }
    delete copy.waiting
    delete copy.unlocks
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
  if (fields.archived || fields.status === 'blocked') game.plan = game.plan.filter((id) => id !== t.id)
}
export const earned = (game) => game.history.filter((e) => e.kind === 'complete')
export const level = (game, id) =>
  1 + Math.floor(earned(game).filter((e) => e.project === id).length / 3)
export function record(game, kind, title, details = {}) {
  game.history.unshift({ kind, title, time: Date.now(), turn: game.turn, ...details })
}
const count = (game, type) => game.built.filter((i) => i % 3 === type).length
// Upkeep recurs, so each errand carries its own receipt.
const receipt = (t) => t.receipt || t.id
const credited = (e, t) =>
  e.kind === 'complete' && (e.task === receipt(t) || !!e.links?.includes(receipt(t)))

// Itemized, so the game can always say why something pays what it pays.
export function payout(game, t) {
  if (game.history.some((e) => credited(e, t))) return []
  const wins = earned(game).filter((e) => e.turn === game.turn)
  const parts = [[t.bounty ? 'Bounty' : 'Task', t.bounty || 10]]
  const add = (label, gold) => gold && parts.push([label, gold])
  add('Planned', game.plan.includes(t.id) ? 5 : 0)
  if (!wins.length) add('Observatory', count(game, 0) * 5)
  else if (!wins.some((e) => e.project === t.project)) add('Guildhall', count(game, 1) * 5)
  add(decree(game)?.name, decreeBonus(game, t, wins))
  return parts
}
export const reward = (game, t) => payout(game, t).reduce((sum, [, gold]) => sum + gold, 0)
export function complete(game, t) {
  if (t.status === 'done' || t.status === 'blocked' || t.archived || t.source === 'errand') return false
  const gold = reward(game, t)
  game.gold += gold
  change(game, t, { status: 'done', finished: Date.now() })
  if (game.timer?.id === t.id) game.timer = null
  record(game, gold ? 'complete' : 'repeat', t.title, { task: t.id, project: t.project, gold })
  return true
}
// Every wonder makes the next one dearer.
export const price = (game, index) =>
  Math.round((wonders[index % 3].cost * (1 + game.built.length / 2)) / 5) * 5
export function build(game, index) {
  if (!Number.isInteger(index) || index < 0 || index >= maps.length * 3 || game.built.includes(index))
    return false
  const wonder = wonders[index % 3]
  const cost = price(game, index)
  if (game.gold < cost) return false
  game.built.push(index)
  game.gold -= cost
  record(game, 'build', wonder.name + ' · ' + maps[Math.floor(index / 3)].name, { gold: -cost })
  return true
}

// Lit cities send tribute when a turn ends. Mist stops the caravans but takes
// nothing away. A turn with nothing finished in it has nothing to celebrate.
export function tribute(game, lights) {
  const cities = game.pins
    .flat()
    .filter((id) => id && lights?.has(id))
    .map((id) => {
      const { stage } = lights.get(id)
      const full = 2 + Math.min(10, level(game, id))
      return { id, stage, gold: stage === 'lit' ? full : stage === 'fading' ? Math.ceil(full / 2) : 0 }
    })
  const awake = cities.filter((c) => c.stage !== 'resting')
  const radiant = awake.length >= 6 && awake.every((c) => c.stage === 'lit')
  const sum = cities.reduce((total, c) => total + c.gold, 0)
  const worked = earned(game).some((e) => e.turn === game.turn)
  return { cities, radiant, worked, gold: worked ? Math.round(sum * (radiant ? 1.5 : 1)) : 0 }
}
export function report(game, tasks, lights) {
  const done = game.plan.filter((id) => tasks.get(id)?.status === 'done')
  const carry = game.plan.filter((id) => ['todo', 'doing'].includes(tasks.get(id)?.status))
  const perfect =
    done.length === 3 &&
    done.every((id) => game.history.some((e) => e.turn === game.turn && credited(e, tasks.get(id))))
  const wager = decree(game)?.id === 'wager' ? 60 : 0
  return {
    done,
    carry,
    gold: perfect ? 15 + count(game, 2) * 20 + wager : 0,
    tribute: tribute(game, lights),
  }
}
export function endTurn(game, tasks, note, lights) {
  const result = report(game, tasks, lights)
  const { done, carry } = result
  const gold = result.gold + result.tribute.gold
  game.gold += gold
  record(
    game,
    'turn',
    date(game) + ' · ' + done.length + ' of ' + game.plan.length + ' planned tasks finished',
    { gold, note },
  )
  game.plan = carry
  for (const [id, e] of Object.entries(game.errands || {})) if (e.done) delete game.errands[id]
  game.turn++
  return result
}

export function rank(t, game) {
  const index = game.plan.indexOf(t.id)
  if (t.status === 'done') return 1000
  if (t.status === 'blocked') return 500
  if (index >= 0) return index
  if (t.source === 'errand') return 190 - t.bounty
  return (
    200 -
    Math.min(30, t.unlocks.length * 8) -
    (t.status === 'doing' ? 80 : 0) -
    (t.priority === 'high' ? 40 : 0) -
    (t.due && t.due <= today() ? 60 : 0) -
    (t.ref?.includes('first-investigation') ? 25 : 0) -
    (t.role === 'ready-for-agent' ? 6 : 0) -
    (game.pins[game.region].includes(t.project) ? 15 : 0) -
    (t.source === 'manual' ? 20 : 0) +
    (t.priority === 'low' ? 30 : 0) +
    (t.missing ? 90 : 0)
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
    !t.stale &&
    !t.archived &&
    (t.status === 'todo' || t.status === 'doing') &&
    !suggestionRoles.has(t.role) &&
    !t.waiting?.length
  )
}

// Keep one place for upkeep, or two under a decree that calls for it. The
// busiest city would otherwise take every slot.
export function suggest(game, tasks, limit = 3) {
  if (limit <= 0) return []
  const recent = recentCompletions(game)
  const candidates = [...tasks.values()]
    .filter((t) => !game.plan.includes(t.id) && actionable(t))
    .map((t) => ({ t, score: rank(t, game) - (freshUnlock(t, recent) ? 35 : 0) }))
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
  const slots = Math.min(
    errands.length,
    limit,
    Math.max((id === 'lamps' || id === 'harbor' ? 2 : 1) - planned, limit - work.length, 0),
  )
  const orders = choose(work, limit - slots)
  return [...orders, ...choose(errands, slots)]
}

export function reason(t, game = {}) {
  if (t.source === 'errand') return t.hint
  if (freshUnlock(t, recentCompletions(game))) return 'Newly unlocked'
  if (t.unlocks?.length) return `Unlocks ${t.unlocks.length} task${t.unlocks.length === 1 ? '' : 's'}`
  const due = dueDays(t.due)
  if (due < 0) return `Overdue by ${-due} day${due === -1 ? '' : 's'}`
  if (t.status === 'doing') return 'In progress'
  if (due === 0) return 'Due today'
  if (due === 1) return 'Due tomorrow'
  if (t.priority === 'high') return 'High priority'
  if (t.role === 'ready-for-agent') return 'Ready for an agent'
  return 'Ready to start'
}

export function nextMove(game, tasks) {
  const timer = game.timer?.id
  if (game.plan.includes(timer) && actionable(tasks.get(timer))) return tasks.get(timer)
  return game.plan.map((id) => tasks.get(id)).find(actionable)
}
