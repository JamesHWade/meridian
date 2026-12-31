// What keeps the screens alike, and the made-up saves used to look at them.
// `screens/look.py` opens the game itself. These need no browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { camera, center, home, nudge, view, zoom } from './public/camera.mjs'
import { batchFinishView, clearDesk } from './public/desk.mjs'
import { empty, linkButton, toolbar } from './public/dom.mjs'
import * as G from './public/game.mjs'
import { STOPPED, callHost, troubleSaving } from './public/host.mjs'
import { icon } from './public/icons.mjs'
import { count, dateOf, facts, leaves, num, purse, shortDate, signed, stat } from './public/say.mjs'
import { staleRefresh } from './public/setup.mjs'
import { lights } from './public/upkeep.mjs'
import { charted } from './public/voyage.mjs'
import { NOW, saves } from './screens/saves.mjs'

const from = (kind) =>
  readdirSync('public').filter((f) => f.endsWith(kind)).map((f) => [f, readFileSync('public/' + f, 'utf8')])

test('amounts, counts and dates read alike everywhere', () => {
  assert.equal(num(14895), '14,895')
  assert.equal(num(-1200), '−1,200')
  assert.deepEqual([signed(40), signed(0), signed(-5)], ['+40', '0', '−5'])
  assert.deepEqual([count(1, 'city', 'cities'), count(2400, 'task')], ['1 city', '2,400 tasks'])
  assert.match(purse(4820), /^<span class="amount">4,820<span class="coin" role="img" aria-label="gold">/)
  assert.match(purse(60, { sign: true }), />\+60</)
  // A day is the player's own day, whatever the time in Greenwich.
  assert.equal(dateOf('2026-03-18'), 'Mar 18, 2026')
  const now = new Date(2026, 2, 18).getTime()
  assert.equal(shortDate('2026-03-01', now), 'Mar 1')
  assert.equal(shortDate('2025-12-30', now), 'Dec 30, 2025')
})

test('an icon stays with its words and no line starts with a dot', () => {
  assert.equal(stat('<svg/>', '6 wonders'), '<span class="stat"><svg/><span>6 wonders</span></span>')
  assert.equal(facts('To do', '', ['Due Mar 20', null]), '<span class="fact">To do&nbsp;·</span> <span class="fact">Due Mar 20</span>')
  assert.equal(facts('Alone'), '<span class="fact">Alone</span>')
  assert.ok(leaves().startsWith('&nbsp;&#8288;<svg'))
})

test('toolbars, links and empty places are built one way', () => {
  assert.equal(toolbar(['<input>', ''], ['<button>']), '<div class="toolbar"><div class="find"><input></div><div class="acts"><button></div></div>')
  assert.ok(!toolbar(['<input>'], ['', false]).includes('acts'))
  assert.equal(empty('No <tasks> yet.'), '<div class="blank"><p>No &lt;tasks&gt; yet.</p></div>')
  assert.ok(empty('Nothing here.', '', '<button>').endsWith('<div class="row"><button></div></div>'))
  assert.match(linkButton('https://example.com/?a="b"', 'Open'), /^<a class="btn secondary" href="[^"]*&quot;b&quot;" target="_blank" rel="noreferrer">/)
  assert.ok(!linkButton('#tasks', 'Tasks', 'gold', { away: false, icon: '' }).includes('target'))
})

test('a server that can’t be reached is named, with what to do next', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  // Sending work tells a lost answer from a refusal by its kind.
  await assert.rejects(callHost('/api/save'), { name: 'TypeError', message: STOPPED })
  // Leaving a page isn't trouble, so the caller still hears it as it was.
  globalThis.fetch = async () => {
    throw Object.assign(new Error('gone'), { name: 'AbortError' })
  }
  await assert.rejects(callHost('/api/save'), { name: 'AbortError', message: 'gone' })
  globalThis.fetch = async () => 'answer'
  assert.equal(await callHost('/api/save'), 'answer')

  assert.match(troubleSaving(new Error('x'), true).text, /Reload/)
  assert.deepEqual(troubleSaving(new Error(STOPPED), false), { title: 'Your last change isn’t saved yet', text: STOPPED })
})

test('trouble reading a change is said once, and a new game has not judged anything', () => {
  const trouble = { linked: 'GitHub did not answer.', checks: 'GitHub did not answer.' }
  assert.ok(!batchFinishView({ unread: true, problems: trouble }).includes('did not answer'))
  assert.ok(batchFinishView({ problems: trouble }).includes('did not answer'))
  assert.notEqual(clearDesk({ judged: false }), clearDesk({ judged: true }))
})

test('the last refresh is only mentioned when it is late or failing', () => {
  const hour = 60 * 60 * 1000
  const soon = new Date(Date.now() - 60 * 1000).toISOString()
  assert.equal(staleRefresh(soon, hour), '')
  assert.match(staleRefresh(soon, hour, true), /^Last successful refresh/)
  assert.match(staleRefresh(new Date(Date.now() - 2 * hour).toISOString(), hour), /^Stale/)
})

test('the map moves only as far as it must to show what has the focus', () => {
  assert.equal(nudge(30, 40, 20, 100), 0)
  assert.equal(nudge(0, 10, 20, 100), 20)
  assert.equal(nudge(90, 120, 20, 100), -20)
  // Too wide to fit, so its middle goes in the middle.
  assert.equal(nudge(0, 200, 20, 100), -40)
})

// How far the map is from the middle of its window. Up is less than none.
const at = () => view().y + 0
// A map as tall as its window, which is how every region opens, and the player's
// finger on it. `styled` is what the stylesheet says about the panels at its foot.
function openMap(t, styled = {}, [room, tall] = [390, 787]) {
  const on = {}
  const listen = { addEventListener: (type, heard) => (on[type] = heard) }
  const viewport = { clientWidth: room, clientHeight: tall, ...listen }
  const stage = { offsetWidth: tall * 1.42, offsetHeight: tall, parentElement: viewport, style: { setProperty() {} }, ...listen }
  const lent = {
    window: listen,
    ResizeObserver: class { observe() {} },
    getComputedStyle: () => ({ getPropertyValue: (name) => styled[name] || '' }),
    cancelAnimationFrame() {},
  }
  Object.assign(globalThis, lent)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.after(() => Object.keys(lent).forEach((name) => delete globalThis[name]))
  camera(stage)
  home()
  return (x, y) => {
    on.pointerdown({ button: 0, pointerId: 1, clientX: 0, clientY: 0 })
    on.pointermove({ pointerId: 1, clientX: x, clientY: y })
    on.pointerup({ pointerId: 1 })
    return at()
  }
}

test('a phone’s map comes up from under the panels at its foot', (t) => {
  const drag = openMap(t, { '--foot': '90px', '--raised': '90px' })
  assert.equal(at(), -90, 'a tall window starts with the southern city in the clear')
  assert.equal(drag(0, 5000), 0, 'the north can be brought back down')
  assert.equal(drag(0, -5000), -90)
  center([50])
  assert.equal(at(), -90)
  center([85, 23])
  assert.equal(at(), 0, 'finding a northern city brings it down from under the panels above')
  center([57, 87])
  assert.equal(at(), -90)
  zoom(2)
  // Twice as tall, so half of the window's height hangs over each edge.
  assert.equal(drag(0, -5000), -90 - 787 / 2)
  assert.equal(drag(0, 5000), 787 / 2)
})

test('a short phone starts where it did, and finding the southern city brings it up', (t) => {
  const drag = openMap(t, { '--foot': '90px', '--raised': '0px' }, [320, 583])
  assert.equal(at(), 0)
  center([57, 87])
  assert.equal(at(), -90)
  center([20, 26])
  assert.equal(at(), 0)
  assert.equal(drag(0, -40), -40)
})

test('where nothing covers the foot of the map, it stops at its edge', (t) => {
  const drag = openMap(t, {}, [1280, 730])
  assert.equal(drag(0, -5000), 0)
  center([57, 87])
  assert.equal(at(), 0)
})

test('every icon a screen asks for has been drawn', () => {
  for (const [file, text] of from('.mjs'))
    for (const [, name] of text.matchAll(/(?<![\w.$])(?:i|icon)\('([A-Za-z]+)'/g))
      assert.ok(!icon(name).includes('undefined'), `${file} asks for ${name}`)
})

test('the words beside Tolliver start where his picture ends', () => {
  // Two stylesheets share the panel, so one number sets his width and their room.
  const rules = from('.css').flatMap(([, text]) => [...text.matchAll(/(\.journey|\.journey \.fox) \{([^}]*)\}/g)])
  const set = (part, name) => rules.filter((r) => r[1] === part).flatMap((r) => [...r[2].matchAll(new RegExp(`\\s${name}: ([^;]+)`, 'g'))].map((m) => m[1]))
  assert.deepEqual(set('.journey .fox', 'width'), ['var(--tolliver)'])
  assert.deepEqual(set('.journey', 'padding-left'), [])
  // On a phone he sits above the panel's edge, and the words step aside instead.
  assert.deepEqual(set('.journey', 'padding'), ['14px 18px 14px calc(var(--tolliver) + 11px)', '12px'])
})

test('the stylesheets share one short list of window sizes', () => {
  const widths = [360, 560, 680, 681, 800, 940, 1150, 1200, 1700]
  const heights = [500, 590, 740, 815]
  for (const [file, text] of from('.css'))
    for (const [rule] of text.matchAll(/@media[^{]*/g)) {
      for (const [, side, size] of rule.matchAll(/(width|height): (\d+)px/g))
        assert.ok((side === 'width' ? widths : heights).includes(+size), `${file}: ${rule.trim()}`)
    }
})

test('no two animations share a name, and every one asked for exists', () => {
  // Every stylesheet is loaded at once, so the last animation of a name wins,
  // even one written inside a media query.
  const sheets = from('.css').map(([file, text]) => [file, text.replace(/\/\*[\s\S]*?\*\//g, '')])
  const homes = new Map()
  for (const [file, text] of sheets)
    for (const [, name] of text.matchAll(/@(?:-webkit-)?keyframes\s+["']?([\w-]+)/g)) homes.set(name, [...(homes.get(name) || []), file])
  assert.ok(homes.size > 60, 'the stylesheets were read')
  assert.deepEqual([...homes].filter(([, files]) => files.length > 1), [])
  // A name left behind after a rename would stop its animation without a word.
  const plain = 'linear ease ease-in ease-out ease-in-out infinite alternate reverse alternate-reverse normal both forwards backwards none running paused var calc cubic-bezier steps important'.split(' ')
  for (const [file, text] of sheets)
    for (let [, list] of text.matchAll(/[\s;{]animation(?:-name)?:([^;}]+)/g)) {
      while (/\([^()]*\)/.test(list)) list = list.replace(/\([^()]*\)/g, '')
      for (const [word] of list.matchAll(/(?<![\w-])[a-z][\w-]*/gi)) assert.ok(plain.includes(word) || homes.has(word), `${file} asks for ${word}`)
    }
})

test('the made-up saves hold what the screens are checked with', () => {
  const made = saves()
  assert.equal(made.new.game, null)
  const { week, late } = made
  assert.ok(week.game.plan.length && week.game.breakthroughs.active)
  assert.ok(late.game.gold >= 1000)
  assert.equal(late.game.breakthroughs.active, 'closed-loop-recycling')
  assert.ok(late.game.campaign && late.game.pennants.length)
  assert.ok(late.inventory.projects.some((p) => p.name.length > 50))
  assert.ok(late.inventory.tasks.some((t) => t.title.length > 100))
  assert.ok(Object.values(late.signals.cities).some((c) => c.github.alerts.length))
  // Every stage of a city shows in every region, and so does each kind of quiet.
  const { game, survey, inventory } = made.stages
  const how = lights(game, survey, new Map(inventory.projects.map((p) => [p.id, p])), 'player', NOW)
  for (const [region, pins] of game.pins.entries()) {
    const done = pins.map((id) => game.history.filter((e) => e.kind === 'complete' && e.project === id).length)
    for (const [least, most] of [[1, 5], [16, 23], [24, 99]]) assert.ok(done.some((n) => n >= least && n <= most), `${least} in region ${region}`)
    const stages = pins.map((id) => how.get(id).stage)
    for (const stage of ['lit', 'fading', 'misted']) assert.ok(stages.includes(stage), `${stage} in region ${region}`)
  }
  assert.ok(game.pins.flat().some((id) => !game.history.some((e) => e.kind === 'complete' && e.project === id)), 'one is open land')
  assert.ok(game.pins.flat().some((id) => how.get(id).stage === 'resting'))
  // They are real saves: reading one again loses nothing that was earned.
  // The late game still has mist to look at, and a charted sea has none.
  assert.ok(!charted(late.game) && charted(made.charted.game))
  assert.equal(made.charted.game.gold, late.game.gold)
  for (const { game, inventory } of Object.values(made).filter((save) => save.game)) {
    const read = G.migrate(structuredClone(game), inventory)
    for (const part of ['gold', 'turn', 'history', 'built', 'pins', 'batches', 'breakthroughs']) assert.deepEqual(read[part], game[part], part)
    assert.ok(game.history.every((e) => e.time <= NOW))
  }
  // Two runs make the same pictures.
  assert.deepEqual(saves(), made)
})
