// One question about the last thing left to the player on a task: is it done?
import { draftFromCheck, followUpForm, readFollowUp } from './desk.mjs'
import { button, esc, ib } from './dom.mjs'
import { inline, link, name } from './markup.mjs'
import { answers, boxes, heading, rows } from './question.mjs'
import { ago } from './say.mjs'

const host = (t) => (t.source === 'azure' ? ['work item', 'Azure DevOps'] : ['issue', 'GitHub'])
export const closeIt = (t) => `You can close the ${host(t)[0]} ${t.source === 'azure' ? 'in' : 'on'} ${host(t)[1]}.`

// A half-written follow-up waits here, as a batch's does, until it's saved.
const shelf = new Map()

// Only the newest few help someone remember what was built.
const SHOWN = 3

export const checkCard = (t, left, now = Date.now()) =>
  `<p class="askItem">${inline(left.text)}</p>` +
  rows(
    ['What merged', `<ul>${left.pulls.slice(0, SHOWN).map((p) => `<li>${link(p.url, `#${esc(p.number)}`)} ${name(p.title)}${p.at ? ` <small>${ago(p.at, now)}</small>` : ''}</li>`).join('')}</ul>`],
    ['If it’s done', `Nothing is left. ${closeIt(t)}`],
    ['If it’s off', 'You get a follow-up to read before anything is sent.'],
  ) +
  (left.done.length ? boxes(['Already ticked', left.done.map(inline)]) : '')

export function openCheckDesk({ page, t, left, project, crest, stacked, next = '', tally = '', canSend = false, respond }) {
  const touch = matchMedia('(pointer: coarse)').matches
  let composing = false
  page(
    t.title,
    `<div class="deskBody askBody" tabindex="-1"><section class="deskFinish" aria-label="What’s left">${checkCard(t, left)}</section>
      <p class="askLinks">${button('task', 'Open task', 'text', t.id)}${link(t.url, `Open ${host(t)[0]}`, 'text')}</p></div>
    <div class="deskFoot"></div>`,
    'desk asks',
    '',
    `${stacked ? ib('back', 'left', 'Back') : ''}${crest}<div class="askHead">${heading({ kicker: `${esc(project)} · Left for you`, ask: 'Is this done?', about: name(t.title), tally })}</div>${next ? ib('desk', 'right', 'Next on desk', next) : ''}${ib('close', 'cross', 'Close')}`,
  )
  const root = document.querySelector('.deskBody').parentElement
  const foot = root.querySelector('.deskFoot')
  const key = t.id + '\n' + left.pull
  const draft = () => shelf.get(key) || draftFromCheck({ t, text: left.text, pull: left.pulls[0], projectName: project })

  function paint() {
    foot.classList.toggle('composing', composing)
    root.classList.toggle('writing', composing)
    foot.innerHTML = composing
      ? followUpForm(draft(), project, canSend)
      : ['later', 'off', 'done'].map((key) => `<button type="button" class="${key === 'later' ? 'text askAside' : 'secondary'}" data-desk="${key}"${key === 'later' ? ' title="The desk won’t ask again until more of this task merges. It stays under Yours."' : ''}>${answers[key]}</button>`).join('')
  }
  function compose(open) {
    composing = open
    paint()
    if (!open) return foot.querySelector('[data-desk="off"]').focus()
    // What the player saw is the one thing nobody else can fill in.
    const notes = foot.querySelector('[data-followup="notes"]')
    const at = notes.value.indexOf('What I saw: ') + 'What I saw: '.length
    if (!touch) {
      notes.focus()
      notes.setSelectionRange(at, at)
    }
  }
  function save(sendNow) {
    const { needs, at, ...followUp } = readFollowUp(foot)
    if (!needs) {
      shelf.delete(key)
      return respond('off', { ...followUp, sendNow })
    }
    const line = foot.querySelector('.sendLine span')
    line.textContent = needs
    line.classList.add('due')
    at.focus()
  }
  root.onclick = (event) => {
    const act = event.target.closest('[data-desk]')?.dataset.desk
    if (act === 'done' || act === 'later') respond(act)
    else if (act === 'off') compose(true)
    else if (act === 'cancel-compose') compose(false)
    else if (act === 'save-followup' || act === 'send-followup') save(act === 'send-followup')
  }
  root.oninput = () => {
    const field = (name) => foot.querySelector(`[data-followup="${name}"]`).value
    if (composing) shelf.set(key, { title: field('title'), checklist: field('checklist').split('\n'), notes: field('notes') })
  }
  root.onkeydown = (event) => {
    if (!composing || event.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      compose(false)
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.repeat) {
      event.preventDefault()
      save(canSend)
    }
  }
  paint()
  return () => (root.onclick = root.oninput = root.onkeydown = null)
}
