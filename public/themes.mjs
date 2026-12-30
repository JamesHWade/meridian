import { callHost } from './host.mjs'
import { button, esc, option } from './dom.mjs'
import { plan } from './game.mjs'

// Allocate references after selection. Neither a project name nor a gap left
// by an excluded row needs to cross the boundary.
export function preview(work, selected) {
  const sources = new Map(), refs = new Map()
  let projects = 0
  for (const row of work.rows) {
    const picked = row.items.filter(({ task }) => selected.has(task.id))
    if (!picked.length) continue
    projects++
    picked.forEach(({ task }, i) => {
      const ref = 'P' + projects + '.' + (i + 1)
      sources.set(ref, task)
      refs.set(task.id, ref)
    })
  }
  const tasks = [...sources].map(([ref, t]) => ({
    ref,
    title: t.title.replace(/\x60[^\x60]*\x60|\S*[/\\\x60]\S*/g, '[omitted]').replace(/[\x00-\x1f]/g, ' ').trim(),
    state: work.items.get(t.id).kind,
    due: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : '',
    waiting: [...new Set(t.waiting?.map((id) => refs.get(id)).filter(Boolean))],
  }))
  return { tasks, sources, projects }
}

export function startComparison(work, agent = 'opus') {
  return { work, agent, selected: new Set(), expanded: new Set(), error: '' }
}

export function choose(c, input) {
  if (input.name === 'curator') c.agent = input.value
  else {
    const ids = input.hasAttribute('data-group')
      ? c.work.rows.find((r) => r.id === input.value).items.map(({ task }) => task.id)
      : [input.value]
    for (const id of ids) {
      if (input.checked) c.selected.add(id)
      else c.selected.delete(id)
    }
  }
  c.error = ''
}

function selectionPanel(c) {
  const { tasks, projects } = preview(c.work, c.selected)
  const groups = c.work.rows.filter((row) => row.items.length)
  let groupNumber = 0
  const rows = groups.map(({ id, items, name }) => {
    const count = items.filter(({ task }) => c.selected.has(task.id)).length
    const open = c.expanded.has(id)
    return `<div class="themeGroup" data-key="${esc(id)}">
      <div><label><input type="checkbox" data-group value="${esc(id)}" ${count === items.length ? 'checked' : ''}>${count ? '<small>P' + ++groupNumber + '</small>' : ''}${esc(name)}</label>
      ${button('theme-expand', count + ' of ' + items.length + (open ? ' ▴' : ' ▾'), 'text', id,
        'Choose tasks in ' + name, 'aria-expanded="' + open + '"')}</div>
      ${open ? items.map(({ task }) => `<label><input type="checkbox" value="${esc(task.id)}" ${c.selected.has(task.id) ? 'checked' : ''}>${esc(task.title)}</label>`).join('') : ''}
    </div>`
  }).join('')
  const limit = tasks.length > 500 || tasks.some((t) => !t.title || t.title.length > 400)
  const disabled = limit || projects < 2 || (c.agent === 'opus' && !c.opus)
  return `<p>Choose tasks from at least two projects. Check titles for private details.</p>
    ${groups.length > 2 ? button('theme-all', c.selected.size ? 'Clear selection' : 'Select all projects', 'text') : ''}
    <div class="themeGroups">${rows || 'No open project tasks.'}</div>
    <label>Compare with <select name="curator">
      ${option('opus', 'Claude Opus · Claude Code', c.agent)}
      ${option('practice', 'Practice · local', c.agent)}
    </select></label>
    <p class="subtle">${c.agent === 'practice' ? 'Checks recorded prerequisites only. Free and local.'
      : c.opus === false ? 'Claude Code is unavailable. Try Practice for a local comparison.'
      : 'Uses the host’s Claude Code sign-in and may cost money. Tools are off.'}</p>
    ${tasks.length ? `<details data-preview><summary>Exact preview · ${tasks.length} task${tasks.length === 1 ? '' : 's'} in ${projects} project${projects === 1 ? '' : 's'}</summary>
      <pre>${esc(JSON.stringify(tasks, null, 2))}</pre></details>` : ''}
    ${limit ? '<p class="due">Choose up to 500 tasks with titles of 1–400 characters.</p>' : ''}
    ${c.error ? '<p role="alert" class="due">' + esc(c.error) + '</p>' : ''}
    <div class="row">${button('theme-ask', 'Ask once', 'gold', '', '', disabled ? 'disabled' : '')}
      ${button('theme-close', 'Cancel', 'text')}</div>`
}

// Compare exactly what the player saw. A refresh must never introduce a new
// title, project or relationship into an already reviewed selection.
export async function askOnce(c, work) {
  if (c.pending || c.themes || (c.agent === 'opus' && !c.opus)) return
  const sent = preview(c.work, c.selected)
  const latest = preview(work, c.selected)
  if (sent.projects < 2) return
  if (JSON.stringify(sent.tasks) !== JSON.stringify(latest.tasks) ||
      [...sent.sources].some(([ref, t]) => !sameSource(t, latest.sources.get(ref)))) {
    Object.assign(c, startComparison(work, c.agent))
    c.error = 'The backlog changed. Choose tasks again to review the new selection.'
    return
  }
  c.pending = true
  try {
    const response = await callHost('/api/themes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
      body: JSON.stringify({ agent: c.agent, tasks: sent.tasks }),
    })
    if (!response.ok) throw Error()
    const { themes } = await response.json()
    if (!Array.isArray(themes)) throw Error()
    c.sources = sent.sources
    c.themes = themes.slice(0, 3)
  } catch {
    c.error = 'Couldn’t compare these tasks. Check the agent or try Practice.'
  } finally {
    c.pending = false
  }
}

function sameSource(original, t) {
  return t && t.id === original.id && t.project === original.project &&
    t.source === original.source && t.title === original.title
}

function evidence(c, theme, work) {
  const items = theme.refs.map((ref) => {
    const original = c.sources.get(ref)
    const item = original && work.items.get(original.id)
    if (sameSource(original, item?.task)) return item
  })
  if (items.some((item) => !item) || new Set(items.map((i) => i.task.project)).size < 2) return []
  if (c.agent === 'practice' && !items[1].task.waiting?.includes(items[0].task.id)) return []
  return items
}

export const themeItems = (c, work, index) => (c.themes[index] ? evidence(c, c.themes[index], work) : [])

// Two ready tasks in different projects can go out as one group. Once a group
// has gone from this theme, a single task can still follow it.
export function sendable(items, can, joined) {
  const ready = items.filter(({ task, kind }) => ['available', 'planned'].includes(kind) && can(task))
  return joined || new Set(ready.map((i) => i.task.project)).size > 1 ? ready : []
}

export function addFromTheme(game, c, work, id) {
  for (const theme of c.themes) {
    const item = evidence(c, theme, work).find((i) => i.task.id === id)
    if (item?.kind === 'available') return plan(game, item.task)
  }
  return false
}

function suggestions(c, work, full, gather) {
  const send = (items, index, theme) => {
    const { ready, group } = gather(items)
    if (!ready.length) return ''
    const label = (group ? 'Send with ' + group.name : 'Send together') + ' · ' + ready.length
    return button('theme-send', esc(label), 'secondary', index, label + ' · ' + theme.outcome)
  }
  const cards = c.themes.map((theme, index) => {
    const items = evidence(c, theme, work)
    if (!items.length) return ''
    const rows = items.map(({ task, name, kind, reason }) => {
      const links = items.filter(({ task: other }) => task.waiting?.includes(other.id))
      const gate = links.length ? 'Recorded prerequisite · ' + links.map((i) => i.name + ' · ' + i.task.title).join(', ') : ''
      const label = name + ' · ' + task.title
      return `<div class="themeTask"><div>${button('task', esc(label), 'text', task.id)}
        ${gate ? '<small>' + esc(gate) + '</small>' : ''}</div>
        ${kind !== 'available' ? '<span>' + esc(reason) + '</span>' : full ? '<span>Plan full</span>' :
          button('theme-add', 'Add to turn', 'small', task.id, 'Add to turn · ' + label)}</div>`
    })
    return `<article><h3>${esc(theme.outcome)}</h3><p>${esc(theme.why)}</p>
      ${rows.join('')}<div class="row">${send(items, index, theme)}${button('theme-dismiss', 'Dismiss', 'text', index, 'Dismiss · ' + theme.outcome)}</div></article>`
  }).join('')
  return (cards || '<p>No themes to show. You can still choose from the task list.</p>') +
    '<div class="row">' + button('theme-reset', 'Choose projects', 'secondary') + button('theme-close', 'Close', 'text') + '</div>'
}

const alone = () => ({ ready: [], group: null })
export function themePanel(c, work, full, gather = alone) {
  if (!c) return ''
  const title = c.themes ? (c.agent === 'opus' ? 'Suggested by Claude Opus' : 'Practice · Recorded links') : 'Choose projects'
  const body = c.pending ? '<p role="status">Comparing tasks… You can keep browsing.</p>' :
    c.themes ? suggestions(c, work, full, gather) : selectionPanel(c)
  return `<section aria-labelledby="themeTitle"><h2 id="themeTitle" aria-live="polite" tabindex="-1">${title}</h2>${body}</section>`
}
