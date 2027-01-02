// Decide who should pick up a task next, and what the handoff still lacks.
// An agent does its best work when it can check its own result, so a written
// finish line matters more here than priority or size.
import { progress } from './left.mjs'

const undecided =
  /^(decide|choose|explore|investigate|research|evaluate|assess|compare|design|spike|rfc|proposal)\b|\bshould we\b|\?\s*$/i

export const lanes = {
  send: 'Agent-ready',
  scout: 'Scout first',
  self: 'Needs you',
}

// `told` means the line under the title already says this.
const lane = (id, why, told = false) => ({ lane: id, why, ...(told && { told }) })

// These issues are still open. Their next step is elsewhere.
export function buildHold(t) {
  if (t?.openPulls?.length) return t.pullsStale ? 'PR open · stale' : 'PR open'
  if (t?.hasOpenChildren) return 'Open sub-issues'
  return ''
}

export function handoff(t) {
  const hold = buildHold(t)
  if (hold) return lane('self', hold)
  if (t.source === 'errand') {
    if (t.kind === 'beacon') return lane('self', 'You choose where it lives')
    if (t.stuck) return lane('scout', 'No fix yet, so look for a way around it')
    if (t.kind === 'secret') return lane('self', 'Rotate credentials yourself first')
    if (t.kind === 'prs' || t.kind === 'issues') return lane('self', 'Replies and merges stay with you')
    return lane('send', t.defense ? 'Signals verify the fix' : 'The survey checks the result')
  }
  if (t.awaiting) return lane('self', `Closed on ${t.awaiting}, not merged yet`)
  if (t.role === 'needs-info') return lane('self', 'Waiting for information')
  if (t.role === 'ready-for-human') return lane('self', 'Marked for a person')
  const { state, items, scout } = progress(t)
  if (state === 'none') return lane('self', items.length ? 'Every item is ticked' : 'The scout found nothing left')
  // Whoever builds it would first have to work out what is already there.
  if (state === 'unsaid') return lane('scout', 'Nobody has said what’s left', true)
  if (t.role === 'needs-triage' && !scout) return lane('scout', 'Not triaged yet')
  const finish = !!items.length
  if (t.role === 'ready-for-agent')
    return lane('send', finish ? 'Agent-ready, with a finish line' : 'Marked ready for an agent', finish)
  if (finish) return lane('send', state === 'left' ? 'Says what’s left' : 'Has a finish line', true)
  if (undecided.test(t.title || '')) return lane('scout', 'Asks a question first')
  return lane('send', 'No finish line yet')
}

// Read the checks a scout proposed, so the next brief can hold work to them.
export function finishLine(text = '') {
  const lines = text.split('\n')
  const start = lines.findLastIndex((line) => /^\W*(finish line|acceptance)/i.test(line))
  return lines
    .slice(start + 1)
    .map((line) => line.match(/^\s*[-*+]\s+\[[ xX]\]\s+(.+)$/)?.[1].trim().slice(0, 400))
    .filter(Boolean)
}

// What a scout that was asked for the rest says is left. Nothing at all, if it
// couldn't tell. Only its own words make an empty list, never a missing one.
export function findings(text = '') {
  const lines = text.split('\n')
  const end = lines.slice(lines.findLastIndex((line) => /^\W*finish line/i.test(line)) + 1)
  const box = /^\s*[-*+]\s+\[([ xX])\]\s+(.+)$/
  const said = end.filter((line) => !box.test(line))
  // Then any items are what would settle it, not what is left.
  if (said.some((line) => /^\W*not sure\b/i.test(line))) return null
  const boxes = end.map((line) => line.match(box)).filter(Boolean)
  const left = boxes.filter(([, tick]) => tick === ' ').map(([, , text]) => text.trim().slice(0, 400))
  if (left.length) return { left }
  return said.some((line) => /^\W*(nothing is left|nothing remains)\b/i.test(line)) ? { left: [] } : null
}

// The short lines an agent writes for the question on the desk, and what it
// ticked as done. A line it left out stays missing, so nothing stands in for it.
// A scout says what it found, and a build says what changed and where to look.
const SHORT = { found: 'found', changed: '(?:what )?changed', snag: '(?:the )?catch', first: 'look at first', unchecked: 'not checked' }
const label = (word) => new RegExp(`^[\\s>*_#-]*${word}[*_]*\\s*:[*_]*\\s*(.*)$`, 'i')
const LABELS = Object.values(SHORT).map(label)
export function told(text = '') {
  const lines = text.split('\n')
  const read = {}
  for (const [key, word] of Object.entries(SHORT)) {
    const at = lines.findLastIndex((line) => label(word).test(line))
    if (at < 0) continue
    const said = [lines[at].match(label(word))[1]]
    // The sentence can start on the next line, or run on to it.
    for (const line of lines.slice(at + 1)) {
      if (/^\s*(#|[-*+]\s)/.test(line) || LABELS.some((other) => other.test(line)) || (!line.trim() && said.join('').trim())) break
      said.push(line)
    }
    const whole = said.join(' ').replace(/\s+/g, ' ').trim()
    if (whole) read[key] = whole.slice(0, 600)
  }
  const end = lines.slice(lines.findLastIndex((line) => /^\W*finish line/i.test(line)) + 1)
  const done = end.map((line) => line.match(/^\s*[-*+]\s+\[[xX]\]\s+(.+)$/)?.[1].trim().slice(0, 400)).filter(Boolean)
  return { ...read, done }
}

// How an agent says it checked each thing the task asked for. `done` is null when
// it didn't say, which is never the same as done. With nothing asked for, this is
// the agent's own list.
const same = (text) => text.replace(/[*_`~]/g, '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().replace(/[.:;,]+$/, '').toLowerCase()
export function proofs(text = '', asked = []) {
  const lines = text.split('\n')
  const start = lines.findLastIndex((line) => /^\W*finish line\b/i.test(line))
  const said = []
  let under = false
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    const box = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.+)$/)
    if (box) said.push({ done: box[1] !== ' ', text: box[2].trim() })
    // How it was checked can sit on a line of its own, set in under the item.
    else if (under && /^\s{2,}\S/.test(line)) said.at(-1).text += ' — ' + line.trim().replace(/^[-*+]\s+/, '')
    under = !!said.length && !!line.trim() && (!!box || (under && /^\s{2,}/.test(line)))
  }
  const cut = (row, at, after) => ({ ...row, text: row.text.slice(0, at), how: row.text.slice(after).trim().slice(0, 600) })
  if (!asked.length)
    return said.map((row) => {
      const dash = row.text.match(/[:.]?\s+[—–]\s+/)
      return dash ? cut(row, dash.index, dash.index + dash[0].length) : { ...row, how: '' }
    })
  return asked.map((item) => {
    for (const row of said) {
      if (same(row.text) === same(item)) return { text: item, done: row.done, how: '' }
      for (const gap of row.text.matchAll(/[:.]?\s+[—–-]+\s+|[:.]\s+/g)) {
        if (same(row.text.slice(0, gap.index)) === same(item)) return { ...cut(row, gap.index, gap.index + gap[0].length), text: item }
      }
    }
    return { text: item, done: null, how: '' }
  })
}

// The checks a build from this report would be held to.
export const checksFrom = (e, text) => (e.left ? findings(text)?.left || [] : finishLine(text))

// Keep that with the task, apart from the report. Says whether the save changed.
export function keepFindings(game, e, text) {
  if (!e.left || e.phase !== 'back' || !text?.trim()) return false
  // A slow answer can come after the session was detached or another one sent.
  if (game.envoys?.[e.id]?.thread !== e.thread) return false
  const was = game.scouted?.[e.id]
  const found = findings(text)
  const next = found && { at: e.at, ...found }
  // A later answer from the same scout can take back its first.
  if (next ? JSON.stringify(was) === JSON.stringify(next) : was?.at !== e.at) return false
  if (!next) delete game.scouted[e.id]
  else {
    ;(game.scouted ||= {})[e.id] = next
    // What it found open is open, even if an earlier list had it ticked.
    const change = game.changes[e.id]
    if (change?.ticks) change.ticks = change.ticks.filter((x) => !next.left.includes(x.text))
  }
  return true
}

// T3 says what a thread is doing. This says what it means for you.
export const phases = {
  asking: { name: 'Needs an answer', yours: true },
  failed: { name: 'Stopped early', yours: true },
  back: { name: 'Back for review', yours: true },
  lost: { name: 'Session not found', yours: true },
  working: { name: 'At work' },
  sent: { name: 'Sent' },
}
const order = Object.keys(phases)
// A start counts from the click, before any agent has confirmed it.
export const flights = { starting: 'Sending…', unsure: 'May have started' }

export function phase(report) {
  if (!report) return 'sent'
  if (report.missing) return 'lost'
  if (report.waiting) return 'asking'
  if (['failed', 'error'].includes(report.status)) return 'failed'
  if (['idle', 'completed', 'stopped', 'interrupted'].includes(report.status)) return 'back'
  return 'working'
}

// The save remembers where a task went. It never keeps what was said there.
export function send(game, t, { thread, mode, group, now = Date.now() }) {
  const left = mode === 'scout' && progress(t).state === 'unsaid'
  ;(game.envoys ||= {})[t.id] = { thread, project: t.project, mode, at: now, ...(group && { group }), ...(left && { left }) }
}

export function envoys(game, tasks, reports) {
  return Object.entries(game.envoys || {})
    .map(([id, e]) => {
      const report = reports.get(e.thread)
      return { ...e, id, task: tasks.get(id), phase: phase(report), pull: report?.pull, joined: report?.group }
    })
    .filter((e) => e.task && e.task.status !== 'done' && !e.task.archived)
    .sort((a, b) => order.indexOf(a.phase) - order.indexOf(b.phase) || a.at - b.at)
}

// Review is the scarce step. Past this many, sending more only grows the pile.
export const REVIEW_LIMIT = 3
export const yours = (list) => list.filter((e) => phases[e.phase].yours).length

export const SIGNAL_KINDS = [
  'cve',
  'secret',
  'ci',
  'cran',
  'prs',
  'issues',
  'review_duty',
  'assigned_duty',
  'own_pr_stale',
  'envoy_reply',
]

// Reports are transient. A completed session may first be seen after a reload.
// Ask for evidence once per return, even when several errands share a city.
export function returnedErrands(team, reports, seen) {
  const local = new Set()
  const remote = new Set()
  for (const e of team) {
    if (e.task.source !== 'errand' || e.mode === 'scout') continue
    const report = reports.get(e.thread)
    if (e.phase !== 'back' || !['idle', 'completed'].includes(report?.status)) {
      seen.delete(e.id)
      continue
    }
    if (seen.get(e.id) === e.thread) continue
    seen.set(e.id, e.thread)
    local.add(e.project)
    if (SIGNAL_KINDS.includes(e.task.kind)) remote.add(e.project)
  }
  return { local: [...local], remote: [...remote] }
}

// A successful HTTP response can carry yesterday's list during a GitHub outage.
export function returnVerified(e, previous, signals, refreshed) {
  if (!refreshed) return false
  const field = {
    issues: 'staleIssues',
    prs: 'stalePrs',
    review_duty: 'reviewDuties',
    assigned_duty: 'assignedDuties',
    own_pr_stale: 'ownPrFeedback',
    envoy_reply: 'waitingAtCourt',
  }[e.task.kind]
  if (!field) return true
  const github = signals.cities?.[e.project]?.github
  return Array.isArray(github?.[field]) && !github.unread?.includes(field) &&
    github.checkedAt > (previous.cities?.[e.project]?.github?.checkedAt || 0)
}
