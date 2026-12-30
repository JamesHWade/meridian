// A day of play runs from 4 a.m. to 4 a.m. on this computer's clock, so a late
// night counts for the day it began. Everything that counts days reads them here.
export const DAWN = 4
export const HOUR = 60 * 60 * 1000

const name = (year, month, date) => new Date(Date.UTC(year, month, date)).toISOString().slice(0, 10)

// Work from before days ended at 4 a.m. keeps the midnight it was counted by.
export const midnightDay = (time) => {
  const at = new Date(time)
  return name(at.getFullYear(), at.getMonth(), at.getDate())
}
export const dayOf = (time = Date.now()) => {
  const at = new Date(time)
  return name(at.getFullYear(), at.getMonth(), at.getDate() - (at.getHours() < DAWN ? 1 : 0))
}
export const today = () => dayOf()

// The last moment of a day. Counting from the clock keeps 23-hour days right.
export function dayEnd(day) {
  const [year, month, date] = day.split('-').map(Number)
  return +new Date(year, month - 1, date + 1, DAWN) - 1
}
const beside = (day, by) => name(...day.split('-').map((part, n) => part - (n === 1) + (n === 2 && by)))
export const dayBefore = (day) => beside(day, -1)
export const dayAfter = (day) => beside(day, 1)
export const daysAfter = (day, n) => beside(day, n)
// The first moment of a day.
export const dayStart = (day) => dayEnd(dayBefore(day)) + 1
export const isDay = (day) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
export const weekday = (day) =>
  new Date(day + 'T12:00').toLocaleDateString('en-US', { weekday: 'long' })
