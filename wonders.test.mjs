import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import * as P from './public/panels.mjs'
import * as W from './public/wonders.mjs'
import { applyActivity } from './public/arrivals.mjs'
import { horizon } from './public/ages.mjs'

function realm(gold = 1000) {
  const game = G.initial({ projects: [{ id: 'a', name: 'A' }], tasks: [] })
  game.gold = gold
  let n = 0
  const win = (times = 1, fields = {}) => {
    for (let k = 0; k < times; k++)
      G.record(game, 'complete', 'Done', { task: 'w' + n++, project: 'a', gold: 0, ...fields })
  }
  return { game, win }
}

test('gold breaks the ground and the next three finished tasks raise the wonder', () => {
  const { game, win } = realm(100)
  win(5)
  assert.ok(G.build(game, 0))
  assert.equal(game.gold, 60, 'the price is paid when ground is broken')
  assert.equal(G.siteIn(game, 0).done, 0, 'work from before does not count')
  assert.equal(G.price(game, 1), 85, 'the next one is already dearer')
  for (const done of [1, 2]) {
    win()
    G.record(game, 'turn', 'Turns raise nothing')
    assert.deepEqual(G.settle(game), [])
    assert.equal(G.siteIn(game, 0).done, done)
  }
  // Until the unveiling it adds nothing and brings the next age no closer.
  assert.deepEqual([game.built, G.count(game, 0), horizon(game).wonders.count], [[], 0, 0])
  win()
  assert.deepEqual(G.settle(game).map((s) => s.wonder), [0])
  assert.deepEqual([game.built, G.count(game, 0), horizon(game).wonders.count], [[0], 1, 1])
  assert.equal(game.history[0].kind, 'build')
  win(6)
  assert.deepEqual(G.settle(game), [], 'a wonder is finished once')
  assert.deepEqual(game.built, [0])
})

test('each region keeps one site, and every site rises together', () => {
  const { game, win } = realm()
  assert.ok(G.build(game, 0))
  assert.equal(G.build(game, 0), false)
  assert.equal(G.build(game, 1), false, 'the Crownlands are busy')
  win()
  assert.ok(G.build(game, 4))
  win(2)
  assert.deepEqual(G.settle(game).map((s) => s.wonder), [0])
  assert.equal(G.siteIn(game, 1).done, 2)
  assert.ok(G.build(game, 1), 'the masons are free again')
})

test('work imported from GitHub raises a site, and Undo takes it all back', () => {
  const inventory = {
    projects: [{ id: 'alpha', name: 'Alpha', repo: 'Owner/Repo' }],
    tasks: [],
  }
  const game = G.initial(inventory)
  game.gold = 500
  G.build(game, 2)
  const events = [1, 2, 3].map((number) => ({
    kind: 'pr',
    project: 'alpha',
    repo: 'Owner/Repo',
    number,
    title: 'Merged ' + number,
    url: 'https://github.com/Owner/Repo/pull/' + number,
    at: `2026-01-0${number}T00:00:00Z`,
    personal: true,
  }))
  const prior = structuredClone(game)
  const earned = applyActivity(game, inventory, events)
  assert.equal(earned.length, 3)
  assert.equal(G.settle(game).length, 1)
  assert.deepEqual(G.unseen(game), [2])
  assert.deepEqual([G.siteIn(prior, 0).done, prior.built], [0, []])
  assert.deepEqual(G.settle(prior), [])
})

test('the map catches up once, in as many steps as the player missed', () => {
  const { game, win } = realm()
  G.build(game, 1)
  assert.deepEqual(G.unseen(game), [], 'the ground breaking plays at once')
  assert.deepEqual(W.look(game, 1), { rank: 0, rising: true, row: 0, left: 3 })
  win(2)
  assert.deepEqual(G.unseen(game), [1])
  assert.equal(W.look(game, 1).row, 0, 'the old stage stays until it can be watched')
  game.shown[1] = G.raisedTo(game, 1)
  assert.deepEqual([G.unseen(game), W.look(game, 1).row], [[], 2])
  win()
  G.settle(game)
  assert.match(W.landmarks(game, 0), /Under construction/)
  game.shown[1] = G.raisedTo(game, 1)
  assert.deepEqual(G.unseen(G.migrate(structuredClone(game))), [])
  assert.match(W.landmarks(game, 0), /Guildhall at King’s Crossing · Rank I/)
})

test('a later age raises a wonder where it stands, with its bonus still paying', () => {
  const { game, win } = realm(1e5)
  game.built = [...Array(9).keys()]
  G.record(game, 'age', 'The Golden Age began', { age: 2 })
  const spot = G.standing(game, 0).get(0)
  assert.deepEqual(G.openGrounds(game, 0), [spot])
  assert.ok(G.build(game, 0, 'harborhead'))
  assert.equal(G.standing(game, 0).get(0), spot)
  assert.equal(G.standing(game, 0).size, 3)
  win(2)
  assert.deepEqual([G.rank(game, 0), G.count(game, 0)], [1, 3])
  win()
  G.settle(game)
  assert.deepEqual([G.rank(game, 0), G.count(game, 0)], [2, 4])
  assert.equal(G.build(game, 0), false)
  // Upgrading a regional wonder preserves its regional painting through row 2 instead of swapping to Crownlands timber.
  assert.match(W.portrait(6, { rank: 1, rising: true, row: 2 }), /wonders-coast\.webp/)
  assert.match(W.portrait(3, { rank: 1, rising: true, row: 2 }), /wonders-reach\.webp/)
})

test('older saves keep their wonders on ground that suits them', () => {
  const save = { turn: 2, gold: 9, built: [0, 1, 3, 4], history: [], shown: { 0: -1, 1: 99, x: 3, 40: 1, 4: 'two' } }
  const game = G.migrate(save)
  assert.deepEqual(game.built, save.built)
  assert.deepEqual([game.shown, G.unseen(game)], [{}, []])
  assert.deepEqual([...G.standing(game, 0)].map(([n, g]) => [n, g.suits]), [[0, 0], [1, 1]])
  for (const shown of [null, 'gone', [], undefined]) assert.deepEqual(G.migrate({ ...save, shown }).shown, {})
  // A record that names no known wonder or ground does no harm.
  const odd = G.migrate({
    turn: 2,
    gold: 500,
    history: [
      { kind: 'ground', wonder: 77, rank: 1, title: '' },
      { kind: 'ground', wonder: '1', rank: 1, title: '' },
      { kind: 'ground', wonder: 0, rank: 1, ground: 'atlantis', title: '' },
    ],
  })
  assert.deepEqual(G.works(odd).map((s) => s.wonder), [0])
  assert.equal(G.standing(odd, 0).get(0).suits, 0)
})

test('a chosen ground is kept, and no two wonders share one', () => {
  const { game, win } = realm()
  assert.equal(G.openGrounds(game, 1)[0].suits, 1, 'the natural favourite comes first')
  // The Observatory takes the crossing that the Guildhall would have liked.
  assert.ok(G.build(game, 0, 'crossroads'))
  win(3)
  G.settle(game)
  const open = G.openGrounds(game, 1)
  assert.equal(open.length, G.maps[0].grounds.length - 1)
  assert.ok(open.every((g) => g.id !== 'crossroads'))
  assert.equal(open[0].suits, 1)
  assert.ok(G.build(game, 1, 'crossroads'), 'a taken ground falls back to the favourite')
  assert.deepEqual([...G.standing(game, 0).values()].map((g) => g.id), ['crossroads', open[0].id])
})

test('every wonder fits every ground, clear of cities, nameplates and panels', () => {
  // City paintings as [left, right, top, bottom] in percent of the map.
  const cities = [
    [[36, 70, 18, 54], [14, 29, 10, 29], [69, 88, 9, 29], [2, 33, 40, 65], [82, 98, 36, 55], [46, 70, 65, 88]],
    [[33, 68, 9, 46], [13, 28, 8, 26], [71, 93, 6, 24], [5, 27, 39, 62], [77, 99, 37, 61], [40, 72, 62, 92]],
    [[28, 70, 15, 57], [11, 32, 9, 28], [67, 94, 4, 32], [6, 31, 35, 62], [75, 99, 32, 56], [42, 70, 63, 88]],
  ]
  // Fixed panels at 1440x900, in the same units.
  const panels = [
    [1.8, 19.1, 2.7, 7.7],
    [32.5, 67.5, 2.7, 7.7],
    [75, 98.2, 2.7, 7.7],
    [1.8, 27.4, 65.4, 97],
    [77.3, 93.7, 75.5, 82.9],
    [78.6, 98.2, 86, 97],
    [95.1, 98.2, 62, 82],
  ]
  const apart = (a, b) => a[1] <= b[0] || b[1] <= a[0] || a[3] <= b[2] || b[3] <= a[2]
  const clashes = []
  G.maps.forEach((map, region) => {
    // City paintings fade out near the edge of their box.
    const land = cities[region].map(([l, r, t, b]) => [l + 2, r - 2, t + 2, b - 2])
    const plates = map.sites.map(([x, y]) => [x - 6.8, x + 6.8, y - 2.6, y + 2.6])
    // How far the paint of each kind reaches from its ground, in its own width.
    const crown = [0.9, 0.845, 0.83][region]
    const boxes = map.grounds.flatMap((ground) =>
      [0.41, 0.46, 0.34].map((half, type) => {
        const { at, name, footprint } = ground
        const wide = W.span(ground, type)
        assert.ok(wide * W.plinths.wonders[type][1] <= footprint + 0.005, name)
        const tall = (wide * 1440) / 828
        return { name, box: [at[0] - half * wide, at[0] + half * wide, at[1] - crown * tall, at[1] + 0.08 * tall] }
      }),
    )
    for (const { name, box } of boxes) {
      for (const [kind, list] of Object.entries({ city: land, plate: plates, panel: panels }))
        list.forEach((other, n) => apart(box, other) || clashes.push(`${name} meets ${kind} ${n}`))
      for (const other of boxes)
        if (other.name !== name && !apart(box, other.box)) clashes.push(name + ' meets ' + other.name)
    }
  })
  assert.deepEqual(clashes, [])
})

test('the button, the map and the table agree on what is rising and what comes next', () => {
  const { game, win } = realm(100)
  assert.match(W.craft(game, 0), /data-act="site" data-id="0"[^]*Ready to build/)
  G.build(game, 0)
  win()
  game.shown[0] = 1
  assert.match(W.craft(game, 0), /data-act="build"[^]*2 tasks to go/)
  assert.match(W.landmarks(game, 0), /High Meadow · Under construction · 2 finished tasks to go/)
  let table = P.buildPanel({ game })[1]
  assert.match(table, /2 finished tasks to go/)
  assert.match(table, /After the Observatory/)
  assert.doesNotMatch(table, /data-act="site"(?![^>]*disabled)/, 'nothing else can start here')
  win(2)
  G.settle(game)
  assert.match(W.craft(game, 0), /Guildhall<small>25 gold to go/)
  table = P.buildPanel({ game })[1]
  assert.match(table, /Rises again in the Golden Age/)
  assert.match(W.gives(game, 0), /5 extra gold/)
})
