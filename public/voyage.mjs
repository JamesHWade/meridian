import { earned, record } from './game.mjs'
import { islands, fare } from './world.mjs'

export { islands, fare }

export function voyage(game) {
  const log = game.history.filter((e) => e.kind === 'discovery')
  const ports = new Set([0, ...log.map((e) => e.island)])
  const available = islands.flatMap((p, n) => (!ports.has(n) && ports.has(p.from) ? [n] : []))
  const target = available.includes(game.course) ? game.course : available[0]
  const miles = earned(game).length - log.reduce((sum, e) => sum + e.sailed, 0)
  const missing = target ? Math.max(0, islands[target].miles - miles) : 0
  return { ports, available, target, miles, missing, price: missing * fare, log }
}

export function sail(game, charter = false) {
  const landfalls = []
  while (true) {
    const { target, missing, price } = voyage(game)
    if (!target || (missing && (!charter || price > game.gold))) break
    const island = islands[target]
    const gold = island.loot - price
    game.gold += gold
    record(game, 'discovery', 'Discovered ' + island.name, {
      island: target,
      sailed: island.miles - missing,
      price,
      gold,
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
