// Tasks that an agent drafts for a project with few left. The server runs the
// agent and checks that each quoted line is real. This decides what it hears,
// turns a draft into a task or a filled-in issue page, and draws it all.
//
// Keeping a draft pays nothing. Finishing one asks which pull request did the
// work, so the same work never pays twice.
import { joinPull, pullsOn } from './arrivals.mjs'
import { dayOf } from './calendar.mjs'
import { few } from './dialogue.mjs'
import { button, esc, linkButton } from './dom.mjs'
import { MODELS, modelName, validModel } from './drafts.mjs'
import * as G from './game.mjs'
import { callHost } from './host.mjs'
import { icon as i } from './icons.mjs'
import { count, num, shortDate } from './say.mjs'

export const THIN = 2
const LATELY = 30
const MAX_GONE = 200
const MAX_TITLES = 100

// What the save keeps: whether the player has read what this does, and the
// drafts they turned down or sent to GitHub, so nobody suggests them again.
export function tidyTaskDrafts(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const text = (v, limit) => (typeof v === 'string' ? v.slice(0, limit) : '')
  const gone = (Array.isArray(raw.gone) ? raw.gone : [])
    .filter((g) => g && typeof g === 'object' && typeof g.project === 'string' && typeof g.title === 'string' && g.title)
    .map((g) => ({ id: text(g.id, 100), project: g.project.slice(0, 500), title: text(g.title, 300), how: g.how === 'issue' ? 'issue' : 'dropped' }))
  return {
    agreed: raw.agreed === true,
    ...(validModel(raw.model || '') ? { model: raw.model } : {}),
    gone: gone.slice(-MAX_GONE),
  }
}
const kept = (game) => tidyTaskDrafts(game.taskDrafts) || { agreed: false, gone: [] }
export const agreedTo = (game) => kept(game).agreed
export const fillModel = (game) => kept(game).model || game.drafter?.model || MODELS[0][0]
export function agree(game, model) {
  game.taskDrafts = tidyTaskDrafts({ ...kept(game), agreed: true, model })
}
const goneAs = (game, id) => kept(game).gone.find((g) => g.id === id)
export function setAside(game, project, draft, how) {
  const now = kept(game)
  game.taskDrafts = tidyTaskDrafts({ ...now, gone: [...now.gone.filter((g) => g.id !== draft.id), { id: draft.id, project, title: draft.title, how }] })
}
export function bringBack(game, id) {
  const now = kept(game)
  game.taskDrafts = tidyTaskDrafts({ ...now, gone: now.gone.filter((g) => g.id !== id) })
}
export const forgetDropped = (game) => {
  const now = kept(game)
  game.taskDrafts = tidyTaskDrafts({ ...now, gone: now.gone.filter((g) => g.how !== 'dropped') })
}

// ---------------------------------------------------------------------------
// What the agent hears about a project, and when to offer it.

export const openIn = (tasks, project) =>
  [...tasks.values()].filter((t) => t.project === project && t.source !== 'errand' && t.status !== 'done' && !t.archived && !t.missing)

export function titlesFor(game, tasks, project) {
  const finished = G.earned(game).filter((e) => e.project === project && e.origin !== 'errand').map((e) => e.title)
  const done = [...tasks.values()].filter((t) => t.project === project && t.source !== 'errand' && t.status === 'done').map((t) => t.title)
  const tidy = (titles) => [...new Set(titles.filter(Boolean))].slice(0, MAX_TITLES)
  return {
    open: tidy(openIn(tasks, project).map((t) => t.title)),
    finished: tidy([...finished.slice(0, 50), ...done]),
    dropped: tidy(kept(game).gone.filter((g) => g.project === project).map((g) => g.title).reverse()),
  }
}

// One project to mention in the morning: one the player has worked in lately, the
// emptiest first. `can` leaves out places an agent can't read and work nobody has
// read. `days` is how long ago the player last worked there, or null if unknown.
export function thinnest(ids, { tasks, can, days }) {
  return ids
    .filter(can)
    .map((id) => ({ id, open: openIn(tasks, id).length, days: days(id) }))
    .filter((p) => p.open <= THIN && p.days !== null && p.days <= LATELY)
    .sort((a, b) => a.open - b.open || a.days - b.days || a.id.localeCompare(b.id))[0] || null
}

// Drafts the player hasn't decided on.
const fate = (game, draft) => {
  const task = Object.values(game.copies || {}).find((t) => t.drafted?.id === draft.id)
  return task ? { how: 'kept', task } : goneAs(game, draft.id) || null
}
export const undecided = (game, run) => (run?.state === 'ready' ? run.tasks.filter((d) => !fate(game, d)) : [])

// ---------------------------------------------------------------------------
// What a draft becomes.

const source = (d) => `“${d.quote}” (${d.file})`
export const taskFrom = (draft, { id, project, model, at }) => ({
  id, project, source: 'manual', title: draft.title, status: 'todo', priority: '', due: '', dependency: '',
  blockedBy: [], role: '', requires: '', ref: '', memo: '',
  notes: [draft.why, source(draft)].filter(Boolean).join('\n\n'),
  checklist: draft.done.map((text) => ({ text, done: false })),
  drafted: { id: draft.id, by: model, at, ...(draft.size ? { size: draft.size } : {}) },
})

// GitHub's own page, filled in. The player reads it there and submits it. A line
// from a file that Git doesn't have may be private, so it stays here.
export function issueUrl(repo, draft) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) return ''
  const body = [
    draft.why,
    draft.tracked ? `From \`${draft.file}\`:\n\n> ${draft.quote}` : '',
    draft.done.length ? '## Done when\n\n' + draft.done.map((x) => `- [ ] ${x}`).join('\n') : '',
  ].filter(Boolean).join('\n\n')
  return `https://github.com/${repo}/issues/new?` + new URLSearchParams({ title: draft.title, body })
}

// ---------------------------------------------------------------------------
// Finishing one.

// Pull requests that merged in this city since the draft was kept, newest first.
export const pullsFor = (game, t) =>
  G.earned(game)
    .filter((e) => e.project === t.project)
    .flatMap(pullsOn)
    .filter((pull) => pull.time >= (Number(t.drafted?.at) || 0))
    .sort((a, b) => b.time - a.time)
// It paid before, alone or with a pull request, so finishing it again pays nothing.
const settled = (game, t) => game.history.some((e) => G.credited(e, t))
export const asksWhich = (game, t, project) =>
  !!t?.drafted && t.status !== 'done' && !settled(game, t) && !!(project?.repo || project?.host?.key)

export function finishWith(game, t, id) {
  const pull = pullsFor(game, t).find((p) => p.id === id)
  if (!pull || t.status === 'done' || t.status === 'blocked' || t.archived) return false
  joinPull(game, pull, t)
  G.change(game, t, { status: 'done', finished: pull.time, ...(pull.number ? { mergedPR: pull.number } : {}) })
  if (game.timer?.id === t.id) game.timer = null
  return true
}

// A long list folds its older ones away. Any of them can still be the one.
const SHOWN = 12
export function finishPage(game, t, { place, pay, check }) {
  const pulls = pullsFor(game, t)
  const day = (time) => (dayOf(time) === dayOf() ? 'today' : 'on ' + shortDate(time))
  const since = day(Number(t.drafted.at) || Date.now())
  const paid = ({ receipt, merged }) => {
    const [, other] = receipt.origin === 'pr' ? [] : receipt.task?.match(/(#\d+)$/) || []
    const sum = `${num(receipt.gold || 0)} gold${other ? ' with ' + other : ''}`
    return merged ? `Merged ${day(merged)} · paid ${sum}` : 'Paid ' + sum
  }
  const choices = (some) => `<ul>${some.map((p) => `<li>${button('finish-with', `<strong>${esc(p.title)}</strong><small>${esc(paid(p))}</small>`, 'secondary', t.id + '|' + p.id)}</li>`).join('')}</ul>`
  const [recent, earlier] = [pulls.slice(0, SHOWN), pulls.slice(SHOWN)]
  return `<div class="whichPull">
    <p>${pulls.length
      ? `These merged in ${esc(place)} after you kept this task ${esc(since)}. Each has already paid you, so choosing one finishes the task without paying for the same work twice.`
      : `No pull request of yours has merged in ${esc(place)} since you kept this task ${esc(since)}.`}</p>
    ${pulls.length ? choices(recent) : ''}
    ${earlier.length ? `<details class="extras"><summary>Show ${count(earlier.length, 'earlier pull request')}</summary>${choices(earlier)}</details>` : ''}
    <div class="row">${check ? button('watch', check === 'running' ? 'Checking…' : 'Check again', 'secondary', 'check', '', check === 'running' ? 'disabled' : '') : ''}${button('finish-alone', `It had no pull request${pay ? ` · +${num(pay)} gold` : ''}`, pulls.length ? 'text' : 'gold', t.id)}${button('back', 'Not done yet', 'text')}</div>
  </div>`
}

// ---------------------------------------------------------------------------
// The server.

export async function fillRequest(action, fields = {}) {
  const response = await callHost('/api/task-drafts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Sessions': '1' },
    body: JSON.stringify({ action, ...fields }),
  })
  if (response.status === 404) throw new Error('Restart Meridian to draft tasks.')
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not draft tasks.')
  return result
}

const busy = (run) => run?.state === 'waiting' || run?.state === 'reading'
export function createFills({ ask, changed, every = 1500 }) {
  let runs = new Map(),
    polling
  // What the player has typed over a draft. It goes when the draft does.
  const edits = new Map()
  const plain = () => new Map([...runs].map(([id, { seconds, ...run }]) => [id, JSON.stringify(run)]))
  function look(wait) {
    clearTimeout(polling)
    if ([...runs.values()].some(busy)) polling = setTimeout(pull, wait)
  }
  function take(reply) {
    const before = plain()
    runs = new Map((reply.runs || []).map((run) => [run.project, run]))
    look(every)
    const after = plain()
    const moved = [...new Set([...before.keys(), ...after.keys()])].filter((id) => before.get(id) !== after.get(id))
    if (moved.length) changed(moved)
  }
  async function pull() {
    try {
      take(await ask('list'))
    } catch {
      look(every * 5) // The server may be restarting.
    }
  }
  function get(project) {
    const run = runs.get(project)
    return run && { ...run, tasks: (run.tasks || []).map((d) => ({ ...d, ...edits.get(d.id) })) }
  }
  return {
    get,
    pull,
    draft: (id) => {
      for (const { project } of runs.values()) {
        const draft = get(project).tasks.find((d) => d.id === id)
        if (draft) return { draft, project, run: get(project) }
      }
      return null
    },
    edit: (id, fields) => void edits.set(id, fields),
    async start(job) {
      runs.set(job.project, { project: job.project, model: job.model, state: 'waiting', tasks: [] })
      changed([job.project])
      try {
        take(await ask('start', job))
      } catch (err) {
        runs.set(job.project, { project: job.project, model: job.model, state: 'failed', error: err.message, tasks: [] })
        changed([job.project])
      }
    },
    async stop(project) {
      runs.delete(project)
      changed([project])
      await ask('stop', { project }).then(take, () => {})
    },
  }
}

// ---------------------------------------------------------------------------
// What the player sees.

const Few = (n) => few(n).charAt(0).toUpperCase() + few(n).slice(1)
const picker = (model) => {
  const list = MODELS.some(([id]) => id === model) ? MODELS : [...MODELS, [model, model]]
  return `<label class="fillModel">Model<select data-fill-model>${list.map(([id, name]) => `<option value="${esc(id)}" ${id === model ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></label>`
}

// One line in Plan the day. Nothing is drafted until the player asks.
export function thinLine(thin, place, waiting = 0) {
  if (!thin) return ''
  const [says, label] = waiting
    ? [`${Few(waiting)} drafted ${waiting === 1 ? 'task' : 'tasks'} for ${place} ${waiting === 1 ? 'is' : 'are'} waiting.`, 'Look at them']
    : [thin.open ? `${place} is down to its last ${thin.open === 1 ? 'task' : few(thin.open) + ' tasks'}.` : `${place} has no open tasks.`, 'Draft some' + (thin.open ? ' more' : '')]
  return `<p class="thinLine"><span>${esc(says)}</span> ${button('draft-tasks', label, 'text', thin.id)}</p>`
}

// Undo takes the task away, so it stops once the task has a life of its own.
const untouched = (game, t) => !!t && t.status !== 'done' && !game.changes[t.id] && !game.envoys?.[t.id]
export function undoKeep(game, tasks, draft) {
  const t = fate(game, draft)?.task
  if (!t || !untouched(game, tasks.get(t.id))) return false
  delete game.copies[t.id]
  game.plan = game.plan.filter((id) => id !== t.id)
  return true
}

const card = (game, tasks, draft, { ownRepo, editing }) => {
  const now = fate(game, draft)
  const live = now?.task && tasks.get(now.task.id)
  if (editing) {
    const { title, why, done } = { title: draft.title, why: draft.why, done: draft.done.join('\n'), ...editing }
    return `<li class="fillCard"><form data-form="fill-edit" data-id="${draft.id}">
      <label>Task<input name="title" required maxlength="120" value="${esc(title)}"></label>
      <label>Why<textarea name="why" rows="2" maxlength="300">${esc(why)}</textarea></label>
      <label>Finish line · one per line<textarea name="done" rows="3">${esc(done)}</textarea></label>
      <div class="row"><button type="submit" class="secondary">Save changes</button>${button('fill-edit', 'Cancel', 'text', '', '', `data-from="${draft.id}"`)}</div></form></li>`
  }
  const body = `<h2 tabindex="-1" id="draft-${draft.id}">${esc(draft.title)}</h2>${draft.why ? `<p>${esc(draft.why)}</p>` : ''}`
  if (now)
    return `<li class="fillCard ${now.how}">${body}<div class="row">${
      now.how === 'kept'
        ? `<em>${i('check', 15)}Kept in Meridian</em>${!live || live.archived || ['done', 'blocked'].includes(live.status) ? '' : game.plan.includes(live.id) ? '<em>In today’s plan</em>' : button('fill-plan', 'Add to turn', 'secondary', live.id, 'Add to turn: ' + draft.title)}${live ? button('task', 'Open task', 'text', live.id, 'Open ' + draft.title) : ''}${untouched(game, live) ? button('fill-undo', 'Undo', 'text', draft.id, 'Undo keeping ' + draft.title) : ''}`
        : now.how === 'issue'
          ? `<em>${i('out', 15)}Opened on GitHub</em><small>If you submitted it there, the next refresh brings it here.</small>${button('fill-undo', 'I didn’t submit it', 'text', draft.id, 'I didn’t submit ' + draft.title)}`
          : `<em>Dropped</em>${button('fill-undo', 'Undo', 'text', draft.id, 'Undo dropping ' + draft.title)}`
    }</div></li>`
  const href = ownRepo ? issueUrl(ownRepo, draft) : ''
  return `<li class="fillCard">${body}
    <blockquote>“${esc(draft.quote)}”<cite>${esc(draft.file)}</cite></blockquote>
    ${draft.done.length > 1 ? `<div><b>Done when</b><ul>${draft.done.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : draft.done.length ? `<p><b>Done when:</b> ${esc(draft.done[0])}</p>` : ''}
    ${draft.size ? `<small>About ${esc(draft.size)}</small>` : ''}
    ${href && !draft.tracked ? '<small>Git doesn’t have this file, so an issue leaves the quote out.</small>' : ''}
    <div class="row">${button('fill-keep', 'Keep in Meridian', 'secondary', draft.id, 'Keep in Meridian: ' + draft.title)}${href ? linkButton(href, 'Open as a GitHub issue', 'secondary', { title: 'Open as a GitHub issue: ' + draft.title }).replace('<a ', `<a data-fill-issue="${draft.id}" `) : ''}${button('fill-edit', 'Edit', 'text', draft.id, 'Edit ' + draft.title)}${button('fill-drop', 'Drop', 'text', draft.id, 'Drop ' + draft.title)}</div></li>`
}

export function fillPage(run, { game, tasks, project, place, ownRepo = '', model, editing = {}, answer = '', unread = '' }) {
  const who = esc(modelName(run?.model || model))
  const warning = unread ? `<p class="caution">${esc(unread)}</p>` : ''
  if (!run && !agreedTo(game))
    return `<div class="fill"><p><strong>${esc(modelName(model))} will read ${esc(place)} and suggest up to three tasks.</strong> It can open files in the project, apart from ones that usually hold secrets. It can’t change files, run commands or look outside the project. It also gets the titles of this project’s open, finished and dropped tasks. It uses your Claude account and may cost money.</p>${warning}
      ${picker(model)}<div class="row">${button('fill-go', 'Draft tasks', 'gold', project)}${button('back', 'Not now', 'text')}</div></div>`
  const again = (label, cls = 'secondary') => `${warning}<div class="row again">${picker(model)}${button('fill-go', label, cls, project)}${button('new', 'New task', 'text', project)}</div>`
  if (!run) return `<div class="fill"><p>Claude reads ${esc(place)} and suggests up to three tasks its own files ask for.</p>${again('Draft tasks', 'gold')}</div>`
  if (busy(run))
    return `<div class="fill"><p class="reading" role="status">${run.state === 'waiting' ? 'Getting started…' : `Reading ${esc(place)}…`} Usually under a minute. You can close this and come back.</p><div class="row">${button('fill-stop', 'Stop', 'text', project)}</div></div>`
  if (run.state === 'failed') return `<div class="fill"><p class="caution" role="alert">${esc(run.error)}</p>${again('Try again')}</div>`
  const spent = Number.isFinite(run.cost) ? ` · would cost about ${run.cost >= 0.995 ? '$' + run.cost.toFixed(2) : Math.max(1, Math.round(run.cost * 100)) + '¢'} at API prices` : ''
  const by = `<p class="subtle">${who} · ${count(run.seconds || 0, 'second')}${spent}${run.leftOut ? ` · ${few(run.leftOut)} left out because ${run.leftOut === 1 ? 'it was a repeat or its' : 'they were repeats or their'} quote wasn’t in the file` : ''}</p>`
  if (!run.tasks.length && run.question)
    return `<div class="fill"><p>${esc(place)}’s files don’t say enough to go on.</p>
      <label>${esc(run.question)}<textarea data-fill-answer rows="3" maxlength="500">${esc(answer)}</textarea></label>${warning}
      <div class="row again">${picker(model)}${button('fill-go', 'Answer and try again', 'secondary', project)}${button('new', 'New task', 'text', project)}</div>${by}</div>`
  if (!run.tasks.length) return `<div class="fill"><p>${esc(place)}’s files don’t ask for anything more.</p>${again('Draft again')}${by}</div>`
  const left = undecided(game, run).length
  return `<div class="fill"><p>${who} read ${esc(place)} and found ${few(run.tasks.length)} ${run.tasks.length === 1 ? 'thing' : 'things'} its own files ask for. ${left ? 'Keep what you want. Nothing is created until you do.' : 'You’ve decided on all of them.'}</p>
    <ul class="fillCards">${run.tasks.map((d) => card(game, tasks, d, { ownRepo, editing: editing[d.id] })).join('')}</ul>
    ${run.question ? `<p class="subtle">${who} also asked: ${esc(run.question)}</p>` : ''}${by}${left ? '' : again('Draft more')}</div>`
}

// Settings says how many are remembered, and can forget them.
export function fillSettings(game) {
  const n = kept(game).gone.filter((g) => g.how === 'dropped').length
  return `<div class="advisorSetup"><h3>Drafted tasks</h3>
    <p>When a city has two open tasks or fewer, Claude can read the project and suggest more. Nothing is sent until you press <b>Draft tasks</b> there.</p>
    ${n ? `<p class="subtle">Meridian remembers ${count(n, 'draft')} you dropped, so Claude doesn’t suggest ${n === 1 ? 'it' : 'them'} again. ${button('fill-forget', 'Forget ' + (n === 1 ? 'it' : 'them'), 'text')}</p>` : ''}</div>`
}
