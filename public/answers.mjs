// The player's answers at the review desk, other than verdicts on a batch.
//
// An answer belongs to one task and the newest pull request that had merged for
// it, so a question about the same work is asked once and counts once. Changing
// an answer keeps the day it was first given.

import { isDay } from './calendar.mjs'

export const CHOICES = ['done', 'off', 'later']
// Putting a question off says nothing about the work.
const counts = (a) => a.choice !== 'later'

const all = (game) => Object.values(game.answers?.days || {}).flat()
export const answerTo = (game, task, pull) => all(game).find((a) => a.task === task && a.pull === pull)
export const answersOnDay = (game, day) => (game.answers?.days?.[day] || []).filter(counts)

// `asked` is the one line the player was asked about.
export function answer(game, { task, pull, project = '', asked = '', choice, day, now = Date.now(), followUp = '' }) {
  if (!task || !pull || !CHOICES.includes(choice) || !isDay(day)) return null
  const was = answerTo(game, task, pull)
  if (was && counts(was)) {
    // It has been given. Putting it off now would take back a day's progress.
    if (choice === 'later') return was
    was.choice = choice
    delete was.followUp
    if (followUp) was.followUp = followUp
    return was
  }
  const days = ((game.answers ||= { days: {} }).days ||= {})
  for (const [on, list] of Object.entries(days)) {
    days[on] = list.filter((a) => a !== was)
    if (!days[on].length) delete days[on]
  }
  const given = { kind: 'left', task, pull, project, asked: asked.slice(0, 400), choice, at: now, ...(followUp && { followUp }) }
  ;(days[day] ||= []).push(given)
  return given
}

// Older saves have no answers, and a damaged one is dropped on its own.
export function tidyAnswers(raw) {
  const days = {}
  const seen = new Set()
  const text = (x, size) => (typeof x === 'string' ? x.slice(0, size) : '')
  for (const [day, list] of Object.entries(raw?.days && typeof raw.days === 'object' ? raw.days : {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!isDay(day) || !Array.isArray(list)) continue
    const kept = list.flatMap((a) => {
      const task = text(a?.task, 400), pull = text(a?.pull, 400), key = task + '\n' + pull
      if (!task || !pull || !CHOICES.includes(a.choice) || !Number.isFinite(a.at) || a.at <= 0 || seen.has(key)) return []
      seen.add(key)
      const followUp = text(a.followUp, 240)
      return [{ kind: text(a.kind, 40) || 'left', task, pull, project: text(a.project, 160), asked: text(a.asked, 400), choice: a.choice, at: a.at, ...(followUp && { followUp }) }]
    })
    if (kept.length) days[day] = kept
  }
  return Object.keys(days).length ? { days } : null
}
