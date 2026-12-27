// The day belongs to this visit. Nothing here advances a turn, a focus
// timer, a ship, a project report or the clock on the brass sundial.
export const hours = [
  { name: 'Morning', start: 0, mood: 'morning', sample: 4 },
  { name: 'Market', start: 24, mood: 'day', sample: 48 },
  { name: 'Dusk', start: 76, mood: 'dusk', sample: 83 },
  { name: 'Night', start: 96, mood: 'night', sample: 106 },
]

export function townDay(seconds, festival, visit = 0) {
  const at = ((seconds % 120) + 120) % 120
  const hour = hours.findLast((h) => h.start <= at)
  const phase = at - hour.start
  const rise = Math.min(1, at / 24)
  const fall = Math.max(0, Math.min(1, (at - 76) / 20))
  const activity = rise - fall
  const crowd = festival ? 1 + 0.16 * (1 - activity) : 0.42 + 0.58 * activity
  return { at, hour, phase, crowd, visit }
}

export function population({ n, festival, scenes, day }) {
  if (n < 3) return n ? 3 : 1
  const residents = n < 12 ? 7 + n : n < 24 ? 9 + n : Math.min(40, 33 + Math.floor((n - 24) / 2))
  if (scenes?.some((s) => s.kind === 'watch')) return Math.ceil(residents * 0.32)
  const count = Math.round(residents * (festival ? 1.46 : 1) * (day?.crowd ?? 1))
  return count % 8 === 3 ? count + 1 : count
}

// Two friends in each group of eight use adjoining doorways. Enroll both
// in the same wave of arrivals, and let them finish an outing together.
export const companion = (id) => id % 8 === 2 ? id + 1 : id % 8 === 3 ? id - 1 : null
export const household = (id) => id % 8 === 3 ? id - 1 : id

export function doorstep(id) {
  const house = household(id)
  const west = (house + Math.floor(house / 8)) % 2 === 0
  const door = (house * 7 % 5) * 30
  return { x: (west ? 396 + door : 1276 - door) + (id - house) * 22, y: 398, kind: 'home', action: 'idle' }
}

// Each outing has a purpose. Porters stock the stalls, neighbors stop at
// the fountain and walk the waterfront, and families look for cover in rain.
export function outing(a, pool, env, trip) {
  const id = household(a.id)
  const stop = (kind) => {
    const choices = pool.filter((g) => g.kind === kind)
    return choices.length ? choices[(id + a.outing) % choices.length] : null
  }
  const porter = id % 5 === 0
  const phase = env.day?.hour.mood ?? 'day'
  if (env.weather === 'rain' && a.outing % 2 === 0) {
    const shelter = pool.find((g) => g.seat?.shelter && !g.seat.owner && !g.seat.guest)
    if (shelter && companion(id) == null) return shelter
    return stop('stall')
  }
  if (phase === 'morning' && id % 3 === 1 && a.outing === 0) return stop('stall')
  if (phase === 'dusk' || phase === 'night') {
    const walk = env.festival
      ? ['bard', 'stroll', 'stall', 'plaza', 'stroll', 'quay', 'trees', 'fountain', 'stroll']
      : ['quay', 'stroll', 'fountain', 'trees', 'stroll']
    return stop(walk[(a.outing + id) % walk.length]) || stop('stroll')
  }
  if (porter) return stop(a.outing % 2 ? 'quay' : 'stall')
  if (trip && id % 6 === 1 && stop('ship')) return stop('ship')
  if (id % 4 === 0 && stop('watchBuild')) return stop('watchBuild')
  const available = pool.filter((g) => !g.seat || (companion(id) == null && !g.seat.guest && !g.seat.owner))
  return available[(a.outing + id * 7) % available.length]
}

export function stallOpening(env, side) {
  if (env.scenes?.some((s) => s.kind === 'watch')) return 0
  if (!env.day || env.festival) return 1
  const opens = side === 'left' ? 2 : 5
  const closes = side === 'left' ? 87 : 82
  return Math.min(1, Math.max(0, Math.min(env.day.at - opens, closes - env.day.at) / 4))
}
