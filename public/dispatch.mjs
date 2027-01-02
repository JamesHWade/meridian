import { backendPicker, chooseBackend, connect, directNotice, preferredBackend, rememberBackend, unavailableGuide, unavailableNote } from './backends.mjs'
// The morning dispatch. Once a day, propose what to hand out, then send it all
// with one approval. Choosing is pure. Sending goes one session at a time.
import { decree } from './decrees.mjs'
import { button, esc, morphChildren } from './dom.mjs'
import { reason, smallPrint, suggest, urgency } from './game.mjs'
import { groupName, named, NAME_LIMIT, sharedNote, strayed } from './groups.mjs'
import { buildHold, flights, handoff, phases, REVIEW_LIMIT, yours } from './handoff.mjs'
import { icon } from './icons.mjs'
import { CHECK, lastLeft } from './question.mjs'
import { leftLine, listed, progress } from './left.mjs'
import { keepPlace } from './drafts.mjs'
import { advisorBar } from './cast.mjs'
import { pages } from './dialogue.mjs'
import {
  agentSelection,
  dispatchable,
  draftError,
  efforts,
  fingerprint,
  keepAgent,
  lastAgent,
  providerNames,
  threadUrl,
} from './sessions.mjs'
import { namedIn, suggestSkill, withSkills } from './skills.mjs'

const BUILDS = 3
const SCOUTS = 2
const DAY = 24 * 60 * 60 * 1000
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')

const open = (t) => !t.archived && !t.missing && t.status !== 'done'
const words = (t) => [t.title, ...listed(t).map((c) => c.text)].join('\n')

// Issues often say in prose what they wait for and what they belong to. The
// import keeps only formal links, so read the sentence that names the number.
function ties(tasks, projects) {
  const repo = (t) => (projects.get(t.project)?.repo || '').toLowerCase()
  const list = [...tasks.values()].filter(open)
  const issues = new Map(
    list.filter((t) => t.source === 'github' && repo(t)).map((t) => [repo(t) + t.ref, t.id]),
  )
  const waits = new Set(),
    leads = new Map(),
    parents = new Set()
  for (const t of list) {
    const text = [t.notes, ...(t.checklist || []).map((c) => c.text)].join('\n')
    const said = /\b(part of|depends on|blocked by|dependenc(?:y|ies):)(.{0,200}?)(?=[.;]\s|…|$)/gim
    for (const [, tie, rest] of text.matchAll(said)) {
      for (const [, other, n] of rest.matchAll(/([\w.-]+\/[\w.-]+)?#(\d+)\b/g)) {
        const id = issues.get((other || repo(t)).toLowerCase() + '#' + n)
        if (!id || id === t.id) continue
        if (/part/i.test(tie)) parents.add(id)
        else {
          waits.add(t.id)
          leads.set(id, (leads.get(id) || 0) + 1)
        }
      }
    }
  }
  return { waits, leads, parents }
}

// A roadmap is a list of other tasks. One session can't finish it.
const roadmap = (t, parents) =>
  parents.has(t.id) ||
  progress(t).open.length > 10 ||
  /\b(road ?map|epic|umbrella|milestones|sub-issues)\b/i.test(words(t)) ||
  listed(t).filter((c) => /^\W*#\d+\b/.test(c.text)).length > 1
const parked = (t) =>
  /^(defer|park|postpone)\b/i.test(t.title) ||
  /^\W*(deferred|on hold|parked|postponed)\b/i.test(t.notes || '')
// Releases and choices speak for the player, whatever their label says.
const personal = (t) => /^(release|publish|announce|submit|deploy|choose|decide)\b/i.test(t.title)
const needsPeople = (t) => /\b(human|in person|(intended|another|real)[- ](person|user|reader|scientist|reviewer))\b/i.test([t.title, ...progress(t).open].join('\n'))
const asks = (t) => /(#|\*\*)\s*(question|find out|open questions?)\b/i.test(t.notes || '')

function buildSupplyMaps(supplyLines = []) {
  const upstreamByDownstream = new Map()
  const supplyDependents = new Map()
  for (const line of supplyLines || []) {
    if (!line?.from || !line?.to || line.from === line.to) continue
    const up = upstreamByDownstream.get(line.to) || new Set()
    up.add(line.from)
    upstreamByDownstream.set(line.to, up)
    const down = supplyDependents.get(line.from) || new Set()
    down.add(line.to)
    supplyDependents.set(line.from, down)
  }
  return { upstreamByDownstream, supplyDependents }
}

function blockedByActiveUpstream(t, outTasks, outProjects, upstreamByDownstream) {
  if (!t) return false
  const deps = [...(t.blockedBy || []), ...(t.dependency ? [t.dependency] : [])]
  if (deps.some((id) => outTasks.has(id))) return true
  const upProjects = upstreamByDownstream.get(t.project)
  if (!upProjects) return false
  for (const up of upProjects) if (outProjects.has(up)) return true
  return false
}

// Rank every task that could start now, by lane. Lower scores come first.
export function rank({ game, tasks, projects, supplyLines = [], now = Date.now() }) {
  const { waits, leads, parents } = ties(tasks, projects)
  // Projects that currently have an active agent out, plus downstream dependents
  // that should wait for an upstream library agent to finish first.
  const outTasks = new Set(Object.keys(game.envoys || {}))
  const outProjects = new Set(
    [...outTasks].map((id) => tasks.get(id)?.project || game.envoys?.[id]?.project).filter(Boolean),
  )
  const { upstreamByDownstream, supplyDependents } = buildSupplyMaps(supplyLines)
  const waitingOnUpstreamAgent = (t) =>
    blockedByActiveUpstream(t, outTasks, outProjects, upstreamByDownstream)
  // Every mapped city counts, not only the ones on the map in view.
  const flat = { ...game, plan: [], region: 0, pins: [game.pins.flat()] }
  const care = {}
  for (const e of game.history)
    if (e.kind === 'complete' && now - e.time < 14 * DAY) care[e.project] = (care[e.project] || 0) + 1
  const pools = { send: [], scout: [], self: [] }
  for (const t of tasks.values()) {
    if (!open(t) || game.envoys?.[t.id] || !['todo', 'doing'].includes(t.status)) continue
    // Another branch has closed it. A second agent would only repeat the work.
    if (t.awaiting || buildHold(t)) continue
    if (waits.has(t.id) || roadmap(t, parents) || parked(t)) continue
    const planned = game.plan.includes(t.id)
    const waiting = leads.get(t.id) || 0
    let lane = handoff(t).lane
    // A task in progress has the player's own hands on it.
    if (t.source !== 'errand' && (t.status === 'doing' || (lane === 'send' && personal(t)))) lane = 'self'
    // What the player planned for today is theirs to do or to send.
    if (planned && lane !== 'self') continue
    if (lane === 'send' && waitingOnUpstreamAgent(t)) continue
    if (lane === 'self' ? t.role === 'needs-info' || t.source === 'errand' : !dispatchable(t, projects)) continue
    // "One small improvement" names no work. A real task there lifts the mist too.
    if (t.kind === 'quiet') continue
    const supplyReach = supplyDependents.get(t.project)?.size || 0
    let score =
      urgency(t, flat) -
      Math.min(15, care[t.project] || 0) -
      (waiting && 6 + Math.min(30, 6 * waiting)) -
      Math.min(18, supplyReach * 6)
    if (planned) score -= 100
    if (reason(t, game) === 'Newly unlocked') score -= 35
    if (lane === 'send') {
      const { items, open: still } = progress(t)
      score -= t.role === 'ready-for-agent' ? 35 : 0
      score -= items.length > 1 && still.length ? 20 : 0
      score += needsPeople(t) ? 30 : 0
      // Security sieges and broken CI are great candidates for Morning Dispatch;
      // loose changes and unsent commits stay lower since they are half-made decisions.
      if (t.source === 'errand') {
        if (t.kind === 'cve') score += t.tier >= 4 ? -40 : -15
        else if (['ci', 'cran', 'conflicts'].includes(t.kind)) score += -10
        else if (['detritus', 'stashes'].includes(t.kind)) score += 30
        else score += ['loose', 'unsent'].includes(t.kind) ? 70 : 45
      }
    }
    // A scout earns the most where nobody has written a finish line, or where
    // the finish line doesn't say how much of it is done.
    if (lane === 'scout')
      score += (['left', 'finish'].includes(progress(t).state) ? 12 : 0) - (t.role === 'needs-triage' ? 15 : 0) - (asks(t) ? 10 : 0)
    const why = waiting > 1 ? waiting + ' tasks wait for it' : waiting ? 'Another task waits for it' : ''
    pools[lane].push({ t, score, why: t.unlocks?.length ? '' : why })
  }
  for (const pool of Object.values(pools))
    pool.sort(
      (a, b) =>
        a.score - b.score ||
        (a.t.due || '~').localeCompare(b.t.due || '~') ||
        a.t.id.localeCompare(b.t.id),
    )
  const why = new Map(
    Object.values(pools)
      .flat()
      .map(({ t, why }) => [t.id, why || reason(t, game)]),
  )
  const ids = (pool) => pool.map(({ t }) => t.id)
  return { send: ids(pools.send), scout: ids(pools.scout), self: ids(pools.self), why }
}

// Three builds are as much as one person can review in a day (minus one under
// Hear the Court, plus any extra build slot unlocked by Mechanical Clock and
// purchased for today). Every session already out comes back to the same desk,
// so it takes a place.
export function room(team, extraBuilds = 0, { buildReduction = 0 } = {}) {
  const back = yours(team)
  const out = team.length - back
  const baseBuilds = Math.max(0, BUILDS - Math.max(0, buildReduction))
  const cap = baseBuilds + (back >= REVIEW_LIMIT ? 0 : Math.max(0, extraBuilds))
  const free = back >= REVIEW_LIMIT ? 0 : Math.max(0, cap - team.length)
  const courtNote =
    buildReduction > 0 && back < REVIEW_LIMIT
      ? 'Hear the Court is in force, so today’s dispatch suggests one fewer build.'
      : ''
  const note =
    back >= REVIEW_LIMIT
      ? `${plural(back, 'session')} are waiting for you. Look at those before you send more.`
      : !free
        ? team.length
          ? `${plural(team.length, 'session')} are already out. Let some come home before you send more.`
          : courtNote
        : back && out
          ? `A shorter list today, with ${back} waiting for you and ${out} still out.`
          : team.length
            ? `A shorter list today, with ${plural(team.length, 'session')} ${back ? 'waiting for you' : 'still out'}.`
            : courtNote
  return { builds: free, scouts: free >= baseBuilds && baseBuilds > 0 ? SCOUTS : free ? 1 : 0, note }
}

// The player chose these together, so this warns and never leaves one out.
export function crowding(team, rows, extraBuilds = 0, { buildReduction = 0 } = {}) {
  const baseBuilds = Math.max(0, BUILDS - Math.max(0, buildReduction))
  const cap = baseBuilds + (yours(team) >= REVIEW_LIMIT ? 0 : Math.max(0, extraBuilds))
  const total = team.length + rows.length
  if (!rows.length || total <= cap) return ''
  if (team.length >= cap) return room(team, extraBuilds, { buildReduction }).note
  const word = cap === BUILDS ? 'Three' : cap === 2 ? 'Two' : String(cap)
  return team.length
    ? `${plural(team.length, 'session')} ${team.length === 1 ? 'is' : 'are'} already out, so this makes ${total}. ${word} is a day’s review.`
    : `This makes ${total} sessions to review. ${word} is a day’s worth, so you could leave some out.`
}

export function usedExtraBuildCapacity(teamBefore, sentBuilds = 0, { buildReduction = 0 } = {}) {
  return sentBuilds > 0 && sentBuilds > room(teamBefore, 0, { buildReduction }).builds
}

const projectOf = (tasks) => (id) => tasks.get(id)?.project

// What to send today. The same portfolio always gives the same list.
export function choose({ game, tasks, projects, team, supplyLines = [], extraBuilds = 0, now }) {
  const pools = rank({ game, tasks, projects, supplyLines, now })
  const buildReduction = decree(game)?.id === 'court' ? 1 : 0
  const { builds, scouts, note } = room(team, extraBuilds, { buildReduction })
  const project = projectOf(tasks)
  const { upstreamByDownstream } = buildSupplyMaps(supplyLines)
  const spread = (pool, size, { checkUpstream = false } = {}) => {
    const picked = []
    const taken = new Set()
    const pickedIds = new Set()
    for (const id of pool) {
      if (picked.length === size) break
      const proj = project(id)
      if (taken.has(proj)) continue
      if (checkUpstream && blockedByActiveUpstream(tasks.get(id), pickedIds, taken, upstreamByDownstream))
        continue
      taken.add(proj)
      pickedIds.add(id)
      picked.push(id)
    }
    return picked
  }
  const rows = [
    ...spread(pools.send, builds, { checkUpstream: true }).map((id) => ({ id, lane: 'send' })),
    ...spread(pools.scout, scouts).map((id) => ({ id, lane: 'scout' })),
  ]
  return { back: team.filter((e) => phases[e.phase].yours), rows, own: ownTask(game, tasks, pools, rows), note, pools }
}

// Planned work the agents aren't taking comes first. Otherwise, something
// only the player can settle.
function ownPool(game, tasks, pools) {
  const planned = game.plan.filter((id) => {
    const t = tasks.get(id)
    return ['todo', 'doing'].includes(t?.status) && !t.awaiting && !buildHold(t) && !game.envoys?.[id]
  })
  if (planned.length || game.plan.length >= 3) return planned
  const spare = suggest(game, tasks, 6).filter((t) => t.source !== 'errand').map((t) => t.id)
  return [...new Set([...pools.self, ...spare])]
}
function ownTask(game, tasks, pools, rows) {
  return ownPool(game, tasks, pools).find((id) => !rows.some((r) => r.id === id)) || ''
}

// The next best candidate for a place. `passed` holds what the player turned
// down, so pressing Swap again keeps moving and comes round to the start.
export function swap({ game, tasks, pools, rows, own, passed }, lane, id) {
  const project = projectOf(tasks)
  const pool = lane === 'self' ? ownPool(game, tasks, pools) : pools[lane]
  const others = rows.filter((r) => r.lane === lane && r.id !== id).map((r) => project(r.id))
  const free = pool.filter(
    (x) => x !== id && x !== own && !rows.some((r) => r.id === x) && (lane === 'self' || !others.includes(project(x))),
  )
  return free.find((x) => !passed.has(x)) || free[0] || ''
}

// Two builds in one repository can collide. Scouts change nothing.
export const crowded = (rows, tasks) => {
  const project = projectOf(tasks)
  const seen = new Set()
  return new Set(
    rows
      .filter((r) => r.lane === 'send')
      .filter((r) => seen.has(project(r.id)) || !seen.add(project(r.id)))
      .map((r) => r.id),
  )
}

// Everything T3 needs to start one session, the same as the composer sends.
// `task` and `mode` let the server recognize a repeat.
export const startRequest = (job, { provider, model, effort, backend }, skills = [], group = null) => ({
  ...(backend ? { backend } : {}),
  ...(group ? { title: group.title } : {}),
  project: job.project,
  thread: '',
  message: withSkills([job.briefs[job.mode], group?.text].filter(Boolean).join('\n\n'), skills, job.mode === 'scout'),
  skills,
  provider,
  model,
  effort,
  worktree: backend && backend !== 't3' ? false : job.worktree,
  task: job.id,
  mode: job.mode,
})

export function approval(rows) {
  const send = rows.filter((r) => r.lane === 'send').length
  const scout = rows.length - send
  return [send && 'Send ' + send, scout && (send ? 'scout ' : 'Scout ') + scout].filter(Boolean).join(' and ')
}

// T3's effort levels come per provider, or per model within it. Read both here.
export const levelsFor = (host, provider, model) => {
  const own = host.efforts?.[provider]
  return Array.isArray(own) ? own : own?.[model] ?? own?.[''] ?? []
}
const modelName = (host, id) => host.names?.[id] || id

// One agent takes the whole list. Keep the last choice while T3 still offers it.
export function agentFor(host, projects, saved = {}) {
  const hasDefault = projects.every((id) => host.defaults.includes(id))
  const models = Object.fromEntries(Object.entries(host.models).filter(([, ids]) => ids.length))
  const known = saved.provider === '' ? hasDefault : models[saved.provider]?.includes(saved.model)
  const { provider, model, choices } = agentSelection(models, hasDefault, known ? saved : {})
  const levels = levelsFor(host, provider, model)
  return {
    hasDefault,
    models,
    choices,
    levels,
    agent: { provider, model, effort: levels.includes(saved.effort) ? saved.effort : '' },
  }
}

// Send in turn. The guard is set before anything waits, so a double click finds
// it already closed. A failure marks its own row and leaves the rest alone. A
// start with no clear answer is never sent again unless `again` asks for it.
export function createRun({ start, healthy, changed }) {
  const marks = new Map()
  let under = null
  return {
    marks,
    get under() {
      return under
    },
    stop() {
      if (under) under.stopped = true
      changed()
    },
    async send(ids, again = false) {
      const settled = again ? ['sent'] : ['sent', 'unsure']
      const queue = ids.filter((id) => !settled.includes(marks.get(id)?.state))
      if (under || !queue.length) return false
      under = { total: queue.length, n: 0, ids: queue }
      try {
        for (const id of queue) {
          if (under.stopped) break
          under.n++
          const mark = { state: 'starting' }
          marks.set(id, mark)
          changed()
          const slow = setTimeout(() => {
            mark.slow = true
            changed()
          }, 6000)
          try {
            await start(id, again)
            marks.set(id, { state: 'sent' })
          } catch (err) {
            marks.set(id, { state: err.unsure ? 'unsure' : 'failed', error: err.message })
            const well = await healthy()
            // With one start unknown, more would only add to the doubt.
            if (err.halt || err.unsure || !well) break
          } finally {
            clearTimeout(slow)
          }
          changed()
        }
      } finally {
        under = null
        changed()
      }
      return true
    },
  }
}

// A retry belongs to its original destination, even when the player has
// changed the default for new tasks. Older notes predate direct agents.
export async function retryTarget(request, { backend = 't3', skills = [] }, projects) {
  const host = await connect(request, backend, projects)
  if (backend === 'manual' || host.state !== 'ready')
    throw new Error(
      backend === 'manual' || !host?.name
        ? 'The original agent is unavailable. Check its installation and try again.'
        : unavailableNote(host),
    )
  return { backend, host, skills }
}

// Recovery notes contain the task, time, destination and any chosen skills. A
// grouped start keeps its closing note too, so a search looks for the same text.
// Keep them in this tab if browser storage is unavailable.
const NOTES = 'meridian.starting'
let memoryNotes
function notes() {
  if (memoryNotes) return memoryNotes
  try {
    const kept = JSON.parse(localStorage.getItem(NOTES))
    if (!kept || Array.isArray(kept) || typeof kept !== 'object') return new Map()
    return new Map(Object.entries(kept).filter(([, n]) => Number.isFinite(n?.at) && Array.isArray(n.skills)))
  } catch {
    return new Map()
  }
}
function note(id, record) {
  const kept = notes()
  // A retry keeps the first time, so a search still covers the first try.
  // A brief can change between the two, so remember what each try sent.
  if (record) {
    const { print, ...rest } = record
    const row = kept.get(id) || { at: Date.now(), skills: [], backend: 't3', ...rest }
    const prints = [...new Set([...(row.prints || []), print])].filter(Boolean).slice(-4)
    kept.set(id, { ...row, ...(prints.length && { prints }) })
  }
  else kept.delete(id)
  try {
    if (kept.size) localStorage.setItem(NOTES, JSON.stringify(Object.fromEntries(kept)))
    else localStorage.removeItem(NOTES)
  } catch {
    memoryNotes = kept
  }
}

const laneText = {
  send: ['Send', 'Build it and bring back a draft'],
  scout: ['Scout', 'Read only. Find out what it takes'],
  self: ['Yours', 'Goes into your turn'],
}
const act = (name, label, cls = '', id = '', title = '', other = '') =>
  `<button type="button" class="${cls}" data-morning="${name}" data-id="${esc(id)}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ''} ${other}>${label}</button>`

// `app` lends the page the game: its state, one task's handoff, and the save.
export function createMorning(app) {
  let list = null,
    root = null,
    host = null,
    backend = '',
    catalog = [],
    search = 0,
    trouble = '',
    fixing = '',
    open = '',
    finding = null,
    says = '',
    choice = null,
    asking = 0
  let leaving = []
  // Tasks the server is still starting for a page that has since reloaded.
  const pending = new Set()
  // What is installed for each project and agent, and the skills the player
  // chose by task. Nothing waits for this list, and nothing fails without it.
  const shelves = new Map()
  const picked = new Map()
  // Uncertain starts the player left out of this list.
  const hidden = new Set()
  // Starts made one at a time from Sessions, and doubts the server reports.
  const elsewhere = new Map()
  const doubts = new Set()
  // Today's list, while a group chosen from a theme has the page.
  let beneath = null
  // The groups T3 already has, and whether some projects didn't answer.
  let theirs = [],
    partial = false

  const run = createRun({
    start,
    changed: draw,
    healthy: async () => {
      await look()
      return host?.state === 'ready'
    },
  })
  const { marks } = run
  const task = (id) => app.world().tasks.get(id)
  const ready = (id) => {
    const { game, projects } = app.world()
    return dispatchable(task(id), projects) && !game.envoys?.[id] && !pending.has(id) && elsewhere.get(id) !== 'starting'
  }
  const marked = (...states) => list.rows.filter((r) => states.includes(marks.get(r.id)?.state))
  const chosen = (id) => (picked.has(id) ? [picked.get(id)] : [])
  const unsent = () => list.rows.filter((r) => !['sent', 'unsure'].includes(marks.get(r.id)?.state))
  const sent = () => marked('sent')
  // Builds that could still use a drafted brief, and those being drafted now.
  const draftState = (id) => app.drafting?.of(id).state || 'none'
  const draftableRows = () => (app.drafting ? unsent().filter((r) => r.lane === 'send' && app.drafting.can(r.id)) : [])
  const undrafted = () => draftableRows().filter((r) => ['none', 'stale', 'failed'].includes(draftState(r.id))).map((r) => r.id)
  const drafting = () => draftableRows().filter((r) => ['waiting', 'reading'].includes(draftState(r.id))).map((r) => r.id)
  const unsure = () => marked('unsure')
  const finished = () => !!list && !run.under && sent().length > 0 && sent().length === list.rows.length

  // Every screen asks this before it offers to send a task: 'starting', 'unsure'
  // or nothing. Once the save has the session, the save answers instead.
  function sending(id) {
    const state = marks.get(id)?.state || elsewhere.get(id)
    if (state === 'starting' || state === 'unsure') return state
    if (state === 'sent') return ''
    const { under } = run
    if (pending.has(id) || (!state && under && !under.stopped && under.ids.includes(id))) return 'starting'
    return doubts.has(id) || notes().has(id) ? 'unsure' : ''
  }

  // Sessions reports its own starts here. `record` keeps enough to look for one
  // that never answered, even after a reload.
  function track(id, state, record) {
    if (state === 'starting' || state === 'unsure') elsewhere.set(id, state)
    else elsewhere.delete(id)
    if (record) note(id, record)
    if (!state) note(id)
    draw()
  }

  // Put a group from a theme on the page. Today's list comes back when it closes.
  function gather(gathered) {
    if (list?.gathered === gathered) return
    if (list?.gathered) reset()
    beneath = { list, marks: [...marks] }
    marks.clear()
    const { id, name, outcome, into, rows, later } = gathered
    list = {
      gathered, later, day: app.world().day, back: [], own: '', note: '', passed: new Set(), touched: true, why: new Map(),
      pools: { send: [], scout: [], self: [], why: new Map() },
      rows: rows.map((id) => ({ id, lane: laneOf(id) })),
      group: { id, name, outcome, into, ids: new Set(rows) },
    }
  }

  // Only T3 has groups. Any other destination sends the same tasks on their own.
  const grouping = () => (backend === 't3' && list?.group) || null
  // `into` is a group T3 already has, when the player chose one.
  const formed = (g) => named(app.world().game, (g.into || g).id)
  // The player may have renamed a group in T3 since it was last used here. That
  // answer can come between two starts, so `held` is what the first one was told.
  const known = (g) => g.held || theirs.find((x) => x.id === (g.into || g).id) || g.into
  // Every member needs the same name, so the first session settles it, even one
  // that may or may not have started.
  const settledName = (g) =>
    known(g)?.name || formed(g)?.name || [...notes().values()].find((n) => n.group?.id === g.id)?.group.name
  const members = (g) => list.rows.filter((r) => g.ids.has(r.id))
  const begun = (g) => members(g).some((r) => ['sent', 'unsure'].includes(marks.get(r.id)?.state))
  const groupFixed = (g) => (g.into ? !!run.under || begun(g) : !!settledName(g))
  // Keep one name and icon for the sessions sent on this visit, and for any that
  // are tried again. If none went, the player can still change them.
  function hold(g) {
    g.held ||= { name: settledName(g) || groupName(g.name), icon: iconFor(g) }
  }
  const iconFor = (g) => (known(g) || formed(g))?.icon
  function groupTrouble() {
    const g = grouping()
    if (g?.into) return members(g).length ? '' : 'Tick the tasks to add, or choose Don’t group.'
    if (!g || formed(g)) return ''
    if (new Set(members(g).map((r) => task(r.id).project)).size > 1) return groupName(g.name) ? '' : 'Name the group first.'
    if (list.gathered)
      return theirs.length
        ? 'A new group needs tasks in two projects. Choose a group from T3 Code, or send this task from its own page.'
        : 'A group needs tasks in two projects. Send this one from its own page.'
    return theirs.length
      ? 'A new group needs tasks from two projects. Tick more, or choose a group from T3 Code.'
      : 'Tick tasks from at least two projects, or choose Don’t group.'
  }
  // What one task's session is told about the group, and what the save keeps.
  function membership(id) {
    const g = grouping()
    if (!g?.ids.has(id)) return null
    const { game } = app.world()
    const name = settledName(g) || groupName(g.name)
    const icon = iconFor(g)
    const outcome = g.outcome || formed(g)?.outcome || name
    const shared = { id: (g.into || g).id, name, outcome, ...(icon !== undefined && { icon }) }
    const mates = [...new Set([...(formed(g)?.sent || []), ...members(g).map((r) => r.id)])].filter((x) => x !== id && task(x))
    const others = mates.map((x) => ({ title: task(x).title, project: app.projectName(task(x).project), done: task(x).status === 'done' }))
    return {
      ...shared,
      title: name + ' · ' + task(id).title,
      text: sharedNote(shared, others),
      tasks: [...mates.filter((x) => !game.envoys?.[x] && task(x).status !== 'done'), ...(list.later || []).filter((x) => x.follows).map((x) => x.id)],
    }
  }

  // Today's list follows the portfolio until the player changes it. After that
  // it only loses what can no longer be sent.
  function today() {
    const world = app.world()
    // A start that may be under way counts as out, until something says it isn't.
    const held = [...pending, ...doubts, ...notes().keys()].filter((id) => !marks.has(id) && !world.game.envoys?.[id])
    const buildReduction = decree(world.game)?.id === 'court' ? 1 : 0
    if (list?.gathered) {
      list.rows = list.rows.filter((r) => marks.has(r.id) || (ready(r.id) && !held.includes(r.id)))
      list.note = crowding(
        [...world.team.filter((e) => !marks.has(e.id)), ...held.map(() => ({ phase: 'sent' }))],
        list.rows,
        world.extraBuilds || 0,
        { buildReduction },
      )
      return list
    }
    const next = choose({
      ...world,
      game: { ...world.game, envoys: { ...world.game.envoys, ...Object.fromEntries(held.map((id) => [id, {}])) } },
      team: [...world.team.filter((e) => !marks.has(e.id)), ...[...new Set(held)].map(() => ({ phase: 'sent' }))],
    })
    const activeDecree = decree(world.game)?.id || ''
    if (!run.under && (list?.day !== world.day || (!list.touched && !marks.size && list?.decree !== activeDecree) || !(list.touched || marks.size))) {
      marks.clear()
      list = { ...next, day: world.day, decree: activeDecree, passed: new Set(), touched: false, why: next.pools.why }
      list.rows = list.rows.filter((r) => ready(r.id))
      return list
    }
    const { back, note, pools } = next
    // A task keeps its reason after it leaves the pool.
    Object.assign(list, { back, note, pools, why: new Map([...list.why, ...pools.why]) })
    list.rows = list.rows.filter((r) => marks.has(r.id) || (ready(r.id) && !held.includes(r.id)))
    if (list.own && (!['todo', 'doing'].includes(task(list.own)?.status) || buildHold(task(list.own)))) list.own = ''
    return list
  }

  async function start(id, again) {
    // Until a second try has an answer, the first one is still in doubt.
    const refuse = (text, kind) => {
      throw Object.assign(new Error(text), { unsure: again, ...kind })
    }
    const original = again ? notes().get(id) || {} : null
    const target = again
      ? await retryTarget(app.request, original, [...app.world().projects.values()]).catch((err) => refuse(err.message))
      : { backend, host, skills: chosen(id), group: membership(id) }
    const group = again ? original.group : target.group
    if (!ready(id)) refuse('This task can’t be sent any more.')
    if (target.host?.state !== 'ready' || target.backend === 'manual') refuse('Choose an available agent.')
    const { game, projects, tasks, supplyLines = [] } = app.world()
    const job = app.job(id)
    if (job?.mode === 'build') {
      const { upstreamByDownstream } = buildSupplyMaps(supplyLines)
      // Tasks in one group go out together on purpose.
      const together = new Set(group ? [...(named(game, group.id)?.sent || []), ...(list.group?.ids || [])] : [])
      const outTasks = new Set([...Object.keys(game.envoys || {}), ...pending].filter((x) => !together.has(x)))
      const outProjects = new Set(
        [...outTasks].map((tid) => tasks.get(tid)?.project || game.envoys?.[tid]?.project).filter(Boolean),
      )
      if (blockedByActiveUpstream(tasks.get(id), outTasks, outProjects, upstreamByDownstream))
        refuse('An upstream supply-line session is already running.')
    }
    const { agent, hasDefault } = settings(target)
    const body = startRequest(job, agent, target.skills, group)
    const problem = draftError(body, hasDefault)
    if (problem) refuse(problem)
    // A session the save can't record would be lost, so check the save first.
    const stale = await app.current()
    if (stale) refuse(stale, { halt: true })
    note(id, { skills: body.skills, backend: target.backend, print: await fingerprint(body.message), ...(group && { group }) })
    // Before a second try, look for the first. This page may know of a start
    // that the server has forgotten.
    let reply = again ? await lookFor(id, original).catch((err) => refuse(err.message)) : {}
    try {
      if (!reply.id) reply = await app.request('start', again ? { ...body, again } : body)
    } catch (err) {
      // No readable reply says nothing about the start.
      if (err instanceof TypeError || err instanceof SyntaxError)
        refuse('Meridian’s server did not answer.', { unsure: true })
      if (again) refuse(err.message)
      note(id)
      throw err
    }
    const thread = reply.id
    if (!thread) refuse(reply.unsure || 'The agent did not confirm the start.', { unsure: true })
    if (target.backend === 't3') keepAgent(JSON.stringify([target.host.environment, projects.get(job.project).path]), agent)
    app.sent(id, thread, job.mode, group)
    leaving.push(tasks.get(id).project)
    app.sound('tick', { done: true })
    await file(id, thread)
  }

  // Once the save has it, the server can forget it.
  async function file(id, thread) {
    elsewhere.delete(id)
    if (!(await app.saved())) return
    await app.request('filed', { task: id, thread }).catch(() => {})
    note(id)
  }

  // Check the same destination and skill selection used for the retry.
  const lookFor = async (id, record = notes().get(id)) => {
    const { at = 0, skills = [], backend: original = 't3', group, prints = [] } = record || {}
    const body = { ...startRequest(app.job(id), { backend: original }, skills, group), since: at / 1000 }
    let reply
    for (const brief of prints.length ? prints : [undefined]) {
      reply = await app.request('check', brief ? { ...body, brief } : body)
      if (reply.id) break
    }
    return reply
  }

  function adopt(id, thread, mode) {
    if (!app.world().game.envoys?.[id]) app.sent(id, thread, mode, notes().get(id)?.group)
    if (marks.has(id)) marks.set(id, { state: 'sent' })
    return file(id, thread)
  }

  // Nobody can say whether this one started. Show it, and let the player decide.
  function doubt(id) {
    const { game, day } = app.world()
    if (marks.has(id) || hidden.has(id) || !dispatchable(task(id), app.world().projects) || game.envoys?.[id]) return
    if (list?.gathered || (!root && game.morning?.day === day)) return
    today()
    elsewhere.delete(id)
    marks.set(id, { state: 'unsure', error: 'The agent did not confirm the start.' })
    for (const name of notes().get(id)?.skills || []) picked.set(id, name)
    if (!list.rows.some((r) => r.id === id)) list.rows.push({ id, lane: laneOf(id) })
    if (list.own === id) list.own = ''
  }

  async function check(id) {
    const mark = marks.get(id)
    if (mark?.state !== 'unsure') return
    mark.busy = true
    draw()
    try {
      const reply = await lookFor(id)
      if (reply.id) {
        doubts.delete(id)
        await adopt(id, reply.id, app.job(id).mode)
        says = task(id).title + ' did start'
      } else mark.error = reply.unsure
    } catch (err) {
      mark.error = err.message
    }
    mark.busy = false
    mark.looked = true
    settle()
    draw()
  }

  // Pick up sessions that started while no page was there to record them.
  async function recover(ask) {
    clearTimeout(asking)
    if (run.under || !(ask || notes().size)) return
    const reply = await app.request('started').catch(() => null)
    if (!reply?.starts || run.under) return
    const { envoys = {} } = app.world().game
    pending.clear()
    doubts.clear()
    let found = 0
    for (const s of reply.starts) {
      // Another window may be about to record this one. Give it a moment.
      if (s.state === 'starting' || (s.thread && s.age < 3)) pending.add(s.task)
      else if (s.thread) {
        if (!envoys[s.task]) found++
        await adopt(s.task, s.thread, s.mode)
      } else {
        doubts.add(s.task)
        doubt(s.task)
      }
    }
    // The server knows nothing about these. It restarted, or never heard of them.
    const known = new Set(reply.starts.map((s) => s.task))
    for (const [id, { at }] of notes()) {
      if (known.has(id) || run.under || elsewhere.get(id) === 'starting') continue
      if (envoys[id] || !task(id)) {
        note(id)
        continue
      }
      const seen = ask || Date.now() - at < 15 * 60000 ? await lookFor(id).catch(() => ({})) : {}
      if (seen.id) {
        found++
        await adopt(id, seen.id, app.job(id).mode)
      } else doubt(id)
    }
    settle()
    if (pending.size) asking = setTimeout(() => recover(true), 1500)
    if (found) app.notify(plural(found, 'session') + ' had already started. ' + (found === 1 ? 'It is' : 'They are') + ' with your agents now.')
    draw()
  }

  async function look(action = 'status') {
    const ticket = ++search
    try {
      const result = await app.request('backends')
      if (ticket !== search) return
      catalog = result.backends
      backend = chooseBackend(catalog, backend || preferredBackend())
      const next = await connect(app.request, backend, [...app.world().projects.values()], action)
      if (ticket !== search) return
      host = next
      trouble = ''
      if (root && backend === 't3' && host.state === 'ready') seek(ticket)
    } catch (err) {
      if (ticket !== search) return
      host = null
      trouble = err.message
    }
    draw()
  }

  // Ask T3 for its groups while the page is already in use. An older server or a
  // failure offers none, and a new group still works.
  async function seek(ticket) {
    const reply = await app.request('groups').catch(() => null)
    if (ticket !== search || !Array.isArray(reply?.groups)) return
    theirs = reply.groups
    partial = !!reply.partial
    const g = list?.group
    if (g?.into && !groupFixed(g)) {
      const now = theirs.find((x) => x.id === g.into.id)
      if (!now && !partial) app.notify(`“${g.into.name}” is no longer in T3 Code. Choose a group again.`)
      if (now || !partial) goInto(now)
    }
    if (root) draw()
  }
  function goInto(group) {
    list.group.into = group || null
    if (list.gathered) list.gathered.into = list.group.into
  }

  function settings(target = { backend, host }) {
    if (target.backend !== 't3') return { agent: { backend: target.backend }, hasDefault: true }
    const rows = list.rows.filter((r) => marks.get(r.id)?.state !== 'sent')
    return agentFor(target.host, rows.map((r) => task(r.id).project), choice || lastAgent())
  }
  // Skills this row's session would find. Ask once, and draw again when it's here.
  function installed(id) {
    const { project, worktree } = app.job(id)
    if (backend !== 't3' || host?.state !== 'ready' || !host.linked.includes(project)) return []
    const { provider } = settings().agent
    const key = JSON.stringify([project, provider])
    if (!shelves.has(key)) {
      shelves.set(key, [])
      app
        .request('skills', { project, provider })
        .then(({ skills }) => {
          if (Array.isArray(skills)) shelves.set(key, skills)
          if (root && skills?.length) draw()
        })
        .catch(() => {})
    }
    return shelves.get(key).filter((skill) => !(worktree && skill.uncommitted))
  }
  const strangers = () => [
    ...new Set(
      unsent()
        .map((r) => task(r.id).project)
        .filter((id) => !host.linked.includes(id)),
    ),
  ]

  async function fix(action) {
    if (fixing) return
    fixing = action
    draw()
    let failed = ''
    try {
      if (action === 'add')
        for (const project of strangers()) await app.request('add', { project })
    } catch (err) {
      failed = err.message
    }
    await look(action === 'launch' ? 'launch' : 'status')
    trouble ||= failed
    fixing = ''
    draw()
  }

  // Once everything on the list has gone, today is done.
  function settle() {
    if (!finished()) return
    if (list.gathered) return app.sound('tick', { done: true, allDone: true })
    if (app.world().game.morning?.day === list.day) return
    app.mark('sent')
    app.sound('tick', { done: true, allDone: true })
  }

  async function approve(ids, again) {
    if (run.under) return
    list.touched = true
    says = ''
    open = ''
    if (list.own) app.plan(list.own)
    if (!ids.length) {
      app.mark('sent')
      app.leave()
      return reset()
    }
    // The player approved the standard brief for these. Don't let one change on
    // its way out, or pay for a draft nobody will use.
    for (const id of drafting()) if (ids.includes(id)) app.drafting.stop(id)
    const teamBefore = app.world().team
    const beforeIds = new Set(teamBefore.map((e) => e.id))
    const group = grouping()
    if (group) hold(group)
    const went = await run.send(ids, again)
    if (group && !begun(group)) group.held = null
    if (!went) return
    const sentBuilds = app.world().team.filter((e) => e.mode === 'build' && !beforeIds.has(e.id)).length
    const buildReduction = decree(app.world().game)?.id === 'court' ? 1 : 0
    if (usedExtraBuildCapacity(teamBefore, sentBuilds, { buildReduction })) app.usedExtraBuild?.()
    settle()
    draw()
    if (!root) {
      const left = unsent().length + unsure().length
      app.notify(
        left ? `${plural(left, 'task')} did not go out` : `${plural(sent().length, 'session')} on the way`,
        left ? button(list.gathered ? 'together' : 'morning', 'Open', 'small') : '',
      )
      depart()
      if (!left) reset()
    }
  }

  function depart() {
    if (leaving.length) app.depart(leaving)
    leaving = []
  }
  function reset() {
    const { game } = app.world()
    list = beneath?.list || null
    marks.clear()
    for (const [id, mark] of beneath?.marks || []) marks.set(id, game.envoys?.[id] ? { state: 'sent' } : mark)
    beneath = null
  }

  // What the turn panel says while there is still something to decide. A full
  // turn leaves no line for it, so there it is one small button in the heading.
  // A folded panel only shows a dot.
  function entry(size) {
    const { game, day } = app.world()
    if (!run.under && !marks.size && game.morning?.day === day) return ''
    const { back, gathered } = today()
    const title = gathered ? 'Send together' : 'Morning dispatch'
    const open = gathered ? 'together' : 'morning'
    const failed = marked('failed').length
    const rows = unsent()
    const send = rows.filter((r) => r.lane === 'send').length
    const said = run.under
      ? `Sending ${run.under.n} of ${run.under.total}`
      : failed
        ? `${failed} did not start`
        : unsure().length
        ? `${unsure().length} to check`
        : [send && send + ' to send', rows.length - send && rows.length - send + ' to scout'].filter(Boolean).join(', ') ||
          (back.length ? back.length + ' to look at' : '')
    if (!said) return ''
    if (size === 'dot') return '<i data-key="morning" class="morningDot" role="img" aria-label="' + (gathered ? 'A group is waiting to go' : 'The morning dispatch is ready') + '"></i>'
    if (size === 'small')
      return button(open, icon('letter', 16) + '<i></i>', 'bare morningMini', '', title + ' · ' + said, 'data-key="morning"')
    return button(
      open,
      `${icon('letter', 15)}<strong>${title}</strong><small>${said}</small>`,
      'morningEntry',
      '',
      title + ' · ' + said,
      'data-key="morning"',
    )
  }

  // How much could go out this morning. Nothing is offered until an agent
  // answers, and asking never starts one.
  async function offer() {
    if (!entry('line')) return 0
    if (host?.state !== 'ready') await look()
    return host?.state === 'ready' && backend !== 'manual' ? unsent().length : 0
  }

  function rowView(row, n, close) {
    const t = task(row.id)
    const mark = marks.get(row.id)
    const own = row.lane === 'self'
    const why = smallPrint(t, app.world().game, list.why.get(row.id))
    const locked = run.under || mark?.state === 'sent'
    // T3 starts any skill the text names, even when the name came from an issue.
    const strays =
      own || locked || mark?.state === 'unsure'
        ? []
        : namedIn(startRequest(app.job(row.id), {}, [], membership(row.id)).message, installed(row.id)).filter((name) => name !== picked.get(row.id))
    const other = !locked && !list.gathered && mark?.state !== 'unsure' && swap({ ...app.world(), ...list }, row.lane, row.id)
    const drafted = row.lane === 'send' && !locked && app.drafting?.note(row.id)
    const label = `<strong>${esc(app.short(t))}</strong>${leftLine(t)}<small>${esc(app.projectName(t.project))} · ${esc(why)}${drafted ? ' · ' + drafted : ''}${chosen(row.id).map((name) => ' · with ' + esc(name)).join('')}${own ? '' : `<u>${open === row.id ? 'Close brief' : 'Read brief'}</u>`}</small>`
    const state = {
      starting: `<span class="rowState">${mark?.slow ? 'Still sending…' : flights.starting}</span>`,
      sent: `<span class="rowState gone">${icon('check', 16)}${row.lane === 'scout' ? 'Scouting' : phases.working.name}</span>`,
    }[mark?.state]
    const g = !own && !list.gathered && grouping()
    const tick = g
      ? `<input type="checkbox" class="morningTick" data-member="${esc(row.id)}" aria-label="Group · ${esc(t.title)}" ${g.ids.has(row.id) ? 'checked' : ''} ${locked || mark?.state === 'unsure' ? 'disabled' : ''}>`
      : ''
    const loose = mark?.state === 'sent' && strayed(app.world().team.find((e) => e.id === row.id))
    return `<div data-key="${row.lane}-${n}" class="morningRow ${mark ? 'is-' + mark.state : ''}">
      ${tick}${app.crest(t.project, 17)}
      ${own ? button(lastLeft(t) ? 'desk' : 'task', label, 'morningTask', (lastLeft(t) ? CHECK : '') + row.id) : act('brief', label, 'morningTask', row.id, '', `aria-expanded="${open === row.id}"`)}
      ${state || ''}
      ${locked || mark?.state === 'starting' ? '' : `<span class="rowTools">${other ? act('swap', icon('repeat', 17), 'bare', row.id, 'Swap for another task', `data-lane="${row.lane}"`) : ''}${act('drop', icon('cross', 16), 'bare', row.id, 'Leave out · ' + t.title, `data-lane="${row.lane}"`)}</span>`}
      ${mark?.state === 'unsure' ? askView(row, mark) : mark?.state === 'failed' ? `<div data-key="note" class="rowNote bad"><p>${esc(mark.error)}</p>${run.under ? '' : `<div class="rowAsk">${act('again', 'Try again', 'small', row.id, 'Try again · ' + t.title)}</div>`}</div>` : close ? `<p class="rowNote">A second build in ${esc(app.projectName(t.project))}. Two agents in one repository can get in each other’s way.</p>` : ''}
      ${loose ? '<p data-key="loose" class="rowNote">Not grouped in T3. The work carries on.</p>' : ''}
      ${strays.length ? `<p data-key="strays" class="rowNote">This brief names ${strays.map((name) => '$' + esc(name)).join(' and ')}, so T3 will start ${strays.length > 1 ? 'those skills' : 'that skill'} too.</p>` : ''}
    </div>${open === row.id ? briefView(row) : ''}`
  }

  function askView({ id }, { error, busy, looked }) {
    const original = notes().get(id)?.backend || 't3'
    const name = catalog.find((b) => b.id === original)?.name || original
    const link = looked && original === 't3' && host?.url ? ` <a href="${esc(threadUrl(host))}" target="_blank" rel="noreferrer">Open T3 Code</a>` : ''
    // Not `disabled`, which would drop the keyboard's place.
    const off = busy || run.under ? 'aria-disabled="true"' : ''
    return `<div data-key="note" class="rowNote"><p><strong>Not sure it started.</strong> ${esc(error)}${link}</p>
      <div class="rowAsk">${act('check', busy ? 'Checking…' : 'Check sessions', 'small', id, '', off)}${act('retry', 'Retry with ' + esc(name), 'small', id, '', off)}</div></div>`
  }

  function briefView(row) {
    const job = app.job(row.id)
    const fixed = run.under || ['sent', 'unsure'].includes(marks.get(row.id)?.state)
    const { stacks } = app.world().projects.get(job.project)
    const tip = !fixed && suggestSkill(task(row.id), installed(row.id), { mode: job.mode, stacks })
    const draft = !fixed && row.lane === 'send' && app.drafting?.panel(row.id)
    return `<div data-key="brief" class="morningBrief">${draft || ''}<pre tabindex="0" aria-label="Task brief">${esc(startRequest(job, {}, chosen(row.id), membership(row.id)).message)}</pre>
      ${tip ? `<label class="morningSkill"><input type="checkbox" data-skill="${esc(tip.name)}" data-id="${esc(row.id)}" ${picked.has(row.id) ? 'checked' : ''}><span>Use <b>${esc(tip.name)}</b>, because ${esc(tip.why)}.</span></label>` : ''}
      ${fixed ? '' : button('dispatch', 'Edit and send this one alone', 'text', row.id)}</div>`
  }

  function section(lane, rows, extra = '') {
    if (!rows.length && !extra) return ''
    const [title, hint] = laneText[lane]
    const close = crowded(rows, app.world().tasks)
    const said = lane === 'self' && app.world().game.plan.includes(list.own) ? 'Already in your turn' : hint
    return `<section data-key="lane-${lane}" class="morningLane to-${lane}"><h2>${title}<small>${said}</small></h2>
      ${rows.map((r, n) => rowView(r, n, close.has(r.id))).join('')}${extra}</section>`
  }

  function backView() {
    if (!list.back.length) return ''
    const shown = list.back.slice(0, 4)
    return `<section data-key="back" class="morningLane"><h2>Came back<small>Waiting for you</small></h2>
      ${shown
        .map(
          (e) => `<div data-key="back-${esc(e.id)}" class="morningRow">${app.crest(e.project, 17)}
          <div class="morningTask"><strong>${esc(app.short(e.task))}</strong><small>${esc(app.projectName(e.project))} · ${phases[e.phase].name}${e.pull ? ' · PR #' + esc(e.pull.number) : ''}</small></div>
          ${button('desk', 'Open', 'small', e.id, 'Open · ' + e.task.title)}</div>`,
        )
        .join('')}
      ${list.back.length > shown.length ? button('away', `See all ${list.back.length}`, 'text') : ''}</section>`
  }

  // Say what the group is for before anything goes.
  function groupBox() {
    const g = list.group
    if (!g) return ''
    if (!grouping())
      return list.gathered ? '' : '<p data-key="group" class="morningGroup">Groups need T3 Code, so these go out on their own.</p>'
    if (groupFixed(g))
      return `<p data-key="group" class="morningGroup">Goes into <strong>${esc(settledName(g))}</strong> in T3 Code.</p>`
    const { into } = g
    // A project that didn't answer can hide the group already chosen.
    const groups = into && !theirs.some((x) => x.id === into.id) ? [into, ...theirs] : theirs
    const choice = groups.length
      ? `<label data-key="groupInto">Group<select data-group-into><option value="">New group</option><optgroup label="Already in T3 Code">${groups
          .map((x) => `<option value="${esc(x.id)}" ${x.id === into?.id ? 'selected' : ''}>${esc(x.name + ' · ' + whereabouts(x))}</option>`)
          .join('')}</optgroup></select></label>`
      : ''
    const name = into
      ? ''
      : `<label data-key="groupLabel">Group name<input type="text" data-key="groupName" data-group-name maxlength="${NAME_LIMIT}" autocomplete="off" placeholder="What should they achieve together?" value="${esc(g.name)}"></label>`
    const hint = [
      !list.gathered && (into ? 'Tick the tasks to add.' : 'Tick the tasks that belong together. T3 Code shows their sessions as one group.'),
      partial && 'Some projects didn’t answer, so a group may be missing.',
    ].filter(Boolean).join(' ')
    return `<div data-key="group" class="morningGroup">${choice}${name}
      ${hint || !list.gathered ? `<div data-key="groupHint" class="row"><small>${hint}</small>${list.gathered ? '' : act('ungroup', 'Don’t group', 'text')}</div>` : ''}</div>`
  }
  // Two groups can share a name, so say where this one is.
  const whereabouts = ({ projects }) =>
    projects.length > 2 ? projects.length + ' projects' : projects.map((id) => app.projectName(id)).join(' and ')
  const canGroup = () =>
    !list.group && backend === 't3' && host?.state === 'ready' &&
    (theirs.length ? unsent().length > 0 : new Set(unsent().map((r) => task(r.id).project)).size > 1)

  function laterView() {
    if (!list.later?.length) return ''
    return `<section data-key="later" class="morningLane"><h2>Not yet<small>Nothing is sent for these</small></h2>
      ${list.later.filter(({ id }) => task(id)).map(({ id, why }, n) => `<div data-key="later-${n}" class="morningRow">${app.crest(task(id).project, 17)}
        ${button('task', `<strong>${esc(app.short(task(id)))}</strong><small>${esc(app.projectName(task(id).project))} · ${esc(why)}</small>`, 'morningTask', id)}</div>`).join('')}</section>`
  }

  function finder() {
    const { tasks } = app.world()
    const { pools } = list
    const terms = finding.toLowerCase().split(/\s+/).filter(Boolean)
    const rank = new Map([...pools.send, ...pools.scout].map((id, n) => [id, n]))
    const found = [...tasks.values()]
      .filter((t) => ready(t.id) && t.id !== list.own && !list.rows.some((r) => r.id === t.id))
      .filter((t) => terms.every((w) => (t.title + ' ' + app.projectName(t.project)).toLowerCase().includes(w)))
      .sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999) || a.id.localeCompare(b.id))
    return `<div data-key="finder" class="morningFinder">
      <div class="row"><label class="query">${icon('search', 18)}<input type="search" data-key="find" aria-label="Find a task to add" placeholder="Find a task or project" value="${esc(finding)}" autocomplete="off"></label>
      ${act('found', 'Cancel', 'secondary')}</div>
      <div class="listhead">${found.length > 12 ? 'The first 12 of ' + found.length : plural(found.length, 'task')}</div>
      ${found
        .slice(0, 12)
        .map(
          (t, n) =>
            `<div data-key="found-${n}" class="morningRow">${app.crest(t.project, 17)}${act('add', `<strong>${esc(app.short(t))}</strong>${leftLine(t)}<small>${esc(app.projectName(t.project))} · ${esc(laneOf(t.id) === 'scout' ? 'Scout' : 'Send')} · ${esc(smallPrint(t, app.world().game, handoff(t).why))}</small>`, 'morningTask', t.id)}</div>`,
        )
        .join('')}</div>`
  }
  const laneOf = (id) => (app.job(id).mode === 'scout' ? 'scout' : 'send')

  const joining = (several, where) =>
    several ? `These join ${where}. Each gets a session of its own.` : `This one joins ${where}. It gets a session of its own.`
  function greeting() {
    if (run.under) return 'Sending them out one at a time. You can close this and carry on.'
    if (finished() && list.gathered)
      return `All away. ${sent().length === 1 ? 'It comes' : 'Each comes'} back to your review desk on its own.`
    if (finished())
      return `All away. ${sent().length === 1 ? 'It comes' : 'They come'} back to this list when there is something for you to look at.`
    const lost = unsure().length
    if (lost)
      return `${lost === 1 ? 'One' : lost} may or may not have started. Check sessions before you send ${lost === 1 ? 'it' : 'them'} again.`
    const failed = marked('failed').length
    if (failed) {
      const others = unsent().length - failed ? ' The others are still here.' : sent().length ? ' The rest are away.' : ''
      return `${failed === 1 ? 'One' : failed} did not start.${others}`
    }
    if (sent().length) return `${sent().length} away, and ${unsent().length} still here.`
    if (list.note) return list.note
    if (list.gathered)
      return !list.rows.length
        ? 'None of these can go right now.'
        : list.group.into || formed(list.group)
          ? joining(list.rows.length > 1, list.group.into ? 'your group in T3 Code' : 'the others')
          : 'These belong together, so I’ll send them as one group. Each project still gets a session of its own.'
    if (!list.rows.length)
      return list.passed.size
        ? 'Nothing left on the list. Add a task, or leave it for today.'
        : 'Nothing is ready for an agent today. A checklist on a task helps it get there.'
    return (new Date().getHours() < 12 ? 'Good morning! ' : '') + pages.dispatch
  }

  function agentLine() {
    const { agent, models, choices, levels, hasDefault } = settings()
    const select = (name, label, items, value) =>
      `<select data-agent="${name}" aria-label="${label}">${items.map(([id, text]) => `<option value="${esc(id)}" ${id === value ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>`
    return `<div data-key="agent" class="morningAgent">
      ${select('provider', 'Agent', [...(hasDefault ? [['', 'Project default']] : []), ...Object.keys(models).map((id) => [id, providerNames.get(id) || id])], agent.provider)}
      ${agent.provider ? select('model', 'Model', choices.map((id) => [id, modelName(host, id)]), agent.model) : ''}
      ${levels.length ? select('effort', 'Effort', [['', 'Default effort'], ...levels.map((id) => [id, (efforts[id] || id) + ' effort'])], agent.effort) : ''}
      <small>Agents run with full access in T3.</small>
    </div>`
  }

  function footer() {
    const rows = unsent()
    const line = (text, main, small = '') =>
      `${text ? `<p class="morningSays ${trouble ? 'bad' : ''}">${text}</p>` : ''}<div class="morningGo">${main}</div>${small ? `<small>${small}</small>` : ''}`
    if (run.under) {
      const { n, total, stopped } = run.under
      return line(
        '',
        `<span class="gauge" aria-hidden="true"><b style="width:${(100 * (n - 1)) / total}%"></b></span>${stopped ? '' : act('stop', 'Stop after this one', 'secondary')}`,
        stopped ? 'Stopping after this one.' : `Starting ${n} of ${total}`,
      )
    }
    if (finished()) return line('', button('world', 'Back to the map', 'gold'))
    const { gathered } = list
    const later = act('dismiss', gathered ? (sent().length ? 'Done' : 'Not now') : sent().length ? 'Done for today' : 'Not today', 'secondary later')
    if (!rows.length)
      return line('', later + (list.own && !app.world().game.plan.includes(list.own) ? act('approve', 'Add to my turn', 'gold') : ''))
    if (trouble && !host) return line(esc(trouble), later + act('look', 'Try again', 'gold'))
    if (!host) return line('Looking for agents…', later + act('approve', approval(rows), 'gold', '', '', 'disabled'))
    if (gathered && backend !== 't3')
      return line(
        `Groups need T3 Code. You usually send to ${esc(catalog.find((b) => b.id === backend)?.name || 'another agent')}.`,
        later + act('use-t3', 'Use T3 Code this time', 'gold'),
      )
    if (backend === 'manual')
      return line('Read each brief first. Copying starts no sessions.', later + act('copy', 'Copy briefs', 'gold'))
    if (backend !== 't3') {
      if (host.state !== 'ready') {
        const guide = unavailableGuide(host)
        const cmd = guide.command ? ` <code>${esc(guide.command)}</code>` : ''
        return line(
          `${esc(guide.title)}. ${esc(guide.text)}${cmd}`,
          later + act('use-manual', 'Use Copy brief', 'secondary') + act('look', 'Refresh', 'gold'),
        )
      }
      if (new Set(rows.map((r) => task(r.id).project)).size < rows.length)
        return line('Direct agents share your checkout. Keep one task per project in this dispatch.', later)
      const allScouts = rows.length > 0 && rows.every((r) => r.lane === 'scout')
      const slow = drafting().length
      return line(
        esc(directNotice(backend, allScouts)),
        later + act('approve', approval(rows) + (slow ? ' without waiting' : ''), 'gold'),
        slow ? `${plural(slow, 'brief')} ${slow === 1 ? 'is' : 'are'} still being drafted. The standard one goes out instead.` : '',
      )
    }
    if (host.state === 'missing')
      return line(
        'Choose another destination or install T3 Code. <a href="https://t3.codes/docs/install" target="_blank" rel="noreferrer">How to install it</a>',
        later + act('look', 'Look again', 'gold'),
      )
    if (host.state !== 'ready')
      return line(
        'T3 Code is closed. Starting it opens a tab and sends nothing.',
        later + act('launch', fixing ? 'Starting…' : 'Start T3 Code', 'gold', '', '', fixing ? 'aria-disabled="true"' : ''),
      )
    const missing = strangers()
    if (missing.length) {
      const names = missing.map((id) => esc(app.projectName(id)))
      const said = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) + ' are' : names[0] + ' is'
      return line(
        trouble ? esc(trouble) : `${said} not in T3 Code yet. Adding ${names.length > 1 ? 'them' : 'it'} sends nothing.`,
        later + act('link', fixing ? 'Adding…' : `Add ${plural(names.length, 'project')} to T3`, 'gold', '', '', fixing ? 'aria-disabled="true"' : ''),
      )
    }
    const { agent, hasDefault } = settings()
    const problem = draftError({ message: ' ', ...agent }, hasDefault)
    if (problem)
      return line(
        `T3 Code has no model ready. <a href="${esc(threadUrl(host))}" target="_blank" rel="noreferrer">Set one up in T3</a>`,
        later + act('look', 'Look again', 'gold'),
      )
    const failed = rows.every((r) => marks.get(r.id)?.state === 'failed')
    const wrong = groupTrouble()
    const slow = drafting().length
    const go = failed && rows.length > 1 ? 'Try all ' + rows.length + ' again' : approval(rows) + (slow ? ' without waiting' : '')
    return (
      agentLine() +
      line(
        wrong,
        later + (wrong
          ? act('approve', go, 'gold', '', '', 'disabled')
          : act('approve', gathered && list.note ? go + ' anyway' : go, gathered && list.note ? 'secondary' : 'gold')),
        slow ? `${plural(slow, 'brief')} ${slow === 1 ? 'is' : 'are'} still being drafted. The standard one goes out instead.` : '',
      )
    )
  }

  // Today's builds, for drafting ahead. Nothing once the list is dealt with.
  function wanted() {
    const { game, day } = app.world()
    if (run.under || (!list?.gathered && !marks.size && game.morning?.day === day)) return []
    today()
    return draftableRows().map((r) => r.id)
  }

  function draw() {
    if (!root) return app.refresh()
    today()
    app.drafting?.ahead()
    const editable = !run.under && !finished()
    const lanes = (lane) => list.rows.filter((r) => r.lane === lane)
    const body =
      finding !== null
        ? finder()
        : `${advisorBar('dabney', greeting())}
      ${backView()}
      ${finished() ? '' : groupBox()}
      ${section('send', lanes('send'))}
      ${section('scout', lanes('scout'))}
      ${laterView()}
      ${editable && !list.gathered ? `<div data-key="more" class="morningMore">${act('find', icon('plus', 16) + 'Add a task', 'text')}${undrafted().length ? app.drafting.offer(undrafted().length) : ''}${canGroup() ? act('group', icon('sessions', 16) + 'Group related tasks', 'text') : ''}${app.extraBuild ? app.extraBuild({ sendCount: lanes('send').length, backCount: list.back.length }) : ''}${app.advisorBtn ? app.advisorBtn() : ''}</div>` : ''}
      ${editable ? app.drafting?.consent(undrafted()) || '' : ''}
      ${list.own && !finished() ? section('self', [{ id: list.own, lane: 'self' }]) : ''}`
    keepPlace(root, () => morphChildren(
      root,
      `<div data-key="body" class="morningBody">${body}</div>
      <div data-key="status" class="morningStatus" role="status">${esc(says)}</div>
      ${finding !== null ? '' : `<div data-key="foot" class="morningFoot">${editable && !list.gathered && unsent().length && catalog.length ? backendPicker(catalog, backend, !!fixing || !!unsure().length) : ''}${footer()}</div>`}`,
    ))
  }

  function press(name, id, lane) {
    if (name === 'stop') return run.stop()
    if (name === 'brief') {
      open = open === id ? '' : id
      return draw()
    }
    if (run.under || marks.get(id)?.busy) return
    if (name === 'copy') {
      const text = unsent().map(({ id }) => {
        const job = app.job(id)
        return job.briefs[job.mode]
      }).join('\n\n---\n\n')
      if (!navigator.clipboard) {
        says = 'Open a brief to copy it by hand.'
        return draw()
      }
      return navigator.clipboard.writeText(text).then(
        () => { says = 'Briefs copied. No sessions started.'; draw() },
        () => { says = 'Open a brief to copy it by hand.'; draw() },
      )
    }
    if (name === 'approve') return approve(unsent().map((r) => r.id))
    if (name === 'again') return grouping()?.ids.has(id) && groupTrouble() ? draw() : approve([id])
    if (name === 'retry') return approve([id], true)
    if (name === 'check') return check(id)
    if (name === 'look') return look()
    if (name === 'launch') return fix('launch')
    if (name === 'link') return fix('add')
    if (name === 'use-t3') {
      // For this group only. The player's usual destination stays as it was.
      backend = 't3'
      host = choice = null
      picked.clear()
      draw()
      return look()
    }
    if (name === 'use-manual') {
      backend = 'manual'
      host = choice = null
      picked.clear()
      draw()
      return look()
    }
    if (name === 'buy-extra-build') {
      const ok = app.buyExtraBuild?.()
      if (!ok) return
      if (!marks.size) list.touched = false
      else {
        const nextBuild = list.pools.send.find(
          (tid) =>
            ready(tid) &&
            !list.rows.some((r) => r.id === tid) &&
            !list.rows.some((r) => r.lane === 'send' && task(r.id)?.project === task(tid)?.project),
        )
        if (nextBuild) list.rows.push({ id: nextBuild, lane: 'send' })
      }
      says = 'One extra build slot opened for today. Review and approve before sending.'
      return draw()
    }
    if (name === 'undo-extra-build') {
      const ok = app.undoExtraBuild?.()
      if (!ok) return
      if (!marks.size) list.touched = false
      else {
        const idx = list.rows.findLastIndex((r) => r.lane === 'send' && !marks.has(r.id))
        if (idx >= 0) list.rows.splice(idx, 1)
      }
      says = 'Extra build slot undone and gold refunded.'
      return draw()
    }
    if (name === 'dismiss' && list.gathered) return app.back()
    if (name === 'dismiss') {
      app.mark(sent().length ? 'sent' : 'dismissed')
      app.leave()
      return reset()
    }
    if (name === 'find' || name === 'found') {
      finding = name === 'find' ? '' : null
      draw()
      return root.querySelector(finding === null ? '[data-morning="find"]' : '[type="search"]')?.focus()
    }
    list.touched = true
    if (name === 'group' || name === 'ungroup') {
      list.group = name === 'group' ? { id: crypto.randomUUID(), name: '', ids: new Set() } : null
      says = name === 'group' ? 'Tick the tasks that belong together' : 'These go out on their own'
      draw()
      return root.querySelector(name === 'group' ? '[data-group-name]' : '[data-morning="group"]')?.focus()
    }
    if (name === 'add') {
      const row = { id, lane: laneOf(id) }
      list.rows.push(row)
      finding = null
      says = task(id).title + ' added'
      draw()
      return root.querySelector('[data-morning="find"]')?.focus()
    }
    if (name === 'swap') {
      const next = swap({ ...app.world(), ...list }, lane, id)
      if (!next) return
      list.passed.add(id)
      if (lane === 'self') list.own = next
      else list.rows.find((r) => r.id === id).id = next
      list.group?.ids.delete(id)
      marks.delete(id)
      if (open === id) open = ''
      says = 'Now ' + task(next).title
      return draw()
    }
    if (name === 'drop') {
      const at = list.rows.filter((r) => r.lane === lane).findIndex((r) => r.id === id)
      list.passed.add(id)
      if (marks.get(id)?.state === 'unsure') hidden.add(id)
      marks.delete(id)
      if (lane === 'self') list.own = ''
      else list.rows = list.rows.filter((r) => r.id !== id)
      list.group?.ids.delete(id)
      if (list.gathered) list.gathered.rows = list.gathered.rows.filter((x) => x !== id)
      says = task(id).title + ' left out'
      draw()
      const near = root.querySelectorAll(`[data-morning="drop"][data-lane="${lane}"]`)
      ;(near[Math.min(at, near.length - 1)] || root.querySelector('[data-morning="find"], [data-morning="dismiss"]'))?.focus()
    }
  }

  // `gathered` is a group from a theme. Without one, this is today's list. A list
  // that is still being sent keeps the page.
  function openPage(el, gathered) {
    root = el
    if (!run.under) {
      if (gathered) gather(gathered)
      else if (list?.gathered) reset()
    }
    if (!run.under) {
      // A group can only use T3, so without a choice of the player's, start there.
      backend = preferredBackend() || (gathered ? 't3' : '')
      host = null
      picked.clear()
      for (const [id, record] of notes())
        if (record.skills.length) picked.set(id, record.skills[0])
    }
    finding = null
    open = ''
    says = ''
    today()
    draw()
    root.onclick = (e) => {
      const draft = app.drafting && e.target.closest('[data-draft]')
      if (draft) {
        e.stopPropagation()
        if (!run.under) app.drafting.press(draft, undrafted())
        return
      }
      const el = e.target.closest('[data-morning]')
      if (!el) return
      // Drawing again can turn this button into another one. Stop here, so the
      // map's own handler never acts on what it became.
      e.stopPropagation()
      if (!el.disabled) press(el.dataset.morning, el.dataset.id, el.dataset.lane)
    }
    root.oninput = (e) => {
      if (app.drafting?.typed(e.target)) return
      if (e.target.matches('[data-group-name]')) {
        list.group.name = e.target.value
        if (list.gathered) list.gathered.name = e.target.value
        return draw()
      }
      if (e.target.type !== 'search') return
      finding = e.target.value
      draw()
    }
    root.onchange = (e) => {
      if (app.drafting?.chosen(e.target)) return e.stopPropagation()
      if (e.target.matches('[data-backend]')) {
        e.stopPropagation()
        if (run.under) return
        backend = e.target.value
        rememberBackend(backend)
        host = choice = null
        picked.clear()
        draw()
        return look()
      }
      const { agent: field, skill, id, member, groupInto } = e.target.dataset
      if (groupInto !== undefined) {
        e.stopPropagation()
        goInto(theirs.find((x) => x.id === e.target.value))
        says = list.group.into ? 'Adding to ' + list.group.into.name : 'A new group'
        return draw()
      }
      if (member) {
        e.stopPropagation()
        list.group.ids[e.target.checked ? 'add' : 'delete'](member)
        return draw()
      }
      if (skill) {
        e.stopPropagation()
        if (e.target.checked) picked.set(id, skill)
        else picked.delete(id)
        return draw()
      }
      if (!field) return
      e.stopPropagation()
      const { agent } = settings()
      choice = { ...agent, [field]: e.target.value }
      if (field === 'provider') {
        // Another agent may not have the skill, or may call it something else.
        picked.clear()
        choice.model = host.models[e.target.value]?.[0] || ''
      }
      draw()
    }
    root.onkeydown = (e) => {
      if (e.key !== 'Escape' || finding === null) return
      // Close the finder first, and keep the dialog from closing with it.
      e.preventDefault()
      e.stopPropagation()
      press('found')
    }
    if (!run.under) {
      shelves.clear()
      look()
      recover(true)
    }
    return () => {
      root.onclick = root.oninput = root.onchange = root.onkeydown = null
      root.replaceChildren()
      root = null
      // The turn panel still shows what was true before the page opened. A page
      // that is only being drawn again is back by then, and keeps its group.
      setTimeout(() => {
        if (!root && !run.under) {
          if (list?.gathered) reset()
          else if (list?.group) list.group.held = null
        }
        // The next page may still be a dialog, with the map behind it.
        app.refresh(true)
      })
      if (run.under) return
      depart()
      if (finished() && !list.gathered) reset()
    }
  }

  return {
    entry, offer, open: openPage, recover, draw, file, sending, track, wanted,
    recheck: (id) => hidden.delete(id),
    busy: () => !!run.under,
    // Whether the page belongs to a theme's group while something is being sent.
    get together() {
      return !!list?.gathered
    },
  }
}

// A small send-off. Each courier leaves the turn panel for its city.
export function couriers(stage, panel, sites) {
  const layer = stage?.querySelector('#fx')
  if (!layer || !panel || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const map = stage.getBoundingClientRect(),
    desk = panel.getBoundingClientRect()
  const from = [(100 * (desk.left + 50 - map.left)) / map.width, (100 * (desk.top + 18 - map.top)) / map.height]
  const w = stage.offsetWidth || map.width || 1000
  const h = stage.offsetHeight || map.height || 600
  sites.forEach((site, n) => {
    // Cities on another map lie beyond the edge of this one.
    const [x, y] = site ? [site[0], site[1] - 5] : [103, 18 + n * 9]
    const token = document.createElement('i')
    token.className = 'courierToken'
    const [a, b] = from
    token.style.left = a + '%'
    token.style.top = b + '%'
    layer.append(token)
    const dx = ((x - a) / 100) * w
    const dy = ((y - b) / 100) * h
    const liftPx = ((9 + n * 1.5) / 100) * h
    // A shallow arc reads as flight. The last step fades over the rooftops.
    const steps = Array.from({ length: 13 }, (_, k) => {
      const t = k / 12
      const tx = dx * t
      const ty = dy * t - 4 * t * (1 - t) * liftPx
      return {
        opacity: k === 0 || k === 12 ? 0 : 1,
        transform: `translate(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px)) scale(${k === 12 ? 0.6 : 1})`,
      }
    })
    const flight = token.animate(steps, { duration: 1500, delay: n * 190, easing: 'ease-in-out', fill: 'both' })
    flight.onfinish = () => {
      token.remove()
      if (!site) return
      const ring = document.createElement('i')
      ring.className = 'courierRing'
      Object.assign(ring.style, { left: x + '%', top: y + '%' })
      layer.append(ring)
      setTimeout(() => ring.remove(), 900)
    }
    flight.oncancel = () => token.remove()
  })
}
