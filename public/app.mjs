import * as G from './game.mjs'
import { rules } from './rules.mjs'
import { startComparison, themePanel, choose, askOnce, addFromTheme, sendable, themeItems } from './themes.mjs'
import { portfolio, portfolioPanel, matchesWork, filters as workFilters, projectLabels } from './portfolio.mjs'
import { dayEnd, weekday } from './calendar.mjs'
import { beyond, sea as seaData, realms, musicTracks, anthem } from './world.mjs'
import { icon as i, coin, gem, meridianIcon, sun } from './icons.mjs'
import { callHost, troubleSaving } from './host.mjs'
import { startUsage } from './usage.mjs'
import { esc, button, empty, ib, linkButton, option, morphChildren, toolbar } from './dom.mjs'
import { count, facts, num, purse, shortDate, leaves } from './say.mjs'
import { createAudio } from './audio.mjs'
import { createMoments, milestones } from './moments.mjs'
import { createSiting } from './siting.mjs'
import { createFollies } from './folly-play.mjs'
import * as F from './folly-view.mjs'
import { createFx, reducedMotion } from './fx.mjs'
import { suggestLayout, applyLayout, undoLayout } from './layout.mjs'
import { layoutPanel } from './layout-panel.mjs'
import * as P from './panels.mjs'
import { comparison, planThird, switchChoice } from './preview.mjs'
import { brief, draftable, draftedBrief, draftKey, reach, reviewBrief, scoutBrief, taskRecord, turnBrief } from './brief.mjs'
import {
  agreedList, askNewList, askPanel, asOfMorning, bearingCard, bearingRequest, bearingSettings, buildList, course, createBearings, createVisit, daysSince, dueNow,
  holdFor, LIST, nextMorning, notYet,
  openWork as weighable, recentDays, standout, tidyBearing, today as bearingOf, toPlan, turnLine,
} from './bearing.mjs'
import * as Fill from './task-drafts.mjs'
import { createDrafts, draftConsent, draftNote, draftOffer, draftPanel, draftRequest, draftSettings, fitted, MODELS, modelName, tidyDrafter, validModel } from './drafts.mjs'
import { backlog, backlogTable, notesView, overdue, pullLinks, summary } from './backlog.mjs'
import {
  ambiguousBanner,
  azurePrUrl,
  azureProjectIds,
  azureSiblingCities,
  azureUrl,
  chooseCity,
  hasAzureWork,
  setTeamChoices,
  teamWorkPanel,
  unresolvedAmbiguous,
} from './azure-work-items.mjs'
import { groupName, groupOf, groupWaiting, join, mates, outings, sharedNote, strayed } from './groups.mjs'
import { leftPanel, listed, progress, tickList } from './left.mjs'
import { buildHold, envoys, flights, handoff, keepFindings, lanes, phases, returnVerified, returnedErrands, REVIEW_LIMIT, send, SIGNAL_KINDS, yours } from './handoff.mjs'
import { realmMap, siteBadge } from './realm-map.mjs'
import { navigation, knowledgeMatch, studyAction, studyDesk, linkedCity, unavailableCity, linkedRealm, realmPreviews, realmTitles, returningFromRealm } from './destinations.mjs'
import { agentOptions, staleRefresh } from './setup.mjs'
import { connectionPanel, connectionRequest } from './connections.mjs'
import { destination, statusReady, preferredBackend, rememberBackend } from './backends.mjs'
import { cleanupBrief, cleanupSteps } from './cleanup.mjs'
import { buildFrom, dispatchable, linkedBrief, openSessions, request, sessionBrief } from './sessions.mjs'
import { future, land, milestone, site } from './cities.mjs'
import { firstSight, homecoming, cityPortrait, replaySet, playback } from './homecoming.mjs'
import { offlineNotice, visitTown } from './town.mjs'
import { workScenes, observeSessions } from './town-work.mjs'
import { couriers, createMorning } from './dispatch.mjs'
import { answer, answersOnDay } from './answers.mjs'
import { closeIt, openCheckDesk } from './check-desk.mjs'
import { batchTitle, clearDesk, isKnowledgeTask, dayMadeDesk, dayMadeHead, obsidianLink, openBatchDesk, openDesk, waiting } from './desk.mjs'
import { answers, CHECK, checkIdFrom, checksToAsk, lastLeft } from './question.mjs'
import {
  advisorButton,
  advisorEnabled,
  advisorRequest,
  advisorSettingsView,
  chosenAdvisorBackend,
  openAdvisorModal,
  tidyAdvisor,
} from './advisor.mjs'
import {
  batchClassificationView,
  chosenDailyBackend,
  dailyAgentEnabled,
  dailyAgentRequest,
  dailyAgentSettingsView,
  disputeRepairLink,
  nextDailyJob,
  restoreRepairLink,
  runDailyJob,
  tidyDailyAgent,
} from './daily-agent.mjs'
import { aCalling, calling, callingNews, callingOf, callingView, pickCalling, settleCallings, takesCalling } from './calling.mjs'
import { applyActivity } from './arrivals.mjs'
import {
  COURT_MIN_BATCHES,
  cleanOneLine,
  DAY_VERDICTS,
  batchDeskId,
  batchIdFromDesk,
  dailyBatches,
  findBatch,
  judgeBatch,
  judgeTeammateBatch,
  kindLabel,
  linkedTasks,
  openBatches,
  projectHost,
  settleBatches,
  teammateBatches,
  verdictsOnDay,
} from './batches.mjs'
import { dayOutlook, payDays } from './day-pay.mjs'
import { answerVerdict, repairRates, settleVerdicts, tellVerdicts, waitingVerdicts } from './outcomes.mjs'
import { embark, sail, steer, islands, voyage } from './voyage.mjs'
import { leg, lightShores, ocean, seaControls, seaStage, veil, chartPanel, islandPanel, lapName } from './sea.mjs'
import { animate } from './atmosphere.mjs'
import { camera, home, zoom, center, glide, isAt, settle, view as mapView } from './camera.mjs'
import { applySurvey, errandCheck, frontier, keepItems, keptOf, lights, noteStanding, postures, realmLight, standingOn, unwaive, upstreamPerils, waive, waivedList } from './upkeep.mjs'
import { allLeagues, jointBacklog, leagueHarmony, leaguesOf, removeLeague, suggestLeagues, skipLeague, formLeagues, undoLeagues } from './leagues.mjs'
import { KNOWLEDGE_ERRAND_KINDS, evidenceItems, itemName, kinds } from './errands.mjs'
import { applyRenown, channels, cityStanding, logDispatch, realmStanding } from './renown.mjs'
import { applyTreaties, foreignPorts } from './foreign.mjs'
import {
  ESTATE_STAGES,
  applyAthenaeum,
  applyKnowledgeErrands,
  charterBrief,
  critiqueBrief,
  ensureAthenaeumPins,
  estateLights,
  estatesOf,
  estateStanding,
  keepKnowledgeErrandItems,
  keepKnowledgeItem,
  knowledgeErrandCheck,
  knowledgeUpkeep,
  linkedNotesFor,
  pinEstate,
  triageBrief,
  waiveKnowledgeErrand,
} from './athenaeum.mjs'
import { canProclaim, counsel, decree, decreeEarnedCount, decrees, describeOffers, freshCounsel, proclaim, tomorrowCounsel } from './decrees.mjs'
import { advance, horizon, nearest } from './ages.mjs'
import { catalog as baseBreakthroughs, mergeStoryPacks } from './breakthroughs.mjs'
import {
  answerQuestion,
  buyUnlock,
  canBuyUnlock,
  canSwapBatch,
  checkCountSparks,
  ensureBreakthroughs,
  extraBuildSlots,
  hasUnlock,
  markSeen,
  markUnlockUsed,
  planLimit,
  selectBreakthrough,
  skipQuestion,
  sparkKindsForTask,
  swapBatch,
  syncBreakthroughs,
  triggerSparks,
  undoUnlock,
  undoablePurchase,
  unlockPrice,
} from './breakthrough-rules.mjs'
import {
  breakthroughHud,
  hallPanel,
  morningBreakthroughInsert,
  storyPacksSettingsBox,
  storyPanel,
  tomorrowDecreesPreview,
  unlockPurchaseBar,
} from './breakthroughs-ui.mjs'
import { judge, outlook, roadmapBrief, roadPanel, roadTag, wanting } from './roadmap.mjs'
import * as R from './realm.mjs'
import {
  acknowledgeIntro,
  allRevealed,
  anyRevealed,
  evaluateReveals,
  introCard,
  introMeta,
  isRevealed,
  linkedDestination,
  MODAL_HASHES,
  partsForAction,
  pendingIntros,
  revealAll,
  revealPart,
  suggestedCity,
  visibleTabs,
} from './reveal.mjs'
import * as W from './wonders.mjs'
import * as C from './campaigns.mjs'
import * as J from './journey.mjs'
import * as D from './dialogue.mjs'
import { advisorBar, aside, bubble, cast, face } from './cast.mjs'
import { createPrologue } from './prologue.mjs'
import * as hostWatch from './watch.mjs'
import * as E from './evening.mjs'
import { clearLights, lightCities, lightGarden } from './lamps.mjs'
import { districtsOf, markTold, newlyOpen, raiseDistrict } from './calling-districts.mjs'
import { districtsView, litDistricts, mapDistricts, openNews, portraitDistricts, spotFor, titleOf } from './district-view.mjs'
import * as M from './morning.mjs'
import { snapshot } from './visits.mjs'
import { buyCommission, cityProfile, customizeCity, driftBottle, tidyMapName } from './delight.mjs'
import { mapName, mapNameField, plateLabel, plateName, whenNamed } from './nameplate.mjs'
import {
  createMorningClock,
  disablePlayReport,
  enablePlayReport,
  exportWeeklyReport,
  partForScreen,
  playReportEnabled,
  recordDecree,
  recordMorningFinished,
  recordPartOpened,
  recordVerdict,
} from './play-report.mjs'
import { admireWonderFX, bindWorldToys, goldArc, seasonDrift, sendCaravans, siegeLiftFX, unlockSparks } from './world-toys.mjs'

const $ = (s) => document.querySelector(s)
const dialog = $('#overlay'),
  stage = $('#stage'),
  introEl = $('#intro')
const sound = createAudio({ tracks: musicTracks })
const fx = createFx()
const moments = createMoments(sound, dialog)
const openedAt = Math.floor(Date.now() / 1000) * 1000
// Watch and survey run separately. Let the actual seal award own the
// sound for a new foreign merge, even when it comes on the next survey.
const pendingTreaties = new Set()
function markProgress(changes) {
  return moments.add(milestones(game, correspondents, projectName, changes))
}
const chime = (notes, length) => sound.chime(notes, length)
function audioScene() {
  if (state.page === 'town') return 'town'
  return state.sea ? 'sea' : 'world'
}
function audioTheme() {
  if (state.btMusic && ['breakthroughs', 'breakthrough-story'].includes(state.page)) return state.btMusic
  if (state.page === 'town') return 'town'
  if (state.sea) return seaData.music || 'sea'
  return G.maps[game?.region || 0]?.music || 'crownlands'
}
function syncAudio() {
  if (!game) return
  // The prologue brings its own music and keeps the harbor quiet.
  sound.configure({
    sound: opening ? opening.loud : game.sound,
    ambience: !opening && game.ambience !== false,
    music: !opening && game.music !== false,
    scene: opening ? 'none' : audioScene(),
    musicTheme: audioTheme(),
    season: G.season(game),
    focus: !!game.timer,
  })
}
for (const evt of ['pointerdown', 'keydown']) {
  document.addEventListener(evt, () => sound.unlock(), { once: true, passive: true })
}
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
  btTab: 'starter',
  btAge: 1,
  btMusic: '',
  btUnveiling: '',
  btQuizAnswer: null,
  playReportWeek: '',
  playReportFormat: 'markdown',
  folded: matchMedia('(max-width:680px), (max-height:560px)').matches,
}
const morningClock = createMorningClock()
const usage = document.body.hasAttribute('data-usage') ? startUsage() : null
let lastRecordedPart = ''
const inMorningFlow = () =>
  ['report', 'council', 'day'].includes(state.page) ||
  state.stack.some((frame) => ['report', 'council', 'day'].includes(frame.page))
function syncMorningClock() {
  if (!game || !playReportEnabled(game) || document.hidden) {
    morningClock.pause()
    return
  }
  const day = G.slotFor(game).day
  const finished = game.rise?.day === day && game.rise?.planned === true
  if (!finished && inMorningFlow()) morningClock.enter(day)
  else morningClock.pause()
}
function trackPartOpened(screenKey) {
  const part = partForScreen(screenKey)
  if (!part) {
    lastRecordedPart = ''
    return
  }
  if (part === lastRecordedPart) return
  lastRecordedPart = part
  if (!game || !playReportEnabled(game)) return
  if (recordPartOpened(game, part, G.slotFor(game).day)) store(true)
}
let btCatalog = baseBreakthroughs
let btPackProblems = []
let btPackFolder = '.private/story-packs'
let inventory,
  game,
  version,
  tasks,
  projects,
  labels,
  campaign,
  sorted,
  scene,
  cleanup,
  noticeTimer,
  undoGame,
  opening = null,
  saveBlock = false,
  saving = Promise.resolve(),
  busy = false
// The survey is what the checkouts look like now. `light` is what it means.
let watch = { events: [], teammates: [], errors: [] }
let signals = { cities: {}, outreach: {}, errors: [] }
let correspondents = null
let survey,
  light = new Map(),
  posture = new Map(),
  roads = new Map(),
  scouting,
  signalTimer,
  surveyNote = ''
const mistDrawn = new Map()
const siegeDrawn = new Map()
const isErrand = (t) => t?.source === 'errand'
const isKnowledgeErrand = (t) => !!(t && isErrand(t) && (t.estate || KNOWLEDGE_ERRAND_KINDS.has(t.kind)))
const deeds = (id) => G.earned(game).filter((e) => e.project === id).length
const errandsOf = (id) =>
  sorted.filter((t) => isErrand(t) && t.project === id && t.status !== 'done')
const openWork = (id) => sorted.filter((t) => t.project === id && active(t) && !isErrand(t))
const callingFor = (id) => (takesCalling(game, projects.get(id), light) ? calling(callingOf(game, id)) : null)
const projectName = (id) => projects.get(id)?.name || id
const projectLabel = (id) => labels.get(id) || projectName(id)
const taskList = () => game.plan.map((id) => tasks.get(id)).filter(Boolean)
const slots = () => game.pins.flat()
const hash = (id) => [...id].reduce((n, c) => n + c.charCodeAt(0), 0)
function style(id) {
  const s = slots().indexOf(id)
  return s === -1 ? hash(id) % 6 : s % 6
}
function crest(id, size = 17) {
  if (game && id && G.isEstate(game, id, correspondents)) {
    return `<span class="crest" style="--bg:#1d5f5b">${i('quill', size)}</span>`
  }
  const custom = game && id ? cityProfile(game, id) : null
  const bg = custom?.color || colors[style(id)]
  const sig = custom?.sigil || sigils[style(id)]
  return `<span class="crest" style="--bg:${bg}">${i(sig, size)}</span>`
}
function visitLabel(n) {
  if (n === 0) return 'Visit clearing'
  if (n < 3) return 'Visit camp'
  if (n < 12) return 'Visit village'
  return 'Visit city'
}
// Errand titles repeat from city to city.
const short = (t) => (t.source === 'errand' ? projectName(t.project) + ' · ' : '') + t.title
async function api(path, body) {
  const response = await callHost(
    '/api/' + path,
    body
      ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }
      : {},
  )
  if (!response.ok)
    throw Object.assign(
      new Error(
        response.status === 409
          ? 'Another window saved a newer game. Reload to use it.'
          : `Meridian ran into a problem (error ${response.status}). Try again, or restart it on your computer.`,
      ),
      { status: response.status },
    )
  return response.json()
}
function recalculate() {
  ;({ tasks, projects, campaign } = G.catalog(inventory, game, Date.now(), correspondents))
  labels = projectLabels(projects)
  const estates = estatesOf(game, correspondents)
  ensureAthenaeumPins(game, estates, correspondents)
  const cityLight = lights(game, survey, projects, watch.viewer, Date.now(), inventory?.portfolio)
  const estLight = estateLights(game, estates, correspondents, Date.now(), tasks)
  light = new Map([...cityLight, ...estLight])
  posture = postures(game, light)
  const scores = new Map([...tasks].map(([id, t]) => [id, G.urgency(t, game)]))
  sorted = [...tasks.values()].sort(
    (a, b) =>
      scores.get(a.id) - scores.get(b.id) ||
      (a.due || '~').localeCompare(b.due || '~') ||
      (b.finished || 0) - (a.finished || 0),
  )
  roads = new Map(
    [...projects.values()]
      .filter((p) => !p.estate)
      .map((p) => [
        p.id,
        outlook(game, p, survey?.cities[p.id], light.get(p.id), openWork(p.id), !!inventory.synced[p.id]),
      ]),
  )
}
function revealContext() {
  const wonderAffordable = G.maps.some((_, r) =>
    G.wonders.some((__, n) => W.prospect(game, r * G.wonders.length + n).state === 'ready'),
  )
  const crossRoutes = routes().length
  const mapped = new Set(slots().filter(Boolean))
  const supplyLines = (inventory?.supplyLines || []).filter(
    (line) => line.from !== line.to && mapped.has(line.from) && mapped.has(line.to),
  ).length
  const estates = estatesOf(game, correspondents).length
  const plannedProjects = new Set(
    (game.plan || []).map((tid) => tasks?.get?.(tid)?.project).filter(Boolean),
  ).size
  return {
    wonderAffordable,
    crossRoutes,
    supplyLines,
    estates,
    plannedProjects,
    hasRisingWonder: G.works(game).length > 0,
  }
}
function syncReveals() {
  if (!game || !tasks || !projects) return []
  return evaluateReveals(game, revealContext())
}
function currentStarter() {
  if (!game || !tasks || !projects) return ''
  return suggestedCity(game, tasks, projects, G.suggest(game, tasks, 3))
}
function revealFor(act, id = '') {
  if (!game || !act) return false
  const parts = partsForAction(act, id, {
    starter: currentStarter(),
    isEstate: !!(id && G.isEstate(game, id, correspondents)),
  })
  let changed = false
  for (const part of parts) {
    if (revealPart(game, part)) changed = true
  }
  return changed
}
let introTimer = null,
  activeIntro = ''
function clearIntroGlow() {
  for (const el of document.querySelectorAll('.revealGlow')) el.classList.remove('revealGlow')
}
function applyIntroGlow(part) {
  clearIntroGlow()
  const selector = introMeta(part)?.highlight
  if (!selector) return
  for (const el of document.querySelectorAll(selector)) el.classList.add('revealGlow')
}
function hideIntro() {
  clearTimeout(introTimer)
  introTimer = null
  clearIntroGlow()
  activeIntro = ''
  if (introEl) {
    introEl.hidden = true
    introEl.replaceChildren()
  }
}
function canShowIntro() {
  if (!game || !introEl || game.chatter === false || opening || dialog.open || document.hidden) return false
  if (document.body.classList.contains('ceremony') || $('#world')?.classList.contains('siting')) return false
  if (moments.pending() || document.querySelector('.moments')) return false
  return true
}
function scheduleIntro(delay = null, { focus = false } = {}) {
  clearTimeout(introTimer)
  introTimer = null
  if (!game || !introEl) return
  const pending = pendingIntros(game)
  if (!pending.length || game.chatter === false) return hideIntro()
  if (!canShowIntro()) {
    hideIntro()
    if (!opening && !dialog.open && !document.hidden) {
      introTimer = setTimeout(() => scheduleIntro(200), 900)
    }
    return
  }
  const part = pending[0]
  if (activeIntro === part && !introEl.hidden && Number(introEl.dataset.count) === pending.length) {
    applyIntroGlow(part)
    return
  }
  const wait = delay ?? (reducedMotion() ? 0 : activeIntro ? 220 : 450)
  const present = () => {
    introTimer = null
    if (!canShowIntro()) {
      if (!opening && !dialog.open && !document.hidden) introTimer = setTimeout(() => scheduleIntro(200), 900)
      return
    }
    const current = pendingIntros(game)
    if (!current.length) return hideIntro()
    const next = current[0]
    activeIntro = next
    introEl.dataset.part = next
    introEl.dataset.count = String(current.length)
    introEl.innerHTML = introCard(next, current.length)
    introEl.hidden = false
    applyIntroGlow(next)
    if (focus) introEl.querySelector('[data-act="intro-open"]')?.focus({ preventScroll: true })
  }
  if (wait <= 0) present()
  else introTimer = setTimeout(present, wait)
}
function save(yields = false) {
  if (G.settle(game).length) marvels.herald()
  dismissNotice()
  recalculate()
  C.conclude(game, tasks, inventory)
  if (campaign && !game.campaign) recalculate()
  syncReveals()
  store(yields)
}
const saved = () => saving.then(() => !$('#save-error').textContent)
// Two open windows settle the same day. A save that only does the game's own
// bookkeeping yields to the other window, unless the player has acted since.
let stores = 0
function store(yields = false) {
  const copy = structuredClone(game)
  const turn = ++stores
  saving = saving
    .then(async () => {
      if (saveBlock) return
      version = (await api('save', { version, game: copy })).version
      $('#save-error').replaceChildren()
      holdSoon()
    })
    .catch(async (err) => {
      const stale = err.status === 409
      if (stale && yields) {
        const latest = await api('save').catch(() => null)
        if (latest?.game && turn === stores && !undoGame) {
          adopt(latest)
          return renderWorld()
        }
      }
      usage?.failed('save')
      saveBlock = stale
      const trouble = troubleSaving(err, stale)
      $('#save-error').innerHTML =
        `<p><strong>${trouble.title}</strong> ${esc(trouble.text)}</p>${button(stale ? 'reload' : 'retry', stale ? 'Reload' : 'Try again', 'small')}${button('export', 'Download a copy', 'small')}`
    })
}
// Wonders keep their own staging. The map asks it to catch up when it shows.
const onMap = () => !!game && !dialog.open && !state.sea && !state.athenaeum && !opening
// Bring the map of a region to the front.
function reachMap(region) {
  if (state.sea || state.athenaeum || region !== game.region) travel(region)
  else if (dialog.open) go('world')
}
const siting = createSiting({ stage, onMap, rejoin: () => onMap() && $('#hud .craft:not(.btHud)')?.focus({ preventScroll: true }) })
const follies = createFollies({
  stage,
  sound,
  fx,
  siting,
  game: () => game,
  refresh() {
    if (dialog.open) return update()
    save()
    renderWorld()
  },
  draw() {
    drawLandmarks()
    drawLamps()
  },
  notify,
  remark,
  reach: reachMap,
})
const marvels = W.createWonders({
  stage,
  sound,
  siting,
  game: () => game,
  onMap,
  save,
  store,
  render: () => renderWorld(),
  notify,
  remark,
  reach: reachMap,
  turn(region) {
    game.region = region
    update()
    dialog.querySelector('.ledger [aria-pressed="true"]')?.focus()
  },
  crowned,
})
function crowned() {
  fx.cheerFox()
  // The ceremony took most of the time an Undo gets, so start it again.
  if (undoGame) {
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(dismissNotice, 6000)
  }
  beckon()
}
function beckon() {
  const road = horizon(game)
  if (!road.ready) return
  // An Undo on screen keeps its place until it has had its time.
  if (undoGame) setTimeout(beckon, 1500)
  else notify('The realm is ready for the ' + road.next + '.', button('build', 'Begin it', 'small'))
}
function dismissNotice() {
  clearTimeout(noticeTimer)
  undoGame = null
  $('#notice').classList.remove('visible')
}
// `said` lets one of the council add a line under the news.
function notify(text, actions = '', prior = null, said = null) {
  dismissNotice()
  hush()
  undoGame = prior
  const target = $('#notice')
  ;(dialog.open ? dialog : $('#news')).append(target)
  const line = said ? `<small><b>${cast[said.who].name}</b> ${esc(said.line)}</small>` : ''
  target.innerHTML = (said ? face(said.who) : '') + '<span>' + esc(text) + line + '</span>' + actions
  target.classList.add('visible')
  // It waits a while for anyone still reading it or reaching for its button. A
  // pointer left there can't hold it, because surveys wait for an Undo to go.
  let waits = 8
  noticeTimer = setTimeout(function rest() {
    if (waits-- && $('#notice:is(:hover, :focus-within)')) noticeTimer = setTimeout(rest, 2500)
    else dismissNotice()
  }, actions ? 9500 : said ? 6500 : 3400)
}

// The council's voices. Nobody speaks up unasked with chatter off.
const voices = D.createVoices()
function remark(key, asked = false) {
  return game.chatter === false ? null : voices.remark(key, { asked, seed: game.history.length })
}

// Prod a portrait and it answers. Keep going and it has its own say again.
let prodded = {}
function poke(who) {
  const portrait = dialog.querySelector(`.castPoke[data-id="${who}"]`)
  const said = portrait?.parentElement.querySelector('.said')
  if (!said) return
  if (prodded.said !== said || said.textContent !== prodded.line)
    prodded = { said, own: said.textContent, n: prodded.said === said ? prodded.n : 0 }
  const line = D.pokes[who][prodded.n]
  prodded.n = line ? prodded.n + 1 : 0
  said.textContent = prodded.line = line || prodded.own
  fx.nod(portrait.firstElementChild)
  sound.play('voice', { who })
}

// The fox on the turn panel. He speaks when asked, and once a day unasked.
const asks = { land: 0, sea: 0 }
let foxTimer,
  greeted = ''
function speak(words, ms) {
  clearTimeout(foxTimer)
  state.says = words
  renderWorld()
  foxTimer = setTimeout(function rest() {
    // Leave the words up while someone is reading or reaching for the button.
    if ($('.foxSays:is(:hover, :focus-within)')) foxTimer = setTimeout(rest, 2500)
    else {
      hush()
      if (!dialog.open) renderWorld()
    }
  }, ms)
}
function hush() {
  clearTimeout(foxTimer)
  if (!state.says) return
  state.says = null
  $('.foxSays')?.replaceChildren()
}
function ask() {
  speak(state.sea ? D.askAtSea(asks.sea++, seaFacts()) : D.askFox(asks.land++, matters()), 14000)
  fx.cheerFox()
  sound.play('voice', { who: 'tolliver' })
}
function seaFacts() {
  const { target, missing, price, lap } = voyage(game)
  return { target: target ? { id: target, hint: islands[target].hint } : null, missing, price, lap, gold: game.gold }
}
// What is worth mentioning right now. Everything here must be true.
function matters() {
  const plan = taskList()
  const next = G.nextMove(game, tasks)
  const road = horizon(game)
  const showProjects = isRevealed(game, 'projects')
  const showWonders = isRevealed(game, 'wonders')
  const showExplore = isRevealed(game, 'explore')
  const showSessions = isRevealed(game, 'sessions')
  const here = game.pins[game.region].filter(Boolean)
  const starter = showProjects ? '' : currentStarter()
  const mapped = showProjects
    ? [...here, ...slots().filter((id) => id && !here.includes(id))].filter((id) => projects.has(id))
    : starter && projects.has(starter)
      ? [starter]
      : []
  const near = mapped
    .filter((id) => openWork(id).some((t) => t.status !== 'blocked'))
    .map((id) => {
      const [at, name] = future(site(game, id), deeds(id))
      return { id, at, name, city: projectName(id), left: at - deeds(id) }
    })
    .find((c) => c.left === 1)
  const mist = sorted.find((t) => active(t) && t.kind === 'quiet' && mapped.includes(t.project))
  const siegeTask = sorted.find(
    (t) => active(t) && isErrand(t) && t.tier >= 4 && mapped.includes(t.project),
  )
  const wonder = showWonders
    ? G.wonders
        .map((w, n) => ({ id: game.region * G.wonders.length + n, name: w.name }))
        .find((w) => W.prospect(game, w.id).state === 'ready')
    : null
  const { target, missing } = voyage(game)
  return {
    back: showSessions ? yours(team()) : 0,
    siege: siegeTask && { id: siegeTask.id, city: projectName(siegeTask.project), stuck: !!siegeTask.stuck },
    age: showWonders && road.ready ? road.next : '',
    done: plan.filter((t) => t.status === 'done').length,
    planned: plan.length,
    wonder,
    near,
    sea: showExplore && target && missing ? { missing } : null,
    mist: mist && { id: mist.project, city: projectName(mist.project) },
    campaign:
      isRevealed(game, 'tasks') && campaign?.open && campaign.open <= 3
        ? { id: campaign.id, title: campaign.title, left: campaign.open }
        : null,
    next: next && { id: next.id, title: short(next), unlocks: next.unlocks.length },
  }
}
// Say hello once on a day with nothing to report, after any real news.
function greet(since = Date.now()) {
  const key = 'meridian.hello.1'
  const day = G.today()
  try {
    greeted = localStorage.getItem(key) || greeted
  } catch {}
  // Someone who has already asked him something needs no greeting.
  if (asks.land || greeted === day || game.chatter === false || M.stepOf(game) === 'report') return
  const occupied =
    opening ||
    dialog.open ||
    state.sea ||
    document.hidden ||
    undoGame ||
    $('#notice.visible, .ceremony, .siting') ||
    document.body.classList.contains('ceremony') ||
    (introEl && !introEl.hidden) ||
    pendingIntros(game).length > 0
  // Once the day's work has begun, a greeting would only interrupt it.
  if (!occupied && (survey || Date.now() - since > 15000) && !state.folded) {
    greeted = day
    try {
      localStorage.setItem(key, day)
    } catch {}
    speak(D.hello(new Date().getHours(), matters()), 16000)
    fx.cheerFox()
  } else if (Date.now() - since < 90000) setTimeout(greet, 2000, since)
}

let visits,
  stopFilm,
  town,
  period = 'all'
let pendingLandfalls = []
let polling = false
let nextPoll, appliedCheck

function watchControls() {
  lastCount = game.history.length
  const automatic = G.earned(game).filter((e) => ['pr', 'issue', 'workitem'].includes(e.origin))
  const merges = automatic.filter((e) => e.origin === 'pr').length
  const cleared = new Set(automatic.flatMap((e) => e.links || [])).size
  const older = staleRefresh(hostWatch.lastHeard(watch) || (!watch.errors.length && watch.checked), 600000, watch.errors.length > 0)
  return `<div class="watchBox"><h3>${i('branch', 17)} ${esc(hostWatch.accounts(watch))}</h3>
 <div class="subtle">${esc(hostWatch.activityText(watch))} · ${merges} merged · ${automatic.length - merges} closed${cleared ? ' · ' + count(cleared, 'ticket') + ' cleared' : ''}</div>
 ${older ? `<div class="subtle">${older}</div>` : ''}
 ${watch.errors.length ? `<p class="due">${esc(hostWatch.unavailable(watch))}</p>` : ''}
 ${watch.enabled ? row(watch.paused ? '' : button('watch', 'Check now', 'small', 'check', '', watch.running ? 'disabled' : ''), button('watch', watch.paused ? 'Resume' : 'Pause', 'small', watch.paused ? 'resume' : 'pause')) : ''}</div>`
}

// The server keeps a durable activity journal. Materialize it on load and
// during play. A background read never races the user's versioned saves.
function collect(initial = false) {
  appliedCheck = watch.checked
  const before = Object.keys(game.arrivals || {}).length
  const beforeBatches = (game.batches || []).map((b) => `${b.id}:${b.prs.length}:${b.status}`).join('|')
  const newTickets = watch.tickets?.some((t) => game.changes[t.id]?.mergedPR !== t.pr)
  const earned = applyActivity(game, inventory, watch.events, watch.tickets)
  settleBatches(game, G.slotFor(game).day)
  const followed = followVerdicts()
  const afterBatches = (game.batches || []).map((b) => `${b.id}:${b.prs.length}:${b.status}`).join('|')
  const found = sail(game)
  if (G.settle(game).length) marvels.herald()
  const btRes = advanceBreakthroughs({
    sparkKinds: earned.flatMap((e) => sparkKindsForTask(null, e)),
    announce: !initial,
    autoOpen: false,
  })
  const live = initial ? [] : earned.filter((e) => e.time >= openedAt)
  const landed = live.length ? found : []
  pendingLandfalls.push(...landed)
  const marked = live.length && markProgress({ wins: live, landed })
  for (const e of live) {
    if (e.origin === 'pr' && light.get(e.project)?.stance === 'foreign' &&
        !game.portSeals.some((s) => s.id === e.project || s.repo?.toLowerCase() === e.repo.toLowerCase()))
      pendingTreaties.add(e.project)
  }
  const revealed = tasks && projects ? syncReveals() : []
  // The journal brings arrivals back on the next load, but not an outcome, whose
  // week may have run out by then.
  if (followed) store(true)
  return {
    marked: marked || live.some((e) => pendingTreaties.has(e.project)),
    earned,
    changed:
      followed ||
      newTickets ||
      found.length ||
      earned.length ||
      btRes.changed ||
      revealed.length > 0 ||
      before !== Object.keys(game.arrivals || {}).length ||
      beforeBatches !== afterBatches,
  }
}

// A host's answer proves nothing until the work it brought is in the save.
const heard = (host) => (watch.checked === appliedCheck ? hostWatch.heardFrom(watch, host) : 0)
// Settle verdicts that have had three mornings, and pay a short day that is now
// over. A report on screen tells the rest itself. Otherwise the next one will.
function followVerdicts() {
  const { settled, changed: news } = settleVerdicts(game, { heard })
  const made = payDays(game, { heard })
  const changed = made.length > 0 || news
  // The next report lists it, but gold that arrives after today's needs a word.
  const late = made.filter((e) => e.day < G.slotFor(game).day)
  if (late.length && M.readToday(game)) {
    notify(`You judged all your work from ${weekday(late[0].day)}, so the day is made · +${late.reduce((n, e) => n + e.gold, 0)} gold`)
  }
  if (settled.some((v) => v.outcome.gold)) advanceBreakthroughs({ announce: false })
  if (changed && onReport() && game.rise.on === G.slotFor(game).day) {
    tellVerdicts(game, game.rise.on)
    redrawReport()
  }
  return changed
}
const onReport = () => dialog.open && state.page === 'report'
function redrawReport() {
  const pos = $('.content').scrollTop
  show()
  $('.content').scrollTop = pos
}
// The player's word outranks a repair link, and can turn a verdict around.
function disputeRepair(id, note = '') {
  if (!disputeRepairLink(game, id, { note })) return false
  const before = game.gold
  followVerdicts()
  const paid = game.gold - before
  save()
  renderWorld()
  if (onReport()) redrawReport()
  notify('Repair link disputed. ' + (paid ? `Your verdict held up · +${paid} gold` : 'Your judgment overrides the daily agent.'))
  return true
}

function advanceBreakthroughs({ sparkKinds = [], announce = true, autoOpen = false } = {}) {
  if (!game) return { changed: false, completed: [], sparked: [] }
  const synced = syncBreakthroughs(game, { cat: btCatalog })
  const countSparks = checkCountSparks(game, { cat: btCatalog })
  const liveSparks = sparkKinds.length ? triggerSparks(game, sparkKinds, { cat: btCatalog }) : { sparked: [], completed: [] }
  const completed = [...synced.completed, ...countSparks.completed, ...liveSparks.completed]
  const sparked = [...countSparks.sparked, ...liveSparks.sparked]
  const changed = synced.advanced > 0 || completed.length > 0 || sparked.length > 0
  if (completed.length && announce) {
    const first = completed[0]
    sound.play('breakthrough')
    if (autoOpen && !['desk', 'edit', 'new', 'dispatch', 'sessions', 'morning'].includes(state.page)) {
      state.btUnveiling = first.id
      setTimeout(() => go('breakthrough-story', first.id), 120)
    } else {
      notify(
        'Breakthrough complete · ' + first.title,
        button('breakthrough-story', 'Read story', 'small', first.id),
        null,
        remark('breakthrough', true),
      )
    }
  } else if (sparked.length && announce) {
    const first = sparked[0]
    sound.play('spark')
    notify(
      'Spark lit · ' + first.title + ' (moved a third of the way)',
      button('breakthroughs', 'Hall', 'small'),
      null,
      remark('spark'),
    )
  }
  return { changed, completed, sparked }
}

async function loadStoryPacks(silent = true) {
  try {
    const payload = await api('story-packs')
    btPackFolder = payload.folder || '.private/story-packs'
    const merged = mergeStoryPacks(payload.packs || [], baseBreakthroughs)
    btCatalog = merged
    btPackProblems = [
      ...(payload.problems || []),
      ...(merged.rejectedPacks || []).map((p) => ({ file: p.id || p.title, errors: p.errors })),
    ]
    if (!silent) {
      renderWorld()
      if (['breakthroughs', 'breakthrough-story', 'settings'].includes(state.page)) show()
      notify(
        btPackProblems.length
          ? `Story packs reloaded (${btCatalog.packs?.length || 0} loaded, ${btPackProblems.length} with issues)`
          : btCatalog.packs?.length
            ? `Loaded ${count(btCatalog.packs.length, 'story pack')}`
            : 'No story packs found in ' + btPackFolder,
      )
    }
  } catch {
    if (!silent) notify('Could not read story packs from the local server.')
  }
}

// Keep active editors, undo snapshots and review forms intact.
function settled(allowReview = false) {
  const editing =
    dialog.open &&
    !['settings', 'chronicle', 'town', 'report', 'review', 'estate', 'estates', 'task', 'finish'].includes(state.page)
  return !document.hidden && (!editing || allowReview) && !undoGame && !busy && !saveBlock
}

const minutesOld = (id) => (Date.now() / 1000 - (survey?.cities[id]?.at || 0)) / 60
// Read mapped cities often. The rest of the shelf can wait half an hour.
function stale() {
  const mapped = new Set(slots())
  return [...projects.values()]
    .filter((p) => p.path && minutesOld(p.id) > (mapped.has(p.id) ? 0.15 : 30))
    .map((p) => p.id)
}

// Look at the checkouts. With `ids`, look again now, even at a fresh reading.
async function scout(ids) {
  if (scouting) await scouting
  scouting = (async () => {
    try {
      survey ||= await api('survey')
      const wanted = ids || stale()
      if (wanted.length) survey = await api('survey', { ids: wanted })
      surveyNote = ''
    } catch (err) {
      surveyNote = err.status === 404
        ? 'Restart Meridian to start surveying your repositories.'
        : 'Could not read your repositories. Retrying automatically.'
    }
  })()
  await scouting
  scouting = null
}

function announceCleared(cleared, landed, prior = null) {
  const gold = cleared.reduce((sum, e) => sum + e.gold, 0)
  const lifted = cleared.filter((e) => e.errand === 'quiet')
  const defended = cleared.filter((e) => e.errand === 'cve' || e.errand === 'secret')
  const [star] = defended.length ? defended : lifted.length ? lifted : cleared
  if (!moments.pending()) sound.play(defended.length ? 'siegeLift' : lifted.length ? 'mistLift' : 'errand', { gold })
  for (const id of new Set(cleared.map((e) => e.project))) {
    const liftedCity = lifted.some((e) => e.project === id)
    const defendedCity = defended.some((e) => e.project === id)
    celebrate(id, cleared.filter((e) => e.project === id).reduce((sum, e) => sum + e.gold, 0), {
      label: defendedCity ? 'Walls secured' : liftedCity ? 'Mist lifted' : '',
      grand: defendedCity || liftedCity,
    })
    if (defendedCity && !dialog.open && !state.sea && !state.athenaeum) {
      const slot = game.pins[game.region].indexOf(id)
      if (slot >= 0) siegeLiftFX(stage, G.maps[game.region].sites[slot])
    }
  }
  const text = defended.length
    ? 'Defenses restored at ' +
      (defended.length > 1 ? count(defended.length, 'city', 'cities') : projectName(star.project))
    : lifted.length
      ? 'The mist lifts from ' +
        (lifted.length > 1 ? count(lifted.length, 'city', 'cities') : projectName(star.project))
      : cleared.length > 1
        ? count(cleared.length, 'errand') + ' cleared'
        : projectName(star.project) + ' · ' + star.title
  const others = defended.length
    ? cleared.length - defended.length
    : lifted.length
      ? cleared.length - lifted.length
      : 0
  const starIsEstate = G.isEstate(game, star.project, correspondents)
  const away = starIsEstate
    ? !state.athenaeum || !(game.athenaeumPins || []).includes(star.project)
    : state.athenaeum || !game.pins[game.region].includes(star.project)
  const action = landed.length
    ? button('explore', 'Explore ' + islands[landed[0]].name, 'small')
    : away
      ? button('locate', 'Show me', 'small', star.project)
      : ''
  notify(
    text + (others ? ' · ' + count(others, 'more errand') : '') + ' · +' + gold + ' gold',
    action + (prior ? button('undo', 'Undo', 'text') : ''),
    prior,
    remark(lifted.length ? 'lifted' : 'errand:' + star.errand),
  )
}

// Pay every day that has ended once standing is known for every pinned city and vault Estate.
function standingReady() {
  const needsSurvey = slots().some(Boolean)
  const needsVault = (game.athenaeumPins || []).some((id) => id && id.startsWith('athenaeum:'))
  if (needsSurvey && !survey) return false
  if (needsVault && (!correspondents || correspondents.errors?.length)) return false
  return !!survey || !!correspondents
}
function settleNights() {
  if (!standingReady()) return []
  const nights = G.settleDays(game, stood)
  if (nights.length) trimPlan()
  return nights
}
const stood = (day) => {
  if (!standingReady()) return null
  const base = survey
    ? standingOn(game, day, { survey, projects, viewer: watch.viewer, portfolio: inventory?.portfolio, posture })
    : { lights: new Map(), postures: posture }
  const estLights = estateLights(game, estatesOf(game, correspondents), correspondents, dayEnd(day), tasks, true)
  return { ...base, lights: new Map([...base.lights, ...estLights]) }
}
// How the cities would count if the day ended now.
const tonight = () => stood(G.slotFor(game).day)
// Anything finished elsewhere, blocked or shelved has no reason to carry over.
function trimPlan() {
  const { done } = G.due(game)
  game.plan = game.plan.filter((id) => done.includes(id) || ['todo', 'doing'].includes(tasks.get(id)?.status))
}

// Turn a survey and signals into errands, defenses, renown and mist.
function reckon(force = false, { announce = true } = {}) {
  if ((!survey && !signals?.checked) || !(force || settled()))
    return announce ? [] : { cleared: [], landed: [] }
  const turned = G.roll(game)
  const followed = followVerdicts()
  const { posted, cleared, changed, shipped } = applySurvey(
    game,
    survey,
    projects,
    watch.viewer,
    Date.now(),
    signals,
    inventory?.portfolio,
    inventory?.supplyLines ?? null,
    inventory?.supplyUnread ?? null,
  )
  const sealCount = game.portSeals.length
  const renownEarned = [
    ...applyRenown(game, projects, survey, signals, Date.now(), light),
    ...applyTreaties(game, projects, light),
  ]
  const landed = cleared.length ? sail(game) : []
  pendingLandfalls.push(...landed)
  const seals = game.portSeals.slice(sealCount).filter((s) => pendingTreaties.delete(s.id))
  const marked = markProgress({ wins: cleared, seals, landed })
  // Let the mist part or siege break when the player next sees the city.
  for (const e of cleared) {
    if (e.errand === 'quiet' && !mistDrawn.has(e.project)) mistDrawn.set(e.project, 'misted')
    if ((e.errand === 'cve' || e.errand === 'secret') && !siegeDrawn.has(e.project)) siegeDrawn.set(e.project, 'besieged')
  }
  recalculate()
  const btCleared = cleared.length
    ? advanceBreakthroughs({
        sparkKinds: cleared.flatMap((e) => sparkKindsForTask(null, e)),
        announce: false,
      })
    : { changed: false, completed: [], sparked: [] }
  const nights = settleNights()
  const seen = !!survey && noteStanding(game, light, posture)
  const revealed = syncReveals()
  if (turned || followed || nights.length || seen || changed || renownEarned.length || btCleared.changed || revealed.length) save(!force)
  renderWorld()
  town?.refresh(tasks, projects)
  // The report can open before the first survey has counted the tribute.
  if (nights.length && onReport()) redrawReport()
  if (announce) {
    if (cleared.length) announceCleared(cleared, landed)
    else if (renownEarned.length) {
      const gold = renownEarned.reduce((sum, e) => sum + (e.gold || 0), 0)
      if (!marked && !renownEarned.every((e) => e.treaty)) sound.play('milestone', { gold })
      notify(
        renownEarned.length === 1
          ? renownEarned[0].title + (gold ? ' · +' + gold + ' gold' : '')
          : count(renownEarned.length, 'world milestone') + (gold ? ' · +' + gold + ' gold' : ''),
        button('chronicle', 'Chronicle', 'small'),
        null,
        remark('renown'),
      )
    } else if (shipped.length) {
      const cities = [...new Set(shipped.map((id) => projectName(game.errands[id].project)))]
      notify(
        cities.length > 1 ? `Fixes have shipped for ${count(cities.length, 'city', 'cities')}` : 'A fix has shipped for ' + cities[0],
        shipped.length > 1 ? button('needs', 'See them', 'small') : button('task', 'Defend', 'small', shipped[0]),
      )
    } else if (posted.some((id) => game.errands?.[id]?.kind === 'cve' && game.errands[id].critical)) {
      const siegeId = posted.find((id) => game.errands?.[id]?.kind === 'cve' && game.errands[id].critical)
      sound.play('siegeAlarm')
      notify(
        projectName(game.errands[siegeId].project) + ' is under siege from a critical CVE',
        button('task', 'Defend', 'small', siegeId),
        null,
        remark('siege'),
      )
    } else if (posted.length > 3)
      notify(
        count(posted.length, 'errand') + ' found in your repositories',
        button('needs', 'See them', 'small'),
      )
  }
  return announce ? cleared : { cleared, landed }
}

// "Check now" waits for a fresh answer. The caller reckons with it, so nothing
// clears behind its back in the meantime.
let signalWait = 0
async function freshSignals(ids) {
  signalWait++
  clearTimeout(signalTimer)
  const until = Date.now() + 60_000
  try {
    let data = await api('signals', { action: 'check', ids })
    while (data.running && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 800))
      data = await api('signals')
    }
    signals = data
  } catch {
    // Retry on the next session poll if the server was unavailable.
    return false
  } finally {
    signalWait--
  }
  if (signals.running) signalTimer = setTimeout(() => pollSignals(), 3000)
  return !signals.running && !signals.errors?.length
}

async function pollSignals(action = '', ids = null) {
  if (signalWait) return
  clearTimeout(signalTimer)
  try {
    const body = action ? { action, ...(ids ? { ids } : {}) } : undefined
    const data = await api('signals', body)
    if (signalWait) return
    const wasChecked = signals.checked
    signals = data
    if (signals.checked && signals.checked !== wasChecked) reckon()
    if (dialog.open && state.page === 'settings' && state.id === 'refresh') {
      const pos = $('.content').scrollTop
      show()
      $('.content').scrollTop = pos
    } else if (signals.checked === wasChecked && dialog.open && ['chronicle', 'city', 'task'].includes(state.page)) show()
    if (signals.running) signalTimer = setTimeout(() => pollSignals(), 3000)
  } catch {
    // Keep the cached values while marking the failed read.
    signals = { ...signals, running: false, errors: ['Unavailable'] }
    if (state.page === 'settings' && state.id === 'refresh') show()
  }
}

// Another window may have moved the game on. Pick up where it left off.
async function catchUp() {
  if (dialog.open || undoGame || $('#save-error').textContent) return
  await saving
  const latest = await api('save').catch(() => null)
  if (!latest?.game || latest.version <= version || dialog.open) return
  adopt(latest)
}
function adopt(latest) {
  version = latest.version
  game = G.migrate(latest.game, inventory)
  appliedCheck = null // That window may not have collected what this one had.
  syncAudio()
  recalculate()
}

// What T3 last said about each thread. The save only knows where tasks went.
const reports = new Map()
const checkedReturns = new Map()
const verifying = new Map()

async function refreshErrands(local, remote) {
  await scout(local)
  const needsSupplyRescan =
    local.length > 0 &&
    Object.values(game?.errands || {}).some(
      (e) => e && !e.done && e.kind === 'resupply' && local.includes(e.project),
    )
  if (needsSupplyRescan) {
    try {
      inventory = await api('refresh', { ids: [] })
      recalculate()
    } catch {
      // Keep the previous inventory if rescan fails.
    }
  }
  return remote.length ? freshSignals(remote) : !surveyNote
}

async function checkReturns(out) {
  const { local, remote } = returnedErrands(out, reports, checkedReturns)
  if (!local.length) return
  const previous = signals
  const pending = refreshErrands(local, remote)
  for (const project of local) verifying.set(project, pending)
  const refreshed = await pending
  for (const e of out) {
    if (!local.includes(e.project) || checkedReturns.get(e.id) !== e.thread) continue
    if (!returnVerified(e, previous, signals, refreshed)) checkedReturns.delete(e.id)
  }
  for (const project of local) if (verifying.get(project) === pending) verifying.delete(project)

  // A returned errand can be open for review. Never interrupt a draft or an undo.
  const task = tasks.get(state.id)
  const reviewing = dialog.open && ['task', 'desk'].includes(state.page) &&
    isErrand(task) && local.includes(task.project)
  const writing = dialog.querySelector('.deskFoot textarea, .deskNotes textarea:focus') ||
    dialog.querySelector('.deskNotes textarea')?.value
  if (!settled(reviewing && !writing)) return
  const cleared = reckon(true)
  if (reviewing && cleared.some((item) => item.task === task.receipt)) {
    if (state.page === 'desk') showDesk('')
    else show()
  }
}

// When a session was last sent back. T3 can call it idle until it starts again.
const resent = new Map()
let nextHail,
  hailing = false,
  hailNote = ''
const team = () => envoys(game, tasks, reports)
const envoyOf = (id) => game.envoys?.[id] && team().find((e) => e.id === id)

// Ask each agent how sent work is going, and say so when something comes back.
async function hail() {
  if (hailing) return
  clearTimeout(nextHail)
  const now = Date.now()
  const before = team()
  const out = before.filter((e) => statusReady(e.thread, resent.get(e.thread) || e.at, now)).slice(0, 40)
  if (out.length && !document.hidden) {
    hailing = true
    try {
      const { threads } = await request('states', {
        threads: out.map(({ project, thread }) => ({ project, thread })),
      })
      observeSessions(reports, out, threads)
      const polled = team().filter((e) => threads?.[e.thread])
      checkReturns(polled)
      hailNote = ''
    } catch (err) {
      // T3 may be closed. Keep its last word until it answers again.
      observeSessions(reports, out, null)
      hailNote = /Unknown session action|Restart Meridian/.test(err.message)
        ? 'Restart Meridian to follow your sessions.'
        : ''
    } finally {
      hailing = false
    }
    const was = new Map(before.map((e) => [e.id, e.phase]))
    const back = team().filter((e) => phases[e.phase].yours && was.get(e.id) === 'working')
    if (dialog.open && ['morning', 'together'].includes(state.page)) morning.draw()
    else refreshSessions()
    if (back.length && !undoGame) {
      sound.play('landfall')
      notify(
        back.length === 1
          ? short(back[0].task) + ' · ' + (isErrand(back[0].task) && verifying.has(back[0].project)
              ? 'Verifying…'
              : phases[back[0].phase].name)
          : count(back.length, 'session') + ' came back',
        button('desk', 'Review', 'small', back[0].id),
        null,
        back.every((e) => e.phase === 'back') ? remark('returned') : null,
      )
    }
  }
  if (Object.keys(game.envoys || {}).length)
    nextHail = setTimeout(hail, team().some((e) => !phases[e.phase].yours) ? 45000 : 180000)
}

function sessionProjects() {
  const vaultEstates = estatesOf(game, correspondents)
    .filter((e) => e.source === 'obsidian' && e.vault)
    .map((e) => ({ id: e.id, name: e.name, vault: e.vault, estate: true }))
  return [...inventory.projects, ...vaultEstates]
}

// Briefs that an agent writes. The store tracks them. This ties each to its task,
// and both pages that send work use it.
const drafts = createDrafts({ ask: draftRequest, changed: () => showDrafts() })
// The first request explains itself. This holds what the player has picked so far.
let draftAsk = null
let draftWatcher = null
const drafting = {
  job(id) {
    const t = tasks.get(id)
    const project = t && projects.get(t.project)
    if (!draftable(t, project) || isKnowledgeTask(t)) return null
    const stance = reach(project, light.get(t.project)?.stance)
    return {
      task: id, key: draftKey(t, stance), project: t.project, url: t.url || '', stance,
      record: taskRecord(t, projects, tasks, survey), model: drafting.model(),
    }
  },
  model: () => game.drafter?.model || MODELS[0][0],
  can: (id) => !!drafting.job(id),
  of(id) {
    const job = drafting.job(id)
    return job ? drafts.get(id, job.key) : { state: 'none' }
  },
  note: (id) => draftNote(drafting.of(id)),
  offer: (n) => draftOffer(n, drafting.model()),
  consent: (ids) =>
    draftAsk?.task === '*' && ids.length
      ? draftConsent({ ...draftAsk, many: ids.length, place: ids.length === 1 ? projectName(tasks.get(ids[0]).project) : 'each project' })
      : '',
  panel(id, clash = '') {
    if (!drafting.can(id)) return ''
    const t = tasks.get(id)
    const place = projectName(t.project)
    if (draftAsk?.task === id) return draftConsent({ ...draftAsk, place })
    return draftPanel(drafting.of(id), { task: id, place, model: drafting.model(), excerpt: t.source === 'azure', clash })
  },
  begin: (ids) => Promise.all(ids.map((id) => drafting.job(id)).filter(Boolean).map((job) => drafts.start(job))),
  stop: (id) => drafts.stop(id),
  // `list` is what a button for the whole page covers.
  press(el, list) {
    const { draft: name, for: task } = el.dataset
    const ids = task === '*' ? list : [task]
    if (name === 'start' && !game.drafter) draftAsk = { task, model: drafting.model(), daily: false }
    else if (name === 'start') drafting.begin(ids)
    else if (name === 'stop') drafts.stop(task)
    else if (name === 'plain' || name === 'use') drafts.plain(task, drafting.job(task)?.key, name === 'plain')
    else if (name === 'no') draftAsk = null
    else if (name === 'agree' && draftAsk) {
      game.drafter = tidyDrafter({ when: draftAsk.daily ? 'morning' : 'asked', model: draftAsk.model })
      draftAsk = null
      save()
      drafting.begin(ids)
    }
    showDrafts()
  },
  // Answers go into the brief as they are typed. True means it was ours.
  typed(el) {
    if (el.dataset.draftAnswer === undefined) return false
    const { draftAnswer: n, for: task } = el.dataset
    drafts.answer(task, drafting.job(task)?.key, Number(n), el.value)
    return true
  },
  chosen(el) {
    const { draftAnswer, draftModel, draftDaily } = el.dataset
    if (draftAnswer !== undefined) drafting.typed(el)
    else if (draftDaily !== undefined) draftAsk = { ...draftAsk, daily: el.checked }
    else if (draftModel === undefined) return false
    else if (draftAsk) draftAsk.model = el.value
    else if (game.drafter) {
      game.drafter = tidyDrafter({ ...game.drafter, model: el.value })
      save()
    }
    // A box that is being removed reports its last change on the way out, so
    // let that drawing finish first.
    setTimeout(showDrafts)
    return true
  },
  // Not while Settings is open: the player may be about to pick a cheaper model.
  early: () => game?.drafter?.when === 'morning' && !$('dialog[open] #draftOptions'),
  ahead() {
    if (drafting.early()) drafts.prepare(() => (drafting.early() ? morning.wanted().map(drafting.job).filter(Boolean) : null))
  },
  watch(fn) {
    draftWatcher = fn
    return () => { if (draftWatcher === fn) draftWatcher = null }
  },
}
function showDrafts() {
  draftWatcher?.()
  if ($('#morning')) morning.draw()
}

// Tasks that an agent drafts for a project with few left.
const fills = Fill.createFills({ ask: Fill.fillRequest, changed: (moved) => showFill('', moved) })
let fillModel = ''
// The cards open for editing, and what the player has typed in each so far.
let fillEditing = {}
let fillAnswers = {}
// An agent needs a copy of the project on this computer.
const canFill = (p) => !!(p?.path && !p.offline && !p.watchport && isRevealed(game, 'sessions'))
const isThin = (id) => Fill.openIn(tasks, id).length <= Fill.THIN
function thinNow() {
  // Drafts the player hasn't decided on come before any other thin project.
  const held = [...projects.values()].find((p) => canFill(p) && Fill.undecided(game, fills.get(p.id)).length)
  if (held) return Fill.thinLine({ id: held.id }, projectName(held.id), Fill.undecided(game, fills.get(held.id)).length)
  const unread = (p) => inventory.errors?.[p.id] || ((p.repo || p.host?.work) && !inventory.synced?.[p.id])
  const day = G.slotFor(game).day
  const thin = Fill.thinnest([...projects.keys()], {
    tasks,
    can: (id) => {
      const p = projects.get(id)
      const run = fills.get(id)
      // It already looked, and there was nothing more to decide.
      const dry = run?.state === 'ready' && !run.question && !Fill.undecided(game, run).length
      return canFill(p) && !!locationOf(id) && light.get(id)?.stance !== 'foreign' && !unread(p) && !dry
    },
    days: (id) => daysSince(survey?.cities?.[id]?.mine, day),
  })
  return thin ? Fill.thinLine(thin, projectName(thin.id)) : ''
}
function fillHtml(id) {
  const p = projects.get(id)
  const own = p?.repo && projectHost(p) === 'github' && light.get(id)?.stance === 'sovereign'
  const unread = (p?.repo || p?.host?.work) && (inventory.errors?.[id] || !inventory.synced?.[id])
  return Fill.fillPage(fills.get(id), {
    game, tasks, project: id, place: projectName(id),
    ownRepo: own ? p.repo : '',
    model: fillModel || Fill.fillModel(game),
    editing: fillEditing,
    answer: fillAnswers[id] || '',
    unread: unread ? `${projectName(id)}’s ${p.host?.kind === 'azure' ? 'work items haven’t' : 'issues haven’t'} been read, so a draft may repeat one.` : '',
  })
}
function showFill(focus = '', moved = null) {
  if (state.page === 'day' && $('#thin')) $('#thin').innerHTML = thinNow()
  const box = state.page === 'drafted' && $('#fill')
  // Another city's run has nothing to change here, and the player may be typing.
  if (!box || (moved && !moved.includes(state.id))) return
  const held = box.contains(document.activeElement) && document.activeElement
  const back = held && [held.dataset.act, held.dataset.id]
  const wasReading = !!box.querySelector('.reading')
  box.innerHTML = fillHtml(state.id)
  const run = fills.get(state.id)
  if (wasReading && !['waiting', 'reading'].includes(run?.state)) {
    const n = run?.tasks?.length
    $('#fillSays').textContent = !run ? '' : run.state === 'failed' ? run.error : n ? `${count(n, 'drafted task')} ready.` : run.question || 'Nothing more to add.'
  }
  const target = focus
    ? box.querySelector(focus)
    : back && (back[0] ? box.querySelector(`[data-act="${back[0]}"][data-id="${CSS.escape(back[1] || '')}"]`) : null)
  if (target) target.focus({ preventScroll: !focus })
  else if (held || focus) (box.querySelector('h2, button') || box).focus({ preventScroll: true })
}
function startFill(id) {
  const model = fillModel || Fill.fillModel(game)
  Fill.agree(game, model)
  save()
  fillEditing = {}
  return fills.start({ project: id, model, ...Fill.titlesFor(game, tasks, id), ...(fillAnswers[id]?.trim() ? { answer: fillAnswers[id].trim() } : {}) })
}
function keepDraft(id) {
  const found = fills.draft(id)
  if (!found || Object.values(game.copies).some((t) => t.drafted?.id === id)) return
  const task = Fill.taskFrom(found.draft, { id: 'task:' + crypto.randomUUID(), project: found.project, model: found.run.model, at: Date.now() })
  game.copies[task.id] = task
  save()
  renderWorld()
  sound.play('plan')
  showFill(`#draft-${id}`)
  notify('Kept in ' + projectName(found.project) + '. It pays when you finish it.')
}

// Today's bearing. The server asks the agent and keeps the answers. This builds
// the list from the newest backlog and shows what came back.
const bearings = createBearings({ ask: bearingRequest, changed: () => {
  showBearing()
  holdSoon()
  if (visit.again(bearings.get())) weighMorning(true)
} })
// What the player is choosing on the page that shows the list.
let weigh = null
// Plan the day keeps its cards until the player takes a bearing that came late.
let dayCourse = false
let bearingWhy = false
const visit = createVisit()
const wake = () => visit.wake(G.slotFor(game).day)
const canWeigh = () => isRevealed(game, 'sessions')
const bearingNow = () => bearingOf(bearings.get()?.days || [], G.slotFor(game).day)
const leagueList = () => allLeagues(game, inventory.portfolio)
function weighList({ aim = '', out = [], day = G.slotFor(game).day, as = game, holds = agreedList(game) } = {}) {
  const latest = arrived ?? inventory
  const world = latest === inventory ? { tasks, projects } : G.catalog(latest, game, Date.now(), correspondents)
  const open = new Set(weighable(game, world.tasks).map((t) => t.project))
  const unread = [...world.projects.values()].flatMap((p) => {
    if (p.watchport || !(open.has(p.id) || locationOf(p.id))) return []
    if (latest.errors?.[p.id]) return [{ id: p.id, why: 'the last read failed' }]
    return (p.repo || p.host?.work) && !latest.synced?.[p.id] ? [{ id: p.id, why: 'its issues haven’t been read' }] : []
  })
  return {
    ...buildList({
      game: as, tasks: world.tasks, projects: world.projects, leagues: leagueList(), day, aim, out, unread, holds,
      roads: (id) => survey?.cities?.[id]?.roadmap?.parts?.next || '',
      lastWorked: (id) => daysSince(survey?.cities?.[id]?.mine, day),
      past: bearings.get()?.days || [],
      slots: planLimit(as, day),
    }),
    world,
  }
}
const bearingJob = (made, more) => ({ agent: 'opus', day: G.slotFor(game).day, list: made.sent, ids: made.ids, mark: made.mark, ...more })
function bearingHtml(shown = []) {
  const entry = bearingNow()
  const status = bearings.get()
  return bearingCard({
    game, tasks, projectName, entry, shown,
    local: standout(game, tasks, leagueList()),
    run: status?.day === G.slotFor(game).day ? status : null,
    canAsk: canWeigh(),
    why: bearingWhy,
    sendable: bearingGroup(entry).length,
  }) + askNewList(game)
}
function showBearing() {
  const box = $('#bearing')
  if (box) {
    const inside = box.contains(document.activeElement)
    const weighing = !!box.querySelector('.weighing:not(.bad)')
    box.innerHTML = bearingHtml(state.page === 'day' ? daySlots : [])
    if (inside) $('#bearingTitle')?.focus({ preventScroll: true })
    const ready = weighing && !box.querySelector('.weighing') && bearingNow()
    if (ready) $('#bearingSays').textContent = 'Today’s bearing is ready. ' + (ready.answer.outcome || 'Nothing stands out.')
  }
  renderBearingSettings()
  if (!dialog.open) renderWorld(false)
}
// If the server couldn't have it ready, ask while they read the morning report.
async function weighMorning(fresh = false) {
  const day = G.slotFor(game).day
  if (!visit.here(day) || !canWeigh() || tidyBearing(game.bearing)?.when !== 'morning' || $('dialog[open] #bearingOptions')) return
  visit.hear(await bearings.pull(), day)
  const { aim, out } = tidyBearing(game.bearing)
  const made = weighList({ aim, out })
  const next = dueNow(game, bearings.get(), { day, list: made, tasks: made.world.tasks, arriving: visit.just() })
  if (fresh) visit.compared(bearings.get())
  if (next === 'keep') bearings.act('keep', { day, mark: made.mark }).catch(() => {})
  else if (next === 'ask') bearings.start(bearingJob(made, { automatic: true }))
}
// Leave the server a list for the next morning. It changes as the player works,
// so send it once things settle, or when they look away.
let holding = 0,
  morningList = ''
function holdSoon() {
  clearTimeout(holding)
  holding = setTimeout(holdMorning, 4000)
}
function holdMorning() {
  clearTimeout(holding)
  holding = 0
  const status = bearings.get()
  // Another window has the newer save, and will leave its own list.
  if (!status || saveBlock || status.state === 'weighing') return
  const { when, aim, out } = tidyBearing(game.bearing) || {}
  const today = G.slotFor(game).day
  visit.hear(status, today)
  const day = nextMorning(status, today, visit.here(today))
  if (!day) return
  const made = when === 'morning' && canWeigh() && weighList({ aim, out, day, as: asOfMorning(game, day) })
  const job = made ? holdFor(game, made, { day, list: made.sent, ids: made.ids, mark: made.mark }) : {}
  const now = JSON.stringify(job)
  if (now === morningList && status.held === (job.day || '')) return
  if (!job.list && !status.held) return
  morningList = now
  bearings.act('hold', job).catch(() => (morningList = ''))
}
// Ready tasks from a bearing that can go to agents as one group.
function bearingGroup(entry) {
  const view = entry && course(game, tasks, entry)
  const ready = (view?.rows || []).filter((r) => r.can && r.task && canGroup(r.task) && !groupOf(game, r.id))
  return new Set(ready.map((r) => r.task.project)).size > 1 ? ready : []
}
function weighPage() {
  const kept = tidyBearing(game.bearing)
  const older = agreedList(game) > 0 && agreedList(game) < LIST
  weigh ||= {
    // Whoever agreed to an older list sends that one, unless they tick the box.
    offer: older ? kept.when : '', left: !older || state.id === 'left',
    agent: 'opus', aim: kept?.aim || '', out: new Set(kept?.out || []), daily: kept?.when === 'morning' || state.id === 'daily', open: new Set(), agents: null,
  }
  page('Weigh everything', weighBody(), 'wide', 'Today’s bearing')
  if (!weigh.agents) {
    const draft = weigh
    bearingRequest('agents').then(({ agents }) => {
      draft.agents = agents
      if (weigh === draft && state.page === 'weigh') drawWeigh()
    }, () => {})
  }
}
const weighDraft = () => weighList({ aim: weigh.aim, out: [...weigh.out], holds: weigh.left ? LIST : agreedList(game) })
function weighBody() {
  const made = weighDraft()
  const groups = new Map()
  for (const t of weighable(game, made.world.tasks)) groups.set(t.project, [...(groups.get(t.project) || []), t])
  return askPanel({
    made, draft: weigh, agents: weigh.agents, projectName,
    groups: [...groups].map(([id, list]) => ({ id, tasks: list })).sort((a, b) => projectName(a.id).localeCompare(projectName(b.id))),
    days: recentDays(game, made.world.tasks, { before: G.slotFor(game).day }),
  })
}
function drawWeigh(again = '') {
  const content = $('.content')
  const top = content.scrollTop
  content.innerHTML = weighBody()
  content.scrollTop = top
  if (again) content.querySelector(again)?.focus({ preventScroll: true })
}
function weighChoice(el) {
  const what = el.dataset.weigh
  if (what === 'aim') return weighAim(el)
  if (what === 'agent') weigh.agent = el.value
  else if (what === 'daily') weigh.daily = el.checked
  // Unticking this answers the question on Plan the day.
  else if (what === 'left') Object.assign(weigh, { left: el.checked, declined: el.checked ? 0 : LIST })
  else if (what === 'out') weigh.out[el.checked ? 'delete' : 'add'](el.value)
  drawWeigh(`[data-weigh="${what}"]` + (what === 'out' ? `[value="${CSS.escape(el.value)}"]` : ''))
}
// Only the list changes while the player types, so the next press still lands.
function weighAim(el) {
  weigh.aim = el.value
  const shown = $('.weigh pre')
  if (shown) shown.textContent = JSON.stringify(weighDraft().sent, null, 1)
}
function askOnceForBearing() {
  const { agent, aim, daily, out, left, declined } = weigh
  const made = weighDraft()
  const before = tidyBearing(game.bearing)
  const when = agent === 'opus' ? (daily ? 'morning' : 'asked') : before?.when || 'asked'
  game.bearing = tidyBearing({ ...before, when, aim, out: [...out], agreed: left ? LIST : agreedList(game), ...(declined ? { declined } : {}) })
  save()
  weigh = null
  bearingWhy = false
  // The cards stay where they are until the player takes the answer.
  dayCourse = false
  bearings.start(bearingJob(made, { agent }))
  // Show the answer where it will arrive. Settings has nowhere for it.
  const from = state.stack.at(-1)?.page
  if (from) back()
  if (from !== 'day') go('bearing')
}

// The tie between an agent session and the task it was given.
function handoffFor(task) {
  const options = (t) => ({ stance: light.get(t.project)?.stance, kept: keptOf(game, t.id), signals, supplyLines: inventory?.supplyLines || [], lights: light })
  const jobOf = (t, mode, briefs) => {
    if (isKnowledgeTask(t)) {
      return { id: t.id, task: t, project: t.project, lane: 'scout', why: 'Read-only vault session', mode: 'scout', briefs, worktree: false }
    }
    const { lane, why } = handoff(t)
    // Conflict markers and a half-done merge exist only in the surveyed checkout.
    const worktree = !isErrand(t) || t.kind === 'quiet' || (t.defense && t.kind !== 'conflicts')
    return { id: t.id, task: t, project: t.project, lane, why, mode, briefs, worktree }
  }
  // Let the page rebuild a brief when its draft arrives or an answer changes.
  const drafted = (job, build) => {
    if (!drafting.can(job.id)) return job
    const rebuild = () => fitted(build(), drafting.of(job.id))
    return { ...job, rebuild, fit: rebuild() }
  }
  const knowledgeDraft = (t) => {
    const est = estatesOf(game, correspondents).find((e) => e.id === t.project)
    if (isKnowledgeErrand(t)) {
      const { items } = evidenceItems(t.kind, null, Date.now(), keptOf(game, t.id), null, {
        project: t.project,
        correspondents,
      })
      return t.kind === 'cooling_draft' && items.length === 1
        ? critiqueBrief(items[0], est)
        : triageBrief(t.kind, items, est)
    }
    return critiqueBrief(t, est)
  }
  const build = (t) => {
    const draft = drafting.of(t.id)
    return draft.state === 'ready'
      ? draftedBrief(t, draft, projects, light.get(t.project)?.stance)
      : sessionBrief(t, projects, tasks, survey, options(t))
  }
  // A session that takes over from a grouped one goes into the same group.
  const following = (job) => {
    const group = groupOf(game, job.id)
    if (!group) return job
    const others = mates(game, group, job.id, tasks).filter((m) => m.task)
      .map((m) => ({ title: m.task.title, project: projectName(m.task.project), done: m.done }))
    const note = '\n\n' + sharedNote(group, others)
    const noted = (fit) => ({ ...fit, text: fit.text + note })
    return {
      ...job,
      ...(job.rebuild && { rebuild: () => noted(job.rebuild()), fit: noted(job.fit) }),
      title: group.name + ' · ' + job.task.title,
      briefs: Object.fromEntries(Object.entries(job.briefs).map(([mode, text]) => [mode, text + note])),
    }
  }
  const scoutable = (t) =>
    isKnowledgeTask(t)
      ? knowledgeDraft(t)
      : scoutBrief({ ...t, memo: '' }, projects, tasks, survey, options(t))
  return {
    drafting,
    job:
      task &&
      drafted(
        jobOf(
          task,
          isKnowledgeTask(task) || handoff(task).lane === 'scout' ? 'scout' : 'build',
          isKnowledgeTask(task) ? { scout: scoutable(task) } : { build: build(task), scout: scoutable(task) },
        ),
        () => build(tasks.get(task.id) || task),
      ),
    last: (id) => game.envoys?.[id]?.thread,
    // Say why this task can't go out now, or nothing.
    async held(job) {
      const behind = await currentSave()
      if (behind) return behind
      const thread = game.envoys?.[job.id]?.thread
      if (thread && thread !== job.replaces) return 'This task already has a session. Close this draft to open it.'
      return morning.sending(job.id) === 'starting' ? 'This task is already being sent.' : ''
    },
    sending: (id, state, record) => morning.track(id, state, record),
    // The player closed Sessions before this answer came.
    missed(id, { message, unsure }) {
      const t = tasks.get(id)
      if (t) notify(short(t) + (unsure ? ' may have started. ' : ' did not start. ') + message,
        unsure ? button('recheck', 'Check', 'small', id) : button('dispatch', 'Open draft', 'small', id))
    },
    crowd: () => {
      const n = yours(team())
      return n >= REVIEW_LIMIT ? n : 0
    },
    envoy: (thread) => {
      const e = team().find((e) => e.thread === thread)
      return e && { ...e, title: short(e.task) }
    },
    seen: ({ id, status, waiting, branch }) => {
      const e = team().find((e) => e.thread === id)
      if (e && statusReady(id, resent.get(id) || e.at))
        reports.set(id, { ...reports.get(id), missing: false, status, waiting, branch, observedAt: Date.now() })
    },
    sent(id, thread, mode, group) {
      const t = tasks.get(id) || (critiqueDraft?.id === id ? critiqueDraft.task : null)
      if (!t) return
      G.remember(game, t)
      drafts.stop(id)
      checkedReturns.delete(id)
      const into = destination(thread) === 't3' ? group || groupOf(game, id) : null
      send(game, t, { thread, mode, group: into?.id })
      join(game, id, into)
      reports.set(thread, { status: 'running' })
      save()
      renderWorld()
      if (dialog.open) refreshSessions()
      clearTimeout(nextHail)
      nextHail = setTimeout(hail, destination(thread) === 't3' ? 45000 : 3000)
    },
    file: (id, thread) => morning.file(id, thread),
    aside(id) {
      delete game.envoys?.[id]
      join(game, id)
      if (id.startsWith('inquiry:')) delete game.copies[id]
      save()
      renderWorld()
      return detached(id)
    },
    // Reading a scout's report is enough to keep its list.
    found(e, report) {
      if (keepFindings(game, e, report)) save()
    },
    // Hold the builder to the checks its scout proposed.
    build(id, checks, report) {
      const e = envoyOf(id)
      // What a scout says is left isn't the whole finish line.
      if (e?.left) {
        this.found(e, report)
      } else if (checks.length && !tasks.get(id).checklist?.length) {
        G.change(game, tasks.get(id), { checklist: checks.map((text) => ({ text, done: false })) })
        save()
      }
      const t = tasks.get(id)
      // The build takes over from its scout, and from nothing else.
      const replaces = game.envoys?.[id]?.thread
      const text = () => buildFrom(build(tasks.get(id)), report)
      return { ...following(drafted(jobOf(t, 'build', { build: text(), scout: scoutable(t) }), text)), replaces }
    },
    review(id, thread) {
      const t = tasks.get(id)
      return {
        ...following(jobOf(t, 'review', { review: reviewBrief({ ...t, memo: '' }, projects, tasks, thread) })),
        worktree: !!thread.branch,
      }
    },
  }
}

const detached = (id) =>
  `Session detached. The ${tasks.get(id)?.source === 'errand' ? 'errand' : 'task'} stays open.` +
  (game.scouted?.[id] ? ' It keeps the scout’s list.' : '')

// Returned work is judged one task at a time, until the desk is clear.
let follow,
  charterDraft = null,
  critiqueDraft = null
function openCharter(inquiry, targetId = '', extraReport = '') {
  if (revealPart(game, 'sessions')) store(true)
  const target = targetId && inventory.projects.find((p) => p.id === targetId && p.path)
  if (!target) {
    charterDraft = { inquiry, extraReport }
    return go('charter-pick')
  }
  charterDraft = { inquiry, target, draft: charterBrief(inquiry, target, extraReport) }
  go('charter', target.id)
}
function openTeammateBatches() {
  return teammateBatches(watch.teammates || [], inventory, game, {
    dayOn: (time) => G.dayOn(game, time),
    lights: light,
  })
}
function todayBatchSlate() {
  return dailyBatches(game, openBatches(game), {
    day: G.slotFor(game).day,
    teammateList: openTeammateBatches(),
  })
}
function findDeskBatch(batchId) {
  return findBatch(game, batchId) || openTeammateBatches().find((b) => b.id === batchId) || null
}
// The last thing left to the player on a task whose work has just merged.
const deskChecks = () => checksToAsk(game, [...tasks.values()]).map((t) => ({ kind: 'check', id: CHECK + t.id, task: t }))
function deskQueue() {
  const slate = todayBatchSlate()
  return [
    ...waiting(team()).map((e) => ({ kind: 'envoy', id: e.id, envoy: e })),
    ...deskChecks(),
    ...slate.offered.map((item) => ({
      kind: 'batch',
      id: batchDeskId(item.batch.id),
      batch: item.batch,
      slot: item.slot,
      reason: item.reason,
    })),
  ]
}

// A task drafted from something the player found wrong.
function saveFollowUp(project, { title, notes, checklist }, of) {
  const id = 'task:' + crypto.randomUUID()
  game.copies[id] = {
    id,
    project,
    source: 'manual',
    title,
    status: 'todo',
    priority: 'high',
    due: '',
    dependency: '',
    blockedBy: [],
    role: 'ready-for-agent',
    requires: '',
    ref: '',
    notes: notes || '',
    memo: '',
    checklist: (checklist || []).map((text) => ({ text, done: false })),
    followupOf: of,
  }
  return id
}

// Pay for the day if that answer made it, and say so wherever it's reported.
const payDay = (day) => payDays(game, { heard }).filter((e) => e.day === day).reduce((sum, e) => sum + e.gold, 0)
const madeNote = (gold) => (gold ? ` · The day is made · +${gold} gold` : '')
// The third answer makes the day, and the desk says so. After that it moves
// straight on to the next question for as long as the player likes.
function moveOn(next, gold) {
  if (gold) return showDesk('__done__')
  if (todayBatchSlate().done) return showDesk(anotherQuestion() || '__done__')
  showDesk(deskQueue().some((item) => item.id === next) ? next : '')
}
function anotherQuestion() {
  const [batch] = todayBatchSlate().extra
  return deskChecks()[0]?.id || (batch ? batchDeskId(batch.id) : '')
}

// What each of a day's answers did, oldest first. Everything here is escaped.
function didToday(day) {
  const named = (text) => `<b>${esc(cleanOneLine(text, 120))}</b>`
  const followUp = (id) => (tasks.get(id) ? `${named(tasks.get(id).title)} is ready for the next Morning dispatch.` : 'Recorded.')
  const verdicts = verdictsOnDay(game, day).map((v) => {
    const batch = findBatch(game, v.id)
    const where = esc(projectName(v.project))
    const said = v.teammate
      ? `A teammate’s change in ${where}. This stays on your computer.`
      : v.verdict === 'problem'
        ? followUp(v.followUp)
        : `${batch ? named(batchTitle(batch)) : 'The change'} in ${where} stays as it is.`
    return { at: v.at, row: [v.verdict === 'problem' ? answers.off : answers.keep, said] }
  })
  const others = answersOnDay(game, day).map((a) => {
    const t = tasks.get(a.task)
    const title = named(t?.title || a.asked)
    return { at: a.at, row: [answers[a.choice], a.choice === 'off' ? followUp(a.followUp) : `Nothing is left in ${title}. ${t && t.status !== 'done' ? closeIt(t) : ''}`] }
  })
  return [...verdicts, ...others].sort((a, b) => a.at - b.at).map(({ row }) => row)
}

function deskPage() {
  const day = G.slotFor(game).day
  const slate = todayBatchSlate()
  const queue = deskQueue()
  const forceDone = state.id === '__done__'
  const batchId = forceDone ? '' : batchIdFromDesk(state.id)
  const requestedBatch = batchId ? findDeskBatch(batchId) : null
  const requestedCheck = tasks.get(checkIdFrom(state.id))
  const requestedEnvoy = !forceDone && !batchId ? envoyOf(state.id) : null
  const queuedMatch = requestedBatch ? queue.find((item) => item.id === batchDeskId(requestedBatch.id)) : null
  const chosen = forceDone
    ? null
    : requestedBatch
      ? queuedMatch || {
          kind: 'batch',
          id: batchDeskId(requestedBatch.id),
          batch: requestedBatch,
          reason: slate.done ? 'extra' : '',
        }
      : requestedEnvoy
        ? { kind: 'envoy', id: requestedEnvoy.id, envoy: requestedEnvoy }
        : lastLeft(requestedCheck)
          ? { kind: 'check', id: state.id, task: requestedCheck }
          : queue[0] || null
  state.id = chosen?.id || ''
  if (!chosen) {
    const finished = G.earned(game).filter((x) => G.dayFor(game, x) === G.today()).length
    const ready = sorted.some((t) => active(t) && canDispatch(t) && !game.envoys?.[t.id] && handoff(t).lane === 'send')
    if (slate.done) {
      return page(
        'The day is made',
        dayMadeDesk({
          did: didToday(day),
          followed: verdictsOnDay(game, day).some((v) => !v.teammate && v.verdict === 'accept'),
          nextId: anotherQuestion() || queue[0]?.id,
          ready,
        }),
        'desk asks',
        '',
        dayMadeHead(dayOutlook(game, day).paid),
      )
    }
    return page(
      'Review desk',
      clearDesk({ out: team().length, finished, ready, outlook: dayOutlook(game, day), judged: !!finished || game.history.some((e) => e.kind === 'verdict') }),
      'desk cleared',
    )
  }
  if (chosen.kind === 'batch') {
    const batch = chosen.batch
    const openList = openBatches(game)
    const swapCheck =
      !batch.teammate &&
      batch.status === 'open' &&
      !slate.done &&
      hasUnlock(game, 'swap_batch', btCatalog) &&
      openList.length >= 2
        ? (() => {
            const check = canSwapBatch(game, batch.id, openList, { cat: btCatalog })
            return { ...check, showReason: /two days in a row/.test(check.reason || '') }
          })()
        : null
    const canSendFollowUp = !batch.teammate && !!projects.get(batch.project)?.path
    closeSessions = openBatchDesk({
      page,
      batch,
      queue,
      project: projectName(batch.project),
      crest: crest(batch.project, 22),
      stacked: state.stack.length > 0,
      advisorBtn: batch.teammate ? '' : advisorButton(game, 'batch', 'Check against finish line', batch.id),
      renderClassification: batch.teammate
        ? null
        : (disputingId) => batchClassificationView(batch, game, { disputingId }),
      onDispute: disputeRepair,
      onRestoreDispute: (repairBatchId) => {
        if (!restoreRepairLink(game, repairBatchId)) return
        save()
        renderWorld()
        notify('Repair link dispute cleared.')
      },
      swap: swapCheck,
      outlook: dayOutlook(game, day),
      reason: chosen.reason || '',
      canSendFollowUp,
      onSwap: () => {
        const res = swapBatch(game, batch.id, openBatches(game), { cat: btCatalog })
        if (!res.ok) return notify(res.reason)
        sound.play('plan')
        save()
        renderWorld()
        const updated = todayBatchSlate()
        const nextBatch = updated.offered[0]?.batch || res.replacement
        showDesk(batchDeskId(nextBatch.id))
        notify('Batch swapped for ' + projectName(nextBatch.project))
      },
      resolveLinked: (hostLinked) =>
        linkedTasks(batch, {
          game,
          inventory,
          tasks,
          tickets: watch.tickets || [],
          hostLinked,
        }),
      judge: (verdict, followUp = null) => {
        const currentDay = G.slotFor(game).day
        const queued = nextOnDesk(chosen.id)
        if (batch.teammate) {
          const res = judgeTeammateBatch(game, batch, verdict, { day: currentDay })
          if (!res) return
          const gold = payDay(currentDay)
          save()
          renderWorld()
          moveOn(queued, gold)
          notify('Verdict recorded' + madeNote(gold))
          return
        }
        const drafted = verdict === 'problem' && followUp?.title && batch.status === 'open'
        const followUpId = drafted ? saveFollowUp(batch.project, followUp, batch.id) : ''
        const res = judgeBatch(game, batch.id, verdict, { day: currentDay, followUp: followUpId, pick: chosen.reason })
        if (!res) return
        const gold = payDay(currentDay)
        recordVerdict(game, verdict === 'problem' ? 'batch_problem' : 'batch_accept', currentDay)
        const btRes = advanceBreakthroughs({
          sparkKinds: verdict === 'problem' ? ['find_problem'] : [],
          announce: false,
        })
        save()
        renderWorld()
        const made = madeNote(gold)
        if (followUpId && followUp?.sendNow && canDispatch(tasks.get(followUpId))) {
          go('dispatch', followUpId, true)
          notify(`Follow-up drafted${made}`)
          return
        }
        moveOn(queued, gold)
        const actionBtn = followUpId && canDispatch(tasks.get(followUpId))
          ? button('dispatch', 'Draft for agent', 'small', followUpId)
          : followUpId
            ? button('task', 'Open follow-up', 'small', followUpId)
            : ''
        if (btRes.completed.length) {
          sound.play('breakthrough')
          notify(
            'Breakthrough complete · ' + btRes.completed[0].title,
            button('breakthrough-story', 'Read story', 'small', btRes.completed[0].id),
            null,
            remark('breakthrough', true),
          )
        } else if (btRes.sparked.length) {
          sound.play('spark')
          notify(`Verdict recorded${made} · Spark lit for ${btRes.sparked[0].title}`, actionBtn)
        } else if (followUpId) {
          notify(`Follow-up drafted${made}`, actionBtn)
        } else {
          notify(`Verdict recorded · ${verdict === 'problem' ? answers.off : answers.keep}${made}`)
        }
      },
    })
    return
  }
  if (chosen.kind === 'check') {
    const t = chosen.task
    const left = lastLeft(t)
    const queued = nextOnDesk(chosen.id)
    const given = slate.judgedCount
    closeSessions = openCheckDesk({
      page,
      t,
      left,
      project: projectName(t.project),
      crest: crest(t.project, 22),
      stacked: state.stack.length > 0,
      next: queued,
      tally: given >= DAY_VERDICTS ? 'The day is made' : `${given} of ${DAY_VERDICTS} to make the day`,
      canSend: !!projects.get(t.project)?.path,
      respond(choice, followUp = null) {
        // The card may have been open since yesterday.
        const day = G.slotFor(game).day
        const followUpId = choice === 'off' ? saveFollowUp(t.project, followUp, t.id) : ''
        answer(game, { task: t.id, pull: left.pull, project: t.project, asked: left.text, choice, day, followUp: followUpId })
        if (choice === 'done') G.tick(game, t, left.text, true)
        const gold = payDay(day)
        save()
        renderWorld()
        if (followUpId && followUp.sendNow && canDispatch(tasks.get(followUpId))) go('dispatch', followUpId, true)
        else moveOn(queued, gold)
        notify(
          (choice === 'later' ? 'Kept under Yours until more of it merges' : choice === 'off' ? 'Follow-up drafted' : 'Nothing is left · ' + short(t)) + madeNote(gold),
          choice === 'later' ? '' : followUpId ? button('task', 'Open follow-up', 'small', followUpId) : button('task', 'Open task', 'small', t.id),
        )
      },
    })
    return
  }
  const e = chosen.envoy
  const kErrand = isKnowledgeErrand(e.task)
  closeSessions = openDesk({
    page, e, queue,
    title: short(e.task),
    project: projectName(e.project),
    crest: crest(e.project, 22),
    stacked: state.stack.length > 0,
    shared: sharedLine(e),
    reward: isErrand(e.task) || isKnowledgeTask(e.task) ? 0 : G.reward(game, e.task),
    check: () =>
      kErrand
        ? knowledgeErrandCheck(game, e.id, correspondents, Date.now(), tasks)
        : isErrand(e.task)
          ? errandCheck(
              game,
              e.id,
              survey,
              projects,
              watch.viewer,
              Date.now(),
              signals,
              inventory?.portfolio,
              inventory?.supplyLines ?? null,
              inventory?.supplyUnread ?? null,
            )
          : null,
    resurvey: kErrand
      ? () => rescanNotes()
      : isErrand(e.task)
        ? (manual) => verifying.get(e.project) ||
            refreshErrands([e.project], manual && SIGNAL_KINDS.includes(e.task.kind) ? [e.project] : [])
        : null,
    complete: () => toggle(tasks.get(e.id), { stayDesk: true }),
    verify: () => verifyErrand(e.id),
    keepComplete: () => keepErrand(e.id, null),
    keepOne: (key) => keepErrand(e.id, [key]),
    waiveErrand: () => waiveErrand(e.id),
    reviewed: () => {
      const next = nextOnDesk(e.id)
      delete game.envoys?.[e.id]
      if (e.id.startsWith('inquiry:')) delete game.copies[e.id]
      advanceBreakthroughs({ sparkKinds: ['scout_or_research', 'writing'], announce: true, autoOpen: false })
      save()
      renderWorld()
      showDesk(next)
      notify('Marked reviewed.')
    },
    charter: (reportText) => {
      const inq = (correspondents?.inquiries || []).find((x) => x.id === e.id)
      const candidates = [
        ...(e.task.links || []),
        ...(inq?.projects || []),
        ...(inq?.project ? [inq.project] : []),
      ]
      const linked =
        candidates.find((pid) => inventory.projects.some((p) => p.id === pid && p.path)) || ''
      openCharter(
        {
          title: e.task.noteTitle || e.task.title,
          ref: e.task.ref || '',
          kind: inq?.kind || 'critique',
        },
        linked,
        reportText,
      )
    },
    sent(delivery) {
      const next = nextOnDesk(e.id)
      checkedReturns.delete(e.id)
      resent.set(e.thread, Date.now())
      reports.set(e.thread, { ...reports.get(e.thread), status: 'running', waiting: false, observedAt: 0 })
      clearTimeout(nextHail)
      nextHail = setTimeout(hail, destination(e.thread) === 't3' ? 45000 : 3000)
      renderWorld()
      showDesk(next)
      notify(delivery === 'queued' ? 'Queued for the agent' : 'Sent back to the agent')
    },
    second(thread) {
      follow = handoffFor().review(e.id, thread)
      go('follow', e.id)
    },
    found: (report) => handoffFor().found(e, report),
    build(checks, report) {
      const btRes = advanceBreakthroughs({ sparkKinds: ['scout_or_research'], announce: true, autoOpen: false })
      if (btRes.changed) save()
      follow = handoffFor().build(e.id, checks, report)
      go('follow', e.id)
    },
  })
}
// Each project merges on its own. Say what this one belongs with, and where the
// others are, so the player can judge them in a sensible order.
function sharedLine(e) {
  const group = groupOf(game, e.id)
  if (!group) return ''
  const others = mates(game, group, e.id, tasks, team()).filter((m) => m.task)
  const where = others.slice(0, 3).map((m) => {
    const label = esc(projectName(m.task.project) + ' · ' + short(m.task))
    const [act, said] = m.done ? ['task', 'done'] : !m.phase ? ['task', 'no longer followed']
      : phases[m.phase].yours ? ['desk', phases[m.phase].name.toLowerCase()] : ['envoy', phases[m.phase].name.toLowerCase()]
    return `${button(act, label, 'text', m.id)} <span>${said}</span>`
  })
  if (others.length > 3) where.push(`<span>and ${others.length - 3} more</span>`)
  return `<p class="deskShared"><strong>${esc(group.name)}</strong>${where.map((x) => `<span>${x}</span>`).join('')}${strayed(e) ? '<span>Not grouped in T3</span>' : ''}</p>`
}
function nextOnDesk(id) {
  const ids = deskQueue().map((item) => item.id)
  const at = ids.indexOf(id)
  return [...ids.slice(at + 1), ...ids.slice(0, Math.max(at, 0))][0] || ''
}
function showDesk(id) {
  state.id = id
  show()
  if (!deskQueue().length) sound.play('focusDone')
  // Start at the question, so a screen reader says it first.
  ;($('.deskClear .gold') || $('.askHead h1'))?.focus({ preventScroll: true })
}

// Where a task went can change under any open screen. Leave a list alone while
// the keyboard rests on one of its rows. The morning dispatch draws itself.
function refreshSessions(world = !dialog.open) {
  if (world) renderWorld()
  if (!dialog.open) return
  if (['tasks', 'pick', 'city'].includes(state.page)) {
    if (!$('#result')?.contains(document.activeElement)) results()
  } else if (state.page === 'task' && dialog.querySelector('.sending')) show()
}

// Say why a new session could not be recorded, or nothing.
async function currentSave() {
  await saving
  if ($('#save-error').textContent) return 'Your last change is not saved. Fix that first, then send.'
  const latest = await api('save').catch(() => null)
  if (!latest) return 'Meridian’s server is not answering. Start it again, then retry.'
  return latest.version === version ? '' : 'Another window saved a newer game. Reload to use it.'
}

// The morning dispatch borrows the game. Its page and its queue live apart.
const morning = createMorning({
  world: () => ({
    game,
    tasks,
    projects,
    team: team(),
    supplyLines: inventory?.supplyLines || [],
    extraBuilds: extraBuildSlots(game),
    day: G.today(),
  }),
  extraBuild: ({ backCount }) => {
    if (!hasUnlock(game, 'extra_dispatch_build', btCatalog) || backCount >= REVIEW_LIMIT) return ''
    const check = canBuyUnlock(game, 'extra_dispatch_build', { cat: btCatalog })
    const undo = undoablePurchase(game, 'extra_dispatch_build')
    const buyBtn = check.price
      ? `<button type="button" class="text" data-morning="buy-extra-build" ${check.ok ? '' : 'disabled'} title="${esc(check.ok ? 'Open one extra build slot for today' : check.reason)}">${i('plus', 15)}One more build · ${check.price} ${coin}</button>`
      : ''
    const undoBtn = undo
      ? `<button type="button" class="text" data-morning="undo-extra-build">Undo extra build · +${undo.gold} ${coin}</button>`
      : ''
    return buyBtn + undoBtn
  },
  buyExtraBuild: () => {
    if (!buyUnlock(game, 'extra_dispatch_build', { cat: btCatalog })) return false
    sound.play('plan')
    save()
    renderWorld()
    return true
  },
  undoExtraBuild: () => {
    if (!undoUnlock(game, 'extra_dispatch_build')) return false
    sound.play('undo')
    save()
    renderWorld()
    return true
  },
  usedExtraBuild: () => {
    if (markUnlockUsed(game, 'extra_dispatch_build')) save()
  },
  job: (id) => handoffFor(tasks.get(id)).job,
  drafting,
  sent: (id, thread, mode, group) => handoffFor().sent(id, thread, mode, group),
  request,
  short,
  projectName,
  crest,
  notify,
  advisorBtn: () => advisorButton(game, 'dispatch', 'Pre-flight check', '', 'text'),
  sound: (cue, options) => sound.play(cue, options),
  plan(id) {
    if (G.plan(game, tasks.get(id))) save()
  },
  mark(was) {
    game.morning = { day: G.today(), was }
    save()
    renderWorld()
  },
  current: currentSave,
  saved,
  leave: () => dismissModal(),
  back,
  refresh: refreshSessions,
  depart: (ids) =>
    setTimeout(() => {
      if (dialog.open || state.sea) return
      const { sites } = G.maps[game.region]
      couriers(stage, $('.plan'), ids.map((id) => sites[game.pins[game.region].indexOf(id)]))
      fx.cheerFox()
    }, 200),
})

// Related tasks the player chose to send as one group, from a theme or later.
let gathered = null
const canGroup = (t) =>
  canDispatch(t) && !t.awaiting && !game.envoys?.[t.id] && !morning.sending(t.id) && handoff(t).lane !== 'self'
function gatherTheme(items) {
  const group = items.map((i) => groupOf(game, i.task.id)).find(Boolean) || null
  return { ready: sendable(items, canGroup, group), group }
}
function whyNotYet({ task: t, kind, reason }) {
  if (game.envoys?.[t.id] || morning.sending(t.id)) return 'With an agent'
  const waits = kind === 'waiting' && t.waiting?.map((id) => tasks.get(id)).filter(Boolean)
  if (waits?.length) return 'Waiting for ' + waits.map((x) => projectName(x.project) + ' · ' + short(x)).join(', ')
  if (['available', 'planned'].includes(kind)) return projects.get(t.project)?.path ? handoff(t).why : 'No local checkout'
  return reason
}
function sendTogether(next) {
  if (morning.busy()) return notify('Other tasks are still being sent. Try again when they’re away.')
  gathered = next
  go('together')
}
// Check the same things as adding a task, then open the page. Nothing is sent.
async function sendTheme(index) {
  const items = await freshTheme(() => themeItems(curator, themeWork(), index))
  if (!items) return
  const theme = curator.themes[index]
  const { ready, group } = gatherTheme(items)
  if (!ready.length) {
    drawThemes(true)
    return notify('These can’t go together any more. Check the current backlog.')
  }
  sendTogether({
    ...(group || { id: crypto.randomUUID(), name: groupName(theme.outcome), outcome: theme.outcome }),
    rows: ready.map((i) => i.task.id),
    later: items.filter((i) => !ready.includes(i) && !(group && game.envoys?.[i.task.id]?.group === group.id))
      .map((i) => ({ id: i.task.id, why: whyNotYet(i), follows: i.kind === 'waiting' })),
  })
}
// A task that wasn't ready when its group went out can follow it later.
function followButton(t) {
  const group = canGroup(t) && groupWaiting(game, t.id)
  return group ? button('send-with', i('sessions', 16) + 'Send with ' + esc(group.name), 'secondary', t.id) : ''
}

// The backlog moves while you play. Read the tickets again on every round, and
// ask GitHub about mapped projects no more than twice an hour.
let asked = 0,
  arrived
function applyImports() {
  inventory = arrived ?? inventory
  arrived = null
  collect()
  recalculate()
}

async function freshen() {
  if (!busy) {
    const now = Date.now()
    const ask = watch.enabled && !watch.paused && now - asked > 30 * 60000
    const azureViewer = watch.hosts?.find((h) => h.name === 'Azure DevOps')?.viewer || ''
    const hostViewer = (p) => (p?.host?.kind === 'azure' ? azureViewer : watch.viewer)
    const ids = ask
      ? slots().filter((id) => {
          const p = projects.get(id)
          return overdue(p, inventory, hostViewer(p), now)
        })
      : []
    if (ids.length) asked = now
    const before = inventory
    const latest = await api('refresh', { ids }).catch(() => null)
    // A refresh the player asked for in the meantime is newer than this one.
    if (inventory === before && !busy) {
      scanFailed = !latest
      if (latest) {
        // The scan time advances even when the projects are unchanged.
        inventory.scannedAt = latest.scannedAt
        arrived = JSON.stringify(latest) === JSON.stringify(inventory) ? null : latest
      }
    }
  }
  if (curator?.themes) drawThemes()
  if (!arrived || !settled()) return
  applyImports()
  renderWorld()
  town?.refresh(tasks, projects)
}

let nextScout
async function patrol() {
  clearTimeout(nextScout)
  if (!document.hidden) {
    await catchUp()
    await scout()
    pollSignals()
    reckon()
    hail()
    morning.recover(true)
    freshen().then(() => weighMorning(true)).then(holdSoon)
    maybeRunDailyAgent()
    drafts.pull().then(drafting.ahead)
  }
  nextScout = setTimeout(patrol, 120000)
}

async function poll(action) {
  if (polling && !action) return
  const priorStatus = hostWatch.activityText(watch)
  const priorTeammates = (watch.teammates || []).map((e) => `${e.host || 'github'}:${e.repo}#${e.number}`).join('|')
  const ticket = ++pollSerial
  polling = true
  clearTimeout(nextPoll)
  try {
    const data = await api('activity', action ? { action } : undefined)
    if (ticket !== pollSerial) return
    watch = data
    if (curator?.themes && watch.checked !== appliedCheck) drawThemes()
    if (action && action !== 'pause' && !watch.paused) watch.running = true
    if (watch.checked !== appliedCheck && settled()) {
      const { earned, changed, marked } = collect()
      const nextTeammates = (watch.teammates || []).map((e) => `${e.host || 'github'}:${e.repo}#${e.number}`).join('|')
      if (changed) {
        recalculate()
        renderWorld()
        town?.refresh(tasks, projects)
        if (earned.length) {
          const landmark = earned.length === 1 ? newLandmark(earned[0].project) : ''
          const totalGold = earned.reduce((s, e) => s + e.gold, 0)
          if (!marked && earned.some((e) => e.time >= openedAt))
            sound.play(landmark ? 'milestone' : 'complete', { gold: totalGold })
          for (const id of new Set(earned.map((e) => e.project))) {
            const sum = earned.filter((e) => e.project === id).reduce((s, e) => s + e.gold, 0)
            const mark = newLandmark(id)
            celebrate(id, sum, { label: mark ? mark.split(' · ')[1] : '', grand: !!mark })
          }
          const text =
            earned.length === 1
              ? landmark || projectName(earned[0].project) + ' · ' + earned[0].title
              : earned.length + ' completions'
          notify(
            text + ' · +' + totalGold + ' gold',
            (landmark ? button('town', visitLabel(deeds(earned[0].project)), 'small', earned[0].project) : '') +
              button('chronicle', 'View', 'small'),
            null,
            landmark ? remark('landmark') : null,
          )
        }
        maybeRunDailyAgent()
      } else if (nextTeammates !== priorTeammates) {
        renderWorld()
      }
    }
    if (action && !watch.running) notify(hostWatch.activityText(watch))
  } catch {
    watch = {
      ...watch,
      running: false,
      errors: ['Could not reach the local activity watch. Retrying automatically.'],
    }
  } finally {
    if (ticket === pollSerial) {
      polling = false
      if (
        dialog.open &&
        ['settings', 'chronicle'].includes(state.page) &&
        (action || priorStatus !== hostWatch.activityText(watch) || lastCount !== game.history.length)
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
      showFinish()
      const badge = $('.watchLink')
      if (badge && (action || priorStatus !== hostWatch.activityText(watch))) badge.outerHTML = watchLink()
      nextPoll = setTimeout(() => poll(), watch.running ? 2500 : 20000)
    }
  }
}
let pollSerial = 0,
  lastCount = 0

function watchLink() {
  const total = G.earned(game).filter((e) => ['pr', 'issue', 'workitem'].includes(e.origin)).length
  const paused = watch.paused || !watch.enabled,
    warn = watch.errors.length > 0
  const name = warn
    ? 'Check sync'
    : paused
      ? 'Paused'
      : watch.running
        ? 'Syncing…'
        : total
          ? `${total} from ${hostWatch.followed(watch)}`
          : hostWatch.followed(watch)
  return button(
    'chronicle',
    `<b class="lamp ${paused ? 'off' : warn ? 'warn' : ''}"></b>${i('repeat', 17)}<span>${name}</span>`,
    'watchLink frame',
    '',
    hostWatch.activityText(watch) + ' · View Chronicle',
  )
}

function switchSea(show) {
  if (show && revealPart(game, 'explore')) store(true)
  const changed = !!state.sea !== !!show || !!state.athenaeum
  state.sea = show
  state.athenaeum = false
  if (location.hash === '#explore' || location.hash === '#athenaeum' || show)
    history.replaceState(null, '', show ? '#explore' : location.pathname + location.search)
  state.routes = false
  if (changed && show) sound.play('sea')
  go('world')
  if (changed && show) trackPartOpened('explore')
  renderWorld()
}

function switchAthenaeum(show = true) {
  if (show && revealPart(game, 'knowledge')) store(true)
  const changed = !!state.athenaeum !== !!show
  state.athenaeum = !!show
  if (show) state.sea = false
  if (location.hash === '#athenaeum' || show)
    history.replaceState(null, '', show ? '#athenaeum' : location.pathname + location.search)
  state.routes = false
  if (changed && show) sound.play('travel')
  go('world')
  if (changed && show) trackPartOpened('athenaeum')
  renderWorld()
}

function shipCenter() {
  const vessel = $('.vessel')
  if (vessel) center([parseFloat(vessel.style.left)])
}

function seaWorld() {
  const entering = scene !== 'sea'
  const season = G.season(game)
  if (entering) {
    cleanup?.()
    stage.innerHTML = seaStage
    cleanup = animate(stage.querySelector('canvas'), 'sea', season)
    scene = 'sea'
  }
  const previous = $('.vessel')
  const prevState = previous
    ? {
        left: previous.style.left,
        top: previous.style.top,
        target: Number(previous.dataset.target || 0),
        miles: Number(previous.dataset.miles || 0),
      }
    : null
  const veilEl = $('#veil')
  const lifting = new Set(pendingLandfalls)
  if (!reducedMotion()) {
    for (const el of veilEl.children) {
      if (el.classList.contains('lift')) {
        const idx = Number(el.dataset.key?.replace('fog-', ''))
        if (Number.isInteger(idx)) lifting.add(idx)
      }
    }
  }
  morphChildren(veilEl, veil(game, [...lifting]))
  for (const el of veilEl.querySelectorAll('.fog.lift')) {
    if (el.dataset.liftBound) continue
    el.dataset.liftBound = '1'
    el.addEventListener(
      'animationend',
      (e) => {
        if (e.animationName === 'part') el.remove()
      },
      { once: true },
    )
  }
  drawShoreLights()
  morphChildren($('#ocean'), ocean(game, button))
  const vessel = $('.vessel')
  if (
    prevState &&
    vessel &&
    (prevState.left !== vessel.style.left || prevState.top !== vessel.style.top) &&
    !reducedMotion()
  ) {
    const nextTarget = Number(vessel.dataset.target || 0)
    const nextMiles = Number(vessel.dataset.miles || 0)
    const sameLeg = nextTarget > 0 && nextTarget === prevState.target && nextMiles > prevState.miles
    if (sameLeg) {
      const curve = leg(nextTarget)
      const totalMiles = islands[nextTarget].miles
      const t0 = prevState.miles / totalMiles
      const t1 = nextMiles / totalMiles
      const steps = Array.from({ length: 9 }, (_, k) => {
        const [px, py] = curve.at(t0 + ((t1 - t0) * k) / 8)
        return { left: px + '%', top: py + '%' }
      })
      vessel.animate(steps, { duration: 1200, easing: 'ease-in-out' })
    } else if (!(prevState.target === 0 && nextTarget === 1 && nextMiles === 0)) {
      // Skip cross-island teleport glide when resetting to Voyage N+1 at Port Meridian.
      vessel.animate(
        [
          { left: prevState.left, top: prevState.top },
          { left: vessel.style.left, top: vessel.style.top },
        ],
        { duration: 950, easing: 'ease-in-out' },
      )
    }
  }
  morphChildren($('#hud'), seaControls(game, button, ib, bubble(state.says)))
  fx.syncCounters($('#hud'))
  syncAudio()
  if (pendingLandfalls.length && !entering) center([islands[pendingLandfalls.at(-1)].x])
  else if (entering) shipCenter()
  pendingLandfalls = []
  renderTimer()
  scheduleIntro()
}

function renderTop() {
  const current =
    state.page === 'world'
      ? state.sea
        ? 'explore'
        : state.athenaeum
          ? 'athenaeum'
          : 'world'
      : state.page
  usage?.show(opening ? 'prologue' : current)
  const nav = navigation(current, visibleTabs(game))
  const title = current === 'connections' ? connectionTitle(state.id)
    : realmTitles[current] || (current === 'settings' ? 'Settings' : nav.title)
  if (!game.timer || realmTitles[current]) document.title = 'Meridian · ' + title
  morphChildren(
    $('#top'),
    `
   ${button('world', meridianIcon + '<span>Meridian</span>', 'brand', '', 'Meridian home', 'data-key="brand"')}
   ${nav.html}
   <div data-key="tools" class="tools">${button('new', i('plus', 17) + '<span>New task</span>', 'new', '', 'New task', 'data-key="tool-new"')}
   ${button('sound', i(game.sound ? 'sound' : 'mute', 19), 'bare', '', game.sound ? 'Mute sound' : 'Enable sound', 'data-key="tool-sound"')}
   ${button('settings', i('settings', 19), 'bare', '', 'Settings and guide', 'data-key="tool-settings"')}</div>`,
  )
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
  if (!isRevealed(game, 'projects') && !state.routes) return ''
  const pins = game.pins[game.region]
  const sites = G.maps[game.region].sites
  const supplyPaths = []
  const seenSupply = new Set()
  const hovered = state.hoveredCity || ''
  for (const line of inventory?.supplyLines || []) {
    const a = pins.indexOf(line.from),
      b = pins.indexOf(line.to)
    if (a < 0 || b < 0 || a === b) continue
    const pairKey = `${line.from}->${line.to}`
    if (seenSupply.has(pairKey)) continue
    seenSupply.add(pairKey)
    const [[x, y], [u, v]] = [sites[a], sites[b]]
    const arc = `M${x * 10} ${y * 6} Q${(x + u) * 5} ${(y + v) * 3 + (a < b ? 55 : -55)} ${u * 10} ${v * 6}`
    const strained = (posture.get(line.from)?.tier || 0) >= 2
    const active = hovered && (hovered === line.from || hovered === line.to)
    supplyPaths.push(
      `<path d="${arc}" class="supplyLine${strained ? ' strained' : ''}${active ? ' active' : ''}" data-from="${esc(line.from)}" data-to="${esc(line.to)}"/>`,
    )
  }
  const harmonyPaths = []
  for (const league of allLeagues(game, inventory?.portfolio)) {
    if (!leagueHarmony(league, light).harmonious) continue
    const inRegion = league.members.map((m) => pins.indexOf(m)).filter((idx) => idx >= 0)
    for (let k = 0; k + 1 < inRegion.length; k++) {
      const a = inRegion[k],
        b = inRegion[k + 1]
      const [[x, y], [u, v]] = [sites[a], sites[b]]
      const arc = `M${x * 10} ${y * 6} Q${(x + u) * 5} ${(y + v) * 3} ${u * 10} ${v * 6}`
      harmonyPaths.push(`<path d="${arc}" class="harmonyLine"/>`)
    }
  }
  const paths = []
  const seenRoutes = new Set()
  let idx = 0
  for (const [from, to] of routes()) {
    if (!state.routes && (from !== next || !next?.unlocks.includes(to.id))) continue
    const a = pins.indexOf(from.project),
      b = pins.indexOf(to.project)
    if (a < 0 || b < 0) continue
    const pairKey = `${a}->${b}`
    if (seenRoutes.has(pairKey)) continue
    seenRoutes.add(pairKey)
    const [[x, y], [u, v]] = [sites[a], sites[b]]
    const arc = `M${x * 10} ${y * 6} Q${(x + u) * 5} ${(y + v) * 3 + (a < b ? -80 : 80)} ${u * 10} ${v * 6}`
    const dur = (2.6 + (idx++ % 4) * 0.45).toFixed(2)
    paths.push(
      `<path d="${arc}" class="base" vector-effect="non-scaling-stroke"/><path d="${arc}" class="trail" vector-effect="non-scaling-stroke" marker-end="url(#routeArrow)"/><circle class="routeSpark" r="4.4"><animateMotion dur="${dur}s" repeatCount="indefinite" path="${arc}"/></circle>`,
    )
  }
  if (!paths.length && !supplyPaths.length && !harmonyPaths.length && !state.routes) return ''
  const defs = paths.length
    ? '<defs><marker id="routeArrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M1 1.5L8.5 5L1 8.5Z" fill="#ffe39a" stroke="#281c11" stroke-width="0.9"/></marker></defs>'
    : ''
  return `<svg data-key="routes" class="lines ${state.routes ? '' : 'preview'}" aria-hidden="true" viewBox="0 0 1000 600" preserveAspectRatio="none">${defs}${harmonyPaths.join('')}${supplyPaths.join('')}${paths.join('')}</svg>`
}

function routePage() {
  page(...P.routePanel({ links: routes(), statuses, crest, projectName }))
}

function focusButton(t, cls = 'secondary') {
  return game.timer?.id === t.id
    ? button('stop', i('clock', 16) + 'Stop focus', cls)
    : button('focus', i('clock', 16) + 'Focus ' + G.focusMinutes(game) + ' min', cls, t.id)
}
const copyButton = (t) => button('copy', i('copy', 16) + 'Copy brief', 'secondary', t.id)
const canDispatch = (t) => dispatchable(t, projects)
const dispatchLabel = (t) =>
  isKnowledgeTask(t)
    ? isKnowledgeErrand(t) && t.kind !== 'cooling_draft'
      ? 'Triage notes'
      : 'Critique draft'
    : handoff(t).lane === 'scout'
      ? 'Send a scout'
      : 'Draft for agent'
// The button that sends a task gives way as soon as it is pressed.
const flightButton = (t, flight, cls = 'secondary') => flight === 'unsure'
  ? button('recheck', i('sessions', 16) + 'Check session', cls, t.id, 'Check whether it started · ' + t.title)
  : `<span class="${cls} sending">${i('sessions', 16)}${flights.starting}</span>`
const dispatchButton = (t) => {
  if (!isRevealed(game, 'sessions') && !game.envoys?.[t.id]) return ''
  const flight = morning.sending(t.id)
  if (flight) return flightButton(t, flight)
  return canDispatch(t) ? button('dispatch', i('sessions', 16) + dispatchLabel(t), 'secondary', t.id) : ''
}
// One place on every row, which either sends the task or says where it went.
function sessionSlot(t, size) {
  if (!isRevealed(game, 'sessions') && !game.envoys?.[t.id] && !morning.sending(t.id)) return ''
  const flight = !game.envoys?.[t.id] && morning.sending(t.id)
  if (flight) return flightButton(t, flight, 'slotbutton away')
  if (game.envoys?.[t.id]) {
    const phase = envoyOf(t.id)?.phase
    return button('envoy', i('sessions', size) + (phase ? phases[phase].name : ''),
      'slotbutton chosen away' + (phases[phase]?.yours ? ' yours' : ''), t.id,
      [phase && phases[phase].name, 'Open its session', t.title].filter(Boolean).join(' · '))
  }
  return canDispatch(t) ? ib('dispatch', 'sessions', dispatchLabel(t) + ' · ' + t.title, t.id, 'slotbutton', size) : ''
}

// Work that came back sits above work not yet begun. Review is what's scarce.
// Sessions still at work stay in the count, so the panel never covers a city.
// Never display a count of unjudged batches.
function envoyStrip(room) {
  const list = team()
  const slate = todayBatchSlate()
  const waitingEnvoys = list.filter((e) => phases[e.phase].yours)
  const checks = deskChecks()
  const hasBatches = slate.offeredBatches.length > 0 || checks.length > 0
  const showDoneLink = slate.done && slate.extra.length > 0
  if (!list.length && !hasBatches && !showDoneLink) return ''
  const readyToOpen = waitingEnvoys.length > 0 || hasBatches
  const headLabel = (hasBatches || showDoneLink) && !list.length ? 'Review desk' : 'With agents'
  const headSub = waitingEnvoys.length && hasBatches
    ? 'Ready for review'
    : waitingEnvoys.length
      ? waitingEnvoys.length + ' waiting for you'
      : hasBatches
        ? slate.judgedCount === 0
          ? 'A question for you'
          : `${slate.judgedCount} of ${DAY_VERDICTS} to make the day`
        : list.length
          ? count(list.length, 'session') + ' out'
          : 'The day is made'
  const shownEnvoys = waitingEnvoys.slice(0, room)
  // A group takes the row of its member that's waiting, or one line while all
  // are at work. It never makes the panel taller than one row.
  const groups = outings(game, tasks, list)
  const groupFor = (e) => groups.find((g) => g.id === e.group)
  const standing = (g) => `${g.back} of ${g.total} back`
  const shownChecks = checks.slice(0, Math.max(0, room - shownEnvoys.length))
  const batchRoom = Math.max(0, room - shownEnvoys.length - shownChecks.length)
  const shownBatches = slate.offeredBatches.slice(0, batchRoom)
  const batchSummary = (b) =>
    b.prs.length === 1
      ? b.prs[0].title || 'PR #' + b.prs[0].number
      : `${projectName(b.project)} · ${count(b.prs.length, 'merged PR')}`
  const batchSub = (b) => {
    if (b.teammate) return `${projectName(b.project)} · Teammate’s change`
    const kind = kindLabel(b.kind)
    const base =
      b.prs.length === 1 ? `${projectName(b.project)} · PR #${b.prs[0].number}` : 'Merged batch'
    return kind ? `${base} · ${kind}` : base
  }
  const firstDeskId = deskQueue()[0]?.id || ''
  return `<div data-key="envoys" class="envoys">
    ${button(readyToOpen || showDoneLink ? 'desk' : 'away', `${i('sessions', 15)}<strong>${headLabel}</strong><small>${esc(headSub)}</small>`, 'envoyHead' + (readyToOpen ? ' waits' : ''), firstDeskId, readyToOpen || showDoneLink ? 'Open the review desk' : 'Tasks with an agent')}
    ${shownEnvoys
      .map((e) =>
        button(
          phases[e.phase].yours ? 'desk' : 'envoy',
          groupFor(e)
            ? `<span>${esc(groupFor(e).name)}</span><small>${standing(groupFor(e))}</small>`
            : `<span>${esc(short(e.task))}</span><small>${phases[e.phase].name}${e.pull ? ' · PR #' + e.pull.number : ''}</small>`,
          'envoy ' + e.phase + (phases[e.phase].yours ? ' yours' : ''),
          e.id,
          [groupFor(e) && groupFor(e).name + ' · ' + standing(groupFor(e)), projectName(e.project), e.task.title, phases[e.phase].name].filter(Boolean).join(' · '),
          `data-key="envoy-${esc(e.id)}"`,
        ),
      )
      .join('')}
    ${shownChecks
      .map(({ id, task: t }) =>
        button('desk', `<span>${esc(short(t))}</span><small>${esc(projectName(t.project))} · Left for you</small>`, 'envoy back yours', id, `${projectName(t.project)} · ${t.title} · Is this done?`, `data-key="${esc(id)}"`))
      .join('')}
    ${shownBatches
      .map((b) =>
        button(
          'desk',
          `<span>${esc(batchSummary(b))}</span><small>${esc(batchSub(b))}</small>`,
          'envoy back yours',
          batchDeskId(b.id),
          `${projectName(b.project)} · ${b.teammate ? 'Teammate’s change' : count(b.prs.length, 'merged pull request')} · Review batch`,
          `data-key="batch-${esc(b.id)}"`,
        ),
      )
      .join('')}
    ${room && !shownEnvoys.length && !shownChecks.length && !shownBatches.length && groups.length
      ? `<p data-key="group" class="envoyGroup"><span>${esc(groups[0].name)}</span> · ${standing(groups[0])}</p>` : ''}
    ${hailNote ? `<p>${esc(hailNote)}</p>` : ''}
  </div>`
}

function turnPanel(plan, next) {
  const done = plan.filter((t) => t.status === 'done').length
  const showProjects = isRevealed(game, 'projects')
  const showSessions = isRevealed(game, 'sessions')
  // The dispatch has suggestions of its own, so it takes the last one's place.
  const full = plan.length > 2 || (plan.length > 1 && !next)
  // Until the day has started, the morning steps lead there instead.
  // This morning's report keeps a line all day, so the dispatch can share it.
  const lined = !full || M.readToday(game)
  const dispatch = showSessions && M.stepOf(game) === 'work' ? morning.entry(state.folded ? 'dot' : lined ? 'line' : 'small') : ''
  const line = lined && !state.folded ? dispatch + M.againEntry(game, !!dispatch) : ''
  // Sessions or offered merged batches take the room of the other suggestions.
  const out = team().length || deskQueue().length ? 2 : 0
  const spare = 3 - plan.length - (line && !full ? 1 : 0)
  let ideas
  if (!showProjects) {
    if (plan.length) {
      ideas = []
    } else {
      const starter = currentStarter()
      const starterTask = starter
        ? sorted.find((t) => t.project === starter && G.candidate(game, t))
        : null
      ideas = starterTask ? [starterTask] : G.suggest(game, tasks, 1)
    }
  } else {
    ideas = G.suggest(game, tasks, Math.max(next || !spare ? 0 : 1, spare - out))
  }
  const lead = next || ideas[0]
  const rows = [...plan, ...ideas]
    .map((t) => {
      const idea = !game.plan.includes(t.id)
      const locked = t.status === 'blocked'
      const finished = t.status === 'done'
      const name = projectName(t.project)
      const featured = t === lead
      const completedChecks = t.checklist?.filter((c) => c.done).length
      const envoy = envoyOf(t.id)
      const flight = !envoy && morning.sending(t.id)
      const away = envoy ? phases[envoy.phase].name : flights[flight]
      const reason = envoy
        ? 'With an agent · ' + away
        : flight
        ? away
        : completedChecks
        ? completedChecks + ' / ' + t.checklist.length + ' checks'
        : G.reason(t, game)
      const errand = isErrand(t)
      const vaultNote = t.source === 'notes'
      const action = idea
        ? 'Add to turn'
        : errand
          ? finished
            ? 'Done'
            : isKnowledgeErrand(t)
              ? 'Rescan your vault'
              : 'Check the repository'
          : vaultNote
            ? finished
              ? 'Completed in Obsidian'
              : 'Open note item'
            : locked
              ? 'See blockers'
              : finished
                ? 'Reopen'
                : 'Complete'
      const check = button(
        idea ? 'plan' : (errand && finished) || vaultNote ? 'task' : 'toggle',
        idea
          ? i('plus', 15)
          : locked
            ? i('lock', 13)
            : finished
              ? i('check', 14)
              : errand
                ? i(kinds[t.kind].icon, 14)
                : vaultNote
                  ? i('book', 14)
                  : '',
        'box',
        t.id,
        action + ' · ' + t.title,
      )
      const title = button(
        'task',
        `<span>${esc(short(t))}</span>${away && !featured ? `<small>${away}</small>` : ''}${crest(t.project, 14)}`,
        'listed',
        t.id,
        [name, t.title, away].filter(Boolean).join(' · '),
      )
      const payout = featured && !idea ? G.reward(game, t) : 0
      if (!featured)
        return `<div data-key="order-${esc(t.id)}" class="order ${idea ? 'idea' : t.status} ${away ? 'sent' : ''}">${check}${title}</div>`
      return `<div data-key="order-${esc(t.id)}" class="lead">
      <div class="why">${payout ? '<b>+' + payout + coin + '</b>' : ''}${idea ? 'Suggested · ' : ''}${esc(name)} <span>◆</span> ${esc(reason)}</div>
      <div class="order">${idea ? '' : check}${title}</div>
      <div class="quick">${
        idea
          ? button('plan', i('plus', 15) + 'Add to turn', 'gold', t.id) +
            button('pick', 'Browse tasks', 'secondary')
          : focusButton(t, 'gold') + (showSessions && canDispatch(t)
              ? dispatchButton(t) + ib('copy', 'copy', 'Copy brief', t.id, 'bare', 16)
              : copyButton(t))
      }</div>
    </div>`
    })
    .join('')
  const maxPlan = planLimit(game)
  const pips = Array.from({ length: maxPlan }, (_, idx) => {
    const cls = idx < done ? 'done' : idx < plan.length ? 'planned' : ''
    return `<i class="${cls}"></i>`
  }).join('')
  return `<aside data-key="hud-plan" class="plan frame ${state.folded ? 'folded' : ''}">
    ${bubble(state.says)}
    <div class="planhead">
      ${button('ask', face('tolliver', ''), 'fox', '', 'Ask Tolliver what to do next')}
      ${button('fold', '<strong>' + (G.closedDay(game) ? 'Next turn' : 'This turn') + '</strong><span class="turnPips" aria-hidden="true">' + pips + '</span>' + i(state.folded ? 'up' : 'down', 16), 'fold', '', 'Turn plan · ' + done + ' of ' + maxPlan + ' finished', 'aria-expanded="' + !state.folded + '"')}
      ${line ? '' : dispatch}
      ${plan.some(active) ? ib('copy-plan', 'copy', 'Copy turn brief', '', 'bare', 16) : ''}
      ${ib('edit-plan', 'edit', 'Edit turn plan', '', 'bare', 16)}
      ${G.closable(game) ? ib('review', 'moon', 'Close the day', '', 'bare', 16) : ''}
    </div>
    ${line ? `<div data-key="morning-line" class="morningLine">${line}</div>` : ''}
    ${state.folded ? '' : R.edict(game, button, esc)}
    ${state.folded ? '' : envoyStrip(plan.length < maxPlan ? 1 : 0)}
    <div class="orders">${rows}
    ${!lead && plan.length < maxPlan ? button('pick', i('plus', 17) + 'Choose a task', 'empty') : ''}
    ${done >= 3 && done === plan.length ? button('review', i('crown', 17) + 'Plan complete · Close the day' + i('right', 15), 'victory') : ''}
    <div class="turnLinks">${plan.length === 2 ? button('compare', i('map', 16) + 'Compare last slot', 'compareLink') : ''}${state.folded || !isRevealed(game, 'projects') ? '' : turnLine(game, tasks, bearingNow(), maxPlan) || button('bearing', i('map', 15) + 'Today’s bearing', 'compareLink')}</div>
    </div>
  </aside>`
}

function defensesPill() {
  const showProjects = isRevealed(game, 'projects')
  const starter = showProjects ? '' : currentStarter()
  const visible = showProjects ? slots().filter(Boolean) : starter ? [starter] : []
  const alerts = visible
    .map((id) => ({ id, p: posture.get(id) }))
    .filter(({ p }) => p && p.tier >= 3)
  if (!alerts.length) return ''
  const sieges = alerts.filter(({ p }) => p.tier >= 4)
  const label = sieges.length
    ? count(sieges.length, 'siege')
    : count(alerts.length, 'raid')
  const firstTask =
    sieges.length === 1
      ? errandsOf(sieges[0].id).find((t) => t.tier >= 4)
      : alerts.length === 1
        ? errandsOf(alerts[0].id).find((t) => t.tier >= 3)
        : null
  return button(
    firstTask ? 'task' : 'needs',
    i('flame', 17) + `<b>${sieges.length || alerts.length}<span> ${esc(label.replace(/^\d+ /, ''))}</span></b>`,
    'resource siegeAlert ' + (sieges.length ? 'besieged' : 'raided'),
    firstTask ? firstTask.id : '',
    sieges.length
      ? `${label} active · Defend your cities`
      : `${label} active · View alerts`,
    'data-key="res-siege"',
  )
}

// The map and The Athenaeum share one bar. It says everything there is to say,
// and the stylesheet decides what gives way as the window narrows: labels
// first, then names. The numbers always stay.
function mapBar({ place, sign = 'map', browse = true, wonder = '', routes = false, guide = true }) {
  const seen = (part) => isRevealed(game, part)
  const renown = G.earned(game).length
  const purse = seen('wonders') || seen('chronicle') || renown > 0 || game.gold !== 25
  const counter = (key, mark, value, page, title) =>
    button(
      page,
      `${mark}<b data-counter="${key}" data-value="${value}">${value.toLocaleString('en')}</b>`,
      'resource',
      '',
      title,
      `data-key="res-${key}"`,
    )
  const bits = [
    purse ? counter('gold', coin, game.gold, 'build', `${count(game.gold, 'gold', 'gold')} · Build wonders`) : '',
    seen('chronicle')
      ? counter('renown', gem, renown, 'chronicle', `${count(renown, 'renown', 'renown')} · Unique tasks completed`)
      : '',
    seen('projects') ? lanterns() : '',
    defensesPill(),
    seen('breakthroughs') ? breakthroughHud(game, { cat: btCatalog, day: G.slotFor(game).day }) : '',
    wonder,
  ].filter(Boolean)
  return `<div data-key="hud-bar" class="mapBar">
    ${
      browse
        ? `<div data-key="hud-region" class="region frame">${ib('prev', 'left', 'Previous region')}${button('regions', i(sign, 18) + `<span>${esc(place)}</span>`, 'mapTitle', '', 'Choose region · ' + place)}${ib('next', 'right', 'Next region')}</div>`
        : ''
    }
    ${bits.length ? `<div data-key="hud-economy" class="economy frame">${bits.join('')}</div>` : ''}
    <div data-key="hud-links" class="barLinks">
      ${seen('chronicle') ? watchLink() : ''}
      ${routes ? button('routes', i('branch', 17) + '<span>Routes</span>', 'routes frame', '', 'Toggle project routes', `data-key="hud-routes" aria-pressed="${!!state.routes}"`) : ''}
      ${guide ? button('guide', i('help', 21), 'guide', '', 'How to play', 'data-key="hud-guide"') : ''}
    </div>
  </div>`
}

function lanterns() {
  if (!survey && !correspondents) return ''
  const { lit, awake } = realmLight(game, light)
  const waiting = [...tasks.values()].filter((t) => isErrand(t) && t.status !== 'done').length
  return button(
    'needs',
    i('lantern', 19) + `<b>${lit}<small>/${awake}</small></b>`,
    'resource realmLight',
    '',
    `Light of the realm · ${lit} of ${awake} lit · ${count(waiting, 'errand')}`,
  )
}

// As in Civ, the big button always names the next thing the day needs.
function dock() {
  const medal = `<span class="medal">${sun()}</span>`
  const lead = (act, label, id = '', title = '') =>
    button(act, medal + `<span class="next">${label}</span>` + i('right', 20), 'endturn', id, title)
  const step = M.stepOf(game)
  if (step === 'report') return lead('report', 'Morning report')
  if (step === 'council') return lead('council', 'Choose a decree')
  if (step === 'plan') return lead('day', 'Plan the day')
  const waitingEnvoys = waiting(team())
  const slate = todayBatchSlate()
  const needsVerdict = slate.offeredBatches.length > 0 || deskChecks().length > 0
  const reviewTarget = deskQueue()[0]?.id || ''
  const next = G.nextMove(game, tasks)
  const offer = E.offer(game, {
    next,
    reviews: reviewTarget ? 1 : 0,
    done: taskList().filter((t) => t.status === 'done').length,
  })
  if (offer === 'reviews') {
    const label =
      waitingEnvoys.length && !needsVerdict
        ? 'Review ' + waitingEnvoys.length
        : waitingEnvoys.length
          ? 'Review desk'
          : 'Answer a question'
    const tip = waitingEnvoys.length
      ? count(waitingEnvoys.length, 'session') + ' to review'
      : 'Open the review desk'
    return lead('desk', label, reviewTarget, tip)
  }
  if (offer === 'next') return lead('task', esc(short(next)), next.id, 'Next · ' + projectName(next.project) + ' · ' + next.title)
  if (offer === 'pick') return lead('pick', G.earned(game).length ? 'Pick a task' : 'Pick a first task')
  if (offer === 'closed')
    return button('review', medal + '<span class="next">Day closed</span>' + i('check', 20), 'endturn closed', '', 'Day closed · Open today’s entry')
  const { gold, tribute } = G.due(game, G.slotFor(game), tonight() || {})
  const income = gold + (standingReady() ? tribute.gold : 0)
  return button(
    'review',
    medal + 'Close the day ' + (income ? `<span class="income">+${income}</span>` : i('right', 20)),
    'endturn',
    '',
    income ? 'Close the day · ' + income + ' gold arrives' : '',
  )
}

function councilSignals() {
  const recent = G.earned(game).filter((e) => e.turn >= game.turn - 1)
  const tally = new Map()
  for (const e of recent) tally.set(e.project, (tally.get(e.project) || 0) + 1)
  const [busiest] = [...tally].sort((a, b) => b[1] - a[1])
  const open = sorted.filter(active)
  const ready = open.filter((t) => t.status !== 'blocked' && !t.missing && !t.awaiting)
  const readyByCity = new Map()
  for (const t of ready) {
    if (!t.project) continue
    readyByCity.set(t.project, (readyByCity.get(t.project) || 0) + 1)
  }
  const [topReady] = [...readyByCity].sort((a, b) => b[1] - a[1])
  const mistErrands = open.filter((t) => t.kind === 'quiet')
  const fPorts = foreignPorts(projects, light, inventory?.portfolio, survey, signals, game)
  const trib = G.tributeForecast(game, light, posture, topReady?.[0] || busiest?.[0] || '')
  const planned = game.plan.filter((id) => {
    const t = tasks.get(id)
    return t && !t.archived && t.status !== 'done'
  }).length
  const slate = todayBatchSlate()
  const eligibleForCourt = slate.done
    ? 0
    : slate.judgedCount + slate.allOpen.length >= COURT_MIN_BATCHES
      ? slate.allOpen.length + slate.judgedCount
      : 0
  return {
    misted: mistErrands.length,
    mistBounties: mistErrands.map((t) => t.bounty || 0),
    errands: open.filter((t) => isErrand(t) && t.kind !== 'quiet').length,
    threats: open.filter((t) => isErrand(t) && t.defense).length,
    keystones: open.filter((t) => isErrand(t) && t.defense && (t.keystone || 0) > 0).length,
    publicCities: [...projects.values()].filter((p) => signals?.cities?.[p.id]?.github?.isPrivate === false).length,
    roads: open.filter((t) => t.status !== 'blocked' && t.unlocks.length).length,
    supplyDrift: open.filter((t) => t.kind === 'resupply').length,
    alliedDuties: open.filter((t) => ['review_duty', 'assigned_duty', 'own_pr_stale'].includes(t.kind)).length,
    envoyReplies: open.filter((t) => t.kind === 'envoy_reply').length,
    foreignPorts: fPorts.length,
    openCities: readyByCity.size,
    maxCityTasks: topReady ? topReady[1] : 0,
    readyTasks: ready.length,
    planned,
    lampsLoss: trib.lampsLoss,
    focusLoss: trib.focusLoss,
    observatory: G.count(game, 0) * rules.observatory,
    guildhall: G.count(game, 1) * rules.guildhall,
    risingWonders: G.works(game).length,
    batches: eligibleForCourt,
    busiest: busiest && busiest[1] * 2 > recent.length ? projectName(busiest[0]) : '',
  }
}

function offers() {
  const sig = councilSignals()
  const day = G.slotFor(game).day
  const reroll = game.breakthroughs?.rerolledDecrees
  if (reroll?.day === day && reroll.offers?.length === 3) {
    const saved = describeOffers(reroll.offers, game, sig)
    if (saved.length === 3) return saved
  }
  return counsel(game, sig)
}

function freshDecreeControls() {
  if (!hasUnlock(game, 'fresh_decrees', btCatalog)) return ''
  const check = canBuyUnlock(game, 'fresh_decrees', { cat: btCatalog })
  const undo = undoablePurchase(game, 'fresh_decrees')
  if (!check.price && !undo) return ''
  return unlockPurchaseBar({
    label: 'Draw fresh decrees',
    price: check.price || unlockPrice(game, 'fresh_decrees'),
    canAfford: check.ok,
    disabledReason: check.ok ? '' : check.reason,
    buyAct: 'bt-fresh-decrees',
    undoPrice: undo?.gold || 0,
    undoAct: 'bt-undo-fresh-decrees',
  })
}

function fourthSlotControls() {
  if (!hasUnlock(game, 'fourth_plan_slot', btCatalog)) return ''
  const check = canBuyUnlock(game, 'fourth_plan_slot', { cat: btCatalog })
  const undo = undoablePurchase(game, 'fourth_plan_slot')
  if (planLimit(game) > 3) {
    return undo
      ? `<div class="btUnlockBar">${button('bt-undo-fourth-slot', `Undo fourth slot · +${undo.gold} ${coin}`, 'text btUndoBtn')}</div>`
      : ''
  }
  return unlockPurchaseBar({
    label: 'Open a fourth plan slot',
    price: check.price || unlockPrice(game, 'fourth_plan_slot'),
    canAfford: check.ok,
    disabledReason: check.ok ? '' : check.reason,
    buyAct: 'bt-fourth-slot',
  })
}

function councilPage() {
  if (game.chatter !== false && D.stage(game, projectName)) store()
  page(...P.councilPanel({ game, offers: offers(), freshDecreeHtml: freshDecreeControls(), standing: tonight() }))
  if (M.stepOf(game) === 'council') dialog.querySelector('.heading > div').insertAdjacentHTML('afterend', M.trail('council'))
}

// A step of the morning. Its button stays in view however long the page is.
function stepPage(step, { title, body, foot }) {
  page(title, body, 'wide dawn', new Date(G.slotFor(game).day + 'T12:00').toLocaleDateString('en-US', { weekday: 'long' }) + ' · ' + (step === 'plan' && decree(game)?.name || G.date(game)))
  if (step) dialog.querySelector('.heading > div').insertAdjacentHTML('afterend', M.trail(step))
  dialog.querySelector('.content').insertAdjacentHTML('afterend', `<div class="foot">${foot}</div>`)
}
function openReport() {
  wake()
  if (M.stepOf(game) === 'report') {
    if (playReportEnabled(game)) morningClock.enter(G.slotFor(game).day)
    G.roll(game)
    settleNights()
    followVerdicts()
    M.read(game)
    save()
    renderWorld()
    sound.play('turnEnd', { gold: M.lastReport(game).total })
  }
  weighMorning()
  go('report')
}
// Answering a question takes its buttons away, so move on to the next one.
const nextQuestion = () =>
  (dialog.querySelector('[data-act="held-up"]') || dialog.querySelector('.foot button'))?.focus()
const reported = () => M.lastReport(game)?.grown || []
function reportPage() {
  if (M.catchUp(game)) save(true)
  const story = M.lastReport(game)
  if (!story) return go('world')
  const next = M.stepOf(game)
  const leads = ['council', 'plan'].includes(next) && !state.stack.length
  const btHtml = morningBreakthroughInsert(game, {
    cat: btCatalog,
    day: G.slotFor(game).day,
    answered: state.btQuizAnswer,
  })
  stepPage(leads ? 'report' : '', {
    ...M.reportPage({
      game, story, chosen: state.id, crest, projectName, light,
      quiet: hostWatch.silence(watch),
      breakthroughHtml: btHtml,
      waiting: waitingVerdicts(game, { heard }),
    }),
    foot: leads
      ? M.nextButton(next, 'autofocus') + button('close', 'Skip to the map', 'text')
      : button('close', 'Back to the map', 'gold', '', '', 'autofocus'),
  })
}

// The council is done, with or without a decree. Move on to the plan.
function pastCouncil(said = null) {
  const leads = !state.stack.length
  M.finish(game, 'council')
  save()
  renderWorld()
  if (!leads || M.stepOf(game) !== 'plan') return dismissModal()
  openDay(said)
}

// The cards keep their places while tasks come and go.
let daySlots = [],
  daySaid = null
function openDay(said = null) {
  daySlots = []
  daySaid = said
  dispatchNote = ''
  dayCourse = !!bearingNow()
  bearingWhy = false
  go('day', '', true)
  offerDispatch()
  // Drafts from before a reload may still be waiting.
  if (isRevealed(game, 'sessions')) fills.pull()
}
function dayPage() {
  const limit = planLimit(game)
  const plan = game.plan.filter((id) => tasks.get(id) && !tasks.get(id).archived)
  const entry = dayCourse && bearingNow()
  const view = entry ? course(game, tasks, entry) : null
  // A bearing already says how much is enough, so leave the other slots open.
  const ideas = view
    ? view.rows.filter((r) => r.task && !r.planned && !['done', 'gone'].includes(r.now)).map((r) => r.id)
    : G.suggest(game, tasks, Math.max(0, limit - plan.length)).map((t) => t.id)
  daySlots = M.arrange(daySlots, [...plan, ...ideas], limit)
  stepPage(
    'plan',
    M.dayPage({
      game,
      tasks,
      slots: daySlots,
      crest,
      projectName,
      short,
      light,
      said: daySaid && aside(daySaid.who, daySaid.line),
      note: dispatchNote,
      bearing: bearingHtml(daySlots),
      course: view,
      thin: thinNow(),
      limit,
      fourthSlotHtml: fourthSlotControls(),
    }),
  )
}
// Dabney speaks up only when an agent answers and there is work to suggest.
let dispatchNote = ''
async function offerDispatch() {
  if (!isRevealed(game, 'sessions')) return
  const n = await morning.offer().catch(() => 0)
  if (!n) return
  dispatchNote = advisorBar('dabney', D.labels(n), button('morning', 'See the dispatch', 'secondary'))
  if (state.page === 'day') $('#offer').innerHTML = dispatchNote
}
// Drawing the cards again must not drop the keyboard back on the page.
function refocusDay(id) {
  if (state.page !== 'day') return
  const card = id && dialog.querySelector(`.slots button[data-id="${CSS.escape(id)}"]`)
  ;(card || dialog.querySelector('.foot .gold'))?.focus()
}

function drawCities() {
  const layer = $('#growth')
  if (!layer) return
  visits.draw(layer, game, {
    hold: dialog.open,
    onPaint: drawLamps,
    onBuild: ({ place, n }) => {
      const pan = place.keep[0] / 50 - 1
      for (let k = 0; k < 4; k++) setTimeout(() => sound.play('townHammer', { step: n + k, pan }), 450 + k * 270)
    },
  })
}

// The wonders, the districts that finished cities raised, and the follies.
function drawLandmarks() {
  const layer = $('#landmarks')
  if (!layer) return
  const districts = mapDistricts(game, game.region, { raising: masons, dream })
  morphChildren(layer, W.landmarks(game, game.region) + districts + F.mapFollies(game, game.region, follies.shown()))
  F.inStep(layer)
}
// The district the masons are at work on, and one the player asked to see.
let masons = null
let dream = null
let siteVisit
// Go and look at a district's site, then back to where the map was.
function visitSite(id, kind, ms, after) {
  clearTimeout(siteVisit)
  const from = mapView()
  const [x, y] = spotFor(game, id, kind)
  const still = reducedMotion()
  drawLandmarks()
  let there
  // Closing the panel gives the focus back to the city's name, and the map follows
  // a keyboard's focus. So the map sets off after that.
  setTimeout(() => {
    if (onMap()) there = glide([x, y - 4], { zoom: 1.7, ms: still ? 0 : 900 })
  }, 60)
  siteVisit = setTimeout(() => {
    masons = dream = null
    after?.()
    drawLandmarks()
    drawLamps()
    // Anyone who moved the map meanwhile stays where they went.
    if (there && isAt(there) && onMap()) glide(from, { ms: still ? 0 : 850 })
  }, ms)
}
function buildDistrict(key) {
  const cut = key.lastIndexOf('|')
  const [id, kind] = [key.slice(0, cut), key.slice(cut + 1)]
  const prior = structuredClone(game)
  const raised = raiseDistrict(game, projects.get(id), kind, { name: projectName(id), placed: !!locationOf(id), light })
  if (!raised) return
  const { built } = raised
  const cost = -game.history[0].gold
  markTold(game, [projects.get(id)])
  save()
  reachMap(site(game, id).region)
  masons = { id, kind, built }
  renderWorld()
  const [x, y] = spotFor(game, id, kind)
  const pan = x / 50 - 1
  visitSite(id, kind, 3600, () => {
    // It may have been undone while the masons were at work.
    const stands = districtsOf(game, id).some((d) => d.calling === kind && d.built === 3)
    if (built === 3 && stands && onMap()) fx.cityBurst(stage, [x, y - 9], { label: titleOf(kind), grand: true })
  })
  if (!reducedMotion()) for (let k = 0; k < 4; k++) setTimeout(() => sound.play('townHammer', { step: built + k, pan }), 700 + k * 270)
  setTimeout(() => sound.play(built === 3 ? 'milestone' : 'stone', { last: true }), reducedMotion() ? 0 : 2300)
  notify(
    [`Ground broken for the ${calling(kind).name} district`, `The walls of the ${calling(kind).name} district are up`, `${titleOf(kind)} is finished`][built - 1] + ` · −${num(cost)} gold`,
    button('undo', 'Undo', 'text'),
    prior,
    built === 1 ? remark('ground') : null,
  )
}
function seeDistrict(key) {
  const cut = key.lastIndexOf('|')
  const [id, kind] = [key.slice(0, cut), key.slice(cut + 1)]
  if (!locationOf(id)) return
  reachMap(site(game, id).region)
  const finished = districtsOf(game, id).some((d) => d.calling === kind && d.built === 3)
  masons = null
  dream = finished ? null : { id, kind }
  visitSite(id, kind, 6500)
  notify(
    finished ? `${titleOf(kind)} in ${projectName(id)}` : `${titleOf(kind)} would stand here in ${projectName(id)}`,
    button('city', finished ? 'Back to the city' : 'Back to the plan', 'small', id),
  )
}
// Say once that a city can raise a district, or what is new about the follies,
// when nothing else is being said.
let nextWord
function announce() {
  clearTimeout(nextWord)
  const open = newlyOpen(game, slots().map((id) => projects.get(id)), light)
  if (!open.length && !follies.hasNews()) return
  nextWord = setTimeout(() => {
    if (onMap() && !document.hidden && !siting.on() && !$('#notice.visible') && !document.body.classList.contains('ceremony')) {
      if (open.length) {
        markTold(game, open)
        const news = openNews(game, open, projectName)
        notify(news.text, news.project ? button('city', 'See the plan', 'small', news.project) : '')
      } else follies.tell()
      store(true)
    }
    announce()
  }, 4000)
}

function drawMist() {
  R.drawMist($('#mist'), game, survey && light, mistDrawn, {
    hold: dialog.open || !!opening || document.hidden,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  })
  drawLamps()
}

// Once evening falls, the cities the map shows light their lamps. The mist
// already says how each one stands. When the survey can't say, there is no mist
// to explain a dark city, so all of them are lit. The garden's Estates do the
// same.
let lampsOut
function drawLamps() {
  const layer = $('#cityLights')
  clearTimeout(lampsOut)
  if (!layer) return
  const garden = String(scene).startsWith('athenaeum')
  const plots = garden ? pads.map((_, s) => $(`#estateLights [data-pad="${s}"] .estateLamps`)) : []
  if (!$('#world').classList.contains('evening')) {
    // Morning fades them out first.
    if (layer.firstChild) lampsOut = setTimeout(() => clearLights(layer, plots), 1400)
    return
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (garden) return lightGarden(layer, plots, pads, { veils: gardenBanks(), reduced })
  lightCities(layer, game, $('#growth').shown || [], {
    stageOf: (id) => mistDrawn.get(id) || (surveyNote && 'lit'),
    raisedIn: (id) => litDistricts(game, id, masons),
    follies: F.litFollies(game, game.region, follies.shown()),
    wonders: W.litWonders(game, game.region),
    veils: R.banks(game, mistDrawn),
    hidden: [...F.footprints(game, game.region), ...W.footprints(game, game.region)],
    reduced,
  }).then(() => F.inStep(layer))
}

// A siege lifts once, so an open page holds the last look until the map is back.
function drawSieges() {
  const layer = $('#siege')
  if (!layer || dialog.open) return
  const html = R.siegeLayer(game, posture, siegeDrawn)
  if (html === layer.dataset.drawn) return
  layer.innerHTML = html
  // Drawing the map again mid-lift must not cut it short.
  layer.dataset.drawn = html.replace(/<span class="siegeAura lifting".*?<\/span>/g, '')
  for (const aura of layer.querySelectorAll('.lifting'))
    aura.firstElementChild.addEventListener('animationend', () => aura.remove(), { once: true })
}

// A region's painting, and the strips of it that carry on past its top and foot.
// Its peaks and roofs would look odd upside down, so clouds close over the top.
const ground = (art) =>
  ['', 'head', 'foot'].map((part) => `<img class="${part}" draggable="false" src="art/${art}.webp" alt="">`).join('') + '<div class="clouds"></div>'

// The map keeps the evening light once the day is closed.
function sundown() {
  const { classList } = $('#world')
  const was = classList.contains('evening')
  const now = classList.toggle('evening', nightfall || state.page === 'review' || !!G.closedDay(game))
  drawLamps()
  // Only as it falls. Drawing again would cut short an island's wait for its mist.
  if (now && !was) drawShoreLights()
}
const drawShoreLights = () =>
  lightShores($('#shoreLights'), game, pendingLandfalls, { evening: $('#world').classList.contains('evening'), reduced: reducedMotion() })
// What each of the garden's pads shows: nothing, or an Estate and how it stands.
let pads = []
const gardenMistDrawn = new Map()
const estateThick = { misted: 1, fading: 0.5 }
// Where the mist lies over the garden, as the middle, width, height and
// thickness of a bank.
const gardenBanks = () =>
  pads
    .map((pad) => [pad, estateThick[pad?.stage]])
    .filter(([, thick]) => thick)
    .map(([{ at: [x, y] }, thick]) => [x, y - 6, 22, ((22 / 1.55) * 1672) / 941, thick])
function drawAthenaeumMist() {
  const layer = $('#mist')
  if (!layer || dialog.open || !!opening || document.hidden) return
  const reduced = reducedMotion()
  const old = new Map([...layer.children].map((bank) => [bank.dataset.city, bank]))
  for (const [slot, pad] of pads.entries()) {
    if (!pad) continue
    const id = pad.id
    const stage = pad.stage
    const was = gardenMistDrawn.get(id)
    gardenMistDrawn.set(id, stage)
    const lifting = !reduced && !estateThick[stage] && estateThick[was]
    const bank = old.get(id)
    if (bank && bank.dataset.slot === String(slot) && estateThick[was] === estateThick[stage] && (!reduced || estateThick[stage])) {
      old.delete(id)
      continue
    }
    if (!estateThick[stage] && !lifting) continue
    const next = document.createElement('span')
    next.dataset.city = id
    next.dataset.slot = String(slot)
    const [x, y] = pad.at
    next.style.cssText = `left:${x}%;top:${y - 6}%;width:22%;--thick:${lifting || estateThick[stage]}`
    next.className = 'mistBank'
    if (lifting) {
      next.classList.add('parting')
      const finish = (event) => {
        if (event.animationName === 'unveil') next.remove()
      }
      next.addEventListener('animationend', finish)
      next.addEventListener('animationcancel', finish)
    } else if (!reduced && was !== stage) next.classList.add('rolling')
    layer.append(next)
  }
  for (const bank of old.values()) bank.remove()
}

// World-space Estate width (%) scaled by stage tier and depth on the garden canvas.
const estateWidth = (tier, y) => +([7.2, 8.2, 9.2, 10.1, 11.0][tier] * (0.9 + y * 0.0022)).toFixed(2)

function athenaeumWorld() {
  const estates = estatesOf(game, correspondents)
  const estatesById = new Map(estates.map((e) => [e.id, e]))
  ensureAthenaeumPins(game, estates, correspondents)
  const idx = G.season(game)
  const key = 'athenaeum:' + idx
  const entering = scene !== key
  if (entering) {
    cleanup?.()
    stage.innerHTML = `${ground('realms/' + realms.athenaeum.art)}<div id="estates" aria-hidden="true"></div><div class="light season${idx}"></div><canvas aria-hidden="true"></canvas><div id="mist" aria-hidden="true"></div><div id="dusk"></div><div id="cityLights" aria-hidden="true"></div><div id="estateLights" aria-hidden="true"></div><div id="towns"></div><div id="fx" aria-hidden="true"></div>`
    cleanup = animate(stage.querySelector('canvas'), 'athenaeum', idx)
    gardenMistDrawn.clear()
    scene = key
  }
  const { sites, stages } = realms.athenaeum
  const standings = new Map(estates.map((e) => [e.id, estateStanding(e, game, correspondents, Date.now(), tasks)]))
  // Notes say how an Estate stands. If they can't, there is no mist, so it is lit.
  pads = sites.map((at, s) => {
    const id = game.athenaeumPins?.[s]
    const standing = id && standings.get(id)
    return standing ? { id, at, tier: Math.min(standing.stage.tier, stages.length - 1), stage: light.get(id)?.stage || 'lit' } : null
  })
  // Render Estate buildings in world space so zoom, seasons, mist, and dusk all compose naturally.
  morphChildren(
    $('#estates'),
    pads
      .map((pad, s) => {
        if (!pad) return ''
        const [x, y] = pad.at
        const building = `art/realms/${stages[pad.tier]}.webp`
        const w = estateWidth(pad.tier, y)
        return `<span data-key="est-b-${s}" data-pad="${s}" data-estate="${esc(pad.id)}" class="estateBuilding ${pad.stage}" style="left:${x}%;top:${y - 1.5}%;--w:${w}%;z-index:${Math.max(1, Math.round(y))}"><img src="${building}" alt="" draggable="false"></span>`
      })
      .join(''),
  )
  morphChildren(
    $('#estateLights'),
    pads
      .map((pad, s) => {
        if (!pad) return ''
        const [x, y] = pad.at
        const w = estateWidth(pad.tier, y)
        return `<span data-key="est-l-${s}" data-pad="${s}" class="estateLampSlot" style="left:${x}%;top:${y - 1.5}%;--w:${w}%;z-index:${Math.max(1, Math.round(y))}"><span class="estateLamps" data-own aria-hidden="true"></span></span>`
      })
      .join(''),
  )
  drawAthenaeumMist()
  const plan = taskList()
  const next = G.nextMove(game, tasks)
  morphChildren(
    $('#towns'),
    (game.athenaeumPins || Array(G.ATHENAEUM_SLOTS).fill(null))
      .map((id, s) => {
        const [x, y] = sites[s]
        const est = id && estatesById.get(id)
        if (!est) {
          return `<div data-key="est-${s}" class="site estateSite emptyPad ${y > 78 ? 'low' : ''}" style="left:${x}%;top:${y}%;z-index:${Math.max(1, Math.round(y))}">
            ${button(
              estates.length ? 'choose-estate' : 'new-project',
              `<span class="plate">${i('plus', 18)}<strong>${estates.length ? 'Pin an Estate' : 'Start a study'}</strong></span>`,
              'city',
              estates.length ? String(s) : `study:${s}`,
              '',
              `aria-label="${estates.length ? 'Pin an Estate on garden pad ' + (s + 1) : 'Start a personal study'}"`,
            )}
          </div>`
        }
        const standing = standings.get(id)
        const el = light.get(est.id)
        const mood = el ? R.mood(el) : ''
        const errands = errandsOf(est.id)
        const estEnvoys = team().filter((e) => e.project === est.id)
        const returnedEnvoy = estEnvoys.find((e) => phases[e.phase].yours)
        const envoyBadge = returnedEnvoy
          ? button('desk', i('letter', 14), 'pip envoyBack', returnedEnvoy.id, 'Agent returned · Open Review Desk')
          : estEnvoys.length
            ? button('envoy', i('sessions', 14), 'pip envoyOut', estEnvoys[0].id, count(estEnvoys.length, 'agent session') + ' reading ' + est.name)
            : ''
        const focusing = !!game.timer && tasks.get(game.timer.id)?.project === est.id
        const lead = next?.project === est.id
        const nextHint = standing.stage.next
          ? `${standing.completions} / ${standing.stage.next} to next stage`
          : 'Grand Archive'
        const peek = `<span class="peek"><b>${esc(standing.stage.name)} · ${count(standing.openTasks.length, 'open item')}</b><span>${esc(nextHint)} · ${count(standing.studyDays, 'study-day')}</span>${mood ? '<span>' + esc(mood) + '</span>' : ''}${standing.openTasks[0] ? '<span>' + esc(standing.openTasks[0].title) + '</span>' : ''}</span>`
        const label = `${plateLabel(game, est.id, est.name)} · ${standing.stage.name} · ${count(standing.openTasks.length, 'open item')}${errands.length ? ' · ' + count(errands.length, 'errand') : ''}${mood ? ' · ' + mood : ''}`
        return `<div data-key="est-${s}" data-estate="${esc(est.id)}" class="site estateSite ${lead ? 'inPlay' : ''} ${focusing ? 'focusing' : ''} ${el?.stage || ''} ${y > 78 ? 'low' : ''}" style="left:${x}%;top:${y}%;z-index:${Math.max(1, Math.round(y))}">
          ${button(
            'estate',
            `${peek}<span class="plate">${crest(est.id, 20)}${plateName(game, est.id, est.name)}<span class="count">${standing.openTasks.length}</span></span><span class="stageTag">${esc(standing.stage.name)}</span>`,
            'city',
            est.id,
            '',
            'aria-label="' + esc(label) + '"',
          )}
          ${errands.length || envoyBadge ? `<div class="pips">${envoyBadge}${errands.length ? R.pips(errands, button).replace(/^<div class="pips">|<\/div>$/g, '') : ''}</div>` : ''}
        </div>`
      })
      .join(''),
  )
  drawLamps()

  const { lap, target, miles, missing, log } = voyage(game)
  const signal = target ? count(missing, 'league') + ' to landfall' : 'Ready to sail again'
  const voyagePct = target ? Math.min(100, (miles / islands[target].miles) * 100) : 100
  const hasVault = !!correspondents?.providers?.includes('obsidian')
  const scanWarn = correspondents?.errors?.length
    ? `<div data-key="ath-banner" class="athenaeumBanner frame" role="status"><p>Vault unavailable — showing last scan${correspondents.lastSuccess ? ' from ' + new Date(correspondents.lastSuccess * 1000).toLocaleDateString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : ''}. Personal studies still work offline.</p><div class="row">${button('rescan-notes', i('repeat', 15) + 'Rescan notes', 'secondary')}${button('connections', 'Manage vaults', 'text', 'vault')}</div></div>`
    : !estates.length
      ? `<div data-key="ath-banner" class="athenaeumBanner frame">${advisorBar('hartley', D.pages.athenaeum(0))}<div class="row">${button('connections', i('book', 15) + 'Connect a vault', 'gold', 'vault')}${button('new-project', i('plus', 15) + 'Start a personal study', 'secondary', 'study:0')}</div></div>`
      : ''
  const showExplore = isRevealed(game, 'explore')
  morphChildren(
    $('#hud'),
    `
    ${mapBar({ place: 'The Athenaeum', sign: 'book' })}
    <div data-key="hud-athenaeum" class="athenaeumHead"><div class="athenaeumBar frame">
      ${button('new-project', i('plus', 15) + '<span>New study</span>', 'gold', 'study', 'Start a personal study')}
      ${button('rescan-notes', i('repeat', 15) + '<span>Rescan notes</span>', '', '', 'Rescan connected vaults')}
      ${button('connections', i('book', 15) + '<span>' + (hasVault ? 'Vaults' : 'Connect vault') + '</span>', '', 'vault')}
      ${estates.length ? button('estates', i('tasks', 15) + '<span>Estates (' + estates.length + ')</span>', '', '', 'View and pin all Estates') : ''}
    </div>${scanWarn}</div>
    <div data-key="hud-camera" class="camera frame">
       ${ib('zoomIn', 'plus', 'Zoom in')}${ib('zoomOut', 'minus', 'Zoom out')}${ib('home', 'target', 'Recenter map')}
       ${ib('full', document.fullscreenElement ? 'collapse' : 'expand', 'Toggle full screen')}
    </div>
    ${turnPanel(plan, next)}
    ${showExplore ? button('explore', `<img draggable="false" src="art/caravel.webp" alt=""><span>${log.length || lap > 1 ? (target ? 'Voyage ' + (lap > 1 ? lap + ' ' : '') + '· ' + log.length + '/' + (islands.length - 1) : 'Sea charted') : 'Set sail'}<small>${signal}</small><span class="gauge" aria-hidden="true"><b style="width:${voyagePct}%"></b></span></span>${i('right', 15)}`, 'voyageLink frame', '', 'Explore the Veiled Sea · ' + signal, 'data-key="hud-voyage"') : ''}
    <div data-key="hud-dock" class="turnDock">
      <div class="season">Turn ${game.turn} <span>◆</span> ${G.seasons[idx]}</div>
      ${dock()}
    </div>
  `,
  )
  entering ? home() : settle()
  fx.syncCounters($('#hud'))
  syncAudio()
  renderTimer()
  scheduleIntro()
}

function renderWorld(remember = true) {
  renderTop()
  if (remember && !dialog.open) visits.remember(game)
  siting.follow(game.region)
  marvels.refresh()
  $('#world').classList.toggle('atSea', !!state.sea)
  $('#world').classList.toggle('inAthenaeum', !!state.athenaeum)
  sundown()
  // News can land while the player writes. Bring the numbers up to date and leave the entry alone.
  const tally = $('#reckoning')
  if (tally && evening === G.slotFor(game).day) morphChildren(tally, E.reckoning({ game, crest, projectName, standing: tonight() }))
  if (state.sea) return seaWorld()
  if (state.athenaeum) return athenaeumWorld()
  const region = game.region,
    map = G.maps[region],
    idx = G.season(game)
  const key = region + ':' + idx
  const entering = scene?.[0] !== key[0]
  if (scene !== key) {
    cleanup?.()
    stage.innerHTML = `${ground(land(region))}<div id="terrain"><div id="growth" aria-hidden="true"></div><div id="landmarks"></div></div><div class="light season${idx}"></div><canvas aria-hidden="true"></canvas><div id="mist" aria-hidden="true"></div><div id="siege" aria-hidden="true"></div><div id="dusk"></div><div id="cityLights" aria-hidden="true"></div><div id="towns"></div><div id="fx" aria-hidden="true"></div>`
    cleanup = animate(stage.querySelector('canvas'), region, idx)
    scene = key
  }
  const gains = visits.recent(game)
  drawCities()
  drawMist()
  drawSieges()
  drawLandmarks()
  const plan = taskList(),
    next = G.nextMove(game, tasks)
  const showProjects = isRevealed(game, 'projects')
  const showWonders = isRevealed(game, 'wonders')
  const showChronicle = isRevealed(game, 'chronicle')
  const showExplore = isRevealed(game, 'explore')
  const showRoutes = isRevealed(game, 'routes')
  const starter = showProjects ? '' : currentStarter()
  const openingCities = showProjects
    ? null
    : new Set([
        ...(starter ? [starter] : []),
        ...game.plan.map((tid) => tasks.get(tid)?.project).filter(Boolean),
        ...(game.timer ? [tasks.get(game.timer.id)?.project].filter(Boolean) : []),
      ])
  morphChildren(
    $('#towns'),
    routeMap(next) +
      game.pins[region]
        .map((id, s) => {
          if (!showProjects) {
            if (openingCities.size) {
              if (!id || !openingCities.has(id)) return ''
            } else if (s !== 0) {
              return ''
            }
          }
          const [x, y] = map.sites[s],
            p = projects.get(id)
          const open = openWork(id)
          const road = roads.get(id)
          const errands = errandsOf(id)
          const mood = survey ? R.mood(light.get(id)) : ''
          const cityPosture = posture.get(id)
          const postureLabel = cityPosture?.label || ''
          const lvl = G.level(game, id)
          const added = gains.find((r) => r.project === id)?.events.length || 0
          const available = open.filter((t) => t.status !== 'blocked' && !t.missing)
          const bare = p && !deeds(id)
          const known = callingFor(id)
          const label = p
            ? `${plateLabel(game, id, projectLabel(id))} · ${open.length} open tasks · ${bare ? 'Open land' : 'Level ' + lvl}${known ? ' · ' + known.name : ''}${added ? ' · ' + added + ' new' : ''}${errands.length ? ' · ' + count(errands.length, 'errand') : ''}${postureLabel ? ' · ' + postureLabel : ''}${mood ? ' · ' + mood : ''}${road ? ' · ' + road.name : ''}`
            : 'Choose a project'
          const lead = next?.project === id
          const peek = p
            ? `<span class="peek"><b>${bare ? 'Open land' : 'Level ' + lvl} · ${available.length} ready · ${open.filter((t) => t.status === 'blocked').length} blocked</b>${bare ? '<span>One finished task pitches a camp</span>' : ''}${known ? '<span>' + known.name + '</span>' : ''}${postureLabel ? '<span>' + esc(postureLabel) + '</span>' : ''}${mood ? '<span>' + mood + '</span>' : ''}${roadTag(road)}${available.length ? '<span>' + esc(short(available[0])) + '</span>' : ''}</span>`
            : ''
          const n = deeds(id)
          const cityEnvoys = p ? team().filter((e) => e.project === id) : []
          const returnedEnvoy = cityEnvoys.find((e) => phases[e.phase].yours)
          const envoyBadge = returnedEnvoy
            ? button('desk', i('letter', 14), 'pip envoyBack', returnedEnvoy.id, 'Agent returned · Open Review Desk')
            : cityEnvoys.length
              ? button('envoy', i('sessions', 14), 'pip envoyOut', cityEnvoys[0].id, count(cityEnvoys.length, 'agent session') + ' working in ' + p.name)
              : ''
          const cityTint = (p && cityProfile(game, id).color) || colors[s]
          const focusing = !!p && !!game.timer && tasks.get(game.timer.id)?.project === id
          return `<div data-key="slot-${s}" class="site slot${s} ${lead ? 'inPlay' : ''} ${focusing ? 'focusing' : ''} ${(survey && light.get(id)?.stage) || ''} ${cityPosture?.state && cityPosture.state !== 'calm' ? cityPosture.state : ''} ${y > 78 ? 'low' : ''}" style="left:${x}%;top:${y}%;z-index:${Math.max(1, Math.round(y))};--tint:${cityTint}">
      ${!p ? '' : button('town', '<span>' + i('search', 15) + ' ' + visitLabel(n) + '</span>', 'hit', id, visitLabel(n) + ' · ' + projectLabel(id))}
      ${button(
        p ? 'city' : 'choose',
        `${peek}${p ? '' : '<span class="hit"></span>'}<span class="plate">${p ? crest(id, 22) : i('plus')}
      ${p ? plateName(game, id, p.name) : '<strong>Settle</strong>'}${p && light.get(id)?.stance === 'allied' ? `<span class="alliedCrest" title="Allied city">${i('globe', 14)}</span>` : ''}${p ? `<span class="count">${open.length}</span>${road?.state === 'compelling' ? `<span class="charted">${i('scroll', 16)}</span>` : ''}` : ''}</span>
      ${lvl > 1 || added || known ? `<span class="cityLevel">${i('crown', 13)} ${lvl}${known ? `<span class="callingMark ${known.id}" title="${known.name}">${i(known.icon, 14)}</span>` : ''}${added ? `<b title="New completions">+${added}</b>` : ''}</span>` : ''}`,
        'city',
        p ? id : s,
        '',
        'aria-label="' + esc(label) + '"',
      )}
      ${errands.length || envoyBadge ? `<div class="pips">${envoyBadge}${errands.length ? R.pips(errands, button).replace(/^<div class="pips">|<\/div>$/g, '') : ''}</div>` : ''}${p ? J.pennants(game, id, cityTint) : ''}
    </div>`
        })
        .join(''),
  )
  const { lap, target, miles, missing, log } = voyage(game)
  const signal = target ? count(missing, 'league') + ' to landfall' : 'Ready to sail again'
  const voyagePct = target ? Math.min(100, (miles / islands[target].miles) * 100) : 100
  morphChildren(
    $('#hud'),
    `
    ${mapBar({
      place: map.name,
      browse: showProjects,
      wonder: !showWonders ? '' : (!G.siteIn(game, region) && F.craft(game)) || W.craft(game, region),
      routes: showRoutes,
      guide: anyRevealed(game),
    })}
    ${J.ribbon(campaign, charts())}
    <div data-key="hud-camera" class="camera frame">
       ${ib('zoomIn', 'plus', 'Zoom in')}${ib('zoomOut', 'minus', 'Zoom out')}${ib('home', 'target', 'Recenter map')}
       ${ib('full', document.fullscreenElement ? 'collapse' : 'expand', 'Toggle full screen')}
    </div>
    ${turnPanel(plan, next)}
    ${showExplore ? button('explore', `<img draggable="false" src="art/caravel.webp" alt=""><span>${log.length || lap > 1 ? (target ? 'Voyage ' + (lap > 1 ? lap + ' ' : '') + '· ' + log.length + '/' + (islands.length - 1) : 'Sea charted') : 'Set sail'}<small>${signal}</small><span class="gauge" aria-hidden="true"><b style="width:${voyagePct}%"></b></span></span>${i('right', 15)}`, 'voyageLink frame', '', 'Explore the Veiled Sea · ' + signal, 'data-key="hud-voyage"') : ''}
    <div data-key="hud-dock" class="turnDock">
      <div class="season">Turn ${game.turn} <span>◆</span> ${G.seasons[idx]}</div>
      ${dock()}
    </div>
    ${showRoutes && state.routes ? button('route-list', i('branch', 17) + 'Inspect project links' + (routes().length ? ' · ' + routes().length : '') + i('right', 16), 'routeList frame', '', '', 'data-key="hud-route-list"') : ''}
  `,
  )
  entering ? home() : settle()
  siting.draw(region)
  fx.syncCounters($('#hud'))
  syncAudio()
  renderTimer()
  scheduleIntro()
  announce()
}
const FOCUS_RING_C = +(2 * Math.PI * 9).toFixed(2)
function focusRingSvg(frac = 1) {
  const off = (FOCUS_RING_C * (1 - Math.max(0, Math.min(1, frac)))).toFixed(2)
  return `<svg class="focusRing" viewBox="0 0 22 22" aria-hidden="true"><circle class="track" cx="11" cy="11" r="9"/><circle class="progress" cx="11" cy="11" r="9" stroke-dasharray="${FOCUS_RING_C}" stroke-dashoffset="${off}"/></svg>`
}
function renderTimer() {
  const t = game.timer
  const task = t && tasks.get(t.id)
  if (!t) state.mixOpen = false
  const mix = sound.mix?.() || {}
  const anyMix = Object.values(mix).some(Boolean)
  const activeMins = t?.duration || G.focusMinutes(game)
  const presets = `<span class="focusPresets" role="group" aria-label="Focus length">${G.FOCUS_PRESETS.map((m) =>
    button('focus-len', m + 'm', 'focusLen' + (activeMins === m ? ' active' : ''), String(m), `Set focus session to ${m} minutes`, `aria-pressed="${activeMins === m}"`),
  ).join('')}</span>`
  const sanctuaryBtn =
    task && projects.has(task.project)
      ? button('sanctuary', i('moon', 15) + '<span>Sanctuary</span>', 'sanctuaryBtn', task.project, 'Work inside ' + projectName(task.project))
      : ''
  const mixBtn = button(
    'mix-menu',
    i('music', 15),
    'sanctuaryBtn mixBtn' + (anyMix ? ' active' : ''),
    '',
    'Ambient soundscape mixer',
    `aria-expanded="${!!state.mixOpen}"`,
  )
  const mixBar = state.mixOpen
    ? `<div class="frame mixPopover">${[
        ['waves', 'Waves'],
        ['rain', 'Rain'],
        ['hearth', 'Hearth'],
        ['birds', 'Birds'],
      ]
        .map(([k, label]) =>
          button('mix-toggle', label, 'mixChip' + (mix[k] ? ' chosen' : ''), k, `Toggle ${label.toLowerCase()} ambience`, `aria-pressed="${!!mix[k]}"`),
        )
        .join('')}</div>`
    : ''
  $('#focusbar').innerHTML = t
    ? `<div class="frame">${button('task', focusRingSvg(1) + `<b id="time"></b><span title="${esc(task?.title || '')}">${esc(task?.title || 'Focus')}</span>`, 'timer', t.id)}${presets}${sanctuaryBtn}${mixBtn}${ib('stop', 'cross', 'Stop focus session')}</div>${mixBar}`
    : ''
  showTime()
}
function showTime() {
  if (!game?.timer || !$('#time')) return
  const mins = game.timer.duration || G.focusMinutes(game)
  const total = mins * 60
  const s = Math.max(0, Math.ceil((game.timer.until - Date.now()) / 1000))
  $('#time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const ring = $('#focusbar .focusRing circle.progress')
  if (ring) ring.style.strokeDashoffset = (FOCUS_RING_C * (1 - Math.min(1, s / total))).toFixed(2)
  document.title = $('#time').textContent + ' · ' + (realmTitles[state.page] || tasks.get(game.timer.id)?.title || 'Meridian')
  if (!s) {
    const t = tasks.get(game.timer.id)
    G.record(game, 'focus', t?.title || 'Focus', { project: t?.project, task: t?.id })
    game.timer = null
    save()
    renderWorld()
    if (t?.project) celebrate(t.project, 0, { label: 'Focus complete', grand: false })
    town?.celebrate?.()
    sound.play('focusDone')
    notify(`${mins} minutes of focus complete. Take a break.`, '', null, remark('rest'))
  }
}
setInterval(showTime, 1000)

// What the campaign pages borrow from the game.
const charts = () => ({
  game,
  tasks,
  projectName,
  crest,
  dispatchButton,
  advisorBtn: advisorButton(game, 'connect', 'Spot connections'),
  tint: (id) => (id && cityProfile(game, id).color) || colors[style(id)],
  placed: (id) => slots().includes(id),
  land: (id) => land(slots().includes(id) ? Math.floor(slots().indexOf(id) / 6) : game.region),
})
// The followed campaign, or any other that can still be found.
const campaignOf = (id) =>
  campaign?.id === id ? campaign : C.campaigns(game, tasks, inventory).find((c) => c.id === id)
function campaignPages(key, id) {
  const c = key === 'campaign' && campaignOf(id)
  const story = !c && key !== 'campaigns' && game.pennants?.find((p) => p.id === id)
  if (story) {
    const fresh = !story.sung
    if (fresh) {
      story.sung = true
      store()
      renderWorld()
      sound.play('milestone')
    }
    return page(...J.triumphPage(story, fresh, charts()))
  }
  if (!c) return page(...J.campaignsPage(C.campaigns(game, tasks, inventory), campaign, projects.has(id) ? id : '', charts()))
  page(...J.campaignPage(c, c.followed ? C.recruits(game, tasks, inventory) : [], charts()))
  closeSessions = J.mount(dialog, held)
}
// Come back to the same stop after opening its task or changing the plan.
let held = null
dialog.addEventListener('focusin', (e) => {
  const el = state.page === 'campaign' && e.target.closest('.content [data-act]')
  if (el) held = [el.dataset.act, el.dataset.id]
})
// An effort ends at a quiet moment on the map, never over something being typed.
let stirred = Date.now()
for (const kind of ['pointerdown', 'pointermove', 'keydown', 'wheel'])
  document.addEventListener(kind, () => (stirred = Date.now()), { capture: true, passive: true })
function finale() {
  if (!game || !(campaign?.over || C.unsung(game))) return
  const away = dialog.open || state.page !== 'world' || state.sea || state.athenaeum || document.hidden || !document.hasFocus()
  const occupied = undoGame || busy || saveBlock || game.timer || $('#notice.visible, .ceremony, .siting')
  if (away || occupied || Date.now() - stirred < 4000) return
  if (campaign?.over) save()
  const story = C.unsung(game)
  if (story) go('triumph', story.id)
  else renderWorld()
}
setInterval(finale, 1000)

function locationOf(id) {
  const idx = slots().indexOf(id)
  return idx < 0 ? '' : G.maps[Math.floor(idx / 6)].name
}
function options(current, all = false) {
  const mapped = (id) => !!locationOf(id) || (game.athenaeumPins || []).includes(id)
  const list = [...projects.values()].sort(
    (a, b) => Number(mapped(b.id)) - Number(mapped(a.id)) || a.name.localeCompare(b.name),
  )
  return (
    (all ? option('', 'All projects', current) : '') +
    list.map((p) => option(p.id, projectLabel(p.id), current)).join('')
  )
}
const field = (label, input) => `<label>${label}${input}</label>`
const entry = (label, name, value = '', other = '') =>
  field(label, `<input name="${name}" value="${esc(value)}" ${other}>`)
const pick = (name, list, current, label = '') =>
  `<select name="${name}"${label ? ` aria-label="${label}"` : ''}>${Object.entries(list)
    .map(([k, v]) => option(k, v, current))
    .join('')}</select>`
const chip = (text) => `<span class="chip">${esc(text)}</span>`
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
const sourceLink = (t) => {
  if (t.source === 'github' && /^https:\/\/github\.com\//.test(t.url))
    return `<a class="link" href="${esc(t.url)}" target="_blank" rel="noreferrer">GitHub ${esc(t.ref)}${leaves(14)}</a>`
  if (t.source === 'azure') {
    const href = azureUrl(t.url)
    const label = `Work item ${esc(t.ref || '')}`
    return href
      ? `<a class="link" href="${esc(href)}" target="_blank" rel="noreferrer">${label}${leaves(14)}</a>`
      : label
  }
  if (t.source === 'notes') {
    const href = obsidianLink(t.uri)
    const label = t.noteTitle || t.ref || 'Obsidian vault'
    return href
      ? `<a class="link" href="${esc(href)}">${esc(label)}${leaves(14)}</a>`
      : esc(label)
  }
  return esc(t.ref || 'Meridian')
}
const projectLink = (p) =>
  p.repo
    ? `<a href="https://github.com/${esc(p.repo)}" rel="noreferrer" target="_blank">${esc(p.repo)}${leaves(14)}</a>`
    : ''
function page(title, body, cls = '', eyebrow = 'Meridian', heading = '') {
  $('#news').append($('#save-error'), $('#notice'))
  dialog.className = cls
  const banner =
    heading ||
    `${state.stack.length ? ib('back', 'left', 'Back') : ''}
    <div><div class="kicker">${esc(eyebrow)}</div><h1 id="heading">${esc(title).replaceAll(' · ', '&nbsp;· ')}</h1></div>
    ${ib('close', 'cross', 'Close')}`
  // A refresh can redraw a panel while the player is typing a name for the map.
  const typing = document.activeElement?.matches('[data-map-name]') ? document.activeElement : null
  const caret = typing && [typing.selectionStart, typing.selectionEnd]
  redrawing = true
  dialog.innerHTML = `<div class="inner"><div class="heading">${banner}</div><section class="content">${body}</section></div>`
  redrawing = false
  dialog.querySelector('.inner').prepend($('#save-error'))
  // Keep the story readable while the optional film loads. A newer panel
  // replaces the picture, and show() stops the previous film on navigation.
  if (state.page === 'breakthrough-story') {
    const poster = dialog.querySelector('.btHeroPlate > img')
    const id = state.id
    if (poster && !id.startsWith('pack:')) {
      import('./breakthrough-films.mjs').then(({ mountStoryFilm }) => {
        if (poster.isConnected && dialog.open) stopFilm = mountStoryFilm(poster, id, sound)
      }).catch(() => {}) // Offline or missing film module: leave the original illustration.
    }
  }
  if (!dialog.open) dialog.showModal()
  moments.restore()
  if (!typing) return
  const field = dialog.querySelector(`[data-map-name="${CSS.escape(typing.dataset.mapName)}"]`)
  if (!field) return nameOnMap(typing)
  field.value = typing.value
  field.focus({ preventScroll: true })
  field.setSelectionRange(...caret)
}
// The name is saved when the player presses Enter or leaves the field. Browsers
// also send those events when a redraw takes the field away, so that is ignored.
let redrawing = false
function nameOnMap(field) {
  if (redrawing) return
  const id = field.dataset.mapName
  const name = tidyMapName(field.value)
  if (field.value !== name) field.value = name
  if (name === mapName(game, id)) return
  customizeCity(game, id, { mapName: name })
  save()
  renderWorld()
  notify(name ? 'The map now says ' + name : 'The map now uses the full name')
}
function go(key, id = '', reset = false) {
  dismissNotice()
  if (key !== 'world') {
    hideIntro()
    if (revealFor(key, id)) {
      store(true)
      renderWorld(false)
    }
  }
  const { page: from, id: previousId } = state
  if (reset || key === 'world') state.stack = []
  else if (state.page === key && state.id === id) {
    return show()
  } else if (state.stack.at(-1)?.page === key && state.stack.at(-1)?.id === id) {
    if (realmTitles[state.page]) return back()
    // Avoid ping-pong stacks (e.g. City View <-> City Tasks) when toggling back and forth.
    return restorePanel()
  } else if (state.page !== 'world') {
    const { page, id, query, filter, scope, project, realmOrigin } = state
    state.stack.push({ page, id, query, filter, scope, project, realmOrigin, scroll: $('.content')?.scrollTop })
  }
  Object.assign(state, {
    page: key,
    id,
    query: '',
    filter: key === 'pick' ? 'ready' : 'open',
    project: key === 'tasks' ? id : '',
    scope: 'all',
  })
  if (key !== 'athenaeum') trackPartOpened(key)
  syncMorningClock()
  show()
  if (key === 'world') return restoreMapFocus(from, previousId)
  if (['projects', 'tasks', 'pick', 'choose'].includes(key) && window.innerWidth > 700)
    $('#search')?.focus()
  else if (key === 'city') dialog.querySelector('.visitCity')?.focus()
  else dialog.querySelector('[autofocus]')?.focus()
  // The council talks at the top of its page, above the button that has focus.
  if (key === 'council') $('.content').scrollTop = 0
}
const cityMarker = (id) => [...document.querySelectorAll('.site [data-act="city"]')].find((el) => el.dataset.id === id)
function restoreMapFocus(from, id) {
  // Keep the native opener when there is one. After a direct link the focus
  // can still be inside the closing dialog, and the marker can be offscreen.
  if (document.activeElement !== document.body && !dialog.contains(document.activeElement)) return
  const marker = (from === 'town' || from === 'city') && cityMarker(id)
  if (marker) {
    const { left, top } = marker.closest('.site').style
    center([parseFloat(left), parseFloat(top)])
  }
  const fallback = ['town', 'city', 'projects'].includes(from) ? $('nav [data-act="projects"]') : $('.site .city')
  ;(marker || fallback)?.focus({ preventScroll: true })
}
function back() {
  dismissNotice()
  // Consume the history entry we added for a realm. The hashchange handler
  // restores the panel and scroll position, also for the browser Back button.
  if (realmTitles[state.page] && history.state?.realm === state.page && linkedRealm(location.hash) === state.page)
    return history.back()
  return restorePanel(realmTitles[state.page] && state.page)
}

function restorePanel(leaving) {
  const prior = state.stack.pop()
  if (!prior) return go('world')
  const { page: from, id } = state
  Object.assign(state, prior)
  lastRecordedPart = partForScreen(state.page)
  syncMorningClock()
  show()
  if ($('.content')) $('.content').scrollTop = prior.scroll || 0
  if (leaving) dialog.querySelector(`[data-act="${leaving}"]`)?.focus({ preventScroll: true })
  else if (from === 'city' && state.page === 'projects')
    Array.from(dialog.querySelectorAll('.card')).find((card) => card.dataset.id === id)?.focus({ preventScroll: true })
  else if (from === 'town' && state.page === 'city') dialog.querySelector('.visitCity')?.focus({ preventScroll: true })
  else if (from === 'city' && state.page === 'town') dialog.querySelector('.townTasks')?.focus()
  // A step of the morning keeps its next button under the keyboard.
  else if (['report', 'day'].includes(state.page)) dialog.querySelector('.foot .gold')?.focus()
}
const POPUP_PAGES = new Set([
  'task',
  'edit',
  'new',
  'swap',
  'edit-plan',
  'compare',
  'layout',
  'released',
  'bottle',
  'island',
  'growth',
  'desk',
  'triumph',
  'route-list',
  'council',
  'age',
  'new-project',
  'connections',
  'copy',
  'choose-estate',
  'pin-estate',
  'charter-pick',
  'advisor',
  'azure-teams',
  'bearing',
  'weigh',
  'drafted',
  'finish',
])
// Close a modal without losing the full-screen city view or workspace underneath it.
function dismissModal() {
  if (realmTitles[state.page] || (state.page === 'settings' && realmTitles[state.stack.at(-1)?.page])) return back()
  if (state.page !== 'town') {
    const townIdx = state.stack.findLastIndex((f) => f.page === 'town')
    if (townIdx >= 0) {
      const target = state.stack[townIdx]
      state.stack = state.stack.slice(0, townIdx)
      dismissNotice()
      Object.assign(state, target)
      show()
      return
    }
    if (state.stack.length && (POPUP_PAGES.has(state.page) || state.stack.at(-1).page === 'day')) {
      return back()
    }
  }
  go('world')
}
let closeSessions
function show() {
  // Another screen is about to cover the map.
  marvels.skip()
  if (state.page !== 'world') siting.leave(false)
  closeSessions?.()
  closeSessions = null
  stopFilm?.()
  stopFilm = null
  const { page: key, id } = state
  if (key !== 'tasks' && !state.stack.some((entry) => entry.page === 'tasks')) curator = null
  if (town) {
    town.stop()
    town = null
    if (key !== 'town' || !projects.has(id)) {
      cleanup = animate(
        stage.querySelector('canvas'),
        state.sea ? 'sea' : state.athenaeum ? 'athenaeum' : game.region,
        state.sea ? 0 : G.season(game),
      )
    }
  }
  if (key !== 'town' && location.hash.startsWith('#city/'))
    history.replaceState(null, '', state.sea ? '#explore' : state.athenaeum ? '#athenaeum' : location.pathname + location.search)
  if (key === 'athenaeum') return switchAthenaeum(true)
  if (realmTitles[key]) {
    if (linkedRealm(location.hash) !== key)
      history.pushState({ realm: key, sea: !!state.sea, realmOrigin: location.hash }, '', '#' + key)
    // A panel like Settings can sit over a deep link. Keep the actual URL
    // with the realm frame, including when revisiting it with browser Forward.
    // After reload there is no panel stack, so let the link itself reopen.
    state.realmOrigin = state.stack.length && history.state?.realm === key ? history.state.realmOrigin : undefined
  } else if (
    linkedRealm(location.hash) &&
    !state.stack.some((s) => realmTitles[s.page]) &&
    !(state.athenaeum && location.hash === '#athenaeum')
  ) {
    history.replaceState(
      null,
      '',
      state.sea ? '#explore' : state.athenaeum ? '#athenaeum' : location.pathname + location.search,
    )
  }
  renderTop()
  if (key === 'town') {
    if (!projects.has(id)) return page(...unavailableCity(inventory.scanUnavailable))
    cleanup?.()
    cleanup = null
    const box = cityMarker(id)?.getBoundingClientRect()
    dialog.style.setProperty(
      '--entrance',
      box ? box.left + box.width / 2 + 'px ' + box.top + 'px' : '50% 50%',
    )
    history.replaceState(null, '', '#city/' + encodeURIComponent(id))
    const sanctuaryStart = !!state.sanctuaryStart
    state.sanctuaryStart = false
    town = visitTown({
      game,
      tasks,
      projects,
      supplyLines: inventory?.supplyLines || [],
      id,
      page,
      esc,
      button,
      projectName,
      projectLabel,
      crest,
      chime,
      sound,
      back: state.stack.length > 0,
      atSea: state.sea,
      stage: () => (survey ? light.get(id)?.stage : ''),
      posture: () => posture.get(id),
      standing: () => cityStanding(id, survey, signals, game),
      calling: () => callingFor(id),
      gossip: () => {
        const s = cityStanding(id, survey, signals, game)
        const extra = []
        if (s.downloadsMonth >= 100)
          extra.push(`${s.downloadsMonth.toLocaleString('en')} packages sailed from this harbor last month.`)
        if (s.stars >= 10) extra.push(`${s.stars.toLocaleString('en')} travelers have starred this city’s charts.`)
        if (s.contributors >= 1)
          extra.push(`${count(s.contributors, 'outside craftsperson', 'outside craftspeople')} lent a hand here.`)
        return [...errandsOf(id).map((t) => t.notes), ...extra]
      },
      errands: () => errandsOf(id),
      work: () => workScenes({
        repo: projects.get(id)?.repo,
        github: signals?.errors?.includes('Unavailable') ? null : signals?.cities?.[id]?.github,
        local: surveyNote ? null : survey?.cities?.[id],
        stage: light.get(id)?.stage,
        errands: errandsOf(id),
        envoys: team().filter((e) => e.project === id),
        reports,
      }),
      envoys: () =>
        team()
          .filter((e) => e.project === id)
          .map((e) => ({ ...e, yours: !!phases[e.phase]?.yours })),
      openTasks: () => openWork(id),
      sanctuaryStart,
      onComplete: (tid) => {
        const task = tasks.get(tid)
        if (task) toggle(task)
      },
      onPlan: (tid) => {
        const task = tasks.get(tid)
        if (task && G.plan(game, task)) {
          sound.play('plan')
          save()
          renderWorld()
          town?.refresh(tasks, projects)
        }
      },
      onFocus: (tid) => {
        const task = tasks.get(tid)
        if (!task || !active(task) || task.status === 'blocked') return
        const mins = G.focusMinutes(game)
        G.remember(game, task)
        game.timer = { id: tid, until: Date.now() + mins * 60 * 1000, duration: mins }
        G.change(game, task, { status: 'doing' })
        sound.play('focusStart')
        save()
        renderWorld()
        town?.refresh(tasks, projects)
      },
      onFocusDuration: (mins) => handle('focus-len', String(mins)),
      onCommission: (key) => {
        if (!buyCommission(game, id, key, projectName(id))) return false
        save()
        renderWorld()
        return true
      },
      onCustomize: (patch) => {
        if (!customizeCity(game, id, patch)) return false
        save()
        renderWorld()
        return true
      },
      onMix: (key) => {
        const next = !sound.mix?.()[key]
        if (!game.sound && next) {
          game.sound = true
          syncAudio()
          sound.unlock()
          store()
        }
        sound.setMix({ [key]: next })
        sound.play('tick', { done: next })
        renderTop()
        renderTimer()
      },
      onNavigate: (act, targetId) => handle(act, targetId),
    })
    syncAudio()
    return
  }
  if (key === 'world') {
    state.btMusic = ''
    state.btUnveiling = ''
    state.btQuizAnswer = null
    if (MODAL_HASHES.has(location.hash))
      history.replaceState(null, '', state.sea ? '#explore' : state.athenaeum ? '#athenaeum' : location.pathname + location.search)
    $('#news').append($('#save-error'), $('#notice'))
    dialog.close()
    sundown()
    moments.restore()
    syncAudio()
    if (!state.sea && !state.athenaeum) {
      drawCities()
      drawMist()
      drawSieges()
    } else if (state.athenaeum) {
      renderWorld(false)
    }
    visits.remember(game)
    fx.syncCounters($('#hud'))
    fx.flush((item) => {
      if (item.kind === 'city') celebrate(item.pid, item.amount, item)
    })
    marvels.refresh()
    scheduleIntro()
    if (watch.checked !== appliedCheck && !polling) poll()
    return
  }
  if (key === 'report') return reportPage()
  if (key === 'day') return dayPage()
  if (key === 'growth') {
    const rows = replaySet(game, period, reported())
    if (!rows.length) return go('world')
    if (!rows.some((r) => r.project === id)) state.id = rows[0].project
    stopFilm = playback({
      game,
      rows,
      project: state.id,
      period,
      reported: reported(),
      page,
      button,
      esc,
      projectName,
      tasks,
      chime,
      sound,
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
      lapName(voyage(game).lap) + ' · ' + voyage(game).log.length + ' of ' + (islands.length - 1) + ' reached',
    )
  if (key === 'island') {
    const [title, body, kicker] = islandPanel(game, +id, button)
    return page(title, body, '', kicker)
  }
  if (key === 'bottle') {
    const mem = driftBottle(game, projectName, state.bottleCount || 1)
    return page(
      'Drift bottle',
      `<div class="bottleCard">
        <small>${esc(mem.kicker)}</small>
        <strong>${esc(mem.title)}</strong>
        <p>${esc(mem.note)}</p>
      </div>
      ${row(
        mem.project && projects.has(mem.project)
          ? button('town', i('search', 16) + 'Visit ' + esc(projectName(mem.project)), 'gold', mem.project)
          : button('close', 'Back to sea', 'gold'),
        button('bottle', i('repeat', 16) + 'Find another bottle', 'secondary'),
      )}`,
      'detail',
      'A memory from your Chronicle',
    )
  }
  if (key === 'copy' && state.copyFallback) {
    page(
      state.copyFallback.name,
      `<textarea rows="12" readonly autofocus>${esc(state.copyFallback.content)}</textarea>`,
      'detail',
      'Copy manually',
    )
    dialog.querySelector('textarea')?.select()
    return
  }
  if (key === 'route-list') return routePage()
  if (key === 'morning' || key === 'together') {
    // Whatever is being sent keeps the page until it's away.
    const together = morning.busy() ? morning.together : key === 'together'
    if (together && !gathered) return back()
    state.page = together ? 'together' : 'morning'
    const day = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
    page(together ? 'Send together' : 'Morning dispatch', '<div id="morning"></div>', 'morning', together ? 'Related work' : day)
    closeSessions = morning.open($('#morning'), together ? gathered : null)
    hail()
    return
  }
  if (key === 'desk') return deskPage()
  // A task that is out opens its session. An old link must not draft another.
  if (key === 'dispatch' && game.envoys?.[id]) {
    state.page = 'envoy'
    return show()
  }
  if (['sessions', 'dispatch', 'cleanup', 'roadmap', 'envoy', 'follow', 'charter', 'critique'].includes(key)) {
    if (key === 'follow' && !follow) return back()
    if (key === 'charter' && !charterDraft) return back()
    if (key === 'critique' && !critiqueDraft) return back()
    if (key === 'cleanup' && !inventory.projects.some((p) => p.id === id && p.path)) return back()
    if (key === 'roadmap' && !roads.get(id)) return back()
    const task = key === 'dispatch' ? tasks.get(id) : null
    if (key === 'dispatch' && (!task || !canDispatch(task))) return back()
    const envoy = key === 'envoy' && game.envoys?.[id]
    if (key === 'envoy' && !envoy) return back()
    page('Sessions', '<div id="sessions"></div>', 'sessions', 'Agents')
    dialog.querySelector('.heading > div').insertAdjacentHTML('afterend', button('morning', i('letter', 16) + '<span>Morning dispatch</span>', 'small morningLink', '', 'Morning dispatch'))
    closeSessions = openSessions($('#sessions'), {
      projects: sessionProjects(),
      projectLabel,
      project:
        envoy?.project ||
        task?.project ||
        (key === 'follow' ? follow.project : key === 'critique' ? critiqueDraft.project : id),
      thread: envoy?.thread,
      suggested: taskList().find(canDispatch)?.project,
      draft:
        key === 'cleanup'
          ? cleanupBrief(projects.get(id))
          : key === 'roadmap'
            ? roadmapBrief(projects.get(id), roads.get(id), openWork(id))
            : key === 'charter'
              ? charterDraft.draft
              : '',
      handoff:
        key === 'follow'
          ? { ...handoffFor(), job: follow }
          : key === 'critique'
            ? { ...handoffFor(), job: critiqueDraft }
            : handoffFor(task),
      esc, crest,
    })
    return
  }
  if (key === 'charter-pick') return charterPickPage()
  if (key === 'estate') return estatePage(id)
  if (key === 'estates') return estatesPage()
  if (key === 'choose-estate') return chooseEstatePage(+id)
  if (key === 'pin-estate') return pinEstatePage(id)
  if (key === 'projects' || key === 'choose') return projectPage(key)
  if (key === 'leagues' || key === 'league' || key === 'new-league') return leaguePage(key, id)
  if (realmTitles[key]) {
    if (key === 'foreign') foreignPage()
    else return switchAthenaeum(true)
    if (!dialog.contains(document.activeElement)) dialog.querySelector('.heading button')?.focus()
    return
  }
  if (key === 'tasks' || key === 'pick' || key === 'city') return listPage(key, id)
  if (key === 'azure-teams')
    return page(...teamWorkPanel({ inventory, game, projects, projectLabel, busy }))
  if (key === 'task') return taskPage(tasks.get(id))
  if (['campaigns', 'campaign', 'triumph'].includes(key)) return campaignPages(key, id)
  if (key === 'edit' || key === 'new') return taskForm(key === 'edit' ? tasks.get(id) : null, id)
  if (key === 'layout') return page(...layoutPanel(layoutWorld(), draftLayout))
  if (key === 'regions' || key === 'pin') return regionPage(key, id)
  if (key === 'new-project') {
    const isStudy = id === 'study' || id.startsWith('study:')
    return page(
      isStudy ? 'New personal study' : 'Found a city',
      form(
        key,
        entry('Project name', 'name', '', 'required autofocus maxlength="65"') +
          entry('What would success look like?', 'goal', '', 'maxlength="240"') +
          (isStudy ? '<p>Your study will appear on The Athenaeum grounds without using a city slot.</p>' :
          `<p>Create a personal project in Meridian. ${id === '' ? 'You can place it on any map.' : 'It will go up on the spot you picked.'}</p>`) +
          submit(isStudy ? 'Create study' : 'Create project'),
        id,
      ),
    )
  }
  if (key === 'dispatch-form') return dispatchFormPage(id)
  if (key === 'advisor') return advisorPage(id)
  if (key === 'chronicle') return chronicle()
  if (key === 'breakthroughs') {
    page(
      ...hallPanel({
        game,
        cat: btCatalog,
        tab: state.btTab,
        ageFilter: state.btAge,
        day: G.slotFor(game).day,
        answeredQuiz: state.btQuizAnswer,
        packProblems: btPackProblems,
        eraPlaying: state.btMusic,
      }),
    )
    syncAudio()
    return
  }
  if (key === 'breakthrough-story') {
    const entry = btCatalog.byId(id)
    const unveiling = state.btUnveiling === id || (!!game.breakthroughs?.completed?.[id] && !game.breakthroughs.completed[id].seen)
    if (markSeen(game, id)) save(true)
    state.btUnveiling = unveiling ? id : ''
    page(
      ...storyPanel({
        game,
        entry,
        cat: btCatalog,
        day: G.slotFor(game).day,
        unveiling,
        eraPlaying: state.btMusic,
        answeredQuiz: state.btQuizAnswer,
      }),
    )
    syncAudio()
    return
  }
  if (key === 'council') return councilPage()
  if (key === 'bearing')
    return page('Today’s bearing', `<div id="bearing">${bearingHtml()}</div><p id="bearingSays" class="unseen" role="status"></p>${bearingHtml() ? '' : empty('No task stands out today. Plan what you like.', button('pick', 'Browse tasks', 'secondary'))}`, 'wide', G.date(game))
  if (key === 'weigh') return weighPage()
  if (key === 'drafted') {
    if (!canFill(projects.get(id))) return back()
    page('Draft tasks for ' + projectName(id), `<div id="fill">${fillHtml(id)}</div><p id="fillSays" class="unseen" role="status"></p>`, 'detail')
    fills.pull()
    return
  }
  if (key === 'finish') {
    const t = tasks.get(id)
    if (!t?.drafted || t.status === 'done') return back()
    return page('Which pull request finished this?', `<div id="finish">${(finishShown = finishHtml(t))}</div>`, 'detail', t.title)
  }
  if (key === 'build') return buildPage()
  if (key === 'age') return agePage()
  if (key === 'review') return eveningPage()
  if (key === 'connections') return connectionsPage(id)
  if (key === 'settings' || key === 'guide') return settings(key)
  if (key === 'edit-plan' || key === 'swap') return planPage(key, id)
  if (key === 'compare') return page(...comparison(comparisonWorld()))
}
const active = (t) => !t.archived && t.status !== 'done'
// Any folders of projects the player has named. See portfolio() in inventory.py.
const folders = () => [...new Set([...projects.values()].map((p) => p.group))].filter((name) => name && !['Projects', 'Personal'].includes(name))
function projectPage(key) {
  const scopes = {
    all: 'All projects',
    ...Object.fromEntries(folders().map((name) => ['in:' + name, name])),
    pinned: 'On the map',
    unplaced: 'Off the map',
    needs: 'Needs attention',
    roadmap: 'Needs a roadmap',
    active: 'With open tasks',
    personal: 'Personal',
  }
  const codingCount = [...projects.values()].filter((p) => !p.estate).length
  page(
    key === 'choose' ? 'Settle a project' : 'Projects',
    toolbar(
      [queryBox('Search projects'), pick('scope', scopes, state.scope, 'Which projects')],
      [
        button('new-project', i('plus', 16) + 'New project', 'gold'),
        key === 'projects' ? button('leagues', i('branch', 16) + 'Leagues', 'secondary') : '',
        key === 'projects' ? button('foreign', i('anchor', 16) + 'Foreign Shores', 'secondary') : '',
        key === 'projects' ? button('athenaeum', i('book', 16) + 'The Athenaeum', 'secondary') : '',
      ],
    ) +
      (key === 'projects' ? frontierNote() : '') +
      '<div id="result"></div>',
    'wide',
    count(codingCount, 'project') + ' · ' + slots().filter(Boolean).length + ' mapped',
  )
  results()
}
let displayedLeagues = []
let lastLeagues = []

function createLeagues(drafts) {
  const created = formLeagues(game, inventory.portfolio, drafts)
  if (!created.length) return notify('Give your league a name and choose at least two members in a new combination.')
  lastLeagues = created
  save()
  renderWorld()
  go('leagues', '', true)
  go('league', created[0].id)
}

function leagueSuggestions() {
  displayedLeagues = suggestLeagues(game, inventory, projects, tasks).slice(0, 5)
  if (!displayedLeagues.length) return empty('No suggestions right now. Link projects or add a prerequisite across projects to see a league here.')
  const cards = displayedLeagues.map(({ key, name, reasons }) => {
    const links = reasons.map(({ from, to, reason }) =>
      `<li>${esc(projectName(from))} → ${esc(projectName(to))} <small>· ${reason}</small></li>`,
    ).join('')
    return `<article class="leagueDraft"><h3>${esc(name)}</h3><ul>${links}</ul>${row(
      button('form-league', 'Form league', 'gold', key),
      button('new-league', 'Edit', 'secondary', key),
      button('skip-league', 'Skip', 'text', key),
    )}</article>`
  })
  return `<h2>Suggested leagues</h2>${row(button('form-leagues', 'Create suggested leagues', 'gold'), count(cards.length, 'suggestion'))}${cards.join('')}`
}

function leaguePage(key, id) {
  const leagues = allLeagues(game, inventory?.portfolio)
  const canUndo = key === 'leagues' || lastLeagues.some((l) => l.id === id)
  const undo = canUndo && lastLeagues.length
    ? row(button('undo-leagues', 'Undo ' + count(lastLeagues.length, 'league'), 'secondary'))
    : ''
  if (key === 'new-league') {
    const draft = displayedLeagues.find((item) => item.key === id)
    const memberChecks = [...projects.values()]
      .filter((p) => !p.estate)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (p) =>
          `<label class="checkRow"><input type="checkbox" name="members" value="${esc(p.id)}" ${draft?.members.includes(p.id) ? 'checked' : ''}> ${esc(projectLabel(p.id))}</label>`,
      )
      .join('')
    return page(
      'Form a league',
      form(
        'new-league',
        entry('League name', 'name', draft?.name || '', 'required autofocus maxlength="65"') +
          field('Find members', '<input type="search" id="findMember" autocomplete="off">') +
          `<div>Choose at least two members<div class="memberList">${memberChecks || '<p class="subtle">No projects yet.</p>'}</div></div>` +
          submit('Create league'),
        id,
      ),
      'detail',
      'Unite related projects under one joint backlog',
    )
  }
  if (key === 'league') {
    const league = leagues.find((l) => l.id === id)
    if (!league) return go('leagues')
    const harmony = leagueHarmony(league, light)
    const rows = jointBacklog(league, tasks, projects, inventory?.supplyLines || [])
    const header = `<div class="standing ${harmony.harmonious ? 'lit' : ''}"><div><strong>${harmony.harmonious ? 'In harmony' : `${harmony.lit} of ${harmony.awake} cities lit`}</strong><span class="subtle">${facts(league.members.map((m) => esc(projectName(m))))}</span></div>${
      league.source === 'save' ? button('delete-league', 'Dissolve', 'secondary', league.id) : ''
    }</div>`
    const items = rows.length
      ? rows
          .map(({ task: t, waitingCrossRepo, unlocksCrossRepo }) => {
            const notes = [
              unlocksCrossRepo.length
                ? `Unlocks ${unlocksCrossRepo.map((x) => projectName(x.project)).join(', ')}`
                : '',
              waitingCrossRepo.length
                ? `Waits on ${waitingCrossRepo.map((x) => projectName(x.project)).join(', ')}`
                : '',
            ]
              .filter(Boolean)
              .join(' · ')
            return taskRow(t, false, notes)
          })
          .join('')
      : empty('No open tasks across this league.')
    return page(
      league.name,
      header + undo +
        (lastLeagues.length > 1 && lastLeagues.some((l) => l.id === id)
          ? row(...lastLeagues.filter((l) => l.id !== id).map((l) => button('league', esc(l.name), 'secondary', l.id)))
          : '') +
        '<h2>Joint backlog</h2>' + items,
      'wide',
      `${count(rows.length, 'open task')} · ${count(league.members.length, 'member')}`,
    )
  }
  const cards = leagues
    .map((league) => {
      const harmony = leagueHarmony(league, light)
      const rows = jointBacklog(league, tasks, projects, inventory?.supplyLines || [])
      return button(
        'league',
        `<div><h3>${esc(league.name)}${harmony.harmonious ? ' <span class="tag">Harmony</span>' : ''}</h3><span>${facts(league.members.map((m) => esc(projectName(m))))}</span><small>${facts(count(rows.length, 'open task'), `${harmony.lit} of ${harmony.awake} cities lit`)}</small></div>`,
        'card' + (harmony.harmonious ? ' lit' : ''),
        league.id,
      )
    })
    .join('')
  return page(
    'Leagues',
    advisorBar('wren', D.pages.leagues(leagues.length)) +
      row(button('new-league', i('plus', 16) + 'Form a league', 'secondary')) + undo +
      (cards ? `<div class="cards">${cards}</div>` : '') +
      leagueSuggestions(),
    'wide',
    count(leagues.length, 'league'),
  )
}
function foreignPage() {
  const ports = foreignPorts(projects, light, inventory?.portfolio, survey, signals, game)
  const courtTotal = ports.reduce((sum, p) => sum + p.waitingAtCourt.length, 0)
  const repliesTotal = ports.reduce((sum, p) => sum + p.needsReply.length, 0)
  const sites = ports.map((p) => ({
    name: p.name,
    tier: p.embassy.tier,
    stage: p.embassy.name,
    watchport: p.watchport,
    needsReply: p.needsReply.length,
  }))
  const cards = ports
    .map((port, index) => {
      const forkNote = port.fork
        ? `<small>Fork: ${port.fork.behind ? count(port.fork.behind, 'commit') + ' behind' : 'level with'} ${esc(port.fork.ref)}${port.fork.ahead ? ' · ' + port.fork.ahead + ' ahead' : ''}</small>`
        : ''
      const releaseNote = port.latestRelease
        ? `<small>Latest release: ${esc(port.latestRelease.tag)}</small>`
        : ''
      const courtHtml = port.waitingAtCourt.length
        ? `<div class="courtList">${port.waitingAtCourt
            .map(
              (pr) =>
                `<a class="courtItem${pr.needsReply ? ' needsReply' : ''}" href="${esc(pr.url)}" target="_blank" rel="noopener"><span>PR #${pr.number} · ${esc(pr.title)}</span> <em class="tag">${pr.needsReply ? 'Needs your reply' : 'Waiting on a maintainer'}</em></a>`,
            )
            .join('')}</div>`
        : ''
      const actions = row(
        port.path ? button('city', 'Open port', 'secondary', port.id) : '',
        port.repo
          ? linkButton('https://github.com/' + port.repo, 'GitHub', 'secondary', { title: 'Open ' + port.repo + ' on GitHub' })
          : '',
      )
      return `<article class="card realmSite foreignPort${port.needsReply.length ? ' strained' : ''}" tabindex="-1">
        ${siteBadge('foreign', sites[index], index)}
        <div>
          <h3>${esc(port.name)} <span class="tag">${esc(port.watchport ? 'Watchport' : port.embassy.name)}</span></h3>
          <span>${facts(esc(port.repo || 'External repository'), port.watchport && esc(port.embassy.name), count(port.embassy.count, 'contribution'))}</span>
          ${forkNote}${releaseNote}${courtHtml}${actions}
        </div>
      </article>`
    })
    .join('')
  return page(
    'Foreign Shores',
    realmMap('foreign', sites, { evening: $('#world').classList.contains('evening') }) +
      advisorBar('wren', D.pages.foreign(ports.length)) +
      row(button('connections', inventory.portfolio?.watchports?.length ? 'Manage watchports' : 'Follow a repository', 'secondary', 'watchport')) +
      (cards ? `<div class="realmList">${cards}</div>` :
        empty(
          'Follow a public repository to add a watchport. These ports leave all 18 home city slots free.',
        )),
    'wide',
    `${count(ports.length, 'port')} · ${count(courtTotal, 'PR')} at court${repliesTotal ? ' · ' + repliesTotal + ' needing reply' : ''}`,
  )
}
function renderEstateItem(t) {
  const planned = game.plan.includes(t.id)
  const vaultItem = t.source === 'notes'
  const noteHref = vaultItem ? obsidianLink(t.uri) : ''
  const focusing = game.timer?.id === t.id
  const envoy = envoyOf(t.id)
  const metaParts = [
    t.noteTitle || t.ref || statuses[t.status],
    envoy ? 'With an agent · ' + phases[envoy.phase].name : '',
  ]
    .filter(Boolean)
    .map(esc)
    .join(' · ')
  const dueHtml = t.due
    ? ` · <span class="${t.due <= G.today() ? 'due' : ''}">Due ${esc(shortDate(t.due))}</span>`
    : ''
  const left = vaultItem
    ? button('task', i('book', 14), 'box', t.id, 'Open item details · ' + t.title)
    : button('toggle', '', 'box', t.id, 'Mark complete · ' + t.title)
  return `<li>
    ${left}
    <div class="itemBody">${button(
      'task',
      `<strong>${esc(t.title)}</strong><small>${metaParts}${dueHtml}</small>`,
      'tasktitle',
      t.id,
    )}</div>
    <div class="itemActions">
      ${noteHref ? linkButton(noteHref, 'Open note', 'secondary small', { away: false }) : ''}
      ${ib(
        focusing ? 'stop' : 'focus',
        'clock',
        focusing ? 'Stop focus' : 'Focus · ' + t.title,
        t.id,
        'slotbutton' + (focusing ? ' chosen' : ''),
        16,
      )}
      ${sessionSlot(t, 16)}
      ${button(
        planned ? 'unplan' : 'plan',
        i(planned ? 'flag' : 'plus', 15),
        'slotbutton ' + (planned ? 'chosen' : ''),
        t.id,
        planned ? 'Remove from turn' : 'Add to turn',
      )}
    </div>
  </li>`
}

function estatePage(id) {
  const est = estatesOf(game, correspondents).find((e) => e.id === id)
  if (!est) return go('world')
  const standing = estateStanding(est, game, correspondents, Date.now(), tasks)
  const el = light.get(est.id)
  const stages = realms.athenaeum.stages
  const stageArt = stages[Math.min(standing.stage.tier, stages.length - 1)]
  const nextStage = ESTATE_STAGES[standing.stage.tier + 1]
  const progressText = nextStage
    ? `${standing.completions} / ${standing.stage.next} to ${nextStage.name}`
    : 'Grand Archive · highest stage'
  const padIdx = (game.athenaeumPins || []).indexOf(est.id)
  const padLabel = padIdx >= 0 ? 'Garden pad ' + (padIdx + 1) : 'Off the map'
  const estErrands = errandsOf(est.id)
  const openList = sorted.filter((t) => t.project === est.id && active(t) && !isErrand(t))
  const estInquiries = (correspondents?.inquiries || []).filter((inq) => inq.estate === est.id)
  const kept = waivedList(game, est.id)

  const errandsHtml = estErrands.length
    ? `<h3>Errands</h3><div class="errands">${estErrands
        .map((t) => R.errandCard(t, game.plan.includes(t.id), G.reward(game, t), button, esc))
        .join('')}</div>`
    : el?.stage === 'resting'
      ? '<p class="subtle">A resting Estate posts no errands and sends no tribute.</p>'
      : padIdx < 0
        ? '<p class="subtle">Place this Estate on The Athenaeum grounds to post its errands and send tribute.</p>'
        : `<p class="contented">${i('check', 17)}The study is in order.</p>`

  const openHtml = openList.length
    ? `<h3>Open items (${openList.length})</h3><ul class="estateItems">${openList
        .slice(0, 10)
        .map(renderEstateItem)
        .join('')}</ul>${
        openList.length > 10
          ? `<details class="extras"><summary>Show ${openList.length - 10} more</summary><ul class="estateItems">${openList
              .slice(10)
              .map(renderEstateItem)
              .join('')}</ul></details>`
          : ''
      }`
    : `<p class="subtle">${
        est.source === 'obsidian'
          ? 'No open checkboxes in this Estate right now.'
          : 'No open tasks yet. Add one above.'
      }</p>`

  const inquiriesHtml = estInquiries.length
    ? `<details class="extras" open><summary>Inquiries &amp; drafts (${estInquiries.length})</summary><ul class="waivedList">${estInquiries
        .slice(0, 12)
        .map((inq) => {
          const href = obsidianLink(inq.uri)
          return `<li><span><strong>${esc(inq.title)}</strong> · ${esc(inq.kind)}${
            inq.project ? ' → ' + esc(projectName(inq.project)) : ''
          }</span>${href ? linkButton(href, 'Open note', 'secondary small', { away: false }) : ''}${
            est.source === 'obsidian' && est.vault
              ? button('critique-inquiry', 'Critique', 'small', inq.id)
              : ''
          }${button('charter-note', 'Charter', 'small', `${inq.id}|${inq.project || ''}`)}</li>`
        })
        .join('')}</ul></details>`
    : ''

  const keptHtml = kept.length
    ? `<details class="extras waivedBox"><summary>Left alone (${kept.length})</summary><ul class="waivedList">${kept
        .map(
          (w) =>
            `<li><span>${esc(w.label)}</span>${button('unwaive', 'Watch again', 'text', w.key ? w.id + '|' + w.key : w.id)}</li>`,
        )
        .join('')}</ul></details>`
    : ''

  const body = `<div class="estateProfile">
      <img src="art/realms/${stageArt}.webp" alt="" draggable="false">
      <div>
        <strong>${esc(standing.stage.name)}</strong>
        <span>${esc(progressText)} · ${count(standing.studyDays, 'study-day')}</span>
        <span>${est.source === 'obsidian' ? count(est.noteCount, 'note') + ' · ' : ''}${count(standing.openTasks.length, 'open item')}</span>
      </div>
      ${ib('pin-estate', 'pin', 'Place on Athenaeum grounds', est.id)}
    </div>
    ${padIdx >= 0 ? mapNameField(game, est.id) : ''}
    ${est.goal ? `<p>${esc(est.goal)}</p>` : ''}
    <div class="standing ${el?.stage || ''}">
      <div><strong>${R.mood(el)}</strong><span class="subtle">${esc(padLabel)}</span></div>
      ${el ? R.rhythmPicker(est.id, el, option) : ''}
    </div>
    ${row(
      est.source === 'personal' ? button('new', i('plus', 15) + 'Add task', 'gold', est.id) : '',
      est.source === 'obsidian' ? button('rescan-notes', i('repeat', 15) + 'Rescan notes', 'secondary') : '',
      button('pin-estate', i('map', 15) + (padIdx >= 0 ? 'Move pad' : 'Place on grounds'), 'secondary', est.id),
    )}
    ${errandsHtml}
    ${openHtml}
    ${inquiriesHtml}
    ${keptHtml}`

  page(est.name, body, 'side', 'The Athenaeum · ' + padLabel)
}

function estatesPage() {
  const estates = estatesOf(game, correspondents)
  const standings = estates.map((est) => estateStanding(est, game, correspondents, Date.now(), tasks))
  const sites = estates.map((est, index) => ({
    name: est.name,
    tier: standings[index].stage.tier,
    stage: standings[index].stage.name,
  }))
  const pins = game.athenaeumPins || []
  const cards = estates
    .map((est, index) => {
      const s = standings[index]
      const el = light.get(est.id)
      const padIdx = pins.indexOf(est.id)
      const padText = padIdx >= 0 ? 'Garden pad ' + (padIdx + 1) : 'Off the map'
      const estErrands = errandsOf(est.id)
      return `<article data-estate="${esc(est.id)}" class="card realmSite ${el?.stage || s.lightStage}" tabindex="-1">
        ${siteBadge('athenaeum', sites[index], index)}
        <div>
          <h3>${esc(est.name)} <span class="tag">${esc(s.stage.name)}</span></h3>
          <span>${facts(esc(padText), est.source === 'obsidian' && count(est.noteCount, 'note'), count(s.openTasks.length, 'open item'), count(s.studyDays, 'study-day'), el && esc(R.mood(el)), estErrands.length && count(estErrands.length, 'errand'))}</span>
          ${row(
            button('estate', 'Open desk', 'secondary', est.id),
            button('pin-estate', padIdx >= 0 ? 'Move pad' : 'Place on grounds', 'text', est.id),
          )}
        </div>
      </article>`
    })
    .join('')

  const inquiries = correspondents?.inquiries || []
  const inquiryHtml = inquiries.length
    ? `<details class="extras"><summary>Inquiries &amp; linked notes (${inquiries.length})</summary><ul class="waivedList">${inquiries
        .slice(0, 15)
        .map((inq) => {
          const href = obsidianLink(inq.uri)
          const est = estates.find((e) => e.id === inq.estate)
          return `<li><span><strong>${esc(inq.title)}</strong> · ${esc(inq.kind)}${
            inq.project ? ' → ' + esc(projectName(inq.project)) : ''
          }</span>${href ? linkButton(href, 'Open note', 'secondary small', { away: false }) : ''}${
            est?.source === 'obsidian' && est.vault ? button('critique-inquiry', 'Critique', 'small', inq.id) : ''
          }${button('charter-note', 'Charter', 'small', `${inq.id}|${inq.project || ''}`)}</li>`
        })
        .join('')}</ul></details>`
    : ''

  page(
    'Athenaeum Estates',
    studyDesk(standings, correspondents) +
      row(
        button(
          'new-project',
          i('plus', 16) + (estates.length ? 'New personal study' : 'Start a personal study'),
          'gold',
          'study',
        ),
        button('rescan-notes', i('repeat', 16) + 'Rescan notes', 'secondary'),
        button(
          'connections',
          correspondents?.providers?.includes('obsidian') ? 'Manage vaults' : 'Connect a vault',
          'secondary',
          'vault',
        ),
        advisorButton(game, 'connect', 'Spot connections'),
      ) +
      (estates.length ? advisorBar('hartley', D.pages.athenaeum(estates.length)) : '') +
      (cards ? `<div class="realmList">${cards}</div>` : '') +
      inquiryHtml,
    'wide',
    `${count(estates.length, 'estate')} · ${pins.filter(Boolean).length} of ${G.ATHENAEUM_SLOTS} on grounds`,
  )
}

function chooseEstatePage(slot) {
  const estates = estatesOf(game, correspondents)
  const pins = game.athenaeumPins || []
  const cards = estates
    .filter((est) => pins[slot] !== est.id)
    .map((est) => {
      const s = estateStanding(est, game, correspondents, Date.now(), tasks)
      const currentPad = pins.indexOf(est.id)
      const where = currentPad >= 0 ? `Currently on pad ${currentPad + 1} (swaps)` : 'Off the map'
      return button(
        'seat-estate',
        crest(est.id, 19) +
          `<div><h3>${esc(est.name)} <span class="tag">${esc(s.stage.name)}</span></h3><span>${esc(where)} · ${count(s.openTasks.length, 'open item')} · ${count(s.studyDays, 'study-day')}</span></div>`,
        'card',
        `${est.id}|${slot}`,
      )
    })
    .join('')
  page(
    `Choose an Estate for garden pad ${slot + 1}`,
    row(button('new-project', i('plus', 16) + 'Start a personal study', 'gold', `study:${slot}`)) +
      (cards ? `<div class="cards">${cards}</div>` : empty('No other Estates available to place here.')),
    'detail',
    'The Athenaeum',
  )
}

function pinEstatePage(estateId) {
  const est = estatesOf(game, correspondents).find((e) => e.id === estateId)
  if (!est) return back()
  const pins = game.athenaeumPins || Array(G.ATHENAEUM_SLOTS).fill(null)
  const buttons = Array.from({ length: G.ATHENAEUM_SLOTS }, (_, slot) => {
    const occupant = pins[slot]
    const here = occupant === estateId
    return button(
      'seat-estate',
      `<strong>Garden pad ${slot + 1}</strong><small>${
        here ? 'Current spot' : occupant ? esc(projectName(occupant)) + ' (swap)' : 'Open pad'
      }</small>`,
      here ? 'chosen' : '',
      `${estateId}|${slot}`,
      '',
      here ? 'disabled' : '',
    )
  }).join('')
  page(
    'Place ' + est.name,
    `<p>Choose which garden pad on The Athenaeum grounds holds ${esc(est.name)}. Pinned Estates post errands and send tribute.</p><div class="estatePadGrid">${buttons}</div>`,
    'detail',
    'The Athenaeum',
  )
}

function charterPickPage() {
  if (!charterDraft) return back()
  const localProjects = inventory.projects
    .filter((p) => p.path)
    .sort((a, b) => Number(!!locationOf(b.id)) - Number(!!locationOf(a.id)) || a.name.localeCompare(b.name))
  const cards = localProjects
    .map((p) =>
      button(
        'charter-target',
        crest(p.id, 19) +
          `<div><h3>${esc(projectLabel(p.id))}</h3><span>${esc(locationOf(p.id) || p.group)} · ${esc(p.path)}</span></div>`,
        'card',
        p.id,
      ),
    )
    .join('')
  page(
    'Charter into a city',
    `<p>Choose which coding city should receive <strong>${esc(charterDraft.inquiry.title)}</strong>. Sessions will open with a drafted charter brief referencing your note.</p>` +
      (cards
        ? `<div class="cards">${cards}</div>`
        : empty('Connect a local Git repository in Settings to charter notes into a coding city.')),
    'detail',
    'The Athenaeum',
  )
}
function frontierNote() {
  const f = frontier(game, survey, projects, light)
  if (!f) return ''
  const who = `<strong>${esc(projectName(f.project))}</strong> had ${count(f.commits, 'commit')} in four weeks and has no city.`
  return `<div class="frontier"><img src="art/guide.webp" alt=""><p>${who} ${
    f.replaces
      ? `${esc(projectName(f.replaces))} has been quiet for ${count(f.days, 'day')}. Trade places?`
      : 'There is an open site on the map.'
  } ${D.pages.frontier}</p>${button('annex', 'Settle it', 'gold', f.project + '|' + f.slot)}</div>`
}

// Ask for a plan where you have chosen to work. A resting city can go without.
const charted = (id) => !!locationOf(id) && !!roads.get(id) && light.get(id)?.stage !== 'resting'
function projectCards() {
  const stats = new Map(),
    worth = new Map()
  for (const t of sorted.filter(active)) {
    if (isErrand(t)) {
      worth.set(t.project, (worth.get(t.project) || 0) + G.reward(game, t))
      continue
    }
    const stat = stats.get(t.project) || { open: 0, blocked: 0 }
    stat.open++
    if (t.status === 'blocked') stat.blocked++
    stats.set(t.project, stat)
  }
  const list = [...projects.values()].filter(
    (p) =>
      !p.estate &&
      found([projectLabel(p.id), p.path, p.repo, p.goal]) &&
      {
        all: true,
        pinned: !!locationOf(p.id),
        unplaced: !locationOf(p.id),
        needs: worth.has(p.id),
        roadmap: charted(p.id) && wanting(roads.get(p.id)),
        active: stats.has(p.id),
        personal: p.group === 'Personal',
        ['in:' + p.group]: true,
      }[state.scope],
  )
  const rank = (id) => (locationOf(id) ? slots().indexOf(id) : stats.has(id) ? 19 : 20)
  list.sort(
    state.scope === 'needs'
      ? (a, b) =>
          (posture.get(b.id)?.tier || 0) - (posture.get(a.id)?.tier || 0) ||
          worth.get(b.id) - worth.get(a.id) ||
          a.name.localeCompare(b.name)
      : (a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name),
  )
  const warden =
    state.scope === 'needs'
      ? advisorBar('maud', D.pages.needs(list.length))
      : ''
  const planned = slots().filter(charted)
  const chronicler =
    state.scope === 'roadmap'
      ? advisorBar('hartley', D.pages.roadmap(planned.filter((id) => !wanting(roads.get(id))).length, planned.length))
      : ''
  return (
    warden +
    chronicler +
    `<div class="cards">${list
      .map((p) => {
        const stat = stats.get(p.id),
          place = locationOf(p.id),
          pos = posture.get(p.id)
        return button(
          state.page === 'choose' ? 'settle' : 'city',
          crest(p.id, 19) +
            `<div><div class="cardHead"><h3>${esc(projectLabel(p.id))}${pos?.tier >= 2 ? ` <span class="postureTag ${pos.state}">${esc(pos.label)}</span>` : ''}</h3>${worth.has(p.id) ? `<span class="worth" title="Bounties waiting">${purse(worth.get(p.id))}</span>` : ''}</div><span>${facts(esc(place || p.group), (stat?.open || 0) + ' open', stat?.blocked && stat.blocked + ' blocked')}</span>
            ${survey ? `<div class="vital"><span class="state">${R.mood(light.get(p.id))}</span>${R.spark(survey.cities[p.id]?.weeks)}</div>` : ''}${place || roads.get(p.id)?.road ? roadTag(roads.get(p.id)) : ''}</div>`,
          'card ' + ((survey && light.get(p.id)?.stage) || '') + (pos?.tier >= 2 ? ' ' + pos.state : ''),
          p.id,
        )
      })
      .join('')}</div>` + (list.length ? '' : empty({ needs: 'Every city is content. Nothing needs you today.', roadmap: 'No mapped project needs a roadmap.' }[state.scope] || 'No projects match.', state.query || state.scope !== 'all' ? button('clear-work', 'Show all projects', 'secondary') : ''))
  )
}
let work, curator
function currentWork() {
  return portfolio({ game, tasks, projects, inventory, viewer: watch.viewer })
}

// The ordinary list holds imports until the dialog closes. Check pending
// evidence against a copy so browsing a theme can't settle a day's work.
function themeWork() {
  const latest = arrived ?? inventory
  if (latest === inventory && watch.checked === appliedCheck) return currentWork()
  const copy = structuredClone(game)
  if (watch.checked !== appliedCheck) applyActivity(copy, latest, watch.events, watch.tickets)
  return portfolio({
    game: copy, inventory: latest, viewer: watch.viewer,
    ...G.catalog(latest, copy, Date.now(), correspondents),
  })
}

function drawThemes(focus = false) {
  const panel = $('#themes')
  if (!panel || state.page !== 'tasks') return
  const open = panel.querySelector('[data-preview]')?.open
  const latest = curator?.themes ? themeWork() : null
  morphChildren(panel, themePanel(curator, latest, game.plan.length >= 3, gatherTheme))
  const preview = panel.querySelector('[data-preview]')
  if (preview && open) preview.open = true
  if (curator && !curator.themes && !curator.pending) {
    const rows = new Map(curator.work.rows.map((row) => [row.id, row]))
    for (const box of panel.querySelectorAll('[data-group]')) {
      box.indeterminate = !box.checked && rows.get(box.value).items.some((i) => curator.selected.has(i.task.id))
    }
  }
  if (focus) (curator ? $('#themeTitle') : $('[data-act="themes"]'))?.focus()
}

async function compareTasks() {
  if (curator) return drawThemes(true)
  const session = startComparison(themeWork())
  curator = session
  drawThemes(true)
  // Detect the executable locally. Only Ask once sends a selection.
  session.opus = !!(await api('themes').catch(() => null))?.opus
  if (session === curator) drawThemes()
}

// Another window may have imported a change while the agent was working.
// Hold it like a background refresh. Only a newer local scan can supersede it.
async function checkThemeSources(session) {
  const before = arrived ?? inventory
  const latest = await api('inventory')
  if (curator === session && before === (arrived ?? inventory) && JSON.stringify(before) !== JSON.stringify(latest))
    arrived = latest
}

// Read a theme again after checking that this window has the latest save and
// tasks. Nothing comes back if the player has moved on.
async function freshTheme(read) {
  const session = curator
  if (!session?.themes || session.adding) return
  session.adding = true
  const [current] = await saved()
    ? await Promise.all([api('save'), checkThemeSources(session)]).catch(() => [])
    : []
  session.adding = false
  if (session !== curator || state.page !== 'tasks') return
  if (!current || current.version !== version) return void notify('Couldn’t verify the current turn. Reload, then try again.')
  return read()
}

async function acceptThemeTask(id) {
  const added = await freshTheme(() => addFromTheme(game, curator, themeWork(), id))
  if (added === undefined) return
  if (!added) {
    drawThemes(true)
    return notify('That choice is no longer available. Check the current plan and backlog.')
  }
  sound.play('plan')
  update()
  $('#themeTitle')?.focus({ preventScroll: true })
  notify('Added to turn ' + game.turn)
}

function listPage(key, id) {
  work = key === 'tasks' ? currentWork() : null
  const isCity = key === 'city',
    p = projects.get(id)
  const list = sorted.filter((t) => (!isCity || t.project === id) && !isErrand(t))
  const queued = list.filter(active)
  const filters = {
    open: 'Open',
    ready: 'Ready',
    leverage: 'Unlocks work',
    plan: 'This turn',
    doing: 'In progress',
    due: 'Due now',
    blocked: 'Blocked',
    send: lanes.send,
    scout: lanes.scout,
    self: lanes.self,
    away: 'With an agent',
    ...(isCity ? {} : { defenses: 'Defenses', errands: 'Errands' }),
    done: 'Completed',
    archive: 'Archived',
  }
  const filterBar = toolbar([
    queryBox(key === 'tasks' ? 'Find a task or project' : 'Search tasks'),
    work
      ? `<select name="filter" aria-label="Task filter">${Object.entries({ 'All tasks': filters, 'Across projects': workFilters })
          .map(([group, choices]) => `<optgroup label="${group}">${Object.entries(choices)
            .map(([key, label]) => option(key, label, state.filter)).join('')}</optgroup>`).join('')}</select>`
      : pick('filter', filters, state.filter, 'Task filter'),
    isCity
      ? ''
      : `<select name="project" aria-label="Project filter">${options(state.project, true)}</select>`,
  ], [
    isCity ? '' : button('new', i('plus', 16) + 'New task', 'gold', state.project),
    isCity ? '' : advisorButton(game, 'next', 'What next?'),
    work ? button('themes', 'Suggest themes', 'secondary') : '',
    work && hasAzureWork(inventory)
      ? button(
          'azure-teams',
          'Team work items' +
            (inventory.azure?.unassigned?.length ? ' · ' + inventory.azure.unassigned.length : ''),
          'secondary',
        )
      : '',
  ])
  const azurePending = hasAzureWork(inventory)
    ? unresolvedAmbiguous(inventory, game, projects, isCity ? id : '')
    : []
  const synopsis = isCity
    ? `${cityPortrait(game, id, button, portraitDistricts(game, id))}
    ${button('town', i('search', 17) + ' ' + visitLabel(deeds(id)) + ' ' + i('right', 15), 'visitCity', id, visitLabel(deeds(id)) + ' · ' + projectLabel(id))}
    <div class="profile">
    ${crest(id, 27)}<div><strong>Level ${G.level(game, id)}</strong>
    <span>${3 - (G.earned(game).filter((e) => e.project === id).length % 3)} to next level · ${queued.length} open · ${queued.filter((t) => t.status === 'blocked').length} blocked</span></div>
    ${ib('pin', 'pin', 'Place on map', id)}</div>
    ${locationOf(id) ? mapNameField(game, id) : ''}
    ${p.goal ? `<p>${esc(p.goal)}</p>` : ''}
    ${callingPanel(id)}
    ${p.offline ? `<p class="warning">${offlineNotice}</p>` : ''}
    ${upkeep(p)}
    ${R.harborStanding(cityStanding(id, survey, signals, game), p, button, esc)}
    ${notesDrawer(id)}
    ${roadPanel(p, roads.get(id), state.road === id || state.stack.at(-1)?.scope === 'roadmap', button, esc, advisorButton(game, 'roadmap', 'Check drift & gaps', id))}
    ${p.path || p.repo || p.host?.work ? sourcesView(p) : ''}
    ${row(button('new', i('plus', 16) + 'New task', 'gold', id), canFill(p) && (isThin(id) || fills.get(id)) ? button('draft-tasks', 'Draft tasks', 'secondary', id, 'Draft tasks for ' + projectName(id)) : '', isRevealed(game, 'sessions') && p.path ? button('cleanup', 'Repo cleanup', 'secondary', id, 'Draft a cleanup for an agent') : '', isRevealed(game, 'sessions') && p.path ? button('sessions', i('sessions', 16) + 'Sessions', 'secondary', id) : '', p.repo || p.host?.work ? button('sync', i('repeat', 16) + (busy ? 'Refreshing…' : p.host?.kind === 'azure' ? 'Refresh work items' : 'Refresh issues'), 'secondary', id) : '', p.host?.kind === 'azure' && p.host?.work ? button('azure-teams', 'Team work items', 'secondary', id) : '', locationOf(id) ? ib('locate', 'map', 'Find on map', id) : '')}
    ${ambiguousBanner(azurePending, projects, projectLabel)}
    `
    : (work ? portfolioPanel(work) : '') + ambiguousBanner(azurePending, projects, projectLabel)
  page(
    isCity ? projectLabel(id) : key === 'pick' ? 'Choose a task' : 'Tasks',
    synopsis + filterBar + (work ? '<div id="themes"></div>' : '') + '<div id="result"></div>',
    isCity ? 'side' : work ? 'wide tasks' : 'wide',
    isCity
      ? locationOf(id) || p.group
      : work ? count(work.rows.length, 'project') + ' · ' + game.plan.length + '/' + planLimit(game) + ' planned'
      : queued.length + ' open · ' + queued.filter((t) => t.status === 'blocked').length + ' blocked',
  )
  if (work && curator) drawThemes()
  results()
}
const callingPanel = (id) => {
  const project = projects.get(id)
  if (!takesCalling(game, project, light)) return ''
  return callingView(game, project, districtsView(game, project, { placed: !!locationOf(id), light }))
}
// Redraw only this part of an open city, so the page doesn't move.
function renderCalling({ focus = false } = {}) {
  const box = state.page === 'city' && $('#cityCalling')
  if (!box || (!focus && box.contains(document.activeElement))) return
  box.outerHTML = callingPanel(state.id)
  if (focus) $('#cityCalling select')?.focus({ preventScroll: true })
}
function chooseCalling(id, picked) {
  if (!pickCalling(game, id, picked)) return
  save()
  renderWorld()
  renderCalling({ focus: true })
  const now = callingOf(game, id)
  notify(now ? `${projectName(id)} is now known as ${aCalling(now)}` : `${projectName(id)} has no calling`)
}
// What this city needs from you today, before the backlog.
function notesDrawer(id) {
  const memberLeagues = leaguesOf(id, allLeagues(game, inventory?.portfolio)).map((l) => l.id)
  const linked = linkedNotesFor(id, correspondents, memberLeagues)
  if (!linked.length) return ''
  return `<details class="extras"><summary>Notes &amp; Inquiries (${linked.length})</summary><ul class="waivedList">${linked
    .slice(0, 8)
    .map((inq) => {
      const href = obsidianLink(inq.uri)
      return `<li><span>${esc(inq.title)} · ${esc(inq.kind)}</span>${
        href ? linkButton(href, 'Open note', 'secondary small', { away: false }) : ''
      }${button('charter-note', 'Charter', 'small', `${inq.id}|${id}`)}</li>`
    })
    .join('')}</ul></details>`
}
function upkeep(p) {
  const l = light.get(p.id)
  const city = survey?.cities[p.id]
  const pos = posture.get(p.id)
  if (!survey) return surveyNote ? `<p class="subtle">${esc(surveyNote)}</p>` : ''
  const stanceNote = !l.owned
    ? `<span class="subtle">${l.stance === 'allied' ? `${i('globe', 13)} Allied city · shared hearth` : 'Foreign repository'}</span>`
    : ''
  const standing = `<div class="standing ${l.stage} ${pos?.state && pos.state !== 'calm' ? pos.state : ''}"><div><strong>${R.mood(l)}${pos?.label ? ' · ' + esc(pos.label) : ''}</strong>${stanceNote}</div>${R.spark(city?.weeks)}${R.stancePicker(p.id, l, option)}${R.rhythmPicker(p.id, l, option)}</div>`
  if (city?.error) return standing + `<p class="subtle">${esc(city.error)}. Its errands are on hold.</p>`
  const list = sorted.filter((t) => isErrand(t) && t.project === p.id)
  const aside = waivedList(game, p.id)
  const lookouts = aside.filter((w) => w.lookout)
  const kept = aside.filter((w) => !w.lookout)
  const lookoutHtml = lookouts.length
    ? `<details class="extras waivedBox" open><summary>On lookout (${lookouts.length})</summary><p class="subtle">The errand comes back when a fix ships.</p><ul class="waivedList">${lookouts
        .map((w) => `<li><span>${esc(w.label)}</span>${button('unwaive', 'Bring it back', 'text', w.id + '|' + w.key)}</li>`)
        .join('')}</ul></details>`
    : ''
  const keptHtml = lookoutHtml + (kept.length
    ? `<details class="extras waivedBox"><summary>Left alone (${kept.length})</summary><ul class="waivedList">${kept
        .map(
          (w) =>
            `<li><span>${esc(w.label)}</span>${button('unwaive', 'Watch again', 'text', w.key ? w.id + '|' + w.key : w.id)}</li>`,
        )
        .join('')}</ul></details>`
    : '')
  const upstreamAlerts = upstreamPerils(inventory?.supplyLines || [], posture).get(p.id) || []
  const upstreamBanner = upstreamAlerts.length
    ? `<div class="defenseBanner strained"><div><strong>${i('branch', 15)} Supply line strained</strong><span>${upstreamAlerts
        .map((u) => `${esc(projectName(u.from))}${u.package ? ' (' + esc(u.package) + ')' : ''} is ${esc(u.posture.label)}`)
        .join(' · ')}. Your tribute is unaffected; defending the upstream city earns a Keystone bonus.</span></div>${button('city', 'Visit upstream', 'small', upstreamAlerts[0].from)}</div>`
    : ''
  const defenseTask = list.find((t) => t.status !== 'done' && t.tier >= 2)
  const defenseBanner =
    pos?.tier >= 2 && defenseTask
      ? `<div class="defenseBanner ${pos.state}"><div><strong>${i(pos.tier >= 3 ? 'flame' : 'shield', 16)} ${esc(pos.label)}</strong><span>${
          game.peril === 'cozy'
            ? 'Cozy peril mode keeps tribute flowing. Defend for a bonus bounty.'
            : defenseTask.stuck
              ? 'No fix has shipped yet. Tribute is paused until you post a lookout or find a way around it.'
              : pos.tier >= 3
                ? 'Tribute is paused until this threat is cleared or dismissed.'
                : 'Tribute is halved while the walls are strained.'
        }</span></div>${button('task', 'Inspect defense', 'small', defenseTask.id)}</div>`
      : ''
  if (list.length)
    return `${standing}${defenseBanner}${upstreamBanner}<div class="errands">${list.map((t) => R.errandCard(t, game.plan.includes(t.id), G.reward(game, t), button, esc)).join('')}</div>${keptHtml}`
  if (l.stage === 'resting')
    return standing + upstreamBanner + '<p class="subtle">A resting city posts no errands and sends no tribute.</p>' + keptHtml
  if (!locationOf(p.id)) return standing + upstreamBanner + '<p class="subtle">Settle this project on a map to post its errands.</p>' + keptHtml
  return standing + upstreamBanner + `<p class="contented">${i('check', 17)}The streets are swept and the letters are sent.</p>${keptHtml}`
}
function matches(t) {
  const s = t.status
  if (state.page === 'city' && isErrand(t)) return false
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
  if (state.page === 'tasks' && Object.hasOwn(workFilters, state.filter)) {
    return matchesWork(work, state.filter, t)
  }
  if (state.filter === 'archive') return !!t.archived
  if (t.archived) return false
  const ready = (s === 'todo' || s === 'doing') && !buildHold(t)
  const lane = ready && !game.envoys?.[t.id] && handoff(t).lane
  return {
    open: s !== 'done',
    ready,
    leverage: ready && t.unlocks.length > 0,
    plan: game.plan.includes(t.id),
    doing: s === 'doing',
    due: s !== 'done' && t.due && t.due <= G.today(),
    blocked: s === 'blocked',
    send: lane === 'send',
    scout: lane === 'scout',
    self: lane === 'self',
    away: !!game.envoys?.[t.id] && s !== 'done',
    defenses: isErrand(t) && !!t.defense && s !== 'done',
    errands: isErrand(t) && s !== 'done',
    done: s === 'done',
  }[state.filter]
}
function results() {
  const result = $('#result')
  if (!result) return
  if (['projects', 'choose'].includes(state.page)) {
    result.innerHTML = (state.page === 'projects' ? knowledgeMatch(state.query) : '') + projectCards()
    return
  }
  const list = sorted.filter(matches)
  const term = state.query.trim().toLowerCase()
  const cities =
    state.page === 'tasks' && !state.project && term
      ? knowledgeMatch(term) + [...projects.values()]
          .filter((p) => found([projectLabel(p.id), p.group]))
          .sort((a, b) => Number(b.name.toLowerCase() === term) - Number(a.name.toLowerCase() === term))
          .slice(0, 4)
          .map((p) => button(p.estate ? 'estate' : 'city', crest(p.id, 14) + esc(projectLabel(p.id)), 'small', p.id))
          .join('')
      : ''
  const filtered = !!(term || state.project || state.filter !== 'open')
  result.innerHTML =
    (cities ? '<div class="matches">' + cities + '</div>' : '') +
    `<div class="listhead"><span>${count(list.length, 'task')}</span>
    ${term && canDispatch(list[0]) && !game.envoys?.[list[0].id] && !morning.sending(list[0].id) ? '<span class="dispatchHint">⌘ / Ctrl + Enter drafts the first task</span>' : ''}
    ${filtered && list.length ? button('clear-work', 'Clear filters', 'text') : ''}
    ${state.page === 'pick' ? '' : button('campaigns', i('map', 14) + ' Campaigns', 'text', state.page === 'city' ? state.id : state.project)}
    ${button('edit-plan', i('flag', 14) + ' Turn plan · ' + game.plan.length + '/' + planLimit(game), 'text')}</div>` +
    (list.map((t) => taskRow(t, state.page === 'pick')).join('') ||
      empty(filtered ? 'No tasks match these filters.' : 'No tasks here yet.', filtered ? button('clear-work', 'Clear filters', 'secondary') : button('new', i('plus', 16) + 'New task', 'secondary', state.page === 'city' ? state.id : state.project)))
}
function laneTag(t) {
  const envoy = envoyOf(t.id)
  if (envoy) return '<span class="lane away">With an agent</span>'
  const flight = morning.sending(t.id)
  if (flight) return `<span class="lane away">${flights[flight]}</span>`
  const { lane, why } = handoff(t)
  return `<span class="lane ${lane}" title="${esc(why)}">${lanes[lane]}</span>`
}
// Say who should take a task next and why, so the advice can be judged.
function handoffNote(t) {
  const envoy = envoyOf(t.id)
  if (envoy)
    return `<div class="handoffNote away"><div><strong>With an agent · ${phases[envoy.phase].name}</strong><span>${envoy.mode === 'scout' ? 'Scouting' : 'Building'} since ${new Date(envoy.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}${groupOf(game, t.id) ? ' · with ' + esc(groupOf(game, t.id).name) : ''}${strayed(envoy) ? ' · Not grouped in T3' : ''}</span></div>
      ${envoy.pull ? `<a class="link" href="${esc(envoy.pull.url)}" target="_blank" rel="noreferrer">PR #${envoy.pull.number}${leaves(14)}</a>` : ''}${phases[envoy.phase].yours ? button('desk', 'Review', 'gold', t.id) + button('envoy', 'Open session', 'secondary', t.id) : button('envoy', 'Open session', 'gold', t.id)}${button('aside', 'Detach session', 'text', t.id, 'Stop watching this session. The task stays open.')}</div>`
  const flight = morning.sending(t.id)
  if (flight)
    return `<div class="handoffNote away"><div><strong>${flights[flight]}</strong><span>${flight === 'unsure'
      ? 'The agent never confirmed it. Check before you send this again.' : 'Waiting for the agent to confirm. You can carry on.'}</span></div></div>`
  if (!isRevealed(game, 'sessions') || !canDispatch(t)) return ''
  const { lane, why } = handoff(t)
  const next = {
    send: listed(t).length || isErrand(t) ? 'An agent can check its own work here.' : 'The brief asks the agent to state its checks first.',
    scout: progress(t).state === 'unsaid' ? 'Send a scout to read the merged work and list what remains.' : 'Send a scout to size it up before you pay for a build.',
    self: t.awaiting ? 'Merge that branch and the ticket closes here too.' : progress(t).state === 'none' ? 'Check the result before you close it.' : 'You can still draft it for an agent.',
  }[lane]
  return `<div class="handoffNote ${lane}"><div><strong>${lanes[lane]} · ${esc(why)}</strong><span>${next}</span></div></div>`
}
function taskRow(t, picking = false, note = '') {
  const planned = game.plan.includes(t.id),
    done = t.status === 'done',
    locked = t.status === 'blocked',
    vaultNote = t.source === 'notes'
  const item = state.page === 'tasks' && work.items.get(t.id)
  if (item && !buildHold(t) && !['available', 'underway'].includes(item.kind)) note = item.reason
  return `<div class="taskrow ${t.status}">
    ${
      t.archived
        ? ib('restore', 'repeat', 'Restore', t.id)
        : vaultNote
          ? button(
              'task',
              done ? i('check', 14) : i('book', 14),
              'box',
              t.id,
              done ? 'Completed in Obsidian' : 'Open note item',
            )
          : button(
              'toggle',
              done ? i('check', 14) : locked ? i('lock', 14) : isErrand(t) ? i(kinds[t.kind].icon, 14) : '',
              'box',
              t.id,
              isErrand(t)
                ? isKnowledgeErrand(t)
                  ? 'Rescan your vault'
                  : 'Check the repository'
                : done
                  ? 'Reopen task'
                  : locked
                    ? 'See blockers'
                    : 'Mark complete',
            )
    }
    ${button(
      'task',
      `<strong>${esc(t.title)}</strong><small>${facts(
        state.page === 'city' ? '' : esc(item?.name || projectName(t.project)),
        item?.source,
        esc(t.source === 'azure' && t.sourceState ? t.sourceState : statuses[t.status]),
        t.source === 'azure' && t.sourcePriority ? 'P' + esc(t.sourcePriority) : t.priority === 'high' ? 'High priority' : '',
        t.due && `<span class="${t.due <= G.today() && !done ? 'due' : ''}">Due ${esc(shortDate(t.due))}</span>`,
        isErrand(t) ? [esc(t.hint), num(G.reward(game, t)) + ' gold'] : t.source === 'github' || t.source === 'azure' ? esc(t.ref) : t.source === 'local' ? esc(t.ref.split('/')[1]) : '',
        t.unassigned && 'Unassigned',
        t.drafted && 'Drafted by Claude',
        done || t.archived ? '' : buildHold(t) || (locked ? '' : laneTag(t)),
        t.unlocks.length && 'Unlocks ' + t.unlocks.length,
        note && esc(note),
        t.missing && 'Saved copy',
      )}</small>`,
      'tasktitle',
      t.id,
    )}
    ${pullLinks(t, true)}
    ${sessionSlot(t, 17)}
    ${done || locked || t.archived ? '' : button(planned ? 'unplan' : 'plan', i(planned ? 'flag' : 'plus', 16) + (picking && !planned ? '<span>Pick</span>' : ''), 'slotbutton ' + (planned ? 'chosen' : ''), t.id, planned ? 'Remove from turn' : 'Add to turn')}
  </div>`
}
function planPage(key, id) {
  page(
    ...P.planPanel({
      key,
      id,
      game,
      tasks,
      taskList: taskList(),
      crest,
      projectName,
      statuses,
      limit: planLimit(game),
      fourthSlotHtml: fourthSlotControls(),
    }),
  )
}

function errandPage(t) {
  const done = t.status === 'done'
  const planned = game.plan.includes(t.id)
  const kept = keptOf(game, t.id)
  const kErrand = isKnowledgeErrand(t)
  const check = !done
    ? kErrand
      ? knowledgeErrandCheck(game, t.id, correspondents, Date.now(), tasks)
      : errandCheck(
          game,
          t.id,
          survey,
          projects,
          watch.viewer,
          Date.now(),
          signals,
          inventory?.portfolio,
          inventory?.supplyLines ?? null,
          inventory?.supplyUnread ?? null,
        )
    : null
  const { items, extra } = evidenceItems(
    t.kind,
    survey?.cities[t.project],
    Date.now(),
    kept,
    signals?.cities?.[t.project],
    {
      project: t.project,
      supplyLines: inventory?.supplyLines || [],
      lights: light,
      correspondents,
    },
  )
  const parts = G.payout(game, t)
  const ideas = sorted
    .filter((x) => x.project === t.project && active(x) && !isErrand(x) && x.status !== 'blocked')
    .slice(0, 3)
  const gold = G.reward(game, t)
  const goldText = gold ? ` · +${gold} gold` : ''
  const offerLookout = t.stuck && !!check?.stuck?.length && !check.ready && !check.removed
  const closeout = check?.ready
    ? row(
        button('verify-errand', i('check', 16) + 'Complete' + goldText, 'gold', t.id),
        check.canKeep && check.remainingCount > 0
          ? button('keep-all', 'Keep remaining & complete', 'secondary', t.id)
          : '',
      )
    : check?.removed > 0 && check.canKeep
      ? row(button('keep-all', 'Keep remaining & complete' + goldText, 'gold', t.id))
      : offerLookout
        ? row(button('lookout', i('eye', 16) + 'Post a lookout', 'gold', t.id))
        : ''
  page(
    t.title,
    `<div class="standing">${R.errandBadge(t.kind, done)}<p>${esc(t.notes)}</p>
      ${done ? '' : `<span class="bounty" title="${esc(parts.map(([k, v]) => k + ' ' + v).join(' + '))}">+${gold}${coin}</span>`}</div>
    ${
      done
        ? kErrand
          ? '<p>Done. The Estate is tended.</p>'
          : '<p>Done. The city thanks you.</p>'
        : `${envoyOf(t.id) || morning.sending(t.id) ? handoffNote(t) : ''}${closeout}${row(
            button('copy', i('copy', 16) + 'Copy brief', closeout ? 'secondary' : 'gold', t.id),
            envoyOf(t.id) ? '' : dispatchButton(t),
            button(
              'check',
              i(kErrand ? 'repeat' : 'search', 16) +
                (kErrand ? 'Rescan notes' : scouting ? 'Looking…' : 'Check now'),
              'secondary',
              t.id,
            ),
            button(planned ? 'unplan' : 'plan', i('flag', 16) + (planned ? 'Remove from turn' : 'Add to turn'), 'secondary', t.id),
          )}
      ${ideas.length && t.kind === 'quiet' ? `<h3>Somewhere to start</h3>${ideas.map((x) => taskRow(x)).join('')}` : ''}
      ${
        items.length
          ? `<h3>${kErrand ? 'What Meridian saw in your vault' : 'What the surveyor saw'}</h3><ul class="evidence">${items
              .map((item) => {
                const href = kErrand ? obsidianLink(item.uri) : ''
                return `<li><span>${esc(item.text)}</span>${
                  href ? linkButton(href, 'Open note', 'secondary small', { away: false }) : ''
                }${
                  item.key && check?.canKeep && !(offerLookout && items.length === 1)
                    ? button(
                        'keep',
                        item.stuck ? 'Post a lookout' : 'Keep',
                        'text',
                        t.id + '|' + item.key,
                        item.stuck ? 'Set this aside until a fix ships' : 'Leave this item alone in future surveys',
                      )
                    : ''
                }</li>`
              })
              .join('')}${extra ? `<li class="subtle">and ${extra} more</li>` : ''}</ul>`
          : ''
      }
      <h3>How it clears</h3><p>${esc(t.clears)} ${
        kErrand
          ? 'Meridian reads your vault read-only when you press Rescan notes or return to this window, and pays once the notes confirm the work.'
          : ['cve', 'ci', 'cran', 'prs', 'issues'].includes(t.kind)
            ? 'Meridian checks GitHub, OSV.dev and package signals and pays once the fix is confirmed. Use Check now to re-verify immediately.'
            : t.kind === 'secret'
              ? 'Meridian reads the repository and GitHub’s alerts, and pays you once neither shows a secret. Use Check now to re-verify immediately.'
              : 'Meridian reads the repository when you come back to this window and pays you once Git confirms the work.'
      }${check?.stuck?.length ? ' A lookout pays nothing. It sets an advisory aside, and the errand comes back when a fix ships.' : ''}${
        check?.canKeep && check.stuck?.length !== check.remainingCount ? ' Use Keep on any item you mean to leave alone so it does not come back.' : ''
      }</p>
      ${row(
        focusButton(t),
        kErrand ? button('estate', 'Go to Estate', 'text', t.project) : button('city', 'Go to project', 'text', t.project),
        button('waive', check?.canKeep ? 'Leave these be' : 'Leave it be', 'text', t.id),
      )}`
    }`,
    'detail',
    projectName(t.project) + ' · Errand',
  )
}

function taskPage(t) {
  if (!t) return back()
  if (isErrand(t)) return errandPage(t)
  const done = t.status === 'done',
    locked = t.status === 'blocked',
    planned = game.plan.includes(t.id),
    vaultNote = t.source === 'notes',
    estProject = G.isEstate(game, t.project, correspondents),
    noteHref = vaultNote ? obsidianLink(t.uri) : ''
  const links = t.waiting.map((id) => tasks.get(id)).filter(Boolean)
  const gate = G.externalGate(t, tasks)
  const reason = gate && gate !== t.clearance ? gate : links.length ? '' : 'Manual review'
  const primaryActions = vaultNote
    ? row(
        noteHref ? linkButton(noteHref, 'Open note', 'gold', { icon: 'book', away: false }) : '',
        done ? '' : button('rescan-notes', i('repeat', 15) + 'Rescan notes', noteHref ? 'secondary' : 'gold'),
        done
          ? ''
          : button(
              planned ? 'unplan' : 'plan',
              i('flag', 16) + (planned ? 'Remove from turn' : 'Add to turn'),
              'secondary',
              t.id,
            ),
      )
    : t.archived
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
  const taskProject = projects.get(t.project)
  const mergedHref = t.mergedPR
    ? taskProject?.repo
      ? `https://github.com/${taskProject.repo}/pull/${t.mergedPR}`
      : azurePrUrl(taskProject, t.mergedPR)
    : ''
  const azureHref = t.source === 'azure' ? azureUrl(t.url) : ''
  const siblings = azureSiblingCities(t, projects)
  const details = `<div class="meta">${chip(statuses[t.status])}${t.source === 'azure' && t.workItemType ? chip(t.workItemType) : ''}${t.source === 'azure' && t.sourceState ? chip(t.sourceState) : ''}${chip(t.source === 'azure' && t.sourcePriority ? 'P' + t.sourcePriority : ({ high: 'High', low: 'Low' }[t.priority] || t.priority || 'Normal') + ' priority')}${t.role ? chip(t.role) : ''}${t.due ? chip('Due ' + shortDate(t.due)) : ''}${planned ? chip('This turn') : ''}${t.drafted ? chip('Drafted by Claude') + (t.drafted.size ? chip('About ' + t.drafted.size) : '') : ''}</div>
    <div class="subtle path">${sourceLink(t)}${mergedHref ? ` · <a href="${esc(mergedHref)}" target="_blank" rel="noreferrer">Merged #${esc(t.mergedPR)}${leaves(14)}</a>` : ''}${t.missing ? ' · Saved copy, no longer in the current import' : ''}</div>
    ${t.source === 'azure' && t.unassigned ? `<div class="azureReadOnlyNote"><span>Unassigned in Azure DevOps. Adding it to your day never changes it there.</span>${azureHref ? `<a class="link" href="${esc(azureHref)}" target="_blank" rel="noreferrer">Open in Azure DevOps${leaves(13)}</a>` : ''}</div>` : ''}
    ${pullLinks(t)}
    ${t.hasOpenChildren && !done ? `<p class="subtle">Finish the open ${t.source === 'azure' ? 'child work items' : 'sub-issues'} first. This parent stays out of dispatch.</p>` : ''}
    ${locked ? `<div class="warning">${i('lock', 15)} Waiting for<br>${esc(reason)}${links.map((x) => button('task', esc(projectName(x.project) + ' · ' + x.title), 'text dependency', x.id)).join('')}</div>` : ''}
    ${primaryActions}
    ${done || locked || t.archived ? '' : handoffNote(t)}
    ${J.belongs(t, [campaign, ...C.campaigns(game, tasks, inventory)])}
    ${row(
      followButton(t),
      envoyOf(t.id) ? '' : dispatchButton(t),
      copyButton(t),
      locked || done || t.archived ? '' : focusButton(t),
      estProject
        ? button('estate', 'Go to Estate', 'text', t.project)
        : button('city', 'Go to project', 'text', t.project),
    )}
    ${t.unlocks.length ? `<details class="unlocks"><summary>Opens up ${t.unlocks.length} ${t.unlocks.length === 1 ? 'task' : 'tasks'}</summary>${t.unlocks.map((id) => button('task', esc(projectName(tasks.get(id).project) + ' · ' + tasks.get(id).title), 'text dependency', id)).join('')}</details>` : ''}
    ${leftPanel(t, Date.now(), { out: !!envoyOf(t.id) })}
    ${t.notes ? `<p class="notes">${esc(t.notes)}</p>` : ''}
    ${t.memo ? `<h3>My notes</h3><p class="notes">${esc(t.memo)}</p>` : ''}
    ${t.checklist?.length && (done || listed(t) !== t.checklist) ? `<h3>Checklist</h3>${tickList(t, t.checklist)}` : ''}
    ${
      siblings.length > 1
        ? `<details class="extras"><summary>Change city (${esc(projectLabel(t.project))})</summary>
            <form class="azureCityForm" data-form="azure-city" data-id="${esc(t.id)}">
              <label class="azureSelectWrap"><span>City</span><select name="city" required>${siblings.map((pid) => option(pid, projectLabel(pid), t.project)).join('')}</select></label>
              <button class="secondary small" type="submit">Move to city</button>
            </form>
          </details>`
        : ''
    }
    ${
      vaultNote
        ? '<div class="subtle">Read from your Obsidian vault. Check this item off in Obsidian, then press Rescan notes to earn gold and grow the Estate.</div>'
        : `<div class="subtle">Changes stay in Meridian. ${!t.archived ? button('archive', 'Archive', 'text', t.id) : ''}</div>`
    }`
  page(t.title, details, 'detail', projectName(t.project))
}
function taskForm(t, id) {
  const studyDefault =
    state.athenaeum &&
    (game.athenaeumPins || []).find((x) => x && projects.get(x)?.source !== 'obsidian')
  const pid = t?.project || id || studyDefault || game.pins[game.region][0]
  const deps = sorted.filter(
    (x) => x !== t && !isErrand(x) && (active(x) || x.id === t?.dependency),
  )
  if (t?.dependency && !tasks.has(t.dependency))
    deps.push({ id: t.dependency, project: 'Missing', title: t.dependency })
  const manual = !t || t.source === 'manual'
  const isEstateTarget = G.isEstate(game, pid, correspondents)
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
        (t || isEstateTarget || ['athenaeum', 'estate', 'estates'].includes(state.stack.at(-1)?.page)
          ? ''
          : button('cleanup-template', 'Repo cleanup', 'secondary')) +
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
let draftLayout
const layoutWorld = () => ({ game, projects, projectName, inventory, tasks, light })

function redrawLayout(locks, replacements, focus) {
  const top = $('.content').scrollTop
  draftLayout = suggestLayout(layoutWorld(), locks, replacements)
  show()
  $('.content').scrollTop = top
  dialog.querySelector(focus)?.focus({ preventScroll: true })
}

function regionPage(key, id) {
  const previews = realmPreviews(
    foreignPorts(projects, light, inventory.portfolio, survey, signals, game),
    estatesOf(game, correspondents), correspondents, tasks,
  )
  page(...P.regionPanel({ key, id, game, projectName: projectLabel, previews }))
}
function stageControls(options) {
  const older = staleRefresh(signals.lastSuccess, 3600000, signals.errors?.length > 0)
  return R.worldStageBox(realmStanding(projects, survey, signals, game, light), signals, button, esc, older, options)
}
// Drawing a panel again must not close what the player opened in it.
function keepFolds(root, draw) {
  const open = [...root.querySelectorAll('details[data-fold][open]')].map((d) => d.dataset.fold)
  draw()
  for (const fold of open) root.querySelector(`details[data-fold="${fold}"]`)?.setAttribute('open', '')
}
function dispatchFormPage(projectId = '') {
  page(
    'Log a dispatch',
    form(
      'dispatch',
      entry('Title or summary', 'title', '', 'required autofocus maxlength="140" placeholder="Wrote a post about… / Shared v1.2 on Bluesky"') +
        row(
          field('Channel', pick('channel', channels, 'blog')),
          field('Project · optional', `<select name="project">${options(projectId, true)}</select>`),
        ) +
        entry('Link · optional', 'url', '', 'type="url" maxlength="300" placeholder="https://…"') +
        '<p class="subtle">Records your post, talk, or announcement in the Chronicle. Earns 10 gold once a day (+10 more under Open the Gates).</p>' +
        row(submit('Record dispatch'), button('back', 'Cancel', 'text')),
    ),
    'detail',
    'Play well with others',
  )
}
function chronicle() {
  page(
    ...P.chroniclePanel({
      game,
      tasks,
      projectName,
      watchHtml: watchControls(),
      stageHtml: stageControls(),
      advisorBtn: advisorButton(game, 'reflect', 'Reflect on the week'),
      rates: repairRates(game, { heard }),
    }),
  )
}
function advisorPage(rawId) {
  const cut = String(rawId || 'next').indexOf('|')
  const lens = cut < 0 ? String(rawId || 'next') : String(rawId).slice(0, cut)
  const extra = cut < 0 ? '' : String(rawId).slice(cut + 1)
  let context = {}
  if (lens === 'batch') {
    const batch = findBatch(game, extra)
    if (!batch) {
      notify('That merged batch is no longer available.')
      return back()
    }
    context = { project: batch.project, pulls: (batch.prs || []).map((p) => p.number) }
  } else if (lens === 'roadmap') {
    if (!projects.has(extra)) return back()
    context = { project: extra }
  }
  closeSessions = openAdvisorModal({
    page,
    lens,
    game,
    tasks,
    projects,
    context,
    projectName,
    short,
    canPlan: (t) => G.candidate(game, t),
    stacked: state.stack.length > 0,
    canUseChronicle: G.closable(game) || !!G.closedDay(game),
    onPlan: (tid) => {
      const t = tasks.get(tid)
      if (!t) return
      if (t.status === 'blocked') return notify('Check the prerequisites before planning this task.')
      if (game.plan.length >= planLimit(game)) return notify(`Today’s turn already has ${planLimit(game)} tasks.`)
      if (!G.plan(game, t)) return notify('This task cannot be added to today’s turn.')
      sound.play('plan')
      save()
      renderWorld()
      notify('Added to turn ' + game.turn)
    },
    onUseChronicle: (text) => {
      const day = G.slotFor(game).day
      G.jot(game, day, text)
      ghost = { text: '', n: 0 }
      save()
      if (state.stack.at(-1)?.page === 'review') back()
      else go('review', '', true)
      notify('Chronicle entry updated')
    },
    notify,
  })
}
function buildPage() {
  page(...P.buildPanel({ game }))
  // The top bar and a notice lead straight to the follies, further down the page.
  if (state.id === 'follies') $('#follies')?.scrollIntoView()
}
function agePage() {
  page(...P.agePanel({ game }))
}
// Hartley has a draft ready, and can try again until it reads well. Whatever the
// player wrote stays above it.
let ghost = { text: '', n: 0 }
function hartley() {
  const slot = G.slotFor(game)
  const { turn } = G.closedDay(game) || game
  return D.entry(G.date({ turn }), { ...D.turnOf(game, turn, projectName), full: G.due(game, slot).full }, ghost.n)
}
function draft() {
  const note = $('#note')
  const own = (ghost.text && note.value.endsWith(ghost.text) ? note.value.slice(0, -ghost.text.length) : note.value).trim()
  ghost.n++
  ghost.text = hartley()
  note.value = (own ? own + '\n\n' : '') + ghost.text
  note.rows = own ? 6 : 3
  dialog.querySelector('[data-act="draft"]').textContent = 'Have another go'
  fx.nod(dialog.querySelector('.nightfall .player'))
  sound.play('voice', { who: 'hartley' })
  keepNote()
}
// Keep what the player writes, whether or not they close the day.
let noting, evening = ''
function keepNote() {
  const day = evening
  const text = $('#note').value.trim()
  clearTimeout(noting)
  noting = setTimeout(() => {
    G.jot(game, day, text)
    store()
    if (state.page === 'review') $('#noted').textContent = 'Saved'
  }, 500)
}

// The light drops and the caravans come in, once an evening. Any key or press
// goes straight to the page.
let nightfall = false, fell = ''
function openEvening() {
  if (!G.closedDay(game) && !G.closable(game)) {
    if (state.page === 'breakthrough-story') {
      notify('Finish something today, then Close the day will show tomorrow’s council.')
    }
    return
  }
  const { day } = G.slotFor(game)
  if (dialog.open || state.sea || state.athenaeum || nightfall || fell === day || G.closedDay(game) || reducedMotion()) return go('review')
  fell = day
  nightfall = true
  renderWorld()
  const { tribute } = G.due(game, G.slotFor(game), tonight() || {})
  sendCaravans(stage, game.region, tribute.gold ? tribute.cities.filter((c) => c.gold).map((c) => c.id) : [], game.pins)
  const skip = (e) => {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    arrive()
  }
  const arrive = () => {
    clearTimeout(wait)
    removeEventListener('keydown', skip, true)
    removeEventListener('pointerdown', skip, true)
    nightfall = false
    go('review')
  }
  const wait = setTimeout(arrive, 1900)
  addEventListener('keydown', skip, true)
  addEventListener('pointerdown', skip, true)
}
function eveningPage() {
  const slot = G.slotFor(game)
  const rec = G.closedDay(game)
  if (!rec && !G.closable(game)) return go('world')
  if (evening !== slot.day) ghost = { text: '', n: 0 }
  evening = slot.day
  const own = E.written(game)
  // An untouched draft keeps up with the day.
  if (own === null) ghost.text = hartley()
  const tomorrowHtml = hasUnlock(game, 'preview_tomorrow_decrees', btCatalog)
    ? tomorrowDecreesPreview(tomorrowCounsel(game, councilSignals()))
    : ''
  const { eyebrow, title, body, foot } = E.closePage({
    game, crest, projectName, standing: tonight(),
    text: own ?? ghost.text,
    ghost: !!ghost.text && (own ?? ghost.text) === ghost.text,
    carry: rec ? [] : taskList().filter((t) => ['todo', 'doing'].includes(t.status)).map(short),
    advisorBtn: advisorButton(game, 'reflect', 'Draft from recent work', '', 'text'),
    tomorrowHtml,
  })
  page(title, body, 'wide dawn', eyebrow)
  dialog.querySelector('.content').insertAdjacentHTML('afterend', `<div class="foot">${foot}</div>`)
  sundown()
}
function closeDay() {
  const day = evening
  const text = $('#note').value.trim()
  clearTimeout(noting)
  G.jot(game, day, text)
  const name = new Date(day + 'T12:00').toLocaleDateString('en-US', { weekday: 'long' })
  // The page can stay open past 4 a.m., when the day settles by itself.
  if (G.slotFor(game).day !== day || !G.closable(game)) {
    G.roll(game)
    settleNights()
    save()
    go('world')
    renderWorld()
    return notify(name + ' settled itself at 4 a.m.' + (text ? ' Your entry is in the Chronicle.' : ''))
  }
  const rec = G.closeDay(game, stood)
  trimPlan()
  const btClosed = advanceBreakthroughs({
    sparkKinds: text ? ['chronicle_note'] : [],
    announce: false,
  })
  save()
  go('world')
  renderWorld()
  if (btClosed.completed.length) {
    sound.play('breakthrough')
    state.btUnveiling = btClosed.completed[0].id
    setTimeout(() => go('breakthrough-story', btClosed.completed[0].id), 180)
  } else if (btClosed.sparked.length) {
    sound.play('spark')
    notify('Day closed · Spark lit for ' + btClosed.sparked[0].title)
  }
  const pins = game.pins[game.region]
  for (const id of Object.keys(rec.sent || {}))
    if (pins.includes(id)) goldArc(stage, G.maps[game.region].sites[pins.indexOf(id)], $('#hud [data-key="res-gold"]'), 3)
  sound.play('turnEnd', { gold: rec.gold })
  seasonDrift(stage, G.season(game))
  fx.cheerFox()
  notify(name + ' is closed' + (rec.gold ? ` · +${rec.gold} gold` : '') + (rec.settled ? '' : '. Tribute arrives once Meridian has looked at your projects.'))
}
function sourcesView(p) {
  const b = backlog(p, tasks, inventory, watch.viewer)
  return `<details class="extras"><summary>${summary(b, p)}</summary>
    <div class="subtle projectpath">${[p.path, p.branch].filter(Boolean).map(esc).join(' · ')} ${projectLink(p)}</div>${notesView(b)}</details>`
}
let scanFailed = false
let sessionBackends = null
let advisorBackends = []
let dailyAgentBackends = []
let dailyAgentBusy = false
let dailyAgentError = ''
let dailyAgentDisputing = ''

function renderAdvisorSettings() {
  const box = $('#advisorOptions')
  if (box?.isConnected) box.innerHTML = advisorSettingsView(game, advisorBackends)
}
function renderBearingSettings() {
  const box = $('#bearingOptions')
  if (!box?.isConnected || box.contains(document.activeElement)) return
  box.innerHTML = bearingSettings(game, bearings.get(), G.slotFor(game).day)
}
let draftBackends = null
function renderDraftSettings() {
  const box = $('#draftOptions')
  if (box?.isConnected) box.innerHTML = draftSettings(game.drafter, draftBackends)
}
function renderFillSettings() {
  const box = $('#fillOptions')
  if (box?.isConnected) box.innerHTML = Fill.fillSettings(game)
}
function renderDailyAgentSettings() {
  const box = $('#dailyAgentOptions')
  if (!box?.isConnected) return
  keepFolds(box, () => {
    box.innerHTML = dailyAgentSettingsView(game, dailyAgentBackends, {
      day: G.slotFor(game).day,
      projects: [...projects.values()],
      deeds,
      busy: dailyAgentBusy,
      error: dailyAgentError,
      disputingId: dailyAgentDisputing,
      projectName,
    })
  })
}
async function loadDestinations() {
  const target = $('#agentOptions')
  const advisorBox = $('#advisorOptions')
  const dailyBox = $('#dailyAgentOptions')
  if (!target && !advisorBox && !dailyBox) return
  const [response, adv, daily, writers] = await Promise.all([
    target ? request('backends').catch(() => null) : null,
    advisorBox ? advisorRequest({ action: 'backends' }).catch(() => null) : null,
    dailyBox ? dailyAgentRequest({ action: 'backends' }).catch(() => null) : null,
    $('#draftOptions') ? draftRequest('backends').catch(() => null) : null,
  ])
  if (writers?.backends) draftBackends = writers.backends
  renderDraftSettings()
  sessionBackends = response?.backends || null
  if (target?.isConnected) target.innerHTML = agentOptions(sessionBackends, preferredBackend())
  if (adv?.backends) advisorBackends = adv.backends
  if (daily?.backends) dailyAgentBackends = daily.backends
  renderAdvisorSettings()
  renderDailyAgentSettings()
}

async function runDailyAgentJob(job, { automatic = false } = {}) {
  if (!job || dailyAgentBusy || !dailyAgentEnabled(game)) return false
  dailyAgentBusy = true
  if (!automatic) dailyAgentError = ''
  renderDailyAgentSettings()
  const cfg = tidyDailyAgent(game.dailyAgent)
  const chosenId = cfg.backend || chosenDailyBackend(game, dailyAgentBackends)
  const chosenInfo = dailyAgentBackends.find((b) => b.id === chosenId)
  const persist = async (yields, expected) => {
    if (!expected || game !== expected) return false
    store(yields)
    const ok = await saved()
    return ok && game === expected
  }
  let looks = []
  try {
    const outcome = await runDailyJob({
      afterApply: (target) => {
        looks = settleCallings(target, projects.values(), light)
      },
      getGame: () => game,
      job,
      backendId: chosenId,
      backendName: chosenInfo?.name || '',
      model: cfg.model,
      automatic,
      persist,
      request: dailyAgentRequest,
    })
    if (outcome.ok) {
      dailyAgentError = ''
      if (followVerdicts()) store(automatic)
      renderWorld()
      renderDailyAgentSettings()
      if (dialog.open && state.page === 'chronicle') show()
      renderCalling()
      const news = callingNews(looks, projectName)
      if (automatic) announceCalling(news)
      else {
        const label =
          job.trigger === 'milestone'
            ? `${projectName(job.project)} (${job.milestone} completions)`
            : 'Daily sort'
        notify(
          `${label} complete · sorted ${count(outcome.applied.sorted, 'batch', 'batches')}${outcome.applied.linked ? ` · ${count(outcome.applied.linked, 'repair link')}` : ''}${news ? ' · ' + news.text : ''}`,
        )
      }
      return true
    }
    if (!automatic && outcome.error) {
      dailyAgentError = outcome.error
      notify(outcome.error)
    }
    renderDailyAgentSettings()
    return false
  } finally {
    dailyAgentBusy = false
    renderDailyAgentSettings()
  }
}

// Never take away an Undo to share this. The panel and the map still show it.
function announceCalling(news) {
  if (!news || undoGame) return
  notify(news.text, news.project ? button('city', 'See why', 'small', news.project) : '', null,
    news.calling ? remark('calling:' + news.calling) : null)
}

function maybeRunDailyAgent() {
  if (dailyAgentBusy || !game || !dailyAgentEnabled(game)) return
  if (dialog.open && state.page === 'settings' && state.id === 'agents') return
  if (!settled()) return
  // A save from before callings may have its sorting done already.
  const looks = settleCallings(game, projects.values(), light)
  if (looks.length) {
    store(true)
    renderWorld()
    renderCalling()
    announceCalling(callingNews(looks, projectName))
  }
  const job = nextDailyJob(game, {
    day: G.slotFor(game).day,
    projects: [...projects.values()],
    deeds,
    automatic: true,
  })
  if (job) runDailyAgentJob(job, { automatic: true })
}

const connectionTitle = (source) => source === 'vault' ? 'Obsidian vaults' : 'Watchports'
async function connectionsPage(source) {
  const vault = source === 'vault'
  page(connectionTitle(source), '<p role="status">Reading connections…</p>',
    'connections', vault ? 'The Athenaeum' : 'Foreign Shores')
  const box = dialog.querySelector('.content')
  try {
    const model = await connectionRequest(source, 'list')
    if (!box.isConnected) return
    box.innerHTML = connectionPanel(source, model)
    if (matchMedia('(pointer: fine)').matches)
      box.querySelector('form input:not([type=hidden]), form select')?.focus()
  } catch (err) {
    box.innerHTML = `<p role="alert">${esc(err.message)}</p>${button('connections', 'Try again', 'secondary', source)}`
  }
}

let noteScan = 0
async function rescanNotes({ announce = false, refreshView = false } = {}) {
  const ticket = ++noteScan
  const feed = await api('correspondents', {}).catch(() => null)
  if (ticket !== noteScan) return
  if (!feed) {
    correspondents = { ...correspondents, errors: ['unavailable'] }
    return 'Could not rescan notes.'
  }
  const feedKey = (data) =>
    JSON.stringify([data?.estates, data?.tasks, data?.inquiries, data?.signals, data?.errors])
  const feedChanged = feedKey(correspondents) !== feedKey(feed)
  const known = new Set(correspondents?.estates?.map((e) => e.id))
  correspondents = feed
  const studies = applyAthenaeum(game, feed)
  recalculate()
  const { cleared, changed: errandsChanged } = applyKnowledgeErrands(game, feed, Date.now(), tasks)
  const paidStudies = studies.filter((e) => e.kind === 'complete')
  const wins = [...paidStudies, ...cleared]
  const landed = wins.length ? sail(game) : []
  pendingLandfalls.push(...landed)
  const revealed = syncReveals()
  if (studies.length || cleared.length || errandsChanged || revealed.length) {
    if (wins.length || studies.length) {
      markProgress({
        wins,
        studies: studies.filter((e) => e.kind === 'study' && known.has(e.project)),
        landed,
      })
      advanceBreakthroughs({
        sparkKinds: ['writing', ...wins.flatMap((e) => sparkKindsForTask(null, e))],
        announce: false,
      })
    }
    recalculate()
    settleNights()
    save()
  }
  renderWorld()
  if (
    refreshView &&
    (feedChanged || studies.length || cleared.length || errandsChanged) &&
    dialog.open &&
    ['estate', 'estates', 'task'].includes(state.page)
  ) {
    show()
  }
  if (announce) {
    if (cleared.length) {
      announceCleared(cleared, landed)
    } else if (paidStudies.length) {
      const gold = paidStudies.reduce((sum, e) => sum + (e.gold || 0), 0)
      if (!moments.pending()) sound.play('complete', { gold })
      for (const eid of new Set(paidStudies.map((e) => e.project))) {
        celebrate(
          eid,
          paidStudies.filter((e) => e.project === eid).reduce((sum, e) => sum + (e.gold || 0), 0),
        )
      }
      const label =
        paidStudies.length === 1
          ? `${projectName(paidStudies[0].project)} · ${paidStudies[0].title}`
          : count(paidStudies.length, 'note item') + ' completed'
      notify(label + (gold ? ' · +' + gold + ' gold' : ''))
    }
  }
  return feed.errors?.length ? 'Vault scan incomplete.' : ''
}

async function editConnection(el, fields) {
  const source = state.id
  const action = el.dataset.action
  const vault = source === 'vault'
  const status = el.querySelector('[role=status]')
  if (busy) {
    status.textContent = 'A refresh is in progress. Try again in a moment.'
    return
  }
  busy = true
  const controls = el.closest('.content').querySelectorAll('form button, input, select')
  for (const control of controls) control.disabled = true
  status.textContent = 'Saving…'
  let committed = false
  try {
    await connectionRequest(source, action, fields)
    committed = true
    let message = vault
      ? action === 'add' ? 'Vault connected.' : 'Vault disconnected.'
      : action === 'add' ? 'Watchport added.' : 'Watchport removed.'
    if (vault) {
      status.textContent = 'Scanning notes…'
      // A failed rescan must not keep a disconnected vault on screen.
      correspondents = null
      const warning = await rescanNotes()
      if (warning) message += ' ' + warning
    } else {
      status.textContent = 'Refreshing Foreign Shores…'
      arrived = null
      inventory = await api('inventory')
      scanFailed = false
      recalculate()
    }
    renderWorld()
    busy = false
    if (el.isConnected) {
      back()
      dialog.querySelector(`[data-act="connections"][data-id="${source}"]`)?.focus({ preventScroll: true })
    } else if (['settings', 'athenaeum', 'estate', 'estates', 'foreign'].includes(state.page)) show()
    notify(message)
  } catch (err) {
    const message = committed ? 'Connection saved. Reload Meridian to refresh the realm.' : err.message
    if (el.isConnected) status.textContent = message
    else notify(message)
  } finally {
    busy = false
    for (const control of controls) control.disabled = false
    if (el.isConnected && !committed) el.querySelector('input:not([type=hidden]), select, button')?.focus()
  }
}

function settings(key) {
  const activeEl = dialog.contains(document.activeElement) ? document.activeElement : null
  const focus = activeEl?.dataset?.act || ''
  const focusId = activeEl?.dataset?.id || ''
  const focusWeek = !!activeEl?.hasAttribute?.('data-play-report-week')
  keepFolds(dialog, () => page(...P.settingsPanel({
      key,
      game,
      inventory,
      busy,
      projectName,
      watchHtml: watchControls(),
      stageHtml: stageControls({ log: false }),
      sources: backlogTable({ projects, tasks, inventory, viewer: watch.viewer, mapped: slots().filter(Boolean) }),
      storyPacksHtml: storyPacksSettingsBox({
        packs: btCatalog.packs || [],
        problems: btPackProblems,
        folder: btPackFolder,
      }),
      setup: {
        section: state.id, feed: correspondents, failed: scanFailed,
        ports: foreignPorts(projects, light, inventory.portfolio, survey, signals, game),
        suggestions: suggestLeagues(game, inventory, projects, tasks).length,
        playReportWeek: state.playReportWeek,
        playReportFormat: state.playReportFormat,
        playReportToday: G.slotFor(game).day,
      },
    })))
  if (key !== 'settings') return
  if (state.id === 'agents') {
    renderBearingSettings()
    bearings.pull()
    renderDraftSettings()
    renderFillSettings()
    renderDailyAgentSettings()
    renderAdvisorSettings()
    // The lists above grow once agents answer. Keep the part that was asked for in view.
    loadDestinations().then(() => document.activeElement?.closest('#advisorOptions, #dailyAgentOptions') === document.activeElement && document.activeElement?.scrollIntoView())
  }
  if (focus === 'settings-section') $('.setupNav [aria-current]')?.focus()
  else if (focusWeek) dialog.querySelector('[data-play-report-week]')?.focus({ preventScroll: true })
  else if (focus)
    (
      (focusId && dialog.querySelector(`[data-act="${focus}"][data-id="${CSS.escape(focusId)}"]`)) ||
      dialog.querySelector(`[data-act="${focus}"]`)
    )?.focus({ preventScroll: true })
}

function update(what = 'show') {
  const pos = $('.content')?.scrollTop || 0
  save()
  renderWorld()
  if (what === 'show') {
    if (state.page === 'town' && town) {
      town.refresh(tasks, projects)
      return
    }
    show()
    if ($('.content')) $('.content').scrollTop = pos
  } else if (what === 'remount') {
    show()
    if ($('.content')) $('.content').scrollTop = pos
  } else if (what === 'back') back()
  else if (what === 'map') go('world')
}
function travel(n) {
  state.sea = false
  state.athenaeum = false
  if (location.hash === '#explore' || location.hash === '#athenaeum')
    history.replaceState(null, '', location.pathname + location.search)
  game.region = (n + G.maps.length) % G.maps.length
  sound.play('travel')
  update('map')
}
function move(pid, idx) {
  const flat = slots(),
    current = flat.indexOf(pid)
  if (current >= 0) flat[current] = flat[idx]
  flat[idx] = pid
  delete game.layoutUndo
  game.pins = G.maps.map((_, n) => flat.slice(6 * n, 6 * n + 6))
  travel(Math.floor(idx / 6))
  center(G.maps[game.region].sites[idx % 6])
  reckon(true)
  notify(projectName(pid) + ' is on the map')
}
function celebrate(pid, amount, { label = '', grand = false } = {}) {
  const slot = state.athenaeum
    ? (game.athenaeumPins || []).indexOf(pid)
    : game.pins[game.region].indexOf(pid)
  if (slot < 0) return
  if (dialog.open || state.sea) {
    fx.queue({ kind: 'city', pid, amount, label, grand })
    return
  }
  const [x, y] = state.athenaeum ? realms.athenaeum.sites[slot] : G.maps[game.region].sites[slot]
  // Float the good news over the city, clear of the builders at its feet.
  fx.cityBurst(stage, [x, y - 11], { amount, label, grand })
  if (amount > 0) goldArc(stage, [x, y - 7], $('#hud [data-key="res-gold"]'), amount >= 25 ? 5 : 3)
  fx.cheerFox()
}
function newLandmark(project) {
  const total = G.earned(game).filter((e) => e.project === project).length
  const stage = milestone(site(game, project), total)
  return stage?.[0] === total ? projectName(project) + ' · ' + stage[1] : ''
}
async function inspect(t) {
  if (isKnowledgeErrand(t)) {
    notify('Scanning your vault…')
    const warn = await rescanNotes({ announce: true })
    const after = tasks.get(t.id)
    if (!after || after.status === 'done') {
      if (dialog.open) state.page === 'task' ? back() : show()
      return
    }
    if (dialog.open) show()
    const check = knowledgeErrandCheck(game, t.id, correspondents, Date.now(), tasks)
    return notify(
      warn ||
        check?.error ||
        (check?.removed > 0 && check.canKeep
          ? 'Progress found. Keep the remaining items to finish, or clear the rest.'
          : 'Not yet. ' + t.clears),
    )
  }
  notify('Looking at ' + projectName(t.project) + '…')
  const remote = SIGNAL_KINDS.includes(t.kind)
  await refreshErrands([t.project], remote ? [t.project] : [])
  if (!tasks.has(t.id)) return
  const { cleared, landed } = reckon(true, { announce: false })
  if (dialog.open) state.page === 'task' ? (cleared.some((e) => e.task === t.receipt) ? back() : show()) : show()
  if (cleared.length) return announceCleared(cleared, landed)
  const check = errandCheck(
    game,
    t.id,
    survey,
    projects,
    watch.viewer,
    Date.now(),
    signals,
    inventory?.portfolio,
    inventory?.supplyLines ?? null,
    inventory?.supplyUnread ?? null,
  )
  notify(
    surveyNote ||
      survey?.cities[t.project]?.error ||
      check?.error ||
      (remote && (signals.running ? 'Still checking. This errand will update by itself.' : signals.errors?.[0])) ||
      (check?.removed > 0 && check.canKeep
        ? 'Progress found. Keep the remaining items to finish, or clear the rest.'
        : 'Not yet. ' + t.clears),
  )
}
async function verifyErrand(id) {
  const t = tasks.get(id)
  if (!t || !isErrand(t)) return
  const stayDesk = state.page === 'desk'
  const next = stayDesk ? nextOnDesk(id) : ''
  if (isKnowledgeErrand(t)) {
    const warn = await rescanNotes({ announce: true })
    const after = tasks.get(id)
    if (!after || after.status === 'done') {
      if (stayDesk) showDesk(next)
      else if (state.page === 'task') back()
      else if (dialog.open) show()
      return
    }
    if (dialog.open) show()
    const check = knowledgeErrandCheck(game, id, correspondents, Date.now(), tasks)
    return notify(
      warn ||
        check?.error ||
        (check?.removed > 0 && check.canKeep
          ? 'Progress found. Keep the remaining items to finish, or clear the rest.'
          : 'Not yet. ' + t.clears),
    )
  }
  const remote = SIGNAL_KINDS.includes(t.kind)
  await refreshErrands([t.project], remote ? [t.project] : [])
  const { cleared, landed } = reckon(true, { announce: false })
  if (cleared.length) {
    if (stayDesk) showDesk(next)
    else if (state.page === 'task') back()
    else if (dialog.open) show()
    announceCleared(cleared, landed)
  } else {
    if (dialog.open) show()
    const check = errandCheck(
      game,
      id,
      survey,
      projects,
      watch.viewer,
      Date.now(),
      signals,
      inventory?.portfolio,
      inventory?.supplyLines ?? null,
      inventory?.supplyUnread ?? null,
    )
    notify(
      surveyNote ||
        survey?.cities[t.project]?.error ||
        check?.error ||
        (remote && (signals.running ? 'Still checking. This errand will update by itself.' : signals.errors?.[0])) ||
        (check?.removed > 0 && check.canKeep
          ? 'Progress found. Keep the remaining items to finish, or clear the rest.'
          : 'Not yet. ' + t.clears),
    )
  }
}
function keepErrand(id, keys = null) {
  const t = tasks.get(id)
  if (!t || !isErrand(t)) return false
  const stayDesk = state.page === 'desk'
  const next = stayDesk ? nextOnDesk(id) : ''
  const prior = structuredClone(game)
  const { cleared, waived, kept, lookouts = 0, changed } = isKnowledgeErrand(t)
    ? keepKnowledgeErrandItems(game, id, keys, correspondents, Date.now(), tasks)
    : keepItems(
        game,
        id,
        keys,
        survey,
        projects,
        watch.viewer,
        Date.now(),
        signals,
        inventory?.portfolio,
        inventory?.supplyLines ?? null,
        inventory?.supplyUnread ?? null,
      )
  if (!changed) return false
  const landed = cleared.length ? sail(game) : []
  pendingLandfalls.push(...landed)
  markProgress({ wins: cleared, landed })
  for (const e of cleared) {
    if (e.errand === 'quiet' && !mistDrawn.has(e.project)) mistDrawn.set(e.project, 'misted')
    if ((e.errand === 'cve' || e.errand === 'secret') && !siegeDrawn.has(e.project)) siegeDrawn.set(e.project, 'besieged')
  }
  save()
  renderWorld()
  town?.refresh(tasks, projects)
  if (cleared.length) {
    if (stayDesk) showDesk(next)
    else if (state.page === 'task') back()
    else if (dialog.open) show()
    announceCleared(cleared, landed, prior)
    return false
  }
  const watching = lookouts && `Lookout posted for ${count(lookouts, 'advisory', 'advisories')}. ${lookouts === 1 ? 'It comes' : 'They come'} back when a fix ships.`
  if (waived) {
    if (stayDesk) showDesk(next)
    else if (state.page === 'task') back()
    else if (dialog.open) show()
    notify(
      watching || `Left ${count(kept, 'item')} alone. They won’t come back unless new ones appear.`,
      button('undo', 'Undo', 'text'),
      prior,
    )
    return false
  }
  if (!stayDesk && dialog.open) show()
  notify(watching || `Kept ${keys?.[0] ? itemName(t.kind, keys[0]) : count(kept, 'item')}. It won’t be flagged again.`, button('undo', 'Undo', 'text'), prior)
  return true
}
// Everything here without a fix goes on lookout, including what the page didn't list.
function postLookout(id) {
  const check = errandCheck(
    game,
    id,
    survey,
    projects,
    watch.viewer,
    Date.now(),
    signals,
    inventory?.portfolio,
    inventory?.supplyLines ?? null,
    inventory?.supplyUnread ?? null,
  )
  return check?.stuck?.length ? keepErrand(id, check.stuck) : show()
}
function waiveErrand(id) {
  const t = tasks.get(id)
  const stayDesk = state.page === 'desk'
  const next = stayDesk ? nextOnDesk(id) : ''
  const prior = structuredClone(game)
  const ok = isKnowledgeErrand(t)
    ? waiveKnowledgeErrand(game, id, correspondents)
    : waive(game, id, t && survey?.cities?.[t.project], t && signals?.cities?.[t.project], {
        supplyLines: inventory?.supplyLines ?? null,
        supplyUnread: inventory?.supplyUnread ?? null,
        lights: light,
        projects,
      })
  if (!ok) return
  const keptList = Array.isArray(game.waived?.[id]) ? game.waived[id] : null
  if (stayDesk) {
    save()
    renderWorld()
    showDesk(next)
  } else {
    update('back')
  }
  const msg = keptList
    ? `Left ${count(keptList.length, 'item')} alone. They won’t come back unless new ones appear.`
    : 'Left alone. It returns if the problem goes away and comes back.'
  notify(msg, button('undo', 'Undo', 'text'), prior)
}
let finishShown = ''
const finishHtml = (t) => Fill.finishPage(game, t, {
  place: projectName(t.project), pay: G.reward(game, t),
  check: watch.paused || !watch.enabled ? '' : watch.running ? 'running' : 'ready',
})
// A check can bring the pull request while this page is open.
function showFinish() {
  const box = dialog.open && state.page === 'finish' && $('#finish')
  const t = tasks.get(state.id)
  if (!box || !t || finishHtml(t) === finishShown) return
  const held = box.contains(document.activeElement)
  box.innerHTML = finishShown = finishHtml(t)
  if (held) box.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })
}
// After the page that asks which pull request did the work, go where finishing
// the task would have led without it.
function leaveFinish(next) {
  restorePanel()
  if (state.page === 'desk') showDesk(next)
  else if (state.page === 'task') back()
}
function finishBy(key) {
  const cut = key.lastIndexOf('|')
  const t = tasks.get(key.slice(0, cut))
  const next = t ? nextOnDesk(t.id) : ''
  const prior = structuredClone(game)
  if (!t || !Fill.finishWith(game, t, key.slice(cut + 1))) return show()
  const bonus = game.gold - prior.gold
  save()
  renderWorld()
  leaveFinish(next)
  sound.play('complete', { gold: bonus })
  notify('Task complete' + (bonus ? ` · +${bonus} gold for planning it` : '. Its pull request had already paid you.'), button('undo', 'Undo', 'text'), prior)
}
function toggle(t, { stayDesk = false, alone = false } = {}) {
  if (!t) return
  if (t.status === 'blocked') return go('task', t.id)
  if (t.source === 'notes') return notify('Check this item off in Obsidian, then press Rescan notes.')
  if (isErrand(t)) return inspect(t)
  if (!alone && Fill.asksWhich(game, t, projects.get(t.project))) {
    go('finish', t.id)
    // Its pull request may have merged since the last look.
    if (!Fill.pullsFor(game, t).length && watch.enabled && !watch.paused && !watch.running) poll('check')
    return
  }
  // The result message owns one undo. A new action invalidates it before saving.
  const prior = structuredClone(game)
  const next = stayDesk || alone ? nextOnDesk(t.id) : ''
  const was = t.status === 'done'
  const before = G.level(game, t.project)
  if (was) {
    G.change(game, t, { status: 'todo', finished: null })
    G.record(game, 'reopen', t.title, { project: t.project, task: t.id })
  } else if (!G.complete(game, t)) return
  const earned = game.history[0].gold
  const grew = G.level(game, t.project) > before
  const landmark = earned ? newLandmark(t.project) : ''
  const win = game.history[0]
  const landed = earned ? sail(game) : []
  pendingLandfalls.push(...landed)
  const btWin = !was
    ? advanceBreakthroughs({ sparkKinds: sparkKindsForTask(t, win), announce: false })
    : { changed: false, completed: [], sparked: [] }
  if (was) sound.play('reopen')
  else if (btWin.completed.length) sound.play('breakthrough')
  else if (!earned || !markProgress({ wins: [win], landed })) {
    if (landmark) sound.play('milestone')
    else if (grew) sound.play('levelUp')
    else sound.play('complete', { gold: earned })
  }
  if (alone) {
    save()
    renderWorld()
    leaveFinish(next)
  } else if (stayDesk) {
    save()
    renderWorld()
    showDesk(next)
  } else if (state.page === 'town') {
    save()
    renderWorld()
    town?.refresh(tasks, projects)
  } else {
    update(state.page === 'task' ? 'back' : 'show')
  }
  if (earned) {
    celebrate(t.project, earned, {
      label: landmark ? landmark.split(' · ')[1] : grew ? 'Level ' + (before + 1) : '',
      grand: grew || !!landmark,
    })
  }
  if (!was && t.unlocks.length && !dialog.open && !state.sea) {
    const pins = game.pins[game.region]
    const sites = G.maps[game.region].sites
    const fromSlot = pins.indexOf(t.project)
    if (fromSlot >= 0) {
      const targets = [...new Set(t.unlocks.map((uid) => tasks.get(uid)?.project).filter(Boolean))]
        .filter((pid) => pid !== t.project)
        .map((pid) => pins.indexOf(pid))
        .filter((idx) => idx >= 0)
        .map((idx) => sites[idx])
      if (targets.length) unlockSparks(stage, sites[fromSlot], targets, sound)
    }
  }
  const result =
    landmark ||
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
  const visit =
    !was && (landmark || grew)
      ? button('town', visitLabel(deeds(t.project)), 'small', t.project)
      : ''
  const plan = taskList()
  const full = earned && prior.plan.includes(t.id) && plan.length >= 3 && plan.filter((x) => x.status === 'done').length >= 3
  const said = btWin.completed.length ? 'breakthrough' : btWin.sparked.length ? 'spark' : landmark ? 'landmark' : full ? 'full' : landed.length ? 'landfall' : ''
  const btAction = btWin.completed.length
    ? button('breakthrough-story', 'Read ' + esc(btWin.completed[0].title), 'small', btWin.completed[0].id)
    : ''
  const btNote = btWin.completed.length
    ? ' · Breakthrough complete: ' + btWin.completed[0].title
    : btWin.sparked.length
      ? ' · Spark lit: ' + btWin.sparked[0].title
      : ''
  notify(result + reward + btNote, btAction + visit + reveal + opened + button('undo', 'Undo', 'text'), prior, said ? remark(said) : null)
}
async function sync(ids) {
  if (busy) return
  busy = true
  arrived = null
  show()
  try {
    inventory = await api('refresh', { ids })
    scanFailed = false
    collect()
    recalculate()
    renderWorld()
    const errors = ids.filter((id) => inventory.errors[id])
    busy = false
    if (['city', 'settings', 'tasks', 'azure-teams'].includes(state.page)) show()
    if (inventory.scanUnavailable) return notify('Could not read the projects folder on the host.')
    notify(
      errors.length
        ? errors.length + ' refreshes failed. Saved work retained.'
        : ids.length
          ? 'Refreshed ' + ids.length + (ids.length === 1 ? ' repository' : ' repositories')
          : 'Local projects rescanned',
    )
  } catch {
    busy = false
    scanFailed = true
    if (['city', 'settings', 'tasks', 'azure-teams'].includes(state.page)) show()
    notify('Refresh failed. Check the host and try again.')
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
function comparisonWorld() {
  return { game, tasks, inventory, projectName, survey, light }
}

function addPlan(t) {
  if (t.status === 'blocked') return notify('Check the prerequisites before planning this task.')
  if (game.plan.length >= planLimit(game)) return go('swap', t.id)
  if (!G.plan(game, t)) return
  sound.play('plan')
  const choosing = state.page === 'day'
  update(state.page === 'pick' ? 'back' : 'show')
  fx.cheerFox()
  if (choosing) refocusDay(t.id)
  else notify('Added to turn ' + game.turn)
}
async function handle(a, id, control) {
  if (a !== 'ask') hush()
  if (activeIntro && !['intro-open', 'intro-next'].includes(a)) {
    const matched = partsForAction(a, id, {
      starter: currentStarter(),
      isEstate: !!(id && G.isEstate(game, id, correspondents)),
    })
    if (matched.includes(activeIntro) && acknowledgeIntro(game, activeIntro)) {
      hideIntro()
      store(true)
    }
  }
  if (a === 'site' && revealPart(game, 'wonders')) {
    store(true)
    renderWorld(false)
  }
  if (a === 'world') siting.leave(false)
  if (siting.act(a, id) || marvels.act(a, id) || follies.act(a, id)) return
  const t = tasks.get(id)
  switch (a) {
    case 'browse-projects':
      go('projects', '', true)
      if (window.innerWidth <= 700) (dialog.querySelector('.card') || dialog.querySelector('.heading button')).focus()
      return
    case 'themes':
      return compareTasks()
    case 'theme-close':
      curator = null
      return drawThemes(true)
    case 'theme-reset':
      curator = { ...startComparison(themeWork(), curator.agent), opus: curator.opus }
      return drawThemes(true)
    case 'theme-all':
      curator.selected = curator.selected.size ? new Set() : new Set(curator.work.items.keys())
      curator.error = ''
      return drawThemes()
    case 'theme-expand':
      if (!curator.expanded.delete(id)) curator.expanded.add(id)
      return drawThemes()
    case 'theme-ask': {
      const session = curator
      const comparison = askOnce(session, themeWork())
      drawThemes(true)
      await comparison
      if (curator === session && session.themes?.length) {
        try {
          await checkThemeSources(session)
        } catch {
          session.themes = null
          session.error = 'Couldn’t check the latest tasks. Try again when connected.'
        }
      }
      if (curator === session) drawThemes()
      return
    }
    case 'theme-dismiss':
      curator.themes.splice(Number(id), 1)
      return drawThemes(true)
    case 'theme-add':
      return acceptThemeTask(id)
    case 'theme-send':
      return sendTheme(Number(id))
    case 'send-with': {
      const group = groupWaiting(game, id)
      return group && sendTogether({ ...group, rows: [id], later: [] })
    }
    case 'together':
      return go('together')
    case 'clear-work':
    case 'portfolio-filter':
      state.query = ''
      state.project = id
      state.filter = control.dataset.filter || 'open'
      state.scope = 'all'
      show()
      $('#overlay .find select')?.focus({ preventScroll: true })
      return
    case 'dismiss-moments':
      moments.clear()
      scheduleIntro(200)
      return
    case 'reveal-all': {
      const prior = structuredClone(game)
      if (!revealAll(game)) return
      hideIntro()
      update()
      return notify('Everything is now shown.', button('undo', 'Undo', 'text'), prior)
    }
    case 'intro-next': {
      const hadFocus = !!(introEl && introEl.contains(document.activeElement))
      if (acknowledgeIntro(game, id)) store(true)
      hideIntro()
      if (pendingIntros(game).length) {
        scheduleIntro(reducedMotion() ? 0 : 240, { focus: hadFocus })
      } else if (hadFocus) {
        $('.endturn')?.focus({ preventScroll: true })
      }
      return
    }
    case 'intro-open': {
      const meta = introMeta(id)
      if (acknowledgeIntro(game, id)) store(true)
      hideIntro()
      if (!meta) return
      return handle(meta.act, '')
    }
    case 'visit-moment': {
      const event = moments.take(+id)
      if (!event) return
      if (event.kind === 'market') return go('town', event.id)
      if (event.kind === 'landfall') return go('island', String(event.id))
      if (event.kind === 'study') {
        switchAthenaeum(true)
        return go('estate', event.id)
      }
      go('chart')
      const target = [...dialog.querySelectorAll('[data-seal]')].find((node) => node.dataset.seal === event.id)
      target?.focus({ preventScroll: true })
      return target?.scrollIntoView({ block: 'center' })
    }
    case 'ask':
      return ask()
    case 'hush':
      return $('.fox')?.focus({ preventScroll: true })
    case 'poke':
      return poke(id)
    case 'draft':
      return draft()
    case 'chatter':
      game.chatter = game.chatter === false
      update()
      return notify(game.chatter ? 'Chatter on' : 'Chatter off. The council speaks when spoken to.')
    case 'needs':
      go('projects')
      state.scope = 'needs'
      return show()
    case 'away':
      go('tasks')
      state.filter = 'away'
      return show()
    case 'desk':
      return state.page === 'desk' ? showDesk(id) : go('desk', id)
    case 'recheck':
      morning.recheck(id)
      return go('morning')
    case 'ready':
      go('tasks')
      state.filter = 'send'
      return show()
    case 'aside': {
      if (state.page === 'desk') state.id = nextOnDesk(id)
      delete game.envoys?.[id]
      if (id.startsWith('inquiry:')) delete game.copies[id]
      update()
      if (state.page === 'desk') showDesk(state.id)
      return notify(detached(id))
    }
    case 'unscout': {
      delete game.scouted?.[id]
      update()
      return notify('The scout’s list is gone. The task stays open.')
    }
    case 'check':
      return inspect(t)
    case 'verify-errand':
      return verifyErrand(id)
    case 'keep-all':
      return keepErrand(id, null)
    case 'lookout':
      return postLookout(id)
    case 'keep': {
      const cut = id.indexOf('|')
      if (cut < 0) return
      return keepErrand(id.slice(0, cut), [id.slice(cut + 1)])
    }
    case 'unwaive': {
      const cut = id.indexOf('|')
      const eid = cut < 0 ? id : id.slice(0, cut)
      const key = cut < 0 ? '' : id.slice(cut + 1)
      const prior = structuredClone(game)
      if (!unwaive(game, eid, key)) return
      applySurvey(
        game,
        survey,
        projects,
        watch.viewer,
        Date.now(),
        signals,
        inventory?.portfolio,
        inventory?.supplyLines ?? null,
        inventory?.supplyUnread ?? null,
      )
      applyKnowledgeErrands(game, correspondents, Date.now(), tasks)
      save()
      renderWorld()
      show()
      return notify(key ? `Watching ${key} again.` : 'Watching this again.', button('undo', 'Undo', 'text'), prior)
    }
    case 'form-leagues':
      return createLeagues(displayedLeagues)
    case 'form-league':
      return createLeagues(displayedLeagues.filter((item) => item.key === id))
    case 'skip-league':
      skipLeague(game, id)
      save()
      return show()
    case 'undo-leagues':
      undoLeagues(game, lastLeagues)
      lastLeagues = []
      save()
      renderWorld()
      return go('leagues', '', true)
    case 'delete-league': {
      if (!removeLeague(game, id)) return
      lastLeagues = lastLeagues.filter((l) => l.id !== id)
      save()
      renderWorld()
      return go('leagues', '', true)
    }
    case 'realm-site': {
      const site = dialog.querySelectorAll('.realmSite')[Number(id)]
      site?.focus({ preventScroll: true })
      return site?.scrollIntoView({ block: 'center' })
    }
    case 'settings': {
      // A link can name one part of a section, such as the daily agent.
      const [section, part] = id.split('/')
      go('settings', section)
      const box = part && document.getElementById(part)
      if (!box) return
      box.tabIndex = -1
      box.focus({ preventScroll: true })
      return box.scrollIntoView()
    }
    case 'settings-section':
      state.id = id
      show()
      return $('.setupNav [aria-current]')?.focus()
    case 'check-agents':
      return loadDestinations()
    case 'advisor':
      return go('advisor', id)
    case 'daily-agent-toggle': {
      const nextOn = !dailyAgentEnabled(game)
      const cfg = tidyDailyAgent(game.dailyAgent)
      game.dailyAgent = {
        ...cfg,
        enabled: nextOn,
        backend: cfg.backend || chosenDailyBackend(game, dailyAgentBackends),
      }
      dailyAgentError = ''
      const news = callingNews(settleCallings(game, projects.values(), light), projectName)
      save()
      renderWorld()
      renderDailyAgentSettings()
      $('#dailyAgentOptions [data-act="daily-agent-toggle"]')?.focus({ preventScroll: true })
      return notify(
        nextOn
          ? `Daily agent turned on. It runs at most once a day plus city 12/24/36 milestones.${news ? ` ${news.text}.` : ''}`
          : 'Daily agent turned off. Future runs stopped.',
      )
    }
    case 'calling-follow':
      return chooseCalling(id, '')
    case 'district-raise':
      return buildDistrict(id)
    case 'district-see':
      return seeDistrict(id)
    case 'daily-agent-run': {
      if (!dailyAgentEnabled(game) || dailyAgentBusy) return
      const job = nextDailyJob(game, {
        day: G.slotFor(game).day,
        projects: [...projects.values()],
        deeds,
        automatic: false,
      })
      if (!job) {
        return notify('Nothing eligible to sort right now.')
      }
      return runDailyAgentJob(job, { automatic: false }).then(() => {
        if (state.page === 'settings' && state.id === 'agents') {
          const runBtn = $('#dailyAgentOptions [data-act="daily-agent-run"]:not(:disabled)')
          ;(runBtn || $('#dailyAgentOptions [data-act="daily-agent-toggle"]'))?.focus({
            preventScroll: true,
          })
        }
      })
    }
    case 'advisor-toggle': {
      const nextOn = !advisorEnabled(game)
      const cfg = tidyAdvisor(game.advisor)
      game.advisor = {
        ...cfg,
        enabled: nextOn,
        backend: cfg.backend || (nextOn ? chosenAdvisorBackend(game, advisorBackends) : ''),
      }
      save()
      renderWorld()
      renderAdvisorSettings()
      return notify(
        nextOn
          ? 'Advisor passes enabled. They only run when you press the button.'
          : 'Advisor passes turned off.',
      )
    }
    case 'play-report-toggle': {
      const turningOn = !playReportEnabled(game)
      if (turningOn) enablePlayReport(game)
      else {
        disablePlayReport(game)
        morningClock.reset()
      }
      state.playReportWeek = ''
      save()
      renderWorld()
      show()
      return notify(
        turningOn
          ? 'Weekly play report turned on. Counts stay on this computer only.'
          : 'Weekly play report turned off and stored counts deleted.',
      )
    }
    case 'play-report-format':
      state.playReportFormat = id === 'json' ? 'json' : 'markdown'
      return show()
    case 'play-report-copy': {
      if (!playReportEnabled(game)) return
      const exported = exportWeeklyReport(game, {
        week: state.playReportWeek,
        format: state.playReportFormat,
        today: G.slotFor(game).day,
      })
      try {
        await navigator.clipboard.writeText(exported.text)
        notify('Weekly play report copied')
      } catch {
        state.copyFallback = { name: 'Weekly play report', content: exported.text }
        go('copy')
      }
      return
    }
    case 'play-report-save': {
      if (!playReportEnabled(game)) return
      const exported = exportWeeklyReport(game, {
        week: state.playReportWeek,
        format: state.playReportFormat,
        today: G.slotFor(game).day,
      })
      const a = document.createElement('a')
      a.download = exported.filename
      a.href = URL.createObjectURL(new Blob([exported.text], { type: exported.mime }))
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      return notify('Weekly play report saved as ' + exported.filename)
    }
    case 'athenaeum':
      return switchAthenaeum(true)
    case 'seat-estate': {
      const cut = id.lastIndexOf('|')
      if (cut < 0) return
      const estId = id.slice(0, cut)
      const slot = Number(id.slice(cut + 1))
      if (!pinEstate(game, estId, slot)) return go('world')
      applyKnowledgeErrands(game, correspondents, Date.now(), tasks)
      save()
      switchAthenaeum(true)
      return notify(`${projectName(estId)} placed on garden pad ${slot + 1}`)
    }
    case 'critique-inquiry': {
      const inq = (correspondents?.inquiries || []).find((x) => x.id === id)
      const est = inq && estatesOf(game, correspondents).find((e) => e.id === inq.estate)
      if (!inq || !est || est.source !== 'obsidian' || !est.vault) return
      if (game.envoys?.[inq.id]) return go('envoy', inq.id)
      critiqueDraft = {
        id: inq.id,
        task: {
          id: inq.id,
          project: est.id,
          source: 'notes',
          title: inq.title,
          ref: inq.ref || '',
          noteTitle: inq.title,
          uri: inq.uri || '',
        },
        project: est.id,
        lane: 'scout',
        why: 'Read-only vault critique',
        mode: 'scout',
        briefs: { scout: critiqueBrief(inq, est) },
        worktree: false,
      }
      return go('critique', est.id)
    }
    case 'rescan-notes': {
      const before = game.history.length
      const warning = await rescanNotes({ announce: true })
      if (warning === undefined) return
      if (['estate', 'estates', 'task', 'settings', 'desk'].includes(state.page)) show()
      if (game.history.length === before) {
        notify(warning || (correspondents?.providers?.includes('obsidian') ? 'Notes rescanned' : 'No vault configured.'))
      }
      return
    }
    case 'keep-note': {
      const [estId, kind, ...rest] = id.split('|')
      const itemKey = rest.join('|')
      if (!keepKnowledgeItem(game, estId, kind, itemKey)) return
      save()
      show()
      return notify('Kept in The Athenaeum.')
    }
    case 'charter-note': {
      const cut = id.lastIndexOf('|')
      if (cut < 0) return
      const inqId = id.slice(0, cut)
      const targetId = id.slice(cut + 1)
      const inq = (correspondents?.inquiries || []).find((x) => x.id === inqId)
      if (!inq) return
      return openCharter(inq, targetId)
    }
    case 'charter-target': {
      if (!charterDraft) return back()
      return openCharter(charterDraft.inquiry, id, charterDraft.extraReport)
    }
    case 'campaign':
      held = null
      return go(a, id)
    case 'campaign-follow':
    case 'campaign-unfollow':
    case 'campaign-enlist':
    case 'campaign-leave': {
      const prior = structuredClone(game)
      const c = campaignOf(id)
      const fresh = a === 'campaign-enlist' ? C.recruits(game, tasks, inventory) : []
      if (a === 'campaign-follow') {
        if (!c) return
        C.follow(game, c)
      } else if (a === 'campaign-unfollow') delete game.campaign
      else if (a === 'campaign-enlist') C.enlist(game, fresh)
      else if (!C.leave(game, id)) return
      sound.play(a === 'campaign-unfollow' ? 'unplan' : 'plan')
      update()
      const said = {
        'campaign-follow': 'Following ' + c?.title,
        'campaign-unfollow': 'No longer following ' + prior.campaign?.title,
        'campaign-enlist': count(fresh.length, 'ticket') + ' added to the campaign',
        'campaign-leave': 'Left behind. The campaign goes on without it.',
      }
      return notify(said[a], button('undo', 'Undo', 'text'), prior)
    }
    case 'waive':
      return waiveErrand(id)
    case 'annex': {
      const [project, slot] = id.split('|')
      return move(project, +slot)
    }
    case 'council':
      // The steps of the morning follow each other. None waits behind the next.
      return go('council', '', state.page === 'report')
    case 'undecided':
      return pastCouncil()
    case 'proclaim': {
      const slot = G.slotFor(game)
      const earned = decreeEarnedCount(game, slot)
      const check = canProclaim(game, id, earned)
      if (!check.ok) return notify(check.reason || 'That decree can’t be changed right now.')
      const prev = decree(game)
      const prevDecree = prev?.id || ''
      const prevStake = prev?.id === 'wager' ? prev.stake || 0 : 0
      if (!proclaim(game, id, earned)) return
      recordDecree(game, id, slot.day, prevDecree)
      markUnlockUsed(game, 'fresh_decrees')
      sound.play('decree')
      if (M.stepOf(game) === 'plan' && !state.stack.length) return pastCouncil(remark('decree:' + id, true))
      update(state.stack.length ? 'back' : 'map')
      fx.cheerFox()
      const msg =
        id === 'wager' && prev?.id !== 'wager'
          ? `${decrees[id].name} · −${rules.wagerStake} gold staked`
          : prevStake && id !== 'wager'
            ? `${decrees[id].name} · +${prevStake} gold stake refunded`
            : `${decrees[id].name} · ${decrees[id].rule}`
      return notify(msg, '', null, remark('decree:' + id, true))
    }
    case 'breakthroughs':
      return go('breakthroughs')
    case 'breakthrough-story':
      return go('breakthrough-story', id)
    case 'bt-tab':
      state.btTab = id
      return show()
    case 'bt-age':
      state.btAge = Number(id) || 1
      return show()
    case 'bt-choose': {
      const res = selectBreakthrough(game, id, { cat: btCatalog })
      if (!res.ok) return
      sound.play('plan')
      save()
      renderWorld()
      if (res.completed) {
        sound.play('breakthrough')
        state.btUnveiling = res.completed.id
        return go('breakthrough-story', res.completed.id, true)
      }
      show()
      const chosen = btCatalog.byId(id)
      return notify('Now pursuing ' + (chosen?.title || id))
    }
    case 'bt-music': {
      if (!game.sound) {
        game.sound = true
        sound.unlock()
        store()
      }
      state.btMusic = state.btMusic === id ? '' : id
      syncAudio()
      return show()
    }
    case 'bt-answer': {
      const cut = id.lastIndexOf('|')
      if (cut < 0) return
      const btId = id.slice(0, cut)
      const choiceIdx = Number(id.slice(cut + 1))
      const entry = btCatalog.byId(btId)
      const result = answerQuestion(game, btId, choiceIdx, { cat: btCatalog })
      if (!result) return
      state.btQuizAnswer = { entry, result, day: G.slotFor(game).day }
      if (result.completed) sound.play('breakthrough')
      else sound.play(result.correct ? 'spark' : 'tick', { done: result.correct })
      save()
      renderWorld()
      if (result.completed) {
        state.btUnveiling = result.completed.id
        return go('breakthrough-story', result.completed.id)
      }
      show()
      if (result.correct) notify('Correct! Extra progress added.', '', null, remark('quizRight', true))
      return
    }
    case 'bt-skip-quiz': {
      if (!skipQuestion(game, id)) return
      state.btQuizAnswer = null
      save()
      renderWorld()
      return show()
    }
    case 'bt-reload-packs':
      return loadStoryPacks(false)
    case 'bt-fresh-decrees': {
      const day = G.slotFor(game).day
      const currentOffers = offers().map((d) => d.id)
      const bt = ensureBreakthroughs(game)
      const prevExcluded = bt.rerolledDecrees?.day === day ? [...bt.rerolledDecrees.excluded] : []
      const excluded = [...new Set([...prevExcluded, ...currentOffers])]
      const next = freshCounsel(game, councilSignals(), excluded)
      const receipt = buyUnlock(game, 'fresh_decrees', {
        day,
        cat: btCatalog,
        meta: { prevOffers: currentOffers, prevExcluded },
      })
      if (!receipt) return notify('Not enough gold for fresh decrees.')
      bt.rerolledDecrees = { day, excluded, offers: next.map((d) => d.id) }
      sound.play('plan')
      update()
      return notify(`Fresh decrees drawn · −${receipt.gold} gold`)
    }
    case 'bt-undo-fresh-decrees': {
      const day = G.slotFor(game).day
      const undone = undoUnlock(game, 'fresh_decrees', { day })
      if (!undone) return
      const bt = ensureBreakthroughs(game)
      if (undone.prevOffers?.length === 3) {
        bt.rerolledDecrees = { day, excluded: undone.prevExcluded || [], offers: undone.prevOffers }
      } else {
        bt.rerolledDecrees = { day: '', excluded: [], offers: [] }
      }
      sound.play('undo')
      update()
      return notify(`Fresh decrees undone · +${undone.gold} gold`)
    }
    case 'bt-fourth-slot': {
      const receipt = buyUnlock(game, 'fourth_plan_slot', { cat: btCatalog })
      if (!receipt) return notify('Not enough gold for a fourth plan slot.')
      sound.play('plan')
      update()
      return notify(`Fourth plan slot opened for today · −${receipt.gold} gold`)
    }
    case 'bt-undo-fourth-slot': {
      const undone = undoUnlock(game, 'fourth_plan_slot')
      if (!undone) return
      sound.play('undo')
      update()
      return notify(`Fourth plan slot undone · +${undone.gold} gold`)
    }
    case 'world':
    case 'explore': {
      const iconEl = $('.brand img')
      if (iconEl) {
        iconEl.classList.remove('compassSpin')
        void iconEl.offsetWidth
        iconEl.classList.add('compassSpin')
      }
      if (a === 'world' && !state.sea && !dialog.open) sound.play('steer')
      return switchSea(a === 'explore')
    }
    case 'mix-menu':
      state.mixOpen = !state.mixOpen
      sound.play('tick', { done: state.mixOpen })
      return renderTimer()
    case 'mix-toggle': {
      const next = !sound.mix?.()[id]
      if (!game.sound && next) {
        game.sound = true
        syncAudio()
        sound.unlock()
        store()
      }
      sound.setMix({ [id]: next })
      sound.play('tick', { done: next })
      renderTop()
      return renderTimer()
    }
    case 'town':
      if (!projects.has(id)) return
      sound.play('city')
      if (state.page === 'town' && id === state.id) return show()
      return go('town', id)
    case 'sanctuary':
      if (!projects.has(id)) return
      sound.play('focusStart')
      state.sanctuaryStart = true
      return go('town', id)
    case 'wonder-admire': {
      const idx = +id
      const spot = G.standing(game, Math.floor(idx / G.wonders.length)).get(idx)
      if (!spot) return go('build')
      admireWonderFX(stage, idx, spot.at, sound)
      const w = G.wonders[idx % G.wonders.length]
      const r = G.rank(game, idx)
      return notify(
        `${w.name} at ${spot.name} · Rank ${G.numeral(r)} · ${W.gives(game, idx)}`,
        button('build', 'Build wonders', 'small'),
        null,
        remark('landmark', true),
      )
    }
    case 'bottle': {
      sound.play('bottle')
      state.bottleCount = (state.bottleCount || 0) + 1
      return state.page === 'bottle' ? show() : go('bottle')
    }
    case 'report':
      return openReport()
    case 'held-up': {
      const cut = id.indexOf('|')
      const yes = id.slice(0, cut) === 'yes'
      const prior = structuredClone(game)
      const answered = answerVerdict(game, id.slice(cut + 1), yes)
      if (!answered) return
      tellVerdicts(game, game.rise.on)
      advanceBreakthroughs({ announce: false })
      sound.play(yes ? 'complete' : 'plan', { gold: answered.outcome.gold })
      update()
      nextQuestion()
      return notify(yes ? 'You were right' + (answered.outcome.gold ? ` · +${answered.outcome.gold} gold` : '') : 'Noted. A wrong verdict takes nothing back.', button('undo', 'Undo', 'text'), prior)
    }
    case 'dispute-repair':
      if (!disputeRepair(id)) return
      return nextQuestion()
    case 'sight': {
      const way = [...dialog.querySelectorAll('.cityArrow')].findIndex((x) => x === document.activeElement)
      state.id = id
      show()
      return dialog.querySelectorAll('.cityArrow')[way]?.focus()
    }
    case 'day':
      return openDay()
    case 'bearing':
      bearingWhy = false
      return go('bearing')
    case 'weigh':
      weigh = null
      return go('weigh', id)
    case 'bearing-new':
      weigh = null
      return go('weigh', 'left')
    case 'bearing-old':
      game.bearing = tidyBearing({ ...game.bearing, declined: LIST })
      save()
      showBearing()
      $('#bearingTitle, #bearing button')?.focus({ preventScroll: true })
      return notify('Claude keeps getting the list you agreed to. You can change that in Settings, under Agents.')
    case 'bearing-agree':
      if (!weigh) return
      game.bearing = tidyBearing({ ...game.bearing, aim: weigh.aim, out: [...weigh.out], agreed: LIST })
      save()
      holdSoon()
      weigh = null
      back()
      return notify('From tomorrow, your bearing goes by what’s left.')
    case 'bearing-send':
      return weigh && askOnceForBearing()
    case 'bearing-stop':
      return bearings.act('stop').catch((err) => notify(err.message))
    case 'bearing-why':
      bearingWhy = !bearingWhy
      showBearing()
      return $('[data-act="bearing-why"]')?.focus({ preventScroll: true })
    case 'bearing-plan': {
      const entry = bearingNow()
      const wanted = entry ? toPlan(course(game, tasks, entry) || { rows: [] }) : []
      const room = Math.max(0, planLimit(game) - game.plan.length)
      for (const { task } of wanted.slice(0, room)) G.plan(game, task)
      dayCourse = true
      if (!wanted.length) return show()
      if (!room) return notify('Your plan is full. Take something out to make room.')
      sound.play('plan')
      update()
      fx.cheerFox()
      if (state.page === 'day') refocusDay()
      else $('#bearingTitle')?.focus({ preventScroll: true })
      return wanted.length > room
        ? notify(`Added ${count(room, 'task')}. Your plan is full, so ${wanted.slice(room).map((r) => r.title).join(' and ')} can wait.`)
        : state.page === 'day' ? undefined : notify('Added to turn ' + game.turn)
    }
    case 'bearing-take':
    case 'bearing-instead':
      return t ? addPlan(t) : notify('That task is no longer in your backlog.')
    case 'bearing-away':
    case 'bearing-back': {
      const fate = a === 'bearing-away' ? 'away' : ''
      bearingWhy = false
      dayCourse = !fate
      return bearings.act('fate', { day: G.slotFor(game).day, fate, reason: fate ? id : '' }).then(() => {
        if (!['day', 'bearing'].includes(state.page)) return
        show()
        ;($('#bearing button') || dialog.querySelector('.foot .gold, .heading button'))?.focus({ preventScroll: true })
        if (fate) notify('Put away. The next bearing will take that into account.')
      }, (err) => notify(err.message))
    }
    case 'bearing-together': {
      const entry = bearingNow()
      const ready = bearingGroup(entry)
      if (!ready.length) return notify('These can’t go together any more. Check the current backlog.')
      return sendTogether({
        id: crypto.randomUUID(), name: groupName(entry.answer.outcome), outcome: entry.answer.outcome,
        rows: ready.map((r) => r.id),
        later: notYet(course(game, tasks, entry), ready),
      })
    }
    case 'bearing-clear':
      return bearings.act('clear').then(() => {
        $('#bearingOptions').innerHTML = bearingSettings(game, bearings.get(), G.slotFor(game).day)
        $('#bearingOptions select')?.focus({ preventScroll: true })
        notify('Past bearings cleared.')
      }, (err) => notify(err.message))
    case 'draft-tasks':
      fillModel = ''
      fillEditing = {}
      return go('drafted', id)
    case 'fill-go':
      return startFill(id)
    case 'fill-stop':
      return fills.stop(id)
    case 'fill-keep':
      return keepDraft(id)
    case 'fill-plan': {
      if (t && game.plan.length >= planLimit(game)) return go('swap', id)
      if (!t || !G.plan(game, t)) return showFill()
      sound.play('plan')
      save()
      renderWorld()
      showFill(`#draft-${t.drafted.id}`)
      return notify('Added to turn ' + game.turn)
    }
    case 'fill-edit':
      if (id) fillEditing[id] = {}
      else delete fillEditing[control.dataset.from]
      return showFill(id ? `[data-form="fill-edit"][data-id="${CSS.escape(id)}"] input` : `[data-act="fill-edit"][data-id="${CSS.escape(control.dataset.from || '')}"]`)
    case 'fill-drop': {
      const found = fills.draft(id)
      if (!found) return
      Fill.setAside(game, found.project, found.draft, 'dropped')
      save()
      return showFill(`#draft-${id}`)
    }
    case 'fill-undo': {
      const found = fills.draft(id)
      if (!found || !Fill.undoKeep(game, tasks, found.draft)) Fill.bringBack(game, id)
      save()
      renderWorld()
      return showFill(`#draft-${id}`)
    }
    case 'fill-forget':
      Fill.forgetDropped(game)
      save()
      renderFillSettings()
      $('.setupNav [aria-current]')?.focus({ preventScroll: true })
      return notify('Forgotten. Claude may suggest those tasks again.')
    case 'finish-with':
      return finishBy(id)
    case 'finish-alone':
      return toggle(t, { alone: true })
    case 'review':
      return openEvening()
    case 'close-day':
      return closeDay()
    case 'begin-day': {
      const day = G.slotFor(game).day
      const alreadyPlanned = game.rise?.day === day && game.rise?.planned === true
      M.finish(game, 'planned')
      if (!alreadyPlanned) recordMorningFinished(game, morningClock.finish(day), day)
      sound.play('plan')
      update('map')
      return fx.cheerFox()
    }
    case 'grew':
    case 'growth':
    case 'history-growth':
      if (!G.earned(game).length) return
      period = a === 'grew' ? 'report' : a === 'growth' || !replaySet(game, 'day').length ? 'all' : 'day'
      return go('growth', id)
    case 'period':
      if (!replaySet(game, id, reported()).length)
        return notify(id === 'day' ? 'No completions in the last 24 hours.' : 'Nothing new in the last report.')
      period = id
      return show()
    case 'reel':
      state.id = id
      return show()
    case 'watch':
      return poll(id)
    case 'signals':
      notify('Checking security, packages and outreach signals…')
      return pollSignals('check', id ? [id] : null)
    case 'peril':
      if (id === (game.peril === 'cozy' ? 'cozy' : 'standard')) return
      game.peril = id === 'cozy' ? 'cozy' : 'standard'
      update()
      return notify(
        game.peril === 'cozy'
          ? 'Peril set to Cozy · sieges keep visuals and bounties without reducing tribute'
          : 'Peril set to Standard · raids and sieges pause tribute until defended',
      )
    case 'dispatch-form':
      return go('dispatch-form', id)
    case 'steer':
    case 'charter': {
      const before = voyage(game).log.length
      if (a === 'steer') {
        if (!steer(game, +id)) return
      } else if (voyage(game).target !== +id || !sail(game, true).length) return
      const log = voyage(game).log
      const found = log.slice(0, log.length - before).map((e) => e.island)
      pendingLandfalls.push(...found)
      markProgress({ landed: found })
      update('map')
      if (!found.length) {
        shipCenter()
        sound.play('steer')
        notify('Course set · ' + islands[+id].hint)
      }
      return
    }
    case 'cleanup-template': {
      const form = dialog.querySelector('form[data-form="task"]')
      const { title, checklist } = form.elements
      if (title.value.trim() || checklist.value.trim())
        return notify('Start with an empty title and checklist to use Repo cleanup.')
      title.value = 'Repo cleanup'
      checklist.value = cleanupSteps.join('\n')
      checklist.rows = 6
      checklist.closest('details').open = true
      form.querySelector('[data-act="cleanup-template"]').remove()
      title.focus()
      return
    }
    case 'new':
      return go('new', ['tasks', 'pick'].includes(state.page) ? state.project : id)
    case 'prologue':
      return playPrologue()
    case 'back':
      return back()
    case 'close':
      return dismissModal()
    case 'routes':
      if (revealPart(game, 'routes')) store(true)
      state.routes = !state.routes
      return renderWorld()
    case 'fold':
      state.folded = !state.folded
      return renderWorld()
    case 'prev':
    case 'next': {
      if (revealPart(game, 'projects')) store(true)
      // Nothing the player is choosing a spot for can stand in The Athenaeum.
      const open = isRevealed(game, 'knowledge') && !siting.on()
      const to = beyond(state.athenaeum ? 'athenaeum' : game.region, a === 'next' ? 1 : -1, open)
      return to === 'athenaeum' ? switchAthenaeum(true) : travel(to)
    }
    case 'travel':
      if (revealPart(game, 'projects')) store(true)
      return travel(+id)
    case 'layout':
      draftLayout = suggestLayout(layoutWorld())
      return go('layout')
    case 'layout-lock': {
      const locks = new Set(draftLayout.locks)
      const project = draftLayout.before[Number(id)]
      if (!locks.delete(project)) locks.add(project)
      return redrawLayout(locks, draftLayout.replacements, `[data-act="layout-lock"][data-id="${id}"]`)
    }
    case 'layout-replace':
      return redrawLayout(draftLayout.locks, !draftLayout.replacements, '[data-act="layout-replace"]')
    case 'layout-apply':
      if (arrived || watch.checked !== appliedCheck) applyImports()
      if (!applyLayout(layoutWorld(), draftLayout, $('.layoutConsent input')?.checked)) {
        renderWorld()
        redrawLayout(draftLayout.locks, draftLayout.replacements, '[data-act="layout-apply"]')
        return notify('The map changed. Review the updated suggestion.')
      }
      update('back')
      return notify('Layout saved. Undo it in the World atlas.')
    case 'layout-undo':
      if (undoLayout(game)) update()
      return
    case 'locate': {
      if (G.isEstate(game, id, correspondents)) {
        switchAthenaeum(true)
        const pad = (game.athenaeumPins || []).indexOf(id)
        if (pad >= 0) center(realms.athenaeum.sites[pad])
        return
      }
      const index = slots().indexOf(id)
      if (index < 0) return go('city', id)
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
      syncAudio()
      if (game.sound) {
        sound.unlock()
        sound.chime([392, 493.88, 587, 784], 0.55)
      }
      update()
      return notify(game.sound ? 'Sound on' : 'Sound off')
    case 'music':
      game.music = game.music === false
      syncAudio()
      if (game.sound && game.music) sound.unlock()
      update()
      return notify(game.music ? 'Music on' : 'Music off')
    case 'ambience':
      game.ambience = game.ambience === false
      syncAudio()
      if (game.sound && game.ambience) sound.unlock()
      update()
      return notify(game.ambience ? 'Ambience on' : 'Ambience off')
    case 'plan':
      return addPlan(t)
    case 'choose-third': {
      // Both feeds wait while the editor is open. A completion can arrive
      // through the activity journal even when the issue list is unchanged.
      if (arrived || watch.checked !== appliedCheck) applyImports()
      if (!planThird(comparisonWorld(), id)) {
        renderWorld()
        show()
        return notify('That choice is no longer available. Check the updated options.')
      }
      sound.play('plan')
      update('back')
      return notify('Added to turn ' + game.turn)
    }
    case 'replace':
      game.plan[game.plan.indexOf(id)] = state.id
      G.remember(game, tasks.get(state.id))
      sound.play('plan')
      update(state.stack.length ? 'back' : 'map')
      fx.cheerFox()
      return notify('Turn plan updated')
    case 'unplan':
      game.plan = game.plan.filter((x) => x !== id)
      sound.play('unplan')
      update()
      return refocusDay(id)
    case 'raise': {
      const k = game.plan.indexOf(id)
      if (k > 0) game.plan.splice(k - 1, 0, ...game.plan.splice(k, 1))
      return update()
    }
    case 'suggest': {
      const ideas = G.suggest(game, tasks, Math.max(0, planLimit(game) - game.plan.length))
      if (!ideas.length) return notify('No ready suggestions. Choose a task from the backlog.')
      for (const idea of ideas) G.plan(game, idea)
      sound.play('plan')
      update()
      return refocusDay()
    }
    case 'undo':
      if (!undoGame) return
      pendingLandfalls = []
      moments.clear()
      game = undoGame
      syncAudio()
      sound.play('undo')
      update('remount')
      if (onReport()) nextQuestion()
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
    case 'verdict': {
      const [vote, project] = id.split('|')
      const yes = vote === 'yes'
      const view = roads.get(project)
      const prevYes = view?.verdict?.yes
      if (!judge(game, project, yes, view)) return
      if (prevYes !== yes) recordVerdict(game, yes ? 'roadmap_compelling' : 'roadmap_not_yet', G.slotFor(game).day)
      state.road = project
      sound.play('plan')
      return update()
    }
    case 'copy':
    case 'copy-roadmap':
    case 'copy-plan': {
      const content =
        a === 'copy'
          ? isKnowledgeTask(t)
            ? handoffFor(t).job.briefs.scout
            : brief(t, projects, tasks, survey, {
                stance: light.get(t.project)?.stance,
                kept: keptOf(game, t.id),
                signals,
                supplyLines: inventory?.supplyLines || [],
                lights: light,
              })
          : a === 'copy-roadmap'
            ? roadmapBrief(projects.get(id), roads.get(id), openWork(id))
            : turnBrief(game, projects, tasks, survey, (id) => light.get(id)?.stance || 'sovereign', signals)
      const name = { copy: 'Task brief', 'copy-roadmap': 'Roadmap brief', 'copy-plan': 'Turn brief' }[a]
      try {
        await navigator.clipboard.writeText(content)
        notify(name + ' copied')
      } catch {
        state.copyFallback = { name, content }
        go('copy')
      }
      return
    }
    case 'focus': {
      if (!t || !active(t) || t.status === 'blocked') return
      if (game.timer && game.timer.id !== id)
        return notify('Finish or stop your current focus session first.')
      const mins = G.focusMinutes(game)
      G.remember(game, t)
      game.timer = { id, until: Date.now() + mins * 60 * 1000, duration: mins }
      G.change(game, t, { status: 'doing' })
      sound.play('focusStart')
      return update(state.page === 'world' ? 'map' : 'show')
    }
    case 'focus-len': {
      const mins = +id
      if (!G.FOCUS_PRESETS.includes(mins)) return
      game.focusMin = mins
      if (game.timer) {
        game.timer = { ...game.timer, until: Date.now() + mins * 60 * 1000, duration: mins }
      }
      sound.play('tick', { done: true })
      save()
      renderWorld()
      town?.refresh(tasks, projects)
      return
    }
    case 'stop':
      game.timer = null
      return update()
    case 'advance':
      if (!advance(game)) return
      sound.play('wonder', { goldenAge: true })
      save()
      renderWorld()
      return go('age', '', true)
    case 'embark':
      if (!embark(game)) return
      state.sea = true
      state.athenaeum = false
      sound.play('sea')
      update('map')
      shipCenter()
      return notify(lapName(voyage(game).lap) + ' begins. The mist closes behind you.')
    case 'sync':
      return sync([id])
    case 'sync-azure':
      return sync(azureProjectIds(inventory))
    case 'rescan':
      return sync([])
    case 'sync-all':
      return sync(slots().filter((x) => projects.get(x)?.repo || projects.get(x)?.host?.work))
    case 'export':
      return download(false)
    case 'csv':
      return download(true)
    case 'reload':
      return location.reload()
    case 'retry':
      return save()
    default:
      if (a === 'city' && G.isEstate(game, id, correspondents)) return go('estate', id)
      if (a === 'city') sound.play('city')
      go(a, id)
  }
}
document.addEventListener('click', (e) => {
  const dailyOpt = e.target.closest('#dailyAgentOptions')
  if (dailyOpt) {
    const disputeBtn = e.target.closest('[data-daily-dispute]')
    if (disputeBtn) {
      dailyAgentDisputing = disputeBtn.dataset.dailyDispute
      renderDailyAgentSettings()
      $('#dailyAgentOptions .dailyDisputeForm input[name="note"]')?.focus()
      return
    }
    if (e.target.closest('[data-daily-dispute-cancel]')) {
      const prev = dailyAgentDisputing
      dailyAgentDisputing = ''
      renderDailyAgentSettings()
      if (prev) $(`#dailyAgentOptions [data-daily-dispute="${CSS.escape(prev)}"]`)?.focus()
      return
    }
    const restoreBtn = e.target.closest('[data-daily-restore]')
    if (restoreBtn) {
      const targetId = restoreBtn.dataset.dailyRestore
      dailyAgentDisputing = ''
      if (restoreRepairLink(game, targetId)) {
        save()
        renderWorld()
        renderDailyAgentSettings()
        $(`#dailyAgentOptions [data-daily-dispute="${CSS.escape(targetId)}"]`)?.focus()
        notify('Repair link dispute cleared.')
      }
      return
    }
  }
  const issue = e.target.closest('[data-fill-issue]')
  if (issue) {
    const found = fills.draft(issue.dataset.fillIssue)
    if (!found) return
    Fill.setAside(game, found.project, found.draft, 'issue')
    save()
    // Let the link open before its card changes.
    return void setTimeout(() => showFill(`#draft-${found.draft.id}`))
  }
  const el = e.target.closest('[data-act]')
  if (el && !el.disabled) handle(el.dataset.act, el.dataset.id, el)
  else if (e.target === dialog) dismissModal()
})
const highlightSupply = (cityId) => {
  for (const path of document.querySelectorAll('.lines .supplyLine')) {
    const hit = !!cityId && (path.dataset.from === cityId || path.dataset.to === cityId)
    path.classList.toggle('active', hit)
  }
}
document.addEventListener('pointerover', (e) => {
  const city = e.target.closest?.('.city [data-id]')
  if (city) highlightSupply(city.dataset.id)
})
document.addEventListener('pointerout', (e) => {
  const city = e.target.closest?.('.city')
  if (city && !city.contains(e.relatedTarget)) highlightSupply('')
})
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  if (dailyAgentDisputing && state.page === 'settings') {
    const prev = dailyAgentDisputing
    dailyAgentDisputing = ''
    renderDailyAgentSettings()
    $(`#dailyAgentOptions [data-daily-dispute="${CSS.escape(prev)}"]`)?.focus()
    return
  }
  if (state.page === 'town' && town?.dismiss?.()) return
  back()
})
dialog.addEventListener('keydown', (e) => {
  if (
    e.key === 'Escape' &&
    dailyAgentDisputing &&
    e.target.closest?.('#dailyAgentOptions .dailyDisputeForm')
  ) {
    e.preventDefault()
    e.stopPropagation()
    const prev = dailyAgentDisputing
    dailyAgentDisputing = ''
    renderDailyAgentSettings()
    $(`#dailyAgentOptions [data-daily-dispute="${CSS.escape(prev)}"]`)?.focus()
  }
})
// A second Escape can close the dialog without asking. Follow it to the map.
dialog.addEventListener('close', () => {
  if (!dialog.open && state.page !== 'world') go('world')
})
dialog.addEventListener('toggle', (e) => {
  // Choosing something redraws this page, so remember which parts are open.
  const fold = weigh && state.page === 'weigh' && e.target.dataset?.fold
  if (fold) weigh.open[e.target.open ? 'add' : 'delete'](fold)
}, true)
dialog.addEventListener('input', (e) => {
  if ('fillAnswer' in e.target.dataset) fillAnswers[state.id] = e.target.value
  const draft = e.target.closest('[data-form="fill-edit"]')
  if (draft) fillEditing[draft.dataset.id] = Object.fromEntries(new FormData(draft))
  if (e.target.dataset.weigh === 'aim') weighAim(e.target)
  if (e.target.id === 'note' && state.page === 'review') keepNote()
  if (e.target.id === 'findMember') {
    const query = e.target.value.trim().toLowerCase()
    for (const label of dialog.querySelectorAll('.memberList label')) {
      label.hidden = !label.textContent.toLowerCase().includes(query)
    }
  }
  if (e.target.id === 'search') {
    state.query = e.target.value
    results()
  }
})
whenNamed(dialog, nameOnMap)
dialog.addEventListener('change', (e) => {
  const el = e.target
  if (el.closest('#themes')) {
    choose(curator, el)
    return drawThemes()
  }
  if (el.matches('#agentOptions [data-backend]')) {
    rememberBackend(el.value)
    const box = $('#agentOptions')
    if (box?.isConnected && sessionBackends) {
      box.innerHTML = agentOptions(sessionBackends, el.value)
      box.querySelector('[data-backend]')?.focus({ preventScroll: true })
    }
    return notify(preferredBackend() === el.value ? 'Default destination saved in this browser.' : 'Browser storage unavailable.')
  }
  if (el.hasAttribute('data-map-name')) return nameOnMap(el)
  if (el.hasAttribute('data-calling')) return chooseCalling(el.dataset.calling, el.value)
  if (el.dataset.weigh) return weighChoice(el)
  if ('fillModel' in el.dataset) return void (fillModel = el.value)
  if ('bearingWhen' in el.dataset || 'bearingAim' in el.dataset) {
    const now = tidyBearing(game.bearing) || tidyBearing({})
    if ('bearingAim' in el.dataset) now.aim = el.value
    // Nothing runs by itself until the player has seen what it would send.
    else if (el.value === 'morning' && !agreedList(game)) {
      el.value = 'asked'
      weigh = null
      return go('weigh', 'daily')
    } else now.when = el.value
    game.bearing = tidyBearing(now)
    save()
    return notify('bearingAim' in el.dataset
      ? now.aim ? 'The next bearing will aim for that.' : 'The next bearing has no aim to go by.'
      : now.when === 'morning' ? 'Claude Opus will have a bearing ready before you arrive each morning.' : 'An agent weighs your tasks only when you ask.')
  }
  if (['drafterWhen', 'drafterModel', 'draftModel'].some((name) => name in el.dataset)) {
    const now = tidyDrafter(game.drafter) || { when: 'asked', model: MODELS[0][0] }
    const model = el.value.trim()
    if ('drafterWhen' in el.dataset) now.when = el.value
    else if (!model) now.model = MODELS.some(([id]) => id === now.model) ? now.model : MODELS[0][0]
    else if (validModel(model)) now.model = model
    else {
      renderDraftSettings()
      return notify('Model IDs may use letters, digits, ., _, :, /, and -.')
    }
    game.drafter = tidyDrafter(now)
    save()
    renderDraftSettings()
    const again = Object.keys(el.dataset)[0].replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
    $(`#draftOptions [data-${again}]`)?.focus({ preventScroll: true })
    return notify('drafterWhen' in el.dataset
      ? now.when === 'morning' ? 'Meridian drafts the day’s builds when you open it.' : 'Meridian drafts a brief only when you ask.'
      : modelName(now.model) + ' writes your briefs.')
  }
  if (el.hasAttribute('data-daily-backend')) {
    const cfg = tidyDailyAgent(game.dailyAgent)
    game.dailyAgent = { ...cfg, backend: el.value }
    dailyAgentError = ''
    save()
    renderDailyAgentSettings()
    $('#dailyAgentOptions [data-daily-backend]')?.focus({ preventScroll: true })
    return notify('Daily agent runner updated.')
  }
  if (el.hasAttribute('data-daily-model')) {
    const raw = el.value.trim()
    const clean = tidyDailyAgent({ ...game.dailyAgent, model: raw })
    if (raw && !clean.model) {
      el.value = game.dailyAgent?.model || ''
      return notify('Model IDs may use letters, digits, ., _, :, /, and -.')
    }
    game.dailyAgent = clean
    save()
    return notify(clean.model ? 'Daily agent model override saved.' : 'Using default daily agent model.')
  }
  if (el.hasAttribute('data-advisor-backend')) {
    game.advisor = { ...tidyAdvisor(game.advisor), backend: el.value }
    save()
    renderAdvisorSettings()
    return notify('Advisor agent updated.')
  }
  if (el.hasAttribute('data-advisor-model')) {
    const raw = el.value.trim()
    const clean = tidyAdvisor({ ...game.advisor, model: raw })
    if (raw && !clean.model) {
      el.value = game.advisor?.model || ''
      return notify('Model IDs may use letters, digits, ., _, :, /, and -.')
    }
    game.advisor = clean
    save()
    return notify(clean.model ? 'Advisor model override saved.' : 'Using default advisor model.')
  }
  if (el.hasAttribute('data-play-report-week')) {
    state.playReportWeek = el.value
    return show()
  }
  if (el.matches('.layoutConsent input')) {
    $('[data-act="layout-apply"]').disabled = !el.checked
    return
  }
  if (el.hasAttribute('data-choice')) return switchChoice(dialog, el, comparisonWorld())
  if (el.dataset.task) {
    const t = tasks.get(el.dataset.task)
    if (!t) return
    const { checked } = el
    G.tick(game, t, el.dataset.tick, checked)
    save()
    const updated = tasks.get(el.dataset.task)
    sound.play('tick', { done: checked, allDone: checked && listed(updated).every((c) => c.done) })
    if (state.page !== 'task') return
    // The words above the list follow the tick. Stay where the player ticked it.
    const pos = $('.content').scrollTop
    const { tick } = el.dataset
    show()
    $('.content').scrollTop = pos
    dialog.querySelector(`[data-tick="${CSS.escape(tick)}"]`)?.focus({ preventScroll: true })
  } else if (el.dataset.rhythm) {
    ;(game.rhythms ||= {})[el.dataset.rhythm] = el.value
    recalculate()
    reckon(true)
    applyKnowledgeErrands(game, correspondents, Date.now(), tasks)
    save()
    renderWorld()
    show()
  } else if (el.dataset.stance) {
    if (['sovereign', 'allied', 'foreign'].includes(el.value)) {
      ;(game.stances ||= {})[el.dataset.stance.toLowerCase()] = el.value
      recalculate()
      reckon(true)
      save()
      show()
    }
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
  if (el.hasAttribute('data-daily-dispute-form')) {
    const targetId = el.dataset.dailyDisputeForm
    const note = new FormData(el).get('note') || ''
    dailyAgentDisputing = ''
    if (disputeRepair(targetId, String(note))) {
      renderDailyAgentSettings()
      $(`#dailyAgentOptions [data-daily-restore="${CSS.escape(targetId)}"]`)?.focus()
    }
    return
  }
  const data = Object.fromEntries(new FormData(el))
  if (el.dataset.form === 'connection') return editConnection(el, data)
  if (el.dataset.form === 'fill-edit') {
    const title = data.title.trim()
    if (!title) return notify('Please enter a task title.')
    const done = data.done.split('\n').map((x) => x.trim()).filter(Boolean)
    fills.edit(id, { title, why: data.why.trim(), done })
    delete fillEditing[id]
    return showFill(`#draft-${id}`)
  }
  if (el.dataset.form === 'azure-city') {
    const city = String(data.city || '').trim()
    if (!city || !projects.has(city) || !chooseCity(game, id, city))
      return notify('Choose a valid city for this work item.')
    sound.play('plan')
    update()
    return notify('Assigned to ' + projectLabel(city) + '.')
  }
  if (el.dataset.form === 'azure-teams') {
    const fd = new FormData(el)
    const scopes = [...new Set((inventory.azure?.teams || []).map((t) => t.scope).filter(Boolean))]
    setTeamChoices(game, scopes, fd.getAll('team').map(String))
    save()
    saved().then(() => sync(azureProjectIds(inventory)))
    return
  }
  if (el.dataset.form === 'azure-add-unassigned') {
    const item = (inventory.azure?.unassigned || []).find((u) => u.id === id)
    const city = String(data.city || item?.project || '').trim()
    if (!item || !city || !projects.has(city)) return notify('Choose a city first.')
    if (!item.project || item.project !== city) chooseCity(game, item.id, city)
    const localCopy = { ...item, project: city, unassigned: true }
    delete localCopy.candidates
    G.remember(game, localCopy)
    recalculate()
    const fresh = tasks.get(item.id)
    if (!fresh) return
    if (fresh.status === 'blocked') {
      save()
      renderWorld()
      show()
      return notify('Saved in Meridian (currently blocked). Open in Azure DevOps to assign.')
    }
    if (game.plan.length >= planLimit(game)) {
      save()
      return go('swap', fresh.id)
    }
    if (G.plan(game, fresh)) {
      sound.play('plan')
      update()
      return notify('Added to turn ' + game.turn + ' (local only — open in Azure DevOps to assign).')
    }
    update()
    return
  }
  if (el.dataset.form === 'dispatch') {
    const logged = logDispatch(game, data)
    if (!logged) return notify('Please enter a title or summary.')
    advanceBreakthroughs({ sparkKinds: ['writing'], announce: false })
    sound.play('plan')
    update('back')
    return notify(
      'Dispatch logged' + (logged.gold ? ' · +' + logged.gold + ' gold' : ''),
      '',
      null,
      remark('dispatch', true),
    )
  }
  if (el.dataset.form === 'new-league') {
    const fd = new FormData(el)
    const name = String(fd.get('name') || '').trim()
    const members = fd.getAll('members').map(String)
    return createLeagues([{ name, members, key: id }])
  }
  if (el.dataset.form === 'new-project') {
    const key = 'personal:' + crypto.randomUUID()
    if (!data.name.trim()) return notify('Please enter a project name.')
    const isStudy = id === 'study' || id.startsWith('study:')
    game.custom.push({
      id: key,
      name: data.name.trim(),
      goal: data.goal.trim(),
      group: 'Personal',
      ...(isStudy ? { study: true } : {}),
      founded: Date.now(),
    })
    if (isStudy) {
      if (id.startsWith('study:')) pinEstate(game, key, Number(id.slice(6)))
      else ensureAthenaeumPins(game, estatesOf(game, correspondents), correspondents)
      save()
      switchAthenaeum(true)
      go('estate', key)
      return go('new', key)
    }
    save()
    renderWorld()
    // The opening lets a new player choose the ground before there is a project.
    if (id !== '' && !slots()[+id]) move(key, +id)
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
  const swap = planned && game.plan.length >= planLimit(game) && task.status !== 'blocked'
  if (planned && !swap) G.plan(game, task)
  sound.play('plan')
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
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault()
      if (!e.repeat) $('#result .taskrow')?.querySelector('[data-act="dispatch"]')?.click()
      return
    }
    e.preventDefault()
    return $('#result :is([data-act="athenaeum"],[data-act="estate"],[data-act="city"],[data-act="settle"],[data-act="task"])')?.click()
  }
  if (game && !dialog.open && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    usage?.tap('tasks')
    return go('tasks')
  }
  if (
    !game ||
    opening ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) ||
    dialog.open
  )
    return
  if (e.key === 'Escape' && activeIntro && introEl && !introEl.hidden && (!state.sea || introEl.contains(e.target))) {
    e.preventDefault()
    return handle('intro-next', activeIntro)
  }
  if (e.key === 'Enter' && e.target === document.body && !state.sea) {
    e.preventDefault()
    return $('.endturn')?.click()
  }
  const commands = {
    n: 'new',
    e: state.sea ? 'world' : 'explore',
    Escape: state.sea ? 'world' : '',
    '/': 'tasks',
    b: 'build',
    k: 'breakthroughs',
    m: 'morning',
    '?': 'guide',
    ArrowRight: state.sea ? 'chart' : 'next',
    ArrowLeft: state.sea ? 'chart' : 'prev',
    '+': 'zoomIn',
    '-': 'zoomOut',
    0: 'home',
  }
  if (commands[e.key]) {
    e.preventDefault()
    usage?.tap(commands[e.key])
    handle(commands[e.key], '')
  }
})
document.addEventListener('fullscreenchange', () => renderWorld())
// Play the opening over the map it is about to become. A new game sees it once.
// Later it is in the guide and at #prologue.
const PROLOGUE = 'meridian.prologue.1'
const unseen = () => {
  // The survey can save a new game before anyone has played it.
  if (game.turn > 1 || game.history.length || game.built.length) return false
  try {
    return !localStorage.getItem(PROLOGUE)
  } catch {
    return false
  }
}
async function playPrologue(first = false) {
  if (opening) return
  if (dialog.open) go('world')
  if (state.sea || state.athenaeum) switchSea(false)
  if (!first) trackPartOpened('prologue')
  hush()
  hideIntro()
  dismissNotice()
  const from = game.region
  opening = { loud: false }
  // The chart is the Crownlands, so that is where it has to land.
  game.region = 0
  renderWorld(false)
  home()
  document.body.classList.add('inPrologue')
  const pinned = new Set(slots())
  // Count what the map draws, so nothing changes size when the sheet lifts.
  const raised = new Map(snapshot(game).projects.map((p) => [p.project, p.completions.length]))
  const choice = await createPrologue({
    cities: game.pins[0].map((id, n) => ({
      id: projects.has(id) ? id : '',
      name: projects.get(id)?.name,
      tint: (id && cityProfile(game, id).color) || colors[n],
    })),
    ideas: [...projects.values()].filter((p) => !pinned.has(p.id) || game.pins.slice(1).flat().includes(p.id)).map((p) => p.name),
    deeds: (id) => raised.get(id) || 0,
    sound,
    stage,
    tracks: musicTracks,
    marks: anthem,
    music: game.music !== false,
    // A phone shows part of the map. Make it the part that was picked.
    onChoose: (slot) => center(G.maps[0].sites[slot]),
    onSound(loud) {
      // The first choice is the setting. A repeat performance only borrows it.
      if (first && loud !== game.sound) {
        game.sound = loud
        store()
      }
      opening.loud = loud
      syncAudio()
      if (loud) sound.unlock()
    },
  }).play()
  opening = null
  document.body.classList.remove('inPrologue')
  try {
    localStorage.setItem(PROLOGUE, 'seen')
    localStorage.setItem('meridian.hello.1', (greeted = G.today()))
  } catch {}
  if (location.hash === '#prologue') history.replaceState(null, '', location.pathname + location.search)
  if (choice == null && !first) game.region = from
  renderWorld()
  const skipped = choice == null
  if (skipped && !first) return
  const placed = !skipped && choice >= 0
  const id = placed ? game.pins[0][choice] : ''
  if (placed && projects.has(id) && game.reveal && !game.reveal.all && game.reveal.starter !== id) {
    game.reveal.starter = id
    store(true)
    renderWorld(false)
  }
  if (placed && !projects.has(id)) return go(projects.size ? 'choose' : 'new-project', choice)
  const next = id && openWork(id).find((t) => t.status !== 'blocked' && !t.missing && !buildHold(t))
  speak(D.firstStep(id && { id, name: projectName(id), built: deeds(id) }, next && { id: next.id, title: short(next) }), 26000)
  fx.cheerFox()
}
async function openLinkedBrief() {
  const hash = location.hash
  const page = state.page
  const id = state.id
  const pending = await request('pending').catch(() => null)
  if (location.hash !== hash || state.page !== page || state.id !== id) return
  const task = pending && linkedBrief(hash, { projects, tasks, game }, pending.tasks)
  if (task) go('dispatch', task.id, true)
  else notify(pending ? 'This quest is no longer available. Refresh the quest board.'
    : 'Could not check assignments. Reopen the quest when Meridian is running.')
}
async function start() {
  try {
    const [data, saved, activity, sigs, corr, packsPayload] = await Promise.all([
      api('inventory'),
      api('save'),
      api('activity').catch(() => null),
      api('signals').catch(() => null),
      api('correspondents').catch(() => null),
      api('story-packs').catch(() => null),
    ])
    if (packsPayload) {
      btPackFolder = packsPayload.folder || '.private/story-packs'
      const merged = mergeStoryPacks(packsPayload.packs || [], baseBreakthroughs)
      btCatalog = merged
      btPackProblems = [
        ...(packsPayload.problems || []),
        ...(merged.rejectedPacks || []).map((p) => ({ file: p.id || p.title, errors: p.errors })),
      ]
    }
    inventory = data
    game = saved.game ? G.migrate(saved.game, data) : G.initial(data)
    version = saved.version
    if (activity) watch = activity
    else watch.errors = ['Unavailable']
    if (sigs) signals = sigs
    else signals.errors = ['Unavailable']
    let startupStudies = []
    if (corr) {
      correspondents = corr
      startupStudies = applyAthenaeum(game, correspondents)
    }
    syncAudio()
    visits = homecoming(game, watch.viewer)
    collect(true)
    G.roll(game)
    const startupSparkKinds = startupStudies
      .filter((e) => e.kind === 'complete')
      .flatMap((e) => ['writing', ...sparkKindsForTask(null, e)])
    if (advanceBreakthroughs({ sparkKinds: startupSparkKinds, announce: false }).changed) store(true)
    recalculate()
    if (correspondents && !correspondents.errors?.length) {
      const { cleared, changed } = applyKnowledgeErrands(game, correspondents, Date.now(), tasks)
      const errandSparks = (cleared || []).flatMap((e) => ['writing', ...sparkKindsForTask(null, e)])
      const btErrand = errandSparks.length
        ? advanceBreakthroughs({ sparkKinds: errandSparks, announce: false }).changed
        : false
      if (changed || btErrand) {
        recalculate()
        store(true)
      }
    }
    camera(stage)
    bindWorldToys({
      stage,
      getGame: () => game,
      getState: () => state,
      sound,
      deeds,
    })
    if (new URLSearchParams(location.search).has('coords')) {
      stage.addEventListener('click', (e) => {
        if (e.target.closest('button')) return
        const r = stage.getBoundingClientRect()
        const x = +(((e.clientX - r.left) / r.width) * 100).toFixed(1)
        const y = +(((e.clientY - r.top) / r.height) * 100).toFixed(1)
        const text = `[${x}, ${y}]`
        navigator.clipboard?.writeText?.(text).catch?.(() => {})
        notify(`Map coords ${text} · atmo [${(x / 100).toFixed(2)}, ${(y / 100).toFixed(2)}]`)
      })
    }
    const realm = linkedRealm(location.hash)
    const dest = linkedDestination(location.hash)
    const city = linkedCity(location.hash, projects)
    const briefLink = location.hash.startsWith('#brief/')
    let startupRevealed = syncReveals().length > 0
    if (dest) {
      for (const part of dest.parts) {
        if (revealPart(game, part)) startupRevealed = true
      }
    }
    if (briefLink && revealPart(game, 'sessions')) startupRevealed = true
    if (city !== null) {
      for (const part of partsForAction('town', city, {
        starter: currentStarter(),
        isEstate: !!(city && G.isEstate(game, city, correspondents)),
      })) {
        if (revealPart(game, part)) startupRevealed = true
      }
    }
    if (startupRevealed) store(true)
    state.athenaeum = realm === 'athenaeum'
    state.sea = location.hash === '#explore' || !!(realm && realm !== 'athenaeum' && history.state?.sea)
    const modalHash = !!dest?.page
    renderWorld(!(realm && realm !== 'athenaeum') && city === null && !briefLink && !modalHash)
    if (location.hash === '#prologue') playPrologue()
    else if (!location.hash && unseen()) playPrologue(true)
    if (realm && realm !== 'athenaeum') go(realm)
    else if (city !== null) go('town', city)
    else if (briefLink) openLinkedBrief()
    else if (dest?.page === 'route-list') {
      state.routes = true
      renderWorld(false)
      go('route-list')
    } else if (dest?.page) go(dest.page)
    // Let other news finish first, but don't leave the open land unexplained.
    const opened = Date.now()
    const welcome = () => {
      // The first survey usually brings news of its own.
      const early = !survey && Date.now() - opened < 15000
      if (early || opening || dialog.open || state.sea || document.hidden || $('#notice.visible') || document.body.classList.contains('ceremony'))
        return setTimeout(welcome, 2000)
      const news = firstSight(game)
      if (news) notify(news.text, button('growth', 'Watch ' + esc(projectName(news.id)) + ' rise', 'small', news.id))
    }
    setTimeout(welcome, 1500)
    setTimeout(greet, 5000)
    nextPoll = setTimeout(() => poll(), watch.running ? 2500 : 20000)
    wake()
    bearings.pull()
    patrol()
    let away = null
    const leave = () => {
      away ??= Date.now()
      if (holding) holdMorning()
      morningClock.pause()
    }
    const returnToGame = () => {
      if (document.hidden) return
      syncMorningClock()
      if (away && Date.now() - away > 60000) {
        visits.begin()
        renderWorld()
        setTimeout(greet, 5000)
      }
      away = null
      wake()
      if (!dialog.open) visits.remember(game)
      scheduleIntro()
      poll()
      patrol()
      if (settled()) rescanNotes({ announce: true, refreshView: true })
    }
    window.addEventListener('blur', leave)
    window.addEventListener('focus', returnToGame)
    document.addEventListener('visibilitychange', () => (document.hidden ? leave() : returnToGame()))
    window.addEventListener('hashchange', (event) => {
      const id = linkedCity(location.hash, projects)
      const realm = linkedRealm(location.hash)
      const dest = linkedDestination(location.hash)
      const leaving = returningFromRealm(state, location.hash)
      if (leaving && linkedRealm(new URL(event.oldURL).hash) === leaving.page) {
        state.stack.length = leaving.depth
        return restorePanel(leaving.page)
      }
      if (realm === 'athenaeum') switchAthenaeum(true)
      else if (realm) go(realm)
      else if (id !== null) go('town', id, true)
      else if (location.hash === '#prologue') playPrologue()
      else if (location.hash.startsWith('#brief/')) {
        if (revealPart(game, 'sessions')) store(true)
        openLinkedBrief()
      } else if (dest?.page === 'route-list') {
        if (revealPart(game, 'routes')) store(true)
        state.routes = true
        renderWorld(false)
        go('route-list', '', true)
      } else if (dest?.page) {
        go(dest.page, '', true)
      } else switchSea(location.hash === '#explore')
    })
  } catch (err) {
    usage?.failed('load')
    console.error(err)
    $('#hud').innerHTML =
      `<div class="loading frame" role="alert"><h1>Meridian couldn’t open your realm</h1><p>${esc(err.message)}</p>${button('reload', i('repeat', 16) + 'Try again', 'gold')}</div>`
  }
}
start()
