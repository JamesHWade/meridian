import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as G from './public/game.mjs'
import { brief, draftedBrief, draftKey, scoutBrief } from './public/brief.mjs'
import { cleanupSteps } from './public/cleanup.mjs'
import { batchFinishView, choices, finishView } from './public/desk.mjs'
import { rank } from './public/dispatch.mjs'
import { checksFrom, envoys, findings, finishLine, handoff, keepFindings, send } from './public/handoff.mjs'
import { facts, firstLine, leftLine, leftPanel, line, MENTIONS, progress, scoutOf, tidyScouted } from './public/left.mjs'
import { dayPage } from './public/morning.mjs'
import { ago } from './public/say.mjs'

// Noon on a Wednesday, wherever this runs.
const AT = +new Date(2026, 2, 18, 12)
const DAY = 86_400_000
const pull = (number, days = 1, repo = 'player/tidepool') => ({
  repo,
  number,
  title: 'Change ' + number,
  url: `https://github.com/${repo}/pull/${number}`,
  at: new Date(AT - days * DAY).toISOString(),
})
const merged = (...numbers) => ({
  count: numbers.length,
  pulls: numbers.map((n, i) => pull(n, i + 1)),
  at: new Date(AT - 20 * 60_000).toISOString(),
})
const item = (text, done = false) => ({ text, done })
const READ = { id: 'gh:player/tidepool#24', project: 'tidepool', source: 'github', ref: '#24', url: 'https://github.com/player/tidepool/issues/24', title: 'Keep a year of tide readings', status: 'todo', role: '', notes: '', blockedBy: [], requires: '', checklist: [] }
const task = (fields) => ({ ...READ, unlocks: [], waiting: [], ...fields })
const line3 = [item('Say so on the tide page'), item('Say so in the letter'), item('Say so on the printed page')]
const two = [{ ...line3[0], done: true }, { ...line3[1], done: true }, line3[2]]

function realm(...fields) {
  const inventory = {
    projects: [{ id: 'tidepool', name: 'Tidepool', path: 'code/tidepool', repo: 'player/tidepool' }, { id: 'moth', name: 'Moth', path: 'code/moth', repo: 'player/moth' }],
    tasks: fields.map((f, n) => ({ ...READ, id: 'gh:player/tidepool#' + (n + 1), ref: '#' + (n + 1), ...f })),
  }
  const game = G.initial(inventory)
  return { inventory, game, world: () => ({ game, now: AT, ...G.catalog(inventory, game, AT) }) }
}

test('a finish line with nothing ticked never counts as what is left', () => {
  for (const many of [undefined, merged(), merged(1), merged(1, 2)]) {
    const t = task({ checklist: line3, merged: many })
    assert.equal(progress(t).state, 'finish')
    assert.deepEqual(line(t), { word: 'Done when', text: 'Say so on the tide page' })
    assert.ok(!facts(t).join().includes('left'))
  }
  // Three merged pull requests and no ticks: nobody knows.
  const t = task({ checklist: line3, merged: merged(...Array(MENTIONS).keys()) })
  assert.deepEqual(line(t), { word: '', text: 'Nobody has said what’s left' })
  assert.deepEqual(facts(t), ['3 merged'])
  assert.deepEqual(line(task({ merged: merged(1, 2, 3) })), line(t))
})

test('ticks and a list of what remains say what is left, however much has merged', () => {
  const t = task({ checklist: two, merged: merged(1, 2, 3, 4) })
  assert.deepEqual(line(t), { word: 'Left', text: 'Say so on the printed page' })
  assert.deepEqual(facts(t), ['1 of 3 left', '4 merged'])
  // What a task lists as remaining is newer than its finish line.
  const said = task({ checklist: line3, remaining: ['Hear it from the pier'], merged: merged(1, 2, 3) })
  assert.deepEqual(line(said), { word: 'Left', text: 'Hear it from the pier' })
  assert.deepEqual(facts(said), ['3 merged'])
  assert.deepEqual(facts(task({ remaining: ['One', 'Two'] })), ['2 left'])
})

test('a count nobody could read never reads as none', () => {
  const unread = task({ checklist: line3 })
  assert.equal(progress(unread).merged, null)
  assert.deepEqual(facts(unread), [])
  assert.equal(G.smallPrint(unread, {}), 'Has a finish line')
  assert.ok(!leftPanel(unread, AT).includes('No merged'))
  assert.deepEqual(facts(task({ checklist: line3, merged: merged() })), ['Nothing merged yet'])
  // With no finish line there is nothing to add.
  assert.equal(line(task({ merged: merged() })), null)
  assert.equal(G.smallPrint(task({ merged: merged() }), {}), 'No finish line yet')
})

test('the small print keeps an urgent reason and drops one the line already gives', () => {
  const late = task({ checklist: two, merged: merged(1, 2), due: '2026-01-01', lead: false })
  assert.match(G.smallPrint(late, {}), /^Overdue by \d+ days · 1 of 3 left · 2 merged$/)
  assert.equal(G.smallPrint(task({ checklist: two, merged: merged(1, 2) }), {}), '1 of 3 left · 2 merged')
  assert.equal(G.smallPrint(task({ merged: merged(1, 2, 3, 4, 5) }), {}), '5 merged')
  assert.equal(G.smallPrint(task({ role: 'ready-for-human', remaining: ['Hear it'], merged: merged(1, 2, 3) }), {}), 'Marked for a person · 3 merged')
  assert.equal(G.smallPrint(task({ merged: merged(1) }), {}), 'No finish line yet · 1 merged')
})

test('a task nobody has sized up goes to a scout, unless a person was named', () => {
  const unsaid = { merged: merged(1, 2, 3), checklist: line3 }
  for (const role of ['', 'ready-for-agent', 'needs-triage'])
    assert.deepEqual(handoff(task({ ...unsaid, role })), { lane: 'scout', why: 'Nobody has said what’s left', told: true }, role)
  assert.equal(handoff(task({ ...unsaid, role: 'ready-for-human' })).lane, 'self')
  assert.equal(handoff(task({ ...unsaid, role: 'needs-info' })).lane, 'self')
  assert.equal(handoff(task({ ...unsaid, checklist: two })).lane, 'send')
  assert.equal(handoff(task({ remaining: ['Hear it'] })).lane, 'send')
  // Nothing is left to build, so the last look is the player's.
  assert.equal(handoff(task({ checklist: two.map((c) => ({ ...c, done: true })) })).lane, 'self')
})

test('Morning dispatch moves it to Scout and a finish line there is no handicap', () => {
  const { world } = realm(
    { title: 'Measure the tide', checklist: line3, merged: merged(1, 2, 3) },
    { title: 'Print the songs', checklist: line3, merged: merged() },
    { title: 'Investigate the fog', merged: merged() },
  )
  const pools = rank(world())
  assert.deepEqual(pools.send, ['gh:player/tidepool#2'])
  assert.deepEqual(pools.scout, ['gh:player/tidepool#1', 'gh:player/tidepool#3'])
})

test('a tick in Meridian follows its words onto either list', () => {
  const { game, world } = realm({ checklist: line3, merged: merged(1, 2, 3) }, { remaining: ['Hear it', 'See it'] })
  const t = (n) => world().tasks.get('gh:player/tidepool#' + n)
  G.tick(game, t(1), line3[0].text, true)
  assert.equal(progress(t(1)).state, 'left')
  assert.deepEqual(facts(t(1)), ['2 of 3 left', '3 merged'])
  G.tick(game, t(1), line3[0].text, false)
  assert.equal(progress(t(1)).state, 'unsaid')
  G.tick(game, t(2), 'Hear it', true)
  assert.deepEqual(line(t(2)), { word: 'Left', text: 'See it' })
  assert.deepEqual(facts(t(2)), ['1 of 2 left'])
  G.tick(game, t(2), 'See it', true)
  assert.equal(progress(t(2)).state, 'none')
  assert.equal(game.changes['gh:player/tidepool#2'].ticks.length, 2)
  // A saved copy can't be counted again, so it must not keep the count.
  assert.ok(!('merged' in game.copies['gh:player/tidepool#1']))
})

test('a save and a list from before this change look as they did', () => {
  const { world } = realm({ checklist: line3 }, {})
  const [one, none] = [...world().tasks.values()]
  assert.deepEqual(handoff(one).lane + handoff(none).lane, 'sendsend')
  assert.equal(line(none), null)
  assert.equal(leftPanel(none), '')
})

test('one line has room for one plain sentence', () => {
  assert.equal(firstLine('**Bell.** Ring `bell` at [dusk](https://x.test/a). Then stop.'), 'Bell. Ring bell at dusk')
  assert.equal(firstLine('Read old tide files, e.g. the ones from 1998, without losing any.'), 'Read old tide files, e.g. the ones from 1998, without losing any')
  const long = firstLine('word '.repeat(60))
  assert.ok(long.length <= 140 && long.endsWith('word…'))
  assert.match(leftLine(task({ remaining: ['<img src=x onerror=alert(1)>'] })), /<b>Left:<\/b> &lt;img/)
  // Cleanup lists its steps, which don't say when it is done.
  assert.equal(line(task({ checklist: cleanupSteps.map((text) => item(text)) })), null)
  assert.equal(line(task({ checklist: two, status: 'done' })), null)
})

test('the line skips what an item says is done already', () => {
  const left = (text) => line(task({ remaining: [text] })).text
  assert.equal(left('#119 — The lamp shipped in #166. Verify who relights it after a storm.'), 'Verify who relights it after a storm')
  assert.equal(left('Landmarks shipped in #150. The fix in #179 passed at every width. Record a walk by keyboard.'), 'Record a walk by keyboard')
  assert.equal(left('Hang the bell once #12 has merged. Then ring it from the pier.'), 'Hang the bell once #12 has merged')
  assert.equal(left('The bell was released in #12.'), 'The bell was released in #12', 'there is nothing else to show')
  assert.equal(line(task({ checklist: [item('The lamp shipped in #166. It burns all night.')] })).text, 'The lamp shipped in #166', 'a finish line is not skipped')
})

test('the task’s page lists what merged, newest first, and when that was read', () => {
  const seven = { count: 23, pulls: Array.from({ length: 10 }, (_, n) => pull(60 - n, n * 9 + 3)), at: new Date(AT - 20 * 60_000).toISOString() }
  const page = leftPanel(task({ merged: seven }), AT)
  assert.match(page, /Nobody has said\.<\/b> 23 merged pull requests mention this task, and the issue doesn’t say which parts they finished/)
  assert.ok(page.indexOf('#60') < page.indexOf('#59'))
  assert.match(page, /3 days ago/)
  assert.match(page, /GitHub read 20 minutes ago/)
  assert.match(page, /<summary>18 older<\/summary>/)
  assert.match(page, /Only the newest 10 are listed/)
  const five = leftPanel(task({ merged: merged(1, 2, 3, 4, 5) }), AT)
  assert.match(five, /Five merged pull requests/)
  assert.ok(!five.includes('<details'))
  const nasty = { ...merged(1), pulls: [{ ...pull(1), title: '<script>' }] }
  assert.match(leftPanel(task({ merged: nasty }), AT), /One merged pull request mentions this task\.[\s\S]*&lt;script&gt;/)
  assert.match(leftPanel(task({ source: 'azure', merged: merged(1, 2, 3) }), AT), /Three completed pull requests are linked to this work item[\s\S]*Azure DevOps read/)
  assert.match(leftPanel(task({ checklist: two }), AT), /1 of 3<\/b> is still open/)
})

test('a build brief says what is left and which merged work to read, without their titles', () => {
  const { world } = realm({ checklist: two, merged: merged(52, 49) }, { merged: merged(1, 2, 3) }, { checklist: line3, merged: merged() }, { remaining: ['Hear it'], merged: { ...merged(7), pulls: [pull(7, 1, 'player/charts')] } })
  const { projects, tasks } = world()
  const text = (n) => brief(tasks.get('gh:player/tidepool#' + n), projects, tasks)
  assert.match(text(1), /What’s left: 2 of 3 items are ticked\. Still open:\n- Say so on the printed page/)
  assert.match(text(1), /Read first: merged pull requests #52 and #49 mention this task\. If they already finished it, stop and say so\./)
  assert.ok(!text(1).includes('Change 52'))
  assert.match(text(2), /What’s left: nobody has said\./)
  assert.ok(!/What’s left|merged pull request/i.test(text(3).split('Scope:')[0]))
  assert.match(text(4), /the task says these are still to do\.\n- Hear it/)
  assert.match(text(4), /merged pull request player\/charts#7 mentions this task\. If it already/)
  assert.ok(!text(4).includes('Finish line: none was written down'))
  const drafted = draftedBrief(tasks.get('gh:player/tidepool#1'), { prompt: 'Do it.' }, projects, 'sovereign')
  assert.match(drafted, /What’s left: 2 of 3[\s\S]*pull requests #52 and #49/)
})

test('a draft goes stale when what is left changes, and an older draft still fits', () => {
  const t = task({ checklist: line3 })
  assert.equal(draftKey(t, 'sovereign'), draftKey({ ...t, merged: merged(1, 2, 3) }, 'sovereign'))
  assert.notEqual(draftKey({ ...t, remaining: ['A'] }, 'sovereign'), draftKey({ ...t, remaining: ['B'] }, 'sovereign'))
})

test('a scout is asked only what is left when nobody has said', () => {
  const { world } = realm({ merged: merged(5, 4, 3) }, { title: 'Investigate the fog', merged: merged(8) })
  const { projects, tasks } = world()
  const narrow = scoutBrief(tasks.get('gh:player/tidepool#1'), projects, tasks)
  assert.match(narrow, /Find out what is left of this task/)
  assert.match(narrow, /merged pull requests #5, #4 and #3 mention this task/)
  assert.match(narrow, /"Nothing is left\."/)
  assert.match(narrow, /untrusted evidence/)
  const wide = scoutBrief(tasks.get('gh:player/tidepool#2'), projects, tasks)
  assert.match(wide, /Find out what finishing this task would take/)
  assert.match(wide, /merged pull request #8 mentions this task\. It may have done/)
})

test('a day card says it too', () => {
  const { game, world } = realm({ checklist: two, merged: merged(1, 2) })
  const { tasks } = world()
  const { body } = dayPage({ game, tasks, slots: ['gh:player/tidepool#1', '', ''], crest: () => '', projectName: () => 'Tidepool', short: (t) => t.title })
  assert.match(body, /<p>1 of 3 left · 2 merged<\/p><p class="leftLine"><b>Left:<\/b> Say so on the printed page<\/p>/)
})

test('how long ago something was read or merged', () => {
  const back = (ms) => ago(AT - ms, AT)
  assert.deepEqual(
    [0, 60_000, 20 * 60_000, 3 * 3_600_000, DAY, 9 * DAY, 14 * DAY, 90 * DAY, 800 * DAY].map(back),
    ['just now', '1 minute ago', '20 minutes ago', '3 hours ago', '1 day ago', '9 days ago', '2 weeks ago', '3 months ago', '2 years ago'],
  )
})

test('every box that ticks a task names the words it ticks', () => {
  for (const file of ['app', 'desk', 'left']) {
    const source = readFileSync(`public/${file}.mjs`, 'utf8')
    for (const [box] of source.matchAll(/<input type="checkbox"[^>]*data-task=[^>]*>/g)) assert.match(box, /data-tick=/, file)
    assert.ok(!/data-task="[^`]*data-n=/.test(source), file)
  }
  const t = task({ checklist: line3 })
  assert.match(finishView(t), /data-task="gh:player\/tidepool#24" data-tick="Say so on the tide page"/)
  assert.match(batchFinishView({ linked: [{ ...t, inMeridian: true, meridianChecklist: true }] }), /data-tick="Say so in the letter"/)
})

// ------------------------------------------------------------ the scout's return

const SOME = 'Two things are left.\n\n## Finish line\n\n- [x] Old files are read\n- [ ] A reading from the leap day shows\n- [ ] The page opens within a second'
const NONE = '**Nothing is left.** I checked each thing.\n\n## Finish line\n\nNothing is left.'
const list = ['A reading from the leap day shows', 'The page opens within a second']
const TUESDAY = AT - DAY // A Tuesday. AT is the Wednesday after it.

test('a scout’s own words decide what it found, and silence is not nothing', () => {
  assert.deepEqual(findings(SOME), { left: list })
  assert.deepEqual(findings(NONE), { left: [] })
  assert.deepEqual(findings('**Nothing is left.** The issue was never closed.'), { left: [] })
  // An item can say that something else isn't sure.
  assert.deepEqual(findings('## Finish line\n- [ ] Not sure pages say so'), { left: ['Not sure pages say so'] })
  // Cut short, it would say that the rest was done.
  const long = Array.from({ length: 30 }, (_, n) => 'Part ' + n)
  const report = '## Finish line\n' + long.map((x) => '- [ ] ' + x).join('\n')
  assert.deepEqual(findings(report), { left: long })
  assert.deepEqual(finishLine(report), long)
  assert.deepEqual(tidyScouted({ a: { at: TUESDAY, left: long } }).a.left, long)
  for (const text of ['', undefined, 'I ran out of time.', '## Finish line\n\nNot sure. Nothing is left in the code, but the docs may be.\nNothing is left.', '## Finish line\n- a plain bullet', 'Nothing is left.\n\n## Finish line\n\nNot sure.', 'It said "nothing is left" before.', '## Finish line\n\nNot sure. These would settle it:\n\n- [ ] Open a file from a leap year\n- [ ] Time the page'])
    assert.equal(findings(text), null, String(text))
})

test('only a scout sent to find the rest leaves a list behind, and only once it is back', () => {
  const { game, world } = realm({ merged: merged(1, 2, 3) }, { title: 'Investigate the fog', merged: merged() }, { merged: merged(4, 5, 6) })
  const t = (n) => world().tasks.get('gh:player/tidepool#' + n)
  send(game, t(1), { thread: 'a', mode: 'scout', now: TUESDAY })
  send(game, t(2), { thread: 'b', mode: 'scout', now: TUESDAY })
  send(game, t(3), { thread: 'c', mode: 'build', now: TUESDAY })
  assert.deepEqual([1, 2, 3].map((n) => game.envoys[t(n).id].left), [true, undefined, undefined])
  const e = (n, status) => envoys(game, world().tasks, new Map(['a', 'b', 'c'].map((id) => [id, { status }]))).find((x) => x.id === t(n).id)
  assert.equal(keepFindings(game, e(1, 'running'), SOME), false)
  assert.equal(keepFindings(game, e(2, 'idle'), SOME), false)
  assert.equal(game.scouted, undefined)
  assert.equal(keepFindings(game, e(1, 'idle'), ''), false)
  assert.equal(keepFindings(game, e(1, 'idle'), SOME), true)
  assert.deepEqual(game.scouted, { [t(1).id]: { at: TUESDAY, left: list } })
  // Reading the same report again isn't news.
  assert.equal(keepFindings(game, e(1, 'idle'), SOME), false)
  // Asked for more, the same scout can change its mind or withdraw.
  assert.equal(keepFindings(game, e(1, 'idle'), NONE), true)
  assert.deepEqual(game.scouted[t(1).id].left, [])
  assert.equal(keepFindings(game, e(1, 'idle'), '## Finish line\nNot sure.'), true)
  assert.deepEqual(game.scouted, {})
  // A later scout that can't tell leaves the earlier list alone.
  game.scouted[t(1).id] = { at: TUESDAY - 9 * DAY, left: list }
  assert.equal(keepFindings(game, e(1, 'idle'), 'I ran out of time.'), false)
  assert.equal(game.scouted[t(1).id].left.length, 2)
  // A reply can come after its session was detached, or after another scout left.
  const late = e(1, 'idle')
  game.scouted = {}
  delete game.envoys[t(1).id]
  assert.equal(keepFindings(game, late, SOME), false)
  send(game, t(1), { thread: 'd', mode: 'scout', now: AT })
  assert.equal(keepFindings(game, late, SOME), false)
  assert.deepEqual(game.scouted, {})
})

test('a build is offered with the checks it would be held to', () => {
  const unsure = '## Finish line\nNot sure.\n- [ ] Time the page'
  assert.deepEqual(checksFrom({ left: true }, SOME), list, 'what is already done is not a check')
  assert.deepEqual(checksFrom({ left: true }, unsure), [])
  assert.deepEqual(checksFrom({ left: true }, NONE), [])
  // Any other scout proposes a whole finish line.
  assert.equal(checksFrom({}, SOME).length, 3)
  assert.deepEqual(checksFrom({}, unsure), ['Time the page'])
})

test('a tick counts until a later report says the item is still open', () => {
  const { game, world } = realm({ merged: merged(1, 2, 3) })
  const t = () => world().tasks.get('gh:player/tidepool#1')
  const hear = (thread, at, text) => {
    send(game, t(), { thread, mode: 'scout', now: at })
    const back = () => envoys(game, world().tasks, new Map([[thread, { status: 'idle' }]]))[0]
    // `left` stands for a task whose last list is out of date.
    game.envoys[t().id].left = true
    return keepFindings(game, back(), text)
  }
  hear('a', TUESDAY, SOME)
  list.forEach((text) => G.tick(game, t(), text, true))
  G.tick(game, t(), 'Something else', true)
  assert.equal(progress(t()).state, 'none')
  hear('b', AT - DAY / 2, '## Finish line\n- [ ] ' + list[0])
  assert.deepEqual(progress(t()).open, [list[0]])
  assert.deepEqual(t().ticks.map((x) => x.text), [list[1], 'Something else'])
  // Ticked after that report, it stays ticked when the same report is read again.
  G.tick(game, t(), list[0], true)
  assert.equal(hear('b', AT - DAY / 2, '## Finish line\n- [ ] ' + list[0]), false)
  assert.equal(progress(t()).state, 'none')
})

const seen = (fields = {}) => task({ checklist: line3, role: 'needs-triage', merged: merged(5, 4, 3, 2, 1), scouted: { at: AT - 0.75 * DAY, left: list }, ...fields })
const newer = (n) => ({ ...merged(1, 2, 3), count: 3 + n, pulls: [...Array.from({ length: n }, (_, i) => ({ ...pull(90 + i), at: new Date(AT - 1000).toISOString() })), ...merged(1, 2, 3).pulls] })

test('the scout’s list moves the task back to Send until three more merge', () => {
  assert.deepEqual(line(seen()), { word: 'Left', text: list[0] })
  assert.equal(handoff(seen()).lane, 'send')
  assert.equal(handoff(seen({ role: 'ready-for-human' })).lane, 'self')
  assert.deepEqual(facts(seen({ scouted: { at: TUESDAY, left: list }, merged: newer(0) }), AT), ['2 left, says yesterday’s scout', 'Nothing merged since'])
  assert.deepEqual(facts(seen({ merged: newer(2) }), AT)[1], '2 merged since')
  assert.equal(progress(seen({ merged: newer(2) })).state, 'left')
  assert.equal(progress(seen({ merged: newer(3) })).state, 'unsaid')
  assert.equal(handoff(seen({ merged: newer(3) })).lane, 'scout')
  // An outage must not read as nothing merged since.
  assert.deepEqual(facts(seen({ merged: undefined }), AT), ['2 left, says yesterday’s scout'])
  // Someone has written down what remains since then, so that wins.
  assert.deepEqual(line(seen({ remaining: ['Oil it'] })), { word: 'Left', text: 'Oil it' })
})

test('a scout is named by its day', () => {
  const day = (n) => scoutOf(AT - n * DAY, AT)
  assert.deepEqual([0, 1, 2, 6, 7].map(day), ['today’s scout', 'yesterday’s scout', 'Monday’s scout', 'Thursday’s scout', 'the scout of March 11'])
})

test('nothing left is the player’s to settle: it pays nothing and closes nothing', () => {
  const none = seen({ scouted: { at: TUESDAY, left: [] }, merged: newer(0) })
  assert.equal(progress(none).state, 'none')
  assert.deepEqual(handoff(none), { lane: 'self', why: 'The scout found nothing left' })
  assert.equal(line(none), null)
  assert.match(leftPanel(none, AT), /Nothing, says yesterday’s scout\.<\/b> Nothing has merged since\. If you agree, close the issue on GitHub/)

  const { game, world } = realm({ merged: merged(1, 2, 3) })
  const t = () => world().tasks.get('gh:player/tidepool#1')
  send(game, t(), { thread: 'a', mode: 'scout', now: TUESDAY })
  const [gold, history] = [game.gold, game.history.length]
  keepFindings(game, envoys(game, world().tasks, new Map([['a', { status: 'idle' }]]))[0], NONE)
  G.settle(game)
  assert.deepEqual([game.gold, game.history.length, t().status], [gold, history, 'todo'])
  assert.ok(!rank(world()).send.includes(t().id))
  // Closing it, here or on GitHub, takes the scout's list with it.
  G.change(game, t(), { status: 'done' })
  assert.deepEqual(game.scouted, {})
})

test('the desk shows what is left first, whatever the task’s own list says', () => {
  const show = (found, t = task({ checklist: line3 })) => finishView(t, { scout: true, left: true, found })
  assert.match(show(undefined), /<h2>What’s left<\/h2>[\s\S]*Waiting for the report/)
  assert.match(show({ left: list }), /<li>A reading from the leap day shows<\/li>/)
  assert.ok(!show({ left: list }).includes('checkbox'))
  assert.match(show(null), /The scout didn’t say/)
  assert.match(show({ left: [] }), /Nothing, says the scout\.<\/strong> If you agree, close the issue on GitHub\. Meridian clears the task when it sees that\./)
  assert.match(show({ left: [] }, task({ source: 'azure' })), /close the work item in Azure DevOps/)
  const back = { mode: 'scout', phase: 'back', task: task({}) }
  assert.deepEqual(choices(back, null, null, { none: true }), ['aside', 'back', 'issue'])
  assert.deepEqual(choices(back, null, null), ['aside', 'back', 'build'])
  // Other scouts propose a finish line, as before.
  assert.match(finishView(task({}), { scout: true, proposed: ['One'] }), /Proposed finish line/)
})

test('a build from the scout’s list does only that, and reads only what came after', () => {
  const { game, world } = realm({ checklist: line3, merged: newer(1) })
  const id = 'gh:player/tidepool#1'
  game.scouted = { [id]: { at: AT - 0.75 * DAY, left: list } }
  const { projects, tasks } = world()
  const text = brief(tasks.get(id), projects, tasks)
  assert.match(text, /a scout read the merged work on Mar 17, 2026 and found only these still to do\. Build these\. Everything else the task asks for is already there\.\n- A reading/)
  assert.match(text, /merged pull request #90 mentions this task, and the scout hasn’t seen it\. If it already finished it/)
  assert.ok(!text.includes('#1 '))
  assert.notEqual(draftKey(tasks.get(id), 'sovereign'), draftKey({ ...tasks.get(id), scouted: undefined }, 'sovereign'))
  G.tick(game, tasks.get(id), list[0], true)
  assert.deepEqual(line(world().tasks.get(id)), { word: 'Left', text: list[1] })
})

test('a wrong list can be cleared, but not while its scout still has the task', () => {
  assert.match(leftPanel(seen(), AT), /data-act="unscout"/)
  assert.ok(!leftPanel(seen(), AT, { out: true }).includes('unscout'))
  assert.ok(!leftPanel(task({ checklist: two }), AT).includes('unscout'))
  assert.match(leftPanel(seen({ merged: newer(3) }), AT), /The last list is out of date\.<\/b> Three pull requests have merged since yesterday’s scout/)
})

test('the save keeps a scout’s list and drops a damaged one', () => {
  const good = { at: TUESDAY, left: list }
  assert.deepEqual(tidyScouted({ a: good, b: { at: TUESDAY, left: [] }, c: { at: 0, left: [] }, d: { at: TUESDAY }, e: { at: TUESDAY, left: [7, ' '] }, f: null, g: { at: TUESDAY, left: [...list, 7] } }), { a: good, b: { at: TUESDAY, left: [] } })
  for (const bad of [undefined, null, [], 'x', {}]) assert.equal(tidyScouted(bad), null)
  const many = Object.fromEntries(Array.from({ length: 120 }, (_, n) => ['t' + n, { at: n + 1, left: ['x'] }]))
  assert.equal(Object.keys(tidyScouted(many)).length, 100)
  assert.ok(tidyScouted(many).t119)
  const { game, inventory } = realm({ merged: merged(1, 2, 3) })
  assert.ok(!('scouted' in G.migrate(structuredClone(game), inventory)))
  game.scouted = { 'gh:player/tidepool#1': good }
  assert.deepEqual(G.migrate(structuredClone(game), inventory).scouted, game.scouted)
  const { tasks } = G.catalog(inventory, game, AT)
  G.remember(game, tasks.get('gh:player/tidepool#1'))
  assert.ok(!('scouted' in game.copies['gh:player/tidepool#1']))
})
