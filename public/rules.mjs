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
  // Decrees. Lanterns pays its bounties this many times over again.
  lamps: 1,
  harbor: 15,
  roads: 20,
  tour: 15,
  focus: 5,
  focusMost: 40,
  wager: 60,
  bulwark: 25,
  gates: 10,
}
