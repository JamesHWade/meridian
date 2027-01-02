// The desk asks one question at a time. These are the questions it can ask
// without an agent's help, and the parts that every question's card shares.
import { few } from './dialogue.mjs'
import { esc } from './dom.mjs'
import { findings } from './handoff.mjs'

export const KEEP = 'Is this good to keep?'

// Both answers look alike, because neither is the one the game wants.
export const answers = { keep: 'Keep it', off: 'Something’s off' }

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

// What to ask about a build that came back, or nothing if there is nothing to
// decide. `merged` covers a pull request that was closed as well.
export const returnAsks = ({ pull, merged }) => (merged ? '' : pull ? 'Is this ready to merge?' : 'Is this done?')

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
