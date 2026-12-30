// Every number that decides what a day's work pays. The game only reads them.
// `node replay.mjs` can try others against a save before anything changes here.
export const rules = {
  // A finished task: the first three in a city each day, the next three, the rest.
  taskFirst: 10,
  taskNext: 5,
  taskRest: 2,
  // Extra for a planned task, and for finishing a full plan.
  planned: 5,
  fullPlan: 15,
  // For each rank of a wonder.
  observatory: 5,
  guildhall: 5,
  treasury: 20,
  // A lit city sends the base and one more for each level, up to the most.
  tributeBase: 2,
  tributeMost: 10,
  // Tribute is multiplied when every waking city is lit.
  radiant: 1.5,
  // Immediate reward for a daily verdict (Accept or Found a problem), up to 3/day.
  verdict: 5,
  // The larger share, paid once on the third morning for a verdict that held up:
  // about a third of the player's usual day, and never less than `verdictHeld`.
  // One that rests on the player's word instead of evidence pays the least.
  verdictShare: 0.33,
  verdictHeld: 30,
  // Decrees. Lanterns pays its bounties this many times over again.
  lamps: 1,
  harbor: 15,
  roads: 20,
  tour: 15,
  tourCities: 4,
  focus: 5,
  focusMost: 40,
  wager: 60,
  wagerStake: 20,
  bulwark: 25,
  gates: 10,
}

export const ESTATE_STAGES = [
  { tier: 0, min: 0, name: 'Reading Bench', next: 1 },
  { tier: 1, min: 1, name: 'Study', next: 3 },
  { tier: 2, min: 3, name: 'Garden Cloister', next: 6 },
  { tier: 3, min: 6, name: 'Scriptorium', next: 12 },
  { tier: 4, min: 12, name: 'Grand Archive', next: null },
]

export function estateStageFor(completions) {
  let stage = ESTATE_STAGES[0]
  for (const row of ESTATE_STAGES) if (completions >= row.min) stage = row
  return stage
}
