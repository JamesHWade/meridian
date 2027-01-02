// Replay a save day by day to see what a stretch of play would have earned
// under today's pay rules, or under others you want to try. It reads the save
// and writes nothing. It prints totals, never the names of projects or tasks.
//
//   node replay.mjs .private/save.json
//   node replay.mjs .private/save.json --set tour=10 --set wager=45
//   node replay.mjs --sample --rules proposed.json

import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import * as G from './public/game.mjs'
import { answersOnDay, tidyAnswers } from './public/answers.mjs'
import { DAY_VERDICTS, tidyVerdicts } from './public/batches.mjs'
import { starterBreakthroughs } from './public/breakthroughs.mjs'
import { DAY_STEP, GOAL, PURCHASE_UNLOCKS, dayPayFrom, unlockPrice } from './public/breakthrough-rules.mjs'
import { dayEnd } from './public/calendar.mjs'
import { decrees } from './public/decrees.mjs'
import { kinds } from './public/errands.mjs'
import { DISPATCH_PAY, milestonePay } from './public/renown.mjs'
import { rules } from './public/rules.mjs'
import { lights } from './public/upkeep.mjs'
import { sample } from './replay-sample.mjs'

const CAVEAT =
  'A replay keeps the play exactly as it was. New rules would change what a player does, and this can’t predict that.'
const none = () => ({ tasks: 0, errands: 0, wonders: 0, plan: 0, tribute: 0, milestones: 0, desk: 0 })
const add = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]]))
const total = (parts) => Object.values(parts).reduce((sum, n) => sum + n, 0)

// Check proposed numbers before trusting a comparison to them.
export function proposal(entries) {
  const known = Object.keys(rules).join(', ')
  return Object.fromEntries(
    Object.entries(entries).map(([key, value]) => {
      if (!Object.hasOwn(rules, key)) throw new Error(`There is no rule called “${key}”. Choose from: ${known}.`)
      const n = typeof value === 'string' && value.trim() ? Number(value) : value
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) throw new Error(`“${key}” needs a number, zero or more.`)
      return [key, n]
    }),
  )
}

// The Chronicle keeps what an errand paid but not its bounty, which may have
// had a wonder or decree on top. Hold it to what that kind of errand can pay.
function bountyOf(e) {
  const { base = 0, cap = 0 } = kinds[e.errand] || {}
  const most = base + cap + (e.errand === 'cve' ? 25 : 0)
  return Math.max(base, Math.min(most, (e.gold || 0) - (e.keystoneGold || 0)))
}
function taskOf(e, n) {
  const errand = e.origin === 'errand'
  return {
    id: e.task || 'replay:' + n,
    project: e.project,
    source: errand ? 'errand' : e.origin || 'manual',
    unlocks: Array(e.opened || 0).fill(''),
    ...(errand
      ? { kind: e.errand, bounty: bountyOf(e), defense: !!e.defense, keystone: e.keystone || 0, keystoneGold: e.keystoneGold || 0 }
      : {}),
  }
}

// A milestone's receipt includes any bonus from the decree of the day, so go
// back to what it pays without one.
const newsPay = (e) =>
  Math.min(e.gold, e.kind === 'dispatch' ? DISPATCH_PAY : e.milestone ? milestonePay(e.milestone) : e.gold)

// What the Chronicle says each day really paid and cost.
const sources = {
  complete: (e) => (e.origin === 'errand' ? 'errands' : 'tasks'),
  renown: () => 'milestones',
  dispatch: () => 'milestones',
  discovery: () => 'voyages',
  turn: () => 'turns',
  late: () => 'turns',
}
function chronicle(events) {
  const row = { tasks: 0, errands: 0, milestones: 0, voyages: 0, turns: 0, other: 0, spent: 0 }
  for (const e of events) {
    const gold = e.gold || 0
    if (gold < 0) row.spent -= gold
    else row[sources[e.kind]?.(e) || 'other'] += gold
  }
  return row
}

// Play one day as a turn of its own under one decree.
function playDay(before, work, news, made, id, { planned, day, projects, dayPay }) {
  const stake = id === 'wager' ? rules.wagerStake : 0
  const game = {
    ...before,
    history: [...before.history],
    plan: [],
    decree: id ? { id, turn: before.turn, ...(stake ? { stake } : {}) } : null,
  }
  const tasks = work.map(taskOf)
  const slot = { turn: before.turn, day }
  if (planned) game.plan = [...new Set(tasks.map((t) => t.id))].slice(0, 3)
  const paid = none()
  let extra = 0
  const name = decrees[id]?.name
  tasks.forEach((t, n) => {
    for (const [label, gold] of G.payout(game, t, work[n].time, slot)) {
      if (label === name) extra += gold
      else if (label === 'Task') paid.tasks += gold
      else if (label === 'Bounty') paid.errands += gold
      else if (label === 'Planned') paid.plan += gold
      else paid.wonders += gold
    }
    paid.errands += t.keystoneGold || 0
    const { kind, time, project, origin, errand } = work[n]
    game.history.unshift({ kind, time, project, origin, errand, task: t.id, turn: game.turn })
  })
  for (const e of news) paid.milestones += newsPay(e)
  if (id === 'gates') extra += news.length * rules.gates
  if (made) paid.desk += dayPay
  if (made && id === 'court') extra += rules.court
  if (game.plan.length === 3) {
    paid.plan += rules.fullPlan
    paid.wonders += G.count(game, 2) * rules.treasury
    if (id === 'wager') extra += rules.wager
  }
  paid.tribute = G.tribute(game, lights(game, null, projects, '', dayEnd(day)), null, slot).gold
  return { game, paid, extra, stake }
}

// Combine history verdict events with the local verdict ledger (which also
// holds local-only teammate verdicts) without double-counting personal ones.
function dayVerdicts(historyVerdicts, ledgerVerdicts) {
  const historyIds = new Set(historyVerdicts.map((e) => e.batch).filter(Boolean))
  const historyNamed = historyVerdicts.filter((e) => e.batch).length
  const historyUnnamed = historyVerdicts.length - historyNamed
  const ledgerTeammate = ledgerVerdicts.filter((v) => v.teammate).length
  const ledgerPersonalExtra = ledgerVerdicts.filter(
    (v) => !v.teammate && !historyIds.has(v.id),
  ).length
  const count = historyNamed + Math.max(historyUnnamed, ledgerPersonalExtra) + ledgerTeammate
  const extraGold = ledgerVerdicts
    .filter((v) => v.teammate || (!historyIds.has(v.id) && historyUnnamed === 0))
    .reduce((sum, v) => sum + (v.gold || 0), 0)
  // Older verdicts were paid more for holding up, and only the ledger says so.
  const shares = ledgerVerdicts.reduce((sum, v) => sum + (v.outcome?.gold || 0), 0)
  return { count, extraGold: extraGold + shares }
}

// What each source paid on the middle day. An average would let one long day
// speak for the rest.
const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b), mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}
export const typicalDay = ({ days }) =>
  Object.fromEntries(Object.keys(none()).map((source) => [source, median(days.map((d) => d.paid[source]))]))

// `verdicts` supposes that many on every day with work, for a save that has none
// yet. Otherwise the replay uses the ones the save recorded.
export function replay(save, { proposed = {}, planned = true, verdicts = null } = {}) {
  const usual = { ...rules }
  Object.assign(rules, proposal(proposed))
  try {
    const events = [...(save.history || [])].reverse().sort((a, b) => a.time - b.time)
    const byDay = Map.groupBy(events, (e) => G.dayFor(save, e))
    const ledgerDays = tidyVerdicts(save.verdicts).days
    const answers = tidyAnswers(save.answers)
    const merged = Map.groupBy(save.batches || [], (b) => b.day)
    const allDays = [...new Set([...byDay.keys(), ...Object.keys(ledgerDays), ...Object.keys(answers?.days || {})])].sort()
    // Only cities that have finished something send tribute in a replay.
    const pinned = new Set((save.pins || []).flat().filter(Boolean))
    let game = { ...save, turn: 1, history: [], built: [], raised: {}, plan: [], decree: null }
    const days = []
    const earned = []
    for (const day of allDays) {
      const list = byDay.get(day) || []
      const work = list.filter((e) => e.kind === 'complete')
      const news = list.filter((e) => ['renown', 'dispatch'].includes(e.kind) && e.gold > 0)
      const { extraGold, count } = dayVerdicts(
        list.filter((e) => e.kind === 'verdict'),
        ledgerDays[day] || [],
      )
      const verdictCount = verdicts !== null && work.length ? verdicts : count + answersOnDay({ answers }, day).length
      // Three answers make a day, verdicts among them. So does judging all that merged.
      const made = verdictCount >= DAY_VERDICTS || (verdictCount > 0 && (merged.get(day) || []).length > 0 && merged.get(day).every((b) => b.status === 'judged'))
      const was = chronicle(list)
      if (extraGold) was.other += extraGold
      const row = { day, verdicts: verdictCount, made, done: work.length, cities: new Set(work.map((e) => e.project).filter(Boolean)).size, was }
      if (work.length || news.length || verdictCount) {
        const here = new Set([...game.history, ...work].map((e) => e.project))
        const projects = new Map([...pinned].filter((id) => here.has(id)).map((id) => [id, { id }]))
        const dayPay = dayPayFrom(earned)
        const plain = playDay(game, work, news, made, '', { planned, day, projects, dayPay })
        const plainTotal = total(plain.paid)
        if (plainTotal > plain.paid.desk) earned.push(plainTotal - plain.paid.desk)
        row.paid = plain.paid
        row.decreeDetail = {}
        row.decrees = Object.fromEntries(
          Object.keys(decrees).map((id) => {
            const res = playDay(game, work, news, made, id, { planned, day, projects, dayPay })
            const net = total(res.paid) + res.extra - res.stake - plainTotal
            const cost = res.stake + Math.max(0, plainTotal - total(res.paid))
            row.decreeDetail[id] = { earned: res.extra, cost, net }
            return [id, net]
          }),
        )
        const most = Math.max(...Object.values(row.decrees))
        row.best = most > 0 ? Object.keys(row.decrees).filter((id) => row.decrees[id] === most) : []
        game = { ...plain.game, plan: [], turn: game.turn + 1 }
      } else {
        Object.assign(row, {
          paid: none(),
          decreeDetail: Object.fromEntries(Object.keys(decrees).map((id) => [id, { earned: 0, cost: 0, net: 0 }])),
          decrees: Object.fromEntries(Object.keys(decrees).map((id) => [id, 0])),
          best: [],
        })
      }
      // A wonder starts paying the day after it rises.
      for (const e of list.filter((e) => e.kind === 'build' && Number.isInteger(e.wonder))) {
        if (!game.built.includes(e.wonder)) game.built = [...game.built, e.wonder]
        if (e.rank > 1) game.raised = { ...game.raised, [e.wonder]: e.rank - 1 }
      }
      // Study notes keep the date they were written, which can be long before
      // the game began. A day without work or gold has nothing to show.
      if (work.length || verdictCount || list.some((e) => e.gold)) days.push(row)
    }
    const best = Object.fromEntries(Object.keys(decrees).map((id) => [id, days.filter((d) => d.best.includes(id)).length]))
    const workingDays = days.filter((d) => d.done > 0).length
    const btCompleted = Math.floor((workingDays * DAY_STEP) / GOAL)
    const btPerMonth = workingDays ? +((20 * DAY_STEP) / GOAL).toFixed(1) : 0
    // Estimate sensible unlock spend (~1–2 income-scaled purchases on working days).
    const spendDays = []
    let synthHistory = []
    for (const d of days) {
      const income = total(d.paid)
      const simGame = { history: synthHistory, breakthroughs: { purchases: { day: d.day, items: [] } } }
      const p1 = unlockPrice(simGame, 'fresh_decrees', d.day)
      simGame.breakthroughs.purchases.items.push({ kind: 'fresh_decrees', gold: p1 })
      const p2 = unlockPrice(simGame, 'fourth_plan_slot', d.day)
      const spend = d.done >= 3 ? p1 + p2 : d.done > 0 ? p1 : 0
      spendDays.push({ day: d.day, income, spend, p1, p2 })
      if (income > 0) synthHistory = [{ kind: 'complete', day: d.day, gold: income }, ...synthHistory]
    }
    const totalIncome = spendDays.reduce((n, r) => n + r.income, 0)
    const totalSpend = spendDays.reduce((n, r) => n + r.spend, 0)
    const breakthroughs = {
      workingDays,
      completed: btCompleted,
      perMonthSteady: btPerMonth,
      starterCount: starterBreakthroughs.length,
      unlockSpend: totalSpend,
      unlockShare: totalIncome ? +(totalSpend / totalIncome).toFixed(2) : 0,
      spendDays,
    }
    return { days, best, paid: days.reduce((sum, d) => add(sum, d.paid), none()), breakthroughs }
  } finally {
    Object.assign(rules, usual)
  }
}

const short = { lamps: 'Lanterns', harbor: 'Harbors', roads: 'Roads', tour: 'Tour', focus: 'One Work', wager: 'Wager', bulwark: 'Walls', gates: 'Gates', court: 'Court' }
const label = (day) => new Date(day + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
function table(head, rows) {
  const lines = [head, ...rows].map((row) => row.map(String))
  const width = head.map((_, n) => Math.max(...lines.map((row) => row[n].length)))
  return lines
    .map((row) => row.map((cell, n) => (n ? cell.padStart(width[n]) : cell.padEnd(width[n]))).join('  ').trimEnd())
    .join('\n')
}
const sum = (rows, of) => rows.reduce((n, row) => n + of(row), 0)

function earnings({ days, paid }) {
  const cells = (p) => [...Object.values(p), total(p)]
  return table(
    ['Day', 'Tasks', 'Errands', 'Wonders', 'Plan', 'Tribute', 'Milestones', 'Review desk', 'Total'],
    [...days.map((d) => [label(d.day), ...cells(d.paid)]), ['All days', ...cells(paid)]],
  )
}
const sourceNames = { tasks: 'Tasks', errands: 'Errands', wonders: 'Wonders', plan: 'Plan', tribute: 'Tribute', milestones: 'Milestones', desk: 'Review desk' }
function typical(result, { verdicts = null } = {}) {
  const day = typicalDay(result)
  const order = Object.keys(day).filter((source) => day[source]).sort((a, b) => day[b] - day[a])
  const each = (of) => median(result.days.map(of))
  const made = `${result.days.filter((d) => d.made).length} of ${result.days.length} days were made`
  const judged = verdicts === null
    ? `This play had ${each((d) => d.verdicts)} answers at the desk on a typical day, and ${made}.`
    : `This supposes ${verdicts} ${verdicts === 1 ? 'verdict' : 'verdicts'} on every day with work, so ${made}.`
  return `${order.map((source) => `${sourceNames[source]} ${day[source]}`).join(', ') || 'Nothing'}.\n${judged}`
}
const winner = (d) => (d.best.length ? d.best.map((id) => short[id]).join(' = ') + ' +' + d.decrees[d.best[0]] : '–')
function rivals({ days, best }) {
  const ids = Object.keys(decrees)
  const played = days.filter((d) => d.best.length).length
  const won = ids.filter((id) => best[id]).sort((a, b) => best[b] - best[a])
  return (
    table(
      ['Day', ...ids.map((id) => short[id]), 'Best'],
      [
        ...days.map((d) => [label(d.day), ...ids.map((id) => d.decrees[id]), d.best.map((id) => short[id]).join(' = ') || '–']),
        ['All days', ...ids.map((id) => sum(days, (d) => d.decrees[id])), ''],
      ],
    ) +
    '\n\nPaid best: ' +
    (won.map((id) => `${decrees[id].name} on ${best[id]} of ${played} (${Math.round((best[id] / played) * 100)}%)`).join(', ') || 'none') + '.'
  )
}

export function describe(save, { proposed = {}, planned = true, verdicts = null } = {}) {
  const now = replay(save, { planned, verdicts })
  if (!now.days.length) return 'This save has nothing to replay yet.'
  const was = now.days.map((d) => d.was)
  const out = [
    `${now.days.length} days of play, ${label(now.days[0].day)} to ${label(now.days.at(-1).day)}`,
    CAVEAT,
    '# What the save recorded',
    table(
      ['Day', 'Done', 'Cities', 'Tasks', 'Errands', 'Milestones', 'Voyages', 'Turns', 'Other', 'Spent'],
      [
        ...now.days.map((d) => [label(d.day), d.done, d.cities, d.was.tasks, d.was.errands, d.was.milestones, d.was.voyages, d.was.turns, d.was.other, d.was.spent]),
        ['All days', sum(now.days, (d) => d.done), '', ...['tasks', 'errands', 'milestones', 'voyages', 'turns', 'other', 'spent'].map((k) => sum(was, (r) => r[k]))],
      ],
    ),
    '# If each day had been one turn, before any decree',
    earnings(now),
    '# What each source pays on a typical day, largest first',
    typical(now, { verdicts }),
    '# What each decree would have added (net of catch)',
    rivals(now),
    '# Breakthroughs and unlock spending',
    `${now.breakthroughs.workingDays} working days finish ${now.breakthroughs.completed} breakthroughs without Sparks or verdicts (${now.breakthroughs.perMonthSteady} per 20-day month, independent of project count). ` +
      `Income-scaled unlock purchases spend ${now.breakthroughs.unlockSpend} gold (${Math.round(now.breakthroughs.unlockShare * 100)}% of ${total(now.paid)} gold earned).`,
  ]
  const changed = Object.entries(proposal(proposed)).filter(([key, value]) => rules[key] !== value)
  if (changed.length) {
    const then = replay(save, { proposed, planned, verdicts })
    const today = now.days.map((d) => total(d.paid)), next = then.days.map((d) => total(d.paid))
    const signed = (n) => (n > 0 ? '+' : '') + n
    out.push(
      '# With your changes: ' + changed.map(([key, value]) => `${key} ${rules[key]} → ${value}`).join(', '),
      'Totals leave decrees out. The best decree is shown with what it adds.',
      table(
        ['Day', 'Today', 'Proposed', 'Change', 'Best today', 'Best proposed'],
        [
          ...now.days.map((d, n) => [label(d.day), today[n], next[n], signed(next[n] - today[n]), winner(d), winner(then.days[n])]),
          ['All days', total(now.paid), total(then.paid), signed(total(then.paid) - total(now.paid)), '', ''],
        ],
      ),
      'On a typical day: ' + typical(then, { verdicts }),
      rivals(then),
    )
  }
  out.push(
    '# How to read this',
    [
      planned
        ? '- The first three things finished each day count as that day’s plan. Use --plan none to leave plans out.'
        : '- No day has a plan, so the Wager and the Treasury never pay.',
      '- Errand bounties are estimated from what each errand paid.',
      '- A city sends tribute once it has finished something. The save doesn’t record commits or sieges, so real tribute will differ.',
      '- Decree totals are net of each decree’s catch (and entry stake for The Fox’s Wager). Hold the Walls pauses wonder building instead of reducing gold that day.',
      '- A day is made by three answers at the desk, or by judging all the player’s own merged work. Use --verdicts 3 to suppose three on every day with work.',
      '- A typical day is the middle one for each source, so one long day can’t speak for the rest.',
      '- Voyage treasure and spending stay as they were.',
    ].join('\n'),
  )
  return out.join('\n\n')
}

function main() {
  const usage = 'Usage: node replay.mjs <save.json> [--set rule=number]… [--rules file.json] [--plan none] [--verdicts number]\n       node replay.mjs --sample'
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        set: { type: 'string', multiple: true, default: [] },
        rules: { type: 'string' },
        plan: { type: 'string', default: 'full' },
        verdicts: { type: 'string' },
        sample: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    })
    if (values.help || (!values.sample && positionals.length !== 1)) {
      console.log(`${usage}\n\nRules: ${Object.entries(rules).map(([key, value]) => key + '=' + value).join(', ')}`)
      process.exitCode = values.help ? 0 : 1
      return
    }
    if (!['full', 'none'].includes(values.plan)) throw new Error('--plan takes “full” or “none”.')
    const verdicts = values.verdicts === undefined ? null : Number(values.verdicts)
    if (verdicts !== null && !(Number.isInteger(verdicts) && verdicts >= 0)) throw new Error('--verdicts takes a whole number, zero or more.')
    const read = (path) => {
      let text
      try {
        text = readFileSync(path, 'utf8')
      } catch {
        throw new Error(`Can’t read ${path}.`)
      }
      try {
        return JSON.parse(text)
      } catch {
        throw new Error(`${path} isn’t valid JSON.`)
      }
    }
    const file = values.sample ? sample() : read(positionals[0])
    // The server keeps the game beside a revision number.
    const save = file?.game || file
    if (!Array.isArray(save?.history)) throw new Error('That file isn’t a Meridian save.')
    const fromFile = values.rules ? read(values.rules) : {}
    if (!fromFile || typeof fromFile !== 'object' || Array.isArray(fromFile)) throw new Error('The rules file needs an object, such as {"tour": 10}.')
    const set = values.set.map((pair) => {
      const at = pair.indexOf('=')
      if (at < 1) throw new Error(`“${pair}” should look like tour=10.`)
      return [pair.slice(0, at), pair.slice(at + 1)]
    })
    console.log(describe(save, { proposed: proposal({ ...fromFile, ...Object.fromEntries(set) }), planned: values.plan === 'full', verdicts }))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
