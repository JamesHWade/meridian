import { days, earned, record } from './game.mjs'
import { islands, fare } from './world.mjs'

export { islands, fare }

// The first crossing follows every completion. Later ones count city-days, so
// they last about as long for someone with one agent as for someone with ten.
export function voyage(game) {
  const embarked = game.history.find((e) => e.kind === 'embark')
  const lap = embarked?.lap || 1
  const log = game.history.filter((e) => e.kind === 'discovery' && (e.lap || 1) === lap)
  const ports = new Set([0, ...log.map((e) => e.island)])
  const available = islands.flatMap((p, n) => (!ports.has(n) && ports.has(p.from) ? [n] : []))
  const target = available.includes(game.course) ? game.course : available[0]
  const travelled = embarked ? days(game) - embarked.days : earned(game).length
  const miles = travelled - log.reduce((sum, e) => sum + e.sailed, 0)
  const missing = target ? Math.max(0, islands[target].miles - miles) : 0
  // Treasure keeps pace with what gold buys by then. Charters stay dearer.
  const scale = lap === 1 ? 1 : 10 * (lap - 1)
  const loot = (n) => islands[n].loot * scale
  return { lap, ports, available, target, miles, missing, price: missing * fare * scale, loot, log }
}

export const charted = (game) => voyage(game).ports.size === islands.length

// Set out again once every shore is known. The mist closes behind the ship.
export function embark(game) {
  if (!charted(game)) return false
  const lap = voyage(game).lap + 1
  delete game.course
  record(game, 'embark', 'Set sail on voyage ' + lap, { lap, days: days(game) })
  return true
}

export function sail(game, charter = false) {
  const landfalls = []
  while (true) {
    const { lap, target, missing, price, loot } = voyage(game)
    if (!target || (missing && (!charter || price > game.gold))) break
    const island = islands[target]
    const gold = loot(target) - price
    game.gold += gold
    record(game, 'discovery', (lap > 1 ? 'Returned to ' : 'Discovered ') + island.name, {
      island: target,
      sailed: island.miles - missing,
      price,
      gold,
      ...(lap > 1 ? { lap } : {}),
    })
    delete game.course
    landfalls.push(target)
    charter = false
  }
  return landfalls
}

export function steer(game, target) {
  if (!voyage(game).available.includes(target)) return false
  game.course = target
  sail(game)
  return true
}
