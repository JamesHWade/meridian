import { earned } from './game.mjs'
import { marketTown } from './cities.mjs'
import { ESTATE_STAGES, estatesOf } from './athenaeum.mjs'
import { islands, realms } from './world.mjs'
import { esc, button, ib } from './dom.mjs'
import { reducedMotion } from './fx.mjs'

// Only examine fresh receipts supplied by the action that produced them.
// Repainting, reading an old save and visiting the chart cannot fire a cue.
export function milestones(game, feed, projectName, { wins = [], studies = [], seals = [], landed = [] }) {
  const events = []
  if (wins.length || studies.length) {
    const estates = new Map(estatesOf(game, feed).map((e) => [e.id, e]))
    const changes = new Map()
    for (const e of [...wins, ...studies])
      changes.set(e.project, (changes.get(e.project) || 0) + (e.count || 1))
    const totals = new Map()
    const nonNoteTotals = new Map()
    for (const e of earned(game)) {
      if (!changes.has(e.project)) continue
      totals.set(e.project, (totals.get(e.project) || 0) + 1)
      if (e.origin !== 'notes') nonNoteTotals.set(e.project, (nonNoteTotals.get(e.project) || 0) + 1)
    }
    for (const [id, delta] of changes) {
      const total = totals.get(id) || 0
      if (estates.has(id)) {
        const n = (nonNoteTotals.get(id) || 0) + (game.study?.[id]?.total || 0)
        const stage = ESTATE_STAGES.findLast((s) => n >= s.min)
        if (stage.min > n - delta)
          events.push({ kind: 'study', id, name: estates.get(id).name, title: 'Estate grew · ' + stage.name, tier: stage.tier })
      }
      if (game.pins.some((row) => row.includes(id)) && total >= marketTown[0] && total - delta < marketTown[0])
        events.push({ kind: 'market', id, name: projectName(id), title: marketTown[1] })
    }
  }
  for (const seal of seals)
    events.push({ kind: 'seal', id: seal.id, name: seal.name, title: 'Treaty ratified · Port Seal earned' })
  for (const id of landed)
    events.push({ kind: 'landfall', id, name: islands[id].name, title: 'Landfall' })
  return events
}

// Light the matching site as well as the miniature when it is in view.
function highlight(event, dialog) {
  const scope = dialog.open ? dialog : document
  const key = CSS.escape(String(event.id))
  const target = {
    market: `.site .city[data-id="${key}"] .plate`,
    study: `[data-estate="${key}"] .estateBuilding, [data-estate="${key}"] .realmBadge`,
    seal: `[data-seal="${key}"] img`,
    landfall: `.isle[data-id="${key}"] .harbour`,
  }[event.kind]
  scope.querySelector(target)?.animate?.(
    [{ filter: 'none' }, { filter: 'brightness(1.4) drop-shadow(0 0 9px #ffcc63)' }, { filter: 'none' }],
    { duration: 1600, easing: 'ease-out' },
  )
}

function scene(event) {
  const flag = '<i class="pennant"></i>'
  const image = (path, cls = '') => `<img${cls ? ` class="${cls}"` : ''} alt="" src="art/${path}.webp">`
  switch (event.kind) {
    case 'market':
      return image('town') + flag + '<i class="awning"></i><i class="awning second"></i>'
    case 'study': {
      const stage = realms.athenaeum.stages[event.tier]
      return image('realms/' + stage) + image('realms/' + stage + '-lights', 'windowLights') + '<i class="folio"></i>'
    }
    case 'seal':
      return image('realms/seal')
    case 'landfall':
      return image('isle-' + event.id) + '<i class="spindrift"></i>' + image('caravel') + flag
  }
}

export function momentSummary(events) {
  const lead = events[0]
  const link = (e, index) => button('visit-moment', `<small>${esc(e.title)}</small><strong>${esc(e.name)} ›</strong>`, '', index)
  const more = events.length - 1
  return `<div class="vignette ${lead.kind}" aria-hidden="true">${scene(lead)}</div>
    <div class="momentLinks">${link(lead, 0)}${more ?
      `<details><summary>${more} more ${more === 1 ? 'milestone' : 'milestones'}</summary>${events.slice(1).map((e, i) => link(e, i + 1)).join('')}</details>` : ''}</div>
    ${ib('dismiss-moments', 'cross', 'Dismiss milestones')}`
}

// One brief scene per burst. Keep its results separate from the ordinary
// notice, which can own an undo snapshot or a review action.
export function createMoments(sound, dialog) {
  const card = document.createElement('aside')
  card.className = 'moments'
  card.setAttribute('role', 'status')
  let batch = [], timer, expiry, hidden = false, audible = false, began = 0
  function clear() {
    clearTimeout(timer)
    clearTimeout(expiry)
    card.classList.remove('leaving')
    card.remove()
    batch = []
    hidden = false
  }
  function mount() {
    if (!batch.length || !card.childElementCount) return
    card.classList.remove('leaving')
    const content = dialog.open && dialog.querySelector('.inner > .content')
    if (content) content.before(card)
    else (dialog.open ? dialog : document.body).append(card)
  }
  function expire() {
    if (card.matches(':focus-within, :hover') || card.querySelector('details[open]'))
      expiry = setTimeout(expire, 2000)
    else if (reducedMotion() || !card.isConnected) clear()
    else {
      card.classList.add('leaving')
      expiry = setTimeout(clear, 260)
    }
  }
  function present() {
    timer = null
    if (document.hidden) {
      hidden = true
      return
    }
    card.innerHTML = momentSummary(batch)
    card.classList.toggle('still', hidden || reducedMotion())
    mount()
    if (!hidden && !reducedMotion()) highlight(batch[0], dialog)
    if (!hidden && audible) sound.moment(batch[0].kind)
    expiry = setTimeout(expire, 8500)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && batch.length) hidden = true
    if (!document.hidden && hidden && !timer && !card.isConnected && batch.length) present()
  })
  return {
    pending: () => !!timer,
    add(events) {
      if (!events.length) return false
      if (card.isConnected && (Date.now() - began < 1400 || card.matches(':focus-within'))) {
        batch.push(...events)
        const patch = document.createElement('div')
        patch.innerHTML = momentSummary(batch)
        const details = card.querySelector('details')
        if (details) {
          details.querySelector('summary').textContent = patch.querySelector('summary').textContent
          details.append(...[...patch.querySelectorAll('details button')].slice(-events.length))
        } else card.querySelector('.momentLinks').append(patch.querySelector('details'))
        return true
      }
      if (card.isConnected) clear()
      if (!batch.length) {
        card.replaceChildren()
        began = Date.now()
        hidden = document.hidden
        audible = sound.state().enabled
        timer = setTimeout(present, 180)
      }
      batch.push(...events)
      return true
    },
    restore() {
      if (!batch.length || !card.childElementCount) return
      if (card.isConnected && dialog.contains(card) === dialog.open) return
      card.classList.add('still')
      mount()
    },
    take(index) {
      const event = batch[index]
      clear()
      return event
    },
    clear,
  }
}
