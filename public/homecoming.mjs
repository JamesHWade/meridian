import { snapshot, changes, lastDay } from './visits.mjs'
import {
  aim,
  buildings,
  future,
  grow,
  land,
  lens,
  milestone,
  planned,
  prepare,
  sheetOf,
  site,
  stageName,
  vista,
} from './cities.mjs'
import { icon } from './icons.mjs'
import { leaves, shortDate } from './say.mjs'
import { cityProfile, isFestivalActive } from './delight.mjs'

const level = (n) => 1 + Math.floor(n / 3)
const empty = { projects: [] }
const countOf = (rows) => rows.reduce((total, row) => total + row.events.length, 0)
const numberOf = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')

// Remember what was actually visible, not when a background GitHub check ran.
// This is a browser preference. It must never write or advance a game save.
export function homecoming(game, account) {
  const key = 'meridian.seen.1.' + (account || 'local')
  let seen = snapshot(game),
    baseline,
    timer
  const drawn = new Map()
  function begin() {
    try {
      const saved = JSON.parse(localStorage.getItem(key))
      if (Array.isArray(saved?.projects)) seen = saved
    } catch {
      /* A private browsing session can still compare in memory. */
    }
    baseline = seen
    drawn.clear()
  }
  begin()
  function remember(game) {
    clearTimeout(timer)
    if (document.hidden || !document.hasFocus()) return
    const visible = snapshot(game)
    timer = setTimeout(() => {
      if (document.hidden || !document.hasFocus()) return
      seen = visible
      try {
        localStorage.setItem(key, JSON.stringify(seen))
      } catch {}
    }, 4000)
  }
  const recent = (game) => changes(game, baseline)
  // What each city looks like now, and what it looked like when last drawn.
  function growth(game) {
    const counts = new Map(snapshot(game).projects.map((p) => [p.project, p.completions.length]))
    const previous = new Map(recent(game).map((p) => [p.project, p.before]))
    return game.pins[game.region].map((id, index) => {
      const n = counts.get(id) || 0
      return { id, index, n, was: drawn.get(id) ?? previous.get(id) ?? n }
    })
  }
  function map(game) {
    return growth(game)
      .map(({ id, index, n, was }) => {
        if (!id) return ''
        drawn.set(id, n)
        return buildings(site(game, id), n, was, 0.35 + index * 0.11, {
          festival: isFestivalActive(game, id, n),
          tint: cityProfile(game, id).color || '',
        })
      })
      .join('')
  }
  // Draw the cities into the map. While a page covers the map the builders
  // wait, so the player never misses the moment a district goes up.
  function draw(layer, game, { hold = false, onBuild, onPaint } = {}) {
    const cities = growth(game)
    const turn = (layer.turn = {})
    const paint = () => {
      // The player may have travelled on while the art was loading.
      if (layer.turn !== turn) return
      while (layer.children.length < cities.length)
        layer.append(Object.assign(document.createElement('span'), { className: 'ground' }))
      // What the map shows now, and what its builders are still raising.
      layer.shown = cities.map(({ id, index, n, was }) => {
        const plot = layer.children[index]
        const shown = hold && n > was ? was : n
        if (id && shown > was) plot.building = { id, from: was, at: performance.now() }
        const since = plot.building?.id === id ? (performance.now() - plot.building.at) / 1000 : Infinity
        return { id, n: shown, from: since < 6 ? plot.building.from : shown, since, festival: id ? isFestivalActive(game, id, shown) : false }
      })
      for (const { id, index, n, was } of cities) {
        const plot = layer.children[index]
        const wait = hold && n > was
        const { n: shownN, festival: fest } = layer.shown[index]
        const key = id ? id + ' ' + shownN + (fest ? ' f' : '') : ''
        if ((plot.dataset.drawn || '') === key) continue
        // Another project moved in. Clear the ground first.
        if (!key || plot.dataset.city !== id) plot.replaceChildren()
        plot.dataset.drawn = key
        plot.dataset.city = id || ''
        if (!id) continue
        if (!wait) drawn.set(id, n)
        const place = site(game, id)
        const tint = cityProfile(game, id).color || ''
        grow(
          plot,
          wait
            ? buildings(place, was, was, 0, { festival: fest, tint })
            : buildings(place, n, was, 0.1 + index * 0.08, { festival: fest, tint }),
        )
        if (!wait && n > was) onBuild?.({ id, n, was, place })
      }
      layer.classList.add('ready')
      onPaint?.()
    }
    const loading = prepare(cities.filter((c) => c.n).map((c) => sheetOf(site(game, c.id))))
    if (loading) loading.then(paint)
    else paint()
  }
  return { begin, remember, recent, map, draw }
}

export function cityPortrait(game, id, button, districts = '') {
  const place = site(game, id)
  const n = game.history.filter((e) => e.kind === 'complete' && e.project === id).length
  const [at, name] = future(place, n)
  const next = planned(place, n)
  // Open land shows the first camp as a daydream over the empty meadow.
  const view = vista(place, n, n, { extra: districts + (next ? next.html : '') })
  if (!n)
    return `<div class="portrait open">${view}<span class="portraitText"><strong>Open land</strong><small>Finish one task here to pitch the first camp.</small></span></div>`
  return button(
    'growth',
    view +
      `<span class="portraitText"><strong>${stageName(n)}</strong><small>${name} in ${numberOf(at - n, 'task')}</small></span>` +
      '<span class="portraitPlay">' +
      icon('repeat', 15) +
      ' Replay</span>',
    'portrait',
    id,
    'Watch this city grow · ' + name + ' in ' + numberOf(at - n, 'task'),
  )
}

// Cities used to stand finished from the first day. Say once why the land is
// open now, and offer the busiest city's story as proof that nothing was lost.
export function firstSight(game, store = globalThis.localStorage) {
  const key = 'meridian.openland.1'
  try {
    if (store.getItem(key)) return null
    store.setItem(key, 'seen')
  } catch {
    return null
  }
  const pinned = new Set(game.pins.flat())
  const [most] = changes(game, empty).filter((r) => pinned.has(r.project))
  return most
    ? { id: most.project, text: 'Cities now rise from open land. Yours kept all they earned.' }
    : null
}

export function replaySet(game, period, reported) {
  if (period === 'day') return changes(game, lastDay(game))
  if (period === 'report') return reported
  return changes(game, empty)
}

// One slider step per actual receipt. The clock may skip frames when the
// history is long. Every individual change remains reachable by keyboard.
export function playback({
  game,
  rows,
  project,
  period,
  reported,
  page,
  button,
  esc,
  projectName,
  tasks,
  chime,
  sound,
}) {
  const view = rows.find((r) => r.project === project) || rows[0]
  if (!view) return
  const { project: id, before, after } = view
  const events = [...view.events].reverse()
  const place = site(game, id)
  const wide = lens(place, after).span
  const index = rows.indexOf(view)
  const heading =
    period === 'day'
      ? 'Last 24 hours'
      : period === 'report'
        ? 'From the morning report'
        : 'From the founding'
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const previous = rows[(index + rows.length - 1) % rows.length]
  const next = rows[(index + 1) % rows.length]
  const browse = rows.length > 1
  const tab = (key, title) =>
    !replaySet(game, key, reported).length
      ? ''
      : button(
          'period',
          title,
          key === period ? 'chosen' : '',
          key,
          '',
          `aria-pressed="${key === period}"`,
        )
  const label = esc(projectName(id))
  const levelChange =
    level(after) === level(before)
      ? 'Level ' + level(after)
      : 'Level ' + level(before) + ' → ' + level(after)
  const goTo = (target, title, glyph) =>
    button(
      'reel',
      icon(glyph, 20),
      'frame cityArrow ' + glyph,
      target.project,
      title + ' · ' + projectName(target.project),
    )

  page(
    label,
    `
   <div class="screen">
     ${vista(place, after, after, { base: wide })}
     <div class="filmTitle"><strong>${levelChange}</strong><small>+${numberOf(after - before, 'completion')}</small></div>
     ${browse ? goTo(previous, 'Previous city', 'left') + goTo(next, 'Next city', 'right') : ''}
     <div class="caption"></div>
   </div>
   <div class="filmBar">
    <button class="gold playFilm" type="button"></button>
    <div class="track">
      <input type="range" min="0" max="${events.length}" step="1" value="${events.length}" aria-label="City growth timeline">
      <div><button type="button" class="firstFrame">${before ? 'Then' : 'Founding'}</button><span></span><button type="button" class="lastFrame">Now</button></div>
    </div>
   </div>
   <div class="citation"></div>
   <div class="filmFoot">
     <div class="periods">${tab('report', 'This report')}${tab('day', '24 hours')}${tab('all', 'All time')}</div>
     ${button('city', icon('tasks', 16) + ' Tasks', 'secondary', id, 'View tasks for ' + projectName(id))}
   </div>`,
    'film',
    heading +
      ' · ' +
      (browse ? 'City ' + (index + 1) + ' of ' + rows.length + ' · ' : '') +
      numberOf(countOf(rows), 'completion'),
  )
  const root = document.querySelector('dialog.film')
  const $ = (s) => root.querySelector(s)
  const slider = $('input[type=range]')
  const play = $('.playFilm')
  const start = $('.firstFrame'),
    end = $('.lastFrame')
  let active = false,
    timer,
    last = after
  function show(step, animate = false) {
    const n = before + step
    const area = $('.structures')
    if (animate && n > last) grow(area, buildings(place, n, last))
    else area.innerHTML = buildings(place, n)
    $('.panorama').style.transform = aim(lens(place, n), wide)
    // Dusk falls for the festival, so the lanterns have something to light.
    $('.screen').classList.toggle('evening', n >= 36)
    last = n
    slider.value = step
    const event = events[step - 1]
    const [at, nextName] = future(place, n)
    const built = milestone(place, n)
    const status =
      step === 0 ? (before ? 'Before this work' : 'Open land') : built?.[1] || stageName(n)
    $('.caption').innerHTML =
      `<span>${icon('crown', 16)} Level ${level(n)}</span><strong>${status}</strong>`
    $('.track span').textContent = step + ' / ' + events.length
    slider.setAttribute(
      'aria-valuetext',
      step + ' of ' + events.length + ' · Level ' + level(n) + ' · ' + status,
    )
    slider.style.setProperty('--played', (step / events.length) * 100 + '%')
    const evidence = event ? esc(event.title) : ''
    const linked = event?.origin && /^https:\/\/github\.com\//i.test(event.url)
    const source = linked
      ? `<a href="${esc(event.url)}" target="_blank" rel="noreferrer">${evidence}${leaves(14)}</a>`
      : tasks.has(event?.task)
        ? button('task', evidence, 'text', event.task)
        : evidence
    const date = event
      ? shortDate(event.time)
      : ''
    $('.citation').innerHTML =
      `<small>${event ? date + ' · ' : ''}${nextName} in ${numberOf(at - n, 'completion')}</small><div>${event ? source : label + ' · ' + numberOf(before, 'completion')}</div>`
    if (!step || !active) return
    if (built?.[0] === n) chime([392, 523, 659], 0.38)
    else sound?.play('townHammer', { step: n })
  }
  function stop() {
    clearTimeout(timer)
    active = false
    play.innerHTML = icon('repeat', 17) + ' Replay'
  }
  function seek(step) {
    stop()
    show(step)
    if (step < events.length && step > 0) play.textContent = '▶ Play'
  }
  function run(from) {
    stop()
    active = true
    play.innerHTML = '<span aria-hidden="true">Ⅱ</span> Pause'
    show(from)
    // Every completion raises something, so show them all. Linger on each new
    // stage and hurry through a long run of festival lanterns.
    const stride = Math.max(1, Math.ceil((events.length - from) / 90))
    const frames = []
    for (let step = from + 1; step <= events.length; step++) {
      const n = before + step
      const turning = milestone(place, n)?.[0] === n
      if (!turning && step !== events.length && n > 36 && step % stride) continue
      frames.push([step, turning ? (n > 36 ? 900 : 1600) : n > 24 ? 260 : 700])
    }
    const total = frames.reduce((sum, [, ms]) => sum + ms, 0)
    const pace = frames.length < 6 ? 1.5 : Math.min(1, 26000 / total)
    function advance() {
      if (!root.open || !slider.isConnected || document.hidden) return stop()
      const [step, ms] = frames.shift()
      show(step, !reduced)
      if (!frames.length) stop()
      else timer = setTimeout(advance, ms * pace)
    }
    timer = setTimeout(advance, 900)
  }
  play.onclick = () => {
    if (active) {
      stop()
      play.textContent = '▶ Resume'
      return
    }
    run(+slider.value === events.length ? 0 : +slider.value)
  }
  start.onclick = () => seek(0)
  end.onclick = () => seek(events.length)
  slider.oninput = () => seek(+slider.value)
  slider.onpointerdown = stop
  if (reduced) seek(events.length)
  else {
    show(0)
    Promise.resolve(prepare([sheetOf(place), `art/${land(place.region)}.webp`])).then(() => {
      if (root.open && slider.isConnected && !active && +slider.value === 0) run(0)
    })
  }
  return stop
}
