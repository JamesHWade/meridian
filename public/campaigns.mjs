// Campaigns turn related tickets into one effort with an order, a next step and
// an end. Nothing is guessed from a shared project or a similar title. A folder
// of tickets, a parent issue or a chain of prerequisites has to say so.

import { externalGate, record } from './game.mjs'
import { DAY, count } from './errands.mjs'
import { allLeagues } from './leagues.mjs'

const LEAST = 3
const folder = (id) => id.slice(0, id.lastIndexOf('/'))
const slug = (key) => key.slice(key.lastIndexOf('/') + 1)
const repo = (id) => id.slice(0, id.lastIndexOf('#'))
// A project's own backlog has no end, whatever its folder is called.
const backlog = /^(backlog|chores|general|inbox|issues|misc|tasks|todo)$/
const plain = (title) => String(title || '').replace(/^\d+\s*[:.)]\s*/, '')
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1)
const words = (key) => capital(key.replace(/[-_]+/g, ' ').trim())
// A tracker's label is not part of the effort's name.
const named = (title) => capital(plain(title).replace(/^(epic|prd|roadmap|spec|tracking( issue)?)\s*:\s*/i, ''))
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const push = (map, key, value) => (map.get(key) || map.set(key, []).get(key)).push(value)

// Imports from before parent issues were read still say it in their first words.
function parentOf(t) {
  if (t.parent != null || t.source !== 'github') return t.parent || ''
  const said = /(?:^|\s)Part of ([\w.-]+\/[\w.-]+)?#(\d+)/.exec(t.notes || '')
  return said ? (said[1] ? 'gh:' + said[1].toLowerCase() : repo(t.id)) + '#' + said[2] : ''
}
const needed = (t) => [...(t.blockedBy || []), ...(t.dependency ? [t.dependency] : [])]

// Collect the groups that already have a name and an end.
function groups(tasks, inventory, game = null) {
  const known = new Map((inventory.efforts || []).map((e) => [e.id, e]))
  const pool = [...tasks.values()].filter(
    (t) => t.source !== 'errand' && !t.archived && (!t.missing || t.status === 'done'),
  )
  const found = []
  const claimed = new Set()
  const claim = (group) => {
    for (const id of group.ids) claimed.add(id)
    found.push(group)
  }
  const past = (id) => known.get(id)?.finished?.filter((x) => !x.dropped) || []

  // Tickets kept in one folder. Two projects can share an effort when a ticket
  // in one waits on the same folder in the other.
  const folders = new Map()
  for (const t of pool) if (t.id.startsWith('local:')) push(folders, folder(t.id), t)
  for (const key of folders.keys()) {
    const name = slug(key)
    if (backlog.test(name) || name === folders.get(key)[0].project) folders.delete(key)
  }
  const joined = new Map([...folders.keys()].map((key) => [key, key]))
  const root = (key) => (joined.get(key) === key ? key : root(joined.get(key)))
  for (const [key, list] of folders)
    for (const dep of list.filter((t) => t.status !== 'done').flatMap(needed)) {
      const other = folder(dep)
      if (other !== key && slug(other) === slug(key) && folders.has(other)) joined.set(root(key), root(other))
    }
  const sets = new Map()
  for (const key of folders.keys()) push(sets, root(key), key)
  for (const keys of sets.values()) {
    const size = (key) => folders.get(key).length + past(key).length
    const [main] = keys.sort((a, b) => size(b) - size(a) || natural(a, b))
    claim({
      id: main,
      title: named(known.get(main)?.title) || words(slug(main)),
      goal: known.get(main)?.goal,
      project: folders.get(main)[0].project,
      ids: keys.flatMap((key) => folders.get(key).map((t) => t.id)),
      past: keys.flatMap(past),
    })
  }

  // A parent issue or Azure DevOps work item leads its children. One with only
  // a few of its own joins the parent above it, and still comes after its children.
  const kids = new Map()
  for (const t of pool) {
    const parent = parentOf(t)
    if (parent && parent !== t.id) push(kids, parent, t.id)
  }
  const leads = (id) => {
    const t = tasks.get(id)
    const count = new Set([...(kids.get(id) || []), ...past(id).map((x) => x.id)]).size
    if (t) return t.status !== 'done' && !t.missing && !t.archived && count >= LEAST
    // An Azure DevOps parent work item (such as an Epic or Feature assigned to
    // someone else) can still unite the player's child work items via efforts.
    const effort = known.get(id)
    return !!effort && id.startsWith('ado:') && count >= LEAST
  }
  const head = (id, seen = new Set()) => {
    if (!id || seen.has(id)) return ''
    if (leads(id)) return id
    return head(tasks.has(id) ? parentOf(tasks.get(id)) : '', seen.add(id))
  }
  const teams = new Map()
  for (const t of pool) {
    const lead = (t.source === 'github' || t.source === 'azure') && head(t.id)
    if (lead) push(teams, lead, t.id)
  }
  for (const [id, ids] of teams) {
    const t = tasks.get(id)
    const effort = known.get(id)
    claim({
      id,
      title: named(t?.title || effort?.title || id),
      goal: effort?.goal,
      began: Date.parse(effort?.began) || 0,
      project: t?.project || effort?.project || tasks.get(ids[0])?.project,
      ids,
      kids,
      ...(t ? { last: id } : {}),
      past: [id, ...ids].flatMap(past),
    })
  }

  // Everything left that leads to one last task.
  const loose = new Map(pool.filter((t) => !claimed.has(t.id)).map((t) => [t.id, t]))
  const before = (id, seen = new Set()) => {
    if (!loose.has(id) || seen.has(id)) return seen
    seen.add(id)
    for (const dep of needed(loose.get(id))) before(dep, seen)
    return seen
  }
  const opens = new Set([...loose.values()].flatMap(needed))
  const chains = [...loose.keys()]
    .filter((id) => !opens.has(id))
    .map((id) => ({ id, ids: before(id) }))
    .sort((a, b) => b.ids.size - a.ids.size || natural(a.id, b.id))
  for (const { id, ids } of chains) {
    const own = [...ids].filter((x) => !claimed.has(x))
    if (own.length < LEAST) continue
    const t = tasks.get(id)
    claim({ id: 'road:' + id, title: named(t.title), goal: '', project: t.project, ids: own, last: id, past: [] })
  }

  // Cross-repo League efforts: when unclaimed tasks across 2+ member projects
  // of a League form an effort of at least LEAST tasks linked by prerequisites
  // or Supply Lines, unite them into a League Campaign.
  const leagues = allLeagues(game, inventory?.portfolio)
  for (const league of leagues) {
    const members = new Set(league.members)
    const openOrDone = pool.filter((t) => !claimed.has(t.id) && members.has(t.project))
    const touchedProjects = new Set(openOrDone.map((t) => t.project))
    if (openOrDone.length < LEAST || touchedProjects.size < 2) continue
    const hasCrossLink =
      openOrDone.some((t) =>
        needed(t).some((depId) => {
          const dep = tasks.get(depId)
          return dep && dep.project !== t.project && members.has(dep.project)
        }),
      ) ||
      (inventory?.supplyLines || []).some(
        (l) => members.has(l.from) && members.has(l.to) && touchedProjects.has(l.from) && touchedProjects.has(l.to),
      )
    if (!hasCrossLink) continue
    claim({
      id: 'league:' + league.id,
      title: league.name,
      goal: `Joint effort across ${league.members.length} linked projects.`,
      project: openOrDone[0].project,
      league: league.id,
      ids: openOrDone.map((t) => t.id),
      past: [],
    })
  }
  return found
}

// List a group's stops, with a parent issue behind everything it is made of.
function stopsOf(group, tasks, projects) {
  const past = new Map(group.past.map((x) => [x.id, x]))
  const ids = new Set(group.ids)
  const stops = group.ids.map((id) => {
    const t = tasks.get(id)
    const own = id === group.last ? [] : group.kids?.get(id) || []
    const after = [...new Set([...needed(t), ...own])].filter((x) => ids.has(x))
    const done = t.status === 'done' ? t.finished || 1 : past.has(id) ? Date.parse(past.get(id).at) || 1 : 0
    return { id, title: plain(t.title), project: t.project, after, ...(done ? { done, before: true } : {}) }
  })
  for (const x of past.values())
    if (!ids.has(x.id))
      stops.push({
        id: x.id,
        title: plain(x.title),
        project: x.id.startsWith('local:')
          ? folder(x.id).slice(6).split('/')[0]
          : x.project || projects.get(repo(x.id).slice(3)) || group.project,
        after: [],
        done: Date.parse(x.at) || 1,
        before: true,
      })
  return stops.sort((a, b) => natural(a.id, b.id))
}

// Work out what a list of stops means today. Work finished before the campaign
// was followed lies behind the start. What is finished later stays on the map.
function chart(base, stops, tasks, game) {
  const by = new Map(stops.map((s) => [s.id, s]))
  const route = stops.filter((s) => !s.left && !s.before)
  const last = route.find((s) => s.id === base.last)
  const opens = new Map()
  for (const s of route) {
    s.after = (s.after || []).filter((id) => route.includes(by.get(id)))
    for (const id of s.after) push(opens, id, s)
  }
  if (last) {
    const ends = route.filter((s) => s !== last && !opens.has(s.id))
    for (const s of ends) push(opens, s.id, last)
    last.after = [...last.after, ...ends.map((s) => s.id)]
  }
  const ahead = (id, seen = new Set()) => {
    for (const s of opens.get(id) || []) if (!seen.has(s)) ahead(s.id, seen.add(s))
    return seen
  }
  const depth = new Map()
  const leg = (s, path = new Set()) => {
    if (depth.has(s)) return depth.get(s)
    if (path.has(s)) return 0
    path.add(s)
    const n = Math.max(0, ...s.after.map((id) => 1 + leg(by.get(id), path)))
    path.delete(s)
    depth.set(s, n)
    return n
  }
  for (const s of route) {
    // Every stop leads to the end, so only count what else it opens.
    const further = [...ahead(s.id)].filter((x) => !x.done && x !== last)
    s.leg = leg(s)
    s.reach = further.length
    s.opens = further.filter((x) => x.after.includes(s.id)).length
    s.loose = s !== last && !s.after.length && !(opens.get(s.id) || []).some((x) => x !== last)
  }
  for (const s of stops) Object.assign(s, { task: tasks.get(s.id) }, standing(s, by, tasks, game))
  const open = route.filter((s) => !s.done)
  const rank = { ready: 0, away: 1, needs: 2, waits: 3, lost: 4 }
  const [next] = [...open].sort(
    (a, b) =>
      rank[a.state] - rank[b.state] ||
      b.reach - a.reach ||
      b.opens - a.opens ||
      Number(b.task?.status === 'doing') - Number(a.task?.status === 'doing') ||
      (a.task?.due || '~').localeCompare(b.task?.due || '~') ||
      natural(a.id, b.id),
  )
  const counted = stops.filter((s) => !s.left)
  const cities = new Map()
  for (const s of counted) cities.set(s.project, (cities.get(s.project) || 0) + 1)
  return {
    ...base,
    stops,
    route,
    next,
    open: open.length,
    done: counted.length - open.length,
    total: counted.length,
    ready: open.filter((s) => s.state === 'ready').length,
    cities: [...cities].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n })),
  }
}

function standing(s, by, tasks, game) {
  if (s.left) return { state: 'left' }
  if (s.done) return { state: 'done' }
  const t = tasks.get(s.id)
  if (!t || t.missing) return { state: 'lost' }
  if (game.envoys?.[s.id]) return { state: 'away' }
  if (t.awaiting) return { state: 'needs', needs: t.awaiting + ' to merge' }
  if (t.openPulls?.length) return { state: 'needs', needs: t.pullsStale ? 'a fresh PR check' : 'a PR to merge' }
  const inside = s.after.filter((id) => !by.get(id).done)
  const outside = (t.waiting || []).filter((id) => tasks.has(id) && !by.has(id))
  if (inside.length || outside.length) return { state: 'waits', inside, outside }
  if (t.status === 'blocked') return { state: 'needs', needs: externalGate(t, tasks) }
  if (t.role === 'needs-info') return { state: 'needs', needs: 'more information' }
  return { state: 'ready' }
}

// Every effort worth following. Those that can move come first, and among them
// those nearest to their end.
export function campaigns(game, tasks, inventory = {}) {
  const projects = new Map((inventory.projects || []).map((p) => [p.repo, p.id]))
  return groups(tasks, inventory, game)
    .map((group) => {
      const { ids, kids, past, ...base } = group
      return chart(base, stopsOf(group, tasks, projects), tasks, game)
    })
    .filter((c) => c.total >= LEAST && c.open)
    .sort(
      (a, b) =>
        Number(!!b.ready) - Number(!!a.ready) || b.done / b.total - a.done / a.total || natural(a.title, b.title),
    )
}

// Following fixes the list of stops, so the end stays where it was.
export function follow(game, c, now = Date.now()) {
  const keep = ({ id, title, project, after, done, before }) => ({
    id,
    title,
    project,
    ...(after?.length ? { after } : {}),
    ...(done ? { done } : {}),
    ...(before ? { before } : {}),
  })
  const { id, title, goal, project, began, last, league } = c
  game.campaign = {
    id,
    title,
    goal: goal || '',
    project,
    ...(league ? { league } : {}),
    ...(began ? { began } : {}),
    ...(last ? { last } : {}),
    since: now,
    stops: c.stops.map(keep),
  }
}

function completedByHistory(game, id) {
  const key = id.toLowerCase()
  const hit = (game?.history || []).find(
    (e) =>
      e.kind === 'complete' &&
      (e.task?.toLowerCase() === key ||
        e.links?.some((x) => typeof x === 'string' && x.toLowerCase() === key)),
  )
  return hit ? hit.time || 1 : 0
}

// What became of a stop. A finished issue leaves the list of open ones, and a
// ticket can leave the checkout with its branch, so look for evidence.
function fate(s, since, closed, tasks, inventory, game) {
  if (s.left) return { left: true }
  const t = tasks.get(s.id)
  if (t?.status === 'done') return { done: t.finished || s.done || 1 }
  const end = closed.get(s.id)
  if (end) return end.dropped ? { left: true } : { done: Date.parse(end.at) || s.done || 1 }
  if (t?.archived) return { left: true }
  if (t && !t.missing) return {}
  if (s.done) return { done: s.done }
  if (s.id.startsWith('ado:')) {
    // Assigned-only Azure DevOps refreshes drop reassigned open work items, so
    // disappearance alone cannot prove closure. Require an explicit completed
    // event/receipt or finished-item record.
    const at = game?.changes?.[s.id]?.status === 'todo' ? 0 : completedByHistory(game, s.id)
    return at ? { done: at } : {}
  }
  if (s.id.startsWith('gh:')) {
    const read = Date.parse(inventory.synced?.[s.project])
    const whole = !inventory.errors?.[s.project] && !inventory.truncated?.includes(s.project)
    return read > since && whole ? { done: read } : {}
  }
  // Its folder is still here, so the ticket was removed or renumbered.
  if (inventory.efforts?.some((e) => e.id === folder(s.id))) return { left: true }
  return {}
}

// The followed campaign as it stands today.
export function march(game, tasks, inventory = {}) {
  if (!game.campaign) return null
  const { stops, since, ...base } = game.campaign
  const closed = new Map((inventory.efforts || []).flatMap((e) => e.finished || []).map((x) => [x.id, x]))
  const ids = new Set(stops.map((s) => s.id))
  const now = stops.map(({ done, ...s }) => {
    const t = tasks.get(s.id)
    const after = [...new Set([...(s.after || []), ...(t ? needed(t) : [])])].filter((id) => ids.has(id))
    const result = fate({ ...s, done }, since, closed, tasks, inventory, game)
    if (!result.done) delete s.before
    return { ...s, after, ...result }
  })
  const c = chart(base, now, tasks, game)
  const last = now.find((s) => s.id === base.last)
  // Closing the parent issue ends the effort, whatever is still open below it.
  return { ...c, since, followed: true, over: !c.open || !!last?.done }
}

// Related tickets that turned up after the campaign was followed.
export function recruits(game, tasks, inventory) {
  if (!game.campaign) return []
  const ids = new Set(game.campaign.stops.map((s) => s.id))
  const list = campaigns(game, tasks, inventory)
  const same =
    list.find((c) => c.id === game.campaign.id) || list.find((c) => c.route.some((s) => ids.has(s.id)))
  return same ? same.route.filter((s) => !ids.has(s.id)) : []
}
export function enlist(game, stops) {
  for (const { id, title, project, after } of stops) game.campaign.stops.push({ id, title, project, after })
}
// Some steps will never be taken. They should not hold up the end.
export function leave(game, id) {
  const s = game.campaign?.stops.find((s) => s.id === id)
  if (s) s.left = true
  return !!s
}

// Keep what has been finished, and end the campaign when its last stop is
// reached. Tasks have already paid, so this brings a pennant and a story.
export function conclude(game, tasks, inventory = {}, now = Date.now()) {
  const c = march(game, tasks, inventory)
  if (!c) return null
  const today = new Map(c.stops.map((s) => [s.id, s]))
  for (const s of game.campaign.stops) {
    const { done } = today.get(s.id)
    if (done) s.done = done
    else delete s.done
  }
  if (!c.over) return null
  // With every step left behind there is nothing to tell.
  if (!c.done) {
    delete game.campaign
    return null
  }
  const story = recount(game, c, now)
  game.pennants = [story, ...(game.pennants || []).filter((p) => p.id !== story.id)]
  delete game.campaign
  record(game, 'campaign', story.title, {
    time: now,
    project: story.project,
    campaign: story.id,
    note: `${count(story.count, 'task')} finished. The last was “${story.last.title}”.`,
  })
  return story
}

// Keep only facts the save can prove.
function recount(game, c, now) {
  const done = c.stops.filter((s) => s.done)
  const dated = done.filter((s) => s.done > 1).sort((a, b) => a.done - b.done || a.leg - b.leg)
  const ids = new Set(done.map((s) => s.id))
  // Closing the parent issue is not a piece of work, unless it is all there is.
  const work = (list) => list.findLast((s) => s.id !== c.id)
  const final = work(dated) || work(done) || done.at(-1)
  const at = final.done > 1 ? final.done : now
  const cities = new Map()
  for (const s of done) cities.set(s.project, (cities.get(s.project) || 0) + 1)
  const cityList = [...cities].sort((a, b) => b[1] - a[1]).map(([id]) => id)
  return {
    id: c.id,
    title: c.title,
    goal: c.goal,
    project: c.project,
    ...(c.league ? { league: c.league } : {}),
    ...(c.league || cityList.length > 1 ? { leaguePennant: true } : {}),
    cities: cityList,
    count: done.length,
    before: done.filter((s) => s.before).length,
    left: c.stops.length - done.length,
    pulls: game.history.filter((e) => e.origin === 'pr' && e.links?.some((id) => ids.has(id))).length,
    ...((c.last?.startsWith('gh:') || c.last?.startsWith('ado:')) && c.began
      ? {
          began: c.began,
          issue: c.last.slice(c.last.indexOf('#')),
          ...(c.last.startsWith('ado:') ? { workItem: true } : {}),
        }
      : {}),
    since: c.since,
    // Without a date for every task, how long it took is anyone's guess.
    ...(dated.length === done.length ? { first: dated[0].done } : {}),
    last: { title: final.title, at },
  }
}

// The next story to tell. Each is told once.
export const unsung = (game) => game.pennants?.find((p) => !p.sung)

export const day = (time) =>
  new Date(time).toLocaleDateString('en', {
    month: 'long',
    day: 'numeric',
    ...(Math.abs(Date.now() - time) > 300 * DAY ? { year: 'numeric' } : {}),
  })
const list = (names) => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1))

// The effort in a few plain sentences.
export function saga(p, projectName) {
  const span = p.first && Math.round((p.last.at - p.first) / DAY) + 1
  const took = !span ? '' : span > 1 ? ' over ' + count(span, 'day') : ' in a single day'
  const began = p.issue
    ? `It began on ${day(p.began)} with ${p.workItem ? 'work item' : 'issue'} ${p.issue}. `
    : ''
  const start = p.before
    ? `You took it up on ${day(p.since)}, when ${count(p.before, 'task')} ${p.before === 1 ? 'was' : 'were'} already finished.`
    : `You took it up on ${day(p.since)}, before any of it was finished.`
  const where = p.cities.length > 3 ? count(p.cities.length, 'city', 'cities') : list(p.cities.map(projectName))
  return [
    began + start,
    `In all, ${count(p.count, 'task')} ${p.count === 1 ? 'was' : 'were'} finished ${p.cities.length > 1 ? 'across' : 'in'} ${where}${took}.` +
      (p.pulls ? ` ${count(p.pulls, 'pull request')} carried the work.` : '') +
      (p.left ? ` ${count(p.left, 'step')} ${p.left === 1 ? 'was' : 'were'} left behind along the way.` : ''),
    `The last piece was “${p.last.title}”, on ${day(p.last.at)}.`,
  ]
}

const text = (value) => typeof value === 'string'
const sound = (x) => x && typeof x === 'object' && text(x.id) && text(x.title) && text(x.project)

// Drop anything an older or damaged save can't support.
export function tidy(game) {
  const c = game.campaign
  if (sound(c) && Array.isArray(c.stops)) {
    const stops = c.stops
      .filter(sound)
      .map((s) => ({ ...s, ...(s.after ? { after: Array.isArray(s.after) ? s.after.filter(text) : [] } : {}) }))
    game.campaign = { ...c, goal: text(c.goal) ? c.goal : '', since: Number(c.since) || Date.now(), stops }
  }
  if (!game.campaign?.stops?.length) delete game.campaign
  if (Array.isArray(game.pennants))
    game.pennants = game.pennants.filter(
      (p) => sound(p) && sound({ ...p.last, id: '', project: '' }) && Number(p.last.at) && Array.isArray(p.cities),
    )
  else delete game.pennants
}
