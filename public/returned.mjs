// Work an agent brought back, as one question with what the answer needs.
// Everything here that an agent, a diff or a code host wrote is untrusted text.
import { button, esc } from './dom.mjs'
import { itemCount } from './errands.mjs'
import { proofs, SIGNAL_KINDS, told } from './handoff.mjs'
import { icon as i } from './icons.mjs'
import { progress } from './left.mjs'
import { hostLink, hostNameOf, inline, link, name, oneLine, plain, said } from './markup.mjs'
import { rows } from './question.mjs'

const list = (parts) => (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0] || '')
const again = (busy) => `<button type="button" class="text" data-desk="again" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Check again'}</button>`

// What would stop a merge. Each is something the agent can be sent back with.
export function troubles(facts) {
  const pull = facts?.pull
  if (!pull || (pull.state && pull.state !== 'open')) return []
  const failed = facts.checks?.counts?.failed || facts.checks?.failed?.length || 0
  return [
    failed && (failed === 1 ? 'the failed check' : 'the failed checks'),
    pull.mergeable === 'no' && 'the conflict',
    pull.decision === 'changes' && 'the review',
  ].filter(Boolean)
}

// Each thing the task asked for, and how the agent says it checked that.
export function doneWhen(t, text) {
  const asked = progress(t).open
  const points = proofs(text, asked)
  if (!points.length) return ''
  const silent = points.every((p) => p.done === null)
  const how = (p) =>
    p.how ? (p.done ? '' : 'Not checked. ') + inline(p.how)
    : p.done ? 'The agent ticked this but didn’t say how it checked.'
    : p.done === false ? 'Only you can say. The agent couldn’t check this.'
    : silent ? '' : 'The agent didn’t say.'
  const row = (p) => {
    const [mood, icon] = p.done && p.how ? ['good', 'check'] : p.done === false ? ['yours', 'eye'] : ['', 'minus']
    return `<li class="${mood}">${i(icon, 17)}<div>${inline(p.text)}${how(p) ? `<small>${how(p)}</small>` : ''}</div></li>`
  }
  const note = !asked.length ? 'The agent wrote this list. The task didn’t have one.'
    : silent && text !== undefined ? 'The agent didn’t say how it checked these.' : ''
  return `<div class="askDone"><h2>Done when</h2><ul>${points.map(row).join('')}</ul>${note ? `<p class="hush">${note}</p>` : ''}</div>`
}

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/
const PEEK = 8
// A few changed lines, enough to see what the agent means.
export function peek(patch = '', line = 0) {
  const hunks = []
  for (const row of patch.split('\n')) {
    const head = row.match(HUNK)
    if (head) hunks.push({ from: +head[1], to: +head[1] + +(head[2] ?? 1), rows: [] })
    else if (row && row[0] !== '\\') hunks.at(-1)?.rows.push(row)
  }
  const hunk = hunks.find((h) => line >= h.from && line < h.to) || hunks[0]
  if (!hunk) return ''
  const changed = (row) => '+-'.includes(row[0])
  let at = hunk.from - 1
  // Start by the line it named, or else where the change does.
  const here = hunk.rows.findIndex((row) => (row[0] !== '-' && at++, line >= hunk.from && line < hunk.to ? at >= line : changed(row)))
  const shown = hunk.rows.slice(Math.max(0, here - 1), Math.max(0, here - 1) + PEEK)
  const end = shown.findLastIndex(changed)
  if (end < 0) return ''
  return `<div class="diff askPeek">${shown
    .slice(0, end + 2)
    .map((row) => `<div class="${row[0] === '-' ? 'gone' : row[0] === '+' ? 'added' : ''}"><i>${row[0] === '-' ? '−' : row[0] === '+' ? '+' : ' '}</i><span>${plain(row.slice(1))}</span></div>`)
    .join('')}</div>`
}

// The changed file that a sentence names, and the line if it gives one.
export function mentioned(text, files = []) {
  const whole = files
    .filter((f) => f.path && text.includes(f.path))
    .sort((a, b) => b.path.length - a.path.length)[0]
  if (whole) return { file: whole, line: +(text.slice(text.indexOf(whole.path) + whole.path.length).match(/^:(\d+)/)?.[1] || 0) }
  for (const [, code] of text.matchAll(/`([^`\s]+)`/g)) {
    const [, path, line] = code.match(/^(.*?)(?::(\d+)[\d:,-]*)?$/)
    // Two files can share a name. Then it could mean either.
    const found = files.filter((f) => f.path === path || f.path.endsWith('/' + path))
    if (found.length === 1) return { file: found[0], line: +line || 0 }
  }
  return null
}

// The agent's own pointer first. Without one, the riskiest file Meridian marked.
function lookFirst(first, facts) {
  const files = facts?.files || []
  const see = (f) => `<button type="button" class="text" data-desk="file" data-file-at="${files.indexOf(f)}">See this file</button>`
  if (first) {
    const at = mentioned(first, files)
    return inline(first) + (at ? (peek(at.file.patch, at.line) || ' ') + see(at.file) : '')
  }
  const marked = files.find((f) => f.group === 'first')
  return marked && `Meridian marked <code>${name(marked.path)}</code>. <small>${marked.reasons.map(name).join(' · ')}</small> ${see(marked)}`
}

// Unfinished, missing and unreadable checks each get their own words, so none
// can pass for a pass.
export function checksRow({ facts, error, busy, host = '' }) {
  if (!facts) return error ? `${plain(error)} ${again(busy)}` : `<span class="hush">Asking ${esc(host || 'GitHub')}…</span>`
  const { pull, checks } = facts
  if (!pull) return 'There’s no pull request, so none ran.'
  const problem = facts.problems?.checks
  const stale = error ? ` <small>Could not check again. ${plain(error)}</small>` : ''
  if (!checks || checks.state === 'unknown')
    return `They can’t be read. ${plain(problem || `Your ${hostNameOf(facts)} login may not cover them.`)} ${again(busy)}${stale}`
  const { state, counts: n = {}, failed = [], running = [], more } = checks
  const page = hostLink(pull.url)
  const to = (c) => link(hostLink(c.url) || page, name(c.name))
  const rest = (...parts) => parts.filter(Boolean).join(', ')
  const passed = n.passed && n.passed + ' passed'
  const skipped = n.skipped && n.skipped + ' skipped'
  const beyond = more && `${hostNameOf(facts)} has more than Meridian read`
  // Some checks wait for a person, so a count of what is running would hide them.
  const held = running.filter((c) => c.word && c.word !== 'Running').map((c) => `<br>${to(c)}: ${plain(c.word)}`).join('')
  const body =
    state === 'failed' ? `<b class="bad">${n.failed || failed.length} failed:</b> ${failed.map(to).join(', ')}${rest(n.running, passed, skipped, beyond) ? `<br>${rest(n.running && n.running + ' still running', passed, skipped, beyond)}` : ''}`
    : state === 'running' ? `<b class="wait">${n.running} still running</b>${rest(passed, skipped, beyond) ? ', ' + rest(passed, skipped, beyond) : ''}`
    : state === 'passed' ? `<b class="good">${n.passed === 1 ? 'The check passed' : more ? n.passed + ' passed' : `All ${n.passed} passed`}</b>${rest(skipped, beyond) ? ', ' + rest(skipped, beyond) : ''}`
    : `None ran, so nothing has tested this.${skipped ? ` ${skipped[0].toUpperCase() + skipped.slice(1)}.` : ''}`
  return `${body}${held}${problem ? `<br>${plain(problem)}` : ''}${stale}${state === 'running' || problem || error ? ' ' + again(busy) : ''}`
}

function reviewsRow(pull) {
  const people = (Array.isArray(pull?.reviewers) ? pull.reviewers : []).filter((r) => r?.name)
  const parts = [
    pull?.decision === 'changes' && '<b class="bad">Someone asked for changes.</b>',
    pull?.decision === 'approved' && '<b class="good">Approved.</b>',
    people.map((r) => `${name(r.name)}: ${plain(r.word || 'No vote')}${r.required ? ' (required)' : ''}`).join(', '),
  ]
  return parts.filter(Boolean).join(' ')
}

// Whether a merge closes the task's issue. GitHub's own list of linked issues
// answers that, because it doesn't act on every "Closes" in a description.
function closes(t, pull) {
  const n = t.url?.match(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/(\d+)$/)?.[1]
  const read = typeof pull?.body === 'string' && !pull.linkedUnread && pull.url?.startsWith('https://github.com/')
  return n && read ? { n, linked: (pull.linked || []).some((issue) => issue?.url?.toLowerCase() === t.url.toLowerCase()) } : null
}
function afterMerge(t, facts, check) {
  const pull = facts?.pull
  if (t.source === 'errand') {
    if (check?.ready) return 'Nothing more. Meridian already sees this errand as done.'
    return SIGNAL_KINDS.includes(t.kind) || t.kind === 'quiet'
      ? 'The errand clears the next time Meridian checks and finds it done.'
      : 'The errand clears the next time Meridian reads your checkout with this change in it.'
  }
  const issue = closes(t, pull)
  if (issue)
    return issue.linked
      ? `It closes issue #${issue.n}, and the task finishes here.`
      : `The task stays open. This pull request isn’t linked to issue #${issue.n}.`
  if (t.source === 'github') return 'The task finishes here once its issue closes.'
  if (t.source === 'azure') return 'The task finishes here once its work item closes.'
  if (t.source === 'local') return 'The task finishes here once its ticket closes.'
  return 'Come back and mark the task done.'
}

// What Meridian itself can still see of an errand that has no pull request.
function errandRow(t, check, busy) {
  if (!check || check.loading || (busy && SIGNAL_KINDS.includes(t.kind))) return '<span class="hush">Checking…</span>'
  if (check.error) return plain(check.error)
  const left = itemCount(check.remainingCount, check.kind)
  const head = check.ready
    ? check.remainingCount > 0 && check.canKeep ? `<b class="good">Done.</b> ${left} can wait, or you can keep them.` : '<b class="good">Done.</b>'
    : check.removed > 0 ? `${itemCount(check.removed, check.kind)} cleared, ${left} still there.`
    : check.remainingCount > 0 && check.canKeep ? `${left} still there.` : 'Nothing has changed yet.'
  const items = (check.items || []).map((item) =>
    `<li><span>${plain(item.text)}</span>${item.key && check.canKeep
      ? `<button type="button" class="text" data-desk="keep" data-key="${esc(item.key)}">${item.stuck ? 'Wait for a fix' : 'Keep this'}</button>` : ''}</li>`)
  return `${head}${items.length ? `<ul class="askItems">${items.join('')}${check.extra ? `<li class="hush">and ${check.extra} more</li>` : ''}</ul>` : ''}${
    items.length && check.canKeep ? '<small>Meridian won’t flag what you keep again.</small>' : ''}`
}

const firstWords = (text) => {
  const line = text.split(/\n\s*\n/).map((part) => part.trim()).find((part) => part && !/^(#|```|~~~|\||[-*_]{3,}$)/.test(part)) || ''
  const whole = oneLine(line.replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, ''))
  return whole.length > 400 ? whole.slice(0, 399).replace(/\s+\S*$/, '') + '…' : whole
}

// The evidence for the question. `text` is undefined until the report is read.
// A line the agent left out says so, and is never filled in for it.
export function returnedCard({ e, t, text, facts, check = null, busy = false, error = {}, host = '' }) {
  const errand = t.source === 'errand'
  const pull = facts?.pull || e.pull
  const settled = ['merged', 'closed'].includes(facts?.pull?.state)
  const { changed, snag, first, unchecked } = told(text)
  const short = changed || snag || first || unchecked
  const silent = 'The agent didn’t say.'
  const checks = pull && !settled && ['Checks', checksRow({ facts, error: error.facts, busy, host })]
  const trouble = troubles(facts)
  const what = e.phase === 'lost' ? ''
    : text === undefined ? (error.report ? `The report can’t be read. ${plain(error.report)} <button type="button" class="text" data-desk="again">Try again</button>` : '<span class="hush">Reading the report…</span>')
    : changed ? inline(changed)
    : short ? silent
    : text.trim() ? inline(firstWords(text)) || 'Its report has no opening sentence. Read the whole report.'
    : error.session ? ''
    : 'The agent left no closing message.'
  const branch = !errand && !pull && facts?.branch
  return (errand || settled || e.phase !== 'back' ? '' : doneWhen(t, text)) + rows(
    e.phase === 'lost' && ['What happened', 'Meridian can’t find this session. It may have been deleted.'],
    error.session && [e.phase === 'failed' ? 'What went wrong' : 'The report', inline(error.session)],
    settled && ['What happened', facts.pull.state === 'merged' ? 'The pull request has merged.' : 'The pull request was closed without merging.'],
    errand && !pull && ['Done when', plain(check?.clears || t.clears)],
    errand && !pull && [SIGNAL_KINDS.includes(t.kind) ? 'Last check' : 'In Git now', errandRow(t, check, busy)],
    trouble.length && checks,
    pull?.mergeable === 'no' && !settled && ['In the way', `It conflicts with ${pull.base ? `<code>${name(pull.base)}</code>` : 'the branch it would join'}.`],
    what && [changed || short || text === undefined || !text.trim() ? 'What changed' : e.phase === 'failed' ? 'It last said' : 'The agent says', what],
    short && ['The catch', snag ? inline(snag) : silent],
    !settled && text !== undefined && lookFirst(first, facts) && ['Look at first', lookFirst(first, facts)],
    short && ['Not checked', unchecked ? inline(unchecked) : silent],
    !trouble.length && checks,
    !settled && reviewsRow(facts?.pull) && ['Reviews', reviewsRow(facts.pull)],
    branch && ['Where it is', `On branch <code>${name(branch)}</code>. There’s no pull request.`],
    facts?.shared && ['Mixed in', 'The agent worked in your own checkout, so your changes are listed with its own.'],
    facts?.loose && !facts.shared && ['Not saved', `${facts.loose === 1 ? '1 file has' : facts.loose + ' files have'} changes that aren’t committed yet.`],
    !pull && !facts && error.facts && e.phase !== 'lost' && ['Changes', `They can’t be read. ${plain(error.facts)} ${again(busy)}`],
    !errand && !pull && e.phase === 'back' && facts && !facts.files?.length && ['Changes', plain(facts.note || 'No files changed.')],
    pull && e.phase !== 'lost' && facts?.pull?.state !== 'closed' && [settled ? 'What’s next' : 'Once it merges', afterMerge(t, facts, check)],
  )
}

// Each answer says what it does. None is dressed as the right one.
export function returnedActs(keys, { e, t, facts, check = null, reward = 0, busy = false, read = false, draft = '' }) {
  const act = (key, label, says, other = '') => `<button type="button" class="askAct" data-desk="${key}" ${other}><b>${label}</b><small>${says}</small></button>`
  const game = (key, label, says) => button(key, `<b>${label}</b><small>${says}</small>`, 'askAct', e.id)
  const pull = facts?.pull || e.pull
  const host = esc(hostNameOf(facts, pull?.url))
  const trouble = troubles(facts)
  const pays = (n) => (n ? ` It pays ${n} gold.` : '')
  const remote = SIGNAL_KINDS.includes(check?.kind)
  const errand = t.source === 'errand'
  const open = facts?.pull ? facts.pull.state === 'open' : true
  const made = {
    back: () => {
      const label = e.phase === 'failed' ? 'Tell it to carry on' : trouble.length ? 'Send it back' : 'Something’s off'
      if (draft.trim()) return act('back', label, 'Your message is here, not sent yet.')
      return act('back', label,
        e.phase === 'failed' ? 'The same agent picks up where it stopped. You can add to the message.'
        : trouble.length ? `The same agent gets ${list([...trouble, 'anything you add'])}.`
        : `Say what to change. The same agent ${errand && !pull ? 'keeps going in this checkout' : 'fixes it on this branch'}.`)
    },
    second: () => act('second', 'Get a second opinion', 'A new agent checks the work. It’s told not to change it.', read ? '' : 'disabled'),
    pull: () => {
      const href = hostLink(pull?.url)
      if (!href) return ''
      const merge = open && !trouble.length && e.phase === 'back'
      const says = !open ? 'Opens the pull request.'
        : !merge ? 'Read or merge it there. Meridian never merges for you.'
        : facts?.pull?.draft ? 'It’s a draft, so mark it ready there first. Meridian never merges for you.'
        : 'Opens the pull request. Meridian never merges for you.'
      return `<a class="askAct" href="${esc(href)}" target="_blank" rel="noreferrer"><b>${merge ? 'Merge' : 'Open'} on ${host}${i('out', 15)}</b><small>${says}</small></a>`
    },
    complete: () => act('complete', 'Mark it done', `Finishes the task here.${pays(reward)}`),
    verify: () => act('verify', 'Finish the errand', `${remote ? 'The last check' : 'Git'} says it’s done.${pays(check?.reward)}`),
    'keep-complete': () => act('keep-complete', 'Keep the rest', `Leaves them alone from now on and finishes the errand.${pays(check?.reward)}`),
    waive: () => act('waive', check?.canKeep ? 'Leave these be' : 'Leave it be',
      check?.canKeep ? 'Closes the errand without gold, until new ones appear.' : 'Closes the errand without gold, until the problem comes back.'),
    check: () => act('again', busy ? 'Checking…' : 'Check again', remote ? 'Meridian looks for the fix again.' : 'Meridian reads your checkout again.', busy ? 'disabled' : ''),
    session: () => game('envoy', 'Open session', e.phase === 'failed' ? 'See where it stopped, or answer it there.' : 'See what the agent is doing.'),
    aside: () => game('aside', 'Stop watching', `The ${errand ? 'errand' : 'task'} stays open, and the session is left alone.`),
  }
  return keys.map((key) => made[key]?.() || '').join('')
}

// Things the agent said that are worth answering, ready to send back to it.
export function starters(text) {
  const { snag, unchecked } = told(text)
  const real = (line) => line && !/^(none|nothing)\b/i.test(line)
  return [
    real(snag) && { key: 'snag', label: 'The catch', line: `You said: “${said(snag)}” Please fix that.` },
    real(unchecked) && { key: 'unchecked', label: 'What it didn’t check', line: `You didn’t check this: “${said(unchecked)}” Please check it and say what you found.` },
  ].filter(Boolean)
}

// Everything Meridian puts around the player's words, named before it's sent.
export function addsLine({ t, facts, check = null, pull = facts?.pull, reading = false }) {
  const errand = t.source === 'errand'
  const where = reading ? '' : errand && !pull ? ', in the same checkout' : ', on the same branch'
  const adds = reading ? [] : [
    pull && 'which pull request to update',
    ...troubles(facts),
    errand && !pull && !check?.ready && check?.remaining?.length && 'what’s still there',
  ].filter(Boolean)
  return `Goes to the same agent${where}.${adds.length ? ` Meridian adds ${list(adds)}.` : ''}`
}

// A message in progress stays in this browser until it's sent, so a reload or a
// closed tab doesn't lose it. None of it goes into the save.
const KEY = 'meridian.desk.drafts'
const MONTH = 30 * 86_400_000
let memory = null
function kept(now) {
  if (memory) return memory
  try {
    const raw = JSON.parse(localStorage.getItem(KEY))
    const fresh = Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})
      .filter(([, d]) => typeof d?.text === 'string' && d.text && now - d.at < MONTH)
    return new Map(fresh.sort((a, b) => b[1].at - a[1].at).slice(0, 30))
  } catch {
    return new Map()
  }
}
export const draftFor = (thread, now = Date.now()) => kept(now).get(thread)?.text || ''
export function keepDraft(thread, text, now = Date.now()) {
  const all = kept(now)
  if (text.trim()) all.set(thread, { text, at: now })
  else if (!all.delete(thread)) return
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(all)))
  } catch {
    // Without storage, it lasts as long as the tab does.
    memory = all
  }
}
