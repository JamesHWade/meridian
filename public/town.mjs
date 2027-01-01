import { residentPortrait } from './townsfolk.mjs'
import { icon } from './icons.mjs'
import { leaves, num, purse, shortDate } from './say.mjs'
import { site, future, milestone, milestones, stageName } from './cities.mjs'
import { changes } from './visits.mjs'
import { tradeRoutes } from './trade.mjs'
import { districtsShine, paint, plots, scenery, voyageFrame, voyageLength, construction, width, height } from './square.mjs'
import { skyline } from './town-sites.mjs'
import { squareDistricts } from './district-view.mjs'
import { hours, townDay } from './town-day.mjs'
import { lens } from './town-camera.mjs'
import { aside, cast } from './cast.mjs'
import {
  cargoLine,
  chatter,
  fountainWishes,
  raised,
  streetAdvisor,
  townMist,
  toyLines,
} from './dialogue.mjs'
import {
  backdropFor,
  createTownLife,
  ERAS,
  eraFor,
  eraFraming,
  VIEWPOINTS,
} from './town-life.mjs'
import {
  CITY_MOODS,
  CITY_WEATHERS,
  COMMISSIONS,
  COMMISSION_MAP,
  CUSTOM_COLORS,
  CUSTOM_SIGILS,
  CUSTOM_WARES,
  cityProfile,
  hasCommission,
  hasSouvenir,
  isFestivalActive,
  unlockedSouvenirs,
} from './delight.mjs'
import { FOCUS_PRESETS, focusMinutes, season as seasonOf, date as dateOf } from './game.mjs'

// Keep the cadence separate from elapsed time. A strict 16.67 ms cutoff
// drops every other frame on displays that alternate 16.6 and 16.7 ms.
export function cityClock() {
  const interval = 1000 / 60
  let last, due
  return (now) => {
    if (last === undefined) {
      last = now
      due = now + interval
      return 0
    }
    if (now + 0.5 < due) return null
    const elapsed = Math.min(0.12, (now - last) / 1000)
    last = now
    due = (now - due >= interval ? now : due) + interval
    return elapsed
  }
}

// What a city sells: your choice, or what its land is known for, or a guess from its name.
export function goods(id, game = null) {
  return (game && cityProfile(game, id).ware) || localGoods(id, game)
}
function localGoods(id, game) {
  return (
    (game?.pins && site(game, id).ware) ||
    ['Indigo', 'Spices', 'Porcelain', 'Tea', 'Wool', 'Saffron', 'Honey'][
      [...id].reduce((acc, c) => acc + c.codePointAt(0), 0) % 7
    ]
  )
}
const wareCells = new Map(
  Object.entries({
    'Star charts': 0,
    Instruments: 0,
    'Brass scales': 0,
    'Blown glass': 1,
    Porcelain: 1,
    Miniatures: 1,
    'Sealed letters': 2,
    'Printing blocks': 2,
    Silk: 3,
    Sailcloth: 3,
    Wool: 3,
    Spices: 4,
    Saffron: 4,
    Indigo: 4,
    Tea: 4,
    Saplings: 5,
    Honey: 5,
  }),
)
export const wareCell = (good) => wareCells.get(good) ?? 4

// Resolve the voyage once. The painted load, HUD and manifest must agree
// even when a survey reshuffles the list of trading partners.
export function freightFor(model, game, trip, offset = 0) {
  const { n, id, routes } = model
  if (n < 9 || !routes.length) return
  const route = routes[(trip.trip + offset) % routes.length]
  const fallback = goods(route.from, game)
  const ware =
    route.kind === 'supply' && route.package
      ? `${route.package}${route.version ? ' ' + route.version : ''}`
      : fallback
  return { route, ware, cell: wareCell(fallback), incoming: route.to === id }
}

export function townModel(game, tasks, projects, id, supplyLines = []) {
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
    regionWonders: skyline(game, place),
    districts: squareDistricts(game, id),
    routes: tradeRoutes(game, tasks, projects, id, supplyLines),
    next: future(place, n),
    current: milestone(place, n),
    open: [...tasks.values()].filter(
      (t) => t.project === id && !t.archived && t.status !== 'done' && t.source !== 'errand',
    ).length,
  }
}

// A tour can cross several cities in a few seconds. Reuse their shared
// sprite sheets and only fetch a new painting when its setting changes.
const imagesByName = new Map()
async function loadNamedArt(names) {
  const images = {}
  await Promise.all(
    [...new Set(names.filter(Boolean))].map(async (name) => {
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

function marketArt(n) {
  return n >= 9 ? ['dockhands', 'quay-market', 'quay-crew', 'wares'] : []
}

async function loadArt(place, n) {
  const advisors = Object.values(cast).map((c) => c.art)
  const backdrops = [backdropFor(place, n), scenery(place)]
  return loadNamedArt([
    ...backdrops,
    'guild',
    'spires',
    'wards',
    'cargo',
    ...marketArt(n),
    'cottages',
    'terraces',
    'towers',
    'props',
    'errands',
    'residents',
    'street-props',
    'square-props',
    'flags',
    'advisors',
    ...advisors,
  ])
}

// Render a storybook framed PNG postcard of the live town square canvas.
function exportPostcard(canvas, { city, motto, stage, level, date }) {
  const pad = 42
  const foot = 112
  const out = document.createElement('canvas')
  out.width = Math.min(1600, canvas.width || 1280) + pad * 2
  out.height = Math.round(((out.width - pad * 2) * height) / width) + pad + foot
  const c = out.getContext('2d')
  // Warm parchment postcard body.
  c.fillStyle = '#f6ebd0'
  c.fillRect(0, 0, out.width, out.height)
  c.strokeStyle = '#c89b52'
  c.lineWidth = 4
  c.strokeRect(14, 14, out.width - 28, out.height - 28)
  c.strokeStyle = '#9c6e2f55'
  c.lineWidth = 1.5
  c.strokeRect(22, 22, out.width - 44, out.height - 44)
  // Paint the live square frame inside.
  const imgW = out.width - pad * 2
  const imgH = out.height - pad - foot
  c.drawImage(canvas, pad, pad, imgW, imgH)
  c.strokeStyle = '#6f4a21'
  c.lineWidth = 2.5
  c.strokeRect(pad, pad, imgW, imgH)
  // Storybook footer typography.
  const y0 = pad + imgH + 44
  c.fillStyle = '#2c1e12'
  c.font = '700 32px Georgia, serif'
  c.fillText(city, pad, y0)
  c.fillStyle = '#6c4d26'
  c.font = '600 17px system-ui, sans-serif'
  c.fillText(motto ? `“${motto}”` : `${stage} · Level ${level}`, pad, y0 + 28)
  c.textAlign = 'right'
  c.fillStyle = '#75562d'
  c.font = '600 16px Georgia, serif'
  c.fillText(`MERIDIAN · ${date.toUpperCase()}`, out.width - pad, y0 - 4)
  c.font = '500 15px system-ui, sans-serif'
  c.fillText(`${stage} · Level ${level}`, out.width - pad, y0 + 24)
  const a = document.createElement('a')
  a.download = `meridian-${city.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-postcard.png`
  a.href = out.toDataURL('image/png')
  a.click()
}

export const offlineNotice = 'This checkout is unavailable. Restore it and choose Rescan local in Settings.'

export function visitTown({
  game,
  tasks,
  projects,
  supplyLines = [],
  id,
  page,
  esc,
  button,
  projectName,
  projectLabel = projectName,
  crest,
  chime,
  sound,
  back,
  atSea,
  stage = () => '',
  posture = () => null,
  standing = () => null,
  calling = () => null,
  gossip = () => [],
  errands = () => [],
  work = () => [],
  envoys = () => [],
  openTasks = () => [],
  onComplete = null,
  onPlan = null,
  onFocus = null,
  onFocusDuration = null,
  onCommission = null,
  onCustomize = null,
  onMix = null,
  onNavigate = null,
  sanctuaryStart = false,
}) {
  const name = esc(projectName(id))
  let model = townModel(game, tasks, projects, id, supplyLines)
  let scenes = work()
  const local = (key, content, title, cls = '', extra = '') =>
    `<button type="button" data-town="${key}" class="${cls}" title="${esc(title)}" aria-label="${esc(title)}" ${extra}>${content}</button>`
  const head = `
    <div class="townNav townNavLeft">
      ${back || atSea ? button(back ? 'back' : 'close', icon('left', 19), 'townBack', '', back ? 'Back' : 'Back to Sea chart') : ''}
      ${button('world', icon('map', 18) + '<span>World map</span>', 'townMap', '', 'Return to World map')}
    </div>
    <div class="townName">${crest(id, 25)}<div><h1 id="heading" tabindex="-1" autofocus>${esc(projectLabel(id))}</h1><small></small></div></div>
    <div class="townNav townNavRight">
      ${local('board', icon('board', 18) + '<span>Board</span>', 'Town notice board (tasks & errands)', 'townAction')}
      ${local('craft', icon('palette', 18) + '<span>Craft</span>', 'Civic commissions & city identity', 'townAction')}
      ${local('scrapbook', icon('book', 18), 'City scrapbook (milestones built here)', 'townIcon')}
      ${local('mood', icon('sparkle', 18), 'Atmosphere, time in town & soundscape', 'townIcon')}
      ${local('postcard', icon('camera', 18), 'Save city postcard PNG', 'townIcon')}
      ${button('growth', icon('repeat', 18) + '<span>History</span>', 'townHistory', id, 'Replay city history')}
      ${button('city', icon('tasks', 18) + '<span>Tasks</span>', 'townTasks', id)}
    </div>`
  page(
    projectName(id),
    `
    <div class="square">
      <canvas aria-label="The city of ${name}"></canvas>
      <div class="townMist" aria-hidden="true" hidden></div>
      <div class="townSiege" aria-hidden="true" hidden></div>
      <div class="townLoading" role="status">Approaching ${name}…</div>
      <div class="townControls" aria-label="Era preview and camera viewpoints">
        <div class="townStageBar"></div>
        <div class="eraNotice frame" hidden></div>
        <div class="townGreeting frame" role="status" hidden></div>
      </div>
      <div class="arrangeBar frame" hidden></div>
      <div class="sanctuaryBar frame" hidden></div>
      <div class="townCamera frame">
        ${local('in', icon('plus', 19), 'Zoom in')}
        ${local('out', icon('minus', 19), 'Zoom out')}
        ${local('center', icon('target', 19), 'Recenter city')}
        ${local('sanctuary', icon('moon', 18), 'Focus sanctuary mode')}
        ${local('motion', '', 'Pause city')}
      </div>
      <div class="townSpeech" hidden role="status"></div>
      <div class="lawnTags" role="group" aria-label="Districts on the castle lawn"></div>
      <div class="quayTag"></div>
      <div class="townHud">
        <div class="townWorks">
          ${local('build', icon('hammer', 23), 'Watch construction from the founding', 'workMedal')}
          <div><small></small><strong></strong><div class="workTrack"><b></b></div></div>
        </div>
        <div class="townTrade"></div>
      </div>
      <div class="manifest frame" hidden></div>
      <div class="townDrawer frame" hidden></div>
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
    drawer = $('.townDrawer'),
    balloon = $('.townSpeech')
  const life = createTownLife()
  let paused = motion.matches,
    frame,
    elapsed = cityClock(),
    images,
    view,
    crowd = [],
    hits = [],
    speechTimer,
    greetingTimer,
    taps = 0,
    toyTaps = 0,
    time = 0,
    dayOffset = isFestivalActive(game, id, model.n) ? 100 : 4,
    visit = 0,
    shownHour,
    sailing = paused ? 10 : 4.85,
    routeOffset = 0,
    route = null,
    shownCargo,
    shownState,
    queue = [],
    start = 0,
    duration = 6,
    currentWork,
    visible = model,
    follow = false,
    targetX = width / 2,
    fromX = width / 2,
    pings = [],
    hammerBeat = -1,
    eraPreview = null, // null = present day, or number (0, 1, 3, 12, 24, 36)
    activeView = 'plaza', // 'plaza' | 'terrace' | 'quay' | ''
    openDrawer = null, // null | 'board' | 'craft' | 'mood' | 'scrapbook'
    arranging = null, // null | placeable prop id being repositioned on the plaza
    sanctuary = !!sanctuaryStart,
    hoveredHit = null,
    timerInterval = null

  const activeN = () => (eraPreview === null ? visible.n : eraPreview)
  const cityPennants = () => (game.pennants || []).filter((p) => p.project === id && p.sung)
  const buildEnv = () => {
    const n = activeN()
    const profile = cityProfile(game, id)
    const festival = eraPreview === null ? isFestivalActive(game, id, n) : n >= 36
    return {
      n,
      day: townDay(time + dayOffset, festival, visit),
      place: model.place,
      land: eraPreview === null ? visible.land : plots(model.place, n),
      name: projectName(id),
      season: seasonOf(game),
      upkeepStage: stage(),
      posture: posture(),
      standing: standing(),
      festival,
      mood: profile.mood,
      weather: profile.weather,
      profile,
      errands: eraPreview === null ? errands() : [],
      scenes: eraPreview === null ? scenes : [],
      envoys: eraPreview === null ? envoys() : [],
      pennants: eraPreview === null ? cityPennants() : [],
      openTasks: openTasks(),
      regionWonders: model.regionWonders,
      districts: eraPreview === null ? model.districts : [],
      souvenirs: unlockedSouvenirs(game).map((s) => s.id),
      arranging,
      focusing: sanctuary || (!!game.timer && tasks.get(game.timer.id)?.project === id),
      planned: openTasks().some((t) => game.plan?.includes(t.id)),
    }
  }

  function renderArrangeBar() {
    root.classList.toggle('inArrange', !!arranging)
    const bar = $('.arrangeBar')
    bar.hidden = !arranging
    if (!arranging) return
    const item = COMMISSION_MAP.get(arranging)
    bar.innerHTML = `
      <span>${icon('palette', 16)} Placing <strong>${esc(item?.name || arranging)}</strong> — tap any glowing spot on the square</span>
      ${local('doneArrange', icon('check', 15) + '<span>Done</span>', 'Finish arranging plaza', 'gold small')}
    `
  }

  function renderStageBar() {
    tagDistricts()
    const unlocked = ERAS.filter((e) => e.min <= model.n)
    const currentEra = eraFor(eraPreview === null ? model.n : eraPreview)
    const presentEra = eraFor(model.n)
    const erasHtml =
      unlocked.length > 1
        ? `<div class="stagePill frame" role="group" aria-label="Preview earlier development stages" title="Preview how this city looked at earlier development stages">
            <span class="pillTag">${icon('repeat', 13)}Era</span>
            <div class="eraGroup">${unlocked
              .map((e) => {
                const isNow = e.id === presentEra.id
                const active = e.id === currentEra.id
                return `<button type="button" data-era="${isNow ? 'now' : e.min}" class="${active ? 'active' : ''}" aria-pressed="${active}" title="${isNow ? 'Present stage (' + esc(e.name) + ')' : 'Preview ' + esc(e.name) + ' stage'}">${esc(e.name)}</button>`
              })
              .join('')}</div>
          </div>`
        : ''
    const viewsHtml = `<div class="stagePill frame" role="group" aria-label="Camera viewpoints" title="Glide the camera to a part of the city">
      <span class="pillTag">${icon('eye', 13)}View</span>
      <div class="viewGroup">${VIEWPOINTS.map((v) => {
        const active = activeView === v.id
        return `<button type="button" data-view="${v.id}" class="${active ? 'active' : ''}" aria-pressed="${active}" title="Move camera to ${esc(v.name)}">${esc(v.name)}</button>`
      }).join('')}</div>
    </div>`
    $('.townStageBar').innerHTML = erasHtml + viewsHtml
    const notice = $('.eraNotice')
    const previewing = eraPreview !== null && currentEra.id !== presentEra.id
    notice.hidden = !previewing
    if (previewing) {
      notice.innerHTML = `<span>Previewing <strong>${esc(currentEra.name)}</strong> era</span>${local('returnNow', 'Return to ' + esc(presentEra.name), 'Return to current city stage', 'small')}`
    }
  }

  function renderSanctuaryBar() {
    root.classList.toggle('inSanctuary', sanctuary)
    const bar = $('.sanctuaryBar')
    bar.hidden = !sanctuary
    if (!sanctuary) return
    const t = game.timer && tasks.get(game.timer.id)
    const activeMins = game.timer?.duration || focusMinutes(game)
    const left = game.timer ? Math.max(0, Math.ceil((game.timer.until - Date.now()) / 1000)) : 0
    const clock = game.timer ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Zen'
    const ringC = 56.55
    const frac = game.timer ? Math.min(1, left / (activeMins * 60)) : 1
    const off = (ringC * (1 - frac)).toFixed(2)
    const ringSvg = game.timer
      ? `<svg class="focusRing" viewBox="0 0 22 22" aria-hidden="true"><circle class="track" cx="11" cy="11" r="9"/><circle class="progress" cx="11" cy="11" r="9" stroke-dasharray="${ringC}" stroke-dashoffset="${off}"/></svg>`
      : icon('clock', 16)
    const presets = `<span class="focusPresets" role="group" aria-label="Focus length">${FOCUS_PRESETS.map(
      (m) =>
        `<button type="button" data-sanctuary-len="${m}" class="focusLen${activeMins === m ? ' active' : ''}" aria-pressed="${activeMins === m}" title="Set focus length to ${m} minutes">${m}m</button>`,
    ).join('')}</span>`
    bar.innerHTML = `
      <span class="sanctuaryClock">${ringSvg}<b>${clock}</b></span>
      ${presets}
      <span class="sanctuaryTask" title="${esc(t ? t.title : projectName(id))}">${esc(t ? t.title : projectName(id) + ' · Focus Sanctuary')}</span>
      ${local('mood', icon('music', 16) + '<span>Soundscape</span>', 'Soundscape, time in town & mood', 'small')}
      ${local('sanctuary', icon('collapse', 16) + '<span>Exit zen</span>', 'Exit focus sanctuary', 'small')}
      ${button('world', icon('map', 15) + '<span>World map</span>', 'small', '', 'Return to World map')}
    `
  }

  function labels() {
    const profile = cityProfile(game, id)
    const haze = $('.townMist')
    haze.hidden = !['misted', 'fading'].includes(stage())
    haze.classList.toggle('fading', stage() === 'fading')
    haze.classList.toggle('watch', scenes.some((s) => s.kind === 'watch'))
    const siegeEl = $('.townSiege')
    const pos = posture()
    if (siegeEl) {
      siegeEl.hidden = !(pos && pos.tier >= 2)
      siegeEl.className = 'townSiege' + (pos?.state ? ' ' + pos.state : '')
    }
    const currentStage = stageName(model.n)
    const rank = standing()?.rank
    const statusTag = pos?.label ? ` · ${pos.label}` : rank ? ` · ${rank}` : ''
    const mottoText = profile.motto ? ` · “${profile.motto}”` : ''
    const title = projectLabel(id)
    $('.townName h1').textContent = title
    $('.townName').title = title
    $('.townName').classList.toggle('qualified', title !== projectName(id))
    $('.townName small').textContent =
      (projects.get(id)?.offline ? 'Saved copy · ' : '') +
      currentStage +
      (calling() ? ' · ' + calling().name : '') +
      ' · Level ' +
      (1 + Math.floor(model.n / 3)) +
      ' · ' +
      model.n +
      ' completion' +
      (model.n === 1 ? '' : 's') +
      statusTag +
      mottoText
    $('.townName .crest').outerHTML = crest(id, 25)
    const tasksButton = $('.townTasks')
    tasksButton.title = 'View tasks for ' + title
    tasksButton.setAttribute('aria-label', tasksButton.title)
    tasksButton.querySelector('span').textContent = 'Tasks · ' + model.open
    $('.townHistory').hidden = !model.n
    control('build').disabled = !model.land.length
    renderStageBar()
    renderSanctuaryBar()
    canvas.setAttribute(
      'aria-label',
      title +
        ' · ' +
        currentStage +
        '. Interactive city view with townsfolk, landmarks, and harbor.',
    )
  }

  function closeDrawer() {
    openDrawer = null
    drawer.hidden = true
    drawer.replaceChildren()
  }

  function workRows() {
    const remaining = errands().filter((e) => !scenes.some((s) => s.act === 'task' && s.id === e.id))
    const crews = scenes.map((s) =>
      `<div class="boardRow"><button type="button" class="boardTitle" data-work="${s.kind}">
        <strong>${esc(s.label)}</strong><small>${esc(s.detail)}${s.href ? ' ↗' : ''}</small>
      </button></div>`).join('')
    const other = remaining.map((e) => `<div class="boardRow">
      <button type="button" class="boardTitle" data-nav="task" data-id="${esc(e.id)}">
        <strong>${esc(e.title)}</strong><small>${esc(e.hint)}</small>
      </button></div>`).join('')
    return (crews ? `<h4>At work in town</h4><div class="drawerList">${crews}</div>` : '') +
      (other ? `<h4>Harbor errands</h4><div class="drawerList">${other}</div>` : '')
  }

  // Session reports may change between surveys, including while paused.
  function refreshWork() {
    const next = work()
    if (JSON.stringify(next) === JSON.stringify(scenes)) return
    scenes = next
    $('.townMist').classList.toggle('watch', scenes.some((s) => s.kind === 'watch'))
    canvas.title = ''
    const rows = drawer.querySelector('.liveWork')
    if (rows) {
      const focused = rows.contains(document.activeElement) && document.activeElement.dataset
      rows.innerHTML = workRows()
      if (focused) {
        const nextButton = [...rows.querySelectorAll('button')].find(({ dataset }) =>
          focused.work ? dataset.work === focused.work : dataset.id === focused.id)
        ;(nextButton || control('closeDrawer')).focus()
      }
    }
    draw()
  }

  function visitWork(scene) {
    // Never follow the previous session or PR after a change of shift.
    if (!scene || !work().some((s) => s.kind === scene.kind && s.id === scene.id &&
        s.thread === scene.thread && s.href === scene.href)) return refreshWork()
    if (scene.href) window.open(scene.href, '_blank', 'noopener,noreferrer')
    else onNavigate?.(scene.act, scene.id)
  }

  function renderDrawer() {
    if (!openDrawer) return closeDrawer()
    manifest.hidden = true
    const profile = cityProfile(game, id)
    if (openDrawer === 'board') {
      const list = openTasks().slice(0, 6)
      const offline = projects.get(id)?.offline
      drawer.innerHTML = `
        <div class="drawerHead">${icon('board', 18)}<strong>Town notice board</strong>${local('closeDrawer', icon('cross', 18), 'Close board')}</div>
        <p class="drawerSub">${offline ? offlineNotice : `Work directly from ${name}. Finishing a task here raises the city live.`}</p>
        <div class="liveWork">${workRows()}</div>
        <h4>${offline ? 'Saved tasks' : 'Ready work'}</h4>
        <div class="drawerList">${
          list.length
            ? list
                .map((t) => {
                  const planned = game.plan?.includes(t.id)
                  const locked = t.status === 'blocked'
                  return `<div class="boardRow ${locked ? 'locked' : ''}">
                    <button type="button" class="box" data-board-complete="${esc(t.id)}" ${locked ? 'disabled' : ''} title="${locked ? 'Blocked' : 'Mark complete'}">${locked ? icon('lock', 13) : ''}</button>
                    <button type="button" class="boardTitle" data-nav="task" data-id="${esc(t.id)}"><strong>${esc(t.title)}</strong><small>${planned ? 'On this turn · ' : ''}${locked ? 'Blocked' : t.missing ? 'Saved copy' : 'Ready'}</small></button>
                    ${locked ? '' : `<button type="button" class="bare" data-board-focus="${esc(t.id)}" title="Focus ${focusMinutes(game)} min in sanctuary">${icon('clock', 15)}</button>`}
                    ${locked || planned ? '' : `<button type="button" class="bare" data-board-plan="${esc(t.id)}" title="Add to turn">${icon('plus', 15)}</button>`}
                  </div>`
                })
                .join('')
            : '<p class="drawerEmpty">All quiet on the board. Add a task or enjoy the square.</p>'
        }</div>
        <div class="drawerFoot">${button('new', icon('plus', 15) + 'New task', 'small', id)}${button('city', 'All tasks', 'text', id)}</div>
      `
    } else if (openDrawer === 'craft') {
      drawer.innerHTML = `
        <div class="drawerHead">${icon('palette', 18)}<strong>Civic craft & identity</strong><span class="drawerGold">${purse(game.gold)}</span>${local('closeDrawer', icon('cross', 18), 'Close craft')}</div>
        <p class="drawerSub">Commission cozy improvements for ${name}—purely expressive, never power creep.</p>
        <div class="commissionGrid">${COMMISSIONS.map((c) => {
          const owned = hasCommission(game, id, c.id)
          const afford = game.gold >= c.cost
          return `<div class="commRow ${owned ? 'owned' : ''}">
            <div><strong>${esc(c.name)}</strong><small>${esc(c.summary)}</small></div>
            ${
              owned
                ? `<div class="commActions">${c.placeable ? `<button type="button" class="secondary small" data-arrange="${c.id}" title="Move on plaza">Move</button>` : ''}<span class="commOwned">${icon('check', 14)} ${c.repeatable ? 'Active' : 'Placed'}</span></div>`
                : `<button type="button" class="${afford ? 'gold' : 'secondary'} small" data-commission="${c.id}" ${afford ? '' : 'disabled'}>${purse(c.cost)}</button>`
            }
          </div>`
        }).join('')}</div>
        <h4>City identity</h4>
        <div class="identityForm">
          <label>Motto<input type="text" data-id-field="motto" maxlength="72" placeholder="Carved on banners" value="${esc(profile.motto)}"></label>
          <label>Specialty trade good<select data-id-field="ware"><option value="">Default (${esc(localGoods(id, game))})</option>${CUSTOM_WARES.map(
            (w) => `<option value="${esc(w)}" ${profile.ware === w ? 'selected' : ''}>${esc(w)}</option>`,
          ).join('')}</select></label>
          <div class="pickerRow"><span>Crest</span><div class="swatchList">${CUSTOM_SIGILS.map(
            (s) => `<button type="button" data-sigil="${s}" class="${profile.sigil === s ? 'chosen' : ''}" title="${s}">${icon(s, 15)}</button>`,
          ).join('')}</div></div>
          <div class="pickerRow"><span>Banner</span><div class="swatchList">${CUSTOM_COLORS.map(
            (col) => `<button type="button" data-color="${col}" class="colorDot ${profile.color === col ? 'chosen' : ''}" style="background:${col}" aria-label="Color ${col}"></button>`,
          ).join('')}</div></div>
        </div>
      `
    } else if (openDrawer === 'mood') {
      const mix = sound?.mix?.() || {}
      drawer.innerHTML = `
        <div class="drawerHead">${icon('sparkle', 18)}<strong>Atmosphere & soundscape</strong>${local('closeDrawer', icon('cross', 18), 'Close atmosphere')}</div>
        <h4>Time in town</h4>
        <div class="chipGrid" role="group" aria-label="Time in town">${hours.map((h) => {
          const active = townDay(time + dayOffset).hour === h
          return `<button type="button" data-hour="${h.sample}" aria-pressed="${active}" class="${active ? 'chosen' : ''}">${h.name}</button>`
        }).join('')}</div>
        <p class="drawerSub">A day lasts two minutes. Jump to a time for this visit. Choose Natural to watch the light change.</p>
        <h4>Lighting mood</h4>
        <div class="chipGrid">${CITY_MOODS.map((m) => {
          const locked = m.souvenir && !hasSouvenir(game, m.souvenir)
          const active = profile.mood === m.id
          return `<button type="button" data-mood="${m.id}" class="${active ? 'chosen' : ''}" ${locked ? 'disabled title="Discover the matching island in the Veiled Sea to unlock"' : ''}>${locked ? icon('lock', 13) : ''}${esc(m.name)}</button>`
        }).join('')}</div>
        <h4>Weather</h4>
        <div class="chipGrid">${CITY_WEATHERS.map((w) => {
          const locked = w.souvenir && !hasSouvenir(game, w.souvenir)
          const active = profile.weather === w.id
          return `<button type="button" data-weather="${w.id}" class="${active ? 'chosen' : ''}" ${locked ? 'disabled title="Discover the matching island in the Veiled Sea to unlock"' : ''}>${locked ? icon('lock', 13) : ''}${esc(w.name)}</button>`
        }).join('')}</div>
        <h4>Ambient soundscape mixer</h4>
        <p class="drawerSub">${game.sound ? 'Layer calm textures while you work or visit.' : 'Turn sound on in the top bar to hear soundscapes.'}</p>
        <div class="chipGrid">${[
          ['waves', 'Harbor waves'],
          ['rain', 'Gentle rain'],
          ['hearth', 'Warm hearth'],
          ['birds', 'Birdsong'],
        ]
          .map(
            ([k, label]) =>
              `<button type="button" data-mix="${k}" class="${mix[k] ? 'chosen' : ''}" aria-pressed="${!!mix[k]}">${icon('music', 13)}${label}</button>`,
          )
          .join('')}</div>
      `
    } else if (openDrawer === 'scrapbook') {
      const steps = milestones(model.place)
      const pens = cityPennants()
      drawer.innerHTML = `
        <div class="drawerHead">${icon('book', 18)}<strong>Built here · ${name}</strong>${local('closeDrawer', icon('cross', 18), 'Close scrapbook')}</div>
        <p class="drawerSub">${esc(stageName(model.n))} · Level ${1 + Math.floor(model.n / 3)} · Specialty: ${esc(goods(id, game))}${profile.motto ? ` · “${esc(profile.motto)}”` : ''}</p>
        <h4>City milestones</h4>
        <div class="scrapbookList">${steps
          .map(([at, title]) => {
            const done = model.n >= at
            const ev = done ? model.events[at - 1] : null
            const when = ev?.time
              ? shortDate(ev.time)
              : ''
            const citation = ev
              ? tasks.has(ev.task)
                ? `<button type="button" class="scrapLink" data-nav="task" data-id="${esc(ev.task)}">${esc(ev.title)}</button>`
                : /^https:\/\/github\.com\//i.test(ev.url || '')
                  ? `<a class="scrapLink" href="${esc(ev.url)}" target="_blank" rel="noreferrer">${esc(ev.title)}${leaves(13)}</a>`
                  : `<span>${esc(ev.title)}</span>`
              : `<small>${at - model.n} more completion${at - model.n === 1 ? '' : 's'} to unlock</small>`
            return `<div class="scrapRow ${done ? 'done' : 'future'}">
              <span class="scrapBadge">${done ? icon('check', 13) : at}</span>
              <div><strong>${esc(title)}</strong>${when ? ` <span class="scrapDate">${esc(when)}</span>` : ''}<div class="scrapMeta">${citation}</div></div>
            </div>`
          })
          .join('')}</div>
        ${
          pens.length
            ? `<h4>Campaign pennants</h4><div class="drawerList">${pens
                .map(
                  (p) => `<div class="boardRow">
                  <button type="button" class="boardTitle" data-nav="triumph" data-id="${esc(p.id)}"><strong>${icon('flag', 14)} ${esc(p.title)}</strong><small>Completed campaign honored on this promenade</small></button>
                </div>`,
                )
                .join('')}</div>`
            : ''
        }
        ${
          profile.props.length
            ? `<h4>Civic craft placed</h4><div class="scrapChips">${profile.props
                .map((k) => `<span class="scrapChip">${esc(COMMISSION_MAP.get(k)?.name || k)}</span>`)
                .join('')}</div>`
            : ''
        }
      `
    }
    drawer.hidden = false
  }

  function buildSequence(all) {
    queue = construction(model.place, model.n)
    if (!all) queue = queue.slice(-1)
    follow = true
    start = time
    duration = all ? 3.6 : 6.5
    currentWork = null
    hammerBeat = -1
  }
  function works() {
    if (queue.length && time - start >= duration) {
      queue.shift()
      start = time
      hammerBeat = -1
      if (sound) sound.play('milestone')
      else chime([440, 659, 880], 0.33)
    }
    const plot = eraPreview === null ? queue[0] : null
    const progress = plot ? Math.min(1, (time - start) / duration) : 1
    if (plot && progress < 0.88 && !paused) {
      const beat = Math.floor((time - start) / 0.56)
      if (beat > hammerBeat) {
        hammerBeat = beat
        sound?.play('townHammer', { step: beat, pan: (plot.x / width) * 1.2 - 0.6 })
      }
    }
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
    closeDrawer()
    const { partner, task, target, kind, from, to, event } = route
    const link = (t) => button('task', esc(t.title), 'cargoTask', t.id)
    const work =
      kind === 'dependency'
        ? `<small>${tasks.get(task).status === 'done' ? 'Prerequisite supplied' : 'Project dependency'}</small>${link(tasks.get(task))}<p>Required by ${esc(projectName(to))}</p>${link(tasks.get(target))}`
        : kind === 'activity' && event
          ? `<small>Latest work in ${esc(projectName(from))}</small>${/^https:\/\/github\.com\//i.test(event.url) ? `<a href="${esc(event.url)}" target="_blank" rel="noreferrer">${esc(event.title)}${leaves(14)}</a>` : tasks.has(event.task) ? link(tasks.get(event.task)) : esc(event.title)}`
          : ''
    const cargo = shownCargo
    const cell = wareCell(cargo)
    const pos = `${(cell % 3) * 50}% ${cell >= 3 ? 100 : 0}%`
    manifest.innerHTML = `
      <div>${icon('anchor', 18)} Cargo manifest ${local('dismiss', icon('cross', 18), 'Close manifest')}</div>
      <div class="manifestArt">
        <img class="harborKeeper" src="art/harbormaster.webp" alt="" draggable="false">
        <div>
          <strong>${esc(projectName(from))} → ${esc(projectName(to))}</strong>
          <p>${esc(cargoLine(cargo))}</p>
          <small>${kind === 'dependency' ? 'Project route' : kind === 'activity' ? 'Merchant voyage inspired by completed work' : 'Coastal voyage'}</small>
        </div>
        <span class="wareBadge" aria-hidden="true" style="background-position:${pos}"></span>
      </div>
      ${work}
      ${button('town', 'Visit ' + esc(projectLabel(partner)) + icon('right', 16), 'gold', partner)}`
    manifest.hidden = false
    control('cargo')?.setAttribute('aria-expanded', 'true')
    control('dismiss').focus({ preventScroll: true })
  }
  function hideManifest() {
    manifest.hidden = true
    control('cargo')?.setAttribute('aria-expanded', 'false')
    control('cargo')?.focus({ preventScroll: true })
  }
  function trade(trip) {
    const { route: next, ware } = trip.freight || {}
    const el = $('.townTrade'),
      tag = $('.quayTag')
    const n = activeN()
    const changed = route !== next && (
      !route || !next ||
      route.partner !== next.partner ||
      route.kind !== next.kind ||
      route.from !== next.from ||
      !!control('next') !== (model.routes.length > 1)
    )
    if (changed || shownCargo !== ware) {
      shownCargo = ware
      const focused = document.activeElement
      const restore = el.contains(focused) ? focused.dataset.town : null
      const onShip = tag.contains(focused)
      route = next
      if (!route) {
        el.innerHTML =
          n < 9
            ? `<div><small>Harbor</small><strong>${n < 3 ? 'Frontier cove' : 'First vessel at 9 tasks'}</strong></div>`
            : '<div><small>Harbor</small><strong>Awaiting merchants</strong></div>'
        tag.replaceChildren()
        if (restore || onShip) control('motion').focus()
        return
      }
      const partner = projectName(route.partner)
      const cargo = ware + (route.to === id ? ' from ' : ' to ') + partner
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
    const y = view.h / 2 + (798 + trip.speed * 55 - view.y) * view.sy
    tag.style.transform = 'translate(' + x + 'px,' + y + 'px) translateX(-50%)'
    const inHud = view.w > view.h && y > view.h - 105 && Math.abs(x - view.w / 2) > view.w * 0.14
    tag.hidden = sanctuary || x < 0 || x > view.w || y < 0 || y > view.h - 35 || inHud
  }
  function draw() {
    if (!images || !view || signal.aborted) return
    const { plot, progress } = works()
    const { w, h, x, y, sx, sy } = view
    const trip = voyageFrame(sailing)
    const dx = canvas.width / w,
      dy = canvas.height / h
    ctx.setTransform(dx * sx, 0, 0, dy * sy, dx * (w / 2 - x * sx), dy * (h / 2 - y * sy))
    pings = pings.filter((p) => time - p.born <= 0.85)
    const n = activeN()
    const shownModel =
      eraPreview === null
        ? visible
        : { ...model, n, land: plots(model.place, n) }
    trip.freight = freightFor(shownModel, game, trip, routeOffset)
    const env = buildEnv()
    if (shownHour !== env.day.hour) {
      shownHour = env.day.hour
      if (openDrawer === 'mood') for (const btn of drawer.querySelectorAll('[data-hour]')) {
        const selected = +btn.dataset.hour === shownHour.sample
        btn.classList.toggle('chosen', selected)
        btn.setAttribute('aria-pressed', String(selected))
      }
    }
    if (districtsShine(env)) loadDistrictLights(env.districts)
    const painted = paint(ctx, images, shownModel, time, trip, plot, progress, pings, env, life, hoveredHit)
    crowd = painted.crowd || []
    hits = painted.hits || []
    trade(trip)
  }
  function tick(now) {
    frame = null
    const dt = elapsed(now)
    if (dt === null) return schedule()
    time += dt
    const trip = voyageFrame(sailing)
    life.step(dt, time, buildEnv(), trip, activeN() >= 9 && model.routes.length > 0, currentWork)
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
    elapsed = cityClock()
    cancelAnimationFrame(frame)
    frame = null
    const b = control('motion')
    b.innerHTML = on ? 'Ⅱ' : '▶'
    b.title = on ? 'Pause city' : 'Play city'
    b.setAttribute('aria-label', b.title)
    schedule()
  }
  // Residents keep their own faces. Council names use their advisor portraits.
  function say(text, x, y, speaker, reply) {
    clearTimeout(speechTimer)
    clearTimeout(greetingTimer)
    const greeting = $('.townGreeting')
    if (greeting) greeting.hidden = true
    balloon.hidden = false
    let look
    if (speaker && typeof speaker === 'object') look = residentPortrait(speaker)
    else if (cast[speaker])
      look = `background-image:url(art/${cast[speaker].art}.webp),radial-gradient(#345a6e,#122839);background-size:cover`
    else look = residentPortrait({ variant: Number(speaker) || 0 })
    balloon.innerHTML = `<span class="speakerPortrait" aria-hidden="true" style="${look}"></span><span>${esc(text)}</span>`
    const half = balloon.offsetWidth / 2 + 5
    balloon.style.left =
      Math.min(view.w - half, Math.max(half, view.w / 2 + (x - view.x) * view.sx)) + 'px'
    balloon.style.top =
      Math.max(balloon.offsetHeight + 12, view.h / 2 + (y - view.y) * view.sy - 8) + 'px'
    speechTimer = setTimeout(() => (reply ? reply() : (balloon.hidden = true)), reply ? 2300 : 3800)
  }
  // A traveling companion gets the first word, then a nearby neighbor.
  function answer(text, { x, y, waveId, friend }) {
    const away = (p) => Math.hypot(p.x - x, p.y - y)
    const nearby = crowd.filter((p) => p.waveId !== waveId && away(p) > 12 && away(p) < 460)
    const other = nearby.find((p) => p.waveId === friend && away(p) < 140) ||
      nearby.sort((a, b) => away(a) - away(b))[0]
    if (!other || signal.aborted) return (balloon.hidden = true)
    sound?.play('townTap', { variant: other.variant })
    say(text, other.x, other.y - other.height, other)
  }
  function hitTest(x, y) {
    // Hits are collected in exact back-to-front paint order; scanning in reverse
    // ensures clicks always select whichever character or object is visually on top.
    for (let k = hits.length - 1; k >= 0; k--) {
      const h = hits[k]
      if (arranging && h.kind !== 'spot') continue
      if (h.kind === 'ship') {
        if (Math.abs(x - h.trip.x) < 113 && y > h.trip.y - 151 && y < h.trip.y + 16) return h
      } else if (h.kind === 'plot') {
        if (Math.abs(x - h.x) < h.w && Math.abs(y - h.y) < h.h) return h
      } else if (Math.hypot(x - h.x, y - h.y) <= h.r) {
        return h
      }
    }
    if (arranging) return null
    if (y > 678) return { kind: 'water', x, y }
    if (y < 185) return { kind: 'sky', x, y }
    return null
  }
  function ping(x, y, radius = 26) {
    if (paused) return
    pings.push({ x, y, born: time, radius })
  }
  function select(x, y) {
    if (!manifest.hidden) return hideManifest()
    if (openDrawer) return closeDrawer()
    const hit = hitTest(x, y)
    const pan = (x / width) * 1.4 - 0.7
    if (arranging) {
      if (hit?.kind === 'spot' && onCustomize) {
        onCustomize({ layout: { [arranging]: hit.spot.id } })
        sound?.play('plan')
        ping(hit.x, hit.y, 44)
        draw()
        return
      }
      return
    }
    if (hit?.work) return visitWork(hit.work)
    if (hit?.kind === 'ship' || hit?.kind === 'freight') {
      sound?.play('townShip')
      if (hit.kind === 'ship') ping(hit.trip.x, hit.trip.y - 54, 42)
      else ping(hit.x, hit.y)
      return revealManifest()
    }
    if (hit?.kind === 'scrapbook') {
      sound?.play('plan')
      ping(hit.x, hit.y, 34)
      openDrawer = 'scrapbook'
      return renderDrawer()
    }
    if (hit?.kind === 'trees') {
      life.burstPetals(hit.x, hit.y + 34, time)
      sound?.play('flutter', { pan })
      ping(hit.x, hit.y, 34)
      return say(toyLines.trees[toyTaps++ % toyLines.trees.length], hit.x, hit.y - 24, 3)
    }
    if (hit?.kind === 'sundial') {
      life.chimeSundial(time)
      sound?.play('sunbeam', { pan })
      ping(hit.x, hit.y, 34)
      const clock = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      return say(`${toyLines.sundial[toyTaps++ % toyLines.sundial.length]} (${clock})`, hit.x, hit.y - 24, 'tolliver')
    }
    if (hit?.kind === 'gazebo') {
      life.releaseLantern(hit.x, hit.y - 12, time)
      sound?.play('ember', { pan })
      ping(hit.x, hit.y, 38)
      return say(toyLines.gazebo[toyTaps++ % toyLines.gazebo.length], hit.x, hit.y - 30, 'maud')
    }
    if (hit?.kind === 'noticeboard') {
      sound?.play('plan')
      ping(hit.x, hit.y, 34)
      openDrawer = 'board'
      return renderDrawer()
    }
    if (hit?.kind === 'errand') {
      sound?.play('townTap', { variant: 2 })
      ping(hit.x, hit.y, 30)
      if (onNavigate) return onNavigate('task', hit.errand.id)
      return say(hit.errand.title + ' · ' + hit.errand.hint, hit.x, hit.y - 20, 'dabney')
    }
    if (hit?.kind === 'envoy') {
      sound?.play('voice', { who: 'wren' })
      ping(hit.x, hit.y, 34)
      if (onNavigate) return onNavigate(hit.envoy.yours ? 'desk' : 'envoy', hit.envoy.id)
      return say(streetAdvisor('wren', hit.envoy.yours ? 'returned' : 'working', projectName(id)), hit.x, hit.y - 24, 'wren')
    }
    if (hit?.kind === 'pennant') {
      sound?.play('flag')
      ping(hit.x, hit.y, 32)
      if (onNavigate) return onNavigate('triumph', hit.pennant.id)
      return say(`Pennant for ${hit.pennant.title}.`, hit.x, hit.y - 24, 'hartley')
    }
    if (hit?.kind === 'harborStar') {
      sound?.play('flag')
      ping(hit.x, hit.y, 36)
      const st = hit.standing
      const bits = [
        st.stars ? `${num(st.stars)} stars` : '',
        st.downloadsMonth ? `${num(st.downloadsMonth)} monthly downloads` : '',
        st.contributors ? `${st.contributors} contributor${st.contributors === 1 ? '' : 's'}` : '',
      ].filter(Boolean)
      return say(
        `${st.rank || 'Known Harbor'}: ${bits.join(' · ') || 'Word of this city travels far.'}`,
        hit.x,
        hit.y - 24,
        'hartley',
      )
    }
    if (hit?.kind === 'advisor') {
      const { who, reason } = hit.advisor
      sound?.play('voice', { who })
      ping(hit.x, hit.y, 32)
      return say(streetAdvisor(who, reason, projectName(id)), hit.x, hit.y - 34, who)
    }
    if (hit?.kind === 'cat') {
      life.petCat(time)
      sound?.play('purr', { pan })
      ping(hit.x, hit.y, 24)
      return say(toyLines.cat[toyTaps++ % toyLines.cat.length], hit.x, hit.y - 22, 'maud')
    }
    if (hit?.kind === 'bell') {
      life.ringBell(time)
      sound?.play('bell', { pan })
      ping(hit.x, hit.y, 40)
      return say(toyLines.bell[toyTaps++ % toyLines.bell.length], hit.x, hit.y - 24, 'dabney')
    }
    if (hit?.kind === 'campfire') {
      life.stokeFire(time)
      sound?.play('ember', { pan })
      ping(hit.x, hit.y, 36)
      return say(toyLines.campfire[toyTaps++ % toyLines.campfire.length], hit.x, hit.y - 30, 'ashlar')
    }
    if (hit?.kind === 'stakes') {
      sound?.play('townHammer', { step: toyTaps++, pan })
      ping(hit.x, hit.y, 36)
      return say(toyLines.stakes[0], hit.x, hit.y - 24, 'tolliver')
    }
    if (hit?.kind === 'fountain') {
      life.tossCoin(time)
      sound?.play('splash', { pan, step: toyTaps })
      ping(hit.x, hit.y, 38)
      return say(fountainWishes[toyTaps++ % fountainWishes.length], hit.x, hit.y - 36, 3)
    }
    if (hit?.kind === 'musician') {
      sound?.play('bard', { pan })
      ping(hit.x, hit.y, 34)
      return say(toyLines.musician[toyTaps++ % toyLines.musician.length], hit.x, hit.y - 24, hit.person)
    }
    if (hit?.kind === 'pigeons') {
      life.scatterBirds()
      sound?.play('flutter', { pan })
      return ping(hit.x, hit.y, 26)
    }
    if (hit?.kind === 'swan') {
      life.splashWater(hit.x, hit.y + 8, time)
      sound?.play('splash', { pan })
      return ping(hit.x, hit.y, 24)
    }
    if (hit?.kind === 'stall') {
      life.bounceStall(hit.side, time)
      sound?.play('townTap', { variant: hit.side === 'left' ? 0 : 3 })
      ping(hit.x, hit.y, 34)
      return say(cargoLine(goods(id, game)), hit.x, hit.y - 34, 0)
    }
    if (hit?.kind === 'airship') {
      life.releaseLantern(hit.x, hit.y + 18, time)
      sound?.play('airship', { pan })
      ping(hit.x, hit.y, 44)
      return say(toyLines.airship[toyTaps++ % toyLines.airship.length], hit.x, hit.y + 38, 'wren')
    }
    if (hit?.kind === 'person') {
      const { person } = hit
      life.wavePerson(person.waveId, person.x, person.y, time)
      sound?.play('townTap', { variant: person.variant })
      ping(person.x, person.y - person.height * 0.72, 22)
      const rumors = gossip()
      const n = taps++
      if (rumors.length && n % 2)
        return say(rumors[(n >> 1) % rumors.length], person.x, person.y - person.height, person)
      const [line, reply] = chatter(model.n + (rumors.length ? n >> 1 : n), person, {
        goods: route ? goods(route.from, game) : goods(id, game),
        latest: model.events.at(-1)?.title,
        next: model.next[1],
        left: model.next[0] - model.n,
        city: projectName(id),
        calling: calling()?.id,
      })
      return say(line, person.x, person.y - person.height, person, () => answer(reply, person))
    }
    if (hit?.kind === 'wonder' || hit?.kind === 'district') return say(hit.label, hit.x, hit.y, 'ashlar')
    if (hit?.kind === 'plot') {
      const { plot } = hit
      sound?.play('townTap', { variant: plot.at })
      ping(hit.x, hit.y, 38)
      const ev = model.events[plot.at - 1]
      return say(
        ev ? raised(plot.name, ev.title) : `${plot.name} stands proud over ${projectName(id)}.`,
        x,
        y,
        'ashlar',
      )
    }
    if (hit?.kind === 'water') {
      if (!paused) life.splashWater(x, y, time)
      sound?.play('splash', { pan })
      return
    }
    if (hit?.kind === 'sky') {
      if (!paused) life.releaseLantern(x, Math.max(140, y + 60), time)
      sound?.play('ember', { pan })
      return
    }
    balloon.hidden = true
  }
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!view || e.buttons) return
      const r = canvas.getBoundingClientRect()
      const sx = view.x + (e.clientX - r.left - view.w / 2) / view.sx
      const sy = view.y + (e.clientY - r.top - view.h / 2) / view.sy
      if (!paused) life.hover(sx, sy, time, buildEnv())
      const hit = hitTest(sx, sy)
      const nextHover = hit && !['water', 'sky'].includes(hit.kind) ? hit : null
      const changed = hoveredHit?.kind !== nextHover?.kind || hoveredHit?.x !== nextHover?.x || hoveredHit?.y !== nextHover?.y
      const title = hit?.work ? hit.work.label + ' · ' + hit.work.detail : hit?.kind === 'wonder' || hit?.kind === 'district' ? hit.label : ''
      if (canvas.title !== title) canvas.title = title
      hoveredHit = nextHover
      canvas.style.cursor = nextHover ? 'pointer' : ''
      if (paused && changed) draw()
    },
    { signal },
  )
  canvas.addEventListener(
    'pointerleave',
    () => {
      if (hoveredHit) {
        canvas.title = ''
        hoveredHit = null
        if (paused) draw()
      }
    },
    { signal },
  )
  const camera = lens(
    canvas,
    (v) => {
      if (view && (view.zoom !== v.zoom || view.x !== v.x || view.y !== v.y)) follow = false
      view = v
      const d = Math.min(devicePixelRatio || 1, 2, 3840 / v.w, 2160 / v.h)
      if (canvas.width !== Math.round(v.w * d) || canvas.height !== Math.round(v.h * d)) {
        canvas.width = Math.round(v.w * d)
        canvas.height = Math.round(v.h * d)
      }
      control('in').disabled = v.zoom >= 2.8
      control('out').disabled = v.zoom <= 1
      balloon.hidden = true
      placeTags()
      draw()
    },
    select,
    signal,
  )
  // The square is one drawing, so each district gets a button of its own for the
  // keyboard. A pointer goes through it to the drawing.
  function tagDistricts() {
    const tags = $('.lawnTags')
    const html = model.districts.map((d, n) => `<button type="button" data-lawn="${n}" aria-label="${esc(d.label)}"></button>`).join('')
    if (tags.dataset.drawn !== html) tags.innerHTML = tags.dataset.drawn = html
    tags.hidden = eraPreview !== null || !model.districts.length
    placeTags()
  }
  function placeTags() {
    if (!view) return
    for (const [n, tag] of [...$('.lawnTags').children].entries()) {
      const { x, y, size } = model.districts[n]
      tag.style.cssText = `left:${view.w / 2 + (x - size / 2 - view.x) * view.sx}px;top:${view.h / 2 + (y - size * 0.95 - view.y) * view.sy}px;width:${size * view.sx}px;height:${size * view.sy}px`
    }
  }
  const lawnDistrict = (e) => model.districts[+e.target.dataset.lawn]
  $('.lawnTags').addEventListener('focusin', (e) => {
    const { x, y, label } = lawnDistrict(e)
    // On a small window the lawn may be out of sight.
    if (Math.abs(x - view.x) * view.sx > view.w * 0.42) camera.center(x, view.y, view.zoom)
    say(label, x, y - 60, 'ashlar')
  }, { signal })
  $('.lawnTags').addEventListener('click', (e) => {
    const { x, y, label } = lawnDistrict(e)
    say(label, x, y - 60, 'ashlar')
  }, { signal })
  function switchEra(val) {
    eraPreview = val === 'now' ? null : +val
    activeView = 'plaza'
    renderStageBar()
    const targetN = activeN()
    const framePos = eraFraming(targetN)
    const needBg = backdropFor(model.place, targetN)
    loadNamedArt([needBg]).then((loaded) => {
      if (signal.aborted || !images) return
      Object.assign(images, loaded)
      camera.glideTo(framePos.x, framePos.y, framePos.zoom, 480)
      renderStageBar()
      draw()
    })
    sound?.play('steer')
  }
  function command(key) {
    if (['center', 'in', 'out'].includes(key)) follow = false
    if (key === 'motion') play(paused)
    if (key === 'center') {
      activeView = 'plaza'
      renderStageBar()
      const f = eraFraming(activeN())
      camera.glideTo(f.x, f.y, f.zoom, 420)
    }
    if (key === 'returnNow') return switchEra('now')
    if (key === 'in') camera.zoom(1.32)
    if (key === 'out') camera.zoom(1 / 1.32)
    if (key === 'build' && model.n) {
      eraPreview = null
      activeView = 'plaza'
      renderStageBar()
      camera.center()
      buildSequence(true)
      play(true)
    }
    if (key === 'cargo') {
      if (manifest.hidden && route) sound?.play('townShip')
      revealManifest()
    }
    if (key === 'dismiss') hideManifest()
    if (key === 'closeDrawer') closeDrawer()
    if (key === 'doneArrange') {
      arranging = null
      renderArrangeBar()
      openDrawer = 'craft'
      renderDrawer()
      draw()
    }
    if (key === 'board' || key === 'craft' || key === 'mood' || key === 'scrapbook') {
      arranging = null
      renderArrangeBar()
      openDrawer = openDrawer === key ? null : key
      sound?.play('tick', { done: !!openDrawer })
      renderDrawer()
    }
    if (key === 'sanctuary') {
      sanctuary = !sanctuary
      sound?.play(sanctuary ? 'focusStart' : 'unplan')
      renderSanctuaryBar()
      draw()
    }
    if (key === 'postcard') {
      if (!images || !canvas.width || !canvas.height) return
      sound?.play('camera')
      const profile = cityProfile(game, id)
      exportPostcard(canvas, {
        city: projectName(id),
        motto: profile.motto,
        stage: stageName(activeN()),
        level: 1 + Math.floor(model.n / 3),
        date: dateOf(game),
      })
      ping(width / 2, height / 2, 120)
    }
    if (key === 'next') {
      manifest.hidden = true
      sailing = (Math.floor(sailing / voyageLength) + 1) * voyageLength + (paused ? 10 : 5.8)
      sound?.play('steer')
      draw()
      control('next')?.focus({ preventScroll: true })
    }
  }
  root.addEventListener(
    'click',
    (e) => {
      const townBtn = e.target.closest('[data-town]')
      if (townBtn) return command(townBtn.dataset.town)
      const eraBtn = e.target.closest('[data-era]')
      if (eraBtn) return switchEra(eraBtn.dataset.era)
      const viewBtn = e.target.closest('[data-view]')
      if (viewBtn) {
        const vp = VIEWPOINTS.find((v) => v.id === viewBtn.dataset.view)
        if (vp) {
          follow = false
          activeView = vp.id
          renderStageBar()
          sound?.play('tick')
          camera.glideTo(vp.x, vp.y, vp.zoom, 480)
        }
        return
      }
      const workBtn = e.target.closest('[data-work]')
      if (workBtn) return visitWork(scenes.find((s) => s.kind === workBtn.dataset.work))
      const navBtn = e.target.closest('[data-nav]')
      if (navBtn && onNavigate) return onNavigate(navBtn.dataset.nav, navBtn.dataset.id)
      const compBtn = e.target.closest('[data-board-complete]')
      if (compBtn && onComplete) {
        onComplete(compBtn.dataset.boardComplete)
        life.celebrate(time)
        renderDrawer()
        return
      }
      const planBtn = e.target.closest('[data-board-plan]')
      if (planBtn && onPlan) {
        onPlan(planBtn.dataset.boardPlan)
        renderDrawer()
        return
      }
      const sanctuaryLenBtn = e.target.closest('[data-sanctuary-len]')
      if (sanctuaryLenBtn && onFocusDuration) {
        onFocusDuration(+sanctuaryLenBtn.dataset.sanctuaryLen)
        renderSanctuaryBar()
        return
      }
      const focusBtn = e.target.closest('[data-board-focus]')
      if (focusBtn && onFocus) {
        onFocus(focusBtn.dataset.boardFocus)
        sanctuary = true
        closeDrawer()
        renderSanctuaryBar()
        draw()
        return
      }
      const commBtn = e.target.closest('[data-commission]')
      if (commBtn && onCommission) {
        if (onCommission(commBtn.dataset.commission)) {
          life.celebrate(time)
          sound?.play('milestone')
          ping(width / 2, 540, 90)
          labels()
          renderDrawer()
          draw()
        }
        return
      }
      const arrangeBtn = e.target.closest('[data-arrange]')
      if (arrangeBtn) {
        eraPreview = null
        arranging = arrangeBtn.dataset.arrange
        closeDrawer()
        renderStageBar()
        renderArrangeBar()
        sound?.play('steer')
        camera.glideTo(836, 510, 1, 380)
        draw()
        return
      }
      const sigilBtn = e.target.closest('[data-sigil]')
      if (sigilBtn && onCustomize) {
        onCustomize({ sigil: sigilBtn.dataset.sigil })
        sound?.play('tick')
        labels()
        renderDrawer()
        draw()
        return
      }
      const colorBtn = e.target.closest('[data-color]')
      if (colorBtn && onCustomize) {
        onCustomize({ color: colorBtn.dataset.color })
        sound?.play('tick')
        labels()
        renderDrawer()
        draw()
        return
      }
      const hourBtn = e.target.closest('[data-hour]')
      if (hourBtn) {
        dayOffset = +hourBtn.dataset.hour - time
        visit++
        draw()
        return
      }
      const moodBtn = e.target.closest('[data-mood]')
      if (moodBtn && onCustomize) {
        onCustomize({ mood: moodBtn.dataset.mood })
        sound?.play('steer')
        renderDrawer()
        draw()
        return
      }
      const weatherBtn = e.target.closest('[data-weather]')
      if (weatherBtn && onCustomize) {
        onCustomize({ weather: weatherBtn.dataset.weather })
        sound?.play('steer')
        renderDrawer()
        draw()
        return
      }
      const mixBtn = e.target.closest('[data-mix]')
      if (mixBtn && (onMix || sound?.setMix)) {
        const key = mixBtn.dataset.mix
        if (onMix) {
          onMix(key)
        } else {
          const current = sound.mix?.()[key]
          sound.setMix({ [key]: !current })
          sound.play('tick', { done: !current })
        }
        renderDrawer()
        return
      }
    },
    { signal },
  )
  root.addEventListener(
    'change',
    (e) => {
      const field = e.target.dataset?.idField
      if (!field || !onCustomize) return
      onCustomize({ [field]: e.target.value })
      labels()
      draw()
    },
    { signal },
  )
  function dismiss() {
    if (arranging) {
      arranging = null
      renderArrangeBar()
      draw()
      return true
    }
    if (!manifest.hidden) {
      hideManifest()
      return true
    }
    if (openDrawer) {
      closeDrawer()
      return true
    }
    if (sanctuary) {
      sanctuary = false
      renderSanctuaryBar()
      draw()
      return true
    }
    return false
  }
  root.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return
      const action = { '+': 'in', '=': 'in', '-': 'out', 0: 'center' }[e.key]
      if (action) {
        e.preventDefault()
        command(action)
      }
    },
    { signal },
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        cancelAnimationFrame(frame)
        frame = null
      } else if (!paused) {
        elapsed = cityClock()
        schedule()
      }
    },
    { signal },
  )
  motion.addEventListener('change', () => play(!motion.matches), { signal })
  timerInterval = setInterval(() => {
    if (signal.aborted || document.hidden) return
    refreshWork()
    if (sanctuary) renderSanctuaryBar()
  }, 1000)
  labels()
  if (!paused && model.n >= 3) buildSequence(false)
  else currentWork = null
  play(!paused)
  const startFrame = eraFraming(model.n)
  camera.center(startFrame.x, startFrame.y, startFrame.zoom)
  function loadSkyline() {
    const sheets = [...model.regionWonders, ...model.districts].map((w) => w.sheet).filter((name) => !images[name])
    if (!sheets.length) return
    // A missing distant landmark should never block a visit to the square.
    loadNamedArt(sheets).then((loaded) => {
      if (signal.aborted) return
      Object.assign(images, loaded)
      draw()
    }).catch(() => {})
  }
  // The lights are asked for the first time a district shines.
  const lightsAsked = new Set()
  function loadDistrictLights(districts) {
    const wanted = districts.filter((d) => d.built === 3).map((d) => d.sheet + '-lights').filter((name) => !lightsAsked.has(name))
    if (!wanted.length) return
    wanted.forEach((name) => lightsAsked.add(name))
    loadNamedArt(wanted).then((loaded) => {
      if (signal.aborted) return
      Object.assign(images, loaded)
      draw()
    }).catch(() => {})
  }
  // The districts stand in front, so they arrive with the square. It still opens
  // if one can't be loaded.
  const lawnArt = loadNamedArt(model.districts.map((d) => d.sheet)).catch(() => ({}))
  loadArt(model.place, model.n)
    .then(async (loaded) => {
      Object.assign(loaded, await lawnArt)
      if (signal.aborted) return
      images = loaded
      loadSkyline()
      const wanted = [backdropFor(model.place, activeN()), ...marketArt(model.n)]
      if (wanted.some((name) => !images[name])) {
        const extra = await loadNamedArt(wanted).catch(() => ({}))
        if (signal.aborted) return
        Object.assign(images, extra)
      }
      draw()
      $('.townLoading').remove()
      schedule()
      if (game.chatter === false) return
      const pos = posture()
      const greeting = $('.townGreeting')
      if (pos && pos.tier >= 3) {
        greeting.innerHTML = aside(
          'ashlar',
          pos.tier >= 4
            ? 'The outer wall is under siege. Patch the breach and the bells will ring again.'
            : 'Raiders are testing the stones. Let’s shore up the wall.',
        )
        greeting.hidden = false
        greetingTimer = setTimeout(() => (greeting.hidden = true), 8000)
      } else if (stage() === 'misted') {
        greeting.innerHTML = aside('maud', townMist)
        greeting.hidden = false
        greetingTimer = setTimeout(() => (greeting.hidden = true), 8000)
      }
    })
    .catch((err) => {
      if (signal.aborted) return
      console.error(err)
      $('.townLoading').innerHTML =
        'Could not load the city. ' + button('town', 'Try again', 'small', id)
    })
  return {
    refresh(nextTasks, nextProjects, nextSupplyLines = supplyLines) {
      tasks = nextTasks
      projects = nextProjects
      supplyLines = nextSupplyLines
      const before = model
      model = townModel(game, tasks, projects, id, supplyLines)
      scenes = work()
      canvas.title = ''
      visible = model
      if (images) loadSkyline()
      const keep = model.routes.findIndex(
        (r) =>
          r.partner === route?.partner &&
          r.kind === route.kind &&
          r.from === route.from &&
          r.task === route.task &&
          r.target === route.target,
      )
      // Preserve hull, heading and stride when a survey reorders partners.
      const count = model.routes.length
      if (keep >= 0) routeOffset = (keep + count - Math.floor(sailing / voyageLength) % count) % count
      else {
        routeOffset = 0
        if (!manifest.hidden) hideManifest()
      }
      labels()
      if (openDrawer) renderDrawer()
      if (model.n !== before.n) {
        eraPreview = null
        currentWork = null
        life.celebrate(time)
        const needBg = backdropFor(model.place, model.n)
        const missing = [needBg, ...marketArt(model.n)].filter((name) => !images?.[name])
        if (images && missing.length) {
          loadNamedArt(missing).then((loaded) => {
            if (!signal.aborted) {
              Object.assign(images, loaded)
              draw()
            }
          })
        }
        queue = paused || model.n < 3 ? [] : construction(model.place, model.n).filter((b) => b.at > before.n)
        start = time
      } else if (currentWork && queue.length > 1) {
        visible = { ...model, land: plots(model.place, currentWork.at), n: currentWork.at }
      }
      draw()
    },
    celebrate() {
      life.ringBell(time)
      life.celebrate(time)
      renderSanctuaryBar()
      draw()
    },
    dismiss,
    stop() {
      controller.abort()
      clearTimeout(speechTimer)
      clearTimeout(greetingTimer)
      clearInterval(timerInterval)
      cancelAnimationFrame(frame)
    },
  }
}
