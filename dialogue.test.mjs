import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as G from './public/game.mjs'
import * as D from './public/dialogue.mjs'
import { advisorBar, aside, bubble, cast, gallery, hall, whoIs } from './public/cast.mjs'
import { decrees } from './public/decrees.mjs'
import { goods } from './public/town.mjs'
import { islands } from './public/voyage.mjs'
import * as P from './public/panels.mjs'
import { REVEAL_PARTS } from './public/reveal.mjs'
import { seaControls } from './public/sea.mjs'
import { button, ib } from './public/dom.mjs'
import { pins } from './fixtures.mjs'

const names = { tidepool: 'Tidepool', inkwell: 'Inkwell', foxglove: 'Foxglove' }
const name = (id) => names[id] || id
const win = (project, title, more = {}) => ({ kind: 'complete', project, title, time: 1, turn: 4, gold: 10, ...more })
const ended = (more = {}) => ({ kind: 'turn', title: 'Turn 4', time: 2, turn: 4, ...more })
const at = (history, more = {}) => ({ turn: 5, history, talk: { heard: ['hello'] }, ...more })
const staged = (game) => (D.stage(game, name), game.talk.heard.at(-1))

// A line must stand on its own: filled in, and short enough to read in passing.
function sound(line, size = 130) {
  assert.equal(typeof line, 'string')
  assert.ok(line.trim(), 'an empty line')
  assert.doesNotMatch(line, /undefined|null|NaN|\$\{|\[object/, line)
  assert.doesNotMatch(line, /['"]/, 'straight quotes in: ' + line)
  assert.ok(line.length <= size, `${line.length} characters: ${line}`)
}

test('everyone who speaks has a face on disk and answers when prodded', () => {
  assert.deepEqual(Object.keys(D.pokes).sort(), Object.keys(cast).sort())
  for (const [id, c] of Object.entries(cast)) {
    assert.ok(fs.existsSync(`public/art/${c.art}.webp`), c.art)
    for (const line of [c.about, c.where, ...D.pokes[id]]) sound(line)
  }
  // Every decree is argued by someone on the council.
  for (const [id, d] of Object.entries(decrees)) {
    const who = whoIs(d.advisor)
    assert.ok(cast[who], d.advisor)
    assert.equal(D.createVoices().remark('decree:' + id).who, who)
  }
  assert.equal(gallery().match(/data-act="poke"/g).length, 6)
})

test('the council opens with hello, then talks about what happened', () => {
  const game = { turn: 1, history: [] }
  assert.equal(staged(game), 'hello')

  const quiet = { origin: 'errand', errand: 'quiet' }
  const chore = { origin: 'errand', errand: 'loose' }
  const cases = [
    ['age-1', [ended(), { kind: 'age', title: 'The Golden Age began', turn: 4 }, win('tidepool', 'A')], /So begins the Golden Age\./],
    ['wonder-1', [ended(), { kind: 'build', title: 'Observatory · The Crownlands · Rank II', turn: 4 }, win('tidepool', 'A')], /The Observatory is up/],
    ['campaign', [ended(), { kind: 'campaign', title: 'Ship the reader', turn: 4 }, win('tidepool', 'A')], /“Ship the reader” is finished/],
    ['back-1', [ended(), win('inkwell', 'Ended 95 quiet days', quiet)], /Inkwell is lit again/],
    ['landfall-1', [ended(), { kind: 'discovery', title: 'Discovered Pearlstrand', turn: 4 }, win('tidepool', 'A')], /^Pearlstrand\. Exactly/],
    ['full-1', [ended({ full: true }), win('tidepool', 'A'), win('tidepool', 'B'), win('foxglove', 'C')], /Three planned/],
    ['errands-1', [ended(), win('tidepool', 'A', chore), win('tidepool', 'B', chore), win('tidepool', 'C', chore)], /^Three errands off my quay/],
    ['busy', [ended(), ...Array.from({ length: 9 }, (_, n) => win('tidepool', 'T' + n))], /^Nine things finished/],
    ['quiet-1', [ended()], /quiet turn/],
    // One ordinary task is not an occasion, so they talk among themselves.
    ['name', [ended(), win('tidepool', 'A')], /your name/],
  ]
  for (const [scene, history, opening] of cases) {
    const game = at(history)
    assert.equal(staged(game), scene)
    assert.match(game.talk.lines[0][1], opening)
  }
  // Older news is not news.
  assert.equal(staged(at([win('inkwell', 'Ended 95 quiet days', { ...quiet, turn: 3 }), ended(), win('tidepool', 'A')])), 'name')
  // The fox settles his bet either way.
  const decree = { id: 'wager', turn: 4 }
  assert.equal(staged(at([ended({ full: true }), win('tidepool', 'A')], { decree })), 'wager-won')
  assert.equal(staged(at([ended(), win('tidepool', 'A')], { decree })), 'wager-lost')
  // Islands that start with “The” read naturally inside a sentence.
  const back = at([ended(), { kind: 'discovery', title: 'Returned to The Sunspire', turn: 4 }, win('tidepool', 'A')])
  back.talk.heard.push('landfall-1')
  D.stage(back, name)
  assert.equal(back.talk.lines[0][1], 'You took a boat to the Sunspire?')
})

test('an exchange lasts the turn, and none repeats until all are heard', () => {
  const game = { turn: 1, history: [] }
  assert.equal(D.stage(game, name), true)
  const first = structuredClone(game.talk)
  assert.equal(D.stage(game, name), false)
  assert.deepEqual(game.talk, first)

  const order = []
  for (let n = 0; n < 40; n++) {
    order.push(game.talk.heard.at(-1))
    assert.equal(new Set(game.talk.lines.map(([who]) => who)).size, 2, 'two of them talk')
    for (const [who, line] of game.talk.lines) assert.ok(cast[who]) || sound(line, 110)
    game.turn++
    D.stage(game, name)
  }
  const banter = new Set(order)
  assert.equal(new Set(order.slice(0, banter.size)).size, banter.size)
  assert.ok(banter.size >= 12)
  assert.equal(order.filter((id) => id === 'hello').length, 1)
  // Then they start again with whatever was heard longest ago.
  assert.equal(order[banter.size], order[1])
})

test('a save keeps the exchange and drops anything that is not one', () => {
  const game = G.initial({ projects: [], tasks: [] })
  assert.equal(game.chatter, true)
  D.stage(game, name)
  assert.deepEqual(G.migrate(structuredClone(game)).talk, game.talk)
  assert.equal(G.migrate({ turn: 2 }).chatter, true)
  assert.equal(G.migrate({ turn: 2, chatter: false }).chatter, false)
  assert.equal('talk' in G.migrate({ turn: 2, talk: 'hi' }), false)
  for (const lines of [[['nobody', 'hi']], [['toString', 'hi']], [['maud', 3]], [], 'hi', [null]])
    assert.deepEqual(G.migrate({ turn: 2, talk: { turn: 2, lines, heard: ['name', 'name', 'made-up', 4] } }).talk, { heard: ['name'] })
})

test('names and titles are escaped wherever someone says them', () => {
  const bad = '<img src=x onerror=alert(1)>'
  const game = at([ended(), win('evil', bad, { origin: 'errand', errand: 'quiet' })])
  D.stage(game, () => bad)
  for (const html of [hall(game.talk.lines), aside('maud', bad), advisorBar('maud', bad), bubble({ text: bad, act: 'city', label: bad, id: bad })]) {
    assert.doesNotMatch(html, /<img src=x/)
    assert.match(html, /&lt;img src=x/)
  }
  assert.equal(bubble(null), '<div data-key="fox-says" class="foxSays" role="status"></div>')
})

test('the hall shows both speakers, and chatter off leaves it empty', () => {
  const game = G.initial({ projects: [], tasks: [] })
  D.stage(game, name)
  const council = () => P.councilPanel({ game, offers: [], crest: () => '', projectName: name })[1]
  assert.match(council(), /art\/guide\.webp[\s\S]*art\/architect\.webp[\s\S]*class="exchange"/)
  game.chatter = false
  assert.doesNotMatch(council(), /exchange/)
  assert.match(council(), /council-hall\.webp/)
  // Last turn's words do not hang around.
  game.chatter = true
  game.turn++
  assert.doesNotMatch(council(), /exchange/)
  const settings = () => P.settingsPanel({ key: '', game, inventory: { tasks: [], projects: [], errors: {}, truncated: [] }, projectName: name, watchHtml: '' })[1]
  assert.match(settings(), /data-act="chatter"[^>]*aria-checked="true"/)
  game.chatter = false
  assert.match(settings(), /data-act="chatter"[^>]*aria-checked="false"/)
})

test('remarks take turns, and nobody speaks up twice in ten minutes', () => {
  let now = 0
  const { remark } = D.createVoices({ now: () => now })
  const first = remark('landmark')
  assert.equal(first.who, 'ashlar')
  assert.equal(remark('landmark'), null)
  assert.equal(remark('ground'), null)
  assert.equal(remark('lifted').who, 'maud')
  // Being asked is different.
  assert.equal(remark('decree:focus', { asked: true }).who, 'ashlar')
  now += 10 * 60000
  assert.notEqual(remark('landmark').line, first.line)
  assert.equal(remark('nonsense'), null)
  for (const key of D.occasions)
    for (let seed = 0; seed < 3; seed++) sound(D.createVoices().remark(key, { seed }).line, 80)
})

const f = { back: 0, age: '', done: 0, planned: 1, wonder: null, near: null, sea: null, mist: null, campaign: null, next: null }

test('the fox mentions the most useful thing first and only what is true', () => {
  const all = {
    back: 2, age: 'Golden Age', done: 3, planned: 3,
    wonder: { id: 1, name: 'Guildhall' },
    near: { at: 24, name: 'Celestial Palace', city: 'Tidepool', id: 'tidepool' },
    sea: { missing: 1 },
    mist: { city: 'Inkwell', id: 'inkwell' },
    campaign: { id: 'c', title: 'Ship the reader', left: 1 },
    next: { id: 't', title: 'Name the parts', unlocks: 2 },
  }
  const said = D.hints(all)
  assert.deepEqual(said.map((h) => h.act), ['desk', 'build', 'review', 'site', 'city', 'explore', 'city', 'campaign', 'task'])
  assert.equal(said[0].text, 'Wren left two things on your desk. Start at the top.')
  assert.equal(said[4].text, 'One more task in Tidepool finishes the Celestial Palace.')
  assert.match(said[5].text, /^One league to landfall/)
  assert.match(said[7].text, /is one step from the end/)
  for (const h of said) sound(h.text, 120)

  assert.equal(D.hints({ ...f, sea: { missing: 3 } })[0].act, '')
  assert.deepEqual(D.hints({ ...f, planned: 0 }).map((h) => h.act), ['pick'])
  assert.equal(D.hints(f)[0].text, 'Nothing’s on fire. It’s unsettling.')

  // Every kind of milestone makes a sentence.
  for (const [at, name] of [[1, 'First camp'], [3, 'Village'], [6, 'Village green'], [9, 'Airship'], [12, 'Market town'], [18, 'Jade Quarter'], [24, 'The Clockwork Spire'], [36, 'Festival']]) {
    const { text } = D.hints({ ...f, near: { at, name, city: 'Foxglove', id: 'foxglove' } })[0]
    sound(text)
    assert.match(text, /Foxglove/)
    assert.doesNotMatch(text, /the The/)
  }
})

test('Tolliver opens the morning report with the city in the picture', () => {
  // Every milestone a city can pass, an ordinary day and one with only tribute.
  for (const built of [0, 1, 3, 6, 9, 12, 18, 24, 36, 48]) {
    const text = D.dawn({ hour: 9, city: 'Foxglove', built, more: 2 })
    sound(text)
    assert.match(text, /^Morning! .*Foxglove/)
  }
  assert.match(D.dawn({ hour: 9, city: 'Foxglove', more: 1 }), /one more roof in Foxglove/)
  assert.match(D.dawn({ hour: 15 }), /^Afternoon! The caravans/)
  assert.match(D.dawn({ hour: 9, gold: false }), /^Morning! No caravans overnight/)
  assert.match(D.dawn({ hour: 9, away: true, city: 'Foxglove', more: 3 }), /^There you are!/)
  for (const n of [1, 3]) sound(D.labels(n))
})

test('asking the fox runs through his ideas, then he is only a fox', () => {
  const facts = { ...f, planned: 0, mist: { city: 'Inkwell', id: 'inkwell' } }
  const acts = Array.from({ length: 6 }, (_, n) => D.askFox(n, facts))
  assert.deepEqual(acts.map((h) => h.act), ['city', 'pick', '', 'city', 'pick', ''])
  assert.notEqual(acts[2].text, acts[5].text)

  assert.match(D.hello(9, facts).text, /^Morning! One small thing/)
  assert.match(D.hello(2, facts).text, /^Still up\? One small thing/)
  assert.match(D.hello(20, facts).text, /^Evening! One small thing/)

  const target = { id: 3, hint: 'The frozen signal' }
  const sea = (n, more) => D.askAtSea(n, { target, missing: 6, price: 60, gold: 100, lap: 1, ...more })
  assert.equal(sea(0).text, 'Six leagues to go. Finish something, and I’ll call it wind.')
  assert.deepEqual([sea(1).act, sea(1).id], ['island', 3])
  // He does not offer a passage you cannot pay for.
  assert.equal(sea(1, { gold: 59 }).act, '')
  assert.match(sea(1, { gold: 59 }).text, /^That’s the frozen signal ahead/)
  assert.match(sea(0, { lap: 2 }).text, /city you haven’t touched today/)
  for (let n = 0; n < 4; n++) sound(sea(n, { target: null }).text)
})

test('the fox can be asked from the turn panel and the ship', () => {
  const game = G.initial({ projects: [], tasks: [] })
  const html = seaControls(game, button, ib, bubble({ text: 'It’s a dry heat.', act: '', label: '', id: '' }))
  assert.match(html, /class="foxSays" role="status"><p>It’s a dry heat\.<\/p>/)
  assert.match(html, /data-act="ask"[^>]*aria-label="Ask Tolliver/)
  assert.match(fs.readFileSync('public/app.mjs', 'utf8'), /button\('ask', face\('tolliver', ''\), 'fox'/)
})

test('Hartley embellishes the weather and nothing else', () => {
  const date = 'Spring, Year 3'
  const told = (history, more) => {
    const turn = { ...D.turnOf({ history }, 4, name), ...more }
    return Array.from({ length: 8 }, (_, n) => D.entry(date, turn, n))
  }
  const [none] = told([])
  assert.equal(none, 'A quiet turn. Nothing was finished, and the kettle performed admirably.')
  const one = told([win('tidepool', 'Name the parts.')])
  assert.ok(one.every((text) => /“Name the parts”/.test(text) && /Tidepool/.test(text)))
  const many = told([
    win('inkwell', 'Ended 95 quiet days', { origin: 'errand', errand: 'quiet' }),
    win('tidepool', 'Name the parts'), win('foxglove', 'Seal letters'),
  ], { full: true })
  assert.match(many[0], /^In the spring of Year 3, Inkwell came out of the mist/)
  assert.match(many[1], /three orders were given and three were finished/)
  assert.match(many[2], /three works were finished in Inkwell, Tidepool and Foxglove/)
  // A chore never takes the place of a title worth telling.
  assert.match(many[3], /gained “Name the parts” and two more besides/)
  for (const text of [none, ...one, ...many]) sound(text, 230)
})

test('a page says the same facts in its owner’s voice', () => {
  assert.match(D.pages.build(D.few(G.COURSES)), /Finish three tasks, in any city/)
  assert.match(D.pages.roadmap(1, 4), /^1 of 4 mapped projects has a compelling roadmap/)
  assert.match(D.pages.roadmap(1, 1), /^1 of 1 mapped project has .* for pleasure/)
  assert.match(D.pages.chronicle(1), /^One finished task,/)
  assert.match(D.pages.chronicle(55), /^55 finished tasks,/)
  assert.match(D.pages.chronicle(0), /blank page/)
  assert.match(D.counsels.lamps(1), /^1 city has gone quiet/)
  assert.match(D.counsels.harbor(1), /^1 errand is sitting on my quay\. I’ve given it a name/)
  for (const [id, args] of Object.entries({ lamps: [1, 9], harbor: [1, 9], roads: [1, 9], tour: ['Tidepool', ''], focus: [''], wager: [''], court: [3, 32] }))
    for (const about of args) sound(D.counsels[id](about))
  assert.doesNotMatch(D.counsels.court(32), /\d/, 'Hear the Court counsel never shows unjudged batch count')
  sound(D.pages.deskDone())
})

test('the square, the hold and every shore have something to say', () => {
  const facts = { goods: 'Tea', latest: 'Name the parts', next: 'Village green', left: 2, city: 'Foxglove' }
  const heard = new Set()
  for (const action of ['idle', 'hammer', 'carry', 'sell'])
    for (let n = 0; n < 20; n++) {
      const [line, reply] = D.chatter(n, { action }, facts)
      sound(line)
      sound(reply, 60)
      heard.add(line)
    }
  assert.ok(heard.has('Two more, and we get this: Village green.'))
  assert.ok(heard.has('Mind the hammer!'))
  // An empty harbor or a new city leaves those lines out.
  for (let n = 0; n < 20; n++)
    sound(D.chatter(n, { action: n % 2 ? 'carry' : 'idle' }, { left: 1, city: 'Foxglove', next: 'First camp' })[0])
  for (const id of [...pins.flat(), 'a', 'b', 'c', 'd', 'e', 'f', 'g']) {
    const ware = goods(id, { pins })
    const line = D.cargoLine(ware)
    sound(line)
    assert.ok(line.startsWith(ware) && !/on the form/.test(line), ware)
  }
  assert.equal(D.shores.length, islands.length)
  for (const line of D.shores) sound(line)
  for (const type of G.wonders.keys())
    for (const rank of [1, 2]) {
      const [who, line] = D.unveiling(type, rank)
      assert.ok(cast[who])
      sound(line)
    }
  sound(D.townMist)
  sound(D.raised('Cottage', 'x'.repeat(200)), 140)
})

test('every progressive reveal part has a council member introduction in clean prose', () => {
  assert.deepEqual(Object.keys(D.introductions).sort(), [...REVEAL_PARTS].sort())
  for (const part of REVEAL_PARTS) {
    const [who, line] = D.introductions[part]
    assert.ok(cast[who], part + ' speaker ' + who)
    sound(line, 130)
  }
})
