import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { answer, answersOnDay, answerTo, tidyAnswers } from './public/answers.mjs'
import { dailyBatches, judgeBatch, openBatches } from './public/batches.mjs'
import { dayAfter, dayOf } from './public/calendar.mjs'
import { checkCard } from './public/check-desk.mjs'
import { dayOutlook, isMade, payDays } from './public/day-pay.mjs'
import { decreeEarnedCount } from './public/decrees.mjs'
import { draftFromCheck, followUpForm } from './public/desk.mjs'
import { handoff } from './public/handoff.mjs'
import { progress } from './public/left.mjs'
import { checksToAsk, lastLeft } from './public/question.mjs'

// Noon on a Wednesday, wherever this runs.
const AT = +new Date(2026, 2, 18, 12)
const TODAY = dayOf(AT)
const DAY = 86_400_000
const ID = 'gh:player/tidepool#14'
const pull = (number, days = 1) => ({ repo: 'player/tidepool', number, title: 'Change ' + number, url: 'https://github.com/player/tidepool/pull/' + number, at: new Date(AT - days * DAY).toISOString() })
const bell = (more = {}) => ({
  id: ID, project: 'tidepool', source: 'github', title: 'Ring the bell when the lamp goes out', status: 'todo', role: 'ready-for-human',
  url: 'https://github.com/player/tidepool/issues/14', priority: 'medium', blockedBy: [], checklist: [], remaining: ['Hear it ring from the pier'],
  merged: { count: 2, pulls: [pull(44), pull(39, 9)], at: new Date(AT).toISOString() }, ...more,
})
const inventory = (...tasks) => ({ projects: [{ id: 'tidepool', name: 'Tidepool', repo: 'player/tidepool', path: 'tidepool' }], tasks, closed: [], errors: {}, truncated: [] })
const realm = (...tasks) => {
  const inv = inventory(...tasks)
  const game = G.migrate(G.initial(inv))
  return { game, inv, tasks: () => G.catalog(inv, game, AT).tasks }
}
const say = (game, choice, more = {}) => answer(game, { task: ID, pull: pull(44).url, project: 'tidepool', asked: 'Hear it ring from the pier', choice, day: TODAY, now: AT, ...more })
const batch = (number, project = 'tidepool', title = 'Change ' + number) => ({ id: `github:player/${project}#${number}`, project, host: 'github', day: TODAY, status: 'open', lastAt: AT - 9 * DAY / 10, prs: [{ number, title, url: '' }] })

test('a person is asked about the one thing left, once some of it has merged', () => {
  assert.equal(lastLeft(bell()).text, 'Hear it ring from the pier')
  assert.equal(lastLeft(bell()).pull, pull(44).url)
  const quiet = {
    'an agent can take it': { role: 'ready-for-agent' },
    'two things are left': { remaining: ['Hear it', 'Time it'] },
    'nothing has merged': { merged: { count: 0, pulls: [], at: '' } },
    'nobody could read what merged': { merged: undefined },
    'nobody has said what is left': { remaining: undefined, checklist: [{ text: 'Hear it', done: false }] },
    'it is ticked': { ticks: [{ text: 'Hear it ring from the pier', done: true }] },
    'a pull request is open': { openPulls: [{ number: 50 }] },
    'it has open sub-issues': { hasOpenChildren: true },
    'it is blocked': { status: 'blocked' },
    'it is finished': { status: 'done' },
    'it is put away': { archived: true },
  }
  for (const [why, more] of Object.entries(quiet)) assert.equal(lastLeft(bell(more)), null, why)
})

test('the desk brings it up by itself only while the merge is fresh, and once for each', () => {
  const { game } = realm(bell())
  const asks = (t) => checksToAsk(game, [t], AT).length
  assert.equal(asks(bell()), 1)
  assert.equal(asks(bell({ merged: { count: 1, pulls: [pull(30, 8)], at: '' } })), 0, 'older work waits under Yours')
  for (const choice of ['later', 'off', 'done']) {
    say(game, choice)
    assert.equal(asks(bell()), 0, choice)
  }
  // More of the same task merged, so there is something new to ask about.
  assert.equal(asks(bell({ merged: { count: 3, pulls: [pull(51, 0), pull(44)], at: '' } })), 1)
  game.envoys = { [ID]: { thread: 't' } }
  assert.equal(asks(bell({ merged: { count: 3, pulls: [pull(51, 0)], at: '' } })), 0, 'an agent has it')
})

test('an answer counts once for the same merged work, on the day it was first given', () => {
  const { game } = realm(bell())
  say(game, 'later')
  assert.equal(answersOnDay(game, TODAY).length, 0, 'putting it off is not an answer')
  const tomorrow = dayAfter(TODAY)
  say(game, 'off', { day: tomorrow, now: AT + DAY, followUp: 'task:1' })
  assert.deepEqual([answersOnDay(game, TODAY).length, answersOnDay(game, tomorrow).length], [0, 1])
  // Changing it keeps its day and never adds a second.
  say(game, 'done', { day: dayAfter(tomorrow), now: AT + 2 * DAY })
  say(game, 'later', { day: dayAfter(tomorrow), now: AT + 2 * DAY })
  const [only] = answersOnDay(game, tomorrow)
  assert.deepEqual([only.choice, only.at, only.followUp], ['done', AT + DAY, undefined])
  assert.equal(Object.values(game.answers.days).flat().length, 1)
  assert.equal(answer(game, { task: ID, pull: '', choice: 'done', day: TODAY }), null, 'nothing names the work')
})

test('answers and verdicts make a day together, and it pays once', () => {
  const { game } = realm(bell())
  game.batches = [batch(1), batch(2), batch(3)]
  judgeBatch(game, game.batches[0].id, 'accept', { day: TODAY, now: AT })
  say(game, 'done', { now: AT + 1 })
  assert.equal(dayOutlook(game, TODAY, AT).given, 2)
  assert.deepEqual(payDays(game, { day: TODAY, now: AT }), [])
  judgeBatch(game, game.batches[1].id, 'problem', { day: TODAY, now: AT + 2 })
  const gold = game.gold
  const [paid] = payDays(game, { day: TODAY, now: AT + 3 })
  assert.ok(paid.gold >= 30)
  say(game, 'done', { task: 'gh:player/moth#9', now: AT + 4 })
  assert.deepEqual(payDays(game, { day: TODAY, now: AT + 5 }), [])
  assert.equal(game.gold, gold + paid.gold)
  assert.ok(isMade(game, TODAY))
  assert.equal(decreeEarnedCount(game, { ...G.slotFor(game, AT), day: TODAY }), 4, 'the decree is settled by the first answer')
})

test('the last thing left can complete a day when little merged, but not stand in for a batch', () => {
  const heard = () => AT + 3 * DAY
  const { game } = realm(bell())
  game.batches = [batch(1)]
  say(game, 'done')
  assert.equal(dayOutlook(game, TODAY, AT).short, false, 'a batch is still waiting')
  assert.deepEqual(payDays(game, { day: dayAfter(TODAY), heard, now: AT + DAY }), [])
  judgeBatch(game, game.batches[0].id, 'accept', { day: TODAY, now: AT + 1 })
  assert.equal(dayOutlook(game, TODAY, AT).short, true)
  assert.equal(payDays(game, { day: dayAfter(TODAY), heard, now: AT + DAY }).length, 1)
  // With nothing merged that day, one answer isn't a day's work.
  const { game: quiet } = realm(bell())
  say(quiet, 'done')
  assert.deepEqual(payDays(quiet, { day: dayAfter(TODAY), heard, now: AT + DAY }), [])
})

test('the riskiest batch still comes first after another kind of answer', () => {
  const { game } = realm(bell())
  game.batches = [batch(1), batch(2, 'moth', 'Migrate the login schema'), batch(3, 'kite'), batch(4, 'acorn')]
  const offered = () => dailyBatches(game, openBatches(game), { day: TODAY })
  assert.equal(offered().offered[0].reason, 'riskiest')
  const first = offered().offered[0].batch.id
  say(game, 'done')
  assert.deepEqual([offered().judgedCount, offered().offered.length, offered().offered[0].batch.id], [1, 2, first])
  say(game, 'done', { task: 'gh:player/moth#9' })
  say(game, 'off', { task: 'gh:player/kite#9' })
  assert.deepEqual([offered().done, offered().offered.length], [true, 0])
})

test('saying it is done ticks it, and a follow-up is ready for an agent', () => {
  const { game, tasks } = realm(bell())
  const t = tasks().get(ID)
  G.tick(game, t, lastLeft(t).text, true)
  assert.equal(progress(tasks().get(ID)).state, 'none')
  assert.equal(handoff(tasks().get(ID)).lane, 'self')
  const draft = draftFromCheck({ t, text: 'Hear it ring from the pier', pull: pull(44), projectName: 'Tidepool' })
  assert.deepEqual(draft.checklist, ['Hear it ring from the pier', 'Add or update a test covering the fix'])
  assert.match(draft.notes, /What I saw: \n\nTask: Ring the bell/)
  assert.equal(handoff({ source: 'manual', status: 'todo', role: 'ready-for-agent', title: draft.title, checklist: draft.checklist.map((text) => ({ text, done: false })) }).lane, 'send')
})

test('words from an issue stay words on the card and in the follow-up', () => {
  const bad = '<img src=x onerror=alert(1)></textarea><script>x</script> [go](javascript:alert(1))'
  const t = bell({ title: bad, remaining: [bad], merged: { count: 1, pulls: [{ ...pull(44), title: bad, url: 'https://github.com/player/tidepool/pull/44' }], at: '' } })
  for (const html of [checkCard(t, lastLeft(t), AT), followUpForm(draftFromCheck({ t, text: bad, pull: t.merged.pulls[0] }), 'Tidepool', true)])
    assert.doesNotMatch(html, /<img|<script|href="javascript|<\/textarea><script/)
  assert.match(checkCard(bell(), lastLeft(bell()), AT), /You can close the issue on GitHub\./)
  assert.match(checkCard(bell({ source: 'azure' }), lastLeft(bell({ source: 'azure' })), AT), /You can close the work item in Azure DevOps\./)
})

test('the save keeps answers, and one from before this change loads as it was', () => {
  const { game } = realm(bell())
  const before = structuredClone(game)
  assert.equal('answers' in G.migrate(before), false)
  say(game, 'done')
  const kept = structuredClone(game.answers)
  assert.deepEqual(G.migrate(structuredClone(game)).answers, kept)
  const good = kept.days[TODAY][0]
  const damaged = { days: { [TODAY]: [good, { ...good }, { ...good, pull: 'x', choice: 'maybe' }, { ...good, pull: 'y', at: 'noon' }, null, 7], nope: [good] } }
  assert.deepEqual(tidyAnswers(damaged), kept)
  for (const empty of [undefined, null, [], 'x', { days: [] }, { days: { [TODAY]: [] } }]) assert.equal(tidyAnswers(empty), null)
  assert.equal(answerTo(game, ID, good.pull).choice, 'done')
})
