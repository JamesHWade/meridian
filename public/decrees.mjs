// One decree per turn. Each rewards a different way of spending your attention.
export const decrees = {
  lamps: {
    name: 'Night of Lanterns',
    icon: 'lantern',
    advisor: 'warden',
    rule: 'Bounties for lifting the mist pay double.',
    short: 'mist pays double',
  },
  harbor: {
    name: 'Clear the Harbors',
    icon: 'crate',
    advisor: 'harbormaster',
    rule: 'Repository errands earn 15 extra gold. Mist bounties stay the same.',
    short: 'errands +15',
  },
  roads: {
    name: 'Open the Roads',
    icon: 'branch',
    advisor: 'courier',
    rule: 'Finishing a task that unblocks other work earns 20 extra gold.',
    short: 'unblocking +20',
  },
  tour: {
    name: 'The Grand Tour',
    icon: 'flag',
    advisor: 'chronicler',
    rule: 'Your first completion in each city earns 15 extra gold.',
    short: 'each new city +15',
  },
  focus: {
    name: 'One Great Work',
    icon: 'hammer',
    advisor: 'architect',
    rule: 'Each completion after the first in a city earns 5 extra gold, up to 40 a turn.',
    short: 'same city +5',
  },
  wager: {
    name: 'The Fox’s Wager',
    icon: 'crown',
    advisor: 'fox-wager',
    rule: 'Finish all three planned orders for 60 extra gold.',
    short: 'full plan +60',
  },
}

export function decree(game) {
  return game.decree?.turn === game.turn ? { id: game.decree.id, ...decrees[game.decree.id] } : null
}

// `wins` holds the completions already credited this turn.
export function decreeBonus(game, t, wins) {
  const id = decree(game)?.id
  if (id === 'lamps') return t.kind === 'quiet' ? t.bounty : 0
  if (id === 'harbor') return t.source === 'errand' && t.kind !== 'quiet' ? 15 : 0
  if (id === 'roads') return t.unlocks?.length ? 20 : 0
  if (id === 'tour') return wins.some((e) => e.project === t.project) ? 0 : 15
  if (id === 'focus') {
    const repeats = wins.length - new Set(wins.map((e) => e.project)).size
    return repeats < 8 && wins.some((e) => e.project === t.project) ? 5 : 0
  }
  return 0
}

const some = (n, one, many) => n + ' ' + (n === 1 ? one : many)

// The fox reads the realm and puts its favorite first. The previous decree
// drops down the list, so two turns rarely feel the same.
export function counsel(game, { misted = 0, errands = 0, roads = 0, busiest = '' } = {}) {
  const views = [
    ['lamps', misted * 4, `${some(misted, 'city has', 'cities have')} gone quiet. One commit brings a city back.`],
    ['harbor', errands * 2, `${some(errands, 'errand is', 'errands are')} waiting in your repositories.`],
    ['roads', Math.min(6, roads) * 2, `${some(roads, 'ready task', 'ready tasks')} would unblock other work.`],
    ['tour', 7, busiest ? `Most of your recent work went to ${busiest}. Visit someone else.` : 'A little work everywhere goes a long way.'],
    ['focus', 6, 'Pick one city and finish something you will be proud of.'],
    ['wager', 5, 'Three orders and no more. Choose them with care.'],
  ]
  const last = game.decree?.turn === game.turn - 1 ? game.decree.id : ''
  return views
    .filter(([, score]) => score)
    .map(([id, score, why]) => ({ id, ...decrees[id], why, score: id === last ? score / 4 : score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
}

// A decree can be swapped until something has been earned under it.
export function proclaim(game, id, earned) {
  if (!decrees[id]) return false
  if (decree(game) && game.decree.earned !== earned) return false
  game.decree = { id, turn: game.turn, earned }
  return true
}
