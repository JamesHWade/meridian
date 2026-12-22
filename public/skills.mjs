// Agent skills for a new session. The choice lives in one line at the end of
// the prompt and nowhere else, so what the player reads is what T3 gets.
import { esc, morphChildren } from './dom.mjs'
import { icon } from './icons.mjs'

export const SKILL_LIMIT = 3

// T3 0.1.17 turns $name into a skill call for Claude Code and for Codex. Claude
// takes the text after the last name as input for the skill, so the line comes
// last and ends with a name.
const NAME = '[A-Za-z0-9][\\w-]*(?::[\\w-]+)*'
const LINE = new RegExp(
  `\\n{0,2}^(?:Stay read-only and use|Use) (?:this skill|these skills): (\\$${NAME}(?:, \\$${NAME}){0,2})[ \\t]*$`,
  'gm',
)
const lineIn = (message) => [...message.matchAll(LINE)].at(-1)

export function chosenIn(message) {
  return [...new Set((lineIn(message)?.[1] || '').match(/[\w:-]+/g))]
}

export function withoutSkills(message) {
  const line = lineIn(message)
  return line ? message.slice(0, line.index) + message.slice(line.index + line[0].length) : message
}

// The full prompt for a brief and the chosen names. `readOnly` is for scouts
// and second opinions, because a skill may otherwise start to change files.
export function withSkills(message, names, readOnly = false) {
  const body = withoutSkills(message)
  if (!names.length) return body
  const use = (readOnly ? 'Stay read-only and use ' : 'Use ') + (names.length > 1 ? 'these skills' : 'this skill')
  return `${body}\n\n${use}: ${names.map((name) => '$' + name).join(', ')}`
}

// T3 starts any installed skill that the text names, wherever the text is from.
export function namedIn(message, installed) {
  const said = new Set([...withoutSkills(message).matchAll(new RegExp(`(?<!\\w)\\$(${NAME})`, 'g'))].map((m) => m[1]))
  return installed.map((skill) => skill.name).filter((name) => said.has(name))
}

const short = (name) => name.split(':').at(-1)
const twins = (a, b) => short(a.name) === short(b.name) && a.description === b.description

// The same skill can have another name with another provider.
export function carry(name, before, installed) {
  if (installed.some((skill) => skill.name === name)) return name
  const old = before.find((skill) => skill.name === name)
  return (old && installed.find((skill) => twins(skill, old))?.name) || ''
}

export function search(installed, query = '') {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const place = (skill) => {
    const name = skill.name.toLowerCase()
    const text = skill.description.toLowerCase()
    if (name === words[0] || short(name) === words[0]) return 0
    return words.reduce((sum, word) => {
      if (short(name).startsWith(word)) return sum + 1
      if (name.includes(word)) return sum + 2
      return text.includes(word) ? sum + 9 : Infinity
    }, 0)
  }
  return installed
    // A plugin often brings a second copy of a skill the player already has.
    .filter((skill) => query.includes(':') || skill.source !== 'plugin' ||
      !installed.some((other) => other.source !== 'plugin' && twins(skill, other)))
    .map((skill) => ({ skill, at: place(skill) }))
    .filter(({ at }) => at < Infinity)
    .sort((a, b) => a.at - b.at)
    .map(({ skill }) => skill)
}

// One rule per kind of work. Each needs clear words in the task and a skill
// made for exactly that work, or it stays silent.
const feature = /^(add|allow|build|create|design|document|explain|improve|let|make|show|support|test|update|warn|write)\b/i
const symptom = /\b(crash(es|ed|ing)?|segfaults?|regression|throws|breaks|broken|fails|hangs|wrong (result|answer|output)s?)\b/i
const chore = /\b(typos?|docs?|documentation|spelling|links?|lint(ing)?|format(ting)?|styles?|styling)\b/i
const report = /\b(steps to reproduce|to reproduce:|reprex|traceback \(most recent)/i
const rules = [
  {
    fits: ({ mode }) => mode === 'review',
    skills: ['code-review', 'critical-code-reviewer'],
    why: 'this session reviews a change',
  },
  {
    fits: ({ mode, title, notes }) =>
      mode === 'build' && !feature.test(title) && !chore.test(title) &&
      (/^(\W*bug\b|fix\b)/i.test(title) || symptom.test(title) || report.test(notes)),
    skills: ['diagnosing-bugs', 'systematic-debugging'],
    why: 'this looks like a bug report',
  },
  {
    fits: ({ mode, title }) => mode === 'build' && /^prototype\b/i.test(title),
    skills: ['prototype'],
    why: 'this task asks for a prototype',
  },
  {
    fits: ({ mode, title }) => mode === 'build' && /\b(submit|submission|resubmit|release)\b.*\bCRAN\b|\bCRAN (re)?(submission|release|checks)\b/i.test(title),
    skills: ['r-cran-extrachecks'],
    why: 'this task prepares a CRAN submission',
  },
  {
    fits: ({ mode, title, stacks }) =>
      mode === 'build' && stacks.includes('r-package') && /^(add|write|improve|extend)\b.*\btests?\b/i.test(title),
    skills: ['r-testthat'],
    why: 'this task adds tests to an R package',
  },
]

// One skill and the reason for it, or null. Nothing is ever chosen for you.
export function suggestSkill(task, installed, { mode = 'build', stacks = [] } = {}) {
  if (!task || task.source === 'errand') return null
  const facts = { mode, stacks, title: task.title || '', notes: task.notes || '' }
  const rule = rules.find((rule) => rule.fits(facts))
  for (const wanted of rule?.skills || []) {
    const found =
      installed.find((skill) => skill.name === wanted) || installed.find((skill) => short(skill.name) === wanted)
    if (found) return { name: found.name, why: rule.why }
  }
  return null
}

// Recent choices are a convenience for this browser, so they stay out of the save.
const RECENT = 'meridian.skills'
const memory = () => {
  try {
    const kept = JSON.parse(localStorage.getItem(RECENT))
    return kept && typeof kept === 'object' ? kept : {}
  } catch {
    return {}
  }
}
export function recentSkills(agent) {
  const names = memory()[agent]
  return Array.isArray(names) ? names.filter((name) => typeof name === 'string') : []
}
export function rememberSkills(agent, names) {
  if (!agent || !names.length) return
  const recent = [...new Set([...names, ...recentSkills(agent)])].slice(0, 5)
  try {
    localStorage.setItem(RECENT, JSON.stringify({ ...memory(), [agent]: recent }))
  } catch {
    // Without storage, the list starts in its usual order.
  }
}

const agentNames = { claudeAgent: 'Claude Code', codex: 'Codex' }
// The player's own skills need no label.
const sources = {
  project: 'Project',
  plugin: 'Plugin',
  account: 'claude.ai',
  managed: 'Managed',
  'built-in': 'Built in',
}
const join = (names) => names.join(', ').replace(/, ([^,]*)$/, ' and $1')

// One line in the composer. `ask` fetches the list for a provider, `suggest`
// gets that list, and `readOnly` words the line for a scout or second opinion.
export function mountSkills(box, { textarea, ask, suggest, readOnly }) {
  const $ = (selector) => box.querySelector(selector)
  let agent = '', all = [], problem = '', note = ''
  let provider, worktree, timer
  let ready = false, open = false
  let rows = [], active = 0
  const usable = () => all.filter((skill) => !(worktree && skill.uncommitted))
  const chosen = () => chosenIn(textarea.value)

  box.innerHTML = `<div class="skillRow"></div>
    <div class="skillPanel" hidden>
      <div class="skillSearch">${icon('search', 17)}<input type="text" role="combobox" aria-label="Search skills" aria-autocomplete="list" aria-expanded="false" aria-controls="skillList" placeholder="Search skills" autocomplete="off" spellcheck="false"></div>
      <div id="skillList" role="listbox" aria-label="Skills"></div>
      <p hidden></p>
    </div>
    <p class="skillNote" role="status"></p>`
  const input = $('input'), list = $('#skillList')

  function put(names) {
    const { selectionStart, selectionEnd } = textarea
    textarea.value = withSkills(textarea.value, names, readOnly)
    textarea.setSelectionRange(selectionStart, selectionEnd)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    // Scroll last, because a second row of names makes the prompt box shorter.
    if (names.length) textarea.scrollTop = textarea.scrollHeight
  }

  function draw() {
    const names = chosen()
    const about = (name) => all.find((skill) => skill.name === name)?.description || name
    const tip = ready && !names.length ? suggest(usable()) : null
    const add = problem
      ? `<span>${esc(problem)}</span>`
      : names.length < SKILL_LIMIT
        ? `<button type="button" class="text" id="skillOpen" data-skill="open" aria-expanded="${open}" aria-controls="skillList">${icon('plus', 15)}Add skill</button>`
        : ''
    morphChildren(
      $('.skillRow'),
      `<span>Skills</span>${names
        .map(
          (name) => `<span class="skillChip" data-key="${esc(name)}" title="${esc(about(name))}"><b>${esc(name)}</b><button type="button" data-skill="drop" data-name="${esc(name)}" aria-label="Remove ${esc(name)}">${icon('cross', 12)}</button></span>`,
        )
        .join('')}${add}${
        tip
          ? `<span class="skillTip" data-key="tip"><span>Suggested: <b title="${esc(about(tip.name))}">${esc(tip.name)}</b>, because ${esc(tip.why)}.</span> <button type="button" class="text" data-skill="take" data-name="${esc(tip.name)}" aria-label="Add ${esc(tip.name)}">Add</button></span>`
          : ''
      }`,
    )
    const strays = ready ? namedIn(textarea.value, all).filter((name) => !names.includes(name)) : []
    const text = note || (strays.length ? `This prompt names ${join(strays.map((name) => '$' + name))}, so T3 will start ${strays.length > 1 ? 'those skills' : 'that skill'}.` : '')
    if ($('.skillNote').textContent !== text) $('.skillNote').textContent = text
  }

  function options() {
    const names = chosen()
    const query = input.value.trim()
    const free = usable().filter((skill) => !names.includes(skill.name))
    const recent = query ? [] : recentSkills(agent).map((name) => free.find((skill) => skill.name === name)).filter(Boolean)
    const rest = search(free, query).filter((skill) => !recent.includes(skill))
    rows = [...recent, ...rest]
    active = Math.max(0, Math.min(active, rows.length - 1))
    const row = (skill, n) => `<div role="option" id="skill-${n}" data-n="${n}" aria-selected="${n === active}" title="${esc(skill.description)}">
      <b>${esc(skill.name)}</b><small>${sources[skill.source] || ''}</small><span>${esc(skill.description || 'No description')}</span></div>`
    const group = (title, skills, from) =>
      skills.length ? `<div role="group" aria-label="${title}"><h4 aria-hidden="true">${title}</h4>${skills.map((skill, n) => row(skill, from + n)).join('')}</div>` : ''
    list.innerHTML = !rows.length
      ? `<p>${!ready ? 'Looking for skills…' : query ? 'No skill matches.' : 'No skills are installed here.'}</p>`
      : recent.length
        ? group('Used recently', recent, 0) + group('All skills', rest, recent.length)
        : rest.map(row).join('')
    const loose = worktree ? all.filter((skill) => skill.uncommitted).length : 0
    const foot = $('.skillPanel > p')
    foot.hidden = !loose
    foot.textContent = `${loose} more in this project ${loose === 1 ? 'is' : 'are'} not committed, so a new worktree would not have ${loose === 1 ? 'it' : 'them'}.`
    move(active)
  }

  function move(to) {
    list.querySelector('[aria-selected="true"]')?.setAttribute('aria-selected', 'false')
    active = to
    const row = $('#skill-' + to)
    row?.setAttribute('aria-selected', 'true')
    if (row) input.setAttribute('aria-activedescendant', row.id)
    else input.removeAttribute('aria-activedescendant')
    // The first row brings its heading into view with it.
    if (to) row?.scrollIntoView({ block: 'nearest' })
    else list.scrollTop = 0
  }

  function show(on, refocus = true) {
    if (open === on) return
    open = on
    $('.skillPanel').hidden = !on
    input.setAttribute('aria-expanded', on)
    draw()
    if (on) {
      input.value = ''
      active = 0
      options()
      input.focus()
      $('.skillPanel').scrollIntoView({ block: 'nearest' })
    } else if (refocus) ($('#skillOpen') || textarea).focus()
  }

  function choose(name) {
    if (!name) return
    note = ''
    const blank = !withoutSkills(textarea.value).trim()
    put([...chosen(), name])
    if (open) show(false)
    else ($('#skillOpen') || textarea).focus()
    // The instructions still to come belong above the skill line.
    if (!blank) return
    textarea.focus()
    textarea.setSelectionRange(0, 0)
  }

  function drop(name) {
    note = ''
    const at = chosen().indexOf(name)
    put(chosen().filter((other) => other !== name))
    const next = [...box.querySelectorAll('[data-skill="drop"]')]
    ;(next[at] || next.at(-1) || $('#skillOpen') || textarea).focus()
  }

  // Keep only what the session will really find.
  function settle(before) {
    note = ''
    const names = chosen()
    const moved = names.map((name) => carry(name, before, usable()))
    const kept = [...new Set(moved.filter(Boolean))]
    const gone = names.filter((_, n) => !moved[n])
    if (kept.join() !== names.join()) put(kept)
    if (gone.length) {
      const many = gone.length > 1
      const loose = gone.every((name) => all.some((skill) => skill.name === name))
      note = `Removed ${join(gone)}.${
        !agent ? ''
          : loose ? ` ${many ? 'They are' : 'It is'} not committed, so a new worktree would not have ${many ? 'them' : 'it'}.`
          : ` ${agentNames[agent]} does not have ${many ? 'them' : 'it'} here.`
      }`
    }
    draw()
    if (open) options()
  }

  async function load() {
    const asked = provider, before = all
    let result
    try {
      result = await ask(asked)
    } catch (error) {
      result = { error: error.message }
    }
    if (asked !== provider || !box.isConnected) return
    ready = !result.error
    agent = result.agent || ''
    all = Array.isArray(result.skills) ? result.skills : []
    problem = result.error === 'Unknown session action.' ? 'Restart Meridian to choose skills.'
      : result.error || (agentNames[agent] ? '' : 'Skills work with Claude Code and Codex.')
    if (problem && open) show(false, false)
    if (ready) settle(before)
    else draw()
  }

  box.onmousedown = (event) => {
    // A press on a row must not take focus from the search and close the list.
    if (event.target !== input) event.preventDefault()
  }
  box.onclick = (event) => {
    const row = event.target.closest('[data-n]')
    if (row) return choose(rows[row.dataset.n]?.name)
    const el = event.target.closest('[data-skill]')
    if (el?.dataset.skill === 'open') show(!open)
    if (el?.dataset.skill === 'take') choose(el.dataset.name)
    if (el?.dataset.skill === 'drop') drop(el.dataset.name)
  }
  box.oninput = (event) => {
    event.stopPropagation()
    active = 0
    options()
  }
  box.onkeydown = (event) => {
    if (!open || event.isComposing) return
    const last = rows.length - 1
    const to = { ArrowDown: active < last ? active + 1 : 0, ArrowUp: active ? active - 1 : last, PageDown: Math.min(last, active + 6), PageUp: Math.max(0, active - 6) }[event.key]
    if (event.key === 'Escape') show(false)
    else if (event.key === 'Enter' && event.target === input) choose(rows[active]?.name)
    else if (to !== undefined && last >= 0) move(to)
    else return
    // Escape closes this list, not the whole window.
    event.preventDefault()
    event.stopPropagation()
  }
  box.addEventListener('focusout', () =>
    setTimeout(() => {
      if (open && box.isConnected && !$('.skillPanel').contains(document.activeElement)) show(false, false)
    }),
  )

  return {
    // Call this after any edit to the composer.
    sync(nextProvider, nextWorktree) {
      const first = provider === undefined
      const moved = worktree !== nextWorktree
      worktree = nextWorktree
      if (provider !== nextProvider) {
        provider = nextProvider
        ready = false
        clearTimeout(timer)
        // A typed provider ID arrives one letter at a time.
        timer = setTimeout(load, first ? 0 : 200)
      } else if (moved && ready) return settle(all)
      draw()
    },
    used: (names) => rememberSkills(agent, names),
  }
}
