// The start of a day: read what the last ones brought, choose a decree, plan.
//
// `game.rise` remembers how far the last report read and which steps are done.
// `read` is the last day it covered and `mark` is how long the history was, so
// anything that turns up later for those days is late news. `was` holds the
// same for the report before, which keeps the latest one readable. A report can
// open before a survey has settled its days. `waiting` holds what it could say
// of each, so the next report tells the rest.

import { answersOnDay } from './answers.mjs'
import { batchDeskId, DAY_VERDICTS, findBatch, verdictsOnDay } from './batches.mjs'
import { dayAfter, dayBefore, dayEnd, daysAfter, weekday } from './calendar.mjs'
import { milestone, planned, site, stageName, vista } from './cities.mjs'
import { decree, decrees, describeDecreeSummary } from './decrees.mjs'
import { dawn, few } from './dialogue.mjs'
import { button, esc } from './dom.mjs'
import { count as plural, leaves, num, signed } from './say.mjs'
import * as G from './game.mjs'
import { icon as i } from './icons.mjs'
import { leftLine } from './left.mjs'
import { activeRepairsOfBatch } from './daily-agent.mjs'
import { tellVerdicts, verdictNews, WAIT_DAYS } from './outcomes.mjs'
import { rules, estateStageFor } from './rules.mjs'
import { fact, partOf } from './bearing.mjs'
import { changes, snapshot } from './visits.mjs'
import { hostNames } from './watch.mjs'
import { face } from './cast.mjs'
import { realms } from './world.mjs'

const Few = (n) => few(n).charAt(0).toUpperCase() + few(n).slice(1)
const list = (names) => (names.length < 2 ? names[0] || '' : names.slice(0, -1).join(', ') + ' and ' + names.at(-1))
// The day in play. It can be ahead of the clock after a flight west.
const today = (game) => G.slotFor(game).day

const sum = (entries) => entries.reduce((total, e) => total + e.gold, 0)
const by = (entries, key) => {
  const groups = new Map()
  for (const e of entries) groups.set(key(e), [...(groups.get(key(e)) || []), e])
  return groups
}

// What each day had paid by now, for the ones no survey has settled yet.
const unsettled = (game, day) =>
  Object.fromEntries(game.history.filter((e) => G.isRecord(e) && e.day < day && e.owed && !e.settled).map((e) => [e.day, [e.gold, e.tribute]]))

// Everything the report has to tell, already grouped. Pass an earlier window to
// read an older report again, with `held` for the days it was still waiting on
// and `told` for the day whose verdicts it read out.
export function news(game, { read, mark, waiting = {} } = game.rise, { day = today(game), end = game.history.length, held = {}, told = '' } = {}) {
  // Later differences have entries of their own, so leave them out of the day's.
  const added = {}
  for (const e of game.history) if (e.kind === 'late') added[e.day] = (added[e.day] || 0) + e.tribute
  const history = game.history.map((e) => {
    if (!G.isRecord(e)) return e
    if (!held[e.day]) return added[e.day] ? { ...e, tribute: e.tribute - added[e.day] } : e
    const [gold, tribute] = held[e.day]
    return { ...e, gold, tribute, owed: true, settled: false }
  })
  const on = (e) => G.dayFor(game, e)
  const known = history.slice(Math.max(0, history.length - end))
  const entries = known.filter((e, n) => on(e) < day && (on(e) > read || n < end - mark))
  const isLate = (e) => on(e) <= read
  const fresh = entries.filter((e) => !isLate(e))
  const caughtUp = history
    .filter((e) => G.isRecord(e) && waiting[e.day])
    .map((e) => ({ kind: 'late', after: true, day: e.day, gold: e.gold - waiting[e.day][0], tribute: e.tribute - waiting[e.day][1] }))
  const late = [...entries.filter(isLate), ...caughtUp].filter((e) => e.kind === 'complete' || e.gold > 0)
  const wins = fresh.filter((e) => e.kind === 'complete')

  // A settled day pays a bonus and tribute.
  const settled = fresh.filter((e) => e.kind === 'turn' || e.kind === 'late')
  const daily = (part) =>
    [...by(settled, on)].map(([day, list]) => ({ day, gold: list.reduce((n, e) => n + part(e), 0), list })).filter((d) => d.gold > 0)
  const tribute = daily((e) => e.tribute || 0).map(({ day, gold, list }) => {
    const more = list.filter((e) => e.kind === 'late').reduce((n, e) => n + (e.tribute || 0), 0)
    return { day, gold, more, sent: list.find((e) => e.sent)?.sent }
  })
  const bonus = daily((e) => (e.gold || 0) - (e.tribute || 0))

  const plans = new Map(history.filter(G.isRecord).map((r) => [r.day, r.plan || []]))
  const cities = [...by(wins, (e) => e.project)]
    .map(([id, events]) => ({ id, events, gold: sum(events), planned: events.filter((e) => plans.get(on(e))?.includes(e.task)).length }))
    .sort((a, b) => b.gold - a.gold || b.events.length - a.events.length)
  const made = fresh.filter((e) => e.kind === 'made')
  const others = fresh.filter((e) => !['complete', 'turn', 'late', 'made'].includes(e.kind) && e.gold > 0)

  const decreeReports = settled
    .filter((e) => G.isRecord(e) && e.decree && decrees[e.decree.id])
    .sort((a, b) => (a.day < b.day ? -1 : 1))
    .map((rec) => G.decreeSummary({ ...game, history: known }, { turn: rec.turn, day: rec.day, rec }))
    .filter(Boolean)

  // What the same cities looked like before any of this.
  const seen = new Set(entries)
  const past = known.filter((e) => on(e) < day)
  const grown = changes({ history: past }, snapshot({ history: past.filter((e) => !seen.has(e)) }))
  const first = fresh.reduce((d, e) => (on(e) < d ? on(e) : d), day)
  const verdicts = verdictNews(game, { day, told })
  return {
    cities, tribute, bonus, made, others, late, grown, verdicts,
    decrees: decreeReports,
    since: read ? dayAfter(read) : first,
    days: [...by(fresh.filter((e) => e.kind === 'complete' || e.gold > 0), on)].sort(([a], [b]) => (a < b ? -1 : 1)),
    waiting: settled.some((e) => e.owed && !e.settled),
    total: sum(wins) + sum(settled) + sum(made) + sum(others) + sum(late) + verdicts.gold,
  }
}
// A day that only held a plan has nothing to tell. A verdict still waiting on
// something else doesn't either, but one waiting on the player does.
const worthTelling = ({ cities, total, decrees: decs = [], verdicts }) =>
  cities.length > 0 || total > 0 || decs.some((d) => d.stake > 0) || verdicts.settled.length > 0 || verdicts.asks.length > 0

// The report the player opened last, as it read then.
export const lastReport = (game) =>
  game.rise.was ? news(game, game.rise.was, { day: game.rise.on, end: game.rise.mark, held: game.rise.waiting, told: game.rise.on }) : null

// Closing the report by accident must not lose it, so the turn panel keeps a way
// back until the next day starts. It shares its line with anything beside it.
export const readToday = (game) => !!game.rise.was && game.rise.on === today(game)
export const againEntry = (game, beside = false) =>
  readToday(game)
    ? button('report', i('sun', 15) + (beside ? '<strong>Report</strong>' : '<strong>Morning report</strong><small>Read again</small>'),
        'morningEntry again', '', 'Read this morning’s report again', 'data-key="report-again"')
    : ''

// A survey can settle a day after its report was opened. If that report is on
// screen it can tell the rest itself, and then the next one won't.
export function catchUp(game) {
  const { waiting, ...rise } = game.rise
  const now = unsettled(game, rise.on)
  const left = Object.entries(waiting || {}).filter(([day]) => now[day]).map(([day]) => [day, now[day]])
  if (JSON.stringify(left) === JSON.stringify(Object.entries(waiting || {}))) return false
  game.rise = left.length ? { ...rise, waiting: Object.fromEntries(left) } : rise
  return true
}

// Nobody holds council before there is anything to decide.
export const firstDay = (game) => game.turn === 1 && !game.history.some((e) => e.kind === 'turn')

const steps = (game) => (game.rise.day === today(game) ? game.rise : {})
export function stepOf(game) {
  if (G.closedDay(game)) return 'closed'
  if (firstDay(game)) return 'first'
  if (game.rise.on !== today(game) && worthTelling(news(game))) return 'report'
  if (!decree(game) && !steps(game).council) return 'council'
  return steps(game).planned ? 'work' : 'plan'
}

// Opening the report is what reads it. Skipping the rest leaves it for later.
export function read(game) {
  const day = today(game)
  const { waiting, ...rise } = game.rise
  const { read, mark, on = '', day: stepped = '' } = rise
  if (on === day) return
  tellVerdicts(game, day)
  const left = unsettled(game, day)
  game.rise = {
    ...rise,
    ...(Object.keys(left).length ? { waiting: left } : {}),
    was: { read, mark, seen: on > stepped ? on : stepped, ...(waiting ? { waiting } : {}) },
    read: dayBefore(day),
    mark: game.history.length,
    on: day,
  }
}
export function finish(game, step) {
  const day = today(game)
  const { council, planned, ...rest } = game.rise
  game.rise = { ...rest, day, ...(rest.day === day ? { council, planned } : {}), [step]: true }
}

// ---------------------------------------------------------------------------
// The pages.

const marks = [['report', 'Report'], ['council', 'Decree'], ['plan', 'Plan']]
export const trail = (step) => {
  const at = marks.findIndex(([key]) => key === step)
  return `<ol class="steps" aria-label="This morning">${marks
    .map(([, name], n) => `<li class="${n < at ? 'past' : n === at ? 'now' : ''}"${n === at ? ' aria-current="step"' : ''}>${name}</li>`)
    .join('')}</ol>`
}
export const nextButton = (step, extra = '') =>
  ({
    report: button('report', 'Morning report ' + i('right', 18), 'gold', '', '', extra),
    council: button('council', 'Choose a decree ' + i('right', 18), 'gold', '', '', extra),
    plan: button('day', 'Plan the day ' + i('right', 18), 'gold', '', '', extra),
  })[step] || button('close', 'Back to the map', 'gold', '', '', extra)

const greeting = (hour) => (hour < 12 && hour >= 4 ? 'Good morning' : hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening')
// Name a day the way someone would say it.
const dateName = (day) => new Date(day + 'T12:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
export const dayName = (day, now) => {
  const gone = Math.round((dayEnd(now) - dayEnd(day)) / (24 * 60 * 60 * 1000))
  return gone === 1 ? 'yesterday' : gone < 7 ? weekday(day) : dateName(day)
}

// The city that changed most gets the picture. A new stage counts for more
// than another house, and a new house for more than a busy day.
export function estateTotals(game, id, delta) {
  const nonNote = G.earned(game).filter((e) => e.project === id && e.origin !== 'notes').length
  const after = nonNote + (game.study?.[id]?.total || 0)
  return { before: Math.max(0, after - delta), after }
}

export function ranked(game, grown) {
  const height = ({ project, before, after }) => {
    if (G.isEstate(game, project)) {
      const counts = estateTotals(game, project, after - before)
      const was = estateStageFor(counts.before).tier
      const now = estateStageFor(counts.after).tier
      return [now !== was, false, after - before].map(Number)
    }
    const place = site(game, project)
    const built = milestone(place, after)
    return [stageName(after) !== stageName(before), built && built[0] > before, after - before].map(Number)
  }
  const placed = new Set([...game.pins.flat(), ...(game.athenaeumPins || [])].filter(Boolean))
  return [...grown].sort((a, b) => {
    const [x, y] = [height(a), height(b)]
    return Number(placed.has(b.project)) - Number(placed.has(a.project)) || y[0] - x[0] || y[1] - x[1] || y[2] - x[2]
  })
}

function estateVista(tier) {
  const art = realms.athenaeum.stages[Math.min(Math.max(0, tier), realms.athenaeum.stages.length - 1)]
  return `<span class="vista estateVista"><img class="land" src="art/realms/athenaeum.webp" alt="" draggable="false"><img class="estateSprite" src="art/realms/${art}.webp" alt="" draggable="false"></span>`
}

function sight(game, story, { away, chosen, projectName, hour }) {
  const rows = ranked(game, story.grown)
  const at = Math.max(0, rows.findIndex((r) => r.project === chosen))
  const row = rows[at]
  const says = (line) => `${face('tolliver', 'player')}<ol class="exchange high" role="list"><li style="--n:0"><b>Tolliver</b> ${esc(line)}</li></ol>`
  if (!row)
    return `<div class="storyBanner hall"><img class="view" src="art/council-hall.webp" alt="" draggable="false">${says(dawn({ hour, away, gold: story.total > 0 }))}</div>`
  const { project: id, before: from, after: n } = row
  const name = projectName(id)
  const turn = (step, label, glyph) => {
    const to = rows[(at + step + rows.length) % rows.length].project
    return button('sight', i(glyph, 20), 'frame cityArrow ' + glyph, to, label + ' · ' + projectName(to))
  }
  if (G.isEstate(game, id)) {
    const counts = estateTotals(game, id, n - from)
    const wasStage = estateStageFor(counts.before)
    const nowStage = estateStageFor(counts.after)
    const rise = nowStage.tier !== wasStage.tier ? wasStage.name + ' → ' + nowStage.name : '+' + plural(n - from, 'study item')
    return `<div class="storyBanner hall news">
      ${button('estate', estateVista(nowStage.tier), 'sight', id, 'Open ' + name)}
      ${says(dawn({ hour, away, city: name, built: 0, more: n - from }))}
      ${rows.length > 1 ? turn(-1, 'Previous place', 'left') + turn(1, 'Next place', 'right') : ''}
      <div class="grew"><strong>${esc(name)}</strong><small>${esc(rise)}</small></div></div>`
  }
  const place = site(game, id)
  const built = milestone(place, n)
  const was = stageName(from), is = stageName(n)
  const rise = is !== was ? was + ' → ' + is : built?.[0] > from ? built[1] : '+' + plural(n - from, 'completion')
  return `<div class="storyBanner hall news">
    ${button('grew', vista(place, n, from), 'sight', id, 'Watch ' + name + ' grow')}
    ${says(dawn({ hour, away, city: name, built: built?.[0] > from ? built[0] : 0, more: n - from }))}
    ${rows.length > 1 ? turn(-1, 'Previous city', 'left') + turn(1, 'Next city', 'right') : ''}
    <div class="grew"><strong>${esc(name)}</strong><small>${esc(rise)}</small></div></div>`
}

const link = (e) =>
  /^https:\/\//i.test(e.url || '')
    ? `<a href="${esc(e.url)}" target="_blank" rel="noreferrer">${esc(e.title)}${leaves(14)}</a>`
    : esc(e.title)
const item = (text, gold) => `<li><span>${text}</span>${gold ? `<b>${signed(gold)}</b>` : ''}</li>`
const line = (mark, title, text, gold, items) => {
  const row = `${mark}<span class="what"><strong>${title}</strong>${text ? `<small>${text}</small>` : ''}</span><b>${gold ? signed(gold) : ''}</b>`
  return items?.length
    ? `<details class="newsline"><summary>${row}${i('down', 16)}</summary><ul>${items.join('')}</ul></details>`
    : `<div class="newsline"><div class="still">${row}</div></div>`
}
const seal = (name) => `<span class="mark">${i(name, 23)}</span>`

// Show the first few rows and fold the rest into one. One more row is no longer
// than the row that would hide it.
const SHOWN = 5
const shownOf = (rows) => (rows.length > SHOWN + 1 ? SHOWN : rows.length)

// What the player was right about, what they weren't and what only they can say.
const sentence = (text) => (/[.!?…]$/.test(text.trim()) ? text.trim() : text.trim() + '.')
const numbered = (batch) => (batch.prs.length > 1 ? plural(batch.prs.length, 'PR') : '#' + batch.prs[0].number)
const waitsFor = {
  unsorted: ({ city }) => `The daily agent hasn’t sorted all the later work in ${city}`,
  unheard: ({ host }) => `Meridian hasn’t heard from ${host} since`,
  unfinished: () => 'Its follow-up isn’t finished',
}
const gaveUp = {
  unsorted: ({ city }) => ` The daily agent didn’t sort all the later work in ${city} within a week.`,
  unheard: ({ host }) => ` Meridian didn’t hear from ${host} within a week.`,
  unanswered: () => ' You didn’t say within a week whether you were right.',
  unfinished: () => ' Its follow-up wasn’t finished within a week.',
  'no-followup': () => ' It had no follow-up to check.',
}
function aboutVerdict(game, v, { projectName, now }) {
  const batch = v.teammate ? null : findBatch(game, v.id)
  const theirs = (v.prs || []).map((key) => '#' + key.split('#').pop())
  const prs = batch ? numbered(batch) : theirs.length === 1 ? theirs[0] : plural(theirs.length || 1, 'PR')
  const what = v.teammate ? `a teammate’s change (${esc(prs)})` : prs
  const name = projectName(v.project)
  return {
    batch,
    which: name + ' ' + prs,
    city: esc(name),
    host: hostNames[batch?.host] || 'the code host',
    did: `You ${v.verdict === 'problem' ? 'found a problem in' : 'accepted'} ${what} on ${dayName(v.given, now)}`,
  }
}
function verdictRows(game, { settled, asks }, view) {
  const row = (icon, title, text, gold, actions = '') =>
    `<div class="newsline outcomeLine"><div class="still">${seal(icon)}<span class="what"><strong>${title}</strong><small>${text}</small></span><b>${gold ? signed(gold) : ''}</b></div>${actions ? `<div class="row">${actions}</div>` : ''}</div>`
  const opens = (batch, which) => (batch ? button('desk', 'Open batch', 'text', batchDeskId(batch.id), 'Open batch: ' + which) : '')
  const questions = asks.map((v) => {
    const { batch, city, which, did } = aboutVerdict(game, v, view)
    const [title, yes, no] = v.verdict === 'problem'
      ? ['Was the problem real?', 'It was real', 'It wasn’t']
      : ['Did it hold up?', 'It held up', 'It needed a repair']
    const answer = (say, label) => button('held-up', label, 'small', say + '|' + v.id, `${label}: ${which}`)
    return row('help', `${city} · ${title}`, `${did}. ${v.teammate ? 'Only you see this.' : 'The daily agent is off, so you decide.'}`, 0, answer('yes', yes) + answer('no', no) + opens(batch, which))
  })
  const outcomes = settled.map((v) => {
    const { batch, city, which, host, did } = aboutVerdict(game, v, view)
    const { result, gold, by, why } = v.outcome
    const problem = v.verdict === 'problem'
    const open = opens(batch, which)
    const kept = v.gold ? ` You keep the ${num(v.gold)} gold it paid.` : ''
    if (result === 'held') {
      const proof = by
        ? `you say it ${problem ? 'was real' : 'held up'}`
        : problem ? 'its follow-up is finished' : 'no later work had to repair it'
      return row('check', `${city} · ${problem ? 'The problem was real' : 'Held up'}`, `${did}, and ${proof}.`, gold)
    }
    if (result === 'wrong') {
      const repairs = by || !batch ? [] : activeRepairsOfBatch(game, batch.id)
      const found = by
        ? `, and you say it ${problem ? 'wasn’t real' : 'needed a repair'}.`
        : '.' + repairs.map((b) => ` ${numbered(b)} repaired it: ${esc(sentence(b.repairOf.reason))}`).join('')
      const dispute = repairs.map((b) => button('dispute-repair', numbered(b) + ' wasn’t a repair', 'small', b.id, `${numbered(b)} wasn’t a repair of ${which}`))
      return row('hammer', `${city} · ${problem ? 'No problem after all' : 'Needed a repair'}`, did + found + kept, 0, dispute.join('') + open)
    }
    return row('info', `${city} · Can’t tell`, `${did}.${gaveUp[why]?.({ city, host }) || ''}${kept}`, 0, open)
  })
  return [...questions, ...outcomes]
}
// There's nothing to do about these yet, so they share one row.
function waitingRow(game, waiting, view) {
  const rows = waiting.map((v) => {
    const { city, host, did } = aboutVerdict(game, v, view)
    return { city, text: `${did}. ${waitsFor[v.why]({ city, host })}. Meridian keeps checking until ${dateName(daysAfter(v.given, WAIT_DAYS))}.` }
  })
  if (rows.length < 2) return rows.map((w) => line(seal('clock'), `${w.city} · Still waiting`, w.text, 0)).join('')
  return line(seal('clock'), `${rows.length} verdicts still waiting`, 'Each settles once Meridian can tell', 0, rows.map((w) => item(`${w.city}: ${w.text}`, 0)))
}
function ledger(game, story, { crest, projectName, light, now, waiting = [] }) {
  const names = (events) => [...new Set(events.map((e) => projectName(e.project)))]
  const cities = story.cities.map(({ id, events, gold, planned }) => {
    const done = events.length
    const text = `${done} finished${planned ? (done === 1 ? ', and it was planned' : `, ${planned === done ? 'all' : planned} planned`) : ''}`
    return line(crest(id), esc(projectName(id)), text, gold, events.map((e) => item(link(e), e.gold)))
  })
  const cut = shownOf(cities)
  const rest = story.cities.slice(cut)
  const folded = rest.length
    ? `<details class="newsfold"><summary>${seal('cities')}<span class="what"><strong>${plural(rest.length, 'more city', 'more cities')}</strong><small>${sum(rest.flatMap((c) => c.events)) ? plural(rest.reduce((n, c) => n + c.events.length, 0), 'task') + ' finished' : ''}</small></span><b>+${rest.reduce((n, c) => n + c.gold, 0)}</b>${i('down', 16)}</summary>${cities.slice(cut).join('')}</details>`
    : ''

  const misted = game.pins.flat().filter((id) => light?.get(id)?.stage === 'misted')
  const mist = misted.length === 1 ? `${esc(projectName(misted[0]))} is under mist` : misted.length ? misted.length + ' cities are under mist' : ''
  const paid = story.tribute.reduce((n, t) => n + t.gold, 0)
  const senders = story.tribute.length === 1 && story.tribute[0].sent ? Object.entries(story.tribute[0].sent) : []
  const came = senders.length
    ? `${Few(senders.length)} ${senders.length === 1 ? 'city' : 'cities'} sent caravans`
    : story.tribute.length > 1 ? `Caravans came on ${few(story.tribute.length)} days` : 'The caravans came in'
  const tribute = paid
    ? line(seal('crate'), 'Tribute', [came, mist].filter(Boolean).join('. '), paid,
        senders.length
          ? [...senders.map(([id, gold]) => item(esc(projectName(id)), gold)), ...(paid - story.tribute[0].more > senders.reduce((n, [, gold]) => n + gold, 0) ? [item('Every waking city was lit, so the caravans carried half as much again')] : []),
            ...(story.tribute[0].more ? [item('More tribute, once the day was over', story.tribute[0].more)] : [])]
          : story.tribute.length > 1 ? story.tribute.map((t) => item(weekday(t.day), t.gold)) : [])
    : story.waiting ? line(seal('crate'), 'Tribute', 'Arrives once Meridian has looked at your projects', 0) : ''

  const full = story.bonus.reduce((n, b) => n + b.gold, 0)
  const bonus = full ? line(seal('flag'), story.bonus.length > 1 ? plural(story.bonus.length, 'full plan') : 'Full plan', 'All three planned tasks finished', full) : ''
  const given = (e) => verdictsOnDay(game, G.dayFor(game, e)).length + answersOnDay(game, G.dayFor(game, e)).length
  const atDesk = (e) => (given(e) >= DAY_VERDICTS ? `You answered ${few(given(e))} questions` : 'You judged all your merged work')
  const made = story.made.length
    ? line(seal('scroll'), story.made.length > 1 ? `${Few(story.made.length)} days made at the review desk` : 'A day made at the review desk',
        story.made.length > 1 ? '' : atDesk(story.made[0]), sum(story.made),
        story.made.length > 1 ? story.made.map((e) => item(`${weekday(G.dayFor(game, e))}: ${atDesk(e)}`, e.gold)) : [])
    : ''
  const others = story.others.length > 1
    ? line(seal('star'), 'Other rewards', plural(story.others.length, 'more reason') + ' to celebrate', sum(story.others), story.others.map((e) => item(link(e), e.gold)))
    : story.others.map((e) => line(seal('star'), link(e), '', e.gold)).join('')

  const decreeRows = (story.decrees || [])
    .map((d) => ({ d, copy: describeDecreeSummary(d) }))
    .filter(({ copy }) => !!copy)
  const decreeLine =
    decreeRows.length === 1
      ? (() => {
          const { d, copy } = decreeRows[0]
          const badge = copy.netText ? `<span class="decreeNet">${esc(copy.netText)}</span>` : ''
          return `<div class="newsline"><div class="still">${seal(d.icon)}<span class="what"><strong>Decree · ${esc(d.name)}</strong><small>${esc(copy.line)}</small></span>${badge}</div></div>`
        })()
      : decreeRows.length > 1
        ? (() => {
            const totalEarned = decreeRows.reduce((n, { d }) => n + d.earned, 0)
            const totalGave = decreeRows.reduce((n, { d }) => n + d.gaveUp, 0)
            const sub = `Earned ${signed(totalEarned)} gold · Gave up ${num(totalGave)} gold across ${few(decreeRows.length)} days`
            const items = decreeRows.map(({ d, copy }) =>
              `<li><span>${esc(dayName(d.day, now).replace(/^y/, 'Y'))} · ${esc(d.name)} — ${esc(copy.line)}</span>${copy.netText ? `<span class="decreeNet">${esc(copy.netText)}</span>` : ''}</li>`,
            )
            return `<details class="newsline"><summary>${seal('scroll')}<span class="what"><strong>${plural(decreeRows.length, 'decree')}</strong><small>${esc(sub)}</small></span><span></span>${i('down', 16)}</summary><ul>${items.join('')}</ul></details>`
          })()
        : ''

  const lateDays = [...by(story.late, (e) => G.dayFor(game, e)).keys()].sort()
  const lateWins = story.late.filter((e) => e.kind === 'complete')
  const lateText = lateWins.length
    ? `${esc(list(names(lateWins).slice(0, 3)))}${names(lateWins).length > 3 ? ' and others' : ''} finished ${lateWins.length === 1 ? 'one' : few(lateWins.length)} more`
    : story.late.some((e) => e.after || e.kind === 'made') ? 'Settled after you read the last report' : 'More tribute for work that landed late'
  const lateItems = story.late.flatMap((e) =>
    e.kind === 'turn' || e.kind === 'late'
      ? [e.tribute > 0 && item(e.kind === 'late' && !e.after ? 'More tribute' : 'Tribute', e.tribute), e.gold > e.tribute && item('Full plan', e.gold - e.tribute)].filter(Boolean)
      : [item(link(e), e.gold)])
  const late = story.late.length
    ? line(seal('clock'), 'Late news from ' + (lateDays.length > 2 ? few(lateDays.length) + ' earlier days' : list(lateDays.map((d) => dayName(d, now)))), lateText, sum(story.late), lateItems)
    : ''
  const verdicts = verdictRows(game, story.verdicts, { projectName, now })
  const first = shownOf(verdicts)
  const more = verdicts.length > first
    ? `<details class="newsfold"><summary>${seal('scroll')}<span class="what"><strong>${plural(verdicts.length - first, 'more verdict')}</strong></span><b></b>${i('down', 16)}</summary>${verdicts.slice(first).join('')}</details>`
    : ''
  return verdicts.slice(0, first).join('') + more + waitingRow(game, waiting, { projectName, now }) +
    cities.slice(0, cut).join('') + folded + bonus + made + tribute + decreeLine + others + late
}

export function reportPage({ game, story, chosen, crest, projectName, light, quiet = '', breakthroughHtml = '', waiting = [], now = today(game), hour = new Date().getHours() }) {
  const seen = game.rise.was?.seen || ''
  const away = !!seen && seen < dayBefore(now)
  const fresh = game.rise.on === now
  const days = story.days.length > 1
    ? `<details class="extras byDay"><summary>Day by day</summary>${story.days
        .map(([day, events]) => {
          const wins = events.filter((e) => e.kind === 'complete')
          const where = new Set(wins.map((e) => e.project)).size
          return `<div class="newsline"><div class="still"><span class="what"><strong>${dayName(day, now).replace(/^y/, 'Y')}</strong><small>${wins.length ? `${plural(wins.length, 'task')} in ${plural(where, 'city', 'cities')}` : events.some((e) => e.kind === 'made') ? 'Review desk' : 'Tribute'}</small></span><b>+${sum(events)}</b></div></div>`
        })
        .join('')}${story.verdicts.gold ? `<div class="newsline"><div class="still"><span class="what"><strong>This morning</strong><small>Verdicts that held up</small></span><b>+${story.verdicts.gold}</b></div></div>` : ''}</details>`
    : ''
  const name = dayName(story.since, now)
  return {
    title: away ? 'Welcome back' : fresh ? greeting(hour) : 'The last report',
    body: `${sight(game, story, { away, chosen, projectName, hour })}
      ${breakthroughHtml}
      <p class="newsTotal">${story.total ? `<strong>${signed(story.total)} gold</strong>` : 'News'} since ${name}${/\d$/.test(name) ? '' : ' morning'}</p>
      ${ledger(game, story, { crest, projectName, light, now, waiting })}${days}${quiet ? `<p class="quiet">${esc(quiet)}</p>` : ''}`,
  }
}

// ---------------------------------------------------------------------------
// Three slots (or four with Printing). What was left over is already in, and the rest is only offered.

// Keep each card where it was, so adding one never moves the others.
export function arrange(shown, wanted, count = 3) {
  const slots = shown.map((id) => (wanted.includes(id) ? id : ''))
  const rest = wanted.filter((id) => !slots.includes(id))
  while (slots.length < count) slots.push('')
  return slots.slice(0, count).map((id) => id || rest.shift() || '')
}

export function why(game, t, light) {
  const last = game.history.find(G.isRecord)
  if (game.plan.includes(t.id) && last?.plan?.includes(t.id)) return 'Carried over from ' + dayName(last.day, today(game))
  if (t.kind === 'quiet' || light?.get(t.project)?.stage === 'misted') return 'Would lift the mist'
  return G.reason(t, game)
}

export function dayPage({ game, tasks, slots, crest, projectName, short, light, said = '', note = '', bearing = '', course = null, limit = 3, fourthSlotHtml = '', thin = '' }) {
  const card = (id) => {
    const t = tasks.get(id)
    if (!t)
      return `<article class="open"><div class="body"><h2>An open slot</h2><p>Leave it free, or choose something.</p>${button('pick', i('plus', 16) + 'Choose a task', 'secondary')}</div></article>`
    const planning = game.plan.includes(id)
    // A bearing can name what comes after. It has a card, and can't be added yet.
    const leg = course?.rows.find((r) => r.id === id)
    let sightHtml
    if (G.isEstate(game, t.project)) {
      sightHtml = estateVista(G.estateTier(game, t.project))
    } else {
      const place = site(game, t.project)
      const n = snapshot(game).projects.find((p) => p.project === t.project)?.completions.length || 0
      const next = planned(place, n)
      sightHtml = vista(place, n, n, next ? { extra: next.html } : {})
    }
    return `<article class="${planning ? 'in' : ''}"><div class="sight">${sightHtml}</div>
      <div class="body">${leg ? `<b class="when">${partOf(course, id)}</b>` : ''}<small>${crest(t.project, 13)}${esc(projectName(t.project))}</small><h2>${esc(short(t))}</h2><p>${esc(G.smallPrint(t, game, leg && !planning ? fact(game, leg, tasks, projectName) : why(game, t, light)))}</p>${leftLine(t, 'p')}
      ${planning
        ? button('unplan', i('check', 16) + 'In today’s plan', 'secondary', id, 'In today’s plan. Take out ' + t.title)
        : leg && !leg.can
          ? button('task', 'Not ready yet', 'secondary', id, 'Not ready yet. Open ' + t.title)
          : button('plan', i('plus', 16) + 'Add', 'secondary', id, 'Add ' + t.title)}</div></article>`
  }
  const open = course ? game.plan.length < limit : slots.some((id) => id && !game.plan.includes(id))
  return {
    title: 'Plan the day',
    body: `${said || ''}<p>Pick up to ${limit === 4 ? 'four' : 'three'}. Each pays ${rules.planned} extra gold, and finishing three pays ${rules.fullPlan + G.count(game, 2) * rules.treasury} more.</p>
      <div id="bearing">${bearing}</div><p id="bearingSays" class="unseen" role="status"></p>
      <div class="slots${limit > 3 ? ' four' : ''}${bearing ? ' near' : ''}">${slots.map(card).join('')}</div>${fourthSlotHtml}<div id="thin">${thin}</div><div id="offer">${note}</div>`,
    foot: `${button('begin-day', 'Start the day ' + i('right', 18), 'gold', '', '', 'autofocus')}${open ? button('suggest', 'Fill the open slots', 'text') : ''}${button('pick', 'Browse tasks', 'text')}`,
  }
}
