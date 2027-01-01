// The end of a day: what got done, what the cities send, and a line for the
// Chronicle. Closing is optional. A day left open settles itself for the same
// gold, so nothing here should read as a deadline.

import { DAWN, weekday } from './calendar.mjs'
import { planLimit } from './breakthrough-rules.mjs'
import { face } from './cast.mjs'
import { describeDecreeSummary } from './decrees.mjs'
import { dusk } from './dialogue.mjs'
import { button, esc } from './dom.mjs'
import * as G from './game.mjs'
import { coin, icon as i } from './icons.mjs'
import { caravans } from './realm.mjs'
import { num } from './say.mjs'

export const isEvening = (hour) => hour >= 17 || hour < DAWN

// What the gold button offers once the morning is done. In the evening a day
// with something in it can close, whatever is left.
export function offer(game, { next = null, reviews = 0, done = 0, hour = new Date().getHours() } = {}) {
  if (G.closedDay(game)) return 'closed'
  const open = G.closable(game)
  if (open && isEvening(hour) && G.winsOf(game, G.slotFor(game)).length) return 'close'
  if (reviews) return 'reviews'
  if (next) return 'next'
  // A plan with no room left has nothing more to ask for, finished or not.
  if (open && game.plan.length && (done === game.plan.length || game.plan.length >= planLimit(game))) return 'close'
  return 'pick'
}

// What the player has written, or null while Hartley's draft still stands.
export function written(game) {
  const rec = G.closedDay(game)
  if (rec) return rec.note || ''
  return game.entry?.day === G.slotFor(game).day ? game.entry.text : null
}

const paid = (gold, what) => `<p class="purse"><strong>+${num(gold)}</strong> ${coin} ${what}</p>`

// What the day has come to. `standing` is how the cities would count if it ended
// now, or null until a survey has looked. A closed day shows what it paid.
export function reckoning({ game, standing, crest, projectName }) {
  const slot = G.slotFor(game)
  const rec = G.closedDay(game)
  const wins = G.winsOf(game, slot)
  const plan = G.planOf(game, slot)
  const { done, gold, tribute } = G.due(game, slot, standing || {})
  const sent = rec
    ? { gold: rec.tribute, radiant: rec.radiant, cities: Object.entries(rec.sent || {}).map(([id, gold]) => ({ id, gold, stage: 'lit' })) }
    : tribute
  const bonus = rec ? rec.bonus : gold
  const finished = `${wins.length || 'Nothing'} finished`
  const [head, rest] = plan.length ? [`${done.length} of ${plan.length} planned`, wins.length || !done.length ? finished + ' · ' : ''] : [finished, '']
  const summary = G.decreeSummary(game, slot, standing || {})
  const copy = describeDecreeSummary(summary, { open: !rec })
  const decreeHtml = copy
    ? `<div class="decreeReport">${i(summary.icon, 20)}<div><strong>${esc(summary.name)}</strong><small>${esc(copy.line)}${copy.netText ? ' · ' + esc(copy.netText) : ''}</small></div></div>`
    : ''
  return `<p class="dayTotal"><strong>${head}</strong> ${rest}+${num(G.finishersOf(game, slot).reduce((sum, e) => sum + e.gold, 0))} gold${rec ? '' : ' so far'}</p>
      ${
        !wins.length
          ? '<p>Finish one task or errand today, and your lit cities will send tribute.</p>'
          : (rec ? rec.settled : standing)
            ? caravans(sent, crest, projectName, esc)
            : '<p>Tribute arrives once Meridian has looked at your projects.</p>'
      }
      ${bonus ? paid(bonus, 'for finishing the whole plan') : ''}${decreeHtml}`
}

export function closePage({ game, standing, text, ghost, carry = [], crest, projectName, advisorBtn = '', tomorrowHtml = '', hour = new Date().getHours() }) {
  const slot = G.slotFor(game)
  const rec = G.closedDay(game)
  const wins = G.winsOf(game, slot)
  const day = weekday(slot.day)
  const left = rec || !carry.length ? '' : carry.length === 1 ? `${esc(carry[0])} carries over. ` : `${carry.length} planned tasks carry over. `
  const line = dusk({ closed: !!rec, wins: wins.length, cities: new Set(wins.map((e) => e.project)).size, full: G.due(game, slot).full })
  return {
    title: rec ? 'Day closed' : 'Close the day',
    eyebrow: `${day} · ${G.date({ turn: slot.turn })}`,
    body: `<div class="storyBanner hall nightfall"><img class="view" src="art/council-hall.webp" alt="" draggable="false">${face('hartley', 'player')}
        <ol class="exchange" role="list"><li style="--n:0"><b>Hartley</b> ${esc(line)}</li></ol></div>
      <div id="reckoning">${reckoning({ game, standing, crest, projectName })}</div>
      ${tomorrowHtml}
      <div class="entryHead"><label for="note">${ghost ? 'Hartley’s entry' : 'Chronicle entry'}</label><span id="noted" role="status"></span>${advisorBtn}${button('draft', ghost ? 'Have another go' : 'Let Hartley add a line', 'text')}</div>
      <textarea id="note" name="note" rows="3" placeholder="What changed? What comes next?">${esc(text)}</textarea>
      <p class="tonight">${left}Anything that lands ${isEvening(hour) ? 'tonight' : 'later'} still counts for ${day}.</p>`,
    foot: rec
      ? button('close', 'Back to the map', 'gold', '', '', 'autofocus')
      : button('close-day', 'Close the day ' + i('right', 18), 'gold', '', '', 'autofocus') + button('close', 'Keep working', 'text'),
  }
}
