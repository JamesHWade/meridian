import { icon as i, coin } from './icons.mjs'
import { site } from './cities.mjs'
import { count, kinds } from './errands.mjs'
import { decree } from './decrees.mjs'
import { rhythms } from './upkeep.mjs'
import { DEEDS_NEEDED } from './ages.mjs'

const thick = { misted: 1, fading: 0.5 }

// Mist shares the painting's coordinates with the buildings beneath it. The
// drawn map remembers the last look, so a bank can part instead of vanishing.
export function mistLayer(game, lights, drawn) {
  return game.pins[game.region]
    .map((id) => {
      const stage = lights.get(id)?.stage
      const was = drawn.get(id)
      if (id) drawn.set(id, stage)
      const lifting = !thick[stage] && thick[was]
      if (!thick[stage] && !lifting) return ''
      const [x, y, w] = site(game, id).keep
      return `<span class="mistBank ${lifting ? 'parting' : was === stage ? '' : 'rolling'}" style="left:${x}%;top:${y - w * 0.42}%;width:${w * 2.5}%;--thick:${lifting ? thick[was] : thick[stage]}"></span>`
    })
    .join('')
}

export function pips(errands, button) {
  if (!errands.length) return ''
  const shown = errands.length > 4 ? errands.slice(0, 3) : errands
  return `<div class="pips">${shown
    .map((t) => button('task', i(kinds[t.kind].icon, 15), 'pip ' + t.kind, t.id, t.title + ' · ' + t.hint))
    .join('')}${errands.length > shown.length ? button('city', '+' + (errands.length - shown.length), 'pip', errands[0].project, 'More errands') : ''}</div>`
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
  const cell = errandCells[kind] ?? 0
  const pos = `${(cell % 3) * 50}% ${cell >= 3 ? 100 : 0}%`
  return `<span class="seal artSeal ${kind}" aria-hidden="true"><b style="background-position:${pos}"></b></span>`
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
        : `<span class="bounty">${gold}${coin}</span>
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

export function decreeCards(offers, current, button, esc) {
  return `<div class="decrees">${offers
    .map(
      (d, n) => `<article class="${n ? '' : 'favored'}">
      ${n ? '' : '<small class="ribbon">The fox suggests</small>'}
      <span class="advisorMedallion">${
        d.advisor
          ? `<img src="art/${esc(d.advisor)}.webp" alt="" draggable="false">`
          : `<span class="seal">${i(d.icon, 27)}</span>`
      }</span>
      <h2>${esc(d.name)}</h2>
      <p>${esc(d.rule)}</p>
      <p class="counsel">${esc(d.why)}</p>
      ${button('proclaim', d.id === current ? 'Keep it' : 'Proclaim', n ? 'secondary' : 'gold', d.id, '', n ? '' : 'autofocus')}
    </article>`,
    )
    .join('')}</div>`
}

export function advisorBar(art, body) {
  return `<div class="advisorBar"><img src="art/${art}.webp" alt="" draggable="false"><div>${body}</div></div>`
}

export function edict(game, button, esc) {
  const d = decree(game)
  if (!d) return ''
  return button(
    'council',
    `${i(d.icon, 15)}<strong>${esc(d.name)}</strong><small>${esc(d.short)}</small>`,
    'edict',
    '',
    'Decree · ' + d.name + ' · ' + d.rule,
  )
}

// A wonder wears a star for each age it has risen through.
export const laurel = (rank) =>
  rank > 1 ? `<span class="laurel" aria-hidden="true">${rank > 5 ? rank + '✦' : '✦'.repeat(rank)}</span>` : ''

const goal = (label, { count, need, met }, note = '') => `<div class="goal ${met ? 'met' : ''}">
    <span>${met ? i('check', 15) : ''}${label}</span><b>${count} / ${need}</b>
    <div class="gauge" aria-hidden="true"><b style="width:${(count / need) * 100}%"></b></div>${note ? `<small>${note}</small>` : ''}</div>`

// What the next age asks for. Deeds leave a choice of how to get there.
export function ageRoad({ age, next, wonders, days, deeds, ready }, button) {
  const done = deeds.filter((d) => d.met).length
  return `<section class="ageRoad"><h2>The road to the ${next}</h2>
    ${ready ? `<p>The realm is ready.</p>${button('advance', i('crown', 17) + 'Begin the ' + next, 'gold')}` : ''}
    <div class="goals">
      ${goal(age > 1 ? 'Raise every wonder to the present age' : 'Build every wonder', wonders)}
      ${goal('City-days', days, 'A city counts once a day when you finish something there. One task counts as much as twenty.')}
    </div>
    <h3>Any ${DEEDS_NEEDED} of these deeds · ${Math.min(done, DEEDS_NEEDED)} / ${DEEDS_NEEDED}</h3>
    <div class="goals deeds">${deeds.map((d) => goal(i(d.icon, 15) + d.text, d)).join('')}</div>
  </section>`
}

// Every city answers the roll, including the ones that had nothing to send.
export function caravans({ cities, radiant, gold }, crest, projectName, esc) {
  const awake = cities.filter((c) => c.stage !== 'resting').sort((a, b) => b.gold - a.gold)
  return `<div class="caravans">${awake
    .map(
      (c, n) => `<span class="caravan ${c.stage}" style="--n:${n}">${crest(c.id, 13)}<span>${esc(projectName(c.id))}</span>
      <b>${c.gold ? '+' + c.gold : i('mist', 15)}</b></span>`,
    )
    .join('')}</div>
    <p class="purse"><strong>+${gold}</strong> ${coin} tribute${radiant ? ' · Every city is lit, so the realm sends half as much again' : ''}</p>`
}
