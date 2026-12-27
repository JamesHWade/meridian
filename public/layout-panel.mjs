import { maps } from './world.mjs'
import { thumbnail } from './cities.mjs'
import { snapshot } from './visits.mjs'
import { button, esc } from './dom.mjs'
import { icon } from './icons.mjs'

export function layoutPanel({ game, projectName }, draft) {
  const { before, after, locks, reasons, overflow, departures } = draft
  const name = (id) => id ? esc(projectName(id)) : 'Open site'
  const counts = new Map(snapshot(game).projects.map((p) => [p.project, p.completions.length]))
  const proposed = { pins: maps.map((_, i) => after.slice(6 * i, 6 * i + 6)) }
  const regions = maps.map((map, r) => {
    const sites = proposed.pins[r]
    const marker = ([x, y], i) => `<b style="left:${x}%;top:${y}%">${i + 1}</b>`
    const placements = sites.map((id, i) => {
      const slot = r * 6 + i
      const was = before[slot]
      const change = id === was ? '' : !id ? 'Vacated' : !before.includes(id) ? 'Arrival'
        : was && after[before.indexOf(id)] === was ? 'Swap' : 'Move'
      const lock = was ? button('layout-lock', icon(locks.includes(was) ? 'lock' : 'pin', 14),
        'bare', slot, 'Keep ' + projectName(was) + ' here', `aria-pressed="${locks.includes(was)}"`) : ''
      return `<div class="plot"><b>${i + 1}</b><span>${name(was)}</span>${lock}
        <span>${name(id)}${change ? `<small>${change}</small>` : ''}</span></div>`
    }).join('')
    const paths = reasons.filter(({ a }) => sites.includes(a))
    return `<article><h3>${esc(map.name)}</h3>
      <div class="futureMap" aria-hidden="true">${thumbnail(proposed, r, counts)}${map.sites.map(marker).join('')}</div>
      <div class="plot"><span>Current</span><span>Proposed</span></div>${placements}
      ${paths.length ? '<ul>' + paths.map(({ a, b, why }) =>
        `<li>${name(a)} ↔ ${name(b)} · ${esc(why)}</li>`).join('') + '</ul>' : ''}
    </article>`
  }).join('')
  const changes = after.filter((id, i) => id && id !== before[i]).length
  const summary = changes ? `${changes} ${changes === 1 ? 'town changes' : 'towns change'} sites`
    : draft.changed ? 'Only locks change' : 'No closer layout found with the current links and locks.'
  return ['Suggest layout', `<p>Each map shows the proposal. Pin a current town to keep it in place while Meridian groups neighbors. Changes wait for Apply.</p>
    <div class="row"><strong role="status">${summary}</strong>
    ${overflow.length ? button('layout-replace', 'Consider off-map projects', 'secondary', '', '', `aria-pressed="${draft.replacements}"`) : ''}</div>
    <div class="layoutMaps">${regions}</div>
    ${overflow.length ? `<details><summary>Off the map in Projects (${overflow.length})</summary><p>${overflow.map(name).join(' · ')}</p></details>` : ''}
    ${departures.length ? `<label class="layoutConsent"><input type="checkbox" required> Move ${departures.map(name).join(', ')} off the map. Their work stays in Projects.</label>` : ''}
    <div class="row">${button('layout-apply', 'Apply layout', 'gold', '', '', draft.changed && !departures.length ? '' : 'disabled')}
    ${button('back', 'Cancel', 'text')}</div>`, 'wide', 'World atlas']
}
