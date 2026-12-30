import { backlog, failedRead, notesView, openTask, overdue, summary } from './backlog.mjs'
import { button, esc } from './dom.mjs'
import { candidate, isEstate } from './game.mjs'
import { buildHold } from './handoff.mjs'
import { momentOf } from './say.mjs'

// Keep the id for filtering. Mark saved copies and disambiguate matching names.
export function projectLabels(projects) {
  const counts = new Map()
  for (const { name } of projects.values()) counts.set(name, (counts.get(name) || 0) + 1)
  return new Map([...projects.values()].map(({ id, name, host, repo, offline }) => {
    const parts = [name]
    if (counts.get(name) > 1) parts.push(host?.name || (repo && 'GitHub'), id)
    if (offline) parts.push('Offline')
    return [id, parts.filter(Boolean).join(' · ')]
  }))
}

export const filters = {
  portfolio: 'Project tasks', available: 'Ready to add', planned: 'Planned',
  underway: 'With an agent', waiting: 'Waiting', covered: 'PR or branch', held: 'On hold',
}

const sources = { github: 'GitHub', azure: 'Work item', local: 'Ticket', manual: 'Meridian' }

export function matchesWork(data, filter, task) {
  const item = data.items.get(task.id)
  return !!item && (filter === 'portfolio' || filter === item.kind)
}

function standing({ game, tasks, inventory }, t, labels) {
  if (game.plan.includes(t.id)) return ['planned', 'This turn']
  if (game.envoys?.[t.id]) return ['underway', 'With an agent']
  if (t.awaiting) return ['covered', 'Waiting for a branch to merge']
  if (t.openPulls?.length) return ['covered', buildHold(t)]
  if (failedRead(inventory, t)) return ['held', 'Refresh failed']
  if (candidate(game, t)) return ['available', t.status === 'doing' ? 'In progress' : 'Ready to add']
  if (t.status === 'blocked' || t.waiting?.length) {
    const names = t.waiting?.map((id) => labels.get(tasks.get(id)?.project)).filter(Boolean)
    return ['waiting', names?.length ? 'Waiting on ' + [...new Set(names)].join(', ') : 'Blocked']
  }
  return ['held', buildHold(t) || (t.stale ? 'Needs a refresh' : t.role || 'On hold')]
}

export function portfolio(world) {
  const { projects, game, tasks, inventory, viewer, now } = world
  const labels = projectLabels(projects)
  const mapped = new Set(game.pins.flat())
  const items = new Map()
  const byProject = new Map()
  for (const p of projects.values()) {
    if (p.estate || isEstate(game, p.id)) continue
    byProject.set(p.id, { id: p.id, name: labels.get(p.id), mapped: mapped.has(p.id), items: [], counts: {} })
  }
  for (const t of tasks.values()) {
    const row = byProject.get(t.project)
    if (!row || !openTask(t) || !Object.hasOwn(sources, t.source)) continue
    const [kind, reason] = standing(world, t, labels)
    const item = { task: t, kind, reason, name: row.name, source: sources[t.source] }
    row.items.push(item)
    row.counts[kind] = (row.counts[kind] || 0) + 1
    items.set(t.id, item)
  }
  const rows = [...byProject.values()].sort((a, b) => Number(b.mapped) - Number(a.mapped) || a.name.localeCompare(b.name))
  let unread = 0, available = 0
  for (const row of rows) {
    const p = projects.get(row.id)
    const source = backlog(p, row.items.map((item) => item.task), inventory, viewer)
    const flags = []
    if ((p.host?.reads === false && !p.host?.work) || ((p.repo || p.host?.work) && !source.read)) {
      flags.push('Unread')
      unread++
    }
    if (source.error) flags.push('Refresh failed')
    if (source.read && overdue(p, inventory, viewer, now)) flags.push('Over an hour old')
    if (inventory.truncated.includes(p.id)) flags.push('Newest 100 only')
    row.flags = flags
    row.source = source
    row.summary = summary(source, p)
    available += row.counts.available || 0
  }
  return { rows, items, available, unread, scannedAt: inventory.scannedAt, unavailable: inventory.scanUnavailable }
}

export function portfolioPanel({ rows, items, available, unread, scannedAt, unavailable }) {
  const link = (filter, text, row) => button('portfolio-filter', esc(text), 'text', row?.id || '',
    row && text !== row.name ? row.name + ' · ' + text : text, `data-filter="${filter}"`)
  const line = (row) => {
    const counts = Object.entries(row.counts).map(([key, n]) => {
      const label = n === 1 && ['waiting', 'covered'].includes(key)
        ? row.items.find((item) => item.kind === key).reason
        : filters[key]
      return link(key, n + ' ' + label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()), row)
    })
    const manual = row.items.filter((item) => item.task.source === 'manual').length
    return `<div class="projectWork">
      <div>${link('portfolio', row.name, row)}${row.mapped ? '' : '<small>Off the map</small>'}</div>
      <div>${link('portfolio', row.items.length + ' open', row)}${counts.join('')}</div>
      <details><summary>${esc(row.flags.join(' · ') || 'Sources')}</summary>
        <p>${esc(row.summary)}${manual ? ' · ' + manual + ' in Meridian' : ''}</p>${notesView(row.source)}</details>
    </div>`
  }
  return `<details class="portfolio">
    <summary>Across projects <span>${items.size} open · ${available} ready to add${unread ? ' · ' + unread + ' source' + (unread === 1 ? '' : 's') + ' unread' : ''}</span></summary>
    <div class="workTotals">${link('portfolio', items.size + ' open')}${link('available', available + ' ready to add')}</div>
    ${unavailable ? '<p class="due">Project scan unavailable</p>' : scannedAt ? '<small>Local scan · ' + esc(momentOf(scannedAt)) + '</small>' : ''}
    ${rows.map(line).join('')}
  </details>`
}
