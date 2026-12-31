// A finished city can raise the district that suits its calling, in three paid
// steps. These are the rules. district-view.mjs draws them.
//
// The save keeps `game.districts[projectId]`, a list in the order they were
// started. The first stands on the city's first site and the second on the other:
//   calling  whose district it is. It stays when the city's calling changes.
//   built    how many of its steps are paid for, from 1 to 3.
//   prices   what each step costs, set when the ground was broken.
//
// A district pays nothing and changes no level, wonder, age or tribute.

import { usualPay } from './breakthrough-rules.mjs'
import { calling, callingOf, takesCalling } from './calling.mjs'
import { earned, record } from './game.mjs'

// The completions a city needs first.
export const OPENS = 36
// What each step costs, in usual days.
export const SHARES = [1, 2, 3]
export const STEPS = SHARES.length
// Each city has two checked sites on its map.
export const SITES = 2
// A usual day for a player whose recent days earned next to nothing.
const LEAST = 50

export const districtsOf = (game, id) => (Object.hasOwn(game?.districts || {}, id) ? game.districts[id] : [])
export const isFinished = ({ built }) => built >= STEPS

// Today's prices. A day counts once it is over, so they hold until tomorrow.
export function pricesToday(game) {
  const usual = Math.max(LEAST, usualPay(game))
  return SHARES.map((days) => Math.round((days * usual) / 5) * 5)
}
const pricesOf = (game, district) => district.prices || pricesToday(game)

// The steps still to pay for, and how much more the next one needs.
function bill(game, district) {
  const due = pricesOf(game, district).slice(district.built)
  return { price: due[0] || 0, total: due.reduce((sum, n) => sum + n, 0), short: Math.max(0, (due[0] || 0) - game.gold) }
}

// Everything a city's panel says about its districts: the ones it has, and what
// it could start. `placed` is whether the city stands on the map.
export function prospects(game, project, { placed = true, light = null } = {}) {
  const { id } = project
  const begun = districtsOf(game, id).map((d) => ({ ...d, ...bill(game, d) }))
  const now = takesCalling(game, project, light) ? callingOf(game, id) : ''
  const left = Math.max(0, OPENS - earned(game).filter((e) => e.project === id).length)
  const next = { calling: now, built: 0, prices: pricesToday(game), left }
  const state =
    now && begun.some((d) => d.calling === now) ? 'begun'
    : begun.length >= SITES ? 'full'
    : !now ? 'choose'
    : left ? 'early'
    : !placed ? 'unplaced'
    : 'open'
  return { begun, next: { ...next, ...bill(game, next), state } }
}

const deeds = [
  (name) => `Ground broken for the ${name} district`,
  (name) => `The walls of the ${name} district are up`,
  (name) => `The ${name} district is finished`,
]

// Pay for the next step of one district, or break ground for a new one. Returns
// the district as it now stands, or null when nothing was paid.
export function raiseDistrict(game, project, kind, { name = project.id, ...where } = {}) {
  const { id } = project
  // Without a place on the map there is nowhere to build.
  if (where.placed === false) return null
  const { begun, next } = prospects(game, project, where)
  const old = begun.find((d) => d.calling === kind)
  if (!calling(kind) || (old ? isFinished(old) : next.state !== 'open' || next.calling !== kind)) return null
  const { price, short } = old || next
  if (short) return null
  const list = ((game.districts ||= {})[id] ||= [])
  if (!old) list.push({ calling: kind, built: 0, prices: next.prices })
  const district = list.find((d) => d.calling === kind)
  // A save that lost its prices takes today's for the steps that are left.
  district.prices ||= pricesToday(game)
  game.gold -= price
  district.built++
  record(game, 'district', `${deeds[district.built - 1](calling(kind).name)} · ${name}`, {
    project: id,
    district: kind,
    step: district.built,
    gold: -price,
  })
  return district
}

// The day a district was finished, or '' when the Chronicle doesn't say.
export const finishedOn = (game, id, kind) =>
  game.history.find((e) => e.kind === 'district' && e.project === id && e.district === kind && e.step === STEPS)?.day || ''

// ------------------------------------------------------------------- the news

// Cities that can break ground and haven't been told so. Each is told once.
export function newlyOpen(game, projects, light = null) {
  const told = new Set(game.districtsTold)
  return projects.filter(
    (p) => p && !told.has(p.id) && !districtsOf(game, p.id).length && prospects(game, p, { light }).next.state === 'open',
  )
}
export function markTold(game, projects) {
  game.districtsTold = [...new Set([...(game.districtsTold || []), ...projects.map((p) => p.id)])]
}

// ------------------------------------------------------------------- the save

// Keep a district even if this version doesn't know its calling. Its steps were
// paid for, and a later version may.
export function tidyDistricts(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const clean = {}
  for (const [id, list] of Object.entries(raw)) {
    if (!id || !Array.isArray(list)) continue
    const districts = []
    for (const d of list) {
      if (!d || typeof d.calling !== 'string' || !d.calling || !(Number.isInteger(d.built) && d.built > 0)) continue
      if (districts.some((other) => other.calling === d.calling)) continue
      const priced = Array.isArray(d.prices) && d.prices.length === STEPS && d.prices.every((n) => Number.isInteger(n) && n > 0)
      districts.push({ calling: d.calling, built: Math.min(STEPS, d.built), ...(priced ? { prices: [...d.prices] } : {}) })
    }
    if (districts.length) clean[id] = districts
  }
  return Object.keys(clean).length ? clean : undefined
}
export function tidyTold(raw) {
  const ids = Array.isArray(raw) ? [...new Set(raw.filter((id) => typeof id === 'string' && id))] : []
  return ids.length ? ids : undefined
}
