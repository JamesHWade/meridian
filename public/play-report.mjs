// Private weekly play report stored solely on the player's computer.
//
// Off by default. Turning it off deletes all stored counts immediately.
// Only coarse weekly counts enter the save and exported report:
// - days worked
// - mornings finished
// - time per morning (coarse duration buckets, never exact clock timestamps)
// - decrees chosen (by allowlisted decree id/name)
// - verdicts given (by allowlisted verdict type, never teammate or identifying details)
// - parts of the game opened (by allowlisted screen/destination key)
//
// Project names/IDs, repository names, task titles/IDs, person names, file
// paths, and exact times are strictly excluded.

import { dayOf, isDay } from './calendar.mjs'
import { decrees } from './decrees.mjs'
import { button, esc } from './dom.mjs'
import { icon as i } from './icons.mjs'

export const REPORT_FORMAT = 'meridian-weekly-play-report'
export const REPORT_VERSION = 1
export const MAX_WEEKS = 52

export const MORNING_BUCKETS = [
  { id: 'under1m', label: 'Under 1 min', maxMs: 60_000 },
  { id: '1to3m', label: '1–3 min', maxMs: 180_000 },
  { id: '3to5m', label: '3–5 min', maxMs: 300_000 },
  { id: '5to10m', label: '5–10 min', maxMs: 600_000 },
  { id: 'over10m', label: '10+ min', maxMs: Infinity },
]
const BUCKET_IDS = new Set(MORNING_BUCKETS.map((b) => b.id))
const BUCKET_LABELS = Object.fromEntries(MORNING_BUCKETS.map((b) => [b.id, b.label]))

export const VERDICT_TYPES = {
  batch_accept: 'Batch accepted',
  batch_problem: 'Batch · found a problem',
  roadmap_compelling: 'Roadmap compelling',
  roadmap_not_yet: 'Roadmap not yet',
}

export const GAME_PARTS = {
  morning_report: 'Morning report',
  council: 'Council',
  morning_plan: 'Plan the day',
  close_day: 'Close the day',
  review_desk: 'Review desk',
  morning_dispatch: 'Morning dispatch',
  sessions: 'Sessions',
  tasks: 'Tasks',
  turn_plan: 'Turn plan',
  projects: 'Projects',
  city_panel: 'City panel',
  city_streets: 'City streets',
  atlas: 'World atlas',
  routes: 'Project routes',
  campaigns: 'Campaigns',
  leagues: 'Leagues',
  wonders: 'Build wonders',
  breakthroughs: 'Hall of Breakthroughs',
  explore: 'The Veiled Sea',
  athenaeum: 'The Athenaeum',
  foreign: 'Foreign Shores',
  chronicle: 'Chronicle',
  advisor: 'Advisor pass',
  settings: 'Settings',
  guide: 'How to play',
}

const SCREEN_TO_PART = {
  report: 'morning_report',
  morning_report: 'morning_report',
  council: 'council',
  day: 'morning_plan',
  bearing: 'morning_plan',
  weigh: 'morning_plan',
  morning_plan: 'morning_plan',
  review: 'close_day',
  close_day: 'close_day',
  desk: 'review_desk',
  review_desk: 'review_desk',
  morning: 'morning_dispatch',
  together: 'morning_dispatch',
  morning_dispatch: 'morning_dispatch',
  sessions: 'sessions',
  dispatch: 'sessions',
  cleanup: 'sessions',
  roadmap: 'sessions',
  envoy: 'sessions',
  follow: 'sessions',
  charter: 'sessions',
  'charter-pick': 'sessions',
  critique: 'sessions',
  tasks: 'tasks',
  pick: 'tasks',
  task: 'tasks',
  edit: 'tasks',
  new: 'tasks',
  released: 'tasks',
  drafted: 'tasks',
  finish: 'tasks',
  'edit-plan': 'turn_plan',
  swap: 'turn_plan',
  compare: 'turn_plan',
  turn_plan: 'turn_plan',
  projects: 'projects',
  choose: 'projects',
  'new-project': 'projects',
  city: 'city_panel',
  'dispatch-form': 'city_panel',
  city_panel: 'city_panel',
  town: 'city_streets',
  city_streets: 'city_streets',
  regions: 'atlas',
  pin: 'atlas',
  layout: 'atlas',
  atlas: 'atlas',
  'route-list': 'routes',
  routes: 'routes',
  campaigns: 'campaigns',
  campaign: 'campaigns',
  triumph: 'campaigns',
  leagues: 'leagues',
  league: 'leagues',
  'new-league': 'leagues',
  build: 'wonders',
  age: 'wonders',
  wonders: 'wonders',
  breakthroughs: 'breakthroughs',
  'breakthrough-story': 'breakthroughs',
  explore: 'explore',
  chart: 'explore',
  island: 'explore',
  bottle: 'explore',
  athenaeum: 'athenaeum',
  estate: 'athenaeum',
  estates: 'athenaeum',
  'choose-estate': 'athenaeum',
  'pin-estate': 'athenaeum',
  foreign: 'foreign',
  chronicle: 'chronicle',
  growth: 'chronicle',
  advisor: 'advisor',
  settings: 'settings',
  connections: 'settings',
  guide: 'guide',
  prologue: 'guide',
}

const MAX_COUNT = 1_000_000
const safeInt = (value) =>
  Number.isSafeInteger(value) && value >= 0 ? Math.min(value, MAX_COUNT) : 0

const isKnownDecree = (id) => typeof id === 'string' && Object.hasOwn(decrees, id)
const isKnownVerdict = (type) => typeof type === 'string' && Object.hasOwn(VERDICT_TYPES, type)
const isKnownPart = (part) => typeof part === 'string' && Object.hasOwn(GAME_PARTS, part)

export function partForScreen(screen) {
  return typeof screen === 'string' && Object.hasOwn(SCREEN_TO_PART, screen)
    ? SCREEN_TO_PART[screen]
    : ''
}

// Convert a Meridian day (YYYY-MM-DD) into its Monday week key and 0..6 weekday index.
export function weekOf(day = dayOf()) {
  if (!isDay(day)) return null
  const [year, month, date] = day.split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, date))
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== date
  )
    return null
  const dayIndex = (utc.getUTCDay() + 6) % 7 // 0 = Monday .. 6 = Sunday
  const monday = new Date(Date.UTC(year, month - 1, date - dayIndex))
  return { week: monday.toISOString().slice(0, 10), dayIndex }
}

export function weekRange(week) {
  const info = weekOf(week)
  if (!info) return null
  const [year, month, date] = info.week.split('-').map(Number)
  const sunday = new Date(Date.UTC(year, month - 1, date + 6))
  return { start: info.week, end: sunday.toISOString().slice(0, 10) }
}

export function bucketForDuration(ms) {
  const clamped = Number.isFinite(ms) && ms > 0 ? ms : 0
  for (const bucket of MORNING_BUCKETS) {
    if (clamped < bucket.maxMs) return bucket.id
  }
  return 'over10m'
}

export function emptyBuckets() {
  return Object.fromEntries(MORNING_BUCKETS.map((b) => [b.id, 0]))
}

export function emptyWeek() {
  return {
    workDays: [],
    mornings: 0,
    morningDays: [],
    morningBuckets: emptyBuckets(),
    decrees: {},
    verdicts: {},
    opened: {},
  }
}

function tidyDayIndices(raw) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  for (const n of raw) {
    if (Number.isInteger(n) && n >= 0 && n <= 6) seen.add(n)
  }
  return [...seen].sort((a, b) => a - b)
}

function tidyCountMap(raw, allow) {
  const clean = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean
  for (const [key, value] of Object.entries(raw)) {
    if (!allow(key)) continue
    const n = safeInt(value)
    if (n > 0) clean[key] = n
  }
  return clean
}

export function tidyWeek(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyWeek()
  const workDays = tidyDayIndices(raw.workDays)
  const morningDays = tidyDayIndices(raw.morningDays)
  const morningBuckets = emptyBuckets()
  if (raw.morningBuckets && typeof raw.morningBuckets === 'object' && !Array.isArray(raw.morningBuckets)) {
    for (const [key, value] of Object.entries(raw.morningBuckets)) {
      if (BUCKET_IDS.has(key)) morningBuckets[key] = safeInt(value)
    }
  }
  const bucketTotal = Object.values(morningBuckets).reduce((sum, n) => sum + n, 0)
  const mornings = Math.max(safeInt(raw.mornings), morningDays.length, bucketTotal)
  return {
    workDays,
    mornings,
    morningDays,
    morningBuckets,
    decrees: tidyCountMap(raw.decrees, isKnownDecree),
    verdicts: tidyCountMap(raw.verdicts, isKnownVerdict),
    opened: tidyCountMap(raw.opened, isKnownPart),
  }
}

function mergeWeeks(a, b) {
  const workDays = [...new Set([...a.workDays, ...b.workDays])].sort((x, y) => x - y)
  const morningDays = [...new Set([...a.morningDays, ...b.morningDays])].sort((x, y) => x - y)
  const morningBuckets = emptyBuckets()
  for (const { id } of MORNING_BUCKETS) {
    morningBuckets[id] = Math.min(MAX_COUNT, (a.morningBuckets[id] || 0) + (b.morningBuckets[id] || 0))
  }
  const addMaps = (left, right, allow) => {
    const out = {}
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      if (!allow(key)) continue
      const sum = Math.min(MAX_COUNT, (left[key] || 0) + (right[key] || 0))
      if (sum > 0) out[key] = sum
    }
    return out
  }
  const bucketTotal = Object.values(morningBuckets).reduce((sum, n) => sum + n, 0)
  return {
    workDays,
    mornings: Math.min(MAX_COUNT, Math.max(a.mornings + b.mornings, morningDays.length, bucketTotal)),
    morningDays,
    morningBuckets,
    decrees: addMaps(a.decrees, b.decrees, isKnownDecree),
    verdicts: addMaps(a.verdicts, b.verdicts, isKnownVerdict),
    opened: addMaps(a.opened, b.opened, isKnownPart),
  }
}

function pruneWeeks(weeks) {
  const keys = Object.keys(weeks).sort()
  if (keys.length <= MAX_WEEKS) return weeks
  const keep = keys.slice(keys.length - MAX_WEEKS)
  return Object.fromEntries(keep.map((k) => [k, weeks[k]]))
}

// Strict sanitizer called by migrate(). Returns null whenever disabled or
// absent so disabled saves never hold stale counts.
export function tidyPlayReport(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.enabled !== true) return null
  const weeks = {}
  if (raw.weeks && typeof raw.weeks === 'object' && !Array.isArray(raw.weeks)) {
    for (const [key, value] of Object.entries(raw.weeks)) {
      const info = weekOf(key)
      if (!info) continue
      const clean = tidyWeek(value)
      weeks[info.week] = weeks[info.week] ? mergeWeeks(weeks[info.week], clean) : clean
    }
  }
  return { enabled: true, weeks: pruneWeeks(weeks) }
}

export const playReportEnabled = (game) => game?.playReport?.enabled === true

export function enablePlayReport(game) {
  if (!game || typeof game !== 'object') return false
  game.playReport = { enabled: true, weeks: {} }
  return true
}

// Turning off immediately deletes all stored counts.
export function disablePlayReport(game) {
  if (!game || typeof game !== 'object') return false
  delete game.playReport
  return true
}

function ensureWeek(game, day) {
  if (!playReportEnabled(game)) return null
  const info = weekOf(day)
  if (!info) return null
  if (!game.playReport.weeks || typeof game.playReport.weeks !== 'object' || Array.isArray(game.playReport.weeks)) {
    game.playReport.weeks = {}
  }
  if (!Object.hasOwn(game.playReport.weeks, info.week)) {
    game.playReport.weeks[info.week] = emptyWeek()
    game.playReport.weeks = pruneWeeks(game.playReport.weeks)
  }
  const bucket = Object.hasOwn(game.playReport.weeks, info.week) ? game.playReport.weeks[info.week] : null
  return bucket ? { bucket, ...info } : null
}

export function recordWorkDay(game, day = dayOf()) {
  const target = ensureWeek(game, day)
  if (!target) return false
  const { bucket, dayIndex } = target
  if (!Array.isArray(bucket.workDays)) bucket.workDays = []
  if (bucket.workDays.includes(dayIndex)) return false
  bucket.workDays.push(dayIndex)
  bucket.workDays.sort((a, b) => a - b)
  return true
}

export function recordMorningFinished(game, durationMs, day = dayOf()) {
  const target = ensureWeek(game, day)
  if (!target) return false
  const { bucket, dayIndex } = target
  if (!Array.isArray(bucket.morningDays)) bucket.morningDays = []
  if (bucket.morningDays.includes(dayIndex)) return false
  bucket.morningDays.push(dayIndex)
  bucket.morningDays.sort((a, b) => a - b)
  bucket.mornings = Math.max(safeInt(bucket.mornings) + 1, bucket.morningDays.length)
  if (!bucket.morningBuckets || typeof bucket.morningBuckets !== 'object') {
    bucket.morningBuckets = emptyBuckets()
  }
  const slot = bucketForDuration(durationMs)
  bucket.morningBuckets[slot] = safeInt(bucket.morningBuckets[slot]) + 1
  return true
}

export function recordDecree(game, decreeId, day = dayOf(), previousDecreeId = '') {
  if (!isKnownDecree(decreeId) || previousDecreeId === decreeId) return false
  const target = ensureWeek(game, day)
  if (!target) return false
  const { bucket } = target
  if (!bucket.decrees || typeof bucket.decrees !== 'object') bucket.decrees = {}
  if (previousDecreeId && isKnownDecree(previousDecreeId)) {
    const prevCount = safeInt(bucket.decrees[previousDecreeId])
    if (prevCount > 1) bucket.decrees[previousDecreeId] = prevCount - 1
    else if (prevCount === 1) delete bucket.decrees[previousDecreeId]
  }
  bucket.decrees[decreeId] = safeInt(bucket.decrees[decreeId]) + 1
  return true
}

export function recordVerdict(game, verdictType, day = dayOf()) {
  if (!isKnownVerdict(verdictType)) return false
  const target = ensureWeek(game, day)
  if (!target) return false
  const { bucket } = target
  if (!bucket.verdicts || typeof bucket.verdicts !== 'object') bucket.verdicts = {}
  bucket.verdicts[verdictType] = safeInt(bucket.verdicts[verdictType]) + 1
  return true
}

export function recordPartOpened(game, screenKey, day = dayOf()) {
  const part = partForScreen(screenKey)
  if (!part) return false
  const target = ensureWeek(game, day)
  if (!target) return false
  const { bucket } = target
  if (!bucket.opened || typeof bucket.opened !== 'object') bucket.opened = {}
  bucket.opened[part] = safeInt(bucket.opened[part]) + 1
  return true
}

// RAM-only morning duration tracker. Never writes timestamps to the save.
export function createMorningClock({ now = () => Date.now() } = {}) {
  let day = ''
  let elapsedMs = 0
  let runningSince = null
  return {
    enter(currentDay) {
      if (!isDay(currentDay)) return
      if (day !== currentDay) {
        day = currentDay
        elapsedMs = 0
        runningSince = now()
      } else if (runningSince === null) {
        runningSince = now()
      }
    },
    pause() {
      if (runningSince !== null) {
        elapsedMs += Math.max(0, now() - runningSince)
        runningSince = null
      }
    },
    finish(currentDay) {
      if (!isDay(currentDay) || day !== currentDay) {
        day = ''
        elapsedMs = 0
        runningSince = null
        return 0
      }
      this.pause()
      const total = elapsedMs
      day = ''
      elapsedMs = 0
      runningSince = null
      return total
    },
    reset() {
      day = ''
      elapsedMs = 0
      runningSince = null
    },
    activeDay() {
      return day
    },
  }
}

function medianBucket(buckets) {
  const total = MORNING_BUCKETS.reduce((sum, b) => sum + safeInt(buckets[b.id]), 0)
  if (!total) return null
  const mid = Math.ceil(total / 2)
  let seen = 0
  for (const b of MORNING_BUCKETS) {
    seen += safeInt(buckets[b.id])
    if (seen >= mid) return b.id
  }
  return null
}

export function availableWeeks(game, currentDay = dayOf()) {
  const current = weekOf(currentDay)?.week
  const saved = playReportEnabled(game) && game.playReport?.weeks && typeof game.playReport.weeks === 'object'
    ? Object.keys(game.playReport.weeks).map((k) => weekOf(k)?.week).filter(Boolean)
    : []
  return [...new Set([...(current ? [current] : []), ...saved])].sort().reverse()
}

export function buildWeeklyReport(game, weekKey = '', currentDay = dayOf()) {
  const resolved = weekOf(weekKey)?.week || weekOf(currentDay)?.week || weekOf(dayOf()).week
  const range = weekRange(resolved)
  const rawWeek = playReportEnabled(game) ? game.playReport?.weeks?.[resolved] : null
  const w = tidyWeek(rawWeek)

  const typicalBucket = medianBucket(w.morningBuckets)
  const withinThreeMinutes = w.morningBuckets.under1m + w.morningBuckets['1to3m']
  const decreesList = Object.entries(w.decrees)
    .map(([id, count]) => ({ id, name: decrees[id]?.name || id, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  const decreesTotal = decreesList.reduce((sum, item) => sum + item.count, 0)

  const verdictsByType = Object.fromEntries(
    Object.keys(VERDICT_TYPES).map((type) => [type, safeInt(w.verdicts[type])]),
  )
  const verdictsTotal = Object.values(verdictsByType).reduce((sum, n) => sum + n, 0)
  const verdictsList = Object.entries(VERDICT_TYPES).map(([type, label]) => ({
    type,
    label,
    count: verdictsByType[type],
  }))

  const partsList = Object.entries(w.opened)
    .map(([part, count]) => ({ part, label: GAME_PARTS[part] || part, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
  const partsTotal = partsList.reduce((sum, item) => sum + item.count, 0)

  return {
    format: REPORT_FORMAT,
    version: REPORT_VERSION,
    week: range.start,
    weekEnd: range.end,
    daysWorked: w.workDays.length,
    morningsFinished: w.mornings,
    timePerMorning: {
      ...w.morningBuckets,
      withinThreeMinutes,
      typicalBucket,
      typicalLabel: typicalBucket ? BUCKET_LABELS[typicalBucket] : 'None yet',
    },
    decreesChosen: {
      total: decreesTotal,
      byId: Object.fromEntries(decreesList.map((d) => [d.id, d.count])),
      items: decreesList,
    },
    verdictsGiven: {
      total: verdictsTotal,
      byType: verdictsByType,
      items: verdictsList,
    },
    partsOpened: {
      total: partsTotal,
      byPart: Object.fromEntries(partsList.map((p) => [p.part, p.count])),
      items: partsList,
    },
    empty:
      w.workDays.length === 0 &&
      w.mornings === 0 &&
      decreesTotal === 0 &&
      verdictsTotal === 0 &&
      partsTotal === 0,
  }
}

export function formatWeeklyReportText(report) {
  const morningLine = report.morningsFinished
    ? `${report.timePerMorning.withinThreeMinutes} of ${report.morningsFinished} within 3 min (typical: ${report.timePerMorning.typicalLabel})`
    : 'None recorded yet'

  const bucketLines = MORNING_BUCKETS.map(
    (b) => `- ${b.label}: ${report.timePerMorning[b.id] || 0}`,
  )
  const decreeLines = report.decreesChosen.items.length
    ? report.decreesChosen.items.map((d) => `- ${d.name} (${d.id}): ${d.count}`)
    : ['- None recorded yet']
  const verdictLines = report.verdictsGiven.items.map((v) => `- ${v.label}: ${v.count}`)
  const partLines = report.partsOpened.items.length
    ? report.partsOpened.items.map((p) => `- ${p.label} (${p.part}): ${p.count}`)
    : ['- None recorded yet']

  return [
    '# Meridian weekly play report',
    '',
    `Week: ${report.week} to ${report.weekEnd}`,
    '',
    '## Summary',
    '',
    `- Days worked: ${report.daysWorked}`,
    `- Mornings finished: ${report.morningsFinished}`,
    `- Time per morning: ${morningLine}`,
    `- Decrees chosen: ${report.decreesChosen.total}`,
    `- Verdicts given: ${report.verdictsGiven.total}`,
    '',
    '## Time per morning',
    '',
    ...bucketLines,
    '',
    '## Decrees chosen',
    '',
    ...decreeLines,
    '',
    '## Verdicts given',
    '',
    ...verdictLines,
    '',
    '## Parts of the game opened',
    '',
    ...partLines,
    '',
    '---',
    'Stored locally on this computer. Leaves out project, repository, task, person and file names, and exact times.',
    '',
  ].join('\n')
}

export function formatWeeklyReportJson(report) {
  const payload = {
    format: report.format,
    version: report.version,
    week: report.week,
    weekEnd: report.weekEnd,
    daysWorked: report.daysWorked,
    morningsFinished: report.morningsFinished,
    timePerMorning: {
      under1m: report.timePerMorning.under1m,
      '1to3m': report.timePerMorning['1to3m'],
      '3to5m': report.timePerMorning['3to5m'],
      '5to10m': report.timePerMorning['5to10m'],
      over10m: report.timePerMorning.over10m,
      withinThreeMinutes: report.timePerMorning.withinThreeMinutes,
      typicalBucket: report.timePerMorning.typicalBucket,
    },
    decreesChosen: report.decreesChosen.byId,
    verdictsGiven: {
      total: report.verdictsGiven.total,
      byType: report.verdictsGiven.byType,
    },
    partsOpened: report.partsOpened.byPart,
  }
  return JSON.stringify(payload, null, 2) + '\n'
}

export function exportWeeklyReport(game, { week = '', format = 'markdown', today = dayOf() } = {}) {
  const fmt = format === 'json' ? 'json' : 'markdown'
  const report = buildWeeklyReport(game, week, today)
  const text = fmt === 'json' ? formatWeeklyReportJson(report) : formatWeeklyReportText(report)
  return {
    report,
    format: fmt,
    text,
    filename: `meridian-play-report-${report.week}.${fmt === 'json' ? 'json' : 'md'}`,
    mime: fmt === 'json' ? 'application/json' : 'text/markdown;charset=utf-8',
  }
}

export function playReportSettingsView(game, { week = '', format = 'markdown', today = dayOf() } = {}) {
  if (!playReportEnabled(game)) {
    return `<div class="playReportSetup">
      <h3>Weekly play report</h3>
      <p>Keep a private weekly summary on this computer to see whether a real week of play matches your plan.</p>
      <p class="subtle">Counts days worked, mornings finished, time per morning in broad ranges, decrees chosen, verdicts given, and parts of the game opened. Leaves out project, repository, task, person and file names, and exact times. Meridian never sends it anywhere.</p>
      <p class="subtle">Off by default. Turning it off immediately deletes all stored counts.</p>
      <div class="row">
        ${button('play-report-toggle', i('scroll', 16) + 'Turn on weekly play report', 'secondary', '', '', 'aria-pressed="false"')}
      </div>
    </div>`
  }

  const weeks = availableWeeks(game, today)
  const selectedWeek = weeks.includes(week) ? week : weeks[0]
  const exported = exportWeeklyReport(game, { week: selectedWeek, format, today })
  const { report, text, format: fmt } = exported

  const weekControl =
    weeks.length > 1
      ? `<label class="playReportWeekPick"><span>Week</span><select data-play-report-week>${weeks
          .map((w) => {
            const range = weekRange(w)
            return `<option value="${esc(w)}" ${w === selectedWeek ? 'selected' : ''}>${esc(range.start)} to ${esc(range.end)}</option>`
          })
          .join('')}</select></label>`
      : `<div class="playReportWeekLabel"><span>Week</span><strong>${esc(report.week)} to ${esc(report.weekEnd)}</strong></div>`

  const morningStat = report.morningsFinished
    ? `${report.timePerMorning.withinThreeMinutes}/${report.morningsFinished} ≤ 3 min`
    : 'None yet'

  return `<div class="playReportSetup">
    <h3>Weekly play report</h3>
    <p>Stored only on this computer. Review the full report below before copying or saving it. Meridian never sends it anywhere.</p>
    <div class="row playReportToggleRow">
      ${button('play-report-toggle', i('cross', 16) + 'Turn off &amp; delete counts', 'secondary', '', '', 'aria-pressed="true"')}
    </div>
    <p class="subtle">Turning this off immediately deletes every stored weekly count.</p>
    <div class="playReportControls">
      ${weekControl}
      <div class="playReportFormat" role="group" aria-label="Report format">
        ${button('play-report-format', 'Markdown (.md)', fmt === 'markdown' ? 'gold' : 'secondary', 'markdown', '', `aria-pressed="${fmt === 'markdown'}"`)}
        ${button('play-report-format', 'JSON (.json)', fmt === 'json' ? 'gold' : 'secondary', 'json', '', `aria-pressed="${fmt === 'json'}"`)}
      </div>
    </div>
    <div class="playReportStats" aria-label="Weekly highlights">
      <div class="playReportStat"><span>Days worked</span><strong>${report.daysWorked}</strong></div>
      <div class="playReportStat"><span>Mornings finished</span><strong>${report.morningsFinished}</strong></div>
      <div class="playReportStat"><span>Time per morning</span><strong>${esc(morningStat)}</strong></div>
      <div class="playReportStat"><span>Verdicts given</span><strong>${report.verdictsGiven.total}</strong></div>
    </div>
    <div class="playReportBox">
      <div class="playReportBoxHead">
        <strong id="playReportLabel">Full report (${fmt === 'json' ? 'JSON' : 'Markdown'})</strong>
        <small>Exact text copied or saved · no project, repo, task, person, or file names, and no exact times</small>
      </div>
      <pre class="playReportPreview" tabindex="0" aria-labelledby="playReportLabel">${esc(text)}</pre>
    </div>
    <div class="row playReportActions">
      ${button('play-report-copy', i('copy', 16) + 'Copy report', 'gold')}
      ${button('play-report-save', i('download', 16) + (fmt === 'json' ? 'Save report (.json)' : 'Save report (.md)'), 'secondary')}
    </div>
  </div>`
}
