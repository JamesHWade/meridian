// Wonders on the map: where they stand, how they look while they rise, and the
// ceremonies along the way. The rules live in game.mjs.

import * as G from './game.mjs'
import { wonderSiteLimit } from './breakthrough-rules.mjs'
import { icon as i, coin } from './icons.mjs'
import { button, esc } from './dom.mjs'
import { num } from './say.mjs'
import { laurel } from './realm.mjs'
import { aside } from './cast.mjs'
import { unveiling } from './dialogue.mjs'
import { horizon, nearest } from './ages.mjs'
import { glide, view } from './camera.mjs'
import { reducedMotion, theatre } from './fx.mjs'

const kinds = G.wonders.length
const regionOf = (index) => Math.floor(index / kinds)
const typeOf = (index) => index % kinds

// Each painted cell is [centre, width, bottom] of its stone plinth. Matching
// them keeps a wonder on the same footprint from the first stone to the last.
export const plinths = {
  wonders: [[0.478, 0.712, 0.978], [0.497, 0.902, 0.981], [0.499, 0.664, 0.979]],
  'wonders-reach': [[0.4985, 0.691, 0.948], [0.4985, 0.881, 0.948], [0.4995, 0.645, 0.948]],
  'wonders-coast': [[0.4715, 0.703, 0.948], [0.498, 0.896, 0.95], [0.499, 0.67, 0.948]],
  works: [[0.499, 0.634, 0.951], [0.498, 0.896, 0.951], [0.498, 0.628, 0.951]],
}

const pct = (n) => +(n * 100).toFixed(2) + '%'
export function figure(sheet, type, row = 0, cls = '', clip = '') {
  const [centre, width, bottom] = plinths[sheet][type]
  const k = plinths.wonders[type][1] / width
  const place = `width:${pct(k)};left:${pct(0.5 - centre * k)};top:${pct(1 - bottom * k)}`
  return `<i class="figure ${cls}" style="${place};background-image:url(art/${esc(sheet)}.webp);background-position:${type * 50}% ${row * 50}%${clip && ';clip-path:' + clip}"></i>`
}

// Parts of the walls painting that are also used on their own, as outlines in
// their cell. The crane turns on the foot of its mast.
const parts = [
  {
    crane: [[0.45, 0.2], [0.8, 0.2], [0.8, 0.43], [0.68, 0.43], [0.68, 0.41], [0.45, 0.41]],
    mast: [0.595, 0.405],
    scaffold: [[0.19, 0.36], [0.335, 0.36], [0.335, 0.89], [0.19, 0.89]],
  },
  {
    crane: [[0.665, 0.2], [0.9, 0.2], [0.9, 0.445], [0.78, 0.445], [0.78, 0.37], [0.665, 0.37]],
    mast: [0.7, 0.4],
    scaffold: [[0.04, 0.38], [0.195, 0.38], [0.195, 0.86], [0.04, 0.86]],
  },
  {
    crane: [[0.575, 0.25], [0.8, 0.25], [0.8, 0.49], [0.71, 0.49], [0.71, 0.445], [0.575, 0.445]],
    mast: [0.605, 0.44],
    scaffold: [[0.2, 0.34], [0.42, 0.34], [0.42, 0.61], [0.283, 0.64], [0.283, 0.86], [0.2, 0.86]],
  },
]
const outline = (...shapes) =>
  `polygon(evenodd,${shapes.flatMap((s) => [...s, s[0]]).map(([x, y]) => pct(x) + ' ' + pct(y)).join(',')})`
const cell = [[0, 0], [1, 0], [1, 1], [0, 1]]

// The farther shore looks smaller. On a narrow ledge the actual width of
// the stone base (a different fraction of each cell) is the tighter limit.
export function span({ at, footprint }, type) {
  const width = 5.3 + at[1] * 0.026
  return +Math.min(width, (footprint ?? Infinity) / plinths.wonders[type][1]).toFixed(2)
}

function placement(ground, index) {
  const [x, y] = ground.at
  return `left:${x}%;top:${y}%;--span:${span(ground, typeOf(index))}%`
}

// The room each wonder on the map takes, as the middle, width and height.
export const footprints = (game, region) =>
  [...G.standing(game, region)].map(([index, ground]) => {
    const wide = span(ground, typeOf(index))
    const high = (wide * 1619) / 971
    return [ground.at[0], ground.at[1] - high * 0.42, wide * 1.5, high * 1.5]
  })

// A wonder as the player last saw it. Work they have not watched yet stays
// under its canvas until the map can show it.
export function look(game, index) {
  const steps = G.shownTo(game, index)
  const rank = G.rank(game, index)
  const site = G.works(game).find((s) => s.wonder === index)
  const target = site ? site.rank : rank
  const rising = steps < target * G.COURSES
  return {
    rank: rising ? target - 1 : rank,
    rising,
    row: rising ? steps % G.COURSES : 0,
    left: rising ? target * G.COURSES - steps : 0,
  }
}

// `craneless` leaves out the painted crane while a moving one takes its place.
export function portrait(index, { rank, rising, row }, craneless = false) {
  const type = typeOf(index)
  const { crane, scaffold } = parts[type]
  const standing = figure(G.maps[regionOf(index)].wonderSheet, type)
  if (!rising) return standing
  if (row === 2) return figure('works', type, row)
  if (!rank) return figure('works', type, row, '', row && craneless ? outline(cell, crane) : '')
  // A standing wonder keeps its place behind the scaffolding.
  return standing + figure('works', type, 1, '', row && !craneless ? outline(scaffold, crane) : outline(scaffold))
}

const tasks = (n) => n + ' finished task' + (n === 1 ? '' : 's')
export const courses = (left) =>
  `<span class="courses" aria-hidden="true">${Array.from({ length: G.COURSES }, (_, n) => `<b class="${n < G.COURSES - left ? 'laid' : ''}"></b>`).join('')}</span>`

export function landmarks(game, region) {
  return [...G.standing(game, region)]
    .map(([index, ground]) => {
      const view = look(game, index)
      const name = G.wonders[typeOf(index)].name
      const state = view.rising
        ? (view.rank ? 'Rising to rank ' + G.numeral(view.rank + 1) : 'Under construction') + ' · ' + tasks(view.left) + ' to go'
        : 'Rank ' + G.numeral(view.rank)
      return button(
        view.rising ? 'build' : 'wonder-admire',
        `<i class="shade"></i>${portrait(index, view)}${view.rising ? courses(view.left) : laurel(view.rank)}`,
        `wonder kind${typeOf(index)} ${view.rising ? 'rising' : ''}`,
        view.rising ? '' : index,
        name + ' at ' + ground.name + ' · ' + state,
        `data-key="wonder-${index}" style="${placement(ground, index)};z-index:${Math.round(ground.at[1] * 10)}"`,
      )
    })
    .join('')
}

// Where one wonder stands in the player's plans, for every place that says so.
export function prospect(game, index) {
  const sites = G.sitesIn(game, regionOf(index))
  const own = sites.find((s) => s.wonder === index)
  const rank = G.rank(game, index)
  const paused = G.decreeCatchOn(game, G.slotFor(game)) === 'bulwark'
  if (own) return { state: 'rising', rank, left: G.COURSES - own.done, paused }
  if (!G.raisable(game, index)) return { state: 'done', rank }
  const price = G.price(game, index)
  if (paused) return { state: 'paused', rank, price }
  if (sites.length >= wonderSiteLimit(game)) {
    return { state: 'waiting', rank, price, after: G.wonders[typeOf(sites[0].wonder)].name }
  }
  return { state: game.gold < price ? 'saving' : 'ready', rank, price, short: price - game.gold }
}

// The wonder button in the top bar. A click on a wonder you can afford goes
// straight to the map to choose its ground.
export function craft(game, region) {
  const sites = G.sitesIn(game, region)
  const index =
    sites[0]?.wonder ??
    G.wonders.map((_, n) => region * kinds + n).find((n) => G.raisable(game, n))
  if (index === undefined) {
    const road = horizon(game)
    const need = nearest(road)
    return button(
      'build',
      `${i('crown', 19)} <span class="milestone">${road.next}<small>${need}</small></span>`,
      'resource craft' + (road.ready ? ' affordable' : ''),
      '',
      'The road to the ' + road.next + ' · ' + need,
    )
  }
  const view = prospect(game, index)
  const { name } = G.wonders[typeOf(index)]
  const hint = {
    rising:
      (sites.length > 1 ? sites.length + ' rising · ' : '') +
      tasks(view.left).replace('finished ', '') +
      ' to go' +
      (view.paused ? ' · paused' : ''),
    ready: view.rank ? 'Ready for rank ' + G.numeral(view.rank + 1) : 'Ready to build',
    paused: 'Paused · Hold the Walls',
    saving: num(view.short) + ' gold to go',
  }[view.state]
  const rising = view.state === 'rising'
  const face = rising
    ? portrait(index, { rank: view.rank, rising, row: G.COURSES - view.left })
    : portrait(index, { rank: 1 })
  return button(
    view.state === 'ready' ? 'site' : 'build',
    `<span class="face">${face}</span> <span class="milestone">${name}<small>${hint}</small></span>${rising ? courses(view.left) : i('hammer', 18)}`,
    'resource craft' + (view.state === 'ready' ? ' affordable' : '') + (rising ? ' underway' : ''),
    index,
    (rising ? name + ' under construction · ' : 'Build the ' + name + ' · ') + hint,
  )
}

// What a finished wonder pays, counting every one of its kind.
export function gives(game, index) {
  const n = G.count(game, typeOf(index))
  return [
    `Your first finished task each turn now earns ${n * 5} extra gold.`,
    `Finishing work in another city now earns ${n * 5} extra gold.`,
    `A full three-task plan now earns ${n * 20} extra gold.`,
  ][typeOf(index)]
}

// The painted canvas over each crown, in the units of the falling sheet.
const drapes = [
  { from: 0.255, to: 0.75, hem: 0.36, top: [0.318, 0.232, 0.184, 0.16, 0.15, 0.154, 0.172, 0.203, 0.219, 0.211, 0.26] },
  { from: 0.125, to: 0.868, hem: 0.4, top: [0.38, 0.29, 0.262, 0.221, 0.18, 0.098, 0.125, 0.15, 0.25, 0.305, 0.38] },
  { from: 0.39, to: 0.612, hem: 0.39, top: [0.34, 0.24, 0.156, 0.129, 0.115, 0.107, 0.111, 0.123, 0.139, 0.24, 0.33] },
]
const FOOT = 0.92
export function drape(type) {
  const [centre, width, bottom] = plinths.works[type]
  const k = plinths.wonders[type][1] / width
  const over = (at) => (at - centre) * k
  const down = (at) => 1 - (bottom - at) * k - FOOT
  const { from, to, hem, top } = drapes[type]
  return { left: over(from), right: over(to), hem: down(hem), top: top.map(down) }
}

// Siting, raising and unveiling. The game's rules never wait for any of this:
// a ceremony only decides when the map catches up with what already happened.
//
// `reach(region)` brings the map of a region to the front and `turn(region)`
// changes it under an open page. `store` saves without touching the notice, and
// `crowned` runs once a finished wonder has been seen.
export function createWonders({ stage, sound, game: state, onMap, save, store, render, notify, remark = () => null, reach, turn, crowned }) {
  const world = stage.parentElement
  let siting = null,
    show = null,
    soon = 0,
    owed = true
  const node = (cls, html = '', parent = world) => {
    const el = document.createElement('div')
    el.className = cls
    el.innerHTML = html
    parent.append(el)
    return el
  }
  const landmark = (index) => stage.querySelector(`[data-key="wonder-${index}"]`)
  const spot = (index) => G.standing(state(), regionOf(index)).get(index)
  const unit = (ground, index) => (span(ground, typeOf(index)) / 100) * stage.offsetWidth
  // Look at the middle of a wonder rather than at its feet.
  const focus = (ground, index, options) => {
    const [x, y] = ground.at
    glide([x, y - ((unit(ground, index) * 0.42) / stage.offsetHeight) * 100], options)
  }

  // Without motion there is no flight to the site, so step to it if need be.
  function reveal(index) {
    const box = landmark(index).getBoundingClientRect()
    const frame = world.getBoundingClientRect()
    if (box.left < frame.left || box.right > frame.right) focus(spot(index), index, { ms: 0 })
  }

  // One ceremony at a time. Everything it adds is gone when it ends, however
  // it ends.
  function perform(index, { from = view(), after, mood = 'rising' } = {}) {
    skip()
    const ground = spot(index)
    const { at } = ground
    const region = regionOf(index)
    const layer = stage.querySelector('#fx')
    const timers = [],
      nodes = []
    const put = (cls, html, parent = layer) => {
      const el = node(cls, html, parent)
      nodes.push(el)
      return el
    }
    const plot = placement(ground, index)
    const actor = put(`wonder actor kind${typeOf(index)}`, '<i class="shade"></i>')
    actor.style.cssText = plot
    const stand = landmark(index)
    stand?.setAttribute('data-fx-away', '')
    const play = theatre(layer, at, unit(ground, index))
    document.body.classList.add('ceremony', mood)
    let moved = false
    show = {
      index,
      region,
      at,
      actor,
      put,
      plot,
      play,
      cue: (ms, run) => timers.push(setTimeout(run, ms)),
      watch(options) {
        moved = true
        focus(ground, index, options)
      },
      // A drag or a pinch means the player wants to look around.
      release() {
        moved = false
      },
      end() {
        if (!show) return
        show = null
        timers.forEach(clearTimeout)
        nodes.forEach((el) => el.remove())
        play.close()
        landmark(index)?.removeAttribute('data-fx-away')
        document.body.classList.remove('ceremony', mood)
        if (moved && onMap() && region === state().region) glide(from, { ms: 850 })
        after?.()
        refresh()
      },
    }
    return show
  }
  function skip() {
    show?.end()
  }

  const caption = (text, at) => {
    const el = show.put('siteNote', `<span>${esc(text)}</span>`)
    Object.assign(el.style, { left: at[0] + '%', top: at[1] + '%' })
  }
  const thump = (el, frames, options) => el.animate(frames, { easing: 'ease-out', fill: 'backwards', ...options })

  // Stones are set one by one, then the flag goes up.
  function breakGround(index, from) {
    const { rank } = look(state(), index)
    const type = typeOf(index)
    const { actor, at, play, cue, watch, end } = perform(index, { from, mood: 'breaking' })
    watch({ zoom: 2, ms: 1100, lift: 0.04 })
    // One piece drops into place, with dust where it lands.
    const drop = (ms, html, height, [px, py], cues) =>
      cue(ms, () => {
        actor.insertAdjacentHTML('beforeend', html)
        thump(
          actor.lastElementChild,
          [
            { transform: `translateY(-${height}%)`, opacity: 0, easing: 'cubic-bezier(.55,0,.9,.5)' },
            { transform: `translateY(-${height * 0.65}%)`, opacity: 1, offset: 0.3, easing: 'cubic-bezier(.5,0,.95,.6)' },
            { transform: 'translateY(0)', offset: 0.78 },
            { transform: 'translateY(-1.6%)', offset: 0.88 },
            { transform: 'translateY(0)' },
          ],
          { duration: 330 },
        )
        cue(250, () => {
          play.dust(px, py, 6, 0.1)
          play.chips(px, py - 0.03, 3)
          for (const [name, step] of cues) sound.play(name, { step, pan: px })
        })
      })
    if (rank) {
      // A wonder that already stands gets its scaffolding, floor by floor.
      actor.insertAdjacentHTML('beforeend', portrait(index, { rank }))
      const { scaffold } = parts[type]
      const [low, high] = [0.9, Math.min(...scaffold.map(([, y]) => y))]
      const floor = (low - high) / 6
      for (let n = 0; n < 6; n++) {
        const [top, bottom] = [low - floor * (n + 1), low - floor * n]
        const poles = `<span class="stone" style="clip-path:inset(${pct(top)} -20% ${pct(1 - bottom)} -20%)">${figure('works', type, 1, '', outline(scaffold))}</span>`
        drop(1000 + n * 270, poles, 26, [scaffold[0][0] - 0.44, bottom - 0.92], [['hammer', n], ['hammer', n + 1]].slice(n % 2))
      }
    } else {
      // A full shadow under half a floor would look like a pit.
      thump(actor.firstElementChild, [0, 0.3, 0.3, 1].map((opacity) => ({ opacity })), { delay: 800, duration: 2300 })
      // Eight wedges of the round floor, laid from the back to the front.
      const rim = (degrees, reach) => {
        const turn = (degrees * Math.PI) / 180
        return [0.5 + reach * Math.cos(turn), Math.max(0.665, 0.8 + reach * 0.42 * Math.sin(turn))]
      }
      for (const [n, degrees] of [-90, -135, -45, 180, 0, 135, 45, 90].entries()) {
        const wedge = [[0.5, 0.8], ...[-22.5, -8, 8, 22.5].map((d) => rim(degrees + d, 0.6))]
        const [x, y] = rim(degrees, 0.3)
        drop(1000 + n * 205, figure('works', type, 0, 'stone', outline(wedge)), 46, [x - 0.5, y - 0.88], [['stone', n]])
      }
    }
    cue(2800, () => {
      actor.querySelectorAll('.stone').forEach((el) => el.remove())
      sound.play('stone', { last: true })
      for (const px of [-0.36, -0.12, 0.12, 0.36]) play.dust(px, 0.03, 4, 0.13)
      thump(actor, [{ translate: '0 0' }, { translate: '0 1.5%' }, { translate: '0 0' }], { duration: 240 })
      if (rank) return actor.insertAdjacentHTML('beforeend', portrait(index, { rank, rising: true, row: 0 }))
      actor.insertAdjacentHTML('beforeend', figure('works', type) + figure('works', type, 0, 'pennant'))
      thump(
        actor.lastElementChild,
        [
          { clipPath: 'inset(68% 0 33% 0)', transform: 'translateY(16%)' },
          { clipPath: 'inset(0 0 33% 0)', transform: 'translateY(0)' },
        ],
        { delay: 260, duration: 520, easing: 'cubic-bezier(.2,.9,.3,1.12)' },
      )
    })
    cue(3100, () => {
      if (!rank) sound.play('flag')
      play.sparks(14, { low: -0.35, reach: 0.12, rise: 0.4, wait: 0.2 })
      caption(tasks(G.COURSES) + ' will raise it', at)
    })
    cue(4900, end)
  }

  // Hammers, dust and a swinging crane while one more stage goes up.
  function raise(index, before, now) {
    const type = typeOf(index)
    const { crane, mast } = parts[type]
    const { actor, at, play, cue, watch, end } = perform(index)
    watch({ zoom: 1.6, ms: 800 })
    actor.insertAdjacentHTML(
      'beforeend',
      `<span class="old">${portrait(index, before, true)}</span><span class="fresh">${portrait(index, now, true)}</span>
       <span class="hoist">${figure('works', type, 1, '', outline(crane))}</span>`,
    )
    const [old, fresh, hoist] = actor.querySelectorAll('span')
    // The new work climbs in three lifts, and the crane climbs with it.
    const lifts = [0, 0.24, 0.4, 0.6, 0.74, 1]
    const sunk = before.row === 0 && !before.rank ? 0.74 - mast[1] : 0
    const climb = { duration: 1300, delay: 900, easing: 'ease-in-out', fill: 'both' }
    fresh.animate(
      [12, 40, 42, 66, 68, 108].map((up, n) => ({ clipPath: `inset(${100 - up}% -20% -5% -20%)`, offset: lifts[n] })),
      climb,
    )
    hoist.animate(
      [1, 0.7, 0.68, 0.36, 0.34, 0].map((low, n) => ({ transform: `translateY(${low * sunk * 140}%)`, offset: lifts[n] })),
      climb,
    )
    if (before.row === 0) thump(hoist, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 })
    // Foreshortening the arm reads as a crane turning on its mast.
    const arm = hoist.firstElementChild
    arm.style.transformOrigin = mast.map(pct).join(' ')
    thump(
      arm,
      [
        { transform: 'scaleX(1) rotate(0deg)' },
        { transform: 'scaleX(.36) rotate(-2deg)', offset: 0.27 },
        { transform: 'scaleX(.95) rotate(1.5deg)', offset: 0.5 },
        { transform: 'scaleX(.3) rotate(-2deg)', offset: 0.76 },
        { transform: 'scaleX(1) rotate(0deg)' },
      ],
      { duration: 2150, delay: 200, easing: 'ease-in-out' },
    )
    cue(250, () => sound.play('crane'))
    ;[420, 660, 900, 1240, 1480, 1720, 1980].forEach((ms, n) =>
      cue(ms, () => {
        const px = [-0.26, 0.2, -0.05, 0.3, -0.32, 0.06, 0.24][n]
        const py = -0.12 - (n / 7) * 0.5
        play.chips(px, py, 4)
        play.dust(px, py + 0.03, 3, 0.08)
        sound.play('hammer', { step: n, pan: px })
      }),
    )
    cue(2350, () => {
      old.remove()
      fresh.innerHTML = portrait(index, now)
      if (now.row === 2) hoist.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' })
      else hoist.remove()
      sound.play('stone', { last: true })
      for (const px of [-0.35, 0, 0.35]) play.dust(px, 0.02, 4, 0.12)
      caption(`${now.row === 2 ? 'The crown is on' : now.rank ? 'The scaffolding is up' : 'The walls are up'} · ${tasks(now.left)} to go`, at)
    })
    cue(4300, end)
  }

  const banner = (index) => {
    const rank = G.rank(state(), index)
    return `<small>${esc(G.maps[regionOf(index)].name)}${rank > 1 ? ' · Rank ' + G.numeral(rank) : ''}</small>
      <strong>${esc(G.wonders[typeOf(index)].name)}</strong>
      <p>${esc(gives(state(), index))}</p>${state().chatter === false ? '' : aside(...unveiling(typeOf(index), rank))}`
  }
  function proclaim(index) {
    // Take the half of the screen that the wonder leaves free. The upper half
    // is where the news goes, so the two share it.
    const low = spot(index).at[1] < 45
    const el = node('proclaim still' + (low ? ' low' : ''), banner(index), low ? world : document.querySelector('#news'))
    el.dataset.wonder = index
    setTimeout(() => el.remove(), 6000)
  }

  // The map holds its breath, the ropes go, and there it stands.
  function unveil(index) {
    const type = typeOf(index)
    const sheet = G.maps[regionOf(index)].wonderSheet
    const { actor, at, put, plot, play, cue, watch, end } = perform(index, {
      mood: 'unveiling',
      after() {
        // Skipping early still leaves word of what the wonder gives.
        if (!words) proclaim(index)
        crowned()
      },
    })
    let words
    const dusk = put('dusk')
    const rays = put('rays')
    dusk.style.cssText = `--x:${at[0]}%;--y:${at[1] - 5}%`
    rays.style.cssText = plot
    actor.before(dusk, rays)
    const breathe = (el, ...stops) =>
      el.animate(stops.map(([ms, opacity]) => ({ opacity, offset: ms / 7000, easing: 'ease-in-out' })), {
        duration: 7000,
        fill: 'both',
      })
    breathe(dusk, [0, 0], [1200, 0.55], [2200, 0.6], [2700, 0.85], [6000, 0.8], [7000, 0])
    breathe(rays, [0, 0], [2150, 0], [2900, 1], [5400, 0.8], [6600, 0], [7000, 0])
    actor.insertAdjacentHTML('beforeend', figure('works', type, 2, 'crown'))
    const crown = actor.lastElementChild
    watch({ zoom: 2.3, ms: 1300, lift: 0.14 })
    sound.play('hush')
    // A shiver runs through the canvas before the ropes give way.
    thump(crown, [0, 0.5, -0.5, 0.7, -0.6, 0.3, 0].map((d) => ({ transform: `rotate(${d}deg)` })), { delay: 950, duration: 560, easing: 'linear' })
    cue(1050, () => sound.play('ropes'))
    cue(1500, () => {
      crown.insertAdjacentHTML('beforebegin', `<span class="finished">${figure(sheet, type)}</span>`)
      play.drop(drape(type))
      for (const px of [-0.42, 0.42]) play.dust(px, -0.2, 7, 0.14)
      crown.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' })
      sound.play('canvas')
    })
    cue(2250, () => {
      for (const px of [-0.3, 0.1, 0.4]) play.dust(px, 0.04, 5, 0.13)
      play.sparks(70, { low: 0.02, reach: 0.5, rise: 1.15, wait: 1.1 })
      actor.insertAdjacentHTML('beforeend', `${figure(sheet, type, 0, 'gleam')}<i class="flare"></i>`)
      const gleam = actor.querySelector('.gleam')
      // The light only falls on the painting itself.
      gleam.style.maskImage = gleam.style.backgroundImage
      gleam.style.maskPosition = gleam.style.backgroundPosition
      gleam.style.backgroundImage = gleam.style.backgroundPosition = ''
      sound.play('unveil')
    })
    cue(2550, () => {
      play.doves(10)
      words = put('proclaim', banner(index), world)
    })
    cue(3700, () => play.sparks(36, { low: -0.1, reach: 0.65, rise: 0.7, wait: 1.4 }))
    cue(6500, () => words.classList.add('gone'))
    cue(7000, end)
  }

  // Let the map catch up, one site at a time, when the player can see it.
  function refresh() {
    clearTimeout(soon)
    const here = (scene) => onMap() && scene.region === state().region
    // An Undo can take back the very task that finished a wonder.
    for (const el of document.querySelectorAll('.proclaim.still'))
      if (look(state(), +el.dataset.wonder).rising) el.remove()
    if (siting && !here(siting)) leave(false)
    if (show && !here(show)) skip()
    if (owed && !document.querySelector('dialog[open]')) setTimeout(offer, 60)
    if (!onMap() || siting || show) return
    if (due() !== undefined) soon = setTimeout(present, reducedMotion() ? 200 : 1500)
  }
  const due = () => G.unseen(state()).find((index) => regionOf(index) === state().region)
  function present() {
    const game = state()
    const index = onMap() && !siting && !show && !document.hidden ? due() : undefined
    if (index === undefined) return
    const before = look(game, index)
    ;(game.shown ||= {})[index] = G.raisedTo(game, index)
    store()
    render()
    const now = look(game, index)
    if (reducedMotion()) {
      reveal(index)
      if (now.rising) return
      proclaim(index)
      return crowned()
    }
    if (now.rising) raise(index, before, now)
    else unveil(index)
  }

  // Tell a player who is looking elsewhere that a wonder is waiting for them.
  // Closing a page takes its notice along, so the word is owed until it has
  // been given with no page open.
  function herald() {
    owed = true
    setTimeout(offer, 60)
  }
  function offer() {
    const rising = new Set(G.works(state()).map((s) => s.wonder))
    const index = G.unseen(state()).find((n) => !rising.has(n))
    const page = !!document.querySelector('dialog[open]')
    if (!owed || index === undefined || document.querySelector('#notice.visible [data-act="marvel"]') || (onMap() && regionOf(index) === state().region)) return
    const { name } = G.wonders[typeOf(index)]
    const notice = document.querySelector('#notice')
    if (!notice.classList.contains('visible'))
      notify(
        `The ${name} in ${G.maps[regionOf(index)].name} is ready to unveil`,
        button('marvel', 'Go and see', 'small', index),
      )
    // Share the notice with an Undo rather than replacing it.
    else if (notice.querySelector('button'))
      notice.insertAdjacentHTML('beforeend', button('marvel', 'Unveil the ' + name, 'small', index))
    else return setTimeout(offer, 3600)
    owed = page
  }

  // Choosing ground happens on the map, with the wonder already standing there.
  function survey(index) {
    if (prospect(state(), index).state !== 'ready') return
    reach(regionOf(index))
    skip()
    clearTimeout(soon)
    siting = { index, region: regionOf(index), grounds: G.openGrounds(state(), index), at: 0, view: view() }
    world.classList.add('siting')
    siting.stakes = node('stakes', '', stage)
    siting.plaque = node('plaque frame')
    siting.plaque.setAttribute('role', 'group')
    siting.plaque.setAttribute('aria-label', 'Choose ground for the ' + G.wonders[typeOf(index)].name)
    choose(0)
    siting.plaque.querySelector('.gold').focus({ preventScroll: true })
  }
  function choose(n) {
    const { index, grounds, stakes, plaque } = siting
    const standing = G.rank(state(), index)
    siting.at = (n + grounds.length) % grounds.length
    const spot = grounds[siting.at]
    const { name } = G.wonders[typeOf(index)]
    stakes.innerHTML = grounds
      .map((g, k) =>
        k === siting.at
          ? `<div class="wonder ghost kind${typeOf(index)}" style="${placement(g, index)}"><i class="ring"></i>${standing ? '' : `<i class="shade"></i>${portrait(index, { rank: 1 })}`}</div>`
          : button('ground', `${i('flag', 17)}<span>${esc(g.name)}</span>`, 'stake', k, g.name + ' · ' + g.why, `style="left:${g.at[0]}%;top:${g.at[1]}%"`),
      )
      .join('')
    if (!plaque.firstElementChild)
      plaque.innerHTML = `${grounds[1] ? button('ground', i('left', 20), 'bare', 'back', 'Previous ground') : ''}
        <div class="spot" aria-live="polite"></div>
        ${grounds[1] ? button('ground', i('right', 20), 'bare', 'on', 'Next ground') : ''}
        ${button('found', `Break ground · ${G.price(state(), index)} ${coin}`, 'gold')}
        ${button('unsite', i('cross', 19), 'bare', '', 'Not now')}`
    plaque.querySelector('.spot').innerHTML = `<strong>${esc(name)} at ${esc(spot.name)}</strong><span>${standing ? 'Rises to rank ' + G.numeral(standing + 1) + ' where it stands' : esc(spot.why)}</span>`
    // A wide window already shows every ground. A narrow one follows along.
    const ms = reducedMotion() ? 0 : 650
    if (stage.offsetWidth > world.clientWidth * 1.15) focus(spot, index, { ms })
    else glide([50, 50], { ms })
  }
  const rejoin = () => onMap() && document.querySelector('#hud .craft')?.focus({ preventScroll: true })
  function leave(back = true) {
    if (!siting) return
    const { stakes, plaque, view: from } = siting
    siting = null
    stakes.remove()
    plaque.remove()
    world.classList.remove('siting')
    if (back) glide(from, { ms: reducedMotion() ? 0 : 500 })
    rejoin()
    return from
  }
  function begin(index, ground) {
    const game = state()
    const prior = structuredClone(game)
    if (!G.build(game, index, ground)) return
    const from = leave(reducedMotion())
    const { name } = G.wonders[typeOf(index)]
    const cost = -game.history[0].gold
    save()
    render()
    rejoin()
    if (reducedMotion()) reveal(index)
    else breakGround(index, from)
    notify(
      `Ground broken for the ${name} · ${reducedMotion() ? tasks(G.COURSES) + ' will raise it' : '−' + cost + ' gold'}`,
      button('undo', 'Undo', 'text'),
      prior,
      remark('ground'),
    )
  }

  // Any click ends a ceremony and still does what it was meant to do.
  document.addEventListener(
    'click',
    () => {
      document.querySelectorAll('.proclaim.still').forEach((el) => el.remove())
      skip()
    },
    true,
  )
  world.addEventListener('wheel', () => show?.release(), { capture: true, passive: true })
  let grip
  world.addEventListener('pointerdown', (e) => (grip = [e.clientX, e.clientY]), true)
  world.addEventListener(
    'pointermove',
    (e) => {
      if (show && e.buttons && grip && Math.hypot(e.clientX - grip[0], e.clientY - grip[1]) > 6) show.release()
    },
    true,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      const idle = e.target === document.body
      const does = show
        ? { Escape: skip, ...(idle && { Enter: skip, ' ': skip }) }
        : siting && onMap()
          ? {
              Escape: leave,
              ArrowLeft: () => choose(siting.at - 1),
              ArrowRight: () => choose(siting.at + 1),
              ...(idle && { Enter: () => act('found') }),
            }
          : {}
      if (!does[e.key]) return
      e.preventDefault()
      e.stopPropagation()
      does[e.key]()
    },
    true,
  )
  document.addEventListener('visibilitychange', () => document.hidden || refresh())

  function act(name, id) {
    if (name === 'site') survey(+id)
    else if (name === 'ground' && siting) choose(id === 'on' ? siting.at + 1 : id === 'back' ? siting.at - 1 : +id)
    else if (name === 'found' && siting) begin(siting.index, siting.grounds[siting.at].id)
    else if (name === 'unsite') leave()
    else if (name === 'marvel') reach(regionOf(+id))
    else if (name === 'table') turn(+id)
    else return false
    return true
  }
  // Another screen is about to cover the map.
  function rest() {
    skip()
    leave(false)
  }
  return { act, refresh, herald, rest }
}
