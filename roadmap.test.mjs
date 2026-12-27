import test from 'node:test'
import assert from 'node:assert/strict'
import { judge, outlook, parts, roadmapBrief, roadPanel, wanting } from './public/roadmap.mjs'
import { button, esc } from './public/dom.mjs'

const DAY = 86400000
const now = Date.parse('2026-12-22T12:00:00Z')
const port = { id: 'port', name: 'Port', path: 'lab/port', repo: 'owner/port' }
const answers = { goal: 'Clerks book berths', next: 'v0.4', proof: 'Complete when booked', later: 'Tides' }
const road = (fields = {}) => ({
  path: 'docs/roadmap.md', section: '', parts: answers, links: ['owner/port#12', '.scratch/ledger'],
  outline: 'abc', at: (now - 5 * DAY) / 1000, draft: false, ...fields,
})
const issue = (n) => ({ source: 'github', title: 'Task ' + n, url: 'https://github.com/Owner/Port/issues/' + n })
const look = ({ game = {}, p = port, roadmap = road(), city = {}, light = {}, open = [issue(12)], synced = true, at = now } = {}) =>
  outlook(game, p, { weeks: [0, 3], roadmap, ...city }, light, open, synced, at)

test('a project without evidence says nothing rather than “no roadmap”', () => {
  // An older server sends a survey with no roadmap field at all.
  assert.equal(outlook({}, port, { weeks: [] }, {}, [], false, now), null)
  assert.equal(outlook({}, port, undefined, {}, [], false, now), null)
  assert.equal(look({ city: { error: 'Git did not answer' } }), null)
  assert.equal(look({ light: { guest: true } }), null)
  assert.equal(look({ light: { stance: 'foreign' } }), null)
  assert.equal(look({ light: { stance: 'allied' } }), null)
  assert.equal(look({ light: { stance: 'sovereign' } }).state, 'ready')
  assert.equal(look({ p: { id: 'personal', name: 'Garden' } }), null)
  assert.equal(look({ roadmap: null }).state, 'none')
})

test('gaps, age and your verdict decide the label in that order', () => {
  assert.equal(look().state, 'ready')
  const gaps = look({ roadmap: road({ parts: { next: 'v0.4' } }) })
  assert.deepEqual([gaps.state, gaps.name, gaps.gaps], ['gaps', 'Roadmap has 3 gaps', ['goal', 'proof', 'later']])
  const old = road({ at: (now - 90 * DAY) / 1000 })
  assert.equal(look({ roadmap: old }).state, 'stale')
  // A quiet project hasn't outrun its plan, and an unknown age proves nothing.
  assert.equal(look({ roadmap: old, city: { weeks: [0, 0] } }).state, 'ready')
  assert.equal(look({ roadmap: road({ at: 0 }) }).state, 'ready')
})

test('open work counts only when the roadmap links to it', () => {
  const work = (options) => look(options).answers.work
  assert.equal(work(), '1 open task leads there')
  const ticket = { source: 'local', title: 'Ledger', ref: '.scratch/ledger/issues/01-write-it.md' }
  assert.equal(work({ open: [issue(12), ticket] }), '2 open tasks lead there')
  assert.equal(work({ open: [issue(1), { ...ticket, ref: '.scratch/ledger-two/issues/01.md' }] }), undefined)
  assert.match(work({ open: [], synced: false }), /^1 linked issue\. Refresh issues/)
  assert.equal(work({ open: [], synced: false, roadmap: road({ links: ['other/repo#3'] }) }), undefined)
})

test('a verdict outranks the checks until it ages out or the headings change', () => {
  const game = {}
  const thin = { game, roadmap: road({ parts: {} }) }
  assert.equal(judge(game, 'port', true, look({ roadmap: null }), now), false)
  judge(game, 'port', true, look(thin), now)
  assert.equal(look(thin).state, 'compelling')
  assert.equal(wanting(look(thin)), false)
  assert.equal(look({ ...thin, at: now + 90 * DAY }).verdict, null)
  assert.equal(look({ game, roadmap: road({ outline: 'new' }) }).state, 'ready')
  judge(game, 'port', false, look(thin), now)
  assert.equal(look(thin).state, 'dull')
  judge(game, 'port', false, look(thin), now)
  assert.deepEqual(game.roadmaps, {})
  assert.equal(wanting(null), false)
})

test('the panel shows evidence, asks for a verdict and escapes what files say', () => {
  const html = roadPanel(port, look({ roadmap: road({ parts: { goal: '<img src=x>' } }) }), true, button, esc)
  assert.match(html, /&lt;img src=x&gt;/)
  assert.doesNotMatch(html, /<img/)
  assert.match(html, /docs\/roadmap\.md · changed 5 days ago/)
  assert.match(html, /data-id="yes\|port"/)
  assert.ok(html.includes(parts.next.gap))
  const none = roadPanel(port, look({ roadmap: null }), true, button, esc)
  assert.match(none, /Draft roadmap/)
  assert.doesNotMatch(none, /verdict/)
  assert.equal(roadPanel(port, null, true, button, esc), '')
})

test('the brief asks for a direction, protects the choice and names one file', () => {
  const game = {}
  judge(game, 'port', false, look(), now)
  const view = look({ game, roadmap: road({ parts: { next: 'v0.4' } }) })
  const draft = roadmapBrief(port, view, [issue(12)])
  for (const part of Object.values(parts)) assert.ok(draft.includes(part.ask), part.ask)
  assert.match(draft, /What comes next\? v0\.4/)
  assert.match(draft, /did not find it compelling/)
  assert.match(draft, /at least two/)
  assert.match(draft, /change only docs\/roadmap\.md.*draft pull request/)
  assert.match(draft, /Task 12 \(https:\/\/github\.com\/Owner\/Port\/issues\/12\)/)
  assert.match(draft, /Do not invent/)
  assert.match(draft, /Agent policy/)

  const fresh = roadmapBrief({ ...port, repo: '' }, look({ roadmap: null }))
  assert.match(fresh, /There is no roadmap yet/)
  assert.match(fresh, /change only docs\/roadmap\.md/)
  assert.doesNotMatch(fresh, /pull request|gh issue|undefined|false|null/)
  const section = roadmapBrief(port, look({ roadmap: road({ path: 'README.md', section: 'Roadmap' }) }))
  assert.match(section, /change only the "Roadmap" section of README\.md/)
})
