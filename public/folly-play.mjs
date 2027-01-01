// Raising, moving and putting away a folly, and saving for one, on the map.
// follies.mjs has the rules, folly-view.mjs the pictures and siting.mjs the way
// a spot is chosen.

import { glide } from './camera.mjs'
import { button } from './dom.mjs'
import {
  folly, footingOf, giveUp, layFooting, markTold, moveFolly, news, openSpots, prospect, putAway, raiseFolly,
} from './follies.mjs'
import { WHEEL, described, ghost, middle, titleOf, togo } from './folly-view.mjs'
import { reducedMotion, theatre } from './fx.mjs'
import { inWaterZone, waterRipple } from './world-toys.mjs'
import { coin } from './icons.mjs'
import { num } from './say.mjs'
import { maps } from './world.mjs'

const the = (id) => 'the ' + folly(id).name
const undo = () => button('undo', 'Undo', 'text')

// `reach(region)` brings the map of a region to the front. `refresh` saves and
// draws whatever is showing, and `draw` only the map's follies and their lights.
export function createFollies({ stage, sound, fx, siting, game: state, refresh, draw, notify, remark = () => null, reach }) {
  let lifted = ''
  let rising = ''
  let risen = 0
  // The wheel stands still until the parts it turns with are here.
  let parts = null
  function turning(wanted) {
    if (reducedMotion()) return false
    if (wanted && !parts) {
      const img = new Image()
      parts = { ready: false }
      img.src = WHEEL
      img.decode().then(() => {
        parts.ready = true
        draw()
        siting.redraw()
      }, () => (parts = null))
    }
    return !!parts?.ready
  }

  const marker = (id) => stage.querySelector(`[data-key="folly-${id}"]`)
  const focus = (id, spot, options) => glide(middle(id, spot), options)

  // What choosing a spot for this folly would do, and what it costs.
  function plan(id, moving) {
    const view = prospect(state(), id)
    const { state: stands, price, left, short, foot, footShort } = view
    const other = state().footing?.folly
    if (stands === 'standing') return { does: move, text: 'Move it here', more: 'Moving is free.' }
    if (stands === 'away') return { does: move, text: 'Place it here', more: 'It’s already yours.' }
    if (stands === 'laid' && (moving || short)) return { does: move, text: 'Move the footing here', more: `Moving is free. ${togo(view)}.`, art: 'footing' }
    if (stands === 'laid' || stands === 'ready') return { does: raise, text: `Raise it · ${num(left)} ${coin}` }
    if (stands === 'waiting')
      return { text: `Raise it · ${num(price)} ${coin}`, off: true, more: `${num(short)} more gold raises it.${folly(other) ? ` Your footing is for ${the(other)}.` : ''}` }
    return {
      does: lay,
      text: `Lay the footing · ${num(foot)} ${coin}`,
      off: !!footShort,
      more: footShort ? `${num(footShort)} more gold lays its footing.` : `Counts toward ${num(price)} gold. ${num(price - foot)} to go.`,
      dream: true,
    }
  }

  // Look for a spot, here first. Another region may be the only one with room.
  function survey(id, moving = false) {
    if (!folly(id)) return
    const { spot, state: stands } = prospect(state(), id)
    // Moving something means going somewhere else. Paying for the rest of a
    // folly starts from its footing.
    const stays = stands === 'laid' && plan(id, moving).does === raise
    const find = (region) => {
      const free = openSpots(state(), id, region).filter((s) => stays || s.id !== spot?.id)
      return free.sort((a, b) => Number(b.id === spot?.id) - Number(a.id === spot?.id))
    }
    const from = stays && spot ? spot.region : state().region
    const region = [from, ...maps.keys()].find((r) => find(r).length)
    reach(region)
    const name = titleOf(id)
    siting.open({
      label: 'Choose a spot for ' + the(id),
      region,
      roams: true,
      find,
      ghost: (s) => {
        const { art = id, dream } = plan(id, moving)
        return ghost(art, s, { dream, turning: turning(id === 'wheel') })
      },
      says: (s) => {
        const { more } = plan(id, moving)
        return s ? [`${name} at ${s.name}`, s.why, more] : [name, `Every other spot in ${maps[state().region].name} is taken.`, 'Try another region.']
      },
      deed: (s) => {
        const { text, off } = plan(id, moving)
        return { text, off: off || !s }
      },
      settle: (s) => plan(id, moving).does(id, s),
      focus: (s, options) => focus(id, s, options),
      left: () => {
        lifted = ''
        draw()
      },
    })
    // It leaves its old spot, or its footing, until the player decides.
    lifted = spot ? id : ''
    draw()
  }

  // Change the game, with one Undo for all of it, and show the map as it is now.
  function commit(change, text, { id, who = null, burst = false } = {}) {
    const prior = structuredClone(state())
    const result = change(state())
    if (result === null || result === false) return
    siting.leave(false)
    clearTimeout(risen)
    rising = burst && !reducedMotion() ? id : ''
    refresh()
    marker(id)?.focus({ preventScroll: true })
    notify(typeof text === 'function' ? text(result) : text, undo(), prior, who)
    return true
  }
  function raise(id, spot) {
    const done = commit((game) => raiseFolly(game, id, spot.id), (paid) => `${titleOf(id)} stands at ${spot.name} · −${num(paid)} gold`, { id, who: remark('landmark'), burst: true })
    if (!done) return
    const pan = spot.at[0] / 50 - 1
    sound.play('stone', { last: true })
    if (reducedMotion()) return sound.play('milestone')
    focus(id, spot, { zoom: 1.55, ms: 850 })
    if (inWaterZone(spot.region, spot.at[0] / 100, spot.at[1] / 100)) {
      waterRipple(stage, spot.at[0], spot.at[1], { grand: true })
      setTimeout(() => waterRipple(stage, spot.at[0], spot.at[1], { grand: true }), 420)
    } else {
      const layer = stage.querySelector('#fx')
      if (layer) {
        const show = theatre(layer, spot.at, Math.max(54, stage.offsetWidth * 0.068))
        for (const px of [-0.34, 0, 0.34]) show.dust(px, 0.02, 5, 0.14)
        setTimeout(() => show.close(), 2400)
      }
    }
    setTimeout(() => sound.play('milestone', { pan }), 900)
    risen = setTimeout(() => {
      rising = ''
      // It may have been undone while it rose.
      if (prospect(state(), id).state === 'standing' && marker(id)) fx.cityBurst(stage, middle(id, spot), { label: titleOf(id), grand: true })
      draw()
    }, 1500)
  }
  function lay(id, spot) {
    if (commit((game) => layFooting(game, id, spot.id), (paid) => `Footing laid for ${the(id)} · −${num(paid)} gold`, { id, who: remark('ground') }))
      sound.play('stone', { last: true })
  }
  function move(id, spot) {
    const text = footingOf(state())?.id === id ? `The footing for ${the(id)} is now at ${spot.name}` : `${titleOf(id)} now stands at ${spot.name}`
    if (commit((game) => moveFolly(game, id, spot.id), text, { id })) sound.play('stone', { last: true })
  }

  // Pressing one on the map says what it is, and what can be done with it.
  function describe(id) {
    const view = prospect(state(), id)
    const actions = button('folly-move', 'Move', 'small', id)
    if (view.state === 'standing') return notify(described(view), actions + button('folly-away', 'Put away', 'small', id))
    if (view.state === 'laid') notify(`The footing for ${the(id)} · ${togo(view)}`, actions + button('folly-drop', 'Give it up', 'small', id))
  }

  // One piece of news at a time. app.mjs says when nothing else is being said.
  function tell() {
    const word = news(state())
    if (!word) return false
    markTold(state(), word)
    if (word.kind === 'open') notify('Your realm can raise follies now. They’re just for show.', button('build', 'See them', 'small', 'follies'))
    else notify(`There’s enough gold for ${the(word.id)}`, button('folly-site', 'Raise it', 'small', word.id))
    return true
  }

  const shown = () => ({ lifted, rising, turning: turning(prospect(state(), 'wheel').state === 'standing') })

  function act(name, id) {
    if (name === 'folly') describe(id)
    else if (name === 'folly-site') survey(id)
    else if (name === 'folly-move') survey(id, true)
    else if (name === 'folly-away') commit((game) => putAway(game, id), `${titleOf(id)} is put away. It waits under Build wonders.`, { id })
    else if (name === 'folly-drop') commit(giveUp, (paid) => `Footing given up · +${num(paid)} gold back`, { id })
    else return false
    return true
  }
  return { act, tell, hasNews: () => !!news(state()), shown }
}
