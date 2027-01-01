// Compare the marginal effect of finishing one more task. Nothing here
// simulates a turn or spends anything. Only planThird changes the game.
import * as G from './game.mjs'
import { site, thumbnail } from './cities.mjs'
import { button, esc, option } from './dom.mjs'
import { icon } from './icons.mjs'
import { count } from './errands.mjs'
import { snapshot } from './visits.mjs'
import { failedRead as stale } from './backlog.mjs'

export function choices({ game, tasks, inventory }) {
  if (game.plan.length !== 2) return []
  // Suggest needs the existing plan to count errands already in this turn.
  const fresh = new Map([...tasks].filter(([, t]) => !stale(inventory, t)))
  const first = G.suggest(game, fresh, 2)
  const pool = [...fresh.values()].filter((t) => G.candidate(game, t))
  return [...first, ...pool.filter((t) => !first.includes(t)).sort((a, b) => a.title.localeCompare(b.title))]
}

export function planThird({ game, tasks, inventory }, id) {
  const t = tasks.get(id)
  return game.plan.length === 2 && G.candidate(game, t) && !stale(inventory, t) && G.plan(game, t)
}

function lantern({ game, light, survey }, t) {
  const stage = light.get(t.project)?.stage
  if (stage === 'resting') return 'Stays at rest'
  const city = survey?.cities?.[t.project]
  if (!stage || !city || city.error) return 'Lantern unknown'
  // A repeat earns no visit. Pulling someone else's commits doesn't count either.
  if (!G.payout(game, t).length || (t.source === 'errand' && t.kind === 'behind'))
    return 'No new visit'
  return { lit: 'Stays lit', fading: 'Fading → lit', misted: 'Mist clears → lit' }[stage]
}

export function forecast(world, t) {
  const { game, tasks, inventory } = world
  const opened = new Map()
  // The catalog already checks manual blocks, access and the last outstanding
  // prerequisite. Exclude work that still wouldn't be available to the player.
  for (const id of t.unlocks) {
    const next = tasks.get(id)
    if (!next || stale(inventory, next)) continue
    if (next.waiting.some((dep) => dep !== t.id)) continue
    if (!G.candidate(game, { ...next, status: 'todo', waiting: [] })) continue
    if (!opened.has(next.project)) opened.set(next.project, [])
    opened.get(next.project).push(next)
  }
  return { opened, lamp: lantern(world, t) }
}

function illustration(game, project, destinations) {
  const { region, slot, pinned } = site(game, project)
  if (!pinned) return `<div class="futureMap unplaced">${icon('map', 30)} Off the map</div>`
  const counts = new Map(snapshot(game).projects.map((p) => [p.project, p.completions.length]))
  const { sites } = G.maps[region]
  const [x, y] = sites[slot]
  const marker = (a, b, label) => `<b style="left:${a}%;top:${b}%">${label}</b>`
  const lines = [], pins = []
  destinations.forEach((id, n) => {
    const target = game.pins[region].indexOf(id)
    if (target < 0 || target === slot) return
    const [a, b] = sites[target]
    lines.push(`<line class="casing" x1="${x}%" y1="${y}%" x2="${a}%" y2="${b}%"/>`)
    lines.push(`<line x1="${x}%" y1="${y}%" x2="${a}%" y2="${b}%"/>`)
    pins.push(marker(a, b, n + 1))
  })
  return `<div class="futureMap" aria-hidden="true">${thumbnail(game, region, counts)}
    <svg width="100%" height="100%">${lines.join('')}</svg>
    ${pins.join('')}${marker(x, y, icon('flag', 16))}
  </div>`
}

function outcome(world, task, letter) {
  const { game, projectName } = world
  const { opened, lamp } = forecast(world, task)
  const destinations = [...opened.keys()]
  const home = site(game, task.project)
  const region = home.pinned ? G.maps[home.region].name : ''
  const total = [...opened.values()].reduce((n, group) => n + group.length, 0)
  const groups = destinations.map((id, n) => {
    const place = site(game, id)
    const where = !place.pinned ? 'Off the map' : place.region !== home.region || !home.pinned ? G.maps[place.region].name : ''
    return `<li><strong>${esc(projectName(id))}</strong>${where ? ' · ' + esc(where) : ''}
      ${opened.get(id).map((t) => `<span>${esc(t.title)}</span>`).join('')}</li>`
  })
  return `${illustration(game, task.project, destinations)}
    <div class="futureBody">
      <div class="futureCity">${icon('flag', 15)} ${esc(projectName(task.project))}${region ? ' · ' + esc(region) : ''}</div>
      <h3>${esc(task.title)}</h3>
      <p>${icon('lantern', 17)} ${lamp}${task.source === 'errand' ? ' · After verification' : ''}</p>
      <p>${icon('branch', 17)} ${total ? 'Opens ' + count(total, 'task') : 'No tasks unlocked'}</p>
      ${total ? `<ol>${groups.join('')}</ol>` : ''}
    </div>
    ${button('choose-third', icon('plus', 16) + 'Add ' + letter, 'gold', task.id, 'Add ' + letter + ' to turn · ' + task.title)}`
}

export function comparison(world) {
  const pool = choices(world)
  const cards = pool.slice(0, 2).map((task, n) => {
    const letter = n ? 'B' : 'A'
    const options = pool.map((t) => option(t.id, world.projectName(t.project) + ' · ' + t.title, task.id)).join('')
    return `<article>
      <label><b>${letter}</b><select aria-label="Task ${letter}" data-choice="${letter}" data-current="${esc(task.id)}" ${n ? '' : 'autofocus'}>${options}</select></label>
      <div class="outcome" aria-live="polite">${outcome(world, task, letter)}</div>
    </article>`
  })
  const intro = cards.length === 2 ? 'See what finishing each task now would change.' :
    cards.length ? 'Only one task is ready for this slot.' : 'No eligible tasks for the last slot. Check the backlog or refresh issues.'
  return [
    'Choose your third task',
    `<p>${intro}</p>${cards.length ? `<div class="futures">${cards.join('')}</div>` : ''}
     ${button('back', 'Cancel', 'text')}`,
    cards.length === 2 ? 'wide comparison' : 'comparison',
    'Turn ' + world.game.turn + ' · Last slot',
  ]
}

// Keep the controls mounted so keyboard focus and scroll position survive.
// Picking the other side's task swaps the two choices.
export function switchChoice(dialog, select, world) {
  const other = [...dialog.querySelectorAll('[data-choice]')].find((el) => el !== select)
  const panel = (el) => el.closest('article').querySelector('.outcome')
  const paint = (el) => {
    const t = world.tasks.get(el.value)
    el.dataset.current = el.value
    panel(el).innerHTML = t ? outcome(world, t, el.dataset.choice) : 'Task no longer available.'
  }
  if (other?.value === select.value) {
    other.value = select.dataset.current
    paint(other)
  }
  paint(select)
}
