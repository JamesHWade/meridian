import assert from 'node:assert/strict'
import test from 'node:test'
import { GAME_PARTS } from './public/play-report.mjs'
import codes from './public/usage.json' with { type: 'json' }
import { startUsage } from './public/usage.mjs'

function browser(t, hidden = false) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 1) })
  const events = [], batches = [], listeners = {}
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const batch = JSON.parse(options.body).events
    batches.push({ url, options, count: batch.length })
    events.push(...batch)
    throw new Error('Offline') // Logging must never reject a game action.
  })
  let stored, flush, nonce = 0
  const on = (name, listener) => { listeners[name] = listener }
  const win = {
    document: { hidden, addEventListener: on, querySelector: () => ({ dataset: { act: 'report' } }) },
    addEventListener: on, crypto: { getRandomValues: (array) => array.fill(++nonce) },
    performance: { now: () => 123.4 },
    matchMedia: () => ({ matches: true }),
    sessionStorage: { getItem: () => stored, setItem: (_, value) => { stored = value } },
    setTimeout: (fn) => { flush = fn; return 1 },
    clearTimeout: () => { flush = null },
  }
  return {
    events, batches, win, listeners, flush: () => flush?.(),
    visibility(hide) {
      win.document.hidden = hide
      listeners.visibilitychange()
    },
    click(dataset, primary = false) {
      const button = { dataset, matches: () => primary, textContent: 'Private title' }
      listeners.click({ target: { closest: () => button } })
    },
  }
}

test('all weekly game parts have fixed pages and all codes fit the shared format', () => {
  for (const part of Object.keys(GAME_PARTS)) assert.ok(codes.pages[part], part)
  for (const path of Object.values(codes.pages)) assert.match(path, /^(\/[a-z-]+|\/:id)+$/)
  for (const what of [...Object.values(codes.actions), ...codes.leads.map(k => 'lead:' + k), ...codes.failures]) {
    assert.ok(what.length <= 40)
    assert.match(what, /^[a-z][a-z-]*(:[a-z0-9-]+)?$/)
  }
})

test('only the landing view, never the map underneath or the name of the city', async (t) => {
  const { win, click, events, visibility } = browser(t)
  const usage = startUsage(win)
  win.performance.now = () => 5210.2
  usage.show('world')
  usage.show('town')
  await Promise.resolve()
  t.mock.timers.tick(1420)
  click({ act: 'private-project', id: 'private' })
  click({ boardFocus: 'private-task' })
  usage.show('town')
  await Promise.resolve()
  visibility(true)
  assert.deepEqual(events.map(e => e.event), ['open', 'view', 'tap', 'close'])
  assert.equal(events[0].ms, 5210)
  assert.equal(events[1].page, '/city/:id')
  assert.equal(events[2].what, 'task:focus')
  assert.equal(events[2].ms, 1420)
  assert.equal(events[3].ms, 1420)
  assert.ok(events.every(e => e.device === 'phone' && e.visit === events[0].visit))
  assert.match(events[0].visit, /^[0-9a-f]{8}$/)
  assert.doesNotMatch(JSON.stringify(events), /private/i)
})

test('redrawing the dock keeps one lead, only its own button answers it', async (t) => {
  const { win, click, events, flush } = browser(t)
  const usage = startUsage(win)
  for (let n = 0; n < 2; n++) {
    usage.show('world')
    await Promise.resolve()
  }
  click({ act: 'report' }, true)
  usage.show('report')
  await Promise.resolve()
  click({ act: 'report' })
  usage.failed('Private task name')
  usage.failed('save')
  flush()
  assert.deepEqual(events.map(e => [e.event, e.page, e.what]), [
    ['open', undefined, undefined], ['view', '/map', undefined], ['lead', '/map', 'day:report'],
    ['tap', '/map', 'lead:report'], ['view', '/morning-report', undefined],
    ['tap', '/morning-report', 'day:report'], ['failed', '/morning-report', 'save'],
  ])
})

test('foreground visits survive quick reloads and change after five minutes away', async (t) => {
  const { win, events, listeners, visibility, flush } = browser(t, true)
  startUsage(win).show('tasks')
  await Promise.resolve()
  visibility(false)
  visibility(true)
  listeners.pagehide()
  assert.deepEqual(events.map(e => e.event), ['open', 'view', 'close'])
  t.mock.timers.tick(299999)
  win.document.hidden = false
  startUsage(win).show('tasks')
  await Promise.resolve()
  visibility(true)
  assert.equal(events.at(-1).visit, events[0].visit)
  t.mock.timers.tick(300000)
  visibility(false)
  listeners.pageshow()
  flush()
  assert.deepEqual(events.map(e => e.event), ['open', 'view', 'close', 'view', 'close', 'open', 'view'])
  assert.notEqual(events.at(-1).visit, events[0].visit)
  assert.equal(events.at(-2).ms, undefined)
})

test('batches stay bounded and go only to Meridian when storage and the server fail', (t) => {
  const { win, events, batches, visibility } = browser(t)
  Object.defineProperty(win, 'sessionStorage', { get() { throw new Error('Blocked') } })
  const usage = startUsage(win)
  usage.failed('load')
  for (let n = 0; n < 49; n++) usage.tap('tasks')
  visibility(true)
  assert.equal(events[1].what, 'load')
  assert.deepEqual(batches.map(b => b.count), [50, 2])
  for (const { url, options } of batches) {
    assert.equal(url, '/api/usage')
    assert.equal(options.mode, 'same-origin')
    assert.equal(options.redirect, 'error')
    assert.equal(options.keepalive, true)
  }
})
