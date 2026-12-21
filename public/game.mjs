export const maps = [
  {
    name: 'The Crownlands',
    art: 'kingdom',
    cities: ['parallax', 'graft', 'deputy', 'dsprrr', 'crucible', 'dowbench'],
    sites: [
      [51.5, 53.6],
      [21.2, 30],
      [79.7, 29],
      [22.5, 62.5],
      [88, 56],
      [57, 87],
    ],
    plots: [
      [36.7, 26],
      [73.5, 48],
      [72.3, 88],
    ],
  },
  {
    name: 'The Skyreach',
    art: 'reach',
    cities: ['tempest', 'scans', 'suppose', 'ellmer', 'shinychat', 'rill'],
    sites: [
      [51, 48],
      [20, 26],
      [80, 24],
      [20, 61],
      [87, 60],
      [57, 89],
    ],
    plots: [
      [35, 27],
      [71, 52],
      [41, 78],
    ],
  },
  {
    name: 'The Azure Coast',
    art: 'coast',
    cities: ['measure', 'measure.sec', 'measure-service', 'ragnar', 'vitals', '3d-printing-workshop'],
    sites: [
      [51, 53],
      [21, 28],
      [80, 30],
      [19, 60],
      [88, 56],
      [56, 87],
    ],
    plots: [
      [37, 25],
      [73, 45],
      [74, 82],
    ],
  },
]
export const wonders = [
  { name: 'Observatory', cost: 40, effect: 'Earn 5 extra gold on the first task you finish each turn.' },
  {
    name: 'Guildhall',
    cost: 55,
    effect: 'Earn 5 extra gold when you finish work in a new city after the first each turn.',
  },
  { name: 'Sunspire', cost: 75, effect: 'Collect 20 extra gold for finishing a full three-task plan.' },
]
export const seasons = ['Spring', 'Summer', 'Autumn', 'Winter']
export const season = (game) => (game.turn - 1) % 4
export const date = (game) => seasons[season(game)] + ', Year ' + Math.ceil(game.turn / 4)
export const today = () => {
  const now = new Date()
  return new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function catalog(inventory, game) {
  const projects = new Map([...inventory.projects, ...game.custom].map((p) => [p.id, p]))
  const source = new Map(inventory.tasks.map((t) => [t.id, t]))
  const tasks = new Map()
  // Preserve local notes and planned work if a refresh drops a ticket.
  for (const [id, copy] of Object.entries(game.copies)) {
    if (!source.has(id)) source.set(id, { ...copy, missing: copy.source !== 'manual' })
  }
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

export function initial(inventory) {
  const available = new Set(inventory.projects.map((p) => p.id))
  const extras = inventory.projects
    .map((p) => p.id)
    .filter((id) => !maps.some((m) => m.cities.includes(id)))
  const game = {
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

export function remember(game, t) {
  if (!game.copies[t.id]) {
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
export function reward(game, t) {
  if (game.history.some((e) => e.kind === 'complete' && (e.task === t.id || e.links?.includes(t.id))))
    return 0
  const cities = new Set(
    earned(game)
      .filter((e) => e.turn === game.turn)
      .map((e) => e.project),
  )
  let amount = game.plan.includes(t.id) ? 15 : 10
  if (!cities.size) amount += count(game, 0) * 5
  else if (!cities.has(t.project)) amount += count(game, 1) * 5
  return amount
}
export function complete(game, t) {
  if (t.status === 'done' || t.status === 'blocked' || t.archived) return false
  const gold = reward(game, t)
  game.gold += gold
  change(game, t, { status: 'done', finished: Date.now() })
  if (game.timer?.id === t.id) game.timer = null
  record(game, gold ? 'complete' : 'repeat', t.title, { task: t.id, project: t.project, gold })
  return true
}
export function build(game, index) {
  if (!Number.isInteger(index) || index < 0 || index >= maps.length * 3 || game.built.includes(index))
    return false
  const wonder = wonders[index % 3]
  if (game.gold < wonder.cost) return false
  game.built.push(index)
  game.gold -= wonder.cost
  record(game, 'build', wonder.name + ' · ' + maps[Math.floor(index / 3)].name, { gold: -wonder.cost })
  return true
}
export function report(game, tasks) {
  const done = game.plan.filter((id) => tasks.get(id)?.status === 'done')
  const carry = game.plan.filter((id) => ['todo', 'doing'].includes(tasks.get(id)?.status))
  const perfect =
    done.length === 3 &&
    done.every((id) =>
      game.history.some(
        (e) => e.kind === 'complete' && e.turn === game.turn && (e.task === id || e.links?.includes(id)),
      ),
    )
  return { done, carry, gold: perfect ? 15 + count(game, 2) * 20 : 0 }
}
export function endTurn(game, tasks, note) {
  const { done, carry, gold } = report(game, tasks)
  game.gold += gold
  record(
    game,
    'turn',
    date(game) + ' · ' + done.length + ' of ' + game.plan.length + ' planned tasks finished',
    { gold, note },
  )
  game.plan = carry
  game.turn++
}

export function rank(t, game) {
  const index = game.plan.indexOf(t.id)
  if (t.status === 'done') return 1000
  if (t.status === 'blocked') return 500
  if (index >= 0) return index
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

export function suggest(game, tasks, limit = 3) {
  if (limit <= 0) return []
  const recent = recentCompletions(game)
  const candidates = [...tasks.values()]
    .filter((t) => !game.plan.includes(t.id) && actionable(t))
    .map((t) => ({ t, score: rank(t, game) - (freshUnlock(t, recent) ? 35 : 0) }))
  const picked = []
  const seen = new Set()
  // Diversity only breaks ties. An urgent second task in a city still wins.
  while (picked.length < limit && candidates.length) {
    candidates.sort(
      (a, b) =>
        a.score - b.score ||
        (a.t.due || '~').localeCompare(b.t.due || '~') ||
        Number(seen.has(a.t.project)) - Number(seen.has(b.t.project)) ||
        a.t.id.localeCompare(b.t.id),
    )
    const { t } = candidates.shift()
    picked.push(t)
    seen.add(t.project)
  }
  return picked
}

export function reason(t, game = {}) {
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
