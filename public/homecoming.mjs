import { snapshot, changes, lastDay } from './visits.mjs'
import { site, buildings, milestone, future, vista } from './cities.mjs'
import { icon } from './icons.mjs'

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
  function map(game) {
    const counts = new Map(snapshot(game).projects.map((p) => [p.project, p.completions.length]))
    const previous = new Map(recent(game).map((p) => [p.project, p.before]))
    return game.pins[game.region]
      .map((id, index) => {
        if (!id) return ''
        const n = counts.get(id) || 0
        const was = drawn.get(id) ?? previous.get(id) ?? n
        drawn.set(id, n)
        return buildings(site(game, id), n, was, 0.35 + index * 0.11)
      })
      .join('')
  }
  return { begin, remember, recent, map }
}

export function cityPortrait(game, id, button) {
  const place = site(game, id)
  const n = game.history.filter((e) => e.kind === 'complete' && e.project === id).length
  const [at, name] = future(place, n)
  const title = name + ' in ' + numberOf(at - n, 'completion')
  const copy = `<span class="portraitText"><strong>${name}</strong><small>${numberOf(at - n, 'completion')} to go</small></span>`
  if (!n) return `<div class="portrait">${vista(place, n)}${copy}</div>`
  return button(
    'growth',
    vista(place, n) + copy + '<span class="portraitPlay">' + icon('repeat', 15) + ' Replay</span>',
    'portrait',
    id,
    'Watch this city grow · ' + title,
  )
}

export function opening(rows, button, cls = '') {
  if (!rows.length) return ''
  const title = rows.length === 1 ? '1 city grew' : rows.length + ' cities grew'
  return button(
    'growth',
    icon('cities', 18) + '<span>' + title + '</span>' + icon('right', 14),
    'growthLink frame ' + cls,
    '',
    title + ' · Watch ' + numberOf(countOf(rows), 'completion'),
  )
}

export function replaySet(game, period, recent) {
  if (period === 'day') return changes(game, lastDay(game))
  if (period === 'visit') return recent
  return changes(game, empty)
}

// One slider step per actual receipt. The clock may skip frames when the
// history is long. Every individual change remains reachable by keyboard.
export function playback({
  game,
  rows,
  project,
  period,
  recent,
  page,
  button,
  esc,
  projectName,
  tasks,
  chime,
}) {
  const view = rows.find((r) => r.project === project) || rows[0]
  if (!view) return
  const { project: id, before, after } = view
  const events = [...view.events].reverse()
  const place = site(game, id)
  const index = rows.indexOf(view)
  const heading =
    period === 'day'
      ? 'Last 24 hours'
      : period === 'visit'
        ? 'Since your last visit'
        : 'From the founding'
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const previous = rows[(index + rows.length - 1) % rows.length]
  const next = rows[(index + 1) % rows.length]
  const browse = rows.length > 1
  const tab = (key, title) =>
    !replaySet(game, key, recent).length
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
     ${vista(place, after)}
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
     <div class="periods">${tab('visit', 'Since visit')}${tab('day', '24 hours')}${tab('all', 'All time')}</div>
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
    const markup = buildings(place, n)
    if (animate && n > last && n < 36) {
      // Keep the airship in motion as new buildings arrive.
      const template = document.createElement('template')
      template.innerHTML = markup
      const old = new Map([...area.children].map((el) => [el.dataset.piece, el]))
      for (const el of [...template.content.children]) {
        const piece = el.dataset.piece
        const current = old.get(piece)
        if (current && piece) {
          current.style.cssText = el.style.cssText
          old.delete(piece)
        } else {
          if (piece) {
            el.classList.add('rising')
            el.style.setProperty('--delay', '0s')
          }
          area.append(el)
        }
      }
      for (const [key, el] of old) if (key) el.remove()
    } else area.innerHTML = markup
    last = n
    slider.value = step
    const event = events[step - 1]
    const [at, nextName] = future(place, n)
    const built = milestone(place, n)
    const status =
      step === 0 ? (before ? 'Before this work' : 'Founding day') : built?.[1] || 'First cottages'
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
      ? `<a href="${esc(event.url)}" target="_blank" rel="noreferrer">${evidence} ${icon('out', 14)}</a>`
      : tasks.has(event?.task)
        ? button('task', evidence, 'text', event.task)
        : evidence
    const date = event
      ? new Date(event.time).toLocaleDateString([], { month: 'short', day: 'numeric' })
      : ''
    $('.citation').innerHTML =
      `<small>${event ? date + ' · ' : ''}${nextName} in ${numberOf(at - n, 'completion')}</small><div>${event ? source : label + ' · ' + numberOf(before, 'completion')}</div>`
    if (step && active && built?.[0] === n) chime([392, 523, 659], 0.38)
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
    // Hold the skyline at each new landmark. Avoid flashing every title
    // in a large import. Dragging the slider still visits every event.
    const beats = []
    for (let step = from + 1; step <= events.length; step++) {
      const n = before + step
      if (milestone(place, n)?.[0] === n || step === events.length) beats.push(step)
    }
    const frames = beats.length <= 8 ? beats : [...beats.slice(0, 5), ...beats.slice(-3)]
    function advance() {
      if (!root.open || !slider.isConnected || document.hidden) return stop()
      show(frames.shift(), !reduced)
      if (!frames.length) stop()
      else timer = setTimeout(advance, 1450)
    }
    timer = setTimeout(advance, 780)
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
  else run(0)
  return stop
}
