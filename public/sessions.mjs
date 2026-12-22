import { icon } from './icons.mjs'
import { brief } from './brief.mjs'
import { agentPolicy, cleanupBrief, repoGuidance } from './cleanup.mjs'

const providerNames = new Map([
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

export function dispatchable(task, projects) {
  return (
    !!task &&
    !task.archived &&
    !task.missing &&
    !['done', 'blocked'].includes(task.status) &&
    task.role !== 'needs-info' &&
    !!projects.get(task.project)?.path
  )
}

// Private notes are useful in a copied brief, but stay out of dispatch drafts.
export function sessionBrief(task, projects, tasks, survey) {
  return brief({ ...task, memo: '' }, projects, tasks, survey)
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

async function request(action, fields = {}) {
  const response = await fetch('/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
    body: JSON.stringify({ action, ...fields }),
  })
  if (response.status === 404) throw new Error('Restart Meridian to enable Sessions.')
  const result = await response.json()
  if (action === 'dispatch' && result.error === 'Unknown session action.')
    throw new Error('Restart Meridian before sending tasks to existing sessions.')
  if (!response.ok) throw new Error(result.error || 'T3 Code is unavailable.')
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
const deliveries = new Map()
let lastProject = ''
let lastThread = ''

export function openSessions(root, { projects, project, suggested, draft, taskId, worktree, esc, crest }) {
  const $ = (selector) => root.querySelector(selector)
  const choices = projects.filter((p) => p.path).sort((a, b) => a.name.localeCompare(b.name))
  const pick = (...ids) => ids.map((id) => choices.find((p) => p.id === id)).find(Boolean)
  const drafts = new SessionDrafts()
  let current = pick(project, lastProject, suggested) || choices[0]
  let selected = !draft && lastProject === current?.id ? lastThread : ''
  let host, detail
  let closed = false,
    posting = false,
    reading = false,
    revision = 0
  const handingOff = () => drafts.get(current.id, selected).task
  const agentKey = () => JSON.stringify([host.environment, current.path])
  const route = () => taskId && project === current.id
    ? JSON.stringify([host.environment, current.path, taskId]) : null
  if (draft && current?.id === project) {
    drafts.save(project, '', { task: true, message: draft, worktree })
  }
  const button = (name, label, cls = 'secondary') =>
    `<button type="button" class="${cls}" data-session="${name}">${label}</button>`
  const link = (id) =>
    `<a href="${esc(threadUrl(host, id))}" target="_blank" rel="noreferrer">Open in T3 ${icon('out', 15)}</a>`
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
    const groups = [true, false].map((added) => {
      const items = choices.filter((p) => !!host?.linked?.includes(p.id) === added)
      if (!items.length) return ''
      return `<optgroup label="${added ? 'In T3 Code' : 'Local checkouts'}">${items
        .map(
          (p) =>
            `<option value="${esc(p.id)}" ${p.id === current?.id ? 'selected' : ''}>${esc(p.name)}</option>`,
        )
        .join('')}</optgroup>`
    })
    $('.projectPicker').innerHTML = current
      ? crest(current.id, 21) +
        `<label>Project<select aria-label="Session project">${groups.join('')}</select></label>`
      : '<h3>No local checkouts</h3>'
    $('.sessionHost').innerHTML = connected()
      ? `<span>Local T3 Code</span>${link()}`
      : '<span>T3 Code</span>'
    $('[data-session="new"]').disabled = !current || !linked()
  }

  function list(threads) {
    const box = $('.threadList')
    const scroll = box.scrollTop
    box.innerHTML =
      threads
        .map((t) => {
          const when = new Date(t.updatedAt)
          const date = Number.isFinite(+when)
            ? when.toLocaleDateString([], { month: 'short', day: 'numeric' })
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
    $('.threadHead').innerHTML = `<div><h3>${esc(t.title)}</h3>
      <div class="subtle">${stateOf(t)} · ${esc([providerNames.get(t.provider) || t.provider, modelName(t.model), t.mode, t.branch, t.worktree ? 'Worktree' : 'Current checkout'].filter(Boolean).join(' · '))}</div></div>${link(t.id)}`
    box.innerHTML =
      result.messages
        .map(
          (m) =>
            `<article><strong>${esc({ assistant: t.provider || 'Agent', user: 'You', system: 'T3 Code' }[m.role])}</strong><p>${esc(m.text)}</p></article>`,
        )
        .join('') || '<p>Waiting for the first message…</p>'
    if (result.error) box.innerHTML += `<p class="warning">${esc(result.error)}</p>`
    if (t.waiting)
      box.innerHTML +=
        '<p class="warning">T3 is waiting for input. Review the request in T3 before replying.</p>'
    if (handingOff()) {
      if (worktree === false && project === current.id && t.worktree)
        box.innerHTML += '<p class="warning">This worktree may not contain the changes in the surveyed checkout. Choose New session to work there.</p>'
      $('[data-session="send"]').textContent =
        !t.waiting && t.status === 'running' ? 'Queue task' : 'Send task'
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
    const previous = task && deliveries.get(route())
    form.innerHTML = `${task ? `<div class="handoff">
      <strong>${fresh ? 'Start fresh or choose a session from the list' : 'Send this task to the selected session'}</strong>
      ${previous?.id ? `<span>Previously sent · ${link(previous.id)}</span>` : ''}
    </div>` : ''}${
      fresh
        ? `<div class="sessionOptions">
      <div>${select('provider', Object.keys(host.models), provider, hasDefault)}</div>
      <div class="modelPicker">${select('model', choices, model, hasDefault && !provider)}</div>
      <label>Workspace<select data-field="workspace"><option value="tree">New worktree (HEAD)</option>
      <option value="root" ${saved.worktree === false ? 'selected' : ''}>Current checkout</option></select></label>
      </div>`
        : ''
    }
      <label class="sessionMessage">${task ? 'Task brief' : fresh ? 'Instructions' : 'Reply'}
        <textarea data-field="message" rows="${fresh ? 8 : task ? 6 : 3}" placeholder="${fresh ? 'What should the agent do?' : 'Send a follow-up…'}"></textarea>
      </label>
      <div class="sendLine"><span><kbd>⌘ / Ctrl + Enter</kbd> ${
        fresh
          ? 'T3 permissions apply and may allow full access. Review the prompt before sending.'
          : task
            ? 'Uses this agent and workspace. Busy sessions queue tasks. T3 may allow full access.'
            : 'T3 queues replies while busy. A reply can answer a pending question.'
      }</span>
      ${button('send', fresh ? 'Start session' : task ? 'Send task' : 'Send reply', 'gold')}</div>`
    if (fresh) $('[data-field="model"]').disabled = !$('[data-field="provider"]').value
    $('textarea').value = saved.message || ''
    form.oninput = (event) => {
      const field = event.target.dataset.field
      if (field === 'provider' || field === 'model') {
        const id = event.target.value
        $(`[data-custom="${field}"]`).hidden = id !== '@custom'
        if (field === 'provider') {
          const next = agentSelection(host.models, hasDefault, { provider: id })
          $('.modelPicker').innerHTML = select('model', next.choices, next.model, !id)
          $('[data-field="model"]').disabled = !id
        }
      }
      drafts.save(current.id, selected, fields())
      updateSend()
    }
    const send = $('[data-session="send"]')
    send.title = '⌘ / Ctrl + Enter'
    send.setAttribute('aria-keyshortcuts', 'Meta+Enter Control+Enter')
    if (task && !window.matchMedia('(pointer: coarse)').matches)
      $('textarea').focus({ preventScroll: true })
    updateSend()
  }

  function agentField(name) {
    const value = $(`[data-field="${name}"]`).value
    return value === '@custom' ? $(`[data-custom="${name}"]`).value.trim() : value
  }

  function fields() {
    const message = $('textarea').value
    return selected
      ? { message }
      : {
          message,
          provider: agentField('provider'),
          model: agentField('model'),
          worktree: $('[data-field="workspace"]').value === 'tree',
        }
  }

  function updateSend() {
    const send = $('[data-session="send"]')
    if (!send) return
    const draft = fields()
    const useDefault = !selected && host.defaults.includes(current.id) && !$('[data-field="provider"]').value
    const waiting = selected && handingOff() && detail?.thread.waiting
    const error = waiting
      ? 'Resolve the pending question in T3 or choose another session.'
      : draftError(draft, useDefault)
    const cleanup = $('[data-session="cleanup"]')
    if (cleanup) {
      cleanup.hidden = !!draft.message.trim()
      $('[data-session="guidance"]').hidden = !draft.message.trim() || draft.message.includes('Repository checks\n')
    }
    send.disabled = posting || !draft.message.trim() || !!error || (!!selected && !detail)
    if (error) report(error, true)
    else if (send.title && $('.sessionNote').textContent === send.title) report('')
    send.title = error || '⌘ / Ctrl + Enter'
  }

  function render() {
    picker()
    detail = null
    $('.threadHead').innerHTML = ''
    $('.sessionComposer').replaceChildren()
    $('.threadList').replaceChildren()
    const box = $('.conversation')
    const intro = (title, text, actions = '') => {
      box.innerHTML = `<div class="sessionIntro"><img src="art/compass.svg" alt=""><h2>${title}</h2><p>${text}</p>${actions}</div>`
    }
    if (!host) return intro('Connecting', 'Looking for T3 Code on this computer…')
    if (!connected()) {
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
        'Rescan local projects in Settings or manage your sessions in T3 Code.',
        link(),
      )
    if (!linked())
      return intro(
        'Add ' + esc(current.name),
        `Add the local checkout <b>${esc(current.path)}</b> to T3 Code. You can review your instructions before starting an agent.`,
        button('add', icon('plus', 16) + 'Add project to T3', 'gold'),
      )
    $('.threadList').innerHTML = '<p>Looking for sessions…</p>'
    if (selected) box.innerHTML = '<p>Loading session…</p>'
    else {
      $('.threadHead').innerHTML =
        `<div><h3>New session</h3><div class="subtle">${esc(current.path)}${current.branch ? ' · ' + esc(current.branch) : ''}</div></div>${button('cleanup', 'Repo cleanup')}${button('guidance', 'Add repo checks')}`
      box.replaceChildren()
    }
    compose()
  }

  async function refresh() {
    if (closed || reading || posting || !current || !linked()) return
    const token = revision
    reading = true
    try {
      const result = await request(selected ? 'show' : 'list', {
        project: current.id,
        thread: selected,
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

  async function act(action, thread) {
    if (posting) return
    report('')
    if (action === 'cleanup' || action === 'guidance') {
      if (selected) return
      const message = $('textarea')
      if (action === 'cleanup' && message.value.trim()) return
      if (action === 'cleanup') {
        drafts.save(current.id, '', { task: true, ...fields(), message: cleanupBrief(current) })
        return change()
      }
      message.value = withRepoChecks(message.value, current)
      message.dispatchEvent(new Event('input', { bubbles: true }))
      message.focus()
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
      if (action === 'send') {
        report('Sending to T3 Code…')
        const task = handingOff()
        const destination = selected
        const payload = fields()
        const dispatch = drafts.action(current.id, destination)
        const id = task && route()
        const previous = id && deliveries.get(id)
        if (previous?.pending) throw new Error('This task is already being sent.')
        if (id) deliveries.set(id, { ...previous, pending: true })
        let result
        try {
          result = await request(dispatch, { project: current.id, thread: destination, ...payload })
        } catch (error) {
          if (id) deliveries.set(id, previous)
          throw error
        }
        if (id) deliveries.set(id, { id: result.id })
        if (!destination) {
          const { provider, model } = payload
          agents.set(agentKey(), { provider, model })
        }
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
        host = await request(action === 'launch' ? 'launch' : 'status')
        if (closed) return
        if (!project && !lastProject && host.linked?.length)
          current = pick(...host.linked) || current
        report('')
      }
    } catch (err) {
      if (closed) return
      if (!host) $('.conversation').textContent = 'Use Refresh sessions to try again.'
      report(action === 'send' ? err.message + ' Check T3 before retrying.' : err.message, true)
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
  root.onclick = (event) => {
    const el = event.target.closest('[data-session]')
    if (el && !el.disabled) act(el.dataset.session, el.dataset.thread)
  }
  root.onchange = (event) => {
    event.stopPropagation()
    if (event.target.matches('.projectPicker select')) {
      current = pick(event.target.value)
      selected = ''
      report('')
      change()
    }
  }
  render()
  act('refresh')
  const timer = setInterval(() => {
    if (!document.hidden) refresh()
  }, 15000)
  return () => {
    closed = true
    revision++
    clearInterval(timer)
    drafts.clear()
    root.onclick = root.onchange = root.onkeydown = null
    root.replaceChildren()
  }
}
