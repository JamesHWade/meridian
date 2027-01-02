// Today's bearing: the one outcome most worth working toward, out of everything
// open. This builds the list an agent would read, holds its answer up against
// the tasks as they are now, and draws both. The server runs the agent.
//
// A bearing pays nothing and decides nothing. It only points at tasks.
import { dayAfter, dayEnd, dayOf } from './calendar.mjs'
import { face } from './cast.mjs'
import { few } from './dialogue.mjs'
import { button, esc } from './dom.mjs'
import * as G from './game.mjs'
import { buildHold } from './handoff.mjs'
import { callHost } from './host.mjs'
import { icon as i } from './icons.mjs'
import { progress } from './left.mjs'
import { count, num, timeOf } from './say.mjs'
import { finishersOf, finishes, isRecord, turnOver } from './turns.mjs'

// What the list holds. Raise this when it holds something new. A player who agreed
// to an older list keeps sending that one until they have seen the new one.
export const LIST = 2
// The first list that says what's left and how much has merged.
const SAYS_LEFT = 2
export const DAYS = 14
const MAX_AIM = 300
const MAX_OUT = 2000

const Few = (n) => few(n).charAt(0).toUpperCase() + few(n).slice(1)
const list = (names) => (names.length < 2 ? names[0] || '' : names.slice(0, -1).join(', ') + ' and ' + names.at(-1))
const waiting = (n) => `${Few(n)} ${n === 1 ? 'task waits' : 'tasks wait'} for this`
const weekdayOf = (day) =>
  new Date(day + 'T12:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

// ---------------------------------------------------------------------------
// What the save keeps: when to ask, what the player is aiming for and what to
// leave out. A save without it has never agreed to send anything.

export function tidyBearing(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const out = Array.isArray(raw.out) ? raw.out.filter((id) => typeof id === 'string' && id && id.length <= 500) : []
  return {
    when: raw.when === 'morning' ? 'morning' : 'asked',
    aim: typeof raw.aim === 'string' ? raw.aim.trim().slice(0, MAX_AIM) : '',
    agreed: Number.isInteger(raw.agreed) && raw.agreed > 0 ? raw.agreed : 0,
    out: [...new Set(out)].slice(-MAX_OUT),
    // The newest list the player has turned down, so nobody asks again.
    ...(Number.isInteger(raw.declined) && raw.declined > 0 && !(raw.agreed >= raw.declined) ? { declined: raw.declined } : {}),
  }
}
// The list the player has agreed to send, or 0.
export const agreedList = (game) => Math.min(tidyBearing(game.bearing)?.agreed || 0, LIST)

// ---------------------------------------------------------------------------
// The list.

// Titles and descriptions can hold addresses, paths and links. None of them
// help to choose, so they stay here.
const clean = (text, limit) =>
  String(text ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ')
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+|www\.\S+/gi, '(link)')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '(email)')
    .replace(/(?:~|\b[A-Za-z]:|\/(?:Users|home|private|tmp|var|opt|etc|mnt|Volumes))[\\/][^\s)`'"]*/g, '(path)')
    .replaceAll('://', ':')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit)
    .trim()

const isPrivate = (game, t) => t.source === 'notes' || !!t.estate || G.isEstate(game, t.project)
const undecided = new Set(['needs-info', 'needs-triage', 'wontfix'])
export const openWork = (game, tasks) =>
  [...tasks.values()].filter((t) => t.status !== 'done' && !t.archived && !t.missing && !isPrivate(game, t))

export function stateOf(game, t) {
  if (t.waiting?.length) return 'waiting'
  if (t.status === 'blocked') return 'blocked'
  if (game.envoys?.[t.id]) return 'with an agent'
  if (t.openPulls?.length) return 'pull request open'
  if (t.awaiting || t.stale) return 'closed, not merged'
  if (undecided.has(t.role) || buildHold(t)) return 'needs a decision'
  return t.status === 'doing' ? 'underway' : 'ready'
}
const startable = (state) => state === 'ready' || state === 'underway'

// The last days of play, newest first. Each says what was planned and whether it
// was finished that day. Work from notes stays private.
export function recentDays(game, tasks, { before = '9999', limit = DAYS } = {}) {
  const records = (game.history || [])
    .filter((e) => isRecord(e) && e.day < before)
    .sort((a, b) => (a.day < b.day ? 1 : -1))
  const days = records.map((rec) => {
    const wins = finishersOf(game, rec)
    const planned = (rec.plan || []).map((id) => {
      const win = wins.find((e) => finishes(e, id))
      const t = tasks.get(id) || game.copies?.[id]
      const project = win?.project || t?.project || ''
      const hidden = win?.origin === 'notes' || win?.estate || (t ? isPrivate(game, t) : G.isEstate(game, project))
      return { id, project, title: win?.title || t?.title || 'A task that is no longer listed', finished: !!win, hidden: !!hidden }
    })
    const others = wins.filter((e) => e.kind === 'complete' && !(rec.plan || []).some((id) => finishes(e, id))).length
    return { day: rec.day, planned: planned.filter((p) => !p.hidden), others }
  })
  days.forEach((day, n) => {
    for (const p of day.planned) {
      let carried = 0
      while (days[n + 1 + carried]?.planned.some((q) => q.id === p.id && !q.finished)) carried++
      if (carried) p.carried = carried
    }
  })
  return days.slice(0, limit)
}
export function pace(days) {
  const planned = days.reduce((n, d) => n + d.planned.length, 0)
  return { days: days.length, planned, finished: days.reduce((n, d) => n + d.planned.filter((p) => p.finished).length, 0) }
}

// What the player did with a bearing. Only putting it away needs saying. The
// plan of that day, or what was finished in it, shows the rest.
export function fateOf(game, entry) {
  if (entry.fate === 'away') return 'away'
  const rec = (game.history || []).find((e) => isRecord(e) && e.day === entry.day)
  const plan = rec ? rec.plan || [] : G.slotFor(game).day === entry.day ? game.plan : []
  const wins = (game.history || []).filter((e) => (e.kind === 'complete' || e.joined) && e.day === entry.day)
  const took = (row) => !!row && (plan.includes(row.id) || wins.some((e) => finishes(e, row.id)))
  return entry.answer.tasks.some(took) ? 'planned' : took(entry.answer.instead) ? 'instead' : ''
}
const did = { planned: 'followed it', instead: 'took the other choice', away: 'put it away', '': 'left it' }

// A short name for the work as it stands. When it's the same as yesterday there
// is nothing new to weigh.
function hash(text) {
  let [a, b] = [5381, 52711]
  for (let n = 0; n < text.length; n++) {
    a = (Math.imul(a, 33) ^ text.charCodeAt(n)) >>> 0
    b = (Math.imul(b, 31) + text.charCodeAt(n)) >>> 0
  }
  return a.toString(36) + b.toString(36)
}

// A chore counts the days it has waited, so its numbers change overnight. The
// plan changes with every day of play. Neither is news.
function asOf({ ref, planned, ...row }) {
  const still = (text) => (row.chore ? text?.replace(/\d+/g, '#') : text)
  return { ...row, title: still(row.title), note: still(row.note) }
}

// How far along a task is. An empty `left` says that nothing is, so it's only sent
// when that is what someone recorded.
const some = (texts) => texts.map((text) => clean(text, 120)).filter(Boolean)
function howFar(t) {
  const { state, open, merged } = progress(t)
  const rows = some(open)
  const finish = state === 'finish' || state === 'unsaid' ? rows.slice(0, 5) : []
  return {
    ...(finish.length ? { finishLine: finish } : {}),
    ...(state === 'none' || (state === 'left' && rows.length)
      ? { left: rows.length > 6 ? [...rows.slice(0, 5), `and ${rows.length - 5} more`] : rows } : {}),
    ...(state === 'unsaid' ? { leftUnknown: true } : {}),
    ...(merged === null ? {} : { merged }),
  }
}
function unticked(t) {
  const rows = some((t.checklist || []).filter((c) => !c.done).map((c) => c.text)).slice(0, 5)
  return rows.length ? { finishLine: rows } : {}
}

// Everything the agent would get. `holds` is the list the player agreed to. `ids`
// ties each short reference back to its task, and never leaves this computer.
export function buildList({ game, tasks, projects, leagues = [], roads = () => '', lastWorked = () => null, unread = [], past = [], slots = 3, day, out = [], aim = '', holds = LIST }) {
  const left = new Set(out)
  // A task can leave the backlog, so its receipt or its bearing also says where it was.
  const leftOut = (id, project) => [id, project, tasks.get(id)?.project].some((x) => left.has(x))
  const name = (id) => clean(projects.get(id)?.name || String(id).replace(/^watchport:/, ''), 120) || 'A project'
  const leftNames = new Set(out.map(name))
  const work = openWork(game, tasks).filter((t) => !left.has(t.id) && !left.has(t.project) && clean(t.title, 300))
  const ref = new Map(work.map((t, n) => [t.id, 'T' + (n + 1)]))
  const refs = (ids) => [...new Set((ids || []).map((id) => ref.get(id)).filter(Boolean))]
  const places = [...new Set(work.map((t) => t.project))]
  const unions = leagues
    .map((l) => ({ name: clean(l.name, 120), ids: l.members, members: l.members.filter((id) => places.includes(id)).map(name) }))
    .filter((l, n, all) => l.name && l.members.length && all.findIndex((x) => x.name === l.name) === n)
  const rows = work.map((t) => {
    const [waitsFor, frees] = [refs(t.waiting), refs(t.unlocks)]
    const note = clean(t.source === 'errand' ? t.story || t.notes : t.notes, 200)
    return {
      ref: ref.get(t.id),
      project: name(t.project),
      title: clean(t.title, 300),
      state: stateOf(game, t),
      ...(t.source === 'errand' ? { chore: true } : {}),
      ...(game.plan.includes(t.id) ? { planned: true } : {}),
      ...(t.priority === 'high' || t.priority === 'low' ? { priority: t.priority } : {}),
      ...(/^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? { due: t.due } : {}),
      ...(waitsFor.length ? { waitsFor } : {}),
      ...(frees.length ? { frees } : {}),
      ...(holds >= SAYS_LEFT ? howFar(t) : unticked(t)),
      ...(note ? { note } : {}),
    }
  })
  const about = places.map((id) => {
    const theirs = unions.filter((l) => l.ids.includes(id)).map((l) => l.name)
    const next = clean(roads(id), 160)
    const since = lastWorked(id)
    return {
      name: name(id),
      ...(theirs.length ? { leagues: theirs } : {}),
      ...(next ? { next } : {}),
      ...(Number.isInteger(since) ? { lastWorked: since < 1 ? 'today' : since === 1 ? 'yesterday' : since + ' days ago' } : {}),
    }
  })
  const sent = {
    today: weekdayOf(day),
    slots,
    aim: clean(aim, MAX_AIM) || null,
    leagues: unions.map((l) => ({ name: l.name, members: l.members })),
    projects: about,
    recent: recentDays(game, tasks, { before: day }).map((d) => {
      // What is left out stays out of the history as well. A bearing's outcome can
      // name any of its tasks.
      const entry = past.find((p) => p.day === d.day && p.answer?.outcome &&
        !p.answer.tasks.some((row) => leftOut(row.id) || leftNames.has(row.project)))
      const planned = d.planned.filter((p) => !leftOut(p.id, p.project))
      return {
        day: weekdayOf(d.day),
        planned: planned.slice(0, 8).map((p) => ({ title: clean(p.title, 300) || 'A task', finished: p.finished, ...(p.carried ? { carriedDays: p.carried } : {}) })),
        otherWorkFinished: d.others,
        ...(entry ? { bearing: { outcome: clean(entry.answer.outcome, 160) || 'A bearing', did: did[fateOf(game, entry)], ...(entry.reason ? { reason: entry.reason } : {}) } } : {}),
      }
    }),
    unread: unread.filter((u) => !left.has(u.id)).map((u) => clean(name(u.id) + ': ' + u.why, 200)),
    tasks: rows,
  }
  return {
    sent,
    ids: Object.fromEntries([...ref].map(([id, r]) => [r, id])),
    tasks: rows.length,
    ready: rows.filter((r) => startable(r.state)).length,
    projects: places.length,
    mark: hash(JSON.stringify([sent.aim, sent.leagues, about.map(({ name, next }) => [name, next]), work.map((t, n) => [t.id, asOf(rows[n])])])),
  }
}

// ---------------------------------------------------------------------------
// Without an agent: the ready task that frees the most, if one stands out. When
// nothing can start, the one that holds the most back.

// `unlocks` holds the tasks that only wait for this one. Others can wait for it
// and something else as well.
const waitersOf = (tasks, id) => [...tasks.values()].filter((t) => t.waiting?.includes(id))
export function standout(game, tasks, leagues = []) {
  const open = openWork(game, tasks).filter((t) => t.source !== 'errand')
  const ready = open.filter((t) => startable(stateOf(game, t)))
  const stuck = !ready.length
  const [best] = (stuck ? open.filter((t) => !t.waiting?.length) : ready)
    .filter((t) => t.unlocks?.length)
    .map((t) => ({ task: t, waiters: waitersOf(tasks, t.id) }))
    .filter(({ waiters }) => waiters.length > 1)
    .sort(({ task: a, waiters: x }, { task: b, waiters: y }) =>
      b.unlocks.length - a.unlocks.length ||
      y.length - x.length ||
      Number(b.priority === 'high') - Number(a.priority === 'high') ||
      (a.due || '~').localeCompare(b.due || '~') ||
      a.id.localeCompare(b.id))
  if (!best) return null
  const where = new Set(best.waiters.map((t) => t.project))
  return {
    task: best.task,
    waiters: best.waiters.length,
    leagues: leagues.filter((l) => l.members.some((id) => where.has(id))).length,
    ...(stuck ? { stuck: stateOf(game, best.task) } : {}),
  }
}

// ---------------------------------------------------------------------------
// An answer against the tasks as they are now.

// An issue can be opened again and an errand comes back, so an old receipt only
// counts for a task that has left the backlog.
const finished = (game, id, t, at) =>
  t?.status === 'done' || G.earned(game).some((e) => finishes(e, id) && (e.time >= at || (!t && !id.startsWith('errand:'))))

export function follow(game, tasks, entry) {
  const look = (row) => {
    const t = tasks.get(row.id)
    const now = finished(game, row.id, t, entry.at || 0)
      ? 'done'
      : !t || t.archived || t.missing ? 'gone' : stateOf(game, t)
    return { ...row, task: t, now, planned: game.plan.includes(row.id), can: startable(now) }
  }
  const { answer } = entry
  const rows = answer.tasks.map(look)
  const [first] = rows
  const done = rows.filter((r) => r.now === 'done').length
  return {
    rows,
    first,
    done,
    instead: answer.instead && look(answer.instead),
    state: answer.decision === 'abstain' ? 'quiet' : done === rows.length ? 'done' : first.now === 'gone' ? 'moved' : 'open',
  }
}
export const today = (days, day) => days.find((d) => d.day === day) || null
// Today's answer, unless it was put away or its first task is gone.
export function course(game, tasks, entry) {
  if (!entry || entry.fate === 'away') return null
  const view = follow(game, tasks, entry)
  return view.state === 'open' || view.state === 'done' ? view : null
}
export const toPlan = (view) => view.rows.filter((r) => r.can && !r.planned)
// The rest of a bearing when `ready` goes to agents as one group.
export const notYet = (view, ready) =>
  view.rows
    .filter((r) => r.task && r.now !== 'done' && !ready.some((x) => x.id === r.id))
    .map((r) => ({ id: r.id, why: r.now === 'waiting' ? 'Waiting for another task' : 'Not ready to send', follows: r.now === 'waiting' }))

// Nothing runs by itself until the player has chosen that and seen a list.
const byItself = (game) => tidyBearing(game.bearing)?.when === 'morning' && agreedList(game) > 0
// With so few tasks ready, they're simply the plan.
const worthAsking = (list) => list.ready > list.sent.slots

// The server usually has the bearing ready before the player arrives. The page
// asks when it doesn't, at most once a day, and not when nothing has changed.
// It also asks if the first task was finished or held up overnight.
export function dueNow(game, status, { day, list, tasks, arriving = false }) {
  if (!byItself(game) || !status || !worthAsking(list)) return ''
  // A failure only counts on the day it happened.
  if (status.state !== 'idle' && !(status.state === 'failed' && status.day !== day)) return ''
  const entry = today(status.days, day)
  if (entry) {
    const stale = arriving && entry.ahead && entry.fate !== 'away' && follow(game, tasks, entry)
    return stale && stale.state !== 'quiet' && !stale.first.can && status.automatic ? 'ask' : ''
  }
  const [last] = status.days
  if (last && last.day < day && last.mark === list.mark && last.fate !== 'away')
    return 'keep'
  return status.automatic ? 'ask' : ''
}

// Who is at the page, and whether they have only just arrived. What changed before
// they arrived is news to an early bearing. What they do afterwards isn't.
export function createVisit() {
  // `just` is null until the server has said. `waits` is for an early run that was
  // still going when the backlog was compared with it.
  let on = '', just = null, waits = false
  return {
    wake(day) {
      if (on !== day) [just, waits] = [null, false]
      on = day
    },
    // An empty room never wakes, so nothing is asked there.
    here: (day) => on === day,
    just: () => !!just,
    // Once the player has been here, the server holds tomorrow's list. Until then
    // it still holds today's, whether or not the morning brought a report.
    hear(status, day) {
      if (just === null && status) just = typeof status.held === 'string' && !!status.held && status.held <= day
    },
    // The refreshed backlog was held against the bearing as it stands.
    compared(status) {
      waits = status?.state === 'weighing'
      if (just && !waits) just = false
    },
    // True once, when the run it waited for has ended.
    again(status) {
      const ended = waits && status?.state !== 'weighing'
      if (ended) waits = false
      return ended
    },
  }
}

// The morning the server should get ready for. While the player is here that's
// tomorrow. On a page left open overnight it's today, until the server has looked.
// After that the list stays as it is until they're back.
export const nextMorning = (status, day, here) =>
  here ? dayAfter(day) : status.ahead && !today(status.days, day) ? day : ''
// The game as that morning will find it, with the day in play written down.
export function asOfMorning(game, day) {
  const then = structuredClone(game)
  if (then.day && then.day < day) turnOver(then)
  return then
}
// What the server keeps for that morning. Nothing, if it shouldn't ask.
export const holdFor = (game, made, job) => (byItself(game) && worthAsking(made) ? job : {})

// ---------------------------------------------------------------------------
// The server.

export async function bearingRequest(action, fields = {}) {
  const response = await callHost('/api/bearing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
    body: JSON.stringify({ action, ...fields }),
  })
  if (response.status === 404) throw new Error('Restart Meridian to weigh your tasks.')
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not weigh your tasks.')
  return result
}

// Keeps the page in step with the server. `changed` runs when there is news.
export function createBearings({ ask, changed, every = 1500 }) {
  let status = null,
    polling
  const plain = (s) => JSON.stringify(s && { ...s, seconds: 0 })
  function take(next) {
    const before = plain(status)
    status = next
    clearTimeout(polling)
    if (status?.state === 'weighing') polling = setTimeout(pull, every)
    if (plain(status) !== before) changed()
    return status
  }
  async function pull() {
    try {
      return take(await ask('list'))
    } catch {
      // The server may be restarting. Look again while something was under way.
      clearTimeout(polling)
      if (status?.state === 'weighing') polling = setTimeout(pull, every * 5)
      return status
    }
  }
  async function start(job) {
    take({ days: [], automatic: false, ...status, state: 'weighing', day: job.day, agent: job.agent, seconds: 0, error: '' })
    try {
      return take(await ask('ask', job))
    } catch (err) {
      // Another window got there first, so its answer is on the way.
      if (job.automatic) {
        status = { ...status, state: 'idle' }
        return pull()
      }
      return take({ ...status, state: 'failed', error: err.message })
    }
  }
  return {
    get: () => status,
    pull,
    start,
    act: async (action, fields) => take(await ask(action, fields)),
  }
}

// ---------------------------------------------------------------------------
// What the player sees.

const names = { opus: 'Claude Opus', astra: 'GPT Astra' }
export const agentName = (id) => names[id] || 'An agent'
const parts = { first: 'First', alongside: 'Alongside', after: 'After' }
export const partOf = (view, id) => parts[view?.rows.find((r) => r.id === id)?.part] || ''

// Facts that Meridian can check. Anything else is the agent's opinion.
export function fact(game, row, tasks, projectName) {
  const { task: t, now } = row
  if (now === 'done') return 'Done'
  if (now === 'gone' || !t) return 'No longer in your backlog'
  if (now === 'waiting') {
    const first = t.waiting.map((id) => tasks.get(id)).filter(Boolean)
    return first.length ? 'Waits for ' + list(first.slice(0, 2).map((x) => projectName(x.project) + ' · ' + x.title)) : 'Waiting'
  }
  if (now === 'with an agent') return 'An agent has it'
  if (!row.can) return now.charAt(0).toUpperCase() + now.slice(1)
  const waiters = waitersOf(tasks, t.id).length
  return waiters ? waiting(waiters) : G.reason(t, game)
}

const sources = (unread) => {
  if (!unread?.length) return ''
  const places = unread.map((line) => line.split(':')[0])
  return ' Not read: ' + (places.length > 3 ? count(places.length, 'project') : list(places.map(esc))) + '.'
}
function credit(entry) {
  const read = `${esc(agentName(entry.agent))} read ${count(entry.tasks, 'task')} in ${count(entry.projects, 'project')}`
  // It was read before the player arrived, so say how old the list was.
  if (entry.ahead) {
    const left = new Date(entry.ahead).toLocaleDateString('en-US', { weekday: 'long' })
    return `${read} before you arrived, as they stood on ${esc(left)} at ${esc(timeOf(entry.ahead))}.${sources(entry.unread)}`
  }
  const kept = entry.kept ? 'Nothing has changed since, so this still stands. ' : ''
  const when = entry.kept ? 'on ' + weekdayOf(dayOf(entry.at)) : 'at ' + timeOf(entry.at)
  return `${kept}${read} ${esc(when)}.${sources(entry.unread)}`
}

const holds = {
  'with an agent': 'an agent has this one',
  'pull request open': 'its pull request is still open',
  'closed, not merged': 'its pull request closed without merging',
  'needs a decision': 'this needs a decision',
}
const box = (body, { cls = '', label = 'Today’s bearing' } = {}) =>
  `<section class="bearing ${cls}" aria-labelledby="bearingTitle">${face('tolliver', 'bearer')}<div class="says"><small>${label}</small>${body}</section>`
const title = (text, more = '') => `<h2 id="bearingTitle" tabindex="-1">${esc(text)}</h2>${more}</div>`

// One row for each task that has no card of its own on this page.
function rowsOf(rows, { game, tasks, projectName }) {
  if (!rows.length) return ''
  return `<ul class="legs">${rows
    .map((r) => `<li><b>${parts[r.part]}</b><span>${r.task ? button('task', esc(r.title), 'text', r.id) : esc(r.title)}<small>${esc(projectName(r.task?.project) || r.project)} · ${esc(fact(game, r, tasks, projectName))}</small></span>${
      r.planned ? `<em>${i('check', 15)}In your plan</em>` : r.can ? button('bearing-take', i('plus', 15) + 'Add', 'secondary small', r.id, 'Add ' + r.title) : ''
    }</li>`)
    .join('')}</ul>`
}

function runLine(run) {
  if (run?.state === 'weighing')
    return `<p class="weighing" role="status">Weighing everything… You can carry on without it.</p>${button('bearing-stop', 'Stop', 'text')}`
  if (run?.state === 'failed')
    return `<p class="weighing bad" role="alert">${esc(run.error)}</p>${button('weigh', 'Try again', 'secondary small')}`
  return ''
}

// `shown` lists the tasks that already have a card below this one.
export function bearingCard({ game, tasks, projectName, entry, local, run, canAsk = true, why = false, shown = [], sendable = 0 }) {
  const world = { game, tasks, projectName }
  const view = course(game, tasks, entry)
  const busy = runLine(run)
  const more = busy ? `<div class="rest">${busy}</div>` : ''
  const ask = canAsk && !busy ? button('weigh', 'Ask an agent to weigh everything', 'text') : ''
  if (view) {
    const { answer } = entry
    const ready = toPlan(view)
    const planned = view.rows.some((r) => r.planned)
    const plan = ready.length
      ? button('bearing-plan', ready.length === 1 ? 'Plan this' : 'Plan these', 'secondary')
      : planned ? `<em>${i('check', 15)}In your plan</em>` : ''
    const other = view.instead
    return box(
      `${title(answer.outcome, `<p>${esc(answer.why)}</p>${view.state === 'done' ? '<p class="enough"><b>Done.</b> Every task in this bearing is finished.</p>' : answer.enough ? `<p class="enough"><b>Enough for today:</b> ${esc(answer.enough)}</p>` : ''}`)}
      ${rowsOf(view.rows.filter((r) => !shown.includes(r.id)), world)}
      <div class="rest">${answer.leagues.map((l) => `<span class="part ${l.part === 'can wait' ? 'wait' : ''}"><b>${esc(l.name)}</b> ${l.part}</span>`).join('')}
        <span class="acts">${plan}${button('bearing-why', 'See why', 'text', '', '', `aria-expanded="${why}"`)}</span></div>
      ${why ? whyPanel({ ...world, entry, view, sendable, canAsk: canAsk && !busy }) : ''}
      ${other && !['done', 'gone'].includes(other.now) ? `<div class="or"><b>Or instead:</b> ${esc(other.title)} (${esc(projectName(other.task?.project) || other.project)}). ${esc(answer.instead.when)} ${other.planned ? `<em>${i('check', 15)}In your plan</em>` : other.can ? button('bearing-instead', 'Plan this', 'text', other.id, 'Plan ' + other.title) : ''}</div>` : ''}
      <p class="from">${credit(entry)}</p>${more}`,
      { label: answer.decision === 'continue' ? 'Today’s bearing · Hold this course' : undefined })
  }
  const away = entry?.fate === 'away' ? button('bearing-back', 'Bring today’s bearing back', 'text') : ''
  const quiet = entry && entry.fate !== 'away' && follow(game, tasks, entry).state
  if (quiet === 'quiet')
    return box(`${title('Nothing stands out today', `<p>${esc(entry.answer.why)}</p>`)}
      <div class="rest">${ask}</div><p class="from">${credit(entry)}</p>${more}`)
  const moved = quiet === 'moved' ? '<p>The first task in today’s bearing is no longer open.</p>' : ''
  if (local) {
    const { task: t, waiters, leagues, stuck } = local
    const planned = game.plan.includes(t.id)
    const state = stuck ? ` Nothing is ready to start, and ${holds[stuck] || 'this is blocked'}.` : ''
    return box(`${title(t.title, `<p>${esc(projectName(t.project))} · ${waiting(waiters)}${leagues > 1 ? `, in ${few(leagues)} leagues` : ''}.${state}</p>${moved}`)}
      <div class="rest">${planned ? `<em>${i('check', 15)}In your plan</em>` : stuck ? button('task', 'Open it', 'secondary', t.id, 'Open ' + t.title) : button('bearing-take', 'Plan this', 'secondary', t.id, 'Plan ' + t.title)}${ask}${away}</div>
      <p class="from">Worked out from the links between your tasks. Nothing was sent anywhere.</p>${more}`)
  }
  if (!busy && !away && !moved) return ask ? `<div class="bearingAsk"><span>No task stands out by its links alone.</span>${ask}</div>` : ''
  return box(`${title(run?.state === 'weighing' ? 'Finding today’s bearing' : 'No bearing yet', moved)}<div class="rest">${busy}${ask}${away}</div>`)
}

function whyPanel({ game, tasks, projectName, entry, view, sendable, canAsk }) {
  const { answer } = entry
  const days = recentDays(game, tasks, { before: entry.day })
  const { planned, finished } = pace(days)
  const said = `<cite>${esc(agentName(entry.agent))}</cite>`
  return `<div class="whys">
    <h3>The tasks</h3><ul>${view.rows.map((r) => `<li><b>${parts[r.part]}</b> ${r.task ? button('task', esc(r.title), 'text', r.id) : esc(r.title)}
      <p>${esc(fact(game, r, tasks, projectName))}.</p>${r.why ? `<p>${said} ${esc(r.why)}</p>` : ''}</li>`).join('')}</ul>
    ${answer.leagues.length ? `<h3>The leagues</h3><ul>${answer.leagues.map((l) => `<li><b>${esc(l.name)}</b> ${l.part}${l.task ? ' · ' + (tasks.has(l.task.id) ? button('task', esc(l.task.title), 'text', l.task.id) : esc(l.task.title)) : ''}${l.why ? `<p>${said} ${esc(l.why)}</p>` : ''}</li>`).join('')}</ul>` : ''}
    <h3>How much</h3><p>${days.length ? `You finished ${num(finished)} of ${count(planned, 'planned task')} on the same day, over your last ${count(days.length, 'day')}.${days.length < 3 ? ' That’s too few to judge by.' : ''}` : 'There are no earlier days to go by, so how much fits is a guess.'}</p>
    ${days.length ? `<details><summary>See those days</summary>${daysTable(days)}</details>` : ''}
    ${answer.unsure ? `<h3>What it couldn’t tell</h3><p>${said} ${esc(answer.unsure)}</p>` : ''}
    ${entry.unread?.length ? `<h3>Not read</h3><ul>${entry.unread.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
    <div class="rest">${sendable > 1 ? button('bearing-together', i('sessions', 16) + 'Send together', 'secondary') : ''}${canAsk ? button('weigh', 'Ask again', 'text') : ''}</div>
    <fieldset class="away"><legend>Not today?</legend>${[['not important', 'Not important'], ['not ready', 'Not ready'], ['wrong', 'It’s wrong'], ['', 'Just put it away']]
      .map(([id, label]) => button('bearing-away', label, 'secondary small', id)).join('')}</fieldset>
  </div>`
}

const daysTable = (days) =>
  `<table class="lastDays"><thead><tr><th scope="col">Day</th><th scope="col">You planned</th><th scope="col">Other work finished</th></tr></thead><tbody>${days
    .map((d) => `<tr><th scope="row">${esc(weekdayOf(d.day))}</th><td>${d.planned.length ? `<ul>${d.planned.map((p) => `<li class="${p.finished ? 'did' : ''}">${p.finished ? i('check', 14) + '<span class="unseen">Finished: </span>' : '<span class="unseen">Not finished: </span>'}${esc(p.title)}${p.carried ? ` <small>carried over ${count(p.carried, 'day')}</small>` : ''}</li>`).join('')}</ul>` : 'Nothing'}</td><td>${num(d.others)}</td></tr>`)
    .join('')}</tbody></table>`

// One line in the turn panel for the rest of the day.
export function turnLine(game, tasks, entry, limit) {
  const view = course(game, tasks, entry)
  if (!view) return ''
  const next = view.done && game.plan.length < limit && toPlan(view)[0]
  return `<div data-key="bearing" class="bearingLine">${button('bearing', `${i('map', 15)}<span>Bearing · ${view.done} of ${view.rows.length} done</span>`, 'text', '', 'Today’s bearing · ' + entry.answer.outcome)}${
    next ? button('bearing-take', i('plus', 15) + 'Add the next one', 'secondary small', next.id, 'Add ' + next.title) : ''}</div>`
}

// Whoever sends a list each morning never sees the page that shows it, so a new
// list needs its own question. They are asked once.
export function askNewList(game) {
  if (!byItself(game) || agreedList(game) >= LIST || tidyBearing(game.bearing).declined >= LIST) return ''
  return `<div class="bearingAsk"><span><b>Your bearing can go by what’s left.</b> Claude would also get what’s left in each task and how many merged pull requests mention it. Until you agree, it gets the same list as before.</span>
    ${button('bearing-new', 'See the new list', 'secondary small')}${button('bearing-old', 'Keep the old one', 'text')}</div>`
}

// The page that shows the list before anything is sent.
export function askPanel({ made, draft, agents, groups, days, projectName }) {
  const agent = agents?.find((a) => a.id === draft.agent)
  const ready = !agent || agent.state === 'ready'
  const fix = agent?.state === 'missing' ? ['isn’t installed', agent.setup?.installCommand] : ['isn’t signed in', agent?.setup?.loginCommand]
  const size = `${count(made.tasks, 'task')} from ${count(made.projects, 'project')}`
  const how = draft.agent === 'astra'
    ? `It gets ${size}. Codex can’t change anything, but it can’t be kept from opening other files on this computer either. It uses your ChatGPT account and may cost money.`
    : `It gets ${size} and can’t open files or use tools. It uses your Claude account and may cost money.`
  const { planned, finished } = pace(days)
  const holdsLeft = !draft.offer || draft.left
  return `<div class="weigh">
    <p><strong>${esc(agentName(draft.agent))} will read a list of your open work.</strong> ${how}</p>
    ${ready ? '' : `<p class="caution">${esc(agent.id === 'astra' ? 'Codex' : 'Claude Code')} ${fix[0]}.${fix[1] ? ` Run <code>${esc(fix[1])}</code> in a terminal.` : ''}</p>`}
    ${draft.offer ? `<label class="inline weighNew"><input type="checkbox" data-weigh="left"${draft.left ? ' checked' : ''}><span><b>Also send what’s left in each task, and how many merged pull requests mention it.</b> This is new since you last agreed. It helps the agent tell work to build from work to check.</span></label>` : ''}
    <label class="weighAim">What are you aiming for? <small>Optional. It matters most when few tasks have due dates.</small>
      <textarea data-weigh="aim" rows="2" maxlength="${MAX_AIM}" placeholder="What you’d like to be true in a few weeks">${esc(draft.aim)}</textarea></label>
    <details class="extras" data-fold="out" ${draft.open.has('out') ? 'open' : ''}><summary>Leave something out${draft.out.size ? ` · ${num(draft.out.size)} left out` : ''}</summary>
      <ul class="leaveOut">${groups.map(({ id, tasks }) => {
        const off = draft.out.has(id)
        return `<li><label><input type="checkbox" data-weigh="out" value="${esc(id)}" ${off ? '' : 'checked'}><b>${esc(projectName(id))}</b> <small>${count(tasks.length, 'task')}</small></label>
          ${off ? '' : `<details data-fold="${esc(id)}" ${draft.open.has(id) ? 'open' : ''}><summary>Choose tasks</summary><ul>${tasks.map((t) => `<li><label><input type="checkbox" data-weigh="out" value="${esc(t.id)}" ${draft.out.has(t.id) ? '' : 'checked'}>${esc(t.title)}</label></li>`).join('')}</ul></details>`}</li>`
      }).join('')}</ul></details>
    <details class="extras" data-fold="sent" ${draft.open.has('sent') ? 'open' : ''}><summary>See exactly what’s sent</summary>
      <p>Each task’s title, state, links and first lines, ${holdsLeft ? 'what’s left or its finish line, and how many merged pull requests mention it' : 'and its finish line'}. Your leagues, and what each roadmap says comes next. ${days.length ? `Your last ${count(days.length, 'day')}: ${num(finished)} of ${count(planned, 'planned task')} finished.` : 'No earlier days yet.'} Your private notes, code, file paths, web addresses and conversations stay here.</p>
      <pre tabindex="0" aria-label="The list">${esc(JSON.stringify(made.sent, null, 1))}</pre></details>
    <div class="weighActs">
      <label>Agent<select data-weigh="agent">${Object.entries(names).map(([id, label]) => `<option value="${id}" ${id === draft.agent ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      ${draft.agent === 'opus' ? `<label class="inline"><input type="checkbox" data-weigh="daily" ${draft.daily ? 'checked' : ''}><span>Have this ready each morning, before I arrive.</span></label>` : ''}
    </div>
    <div class="row">${button('bearing-send', 'Ask once', 'gold', '', '', made.tasks && ready ? '' : 'disabled')}${draft.offer === 'morning' && draft.left && draft.daily && draft.agent === 'opus' ? button('bearing-agree', 'Use it from tomorrow', 'secondary') : ''}${button('back', 'Not now', 'text')}</div>
  </div>`
}

const fates = { planned: 'You followed it', instead: 'You took the other choice', away: 'You put it away', '': 'You left it' }
export function bearingSettings(game, status, now) {
  const kept = tidyBearing(game.bearing) || { when: 'asked', aim: '', out: [] }
  const days = status?.days || []
  return `<div class="advisorSetup bearingSetup">
    <h3>Today’s bearing</h3>
    <p>An agent can read a list of everything open and name the one outcome most worth working toward today. You see the list before it’s first sent, and it never includes code or private notes.</p>
    <div class="advisorFields">
      <label>When to ask<select data-bearing-when>
        <option value="asked" ${kept.when === 'asked' ? 'selected' : ''}>Only when I ask</option>
        <option value="morning" ${kept.when === 'morning' ? 'selected' : ''}>Ready each morning</option>
      </select></label>
      <label>What you’re aiming for (optional)<input type="text" data-bearing-aim maxlength="${MAX_AIM}" autocomplete="off" value="${esc(kept.aim)}"></label>
    </div>
    <p class="subtle">${kept.when === 'morning' ? 'Claude Opus reads your list just after 4 a.m., as you last left it, so the bearing is there when you arrive. If nothing has changed, nothing is sent. If the first task was finished or held up overnight, it reads the new list when you open Meridian. Meridian has to be running overnight. If it isn’t, Claude reads the list when you open it.' : 'Nothing is sent until you press <b>Ask once</b>.'} A long list takes about 15 seconds and would cost about 30¢ at API prices.</p>
    <div class="row">${button('weigh', 'See what’s sent', 'secondary')}${days.length ? button('bearing-clear', 'Clear past bearings', 'text') : ''}</div>
    ${days.length ? `<details class="extras"><summary>${count(days.length, 'bearing')} kept on this computer</summary><ul>${days
      .map((d) => `<li><b>${esc(weekdayOf(d.day))}</b> ${esc(d.answer.outcome || 'Nothing stood out')}. ${d.day === now && !fateOf(game, d) ? '' : fates[fateOf(game, d)] + (d.reason ? ' · ' + esc(d.reason) : '') + '.'}</li>`)
      .join('')}</ul></details>` : ''}
  </div>`
}

// How long ago a project was last worked on, in whole days of play.
export const daysSince = (seconds, day) => (seconds > 0 ? Math.max(0, Math.floor((dayEnd(day) - seconds * 1000) / 86400000)) : null)
