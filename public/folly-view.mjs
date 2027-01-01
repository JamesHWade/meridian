// How a folly looks: on the map, in the top bar and on the Build wonders page.
// What it costs and where it may stand is in follies.mjs.

import { button, esc } from './dom.mjs'
import { FOLLIES, folly, footingOf, isOpen, prospect, standingIn } from './follies.mjs'
import { coin, icon } from './icons.mjs'
import { count, dateOf, num } from './say.mjs'
import { maps } from './world.mjs'

const WIDE = 1619
const HIGH = 971
// Each region has one painting of all five and a bare footing, three to a row.
// The lowest stone of each lies this far down its cell.
const COLS = 3
const ROWS = 2
const FOOT = 486 / 512
const BARE = FOLLIES.length
// How far down its cell the tallest footing's flagpole starts. The label stands
// on top of it.
const FLAG = 0.13
// How wide each cell is drawn, in percent of the map.
const widths = { sundial: 7.8, fountain: 7.8, tree: 8.4, gate: 8.8, wheel: 8.8 }
const lines = {
  sundial: 'Right to the minute, whenever the sun agrees to help.',
  fountain: 'Three marble sea-horses throw the bay back at itself.',
  tree: 'Old blossom, fifteen lanterns and a wall to sit on.',
  gate: 'A ring of stone that frames whatever is behind it.',
  wheel: 'It goes around. Everyone agrees that is enough.',
}

const round = (v) => +v.toFixed(2)
const cellOf = (id) => (id === 'footing' ? BARE : FOLLIES.findIndex((f) => f.id === id))
const wideOf = (id) => widths[id] || widths.sundial
export const titleOf = (id) => `The ${folly(id).name}`

// A folly, or a bare footing, in the style of one region.
export function picture(id, region, cls = '') {
  const cell = cellOf(id)
  const [col, row] = [cell % COLS, Math.floor(cell / COLS)]
  return `<i class="face ${cls}" style="background:url(art/${maps[region].follySheet}.webp) ${col * 50}% ${row * 100}% / ${COLS * 100}% ${ROWS * 100}% no-repeat"></i>`
}

// ----------------------------------------------------------------- on the map

// Each one moves a little. Only its place and how clear it is ever change, and
// there are few pieces, so moving the map stays quick. Places are in percent of
// the cell, and the same in every region.
const glint = (x, y, wait) => `<i class="glint" style="left:${x}%;top:${y}%;--wait:${wait}s"></i>`
const petal = (x, y, wait) => `<i class="petal" style="left:${x}%;top:${y}%;--wait:${wait}s"></i>`
const stir = {
  sundial: () => glint(56.6, 38.5, 0),
  fountain: () => glint(28.9, 58, 0) + glint(71.2, 58, -2.6) + glint(50, 9, -4.9),
  tree: () => petal(24, 47, 0) + petal(63, 50, -4.2) + petal(86, 44, -8.1),
  // The lantern hangs in the open ring. It's drawn on its own and swings.
  gate: (region) => picture('gate', region, 'lantern'),
}
const lively = (id, region) => picture(id, region) + (stir[id]?.(region) ?? '')

const place = ([x, y], wide) => `left:${x}%;top:${y}%;width:${wide}%;--foot:${round(FOOT * 100)}%;z-index:${Math.round(y * 10)}`
const raisedOn = (day) => (day ? 'Raised ' + dateOf(day) : 'Raised some time ago')
export const described = ({ id, spot, day }) => `${titleOf(id)}${spot ? ' at ' + spot.name : ''} · ${raisedOn(day)}`
export const togo = ({ short, left }) => (short ? `${num(short)} gold to go` : `Ready for ${num(left)} gold`)

// Every folly in a region, and the footing. `lifted` is the one the player is
// moving, which stands only where it might go, and `rising` the newest.
export function mapFollies(game, region, { lifted = '', rising = '' } = {}) {
  return standingIn(game, region)
    .filter(({ id }) => id !== lifted)
    .map((view) => {
      const { id, state, spot } = view
      const laid = state === 'laid'
      const art = laid ? 'footing' : id
      return button(
        laid && !view.short ? 'folly-site' : 'folly',
        `${laid ? picture(art, region) : lively(id, region)}${laid ? `<span class="togo" style="bottom:${round((1 - FLAG) * 100)}%">${togo(view)}</span>` : ''}`,
        `folly ${laid ? 'laid' : id}${laid && !view.short ? ' enough' : ''}${id === rising ? ' rising' : ''}`,
        id,
        laid ? `Footing for ${titleOf(id).replace('The', 'the')} at ${spot.name} · ${togo(view)}` : described(view),
        `data-key="folly-${id}" style="${place(spot.at, wideOf(art))}"`,
      )
    })
    .join('')
}

// How one would look at a spot the player is trying. `dream` shows a folly that
// this payment alone won't raise.
export const ghost = (id, spot, { dream = false } = {}) =>
  `<div class="folly ghost ${dream ? 'dream' : ''}" style="${place(spot.at, wideOf(id))}">${dream ? picture(id, spot.region) : lively(id, spot.region)}</div>`

// The middle of a folly, rather than its foot, and the burst when it rises.
export const middle = (id, { at: [x, y] }) => [x, y - ((wideOf(id) * WIDE) / HIGH) * 0.45]

const boxOf = (id, { at: [x, y] }) => {
  const wide = (wideOf(id) / 100) * WIDE
  return [(x / 100) * WIDE - wide / 2, (y / 100) * HIGH - wide * FOOT, wide, wide].map(Math.round)
}
// What the evening lights need: each folly's picture, its lights, and its box on
// the map in the units of the painting. A footing has no lamps.
export const litFollies = (game, region, hidden = []) =>
  standingIn(game, region)
    .filter(({ id, state }) => state === 'standing' && !hidden.includes(id))
    .map(({ id, spot }) => {
      const cell = cellOf(id)
      const { follySheet } = maps[region]
      return {
        id,
        sheet: `art/${follySheet}.webp`,
        lights: `art/${follySheet}-lights.webp`,
        cell: [(cell % COLS) / COLS, Math.floor(cell / COLS) / ROWS, 1 / COLS, 1 / ROWS],
        box: boxOf(id, spot),
      }
    })
// The room each folly takes, as the middle, width and height. A city's lights
// stay off it.
export const footprints = (game, region) =>
  standingIn(game, region).map(({ id, state, spot }) => {
    const wide = wideOf(state === 'laid' ? 'footing' : id)
    return [...middle(id, spot), wide * 1.2, ((wide * WIDE) / HIGH) * 1.2]
  })

// The top bar follows the footing while nothing else there is being built.
export function craft(game) {
  const view = footingOf(game)
  if (!view) return ''
  const { id, short, left, spot } = view
  const hint = short ? `${num(short)} gold to go` : `Raise it · ${num(left)} gold`
  return button(
    short ? 'build' : 'folly-site',
    `<span class="face">${picture(id, spot?.region ?? game.region)}</span> <span class="milestone">${folly(id).name}<small>${hint}</small></span>${icon('flag', 18)}`,
    'resource craft saving' + (short ? '' : ' affordable'),
    short ? 'follies' : id,
    `${titleOf(id)} · ${hint}`,
  )
}

// ------------------------------------------------------ the Build wonders page

const price = (n) => `${num(n)} ${coin}`
const usual = (days) => count(days, 'usual day')

function card(game, { id, days }) {
  const view = prospect(game, id)
  const { state, spot, day, left, short, foot, footShort } = view
  const see = button('folly-site', 'See it on the map', 'secondary', id, `See ${titleOf(id).replace('The', 'the')} on the map`)
  const [facts, deed, word = ''] = {
    standing: () => [`${esc(spot.name)} · ${raisedOn(day)}`, button('folly-move', 'Move it', 'secondary', id, 'Move ' + titleOf(id)) + button('folly-away', 'Put away', 'text', id, 'Put away ' + titleOf(id))],
    away: () => ['Put away · ' + raisedOn(day), button('folly-move', 'Place it', 'secondary', id, 'Place ' + titleOf(id))],
    laid: () => [
      `${num(view.price)} gold · ${num(view.price - left)} paid`,
      `${short ? button('folly-move', 'Move the footing', 'secondary', id) : button('folly-site', 'Raise it · ' + price(left), 'gold', id)}${button('folly-drop', 'Give it up', 'text', id, 'Give up the footing and take its gold back')}`,
      short ? `${num(short)} gold to go` : 'There is enough',
    ],
    ready: () => [`${num(view.price)} gold · ${usual(days)}`, button('folly-site', 'Choose a spot · ' + price(view.price), 'gold', id)],
    footing: () => [
      `${num(view.price)} gold · ${usual(days)}`,
      footShort ? see : button('folly-site', 'Lay the footing · ' + price(foot), 'secondary', id),
      footShort ? `${num(footShort)} more gold lays its footing` : '',
    ],
    waiting: () => [`${num(view.price)} gold · ${usual(days)}`, see, `${num(short)} gold to go`],
  }[state]()
  return `<article class="follyCard ${state}">
    <div class="drawing">${picture(id, spot?.region ?? game.region)}</div>
    <h3>${titleOf(id)}</h3>
    <small>${facts}</small>
    <p>${lines[id]}</p>
    <div class="deed">${deed}${word ? `<span>${word}</span>` : ''}</div>
  </article>`
}

// The last card says how to save for one, next to the five.
const howTo = (game) => `<article class="follyCard how">
    <div class="drawing">${picture('footing', game.region)}</div>
    <h3>The footing</h3>
    <p>Saving for one? A footing costs a usual day, counts toward the price, and keeps that price from rising. The rest of your gold stays yours to spend.</p>
    <small>A usual day is the middle of your last seven days that earned gold.</small>
  </article>`

export const section = (game) =>
  !isOpen(game)
    ? ''
    : `<section class="follies" id="follies"><h2>Follies</h2>
    <p class="subtle">Built for their looks. A folly pays nothing, and there is one of each in the realm.</p>
    <div class="follyCards">${FOLLIES.map((f) => card(game, f)).join('')}${howTo(game)}</div></section>`
