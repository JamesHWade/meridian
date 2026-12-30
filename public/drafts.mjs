// Briefs that an agent writes after reading the project. The server runs the
// agent and holds the drafts in memory. This keeps track of them for the page,
// decides which ones to ask for ahead of time, and draws what they say.
import { callHost } from './host.mjs'
import { answersText } from './brief.mjs'
import { esc } from './dom.mjs'
import { icon } from './icons.mjs'

const MODEL_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/
export const MODELS = [
  ['opus', 'Claude Opus'],
  ['sonnet', 'Claude Sonnet'],
  ['haiku', 'Claude Haiku'],
]
export const modelName = (id) => MODELS.find(([m]) => m === id)?.[1] || id
const family = (id) => MODELS.find(([m]) => id.includes(m))?.[0] || id

// A save without this setting has never asked for a draft, so nothing starts by
// itself and the first request explains what will happen.
export function tidyDrafter(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const model = typeof raw.model === 'string' ? raw.model.trim() : ''
  return { when: raw.when === 'morning' ? 'morning' : 'asked', model: MODEL_RE.test(model) ? model : MODELS[0][0] }
}
export const validModel = (id) => MODEL_RE.test(id)

export async function draftRequest(action, fields = {}) {
  const response = await callHost('/api/drafts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
    body: JSON.stringify({ action, ...fields }),
  })
  if (response.status === 404) throw new Error('Restart Meridian to draft briefs.')
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not draft this brief.')
  return result
}

const busy = (row) => row?.state === 'waiting' || row?.state === 'reading'

// `ask` calls the server and `changed` runs when there is something new to show.
export function createDrafts({ ask, changed, every = 2000, settle = 3000 }) {
  let rows = new Map(),
    left = 0,
    known = false,
    polling,
    ahead
  // Answers and choices belong to one draft, so they go when it does.
  const mine = new Map()
  // Asking again by itself for a draft that failed would only fail again.
  const tried = new Set()

  // Every draft has its own mark, so a new one never inherits old answers.
  const mark = (row) => JSON.stringify([row.key, row.model, row.prompt, row.questions])
  function own(row) {
    const kept = mine.get(row.task)
    if (kept?.mark === mark(row)) return kept
    const fresh = { mark: mark(row), answers: [], plain: false }
    mine.set(row.task, fresh)
    return fresh
  }

  // What this task's draft can offer now: none, waiting, reading, ready, plain
  // (the player went back), enough (nothing to add), stale or failed.
  function get(task, key) {
    const row = rows.get(task)
    if (!row) return { state: 'none' }
    if (row.key !== key) return { ...row, state: 'stale' }
    if (row.state !== 'ready') return row
    const { answers, plain, mark: id } = own(row)
    return { ...row, id, answers, state: !row.prompt ? 'enough' : plain ? 'plain' : 'ready' }
  }

  function take(reply) {
    const before = JSON.stringify([...rows.values()].map(({ seconds, ...row }) => row))
    if (reply.drafts) {
      const failures = [...rows.values()].filter((row) => row.local && !reply.drafts.some((d) => d.task === row.task))
      rows = new Map([...failures, ...reply.drafts].map((row) => [row.task, row]))
    }
    if (reply.draft) rows.set(reply.draft.task, reply.draft)
    if (Number.isInteger(reply.left)) left = reply.left
    known = true
    clearTimeout(polling)
    if ([...rows.values()].some(busy)) polling = setTimeout(pull, every)
    if (JSON.stringify([...rows.values()].map(({ seconds, ...row }) => row)) !== before) changed()
  }
  async function pull() {
    try {
      take(await ask('list'))
    } catch {
      // The server may be restarting. Look again while something was under way.
      clearTimeout(polling)
      if ([...rows.values()].some(busy)) polling = setTimeout(pull, every * 5)
    }
  }

  async function start(job, automatic = false) {
    tried.add(job.task + job.key)
    // Show it at once. The server's answer replaces this row.
    if (!automatic) {
      rows.set(job.task, { task: job.task, key: job.key, model: job.model, state: 'waiting' })
      changed()
    }
    try {
      take(await ask('start', { ...job, automatic }))
    } catch (err) {
      // Reaching the daily limit isn't a failure. The row just stays undrafted.
      if (automatic) return void pull()
      rows.set(job.task, { task: job.task, key: job.key, model: job.model, state: 'failed', error: err.message, local: true })
      changed()
    }
  }
  async function stop(task) {
    if (!rows.delete(task)) return
    changed()
    await ask('stop', { task }).then(take, () => {})
  }

  // Prepare today's list in the background. It waits a moment, so swapping
  // through several tasks only drafts the one the player settles on.
  function prepare(jobs) {
    clearTimeout(ahead)
    ahead = setTimeout(async () => {
      if (!known) await pull()
      // Ask last, because the player can change their mind while this waits.
      const wanted = known && jobs()
      if (!wanted) return
      for (const row of rows.values())
        if (row.automatic && busy(row) && !wanted.some((job) => job.task === row.task)) stop(row.task)
      for (const job of wanted) {
        if (left < 1) break
        if (rows.get(job.task)?.key === job.key || tried.has(job.task + job.key)) continue
        await start(job, true)
      }
    }, settle)
  }

  return {
    get, pull, start, stop, prepare,
    answer(task, key, n, text) {
      const draft = get(task, key)
      if (draft.state === 'ready') own(rows.get(task)).answers[n] = text
    },
    plain(task, key, on) {
      if (get(task, key).state !== 'none' && rows.get(task).state === 'ready') own(rows.get(task)).plain = on
    },
  }
}

// Put a new brief where the old one was. The player may have added a skill or a
// line around it, and those stay. If they rewrote the brief itself, only the
// answers can still change. Anything else is null, and the player is asked.
export function refit(value, was, next) {
  if (was.text === next.text) return value
  if (value.includes(was.text)) return value.replace(was.text, () => next.text)
  if (was.id && was.id === next.id && was.answers && value.includes(was.answers))
    return value.replace(was.answers, () => next.answers)
  return null
}
// The parts of a brief that `refit` needs to find it again.
export const fitted = (text, draft) => ({
  text,
  id: draft?.state === 'ready' ? draft.id : '',
  answers: draft?.state === 'ready' ? answersText(draft) : '',
})

// Drawing again can remove the button that was just pressed. Stay in the same
// panel then, so the keyboard keeps its place.
export function keepPlace(box, draw) {
  const focused = globalThis.document?.activeElement
  const inside = focused && box.contains?.(focused) && focused.closest('.draftPanel, .draftAsk, [data-draft]')
  draw()
  if (inside && !box.contains(document.activeElement))
    box.querySelector('.draftAsk input, .draftPanel input, .draftPanel button, [data-draft]')?.focus({ preventScroll: true })
}

const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
const took = ({ seconds }) => (seconds >= 90 ? count(Math.round(seconds / 60), 'minute') : count(seconds, 'second'))
const spent = ({ cost }) =>
  !Number.isFinite(cost) ? '' : cost >= 0.995 ? `about $${cost.toFixed(2)}` : cost >= 0.01 ? `about ${Math.round(cost * 100)}¢` : 'under 1¢'
const open = (draft) => draft.questions.filter((_, n) => !(draft.answers[n] || '').trim()).length

// One or two words for a row in Morning dispatch.
export function draftNote(draft) {
  if (busy(draft)) return 'Drafting…'
  if (draft.state === 'ready') return open(draft) ? count(open(draft), 'question') : 'Drafted'
  if (draft.state === 'failed') return 'Not drafted'
  return ''
}

const act = (name, label, cls, task) =>
  `<button type="button" class="${cls}" data-draft="${name}" data-for="${esc(task)}">${label}</button>`
export function modelPicker(model, { task = '', label = 'Model' } = {}) {
  const list = MODELS.some(([id]) => id === model) ? MODELS : [...MODELS, [model, model]]
  return `<select data-draft-model data-for="${esc(task)}" aria-label="${esc(label)}">${list
    .map(([id, name]) => `<option value="${esc(id)}" ${id === model ? 'selected' : ''}>${esc(name)}</option>`)
    .join('')}</select>`
}

// One button for every build on the page that has no draft yet.
export const draftOffer = (n, model) =>
  `<button type="button" class="text" data-draft="start" data-for="*" title="${esc(modelName(model))} writes ${n === 1 ? 'it' : 'them'}">${icon('scroll', 16)}Draft ${count(n, 'brief')}</button>`

// The first request says what a drafter does before it does anything.
export function draftConsent({ task, model, place, daily = false, many = 1 }) {
  return `<div data-key="draftAsk" class="draftAsk" role="group" aria-label="About drafted briefs">
    <p><strong>${esc(modelName(model))} will read ${esc(place)} and write ${many > 1 ? 'these ' + many + ' briefs' : 'this brief'}.</strong>
    It gets ${many > 1 ? 'each whole task and can open files in its' : 'the whole task and can open files in the'} project, apart from ones that usually hold secrets. It can’t change files, run commands or look outside the project. It uses your Claude account and may cost money. Your private notes stay out.</p>
    <label class="draftDaily"><input type="checkbox" data-draft-daily ${daily ? 'checked' : ''}><span>Have Morning dispatch drafted when I open Meridian, so I don’t wait. Up to six a day.</span></label>
    <div class="draftActs">${modelPicker(model, { task })}${act('agree', many > 1 ? 'Write the briefs' : 'Write the brief', 'gold small', task)}${act('no', 'Not now', 'text', task)}</div>
  </div>`
}

// What one draft says, with what the player can do about it.
export function draftPanel(draft, { task, place, model, excerpt = false, clash = '' }) {
  const box = (body, state = '') => `<section data-key="draft" class="draftPanel ${state}" aria-label="Drafted brief">${body}</section>`
  const redo = (label) => modelPicker(model, { task }) + act('start', label, 'secondary small', task)
  const again = (label) => `<div class="draftActs">${redo(label)}</div>`
  if (clash === 'brief')
    return box(`<p>The ${draft.state === 'ready' ? 'draft' : 'standard brief'} is ready, but you changed this one. Your words stay unless you replace them.</p>
      <div class="draftActs">${act('replace', 'Replace mine', 'secondary small', task)}${act('keep', 'Keep mine', 'text', task)}</div>`)
  if (busy(draft))
    return box(`<p role="status">${draft.state === 'waiting' ? 'Getting started…' : `Reading ${esc(place)}…`} Usually about a minute. You can send the standard brief without waiting.</p>
      <div class="draftActs">${act('stop', 'Stop', 'text', task)}</div>`, 'busy')
  if (draft.state === 'none') return box(again('Draft this brief'))
  if (draft.state === 'failed') return box(`<p role="alert">${esc(draft.error)} This is the standard brief.</p>${again('Try again')}`, 'bad')
  if (draft.state === 'stale') return box(`<p>This task changed after it was drafted, so this is the standard brief.</p>${again('Draft again')}`)
  const swapped = draft.ranOn && MODEL_RE.test(draft.ranOn) && family(draft.ranOn) !== family(draft.model)
  const by = `${esc(swapped ? draft.ranOn : modelName(draft.model))} · ${[took(draft), spent(draft)].filter(Boolean).join(' · ')}`
  const list = (title, items) => (items.length ? `<h3>${title}</h3><ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '')
  if (draft.state === 'enough')
    return box(`<p>${icon('check', 15)} The standard brief is good enough. <small>${by}</small></p>${list('Why', draft.choices)}${again('Draft again')}`)
  if (draft.state === 'plain')
    return box(`<p>This is the standard brief. The draft is still here.</p><div class="draftActs">${act('use', 'Use the draft', 'secondary small', task)}</div>`)
  return box(`<p><strong>Drafted</strong> <small>${by}</small></p>
    ${swapped ? `<p>Claude used this model instead of ${esc(modelName(draft.model))}.</p>` : ''}
    ${draft.partial || excerpt ? '<p>The whole issue couldn’t be read, so this comes from Meridian’s excerpt.</p>' : ''}
    ${clash === 'answers' ? '<p role="status">You changed the answers in the brief itself, so edit them there.</p>' : ''}
    ${draft.questions.length ? `<h3>It needs you</h3>${draft.questions
      .map((q, n) => `<label class="draftAnswer"><span>${esc(q)}</span><input type="text" data-key="answer-${n}" data-draft-answer="${n}" data-for="${esc(task)}" maxlength="1000" autocomplete="off" placeholder="Leave blank and the agent stops to ask" value="${esc(draft.answers[n] || '')}"></label>`)
      .join('')}` : ''}
    ${draft.choices.length ? `<details ${draft.questions.length ? '' : 'open'}><summary>It decided ${count(draft.choices.length, 'thing')}</summary><ul>${draft.choices.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
    <div class="draftActs">${act('plain', 'Use the standard brief', 'text', task)}${redo('Draft again')}</div>`)
}

export function draftSettings(raw, backends = null) {
  const saved = tidyDrafter(raw)
  const { when, model } = saved || { when: 'asked', model: MODELS[0][0] }
  const listed = MODELS.some(([id]) => id === model)
  const agent = backends?.find((b) => b.id === 'claude')
  const fix = agent && agent.state !== 'ready' && (agent.state === 'missing' ? ['isn’t installed', agent.setup?.installCommand] : ['isn’t signed in', agent.setup?.loginCommand])
  return `<div class="advisorSetup draftSetup">
    <h3>Drafted briefs</h3>
    <p>Claude can read a project and write the brief for an agent, with the files that matter, what it may change and what it needs to ask you. Everything it opens goes to your Claude account. It only reads, and only inside that project.</p>
    ${fix ? `<p class="caution">Claude Code ${fix[0]}.${fix[1] ? ` Run <code>${esc(fix[1])}</code> in a terminal.` : ''}</p>` : ''}
    <div class="advisorFields">
      <label>When to draft<select data-drafter-when>
        <option value="asked" ${when === 'asked' ? 'selected' : ''}>Only when I ask</option>
        <option value="morning" ${when === 'morning' ? 'selected' : ''}>Ahead of Morning dispatch</option>
      </select></label>
      <label>Model${modelPicker(model)}</label>
      <label>Another model ID (optional)<input type="text" data-drafter-model value="${listed ? '' : esc(model)}" maxlength="128" autocomplete="off" spellcheck="false" placeholder="Same as above"></label>
    </div>
    <p class="subtle">${when === 'morning' ? 'Meridian drafts the day’s builds when you open it, up to six a day. Sending never waits for a draft.' : 'Choose Draft this brief on a task, or Draft briefs in Morning dispatch.'} In our trials each took about a minute. Opus wrote the most detailed briefs, Sonnet cost about a third as much and Haiku about a fiftieth.</p>
  </div>`
}
