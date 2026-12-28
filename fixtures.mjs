import { today } from './public/calendar.mjs'
import { settleDays, turnOver } from './public/turns.mjs'

// Invented projects for the tests, settled across the three maps.
export const pins = [
  ['tidepool', 'moth', 'foxglove', 'birdsong', 'inkwell', 'lanternfish'],
  ['saltmarsh', 'kite', 'pebble', 'thistle', 'comet', 'brook'],
  ['acorn', 'acorn.two', 'acorn-service', 'bramble', 'quartz', 'paper-boats'],
]

// End the day in play and settle it, as the game does after 4 a.m.
export function nightfall(game, lights = null, postures = null) {
  const rec = turnOver(game) || turnOver(Object.assign(game, { day: today() }))
  return settleDays(game, () => ({ lights, postures })).find((p) => p.rec === rec)
}
