import { record, earned, activeDays, DAYS_PER_AGE, dayFor, ageOf, numeral, rank, stones, maps, wonders } from './game.mjs'
import { heldVerdicts } from './batches.mjs'
import { breakthroughSetProgress, DEED_SET_NEED } from './breakthrough-rules.mjs'

// An age asks for attention over time, which no burst of agent work can buy.
export const activeDayRule = 'Finish work in one city or ten and the day counts once toward the next age.'

const names = [
  'Age of Founding',
  'Golden Age',
  'Age of Lanterns',
  'Age of Sails',
  'Age of Stars',
  'Age of Legends',
]
export const ageName = (n) =>
  n <= names.length ? names[n - 1] : names.at(-1) + ' ' + numeral(n - names.length + 1)

const upkeep = (game) => earned(game).filter((e) => e.origin === 'errand')
// Turns could once end several times a day, so a day counts once.
const evenings = (game, test) =>
  new Set(game.history.filter((e) => e.kind === 'turn' && test(e)).map((e) => dayFor(game, e))).size

// Each age asks a little more of a deed than the age before it did. A `fixed`
// deed asks for the same again, so it never outgrows the days an age takes.
export const deeds = [
  {
    id: 'plans',
    icon: 'flag',
    step: 5,
    rule: (n) => `Finish a full plan on ${n} days`,
    // Turns from before ages only kept the count in their title.
    count: (game) => evenings(game, (e) => e.full ?? / · 3 of 3 planned/.test(e.title)),
  },
  {
    id: 'errands',
    icon: 'crate',
    step: 10,
    rule: (n) => `Clear ${n} errands`,
    count: (game) => upkeep(game).length,
  },
  {
    id: 'roads',
    icon: 'branch',
    step: 4,
    rule: (n) => `Finish ${n} tasks that unblock other work`,
    count: (game) => earned(game).filter((e) => e.opened).length,
  },
  {
    id: 'radiant',
    icon: 'lantern',
    step: 3,
    rule: (n) => `Finish ${n} days with every waking city lit`,
    count: (game) => evenings(game, (e) => e.radiant),
  },
  {
    id: 'returns',
    icon: 'mist',
    step: 3,
    rule: (n) => `Bring back ${n} quiet cities`,
    count: (game) => upkeep(game).filter((e) => e.errand === 'quiet').length,
  },
  {
    id: 'defend',
    icon: 'shield',
    step: 2,
    rule: (n) => `Clear ${n} defense alerts (CVEs, CI or conflicts)`,
    count: (game) =>
      earned(game).filter(
        (e) => e.defense || ['cve', 'secret', 'ci', 'cran', 'conflicts'].includes(e.errand),
      ).length,
  },
  {
    id: 'diplomacy',
    icon: 'globe',
    step: 3,
    rule: (n) => `Reach ${n} community milestones or dispatches`,
    count: (game) =>
      (game.history || []).filter(
        (e) => e.diplomacy || e.kind === 'renown' || e.kind === 'dispatch',
      ).length,
  },
  {
    id: 'judgment',
    icon: 'scroll',
    // Of the 20 active days an age takes, so one verdict a day is plenty.
    step: 8,
    fixed: true,
    rule: (n) => `Give ${n} verdicts that hold up`,
    // Read from the outcome saved beside each verdict. An older verdict without
    // one was never checked, so it doesn't count.
    count: (game) => heldVerdicts(game).length,
  },
  {
    id: 'breakthroughs',
    icon: 'flask',
    step: DEED_SET_NEED,
    fixed: true,
    rule: (n) =>
      n <= DEED_SET_NEED
        ? `Finish ${DEED_SET_NEED} breakthroughs in one set`
        : `Finish ${DEED_SET_NEED} breakthroughs in ${Math.round(n / DEED_SET_NEED)} sets`,
    count: (game) => {
      const { setsMet, bestCount } = breakthroughSetProgress(game)
      return setsMet > 0 ? setsMet * DEED_SET_NEED : bestCount
    },
  },
]
export const DEEDS_NEEDED = 3

// What stands between the realm and its next age.
export function horizon(game) {
  const age = ageOf(game)
  const worked = activeDays(game)
  const total = maps.length * wonders.length
  const goal = (count, need) => ({ count: Math.min(count, need), need, met: count >= need })
  const raised = Array.from({ length: total }, (_, n) => rank(game, n)).filter((r) => r >= age).length
  const result = {
    age,
    next: ageName(age + 1),
    wonders: goal(raised, total),
    days: goal(worked + (game.ageDayCredit ?? 0), DAYS_PER_AGE * age),
    deeds: deeds.map((d) => {
      const need = d.fixed ? d.step * age : (d.step * age * (age + 1)) / 2
      return { ...d, text: d.rule(need), ...goal(d.count(game), need) }
    }),
  }
  result.carriedDays = Math.max(0, result.days.count - worked)
  const done = result.deeds.filter((d) => d.met).length
  result.ready = result.wonders.met && result.days.met && done >= DEEDS_NEEDED
  return result
}

// The one thing worth saying about the next age where there is little room.
export function nearest({ ready, days, wonders, deeds }) {
  if (ready) return 'Ready to begin'
  if (!days.met) return `${days.count} / ${days.need} active days`
  if (!wonders.met) return `${wonders.count} / ${wonders.need} wonders`
  return `${deeds.filter((d) => d.met).length} / ${DEEDS_NEEDED} deeds`
}

export function advance(game) {
  const { ready, age, next } = horizon(game)
  if (!ready) return false
  record(game, 'age', 'The ' + next + ' began', { age: age + 1, stones: stones(game) })
  return true
}
