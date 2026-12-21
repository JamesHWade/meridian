import { earned, record } from './game.mjs'

// The two coastlines can be explored independently. Sailing is the default.
// Paying for passage uses only the missing leagues on this leg.
export const islands = [
  {
    name: 'Port Meridian',
    x: 10.5,
    y: 44,
    port: [21, 49],
    text: 'The fox left a map on the quay. Two courses run east, one through the mist and one along the reefs.',
  },
  {
    name: 'Rainfall Arch',
    hint: 'The singing falls',
    x: 30,
    y: 18,
    port: [29, 37],
    from: 0,
    miles: 2,
    loot: 5,
    text: 'The arch hums in the trade winds. Behind the curtain of water, the crew finds a chart inked in silver.',
  },
  {
    name: 'Pearlstrand',
    hint: 'The coral shallows',
    x: 28.5,
    y: 71,
    port: [32, 49],
    from: 0,
    miles: 6,
    loot: 10,
    text: 'At low tide, a shell the size of a cathedral opens its doors. A pearl diver gives us a compass that points to spring.',
  },
  {
    name: 'Starglass',
    hint: 'The frozen signal',
    x: 55.5,
    y: 17,
    port: [52.5, 37],
    from: 1,
    miles: 12,
    loot: 20,
    text: 'The brass orrery is still turning. Through its lens we see a red beacon pulsing somewhere beyond the ice.',
  },
  {
    name: 'Bloomwake',
    hint: 'The floating petals',
    x: 55,
    y: 65,
    port: [49, 47],
    from: 2,
    miles: 16,
    loot: 25,
    text: 'A pink tide carries the ship to a village beneath one immense tree. Each lantern in its branches marks a sailor safely home.',
  },
  {
    name: 'Emberhold',
    hint: 'The smoking horizon',
    x: 84,
    y: 18,
    port: [80, 38],
    from: 3,
    miles: 25,
    loot: 40,
    text: 'We slip through the basalt gates on the ebb. In the forge under the mountain, the smiths cast a bell from a fallen star.',
  },
  {
    name: 'The Sunspire',
    hint: 'The golden beacon',
    x: 84,
    y: 66,
    port: [75, 49],
    from: 4,
    miles: 35,
    loot: 60,
    text: 'The last tower throws a bridge of light across the strait. From here we can see the little red roofs of Port Meridian.',
  },
]
export const fare = 10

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
