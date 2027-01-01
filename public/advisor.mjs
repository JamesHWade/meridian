// Optional, on-demand read-only advisor passes across Meridian.
// Off by default. Never runs on background checks, never changes files or
// hosts, never pays gold, and keeps results only in memory for this tab.

import { callHost } from './host.mjs'
import { button, esc, ib, morphChildren } from './dom.mjs'
import { icon as i } from './icons.mjs'
import { count } from './errands.mjs'
import { batchDeskId, findBatch } from './batches.mjs'

export const LENS_META = {
  next: { label: 'Ask advisor · What next?', kicker: 'Mid-day prioritization' },
  batch: { label: 'Check against finish line', kicker: 'Review desk advisor' },
  dispatch: { label: 'Pre-flight check', kicker: 'Dispatch advisor' },
  roadmap: { label: 'Check drift & gaps', kicker: 'Roadmap advisor' },
  reflect: { label: 'Draft from recent work', kicker: 'Chronicle advisor' },
  connect: { label: 'Spot connections', kicker: 'Portfolio advisor' },
}

export function tidyAdvisor(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { enabled: false, backend: '', model: '' }
  }
  const enabled = raw.enabled === true
  const backend = typeof raw.backend === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(raw.backend) ? raw.backend : ''
  const model =
    typeof raw.model === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(raw.model.trim())
      ? raw.model.trim()
      : ''
  return { enabled, backend, model }
}

export const advisorEnabled = (game) => game?.advisor?.enabled === true

export function chosenAdvisorBackend(game, backends = []) {
  const saved = game?.advisor?.backend || ''
  if (saved && backends.some((b) => b.id === saved)) return saved
  const ready = backends.find((b) => b.id !== 'practice' && b.state === 'ready')
  return ready?.id || 'practice'
}

export function advisorButton(game, lens, label = LENS_META[lens]?.label || 'Ask advisor', extraId = '', cls = 'secondary') {
  if (!advisorEnabled(game)) return ''
  const payload = extraId ? `${lens}|${extraId}` : lens
  return button('advisor', i('compass', 15) + esc(label), cls + ' advisorBtn', payload, 'Optional read-only advisor pass')
}

export function advisorSettingsView(game, backends = []) {
  const cfg = tidyAdvisor(game?.advisor)
  const selected = chosenAdvisorBackend(game, backends)
  const current = backends.find((b) => b.id === selected)
  const options = backends.length
    ? backends
        .map((b) => {
          const suffix =
            b.state === 'missing'
              ? ' · Not installed'
              : b.state === 'signed_out'
                ? ' · Sign in required'
                : b.offline
                  ? ' · Zero tokens'
                  : ''
          return `<option value="${esc(b.id)}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)}${suffix}</option>`
        })
        .join('')
    : '<option value="practice" selected>Practice advisor (offline) · Zero tokens</option>'
  const setupCmd =
    current?.state === 'signed_out'
      ? current.setup?.loginCommand || ''
      : current?.state === 'missing'
        ? current.setup?.installCommand || ''
        : ''
  const statusHint =
    current?.state === 'signed_out'
      ? `<p class="subtle">${esc(current.name)} is not signed in.${setupCmd ? ` Run <code>${esc(setupCmd)}</code> in a terminal, then check destinations.` : ''}</p>`
      : current?.state === 'missing'
        ? `<p class="subtle">${esc(current.name)} is not installed.${setupCmd ? ` Run <code>${esc(setupCmd)}</code> in a terminal.` : ''}</p>`
        : ''
  return `<div class="advisorSetup">
    <h3>On-demand advisor passes</h3>
    <p>Optional read-only passes that help prioritize next steps, check a merged batch against its finish line, pre-flight Morning Dispatch, spot roadmap drift, reflect on the week, or find cross-project links.</p>
    <p class="subtle">Off by default. Runs only when you press the button—never on background polls. Tools are disabled; it edits no files, makes no GitHub or Azure DevOps writes, and changes no gold. Claude Code, Codex, and GitHub Copilot may consume provider tokens; Practice advisor runs offline at zero cost.</p>
    <div class="row">
      ${button('advisor-toggle', i('compass', 16) + (cfg.enabled ? 'Advisor passes: On' : 'Advisor passes: Off'), cfg.enabled ? 'gold' : 'secondary')}
    </div>
    ${
      cfg.enabled
        ? `<div class="advisorFields">
          <label>Advisor agent
            <select data-advisor-backend>${options}</select>
          </label>
          ${
            !current || current.supportsModel
              ? `<label>Model override (optional)
                <input type="text" data-advisor-model value="${esc(cfg.model)}" maxlength="128" placeholder="Leave blank for default, or a fast model ID" />
              </label>`
              : ''
          }
        </div>
        ${statusHint}
        ${current?.custom ? '<p class="subtle">Custom commands run in an empty temp folder; verify their permissions before use.</p>' : ''}`
        : ''
    }
  </div>`
}

export async function advisorRequest(body, signal) {
  const response = await callHost('/api/advisor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
    body: JSON.stringify(body),
    signal,
  })
  if (response.status === 404) throw new Error('Restart Meridian to enable advisor passes.')
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not run the advisor pass.')
  return result
}

// Keep recent advisor results in memory for this tab only—never in save.json.
const resultsShelf = new Map()

const badge = (text, mood = '') => `<span class="advTag ${mood}">${esc(text)}</span>`

const COUNT_WORDS = {
  projects: ['project', 'projects'],
  batches: ['batch', 'batches'],
  tasks: ['task', 'tasks'],
  pulls: ['pull request', 'pull requests'],
  files: ['file', 'files'],
  criteria: ['finish-line item', 'finish-line items'],
  completions: ['completion', 'completions'],
  inquiries: ['inquiry', 'inquiries'],
  roadmapChars: ['roadmap char', 'roadmap chars'],
}

export function previewView(preview, { selectableProjects = [], chosenProjects = new Set(), includeNotes = false, canIncludeNotes = false, busy = false, error = '' } = {}) {
  const counts = Object.entries(preview?.counts || {})
    .filter(([, n]) => typeof n === 'number')
    .map(([k, n]) => {
      const words = COUNT_WORDS[k]
      return words ? count(n, words[0], words[1]) : `${n} ${k.replace(/([A-Z])/g, ' $1').toLowerCase()}`
    })
    .join(' · ')
  const omitted = Object.entries(preview?.omitted || {})
    .filter(([, n]) => typeof n === 'number' && n > 0)
    .map(([k, n]) => {
      const words = COUNT_WORDS[k]
      return `${words ? count(n, words[0], words[1]) : `${n} ${k}`} omitted for size`
    })
    .join(' · ')
  const scopeLine = [counts || 'Ready', omitted, preview?.estimatedTokens ? `~${preview.estimatedTokens.toLocaleString('en')} tokens` : '']
    .filter(Boolean)
    .join(' · ')
  const projPicker = selectableProjects.length > 1
    ? `<div class="advScope"><strong>Projects included</strong><div class="advChecks">${selectableProjects
        .map(
          (p) =>
            `<label><input type="checkbox" data-adv-project="${esc(p.id)}" ${chosenProjects.has(p.id) ? 'checked' : ''} ${busy ? 'disabled' : ''}> <span>${esc(p.name)}</span></label>`,
        )
        .join('')}</div></div>`
    : ''
  const notesToggle = canIncludeNotes
    ? `<label class="advNotesOpt"><input type="checkbox" data-adv-notes ${includeNotes ? 'checked' : ''} ${busy ? 'disabled' : ''}> <span>Include Athenaeum inquiry titles &amp; tags (raw note prose is never sent)</span></label>`
    : ''
  const runLabel = busy
    ? 'Running read-only pass…'
    : preview?.backend?.offline
      ? 'Run offline practice pass'
      : `Run with ${preview?.backend?.name || 'advisor'}`
  const missing = preview?.backend?.state === 'missing'
  const signedOut = preview?.backend?.state === 'signed_out'
  const unavailable = missing || signedOut
  const setupCmd = signedOut
    ? preview?.backend?.setup?.loginCommand || ''
    : missing
      ? preview?.backend?.setup?.installCommand || ''
      : ''
  const unavailableMsg = signedOut
    ? `<p class="caution">${esc(preview?.backend?.name || 'The selected CLI')} is not signed in.${setupCmd ? ` Run <code>${esc(setupCmd)}</code> in a terminal, then try again.` : ' Sign in or pick another agent in Settings → Agents.'}</p>`
    : missing
      ? `<p class="caution">${esc(preview?.backend?.name || 'The selected CLI')} is not installed.${setupCmd ? ` Run <code>${esc(setupCmd)}</code> in a terminal, or pick another agent in Settings → Agents.` : ' Pick another agent in Settings → Agents.'}</p>`
      : ''
  const noSelection = selectableProjects.length > 0 && chosenProjects.size === 0
  return `<div class="advPreview">
    <p class="advLead">${esc(preview?.description || '')}</p>
    ${projPicker}
    ${notesToggle}
    <div class="advMeta">
      <div><strong>Agent</strong><span>${esc(preview?.backend?.name || 'Practice advisor')}${preview?.backend?.model ? ` · <code>${esc(preview.backend.model)}</code>` : ''}</span></div>
      <div><strong>Scope</strong><span>${esc(scopeLine)}</span></div>
    </div>
    <p class="advCost">${esc(preview?.costNote || '')}</p>
    <details class="extras"><summary>What is sent and what stays out</summary>
      <div class="advSplit">
        <div><h4>Sent</h4><ul>${(preview?.fields || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>
        <div><h4>Kept out</h4><ul>${(preview?.excluded || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>
      </div>
    </details>
    ${error ? `<p class="caution" role="alert">${esc(error)}</p>` : ''}
    ${unavailableMsg}
    <div class="row advActions">
      <button type="button" class="gold" data-adv="run" ${busy || unavailable || noSelection ? 'disabled' : ''}>${i('compass', 16)}${esc(runLabel)}</button>
      ${button('settings', 'Change agent in Settings', 'text', 'agents/advisorOptions')}
    </div>
  </div>`
}

export function resultView(lens, data, { game, tasks, projectName, short, canPlan = null, dismissed = new Set(), canUseChronicle = false }) {
  const r = data?.result || {}
  const header = `<div class="advHead">
    <div><p class="advSummary">${esc(r.summary || '')}</p>
    <small class="subtle">Read-only · ${esc(data?.backend?.name || '')}${data?.backend?.model ? ' · ' + esc(data.backend.model) : ''}</small></div>
    <button type="button" class="small" data-adv="again">Run again</button>
  </div>`

  const readyToPlan = (t) =>
    canPlan
      ? canPlan(t)
      : !!t && !t.missing && !t.archived && ['todo', 'doing'].includes(t.status) && !game.plan.includes(t.id) && !game.envoys?.[t.id]

  const taskAction = (tid) => {
    const t = tasks.get(tid)
    if (!t) return '<span class="subtle">No longer in open tasks</span>'
    const open = button('task', 'Open task', 'text', t.id)
    if (game.plan.includes(t.id)) return badge('In today’s plan', 'good') + open
    if (game.plan.length >= 3) return badge('Plan full', '') + open
    if (!readyToPlan(t)) return badge('Not ready', 'warn') + open
    return `<button type="button" class="small" data-adv-plan="${esc(t.id)}">${i('plus', 14)}Add to turn</button>` + open
  }

  if (lens === 'next') {
    const picks = (r.picks || []).filter((p) => !dismissed.has(`pick:${p.kind}:${p.id}`))
    const themes = (r.themes || []).filter((th, idx) => !dismissed.has(`theme:${idx}:${th.title}`))
    const picksHtml = picks.length
      ? `<h3>Suggested next steps</h3><div class="advList">${picks
          .map((p) => {
            if (p.kind === 'batch') {
              const b = findBatch(game, p.id)
              const label = b
                ? `${projectName(b.project)} · ${count(b.prs.length, 'merged PR')}`
                : `${projectName(p.project)} · Merged batch`
              const act = b
                ? button('desk', b.status === 'open' ? 'Judge batch' : 'Open batch', 'gold', batchDeskId(b.id))
                : '<span class="subtle">Batch not open</span>'
              return `<article class="advCard"><div class="advCardTop"><strong>${esc(label)}</strong>${badge('Merged batch', 'warn')}<button type="button" class="text" data-adv-dismiss="pick:batch:${esc(p.id)}">Dismiss</button></div><p>${esc(p.reason)}</p><div class="row">${act}</div></article>`
            }
            const t = tasks.get(p.id)
            const title = t ? short(t) : p.id
            const rel = p.relation === 'dependency' ? badge('Known dependency', 'good') : badge('Suggested', '')
            return `<article class="advCard"><div class="advCardTop"><strong>${esc(title)}</strong><small>${esc(projectName(p.project))}</small>${rel}<button type="button" class="text" data-adv-dismiss="pick:task:${esc(p.id)}">Dismiss</button></div><p>${esc(p.reason)}</p><div class="row">${taskAction(p.id)}</div></article>`
          })
          .join('')}</div>`
      : '<p class="subtle">No specific next-step picks met the bar right now.</p>'

    const themesHtml = themes.length
      ? `<h3>Cross-project themes</h3><div class="advList">${themes
          .map((th, idx) => {
            const rel = th.relation === 'dependency' ? badge('Known dependency', 'good') : badge('Suggested connection', '')
            const cited = th.taskIds
              .map((tid) => {
                const t = tasks.get(tid)
                return `<li><span><strong>${esc(t ? short(t) : tid)}</strong> <small>${esc(t ? projectName(t.project) : '')}</small></span><span class="advRowActs">${taskAction(tid)}</span></li>`
              })
              .join('')
            return `<article class="advCard"><div class="advCardTop"><strong>${esc(th.title)}</strong>${rel}<button type="button" class="text" data-adv-dismiss="theme:${idx}:${esc(th.title)}">Dismiss</button></div>${th.outcome ? `<p>${esc(th.outcome)}</p>` : ''}${th.why ? `<p class="subtle">${esc(th.why)}</p>` : ''}<ul class="advCited">${cited}</ul></article>`
          })
          .join('')}</div>`
      : ''
    return header + picksHtml + themesHtml
  }

  if (lens === 'batch') {
    const mood = r.riskLevel === 'high' ? 'bad' : r.riskLevel === 'low' ? 'good' : 'warn'
    const criteria = (r.criteria || []).length
      ? `<h3>Finish-line check</h3><ul class="advCited">${r.criteria
          .map((c) => {
            const cm = c.status === 'covered' ? 'good' : c.status === 'missing' ? 'bad' : 'warn'
            return `<li><div><strong>${esc(c.text)}</strong>${c.where ? ` <code>${esc(c.where)}</code>` : ''}${c.note ? `<small class="advBlock">${esc(c.note)}</small>` : ''}</div>${badge(c.status, cm)}</li>`
          })
          .join('')}</ul>`
      : ''
    const watch = (r.watchOut || []).length
      ? `<h3>Double-check these files</h3><ul class="advCited">${r.watchOut
          .map((w) => `<li><div><code>${esc(w.path)}</code><small class="advBlock">${esc(w.note)}</small></div></li>`)
          .join('')}</ul>`
      : ''
    const question = r.question
      ? `<div class="advQuestion"><strong>Question to verify before your verdict</strong><p>${esc(r.question)}</p></div>`
      : ''
    return `${header}<div class="advRisk">${badge(`Risk: ${r.riskLevel || 'medium'}`, mood)}<span>${esc(r.riskWhy || '')}</span></div>${question}${criteria}${watch}`
  }

  if (lens === 'dispatch') {
    const laneWord = { build: 'Build', scout: 'Scout first', self: 'Keep for you', wait: 'Wait' }
    const rows = (r.adjustments || []).length
      ? `<div class="advList">${r.adjustments
          .map((a) => {
            const t = tasks.get(a.taskId)
            const waits = a.waitsOnTaskId ? tasks.get(a.waitsOnTaskId) : null
            return `<article class="advCard"><div class="advCardTop"><strong>${esc(t ? short(t) : a.taskId)}</strong><small>${esc(projectName(a.project))}</small>${badge(laneWord[a.suggestedLane] || a.suggestedLane, a.suggestedLane === 'build' ? 'good' : 'warn')}</div><p>${esc(a.why)}</p>${waits ? `<p class="subtle">Likely waits on: ${esc(short(waits))}</p>` : ''}<div class="row">${t ? button('task', 'Open task', 'text', t.id) : ''}</div></article>`
          })
          .join('')}</div>`
      : '<p class="subtle">No dispatch adjustments flagged—the current lanes look clean.</p>'
    return header + rows
  }

  if (lens === 'roadmap') {
    const labels = {
      goal: 'Where is it going?',
      next: 'What comes next?',
      proof: 'How will you know it worked?',
      later: 'What can wait?',
      work: 'Which open work leads there?',
    }
    const answers = Object.entries(labels)
      .filter(([k]) => r.answers?.[k])
      .map(([k, q]) => `<li><div><strong>${esc(q)}</strong><small class="advBlock">${esc(r.answers[k])}</small></div></li>`)
      .join('')
    const drift = (r.drift || []).length
      ? `<h3>Drift &amp; gaps</h3><ul class="advCited">${r.drift
          .map((d) => `<li><span>${esc(d.note)}</span>${badge(d.kind, d.kind === 'aligned' ? 'good' : d.kind === 'drift' ? 'warn' : 'bad')}</li>`)
          .join('')}</ul>`
      : ''
    const stale = (r.staleTasks || []).length
      ? `<h3>Tasks to re-check against roadmap</h3><ul class="advCited">${r.staleTasks
          .map((s) => {
            const t = tasks.get(s.taskId)
            return `<li><div><strong>${esc(t ? short(t) : s.taskId)}</strong><small class="advBlock">${esc(s.why)}</small></div>${t ? button('task', 'Open task', 'text', t.id) : ''}</li>`
          })
          .join('')}</ul>`
      : ''
    return `${header}${answers ? `<h3>What the roadmap says</h3><ul class="advCited">${answers}</ul>` : ''}${drift}${stale}<p class="subtle">Your verdict on the roadmap still outranks any scan or advisor pass.</p>`
  }

  if (lens === 'reflect') {
    const draft = r.chronicleDraft
      ? `<div class="advDraft"><h3>Suggested Chronicle entry</h3><p>${esc(r.chronicleDraft)}</p><div class="row">${canUseChronicle ? '<button type="button" class="gold" data-adv="use-draft">Use in Chronicle</button>' : '<button type="button" class="secondary" data-adv="copy-draft">Copy entry</button>'}</div></div>`
      : ''
    const patterns = (r.patterns || []).length
      ? `<h3>Patterns from the last 7 days</h3><div class="advList">${r.patterns
          .map((p) => `<article class="advCard"><div class="advCardTop"><strong>${esc(p.title)}</strong>${p.project ? `<small>${esc(projectName(p.project))}</small>` : ''}</div><p>${esc(p.detail)}</p></article>`)
          .join('')}</div>`
      : ''
    return header + draft + patterns
  }

  // connect
  const campaigns = (r.campaigns || []).length
    ? `<h3>Candidate Campaigns</h3><div class="advList">${r.campaigns
        .map((c) => {
          const cited = c.taskIds
            .map((tid) => {
              const t = tasks.get(tid)
              return `<li><span><strong>${esc(t ? short(t) : tid)}</strong> <small>${esc(t ? projectName(t.project) : '')}</small></span><span class="advRowActs">${taskAction(tid)}</span></li>`
            })
            .join('')
          return `<article class="advCard"><div class="advCardTop"><strong>${esc(c.name)}</strong>${badge(count(c.taskIds.length, 'task'), '')}</div>${c.goal ? `<p>${esc(c.goal)}</p>` : ''}<p class="subtle">${esc(c.why)}</p><ul class="advCited">${cited}</ul></article>`
        })
        .join('')}</div>`
    : '<p class="subtle">No strong new campaign groupings stood out.</p>'
  const noteLinks = (r.noteLinks || []).length
    ? `<h3>Athenaeum note connections</h3><div class="advList">${r.noteLinks
        .map(
          (n) =>
            `<article class="advCard"><div class="advCardTop"><strong>${esc(n.inquiryTitle || n.inquiryId)}</strong><small>→ ${esc(projectName(n.project))}</small>${badge('Note link', 'good')}</div><p>${esc(n.why)}</p><div class="row">${button('city', 'Open city', 'text', n.project)}</div></article>`,
        )
        .join('')}</div>`
    : ''
  return header + campaigns + noteLinks
}

export function restoreApprovedScope(selectable, cached) {
  const validIds = new Set(selectable.map((p) => p.id))
  if (cached && Array.isArray(cached.chosen)) {
    return {
      chosen: new Set(cached.chosen.filter((id) => validIds.has(id))),
      includeNotes: cached.includeNotes === true,
    }
  }
  return { chosen: new Set(validIds), includeNotes: false }
}

export function openAdvisorModal({
  page,
  lens,
  game,
  tasks,
  projects,
  context = {},
  projectName,
  short,
  canPlan,
  stacked,
  canUseChronicle = false,
  onPlan,
  onUseChronicle,
  notify,
}) {
  const meta = LENS_META[lens] || { label: 'Advisor pass', kicker: 'Read-only advisor' }
  const shelfKey = `${lens}:${context.project || ''}:${(context.pulls || []).join(',')}`
  const multiProject = ['next', 'dispatch', 'connect'].includes(lens)
  const selectable = multiProject
    ? [...projects.values()]
        .filter((p) => !p.estate && !p.watchport)
        .map((p) => ({ id: p.id, name: projectName(p.id) }))
        .sort((a, b) => a.name.localeCompare(b.name))
    : []
  const cached = resultsShelf.get(shelfKey) || null
  const restored = restoreApprovedScope(selectable, cached)
  const chosen = restored.chosen
  const dismissed = new Set()
  let includeNotes = restored.includeNotes
  let preview = null
  let result = cached?.result || null
  let busy = false
  let error = ''
  let closed = false
  let showScope = !result
  const stop = new AbortController()

  page(
    meta.label,
    '<div class="advBody" tabindex="-1"><p class="hush">Preparing scope preview…</p></div>',
    'wide advisorModal',
    meta.kicker,
    `${stacked ? ib('back', 'left', 'Back') : ''}<div><div class="kicker">${esc(meta.kicker)}</div><h1 id="heading">${esc(meta.label)}</h1></div>${ib('close', 'cross', 'Close')}`,
  )

  const root = document.querySelector('.advBody').parentElement
  const body = () => root.querySelector('.advBody')

  const reqPayload = (action) => ({
    action,
    lens,
    backend: game.advisor?.backend || 'practice',
    model: game.advisor?.model || '',
    ...context,
    ...(multiProject ? { projects: [...chosen] } : {}),
    ...(lens === 'connect' ? { includeNotes } : {}),
  })

  function paint() {
    if (closed || !body()) return
    const within = root.contains(document.activeElement)
    const html =
      !showScope && result
        ? resultView(lens, result, { game, tasks, projectName, short, canPlan, dismissed, canUseChronicle }) +
          '<div class="row advFootLinks"><button type="button" class="text" data-adv="scope">Inspect or change scope</button></div>'
        : preview
          ? previewView(preview, {
              selectableProjects: selectable,
              chosenProjects: chosen,
              includeNotes,
              canIncludeNotes: lens === 'connect',
              busy,
              error,
            })
          : error
            ? `<p class="caution" role="alert">${esc(error)}</p><div class="row"><button type="button" class="gold" data-adv="reload">${i('repeat', 16)}Try again</button></div>`
            : '<p class="hush">Preparing scope preview…</p>'
    morphChildren(body(), html)
    if (within && !root.contains(document.activeElement)) body().focus({ preventScroll: true })
  }

  async function loadPreview() {
    error = ''
    if (multiProject && selectable.length && !chosen.size) {
      preview ||= {
        description: meta.label,
        backend: { id: game.advisor?.backend || 'practice', name: game.advisor?.backend || 'Practice advisor' },
        counts: {},
        fields: [],
        excluded: [],
      }
      error = 'Select at least one project first.'
      return paint()
    }
    try {
      preview = await advisorRequest(reqPayload('preview'), stop.signal)
    } catch (err) {
      if (closed) return
      error = err.message
    }
    paint()
  }

  async function runPass() {
    if (busy) return
    if (multiProject && !chosen.size) {
      error = 'Select at least one project first.'
      return paint()
    }
    busy = true
    error = ''
    paint()
    try {
      result = await advisorRequest(reqPayload('run'), stop.signal)
      resultsShelf.set(shelfKey, { result, chosen: [...chosen], includeNotes })
      showScope = false
    } catch (err) {
      if (closed) return
      error = err.message
      showScope = true
    } finally {
      busy = false
      paint()
    }
  }

  root.onclick = async (event) => {
    const dismiss = event.target.closest('[data-adv-dismiss]')
    if (dismiss) {
      dismissed.add(dismiss.dataset.advDismiss)
      return paint()
    }
    const planBtn = event.target.closest('[data-adv-plan]')
    if (planBtn) {
      onPlan?.(planBtn.dataset.advPlan)
      return paint()
    }
    const act = event.target.closest('[data-adv]')?.dataset.adv
    if (!act) return
    if (act === 'run') runPass()
    else if (act === 'again' || act === 'scope' || act === 'reload') {
      showScope = true
      loadPreview()
    } else if (act === 'use-draft' && result?.result?.chronicleDraft) {
      onUseChronicle?.(result.result.chronicleDraft)
    } else if (act === 'copy-draft' && result?.result?.chronicleDraft) {
      try {
        await navigator.clipboard.writeText(result.result.chronicleDraft)
        notify?.('Chronicle draft copied')
      } catch {
        notify?.('Could not copy to clipboard')
      }
    }
  }

  root.onchange = (event) => {
    const proj = event.target.dataset.advProject
    if (proj) {
      chosen[event.target.checked ? 'add' : 'delete'](proj)
      return loadPreview()
    }
    if (event.target.hasAttribute('data-adv-notes')) {
      includeNotes = event.target.checked
      return loadPreview()
    }
  }

  paint()
  body()?.focus({ preventScroll: true })
  loadPreview()
  return () => {
    closed = true
    stop.abort()
    root.onclick = root.onchange = null
  }
}
