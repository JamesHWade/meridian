import { callHost } from './host.mjs'
import { esc, button, ib, morphChildren } from './dom.mjs'
import { icon as i } from './icons.mjs'
import { DAY_VERDICTS, kindLabel } from './batches.mjs'
import { KNOWLEDGE_ERRAND_KINDS, count, itemCount } from './errands.mjs'
import { checksFrom, findings, finishLine, phases, proofs, SIGNAL_KINDS, told } from './handoff.mjs'
import { closing, progress } from './left.mjs'
import { diff, githubLink, hostLink, hostNameOf, inline, link, name, plain, prose, reveal, said } from './markup.mjs'
import { answers, boxes, heading, KEEP, returnAsks, rows, scoutAsks } from './question.mjs'
import { addsLine, draftFor, keepDraft, returnedActs, returnedCard, starters, troubles } from './returned.mjs'
import { draftError, request } from './sessions.mjs'
import { aside } from './cast.mjs'
import { pages } from './dialogue.mjs'

export const isKnowledgeTask = (t) =>
  !!(t && (t.source === 'notes' || t.estate || KNOWLEDGE_ERRAND_KINDS.has(t.kind)))

export const isScoutDesk = (e) =>
  !!(e && e.task?.source !== 'errand' && (e.mode === 'scout' || isKnowledgeTask(e.task)))

export function obsidianLink(url) {
  try {
    const { protocol, host, href } = new URL(url)
    return protocol === 'obsidian:' && host === 'open' ? href : ''
  } catch {
    return ''
  }
}

// Review is the slow step now, so one page holds everything a judgment needs.
// Everything on it that an agent, a diff or GitHub wrote is untrusted text.
export const waiting = (team) => team.filter((e) => phases[e.phase].yours)

const list = (...parts) => parts.filter(Boolean).join(' · ')

// Say first whether the checks are a reason to wait. Unfinished, missing and
// unreadable checks each get their own words, so none can pass for a pass.
export function verdict({ state, counts: n = {}, more, unreadPrs = [] } = {}, hostName = 'GitHub') {
  const passed = n.passed && n.passed + ' passed'
  const skipped = n.skipped && n.skipped + ' skipped'
  const rest = more && `${hostName} has more than Meridian read`
  if (state === 'failed')
    return [count(n.failed, 'check') + ' failed', list(n.running && n.running + ' not finished', passed, skipped, rest)]
  if (state === 'running') return [count(n.running, 'check') + ' not finished', list(passed, skipped, rest)]
  if (state === 'passed')
    return [n.passed === 1 ? 'The check passed' : more ? n.passed + ' checks passed' : `All ${n.passed} checks passed`, list(skipped, rest)]
  if (state === 'none') return ['No checks ran', skipped || 'Nothing has tested this pull request.']
  if (unreadPrs.length && (n.passed || n.running || n.skipped)) {
    return [
      'Checks incomplete',
      list(passed, n.running && n.running + ' not finished', skipped, count(unreadPrs.length, 'pull request') + ' not read'),
    ]
  }
  return ['Checks can’t be read', `Your ${hostName} login may not cover them.`]
}

// The player's words, with what the agent needs to act on them. The player can
// read all of it before it goes anywhere.
export function sendBack({ task, notes = '', facts, scout = false, check = null, stopped = false, report }) {
  const pull = facts?.pull
  const errand = task?.source === 'errand'
  const knowledge = isKnowledgeTask(task)
  const readOnly = scout || knowledge
  const unsaid = readOnly || errand || report === undefined ? [] : proofs(report, progress(task).open).filter((p) => p.done === null).map((p) => '- ' + said(p.text))
  const failed = (facts?.checks?.failed || []).map((c) => '- ' + said(c.name))
  const remaining = errand && !pull ? (check?.remaining || []).map((line) => '- ' + said(line)) : []
  const where = errand && !pull ? 'Keep going in this checkout.' : `Keep going on the same branch${pull ? ` and update PR #${pull.number}` : ''}.`
  return [
    readOnly
      ? 'I read your report and need more before I decide.'
      : `${stopped ? 'You stopped before this was done.' : errand && !pull ? 'This is not done yet.' : 'This is not ready yet.'} ${where}`,
    notes.trim() && 'My notes:\n' + notes.trim(),
    remaining.length && `${knowledge ? 'The vault' : 'The repository'} still shows:\n` + remaining.join('\n'),
    failed.length && 'These checks failed:\n' + failed.join('\n'),
    pull?.mergeable === 'no' && `The branch conflicts with ${said(pull.base) || 'its base'}.`,
    pull?.decision === 'changes' && 'Someone asked for changes in a review of the pull request. Read it there and make them.',
    unsaid.length && 'You didn’t say how you checked:\n' + unsaid.join('\n'),
    !readOnly && 'When you are done, end your report with these lines again: Changed, The catch, Look at first and Not checked. Say how you checked each point.',
  ]
    .filter(Boolean)
    .join('\n\n')
}

// What can be done next, in the order the buttons sit.
export function choices(e, facts, check = null, { canCharter = true, canReviewed = true, none = false } = {}) {
  const pull = facts?.pull || e.pull
  const errand = e.task?.source === 'errand'
  const knowledge = isKnowledgeTask(e.task)
  if (e.phase === 'asking') return ['aside', 'answer']
  if (e.phase === 'lost')
    return pull ? ['aside', 'pull'] : errand ? (check?.ready ? ['aside', 'verify'] : ['aside', 'waive']) : ['aside']
  if (!phases[e.phase].yours) return ['session']
  if (knowledge) {
    if (errand) {
      if (check?.ready)
        return check.canKeep && check.remainingCount > 0 ? ['aside', 'keep-complete', 'verify'] : ['aside', 'verify']
      if (check && check.removed > 0 && check.canKeep) return ['aside', 'back', 'keep-complete']
      return ['aside', 'waive', 'back', 'check']
    }
    if (e.phase === 'failed') return ['aside', 'back', 'session']
    const noteBtn = obsidianLink(e.task?.uri) ? ['open-note'] : []
    return [canReviewed ? 'reviewed' : 'aside', ...noteBtn, 'back', ...(canCharter ? ['charter'] : [])]
  }
  if (pull && ['merged', 'closed'].includes(facts?.pull?.state)) return ['aside', 'pull']
  if (errand && !pull) {
    if (check?.ready)
      return check.canKeep && check.remainingCount > 0 ? ['aside', 'back', 'keep-complete', 'verify'] : ['aside', 'back', 'verify']
    if (check && check.removed > 0 && check.canKeep) return ['aside', 'back', 'check', 'keep-complete']
    return ['aside', 'back', 'waive', 'check']
  }
  if (e.phase === 'failed') return ['aside', 'back', 'session']
  if (e.mode === 'scout') return ['aside', 'back', none ? 'issue' : 'build']
  return ['aside', 'back', 'second', pull ? 'pull' : 'complete']
}

async function read(e, signal) {
  const response = await callHost('/api/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
    body: JSON.stringify({ project: e.project, thread: e.thread }),
    signal,
  })
  if (response.status === 404) throw new Error('Restart Meridian to read this change.')
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not read this change.')
  return result
}

async function readBatch(batch, signal) {
  const response = await callHost('/api/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
    body: JSON.stringify({
      kind: 'batch',
      project: batch.project,
      pulls: (batch.prs || []).map((p) => p.number),
    }),
    signal,
  })
  if (response.status === 404) throw new Error('Restart Meridian to read this batch.')
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not read this batch.')
  return result
}

// What was read lasts until the tab closes. None of it goes into the save.
const shelf = new Map()
const batchShelf = new Map()
const FOLDED = ['test', 'generated', 'lock']
const DID_SHOWN = 6

const size = (f) =>
  `<span class="lineCount">${f.added ? `<b class="plus">+${f.added.toLocaleString('en')}</b>` : ''}${f.deleted ? `<b class="less">−${f.deleted.toLocaleString('en')}</b>` : ''}</span>`

function fileHostHref(pullUrl, anchor, fileUrl = '') {
  if (fileUrl && hostLink(fileUrl)) return hostLink(fileUrl)
  const gh = githubLink(pullUrl)
  if (gh) return gh + '/files' + (/^[0-9a-f]{64}$/.test(anchor || '') ? '#diff-' + anchor : '')
  return hostLink(pullUrl)
}

export function patchView(f, facts, notable) {
  const hostName = hostNameOf(facts)
  let linksHtml = ''
  if (Array.isArray(f.prs) && f.prs.length) {
    if (f.prs.length === 1) {
      const [pr] = f.prs
      const there = fileHostHref(pr.url, pr.anchor || f.anchor, pr.fileUrl || f.url)
      linksHtml = there ? link(there, 'Open on ' + hostNameOf(facts, pr.url)) : ''
    } else {
      const shownPrs = f.prs.slice(0, 4)
      const rest = f.prs.length - shownPrs.length
      linksHtml =
        shownPrs
          .map((pr) => {
            const there = fileHostHref(pr.url, pr.anchor, pr.fileUrl)
            return there ? link(there, `PR #${pr.number}`) : `<span>PR #${pr.number}</span>`
          })
          .join('') + (rest ? `<span class="hush">+${rest} more</span>` : '')
    }
  } else {
    const there = fileHostHref(facts?.pull?.url, f.anchor, f.url)
    linksHtml = there ? link(there, 'Open on ' + hostName) : ''
  }
  const none = {
    binary: 'This file has no text to compare.',
    large: 'This diff is too large to show here.',
    unavailable: `Diff is not in your local checkout yet. Open on ${hostName} to view it.`,
  }[f.shown]
  return `<div class="patchBar">${f.was ? `<span>Was ${name(f.was)}</span>` : ''}${
    notable ? `<button type="button" class="text" data-desk="note">${i('edit', 14)} Add a note</button>` : ''
  }${linksHtml}</div>${
    none || !f.patch ? `<p>${none || 'No lines changed.'}</p>` : `<div class="diff">${diff(f.patch)}</div>`
  }${f.shown === 'cut' ? '<p>The rest of this diff is not shown here.</p>' : ''}`
}

export function filesView(facts, opened = new Set(), notable = true) {
  const files = facts.files || []
  const row = (f) => {
    const at = f.path.lastIndexOf('/') + 1
    const open = opened.has(f.path)
    return `<details class="file ${f.group === 'first' ? 'first' : ''}" data-key="file-${files.indexOf(f)}" data-file="${files.indexOf(f)}" ${open ? 'open' : ''}>
      <summary><bdi class="path">${at ? `<small>${name(f.path.slice(0, at))}</small>` : ''}<b>${name(f.path.slice(at))}</b></bdi>${size(f)}
      <span class="reason">${f.reasons.map(name).join(' · ')}</span></summary>
      <div class="patch">${open ? patchView(f, facts, notable) : ''}</div></details>`
  }
  const main = files.filter((f) => !FOLDED.includes(f.group))
  const folded = files.filter((f) => FOLDED.includes(f.group))
  const risky = main.filter((f) => f.group === 'first').length
  const shown = Math.max(8, Math.min(risky, 14))
  const fold = (key, label, rows) =>
    rows.length
      ? `<details class="deskFold" data-key="${key}" data-fold="${key}" ${opened.has(key) ? 'open' : ''}><summary>${label}</summary>${rows.map(row).join('')}</details>`
      : ''
  const kinds = list(
    ...[['test', 'test'], ['generated', 'generated file'], ['lock', 'lock file']].map(([group, word]) => {
      const n = folded.filter((f) => f.group === group).length
      return n && count(n, word)
    }),
  )
  return `${risky ? '<p class="hush">Places to look first are marked. A mark is not a fault.</p>' : ''}
    <div class="files">${main.slice(0, shown).map(row).join('')}${fold('/more', count(main.length - shown, 'more file'), main.slice(shown))}${fold('/folded', kinds, folded)}</div>`
}

const reviewerMood = {
  approved: 'good',
  suggestions: 'good',
  waiting: 'bad',
  rejected: 'bad',
}

export function reviewersView(rows = []) {
  const list = Array.isArray(rows) ? rows.filter((r) => r && r.name) : []
  if (!list.length) return ''
  const items = list.map((r) => {
    const who = (r.pr ? `#${r.pr} · ` : '') + name(r.name)
    const detail = [r.word || 'No vote', r.required && 'Required'].filter(Boolean).join(' · ')
    return `<li class="${reviewerMood[r.vote] || ''}"><span class="reviewerName">${who}</span><small>${plain(detail)}</small></li>`
  })
  return `<div class="deskReviewers"><h3>Reviewers</h3><ul class="reviewers">${items.join('')}</ul></div>`
}

export function checksView({ facts, error, busy, errand = false, check = null, host = '' }) {
  const again = `<button type="button" class="bare" data-desk="again" aria-label="Check again" title="Check again" ${busy ? 'aria-busy="true"' : ''}>${i('repeat', 16)}</button>`
  const repoCheck = errand && !facts?.pull
  const vaultCheck = !!(repoCheck && check?.estate)
  const head = `<div class="deskHead"><h2>${vaultCheck ? 'Vault check' : repoCheck ? 'Repository check' : 'Checks'}</h2>${again}</div>`
  const card = (state, icon, title, note = '', more = '') =>
    `${head}<div class="verdict ${state}"><span class="lampIcon">${i(icon, 17)}</span><div><strong>${esc(title)}</strong>${note ? `<small>${esc(note)}</small>` : ''}</div></div>${more}`
  if (repoCheck) {
    const remote = SIGNAL_KINDS.includes(check?.kind)
    if (remote && (busy || check.loading))
      return card('wait', 'clock', check.kind === 'issues' || check.kind === 'prs' ? 'Checking GitHub…' : 'Checking project…')
    if (!check || check.loading) return card('wait', 'clock', vaultCheck ? 'Scanning vault…' : 'Checking repository…')
    if (check.error) return card('unknown', 'help', vaultCheck ? 'Vault can’t be read' : 'Checkout can’t be read', check.error)
    if (remote && !check.ready && ['issues', 'prs'].includes(check.kind))
      return card('none', 'minus', 'Still open on GitHub', check.clears)
    if (check.ready) {
      const note =
        check.canKeep && check.remainingCount > 0
          ? `${itemCount(check.remainingCount, check.kind)} still remain for later, or keep them now.`
          : vaultCheck
            ? 'The latest vault scan confirms this errand is done.'
            : remote
              ? 'The latest check confirms this errand is done.'
              : 'Git confirms this errand is done.'
      return card('passed', 'check', vaultCheck ? 'Verified in vault' : remote ? 'Verified' : 'Verified in Git', note)
    }
    if (check.removed > 0) {
      const title = itemCount(check.removed, check.kind) + ' cleared'
      const note = check.canKeep
        ? `${itemCount(check.remainingCount, check.kind)} remain. Keep what should stay to close this out, or tend the rest in your notes.`
        : vaultCheck
          ? 'Partial progress found in your vault.'
          : 'Partial progress found in Git.'
      return card('running', 'clock', title, note)
    }
    const note = check.canKeep
      ? `${itemCount(check.remainingCount, check.kind)} still shown. Leave them be if you want to keep them.`
      : vaultCheck
        ? 'No changes seen in the vault yet. Open the note to edit, then rescan.'
        : 'Nothing has changed on disk yet. Leave it be if no change is needed.'
    return card('none', 'minus', vaultCheck ? 'Still open in vault' : 'Still open in Git', note)
  }
  if (!facts) return error ? card('unknown', 'help', 'Not read yet') : card('wait', 'clock', `Asking ${host || hostNameOf(facts)}…`)
  if (facts.source === 'batch') {
    const hostName = hostNameOf(facts)
    if (!facts.checks) return card('unknown', 'help', 'Checks can’t be read', facts.problems?.checks)
    const [title, rawNote] = verdict(facts.checks, hostName)
    const { state, failed = [], running = [], noCheckPrs = [], counts = {} } = facts.checks
    const allUnread = state === 'unknown' && !counts.passed && !counts.running && !counts.skipped && !!facts.problems?.checks
    const note = allUnread ? facts.problems.checks : rawNote
    const line = (c) => {
      const prHref = githubLink(c.pullUrl) ? c.pullUrl + '/checks' : hostLink(c.pullUrl)
      const label = (c.pr ? `#${c.pr} · ` : '') + name(c.name)
      return `<li>${link(hostLink(c.url) || prHref, label)}${c.word === 'Failed' ? '' : `<small>${esc(c.word)}</small>`}</li>`
    }
    const named = [...failed, ...running.filter((c) => c.word !== 'Running')]
    const signs = [
      !allUnread && facts.problems?.checks && ['bad', plain(facts.problems.checks)],
      noCheckPrs.length && state === 'passed' && ['', 'No checks ran on ' + formatPrRefs(noCheckPrs)],
    ].filter(Boolean)
    const multi = (facts.pulls || []).length > 1
    const reviewers = (facts.pulls || []).flatMap((p) =>
      Array.isArray(p?.reviewers)
        ? p.reviewers.map((r) => (multi ? { ...r, pr: p.number } : r))
        : [],
    )
    const icon = { failed: 'cross', running: 'clock', passed: 'check', none: 'minus' }[state] || 'help'
    return card(
      state, icon, title, note,
      `${named.length ? `<ul class="named">${named.map(line).join('')}</ul>` : ''}
      ${signs.length ? `<ul class="signs">${signs.map(([mood, text]) => `<li class="${mood}">${text}</li>`).join('')}</ul>` : ''}
      ${reviewersView(reviewers)}
      ${error ? `<p class="hush">Could not check again. ${esc(error)}</p>` : ''}`,
    )
  }
  const pull = facts.pull
  if (!pull)
    return card('none', 'minus', 'No pull request', 'Local work only. Review the report and change, then mark complete when done.')
  if (!facts.checks) return card('unknown', 'help', 'Checks can’t be read', facts.problems?.checks)
  const hostName = hostNameOf(facts)
  const isAzure = facts.host?.kind === 'azure' || hostName === 'Azure DevOps'
  const [title, rawNote] = verdict(facts.checks, hostName)
  const { state, failed = [], running = [] } = facts.checks
  const note = state === 'unknown' && facts.problems?.checks ? facts.problems.checks : rawNote
  const page = githubLink(pull.url)
  const fallback = page ? page + '/checks' : hostLink(pull.url)
  const line = (c) => `<li>${link(hostLink(c.url) || fallback, name(c.name))}${c.word === 'Failed' ? '' : `<small>${esc(c.word)}</small>`}</li>`
  // Name what went wrong or waits for the player. The rest is only a number.
  const named = [...failed, ...running.filter((c) => c.word !== 'Running')]
  const base = name(pull.base) || 'its base'
  const signs = [
    state !== 'unknown' && facts.problems?.checks && ['bad', plain(facts.problems.checks)],
    pull.state === 'merged' && [
      'good',
      isAzure
        ? 'Completed. The task finishes here once its ticket closes.'
        : 'Merged. The task finishes here once its issue or ticket closes.',
    ],
    pull.state === 'closed' && ['bad', isAzure ? 'Abandoned without completing' : 'Closed without merging'],
    pull.state === 'open' && pull.mergeable === 'no' && ['bad', 'Conflicts with ' + base],
    pull.state === 'open' && pull.draft && ['', 'Still a draft'],
    pull.decision === 'approved' && ['good', `Approved on ${hostName}`],
    pull.decision === 'changes' && ['bad', `Changes requested on ${hostName}`],
  ].filter(Boolean)
  const icon = { failed: 'cross', running: 'clock', passed: 'check', none: 'minus' }[state] || 'help'
  return card(
    state, icon, title, note,
    `${named.length ? `<ul class="named">${named.map(line).join('')}</ul>` : ''}
    ${signs.length ? `<ul class="signs">${signs.map(([mood, text]) => `<li class="${mood}">${text}</li>`).join('')}</ul>` : ''}
    ${reviewersView(pull.reviewers)}
    ${error ? `<p class="hush">Could not check again. ${esc(error)}</p>` : ''}`,
  )
}

function formatPrRefs(numbers) {
  if (!numbers?.length) return ''
  const shown = numbers.slice(0, 4).map((n) => '#' + n)
  return numbers.length > 4
    ? `${shown.join(', ')} and ${numbers.length - 4} more`
    : shown.length === 1
      ? 'PR ' + shown[0]
      : 'PRs ' + shown.join(', ')
}

const retry = '<button type="button" class="small" data-desk="again">Try again</button>'

export function changeView({ facts, error, opened, notable, errand = null }) {
  const total = facts?.pull?.changed ?? facts?.changed ?? facts?.files?.length
  const lines = facts && size({ added: facts.pull?.added ?? facts.added ?? 0, deleted: facts.pull?.deleted ?? facts.deleted ?? 0 })
  const head = `<div class="deskHead"><h2>The change</h2>${total ? `<span class="sum">${count(total, 'file')} ${lines}</span>` : ''}</div>`
  if (!facts) return head + (error ? `<div class="trouble"><p>${esc(error)}</p>${retry}</div>` : '<p class="hush deskWait">Reading the change…</p>')
  const { pull } = facts
  const source = pull
    ? `<p class="source">${link(pull.url, `PR #${pull.number}${pull.title ? ' · ' + name(pull.title) : ''}`)}</p>`
    : facts.branch
      ? `<p class="source">Branch <bdi>${name(facts.branch)}</bdi>${facts.base ? `, compared with ${name(facts.base)}` : ''}</p>`
      : ''
  const warnings = [
    facts.shared && 'This session worked in your own checkout, so your changes are listed with it.',
    facts.loose && !facts.shared && `${count(facts.loose, 'file has', 'files have')} changes that aren’t committed yet.`,
  ].filter(Boolean)
  const problem = facts.problems?.files
  const emptyNote =
    errand && errand.kind !== 'quiet' && !pull
      ? 'No file diff — this errand checks repository state above.'
      : facts.note || 'No files changed.'
  return `${head}${source}${warnings.map((text) => `<p class="caution">${esc(text)}</p>`).join('')}
    ${problem ? `<div class="trouble"><p>${esc(problem)}</p>${retry}</div>` : facts.files?.length ? filesView(facts, opened, notable) : `<p class="hush">${esc(emptyNote)}</p>`}
    ${facts.notes?.length ? `<p class="hush">${esc(facts.notes.join(' '))}</p>` : ''}`
}

// `found` is what a scout sent to find the rest came back with.
export function finishView(t, { scout = false, proposed, check = null, left = false, found } = {}) {
  const own = t.checklist || []
  if (isKnowledgeTask(t) && t.source !== 'errand') {
    const noteHref = obsidianLink(t.uri)
    return `<div class="deskHead"><h2>Knowledge review</h2></div>
      <p>${t.ref ? `Source note: <code>${plain(t.ref)}</code>. ` : ''}Read-only vault session — apply edits in your notes, charter findings into a city, or mark reviewed when done.</p>
      ${noteHref ? `<p><a class="link" href="${esc(noteHref)}">Open note in Obsidian</a></p>` : ''}`
  }
  if (t.source === 'errand') {
    const tally = check?.ready
      ? `<span class="tally all" role="status">${i('check', 15)}Verified</span>`
      : check?.removed > 0
        ? `<span class="tally" role="status">${itemCount(check.removed, t.kind)} cleared</span>`
        : ''
    const head = `<div class="deskHead"><h2>Finish line</h2>${tally}</div>`
    const clears = check?.clears || t.clears
    const vaultErrand = !!check?.estate || KNOWLEDGE_ERRAND_KINDS.has(t.kind)
    const lead = vaultErrand
      ? `<p>${esc(clears)} ${check?.ready ? 'The vault scan confirms it is done.' : 'Rescan notes after editing your vault.'}</p>`
      : SIGNAL_KINDS.includes(t.kind)
        ? `<p>${esc(clears)}</p>`
        : check?.ready
          ? `<p>${esc(clears)} Git confirms it is done.</p>`
          : `<p>${esc(clears)} ${check?.loading ? 'Checking the repository…' : 'Meridian checks this directly against Git.'}</p>`
    const items = check?.items || []
    const list = items.length
      ? `<ul class="deskEvidence">${items
          .map((item) => {
            const noteHref = obsidianLink(item.uri)
            return `<li><span>${plain(item.text)}</span>${
              noteHref ? `<a class="btn text" href="${esc(noteHref)}">Open note</a>` : ''
            }${
              item.key && check.canKeep
                ? `<button type="button" class="text" data-desk="keep" data-key="${esc(item.key)}" title="${item.stuck ? 'Set this aside until a fix ships' : 'Leave this item alone in future surveys'}">${item.stuck ? 'Post a lookout' : 'Keep'}</button>`
                : ''
            }</li>`
          })
          .join('')}${check.extra ? `<li class="hush">and ${check.extra} more</li>` : ''}</ul>`
      : ''
    return `${head}${lead}${list}`
  }
  const points = (texts) => `<ul class="proposed">${texts.map((text) => `<li>${inline(text)}</li>`).join('')}</ul>`
  // This scout read the merged work, so its list stands in for the task's own.
  if (left)
    return `<div class="deskHead"><h2>What’s left</h2></div>${
      found === undefined ? '<p class="hush">Waiting for the report…</p>'
      : !found ? '<p>The scout didn’t say. Read its report, or ask for more.</p>'
      : found.left.length ? points(found.left)
      : `<p><strong>Nothing, says the scout.</strong> ${closing(t)}</p>`}`
  if (scout && !own.length) {
    const body = !proposed
      ? '<p class="hush">Waiting for the report…</p>'
      : proposed.length
        ? points(proposed)
        : '<p>The scout didn’t propose one. You can still build from its report.</p>'
    return `<div class="deskHead"><h2>Proposed finish line</h2></div>${body}`
  }
  const head = `<div class="deskHead"><h2>Finish line</h2>${own.length ? '<span class="tally" role="status"></span>' : ''}</div>`
  if (own.length)
    return `${head}<p class="hush">Tick each item once you have seen it work.</p><div class="checks">${own
      .map((c) => `<label><input type="checkbox" data-task="${esc(t.id)}" data-tick="${esc(c.text)}" ${c.done ? 'checked' : ''}> <span>${inline(c.text)}</span></label>`)
      .join('')}</div>`
  return `${head}<p>Nobody wrote one for this task, so judge it by what you asked for.</p>${t.notes ? `<p class="asked">${inline(t.notes)}</p>` : ''}`
}

// A scout's report as one question's card. What it found open and done comes
// first, then what decides it. A line the scout left out isn't made up.
export function scoutCard(e, text, error = '') {
  if (text === undefined) return error ? '' : '<p class="hush deskWait">Reading the report…</p>'
  const { done, found, snag, unchecked } = told(text)
  const open = e.left ? findings(text)?.left || [] : finishLine(text)
  const nothing = e.left && findings(text)?.left.length === 0
  const short = found || snag || unchecked
  return boxes(
    e.left && done.length && ['Done', done.map(inline)],
    open.length && [e.left ? 'Left' : 'What would finish it', open.map(inline)],
  ) + rows(
    found && ['The scout found', inline(found)],
    short && ['The catch', snag ? inline(snag) : 'The scout didn’t say.'],
    short && ['Not checked', unchecked ? inline(unchecked) : 'The scout didn’t say.'],
    nothing && ['Next', closing(e.task)],
    e.left && !findings(text) && text.trim() && ['What’s left', 'The scout couldn’t tell. Its report says what would settle it.'],
  )
}

export function clearDesk({ out, finished, ready, outlook = {}, judged = true }) {
  return `<div class="deskClear"><div class="deskView"><img src="art/council-hall.webp" alt="" draggable="false"></div>
    <h2>The desk is clear</h2>
    ${aside('wren', pages.desk(judged))}
    ${outlook.made ? '<p>The day is made.</p>' : outlook.short ? `<p>If nothing else of yours merges today, the day is made and pays +${outlook.gold} gold in the morning.</p>` : ''}
    ${finished ? `<p>${count(finished, 'task')} finished today.</p>` : ''}
    ${out ? `<p class="hush">${count(out, 'session is', 'sessions are')} still at work. The map tells you when one returns.</p>` : ''}
    <div class="row">${button('world', 'Back to the map', 'gold')}${ready ? button('morning', 'Send out more work', 'secondary') : ''}</div></div>`
}

// Shown once the day is made. It says what each answer did. There is no limit, so
// another question is one press away, without ever showing how many there are.
// `gold` is what the day paid, and `did` holds what each answer changed, as HTML.
export const dayMadeHead = (gold) =>
  `<div class="askHead">${heading({ kicker: 'Review desk', ask: 'The day is made', about: gold ? `<strong>+${gold} gold</strong>, paid once a day` : '' })}</div>${ib('close', 'cross', 'Close')}`
export function dayMadeDesk({ did = [], followed = false, nextId = '', ready = false } = {}) {
  const shown = did.slice(-DID_SHOWN)
  return `<div class="deskBody askBody" tabindex="-1">${rows(...shown)}
    ${did.length > shown.length ? `<p class="hush">Earlier answers today: ${did.length - shown.length}.</p>` : ''}
    <div class="askMore">${followed ? '<p>In three days, the morning report says whether what you kept held up.</p>' : ''}${nextId ? '<p>There’s more if you want it. It pays nothing extra.</p>' : ''}</div></div>
    <div class="deskFoot">${nextId ? button('desk', 'Another question', 'secondary', nextId) : ready ? button('morning', 'Send out more work', 'secondary') : ''}${button('close', 'Back to the map', 'gold')}</div>`
}

// Draft a Follow-up task from the player's notes and batch context, with a
// concrete finish line ready to send to an agent.
export function draftFollowUp({ batch, projectName = '', notes = '', linked = [], facts = null } = {}) {
  const prs = Array.isArray(batch?.prs) ? batch.prs : []
  const prRefs = formatPrRefs(prs.map((p) => p.number))
  const subject = prs.length === 1 ? said(prs[0].title || `PR #${prs[0].number}`) : said(batchTitle(batch))
  const title = (`Follow-up · ${subject || 'Merged change'}`).slice(0, 140)

  const checks = []
  const seen = new Set()
  const addCheck = (raw) => {
    const cleaned = said(String(raw || '').replace(/^\s*(?:[-*+]|\d+[.)])\s*(?:\[[ xX]\]\s*)?/, ''))
    if (!cleaned) return
    const key = cleaned.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    checks.push(cleaned)
  }

  for (const line of String(notes || '').split('\n')) {
    if (checks.length >= 6) break
    if (line.trim()) addCheck(line)
  }
  for (const item of linked || []) {
    for (const c of item.checklist || []) {
      if (checks.length >= 8) break
      if (!c.done && c.text) addCheck(c.text)
    }
  }
  for (const c of facts?.checks?.failed || []) {
    if (checks.length >= 10) break
    if (c?.name) addCheck(`Make failing check ${c.name} pass`)
  }
  if (!checks.length) {
    addCheck(prRefs ? `Fix the problem found in ${prRefs}` : 'Fix the problem found during review')
  }
  if (!checks.some((line) => /\b(test|tests|check|checks|verify|pass)\b/i.test(line))) {
    addCheck('Add or update a test covering the fix')
  }

  const prLines = prs.map((p) => {
    const href = hostLink(p.url)
    const label = `PR #${p.number}${p.title ? ' · ' + said(p.title) : ''}`
    return href ? `- ${label} (${href})` : `- ${label}`
  })
  const failed = (facts?.checks?.failed || []).map((c) => `- ${said(c.name)}`)
  const body = [
    `Follow-up from review verdict${projectName ? ' in ' + said(projectName) : ''}.`,
    prLines.length && 'Merged change:\n' + prLines.join('\n'),
    notes.trim() && 'Problem noted during review:\n' + reveal(notes.trim()),
    failed.length && 'Failed checks seen during review:\n' + failed.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')

  return { title, notes: body, checklist: checks }
}

// The same for the last thing left on a task, which the player found wasn't right.
export function draftFromCheck({ t, text, pull, projectName = '' }) {
  return {
    title: `Follow-up · ${said(t.title)}`.slice(0, 140),
    checklist: [said(text), 'Add or update a test covering the fix'],
    notes: [
      `I checked “${said(text)}”${projectName ? ' in ' + said(projectName) : ''}, and something was off.`,
      'What I saw: ',
      `Task: ${said(t.title)}${hostLink(t.url) ? ` (${hostLink(t.url)})` : ''}\nNewest merged change: PR #${pull.number} · ${said(pull.title)} (${hostLink(pull.url)})`,
    ].join('\n\n'),
  }
}

export const followUpForm = (draft, project, canSend) => `<div class="deskFollowUp">
        <div class="deskFollowUpGrid">
          <label>Follow-up task<input type="text" data-followup="title" maxlength="320" value="${esc(draft.title)}"></label>
          <label>Finish line · one check per line<textarea data-followup="checklist" rows="3" maxlength="8000">${esc((draft.checklist || []).join('\n'))}</textarea></label>
          <label>Notes for the agent<textarea data-followup="notes" rows="4" maxlength="16000">${esc(draft.notes || '')}</textarea></label>
        </div>
        <div class="sendLine">
          <span role="status">Records your answer and drafts this follow-up in ${esc(project)}.</span>
          <button type="button" class="secondary" data-desk="cancel-compose">Cancel</button>
          <button type="button" class="${canSend ? 'secondary' : 'gold'}" data-desk="save-followup">Save follow-up</button>
          ${canSend ? '<button type="button" class="gold" data-desk="send-followup" title="⌘ / Ctrl + Enter" aria-keyshortcuts="Meta+Enter Control+Enter">Save &amp; draft for agent</button>' : ''}
        </div>
      </div>`

// What the form holds, or what it still needs and where.
export function readFollowUp(box) {
  const field = (key) => box.querySelector(`[data-followup="${key}"]`)
  const title = field('title').value.trim()
  const checklist = field('checklist').value.split('\n').map((x) => x.trim()).filter(Boolean)
  if (!title) return { needs: 'Give the follow-up task a title first.', at: field('title') }
  if (!checklist.length) return { needs: 'Add at least one finish-line check.', at: field('checklist') }
  return { title, checklist, notes: field('notes').value.trim() }
}

// Draft a strictly local private note for a teammate's merged change. Never
// creates a task, never sends to an agent, and never enters a play report.
export function draftPrivateNote({ batch, projectName = '', notes = '', linked = [], facts = null } = {}) {
  const prs = Array.isArray(batch?.prs) ? batch.prs : []
  const prRefs = formatPrRefs(prs.map((p) => p.number))
  const prLines = prs.map((p) => {
    const href = hostLink(p.url)
    const label = `PR #${p.number}${p.title ? ' · ' + said(p.title) : ''}`
    return href ? `- ${label} (${href})` : `- ${label}`
  })
  const open = (linked || [])
    .flatMap((t) => (t.checklist || []).filter((c) => !c.done).map((c) => '- ' + said(c.text)))
    .slice(0, 6)
  const failed = (facts?.checks?.failed || []).map((c) => '- ' + said(c.name)).slice(0, 6)
  return [
    `Private note${projectName ? ' · ' + said(projectName) : ''}${prRefs ? ' (' + prRefs + ')' : ''}`,
    prLines.length && prLines.join('\n'),
    notes.trim() ? 'Notes:\n' + reveal(notes.trim()) : 'Notes:\n',
    open.length && 'Open points:\n' + open.join('\n'),
    failed.length && 'Checks to watch:\n' + failed.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
}

const STOP = 'Stop watching this session. The task stays open and the session is left alone.'

// Show one returned task. The finish line is there at once. The report and the
// change fill in as T3 and GitHub answer.
export function openDesk({
  page,
  e,
  queue,
  title,
  project,
  crest,
  stacked,
  shared = '',
  reward = 0,
  check = () => null,
  resurvey = null,
  complete = null,
  verify = null,
  keepComplete = null,
  keepOne = null,
  waiveErrand = null,
  charter = null,
  reviewed = null,
  sent,
  second,
  build,
  found = null,
}) {
  // Ticks made here change this copy, so a message to the agent never lists a
  // point the player has just confirmed.
  const t = { ...e.task, checklist: (e.task.checklist || []).map((c) => ({ ...c })) }
  const knowledge = isKnowledgeTask(t)
  const errand = t.source === 'errand'
  const scout = isScoutDesk({ ...e, task: t })
  // A scout's report is a question with a card of its own.
  const card = scout && !knowledge && e.phase === 'back'
  // So is work an agent brought back, however that ended. One that stopped to ask
  // you something still has the older page.
  const returned = !scout && !knowledge && e.phase !== 'asking'
  const kept = shelf.get(e.thread) || { opened: new Set(), notes: draftFor(e.thread) }
  shelf.set(e.thread, kept)
  const touch = matchMedia('(pointer: coarse)').matches
  const stop = new AbortController()
  let closed = false,
    serial = 0,
    busy = false,
    composing = false,
    posting = false

  const hasBatchesInQueue = queue.some((x) => x.kind === 'batch')
  const place = queue.findIndex((x) => x.id === e.id)
  const next = queue[(place + 1) % queue.length]
  const pager =
    next && next.id !== e.id
      ? ib('desk', 'right', hasBatchesInQueue ? 'Next on desk' : `Next · ${place < 0 ? 1 : ((place + 1) % queue.length) + 1} of ${queue.length}`, next.id)
      : ''
  const where = pager && !hasBatchesInQueue ? `<p class="deskPlace">${place < 0 ? queue.length + ' waiting' : `${place + 1} of ${queue.length}`}</p>` : ''
  const status = card ? 'A scout is back' : e.phase === 'back' ? (scout ? 'Scout report' : 'An agent is back') : phases[e.phase].name
  const facts = () => kept.facts?.value
  const report = () => kept.report?.value
  // Undefined until the report has been read, and empty if the agent left none.
  const words = () => report() && (report().text || '')
  const stateCheck = () => (errand ? check() : null)
  const can = () => {
    const nothing = !!e.left && findings(words())?.left.length === 0
    return choices(e, facts(), stateCheck(), {
      none: nothing && !!hostLink(t.url),
      canCharter: typeof charter === 'function',
      canReviewed: typeof reviewed === 'function',
    })
      .filter((key) => key !== 'back' || !e.thread.startsWith('local/') || report()?.resumable)
      .filter((key) => !card || (key !== 'aside' && (key !== 'build' || scoutAsks(e, words()).build)))
  }
  // What the desk is asking, or nothing when the page only says how things stand.
  const asks = () => {
    if (card) return scoutAsks(e, words()).ask
    if (!returned) return ''
    return returnAsks({
      phase: e.phase,
      pull: facts()?.pull || e.pull,
      settled: ['merged', 'closed'].includes(facts()?.pull?.state),
      trouble: !!troubles(facts()).length,
      reply: can().includes('back'),
    })
  }
  const top = () => {
    const ask = asks()
    const pull = returned && (facts()?.pull || e.pull)
    const to = pull && hostLink(pull.url) ? `<span class="askPull${ask ? ' by' : ''}">${link(pull.url, `PR #${esc(pull.number)}`)}</span>` : ''
    return heading({ kicker: `${esc(project)} · ${esc(status)}`, ask: ask ? esc(ask) : name(title), about: (ask ? name(title) : '') + to })
  }
  page(
    title,
    card || returned
      ? `${shared}<div class="deskBody askBody" tabindex="-1">
      <section class="deskFinish" aria-label="What the ${card ? 'scout found' : 'agent did'}"></section>
      ${card ? '<section class="deskReport" aria-label="The whole report"></section>' : ''}
      <div class="askLinks">${card ? button('task', 'Open task', 'text', t.id) + button('aside', 'Stop watching', 'text', e.id, STOP) : ''}</div>
      ${returned ? '<section class="deskReport" id="deskReport" aria-label="The whole report" hidden></section><section class="deskChange" id="deskChange" aria-label="All changes" hidden></section>' : ''}
    </div><div class="deskFoot"></div>`
      : `${shared}<div class="deskBody" tabindex="-1">
      <section class="deskFinish" aria-label="${e.left ? 'What’s left' : 'Finish line'}"></section>
      <div class="deskRail"><section class="deskChecks" aria-label="${errand ? (knowledge ? 'Vault check' : 'Repository check') : 'Checks'}"></section></div>
      <section class="deskReport" aria-label="The agent’s report"></section>
      <section class="deskChange" aria-label="The change"></section>
    </div><div class="deskFoot"></div>`,
    'desk' + (card || returned ? ' asks' : scout ? ' scouting' : ''),
    '',
    `${stacked ? ib('back', 'left', 'Back') : ''}${crest}<div class="askHead">${top()}</div>${where}${pager}${ib('close', 'cross', 'Close')}`,
  )
  const root = document.querySelector('.deskBody').parentElement
  const $ = (selector) => root.querySelector(selector)

  function tally() {
    const box = $('.tally')
    const boxes = root.querySelectorAll('.checks input')
    if (!box || !boxes.length) return
    const all = boxes.length
    const done = root.querySelectorAll('.checks input:checked').length
    box.classList.toggle('all', done === all)
    box.innerHTML = done === all ? `${i('check', 15)}${all === 1 ? 'Verified' : `All ${all} verified`}` : `${done} of ${all} verified`
  }

  // The question can change once the report or the pull request has been read.
  const paintTop = () => morphChildren(document.querySelector('.askHead'), top())

  function paintFinish() {
    if (card) return morphChildren($('.deskFinish'), scoutCard(e, words(), kept.report?.error))
    if (returned) {
      const error = { report: kept.report?.error, facts: kept.facts?.error }
      return morphChildren($('.deskFinish'), returnedCard({ e, t, text: words(), facts: facts(), check: stateCheck(), busy, error, host: hostNameOf(facts(), e.pull?.url) }))
    }
    const text = report() ? report().text : kept.report?.error ? '' : undefined
    const proposed = text === undefined ? undefined : finishLine(text)
    $('.deskFinish').innerHTML =
      finishView(t, {
        scout,
        proposed,
        left: !!e.left,
        found: text === undefined ? undefined : findings(text),
        check: stateCheck(),
      }) + button('task', 'Open task', 'text', t.id)
    tally()
  }

  // The card has what decides it. The rest opens under these.
  function paintLinks() {
    if (!returned) return
    const list = can()
    const fold = (key, id, label) => {
      const open = kept.opened.has(key)
      return `<button type="button" class="text" data-desk="fold" data-key="${key}" aria-expanded="${open}" aria-controls="${id}">${i(open ? 'down' : 'right', 13)}${label}</button>`
    }
    const total = facts()?.pull?.changed ?? facts()?.changed ?? facts()?.files?.length
    morphChildren($('.askLinks'), [
      words()?.trim() && fold('/report', 'deskReport', 'Whole report'),
      (total || facts()?.problems?.files) && fold('/changes', 'deskChange', 'All changes' + (total ? ` · ${count(total, 'file')}` : '')),
      button('task', errand ? 'Open errand' : 'Open task', 'text', t.id),
      e.phase !== 'lost' && !list.includes('session') && button('envoy', 'Open session', 'text', e.id),
      asks() && list.includes('aside') && button('aside', 'Stop watching', 'text', e.id, STOP),
    ].filter(Boolean).join(''))
  }

  function paintReport() {
    const { value, error } = kept.report || {}
    const text = value?.text
    const description = !scout && facts()?.pull?.body
    if (returned) {
      const box = $('.deskReport')
      box.hidden = !kept.opened.has('/report') || !text?.trim()
      return morphChildren(box, box.hidden ? '' : `${value.error ? `<p class="caution">${plain(value.error)}</p>` : ''}<div class="prose whole">${prose(text)}</div>`)
    }
    if (card) {
      // The card says what decides it. Without those lines the report has to.
      if (value && !kept.unfolded) {
        kept.unfolded = true
        const { found: brief, snag, unchecked } = told(text)
        if (!brief && !snag && !unchecked) kept.opened.add('/report')
      }
      morphChildren(
        $('.deskReport'),
        `${value?.error ? `<p class="caution">${plain(value.error)}</p>` : ''}${
          text
            ? `<details class="deskFold" data-key="/report" data-fold="/report" ${kept.opened.has('/report') ? 'open' : ''}><summary>The scout’s whole report</summary><div class="prose whole">${prose(text)}</div></details>`
            : value
              ? '<p class="hush">The scout left no closing message.</p>'
              : error
                ? `<div class="trouble"><p>${esc(error)}</p>${retry}</div>`
                : ''
        }`,
      )
      return
    }
    morphChildren(
      $('.deskReport'),
      `<div class="deskHead"><h2>${e.phase === 'asking' ? 'What the agent last said' : scout ? 'The scout’s report' : 'The agent’s report'}</h2>${e.phase === 'lost' || choices(e, facts(), stateCheck()).some((key) => key === 'session' || key === 'answer') ? '' : button('envoy', 'Open session', 'text', e.id)}</div>
      ${value?.error ? `<p class="caution">${plain(value.error)}</p>` : ''}
      ${
        text
          ? `<div class="prose ${kept.whole || scout ? 'whole' : ''}">${prose(text)}</div><button type="button" class="text" data-desk="whole" aria-expanded="${!!kept.whole}" hidden>${kept.whole ? 'Show less' : 'Show all'}</button>`
          : value
            ? '<p class="hush">The agent left no closing message.</p>'
            : error
              ? `<div class="trouble"><p>${esc(error)}</p>${e.phase === 'lost' ? '' : retry}</div>`
              : '<p class="hush deskWait">Reading the report…</p>'
      }
      ${description ? `<details class="deskFold" data-key="/about" data-fold="/about" ${kept.opened.has('/about') ? 'open' : ''}><summary>Pull request description</summary><div class="prose whole">${prose(description)}</div></details>` : ''}`,
    )
    const box = $('.deskReport > .prose')
    const more = $('[data-desk="whole"]')
    if (more && box) more.hidden = scout || (!kept.whole && box.scrollHeight <= box.clientHeight + 4)
  }

  function paintChange() {
    if (card || (scout && !errand)) return
    const { error } = kept.facts || {}
    if (returned) {
      const box = $('.deskChange')
      box.hidden = !kept.opened.has('/changes') || !facts()
      const about = facts()?.pull?.body
      return morphChildren(box, box.hidden ? '' : changeView({ facts: facts(), error, opened: kept.opened, notable: can().includes('back'), errand: errand ? t : null })
        + (about ? `<details class="deskFold" data-key="/about" data-fold="/about" ${kept.opened.has('/about') ? 'open' : ''}><summary>Pull request description</summary><div class="prose whole">${prose(about)}</div></details>` : ''))
    }
    morphChildren(
      $('.deskChecks'),
      checksView({
        facts: facts(),
        error,
        busy,
        errand,
        check: stateCheck(),
        host: hostNameOf(facts(), e.pull?.url),
      }),
    )
    if (knowledge) {
      morphChildren(
        $('.deskChange'),
        `<div class="deskHead"><h2>Vault</h2></div><p class="hush">Read-only vault session — your notes were not modified.</p>`,
      )
      return
    }
    morphChildren($('.deskChange'), changeView({ facts: facts(), error, opened: kept.opened, notable: false, errand: errand ? t : null }))
  }

  const message = () =>
    sendBack({ task: t, notes: kept.notes, facts: facts(), scout, check: stateCheck(), stopped: e.phase === 'failed', report: words() })

  // What goes with the player's words can change while they type.
  function paintMessage() {
    $('.sendsTo span').textContent = addsLine({ t, facts: facts(), check: stateCheck(), reading: scout || knowledge })
    const box = $('.wholeMessage')
    if (!box.hidden) box.textContent = message()
  }

  function paintFoot() {
    const box = $('.deskFoot')
    box.classList.toggle('composing', composing)
    box.classList.toggle('askActs', returned && !composing)
    root.classList.toggle('writing', composing)
    const c = stateCheck()
    if (composing) {
      const from = returned ? starters(words()) : []
      box.innerHTML = `<label>${scout || knowledge ? 'What else do you need to know?' : e.phase === 'failed' ? 'Anything to add?' : 'What should change?'}<textarea rows="3" maxlength="8000"></textarea></label>
        ${from.length ? `<p class="startFrom">Start from ${from.map((s) => `<button type="button" data-desk="start" data-key="${s.key}">${s.label}</button>`).join('')}</p>` : ''}
        <p class="sendsTo"><span></span> <button type="button" class="text" data-desk="message" aria-expanded="false" aria-controls="wholeMessage">Read the whole message</button></p>
        <pre class="wholeMessage" id="wholeMessage" tabindex="0" aria-label="The whole message" hidden></pre>
        <div class="sendLine"><span role="status"></span><button type="button" class="secondary" data-desk="cancel">Cancel</button><button type="button" class="gold" data-desk="send" title="⌘ / Ctrl + Enter" aria-keyshortcuts="Meta+Enter Control+Enter">Send to the ${scout ? 'scout' : 'agent'}</button></div>`
      const text = box.querySelector('textarea')
      text.value = kept.notes
      paintMessage()
      if (!touch) {
        text.focus()
        text.setSelectionRange(text.value.length, text.value.length)
      }
      return
    }
    const list = can()
    if (returned) {
      // With something to decide, leaving it alone is a smaller choice than the rest.
      const keys = list.filter((key) => key !== 'aside' || !asks())
      return morphChildren(box, returnedActs(keys, { e, t, facts: facts(), check: c, reward, busy, read: !!(report() || facts()), draft: kept.notes }))
    }
    const { build } = card ? scoutAsks(e, words()) : {}
    // When the page asks something, no answer is dressed as the right one.
    const last = asks() && list.includes('back') ? 'secondary' : 'gold'
    const goldText = (n) => (n ? ` · +${n} gold` : '')
    const noteHref = obsidianLink(t.uri)
    const made = {
      aside: button('aside', 'Stop watching', 'text', e.id, STOP),
      reviewed: `<button type="button" class="text" data-desk="reviewed">Mark reviewed</button>`,
      'open-note': noteHref ? `<a class="btn secondary" href="${esc(noteHref)}">Open note</a>` : '',
      charter: `<button type="button" class="gold" data-desk="charter" ${report()?.text ? '' : 'disabled'}>Charter into city</button>`,
      back: `<button type="button" class="secondary" data-desk="back">${knowledge ? 'Send follow-up' : 'Ask for more'}</button>`,
      session: button('envoy', 'Open session', 'gold', e.id),
      answer: button('envoy', 'Answer in the session', 'gold', e.id),
      talk: button('envoy', 'Talk it over', 'text askAside', e.id, 'Open the session'),
      build: `<button type="button" class="${last}" data-desk="build">${esc(build || 'Build it')}</button>`,
      issue: link(t.url, t.source === 'azure' ? 'Open work item' : 'Open issue on GitHub', 'btn ' + last),
      verify: `<button type="button" class="gold" data-desk="verify">${i('check', 16)}Complete${goldText(c?.reward)}</button>`,
      'keep-complete': `<button type="button" class="${c?.ready ? 'secondary' : 'gold'}" data-desk="keep-complete">${c?.ready ? 'Keep remaining & complete' : `Keep remaining & complete${goldText(c?.reward)}`}</button>`,
      waive: `<button type="button" class="secondary" data-desk="waive">${c?.canKeep ? 'Leave these be' : 'Leave it be'}</button>`,
      check: `<button type="button" class="gold" data-desk="again" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Rescan notes'}</button>`,
    }
    morphChildren(box, (card ? ['talk', ...list] : list).map((key) => made[key]).join(''))
  }

  const paint = () => {
    const within = root.contains(document.activeElement)
    paintTop()
    // The older page has ticks in its finish line, and a repaint would undo them.
    if (scout || errand || returned) paintFinish()
    paintLinks()
    paintReport()
    paintChange()
    if (composing) paintMessage()
    else paintFoot()
    // "Try again" goes away once it works. Keep the keyboard on the page.
    if (within && !root.contains(document.activeElement)) $('.deskBody').focus({ preventScroll: true })
  }

  async function load(manual = false) {
    const turn = ++serial
    busy = true
    if (errand) paint()
    if (e.phase === 'lost') {
      const error = 'This session is no longer listed.'
      kept.report ||= { error }
      kept.facts ||= { error }
      if (errand && resurvey) await resurvey(manual).catch(() => {})
      if (closed || turn !== serial) return
      busy = false
      return paint()
    }
    const fill = async (key, work) => {
      const was = kept[key]?.value
      let result
      try {
        result = { value: await work() }
      } catch (err) {
        if (closed) return
        result = { value: was, error: err.message }
      }
      if (closed || turn !== serial) return
      kept[key] = result
      paint()
    }
    await Promise.all([
      fill('report', async () => {
        const { thread, messages, error } = await request('show', { project: e.project, thread: e.thread })
        const text = messages.findLast((m) => m.role === 'assistant' && m.text.trim())?.text || ''
        // An older answer must not replace a newer one.
        if (!closed && turn === serial) found?.(text)
        return { text, error, branch: thread?.branch, resumable: thread?.resumable }
      }),
      scout || knowledge || fill('facts', () => read(e, stop.signal)),
      errand && resurvey ? resurvey(manual).catch(() => {}) : null,
    ])
    if (closed || turn !== serial) return
    busy = false
    kept.at = Date.now()
    paint()
  }

  function say(text, bad = false) {
    const line = $('.deskFoot .sendLine span')
    line.textContent = text
    line.classList.toggle('due', bad)
  }

  async function post() {
    if (posting) return
    const box = $('.deskFoot textarea')
    // A failed check says enough by itself. Otherwise the player has to.
    const enough = kept.notes.trim() || (returned && (e.phase === 'failed' || troubles(facts()).length || (!facts()?.pull && stateCheck()?.remaining?.length)))
    const error = enough ? draftError({ message: message() }) : scout || knowledge ? 'Say what you need to know first.' : 'Say what should change first.'
    if (error) {
      say(error, true)
      return box.focus()
    }
    posting = true
    root.querySelectorAll('.deskFoot :is(button, textarea)').forEach((el) => (el.disabled = true))
    say('Sending to the agent…')
    try {
      const { delivery } = await request('send', { project: e.project, thread: e.thread, message: message() })
      done()
      sent(delivery)
    } catch (err) {
      posting = false
      if (closed) return
      root.querySelectorAll('.deskFoot :is(button, textarea)').forEach((el) => (el.disabled = false))
      say(err.message + ' Check the session before you try again.', true)
      box.focus()
    }
  }

  // Nothing read or typed here is needed once the work is settled.
  function done() {
    shelf.delete(e.thread)
    keepDraft(e.thread, '')
  }

  // Put a line in the message without touching what is already there.
  function write(line) {
    const box = $('.deskFoot textarea')
    if (!box.value.includes(line)) {
      const before = box.value.trimEnd()
      box.value = (before ? before + '\n' : '') + line
      type(box.value)
    }
    box.focus()
    box.setSelectionRange(box.value.length, box.value.length)
    box.scrollTop = box.scrollHeight
  }
  function type(text) {
    kept.notes = text
    keepDraft(e.thread, text)
    paintMessage()
  }

  function show(key, open = !kept.opened.has(key)) {
    kept.opened[open ? 'add' : 'delete'](key)
    paintLinks()
    paintReport()
    paintChange()
    if (open) $(key === '/report' ? '.deskReport' : '.deskChange').scrollIntoView({ block: 'nearest' })
  }

  function compose(open) {
    if (posting) return
    composing = open
    paintFoot()
    if (open) $('.deskFoot').scrollIntoView({ block: 'nearest' })
    else $('[data-desk="back"]')?.focus()
  }

  root.onclick = (event) => {
    const el = event.target.closest('[data-desk]')
    if (!el || el.disabled) return
    const act = el.dataset.desk
    if (act === 'again') load(true)
    else if (act === 'whole') {
      kept.whole = !kept.whole
      paintReport()
      if (!kept.whole) $('.deskReport').scrollIntoView({ block: 'nearest' })
    } else if (act === 'fold') show(el.dataset.key)
    else if (act === 'file') {
      const at = +el.dataset.fileAt
      // The file may sit in a fold of its own, such as the one for tests.
      for (const key of [facts().files[at].path, '/more', '/folded']) kept.opened.add(key)
      show('/changes', true)
      const row = $(`.deskChange [data-file="${at}"]`)
      row.scrollIntoView({ block: 'start' })
      row.querySelector('summary').focus({ preventScroll: true })
    } else if (act === 'back') compose(true)
    else if (act === 'cancel') compose(false)
    else if (act === 'start') write(starters(words()).find((s) => s.key === el.dataset.key).line)
    else if (act === 'message') {
      const box = $('.wholeMessage')
      box.hidden = !box.hidden
      el.setAttribute('aria-expanded', !box.hidden)
      el.textContent = box.hidden ? 'Read the whole message' : 'Hide the message'
      paintMessage()
      if (!box.hidden) $('.sendLine').scrollIntoView({ block: 'nearest' })
    } else if (act === 'send') post()
    else if (act === 'build') build(checksFrom(e, report().text), report().text)
    else if (act === 'charter') charter?.(report()?.text || '')
    else if (act === 'second') second({ branch: report()?.branch || facts()?.pull?.branch || facts()?.branch })
    else if (act === 'keep' && el.dataset.key) {
      if (keepOne?.(el.dataset.key)) paint()
    } else if (act === 'note') {
      const f = facts().files[+el.closest('[data-file]').dataset.file]
      if (!composing) compose(true)
      write(said(f.path) + ': ')
    } else {
      const settle = { reviewed, complete, verify, 'keep-complete': keepComplete, waive: waiveErrand }[act]
      if (!settle) return
      done()
      settle()
    }
  }
  root.oninput = (event) => {
    if (event.target.matches('.deskFoot textarea')) type(event.target.value)
  }
  // The game saves the tick. This only keeps the count beside it honest.
  root.onchange = (event) => {
    const { task, tick } = event.target.dataset
    if (!task) return
    for (const c of t.checklist) if (c.text === tick) c.done = event.target.checked
    tally()
  }
  root.onkeydown = (event) => {
    if (!composing || event.isComposing || !event.target.closest('.deskFoot')) return
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.repeat) {
      event.preventDefault()
      post()
    } else if (event.key === 'Escape') {
      // Close the draft, not the desk behind it.
      event.preventDefault()
      event.stopPropagation()
      compose(false)
    }
  }
  const toggled = (event) => {
    const el = event.target
    const f = facts()?.files?.[+el.dataset.file]
    const key = el.dataset.fold || f?.path
    if (!key) return
    kept.opened[el.open ? 'add' : 'delete'](key)
    const box = f && el.querySelector('.patch')
    if (f && el.open && !box.firstChild) box.innerHTML = patchView(f, facts(), returned && can().includes('back'))
  }
  root.addEventListener('toggle', toggled, true)
  // Coming back from GitHub or T3 is when the facts are most likely to be old.
  const refocused = () => {
    if (!busy && Date.now() - (kept.at || 0) > 15000) load()
  }
  window.addEventListener('focus', refocused)

  paintFinish()
  paint()
  $('.deskBody').scrollTop = kept.scroll || 0
  load()
  return () => {
    closed = true
    kept.scroll = $('.deskBody')?.scrollTop
    stop.abort()
    window.removeEventListener('focus', refocused)
    root.removeEventListener('toggle', toggled, true)
    root.onclick = root.oninput = root.onchange = root.onkeydown = null
  }
}

// ------------------------------------------------------------ merged batches

export function batchTitle(batch) {
  const prs = batch?.prs || []
  if (prs.length === 1) return prs[0].title || `PR #${prs[0].number}`
  if (!prs.length) return 'Merged batch'
  const nums =
    prs.length <= 3
      ? prs.map((p) => '#' + p.number).join(', ')
      : `#${prs[0].number}–#${prs[prs.length - 1].number}`
  return `${count(prs.length, 'merged pull request')} · ${nums}`
}

export function batchFinishView({
  linked = [],
  loading = false,
  unread = false,
  problems = {},
  checked = new Set(),
} = {}) {
  const totalChecks = linked.reduce((n, t) => n + (t.checklist?.length || 0), 0)
  const head = `<div class="deskHead"><h2>Linked tasks &amp; finish lines</h2>${totalChecks ? '<span class="tally" role="status"></span>' : ''}</div>`
  if (linked.length) {
    const cards = linked
      .map((t, ti) => {
        const refLabel = t.ref ? name(t.ref) + ' · ' : ''
        const heading = t.url && hostLink(t.url)
          ? link(t.url, refLabel + name(t.title), 'link batchTaskTitle')
          : `<strong class="batchTaskTitle">${refLabel}${name(t.title)}</strong>`
        const prTag = t.prs?.length ? `<span class="batchPrTag">${esc(formatPrRefs(t.prs))}</span>` : ''
        const openBtn = t.inMeridian && t.id ? button('task', 'Open task', 'text', t.id) : ''
        const checks = t.checklist?.length
          ? `<div class="checks">${t.checklist
              .map((c, n) => {
                const key = `${ti}:${n}`
                const isDone = c.done || checked.has(key)
                const attrs = t.inMeridian && t.meridianChecklist && t.id
                  ? `data-task="${esc(t.id)}" data-tick="${esc(c.text)}"`
                  : `data-batch-check="${esc(key)}"`
                return `<label><input type="checkbox" ${attrs} ${isDone ? 'checked' : ''}> <span>${inline(c.text)}</span></label>`
              })
              .join('')}</div>`
          : `<p class="hush">No finish line written on this task.</p>${t.notes ? `<p class="asked">${inline(t.notes)}</p>` : ''}`
        return `<div class="batchTask"><div class="batchTaskHead">${heading}${prTag}${openBtn}</div>${checks}</div>`
      })
      .join('')
    return `${head}${problems?.linked ? `<p class="caution">${esc(problems.linked)}</p>` : ''}<div class="batchTasks">${cards}</div>`
  }
  if (loading) return `${head}<p class="hush">Checking linked tasks…</p>`
  // The change below says what went wrong and offers another try.
  if (unread) return `${head}<p class="hush">Not read yet.</p>`
  if (problems?.linked || problems?.checks) {
    return `${head}<p class="caution">${esc(problems.linked || problems.checks)}</p>`
  }
  return `${head}<p>No linked tasks or finish lines were found for this batch. Judge it by the pull requests, checks and changed files.</p>`
}

export function batchPullsView(batch, facts, opened = new Set(), { showBodies = true } = {}) {
  const byNum = new Map((facts?.pulls || []).map((p) => [p.number, p]))
  const rows = (batch?.prs || []).map((pr) => {
    const live = byNum.get(pr.number) || {}
    const url = live.url || pr.url || ''
    const title = live.title || pr.title || ''
    const label = `PR #${pr.number}${title ? ' · ' + name(title) : ''}`
    const counts = live.added || live.deleted ? size({ added: live.added || 0, deleted: live.deleted || 0 }) : ''
    const tag = live.omitted
      ? '<span class="batchTag warn">Left out for size</span>'
      : live.missing
        ? '<span class="batchTag bad">Not in journal</span>'
        : live.problems
          ? '<span class="batchTag bad">Could not read</span>'
          : ''
    return `<li>${link(url, label)}${counts}${tag}</li>`
  })
  const showAll = rows.length <= 5
  const visible = showAll ? rows : rows.slice(-5)
  const earlier = showAll ? [] : rows.slice(0, -5)
  const folded = earlier.length
    ? `<details class="deskFold" data-key="/pulls" data-fold="/pulls" ${opened.has('/pulls') ? 'open' : ''}><summary>${count(earlier.length, 'earlier pull request')}</summary><ul class="batchPulls">${earlier.join('')}</ul></details>`
    : ''
  const bodies = showBodies ? (facts?.pulls || []).filter((p) => p.body && p.body.trim()) : []
  const descriptions = bodies.length
    ? `<details class="deskFold" data-key="/about" data-fold="/about" ${opened.has('/about') ? 'open' : ''}><summary>${bodies.length === 1 ? 'Pull request description' : `Pull request descriptions (${bodies.length})`}</summary><div class="batchBodies">${bodies
        .map(
          (p) =>
            `${bodies.length > 1 ? `<h4>PR #${p.number}${p.title ? ' · ' + name(p.title) : ''}</h4>` : ''}<div class="prose whole">${prose(p.body)}</div>`,
        )
        .join('')}</div></details>`
    : ''
  return `<ul class="batchPulls">${visible.join('')}</ul>${folded}${descriptions}`
}

export function batchReportView(
  batch,
  facts,
  { advisorBtn = '', error = '' } = {},
) {
  const title = batch?.teammate ? 'Pull request summary' : 'Pull request report'
  const head = `<div class="deskHead"><h2>${title}</h2>${advisorBtn}</div>`
  if (!facts) {
    return (
      head +
      (error ? '<p class="hush">Not read yet.</p>' : '<p class="hush deskWait">Reading the pull request report…</p>')
    )
  }
  const bodies = (facts.pulls || []).filter((p) => p.body && p.body.trim())
  if (!bodies.length) {
    return (
      head +
      '<p class="hush">No pull request description was written. Judge the change by its finish line, checks and files below.</p>'
    )
  }
  return `${head}<div class="batchBodies">${bodies
    .map(
      (p) =>
        `${bodies.length > 1 ? `<h4>PR #${p.number}${p.title ? ' · ' + name(p.title) : ''}</h4>` : ''}<div class="prose whole">${prose(p.body)}</div>`,
    )
    .join('')}</div>`
}

export function batchChangeView({ batch, facts, error, opened = new Set(), notable = false, showBodies = true }) {
  const total = facts?.changed ?? facts?.files?.length ?? 0
  const lines = facts && size({ added: facts.added ?? 0, deleted: facts.deleted ?? 0 })
  const head = `<div class="deskHead"><h2>The change</h2>${total ? `<span class="sum">${count(total, 'file')} ${lines}</span>` : ''}</div>`
  const pullsHtml = batchPullsView(batch, facts, opened, { showBodies })
  if (!facts) {
    return (
      head +
      pullsHtml +
      (error
        ? `<div class="trouble"><p>${esc(error)}</p>${retry}</div>`
        : '<p class="hush deskWait">Reading the batch…</p>')
    )
  }
  const omitBanner = facts.notes?.length
    ? `<div class="batchOmit" role="status">${facts.notes.map((line) => `<p>${esc(line)}</p>`).join('')}</div>`
    : ''
  const problem = facts.problems?.files
  return `${head}${pullsHtml}${omitBanner}
    ${problem ? `<div class="trouble"><p>${esc(problem)}</p>${retry}</div>` : ''}
    ${facts.files?.length ? filesView(facts, opened, notable) : problem ? '' : `<p class="hush">${esc(facts.note || 'No files changed.')}</p>`}`
}

export function batchFoot(batch, swap = null, { outlook = null } = {}) {
  if (batch.status === 'open') {
    const swapBtn = swap
      ? swap.ok
        ? `<button type="button" class="text" data-desk="swap-batch" title="Trade this batch for another waiting batch">${i('repeat', 15)}Swap batch</button>`
        : swap.showReason
          ? `<button type="button" class="text" disabled title="${esc(swap.reason)}">${i('repeat', 15)}Swap unavailable</button>`
          : ''
      : ''
    const { given = 0, gold = 0 } = outlook || {}
    const pays =
      given >= DAY_VERDICTS
        ? 'The day is made. More answers pay nothing extra'
        : given === DAY_VERDICTS - 1
          ? `This one makes the day · +${gold}\u00a0gold, whichever you choose`
          : `Three answers make the day · +${gold}\u00a0gold, whichever you choose`
    const hint = swap && !swap.ok && swap.showReason ? swap.reason : (batch.teammate ? 'Stays on your computer · ' : '') + pays
    return `<span class="batchHint">${esc(hint)}</span>${swapBtn}<button type="button" class="secondary" data-desk="verdict-problem">${answers.off}</button><button type="button" class="secondary" data-desk="verdict-accept">${answers.keep}</button>`
  }
  const status =
    batch.status === 'light_accept'
      ? 'Settled overnight · Light accept'
      : `Verdict recorded · ${batch.verdict === 'problem' ? 'Found a problem' : 'Accepted'}`
  return `<span class="batchHint">${esc(status)}</span>${button('close', 'Back to the map', 'gold')}`
}

const reasonLabels = {
  riskiest: 'Riskiest waiting',
  'other-city': 'Another city’s risky change',
  risky: 'Next riskiest',
  random: 'Random check',
  extra: 'Extra look',
}

export function openBatchDesk({
  page,
  batch,
  queue,
  project,
  crest,
  stacked,
  advisorBtn = '',
  renderClassification = null,
  onDispute = null,
  onRestoreDispute = null,
  resolveLinked,
  judge,
  swap = null,
  onSwap = null,
  outlook = null,
  reason = '',
  canSendFollowUp = false,
}) {
  const kept = batchShelf.get(batch.id) || { opened: new Set(), checked: new Set(), notes: '' }
  batchShelf.set(batch.id, kept)
  const touch = matchMedia('(pointer: coarse)').matches
  const stop = new AbortController()
  let closed = false,
    serial = 0,
    busy = false,
    disputingId = '',
    composing = ''

  const deskId = 'batch:' + batch.id
  const place = queue.findIndex((x) => x.id === deskId)
  const next = queue[(place + 1) % queue.length]
  // Never display a count of unjudged batches. Only show how far along the day
  // is, and a Next button when another offered item is ready.
  const given = outlook?.given || 0
  const progressText = given >= DAY_VERDICTS ? 'The day is made' : `${given} of ${DAY_VERDICTS} to make the day`
  const pager = next && next.id !== deskId ? ib('desk', 'right', 'Next on desk', next.id) : ''
  const status =
    batch.status === 'light_accept'
      ? 'Light accept'
      : batch.status === 'judged'
        ? batch.verdict === 'problem'
          ? 'Found a problem'
          : 'Accepted'
        : batch.teammate
          ? 'Teammate’s change'
          : 'Merged batch'
  const kindWord = batch.teammate ? '' : kindLabel(batch.kind)
  const open = batch.status === 'open'
  const roleTag = open && !batch.teammate && reasonLabels[reason] ? ` · ${reasonLabels[reason]}` : ''
  const title = batchTitle(batch)
  const subject = name(title).replace(' · ', '&nbsp;· ')
  const teammateBanner = batch.teammate
    ? '<p class="deskShared teammateBanner"><strong>Private to your computer</strong><span>A teammate’s merged change from a shared project. Counts as today’s verdict, never enters a play report, and only drafts a private note.</span></p>'
    : ''

  page(
    title,
    `${teammateBanner}<div class="deskBody" tabindex="-1">
      <section class="deskFinish" aria-label="Linked tasks and finish lines"></section>
      <div class="deskRail">
        <section class="deskChecks" aria-label="Checks"></section>
        ${
          batch.status === 'open'
            ? `<label class="deskNotes">${batch.teammate ? 'Private notes (stays on your computer)' : 'Notes'}<textarea rows="4" maxlength="8000" placeholder="${
                batch.teammate
                  ? 'Private notes for yourself — never shared or sent'
                  : 'What looks wrong, missing, or needs a follow-up?'
              }"></textarea></label>`
            : ''
        }
      </div>
      <section class="deskReport" aria-label="${batch.teammate ? 'Pull request summary' : 'Pull request report'}"></section>
      <section class="deskChange" aria-label="The change"></section>
    </div><div class="deskFoot"></div>`,
    'desk batchDesk',
    '',
    `${stacked ? ib('back', 'left', 'Back') : ''}${crest}<div class="askHead">${heading({
      kicker: `${esc(project)} · ${esc(status)}${kindWord ? ' · ' + esc(kindWord) : ''}${esc(roleTag)}`,
      // A batch that has been judged or has settled asks nothing more.
      ask: open ? KEEP : subject,
      about: open && subject,
      tally: progressText,
    })}</div>${pager}${ib('close', 'cross', 'Close')}`,
  )

  const root = document.querySelector('.deskBody').parentElement
  const $ = (selector) => root.querySelector(selector)
  const facts = () => kept.facts?.value
  const notes = $('.deskNotes textarea')

  function tally() {
    const box = $('.tally')
    const boxes = root.querySelectorAll('.checks input')
    if (!box || !boxes.length) return
    const all = boxes.length
    const done = root.querySelectorAll('.checks input:checked').length
    box.classList.toggle('all', done === all)
    box.innerHTML = done === all ? `${i('check', 15)}${all === 1 ? 'Verified' : `All ${all} verified`}` : `${done} of ${all} verified`
  }

  function paintFoot() {
    const box = $('.deskFoot')
    box.classList.toggle('composing', !!composing)
    root.classList.toggle('writing', !!composing)
    if (composing === 'followup') {
      const live = facts()
      const linked = resolveLinked(live?.linked || [])
      const draft = (kept.followup ||= draftFollowUp({
        batch,
        projectName: project,
        notes: notes?.value ?? kept.notes,
        linked,
        facts: live,
      }))
      box.innerHTML = followUpForm(draft, project, canSendFollowUp)
      if (!touch) box.querySelector('[data-followup="title"]')?.focus()
      return
    }
    if (composing === 'private-note') {
      const live = facts()
      const linked = resolveLinked(live?.linked || [])
      const noteText =
        kept.privateNote ??
        draftPrivateNote({
          batch,
          projectName: project,
          notes: notes?.value ?? kept.notes,
          linked,
          facts: live,
        })
      kept.privateNote = noteText
      box.innerHTML = `<label>Private note — stays on your computer, never shared or put in a play report<textarea data-private-note rows="6" maxlength="16000"></textarea></label>
        <div class="sendLine">
          <span role="status">Local only. Never sent to a host or scored against anyone.</span>
          <button type="button" class="secondary" data-desk="cancel-compose">Cancel</button>
          <button type="button" class="secondary" data-desk="copy-note">${i('copy', 15)}Copy private note</button>
          <button type="button" class="gold" data-desk="save-private-problem" title="⌘ / Ctrl + Enter" aria-keyshortcuts="Meta+Enter Control+Enter">Record verdict</button>
        </div>`
      const area = box.querySelector('[data-private-note]')
      area.value = noteText
      if (!touch) {
        area.focus()
        area.setSelectionRange(area.value.length, area.value.length)
      }
      return
    }
    morphChildren(box, batchFoot(batch, swap, { outlook }))
  }

  function paint() {
    const within = root.contains(document.activeElement)
    const live = facts()
    const error = kept.facts?.error
    const linked = resolveLinked(live?.linked || [])
    // Without a finish line to go by, what the pull request says comes first.
    $('.deskBody').classList.toggle('unlinked', !!live && !linked.length)
    const classHtml = !batch.teammate && renderClassification ? renderClassification(disputingId) : ''
    morphChildren(
      $('.deskFinish'),
      classHtml +
        batchFinishView({
          batch,
          linked,
          loading: busy && !live,
          unread: !live && !!error,
          problems: live?.problems,
          checked: kept.checked,
        }),
    )
    tally()
    morphChildren(
      $('.deskChecks'),
      checksView({
        facts: live,
        error,
        busy,
        host: batch.host === 'azure' ? 'Azure DevOps' : hostNameOf(live, batch.prs?.[0]?.url),
      }),
    )
    morphChildren(
      $('.deskReport'),
      batchReportView(batch, live, {
        advisorBtn: batch.teammate ? '' : advisorBtn,
        error,
      }),
    )
    morphChildren(
      $('.deskChange'),
      batchChangeView({
        batch,
        facts: live,
        error,
        opened: kept.opened,
        notable: !!notes,
        showBodies: false,
      }),
    )
    if (!composing) paintFoot()
    if (within && !root.contains(document.activeElement)) $('.deskBody').focus({ preventScroll: true })
  }

  async function load() {
    const turn = ++serial
    busy = true
    paint()
    const was = kept.facts?.value
    let result
    try {
      result = { value: await readBatch(batch, stop.signal) }
    } catch (err) {
      if (closed) return
      result = { value: was, error: err.message }
    }
    if (closed || turn !== serial) return
    kept.facts = result
    busy = false
    kept.at = Date.now()
    paint()
  }

  function say(text, bad = false) {
    const line = $('.deskFoot .sendLine span')
    if (!line) return
    line.textContent = text
    line.classList.toggle('due', bad)
  }

  function submitFollowUp(sendNow) {
    const { needs, at, ...followUp } = readFollowUp($('.deskFoot'))
    if (needs) {
      say(needs, true)
      return at.focus()
    }
    batchShelf.delete(batch.id)
    judge?.('problem', { ...followUp, sendNow })
  }

  function setComposing(mode) {
    composing = mode
    paintFoot()
    if (!mode) $('[data-desk="verdict-problem"]')?.focus()
  }

  root.onclick = (event) => {
    const disputeBtn = event.target.closest('[data-daily-dispute]')
    if (disputeBtn) {
      disputingId = disputeBtn.dataset.dailyDispute
      paint()
      root.querySelector('.dailyDisputeForm input[name="note"]')?.focus()
      return
    }
    if (event.target.closest('[data-daily-dispute-cancel]')) {
      const prev = disputingId
      disputingId = ''
      paint()
      if (prev) root.querySelector(`[data-daily-dispute="${CSS.escape(prev)}"]`)?.focus()
      return
    }
    const restoreBtn = event.target.closest('[data-daily-restore]')
    if (restoreBtn) {
      const targetId = restoreBtn.dataset.dailyRestore
      disputingId = ''
      onRestoreDispute?.(targetId)
      paint()
      root.querySelector(`[data-daily-dispute="${CSS.escape(targetId)}"]`)?.focus()
      return
    }
    const el = event.target.closest('[data-desk]')
    if (!el || el.disabled) return
    const act = el.dataset.desk
    if (act === 'again') load()
    else if (act === 'verdict-accept') {
      batchShelf.delete(batch.id)
      judge?.('accept')
    } else if (act === 'verdict-problem') {
      kept.followup = null
      kept.privateNote = null
      setComposing(batch.teammate ? 'private-note' : 'followup')
    } else if (act === 'cancel-compose') {
      setComposing('')
    } else if (act === 'save-followup') {
      submitFollowUp(false)
    } else if (act === 'send-followup') {
      submitFollowUp(true)
    } else if (act === 'copy-note') {
      const text = $('.deskFoot [data-private-note]')?.value || kept.privateNote || ''
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(
          () => say('Copied private note to your clipboard. Nothing was sent.'),
          () => say('Select and copy the note above. Nothing was sent.'),
        )
      } else {
        say('Select and copy the note above. Nothing was sent.')
      }
    } else if (act === 'save-private-problem') {
      batchShelf.delete(batch.id)
      judge?.('problem')
    } else if (act === 'swap-batch') {
      onSwap?.()
    } else if (act === 'note' && notes) {
      const f = facts()?.files?.[+el.closest('[data-file]')?.dataset.file]
      if (!f) return
      const before = notes.value.trimEnd()
      notes.value = kept.notes = (before ? before + '\n' : '') + said(f.path) + ': '
      notes.focus()
      notes.setSelectionRange(notes.value.length, notes.value.length)
      notes.scrollTop = notes.scrollHeight
    }
  }
  root.oninput = (event) => {
    if (event.target === notes) {
      kept.notes = notes.value
      kept.followup = null
      kept.privateNote = null
    } else if (event.target.matches('[data-followup="title"]') && kept.followup) {
      kept.followup.title = event.target.value
    } else if (event.target.matches('[data-followup="checklist"]') && kept.followup) {
      kept.followup.checklist = event.target.value.split('\n')
    } else if (event.target.matches('[data-followup="notes"]') && kept.followup) {
      kept.followup.notes = event.target.value
    } else if (event.target.matches('[data-private-note]')) {
      kept.privateNote = event.target.value
    }
  }
  root.onsubmit = (event) => {
    const form = event.target.closest('[data-daily-dispute-form]')
    if (!form) return
    event.preventDefault()
    event.stopPropagation()
    const targetId = form.dataset.dailyDisputeForm
    const note = form.querySelector('input[name="note"]')?.value || ''
    disputingId = ''
    onDispute?.(targetId, note)
    paint()
    root.querySelector(`[data-daily-restore="${CSS.escape(targetId)}"]`)?.focus()
  }
  root.onchange = (event) => {
    const key = event.target.dataset.batchCheck
    if (key) kept.checked[event.target.checked ? 'add' : 'delete'](key)
    if (key || event.target.dataset.task) tally()
  }
  root.onkeydown = (event) => {
    if (event.key === 'Escape' && disputingId && event.target.closest('.dailyDisputeForm')) {
      event.preventDefault()
      event.stopPropagation()
      const prev = disputingId
      disputingId = ''
      paint()
      root.querySelector(`[data-daily-dispute="${CSS.escape(prev)}"]`)?.focus()
      return
    }
    if (!composing || event.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setComposing('')
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.repeat) {
      event.preventDefault()
      if (composing === 'followup') submitFollowUp(canSendFollowUp)
      else if (composing === 'private-note') {
        batchShelf.delete(batch.id)
        judge?.('problem')
      }
    }
  }
  const toggled = (event) => {
    const el = event.target
    const f = facts()?.files?.[+el.dataset.file]
    const key = el.dataset.fold || f?.path
    if (!key) return
    kept.opened[el.open ? 'add' : 'delete'](key)
    const box = f && el.querySelector('.patch')
    if (f && el.open && !box.firstChild) box.innerHTML = patchView(f, facts(), !!notes)
  }
  root.addEventListener('toggle', toggled, true)
  const returned = () => {
    if (!busy && Date.now() - (kept.at || 0) > 15000) load()
  }
  window.addEventListener('focus', returned)

  if (notes) notes.value = kept.notes || ''
  paint()
  $('.deskBody').scrollTop = kept.scroll || 0
  load()
  return () => {
    closed = true
    kept.scroll = $('.deskBody')?.scrollTop
    stop.abort()
    window.removeEventListener('focus', returned)
    root.removeEventListener('toggle', toggled, true)
    root.onclick = root.oninput = root.onsubmit = root.onchange = root.onkeydown = null
  }
}
