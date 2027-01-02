// How far along a task is, as far as anyone has said. A finish line says what
// done looks like, and a merged pull request says somebody was here. Neither
// says what is left. Only ticks or a list of what remains can.
import { dayEnd, dayOf, weekday } from './calendar.mjs'
import { isCleanup } from './cleanup.mjs'
import { few } from './dialogue.mjs'
import { button, esc } from './dom.mjs'
import { ago, leaves } from './say.mjs'

// One or two mentions may be passing ones. Three mean work has been done.
export const MENTIONS = 3

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1)
const plural = (n, word) => word + (n === 1 ? '' : 's')

// How many of those pull requests a scout can't have seen, or null if unknown.
const since = (t) =>
  t.scouted && t.merged ? (t.merged.pulls || []).filter((p) => Date.parse(p.at) > t.scouted.at).length : null

// A scout's list holds until as much has merged as made someone send the scout.
// A task that has since been given a list of its own needs no scout's.
const scouted = (t) => (t.scouted && !t.remaining?.length && !(since(t) >= MENTIONS) ? t.scouted : null)

// The items progress is judged by, each with its tick. A list of what remains is
// newer than the finish line.
export const listed = (t) => {
  const texts = t.remaining?.length ? t.remaining : scouted(t)?.left
  return texts?.map((text) => ({ text, done: !!t.ticks?.find((x) => x.text === text)?.done })) || t.checklist || []
}

// `state` is 'left', 'none', 'unsaid', 'finish' or nothing. `merged` is null
// when nobody could read it, which is not the same as no pull requests. `scout`
// is when the scout whose list this is went out.
export function progress(t) {
  const items = listed(t)
  const open = items.filter((c) => !c.done).map((c) => c.text)
  const merged = Number.isInteger(t.merged?.count) ? t.merged.count : null
  const scout = scouted(t)?.at || 0
  const recorded = !!t.remaining?.length || !!scout || open.length < items.length
  const state = recorded
    ? open.length ? 'left' : 'none'
    : merged >= MENTIONS
      ? 'unsaid'
      : items.length && !isCleanup(t) ? 'finish' : ''
  return { state, items, open, merged, scout, since: scout ? since(t) : null }
}

// What the save keeps of a scout's report: when it went out and what it says is
// left. An empty list means nothing is. Older saves have none of this.
export function tidyScouted(raw) {
  const kept = Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).flatMap(([id, s]) => {
    if (!id || !Number.isFinite(s?.at) || s.at <= 0 || !Array.isArray(s.left)) return []
    const left = s.left.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.slice(0, 400)).slice(0, 12)
    // A damaged list must not read as an empty one.
    return left.length || !s.left.length ? [[id, { at: s.at, left }]] : []
  })
  kept.sort((a, b) => b[1].at - a[1].at)
  return kept.length ? Object.fromEntries(kept.slice(0, 100)) : null
}

// "Tuesday’s scout", or the date once a week has gone by.
export function scoutOf(at, now = Date.now()) {
  const gone = Math.round((dayEnd(dayOf(now)) - dayEnd(dayOf(at))) / 86_400_000)
  const date = new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
  return gone < 1 ? 'today’s scout' : gone === 1 ? 'yesterday’s scout' : gone < 7 ? weekday(dayOf(at)) + '’s scout' : 'the scout of ' + date
}

// One line has room for a sentence. The task's page has the rest.
export function firstLine(text = '', size = 140) {
  const plain = text
    .replace(/!?\[([^\]]*)\]\([^)\s]*\)/g, '$1')
    .replace(/\*\*|~~|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const said = (plain.match(/^.{20,}?[.!?](?=\s+["“(]?[A-Z]|$)/)?.[0] || plain).replace(/[.;,:]$/, '')
  return said.length > size ? said.slice(0, size - 1).replace(/\s+\S*$/, '') + '…' : said
}

// An item can open with the part that is done, such as “Shipped in #166. Verify it.”
const isDone = (said) =>
  /#\d/.test(said) && /\b(?:shipped|landed|merged|released|completed|finished|fixed|passed)\b/i.test(said) && !/\b(?:once|when|after|until|if)\b/i.test(said)
function stillOpen(text = '') {
  const sentences = text.split(/(?<=[.!?])\s+(?=["“(]?[A-Z])/)
  const first = sentences.findIndex((said) => !isDone(said))
  return first > 0 ? sentences.slice(first).join(' ') : text
}

// What a row or a card says under the title, or null if there is nothing to add.
export function line(t) {
  if (t.status === 'done') return null
  const { state, open } = progress(t)
  if (state === 'unsaid') return { word: '', text: 'Nobody has said what’s left' }
  if (state === 'left' || state === 'finish')
    return { word: state === 'left' ? 'Left' : 'Done when', text: firstLine(state === 'left' ? stillOpen(open[0]) : open[0]) }
  return null
}

// The small print that goes with that line.
export function facts(t, now = Date.now()) {
  const { state, items, open, merged, scout, since } = progress(t)
  const newer = since === null ? '' : since ? `${since} merged since` : 'Nothing merged since'
  if (scout) return [state === 'left' ? `${open.length} left, says ${scoutOf(scout, now)}` : '', newer].filter(Boolean)
  return [
    state !== 'left' ? '' : open.length < items.length ? `${open.length} of ${items.length} left` : open.length > 1 ? `${open.length} left` : '',
    merged ? `${merged} merged` : merged === 0 && state === 'finish' ? 'Nothing merged yet' : '',
  ].filter(Boolean)
}

export function leftLine(t, tag = 'span') {
  const said = line(t)
  return said ? `<${tag} class="leftLine">${said.word ? `<b>${said.word}:</b> ` : ''}${esc(said.text)}</${tag}>` : ''
}

export const tickList = (t, items) =>
  `<div class="checks">${items.map((c) => `<label><input type="checkbox" data-task="${esc(t.id)}" data-tick="${esc(c.text)}" ${c.done ? 'checked' : ''}> <span>${esc(c.text)}</span></label>`).join('')}</div>`

// The player decides whether a scout is right. Meridian closes nothing.
export const closing = (t) =>
  t.source === 'azure'
    ? 'If you agree, close the work item in Azure DevOps. Meridian clears the task when it sees that.'
    : 'If you agree, close the issue on GitHub. Meridian clears the task when it sees that.'

// Only the newest few help someone tell for themselves.
const SHOWN = 5

// `out` says a session still has the task, so its report may change this.
export function leftPanel(t, now = Date.now(), { out = false } = {}) {
  if (t.status === 'done') return ''
  const { state, items, open, merged, scout, since: newer } = progress(t)
  if (!items.length && !merged && !scout) return ''
  const azure = t.source === 'azure'
  const where = azure ? 'work item' : t.source === 'github' ? 'issue' : 'task'
  const mentions = merged &&
    capital(few(merged)) + (azure
      ? ` completed ${plural(merged, 'pull request')} ${merged === 1 ? 'is' : 'are'} linked to this work item`
      : ` merged ${plural(merged, 'pull request')} ${merged === 1 ? 'mentions' : 'mention'} this task`)
  const who = scout && scoutOf(scout, now)
  const late = newer === null ? '' : newer ? ` ${capital(few(newer))} ${newer === 1 ? 'has' : 'have'} merged since.` : ' Nothing has merged since.'
  const said = {
    left: scout
      ? `<b>${open.length} left, says ${who}.</b>${late}`
      : open.length < items.length
      ? `<b>${open.length} of ${items.length}</b> ${open.length === 1 ? 'is' : 'are'} still open.`
      : `The ${where} lists ${open.length === 1 ? 'this' : 'these'} as still to do.`,
    none: scout && !items.length
      ? `<b>Nothing, says ${who}.</b>${late} ${closing(t)}`
      : `<b>Every item is ticked.</b> Check the result, then close the ${where}.`,
    unsaid: t.scouted
      ? `<b>The last list is out of date.</b> ${capital(few(since(t)))} pull requests have merged since ${scoutOf(t.scouted.at, now)}.`
      : `<b>Nobody has said.</b> ${mentions}, and the ${where} doesn’t say which parts they finished.`,
    finish: 'Nothing is ticked yet, so this only says what done looks like.',
  }[state] || ''
  const row = (p) =>
    `<li><span><a class="link" href="${esc(p.url)}" target="_blank" rel="noreferrer">#${esc(p.number)}${leaves(13)}</a> ${esc(p.title)}</span>${p.at ? `<time datetime="${esc(p.at)}">${ago(p.at, now)}</time>` : ''}</li>`
  const pulls = merged ? t.merged.pulls || [] : []
  const older = merged - SHOWN
  return `<section class="leftPanel" aria-labelledby="whatsLeft"><h3 id="whatsLeft">What’s left</h3>
    ${said ? `<p>${said}</p>` : ''}
    ${items.length ? tickList(t, items) : ''}
    ${mentions && state !== 'unsaid' ? `<p>${mentions}.</p>` : merged === 0 && state === 'finish' ? `<p>No merged pull request ${azure ? 'is linked to' : 'mentions'} it yet.</p>` : ''}
    ${pulls.length ? `<ul>${pulls.slice(0, SHOWN).map(row).join('')}</ul>` : ''}
    ${older > 0 ? `<details class="extras"><summary>${older} older</summary><ul>${pulls.slice(SHOWN).map(row).join('')}</ul>${merged > pulls.length ? `<p class="subtle">Only the newest ${pulls.length} are listed here.</p>` : ''}</details>` : ''}
    ${scout && !out ? button('unscout', 'Clear the scout’s list', 'text', t.id, 'Clear the scout’s list if it is wrong. The task goes back to saying that nobody has said what’s left.') : ''}
    ${t.merged?.at ? `<p class="read">${azure ? 'Azure DevOps' : 'GitHub'} read ${ago(t.merged.at, now)}.</p>` : ''}</section>`
}
