// A folly is a large decoration for the world map. These are the rules.
// folly-view.mjs draws them, and folly-play.mjs lets the player place them.
//
// There is one of each in the realm. The save keeps two things:
//   game.follies[id]  the spot a raised folly stands on, or '' while it is put
//                     away, and the day it was raised.
//   game.footing      the one folly being saved for: `folly`, its `spot`, the
//                     `price` set on the day the footing was laid, what has been
//                     `paid`, and whether the player was `told` there is enough.
//
// A folly pays nothing and changes no level, wonder, age or tribute.

import { priceIn } from './breakthrough-rules.mjs'
import { isDay } from './calendar.mjs'
import { record, slotFor } from './game.mjs'
import { maps } from './world.mjs'

// In the order of their cells in each region's painting, cheapest first. `days`
// is the price in usual days.
export const FOLLIES = [
  { id: 'sundial', name: 'Great Sundial', days: 2 },
  { id: 'fountain', name: 'Cascade Fountain', days: 3 },
  { id: 'tree', name: 'Lantern Tree', days: 5 },
  { id: 'gate', name: 'Moon Gate', days: 8 },
  { id: 'wheel', name: 'Starlight Wheel', days: 12 },
]
// What a footing costs, in usual days. It counts toward the price.
export const FOOTING = 1
const byId = new Map(FOLLIES.map((f) => [f.id, f]))
export const folly = (id) => byId.get(id) || null

// The places a folly can stand. They belong to the map, so nothing the player
// does with cities or wonders moves one.
export const spots = maps.flatMap((map, region) => map.follySpots.map((spot) => ({ ...spot, region })))
export const spotOf = (id) => spots.find((s) => s.id === id) || null

const raised = (game, id) => (Object.hasOwn(game?.follies || {}, id) ? game.follies[id] : null)
// Follies wait for the player's first wonder.
export const isOpen = (game) => !!game.built.length || !!game.footing || !!Object.keys(game.follies || {}).length

// The spots `id` could take. A folly this version can't draw still holds its own.
export function openSpots(game, id = '', region = null) {
  const taken = new Set(Object.entries(game.follies || {}).flatMap(([other, { spot }]) => (other === id ? [] : spot)))
  if (game.footing && game.footing.folly !== id) taken.add(game.footing.spot)
  return spots.filter((s) => !taken.has(s.id) && (region === null || s.region === region))
}

// Where one folly stands in the player's plans. `state` is one of:
//   standing  on the map            away   raised, and put away
//   laid      its footing is down   ready  the player can pay for it
//   footing   its footing could be laid, if `foot` isn't still `footShort`
//   waiting   another folly has the footing
// `left` is what there is still to pay, and `short` how much of it is missing.
export function prospect(game, id) {
  const own = raised(game, id)
  if (own) return { id, state: spotOf(own.spot) ? 'standing' : 'away', spot: spotOf(own.spot), day: own.day, price: 0, left: 0, short: 0 }
  const laid = game.footing?.folly === id ? game.footing : null
  // A footing that lost its price takes today's.
  const price = laid?.price || priceIn(game, folly(id).days)
  const left = Math.max(0, price - (laid?.paid || 0))
  const foot = priceIn(game, FOOTING)
  return {
    id, price, left, foot,
    state: laid ? 'laid' : game.gold >= price ? 'ready' : game.footing ? 'waiting' : 'footing',
    spot: spotOf(laid?.spot),
    short: Math.max(0, left - game.gold),
    footShort: Math.max(0, foot - game.gold),
  }
}
export const footingOf = (game) => (folly(game.footing?.folly) ? prospect(game, game.footing.folly) : null)
// What stands in a region, as prospects, and the footing if it is there.
export const standingIn = (game, region) =>
  FOLLIES.map((f) => prospect(game, f.id)).filter((p) => ['standing', 'laid'].includes(p.state) && p.spot?.region === region)

const isFree = (game, id, spot) => openSpots(game, id).some((s) => s.id === spot)
const stand = (game, id, spot, day) => ((game.follies ||= {})[id] = { spot, day })

// Pay for a folly, or for the rest of one whose footing is laid. It rises at
// once. Returns what was paid, or null when nothing was.
export function raiseFolly(game, id, spot) {
  if (!folly(id) || !isOpen(game) || !isFree(game, id, spot)) return null
  const { state, left, short } = prospect(game, id)
  if (!['ready', 'laid'].includes(state) || short) return null
  game.gold -= left
  if (state === 'laid') delete game.footing
  stand(game, id, spot, slotFor(game).day)
  record(game, 'folly', `The ${folly(id).name} raised at ${spotOf(spot).name}`, { folly: id, deed: 'raised', gold: -left })
  return left
}

// Start saving for one the player can't afford yet. This sets its price.
export function layFooting(game, id, spot) {
  if (!folly(id) || !isOpen(game) || !isFree(game, id, spot)) return null
  const { state, price, foot, footShort } = prospect(game, id)
  if (state !== 'footing' || footShort) return null
  game.gold -= foot
  game.footing = { folly: id, spot, price, paid: foot }
  record(game, 'folly', `Footing laid for the ${folly(id).name} at ${spotOf(spot).name}`, { folly: id, deed: 'footing', gold: -foot })
  return foot
}

// Give up the footing and take back what it cost. The Chronicle keeps the sum
// as `returned`, not as `gold`, so nothing that adds up earnings counts it.
export function giveUp(game) {
  if (!game.footing) return null
  const { folly: id, paid } = game.footing
  game.gold += paid
  delete game.footing
  record(game, 'folly', `Footing given up${folly(id) ? ` for the ${folly(id).name}` : ''}`, { folly: id, deed: 'returned', returned: paid })
  return paid
}

// Moving is free, for a folly and for a footing.
export function moveFolly(game, id, spot) {
  if (!isFree(game, id, spot)) return false
  if (game.footing?.folly === id) game.footing.spot = spot
  else if (raised(game, id)) game.follies[id].spot = spot
  else return false
  return true
}
export function putAway(game, id) {
  if (!raised(game, id)?.spot) return false
  game.follies[id].spot = ''
  return true
}

// ------------------------------------------------------------------- the news

// What the player hasn't been told yet: that there are follies, or that there is
// now enough for the one they are saving for. Each is told once.
export function news(game) {
  if (!game.folliesTold && game.built.length && !game.footing && !game.follies) return { kind: 'open' }
  const laid = footingOf(game)
  return laid && !laid.short && !game.footing.told ? { kind: 'enough', id: laid.id } : null
}
export function markTold(game, { kind }) {
  if (kind === 'enough') game.footing.told = true
  else game.folliesTold = true
}

// ------------------------------------------------------------------- the save

const isMap = (raw) => !!raw && typeof raw === 'object' && !Array.isArray(raw)
const isSum = (n) => Number.isInteger(n) && n >= 0

// Keep a folly or a spot this version doesn't know. It was paid for, and a later
// version may know it. Two can't share a spot, so the second is put away.
export function tidyFollies(raw) {
  if (!isMap(raw)) return undefined
  const clean = {}
  const taken = new Set()
  for (const [id, own] of Object.entries(raw)) {
    if (!id || !isMap(own)) continue
    const spot = typeof own.spot === 'string' && !taken.has(own.spot) ? own.spot : ''
    if (spot) taken.add(spot)
    clean[id] = { spot, day: isDay(own.day) ? own.day : '' }
  }
  return Object.keys(clean).length ? clean : undefined
}
// A footing that lost what was paid takes it from the Chronicle.
export function tidyFooting(raw, follies, history = []) {
  if (!isMap(raw) || typeof raw.folly !== 'string' || !raw.folly || Object.hasOwn(follies || {}, raw.folly)) return undefined
  const entry = history.find((e) => e?.kind === 'folly' && e.folly === raw.folly && e.deed === 'footing')
  const spot = typeof raw.spot === 'string' && !Object.values(follies || {}).some((f) => f.spot === raw.spot) ? raw.spot : ''
  return {
    folly: raw.folly,
    spot,
    ...(isSum(raw.price) && raw.price ? { price: raw.price } : {}),
    paid: isSum(raw.paid) ? raw.paid : Math.max(0, -entry?.gold || 0),
    ...(raw.told === true ? { told: true } : {}),
  }
}
