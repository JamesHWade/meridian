// How the screens write amounts, dates and labels, so every one of them reads
// alike and nothing parts company when a line wraps.

import { coin, icon } from './icons.mjs'

export const num = (n) => (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en')
export const signed = (n) => (n > 0 ? '+' : '') + num(n)
export const count = (n, word, many = word + 's') => num(n) + ' ' + (n === 1 ? word : many)

const goldCoin = coin.replace('aria-hidden="true"', 'role="img" aria-label="gold"')
// A sum of gold with its coin. A screen reader hears the coin as "gold".
export const purse = (n, { sign = false } = {}) => `<span class="amount">${sign ? signed(n) : num(n)}${goldCoin}</span>`
// An icon and its words, kept together.
export const stat = (mark, words) => `<span class="stat">${mark}<span>${words}</span></span>`
export const stats = (...parts) => `<div class="stats">${parts.filter(Boolean).join('')}</div>`

// Small facts in a line. Each keeps its dot, so no line begins with one.
export const facts = (...parts) => {
  const said = parts.flat().filter(Boolean)
  return said.map((part, n) => `<span class="fact">${part}${n < said.length - 1 ? '&nbsp;·' : ''}</span>`).join(' ')
}

// The mark after a link that opens elsewhere. It never starts a line by itself.
export const leaves = (size = 14) => '&nbsp;&#8288;' + icon('out', size)

const at = (when) => new Date(typeof when === 'string' && when.length === 10 ? when + 'T12:00' : when)
// "Mar 18, 2026". A day is read as the player's own day, not as midnight in Greenwich.
export const dateOf = (when) => at(when).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
export const timeOf = (when) => at(when).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
// "Mar 18, 2026, 9:20 AM", for when something was last read.
export const momentOf = (when) => dateOf(when) + ', ' + timeOf(when)
// "20 minutes ago". Past two weeks nobody counts the days.
export function ago(when, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - at(when)) / 60_000))
  const days = Math.round(minutes / 1440)
  const [n, word] =
    minutes < 60 ? [minutes, 'minute']
    : minutes < 1440 ? [Math.round(minutes / 60), 'hour']
    : days < 14 ? [days, 'day']
    : days < 60 ? [Math.round(days / 7), 'week']
    : days < 700 ? [Math.round(days / 30.4), 'month']
    : [Math.round(days / 365), 'year']
  return n ? count(n, word) + ' ago' : 'just now'
}
// "Mar 18", with the year only when it isn't this one.
export const shortDate = (when, now = Date.now()) =>
  at(when).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(at(when).getFullYear() === at(now).getFullYear() ? {} : { year: 'numeric' }),
  })
