// How a calling's district looks: on the map, in the city's panel and on the
// castle lawn. What it costs and when it may be built is in calling-districts.mjs.
//
// The first two steps share the wonders' foundations and walls. The third is the
// district itself, painted in the style of the region it stands in.

import { calling, callingOf, CALLINGS } from './calling.mjs'
import { districtsOf, finishedOn, isFinished, OPENS, prospects, SITES } from './calling-districts.mjs'
import { site, works } from './cities.mjs'
import { button, esc } from './dom.mjs'
import { count } from './errands.mjs'
import { coin } from './icons.mjs'
import { dateOf, num } from './say.mjs'
import { terrace } from './town-sites.mjs'
import { maps } from './world.mjs'

const WIDE = 1619
const HIGH = 971
const round = (v) => +v.toFixed(2)

// The picture of one step: its sheet, its place in it, and how far down that
// cell the ground is.
export function face(kind, built, region) {
  if (built < 3) return { sheet: 'works', col: 1, row: built - 1, rows: 3, foot: 0.951 }
  const cell = CALLINGS.findIndex((c) => c.id === kind)
  return { sheet: maps[region].districtSheet, col: cell % 3, row: Math.floor(cell / 3), rows: 2, foot: 486 / 512 }
}
const picture = ({ sheet, col, row, rows }, cls = '') =>
  `<i class="face ${cls}" style="background:url(art/${sheet}.webp) ${col * 50}% ${(row / (rows - 1)) * 100}% / 300% ${rows * 100}% no-repeat"></i>`

export const titleOf = (kind) => `The ${calling(kind).name} district`

// A district from a later version may have a calling this one can't draw. It
// still holds its site.
const drawn = (game, id) =>
  districtsOf(game, id)
    .slice(0, SITES)
    .map((d, n) => ({ ...d, n }))
    .filter((d) => calling(d.calling))

// Where a city's next district would stand, or where one of them does.
export function spotFor(game, id, kind) {
  const { region, slot } = site(game, id)
  const at = districtsOf(game, id).findIndex((d) => d.calling === kind)
  return maps[region].slots[slot].districtSpots[at < 0 ? districtsOf(game, id).length : at]
}

// ----------------------------------------------------------------- on the map

const place = ([x, y, w], { foot }) =>
  `left:${x}%;top:${y}%;width:${w}%;height:${round((w * WIDE) / HIGH)}%;--foot:${round(foot * 100)}%;z-index:${Math.round(y * 10)}`

// Whether the masons are at work on this step now. An undone one is no longer theirs.
const isRaising = (raising, id, kind, built) => raising?.id === id && raising.kind === kind && raising.built === built

// Every district in a region. `raising` is the one whose masons are at work now,
// and `dream` one the player has only asked to see.
export function mapDistricts(game, region, { raising = null, dream = null } = {}) {
  const html = []
  for (const id of maps[region].slots.map((_, s) => game.pins[region][s]).filter(Boolean)) {
    for (const { calling: kind, built } of drawn(game, id)) {
      const spot = spotFor(game, id, kind)
      const now = face(kind, built, region)
      const busy = isRaising(raising, id, kind, built)
      const key = esc(`${id}|${kind}`)
      // The old step stays until the new walls have hidden it, then fades cleanly.
      const before = busy && built > 1 ? picture(face(kind, built - 1, region), 'retiring') : ''
      html.push(
        `<span class="quarter ${busy ? 'busy' : ''}" data-key="quarter-${key}" data-step="${built}" style="${place(spot, now)}"><i class="shade"></i>${before}${picture(now, busy ? 'rising' : '')}</span>`,
      )
      if (busy) html.push(`<span class="crew" data-key="crew-${key}">${crew(spot, now)}</span>`)
    }
    if (dream?.id === id) {
      const done = face(dream.kind, 3, region)
      html.push(`<span class="quarter dream" data-key="dream-${esc(id)}" style="${place(spotFor(game, id, dream.kind), done)}">${picture(done)}</span>`)
    }
  }
  return html.join('')
}

// The same masons who build the city, in its own units.
export function crew([x, y, w], { foot }) {
  const [wide, high] = [(w / 100) * WIDE, (y / 100) * HIGH]
  return works([2, 1, (x / 100) * WIDE - wide / 2, high - wide * foot, wide, wide], 0.35)
}

// The districts in a picture of one city, which nothing is being built in.
export const portraitDistricts = (game, id) => {
  const { region, pinned } = site(game, id)
  if (!pinned) return ''
  return drawn(game, id)
    .map(({ calling: kind, built }) => {
      const now = face(kind, built, region)
      return `<span class="quarter" style="${place(spotFor(game, id, kind), now)}"><i class="shade"></i>${picture(now)}</span>`
    })
    .join('')
}

// What the evening lights need: each district's picture, its lights if it is
// finished, and its box on the map in the units of the painting.
export function litDistricts(game, id, raising = null) {
  const { region, pinned } = site(game, id)
  if (!pinned) return []
  return drawn(game, id).flatMap(({ calling: kind, built }) => {
    // The lamps wait until the masons have gone.
    const step = isRaising(raising, id, kind, built) ? built - 1 : built
    if (!step) return []
    const { sheet, col, row, rows, foot } = face(kind, step, region)
    const [x, y, w] = spotFor(game, id, kind)
    const wide = (w / 100) * WIDE
    return {
      sheet: `art/${sheet}.webp`,
      lights: step === 3 ? `art/${sheet}-lights.webp` : '',
      cell: [col / 3, row / rows, 1 / 3, 1 / rows],
      box: [(x / 100) * WIDE - wide / 2, (y / 100) * HIGH - wide * foot, wide, wide].map(Math.round),
    }
  })
}

// ------------------------------------------------------------- the city panel

const names = ['Foundations', 'Walls', 'Finished']
const actions = (name) => ['Break ground', 'Raise the walls', `Finish the ${name}`]
const said = ['', 'The foundations are laid.', 'The walls are up.']
const why = 'A district pays nothing. It’s there to be seen.'

function plan(id, region, district, placed) {
  const { calling: kind, built, prices, price, total, short } = district
  const { name } = calling(kind)
  const key = `${id}|${kind}`
  const text = built === 2 ? 'One step left.' : `${built ? 'Two steps left' : 'Three steps'}, ${num(total)} gold in all.`
  const steps = names
    .map((label, n) => {
      const cost = prices ? prices[n] : n === built ? price : 0
      return `<li class="${n < built ? 'built' : ''}"><span aria-hidden="true">${picture(face(kind, n + 1, region))}</span>${label}<small>${n < built ? 'Built' : cost ? num(cost) + ' gold' : ''}</small></li>`
    })
    .join('')
  return `<div class="district-plan"><strong>${titleOf(kind)}</strong>
    <p class="subtle">${[said[built], text, why].filter(Boolean).join(' ')}</p>
    <ol class="districtSteps">${steps}</ol>
    <div class="row">${
      placed
        ? `${button('district-raise', `${actions(name)[built]} · ${num(price)} ${coin}`, 'gold', key, '', short ? 'disabled' : '')}${button('district-see', 'See it on the map', 'text', key)}`
        : button('pin', 'Place this city on the map to go on', 'secondary', id)
    }</div>${placed && short ? `<p class="subtle">${num(short)} more gold needed.</p>` : ''}</div>`
}

const finishedPlan = (game, id, kind, placed) => {
  const day = finishedOn(game, id, kind)
  return `<div class="district-plan done"><span aria-hidden="true">${picture(face(kind, 3, site(game, id).region))}</span><div><strong>${titleOf(kind)}</strong>
    <p class="subtle">Finished${day ? ' on ' + esc(dateOf(day)) : ''}.</p>${placed ? button('district-see', 'See it on the map', 'text', `${id}|${kind}`) : ''}</div></div>`
}

// Everything the panel says about a city's districts, under its calling.
export function districtsView(game, project, { placed = true, light = null } = {}) {
  const { id } = project
  const { region } = site(game, id)
  const { begun, next } = prospects(game, project, { placed, light })
  const known = begun.filter((d) => calling(d.calling))
  const say = (text, title = '') => `<div class="district-plan">${title ? `<strong>${title}</strong>` : ''}<p class="subtle">${text}</p></div>`
  const togo = `${next.left} to go`
  const offer = {
    begun: () => '',
    open: () => plan(id, region, next, true),
    full: () => (next.calling ? say('Both sites are taken.', titleOf(next.calling)) : ''),
    early: () => say(`It can be raised at ${OPENS} completions, with ${togo}.`, titleOf(next.calling)),
    choose: () =>
      say(next.left ? `A city with ${OPENS} completions and a calling can raise a district. It has ${count(next.left, 'completion')} to go.` : 'Choose a calling to see its district.'),
    unplaced: () => say(`Place this city on the map to raise it. ${button('pin', 'Place on map', 'text', id)}`, titleOf(next.calling)),
  }[next.state]()
  return `<div class="districts">${known.map((d) => (isFinished(d) ? finishedPlan(game, id, d.calling, placed) : plan(id, region, d, placed))).join('')}${offer}</div>`
}

// One notice for everything that opened at once.
export function openNews(game, projects, nameOf) {
  if (projects.length > 1) return { text: `${count(projects.length, 'city', 'cities')} can each raise a district` }
  const [{ id }] = projects
  return { text: `${nameOf(id)} can raise its ${calling(callingOf(game, id)).name} district`, project: id }
}

// ------------------------------------------------------------- in the square

// The upper lawn on either side of the castle steps, right first, as on the map.
const LAWN = [958, 725]
const ON_LAWN = 118
export function squareDistricts(game, id) {
  const place = site(game, id)
  return drawn(game, id).map(({ calling: kind, built, n }) => {
    const day = built === 3 ? finishedOn(game, id, kind) : ''
    const state = built === 3 ? `Finished${day ? ' on ' + dateOf(day) : ''}` : said[built].slice(0, -1)
    return { kind, built, x: LAWN[n], y: terrace(place).lawn + 9, size: ON_LAWN, ...face(kind, built, place.region), label: `${titleOf(kind)} · ${state}` }
  })
}
