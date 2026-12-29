import { agentPolicy } from './cleanup.mjs'
import { count, DAY, days } from './errands.mjs'
import { icon as i } from './icons.mjs'

// The survey can see whether a roadmap has these parts. Whether the plan is
// worth following is a judgment, so that stays with the player.
export const parts = {
  goal: {
    ask: 'Where is it going?',
    gap: 'Say who this is for and what will change for them.',
  },
  next: { ask: 'What comes next?', gap: 'Name one milestone you could start now.' },
  proof: {
    ask: 'How will you know it worked?',
    gap: 'Describe a check someone could run or watch.',
  },
  later: { ask: 'What can wait?', gap: 'Say what comes later or is left out.' },
  work: {
    ask: 'Which open work leads there?',
    gap: 'Link the roadmap to open issues or tickets.',
  },
}

// A roadmap older than this has missed a season of work. So has a verdict.
export const FRESH_DAYS = 90

const states = {
  none: () => 'No roadmap',
  dull: () => 'Roadmap not compelling yet',
  stale: () => 'Roadmap out of date',
  gaps: (n) => 'Roadmap has ' + count(n, 'gap'),
  ready: () => 'Roadmap awaits your verdict',
  compelling: () => 'Compelling roadmap',
}

const keyOf = (t) =>
  t.source === 'github'
    ? (t.url || '').replace(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)$/, '$1#$2').toLowerCase()
    : t.ref || ''
const leads = (links, t) => {
  const key = keyOf(t)
  return !!key && links.some((link) => key === link || key.startsWith(link + '/'))
}

// Open work the roadmap points to. Until a repository's issues are imported,
// its links are all there is to go by.
function linkedWork(p, links, open, synced) {
  const n = open.filter((t) => leads(links, t)).length
  if (n) return count(n, 'open task') + (n === 1 ? ' leads there' : ' lead there')
  const issues = links.filter((link) => p.repo && link.startsWith(p.repo.toLowerCase() + '#')).length
  return issues && !synced ? count(issues, 'linked issue') + '. Refresh issues to see which are open.' : ''
}

// Null means there is nothing to say: no survey yet, no checkout, or a
// repository whose direction belongs to someone else.
export function outlook(game, p, city, light, open = [], synced = false, now = Date.now()) {
  const stance = light?.stance || (light?.guest ? 'foreign' : 'sovereign')
  if (!p?.path || stance !== 'sovereign' || !city || city.error || city.roadmap === undefined) return null
  const road = city.roadmap
  const view = (state, rest = {}) => ({ state, road, answers: {}, gaps: [], verdict: null, ...rest })
  const named = (v) => ({ ...v, name: states[v.state](v.gaps.length) })
  if (!road) return named(view('none'))
  const work = linkedWork(p, road.links, open, synced)
  const answers = { ...road.parts, ...(work ? { work } : {}) }
  const gaps = Object.keys(parts).filter((id) => !answers[id])
  const said = game.roadmaps?.[p.id]
  const verdict = said && said.outline === road.outline && now - said.at < FRESH_DAYS * DAY ? said : null
  const age = road.at ? days(road.at * 1000, now) : null
  // An old plan for a quiet project may still be right. A busy one has moved on.
  const stale = age >= FRESH_DAYS && !!city.weeks?.some(Boolean)
  const state = verdict
    ? verdict.yes ? 'compelling' : 'dull'
    : stale ? 'stale' : gaps.length ? 'gaps' : 'ready'
  return named(view(state, { answers, gaps, verdict, age, stale }))
}

// Your verdict outranks the checks. Giving the same one twice takes it back.
export function judge(game, id, yes, view, now = Date.now()) {
  if (!view?.road) return false
  const all = (game.roadmaps ||= {})
  if (view.verdict?.yes === yes) delete all[id]
  else all[id] = { yes, at: now, outline: view.road.outline }
  return true
}

export const wanting = (view) => !!view && view.state !== 'compelling'

export const roadTag = (view) =>
  view ? `<span class="road ${view.state}">${i('scroll', 14)}${view.name}</span>` : ''

const changed = (age) => (age === null ? '' : age ? `changed ${count(age, 'day')} ago` : 'changed today')

export function roadPanel(p, view, open, button, esc, extra = '') {
  if (!view) return ''
  const { state, road, answers, verdict } = view
  const place = road && [road.path + (road.section ? ' · ' + road.section : ''), road.draft ? 'not committed' : changed(view.age)]
  const vote = (yes, label) =>
    button('verdict', label, 'small', (yes ? 'yes|' : 'no|') + p.id, '', `aria-pressed="${verdict?.yes === yes}"`)
  return `<details class="extras roadmap ${state}" ${open ? 'open' : ''}>
    <summary>${roadTag(view)}${road ? `<small>${esc(place.filter(Boolean).join(' · '))}</small>` : ''}</summary>
    ${
      road
        ? `<ul>${Object.entries(parts)
            .map(([id, part]) => `<li class="${answers[id] ? 'met' : ''}">${i(answers[id] ? 'check' : 'help', 15)}<div><strong>${part.ask}</strong><span>${esc(answers[id] || part.gap)}</span></div></li>`)
            .join('')}</ul>
      ${view.stale && !verdict ? '<p class="subtle">The project has commits since this was written. Check that it still says what comes next.</p>' : ''}
      <div class="verdict"><span>Would it make you start the next step?</span>${vote(true, 'It’s compelling')}${vote(false, 'Not yet')}</div>`
        : '<p>Nothing here says where this project is going. One page is enough: who it is for, what comes next, how you will know it worked and what can wait.</p>'
    }
    <div class="row">${button('roadmap', i('sessions', 16) + (road ? 'Improve roadmap' : 'Draft roadmap'), 'secondary', p.id, 'Draft a roadmap session')}${button('copy-roadmap', i('copy', 16) + 'Copy brief', 'secondary', p.id)}${extra}</div>
  </details>`
}

const known = (p, view) => {
  const { road, answers, gaps } = view
  if (!road) return ['- There is no roadmap yet.']
  const quoted = Object.entries(answers).map(([id, text]) => `  - ${parts[id].ask} ${text}`)
  return [
    `- Current roadmap: ${road.section ? `the "${road.section}" section of ` : ''}${road.path}${road.at ? ', last changed ' + new Date(road.at * 1000).toISOString().slice(0, 10) : ''}.`,
    road.draft && '- It has uncommitted changes. If your worktree lacks them, read it in the main checkout.',
    quoted.length && '- A quick scan found these answers in it:\n' + quoted.join('\n'),
    gaps.length && '- The scan found no answer to these, so check whether one is there in other words:\n' + gaps.map((id) => '  - ' + parts[id].ask).join('\n'),
    view.verdict?.yes === false && '- I read it and did not find it compelling.',
    view.stale && '- The project has moved on since it was written.',
  ]
}

// The agent does the reading and proposes. The direction stays a choice the
// player makes, so the alternatives have to come back too.
export function roadmapBrief(p, view, open = []) {
  const { road } = view
  const target = !road ? 'docs/roadmap.md' : road.section ? `the "${road.section}" section of ${road.path}` : road.path
  const work = open.slice(0, 12).map((t) => `  - ${t.title}${t.url || t.ref ? ` (${t.url || t.ref})` : ''}`)
  return [
    `Roadmap · ${p.name}\nProject: ${p.path}`,
    'Give this project a roadmap worth following: one page that makes the next step obvious and makes me want to take it.',
    ['What I know:', p.goal && '- My goal: ' + p.goal, ...known(p, view),
      work.length && `- Open work${open.length > work.length ? `, ${work.length} of ${open.length}` : ''}:\n` + work.join('\n'),
    ].filter(Boolean).join('\n'),
    `Read first: the README, the current plan, the tickets under .scratch and the last three months of commits${p.repo ? `, then the open issues.\n  gh issue list --repo ${p.repo} --limit 50` : '.'}\nTickets missing from your worktree are uncommitted. Read those in the main checkout.\nWork out who uses this and what they still can’t do.`,
    'Choose a direction: weigh at least two that would lead to different next milestones, then write the roadmap for the one you recommend. In your report, say what each of the others would gain and give up, so I can overrule you.',
    ['The page answers, in this order:',
      '1. Where is it going? Who it is for and what they will be able to do that they can’t today.',
      '2. What comes next? One milestone, small enough to start now.',
      '3. How will we know it worked? A check someone could run or watch.',
      '4. What can wait? What comes later or is left out, with the reason.',
      '5. Which open work leads there? Link full issue URLs or ticket paths. List missing tasks in your report and leave creating them to me.',
    ].join('\n'),
    'Give each part a plain heading. Do not invent users, dates, results or commitments, and mark guesses as assumptions. Keep decisions the current plan already settled unless the evidence is against them, and tell me what you dropped.',
    `Deliver: change only ${target}, on your own branch. ${p.repo ? 'Open one draft pull request and leave the merge to me.' : 'Leave the merge to me.'}`,
    agentPolicy,
  ].join('\n\n')
}
