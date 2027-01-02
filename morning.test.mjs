import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import * as M from './public/morning.mjs'
import { applyActivity } from './public/arrivals.mjs'
import { judgeBatch, judgeTeammateBatch, syncBatches } from './public/batches.mjs'
import { tidyDailyAgent } from './public/daily-agent.mjs'
import { payDays } from './public/day-pay.mjs'
import { proclaim } from './public/decrees.mjs'
import { answerVerdict, settleVerdicts, tellVerdicts, waitingVerdicts } from './public/outcomes.mjs'
import { rules } from './public/rules.mjs'
import { pins } from './fixtures.mjs'

const at = (date, hour = 12, minute = 0) => +new Date(2026, 9, date, hour, minute)
mock.timers.enable({ apis: ['Date'], now: at(5) })

const cities = pins[0]
const lights = new Map(cities.map((id) => [id, { stage: 'lit' }]))
const title = (id) => id[0].toUpperCase() + id.slice(1)
function realm() {
  mock.timers.setTime(at(5))
  const projects = cities.map((id) => ({ id, name: title(id), repo: 'player/' + id }))
  const inventory = {
    projects,
    tasks: cities.flatMap((id) => [1, 2, 3, 4].map((n) => ({
      id: id + n, project: id, source: 'github', title: `${title(id)} ${n}`, ref: '#' + n, status: 'todo', blockedBy: [], requires: '', checklist: [],
    }))),
  }
  const r = { inventory, game: G.initial(inventory) }
  r.task = (id) => G.catalog(inventory, r.game).tasks.get(id)
  r.finish = (...ids) => ids.forEach((id) => assert.ok(G.complete(r.game, r.task(id))))
  r.land = (id, n, time) =>
    applyActivity(r.game, inventory, [{
      kind: 'pr', project: id, repo: 'player/' + id, number: n, title: 'Work', personal: true,
      url: `https://github.com/player/${id}/pull/${n}`, at: new Date(time).toISOString(),
    }])
  r.settle = () => { G.roll(r.game); return G.settleDays(r.game, () => ({ lights })) }
  r.go = (date, hour = 9) => { mock.timers.setTime(at(date, hour)); r.settle() }
  r.read = () => { M.read(r.game); return M.lastReport(r.game) }
  r.page = (more = {}) => M.reportPage({ game: r.game, story: M.lastReport(r.game), crest: () => '', projectName: title, light: lights, ...more })
  return r
}
const words = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const paid = (game) => game.history.reduce((n, e) => n + Math.max(0, e.gold || 0), 0)

test('a new player starts with a task and meets the council the next morning', () => {
  const r = realm()
  assert.equal(M.stepOf(r.game), 'first')
  r.finish('tidepool1')
  assert.equal(M.stepOf(r.game), 'first', 'nothing else is asked that day')
  r.go(6, 3)
  assert.equal(M.stepOf(r.game), 'first', 'a late night is still the first day')
  r.go(6)
  assert.equal(M.stepOf(r.game), 'report')
  r.read()
  assert.equal(M.stepOf(r.game), 'council')
})

test('opening the game without playing leaves the first day waiting', () => {
  const r = realm()
  r.go(9)
  assert.equal(M.stepOf(r.game), 'first')
})

test('the turn panel keeps the report until the next day, even when it is closed at once', () => {
  const r = realm()
  r.finish('tidepool1')
  assert.equal(M.againEntry(r.game), '', 'a first day has no report')
  r.go(6)
  assert.equal(M.againEntry(r.game), '', 'the gold button offers a report nobody has read')
  const total = r.read().total
  assert.match(M.againEntry(r.game), /data-act="report"[^>]*>.*Morning report.*Read again/)
  assert.match(words(M.againEntry(r.game, true)), /^Report$/, 'it shortens beside the dispatch')
  M.finish(r.game, 'council')
  M.finish(r.game, 'planned')
  r.finish('moth1')
  r.game = G.migrate(JSON.parse(JSON.stringify(r.game)), r.inventory)
  assert.ok(M.againEntry(r.game), 'it stays once work starts, and after a reload')
  assert.equal(M.lastReport(r.game).total, total, 'and tells the same story')
  G.closeDay(r.game, () => ({ lights }))
  assert.equal(M.stepOf(r.game), 'closed')
  assert.ok(M.againEntry(r.game), 'closing the day keeps it too')
  r.go(7)
  assert.equal(M.stepOf(r.game), 'report')
  assert.equal(M.againEntry(r.game), '', 'a new report replaces it')
  r.read()
  r.go(8)
  assert.equal(M.stepOf(r.game), 'council')
  assert.equal(M.againEntry(r.game), '', 'a quiet morning has no report of its own')
})

test('an older save that never kept its last report offers no way back to one', () => {
  const r = realm()
  r.finish('tidepool1')
  r.go(6)
  r.read()
  delete r.game.rise.was
  assert.equal(M.againEntry(r.game), '')
  assert.equal(M.lastReport(r.game), null)
})

test('the button leads through the morning, and any step can be skipped', () => {
  const r = realm()
  r.finish('tidepool1')
  r.go(6)
  assert.equal(M.stepOf(r.game), 'report')
  r.read()
  M.finish(r.game, 'council')
  assert.equal(M.stepOf(r.game), 'plan', 'deciding later moves on')
  M.finish(r.game, 'planned')
  assert.equal(M.stepOf(r.game), 'work', 'an empty plan is fine')
  r.game = G.migrate(JSON.parse(JSON.stringify(r.game)), r.inventory)
  assert.equal(M.stepOf(r.game), 'work', 'the steps survive a reload')
  r.finish('moth1')
  assert.equal(M.stepOf(r.game), 'work', 'work never brings the report back that day')
  r.go(7)
  assert.equal(M.stepOf(r.game), 'report', 'the next day starts again')
})

test('a quiet morning has no report, and work that day does not make one', () => {
  const r = realm()
  r.finish('tidepool1')
  r.go(6)
  r.read()
  r.go(7)
  assert.equal(M.stepOf(r.game), 'council')
  assert.ok(proclaim(r.game, 'tour', 0))
  assert.equal(M.stepOf(r.game), 'plan')
  r.finish('moth1')
  assert.equal(M.stepOf(r.game), 'plan')
  r.go(8)
  assert.equal(M.stepOf(r.game), 'report')
})

test('a day that only held a plan is nothing to report', () => {
  const r = realm()
  r.finish('tidepool1')
  r.go(6)
  r.read()
  assert.ok(G.plan(r.game, r.task('moth1')))
  r.go(7)
  assert.equal(M.stepOf(r.game), 'council')
})

test('every report adds up, and together they cover everything once', () => {
  const r = realm()
  const start = r.game.gold
  let told = 0
  for (const [day, ids] of [[5, ['tidepool1', 'tidepool2', 'moth1']], [6, ['foxglove1']], [7, []], [8, ['moth2', 'moth3']]]) {
    r.go(day)
    if (M.stepOf(r.game) === 'report') told += r.read().total
    r.finish(...ids)
  }
  r.go(9)
  const last = r.read()
  told += last.total
  assert.equal(told, paid(r.game))
  assert.equal(r.game.gold, start + told)
  assert.deepEqual(last.cities.map(({ id, events }) => [id, events.length]), [['moth', 2]])
  assert.equal(last.total, last.cities[0].gold + last.tribute[0].gold)
})

test('late news keeps its own row and never repeats what was read', () => {
  const r = realm()
  r.finish('tidepool1')
  r.go(6)
  const first = r.read()
  r.finish('moth1')
  // Monday's merge is reported on Tuesday evening, after Monday settled.
  mock.timers.setTime(at(6, 20))
  r.land('foxglove', 9, at(5, 18))
  r.settle()
  assert.deepEqual(M.lastReport(r.game), first, 'the report already read stays as it was')
  r.go(7)
  const story = r.read()
  assert.deepEqual(story.cities.map((c) => c.id), ['moth'])
  assert.deepEqual(story.late.filter((e) => e.kind === 'complete').map((e) => e.project), ['foxglove'])
  assert.match(words(r.page().body), /Late news from Monday Foxglove finished one more \+10/)
  assert.equal(first.total + story.total, paid(r.game))
})

test('a difference in tribute shows even when it comes alone', () => {
  const r = realm()
  r.finish('tidepool1', 'tidepool2')
  r.go(6)
  const first = r.read()
  // One more raises Tidepool a level, so its caravan would have carried more.
  r.land('tidepool', 9, at(5, 18))
  r.settle()
  r.go(7)
  const story = r.read()
  const [more] = story.late.filter((e) => e.kind === 'late')
  assert.ok(more.gold > 0)
  assert.equal(story.tribute.length, 0, 'it is not counted as tribute from another day')
  assert.equal(first.total + story.total, paid(r.game))
})

test('several days away become one report that never counts the days', () => {
  const r = realm()
  r.finish('tidepool1')
  r.go(6)
  r.read()
  M.finish(r.game, 'planned')
  mock.timers.setTime(at(12, 9))
  r.land('moth', 9, at(7, 12))
  r.land('foxglove', 9, at(8, 12))
  r.settle()
  const story = r.read()
  const page = r.page({ hour: 9 })
  assert.equal(page.title, 'Welcome back')
  assert.equal(story.tribute.length, 2, 'each day with work sends its own')
  assert.match(page.body, /There you are!/)
  assert.match(words(page.body), /Day by day Wednesday 1 task in 1 city .* Thursday 1 task in 1 city/)
  assert.doesNotMatch(words(page.body), /\b(missed|days away|days ago|streak)\b/i)
  assert.equal(M.stepOf(r.game), 'council')
})

test('a long list folds after five cities', () => {
  const r = realm()
  r.finish(...cities.slice(0, 5).map((id) => id + 1), 'lanternfish1')
  r.go(6)
  r.read()
  assert.doesNotMatch(r.page().body, /newsfold/, 'hiding one row would save nothing')
  const far = realm()
  far.finish(...cities.map((id) => id + 1))
  far.land('saltmarsh', 9, at(5, 18))
  far.inventory.projects.push({ id: 'kite', name: 'Kite', repo: 'player/kite' })
  far.land('kite', 9, at(5, 19))
  far.go(6)
  const story = far.read()
  assert.equal(story.cities.length, 7)
  assert.match(words(far.page().body), /2 more cities/)
})

test('a report opened before the first survey says tribute is coming', () => {
  const r = realm()
  r.finish('tidepool1')
  mock.timers.setTime(at(6, 9))
  G.roll(r.game)
  r.read()
  assert.match(words(r.page().body), /Tribute Arrives once/)
  r.settle()
  assert.match(words(r.page().body), /Tribute Arrives once/, 'it waits until the page can draw it')
  assert.ok(M.catchUp(r.game))
  assert.match(words(r.page().body), /Tribute Six cities sent caravans \+\d/)
  assert.equal(M.lastReport(r.game).total, paid(r.game))
  assert.ok(!M.catchUp(r.game), 'drawing it again changes nothing')
  r.go(7)
  assert.equal(M.news(r.game).total, 0, 'the next report has nothing to repeat')
})

test('a day that settles after its report was closed is told in the next one', () => {
  const r = realm()
  r.finish('tidepool1', 'tidepool2', 'moth1')
  for (const id of ['foxglove1', 'foxglove2', 'foxglove3']) assert.ok(G.plan(r.game, r.task(id)))
  r.finish('foxglove1', 'foxglove2', 'foxglove3')
  mock.timers.setTime(at(6, 9))
  G.roll(r.game)
  const first = r.read()
  assert.equal(first.total, paid(r.game), 'only the work itself so far')
  r.settle()
  // Even work that lands late the same day must not muddle the two.
  r.land('tidepool', 9, at(5, 18))
  r.settle()
  r.game = G.migrate(JSON.parse(JSON.stringify(r.game)), r.inventory)
  assert.deepEqual([M.lastReport(r.game).total, M.lastReport(r.game).waiting], [first.total, true])
  r.go(7)
  assert.equal(M.stepOf(r.game), 'report', 'tribute alone is worth telling')
  const story = r.read()
  assert.equal(first.total + story.total, paid(r.game))
  assert.match(words(r.page().body), /Late news from Monday Tidepool finished one more \+\d+ .*Full plan \+\d+/)
  assert.ok(story.late.find((e) => e.after).tribute > 0)
  r.go(8)
  assert.notEqual(M.stepOf(r.game), 'report', 'it is told only once')
})

test('work after closing shows in the next report, with the tribute it added', () => {
  const r = realm()
  r.finish('tidepool1')
  mock.timers.setTime(at(5, 18))
  // Only one city is lit when the day closes. The evening's work lights another.
  const lit = (...ids) => () => ({ lights: new Map(cities.map((id) => [id, { stage: ids.includes(id) ? 'lit' : 'misted' }])) })
  const early = G.closeDay(r.game, lit('tidepool')).tribute
  r.finish('moth1')
  mock.timers.setTime(at(6, 9))
  G.roll(r.game)
  G.settleDays(r.game, lit('tidepool', 'moth'))
  const story = r.read()
  assert.deepEqual(story.cities.map((c) => c.id).sort(), ['moth', 'tidepool'], 'both count for Monday')
  assert.equal(story.total, paid(r.game))
  assert.equal(story.tribute.length, 1, 'one day, one line')
  const { gold, more } = story.tribute[0]
  assert.ok(more > 0)
  assert.equal(gold, early + more)
  const text = words(r.page().body)
  assert.match(text, new RegExp(`More tribute, once the day was over \\+${more}`))
  assert.doesNotMatch(text, /half as much again/)
})

test('a day can wait through more than one report', () => {
  const r = realm()
  r.finish('tidepool1')
  mock.timers.setTime(at(6, 9))
  G.roll(r.game)
  let told = r.read().total
  r.finish('moth1')
  mock.timers.setTime(at(7, 9))
  G.roll(r.game)
  told += r.read().total
  r.go(8)
  const last = r.read()
  told += last.total
  assert.equal(told, paid(r.game))
  assert.deepEqual(last.late.map((e) => e.day).sort(), ['2026-10-05', '2026-10-06'])
  assert.match(words(r.page().body), /Late news from Monday and Tuesday Settled after you read the last report/)
})

test('a report opened again keeps the caravans it told', () => {
  const r = realm()
  r.finish('tidepool1', 'tidepool2')
  r.go(6)
  r.read()
  const before = r.page().body
  r.land('tidepool', 9, at(5, 18))
  r.settle()
  assert.equal(r.page().body, before)
})

test('an older save opens with its last day of work, and only once', () => {
  const r = realm()
  r.finish('tidepool1', 'moth1')
  for (const key of ['rise', 'since', 'day', 'dawn']) delete r.game[key]
  for (const e of r.game.history) delete e.day
  mock.timers.setTime(at(6, 9))
  r.game = G.migrate(JSON.parse(JSON.stringify(r.game)), r.inventory)
  r.settle()
  const gold = r.game.gold
  assert.equal(M.stepOf({ ...r.game, turn: 2 }), 'report')
  const story = r.read()
  assert.equal(story.cities.length, 2)
  assert.equal(story.late.length, 0)
  assert.equal(r.game.gold, gold, 'reading pays nothing')
  r.go(7)
  assert.notEqual(M.stepOf(r.game), 'report')
})

test('an older save that has been quiet for days still opens with its last day of work', () => {
  const r = realm()
  r.finish('tidepool1')
  r.go(6)
  r.finish('moth1', 'moth2')
  r.go(7)
  assert.equal(r.game.day, '', 'the last day of work has settled')
  delete r.game.rise
  mock.timers.setTime(at(10, 9))
  r.game = G.migrate(JSON.parse(JSON.stringify(r.game)), r.inventory)
  r.settle()
  assert.equal(M.stepOf(r.game), 'report')
  const story = r.read()
  assert.deepEqual(story.cities.map(({ id, events }) => [id, events.length]), [['moth', 2]])
  assert.equal(story.tribute.length, 1)
  assert.equal(story.total, paid(r.game) - r.game.history.filter((e) => G.dayFor(r.game, e) === '2026-10-05').reduce((n, e) => n + e.gold, 0))
  r.go(11)
  assert.notEqual(M.stepOf(r.game), 'report', 'and only once')
  // Work done before upgrading today doesn't hide it.
  const busy = realm()
  busy.finish('tidepool1')
  busy.go(9)
  busy.finish('moth1')
  delete busy.game.rise
  busy.game = G.migrate(JSON.parse(JSON.stringify(busy.game)), busy.inventory)
  assert.deepEqual(busy.read().cities.map((c) => c.id), ['tidepool'])
})

test('the picture goes to the city that changed most', () => {
  const r = realm()
  const row = (project, before, after) => ({ project, before, after, events: [] })
  const order = M.ranked(r.game, [row('moth', 13, 17), row('tidepool', 2, 3), row('foxglove', 5, 6), row('elsewhere', 0, 9)])
  assert.deepEqual(order.map((x) => x.project), ['tidepool', 'foxglove', 'moth', 'elsewhere'])
})

test('cards keep their places as tasks come and go', () => {
  assert.deepEqual(M.arrange([], ['a', 'b', 'c']), ['a', 'b', 'c'])
  assert.deepEqual(M.arrange(['a', 'b', 'c'], ['a', 'c', 'b']), ['a', 'b', 'c'], 'adding one moves nothing')
  assert.deepEqual(M.arrange(['a', 'b', 'c'], ['a', 'c', 'd']), ['a', 'd', 'c'], 'a new one takes the gap')
  assert.deepEqual(M.arrange(['a', 'b', 'c'], ['c']), ['', '', 'c'])
})

test('a card says why its task matters today', () => {
  const r = realm()
  assert.ok(G.plan(r.game, r.task('moth1')))
  r.finish('tidepool1')
  r.go(6)
  assert.equal(M.why(r.game, r.task('moth1'), lights), 'Carried over from yesterday')
  assert.equal(M.why(r.game, r.task('foxglove1'), new Map([['foxglove', { stage: 'misted' }]])), 'Would lift the mist')
})

test('titles and links from a code host cannot add markup', () => {
  const r = realm()
  r.finish('tidepool1')
  const [e] = r.game.history
  Object.assign(e, { title: '<img src=x onerror=alert(1)>', url: 'javascript:alert(1)' })
  r.go(6)
  r.read()
  assert.doesNotMatch(r.page().body, /<img src=x|javascript:/)
})

// Verdicts given on Monday the 5th, read from Thursday the 8th on.
function judged({ agent = true } = {}) {
  const r = realm()
  if (agent) r.game.dailyAgent = { ...tidyDailyAgent(), enabled: true }
  r.follow = () => settleVerdicts(r.game, { heard: () => Date.now() })
  r.follow()
  r.merge = (id, n, date, more = {}) => {
    const [batch] = syncBatches(r.game, r.inventory, [{
      kind: 'pr', project: id, repo: 'player/' + id, number: n, title: 'Work', personal: true,
      url: `https://github.com/player/${id}/pull/${n}`, at: new Date(at(date, 10, n)).toISOString(),
    }])
    return Object.assign(batch, { kind: 'feature', sortedPrs: [n] }, more)
  }
  r.go = (date, hour = 9) => { mock.timers.setTime(at(date, hour)); r.settle(); r.follow() }
  r.waiting = () => waitingVerdicts(r.game, { heard: () => Date.now() })
  return r
}

test('the morning report says what became of each verdict, and being right pays nothing', () => {
  const r = judged()
  const [kept, broken, real] = ['tidepool', 'moth', 'foxglove'].map((id, n) => r.merge(id, n + 1, 5))
  judgeBatch(r.game, kept.id, 'accept')
  judgeBatch(r.game, broken.id, 'accept')
  judgeBatch(r.game, real.id, 'problem', { followUp: 'foxglove1' })
  payDays(r.game)
  r.finish('foxglove1')
  const fix = r.merge('moth', 9, 6, { kind: 'repair', repairOf: { batchId: broken.id, reason: 'Restores the <b>lamp</b>', disputed: false } })
  r.go(7)
  r.read()
  r.go(8)
  assert.equal(M.stepOf(r.game), 'report', 'the news is worth a report on its own')
  const story = r.read()
  assert.equal(story.total, 0)
  const { body } = r.page()
  assert.match(words(body), /No caravans overnight, but there’s word from the review desk\. News since yesterday morning/)
  assert.doesNotMatch(words(body), /\+\d/)
  assert.match(words(body), /Tidepool · Held up You accepted #1 on Monday, and no later work had to repair it\./)
  assert.match(words(body), /Foxglove · The problem was real You found a problem in #3 on Monday, and its follow-up is finished\./)
  assert.match(words(body), new RegExp(`Moth · Needed a repair You accepted #2 on Monday\\. #9 repaired it: Restores the &lt;b&gt;lamp&lt;/b&gt;\\.`))
  assert.doesNotMatch(words(body), /You keep the/)
  assert.match(body, new RegExp(`data-act="dispute-repair" data-id="${fix.id}"[^>]*>#9 wasn’t a repair`))

  // Read once. The last report still tells it, and the next one doesn't.
  assert.equal(r.page().body, body)
  r.go(9)
  assert.equal(M.stepOf(r.game), 'council')
})

test('a question makes a report, and other waiting doesn’t', () => {
  const asked = judged({ agent: false })
  const batch = asked.merge('tidepool', 1, 5)
  asked.finish('tidepool1')
  judgeBatch(asked.game, batch.id, 'accept')
  asked.go(6)
  asked.read()
  asked.go(7)
  assert.equal(M.stepOf(asked.game), 'council')
  asked.go(8)
  assert.equal(M.stepOf(asked.game), 'report')
  asked.read()
  const { body } = asked.page()
  assert.match(words(body), /Tidepool · Did it hold up\? You accepted #1 on Monday\. The daily agent is off, so you decide\. It held up It needed a repair Open batch/)
  assert.match(body, new RegExp(`data-id="yes\\|${batch.id}"[^>]*aria-label="It held up: Tidepool #1"`))
  answerVerdict(asked.game, batch.id, true)
  tellVerdicts(asked.game, asked.game.rise.on)
  assert.match(words(asked.page().body), /Tidepool · Held up You accepted #1 on Monday, and you say it held up\./)
  assert.equal(M.lastReport(asked.game).total, 0)

  const waits = judged()
  waits.finish('moth1')
  judgeBatch(waits.game, waits.merge('moth', 2, 5).id, 'accept')
  waits.merge('moth', 3, 6, { kind: undefined })
  waits.go(6)
  waits.read()
  waits.go(8)
  assert.equal(M.stepOf(waits.game), 'council')
  assert.match(words(waits.page({ waiting: waits.waiting() }).body), /Moth · Still waiting You accepted #2 on Monday\. The daily agent hasn’t sorted all the later work in Moth\. Meridian keeps checking until October 12\./)

  // A week on, it says why nothing more was paid.
  waits.go(12)
  assert.equal(M.stepOf(waits.game), 'report')
  assert.equal(waits.read().total, 0)
  assert.match(words(waits.page().body), new RegExp(`Moth · Can’t tell You accepted #2 on October 5\\. The daily agent didn’t sort all the later work in Moth within a week\\.`))
})

test('a question about a teammate’s change names nobody, and many verdicts fold', () => {
  const r = judged()
  judgeTeammateBatch(r.game, {
    id: 'teammate:github:player/moth#40', teammate: true, project: 'moth', host: 'github', repo: 'player/moth',
    prs: [{ number: 40, title: 'Secret plan', url: 'https://example.org', at: '', author: 'robin' }],
  }, 'problem')
  r.go(8)
  r.read()
  const { body } = r.page()
  assert.match(words(body), /Moth · Was the problem real\? You found a problem in a teammate’s change \(#40\) on Monday\. Only you see this\. It was real It wasn’t/)
  assert.doesNotMatch(body, /robin|Secret plan|example\.org/)

  const busy = judged({ agent: false })
  for (const [date, from] of [[5, 0], [6, 3], [7, 6]]) {
    if (date > 5) busy.go(date)
    for (const n of [1, 2, 3]) judgeBatch(busy.game, busy.merge(cities[n], from + n, date).id, 'accept')
  }
  busy.go(10)
  busy.read()
  const html = busy.page().body
  assert.match(words(html), /4 more verdicts/)
  assert.equal(html.match(/newsline outcomeLine/g).length, 9)
})

test('the morning report says how a day was made, and lists two together', () => {
  const r = judged()
  const give = (date, ...numbers) => {
    for (const n of numbers) judgeBatch(r.game, r.merge(cities[n % 3], n, date).id, 'accept')
    return payDays(r.game, { heard: () => Date.now() })
  }
  const [{ gold }] = give(5, 1, 2, 3, 4)
  r.finish('tidepool1')
  const task = r.game.history[0].gold
  r.go(6)
  assert.equal(M.stepOf(r.game), 'report')
  assert.equal(r.read().cities[0].gold, task)
  assert.equal(M.lastReport(r.game).total, r.game.gold - G.initial(r.inventory).gold, 'it adds up to what the day brought')
  assert.match(words(r.page().body), new RegExp(`A day made at the review desk You answered four questions \\+${gold}`))

  // Two days with nothing finished are news too: one made by three verdicts, and
  // one by judging the only batch.
  give(6, 11, 12, 13)
  r.go(7)
  assert.equal(give(7, 21).length, 0)
  r.go(8)
  const [short] = payDays(r.game, { heard: () => Date.now() })
  assert.equal(short.day, '2026-10-07')
  assert.equal(M.stepOf(r.game), 'report')
  r.read()
  const html = words(r.page().body)
  assert.match(html, /Two days made at the review desk \+\d+ Wednesday: You judged all your merged work \+\d+ Tuesday: You answered three questions \+\d+/)
})

test('a short day paid after the report was read is told the next morning', () => {
  const r = judged()
  judgeBatch(r.game, r.merge('tidepool', 1, 5).id, 'accept')
  r.finish('tidepool1')
  r.go(6)
  r.read()
  const [{ gold }] = payDays(r.game, { heard: () => Date.now() })
  assert.doesNotMatch(words(r.page().body), /review desk/, 'the report reads as it did')
  r.go(7)
  assert.equal(M.stepOf(r.game), 'report')
  assert.equal(r.read().total, gold)
  const html = words(r.page().body)
  assert.match(html, new RegExp(`Late news from Monday Settled after you read the last report \\+${gold} A day made at the review desk`))
  assert.doesNotMatch(html, /tribute for work/)
})
