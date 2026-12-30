// Pages for campaigns: the list, one campaign as a road across a map, the
// ribbon on the world map, and the page that closes an effort.

import { day, saga } from './campaigns.mjs'
import { site, vista } from './cities.mjs'
import { button, esc } from './dom.mjs'
import { count } from './errands.mjs'
import { icon as i } from './icons.mjs'

const row = (...cells) => `<div class="row">${cells.join('')}</div>`
const legs = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth']
const legName = (n) => (legs[n] ? legs[n] + ' leg' : 'Leg ' + (n + 1))

const flag = (tint, size = 20) =>
  `<svg class="flag" aria-hidden="true" width="${size}" height="${(size * 5) / 4}" viewBox="0 0 40 50" style="--tint:${tint}"><path class="cloth" d="M8 6h29l-8 9 8 9H8Z"/><path class="hem" d="M8 8.6h23M8 21.4h23"/><path class="pole" d="M6.500 3v45"/><circle class="knob" cx="6.500" cy="3" r="2.500"/></svg>`

const meter = (c) =>
  `<span class="meter" aria-hidden="true"><b style="width:${Math.round((100 * c.done) / (c.total || 1))}%"></b></span>`
const score = (c) => `<span class="score">${meter(c)}<span>${c.done} of ${c.total}</span></span>`

function gate(needs) {
  if (!needs) return 'Marked blocked'
  if (needs === 'Source marked blocked') return needs
  return 'Needs: ' + needs
}

// Why a stop stands where it does, in a few words.
function status(s, c, { tasks, projectName }) {
  const named = (id) => c.stops.find((x) => x.id === id)?.title || tasks.get(id)?.title || ''
  const others = (list) => (list.length > 1 ? ` and ${list.length - 1} more` : '')
  switch (s.state) {
    case 'done':
      return s.done > 1 ? 'Finished ' + day(s.done) : 'Finished'
    case 'away':
      return 'With an agent'
    case 'needs':
      return gate(s.needs)
    case 'lost':
      return 'Not in the current list'
    case 'waits':
      return s.inside.length
        ? `After ${named(s.inside[0])}${others(s.inside)}`
        : `Waits for ${named(s.outside[0])} in ${projectName(tasks.get(s.outside[0]).project)}${others(s.outside)}`
    default:
      return 'Ready'
  }
}

// The case for taking the next step, or what stands in its way.
export function why(c, ctx) {
  const s = c.next
  if (s.state !== 'ready') return status(s, c, ctx)
  if (c.open === 1) return 'The last step'
  if (s.reach) return `Opens the way to ${count(s.reach, 'more step')}`
  return c.ready > 1 ? `One of ${c.ready} you can start today` : 'You can start it today'
}

function card(c, ctx) {
  return button(
    'campaign',
    `${ctx.crest(c.project, 19)}<div><h3>${esc(c.title)}</h3>${score(c)}
    <span class="nextUp">${c.over ? 'The end is reached' : `<b>${c.next.state === 'ready' ? 'Next' : 'Held'}</b> ${esc(c.next.state === 'ready' ? c.next.title : why(c, ctx))}`}</span></div>`,
    'card effort' + (c.followed ? ' followed' : ''),
    c.id,
  )
}

export function campaignsPage(list, followed, city, ctx) {
  const mine = list.filter((c) => (!city || c.cities.some((x) => x.id === city)) && c.id !== followed?.id)
  const flown = (ctx.game.pennants || []).filter((p) => !city || p.cities.includes(city))
  const section = (title, items) =>
    items.length ? `<h3>${title}</h3><div class="cards efforts">${items.join('')}</div>` : ''
  const body =
    section('Following', followed ? [card(followed, ctx)] : []) +
    section('Ready for the next step', mine.filter((c) => c.ready).map((c) => card(c, ctx))) +
    section('Held up for now', mine.filter((c) => !c.ready).map((c) => card(c, ctx))) +
    section(
      'Pennants flown',
      flown.map((p) =>
        button(
          'triumph',
          `${flag(ctx.tint(p.project), 26)}<div><h3>${esc(p.title)}</h3><span>${esc(ctx.projectName(p.project))} · ${day(p.last.at)}</span></div>`,
          'card flown',
          p.id,
        ),
      ),
    )
  return [
    'Campaigns',
    `<p>A campaign is one effort made of related tasks, with an order and an end. Follow one to keep its next step in sight.</p>
    ${ctx.advisorBtn ? row(ctx.advisorBtn) : ''}
    ${body || '<p class="blank">No campaigns here yet. One appears when three or more tasks share a ticket folder, a parent issue or a chain of prerequisites.</p>'}
    ${city ? row(button('campaigns', 'See every campaign', 'text')) : ''}`,
    'wide',
    city ? ctx.projectName(city) : count(list.length, 'effort') + ' under way',
  ]
}

const marks = { done: 'check', needs: 'lock', away: 'sessions', lost: 'help' }

function stop(s, c, ctx) {
  const next = s === c.next
  const many = c.cities.length > 1
  const opens = s.reach && s.state !== 'done' ? `Opens ${s.reach} · ` : ''
  const inner = `<span class="mark">${marks[s.state] ? i(marks[s.state], 13) : ''}</span>
    <span class="name">${esc(s.title)}</span>
    <small>${many ? `<b>${esc(ctx.projectName(s.project))}</b> · ` : ''}${opens}<span>${esc(status(s, c, ctx))}</span></small>`
  const tag = s.task
    ? button('task', inner, 'tag', s.id, '', next ? 'aria-current="step"' : '')
    : `<span class="tag">${inner}</span>`
  return `<li class="stop ${s.state} ${next ? 'next' : ''}" data-stop="${esc(s.id)}" data-after="${esc(s.after.join(' '))}">
    ${next ? '<img class="pathfinder" src="art/guide.webp" alt="" draggable="false">' : ''}${tag}
    ${s.state === 'lost' && c.followed ? button('campaign-leave', 'Leave it behind', 'text', s.id) : ''}</li>`
}

function goal(c, ctx) {
  const last = c.route.find((s) => s.id === c.last)
  const issue = last?.id.startsWith('gh:')
  const workItem = last?.id.startsWith('ado:')
  const words = !last
    ? 'The end'
    : last.done
      ? 'Reached'
      : issue
        ? `Close ${last.id.slice(last.id.indexOf('#'))}`
        : workItem
          ? `Close work item ${last.id.slice(last.id.indexOf('#'))}`
          : last.title
  const inner = `${flag(ctx.tint(c.project), 58)}<span class="name">${esc(words)}</span>${last && c.next !== last ? '<small>The last step</small>' : ''}`
  return `<li class="finish ${last === c.next ? 'next' : ''}">${
    last?.task
      ? button('task', inner, 'end', last.id, '', `aria-label="${esc('The last step. ' + last.title)}"`)
      : `<span class="end">${inner}</span>`
  }</li>`
}

// The road from start to goal. Steps that depend on each other run in legs.
// The rest can be taken in any order.
function road(c, ctx) {
  const linked = c.route.filter((s) => !s.loose && s.id !== c.last)
  const loose = c.route.filter((s) => s.loose)
  const depth = Math.max(-1, ...linked.map((s) => s.leg)) + 1
  const place = new Map()
  const columns = Array.from({ length: depth }, (_, n) => {
    const column = linked.filter((s) => s.leg === n)
    // Keep a step near the ones it follows, so the roads cross less.
    const pull = (s) => {
      const from = s.after.map((id) => place.get(id)).filter((x) => x != null)
      return from.length ? from.reduce((a, b) => a + b, 0) / from.length : 0
    }
    column.sort((a, b) => pull(a) - pull(b) || Number(b === c.next) - Number(a === c.next) || b.reach - a.reach)
    column.forEach((s, k) => place.set(s.id, (k + 0.5) / column.length))
    return column
  })
  const group = (title, stops, cls) =>
    `<li class="${cls}"><h4>${title}</h4><ol role="list">${stops.map((s) => stop(s, c, ctx)).join('')}</ol></li>`
  const order = { ready: 0, away: 1, needs: 2, waits: 3, lost: 4, done: 5 }
  loose.sort((a, b) => Number(b === c.next) - Number(a === c.next) || order[a.state] - order[b.state])
  const before = c.stops.filter((s) => s.before && s.done).length
  return `<div class="trek" data-legs="${depth}" style="--legs:${Math.max(1, depth)}">
    <img class="land" src="art/${ctx.land(c.project)}.webp" alt="" draggable="false">
    <svg class="roads" aria-hidden="true"></svg>
    <ol class="route" role="list" aria-label="Steps from start to end">
      <li class="camp">${ctx.crest(c.project, 20)}<span class="name">${before ? before + ' finished' : 'The start'}</span></li>
      ${columns.map((stops, n) => group(legName(n), stops, 'leg')).join('')}
      ${loose.length ? group(depth ? 'Along the way, in any order' : loose.length > 1 ? 'In any order' : 'One step left', loose, 'loose') : ''}
      ${goal(c, ctx)}
    </ol></div>`
}

function nextStep(c, ctx) {
  const s = c.next
  if (!s) return ''
  const t = s.task
  const planned = ctx.game.plan.includes(s.id)
  const actions =
    s.state === 'ready'
      ? [
          button(
            planned ? 'unplan' : 'plan',
            i(planned ? 'flag' : 'plus', 16) + (planned ? 'On this turn' : 'Add to turn'),
            planned ? 'secondary' : 'gold',
            s.id,
            planned ? 'Remove from turn' : '',
          ),
          ctx.dispatchButton(t),
          button('task', 'Open task', 'secondary', s.id),
        ]
      : s.state === 'away'
        ? [button('envoy', i('sessions', 16) + 'Open session', 'gold', s.id)]
        : t
          ? [button('task', 'Open task', 'gold', s.id)]
          : []
  const label = { ready: 'Next step', away: 'Under way' }[s.state] || 'What holds it up'
  return `<div class="nextStep ${s.state}"><div><span class="label">${label}</span><strong>${esc(s.title)}</strong>
    <span>${c.cities.length > 1 ? esc(ctx.projectName(s.project)) + ' · ' : ''}${esc(why(c, ctx))}</span></div>${row(...actions)}</div>`
}

export function campaignPage(c, fresh, ctx) {
  const { game, projectName } = ctx
  const past = c.stops.filter((s) => s.done).sort((a, b) => b.done - a.done)
  const waiting = c.open - c.ready
  const tally = [
    c.ready ? `${c.ready} ready` : '',
    waiting ? `${waiting} waiting` : '',
  ].filter(Boolean)
  const other = !c.followed && game.campaign
  const banner = c.followed
    ? `<span class="following">${flag(ctx.tint(c.project), 15)} Following since ${day(c.since)}</span>${button('campaign-unfollow', 'Stop', 'text', c.id, 'Stop following')}`
    : button('campaign-follow', i('flag', 16) + (other ? 'Follow this instead' : 'Follow'), 'gold', c.id, other ? 'Stop following ' + other.title + ' and follow this' : 'Follow this campaign')
  return [
    c.title,
    `${c.goal ? `<p class="aim">${esc(c.goal)}</p>` : ''}
    <div class="progress">${meter(c)}<span class="tally"><b>${c.done} of ${c.total}</b> finished${tally.length ? ' · ' + tally.join(' · ') : ''}</span>${banner}</div>
    ${
      fresh.length
        ? `<div class="frontier"><p>${fresh.length === 1 ? `A new ticket belongs here: <strong>${esc(fresh[0].title)}</strong>.` : `<strong>${fresh.length} new tickets</strong> belong here.`} The end moves only if you add ${fresh.length === 1 ? 'it' : 'them'}.</p>${button('campaign-enlist', fresh.length === 1 ? 'Add it' : 'Add them', 'secondary')}</div>`
        : ''
    }
    ${nextStep(c, ctx)}
    ${road(c, ctx)}
    ${
      past.length
        ? `<details class="extras"><summary>${count(past.length, 'task')} finished so far</summary><ul class="past">${past
            .map((s) => `<li>${esc(s.title)}${s.done > 1 ? ` <span class="subtle">${day(s.done)}</span>` : ''}</li>`)
            .join('')}</ul></details>`
        : ''
    }`,
    'wide campaign' + (Math.max(0, ...c.route.filter((s) => !s.loose && s.id !== c.last).map((s) => s.leg)) > 3 ? ' far' : ''),
    c.cities.length > 3 ? count(c.cities.length, 'city', 'cities') : c.cities.map((x) => projectName(x.id)).join(' · '),
  ]
}

// One slim line on the world map, so the effort stays in sight.
export function ribbon(c, ctx) {
  if (!c) return ''
  const next = c.over ? 'The end is reached' : c.next.state === 'ready' ? c.next.title : why(c, ctx)
  return button(
    'campaign',
    `${flag(ctx.tint(c.project), 19)}<span><strong>${esc(c.title)}</strong><small>${esc(next)}</small></span><b>${c.done}<small>/${c.total}</small></b>${meter(c)}`,
    'wayRibbon frame',
    c.id,
    `${c.title} · ${c.done} of ${c.total} finished · ${c.next?.state === 'ready' ? 'Next: ' : ''}${next}`,
    'data-key="hud-ribbon"',
  )
}

// The effort a task belongs to, for the task's own page.
export function belongs(t, list) {
  for (const c of list) {
    const s = c?.route.find((s) => s.id === t.id)
    if (!s) continue
    const words = s === c.next ? 'The next step in' : s.id === c.last ? 'The last step in' : 'Part of'
    return `<p class="belongs">${i('map', 16)} ${words} ${button('campaign', esc(c.title), 'text', c.id)} <span class="subtle">${c.done} of ${c.total}</span></p>`
  }
  return ''
}

// What a city has finished flies beside its name from then on.
export function pennants(game, city, tint) {
  const flown = (game.pennants || []).filter((p) => p.project === city && p.sung)
  if (!flown.length) return ''
  const one = flown.length === 1
  return button(
    one ? 'triumph' : 'campaigns',
    flown.slice(0, 2).map(() => flag(tint, 20)).join(''),
    'pennants',
    one ? flown[0].id : city,
    one ? 'Pennant for ' + flown[0].title : count(flown.length, 'pennant'),
  )
}

// The close of an effort, told once and kept in the Chronicle.
export function triumphPage(p, fresh, ctx) {
  const city = esc(ctx.projectName(p.project))
  const placed = ctx.placed(p.project)
  const wins = ctx.game.history.filter((e) => e.kind === 'complete' && e.project === p.project).length
  return [
    p.title,
    `<div class="storyBanner triumph">${vista(site(ctx.game, p.project), wins)}<span class="standard">${flag(ctx.tint(p.project), 104)}${ctx.crest(p.project, 22)}</span></div>
    ${p.goal ? `<p class="aim">${esc(p.goal)}</p>` : ''}
    ${saga(p, ctx.projectName).map((line) => `<p>${esc(line)}</p>`).join('')}
    <p>${!placed ? `Give ${city} a place on a map to see its pennant fly.` : `Its pennant ${fresh ? 'is ready to fly' : 'flies'} over ${city}.`}</p>
    ${row(placed ? button('locate', i('flag', 16) + (fresh ? 'Raise the pennant' : 'See it fly'), 'gold', p.project) : button('close', 'Back to map', 'gold'), button('campaigns', 'Other campaigns', 'text'))}`,
    'detail triumphant',
    fresh ? 'A campaign ends' : 'Campaign finished ' + day(p.last.at),
  ]
}

const curve = (x, y, u, v) => {
  const bend = Math.max(18, (u - x) / 2)
  return `M${x} ${y}C${x + bend} ${y} ${u - bend} ${v} ${u} ${v}`
}

// Taking one of these turns its button into the other.
const twins = {
  plan: 'unplan',
  unplan: 'plan',
  'campaign-follow': 'campaign-unfollow',
  'campaign-unfollow': 'campaign-follow',
}

// Lay the road over the finished page. The text decides where stops land, so
// measure them instead of guessing.
export function mount(root, focus = null) {
  const map = root.querySelector('.trek')
  if (!map) return () => {}
  const svg = map.querySelector('.roads')
  const stops = new Map([...map.querySelectorAll('.stop')].map((el) => [el.dataset.stop, el]))
  let last = ''
  const lay = () => {
    const width = map.clientWidth
    map.classList.toggle('broad', width >= 700 && width >= 250 + map.dataset.legs * 190)
    const home = map.getBoundingClientRect()
    const box = (el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left - home.left, right: r.right - home.left, top: r.top - home.top, bottom: r.bottom - home.top, y: r.top - home.top + r.height / 2 }
    }
    const camp = box(map.querySelector('.camp .crest'))
    const end = box(map.querySelector('.finish .flag'))
    // Roads leave and arrive level with the crest and the flag, clear of their names.
    const gate = box(map.querySelector('.camp')).right
    const close = box(map.querySelector('.finish')).left
    const away = (to) => `M${camp.right + 4} ${camp.y}H${gate}` + curve(gate, camp.y, to.left, to.y).replace('M', 'L')
    const arrive = (from) => curve(from.right, from.y, close, end.y) + 'H' + end.left
    const paths = []
    const add = (d, cls, ends = '') => paths.push(`<path d="${d}" class="${cls}" data-ends="${esc(ends)}"/>`)
    const tone = (el) => (el.classList.contains('done') ? 'walked' : el.classList.contains('next') ? 'live' : '')
    if (map.classList.contains('broad')) {
      const followed = new Set()
      for (const [id, el] of stops) {
        if (el.closest('.loose')) continue
        const to = box(el.querySelector('.tag'))
        const from = el.dataset.after.split(' ').filter((x) => stops.has(x))
        for (const x of from) {
          const a = box(stops.get(x).querySelector('.tag'))
          followed.add(x)
          add(curve(a.right, a.y, to.left, to.y), tone(stops.get(x)), x + ' ' + id)
        }
        if (!from.length) add(away(to), el.classList.contains('waits') ? '' : 'walked', id)
      }
      for (const [id, el] of stops)
        if (!followed.has(id) && !el.closest('.loose')) {
          const a = box(el.querySelector('.tag'))
          add(arrive(a), tone(el), id)
        }
      const loose = map.querySelector('.loose')
      if (loose) {
        const a = box(loose)
        add(away(a), 'walked')
        add(arrive(a), '')
      }
    } else {
      const x = (camp.left + camp.right) / 2
      add(`M${x} ${camp.bottom + 3}V${end.top - 4}`, '')
      for (const [id, el] of stops) {
        const m = box(el.querySelector('.mark'))
        // Only the first in each row stands beside the trunk road.
        if (m.left > x + 70) continue
        add(`M${x} ${m.y - 15}Q${x} ${m.y} ${m.left - 2} ${m.y}`, tone(el), id)
      }
    }
    svg.setAttribute('viewBox', `0 0 ${map.clientWidth} ${map.clientHeight}`)
    svg.innerHTML = paths.join('')
    light(last)
  }
  // Show what a stop follows and what it opens.
  const light = (id) => {
    last = id
    for (const path of svg.children)
      path.classList.toggle('lit', !!id && path.dataset.ends.split(' ').includes(id))
  }
  const point = (e) => light(e.target.closest?.('.stop')?.dataset.stop || '')
  map.addEventListener('pointerover', point)
  map.addEventListener('focusin', point)
  map.addEventListener('pointerleave', () => light(''))
  const watch = new ResizeObserver(lay)
  watch.observe(map)
  lay()
  if (focus) {
    const [act, id] = focus
    const find = (name) => [...root.querySelectorAll('.content [data-act]')].find((el) => el.dataset.act === name && el.dataset.id === id)
    ;(find(act) || find(twins[act]) || root.querySelector('.nextStep button'))?.focus({ preventScroll: true })
  }
  return () => watch.disconnect()
}
