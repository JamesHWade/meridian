// The desk asks one question at a time. These are the questions it can ask
// without an agent's help, and the parts that every question's card shares.
import { answerTo } from './answers.mjs'
import { few } from './dialogue.mjs'
import { esc } from './dom.mjs'
import { buildHold, findings } from './handoff.mjs'
import { progress } from './left.mjs'

export const KEEP = 'Is this good to keep?'

// Both answers look alike, because neither is the one the game wants.
export const answers = { keep: 'Keep it', done: 'It’s done', off: 'Something’s off', later: 'Not yet' }

// What to ask about a scout's report. `build` is the answer that sends an agent,
// and it's missing when there is nothing to build. `text` is undefined until the
// report has been read.
export function scoutAsks(e, text) {
  if (text === undefined) return { ask: 'What did the scout find?' }
  if (!text.trim()) return { ask: 'Ask the scout for more?' }
  if (!e.left) return { ask: 'Should an agent build this?', build: 'Build it' }
  const left = findings(text)?.left
  // It couldn't tell, so nothing is asked as if it had.
  if (!left) return { ask: 'Ask the scout for more?', build: 'Build anyway' }
  if (!left.length) return { ask: 'Is this finished?' }
  return left.length === 1
    ? { ask: 'Build the one thing left?', build: 'Build it' }
    : { ask: `Build the ${few(left.length)} things left?`, build: `Build these ${few(left.length)}` }
}

// The last thing left on a task that's marked for a person, once some of it has
// merged. With more than one thing left, an agent can often do some of them, so
// the task's own page is the place to sort them out.
export const CHECK = 'check:'
export const checkIdFrom = (id) => (typeof id === 'string' && id.startsWith(CHECK) ? id.slice(CHECK.length) : '')
export function lastLeft(t) {
  if (t?.role !== 'ready-for-human' || t.archived || t.missing || t.awaiting || !['todo', 'doing'].includes(t.status) || buildHold(t)) return null
  const { state, open, items } = progress(t)
  const pulls = (t.merged?.pulls || []).filter((p) => p.url)
  if (state !== 'left' || open.length !== 1 || !pulls.length) return null
  return { text: open[0], done: items.filter((c) => c.done).map((c) => c.text), pulls, pull: pulls[0].url }
}

// The ones the desk brings up by itself: work that merged in the last week, and
// that the player hasn't answered about since. The rest wait under Yours.
const WEEK = 7 * 86_400_000
export const checksToAsk = (game, tasks, now = Date.now()) =>
  tasks
    .map((t) => ({ t, left: !game.envoys?.[t.id] && lastLeft(t) }))
    .filter(({ t, left }) => left && now - Date.parse(left.pulls[0].at) < WEEK && !answerTo(game, t.id, left.pull))
    .sort((a, b) => Date.parse(b.left.pulls[0].at) - Date.parse(a.left.pulls[0].at))
    .map(({ t }) => t)

// What to ask about a build that came back, or nothing if there is nothing to
// decide. `settled` is a pull request that has merged or closed. `trouble` is
// anything that would stop a merge, and `reply` whether the agent can hear back.
export function returnAsks({ phase = 'back', pull, settled = false, trouble = false, reply = true }) {
  if (phase === 'failed') return reply ? 'Ask it to carry on?' : ''
  if (phase !== 'back' || settled) return ''
  if (!pull) return 'Is this done?'
  return trouble && reply ? 'Send this back?' : 'Is this ready to merge?'
}

// The header every card shares: where it is, the question, and what it's about.
export const heading = ({ kicker, ask, about = '', tally = '' }) =>
  `<div><div class="kicker">${kicker}</div><h1 id="heading" tabindex="-1">${ask}</h1>${about ? `<p class="askAbout">${about}</p>` : ''}</div>${tally ? `<p class="deskPlace">${esc(tally)}</p>` : ''}`

// Short lists side by side, such as what is done and what is left. The callers
// pass HTML, already escaped.
export const boxes = (...parts) => {
  const shown = parts.filter(Boolean)
  return shown.length
    ? `<div class="askBoxes">${shown.map(([title, items]) => `<div><h2>${esc(title)}</h2><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></div>`).join('')}</div>`
    : ''
}
export const rows = (...parts) => {
  const shown = parts.filter(Boolean)
  return shown.length ? `<dl class="askRows">${shown.map(([title, html]) => `<div><dt>${esc(title)}</dt><dd>${html}</dd></div>`).join('')}</dl>` : ''
}
