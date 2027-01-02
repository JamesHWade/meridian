import { callHost } from './host.mjs'
import { backendPicker, chooseBackend, connect, destination, directNotice, preferredBackend, rememberBackend, unavailableGuide } from './backends.mjs'
import { icon, meridianIcon } from './icons.mjs'
import { leaves, shortDate } from './say.mjs'
import { brief } from './brief.mjs'
import { agentPolicy, cleanupBrief, repoGuidance } from './cleanup.mjs'
import { KNOWLEDGE_ERRAND_KINDS } from './errands.mjs'
import { buildHold, findings, finishLine, lanes, phases } from './handoff.mjs'
import { chosenIn, mountSkills, suggestSkill, withoutSkills, withSkills } from './skills.mjs'
import { button as gameButton, morphChildren } from './dom.mjs'
import { keepPlace, refit } from './drafts.mjs'

export const providerNames = new Map([
  ['codex', 'Codex'],
  ['claudeAgent', 'Claude Code'],
  ['antigravity', 'Antigravity'],
  ['cursor', 'Cursor'],
  ['opencode', 'OpenCode'],
])

// The server lists the preferred provider first, and each provider's preferred
// model first.
export function agentSelection(models, hasDefault, saved = {}) {
  const providers = Object.keys(models)
  const provider = saved.provider ?? (hasDefault ? '' : providers[0] || 'claudeAgent')
  const choices = providers.includes(provider) ? models[provider] : []
  return { provider, choices, model: saved.model ?? choices[0] ?? '' }
}

// Levels vary by model. An ID typed by hand gets the provider's usual ones.
export const effortLevels = (efforts, provider, model) =>
  efforts?.[provider]?.[model] ?? efforts?.[provider]?.[''] ?? []

const VALID_MODES = new Set(['build', 'scout', 'review'])

export const sessionMode = (project, jobMode = '') =>
  project?.estate && project?.vault ? 'scout' : jobMode || 'build'

export function effectiveSessionMode(project, { jobMode = '', draftMode = '' } = {}) {
  const mode = jobMode || (VALID_MODES.has(draftMode) ? draftMode : '')
  return sessionMode(project, mode)
}

export function restoredDraft(detail) {
  const message = detail?.messages?.findLast((m) => m.role === 'user')?.text || ''
  if (!message) return null
  const mode = VALID_MODES.has(detail?.thread?.mode) ? detail.thread.mode : ''
  return mode ? { message, mode } : { message }
}

export function chooseSessionBackend(catalog, { vault = false, preferred = '', selected = '' } = {}) {
  if (vault && !selected) {
    const allowed = catalog.filter((b) => b.capabilities?.vaultReadOnly || b.id === 'manual')
    return chooseBackend(allowed, allowed.some((b) => b.id === preferred) ? preferred : '')
  }
  return chooseBackend(catalog, preferred, selected)
}

export function dispatchable(task, projects) {
  if (
    !task ||
    task.archived ||
    task.missing ||
    buildHold(task) ||
    ['done', 'blocked'].includes(task.status) ||
    task.role === 'needs-info'
  )
    return false
  const p = projects.get(task.project)
  if (!p) return false
  if (p.path) return true
  return !!(
    p.estate &&
    p.vault &&
    (task.source === 'notes' || task.estate || KNOWLEDGE_ERRAND_KINDS.has(task.kind))
  )
}

// The URL identifies a saved task. Never take draft text or an action from it.
export function linkedBrief(hash, { projects, tasks, game }, pending = []) {
  const match = /^#brief\/([^/]+)\/([^/]+)$/.exec(hash)
  if (!match) return
  let id, project
  try {
    project = decodeURIComponent(match[1])
    id = decodeURIComponent(match[2])
  } catch {
    return
  }
  const task = tasks.get(id)
  if (task?.project === project && dispatchable(task, projects) && !task.awaiting &&
      !game.envoys?.[id] && !pending.includes(id)) return task
}

// Private notes are useful in a copied brief, but stay out of dispatch drafts.
export function sessionBrief(task, projects, tasks, survey, options) {
  return brief({ ...task, memo: '' }, projects, tasks, survey, options)
}

// A scout's report is long and T3 keeps it. The builder needs what it settled.
export function buildFrom(draft, report) {
  const room = 31000 - draft.length
  const text = report.trim()
  return room < 500
    ? draft
    : draft +
        '\n\nScout report\nAn earlier session wrote this. I accept its recommendations unless this brief says otherwise. Check its claims against the code as you go.\n\n' +
        (text.length > room ? text.slice(0, room) + '…' : text)
}

export const efforts = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Maximum' }
const modes = { build: 'Build', scout: 'Scout', review: 'Second opinion' }
const modeHints = {
  build: 'Do the work and bring back something to review.',
  scout: 'Read only. Bring back the size, the open decisions and a finish line.',
  review: 'Read only. A fresh session checks the work against its finish line.',
}

export function withRepoChecks(message, project) {
  const parts = [message.trimEnd()]
  if (!message.includes('Agent policy\n')) parts.push(agentPolicy)
  if (!message.includes('Repository checks\n')) parts.push(repoGuidance(project))
  return parts.join('\n\n')
}

export function threadUrl(host, id) {
  const url = new URL(host.url)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port)
    throw new Error('T3 Code must be running locally.')
  return id
    ? url.origin + '/threads/' + encodeURIComponent(host.environment) + '/' + encodeURIComponent(id)
    : url.origin
}

export function sessionStatus(thread) {
  if (thread.waiting) return 'Needs input'
  return thread.status.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())
}

export function draftError({ message, provider, model }, hasDefault) {
  if (message.includes('\0')) return 'Remove the NUL character from the message.'
  if (message.length > 32000) return 'Shorten the message to 32,000 characters.'
  if (provider !== undefined && !(provider && model) && (provider || model || !hasDefault))
    return 'Enter both provider and model.'
  return ''
}

// The server finds a lost start by the fingerprint of its first message. A drafted
// brief may be gone by the time anyone asks, so keep the fingerprint of what went.
// It matches `fingerprint` in t3_cli.py. Without it, the page sends the brief it
// has now.
export async function fingerprint(message) {
  try {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message.trim()))
    return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return ''
  }
}

export async function request(action, fields = {}) {
  const response = await callHost('/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
    body: JSON.stringify({ action, ...fields }),
  })
  if (response.status === 404) throw new Error('Restart Meridian to enable Sessions.')
  const result = await response.json()
  if (action === 'dispatch' && result.error === 'Unknown session action.')
    throw new Error('Restart Meridian before sending tasks to existing sessions.')
  if (!response.ok) throw new Error(result.error || 'The agent is unavailable.')
  return result
}

// Keep a task in the new-session slot as its destination changes. Existing
// replies are never overwritten, even when a task is sent to the same thread.
export class SessionDrafts {
  #drafts = new Map()

  action(project, thread) {
    if (!thread) return 'start'
    return this.#drafts.get(JSON.stringify([project, '']))?.task ? 'dispatch' : 'send'
  }

  key(project, thread) {
    return JSON.stringify([project, this.action(project, thread) === 'send' ? thread : ''])
  }

  get(project, thread) {
    return this.#drafts.get(this.key(project, thread)) || {}
  }

  save(project, thread, fields) {
    this.#drafts.set(this.key(project, thread), { ...this.get(project, thread), ...fields })
  }

  sent(project, thread) {
    this.#drafts.delete(this.key(project, thread))
  }

  clear() {
    this.#drafts.clear()
  }
}

// Tab-local routing hints only. Never persist prompts or transcripts.
const agents = new Map()
const LAST = 'meridian.agent'
// The last agent that took work is a convenience, so it outlives the tab.
export function lastAgent() {
  try {
    return JSON.parse(localStorage.getItem(LAST)) || {}
  } catch {
    return {}
  }
}
export function keepAgent(key, { provider, model, effort }) {
  agents.set(key, { provider, model, effort })
  try {
    localStorage.setItem(LAST, JSON.stringify({ provider, model, effort }))
  } catch {
    // Without storage, the choice lasts for this tab.
  }
}
const deliveries = new Map()
let lastProject = ''
let lastThread = ''

// `handoff` ties a session to its task. It holds the task, the brief for each
// mode and what to do when a session starts, returns or is set aside.
export function openSessions(root, { projects, projectLabel, project, thread, suggested, draft, handoff, esc, crest }) {
  const $ = (selector) => root.querySelector(selector)
  const choices = projects
    .filter((p) => p.path || (p.estate && p.vault))
    .sort((a, b) => Number(!!a.estate) - Number(!!b.estate) || a.name.localeCompare(b.name))
  const pick = (...ids) => ids.map((id) => choices.find((p) => p.id === id)).find(Boolean)
  const drafts = new SessionDrafts()
  let current = pick(project, lastProject, suggested) || choices[0]
  let selected = thread || (!draft && !handoff?.job && lastProject === current?.id ? lastThread : '')
  // The task in the new-session slot. Each mode keeps its own edits. A build
  // that an agent can draft also keeps `fit`, the brief Meridian last put here.
  let job = handoff?.job
  let clash = ''
  let host, detail, backend
  let catalog = []
  const directModels = new Map()
  const direct = () => backend !== 't3'
  const manual = () => backend === 'manual'
  let actions = null
  let skillLine = null
  let closed = false,
    posting = false,
    reading = false,
    revision = 0
  const isVault = () => !!(current?.estate && current?.vault)
  const restoredMode = () => (!selected ? drafts.get(current.id, '').mode || '' : '')
  const effectiveMode = (forTask = handingOff()) =>
    effectiveSessionMode(current, {
      jobMode: forTask && routed() ? job.mode : '',
      draftMode: restoredMode(),
    })
  const handingOff = () => drafts.get(current.id, selected).task
  const readOnly = () => effectiveMode() !== 'build'
  const agentKey = () => JSON.stringify([host.environment, current.path || current.id])
  const routed = () => !!job && job.project === current.id
  const route = () => routed() && job.mode !== 'review'
    ? JSON.stringify([host.environment, current.path, job.id]) : null
  if (job && current?.id === job.project) {
    if (isVault() && job.mode === 'build') job = { ...job, mode: 'scout' }
    const briefText = job.briefs[job.mode] ?? job.briefs.scout ?? job.briefs.build ?? ''
    drafts.save(job.project, '', { task: true, message: briefText, worktree: job.worktree })
  } else if (draft && current?.id === project)
    drafts.save(project, '', { task: true, message: draft })
  const button = (name, label, cls = 'secondary') =>
    `<button type="button" class="${cls}" data-session="${name}">${label}</button>`
  const link = (id) => direct() || (id && destination(id) !== backend) ? '' :
    `<a href="${esc(threadUrl(host, id))}" target="_blank" rel="noreferrer">Open in T3${leaves(15)}</a>`
  const report = (message, error = false) => {
    const note = $('.sessionNote')
    note.textContent = message
    note.classList.toggle('due', error)
  }
  const connected = () => host?.state === 'ready'
  const modelName = (id) => host.names?.[id] || id
  const linked = () => connected() && host.linked.includes(current.id)
  const stateOf = (thread) =>
    `<span class="threadStatus ${thread.waiting ? 'waiting' : esc(thread.status)}">${esc(sessionStatus(thread))}</span>`

  root.innerHTML = `<aside class="sessionSide">
    <div class="backendPicker"></div>
    <div class="projectPicker"></div>
    <div class="sessionActions">${button('new', icon('plus', 16) + 'New session')}
      <button type="button" class="bare" data-session="refresh" aria-label="Refresh sessions" title="Refresh sessions">${icon('repeat', 18)}</button>
    </div>
    <div class="threadList" aria-label="Project sessions"></div>
    <div class="sessionHost"></div>
  </aside>
  <div class="sessionMain"><div class="threadHead"></div>
    <section class="conversation" tabindex="0" aria-label="Recent messages"></section>
    <div class="sessionComposer"></div>
    <div class="sessionNote" role="status"></div>
  </div>`

  function picker() {
    $('.backendPicker').innerHTML = catalog.length ? backendPicker(catalog, backend) : ''
    const repos = choices.filter((p) => !p.estate)
    const estates = choices.filter((p) => p.estate)
    const optionRow = (p) =>
      `<option value="${esc(p.id)}" ${p.id === current?.id ? 'selected' : ''}>${esc(projectLabel?.(p.id) || p.name)}</option>`
    const groups = [true, false].map((added) => {
      const items = repos.filter((p) => !!host?.linked?.includes(p.id) === added)
      if (!items.length) return ''
      return `<optgroup label="${added && !direct() ? 'In T3 Code' : 'Local checkouts'}">${items.map(optionRow).join('')}</optgroup>`
    })
    if (estates.length) {
      groups.push(`<optgroup label="The Athenaeum (read-only)">${estates.map(optionRow).join('')}</optgroup>`)
    }
    $('.projectPicker').innerHTML = current
      ? crest(current.id, 21) +
        `<label>${isVault() ? 'Estate' : 'Project'}<select aria-label="Session project">${groups.join('')}</select></label>`
      : '<h3>No local checkouts</h3>'
    $('.sessionHost').innerHTML = direct()
      ? connected() && current && !isVault() && host?.capabilities?.desktop
        ? button('desktop', 'Open project in ' + esc(host.desktopName), 'small')
        : ''
      : connected()
      ? `<span>Local T3 Code</span>${link()}`
      : '<span>T3 Code</span>'
    $('.sessionActions').classList.toggle('manual', manual())
    $('[data-session="new"]').disabled = !current || !linked() || backend === 'desktop'
  }

  function list(threads) {
    const box = $('.threadList')
    const scroll = box.scrollTop
    box.innerHTML =
      threads
        .map((t) => {
          const when = new Date(t.updatedAt)
          const date = Number.isFinite(+when)
            ? shortDate(when)
            : ''
          return `<button type="button" data-session="view" data-thread="${esc(t.id)}" aria-pressed="${selected === t.id}">
        <strong>${esc(t.title)}</strong><small>${stateOf(t)}<time>${esc(date)}</time></small></button>`
        })
        .join('') || '<p>No sessions yet</p>'
    box.scrollTop = scroll
  }

  function view(result) {
    const t = result.thread
    const listed = result.threads.find((row) => row.id === t.id)
    if (listed?.waiting) t.waiting = true
    const box = $('.conversation')
    const bottom = !detail || box.scrollHeight - box.clientHeight - box.scrollTop < 36
    const scroll = box.scrollTop
    detail = result
    const lastPrompt = result.messages.findLast((m) => m.role === 'user')?.text || ''
    $('.threadHead').innerHTML = `<div><h3>${esc(t.title)}</h3>
      <div class="subtle">${stateOf(t)} · ${esc([providerNames.get(t.provider) || t.provider, modelName(t.model), t.mode, t.branch, t.worktree ? 'Worktree' : 'Current checkout'].filter(Boolean).join(' · '))}</div></div>${link(t.id)}
      ${host.capabilities?.cancel && t.status === 'running' ? button('cancel', 'Stop agent') : ''}
      ${direct() && t.status === 'failed' && lastPrompt ? button('restore', 'Edit draft again') : ''}
      ${host.capabilities?.resumeDesktop && t.status !== 'running' && t.resumable ? button('resume', 'Continue in ' + esc(host.desktopName)) : ''}`
    box.innerHTML =
      result.messages
        .map(
          (m) =>
            `<article><strong>${esc({ assistant: providerNames.get(t.provider) || t.provider || 'Agent', user: 'You', system: host.name }[m.role])}</strong><p>${esc(m.text)}</p></article>`,
        )
        .join('') || '<p>Waiting for the first message…</p>'
    if (result.error) box.innerHTML += `<p class="warning">${esc(result.error)}</p>`
    if (t.waiting)
      box.innerHTML +=
        '<p class="warning">T3 is waiting for input. Review the request in T3 before replying.</p>'
    handoff?.seen(t)
    const envoy = !handingOff() && handoff?.envoy(t.id)
    if (envoy) {
      const report = result.messages.findLast((m) => m.role === 'assistant')?.text || ''
      const checks = envoy.mode === 'scout' ? finishLine(report) : []
      const back = envoy.phase === 'back'
      $('.threadHead').insertAdjacentHTML(
        'beforeend',
        `<div class="envoyBar ${phases[envoy.phase].yours ? 'yours' : ''}"><span><strong>${phases[envoy.phase].name}</strong> · ${esc(modes[envoy.mode] || modes.build)} · ${esc(envoy.title)}</span>
        ${envoy.pull ? `<a href="${esc(envoy.pull.url)}" target="_blank" rel="noreferrer">PR #${envoy.pull.number}${leaves(14)}</a>` : ''}
        ${phases[envoy.phase].yours ? gameButton('desk', 'Review', 'small', envoy.id) : ''}
        ${back && envoy.mode === 'scout' && !isVault() && !(envoy.left && findings(report)?.left.length === 0) ? button('build', checks.length ? `Build from this · ${checks.length} ${checks.length === 1 ? 'check' : 'checks'}` : 'Build from this', 'gold') : ''}
        ${back && envoy.mode === 'build' ? button('second', 'Second opinion') : ''}
        ${button('aside', 'Detach session', 'text')}</div>`,
      )
      actions = { envoy, report, checks, thread: t }
    }
    if (backend === 'desktop' && t.status === 'running') box.innerHTML = '<p>Waiting for a report from the desktop app…</p>'
    if (handingOff()) {
      if (routed() && job.worktree === false && t.worktree)
        box.innerHTML += '<p class="warning">This worktree may not contain the changes in the surveyed checkout. Choose New session to work there.</p>'
      $('[data-session="send"]').textContent =
        !direct() && !t.waiting && t.status === 'running' ? 'Queue task' : 'Send task'
    }
    box.scrollTop = bottom ? box.scrollHeight : scroll
    updateSend()
  }

  function compose() {
    const form = $('.sessionComposer')
    const hasDefault = host.defaults.includes(current.id)
    const preference = agents.get(agentKey())
    const catalog = preference && host.models[preference.provider]
    const remembered = Array.isArray(catalog) && catalog.includes(preference.model)
    const saved = { ...(remembered ? preference : {}), ...drafts.get(current.id, selected) }
    const { provider, model, choices } = agentSelection(host.models, hasDefault, saved)
    const effortPicker = (provider, model, value) => {
      const levels = effortLevels(host.efforts, provider, model)
      return levels.length
        ? `<label>Effort<select data-field="effort"><option value="">Default</option>${levels
            .map((id) => `<option value="${esc(id)}" ${id === value ? 'selected' : ''}>${esc(efforts[id] || id)}</option>`)
            .join('')}</select></label>`
        : ''
    }
    const select = (name, items, value, allowDefault) => {
      const custom = !items.includes(value) && !(allowDefault && !value)
      const label = name === 'provider' ? 'Provider' : 'Model'
      const options = items.map((id) => {
        const title = name === 'provider' ? providerNames.get(id) || id : modelName(id)
        return `<option value="${esc(id)}" ${id === value ? 'selected' : ''}>${esc(title)}</option>`
      })
      return `<label>${label}<select data-field="${name}">
        ${allowDefault ? '<option value="">Project default</option>' : ''}
        ${options.join('')}
        <option value="@custom" ${custom ? 'selected' : ''}>Other…</option>
      </select></label>
      <input data-custom="${name}" aria-label="${label} ID" placeholder="${label} ID" autocomplete="off" value="${custom ? esc(value) : ''}" ${custom ? '' : 'hidden'}>`
    }
    const fresh = !selected
    const task = handingOff()
    const mode = task && routed() ? effectiveMode(true) : ''
    const subject = mode ? job.task : null
    const previous = !direct() && mode && mode !== 'review' && (deliveries.get(route())?.id || handoff.last(job.id))
    const crowd = fresh && mode === 'build' ? handoff.crowd() : 0
    form.innerHTML = `${task ? `<div class="handoff">
      ${mode && mode !== 'review' && !isVault() ? `<div class="modes" role="group" aria-label="What to ask for">${['build', 'scout'].map((id) => `<button type="button" data-session="mode" data-mode="${id}" aria-pressed="${id === mode}">${modes[id]}</button>`).join('')}</div>` : ''}
      <span>${isVault() ? 'Read-only vault session. Your notes stay untouched.' : mode ? `${fresh ? '' : 'Goes to the selected session. '}${modeHints[mode]}${mode !== 'review' ? ` <em>${esc(lanes[job.lane])} · ${esc(job.why)}</em>` : ''}` : fresh ? 'Start fresh or choose a session from the list' : 'Send this to the selected session'}</span>
      ${previous && link(previous) ? `<span>Previously sent · ${link(previous)}</span>` : ''}
      ${crowd ? `<span class="crowd">${crowd} sessions are waiting for you. Reviewing one first will finish more than starting another.</span>` : ''}
    </div>` : ''}${
      fresh && direct()
        ? `<div class="directOptions">
          ${host.capabilities.model ? `<label>Model<input data-field="directModel" autocomplete="off" placeholder="CLI default" value="${esc(directModels.get(agentKey()) || '')}"></label>` : ''}
          <div><strong>${esc(host.name)}</strong><small>${manual() ? 'No agent required' : isVault() ? 'Read-only vault · ' + esc(current.name) : 'Current checkout · ' + esc(current.branch || 'HEAD')}</small></div>
        </div>`
        : fresh
        ? `<div class="sessionOptions">
      <div>${select('provider', Object.keys(host.models), provider, hasDefault)}</div>
      <div class="modelPicker">${select('model', choices, model, hasDefault && !provider)}</div>
      <div class="effortPicker">${effortPicker(provider, model, saved.effort)}</div>
      <label>Workspace<select data-field="workspace"><option value="tree">Worktree from ${esc(current.branch || 'HEAD')}</option>
      <option value="root" ${saved.worktree === false ? 'selected' : ''}>Current checkout</option></select></label>
      </div>`
        : ''
    }${fresh && !direct() ? '<div class="skills"></div>' : ''}
      ${fresh && mode === 'build' && job.rebuild ? '<div class="briefDraft"></div>' : ''}
      <label class="sessionMessage">${task ? 'Task brief' : fresh ? 'Instructions' : 'Reply'}
        <textarea data-field="message" rows="${fresh ? 8 : task ? 6 : 3}" placeholder="${fresh ? 'What should the agent do?' : 'Send a follow-up…'}"></textarea>
      </label>
      <div class="sendLine"><span><kbd>⌘ / Ctrl + Enter</kbd> ${
        fresh
          ? direct() ? esc(directNotice(backend, readOnly())) : 'T3 permissions apply and may allow full access. Review the prompt before sending.'
          : direct() ? 'Uses the same mode and checkout. Wait for the agent to return before sending more.' : task
            ? 'Uses this agent and workspace. Busy sessions queue tasks. T3 may allow full access.'
            : 'T3 queues replies while busy. A reply can answer a pending question.'
      }</span>
      ${direct() && !manual() && fresh ? button('copy', 'Copy brief') : ''}
      ${button('send', manual() ? 'Copy brief' : fresh ? 'Start session' : task ? 'Send task' : 'Send reply', 'gold')}</div>`
    if (fresh && !direct()) $('[data-field="model"]').disabled = !$('[data-field="provider"]').value
    $('textarea').value = saved.message || ''
    skillLine = fresh && !direct()
      ? mountSkills($('.skills'), {
          textarea: $('textarea'),
          ask: (provider) => request('skills', { project: current.id, provider }),
          suggest: (installed) => suggestSkill(subject, installed, { mode, stacks: current.stacks }),
          readOnly: readOnly(),
        })
      : null
    skillLine?.sync(agentField('provider'), fields().worktree)
    clash = ''
    refreshDraft()
    form.oninput = (event) => {
      if (handoff?.drafting?.typed(event.target)) return refreshDraft(false)
      const field = event.target.dataset.field
      if (field === 'directModel') directModels.set(agentKey(), event.target.value.trim())
      if (field === 'provider' || field === 'model') {
        const id = event.target.value
        $(`[data-custom="${field}"]`).hidden = id !== '@custom'
        if (field === 'provider') {
          const next = agentSelection(host.models, hasDefault, { provider: id })
          $('.modelPicker').innerHTML = select('model', next.choices, next.model, !id)
          $('[data-field="model"]').disabled = !id
        }
        $('.effortPicker').innerHTML = effortPicker(
          $('[data-field="provider"]').value,
          $('[data-field="model"]').value,
          $('[data-field="effort"]')?.value,
        )
      }
      drafts.save(current.id, selected, fields())
      skillLine?.sync(agentField('provider'), fields().worktree)
      updateSend()
    }
    const send = $('[data-session="send"]')
    send.title = '⌘ / Ctrl + Enter'
    send.setAttribute('aria-keyshortcuts', 'Meta+Enter Control+Enter')
    if (task && !window.matchMedia('(pointer: coarse)').matches)
      $('textarea').focus({ preventScroll: true })
    updateSend()
  }

  // Show what the drafter is doing, and bring its brief in when it's ready. The
  // player's own words are never replaced without asking.
  function refreshDraft(panel = true) {
    const box = $('.briefDraft')
    if (!box || !job?.rebuild) return
    const next = job.rebuild()
    const area = $('textarea')
    const text = refit(area.value, job.fit, next)
    if (text === null) clash = job.fit.id === next.id ? 'answers' : 'brief'
    else {
      clash = ''
      job.fit = next
      if (text !== area.value) {
        area.value = text
        drafts.save(current.id, selected, fields())
        skillLine?.sync(agentField('provider'), fields().worktree)
        updateSend()
      }
    }
    if (panel) keepPlace(box, () => morphChildren(box, handoff.drafting.panel(job.id, clash)))
  }
  function pressDraft(el) {
    const { draft } = el.dataset
    if (draft === 'replace' || draft === 'keep') {
      const next = job.rebuild()
      if (draft === 'replace') {
        $('textarea').value = withSkills(next.text, chosenIn($('textarea').value))
        drafts.save(current.id, selected, fields())
        updateSend()
      }
      job.fit = next
    } else handoff.drafting.press(el, [job.id])
    refreshDraft()
  }

  function agentField(name) {
    const value = $(`[data-field="${name}"]`).value
    return value === '@custom' ? $(`[data-custom="${name}"]`).value.trim() : value
  }

  function fields() {
    const message = $('textarea').value
    return selected || direct()
      ? { message }
      : {
          message,
          provider: agentField('provider'),
          model: agentField('model'),
          effort: $('[data-field="effort"]')?.value || '',
          worktree: $('[data-field="workspace"]').value === 'tree',
          skills: chosenIn(message),
        }
  }

  function updateSend() {
    const send = $('[data-session="send"]')
    if (!send) return
    const draft = fields()
    const open = $('[data-session="desktop"], [data-session="copyOpen"]')
    if (open) {
      const copy = !selected && draft.message.trim()
      open.dataset.session = copy ? 'copyOpen' : 'desktop'
      open.textContent = (copy ? 'Copy brief & open ' : 'Open project in ') + host.desktopName
    }
    const useDefault = !direct() && !selected && host.defaults.includes(current.id) && !$('[data-field="provider"]').value
    const waiting = selected && handingOff() && detail?.thread.waiting
    const target = detail?.thread
    const unavailable = selected && direct() && target && (
      target.status === 'running' ? 'The agent is at work.'
      : !target.resumable ? 'This session cannot take replies. Start a new session.'
      : handingOff() && effectiveMode(true) !== target.mode ? 'Start a new session for a different mode.'
      : ''
    )
    const error = unavailable || (waiting
      ? 'Resolve the pending question in T3 or choose another session.'
      : draftError(draft, useDefault))
    const cleanup = $('[data-session="cleanup"]')
    if (cleanup) cleanup.hidden = !!withoutSkills(draft.message).trim()
    const guidance = $('[data-session="guidance"]')
    if (guidance) guidance.hidden = !draft.message.trim() || draft.message.includes('Repository checks\n')
    if (direct() && selected) {
      $('.sessionMessage').hidden = !!target && !target.resumable && target.status !== 'running' && !handingOff()
      $('.sendLine').hidden = $('.sessionMessage').hidden
    }
    send.disabled = posting || !draft.message.trim() || !!error || (!!selected && !detail)
    if (error) report(error, error !== 'The agent is at work.')
    else if (send.title && $('.sessionNote').textContent === send.title) report('')
    send.title = error || '⌘ / Ctrl + Enter'
  }

  function render() {
    picker()
    detail = actions = null
    $('.threadHead').innerHTML = ''
    $('.sessionComposer').replaceChildren()
    $('.threadList').replaceChildren()
    const box = $('.conversation')
    const intro = (title, text, actions = '') => {
      box.innerHTML = `<div class="sessionIntro">${meridianIcon}<h2>${title}</h2><p>${text}</p>${actions}</div>`
    }
    if (!host) return intro('Connecting', 'Looking for agents on this computer…')
    if (!connected()) {
      if (direct()) {
        const guide = unavailableGuide(host)
        const hasDraft = !!drafts.get(current?.id || '', selected)?.message?.trim()
        const cmd = guide.command ? `<pre class="setupCommand"><code>${esc(guide.command)}</code></pre>` : ''
        const draftNote = hasDraft
          ? '<p class="draftSaved">Your draft is still here. Switch to Copy brief or another destination, or fix this tool and check again without losing edits.</p>'
          : ''
        const docs = guide.docsUrl
          ? `<a href="${esc(guide.docsUrl)}" target="_blank" rel="noreferrer">Setup guide ↗</a>`
          : ''
        return intro(
          esc(guide.title),
          esc(guide.text),
          `${cmd}${draftNote}<div class="introActions">${button('use-manual', 'Use Copy brief', 'gold')}${button('refresh', 'Check again', 'secondary')}${docs}</div>`,
        )
      }
      if (host.state === 'unavailable') return intro('Agent unavailable', 'Check T3 or choose another destination.')
      if (host.state === 'missing')
        return intro(
          'Install T3 Code',
          'Install the t3 command, then refresh Sessions. Meridian uses the local T3 server and your existing coding agent.',
          '<a href="https://t3.codes/docs/install" target="_blank" rel="noreferrer">Installation guide ↗</a>',
        )
      return intro(
        'Start T3 Code',
        'Open T3 on this computer to manage sessions and send work. It opens in a separate tab and keeps running when you leave the map. No brief is sent on startup.',
        button('launch', 'Start T3 Code ' + icon('out', 16), 'gold'),
      )
    }
    if (!current)
      return intro(
        'No local checkouts',
        'Rescan local projects in Settings.',
        link(),
      )
    if (!linked()) {
      if (isVault())
        return intro(
          esc(current.name) + ' · Read-only vault',
          'Vault sessions run read-only through Claude Code, Codex, GitHub Copilot, or Copy brief so your notes stay untouched. Choose one under Destination.',
        )
      return intro(
        'Add ' + esc(current.name),
        `Add the local checkout <b>${esc(current.path)}</b> to T3 Code. You can review your instructions before starting an agent.`,
        button('add', icon('plus', 16) + 'Add project to T3', 'gold'),
      )
    }
    $('.threadList').innerHTML = manual() ? '<p>Review your brief, then paste it into the app of your choice.</p>' : '<p>Looking for sessions…</p>'
    if (selected) box.innerHTML = '<p>Loading session…</p>'
    else if (backend === 'desktop') return intro('Desktop reports', 'Choose a report or switch destinations to draft new work.')
    else {
      const preserved = !handingOff() && restoredMode()
      const preservedReadOnly = preserved && preserved !== 'build'
      $('.threadHead').innerHTML = isVault()
        ? `<div><h3>New read-only session</h3><div class="subtle">${esc(current.name)} · Vault stays untouched</div></div>`
        : preservedReadOnly
          ? `<div><h3>New ${esc((modes[preserved] || preserved).toLowerCase())} session</h3><div class="subtle">${esc(current.path)}${current.branch ? ' · ' + esc(current.branch) : ''} · Read-only</div></div>${button('clear-mode', 'Switch to Build')}${button('guidance', 'Add repo checks')}`
          : `<div><h3>New session</h3><div class="subtle">${esc(current.path)}${current.branch ? ' · ' + esc(current.branch) : ''}</div></div>${button('cleanup', 'Repo cleanup')}${button('guidance', 'Add repo checks')}`
      box.replaceChildren()
    }
    if (backend !== 'desktop') compose()
  }

  async function refresh() {
    if (manual() || closed || reading || posting || !current || !linked()) return
    const token = revision
    reading = true
    try {
      const result = await request(selected ? 'show' : 'list', {
        project: current.id,
        thread: selected, backend,
      })
      if (token !== revision) return
      list(result.threads)
      if (selected) view(result)
    } catch (err) {
      if (token !== revision) return
      report(err.message, true)
      if (selected) {
        detail = null
        updateSend()
      }
    } finally {
      if (token === revision) reading = false
    }
  }

  function change() {
    revision++
    reading = false
    lastProject = current?.id || ''
    lastThread = selected
    render()
    refresh()
  }

  async function act(action, thread, mode) {
    if (posting) return
    report('')
    // Only the explicit copy action touches the clipboard. The launch request
    // never carries a prompt, and opening a folder never starts a turn.
    const copyOpen = action === 'copyOpen'
    if (action === 'copy' || (action === 'send' && manual()) || copyOpen) {
      const area = $('textarea')
      if (!area.value.trim()) return report('Write a brief first.')
      const token = revision
      try {
        await navigator.clipboard.writeText(area.value)
      } catch {
        if (closed || token !== revision) return
        area.select()
        return report('Use Copy to put the selected brief on the clipboard.')
      }
      if (closed || token !== revision) return
      if (!copyOpen) return report('Brief copied. No session started.')
      action = 'desktop'
    }
    if (action === 'cleanup' || action === 'guidance') {
      if (selected) return
      const message = $('textarea')
      // The skill line stays last, below anything these add.
      const body = withoutSkills(message.value)
      const names = chosenIn(message.value)
      if (action === 'cleanup' && body.trim()) return
      if (action === 'cleanup') {
        job = null
        drafts.save(current.id, '', { task: true, mode: '', ...fields(), message: withSkills(cleanupBrief(current), names) })
        return change()
      }
      message.value = withSkills(withRepoChecks(body, current), names, readOnly())
      message.dispatchEvent(new Event('input', { bubbles: true }))
      message.focus()
      return
    }
    if (action === 'mode') {
      if (!routed() || job.mode === mode || (isVault() && mode === 'build')) return
      job.briefs[job.mode] = $('textarea').value
      job.mode = mode
      drafts.save(current.id, selected, { ...fields(), message: job.briefs[mode] })
      return change()
    }
    if (action === 'aside' && actions) {
      handoff.aside(actions.envoy.id)
      report('Session detached. The task stays open.')
      return change()
    }
    if ((action === 'build' || action === 'second') && actions) {
      job =
        action === 'build'
          ? handoff.build(actions.envoy.id, actions.checks, actions.report)
          : handoff.review(actions.envoy.id, actions.thread)
      drafts.save(job.project, '', { task: true, mode: '', message: job.briefs[job.mode], worktree: job.worktree })
      selected = ''
      if (backend === 'desktop') {
        catalog = catalog.filter((b) => b.id !== 'desktop')
        backend = chooseBackend(catalog, preferredBackend())
        host = undefined
        return act('switch')
      }
      return change()
    }
    if (action === 'use-manual') {
      backend = 'manual'
      selected = lastThread = ''
      host = undefined
      return act('switch')
    }
    if (action === 'restore') {
      const restored = restoredDraft(detail)
      if (restored) {
        job = null
        drafts.save(current.id, '', { task: false, mode: '', ...restored })
        selected = ''
        const keptReadOnly = restored.mode && restored.mode !== 'build'
        report(
          keptReadOnly
            ? `Draft restored in ${(modes[restored.mode] || restored.mode).toLowerCase()} (read-only) mode. Review your message or choose another destination.`
            : 'Draft restored. Review your message or choose another destination.',
        )
        return change()
      }
      return
    }
    if (action === 'clear-mode') {
      if (!selected && !isVault()) {
        drafts.save(current.id, '', { ...fields(), mode: '' })
        report('Switched to Build mode.')
        return change()
      }
      return
    }
    if (action === 'new' || action === 'view') {
      selected = thread || ''
      return change()
    }
    posting = true
    revision++
    reading = false
    const controls = root.querySelectorAll(':enabled')
    controls.forEach((el) => (el.disabled = true))
    try {
      if (['cancel', 'desktop', 'resume'].includes(action)) {
        if (!current) throw new Error('Choose a checkout first.')
        const cancel = action === 'cancel'
        await request(cancel ? 'cancel' : 'open', {
          backend, project: current.id, thread: action === 'desktop' ? '' : selected,
        })
        if (closed) return
        report(cancel ? 'Stopping agent…'
          : action === 'resume' ? `Opened in ${host.desktopName}. Further work there is separate from this report.`
          : copyOpen ? `Brief copied. Paste it in ${host.desktopName} and review before sending.`
          : 'Project opened. No instructions sent.')
        if (!cancel) return
      } else if (action === 'send') {
        report('Sending to ' + host.name + '…')
        const task = handingOff()
        const sending = job
        const destination = selected
        const payload = fields()
        const dispatch = drafts.action(current.id, destination)
        const id = task && route()
        const previous = id && deliveries.get(id)
        if (previous?.pending) throw new Error('This task is already being sent.')
        if (id) deliveries.set(id, { ...previous, pending: true })
        let result
        const started = id && !destination
        try {
          if (id) {
            const held = await handoff.held(sending)
            if (held) throw Object.assign(new Error(held), { unsent: true })
            const print = started ? await fingerprint(payload.message) : ''
            handoff.sending(sending.id, 'starting', started && { skills: payload.skills || [], backend, print })
          }
          // The task lets the server recognize a repeat. A second try after a
          // start with no clear answer looks for that session before it begins.
          const sendMode = effectiveMode(task)
          const start = id && {
            task: sending.id,
            replaces: sending.replaces,
            ...(started && { mode: sendMode, again: !!previous?.unsure }),
            ...(started && sending.title && { title: sending.title }),
          }
          const options = direct() ? {
            mode: sendMode,
            model: !destination && host.capabilities.model ? directModels.get(agentKey()) || '' : '',
          } : {}
          result = await request(dispatch, { backend, project: current.id, thread: destination, ...payload, ...options, ...start })
          if (!result.id)
            throw Object.assign(new Error(result.unsure || 'T3 did not say whether it started.'), { unsure: true })
        } catch (err) {
          // No readable reply says nothing about the start.
          const error = started && (err instanceof TypeError || err instanceof SyntaxError)
            ? Object.assign(new Error('Meridian’s server did not answer.'), { unsure: true })
            : err
          if (id) {
            const doubt = error.unsure || previous?.unsure
            deliveries.set(id, doubt ? { unsure: true } : previous)
            if (!error.unsent) handoff.sending(sending.id, doubt ? 'unsure' : '')
            if (closed) handoff.missed(sending.id, error)
          }
          throw error
        }
        if (id) deliveries.set(id, { id: result.id })
        if (!destination && !direct()) {
          const { provider, model, effort } = payload
          keepAgent(agentKey(), { provider, model, effort })
          skillLine?.used(payload.skills)
        }
        if (id) {
          handoff.sent(sending.id, result.id, effectiveMode(task))
          handoff.file(sending.id, result.id)
        }
        if (task && routed()) job = null
        if (closed) return
        drafts.sent(current.id, destination)
        selected = result.id
        report(
          !destination ? 'Session started.'
            : result.delivery === 'answered' ? 'Answer sent. Check the question in T3.'
            : result.delivery === 'queued' ? (task ? 'Task queued.' : 'Reply queued.')
            : task ? 'Task sent.' : 'Reply sent.',
        )
      } else {
        if (action === 'add') {
          report('Adding project…')
          await request('add', { project: current.id })
        }
        if (action === 'launch') report('Starting T3 Code…')
        let warning = ''
        if (!catalog.length || action === 'refresh') {
          const response = await request('backends')
          catalog = response.backends
          warning = response.warning
          if ((selected && destination(selected) === 'desktop') || (!selected && backend === 'desktop'))
            catalog.push({ id: 'desktop', name: 'Desktop reports', state: 'ready' })
          if (!backend && isVault() && !selected) {
            backend = chooseSessionBackend(catalog, {
              vault: true,
              preferred: preferredBackend(),
              selected,
            })
          } else {
            backend = chooseSessionBackend(catalog, {
              vault: false,
              preferred: backend || preferredBackend(),
              selected,
            })
          }
        }
        host = await connect(request, backend, choices, action === 'launch' ? 'launch' : 'status')
        if (closed) return
        if (!direct() && !project && !lastProject && host.linked?.length)
          current = pick(...host.linked) || current
        report(warning, !!warning)
      }
    } catch (err) {
      if (closed) return
      if (!host && catalog.length) {
        host = { state: 'unavailable' }
        render()
      } else if (!host) {
        $('.conversation').innerHTML =
          `<div class="sessionIntro">${meridianIcon}<h2>Can’t reach your sessions</h2><p>${esc(err.message)}</p>${button('refresh', icon('repeat', 16) + 'Try again', 'gold')}</div>`
        return report('')
      }
      report(
        err.unsure
          ? err.message + ' Look in T3 first. If you start it again, Meridian searches for this session before it sends.'
          : err.unsent ? err.message
          : action === 'send' ? err.message + ' Check the session before retrying.'
          : copyOpen ? 'Brief copied. ' + err.message : err.message,
        true,
      )
      return
    } finally {
      posting = false
      controls.forEach((el) => (el.disabled = false))
    }
    change()
  }

  root.onkeydown = (event) => {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) ||
        event.isComposing || event.repeat || !event.target.matches('textarea')) return
    event.preventDefault()
    $('[data-session="send"]')?.click()
  }
  const unwatch = handoff?.drafting?.watch(() => !closed && refreshDraft())
  root.onclick = (event) => {
    const draft = event.target.closest('[data-draft]')
    if (draft) return pressDraft(draft)
    const el = event.target.closest('[data-session]')
    if (el && !el.disabled) act(el.dataset.session, el.dataset.thread, el.dataset.mode)
  }
  root.onchange = (event) => {
    event.stopPropagation()
    if (handoff?.drafting?.chosen(event.target)) return
    if (event.target.matches('[data-backend]')) {
      if (current && $('textarea')) drafts.save(current.id, selected, fields())
      backend = event.target.value
      catalog = catalog.filter((b) => b.id !== 'desktop')
      rememberBackend(backend)
      selected = lastThread = ''
      if (current && direct()) {
        const { message } = drafts.get(current.id, '')
        if (message) drafts.save(current.id, '', { message: withoutSkills(message) })
      }
      host = undefined
      return act('switch')
    }
    if (event.target.matches('.projectPicker select')) {
      current = pick(event.target.value)
      selected = ''
      report('')
      change()
    }
  }
  render()
  act('refresh')
  let tick = 0
  const timer = setInterval(() => {
    if (!document.hidden && ((direct() && detail?.thread.status === 'running') || ++tick % 5 === 0)) refresh()
  }, 3000)
  return () => {
    closed = true
    revision++
    clearInterval(timer)
    unwatch?.()
    drafts.clear()
    root.onclick = root.onchange = root.onkeydown = null
    root.replaceChildren()
  }
}
