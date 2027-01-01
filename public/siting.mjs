// Choosing where something stands. It happens on the map, with the thing already
// standing there, so the player sees it before paying. Wonders and follies share
// it, and only one of them can be choosing at a time.

import { glide, view } from './camera.mjs'
import { button, esc, morphChildren } from './dom.mjs'
import { reducedMotion } from './fx.mjs'
import { icon as i } from './icons.mjs'

const GAP = 26 // Between a low spot's foot and the plaque.

// `rejoin` gives the focus back to the map once the choosing is over.
export function createSiting({ stage, onMap, rejoin }) {
  const world = stage.parentElement
  let now = null

  const spot = () => now.places[now.at]
  const still = () => (reducedMotion() ? 0 : 650)

  // `plan` describes the choice:
  //   label     what the plaque is for
  //   region    the map it is on
  //   find      (region) => where the thing could stand there, best first
  //   ghost     (place) => how it looks standing there
  //   says      (place) => its title, why it suits, and anything else to know
  //   deed      (place) => the words on the button, and whether it is `off`
  //   settle    (place) => what the button does
  //   focus     (place, options) brings it to the middle of the map
  //   left      () runs once the choosing is over, however it ended
  //   roams     whether the player may look in another region too. Then `find`
  //             is asked again there, and a region can turn out to be full.
  function open(plan) {
    leave(false)
    now = { ...plan, at: 0, from: view() }
    world.classList.add('siting')
    world.classList.toggle('roaming', !!plan.roams)
    now.plaque = document.createElement('div')
    now.plaque.className = 'plaque frame'
    now.plaque.setAttribute('role', 'group')
    now.plaque.setAttribute('aria-label', plan.label)
    world.append(now.plaque)
    draw(plan.region)
    look()
    now.plaque.querySelector('.gold')?.focus({ preventScroll: true })
  }

  // Bring the map and the plaque up to date. Another region clears the stage.
  function draw(region) {
    if (!now) return
    if (!now.stakes?.isConnected) {
      now.stakes = document.createElement('div')
      now.stakes.className = 'stakes'
      stage.append(now.stakes)
    }
    const old = now.places?.[now.at]?.id
    const moved = region !== now.region
    now.places = now.find(region)
    now.at = moved ? 0 : Math.max(0, now.places.findIndex((p) => p.id === old))
    if (moved) Object.assign(now, { region, from: view() })
    show()
    if (moved) look()
  }
  function show() {
    const { places, at, stakes, plaque } = now
    const here = spot()
    stakes.innerHTML = places
      .map((p, k) =>
        k === at
          ? now.ghost(p)
          : button('ground', `${i('flag', 17)}<span>${esc(p.name)}</span>`, 'stake', k, p.name + ' · ' + p.why, `style="left:${p.at[0]}%;top:${p.at[1]}%"`),
      )
      .join('')
    const [title, why, more] = now.says(here)
    const { text, off } = now.deed(here)
    const arrow = (way, name, icon) => (places[1] ? button('ground', i(icon, 20), 'bare', way, name, `data-key="${way}"`) : '')
    morphChildren(
      plaque,
      `${arrow('back', 'Previous ground', 'left')}
        <div data-key="spot" class="spot" aria-live="polite"><strong>${esc(title)}</strong><span>${esc(why)}</span>${more ? `<span class="terms">${esc(more)}</span>` : ''}</div>
        ${arrow('on', 'Next ground', 'right')}
        ${button('found', text, 'gold', '', '', `data-key="found" ${off ? 'disabled' : ''}`)}
        ${button('unsite', i('cross', 19), 'bare', '', 'Not now', 'data-key="unsite"')}`,
    )
  }
  // The ghost alone, for when the rest of its picture has arrived.
  function redraw() {
    const ghost = now?.stakes.querySelector('.ghost')
    if (ghost) ghost.outerHTML = now.ghost(spot())
  }
  // A wide window already shows every ground, so it moves only to bring the lowest
  // out from under the plaque. A narrow one follows along, and keeps the place in
  // the middle of what the plaque leaves free.
  function look() {
    const high = world.clientHeight
    const free = now.plaque.offsetTop
    if (spot() && stage.offsetWidth > world.clientWidth * 1.15)
      return now.focus(spot(), { ms: still(), lift: (free - high) / 2 / high })
    const lowest = Math.max(0, ...now.places.map((p) => p.at[1]))
    const foot = high / 2 + (lowest / 100 - 0.5) * stage.offsetHeight + GAP
    glide([50, 50], { ms: still(), lift: Math.min(0, free - foot) / high })
  }
  function choose(n) {
    const { length } = now.places
    if (!length) return
    now.at = (n + length) % length
    show()
    look()
  }
  const settle = () => spot() && !now.deed(spot()).off && now.settle(spot())

  // Stop choosing. Returns where the map was before.
  function leave(back = true) {
    if (!now) return
    const { stakes, plaque, from, left } = now
    now = null
    stakes.remove()
    plaque.remove()
    world.classList.remove('siting', 'roaming')
    // Choosing may have taken the map past where it usually ends.
    glide(back ? from : view(), { ms: reducedMotion() ? 0 : 500 })
    left?.()
    rejoin()
    return from
  }

  // The map is about to be drawn for this region.
  function follow(region) {
    if (now && (!onMap() || (region !== now.region && !now.roams))) leave(false)
  }

  document.addEventListener(
    'keydown',
    (e) => {
      if (!now || !onMap()) return
      const does = {
        Escape: leave,
        ArrowLeft: () => choose(now.at - 1),
        ArrowRight: () => choose(now.at + 1),
        ...(e.target === document.body && { Enter: settle }),
      }
      if (!does[e.key]) return
      e.preventDefault()
      e.stopPropagation()
      does[e.key]()
    },
    true,
  )

  function act(name, id) {
    if (name === 'ground' && now) choose(id === 'on' ? now.at + 1 : id === 'back' ? now.at - 1 : +id)
    else if (name === 'found' && now) settle()
    else if (name === 'unsite') leave()
    else return false
    return true
  }
  return { open, leave, follow, draw, redraw, act, on: () => !!now }
}
