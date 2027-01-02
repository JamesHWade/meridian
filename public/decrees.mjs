import { answersOnDay } from './answers.mjs'
import { COURT_MIN_BATCHES, teammateCourtBonus, verdictsOnDay } from './batches.mjs'
import { counsels } from './dialogue.mjs'
import { rules } from './rules.mjs'
import { num, signed } from './say.mjs'
import { book, slotFor, winsOf } from './turns.mjs'

// One decree per turn. Each rewards a different way of spending your attention,
// paired with a catch so every morning is a real trade.
export const decrees = {
  lamps: {
    name: 'Night of Lanterns',
    icon: 'lantern',
    advisor: 'warden',
    rule: 'Bounties for lifting the mist pay double.',
    catch: 'Lit cities send half tribute.',
    short: 'mist pays double',
    catchShort: 'lit tribute halved',
  },
  harbor: {
    name: 'Clear the Harbors',
    icon: 'crate',
    advisor: 'harbormaster',
    rule: 'Repository errands earn 15 extra gold. Mist bounties stay the same.',
    catch: 'Planned tasks lose their 5-gold bonus.',
    short: 'errands +15',
    catchShort: 'no planned bonus',
  },
  roads: {
    name: 'Open the Roads',
    icon: 'branch',
    advisor: 'courier',
    rule: 'Finishing a task that unblocks other work, resupplying an upstream pin, or clearing a Keystone threat earns 20 extra gold.',
    catch: 'No Guildhall bonus today.',
    short: 'roads +20',
    catchShort: 'no Guildhall bonus',
  },
  tour: {
    name: 'The Grand Tour',
    icon: 'flag',
    advisor: 'chronicler',
    rule: 'Your first completion in each new city earns 15 extra gold, up to four cities.',
    catch: 'Later tasks in the same city pay the 2-gold minimum.',
    short: 'new city +15 (max 4)',
    catchShort: 'repeats pay 2 gold',
  },
  focus: {
    name: 'One Great Work',
    icon: 'hammer',
    advisor: 'architect',
    rule: 'Each completion after the first in a city earns 5 extra gold, up to 40 a turn.',
    catch: 'Other cities send no tribute.',
    short: 'same city +5',
    catchShort: 'other tribute stops',
  },
  wager: {
    name: 'The Fox’s Wager',
    icon: 'crown',
    advisor: 'fox-wager',
    rule: 'Finish all three planned orders for 60 extra gold.',
    catch: 'Costs 20 gold upfront to enter.',
    short: 'full plan +60',
    catchShort: 'costs 20 gold upfront',
  },
  bulwark: {
    name: 'Hold the Walls',
    icon: 'shield',
    advisor: 'architect',
    rule: 'Clearing CVEs, secrets, broken CI, CRAN checks or conflicts earns 25 extra gold.',
    catch: 'Wonder building pauses today.',
    short: 'defenses +25',
    catchShort: 'wonders pause',
  },
  gates: {
    name: 'Open the Gates',
    icon: 'globe',
    advisor: 'courier',
    rule: 'Community milestones, Allied review duties, Foreign Port treaties, and Envoy replies earn 10 extra gold.',
    catch: 'No Observatory bonus today.',
    short: 'diplomacy +10',
    catchShort: 'no Observatory bonus',
  },
  court: {
    name: 'Hear the Court',
    icon: 'scroll',
    advisor: 'courier',
    rule: 'Making the day at the review desk pays 30 extra gold.',
    catch: 'Morning dispatch suggests one fewer build.',
    short: 'day made +30',
    catchShort: '1 fewer build',
  },
}

export function decreeEarnedCount(game, slot = slotFor(game)) {
  return winsOf(game, slot).length + verdictsOnDay(game, slot.day).length + answersOnDay(game, slot.day).length
}

export function decree(game) {
  if (game?.decree?.turn !== game?.turn || !decrees[game?.decree?.id]) return null
  const stake = Number.isFinite(game.decree.stake) && game.decree.stake > 0 ? game.decree.stake : 0
  return { id: game.decree.id, ...decrees[game.decree.id], ...(stake ? { stake } : {}) }
}

// `wins` holds the completions already credited that day.
export function decreeBonus(id, t, wins, { legacy = false } = {}) {
  if (id === 'lamps') return t.kind === 'quiet' ? t.bounty * rules.lamps : 0
  if (id === 'harbor') return t.source === 'errand' && t.kind !== 'quiet' ? rules.harbor : 0
  if (id === 'bulwark') return t.source === 'errand' && t.defense ? rules.bulwark : 0
  if (id === 'gates') return ['review_duty', 'envoy_reply'].includes(t.kind) || t.diplomacy ? rules.gates : 0
  if (id === 'roads') return t.unlocks?.length || t.kind === 'resupply' || t.keystone ? rules.roads : 0
  if (id === 'tour') {
    const visited = new Set(wins.map((e) => e.project))
    if (visited.has(t.project)) return 0
    return !legacy && visited.size >= rules.tourCities ? 0 : rules.tour
  }
  if (id === 'focus') {
    const repeats = wins.length - new Set(wins.map((e) => e.project)).size
    const left = Math.max(0, rules.focusMost - repeats * rules.focus)
    return wins.some((e) => e.project === t.project) ? Math.min(rules.focus, left) : 0
  }
  return 0
}

const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`
const signedGold = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '~0') + ' gold'

function wonderCount(game, type) {
  const built = Array.isArray(game?.built) ? game.built : []
  return built.filter((i) => i % 3 === type).reduce((sum, i) => sum + 1 + (game?.raised?.[i] || 0), 0)
}

function risingWonderCount(game) {
  if (!Array.isArray(game?.history)) return 0
  const sites = new Set()
  let wins = 0
  for (const e of game.history) {
    if (e.kind === 'complete' && !e.pausedWonder) wins++
    else if (e.kind === 'ground' && Number.isInteger(e.wonder) && !sites.has(e.wonder)) {
      const currentRank =
        Array.isArray(game.built) && game.built.includes(e.wonder) ? 1 + (game.raised?.[e.wonder] || 0) : 0
      if (e.rank === currentRank + 1 && wins < 3) sites.add(e.wonder)
    }
  }
  return sites.size
}

// Rough estimate of what each decree could net on today's board, net of its catch.
// Explicitly labeled as an estimate so players read it as guidance, not a promise.
export function forecastDecree(id, game = {}, signals = {}) {
  const {
    misted = 0,
    mistBounties = null,
    errands = 0,
    roads = 0,
    supplyDrift = 0,
    keystones = 0,
    threats = 0,
    publicCities = 0,
    alliedDuties = 0,
    envoyReplies = 0,
    foreignPorts = 0,
    openCities = null,
    maxCityTasks = null,
    readyTasks = null,
    planned = null,
    lampsLoss = null,
    focusLoss = null,
    observatory = null,
    guildhall = null,
    risingWonders = null,
    batches = 0,
  } = signals

  const obsBonus = observatory ?? wonderCount(game, 0) * rules.observatory
  const guildBonus = guildhall ?? wonderCount(game, 1) * rules.guildhall
  const rising = risingWonders ?? risingWonderCount(game)
  const knownBoardTasks = misted + errands + threats + roads + supplyDrift + alliedDuties + envoyReplies
  const boardTasks = readyTasks ?? (knownBoardTasks > 0 ? knownBoardTasks : 3)
  const expectedPlanned =
    planned != null ? Math.min(3, Math.max(planned, Math.min(3, boardTasks))) : Math.min(3, boardTasks)
  const current = decree(game)
  const alreadyWager = current?.id === 'wager'
  const prevStake = current && Number.isFinite(game?.decree?.stake) && game.decree.stake > 0 ? game.decree.stake : 0
  const goldAvailable = (Number.isFinite(game?.gold) ? game.gold : 0) + prevStake

  if (id === 'lamps') {
    const bounties =
      Array.isArray(mistBounties) && mistBounties.length
        ? [...mistBounties].sort((a, b) => b - a).slice(0, 2)
        : Array(Math.min(2, misted)).fill(35)
    const count = bounties.length
    const gain = bounties.reduce((sum, b) => sum + b * rules.lamps, 0)
    const cost = lampsLoss ?? 0
    const net = gain - cost
    const detail = count
      ? `+${gain} from ${plural(count, 'misted city', 'misted cities')}${cost ? `, −${cost} lit tribute` : ''}`
      : cost
        ? `no misted cities; −${cost} lit tribute`
        : 'no misted cities today'
    return { net, gain, cost, summary: `Estimate: ${signedGold(net)}`, detail, affordable: true, stake: 0 }
  }

  if (id === 'harbor') {
    const count = Math.min(4, errands)
    const gain = count * rules.harbor
    const cost = expectedPlanned * rules.planned
    const net = gain - cost
    const detail = count
      ? `+${gain} for ${plural(count, 'errand')}${cost ? `, −${cost} planned bonus` : ''}`
      : cost
        ? `no open errands; −${cost} planned bonus`
        : 'no open errands today'
    return { net, gain, cost, summary: `Estimate: ${signedGold(net)}`, detail, affordable: true, stake: 0 }
  }

  if (id === 'roads') {
    const count = Math.min(3, roads + supplyDrift + keystones)
    const gain = count * rules.roads
    const extraCities = openCities != null ? Math.min(2, Math.max(0, openCities - 1)) : count > 1 ? 1 : 0
    const cost = guildBonus * extraCities
    const net = gain - cost
    const detail = count
      ? `+${gain} for ${plural(count, 'road')}${cost ? `, −${cost} Guildhall` : ''}`
      : cost
        ? `no unblocking tasks; −${cost} Guildhall`
        : 'no unblocking tasks ready'
    return { net, gain, cost, summary: `Estimate: ${signedGold(net)}`, detail, affordable: true, stake: 0 }
  }

  if (id === 'tour') {
    const cities =
      openCities != null
        ? Math.min(rules.tourCities, openCities)
        : knownBoardTasks > 0
          ? Math.min(2, knownBoardTasks)
          : 2
    const gain = cities * rules.tour
    const assumedTasks = Math.min(3, boardTasks)
    const repeats = Math.max(0, assumedTasks - cities)
    const cost = repeats * Math.max(0, rules.taskFirst - rules.taskRest)
    const net = gain - cost
    const detail = cities
      ? `+${gain} across ${plural(cities, 'city', 'cities')}${cost ? `, −${cost} on ${plural(repeats, 'repeat task')}` : ', no repeat cut'}`
      : 'no open cities with ready tasks'
    return { net, gain, cost, summary: `Estimate: ${signedGold(net)}`, detail, affordable: true, stake: 0 }
  }

  if (id === 'focus') {
    const depth = maxCityTasks != null ? Math.min(6, maxCityTasks) : knownBoardTasks > 0 ? Math.min(4, knownBoardTasks) : 4
    const repeats = Math.max(0, depth - 1)
    const gain = Math.min(rules.focusMost, repeats * rules.focus)
    const cost = focusLoss ?? 0
    const net = gain - cost
    const detail = repeats
      ? `+${gain} for ${plural(repeats, 'repeat')} in one city${cost ? `, −${cost} other tribute` : ''}`
      : cost
        ? `no repeat work queued; −${cost} other tribute`
        : 'needs repeat work in one city'
    return { net, gain, cost, summary: `Estimate: ${signedGold(net)}`, detail, affordable: true, stake: 0 }
  }

  if (id === 'wager') {
    const stake = rules.wagerStake
    const affordable = alreadyWager || goldAvailable >= stake
    const fullLikely = boardTasks >= 3
    const gain = fullLikely ? rules.wager : 0
    const cost = stake
    const net = gain - cost
    const short = Math.max(0, stake - goldAvailable)
    const detail = !affordable
      ? `need ${short} more gold for the ${stake}-gold stake`
      : fullLikely
        ? `+${gain} if all 3 planned orders finish, −${stake} stake`
        : `fewer than 3 ready tasks; −${stake} stake`
    return { net, gain, cost, summary: `Estimate: ${signedGold(net)}`, detail, affordable, stake, short }
  }

  if (id === 'bulwark') {
    const count = Math.min(3, threats)
    const gain = count * rules.bulwark
    const cost = 0
    const net = gain
    const pauseNote = rising ? `pauses ${plural(rising, 'rising wonder')}` : 'wonder building pauses'
    const detail = count
      ? `+${gain} for ${plural(count, 'defense')}; ${pauseNote}`
      : `no active defenses; ${pauseNote}`
    return { net, gain, cost, summary: `Estimate: ${signedGold(net)}`, detail, affordable: true, stake: 0, pausedWonders: rising }
  }

  if (id === 'gates') {
    const activeDiplo = alliedDuties + envoyReplies
    const count = activeDiplo
      ? Math.min(4, activeDiplo + (publicCities > 0 ? 1 : 0))
      : publicCities > 0 || foreignPorts > 0
        ? 1
        : 0
    const gain = count * rules.gates
    const cost = boardTasks > 0 ? obsBonus : 0
    const net = gain - cost
    const detail = count
      ? `+${gain} from diplomacy${cost ? `, −${cost} Observatory` : ''}`
      : cost
        ? `no diplomacy queued; −${cost} Observatory`
        : 'no open diplomacy today'
    return { net, gain, cost, summary: `Estimate: ${signedGold(net)}`, detail, affordable: true, stake: 0 }
  }

  if (id === 'court') {
    const ready = batches >= COURT_MIN_BATCHES
    const gain = ready ? rules.court : 0
    return {
      net: gain,
      gain,
      cost: 0,
      summary: `Estimate: ${signedGold(gain)}`,
      detail: ready
        ? 'pays with your third verdict; 1 fewer build in Morning dispatch'
        : 'waits until enough batches are on the desk',
      affordable: true,
      stake: 0,
    }
  }

  return { net: 0, gain: 0, cost: 0, summary: 'Estimate: ~0 gold', detail: '', affordable: true, stake: 0 }
}

function scoredCounsel(game, signals = {}, { lastId = null } = {}) {
  const {
    misted = 0,
    errands = 0,
    roads = 0,
    busiest = '',
    threats = 0,
    publicCities = 0,
    supplyDrift = 0,
    keystones = 0,
    alliedDuties = 0,
    envoyReplies = 0,
    foreignPorts = 0,
    batches = 0,
  } = signals
  const roadCount = roads + supplyDrift + keystones
  const gateCount = publicCities + alliedDuties + envoyReplies + foreignPorts
  const courtReady = batches >= COURT_MIN_BATCHES
  const last = lastId !== null ? lastId : game?.decree?.turn === (game?.turn || 0) - 1 ? game.decree.id : ''

  const entries = [
    ['bulwark', threats > 0, threats, threats ? 10 + threats * 4 : -100],
    ['court', courtReady, batches, courtReady ? Math.min(28, 16 + batches * 3) : -100],
    ['lamps', misted > 0, misted, misted ? Math.min(12, misted * 2) : -100],
    ['harbor', errands > 0, errands, errands ? Math.min(12, errands * 2) : -100],
    ['roads', roadCount > 0, roadCount, roadCount ? Math.min(12, roadCount * 2) : -100],
    ['tour', true, busiest, 4],
    ['focus', true, 0, 3],
    ['wager', true, 0, 0],
    ['gates', gateCount > 0, gateCount, gateCount ? Math.min(10, alliedDuties * 3 + envoyReplies * 3 + (foreignPorts ? 2 : 0)) : -100],
  ]

  return entries
    .map(([id, active, about, fit]) => {
      const forecast = forecastDecree(id, game, signals)
      const base = active ? forecast.net + fit : -200 + forecast.net
      const affordablePenalty = forecast.affordable ? 0 : -120
      const raw = base + affordablePenalty
      const score = id === last ? (raw > 0 ? raw / 4 : raw - 25) : raw
      return {
        id,
        ...decrees[id],
        why: counsels[id](about),
        forecast,
        active,
        score,
      }
    })
    .sort((a, b) => b.score - a.score || b.forecast.net - a.forecast.net)
}

function pickOffers(ranked, limit = 3) {
  const eligible = ranked.filter((d) => d.id !== 'court' || d.active)
  const active = eligible.filter((d) => d.active)
  const pool = active.length >= limit ? active : eligible
  const picked = pool.slice(0, limit)
  if (picked.length < limit) return picked
  // Guarantee the affordable decree with the best board forecast across all
  // eligible candidates is on the table, even if active board-fit picks forecast worse.
  const affordable = eligible.filter((d) => d.forecast?.affordable !== false)
  const best = affordable.reduce((top, d) => (!top || d.forecast.net > top.forecast.net ? d : top), null)
  if (best && !picked.some((d) => d.id === best.id)) {
    picked[limit - 1] = best
  }
  return picked
}

// Describe specific decree IDs (for example saved Paper rerolls) with live
// counsel text and today's forecast.
export function describeOffers(ids, game, signals = {}) {
  const byId = new Map(scoredCounsel(game, signals).map((d) => [d.id, d]))
  return ids.map((id) => byId.get(id)).filter(Boolean)
}

// The fox reads the realm and puts its favorite first, while keeping the
// highest-forecast affordable decree on the table. The previous decree drops
// down the list, so two turns rarely feel the same.
export function counsel(game, signals = {}) {
  return pickOffers(scoredCounsel(game, signals), 3)
}

// Paper unlock (`fresh_decrees`): draw three decrees not currently on the table.
export function freshCounsel(game, signals = {}, excluded = []) {
  const skip = new Set(excluded)
  const ranked = scoredCounsel(game, signals).filter((d) => d.id !== 'court' || d.active)
  const fresh = ranked.filter((d) => !skip.has(d.id))
  if (fresh.length >= 3) return pickOffers(fresh, 3)
  const rest = ranked.filter((d) => !fresh.some((f) => f.id === d.id))
  return [...fresh, ...rest].slice(0, 3)
}

// Glass Lenses unlock (`preview_tomorrow_decrees`): preview tomorrow morning's
// three offered decrees, accounting for today's decree stepping down tomorrow.
export function tomorrowCounsel(game, signals = {}) {
  const current = decree(game)?.id || ''
  return pickOffers(scoredCounsel({ ...game, turn: (game?.turn || 1) + 1 }, signals, { lastId: current }), 3)
}

export function decreeLocked(game, earned = 0) {
  const current = decree(game)
  if (!current) return false
  if (game.decree.earned !== earned) return true
  const at = Number.isFinite(game.decree.at) ? game.decree.at : 0
  if (
    (game.history || []).some(
      (e) =>
        e &&
        e.turn === game.turn &&
        Number.isFinite(e.decreeGain) &&
        e.decreeGain > 0 &&
        (!e.decree || e.decree === current.id) &&
        (!at || !Number.isFinite(e.time) || e.time >= at),
    )
  ) {
    return true
  }
  if (current.id === 'court') {
    const day = game.day || slotFor(game).day
    if (teammateCourtBonus(game, day, at) > 0) return true
  }
  return false
}

export function canProclaim(game, id, earned = 0) {
  if (!decrees[id]) return { ok: false, reason: 'Unknown decree.', stake: 0 }
  const current = decree(game)
  if (decreeLocked(game, earned)) {
    return { ok: false, reason: 'Today’s decree stands until the day ends.', stake: 0 }
  }
  const prevStake = current && Number.isFinite(game.decree.stake) && game.decree.stake > 0 ? game.decree.stake : 0
  if (current?.id === id) return { ok: true, reason: '', stake: prevStake, keeping: true }
  const stake = id === 'wager' ? rules.wagerStake : 0
  const available = (Number.isFinite(game?.gold) ? game.gold : 0) + prevStake
  if (stake > available) {
    return {
      ok: false,
      reason: `Need ${stake - available} more gold to enter ${decrees.wager.name} (${stake} gold stake).`,
      stake,
      short: stake - available,
    }
  }
  return { ok: true, reason: '', stake }
}

// A decree can be swapped until something has been earned under it.
// Swapping away from The Fox's Wager before earning anything refunds its stake.
export function proclaim(game, id, earned, now = Date.now()) {
  const check = canProclaim(game, id, earned)
  if (!check.ok) return false
  const current = decree(game)
  if (current?.id === id) return true
  const prevStake = current && Number.isFinite(game.decree.stake) && game.decree.stake > 0 ? game.decree.stake : 0
  book(game, now)
  if (prevStake > 0) {
    game.gold = (game.gold || 0) + prevStake
    if (Array.isArray(game.history)) {
      const idx = game.history.findIndex(
        (e) => e.kind === 'decree' && e.decree === 'wager' && e.turn === game.turn && e.gold === -prevStake,
      )
      if (idx >= 0) game.history.splice(idx, 1)
    }
  }
  const stake = id === 'wager' ? rules.wagerStake : 0
  if (stake > 0) {
    game.gold = (game.gold || 0) - stake
    if (Array.isArray(game.history)) {
      game.history.unshift({
        kind: 'decree',
        decree: 'wager',
        title: `${decrees.wager.name} · Stake`,
        gold: -stake,
        time: now,
        turn: game.turn,
        day: game.day,
      })
    }
  }
  game.decree = {
    id,
    turn: game.turn,
    earned,
    at: now,
    tracked: true,
    ...(stake > 0 ? { stake } : {}),
  }
  return true
}

const catchReason = {
  lamps: 'in lit-city tribute',
  harbor: 'in planned-task bonuses',
  roads: 'in Guildhall bonuses',
  tour: 'on repeat tasks in the same city',
  focus: 'in tribute from other cities',
  wager: 'for the entry stake',
  gates: 'in Observatory bonuses',
}

// Plain-English summary of what a decree earned and gave up, shared by the
// morning report and the close-the-day screen.
export function describeDecreeSummary(summary, { open = false } = {}) {
  if (!summary || !decrees[summary.id]) return null
  const earnedText = `Earned +${num(summary.earned)} gold${open && !summary.earned ? ' so far' : ''}`
  let gaveUpText
  if (summary.id === 'bulwark') {
    if (summary.pausedTasks > 0 && summary.risingWonders > 0) {
      gaveUpText = `Gave up wonder progress (${plural(summary.pausedTasks, 'task')} held back while wonder building paused)`
    } else if (summary.pausedTasks > 0) {
      gaveUpText = `Wonder building paused (${plural(summary.pausedTasks, 'task')} finished while paused)`
    } else {
      gaveUpText = `Wonder building paused${open ? ' today' : ''}`
    }
  } else if (summary.id === 'court') {
    gaveUpText = open
      ? 'Morning dispatch suggests one fewer build'
      : 'Morning dispatch suggested one fewer build'
  } else if (summary.tributePending) {
    gaveUpText =
      summary.id === 'lamps'
        ? 'Lit-city tribute halved (settling once projects are checked)'
        : 'Other cities’ tribute stopped (settling once projects are checked)'
  } else if (!summary.tracked) {
    gaveUpText = 'Catch not recorded on this older turn'
  } else {
    const why = catchReason[summary.id] || ''
    gaveUpText = `Gave up ${num(summary.gaveUp)} gold${why ? ' ' + why : ''}`
  }
  const showNet = summary.id !== 'bulwark' && summary.id !== 'court' && !summary.tributePending && summary.tracked
  const netText = showNet
    ? `Net ${signed(summary.net)} gold`
    : ''
  return { earnedText, gaveUpText, netText, line: `${earnedText} · ${gaveUpText}` }
}
