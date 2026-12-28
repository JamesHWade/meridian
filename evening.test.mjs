import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import * as E from './public/evening.mjs'
import * as G from './public/game.mjs'
import * as M from './public/morning.mjs'
import { pins } from './fixtures.mjs'

const at = (date, hour = 12) => +new Date(2026, 9, date, hour)
mock.timers.enable({ apis: ['Date'], now: at(6) })

const cities = pins[0]
const standing = { lights: new Map(cities.map((id) => [id, { stage: 'lit' }])) }
const name = (id) => id[0].toUpperCase() + id.slice(1)
const words = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
function realm({ plan = [], done = [] } = {}) {
  mock.timers.setTime(at(6))
  const inventory = {
    projects: cities.map((id) => ({ id, name: name(id) })),
    tasks: cities.map((id) => ({ id, project: id, title: `Mend ${name(id)}`, status: 'todo', blockedBy: [], requires: '', checklist: [] })),
  }
  const game = G.initial(inventory)
  const task = (id) => G.catalog(inventory, game).tasks.get(id)
  for (const id of plan) assert.ok(G.plan(game, task(id)))
  for (const id of done) assert.ok(G.complete(game, task(id)))
  const page = (more = {}) => E.closePage({ game, standing, text: '', ghost: false, crest: () => '', projectName: name, hour: 18, ...more })
  return { game, page, task }
}
const next = { id: 'x' }

test('in the evening, a day with something finished offers to close', () => {
  const { game } = realm({ plan: ['tidepool', 'moth'], done: ['tidepool'] })
  assert.equal(E.offer(game, { next, reviews: 2, done: 1, hour: 17 }), 'close', 'ahead of reviews and the next task')
  assert.equal(E.offer(game, { next, reviews: 2, done: 1, hour: 1 }), 'close', 'after midnight too')
  assert.equal(E.offer(game, { next, reviews: 2, done: 1, hour: 16 }), 'reviews', 'by day, work comes first')
  assert.equal(E.offer(game, { next, done: 1, hour: 16 }), 'next')
})

test('a finished plan offers to close at any hour, once nothing waits for review', () => {
  const { game } = realm({ plan: ['tidepool', 'moth'], done: ['tidepool', 'moth'] })
  assert.equal(E.offer(game, { done: 2, hour: 11 }), 'close')
  assert.equal(E.offer(game, { reviews: 1, done: 2, hour: 11 }), 'reviews')
})

test('an evening with nothing finished still offers the work', () => {
  const { game } = realm({ plan: ['tidepool'] })
  assert.equal(E.offer(game, { next, hour: 21 }), 'next')
  const { game: fresh } = realm()
  assert.equal(E.offer(fresh, { hour: 21 }), 'pick', 'there is no day to close yet')
})

test('a closed day says so until 4 a.m., whatever turns up', () => {
  const { game } = realm({ done: ['tidepool'] })
  mock.timers.setTime(at(6, 18))
  assert.ok(G.closeDay(game, () => standing))
  assert.equal(E.offer(game, { next, reviews: 3, hour: 18 }), 'closed')
  assert.equal(M.stepOf(game), 'closed', 'the morning steps wait too')
  mock.timers.setTime(at(7, 3))
  assert.equal(E.offer(game, { next, hour: 3 }), 'closed')
  mock.timers.setTime(at(7, 4))
  G.roll(game)
  assert.notEqual(E.offer(game, { next, hour: 4 }), 'closed')
  assert.equal(M.stepOf(game), 'report')
})

test('the page shows what the day comes to and what carries over', () => {
  const { game, page, task } = realm({ plan: ['tidepool', 'moth'], done: ['tidepool'] })
  const { title, eyebrow, body, foot } = page({ text: 'Quiet, but <good>', ghost: true, carry: [task('moth').title] })
  assert.equal(title, 'Close the day')
  assert.equal(eyebrow, 'Tuesday · ' + G.date(game))
  const { tribute } = G.due(game, G.slotFor(game), standing)
  assert.ok(tribute.gold > 0)
  const text = words(body)
  assert.match(text, /1 of 2 planned 1 finished · \+\d+ gold so far/)
  assert.ok(text.includes(`+${tribute.gold}`), 'the tribute shown is the tribute due')
  assert.match(text, /Mend Moth carries over\. Anything that lands tonight still counts for Tuesday\./)
  assert.match(text, /Hartley’s entry/)
  assert.ok(body.includes('Quiet, but &lt;good&gt;'), 'the entry is escaped')
  assert.match(foot, /data-act="close-day"[\s\S]*Keep working/)
})

test('what the page promises is what closing pays', () => {
  for (const plan of [['tidepool'], ['tidepool', 'moth', 'birdsong'].filter((id) => cities.includes(id))]) {
    const { game } = realm({ plan, done: plan })
    const { gold, tribute } = G.due(game, G.slotFor(game), standing)
    const before = game.gold
    const rec = G.closeDay(game, () => standing)
    assert.equal(game.gold - before, gold + tribute.gold)
    assert.equal(rec.gold, gold + tribute.gold)
  }
})

test('a closed day keeps its numbers, its turn and an open entry', () => {
  const { game, page } = realm({ plan: ['tidepool'], done: ['tidepool'] })
  const date = G.date(game)
  const rec = G.closeDay(game, () => standing)
  G.jot(game, rec.day, 'We rang the bell.')
  // The lights going out later changes nothing that was paid.
  const { title, eyebrow, body, foot } = page({ standing: { lights: new Map() }, text: rec.note })
  assert.equal(title, 'Day closed')
  assert.equal(eyebrow, 'Tuesday · ' + date, 'it still names the turn that ended')
  assert.ok(words(body).includes(`+${rec.tribute}`))
  assert.ok(!words(body).includes('so far'))
  assert.ok(body.includes('We rang the bell.</textarea>'))
  assert.doesNotMatch(foot, /close-day/)
})

test('without a survey the page says the tribute will follow', () => {
  const { game, page } = realm({ done: ['tidepool'] })
  assert.match(words(page({ standing: null }).body), /Tribute arrives once Meridian has looked at your projects/)
  G.closeDay(game, () => null)
  assert.match(words(page({ standing }).body), /Tribute arrives once/, 'until it has been paid')
})

test('a day with only a decision can close, and says why no tribute comes', () => {
  const { page, game } = realm({ plan: ['tidepool'] })
  assert.ok(G.closable(game))
  assert.match(words(page().body), /0 of 1 planned Nothing finished .* Finish one task or errand today/)
})

test('a cleared entry stays clear until the player writes again', () => {
  const { game } = realm({ done: ['tidepool'] })
  const day = G.slotFor(game).day
  assert.equal(E.written(game), null, 'Hartley’s draft stands until it is touched')
  G.jot(game, day, 'Mine.')
  G.jot(game, day, '')
  assert.equal(E.written(game), '')
  const reloaded = G.migrate(JSON.parse(JSON.stringify(game)), { projects: [], tasks: [] })
  assert.equal(E.written(reloaded), '', 'a reload keeps it clear')
  const rec = G.closeDay(game, () => standing)
  assert.equal(rec.note, undefined, 'the Chronicle has nothing to show')
  assert.equal(E.written(game), '')
  mock.timers.setTime(at(7))
  G.roll(game)
  assert.ok(G.complete(game, G.catalog({ projects: [], tasks: [{ id: 'x', project: cities[0], title: 'X', status: 'todo', blockedBy: [], requires: '', checklist: [] }] }, game).tasks.get('x')))
  assert.equal(E.written(game), null, 'the next day gets a fresh draft')
})
