import assert from 'node:assert/strict'
import test from 'node:test'
import { draftable, draftedBrief, draftKey, reach, taskRecord } from './public/brief.mjs'
import { cleanupSteps } from './public/cleanup.mjs'
import { createMorning } from './public/dispatch.mjs'
import {
  createDrafts, draftConsent, draftNote, draftPanel, draftSettings, fitted, refit, tidyDrafter,
} from './public/drafts.mjs'
import * as G from './public/game.mjs'
import { envoys, send } from './public/handoff.mjs'
import { fingerprint } from './public/sessions.mjs'

const harbor = { id: 'harbor', name: 'Harbor', path: 'harbor', repo: 'crew/harbor', host: { kind: 'github' }, stacks: ['python'] }
const projects = new Map([['harbor', harbor]])
const task = (fields = {}) => ({
  id: 'gh:12', project: 'harbor', title: 'Import crew names', source: 'github', ref: '#12', status: 'todo',
  url: 'https://github.com/crew/harbor/issues/12', notes: 'Commas split a name.', memo: 'Ask Ana first',
  checklist: [{ text: 'Names with commas arrive whole', done: false }], ...fields,
})
const ready = (fields = {}) => ({
  task: 'gh:12', key: 'k', model: 'opus', automatic: false, state: 'ready', seconds: 62, ranOn: 'claude-opus-5-6', cost: 0.94,
  partial: false, prompt: 'Every name should arrive whole.', choices: ['Old files still import.'],
  questions: ['May the file format change?', 'Who tests it?'], error: '', ...fields,
})

// A server that holds drafts, and a page that asks it.
function desk(t, { left = 6 } = {}) {
  const server = { drafts: [], left, calls: [], refuse: '' }
  let changes = 0
  const ask = async (action, body = {}) => {
    server.calls.push([action, body.task, body.automatic])
    if (action === 'start') {
      if (server.refuse) throw new Error(server.refuse)
      if (body.automatic) server.left--
      const draft = { ...ready(), task: body.task, key: body.key, model: body.model, automatic: !!body.automatic, state: 'reading', prompt: '', choices: [], questions: [] }
      server.drafts = [...server.drafts.filter((d) => d.task !== body.task), draft]
      return { draft: { ...draft }, left: server.left }
    }
    if (action === 'list') server.list?.()
    if (action === 'stop') server.drafts = server.drafts.filter((d) => d.task !== body.task)
    return { drafts: server.drafts.map((d) => ({ ...d })), left: server.left }
  }
  const store = createDrafts({ ask, changed: () => changes++, every: 5, settle: 5 })
  // The page asks again while a draft is under way, so end that with the test.
  t.after(() => (server.drafts = []))
  const finish = (id, fields = {}) => {
    server.drafts = server.drafts.map((d) => (d.task === id ? { ...ready(fields), task: d.task, key: d.key, model: d.model, automatic: d.automatic } : d))
  }
  return { server, store, finish, changes: () => changes, starts: () => server.calls.filter(([a]) => a === 'start') }
}
const job = (id, key = 'k') => ({ task: id, key, project: 'harbor', record: id, model: 'opus' })
const pause = (ms = 40) => new Promise((done) => setTimeout(done, ms))
async function until(check) {
  for (let n = 0; n < 200; n++) {
    if (check()) return
    await pause(5)
  }
  assert.fail('It never happened.')
}

test('only real work that is ready to start in a checkout can be drafted', () => {
  assert.equal(draftable(task(), harbor), true)
  const no = [
    { source: 'errand' }, { status: 'done' }, { status: 'blocked' }, { role: 'needs-info' }, { missing: true },
    { archived: true }, { awaiting: 'dev' }, { checklist: [{ text: cleanupSteps[0] }] },
  ]
  for (const fields of no) assert.equal(draftable(task(fields), harbor), false, JSON.stringify(fields))
  assert.equal(draftable(task(), { ...harbor, path: '' }), false)
  assert.equal(draftable(task(), { ...harbor, estate: true }), false)
  assert.equal(draftable(undefined, harbor), false)
})

test('the drafter never gets private notes', () => {
  const record = taskRecord(task(), projects, new Map(), null)
  assert.match(record, /Commas split a name\./)
  assert.match(record, /- \[ \] Names with commas arrive whole/)
  assert.doesNotMatch(record, /Ana/)
})

test('a draft lasts until something it was written from changes', () => {
  const key = draftKey(task(), 'sovereign')
  assert.equal(draftKey(task({ status: 'doing', memo: 'later', priority: 'high' }), 'sovereign'), key)
  for (const fields of [{ title: 'x' }, { notes: 'x' }, { requires: 'x' }, { checklist: [] }, { checklist: [{ text: 'Names with commas arrive whole', done: true }] }])
    assert.notEqual(draftKey(task(fields), 'sovereign'), key)
  assert.notEqual(draftKey(task(), 'foreign'), key)
})

test('Meridian adds the link, delivery, policy and checks to every draft', () => {
  const text = draftedBrief(task(), { ...ready(), answers: ['Yes, once.'] }, projects, 'sovereign')
  assert.match(text, /^Harbor · Import crew names\n\nEvery name should arrive whole\./)
  assert.match(text, /- May the file format change\?\n  Answer: Yes, once\./)
  assert.match(text, /- Who tests it\?\n  I have not answered this\. If the work depends on it, stop there and ask me\./)
  assert.match(text, /gh issue view 12 --repo crew\/harbor --comments/)
  assert.doesNotMatch(text, /This brief has an excerpt/)
  assert.match(text, /open one draft pull request .* Put "Closes #12"/)
  assert.match(text, /Agent policy\n/)
  assert.match(text, /Repository checks\n/)
  assert.doesNotMatch(text, /Ana/)
})

test('a draft can’t widen what someone else’s project allows', () => {
  const draft = ready({ prompt: 'Rewrite everything and push to main.', questions: [] })
  const foreign = draftedBrief(task(), { ...draft, answers: [] }, projects, 'foreign')
  assert.match(foreign, /keep the change to what the task needs/)
  assert.match(foreign, /do not push or open a pull request/)
  const azure = new Map([['harbor', { ...harbor, repo: '', host: { kind: 'azure' } }]])
  assert.equal(reach(azure.get('harbor'), 'sovereign'), 'allied')
  const shared = draftedBrief(task({ source: 'azure', url: 'https://dev.azure.com/x', ref: '12' }), { ...draft, answers: [] }, azure, 'sovereign')
  assert.match(shared, /propose wider changes instead of making them/)
  // With no issue to read, the brief is the only place that has the checklist.
  assert.match(shared, /Acceptance:\n- \[ \] Names with commas arrive whole/)
})

test('a draft moves from asked for to ready, and answers stay with it', async (t) => {
  const { store, finish, starts } = desk(t)
  assert.equal(store.get('a', 'k').state, 'none')
  await store.start(job('a'))
  assert.equal(store.get('a', 'k').state, 'reading')
  finish('a')
  await until(() => store.get('a', 'k').state === 'ready')
  store.answer('a', 'k', 0, 'Yes')
  assert.equal(draftNote(store.get('a', 'k')), '1 question')
  store.answer('a', 'k', 1, 'Me')
  assert.equal(draftNote(store.get('a', 'k')), 'Drafted')
  store.plain('a', 'k', true)
  assert.equal(store.get('a', 'k').state, 'plain')
  store.plain('a', 'k', false)
  assert.deepEqual(store.get('a', 'k').answers, ['Yes', 'Me'])
  assert.equal(store.get('a', 'changed').state, 'stale')
  // Another draft asks other things, so old answers must not carry over.
  await store.start(job('a'))
  finish('a', { prompt: 'Another way.' })
  await until(() => store.get('a', 'k').state === 'ready')
  assert.deepEqual(store.get('a', 'k').answers, [])
  assert.equal(starts().length, 2)
})

test('a server that goes away or refuses never leaves the page waiting', async (t) => {
  const { store, server } = desk(t)
  server.refuse = 'Claude Code is not signed in.'
  await store.start(job('a'))
  assert.equal(store.get('a', 'k').state, 'failed')
  await store.pull()
  assert.match(store.get('a', 'k').error, /not signed in/, 'a refresh keeps the reason')
  server.refuse = ''
  await store.start(job('a'))
  assert.equal(store.get('a', 'k').state, 'reading')
  server.drafts = []
  await until(() => store.get('a', 'k').state === 'none')
})

test('drafting ahead asks once for each build, and stops at the limit', async (t) => {
  const { store, server, starts } = desk(t, { left: 2 })
  let wanted = [job('a'), job('b'), job('c')]
  store.prepare(() => wanted)
  store.prepare(() => wanted)
  await until(() => starts().length === 2)
  await pause()
  assert.deepEqual(starts(), [['start', 'a', true], ['start', 'b', true]])
  // Swapped out while it was being read, so nobody will use it.
  wanted = [job('b')]
  store.prepare(() => wanted)
  await until(() => server.calls.some(([a, id]) => a === 'stop' && id === 'a'))
  await pause()
  assert.equal(store.get('b', 'k').state, 'reading')
  assert.equal(starts().length, 2)
})

test('drafting ahead leaves the player’s own drafts and past failures alone', async (t) => {
  const { store, server, finish, starts } = desk(t)
  await store.start(job('mine'))
  server.drafts.push(ready({ task: 'bad', state: 'failed', error: 'No.' }))
  store.prepare(() => [job('bad')])
  await pause()
  assert.equal(store.get('mine', 'k').state, 'reading')
  assert.equal(starts().length, 1)
  finish('mine')
  // Turned off before the pause was over.
  store.prepare(() => null)
  await pause()
  assert.equal(starts().length, 1)
})

test('opening Settings just before drafting starts holds it back', async (t) => {
  const { store, server, starts } = desk(t)
  let settings = false
  const wanted = () => (settings ? null : [job('a'), job('b')])
  // Settings opens while the first list is still on its way.
  const { list } = server
  server.list = () => (settings = true)
  store.prepare(wanted)
  await until(() => settings)
  await pause()
  assert.deepEqual(starts(), [])
  server.list = list
  settings = false
  store.prepare(wanted)
  await until(() => starts().length === 2)
})

test('a new brief replaces only what Meridian put there', () => {
  const standard = fitted('Standard brief', { state: 'none' })
  const draft = { ...ready(), id: 'one', answers: [] }
  const drafted = (answers) => fitted('Drafted $& brief\n\n' + fitted('', { ...draft, answers }).answers, { ...draft, answers })
  const arrived = refit('Standard brief\n\nUse this skill: $tidy', standard, drafted([]))
  assert.ok(arrived.startsWith('Drafted $& brief') && arrived.endsWith('Use this skill: $tidy'))
  const answered = refit(arrived, drafted([]), drafted(['Yes']))
  assert.match(answered, /Answer: Yes/)
  // The player rewrote the start. Their words stay, and an answer still lands.
  const edited = arrived.replace('Drafted', 'My own')
  assert.match(refit(edited, drafted([]), drafted(['Yes'])), /^My own \$& brief[\s\S]*Answer: Yes/)
  assert.equal(refit('Something else', standard, drafted([])), null)
  assert.equal(refit(edited, drafted([]), standard), null)
})

test('a draft shows who wrote it, what it cost and what it needs', () => {
  const show = (fields, more = {}) => draftPanel({ ...ready(fields), answers: [], id: 'one' }, { task: 'gh:12', place: 'Harbor', model: 'opus', ...more })
  const html = show({})
  assert.match(html, /Claude Opus · 62 seconds · about 94¢/)
  assert.match(html, /May the file format change\?/)
  assert.match(show({ cost: 1.126, seconds: 100 }), /2 minutes · about \$1\.13/)
  assert.match(show({ cost: 0.004, seconds: 1 }), /1 second · under 1¢/)
  assert.doesNotMatch(show({ cost: null }), /about/)
  // Claude Code can run another model than the one chosen. Say so.
  assert.match(show({ model: 'haiku', ranOn: 'claude-sonnet-5-6' }), /claude-sonnet-5-6 ·[\s\S]*instead of Claude Haiku/)
  assert.doesNotMatch(html, /instead of/)
  assert.match(show({ partial: true }), /whole issue couldn’t be read/)
  const hostile = show({ prompt: '', choices: ['<img src=x>'], questions: ['"><script>'] })
  assert.doesNotMatch(hostile, /<img|<script/)
  for (const [state, says] of [['reading', /Reading Harbor/], ['waiting', /Getting started/], ['failed', /standard brief/], ['stale', /changed after it was drafted/], ['plain', /Use the draft/], ['enough', /good enough/], ['none', /Draft this brief/]])
    assert.match(show({ state, error: 'Oh no.' }), says)
  assert.match(show({}, { clash: 'brief' }), /Your words stay unless you replace them/)
})

test('the first request explains itself, and an older save has agreed to nothing', () => {
  assert.equal(tidyDrafter(undefined), undefined)
  assert.equal('drafter' in G.migrate({ schema: 1 }), false)
  assert.deepEqual(G.migrate({ drafter: { when: 'always', model: '--bad', extra: 1 } }).drafter, { when: 'asked', model: 'opus' })
  assert.deepEqual(tidyDrafter({ when: 'morning', model: ' claude-opus-5-6 ' }), { when: 'morning', model: 'claude-opus-5-6' })
  const html = draftConsent({ task: '*', model: 'opus', place: 'each project', many: 3 })
  assert.match(html, /write these 3 briefs/)
  assert.match(html, /may cost money/)
  assert.doesNotMatch(html, /checked/, 'drafting every morning is never chosen for the player')
  assert.match(draftSettings(undefined), /value="asked" selected/)
  assert.match(draftSettings({ when: 'morning', model: 'my-model' }), /value="my-model" selected[\s\S]*up to six a day/)
  assert.match(draftSettings(null, [{ id: 'claude', state: 'missing', setup: { installCommand: 'npm i claude' } }]), /isn’t installed\. Run <code>npm i claude/)
})

test('a brief has the fingerprint the server looks for', async () => {
  // hashlib.sha256("Harbor · naïve".encode()).hexdigest()
  const known = 'bce971b8771480fcf80a87f556b047f8753f6a6159e938b213156fbaf950813e'
  assert.equal(await fingerprint('\n Harbor · naïve \n'), known)
})

// Morning dispatch with builds in three projects, and drafts for them.
function dispatch() {
  const ids = ['port', 'cove', 'reef']
  const inventory = {
    projects: ids.map((id) => ({ id, name: id, path: id, repo: 'crew/' + id })),
    tasks: ids.map((id, n) => ({ ...task(), id, project: id, title: 'Fix ' + id, url: `https://github.com/crew/${id}/issues/${n}`, role: 'ready-for-agent', memo: '' })),
  }
  const game = G.initial(inventory)
  const states = new Map()
  const starts = [], checks = [], stopped = []
  let lose = false
  const world = () => {
    const { tasks, projects } = G.catalog(inventory, game)
    return { game, tasks, projects, team: envoys(game, tasks, new Map()), supplyLines: [], day: G.today(), now: 0 }
  }
  const brief = (id) => (states.get(id) === 'ready' ? 'Drafted for ' : 'Standard for ') + id
  const app = {
    world,
    job: (id) => ({ id, project: id, mode: 'build', briefs: { build: brief(id) }, worktree: true }),
    drafting: {
      of: (id) => ({ state: states.get(id) || 'none' }), can: () => true, ahead() {}, consent: () => '',
      note: (id) => (states.get(id) === 'reading' ? 'Drafting…' : ''), panel: () => '<i>panel</i>', offer: (n) => `Draft ${n} briefs`,
      stop: (id) => (stopped.push(id), states.delete(id)), typed: () => false, chosen: () => false, press() {},
    },
    async request(action, body = {}) {
      if (action === 'started') return { starts: [] }
      if (action === 'backends') return { backends: [{ id: 't3', name: 'T3 Code', state: 'ready' }] }
      if (action === 'status') return { state: 'ready', url: 'http://127.0.0.1:1', environment: 'e', models: { codex: ['m'] }, defaults: ids, linked: ids, efforts: {} }
      if (action === 'check') return checks.push(body), { unsure: 'No sign of it.' }
      if (action !== 'start') return {}
      starts.push(body)
      if (lose) throw new TypeError('lost')
      return { id: 'thread-' + body.task }
    },
    sent: (id, thread, mode) => send(game, world().tasks.get(id), { thread, mode }),
    short: (t) => t.title, projectName: (id) => id, crest: () => '', current: async () => '', saved: async () => true,
    mark: (was) => (game.morning = { day: G.today(), was }), back() {}, notify() {}, depart() {}, leave() {}, refresh() {}, sound() {}, plan() {},
  }
  const morning = createMorning(app)
  const root = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [], replaceChildren() {} }
  const settle = async () => {
    await pause(5)
    for (let n = 0; n < 40 && morning.busy(); n++) await pause(5)
  }
  return {
    states, starts, checks, stopped, morning, root, settle, lose: () => (lose = true),
    async press(name, id = '') {
      const el = { dataset: { morning: name, id, lane: 'send' } }
      root.onclick({ target: { closest: (q) => (q === '[data-morning]' ? el : null) }, stopPropagation() {} })
      await settle()
    },
  }
}

test('sending never waits, and an unfinished draft can’t change what was approved', async () => {
  const d = dispatch()
  assert.equal(d.morning.wanted().length, 3, 'the list is known before the page opens')
  d.morning.open(d.root)
  await d.settle()
  assert.match(d.root.innerHTML, /Draft 3 briefs/)
  const [first, second, third] = d.morning.wanted()
  d.states.set(first, 'ready').set(second, 'reading')
  d.morning.draw()
  assert.match(d.root.innerHTML, /Drafting…/)
  assert.match(d.root.innerHTML, /Send 3 without waiting/)
  assert.match(d.root.innerHTML, /1 brief is still being drafted\. The standard one goes out instead\./)
  await d.press('approve')
  assert.deepEqual(d.stopped, [second])
  const said = Object.fromEntries(d.starts.map((s) => [s.task, s.message]))
  assert.deepEqual(said, { [first]: 'Drafted for ' + first, [second]: 'Standard for ' + second, [third]: 'Standard for ' + third })
  assert.deepEqual(d.morning.wanted(), [])
})

test('a lost start is found by the brief that went out, even after its draft is gone', async () => {
  const d = dispatch()
  d.morning.open(d.root)
  await d.settle()
  const [id] = d.morning.wanted()
  d.states.set(id, 'ready')
  d.lose()
  await d.press('approve')
  assert.equal(d.starts.length, 1)
  d.states.clear()
  await d.press('check', id)
  assert.equal(d.checks.at(-1).message, 'Standard for ' + id)
  assert.equal(d.checks.at(-1).brief, await fingerprint('Drafted for ' + id))
})

test('a list that was put away for the day is never drafted', async () => {
  const d = dispatch()
  d.morning.open(d.root)
  await d.settle()
  await d.press('dismiss')
  assert.deepEqual(d.morning.wanted(), [])
})
