// The name on a city's or an Estate's plate on the map. The player can give a long
// one a shorter name there. Everywhere else keeps the project's own name.
//
// The save keeps it in `game.cities[id].mapName`. It is only something to read,
// so nothing looks a project up by it.
import { MAP_NAME_LIMIT, cityProfile } from './delight.mjs'
import { esc } from './dom.mjs'

export const mapName = (game, id) => cityProfile(game, id).mapName

// How wide a name is, in ems of the plate's own type. The style sheet divides the
// room on a plate by this, so a short name is never cut off.
let pen
function ems(name) {
  pen ||= globalThis.document?.createElement('canvas').getContext('2d')
  if (!pen) return name.length * 0.65
  pen.font = '700 100px Georgia, serif'
  return pen.measureText(name).width / 100 + name.length * 0.015
}

// Hovering still shows the project's own name.
export function plateName(game, id, name) {
  const short = mapName(game, id)
  return short
    ? `<strong class="mapName" style="--ems:${(ems(short) + 0.1).toFixed(2)}" title="${esc(name)}">${esc(short)}</strong>`
    : `<strong title="${esc(name)}">${esc(name)}</strong>`
}

// What a screen reader says: the full name, then what the plate shows. Someone
// who speaks to their computer can use either.
export function plateLabel(game, id, name) {
  const short = mapName(game, id)
  return short && short !== name ? `${name} · ${short} on the map` : name
}

export const mapNameField = (game, id) =>
  `<div class="mapNameField">
    <label>Name on the map <input type="text" data-map-name="${esc(id)}" value="${esc(mapName(game, id))}" maxlength="${MAP_NAME_LIMIT}" placeholder="Full name" autocomplete="off" spellcheck="false" enterkeyhint="done" aria-describedby="mapNameHint"></label>
    <small id="mapNameHint">Up to ${MAP_NAME_LIMIT} characters. Leave it empty to use the full name.</small>
  </div>`

// Pressing Enter or leaving the field saves the name. Browsers report no change
// for a field that was redrawn while in use, so this doesn't wait for one.
export function whenNamed(panel, save) {
  const named = (e) => e.target.matches('[data-map-name]') && save(e.target)
  panel.addEventListener('focusout', named)
  panel.addEventListener('keydown', (e) => e.key === 'Enter' && !e.isComposing && named(e))
}
