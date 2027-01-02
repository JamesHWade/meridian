import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brief } from './public/brief.mjs'
import { choices } from './public/desk.mjs'
import { proofs, told } from './public/handoff.mjs'
import { addsLine, checksRow, doneWhen, draftFor, keepDraft, mentioned, peek, returnedActs, returnedCard, starters, troubles } from './public/returned.mjs'

const REPORT = `Readings are kept for a year. I ran the tests.

Changed: The tide page shows a whole year.
**The catch:** Old files are converted once.
Look at first: \`src/year.mjs:13\` counts a leap year.
Not checked: How it feels on a phone.

## Finish line

- [x] Every reading is kept for a year — A test fills 8,784 hours.
- [x] One page: the whole year.
  Opened with last year’s readings.
- [ ] It’s easy to read on a phone`
const PATCH = '@@ -1,2 +1,2 @@\n a\n-b\n+c\n@@ -12,3 +12,4 @@ function year() {\n   const days = group()\n-  return days.slice(-365)\n+  const leap = days.length > 365\n+  return days.slice(leap ? -366 : -365)\n }\n'
const file = (path, extra = {}) => ({ path, patch: PATCH, group: 'then', reasons: ['Small edit'], added: 1, deleted: 1, ...extra })
const pull = (extra = {}) => ({ number: 52, url: 'https://github.com/player/tidepool/pull/52', state: 'open', draft: false, mergeable: 'yes', decision: '', base: 'main', body: '', ...extra })
const checks = (state, counts = {}, extra = {}) => ({ state, failed: [], running: [], counts: { passed: 0, failed: 0, running: 0, skipped: 0, ...counts }, more: false, ...extra })
const facts = (extra = {}) => ({ source: 'pull', pull: pull(), files: [file('src/year.mjs')], problems: {}, checks: checks('passed', { passed: 6 }), ...extra })
const t = { id: 'gh:player/tidepool#24', source: 'github', url: 'https://github.com/player/tidepool/issues/24', checklist: ['Every reading is kept for a year', 'One page: the whole year', 'It’s easy to read on a phone'].map((text) => ({ text, done: false })) }
const e = { id: t.id, phase: 'back', mode: 'build', task: t }
const errand = { id: 'errand:birdsong/idle', source: 'errand', kind: 'idle', clears: 'Three old branches are gone.' }
const row = (html, title) => html.match(new RegExp(`<dt>${title}</dt><dd>([\\s\\S]*?)</dd>`))?.[1]
const plainly = (html) => html?.replace(/<[^>]+>/g, '').trim()
const answers = (keys, more = {}) => [...returnedActs(keys, { e, t, facts: facts(), read: true, ...more }).matchAll(/<b>(.*?)<\/b><small>(.*?)<\/small>/g)].map(([, label, says]) => [plainly(label), says])

test('a build is asked for the lines its card shows', () => {
  const task = { ...t, project: 'tidepool', title: 'Keep a year', blockedBy: [], waiting: [], unlocks: [] }
  const projects = new Map([['tidepool', { id: 'tidepool', name: 'Tidepool', repo: 'player/tidepool', path: 'tidepool' }]])
  const text = brief(task, projects, new Map([[t.id, task]]))
  for (const line of ['Changed: ', 'The catch: ', 'Look at first: ', 'Not checked: ', '"- [x] item — how you checked it"']) assert.ok(text.includes(line), line)
  assert.deepEqual(Object.keys(told(REPORT)).sort(), ['changed', 'done', 'first', 'snag', 'unchecked'])
})

test('each point keeps the agent’s word for how it was checked', () => {
  assert.deepEqual(proofs(REPORT, t.checklist.map((c) => c.text)), [
    { text: 'Every reading is kept for a year', done: true, how: 'A test fills 8,784 hours.' },
    { text: 'One page: the whole year', done: true, how: 'Opened with last year’s readings.' },
    { text: 'It’s easy to read on a phone', done: false, how: '' },
  ])
  // Quotation marks, case and a full stop don't make it another point. Other words do.
  assert.equal(proofs("Finish line\n- [x] it's EASY to read on a phone. - Tried it.", ['It’s easy to read on a phone'])[0].how, 'Tried it.')
  assert.deepEqual(proofs('Finish line\n- [x] Every reading is kept', ['Every reading is kept for a year']), [{ text: 'Every reading is kept for a year', done: null, how: '' }])
  // A list somewhere else in the report isn't an answer to what was asked.
  assert.deepEqual(proofs('- [x] One — Done.', ['One']), [{ text: 'One', done: null, how: '' }])
  assert.deepEqual(proofs('', []), [])
})

test('the finish line never claims more than the agent did', () => {
  const view = doneWhen(t, REPORT)
  assert.match(view, /A test fills 8,784 hours\./)
  assert.match(view, /on a phone<small>Only you can say\. The agent couldn’t check this\./)
  assert.match(doneWhen(t, 'Finish line\n- [x] Every reading is kept for a year'), /ticked this but didn’t say how/)
  assert.match(doneWhen(t, 'Finish line\n- [x] Every reading is kept for a year'), /on a phone<small>The agent didn’t say\./)
  assert.match(doneWhen(t, 'Finish line\n- [ ] It’s easy to read on a phone — No phone here.'), /<small>Not checked\. No phone here\./)
  // Said once for all of them, and not at all while the report is being read.
  assert.equal(doneWhen(t, 'All done.').match(/didn’t say/g).length, 1)
  assert.doesNotMatch(doneWhen(t, undefined), /didn’t say/)
  // What was ticked before the agent went out isn't its to prove.
  assert.doesNotMatch(doneWhen({ checklist: [{ text: 'Old', done: true }, { text: 'New', done: false }] }, ''), /Old/)
  assert.match(doneWhen({}, REPORT), /The agent wrote this list/)
  assert.equal(doneWhen({}, 'No list.'), '')
})

test('the card says what the agent left out, and makes nothing up', () => {
  const card = returnedCard({ e, t, text: REPORT, facts: facts() })
  assert.deepEqual([...card.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1]), ['What changed', 'The catch', 'Look at first', 'Not checked', 'Checks', 'Once it merges'])
  assert.match(row(returnedCard({ e, t, text: 'Changed: A bell.', facts: facts() }), 'The catch'), /The agent didn’t say\./)
  // A report without any of the lines shows how it opens.
  const loose = returnedCard({ e, t: { ...t, checklist: [] }, text: '# Done\n\nThe bell rings twice.\n\nMore.', facts: facts() })
  assert.equal(row(loose, 'The agent says'), 'The bell rings twice.')
  assert.equal(row(loose, 'The catch'), undefined)
  assert.match(row(returnedCard({ e, t, text: '', facts: facts() }), 'What changed'), /left no closing message/)
  assert.match(row(returnedCard({ e, t }), 'What changed'), /Reading the report/)
  assert.match(row(returnedCard({ e, t, error: { report: 'T3 is closed.' } }), 'What changed'), /can’t be read\. T3 is closed\./)
})

test('what would stop a merge comes first, and goes back with the agent', () => {
  const failed = facts({ pull: pull({ mergeable: 'no', decision: 'changes' }), checks: checks('failed', { failed: 1, passed: 14 }, { failed: [{ name: 'Lint', url: '', word: 'Failed' }] }) })
  assert.deepEqual(troubles(failed), ['the failed check', 'the conflict', 'the review'])
  assert.deepEqual(troubles(facts()), [])
  assert.deepEqual(troubles(facts({ ...failed, pull: pull({ state: 'merged', mergeable: 'no' }) })), [], 'a merged pull request has nothing to send back')
  const titles = [...returnedCard({ e, t, text: REPORT, facts: failed }).matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1])
  assert.deepEqual(titles.slice(0, 2), ['Checks', 'In the way'])
  assert.equal(titles.filter((x) => x === 'Checks').length, 1)
  assert.deepEqual(answers(['back', 'pull'], { facts: failed }), [
    ['Send it back', 'The same agent gets the failed check, the conflict, the review and anything you add.'],
    ['Open on GitHub', 'Read or merge it there. Meridian never merges for you.'],
  ])
  assert.equal(addsLine({ t, facts: failed }), 'Goes to the same agent, on the same branch. Meridian adds which pull request to update, the failed check, the conflict and the review.')
})

test('checks that have not passed never read as passed', () => {
  const said = (c, more = {}) => plainly(checksRow({ facts: facts({ checks: c }), ...more }))
  assert.equal(said(checks('passed', { passed: 6 })), 'All 6 passed')
  assert.equal(said(checks('running', { running: 8, passed: 6 })), '8 still running, 6 passed Check again')
  assert.match(said(checks('none')), /None ran, so nothing has tested this/)
  assert.match(said(checks('unknown')), /can’t be read\. Your GitHub login/)
  assert.match(said(checks('passed', { passed: 6 }, { more: true })), /^6 passed, GitHub has more than Meridian read/)
  assert.match(said(checks('running', { running: 1 }, { running: [{ name: 'deploy', word: 'Waiting for you' }] })), /deploy.*: Waiting for you/)
  assert.match(plainly(checksRow({ facts: facts({ checks: null, problems: { checks: 'No access.' } }) })), /can’t be read\. No access\./)
  assert.match(said(checks('passed', { passed: 6 }), { error: 'Offline.' }), /Could not check again\. Offline\./)
  assert.match(checksRow({ host: 'Azure DevOps' }), /Asking Azure DevOps/)
  assert.match(checksRow({ facts: { source: 'branch' } }), /no pull request, so none ran/)
})

test('a file the agent names shows the lines it means', () => {
  const files = [file('src/year.mjs'), file('lib/year.mjs'), file('src/store.mjs')]
  assert.deepEqual(mentioned('See `src/year.mjs:13` first.', files), { file: files[0], line: 13 })
  assert.deepEqual(mentioned('See `store.mjs`.', files), { file: files[2], line: 0 })
  assert.equal(mentioned('See `year.mjs`.', files), null, 'two files have that name')
  assert.equal(mentioned('See `tide.mjs`.', files), null)
  const text = (html) => [...html.matchAll(/<span>(.*?)<\/span>/g)].map((m) => m[1])
  assert.deepEqual(text(peek(PATCH)), ['a', 'b', 'c'])
  assert.equal(text(peek(PATCH, 13))[0], '  return days.slice(-365)')
  assert.deepEqual(text(peek(PATCH, 900)), ['a', 'b', 'c'], 'a line outside the change falls back to where it starts')
  assert.ok(text(peek('@@ -0,0 +1,30 @@\n' + '+x\n'.repeat(30))).length <= 8)
  assert.equal(peek(''), '')
  // Without the agent's own pointer, Meridian says the mark is its own.
  const marked = facts({ files: [file('a.mjs'), file('risky.mjs', { group: 'first', reasons: ['Large change'] })] })
  assert.match(row(returnedCard({ e, t, text: 'Changed: x', facts: marked }), 'Look at first'), /Meridian marked <code>risky\.mjs<\/code>/)
  assert.equal(row(returnedCard({ e, t, text: 'Changed: x', facts: facts() }), 'Look at first'), undefined)
})

test('why a session stopped is on the card, even when it never reported', () => {
  const session = 'Sign in with `made-up login`, then try again.'
  const card = (phase, text) => returnedCard({ e: { ...e, phase }, t, text, facts: facts({ pull: undefined }), error: { session } })
  const silent = card('failed', '')
  assert.match(row(silent, 'What went wrong'), /Sign in with .*made-up login/)
  assert.doesNotMatch(silent, /no closing message/)
  const spoke = card('failed', 'I ran out of time.')
  assert.ok(spoke.indexOf('What went wrong') < spoke.indexOf('It last said'))
  // The same field also says when the agent, not Meridian, holds the messages.
  assert.match(row(card('back', ''), 'The report'), /Sign in/)
  assert.doesNotMatch(card('back', ''), /What went wrong|no closing message/)
  assert.doesNotMatch(returnedCard({ e, t, text: '', facts: facts(), error: {} }), /What went wrong|The report</)
})

test('the card says what a merge will do to the task', () => {
  const after = (more = {}, task = t) => row(returnedCard({ e, t: task, text: '', facts: facts({ pull: pull(more) }) }), 'Once it merges')
  const issue = { url: 'https://github.com/Player/tidepool/issues/24' }
  assert.match(after({ linked: [issue] }), /closes issue #24, and the task finishes/)
  // GitHub decides what a merge closes. It can skip what the description says.
  for (const more of [{}, { body: 'Closes #24' }, { linked: [{ url: 'https://github.com/player/tidepool/issues/241' }] }, { linked: [{ url: 'https://github.com/player/moth/issues/24' }] }])
    assert.match(after(more), /stays open.*isn’t linked to issue #24/, JSON.stringify(more))
  for (const more of [{ linkedUnread: true }, { body: undefined }, { url: 'https://dev.azure.com/player/tide/_git/tide/pullrequest/52' }])
    assert.match(after(more), /once its issue closes/, 'a link nobody could read is unknown, not missing')
  assert.match(after({}, { source: 'azure' }), /work item/)
  assert.match(after({}, { source: 'manual' }), /mark the task done/)
  assert.match(after({}, { ...errand, kind: 'loose' }), /reads your checkout with this change/)
  const done = returnedCard({ e, t, text: REPORT, facts: facts({ pull: pull({ state: 'closed' }) }) })
  assert.match(row(done, 'What happened'), /closed without merging/)
  assert.equal(row(done, 'Once it merges'), undefined)
})

test('an errand says what Meridian itself still sees', () => {
  const shown = (check, more = {}) => row(returnedCard({ e: { ...e, task: errand }, t: errand, text: '', check: check && { kind: 'idle', canKeep: true, items: [], ...check }, ...more }), 'In Git now')
  assert.match(shown(null), /Checking…/)
  assert.match(shown({ error: 'No checkout.' }), /No checkout\./)
  assert.match(shown({ ready: false, removed: 0, remainingCount: 3, items: [{ key: 'old', text: 'old · 90 days' }] }), /^3 old branches still there\.[\s\S]*data-desk="keep" data-key="old">Keep this/)
  assert.match(shown({ ready: false, removed: 2, remainingCount: 1 }), /2 old branches cleared, 1 old branch still there/)
  assert.match(shown({ ready: true, removed: 3, remainingCount: 0 }), /Done\./)
  assert.doesNotMatch(shown({ ready: false, removed: 0, remainingCount: 3, canKeep: false, items: [{ key: 'old', text: 'old' }] }), /data-desk="keep"/)
})

test('every answer says what it does, and there are never more than three', () => {
  assert.deepEqual(answers(['back', 'second', 'pull']), [
    ['Something’s off', 'Say what to change. The same agent fixes it on this branch.'],
    ['Get a second opinion', 'A new agent checks the work. It’s told not to change it.'],
    ['Merge on GitHub', 'Opens the pull request. Meridian never merges for you.'],
  ])
  assert.match(answers(['pull'], { facts: facts({ pull: pull({ draft: true }) }) })[0][1], /mark it ready there first/)
  const azure = facts({ host: { kind: 'azure', name: 'Azure DevOps' }, pull: pull({ url: 'https://dev.azure.com/player/tide/_git/tide/pullrequest/52' }) })
  assert.equal(answers(['pull'], { facts: azure })[0][0], 'Merge on Azure DevOps')
  assert.deepEqual(answers(['complete'], { facts: { source: 'branch' }, reward: 15 }), [['Mark it done', 'Finishes the task here. It pays 15 gold.']])
  assert.equal(answers(['back'], { draft: 'Ring it twice' })[0][1], 'Your message is here, not sent yet.')
  assert.equal(answers(['pull'], { facts: facts({ pull: pull({ url: 'https://evil.example/52' }) }) }).length, 0)
  const all = [facts(), facts({ pull: pull({ state: 'merged' }) }), { source: 'branch' }, undefined]
  const seen = [null, { ready: true, canKeep: true, remainingCount: 2 }, { removed: 2, canKeep: true, remainingCount: 1 }, { removed: 0, canKeep: true, remainingCount: 1 }]
  for (const phase of ['back', 'failed', 'lost', 'working']) for (const task of [t, errand]) for (const f of all) for (const check of seen) {
    const keys = choices({ ...e, phase, task }, f, check)
    const made = answers(keys.filter((key) => key !== 'aside'), { e: { ...e, phase, task }, t: task, facts: f, check })
    assert.ok(made.length <= 3, `${phase} ${keys}`)
    for (const [label, says] of made) assert.ok(label && says, `${phase} ${keys}`)
  }
})

test('a message can start from what the agent admitted', () => {
  assert.deepEqual(starters(REPORT).map((s) => s.line), [
    'You said: “Old files are converted once.” Please fix that.',
    'You didn’t check this: “How it feels on a phone.” Please check it and say what you found.',
  ])
  assert.deepEqual(starters('The catch: None that I found.\nNot checked: Nothing.'), [])
  assert.deepEqual(starters(''), [])
})

test('a message in progress survives a reload, and an old one is forgotten', () => {
  const store = new Map()
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  const now = Date.parse('2026-03-18T10:00:00Z')
  keepDraft('a', 'Ring it twice', now)
  assert.equal(draftFor('a', now), 'Ring it twice')
  assert.equal(draftFor('b', now), '')
  keepDraft('b', 'Once is enough', now + 1000)
  keepDraft('a', ' ', now + 2000)
  assert.deepEqual([draftFor('a', now), draftFor('b', now)], ['', 'Once is enough'])
  assert.equal(draftFor('b', now + 31 * 86_400_000), '')
  for (const broken of ['{', '[]', '"x"', '{"b":5}', '{"b":{"text":5}}', '{"b":null}']) {
    store.set('meridian.desk.drafts', broken)
    assert.equal(draftFor('b', now), '', broken)
  }
  // With nowhere to keep it, it lasts as long as the tab does.
  globalThis.localStorage.setItem = () => { throw new Error('Full') }
  keepDraft('c', 'Still here', now)
  assert.equal(draftFor('c', now), 'Still here')
  delete globalThis.localStorage
})
