import * as G from './game.mjs'
import { icon as i, coin, gem, sun } from './icons.mjs'
import { brief, turnBrief } from './brief.mjs'
import { milestone, site } from './cities.mjs'
import { homecoming, opening, cityPortrait, replaySet, playback } from './homecoming.mjs'
import { visitTown } from './town.mjs'
import { applyActivity } from './arrivals.mjs'
import { sail, steer, islands, voyage } from './voyage.mjs'
import { ocean, seaControls, chartPanel, islandPanel } from './sea.mjs'
import { animate } from './atmosphere.mjs'
import { camera, home, zoom, center } from './camera.mjs'

const $ = (s) => document.querySelector(s)
const dialog = $('#overlay'),
  stage = $('#stage')
const esc = (str) =>
  String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const button = (action, label, cls = '', id = '', title = '', other = '') =>
  `<button type="button" class="${cls}" data-act="${action}" data-id="${esc(id)}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ''} ${other}>${label}</button>`
const ib = (a, ic, title, id = '', cls = 'bare', sz = 19) => button(a, i(ic, sz), cls, id, title)
const option = (v, label, current) =>
  `<option value="${esc(v)}" ${current === v ? 'selected' : ''}>${esc(label)}</option>`
const tabs = [
  ['world', 'map', 'World map'],
  ['explore', 'compass', 'Explore'],
  ['projects', 'cities', 'Projects'],
  ['tasks', 'tasks', 'Tasks'],
  ['chronicle', 'book', 'Chronicle'],
]
const statuses = { todo: 'To do', doing: 'In progress', blocked: 'Blocked', done: 'Done' }
const sigils = ['star', 'tree', 'shield', 'branch', 'flask', 'anchor']
const colors = ['#286093', '#177257', '#a43e36', '#966024', '#663f93', '#136977']
const state = {
  page: 'world',
  stack: [],
  query: '',
  project: '',
  filter: 'open',
  scope: 'all',
  folded: matchMedia('(max-width:680px), (max-height:560px)').matches,
}
let inventory,
  game,
  version,
  tasks,
  projects,
  sorted,
  scene,
  cleanup,
  noticeTimer,
  undoGame,
  saveBlock = false,
  saving = Promise.resolve(),
  busy = false
const projectName = (id) => projects.get(id)?.name || id
const taskList = () => game.plan.map((id) => tasks.get(id)).filter(Boolean)
const slots = () => game.pins.flat()
const hash = (id) => [...id].reduce((n, c) => n + c.charCodeAt(0), 0)
function style(id) {
  const s = slots().indexOf(id)
  return s === -1 ? hash(id) % 6 : s % 6
}
const crest = (id, size = 17) =>
  `<span class="crest" style="--bg:${colors[style(id)]}">${i(sigils[style(id)], size)}</span>`
const short = (t) => {
  const names = {
    'parallax/02-start-and-reopen.md': 'Start and reopen an investigation',
    'parallax/05-inspect-runner.md': 'Connect an Inspect agent',
    'dowbench/01': 'Record candidate permissions',
  }
  if (!t.ref?.includes('first-investigation/issues/') || game.changes[t.id]?.title) return t.title
  const base = t.ref.split('/').pop()
  return names[t.project + '/' + base] || names[t.project + '/' + base.slice(0, 2)] || t.title
}
async function api(path, body) {
  const response = await fetch(
    '/api/' + path,
    body
      ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }
      : {},
  )
  if (!response.ok)
    throw new Error(
      response.status === 409
        ? 'Another window saved a newer game. Reload to use it.'
        : 'Local server returned ' + response.status,
    )
  return response.json()
}
function recalculate() {
  ;({ tasks, projects } = G.catalog(inventory, game))
  const scores = new Map([...tasks].map(([id, t]) => [id, G.rank(t, game)]))
  sorted = [...tasks.values()].sort(
    (a, b) =>
      scores.get(a.id) - scores.get(b.id) ||
      (a.due || '~').localeCompare(b.due || '~') ||
      (b.finished || 0) - (a.finished || 0),
  )
}
function save() {
  dismissNotice()
  recalculate()
  const copy = structuredClone(game)
  saving = saving
    .then(async () => {
      if (saveBlock) return
      version = (await api('save', { version, game: copy })).version
      $('#save-error').replaceChildren()
    })
    .catch((err) => {
      saveBlock = err.message.includes('Another window')
      $('#save-error').innerHTML =
        `Unsaved changes. ${esc(err.message)} ${button('export', 'Download copy', 'small')} ${button(saveBlock ? 'reload' : 'retry', saveBlock ? 'Reload' : 'Retry', 'small')}`
    })
}
function dismissNotice() {
  clearTimeout(noticeTimer)
  undoGame = null
  $('#notice').classList.remove('visible')
}
function notify(text, actions = '', prior = null) {
  dismissNotice()
  undoGame = prior
  const target = $('#notice')
  ;(dialog.open ? dialog : document.body).append(target)
  target.innerHTML = '<span>' + esc(text) + '</span>' + actions
  target.classList.add('visible')
  noticeTimer = setTimeout(dismissNotice, actions ? 9500 : 3400)
}
let audio
function chime(notes = [392, 587], length = 0.5) {
  if (!game.sound || !window.AudioContext) return
  audio ||= new AudioContext()
  if (audio.state === 'suspended') audio.resume()
  notes.forEach((f, k) => {
    const when = audio.currentTime + k * 0.095
    for (const [factor, vol] of [
      [1, 0.068],
      [2, 0.012],
      [3, 0.007],
    ]) {
      const osc = audio.createOscillator(),
        gain = audio.createGain()
      osc.frequency.value = f * factor
      gain.gain.setValueAtTime(0.0001, when)
      gain.gain.exponentialRampToValueAtTime(vol, when + 0.016)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + length)
      osc.connect(gain).connect(audio.destination)
      osc.start(when)
      osc.stop(when + length + 0.01)
    }
  })
}

let visits,
  stopFilm,
  town,
  period = 'visit'
let watch = { events: [], errors: [] }
let pendingLandfalls = []
let polling = false
let nextPoll, appliedCheck

function activityText() {
  if (!watch.enabled) return 'Background checks off'
  if (watch.paused) return 'GitHub paused'
  if (watch.running) return 'Checking GitHub…'
  if (watch.errors.length) return 'GitHub needs attention'
  if (!watch.checked) return 'Connecting to GitHub…'
  return (
    'Synced ' + new Date(watch.checked).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  )
}

function watchControls() {
  lastCount = game.history.length
  const automatic = G.earned(game).filter((e) => e.origin)
  const merges = automatic.filter((e) => e.origin === 'pr').length
  const cleared = new Set(automatic.flatMap((e) => e.links || [])).size
  return `<div class="watchBox"><h3>${i('branch', 17)} GitHub ${watch.viewer ? '· ' + esc(watch.viewer) : ''}</h3>
 <div class="subtle">${esc(activityText())} · ${merges} merged · ${automatic.length - merges} closed${cleared ? ' · ' + cleared + ' tickets cleared' : ''}</div>
 ${watch.errors.length ? `<p class="due">${esc(watch.errors[0].slice(0, 200))}</p>` : ''}
 ${watch.enabled ? row(watch.paused ? '' : button('watch', 'Check now', 'small', 'check', '', watch.running ? 'disabled' : ''), button('watch', watch.paused ? 'Resume' : 'Pause', 'small', watch.paused ? 'resume' : 'pause')) : ''}</div>`
}

// The server keeps a durable activity journal. Materialize it on load and
// during play. A background read never races the user's versioned saves.
function collect() {
  appliedCheck = watch.checked
  const before = Object.keys(game.arrivals || {}).length
  const newTickets = watch.tickets?.some((t) => game.changes[t.id]?.mergedPR !== t.pr)
  const earned = applyActivity(game, inventory, watch.events, watch.tickets)
  const found = sail(game)
  pendingLandfalls.push(...found)
  return {
    earned,
    found,
    changed:
      newTickets || found.length || earned.length || before !== Object.keys(game.arrivals || {}).length,
  }
}

async function poll(action) {
  if (polling && !action) return
  const priorStatus = activityText()
  const ticket = ++pollSerial
  polling = true
  clearTimeout(nextPoll)
  try {
    const data = await api('activity', action ? { action } : undefined)
    if (ticket !== pollSerial) return
    watch = data
    if (action && action !== 'pause' && !watch.paused) watch.running = true
    // Keep active editors, undo snapshots and review forms intact.
    const editing = dialog.open && !['settings', 'chronicle', 'town'].includes(state.page)
    if (
      !document.hidden &&
      watch.checked !== appliedCheck &&
      !editing &&
      !undoGame &&
      !busy &&
      !saveBlock
    ) {
      const { earned, found, changed } = collect()
      if (changed) {
        recalculate()
        renderWorld()
        town?.refresh(tasks, projects)
        if (earned.length) {
          chime([392, 523, 659, 784])
          const text =
            earned.length === 1
              ? newLandmark(earned[0].project) ||
                projectName(earned[0].project) + ' · ' + earned[0].title
              : earned.length + ' GitHub completions'
          notify(
            text + ' · +' + earned.reduce((s, e) => s + e.gold, 0) + ' gold',
            button('chronicle', 'View', 'small'),
          )
        }
        if (found.length) announce(found)
      }
    }
    if (action && !watch.running) notify(activityText())
  } catch {
    watch = {
      ...watch,
      running: false,
      errors: ['Could not reach the local GitHub watch. Retrying automatically.'],
    }
  } finally {
    if (ticket === pollSerial) {
      polling = false
      if (
        dialog.open &&
        ['settings', 'chronicle'].includes(state.page) &&
        (action || priorStatus !== activityText() || lastCount !== game.history.length)
      ) {
        if (state.page === 'chronicle' && lastCount !== game.history.length) {
          const pos = $('.content').scrollTop
          chronicle()
          $('.content').scrollTop = pos
        } else {
          const box = $('.watchBox')
          if (box) {
            const focus = box.contains(document.activeElement) ? document.activeElement.dataset.id : ''
            box.outerHTML = watchControls()
            if (focus) $('.watchBox .row button:not(:disabled)')?.focus({ preventScroll: true })
          }
        }
      }
      const badge = $('.watchLink')
      if (badge && (action || priorStatus !== activityText())) badge.outerHTML = watchLink()
      nextPoll = setTimeout(() => poll(), watch.running ? 2500 : 20000)
    }
  }
}
let pollSerial = 0,
  lastCount = 0

function watchLink() {
  const count = G.earned(game).filter((e) => e.origin).length
  const paused = watch.paused || !watch.enabled,
    warn = watch.errors.length > 0
  const name = warn
    ? 'Check sync'
    : paused
      ? 'Paused'
      : watch.running
        ? 'Syncing…'
        : count
          ? count + ' from GitHub'
          : 'GitHub'
  return button(
    'chronicle',
    `<b class="lamp ${paused ? 'off' : warn ? 'warn' : ''}"></b><span>${name}</span>`,
    'watchLink frame',
    '',
    activityText() + ' · View Chronicle',
  )
}

function announce(found) {
  chime([392, 523, 659, 784, 1047], 1.1)
  notify(
    found.length === 1 ? 'Landfall at ' + islands[found[0]].name : found.length + ' islands discovered',
    state.sea ? button('island', 'Visit', 'small', found[0]) : button('explore', 'Explore', 'small'),
  )
}

function switchSea(show) {
  state.sea = show
  if (location.hash === '#explore' || show)
    history.replaceState(null, '', show ? '#explore' : location.pathname + location.search)
  state.routes = false
  go('world')
  renderWorld()
}

function shipCenter() {
  const vessel = $('.vessel')
  if (vessel) center([parseFloat(vessel.style.left)])
}

function seaWorld() {
  const entering = scene !== 'sea'
  if (entering) {
    cleanup?.()
    stage.innerHTML =
      '<img draggable="false" src="art/isles.webp" alt=""><canvas aria-hidden="true"></canvas><div id="ocean"></div>'
    cleanup = animate(stage.querySelector('canvas'), 3, 0)
    scene = 'sea'
  }
  const previous = $('.vessel')
  $('#ocean').innerHTML = ocean(game, button, pendingLandfalls)
  if (previous && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const vessel = $('.vessel')
    const point = (node) => ({ left: node.style.left, top: node.style.top })
    vessel.animate([point(previous), point(vessel)], { duration: 1200, easing: 'ease-in-out' })
  }
  $('#hud').innerHTML = seaControls(game, button, ib) + opening(visits.recent(game), button, 'atPort')
  if (pendingLandfalls.length && !entering) center([islands[pendingLandfalls.at(-1)].x])
  else if (entering) shipCenter()
  pendingLandfalls = []
  renderTimer()
}

function renderTop() {
  const current = state.sea && state.page === 'world' ? 'explore' : state.page
  const tab = tabs.find((t) => t[0] === current) || tabs[0]
  if (!game.timer) document.title = 'Meridian · ' + tab[2]
  $('#top').innerHTML = `
   ${button('world', '<img width="49" height="49" src="art/compass.svg" alt=""><span>Meridian</span>', 'brand', '', 'Meridian home')}
   <nav>${tabs.map(([key, ic, title]) => button(key, i(ic, 19) + '<span>' + title + '</span>', tab[0] === key ? 'active' : '', '', title)).join('')}</nav>
   <div class="tools">${button('new', i('plus', 17) + '<span>New task</span>', 'new', '', 'New task')}
   ${ib('sound', game.sound ? 'sound' : 'mute', game.sound ? 'Mute sound' : 'Enable sound')}
   ${ib('settings', 'settings', 'Settings and guide')}</div>`
}

function routes() {
  const list = []
  for (const t of sorted.filter(active)) {
    for (const dep of t.waiting) {
      const from = tasks.get(dep)
      if (from && from.project !== t.project) list.push([from, t])
    }
  }
  return list
}

function routeMap(next) {
  const pins = game.pins[game.region]
  const sites = G.maps[game.region].sites
  const paths = new Set()
  for (const [from, to] of routes()) {
    if (!state.routes && (from !== next || !next?.unlocks.includes(to.id))) continue
    const a = pins.indexOf(from.project),
      b = pins.indexOf(to.project)
    if (a < 0 || b < 0) continue
    const [[x, y], [u, v]] = [sites[a], sites[b]]
    const arc = `M${x * 10} ${y * 6} Q${(x + u) * 5} ${(y + v) * 3 + (a < b ? -80 : 80)} ${u * 10} ${v * 6}`
    paths.add(`<path d="${arc}" class="base"/><path d="${arc}" class="trail"/>`)
  }
  if (!paths.size && !state.routes) return ''
  return `<svg class="lines ${state.routes ? '' : 'preview'}"  aria-hidden="true" viewBox="0 0 1000 600" preserveAspectRatio="none">${[...paths].join('')}</svg>`
}

function routePage() {
  const links = routes()
  page(
    'Project routes',
    `<p>Each route begins at a prerequisite and ends at the task waiting for it. Select either task to inspect its requirements.</p>
    ${
      links
        .map(([a, b]) => `<div class="routePair">${routeEnd(a)}${i('arrow', 17)}${routeEnd(b)}</div>`)
        .join('') ||
      empty(
        'No open links between projects. Edit a task and choose a prerequisite from another project.',
      )
    }`,
    'wide',
    'Across all regions · ' + links.length + ' dependencies',
  )
}

function routeEnd(t) {
  return button(
    'task',
    crest(t.project) +
      `<div><small>${esc(projectName(t.project))} · ${statuses[t.status]}</small>${esc(t.title)}</div>`,
    'tasktitle',
    t.id,
  )
}

function focusButton(t, cls = 'secondary') {
  return game.timer?.id === t.id
    ? button('stop', i('clock', 16) + 'Stop focus', cls)
    : button('focus', i('clock', 16) + 'Focus 25 min', cls, t.id)
}
const copyButton = (t) => button('copy', i('copy', 16) + 'Copy brief', 'secondary', t.id)

function turnPanel(plan, next) {
  const done = plan.filter((t) => t.status === 'done').length
  const ideas = G.suggest(game, tasks, 3 - plan.length)
  const lead = next || ideas[0]
  const rows = [...plan, ...ideas]
    .map((t) => {
      const idea = !game.plan.includes(t.id)
      const locked = t.status === 'blocked'
      const finished = t.status === 'done'
      const name = projectName(t.project)
      const featured = t === lead
      const completedChecks = t.checklist?.filter((c) => c.done).length
      const reason = completedChecks
        ? completedChecks + ' / ' + t.checklist.length + ' checks'
        : G.reason(t, game)
      const action = idea ? 'Add to turn' : locked ? 'See blockers' : finished ? 'Reopen' : 'Complete'
      const check = button(
        idea ? 'plan' : 'toggle',
        idea ? i('plus', 15) : locked ? i('lock', 13) : finished ? i('check', 14) : '',
        'box',
        t.id,
        action + ' · ' + t.title,
      )
      const title = button(
        'task',
        `<span>${esc(short(t))}</span>${crest(t.project, 14)}`,
        'listed',
        t.id,
        name + ' · ' + t.title,
      )
      const payout = featured && !idea ? G.reward(game, t) : 0
      if (!featured) return `<div class="order ${idea ? 'idea' : t.status}">${check}${title}</div>`
      return `<div class="lead">
      <div class="why">${payout ? '<b>+' + payout + coin + '</b>' : ''}${idea ? 'Suggested · ' : ''}${esc(name)} <span>◆</span> ${esc(reason)}</div>
      <div class="order">${idea ? '' : check}${title}</div>
      <div class="quick">${
        idea
          ? button('plan', i('plus', 15) + 'Add to turn', 'gold', t.id) +
            button('pick', 'Browse tasks', 'secondary')
          : focusButton(t, 'gold') + copyButton(t)
      }</div>
    </div>`
    })
    .join('')
  return `<aside class="plan frame ${state.folded ? 'folded' : ''}">
    <div class="planhead">
      ${button('fold', '<img src="art/guide.webp" alt=""><strong>This turn</strong><small>' + done + ' / 3</small>' + i(state.folded ? 'up' : 'down', 16), 'fold', '', 'Toggle turn plan', 'aria-expanded="' + !state.folded + '"')}
      ${plan.some(active) ? ib('copy-plan', 'copy', 'Copy turn brief', '', 'bare', 16) : ''}
      ${ib('edit-plan', 'edit', 'Edit turn plan', '', 'bare', 16)}
    </div>
    <div class="orders">${rows}
    ${!lead && plan.length < 3 ? button('pick', i('plus', 17) + 'Choose a task', 'empty') : ''}
    ${done === 3 ? button('review', i('crown', 17) + 'Plan complete · Review turn' + i('right', 15), 'victory') : ''}
    </div>
  </aside>`
}

function construction(region) {
  const n = G.wonders.findIndex((_, k) => !game.built.includes(region * 3 + k))
  const w = G.wonders[n]
  if (!w)
    return button('build', i('crown', 19) + '<span>Wonders</span>', 'resource craft', '', 'View wonders')
  const left = w.cost - game.gold
  const hint = left > 0 ? left + ' gold to go' : 'Ready to build'
  return button(
    'build',
    `<span class="sprite sprite${n}"></span> <span class="milestone">${w.name}<small>${hint}</small></span>${i('hammer', 18)}`,
    'resource craft' + (left <= 0 ? ' affordable' : ''),
    '',
    'Build wonders · ' + w.name + ' · ' + hint,
  )
}

function renderWorld(remember = true) {
  renderTop()
  if (remember && !dialog.open) visits.remember(game)
  $('#world').classList.toggle('atSea', !!state.sea)
  if (state.sea) return seaWorld()
  const region = game.region,
    map = G.maps[region],
    idx = G.season(game)
  const key = region + ':' + idx
  if (scene !== key) {
    cleanup?.()
    stage.innerHTML = `<img draggable="false" src="art/${map.art}.webp" alt=""><div id="growth" aria-hidden="true"></div><div class="light season${idx}"></div><div id="landmarks"></div><canvas aria-hidden="true"></canvas><div id="towns"></div>`
    cleanup = animate(stage.querySelector('canvas'), region, idx)
    if (scene?.[0] !== key[0]) home()
    scene = key
  }
  const gains = visits.recent(game)
  const art = visits.map(game)
  if ($('#growth').innerHTML !== art) $('#growth').innerHTML = art
  $('#landmarks').innerHTML = map.plots
    .map(([x, y], s) =>
      game.built.includes(region * 3 + s)
        ? button(
            'build',
            '<span class="sprite sprite' + s + '"></span>',
            'built',
            '',
            G.wonders[s].name,
            `style="left:${x}%;top:${y}%"`,
          )
        : '',
    )
    .join('')
  const plan = taskList(),
    next = G.nextMove(game, tasks)
  $('#towns').innerHTML = game.pins[region]
    .map((id, s) => {
      const [x, y] = map.sites[s],
        p = projects.get(id)
      const open = sorted.filter((t) => t.project === id && !t.archived && t.status !== 'done')
      const lvl = G.level(game, id)
      const added = gains.find((r) => r.project === id)?.events.length || 0
      const available = open.filter((t) => t.status !== 'blocked' && !t.missing)
      const label = p
        ? `${p.name} · ${open.length} open tasks · Level ${lvl}${added ? ' · ' + added + ' new' : ''}`
        : 'Choose a project'
      const lead = next?.project === id
      const peek = p
        ? `<span class="peek"><b>Level ${lvl} · ${available.length} ready · ${open.filter((t) => t.status === 'blocked').length} blocked</b>${available.length ? '<span>' + esc(short(available[0])) + '</span>' : ''}</span>`
        : ''
      return `<div class="site slot${s} ${lead ? 'inPlay' : ''}" style="left:${x}%;top:${y}%;--tint:${colors[s]}">
      ${p ? button('town', '<span>' + i('search', 15) + ' Visit city</span>', 'hit', id, 'Visit ' + p.name) : ''}
      ${button(
        p ? 'city' : 'choose',
        `${peek}${p ? '' : '<span class="hit"></span>'}<span class="plate">${p ? crest(id, 22) : i('plus')}
      <strong>${p ? esc(p.name) : 'Settle'}</strong>${p ? `<span class="count">${open.length}</span>` : ''}</span>
      ${lvl > 1 || added ? `<span class="cityLevel">${i('crown', 13)} ${lvl}${added ? `<b title="New completions">+${added}</b>` : ''}</span>` : ''}`,
        'city',
        p ? id : s,
        '',
        'aria-label="' + esc(label) + '"',
      )}
    </div>`
    })
    .join('')
  $('#towns').insertAdjacentHTML('afterbegin', routeMap(next))
  const { target, missing, log } = voyage(game)
  const signal = target
    ? missing + ' league' + (missing === 1 ? '' : 's') + ' to landfall'
    : 'Sea charted'
  $('#hud').innerHTML = `
    <div class="region frame">
      ${ib('prev', 'left', 'Previous region')}${button('regions', i('map', 18) + esc(map.name), 'mapTitle', '', 'Choose region · ' + map.name)}${ib('next', 'right', 'Next region')}
    </div>
    <div class="economy frame">
      ${button('build', coin + '<b>' + game.gold + '</b>', 'resource', '', 'Gold · Build wonders')}
      ${button('chronicle', gem + '<b>' + G.earned(game).length + '</b>', 'resource', '', 'Renown · Unique tasks completed')}
      ${construction(region)}
    </div>
    <div class="camera frame">
       ${ib('zoomIn', 'plus', 'Zoom in')}${ib('zoomOut', 'minus', 'Zoom out')}${ib('home', 'target', 'Recenter map')}
       ${ib('full', document.fullscreenElement ? 'collapse' : 'expand', 'Toggle full screen')}
    </div>
    ${turnPanel(plan, next)}
    ${opening(gains, button) || watchLink()}
    ${button('explore', `<img draggable="false" src="art/caravel.webp" alt=""><span>${log.length ? 'Voyage · ' + log.length + '/6' : 'Set sail'}<small>${signal}</small></span>${i('right', 15)}`, 'voyageLink frame', '', 'Explore the Veiled Sea · ' + signal)}
    <div class="turnDock">
      <div class="season">Turn ${game.turn} <span>◆</span> ${G.seasons[idx]}</div>
      ${button('review', `<span class="medal">${sun()}</span>End turn ${i('right', 20)}`, 'endturn')}
    </div>
    ${button('routes', i('branch', 17) + '<span>Routes</span>', 'routes frame', '', 'Toggle project routes', 'aria-pressed="' + !!state.routes + '"')}
    ${state.routes ? button('route-list', i('branch', 17) + 'Inspect project links · ' + routes().length + i('right', 16), 'routeList frame') : ''}
    ${ib('guide', 'help', 'How to play', '', 'guide', 21)}
  `
  renderTimer()
}
function renderTimer() {
  const t = game.timer
  $('#focusbar').innerHTML = t
    ? `<div class="frame">${button('task', i('clock', 17) + `<b id="time"></b><span>${esc(tasks.get(t.id)?.title || 'Focus')}</span>`, 'timer', t.id)}${ib('stop', 'cross', 'Stop focus session')}</div>`
    : ''
  showTime()
}
function showTime() {
  if (!game?.timer || !$('#time')) return
  const s = Math.max(0, Math.ceil((game.timer.until - Date.now()) / 1000))
  $('#time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  document.title = $('#time').textContent + ' · ' + (tasks.get(game.timer.id)?.title || 'Meridian')
  if (!s) {
    const t = tasks.get(game.timer.id)
    G.record(game, 'focus', t?.title || 'Focus', { project: t?.project, task: t?.id })
    game.timer = null
    save()
    renderWorld()
    chime([392, 523, 659, 784], 1)
    notify('25 minutes of focus complete. Take a break.')
  }
}
setInterval(showTime, 1000)

function locationOf(id) {
  const idx = slots().indexOf(id)
  return idx < 0 ? '' : G.maps[Math.floor(idx / 6)].name
}
function options(current, all = false) {
  const list = [...projects.values()].sort(
    (a, b) => Number(!!locationOf(b.id)) - Number(!!locationOf(a.id)) || a.name.localeCompare(b.name),
  )
  return (
    (all ? option('', 'All projects', current) : '') +
    list.map((p) => option(p.id, p.name, current)).join('')
  )
}
const field = (label, input) => `<label>${label}${input}</label>`
const entry = (label, name, value = '', other = '') =>
  field(label, `<input name="${name}" value="${esc(value)}" ${other}>`)
const pick = (name, list, current) =>
  `<select name="${name}">${Object.entries(list)
    .map(([k, v]) => option(k, v, current))
    .join('')}</select>`
const chip = (text) => `<span class="chip">${esc(text)}</span>`
const empty = (text) => `<p class="blank">${esc(text)}</p>`
const row = (...cells) => `<div class="row">${cells.join('')}</div>`
const submit = (text) => `<button class="gold" type="submit">${text}</button>`
const form = (type, content, id = '') =>
  `<form data-form="${type}" data-id="${esc(id)}">${content}</form>`
const queryBox = (placeholder) =>
  `<label class="query">${i('search', 18)}<input id="search" type="search" aria-label="${placeholder}" placeholder="${placeholder}" value="${esc(state.query)}" autocomplete="off"></label>`
const found = (values) => {
  const haystack = values.join(' ').toLowerCase()
  return state.query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word))
}
const sourceLink = (t) =>
  t.source === 'github' && /^https:\/\/github\.com\//.test(t.url)
    ? `<a class="link" href="${esc(t.url)}" target="_blank" rel="noreferrer">GitHub ${esc(t.ref)} ${i('out', 14)}</a>`
    : esc(t.ref || 'Meridian')
const projectLink = (p) =>
  p.repo
    ? `<a href="https://github.com/${esc(p.repo)}" rel="noreferrer" target="_blank">${esc(p.repo)} ${i('out', 14)}</a>`
    : ''
function page(title, body, cls = '', eyebrow = 'Meridian', heading = '') {
  document.body.append($('#notice'), $('#save-error'))
  dialog.className = cls
  const banner =
    heading ||
    `${state.stack.length ? ib('back', 'left', 'Back') : ''}
    <div><div class="kicker">${esc(eyebrow)}</div><h1 id="heading">${esc(title)}</h1></div>
    ${ib('close', 'cross', 'Close')}`
  dialog.innerHTML = `<div class="inner"><div class="heading">${banner}</div><section class="content">${body}</section></div>`
  dialog.querySelector('.inner').prepend($('#save-error'))
  if (!dialog.open) dialog.showModal()
}
function go(key, id = '', reset = false) {
  dismissNotice()
  if (reset || key === 'world') state.stack = []
  else if (state.page !== 'world') {
    const { page, id, query, filter, scope, project } = state
    state.stack.push({ page, id, query, filter, scope, project, scroll: $('.content')?.scrollTop })
  }
  Object.assign(state, {
    page: key,
    id,
    query: '',
    filter: key === 'pick' ? 'ready' : 'open',
    project: key === 'tasks' ? id : '',
    scope: 'all',
  })
  show()
  if (
    ['projects', 'tasks', 'pick', 'choose', 'city'].includes(key) &&
    window.innerWidth > 700 &&
    key !== 'city'
  )
    $('#search')?.focus()
  else dialog.querySelector('[autofocus]')?.focus()
}
function back() {
  dismissNotice()
  const prior = state.stack.pop()
  if (!prior) return go('world')
  Object.assign(state, prior)
  show()
  $('.content').scrollTop = prior.scroll || 0
}
function show() {
  stopFilm?.()
  stopFilm = null
  const { page: key, id } = state
  if (town) {
    town.stop()
    town = null
    if (key !== 'town') {
      cleanup = animate(
        stage.querySelector('canvas'),
        state.sea ? 3 : game.region,
        state.sea ? 0 : G.season(game),
      )
      if (location.hash.startsWith('#city/'))
        history.replaceState(null, '', state.sea ? '#explore' : location.pathname + location.search)
    }
  }
  renderTop()
  if (key === 'town') {
    if (!projects.has(id)) return go('world')
    cleanup?.()
    cleanup = null
    const marker = [...document.querySelectorAll('.site .city')].find((el) => el.dataset.id === id)
    const box = marker?.getBoundingClientRect()
    dialog.style.setProperty(
      '--entrance',
      box ? box.left + box.width / 2 + 'px ' + box.top + 'px' : '50% 50%',
    )
    history.replaceState(null, '', '#city/' + encodeURIComponent(id))
    town = visitTown({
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
      back: state.stack.length > 0,
      atSea: state.sea,
    })
    return
  }
  if (key === 'world') {
    document.body.append($('#notice'), $('#save-error'))
    dialog.close()
    visits.remember(game)
    if (watch.checked !== appliedCheck && !polling) poll()
    return
  }
  if (key === 'growth') {
    const rows = replaySet(game, period, visits.recent(game))
    if (!rows.length) return go('world')
    if (!rows.some((r) => r.project === id)) state.id = rows[0].project
    stopFilm = playback({
      game,
      rows,
      project: state.id,
      period,
      recent: visits.recent(game),
      page,
      button,
      esc,
      projectName,
      tasks,
      chime,
    })
    return
  }
  if (key === 'released') {
    const list = sorted.filter(
      (t) => active(t) && t.status !== 'blocked' && (t.dependency === id || t.blockedBy?.includes(id)),
    )
    return page(
      'Newly unlocked',
      list.map((t) => taskRow(t)).join('') || empty('All caught up.'),
      'detail',
      'After ' + short(tasks.get(id)),
    )
  }
  if (key === 'chart')
    return page(
      'The Veiled Sea',
      chartPanel(game, button),
      'detail',
      'Expedition · ' + voyage(game).log.length + ' of 6 discovered',
    )
  if (key === 'island') {
    const [title, body, kicker] = islandPanel(game, +id, button)
    return page(title, body, '', kicker)
  }
  if (key === 'route-list') return routePage()
  if (key === 'projects' || key === 'choose') return projectPage(key)
  if (key === 'tasks' || key === 'pick' || key === 'city') return listPage(key, id)
  if (key === 'task') return taskPage(tasks.get(id))
  if (key === 'edit' || key === 'new') return taskForm(key === 'edit' ? tasks.get(id) : null, id)
  if (key === 'regions' || key === 'pin') return regionPage(key, id)
  if (key === 'new-project')
    return page(
      'Found a city',
      form(
        key,
        entry('Project name', 'name', '', 'required autofocus maxlength="65"') +
          entry('What would success look like?', 'goal', '', 'maxlength="240"') +
          '<p>Create a personal project in Meridian. You can place it on any map.</p>' +
          submit('Create project'),
      ),
    )
  if (key === 'chronicle') return chronicle()
  if (key === 'build') return buildPage()
  if (key === 'review') return turnPage()
  if (key === 'settings' || key === 'guide') return settings(key)
  if (key === 'edit-plan' || key === 'swap') return planPage(key, id)
}
const active = (t) => !t.archived && t.status !== 'done'
function projectPage(key) {
  const scopes = {
    all: 'All projects',
    ai4r: 'ai4r',
    pinned: 'On the map',
    active: 'With open tasks',
    personal: 'Personal',
  }
  page(
    key === 'choose' ? 'Settle a project' : 'Projects',
    row(
      queryBox('Search projects'),
      pick('scope', scopes, state.scope),
      button('new-project', i('plus', 16) + 'New project', 'gold'),
    ) + '<div id="result"></div>',
    'wide',
    projects.size + ' projects · ' + slots().filter(Boolean).length + ' mapped',
  )
  results()
}
function projectCards() {
  const stats = new Map()
  for (const t of sorted.filter(active)) {
    const count = stats.get(t.project) || { open: 0, blocked: 0 }
    count.open++
    if (t.status === 'blocked') count.blocked++
    stats.set(t.project, count)
  }
  const list = [...projects.values()].filter(
    (p) =>
      found([p.name, p.path, p.repo, p.goal]) &&
      {
        all: true,
        ai4r: p.group === 'ai4r',
        pinned: !!locationOf(p.id),
        active: stats.has(p.id),
        personal: p.group === 'Personal',
      }[state.scope],
  )
  const rank = (id) => (locationOf(id) ? slots().indexOf(id) : stats.has(id) ? 19 : 20)
  list.sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name))
  return (
    `<div class="cards">${list
      .map((p) => {
        const stat = stats.get(p.id),
          place = locationOf(p.id)
        return button(
          state.page === 'choose' ? 'settle' : 'city',
          crest(p.id, 19) +
            `<div><h3>${esc(p.name)}</h3><span>${esc(place || p.group)} · ${stat?.open || 0} open${stat?.blocked ? ' · ' + stat.blocked + ' blocked' : ''}</span></div>${i('right', 16)}`,
          'card',
          p.id,
        )
      })
      .join('')}</div>` + (list.length ? '' : empty('No matching projects.'))
  )
}
function listPage(key, id) {
  const isCity = key === 'city',
    p = projects.get(id)
  const list = sorted.filter((t) => !isCity || t.project === id)
  const queued = list.filter(active)
  const filters = {
    open: 'Open',
    ready: 'Ready',
    leverage: 'Unlocks work',
    plan: 'This turn',
    doing: 'In progress',
    due: 'Due now',
    blocked: 'Blocked',
    agent: 'Agent-ready',
    done: 'Completed',
    archive: 'Archived',
  }
  const toolbar = row(
    queryBox(key === 'tasks' ? 'Find a task or project' : 'Search tasks'),
    pick('filter', filters, state.filter),
    isCity
      ? ''
      : `<select name="project" aria-label="Project filter">${options(state.project, true)}</select>`,
    isCity ? '' : button('new', i('plus', 16) + 'New task', 'gold', state.project),
  )
  const synopsis = isCity
    ? `${cityPortrait(game, id, button)}
    ${button('town', i('search', 17) + ' Visit city ' + i('right', 15), 'visitCity', id, 'Visit ' + p.name)}
    <div class="profile">
    ${crest(id, 27)}<div><strong>Level ${G.level(game, id)}</strong>
    <span>${3 - (G.earned(game).filter((e) => e.project === id).length % 3)} to next level · ${queued.length} open · ${queued.filter((t) => t.status === 'blocked').length} blocked</span></div>
    ${ib('pin', 'pin', 'Place on map', id)}</div>
    ${p.goal ? `<p>${esc(p.goal)}</p>` : ''}
    ${p.path || p.repo ? `<details class="extras"><summary>${esc(p.path || p.repo)} ${p.branch ? ' · ' + esc(p.branch) : ''}</summary><div class="subtle projectpath">${projectLink(p)}</div>${syncInfo(p)}</details>` : ''}
    ${row(button('new', i('plus', 16) + 'New task', 'gold', id), p.repo ? button('sync', i('repeat', 16) + (busy ? 'Refreshing…' : 'Refresh issues'), 'secondary', id) : '', locationOf(id) ? ib('locate', 'map', 'Find on map', id) : '')}
    `
    : ''
  page(
    isCity ? p.name : key === 'pick' ? 'Choose a task' : 'Tasks',
    synopsis + toolbar + '<div id="result"></div>',
    isCity ? 'side' : 'wide',
    isCity
      ? locationOf(id) || p.group
      : queued.length + ' open · ' + queued.filter((t) => t.status === 'blocked').length + ' blocked',
  )
  results()
}
function matches(t) {
  const s = t.status
  if (
    (state.page === 'city' && t.project !== state.id) ||
    (state.project && t.project !== state.project)
  )
    return false
  if (
    !found([
      t.title,
      t.notes,
      t.ref,
      projectName(t.project),
      projects.get(t.project)?.group,
      t.role,
      t.memo,
    ])
  )
    return false
  if (state.filter === 'archive') return !!t.archived
  if (t.archived) return false
  const ready = s === 'todo' || s === 'doing'
  return {
    open: s !== 'done',
    ready,
    leverage: ready && t.unlocks.length > 0,
    plan: game.plan.includes(t.id),
    doing: s === 'doing',
    due: s !== 'done' && t.due && t.due <= G.today(),
    blocked: s === 'blocked',
    agent: ready && t.role === 'ready-for-agent',
    done: s === 'done',
  }[state.filter]
}
function results() {
  const result = $('#result')
  if (!result) return
  if (['projects', 'choose'].includes(state.page)) {
    result.innerHTML = projectCards()
    return
  }
  const list = sorted.filter(matches)
  const term = state.query.trim().toLowerCase()
  const cities =
    state.page === 'tasks' && !state.project && term
      ? [...projects.values()]
          .filter((p) => found([p.name, p.group]))
          .sort((a, b) => Number(b.name.toLowerCase() === term) - Number(a.name.toLowerCase() === term))
          .slice(0, 4)
          .map((p) => button('city', crest(p.id, 14) + esc(p.name), 'small', p.id))
          .join('')
      : ''
  result.innerHTML =
    (cities ? '<div class="matches">' + cities + '</div>' : '') +
    `<div class="listhead">${list.length} ${list.length === 1 ? 'task' : 'tasks'}
    ${button('edit-plan', i('flag', 14) + ' Turn plan · ' + game.plan.length + '/3', 'text')}</div>` +
    (list.map((t) => taskRow(t, state.page === 'pick')).join('') ||
      empty('No tasks here. Change the filters or add a task.'))
}
function taskRow(t, picking = false) {
  const planned = game.plan.includes(t.id),
    done = t.status === 'done',
    locked = t.status === 'blocked'
  return `<div class="taskrow ${t.status}">
    ${
      t.archived
        ? ib('restore', 'repeat', 'Restore', t.id)
        : button(
            'toggle',
            done ? i('check', 14) : locked ? i('lock', 14) : '',
            'box',
            t.id,
            done ? 'Reopen task' : locked ? 'See blockers' : 'Mark complete',
          )
    }
    ${button(
      'task',
      `<strong>${esc(t.title)}</strong><small>
      ${state.page === 'city' ? '' : esc(projectName(t.project)) + ' · '}
      ${esc(statuses[t.status])}${t.priority === 'high' ? ' · High priority' : ''}
      ${t.due ? `<span class="${t.due <= G.today() && !done ? 'due' : ''}"> · ${esc(t.due)}</span>` : ''}
      ${t.source === 'github' ? ' · ' + esc(t.ref) : t.source === 'local' ? ' · ' + esc(t.ref.split('/')[1]) : ''}
      ${t.role === 'ready-for-agent' && !locked && !done ? ' · Agent-ready' : ''}${t.unlocks.length ? ' · Unlocks ' + t.unlocks.length : ''}${t.missing ? ' · Saved copy' : ''}
    </small>`,
      'tasktitle',
      t.id,
    )}
    ${done || locked || t.archived ? '' : button(planned ? 'unplan' : 'plan', i(planned ? 'flag' : 'plus', 16) + (picking && !planned ? ' Pick' : ''), 'slotbutton ' + (planned ? 'chosen' : ''), t.id, planned ? 'Remove from turn' : 'Add to turn')}
  </div>`
}
function planPage(key, id) {
  const swap = key === 'swap'
  const rows = taskList()
    .map(
      (t, k) => `<div class="taskrow">
    ${crest(t.project)}${button('task', `<strong>${esc(t.title)}</strong><small>${esc(projectName(t.project))} · ${statuses[t.status]}</small>`, 'tasktitle', t.id)}
    ${swap ? button('replace', 'Replace', 'small', t.id) : (k ? ib('raise', 'up', 'Move up', t.id) : '') + ib('unplan', 'cross', 'Remove from turn', t.id)}
    </div>`,
    )
    .join('')
  page(
    swap ? 'Choose a task to swap' : 'Turn plan',
    `<p>${swap ? 'Make room for “' + esc(tasks.get(id).title) + '”. The task you replace stays in your list.' : 'Choose up to three tasks. Each earns 15 gold the first time you complete it.'}</p>${rows}
    ${game.plan.length < 3 ? row(button('pick', i('plus', 16) + 'Choose a task', 'gold'), button('suggest', 'Fill open slots', 'secondary')) : ''}
    ${!swap ? row(button('tasks', 'All tasks', 'text'), button('close', 'Back to map', 'text')) : ''}`,
    '',
    'Turn ' + game.turn + ' · ' + game.plan.length + '/3',
  )
}

function taskPage(t) {
  if (!t) return back()
  const done = t.status === 'done',
    locked = t.status === 'blocked',
    planned = game.plan.includes(t.id)
  const links = t.waiting.map((id) => tasks.get(id)).filter(Boolean)
  const gate = G.externalGate(t, tasks)
  const reason = gate && gate !== t.clearance ? gate : links.length ? '' : 'Manual review'
  const details = `<div class="meta">${chip(statuses[t.status])}${chip(t.priority || 'Normal priority')}${t.role ? chip(t.role) : ''}${t.due ? chip('Due ' + t.due) : ''}${planned ? chip('This turn') : ''}</div>
    <div class="subtle path">${sourceLink(t)}${t.mergedPR && projects.get(t.project)?.repo ? ` · <a href="https://github.com/${esc(projects.get(t.project).repo)}/pull/${esc(t.mergedPR)}" target="_blank" rel="noreferrer">Merged #${esc(t.mergedPR)} ${i('out', 14)}</a>` : ''}${t.missing ? ' · Saved copy, no longer in the current import' : ''}</div>
    ${locked ? `<div class="warning">${i('lock', 15)} Waiting for<br>${esc(reason)}${links.map((x) => button('task', esc(projectName(x.project) + ' · ' + x.title), 'text dependency', x.id)).join('')}</div>` : ''}
    ${
      t.archived
        ? button('restore', 'Restore task', 'gold', t.id)
        : row(
            locked
              ? links.length
                ? ''
                : button('clear', 'Confirm prerequisites met', 'secondary', t.id)
              : button(
                  'toggle',
                  done
                    ? 'Reopen task'
                    : i('check', 16) +
                        'Complete' +
                        (G.reward(game, t) ? ' · +' + G.reward(game, t) + ' gold' : ''),
                  'gold',
                  t.id,
                ),
            done || locked
              ? ''
              : button(
                  planned ? 'unplan' : 'plan',
                  i('flag', 16) + (planned ? 'Remove from turn' : 'Add to turn'),
                  'secondary',
                  t.id,
                ),
            button('edit', i('edit', 15) + 'Edit', 'secondary', t.id),
          )
    }
    ${row(copyButton(t), locked || done || t.archived ? '' : focusButton(t), button('city', 'Go to project', 'text', t.project))}
    ${t.unlocks.length ? `<details class="unlocks"><summary>Opens up ${t.unlocks.length} ${t.unlocks.length === 1 ? 'task' : 'tasks'}</summary>${t.unlocks.map((id) => button('task', esc(projectName(tasks.get(id).project) + ' · ' + tasks.get(id).title), 'text dependency', id)).join('')}</details>` : ''}
    ${t.notes ? `<p class="notes">${esc(t.notes)}</p>` : ''}
    ${t.memo ? `<h3>My notes</h3><p class="notes">${esc(t.memo)}</p>` : ''}
    ${t.checklist?.length ? `<h3>Checklist</h3><div class="checks">${t.checklist.map((c, n) => `<label><input type="checkbox" data-task="${esc(t.id)}" data-n="${n}" ${c.done ? 'checked' : ''}> <span>${esc(c.text)}</span></label>`).join('')}</div>` : ''}
    <div class="subtle">Changes stay in Meridian. ${!t.archived ? button('archive', 'Archive', 'text', t.id) : ''}</div>`
  page(t.title, details, 'detail', projectName(t.project))
}
function taskForm(t, id) {
  const pid = t?.project || id || game.pins[game.region][0]
  const deps = sorted.filter((x) => x !== t && (active(x) || x.id === t?.dependency))
  if (t?.dependency && !tasks.has(t.dependency))
    deps.push({ id: t.dependency, project: 'Missing', title: t.dependency })
  const manual = !t || t.source === 'manual'
  page(
    t ? 'Edit task' : 'New task',
    form(
      'task',
      entry(
        'Task',
        'title',
        t?.title || '',
        'required maxlength="320" autofocus placeholder="What needs doing?"',
      ) +
        (manual ? field('Project', `<select required name="project">${options(pid)}</select>`) : '') +
        (t ? '' : '<details class="extras"><summary>Priority, due date, notes and more</summary>') +
        row(
          field(
            'Status',
            pick(
              'status',
              t?.status === 'done'
                ? { done: 'Done' }
                : { todo: 'To do', doing: 'In progress', blocked: 'Blocked' },
              t?.status || 'todo',
            ),
          ).replace('<select', t?.status === 'done' ? '<select disabled' : '<select'),
          field(
            'Priority',
            pick('priority', { normal: 'Normal', high: 'High', low: 'Low' }, t?.priority || 'normal'),
          ),
          entry('Due date', 'due', t?.due || '', 'type="date"'),
        ) +
        field(
          'Notes',
          `<textarea name="memo" rows="3" placeholder="Next steps, links or decisions">${esc(t?.memo)}</textarea>`,
        ) +
        (manual
          ? field(
              'Checklist · one step per line',
              `<textarea name="checklist" rows="2">${esc(t?.checklist?.map((c) => c.text).join('\n'))}</textarea>`,
            )
          : '') +
        field(
          'Wait for another task',
          `<select name="dependency">${option('', 'No added dependency', t?.dependency)}${deps.map((d) => option(d.id, projectName(d.project) + ' · ' + d.title, t?.dependency)).join('')}</select>`,
        ) +
        (!t
          ? '</details><label class="inline"><input type="checkbox" name="planned">Include in this turn</label>'
          : '') +
        row(submit(t ? 'Save changes' : 'Create task'), button('back', 'Cancel', 'text')),
      t?.id,
    ),
    'detail',
    t ? projectName(pid) : 'Meridian',
  )
}
function regionPage(key, id) {
  const pin = key === 'pin'
  page(
    pin ? 'Place ' + projectName(id) : 'World atlas',
    (pin
      ? '<p>Choose a city to replace. Mapped projects trade places. All work stays in the project list.</p>'
      : '') +
      G.maps
        .map(
          (m, n) => `<div class="regionrow">
      ${button('travel', `<img src="art/${m.art}.webp" alt=""><span>${esc(m.name)}<small>${game.built.filter((k) => Math.floor(k / 3) === n).length} of 3 wonders</small></span>${i('right')}`, 'regioncard', n)}
      <div class="pinlist">${game.pins[n].map((pid, s) => button(pin ? 'move' : 'choose', pid ? esc(projectName(pid)) : 'Open slot', 'small', n * 6 + s)).join('')}</div></div>`,
        )
        .join('') +
      (pin ? '' : '<p>Select a region to travel or a name to replace the project at that site.</p>'),
    'detail',
    'Three regions · Eighteen cities',
  )
}
function chronicle() {
  page(
    'Chronicle',
    `<div class="stats">${coin} ${game.gold} gold ${gem} ${G.earned(game).length} renown ${i('cities', 19)} ${game.built.length}/9 wonders</div>
    ${watchControls()}
    ${G.earned(game).length ? button('history-growth', i('repeat', 17) + ' Watch your cities grow', 'secondary') : ''}
    ${
      game.history
        .map(
          (
            e,
          ) => `<div class="event">${i({ discovery: 'compass', build: 'cities', focus: 'clock', turn: 'flag', complete: 'check', repeat: 'check', reopen: 'repeat' }[e.kind] || 'star')}
      <div><small>Turn ${e.turn} · ${new Date(e.time).toLocaleDateString()} ${e.project ? ' · ' + esc(projectName(e.project)) : ''}${e.links?.length ? ' · ' + e.links.length + ' ticket' + (e.links.length === 1 ? '' : 's') : ''}</small>
      ${e.kind === 'discovery' ? button('explore', esc(e.title), 'text') : e.origin && /^https:\/\/github\.com\//i.test(e.url) ? `<a href="${esc(e.url)}" target="_blank" rel="noreferrer">${esc(e.title)} ${i('out', 14)}</a>` : e.task && tasks.has(e.task) ? button('task', esc(e.title), 'text', e.task) : `<strong>${esc(e.title)}</strong>`}
      ${e.note ? `<p>${esc(e.note)}</p>` : ''}</div>
      ${e.gold ? `<b>${e.gold > 0 ? '+' : ''}${e.gold} ${coin}</b>` : ''}</div>`,
        )
        .join('') || empty('Your chronicle begins when you finish a task, build a wonder or end a turn.')
    }
      ${row(button('review', 'Review turn', 'gold'), button('export', i('download', 16) + 'Download save', 'secondary'))}`,
    'detail',
    G.date(game),
  )
}
function buildPage() {
  page(
    'Build wonders',
    `<div class="stats">${coin} ${game.gold} gold · ${game.built.length} of 9 wonders</div>
    <p>Each wonder appears on this map and benefits all projects. Bonuses from different regions add up.</p>
    <div class="buildgrid">${G.wonders
      .map((w, n) => {
        const idx = game.region * 3 + n,
          owned = game.built.includes(idx)
        return `<article><span class="sprite sprite${n}"></span><h2>${w.name}</h2>
        <p>${w.effect}</p>${button('buy', owned ? i('check', 16) + 'Built' : 'Build · ' + w.cost + ' ' + coin, owned ? 'secondary' : 'gold', idx, '', owned || game.gold < w.cost ? 'disabled' : '')}</article>`
      })
      .join('')}</div>
    ${game.built.length === 9 ? '<h2>A golden age</h2><p>All nine wonders stand. Keep growing your cities and recording your work.</p>' : '<p>Earn 15 gold per planned task, 10 for other tasks and a bonus for completing all three in a turn.</p>'}`,
    'wide',
    G.maps[game.region].name,
  )
}
function turnPage() {
  const { carry, gold, done } = G.report(game, tasks)
  const next = G.date({ turn: game.turn + 1 })
  const wins = G.earned(game).filter((e) => e.turn === game.turn)
  const income = wins.reduce((sum, e) => sum + e.gold, 0)
  const grouped = new Map()
  for (const e of wins) grouped.set(e.project, (grouped.get(e.project) || 0) + 1)
  page(
    'End turn ' + game.turn + '?',
    `<div class="stats">${i('tasks')} ${game.plan.length ? done.length + ' / ' + game.plan.length + ' planned' : 'No plan'} ${coin} +${income} earned ${gold ? '+ ' + gold + ' bonus' : ''}</div>
    ${wins.length ? `<div class="meta">${[...grouped].map(([id, n]) => `<span class="gain">${crest(id, 14)}${esc(projectName(id))} +${n} ${gem}</span>`).join('')}</div>` : ''}
   ${taskList()
     .map(
       (t) =>
         `<div class="taskrow">${i(t.status === 'done' ? 'check' : t.status === 'blocked' ? 'lock' : 'arrow', 17)}<strong>${esc(short(t))}</strong></div>`,
     )
     .join('')}
   <p>${carry.length ? carry.length + ' unfinished ' + (carry.length === 1 ? 'task carries' : 'tasks carry') + ' over. ' : ''}${taskList().some((t) => t.status === 'blocked') ? 'Blocked tasks stay in the backlog. ' : ''}Next up is ${next}.</p>
   ${form(
     'end',
     field(
       'Chronicle entry · optional',
       `<textarea name="note" rows="3" placeholder="What changed? What comes next?"></textarea>`,
     ) +
       row(
         submit('Begin turn ' + (game.turn + 1) + ' ' + i('arrow', 17)),
         button('back', 'Keep working', 'text'),
       ),
   )}`,
    'detail',
    G.date(game),
  )
}
function syncInfo(p) {
  const id = p.id,
    date = inventory.synced[id]
  return p.repo
    ? `<div class="subtle">${date ? 'GitHub · ' + new Date(date).toLocaleString() : 'GitHub issues have not been imported.'}
    ${inventory.truncated.includes(id) ? ' · Latest 100 only' : ''}${inventory.errors[id] ? `<span class="due">${esc(inventory.errors[id])}</span>` : ''}</div>`
    : ''
}
function settings(key) {
  if (key === 'guide')
    return page(
      'How to play',
      `
    <h3>Watch a city grow</h3><p>Each first completion helps build its city. At three, a district opens. At nine, trade begins. At twelve, a landmark rises. Select a city’s picture to replay its history or use Chronicle to review the last 24 hours. Drag the timeline to see the work behind each change.</p>
    <h3>Beyond the mist</h3><p>Open Explore to sail the Veiled Sea. Each first completion moves your ship one league. Pick a course, let your crew choose, or charter a ship with gold. Landfalls bring treasure and open new routes.</p>
    <h3>Work in Codex</h3><p>Every five minutes Meridian checks GitHub for PRs you authored or merged and issues you closed. Your activity grows cities and sails the ship even if the work was never on your turn plan. Chronicle links back to the evidence.</p>
    <h3>Visit the market</h3><p>Select the buildings above a city name to enter its square. Tap a resident or a building, or use the hammer to replay construction. Inspect the ship for its cargo and select its flag to visit its trading partner. The merchants carry imaginary goods. Project routes show real prerequisites.</p>
    <h3>Choose your cities</h3><p>Each city is a project. Its number counts open tasks. Select the region name to travel or replace a city with another project. Drag to explore and scroll to zoom. Routes shows work waiting on another project. Use the Unlocks work filter in Tasks to find your next move.</p>
    <h3>Plan a turn</h3><p>Pick up to three tasks with the flag or plus controls. The first plan follows your first-investigation tickets. A turn lasts as long as you need. Use the first task’s buttons to focus or copy a brief. The copy icon above it includes the whole open plan. A gold path shows what the next task can unlock across cities. Suggestions fill empty slots only when you accept them.</p>
    <h3>Grow the realm</h3><p>Finish a task for 1 renown and 10 gold, or 15 gold if planned. Every three first completions level up a city. Earn 15 bonus gold for a full plan completed in one turn. Build all nine wonders to reach a golden age.</p>
    <p>When a merged PR updates a matching Markdown ticket, the map carries over its checked steps. Completing that ticket through a PR gives credit once. A PR that also closes a separate GitHub issue can earn both rewards.</p>
    <h3>Keep work local</h3><p>Your checks and edits live in Meridian. Source trackers and GitHub stay untouched. Review any access requirements before acting.</p>
    <p class="subtle">N to add a task · / or ⌘ K to search · Enter to open a result · B to build · Esc to return</p>
    ${button('close', 'Explore the map', 'gold')}`,
      'detail',
      'Field guide',
    )
  const imported = inventory.tasks.filter((t) => t.source === 'github').length
  page(
    'Settings',
    `${row(button('guide', i('book', 16) + 'How to play', 'secondary'), button('sound', i(game.sound ? 'sound' : 'mute', 16) + (game.sound ? 'Sound on' : 'Sound off'), 'secondary'))}
    ${watchControls()}
    <p>Meridian checks GitHub every five minutes while the launcher runs. A merged PR you authored or merged and each issue you close earn one reward apiece. The first check covers 24 hours. The watch only reads GitHub.</p>
    <h3>Project sources</h3>
    <p>${inventory.projects.length} local projects · ${inventory.tasks.length - imported} Markdown tickets · ${imported} GitHub issues from ${Object.keys(inventory.synced).length} repositories</p>
    <p>Rescan local checkouts or refresh open issues for mapped projects through the GitHub CLI. Other projects can refresh from their city. Imports are read-only and limited to the latest 100 open issues per repository.</p>
    ${busy ? '<p>Refreshing projects…</p>' : row(button('rescan', 'Rescan local', 'secondary'), button('sync-all', i('repeat', 16) + 'Refresh mapped issues', 'secondary'))}
    ${Object.entries(inventory.errors)
      .map(([k, v]) => `<p class="due">${esc(projectName(k))} · ${esc(v)}</p>`)
      .join('')}
    ${inventory.truncated.length ? `<p>Latest 100 only · ${esc(inventory.truncated.map(projectName).join(', '))}</p>` : ''}
    <h3>Local save</h3><p>Progress saves automatically on this computer. The default save folder is .private in the Meridian checkout. Downloads can contain private task notes.</p>
    ${row(button('export', i('download', 16) + 'Download save', 'gold'), button('csv', i('download', 16) + 'Export tasks CSV', 'secondary'))}`,
    'detail',
  )
}

function update(what = 'show') {
  const pos = $('.content')?.scrollTop || 0
  save()
  renderWorld()
  if (what === 'show') {
    show()
    if ($('.content')) $('.content').scrollTop = pos
  } else if (what === 'back') back()
  else if (what === 'map') go('world')
}
function travel(n) {
  state.sea = false
  if (location.hash === '#explore') history.replaceState(null, '', location.pathname + location.search)
  game.region = (n + G.maps.length) % G.maps.length
  chime([392, 493.88, 587])
  update('map')
}
function move(pid, idx) {
  const flat = slots(),
    current = flat.indexOf(pid)
  if (current >= 0) flat[current] = flat[idx]
  flat[idx] = pid
  game.pins = G.maps.map((_, n) => flat.slice(6 * n, 6 * n + 6))
  travel(Math.floor(idx / 6))
  center(G.maps[game.region].sites[idx % 6])
  notify(projectName(pid) + ' is on the map')
}
function celebrate(pid, amount) {
  const target = [...document.querySelectorAll('.site .city')].find((el) => el.dataset.id === pid)
  if (!target || dialog.open || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const pop = document.createElement('span')
  pop.className = 'reward'
  pop.innerHTML = '+' + amount + coin
  target.append(pop)
  for (let k = 0; k < 15; k++) {
    const mote = document.createElement('b')
    mote.textContent = '✦'
    pop.append(mote)
    const angle = (k / 15) * Math.PI * 2
    mote.animate(
      [
        { transform: 'scale(.3)', opacity: 0 },
        { opacity: 1, offset: 0.2 },
        {
          transform:
            'translate(' +
            Math.cos(angle) * (45 + (k % 3) * 20) +
            'px,' +
            Math.sin(angle) * 55 +
            'px) scale(.6)',
          opacity: 0,
        },
      ],
      { duration: 950 + k * 30, easing: 'ease-out' },
    )
  }
  setTimeout(() => pop.remove(), 1800)
}
function newLandmark(project) {
  const total = G.earned(game).filter((e) => e.project === project).length
  const stage = milestone(site(game, project), total)
  return stage?.[0] === total ? projectName(project) + ' · ' + stage[1] : ''
}
function toggle(t) {
  if (t.status === 'blocked') return go('task', t.id)
  // The result message owns one undo. A new action invalidates it before saving.
  const prior = structuredClone(game)
  const was = t.status === 'done'
  const before = G.level(game, t.project)
  if (was) {
    G.change(game, t, { status: 'todo', finished: null })
    G.record(game, 'reopen', t.title, { project: t.project, task: t.id })
  } else if (!G.complete(game, t)) return
  const earned = game.history[0].gold
  const grew = G.level(game, t.project) > before
  const landed = earned ? sail(game) : []
  pendingLandfalls.push(...landed)
  if (!was) chime(grew ? [392, 494, 587, 784, 988] : [523, 659, 784], 0.82)
  update(state.page === 'task' ? 'back' : 'show')
  if (earned) celebrate(t.project, earned)
  const result =
    (earned && newLandmark(t.project)) ||
    (was
      ? 'Task reopened'
      : grew
        ? projectName(t.project) + ' reached level ' + (before + 1)
        : 'Task complete')
  const reward = earned ? ' · +' + earned + ' gold · +1 renown' : ''
  const opened =
    !was && t.unlocks.length
      ? button('released', i('branch', 16) + t.unlocks.length + ' unlocked', 'small', t.id)
      : ''
  const reveal = landed.length ? button('explore', 'Explore ' + islands[landed[0]].name, 'small') : ''
  notify(result + reward, reveal + opened + button('undo', 'Undo', 'text'), prior)
}
async function sync(ids) {
  if (busy) return
  busy = true
  show()
  try {
    inventory = await api('refresh', { ids })
    collect()
    recalculate()
    renderWorld()
    const errors = ids.filter((id) => inventory.errors[id])
    busy = false
    if (['city', 'settings'].includes(state.page)) show()
    notify(
      errors.length
        ? errors.length + ' refreshes failed. Saved issues retained.'
        : ids.length
          ? 'Refreshed ' + ids.length + ' repositories'
          : 'Local projects rescanned',
    )
  } catch (error) {
    busy = false
    if (['city', 'settings'].includes(state.page)) show()
    notify('Refresh failed. ' + error.message)
  }
}
function download(csv) {
  let text = JSON.stringify({ version, game }, null, 2)
  if (csv) {
    const keys = [
      'project',
      'title',
      'status',
      'priority',
      'due',
      'role',
      'ref',
      'url',
      'notes',
      'memo',
      'archived',
    ]
    const cell = (v) =>
      '"' +
      String(v ?? '')
        .replace(/^[\s]*[=\-+@]/, "'$&")
        .replaceAll('"', '""') +
      '"'
    text = [keys.join(','), ...sorted.map((t) => keys.map((k) => cell(t[k])).join(','))].join('\r\n')
  }
  const a = document.createElement('a')
  a.download = 'meridian-' + G.today() + (csv ? '.csv' : '.json')
  a.href = URL.createObjectURL(new Blob([text], { type: csv ? 'text/csv' : 'application/json' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function addPlan(t) {
  if (t.status === 'blocked') return notify('Check the prerequisites before planning this task.')
  if (game.plan.length >= 3) return go('swap', t.id)
  if (!G.plan(game, t)) return
  chime()
  update(state.page === 'pick' ? 'back' : 'show')
  notify('Added to turn ' + game.turn)
}
async function handle(a, id) {
  const t = tasks.get(id)
  switch (a) {
    case 'world':
    case 'explore':
      return switchSea(a === 'explore')
    case 'town':
      if (!projects.has(id)) return
      chime([330, 494, 659], 0.46)
      if (state.page === 'town' && id === state.id) return show()
      return go('town', id)
    case 'growth':
    case 'history-growth': {
      if (!G.earned(game).length) return
      period = id ? 'all' : a === 'growth' ? 'visit' : replaySet(game, 'day').length ? 'day' : 'all'
      return go('growth', id)
    }
    case 'period':
      if (!replaySet(game, id, visits.recent(game)).length)
        return notify(
          id === 'day'
            ? 'No completions in the last 24 hours.'
            : 'No new completions since your last visit.',
        )
      period = id
      return show()
    case 'reel':
      state.id = id
      return show()
    case 'watch':
      return poll(id)
    case 'steer':
    case 'charter': {
      const before = voyage(game).log.length
      if (a === 'steer') {
        if (!steer(game, +id)) return
      } else if (voyage(game).target !== +id || !sail(game, true).length) return
      const log = voyage(game).log
      const found = log.slice(0, log.length - before).map((e) => e.island)
      pendingLandfalls.push(...found)
      update('map')
      if (found.length) announce(found)
      else {
        shipCenter()
        chime()
        notify('Course set · ' + islands[+id].hint)
      }
      return
    }
    case 'new':
      return go('new', ['tasks', 'pick'].includes(state.page) ? state.project : id)
    case 'back':
      return back()
    case 'close':
      return go('world')
    case 'routes':
      state.routes = !state.routes
      return renderWorld()
    case 'fold':
      state.folded = !state.folded
      return renderWorld()
    case 'prev':
      return travel(game.region - 1)
    case 'next':
      return travel(game.region + 1)
    case 'travel':
      return travel(+id)
    case 'locate': {
      const index = slots().indexOf(id)
      travel(Math.floor(index / 6))
      return center(G.maps[game.region].sites[index % 6])
    }
    case 'choose':
      return go('choose', state.page === 'world' ? game.region * 6 + +id : +id)
    case 'settle':
      return move(id, +state.id)
    case 'move':
      return move(state.id, +id)
    case 'zoomIn':
      return zoom(1.22)
    case 'zoomOut':
      return zoom(1 / 1.22)
    case 'home':
      return state.sea ? shipCenter() : home()
    case 'full':
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
      } catch {
        notify('Use your browser’s full-screen control.')
      }
      return
    case 'sound':
      game.sound = !game.sound
      chime([392, 493.88, 587, 784])
      update()
      return notify(game.sound ? 'Sound on' : 'Sound off')
    case 'plan':
      return addPlan(t)
    case 'replace':
      game.plan[game.plan.indexOf(id)] = state.id
      G.remember(game, tasks.get(state.id))
      chime()
      update('map')
      return notify('Turn plan updated')
    case 'unplan':
      game.plan = game.plan.filter((x) => x !== id)
      return update()
    case 'raise': {
      const k = game.plan.indexOf(id)
      if (k > 0) game.plan.splice(k - 1, 0, ...game.plan.splice(k, 1))
      return update()
    }
    case 'suggest': {
      const ideas = G.suggest(game, tasks, 3 - game.plan.length)
      if (!ideas.length) return notify('No ready suggestions. Choose a task from the backlog.')
      for (const idea of ideas) G.plan(game, idea)
      return update()
    }
    case 'undo':
      if (!undoGame) return
      pendingLandfalls = []
      game = undoGame
      update()
      return notify('Last change undone')
    case 'toggle':
      return toggle(t)
    case 'clear':
      if (t.waiting.some((dep) => tasks.has(dep))) return notify('Complete the linked tasks first.')
      G.change(game, t, { clearance: G.externalGate(t, tasks), status: 'todo' })
      return update()
    case 'archive':
    case 'restore':
      G.change(game, t, { archived: a === 'archive' })
      if (a === 'archive' && game.timer?.id === id) game.timer = null
      return update(state.page === 'task' ? 'back' : 'show')
    case 'copy':
    case 'copy-plan': {
      const content = a === 'copy' ? brief(t, projects, tasks) : turnBrief(game, projects, tasks)
      const name = a === 'copy' ? 'Task brief' : 'Turn brief'
      try {
        await navigator.clipboard.writeText(content)
        notify(name + ' copied')
      } catch {
        page(name, `<textarea rows="12" readonly>${esc(content)}</textarea>`)
        $('textarea').select()
      }
      return
    }
    case 'focus':
      state.sea = false
      if (!t || !active(t) || t.status === 'blocked') return
      if (game.timer && game.timer.id !== id)
        return notify('Finish or stop your current focus session first.')
      G.remember(game, t)
      game.timer = { id, until: Date.now() + 25 * 60 * 1000 }
      G.change(game, t, { status: 'doing' })
      chime()
      return update('map')
    case 'stop':
      game.timer = null
      return update()
    case 'buy':
      if (G.build(game, +id)) {
        state.sea = false
        chime([330, 392, 494, 587, 784, 988], 1.2)
        update('map')
        notify(
          game.built.length === 9
            ? 'A golden age begins! All nine wonders stand.'
            : G.wonders[+id % 3].name + ' built in ' + G.maps[game.region].name,
        )
      }
      return
    case 'sync':
      return sync([id])
    case 'rescan':
      return sync([])
    case 'sync-all':
      return sync(slots().filter((x) => projects.get(x)?.repo))
    case 'export':
      return download(false)
    case 'csv':
      return download(true)
    case 'reload':
      return location.reload()
    case 'retry':
      return save()
    default:
      if (a === 'city') chime([330, 494], 0.48)
      go(a, id)
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]')
  if (el && !el.disabled) handle(el.dataset.act, el.dataset.id)
  else if (e.target === dialog) go('world')
})
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  back()
})
dialog.addEventListener('input', (e) => {
  if (e.target.id === 'search') {
    state.query = e.target.value
    results()
  }
})
dialog.addEventListener('change', (e) => {
  const el = e.target
  if (el.dataset.task) {
    const t = tasks.get(el.dataset.task)
    const item = t.checklist[+el.dataset.n]
    const ticks = [...(t.ticks || []).filter((x) => x.text !== item.text), { ...item, done: el.checked }]
    G.change(game, t, { ticks })
    save()
  } else if (el.tagName === 'SELECT' && !el.form) {
    state[el.name] = el.value
    results()
  }
})
function cycle(id, dep, seen = new Set()) {
  if (dep === id) return true
  if (!dep || seen.has(dep)) return false
  seen.add(dep)
  const t = tasks.get(dep)
  return t && [t.dependency, ...t.blockedBy].some((d) => cycle(id, d, seen))
}
dialog.addEventListener('submit', (e) => {
  e.preventDefault()
  const el = e.target,
    id = el.dataset.id
  const data = Object.fromEntries(new FormData(el))
  if (el.dataset.form === 'end') {
    const bonus = G.report(game, tasks).gold
    G.endTurn(game, tasks, data.note.trim())
    chime([392, 494, 587, 784], 1.2)
    state.folded = window.innerWidth <= 680 || window.innerHeight <= 560
    update('map')
    notify('Turn ' + game.turn + ' · ' + G.date(game) + (bonus ? ' · +' + bonus + ' bonus gold' : ''))
    return
  }
  if (el.dataset.form === 'new-project') {
    const key = 'personal:' + crypto.randomUUID()
    if (!data.name.trim()) return notify('Please enter a project name.')
    game.custom.push({ id: key, name: data.name.trim(), goal: data.goal.trim(), group: 'Personal' })
    save()
    renderWorld()
    return go('city', key, true)
  }
  if (!data.title.trim()) return notify('Please enter a task title.')
  if (id && cycle(id, data.dependency)) return notify('That dependency would create a loop.')
  const original = tasks.get(id)
  const { planned, checklist, ...fields } = data
  fields.title = fields.title.trim()
  if (!fields.status) fields.status = 'done'
  const key = id || 'task:' + crypto.randomUUID()
  if (checklist != null)
    fields.checklist = checklist
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((text) => ({
        text,
        done: original?.checklist?.some((c) => c.text === text && c.done) || false,
      }))
  if (!id) {
    game.copies[key] = {
      ...fields,
      id: key,
      source: 'manual',
      blockedBy: [],
      role: '',
      requires: '',
      ref: '',
      notes: '',
    }
  } else {
    G.change(game, original, G.edits(original, fields))
  }
  recalculate()
  const task = tasks.get(key)
  if (task.status === 'blocked' && game.timer?.id === key) game.timer = null
  if (task.status === 'blocked') game.plan = game.plan.filter((x) => x !== key)
  const swap = planned && game.plan.length === 3 && task.status !== 'blocked'
  if (planned && !swap) G.plan(game, task)
  chime()
  update('back')
  if (swap) go('swap', key)
  else
    notify(
      planned && task.status === 'blocked'
        ? 'Saved to backlog until unblocked'
        : id
          ? 'Changes saved'
          : 'Task created in ' + projectName(task.project),
    )
})
document.addEventListener('keydown', (e) => {
  if (e.target.id === 'search' && e.key === 'Enter' && !e.isComposing && state.query.trim()) {
    e.preventDefault()
    return $('#result :is([data-act="city"],[data-act="settle"],[data-act="task"])')?.click()
  }
  if (game && !dialog.open && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    return go('tasks')
  }
  if (
    !game ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) ||
    dialog.open
  )
    return
  const commands = {
    n: 'new',
    e: state.sea ? 'world' : 'explore',
    Escape: state.sea ? 'world' : '',
    '/': 'tasks',
    b: 'build',
    '?': 'guide',
    ArrowRight: state.sea ? 'chart' : 'next',
    ArrowLeft: state.sea ? 'chart' : 'prev',
    '+': 'zoomIn',
    '-': 'zoomOut',
    0: 'home',
  }
  if (commands[e.key]) {
    e.preventDefault()
    handle(commands[e.key], '')
  }
})
document.addEventListener('fullscreenchange', () => renderWorld())
function linkedCity() {
  if (!location.hash.startsWith('#city/')) return
  return [...projects.keys()].find((key) => location.hash === '#city/' + encodeURIComponent(key))
}
async function start() {
  try {
    const [data, saved, activity] = await Promise.all([
      api('inventory'),
      api('save'),
      api('activity').catch(() => null),
    ])
    inventory = data
    game = saved.game || G.initial(data)
    version = saved.version
    if (activity) watch = activity
    visits = homecoming(game, watch.viewer)
    collect()
    recalculate()
    camera(stage)
    state.sea = location.hash === '#explore'
    const city = linkedCity()
    renderWorld(!city)
    if (city) go('town', city)
    nextPoll = setTimeout(() => poll(), watch.running ? 2500 : 20000)
    let away = null
    const leave = () => {
      away ??= Date.now()
    }
    const returnToGame = () => {
      if (document.hidden) return
      if (away && Date.now() - away > 60000) {
        visits.begin()
        renderWorld()
      }
      away = null
      if (!dialog.open) visits.remember(game)
      poll()
    }
    window.addEventListener('blur', leave)
    window.addEventListener('focus', returnToGame)
    document.addEventListener('visibilitychange', () => (document.hidden ? leave() : returnToGame()))
    window.addEventListener('hashchange', () => {
      const id = linkedCity()
      if (id) go('town', id, true)
      else switchSea(location.hash === '#explore')
    })
  } catch (err) {
    console.error(err)
    $('#hud').innerHTML =
      `<div class="loading frame">Could not load Meridian. ${esc(err.message)} ${button('reload', 'Retry', 'small')}</div>`
  }
}
start()
