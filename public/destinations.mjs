import { button, esc } from './dom.mjs'
import { count } from './errands.mjs'
import { icon } from './icons.mjs'

export const realmTitles = { foreign: 'Foreign Shores', athenaeum: 'The Athenaeum' }

export function linkedRealm(hash) {
  const key = hash.slice(1)
  return hash.startsWith('#') && Object.hasOwn(realmTitles, key) ? key : null
}

// A child panel such as Settings keeps its parent realm's URL. Returning
// from the second realm must reveal that panel, even across two different maps.
export function returningFromRealm(state, hash) {
  if (!Object.hasOwn(realmTitles, state.page)) return false
  const parent = state.stack.findLast((s) => Object.hasOwn(realmTitles, s.page))
  return hash === (parent ? '#' + parent.page : state.sea ? '#explore' : '')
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
    .map(([key, title]) => button(key, icon(key === 'foreign' ? 'globe' : 'book', 18) +
      `<span>${title}${compact ? '' : `<small>${esc(previews[key])}</small>`}</span>`,
      compact ? 'frame' : 'secondary'))
    .join('')}</div>`
}
