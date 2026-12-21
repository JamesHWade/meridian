import { icon } from './icons.mjs'
import { site, future, milestone } from './cities.mjs'
import { changes } from './visits.mjs'
import { tradeRoutes } from './trade.mjs'
import { paint, plots, scenery, voyageFrame, voyageLength, construction, width } from './square.mjs'
import { lens } from './town-camera.mjs'

const wares = new Map(
  Object.entries({
    parallax: 'Star charts',
    crucible: 'Blown glass',
    dowbench: 'Instruments',
    deputy: 'Sealed letters',
    graft: 'Saplings',
    dsprrr: 'Printing blocks',
    rill: 'Silk',
    tempest: 'Sailcloth',
    measure: 'Brass scales',
    '3d-printing-workshop': 'Miniatures',
  }),
)
export function goods(id) {
  return (
    wares.get(id) ||
    ['Indigo', 'Spices', 'Porcelain', 'Tea', 'Wool', 'Saffron', 'Honey'][
      [...id].reduce((acc, c) => acc + c.codePointAt(0), 0) % 7
    ]
  )
}

export function townModel(game, tasks, projects, id) {
  const place = site(game, id)
  const events =
    changes(game, { projects: [] })
      .find((row) => row.project === id)
      ?.events.reverse() || []
  const n = events.length
  return {
    id,
    place,
    events,
    n,
    land: plots(place, n),
    routes: tradeRoutes(game, tasks, projects, id),
    next: future(place, n),
    current: milestone(place, n),
    open: [...tasks.values()].filter((t) => t.project === id && !t.archived && t.status !== 'done')
      .length,
  }
}

// A tour can cross several cities in a few seconds. Reuse their shared
// sprite sheets and only fetch a new painting when its setting changes.
const imagesByName = new Map()
async function loadArt(place) {
  const images = {}
  await Promise.all(
    [scenery(place), 'guild', 'spires', 'wards', 'cargo'].map(async (name) => {
      if (!imagesByName.has(name)) {
        const img = new Image()
        img.src = 'art/' + name + '.webp'
        imagesByName.set(
          name,
          img
            .decode()
            .then(() => img)
            .catch((err) => {
              imagesByName.delete(name)
              throw err
            }),
        )
      }
      images[name] = await imagesByName.get(name)
    }),
  )
  return images
}

export function visitTown({
  game,
  tasks,
  projects,
  id,
  page,
  esc,
  button,
  projectName,
  crest,
  chime,
  back,
  atSea,
}) {
  const name = esc(projectName(id))
  let model = townModel(game, tasks, projects, id)
  const local = (key, content, title, cls = '') =>
    `<button type="button" data-town="${key}" class="${cls}" title="${esc(title)}" aria-label="${esc(title)}">${content}</button>`
  const head = `
    <div class="townNav">
      ${back ? button('back', icon('left', 20), 'townBack', '', 'Back') : ''}
      ${button('close', icon(atSea ? 'compass' : 'map', 20) + '<span>' + (atSea ? 'Sea chart' : 'World map') + '</span>', 'townMap', '', atSea ? 'Sea chart' : 'World map')}
    </div>
    <div class="townName">${crest(id, 25)}<div><h1 id="heading" tabindex="-1" autofocus>${name}</h1><small></small></div></div>
    <div class="townNav">
      ${button('growth', icon('repeat', 18) + '<span>History</span>', 'townHistory', id, 'Replay city history')}
      ${button('city', icon('tasks', 18) + '<span>Tasks</span>', 'townTasks', id, 'View tasks for ' + projectName(id))}
    </div>`
  page(
    projectName(id),
    `
    <div class="square">
      <canvas aria-label="The market square and quay of ${name}"></canvas>
      <div class="townLoading" role="status">Approaching ${name}…</div>
      <div class="townCamera frame">
        ${local('in', icon('plus', 19), 'Zoom in')}
        ${local('out', icon('minus', 19), 'Zoom out')}
        ${local('center', icon('target', 19), 'Recenter city')}
        ${local('motion', '', 'Pause city')}
      </div>
      <div class="townSpeech" hidden role="status"></div>
      <div class="quayTag"></div>
      <div class="townHud">
        <div class="townWorks">
          ${local('build', icon('hammer', 23), 'Watch construction from the founding', 'workMedal')}
          <div><small></small><strong></strong><div class="workTrack"><b></b></div></div>
        </div>
        <div class="townTrade"></div>
      </div>
      <div class="manifest frame" hidden></div>
    </div>`,
    'town',
    '',
    head,
  )
  const root = document.querySelector('dialog.town')
  const $ = (s) => root.querySelector(s)
  const canvas = $('canvas'),
    ctx = canvas.getContext('2d')
  const control = (k) => $('[data-town="' + k + '"]')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const controller = new AbortController(),
    { signal } = controller
  const manifest = $('.manifest'),
    balloon = $('.townSpeech')
  let paused = motion.matches,
    frame,
    last,
    images,
    view,
    crowd = [],
    speechTimer,
    time = 0,
    sailing = paused ? 10 : 4.85,
    route = null,
    shownState,
    queue = [],
    start = 0,
    duration = 6,
    currentWork,
    visible = model,
    follow = false,
    targetX = width / 2,
    fromX = width / 2

  function labels() {
    $('.townName small').textContent =
      'Level ' +
      (1 + Math.floor(model.n / 3)) +
      ' · ' +
      model.n +
      ' completion' +
      (model.n === 1 ? '' : 's')
    $('.townTasks span').textContent = 'Tasks · ' + model.open
    $('.townHistory').hidden = !model.n
    control('build').disabled = !model.land.length
    canvas.setAttribute(
      'aria-label',
      projectName(id) +
        ' · ' +
        (model.current?.[1] || 'Founding day') +
        '. Merchants and builders in the market square. ' +
        (model.routes.length
          ? 'Select the ship to inspect its cargo.'
          : 'The harbor awaits its first trade route.'),
    )
  }
  function buildSequence(all) {
    queue = construction(model.place, model.n)
    if (!all) queue = queue.slice(-1)
    follow = true
    start = time
    duration = all ? 3.6 : 6.5
    currentWork = null
  }
  function works() {
    if (queue.length && time - start >= duration) {
      queue.shift()
      start = time
      chime([440, 659, 880], 0.33)
    }
    const plot = queue[0]
    const progress = plot ? Math.min(1, (time - start) / duration) : 1
    const [at, target] = model.next,
      left = at - model.n
    const previous = model.current?.[0] || 0
    const block = $('.townWorks')
    if (currentWork !== plot) {
      currentWork = plot
      visible =
        plot && queue.length > 1
          ? { ...model, land: plots(model.place, plot.at), n: plot.at }
          : model
      fromX = view.x
      const span = view.w / 2 / view.sx
      targetX = width / 2
      if (plot) {
        const margin = Math.max(0, span - plot.size * 0.5 - 35)
        targetX = Math.max(plot.x - margin, Math.min(targetX, plot.x + margin))
      }
      const event = plot && model.events[plot.at - 1]
      block.querySelector('small').textContent = plot
        ? 'Construction replay'
        : 'Next milestone · ' + left + ' to go'
      block.querySelector('strong').textContent = plot ? plot.name : target
      block.title =
        event?.title || (left === 1 ? 'One more completion' : left + ' more completions')
      control('build').innerHTML = icon(plot ? 'hammer' : 'repeat', 22)
    }
    if (follow && targetX !== fromX) {
      const p = Math.min(1, (time - start) / 1.1)
      view = camera.track(fromX + (targetX - fromX) * p * p * (3 - 2 * p))
      if (p === 1) fromX = targetX
    }
    block.querySelector('b').style.transform =
      'scaleX(' + (plot ? progress : (model.n - previous) / (at - previous)) + ')'
    return { plot, progress }
  }
  function revealManifest() {
    if (!route) return
    if (!manifest.hidden) return hideManifest()
    const { partner, task, target, kind, from, to, event } = route
    const link = (t) => button('task', esc(t.title), 'cargoTask', t.id)
    const work =
      kind === 'dependency'
        ? `<small>${tasks.get(task).status === 'done' ? 'Prerequisite supplied' : 'Project dependency'}</small>${link(tasks.get(task))}<p>Required by ${esc(projectName(to))}</p>${link(tasks.get(target))}`
        : kind === 'activity' && event
          ? `<small>Latest work in ${esc(projectName(from))}</small>${/^https:\/\/github\.com\//i.test(event.url) ? `<a href="${esc(event.url)}" target="_blank" rel="noreferrer">${esc(event.title)} ${icon('out', 14)}</a>` : tasks.has(event.task) ? link(tasks.get(event.task)) : esc(event.title)}`
          : ''
    manifest.innerHTML = `
      <div>${icon('anchor', 18)} Cargo manifest ${local('dismiss', icon('cross', 18), 'Close manifest')}</div>
      <strong>${esc(projectName(from))} → ${esc(projectName(to))}</strong>
      <p>${goods(from)} · ${kind === 'dependency' ? 'Project route' : kind === 'activity' ? 'Merchant voyage inspired by completed work' : 'Coastal voyage'}</p>
      ${work}
      ${button('town', 'Visit ' + esc(projectName(partner)) + icon('right', 16), 'gold', partner)}`
    manifest.hidden = false
    control('cargo').setAttribute('aria-expanded', 'true')
    control('dismiss').focus({ preventScroll: true })
  }
  function hideManifest() {
    manifest.hidden = true
    control('cargo')?.setAttribute('aria-expanded', 'false')
    control('cargo')?.focus({ preventScroll: true })
  }
  function trade(trip) {
    const el = $('.townTrade'),
      tag = $('.quayTag')
    const next = model.routes.length ? model.routes[trip.trip % model.routes.length] : undefined
    if (
      route !== next &&
      (!route ||
        !next ||
        route.partner !== next.partner ||
        route.kind !== next.kind ||
        route.from !== next.from ||
        !!control('next') !== model.routes.length > 1)
    ) {
      const focused = document.activeElement
      const restore = el.contains(focused) ? focused.dataset.town : null
      const onShip = tag.contains(focused)
      route = next
      if (!route) {
        el.innerHTML = '<div><small>Harbor</small><strong>Awaiting merchants</strong></div>'
        tag.replaceChildren()
        if (restore || onShip) control('motion').focus()
        return
      }
      const partner = projectName(route.partner)
      const cargo = goods(route.from) + (route.to === id ? ' from ' : ' to ') + partner
      const indicator = route.kind === 'dependency' ? 'Project route' : 'Merchant ship'
      el.innerHTML =
        local(
          'cargo',
          icon('anchor', 21) + `<span><small></small><strong>${esc(cargo)}</strong></span>`,
          'Cargo manifest · ' + cargo,
        ) + (model.routes.length > 1 ? local('next', icon('right', 19), 'Next ship') : '')
      control('cargo').setAttribute('aria-expanded', 'false')
      tag.innerHTML = button(
        'town',
        crest(route.partner, 14) + '<span>' + esc(partner) + '</span>' + icon('right', 15),
        'shipLink',
        route.partner,
        'Visit ' + partner,
      )
      el.dataset.type = indicator
      shownState = null
      if (restore) (control(restore) || control('cargo')).focus({ preventScroll: true })
      if (onShip) control('cargo').focus({ preventScroll: true })
    }
    route = next
    if (!route) return
    if (shownState !== trip.state) {
      shownState = trip.state
      el.querySelector('small').textContent = el.dataset.type + ' · ' + trip.state
    }
    const x = view.w / 2 + (trip.x - view.x) * view.sx
    // Let the hull bob, but give a moored ship a steady click target.
    const y = view.h / 2 + (798 + trip.speed * 55 - view.y) * view.sy
    tag.style.transform = 'translate(' + x + 'px,' + y + 'px) translateX(-50%)'
    const inHud = view.w > view.h && y > view.h - 105 && Math.abs(x - view.w / 2) > view.w * 0.14
    tag.hidden = x < 0 || x > view.w || y < 0 || y > view.h - 35 || inHud
  }
  function draw() {
    if (!images || !view || signal.aborted) return
    const { plot, progress } = works()
    const { w, h, x, y, sx, sy } = view
    const trip = voyageFrame(sailing)
    const dx = canvas.width / w,
      dy = canvas.height / h
    ctx.setTransform(dx * sx, 0, 0, dy * sy, dx * (w / 2 - x * sx), dy * (h / 2 - y * sy))
    crowd = paint(ctx, images, visible, time, trip, plot, progress)
    trade(trip)
  }
  function tick(now) {
    frame = null
    if (last !== undefined && now - last < 1000 / 32) return schedule()
    const dt = last === undefined ? 0 : Math.min(0.12, (now - last) / 1000)
    last = now
    time += dt
    if (manifest.hidden && !$('.shipLink:is(:focus, :hover)')) sailing += dt
    draw()
    schedule()
  }
  function schedule() {
    if (!signal.aborted && !paused && images && !document.hidden && !frame)
      frame = requestAnimationFrame(tick)
  }
  function play(on) {
    paused = !on
    last = undefined
    cancelAnimationFrame(frame)
    frame = null
    const b = control('motion')
    b.innerHTML = on ? 'Ⅱ' : '▶'
    b.title = on ? 'Pause city' : 'Play city'
    b.setAttribute('aria-label', b.title)
    schedule()
  }
  function say(text, x, y) {
    clearTimeout(speechTimer)
    balloon.hidden = false
    balloon.textContent = text
    const half = balloon.offsetWidth / 2 + 5
    balloon.style.left =
      Math.min(view.w - half, Math.max(half, view.w / 2 + (x - view.x) * view.sx)) + 'px'
    balloon.style.top =
      Math.max(balloon.offsetHeight + 12, view.h / 2 + (y - view.y) * view.sy - 8) + 'px'
    speechTimer = setTimeout(() => (balloon.hidden = true), 3600)
  }
  function select(x, y) {
    if (!manifest.hidden) return hideManifest()
    const trip = voyageFrame(sailing)
    if (route && Math.abs(x - trip.x) < 113 && y > trip.y - 151 && y < trip.y + 16)
      return revealManifest()
    const person = crowd
      .slice()
      .reverse()
      .find((p) => Math.hypot(x - p.x, y - p.y + p.height / 2) < p.height * 0.68)
    if (person) {
      const line =
        person.action === 'carry' && route
          ? goods(route.from) + ' for the market!'
          : person.action === 'sell'
            ? 'Fresh from the morning market!'
            : person.action === 'hammer'
              ? 'Mind the hammer!'
              : [
                  model.next[1] + ' is coming!',
                  route
                    ? (route.from === id ? 'Bound for ' : 'A ship from ') +
                      projectName(route.partner) +
                      '!'
                    : 'A fair wind today!',
                  'Meet me at the compass rose.',
                  model.n ? 'We built this place together.' : 'Every city starts with one cottage.',
                ][person.variant % 4]
      return say(line, person.x, person.y - person.height)
    }
    const plot = visible.land.find(
      (b) => Math.abs(b.x - x) < b.size * 0.4 && y < b.y && y > b.y - b.size * 0.8,
    )
    if (plot) return say(plot.name + ' · ' + model.events[plot.at - 1].title, x, y)
    balloon.hidden = true
  }
  const camera = lens(
    canvas,
    (v) => {
      if (view && (view.zoom !== v.zoom || view.x !== v.x || view.y !== v.y)) follow = false
      view = v
      const d = Math.min(devicePixelRatio || 1, 2, 2300 / v.w, 1600 / v.h)
      if (canvas.width !== Math.round(v.w * d) || canvas.height !== Math.round(v.h * d)) {
        canvas.width = Math.round(v.w * d)
        canvas.height = Math.round(v.h * d)
      }
      control('in').disabled = v.zoom >= 2.8
      control('out').disabled = v.zoom <= 1
      balloon.hidden = true
      draw()
    },
    select,
    signal,
  )
  function command(key) {
    if (['center', 'in', 'out'].includes(key)) follow = false
    if (key === 'motion') play(paused)
    if (key === 'center') camera.center()
    if (key === 'in') camera.zoom(1.32)
    if (key === 'out') camera.zoom(1 / 1.32)
    if (key === 'build' && model.n) {
      camera.center()
      buildSequence(true)
      play(true)
    }
    if (key === 'cargo') revealManifest()
    if (key === 'dismiss') hideManifest()
    if (key === 'next') {
      manifest.hidden = true
      sailing = (Math.floor(sailing / voyageLength) + 1) * voyageLength + (paused ? 10 : 5.8)
      draw()
      control('next')?.focus({ preventScroll: true })
    }
  }
  root.addEventListener('click', (e) => command(e.target.closest('[data-town]')?.dataset.town), {
    signal,
  })
  root.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key === 'Escape' && !manifest.hidden) {
        e.preventDefault()
        return hideManifest()
      }
      const action = { '+': 'in', '=': 'in', '-': 'out', 0: 'center' }[e.key]
      if (action) {
        e.preventDefault()
        command(action)
      }
    },
    { signal },
  )
  document.addEventListener('visibilitychange', () => play(!paused), { signal })
  motion.addEventListener('change', () => play(!motion.matches), { signal })
  labels()
  if (!paused) buildSequence(false)
  else currentWork = null
  play(!paused)
  loadArt(model.place)
    .then((loaded) => {
      if (signal.aborted) return
      images = loaded
      draw()
      $('.townLoading').remove()
      schedule()
    })
    .catch((err) => {
      if (signal.aborted) return
      console.error(err)
      $('.townLoading').innerHTML =
        'Could not load the square. ' + button('town', 'Try again', 'small', id)
    })
  return {
    refresh(nextTasks, nextProjects) {
      tasks = nextTasks
      projects = nextProjects
      const before = model
      model = townModel(game, tasks, projects, id)
      visible = model
      const keep = model.routes.findIndex(
        (r) =>
          r.partner === route?.partner &&
          r.kind === route.kind &&
          r.from === route.from &&
          r.task === route.task &&
          r.target === route.target,
      )
      if (keep >= 0) sailing = keep * voyageLength + (sailing % voyageLength)
      else if (!manifest.hidden) hideManifest()
      labels()
      if (model.n !== before.n) {
        currentWork = null
        queue = paused ? [] : construction(model.place, model.n).filter((b) => b.at > before.n)
        start = time
      } else if (currentWork && queue.length > 1) {
        visible = { ...model, land: plots(model.place, currentWork.at), n: currentWork.at }
      }
      draw()
    },
    stop() {
      controller.abort()
      clearTimeout(speechTimer)
      cancelAnimationFrame(frame)
    },
  }
}
