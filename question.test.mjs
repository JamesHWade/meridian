import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scoutBrief } from './public/brief.mjs'
import { batchFoot, scoutCard } from './public/desk.mjs'
import { checksFrom, findings, told } from './public/handoff.mjs'
import { returnAsks, scoutAsks } from './public/question.mjs'

const REPORT = `Two things are left.

**Found:** The code counts 365 days, so a leap year loses its last day.
**The catch:** Opening faster means storing daily totals,
so old files are converted once.

- Not checked: How long the page takes on a phone.

## Finish line

- [x] One page shows them all
- [ ] A reading from the leap day shows on the year page
- [ ] The year page opens within a second`
const scout = (left = true) => ({ id: 'a', left, mode: 'scout', task: { source: 'github' } })
const line = (...items) => '## Finish line\n\n' + items.join('\n')

test('a scout’s short lines are read however it set them out', () => {
  assert.deepEqual(told(REPORT), {
    found: 'The code counts 365 days, so a leap year loses its last day.',
    snag: 'Opening faster means storing daily totals, so old files are converted once.',
    unchecked: 'How long the page takes on a phone.',
    done: ['One page shows them all'],
  })
  assert.equal(told('### The catch:\n\nIt costs a day.\n\nMore.').snag, 'It costs a day.')
  assert.equal(told('Found: an early guess\n\nFound: the answer').found, 'the answer')
  // A sentence that only uses the word isn't one of the lines.
  assert.deepEqual(told('I found: nothing of note. The catch is small.'), { done: [] })
  assert.deepEqual(told(''), { done: [] })
})

test('what is ticked as done never changes what is left', () => {
  assert.deepEqual(findings(REPORT).left, checksFrom(scout(), REPORT))
  assert.equal(findings(REPORT).left.length, 2)
  // Ticks alone don't say that nothing remains. Only its own words do.
  assert.equal(findings(line('- [x] Done')), null)
  assert.deepEqual(findings(line('- [x] Done', '', 'Nothing is left.')), { left: [] })
})

test('the question follows what the scout could tell', () => {
  assert.deepEqual(scoutAsks(scout(), undefined), { ask: 'What did the scout find?' })
  assert.deepEqual(scoutAsks(scout(), REPORT), { ask: 'Build the two things left?', build: 'Build these two' })
  assert.deepEqual(scoutAsks(scout(), line('- [ ] One')), { ask: 'Build the one thing left?', build: 'Build it' })
  assert.deepEqual(scoutAsks(scout(), line('Nothing is left.')), { ask: 'Is this finished?' })
  assert.deepEqual(scoutAsks(scout(), line('Not sure. Run it for a day.')), { ask: 'Ask the scout for more?', build: 'Build anyway' })
  assert.deepEqual(scoutAsks(scout(), ' '), { ask: 'Ask the scout for more?' })
  assert.deepEqual(scoutAsks(scout(false), REPORT), { ask: 'Should an agent build this?', build: 'Build it' })
})

test('a scout’s card says what it left out, and keeps its words as text', () => {
  const card = scoutCard(scout(), REPORT)
  for (const part of ['<h2>Done</h2>', '<h2>Left</h2>', 'The scout found', 'The catch', 'Not checked']) assert.ok(card.includes(part), part)
  assert.match(scoutCard(scout(), 'Found: a leak\n\n' + line('- [ ] Fix it')), /The catch<\/dt><dd>The scout didn’t say\./)
  // An older report has none of the lines, so the card claims nothing about them.
  assert.doesNotMatch(scoutCard(scout(), line('- [ ] Fix it')), /The catch|didn’t say/)
  assert.match(scoutCard(scout(), line('Nothing is left.')), /close the issue on GitHub/)
  assert.match(scoutCard(scout(), line('Not sure.')), /couldn’t tell/)
  const bad = scoutCard(scout(), 'Found: <img src=x onerror=alert(1)>\n\n' + line('- [ ] <script>x</script>', '- [x] [go](javascript:alert(1))'))
  assert.doesNotMatch(bad, /<img|<script|href="javascript/)
})

test('a build that came back is asked about only while there is something to decide', () => {
  assert.equal(returnAsks({ pull: { number: 4 } }), 'Is this ready to merge?')
  assert.equal(returnAsks({}), 'Is this done?')
  assert.equal(returnAsks({ pull: { number: 4 }, settled: true }), '')
  assert.equal(returnAsks({ pull: { number: 4 }, trouble: true }), 'Send this back?')
  assert.equal(returnAsks({ phase: 'failed' }), 'Ask it to carry on?')
  // Nothing is offered that the agent couldn't hear.
  assert.equal(returnAsks({ pull: { number: 4 }, trouble: true, reply: false }), 'Is this ready to merge?')
  assert.equal(returnAsks({ phase: 'failed', reply: false }), '')
  for (const phase of ['lost', 'working', 'sent']) assert.equal(returnAsks({ phase, pull: { number: 4 } }), '')
})

test('neither answer about a batch looks like the right one', () => {
  const foot = batchFoot({ status: 'open' }, null, { outlook: { given: 0, gold: 90 } })
  assert.deepEqual([...foot.matchAll(/class="(\w+)" data-desk="verdict-\w+">([^<]+)/g)].map((m) => m.slice(1)), [
    ['secondary', 'Something’s off'],
    ['secondary', 'Keep it'],
  ])
})

test('a scout is asked for the catch and what it couldn’t check', () => {
  const t = { id: 'gh:player/tidepool#1', project: 'tidepool', source: 'github', title: 'Keep a year of readings', blockedBy: [], waiting: [], unlocks: [] }
  const projects = new Map([['tidepool', { id: 'tidepool', name: 'Tidepool', repo: 'player/tidepool', path: 'tidepool' }]])
  const ask = (more) => scoutBrief({ ...t, ...more }, projects, new Map([[t.id, t]]))
  const merged = { count: 3, pulls: [3, 2, 1].map((number) => ({ number, repo: 'player/tidepool', url: 'https://github.com/player/tidepool/pull/' + number, at: '2027-01-01T00:00:00Z' })) }
  for (const said of [ask(), ask({ merged })]) for (const word of ['Found:', 'The catch:', 'Not checked:', 'Finish line']) assert.ok(said.includes(word), word)
  assert.match(ask({ merged }), /"- \[x\]" for each thing that is already done/)
})
