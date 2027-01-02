import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as G from './public/game.mjs'
import { brief, draftedBrief, draftKey, scoutBrief } from './public/brief.mjs'
import { cleanupSteps } from './public/cleanup.mjs'
import { batchFinishView, finishView } from './public/desk.mjs'
import { rank } from './public/dispatch.mjs'
import { handoff } from './public/handoff.mjs'
import { facts, firstLine, leftLine, leftPanel, line, MENTIONS, progress } from './public/left.mjs'
import { dayPage } from './public/morning.mjs'
import { ago } from './public/say.mjs'

const AT = Date.parse('2026-03-18T09:00:00Z')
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
