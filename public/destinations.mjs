import { button, esc } from './dom.mjs'
import { count } from './errands.mjs'
import { landscape } from './realm-map.mjs'
import { icon } from './icons.mjs'

const tabs = [
  ['world', 'map', 'World map'],
  ['explore', 'compass', 'Explore'],
  ['projects', 'cities', 'Projects'],
  ['tasks', 'tasks', 'Tasks'],
  ['athenaeum', 'quill', 'Knowledge'],
  ['sessions', 'sessions', 'Sessions'],
  ['chronicle', 'book', 'Chronicle'],
]

export function navigation(current, visible = null) {
  const parent = ['dispatch', 'cleanup', 'roadmap', 'envoy', 'morning', 'desk', 'follow', 'charter', 'charter-pick', 'critique'].includes(current)
    ? 'sessions'
    : ['estate', 'estates', 'choose-estate', 'pin-estate'].includes(current)
      ? 'athenaeum'
      : current
  const [active, , title] = tabs.find(([key]) => key === parent) || tabs[0]
  const allowed =
    visible == null ? null : visible instanceof Set ? visible : new Set(visible)
  const shown = allowed
    ? tabs.filter(([key]) => key === 'world' || key === active || allowed.has(key))
    : tabs
  const items = shown.map(([key, glyph, label]) => {
    const here = key === active ? ' aria-current="page"' : ''
    return button(key, icon(glyph, 19) + `<span>${label}</span>`, '', '', label, `data-key="nav-${key}"${here}`)
  })
  return { title, html: `<nav data-key="nav" aria-label="Destinations">${items.join('')}</nav>` }
}

export const realmTitles = { foreign: 'Foreign Shores', athenaeum: 'The Athenaeum' }

// null belongs to another destination. An empty id opens the city's
// recovery message, without treating text from a broken link as a project.
export function linkedCity(hash, projects) {
  if (!hash.startsWith('#city/')) return null
  return [...projects.keys()].find((key) => hash === '#city/' + encodeURIComponent(key)) ?? ''
}

export function unavailableCity(scanUnavailable) {
  const reason = scanUnavailable
    ? 'Meridian couldn’t read the projects folder. Check the folder and try the link again.'
    : 'Meridian couldn’t find this city. The project may have moved or the link may belong to another realm.'
  return [
    'City unavailable',
    `<p id="cityProblem" role="status">${reason}</p>
    <div class="row">${button('browse-projects', icon('cities', 18) + 'Browse projects', 'gold', '', '', 'autofocus aria-describedby="cityProblem"')}
    ${button('world', 'World map', 'secondary')}</div>`,
    'cityRecovery',
    'City link',
  ]
}

export function linkedRealm(hash) {
  const key = hash.slice(1)
  return hash.startsWith('#') && Object.hasOwn(realmTitles, key) ? key : null
}

// Browser Back exits the entire history entry, including any panels opened
// over the realm. The in-game Back button still pops one panel at a time.
export function returningFromRealm(state, hash) {
  const frames = [...state.stack, state]
  const isRealm = (frame) => Object.hasOwn(realmTitles, frame.page)
  const depth = frames.findLastIndex(isRealm)
  if (depth < 0) return null
  const parent = frames.slice(0, depth).findLast(isRealm)
  const target = frames[depth].realmOrigin ?? (parent ? '#' + parent.page : state.sea ? '#explore' : '')
  return hash === target ? { depth, page: frames[depth].page } : null
}

export function realmPreviews(ports, estates, feed, tasks) {
  const replies = ports.reduce((n, p) => n + p.needsReply.length, 0)
  const open = new Set((feed?.tasks || []).filter((t) => t.status !== 'done').map((t) => t.estate))
  for (const task of tasks.values()) {
    if (!task.archived && task.status !== 'done' && task.source !== 'errand') open.add(task.project)
  }
  return {
    foreign: ports.length ? count(ports.length, 'port') + ' · ' + replies + ' awaiting reply' : 'Follow a repository',
    athenaeum: estates.length ? count(estates.length, 'estate') + ' · ' +
      estates.filter((e) => open.has(e.id)).length + ' with open work' : 'Start a personal study',
  }
}

export function destinations(previews, compact = false) {
  return `<div class="${compact ? 'seaRealms' : 'atlasRealms'}" data-key="destinations">${Object.entries(realmTitles)
    .map(([key, title]) => button(key, (compact ? icon(key === 'foreign' ? 'globe' : 'book', 18) : landscape(key)) +
      `<span>${title}${compact ? '' : `<small>${esc(previews[key])}</small>`}</span>`,
      compact ? 'frame' : 'secondary'))
    .join('')}</div>`
}

export function knowledgeMatch(query) {
  const term = query.trim().toLowerCase()
  return term.length >= 2 && ['notes', 'study', 'knowledge', 'athenaeum', 'the athenaeum', 'obsidian']
    .some((name) => name.startsWith(term))
    ? button('athenaeum', icon('book', 15) + 'Knowledge · The Athenaeum', 'small')
    : ''
}

export function studyDesk(standings, feed) {
  const warning = !feed || feed.errors?.length
    ? '<p role="status">Vault scan incomplete. Some notes may be missing or out of date. Rescan notes to try again.</p>'
    : ''
  if (!standings.length)
    return warning + '<p>Keep your writing, reading and research here. Start a personal study without a repository or Obsidian, or connect a vault to read tasks from your notes.</p>'
  const open = standings.flatMap((s) => s.openTasks)
  const next = open.find((t) => t.taskId || t.uri)
  return warning + (open.length
    ? '<div class="studyNext"><strong>' + count(open.length, 'open item') + '</strong>' +
      (next ? '<span>' + esc(next.title) + '</span>' + studyAction(next, 'Resume') : '') + '</div>'
    : warning ? '' : '<p>Your desk is clear. Add a task to a study or take a quiet moment.</p>')
}

export function studyAction(item, label) {
  if (item.uri) return `<a class="btn text" href="${esc(item.uri)}">${label || 'Open note'}</a>`
  return item.taskId ? button('task', label || 'Open', 'text', item.taskId) : ''
}
