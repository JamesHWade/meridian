import { icon as i, coin } from './icons.mjs'
import { site } from './cities.mjs'
import { kinds } from './errands.mjs'
import { count, num, purse, timeOf } from './say.mjs'
import { decree } from './decrees.mjs'
import { rules } from './rules.mjs'
import { rhythms, stanceLabels } from './upkeep.mjs'
import { activeDayRule, DEEDS_NEEDED } from './ages.mjs'
import { byline, whoIs } from './cast.mjs'

const thick = { misted: 1, fading: 0.5 }
const bankOver = (game, id) => {
  const [x, y, w] = site(game, id).keep
  return [x, y - w * 0.42, w * 2.5]
}
// Where the mist lies now, as the middle, width, height and thickness of a bank.
export const banks = (game, drawn) =>
  game.pins[game.region]
    .filter((id) => id && thick[drawn.get(id)])
    .map((id) => {
      const [x, y, w] = bankOver(game, id)
      return [x, y, w, ((w / 1.55) * 1619) / 971, thick[drawn.get(id)]]
    })

// Each bank owns its animation. A survey of the next city must leave a
// parting bank in place, even though its own city is already lit.
export function drawMist(layer, game, lights, drawn, { hold, reduced }) {
  if (!layer || !lights || hold) return
  const old = new Map([...layer.children].map((bank) => [bank.dataset.city, bank]))
  for (const [slot, id] of game.pins[game.region].entries()) {
    if (!id) continue
    const stage = lights.get(id)?.stage
    const was = drawn.get(id)
    drawn.set(id, stage)
    const lifting = !reduced && !thick[stage] && thick[was]
    const bank = old.get(id)
    if (bank && bank.dataset.slot === String(slot) && thick[was] === thick[stage] && (!reduced || thick[stage])) {
      old.delete(id)
      continue
    }
    if (!thick[stage] && !lifting) continue
    const next = layer.ownerDocument.createElement('span')
    next.dataset.city = id
    next.dataset.slot = String(slot)
    const [x, y, w] = bankOver(game, id)
    next.style.cssText = `left:${x}%;top:${y}%;width:${w}%;--thick:${lifting || thick[stage]}`
    next.className = 'mistBank'
    if (lifting) {
      next.classList.add('parting')
      const finish = (event) => {
        if (event.animationName === 'unveil') next.remove()
      }
      next.addEventListener('animationend', finish)
      next.addEventListener('animationcancel', finish)
    } else if (!reduced && was !== stage) next.classList.add('rolling')
    layer.append(next)
  }
  for (const bank of old.values()) bank.remove()
}

const threatened = new Set(['besieged', 'raided', 'strained'])

// Storm clouds, overgrown ivy and siege embers sit over strained or attacked
// cities without erasing the painted buildings underneath. When a threat clears,
// `drawn` lets the aura lift in a golden sunbreak instead of vanishing abruptly.
export function siegeLayer(game, postureMap, drawn = null) {
  if (!postureMap) return ''
  return game.pins[game.region]
    .map((id) => {
      if (!id) return ''
      const p = postureMap.get(id)
      const state = p?.tier ? p.state : ''
      const was = drawn?.get(id) || ''
      if (drawn) drawn.set(id, state)
      const lifting = !state && threatened.has(was)
      if (!state && !lifting) return ''
      const [x, y, w] = site(game, id).keep
      return `<span class="siegeAura ${lifting ? 'lifting' : state}" style="left:${x}%;top:${y - w * 0.45}%;width:${w * (lifting ? 2.4 : 2.2)}%"><i></i><b></b></span>`
    })
    .join('')
}

export function pips(errands, button) {
  if (!errands.length) return ''
  // Surface highest-severity defenses first on the map nameplate.
  const ordered = [...errands].sort((a, b) => (b.tier || 0) - (a.tier || 0))
  const shown = ordered.length > 4 ? ordered.slice(0, 3) : ordered
  return `<div class="pips">${shown
    .map((t) => button('task', i(kinds[t.kind].icon, 15), 'pip ' + t.kind + (t.tier >= 3 ? ' alert' : ''), t.id, t.title + ' · ' + t.hint))
    .join('')}${ordered.length > shown.length ? button('city', '+' + (ordered.length - shown.length), 'pip', ordered[0].project, 'More errands') : ''}</div>`
}

export function spark(weeks) {
  if (!weeks) return ''
  // A square root keeps a quiet week visible beside a busy one.
  const top = Math.sqrt(Math.max(...weeks, 4))
  const total = weeks.reduce((sum, n) => sum + n, 0)
  return `<span class="spark" role="img" aria-label="${count(total, 'commit')} in 12 weeks" title="${count(total, 'commit')} in 12 weeks">${weeks
    .map((n) => `<b style="height:${n ? Math.max(14, (Math.sqrt(n) / top) * 100) : 5}%" class="${n ? '' : 'none'}"></b>`)
    .join('')}</span>`
}

export function mood(light) {
  if (!light) return ''
  if (light.stage === 'resting') return 'Resting'
  if (light.days === null) return 'New'
  const when = light.days ? count(light.days, 'day') : ''
  if (light.stage === 'misted') return 'Under mist · ' + when
  if (light.stage === 'fading') return 'Fading · ' + when
  return when ? 'Lit · ' + when + ' ago' : 'Lit · today'
}

const errandCells = { quiet: 0, loose: 1, unsent: 2, beacon: 3, idle: 4, behind: 5 }

export function errandBadge(kind, done = false) {
  if (done) return `<span class="seal ${kind}">${i('check', 20)}</span>`
  if (kind in errandCells) {
    const cell = errandCells[kind]
    const pos = `${(cell % 3) * 50}% ${cell >= 3 ? 100 : 0}%`
    return `<span class="seal artSeal ${kind}" aria-hidden="true"><b style="background-position:${pos}"></b></span>`
  }
  const tier = kinds[kind]?.tier || 1
  return `<span class="seal threatSeal tier${tier} ${kind}" aria-hidden="true">${i(kinds[kind]?.icon || 'shield', 20)}</span>`
}

export function errandCard(t, planned, gold, button, esc) {
  return `<div class="errand ${t.status}">
    ${button(
      'task',
      `${errandBadge(t.kind, t.status === 'done')}
       <span><strong>${esc(t.title)}</strong><small>${esc(t.notes)}</small></span>`,
      'errandMain',
      t.id,
    )}
    ${
      t.status === 'done'
        ? ''
        : `<span class="bounty">${purse(gold)}</span>
    ${button('copy', i('copy', 16), 'bare', t.id, 'Copy brief')}
    ${button(planned ? 'unplan' : 'plan', i(planned ? 'flag' : 'plus', 16), 'slotbutton ' + (planned ? 'chosen' : ''), t.id, planned ? 'Remove from turn' : 'Add to turn')}`
    }
  </div>`
}

export function rhythmPicker(id, light, option) {
  return `<label class="rhythm">Rhythm <select name="rhythm" data-rhythm="${id}">${Object.entries(rhythms)
    .map(([key, r]) => option(key, key === 'resting' ? 'Let it rest' : r.name, light.rhythm))
    .join('')}</select></label>`
}

export function stancePicker(id, light, option) {
  if (!light || light.owned) return ''
  return `<label class="rhythm stancePicker">Stance <select name="stance" data-stance="${id}">${['allied', 'foreign']
    .map((key) => option(key, stanceLabels[key], light.stance === 'allied' ? 'allied' : 'foreign'))
    .join('')}</select></label>`
}

export function decreeCards(offers, current, button, esc, { gold = Infinity, currentStake = 0 } = {}) {
  const available = (Number.isFinite(gold) ? gold : 0) + (Number.isFinite(currentStake) ? currentStake : 0)
  const canAfford = (d) => d.id === current || (d.id === 'wager' ? rules.wagerStake : 0) <= available
  const focusIdx = offers.findIndex(canAfford)
  return `<div class="decrees">${offers
    .map((d, n) => {
      const stake = d.id === 'wager' ? rules.wagerStake : 0
      const isCurrent = d.id === current
      const afford = canAfford(d)
      const short = Math.max(0, stake - available)
      const label = isCurrent
        ? 'Keep it'
        : stake && !afford
          ? `Need ${stake} gold`
          : stake
            ? `<span>Stake ${purse(stake)}</span>`
            : 'Proclaim'
      const title = isCurrent
        ? `Keep ${d.name}`
        : stake && !afford
          ? `Need ${short} more gold to enter ${d.name} (${stake} gold stake)`
          : stake
            ? `Proclaim ${d.name} (${stake} gold upfront stake)`
            : ''
      const extra = [!afford ? 'disabled' : '', n === focusIdx ? 'autofocus' : ''].filter(Boolean).join(' ')
      const forecast = d.forecast
      return `<article class="${n ? '' : 'favored'}${afford ? '' : ' unaffordable'}">
      ${n ? '' : '<small class="ribbon">Tolliver’s pick</small>'}
      <span class="advisorMedallion">${
        d.advisor
          ? `<img src="art/${esc(d.advisor)}.webp" alt="" draggable="false">`
          : `<span class="seal">${i(d.icon, 27)}</span>`
      }</span>
      ${d.advisor ? byline(whoIs(d.advisor)) : ''}
      <h2>${esc(d.name)}</h2>
      <p class="decreePay">${esc(d.rule)}</p>
      ${d.catch ? `<p class="decreeCatch"><strong>Catch:</strong> ${esc(d.catch)}</p>` : ''}
      ${
        forecast
          ? `<p class="decreeForecast${forecast.net < 0 ? ' negative' : ''}"><strong>${esc(forecast.summary)}</strong>${forecast.detail ? `<small>${esc(forecast.detail)}</small>` : ''}</p>`
          : ''
      }
      <p class="counsel">“${esc(d.why)}”</p>
      ${button('proclaim', label, n === 0 && afford ? 'gold' : 'secondary', d.id, title, extra)}
    </article>`
    })
    .join('')}</div>`
}

export function edict(game, button, esc) {
  const d = decree(game)
  if (!d) return ''
  return button(
    'council',
    `${i(d.icon, 15)}<strong>${esc(d.name)}</strong><small>${esc(d.short)}</small>`,
    'edict',
    '',
    'Decree · ' + d.name + ' · ' + d.rule + (d.catch ? ' Catch: ' + d.catch : ''),
  )
}

// A wonder wears a star for each age it has risen through.
export const laurel = (rank) =>
  rank > 1 ? `<span class="laurel" aria-hidden="true">${rank > 5 ? rank + '✦' : '✦'.repeat(rank)}</span>` : ''

const goal = (label, { count, need, met }, note = '') => `<div class="goal ${met ? 'met' : ''}">
    <span>${met ? i('check', 15) : ''}${label}</span><b>${count} / ${need}</b>
    <div class="gauge" aria-hidden="true"><b style="width:${(count / need) * 100}%"></b></div>${note ? `<small>${note}</small>` : ''}</div>`

// What the next age asks for. Deeds leave a choice of how to get there.
export function ageRoad({ age, next, wonders, days, carriedDays, deeds, ready }, button) {
  const done = deeds.filter((d) => d.met).length
  const label = carriedDays ? `Active days (${carriedDays} carried over)` : 'Active days'
  return `<section class="ageRoad"><h2>The road to the ${next}</h2>
    ${ready ? `<p>The realm is ready.</p>${button('advance', i('crown', 17) + 'Begin the ' + next, 'gold')}` : ''}
    <div class="goals">
      ${goal(age > 1 ? 'Raise every wonder to the present age' : 'Build every wonder', wonders)}
      ${goal(label, days, activeDayRule)}
    </div>
    <h3>Any ${DEEDS_NEEDED} of these deeds · ${Math.min(done, DEEDS_NEEDED)} / ${DEEDS_NEEDED}</h3>
    <div class="goals deeds">${deeds.map((d) => goal(i(d.icon, 15) + d.text, d)).join('')}</div>
  </section>`
}

// Every city answers the roll, including the ones that had nothing to send.
export function caravans({ cities, radiant, gold }, crest, projectName, esc) {
  const awake = cities.filter((c) => c.stage !== 'resting').sort((a, b) => b.gold - a.gold)
  return `<div class="caravans">${awake
    .map((c, n) => {
      const held = c.posture === 'besieged' || c.posture === 'raided'
      const heldDecree = c.heldByDecree === 'focus'
      const badge = c.gold ? '+' + num(c.gold) : heldDecree ? '0' : i(held ? 'flame' : 'mist', 15)
      const note = heldDecree ? ' title="Held back by One Great Work"' : ''
      return `<span class="caravan ${c.stage} ${c.posture || ''}${heldDecree ? ' heldDecree' : ''}" style="--n:${n}"${note}>${crest(c.id, 13)}<span>${esc(projectName(c.id))}</span>
      <b>${badge}</b></span>`
    })
    .join('')}</div>
    <p class="purse"><strong>+${num(gold)}</strong> ${coin} tribute${radiant ? ' · Every city is lit and secure, so the realm sends half as much again' : ''}</p>`
}

const fmtNum = (n) =>
  n >= 1000000
    ? (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M'
    : n >= 1000
      ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
      : String(n)

export function harborStanding(standing, project, button, esc) {
  if (!standing) return ''
  const chips = []
  if (standing.stars) chips.push(`<span>${i('star', 14)} ${fmtNum(standing.stars)} stars</span>`)
  if (standing.forks) chips.push(`<span>${i('branch', 14)} ${fmtNum(standing.forks)} forks</span>`)
  if (standing.contributors)
    chips.push(`<span>${i('heart', 14)} ${count(standing.contributors, 'contributor')}</span>`)
  if (standing.releases?.count)
    chips.push(
      `<span>${i('flag', 14)} ${esc(standing.releases.latest?.tag || count(standing.releases.count, 'release'))}${standing.releases.downloads ? ' · ' + fmtNum(standing.releases.downloads) + ' downloads' : ''}</span>`,
    )
  for (const pkg of standing.packages || []) {
    const dl = pkg.downloadsMonth ? ` · ${fmtNum(pkg.downloadsMonth)} downloads a month` : ''
    const rd = pkg.revdeps ? ` · ${count(pkg.revdeps, 'dependent package')}` : ''
    const chk = pkg.checkStatus && pkg.checkStatus !== 'OK' ? ` · ${pkg.checkStatus}` : ''
    const text = `${pkg.ecosystem} ${pkg.name}${dl}${rd}${chk}`
    chips.push(
      pkg.url
        ? `<a href="${esc(pkg.url)}" target="_blank" rel="noreferrer">${i('globe', 14)} ${esc(text)}</a>`
        : `<span>${i('globe', 14)} ${esc(text)}</span>`,
    )
  }
  if (standing.community)
    chips.push(`<span>${i('shield', 14)} Open harbor ${standing.community.health}%</span>`)
  if (standing.citations?.count)
    chips.push(
      `<a href="${esc(standing.citations.url)}" target="_blank" rel="noreferrer">${i('book', 14)} ${count(standing.citations.count, 'citation')}</a>`,
    )

  const feed = [
    ...(standing.posts || []).slice(0, 3).map((x) => ({ label: 'Post', title: x.title, url: x.url })),
    ...(standing.mentions || []).slice(0, 3).map((x) => ({ label: x.source.toUpperCase(), title: x.text, url: x.url })),
    ...(standing.dispatches || []).slice(0, 3).map((x) => ({ label: 'Dispatch', title: x.title, url: x.url })),
  ].slice(0, 4)

  return `<section class="harborStanding">
    <div class="harborHead">
      <strong>${i('globe', 16)} Harbor &amp; world standing</strong>
      ${standing.rank ? `<small>${esc(standing.rank)}</small>` : ''}
    </div>
    ${chips.length ? `<div class="metricPills">${chips.join('')}</div>` : '<p class="subtle">Optional. Stars, contributors, package downloads, and posts appear here as you share your work.</p>'}
    ${
      feed.length
        ? `<ul class="dispatchFeed">${feed
            .map((item) =>
              `<li><small>${esc(item.label)}</small>${/^https?:\/\//i.test(item.url || '') ? `<a href="${esc(item.url)}" target="_blank" rel="noreferrer">${esc(item.title)}</a>` : `<span>${esc(item.title)}</span>`}</li>`,
            )
            .join('')}</ul>`
        : ''
    }
    <div>${button('dispatch-form', i('megaphone', 14) + 'Log a dispatch', 'text', project.id)}</div>
  </section>`
}

export function worldStageBox(realm, signals, button, esc, note = '', { log = true } = {}) {
  const status = signals?.running
    ? 'Checking security, packages & outreach…'
    : signals?.checked
      ? 'Checked ' + timeOf(signals.checked)
      : 'Not checked yet'
  const pills = [
    realm.stars && `${fmtNum(realm.stars)} stars`,
    realm.downloadsMonth && `${fmtNum(realm.downloadsMonth)} monthly downloads`,
    realm.packages && count(realm.packages, 'published package'),
    realm.contributors && count(realm.contributors, 'external contributor'),
    realm.posts && count(realm.posts, 'post'),
    realm.citations && count(realm.citations, 'citation'),
  ].filter(Boolean)
  return `<div class="watchBox worldStage"><h3>${i('globe', 17)} World stage &amp; defenses</h3>
    <div class="subtle">${esc(status)}${pills.length ? ' · ' + esc(pills.join(' · ')) : ''}</div>
    ${note ? `<div class="subtle">${note}</div>` : ''}
    ${signals?.errors?.length ? `<p class="due">Some signals are unavailable. Check the host connection and retry.</p>` : ''}
    <div class="row">
      ${button('signals', i('repeat', 15) + (signals?.running ? 'Checking…' : 'Check signals'), 'small', '', '', signals?.running ? 'disabled' : '')}
      ${log ? button('dispatch-form', i('megaphone', 15) + 'Log a dispatch', 'small') : ''}
    </div></div>`
}
