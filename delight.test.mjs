import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { site, buildings } from './public/cities.mjs'
import {
  buyCommission,
  cityProfile,
  COMMISSIONS,
  customizeCity,
  driftBottle,
  hasCommission,
  hasSouvenir,
  isFestivalActive,
  PLAZA_SPOTS,
  propSpot,
  souvenirForIsland,
  unlockedSouvenirs,
} from './public/delight.mjs'
import {
  backdropFor,
  councilVisitors,
  createTownLife,
  ERAS,
  eraFor,
  eraFraming,
  resolveMood,
  resolveWeather,
  VIEWPOINTS,
} from './public/town-life.mjs'
import { paint, plots, voyageFrame } from './public/square.mjs'
import { goods } from './public/town.mjs'
import { person, cat, swan, pigeon, campfire, emoteBubble } from './public/townsfolk.mjs'
import { inWaterZone } from './public/world-toys.mjs'
import { chartPanel, islandPanel } from './public/sea.mjs'
import { button } from './public/dom.mjs'

function mockCanvas() {
  const ops = []
  return {
    ops,
    save() { ops.push('save') },
    restore() { ops.push('restore') },
    translate() {},
    scale() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    clip() {},
    fill() { ops.push('fill') },
    stroke() { ops.push('stroke') },
    fillRect() { ops.push('fillRect') },
    strokeRect() {},
    fillText() {},
    setLineDash() {},
    drawImage() { ops.push('drawImage') },
    createLinearGradient() {
      return { addColorStop() {} }
    },
    createRadialGradient() {
      return { addColorStop() {} }
    },
  }
}

test('Veiled Sea discoveries unlock keepsake souvenirs and appear on island postcards', () => {
  const game = G.initial({ projects: [{ id: 'parallax', name: 'Parallax' }], tasks: [] })
  assert.deepEqual(unlockedSouvenirs(game), [])
  assert.equal(hasSouvenir(game, 'rain'), false)

  game.history.push(
    { kind: 'discovery', island: 1, turn: 1, sailed: 2, gold: 15, time: 1000, title: 'Discovered Rainfall Arch' },
    { kind: 'discovery', island: 3, turn: 2, sailed: 3, gold: 25, time: 2000, title: 'Discovered Starglass' },
  )
  assert.deepEqual(
    unlockedSouvenirs(game).map((s) => s.id),
    ['rain', 'stars'],
  )
  assert.equal(hasSouvenir(game, 'rain'), true)
  assert.equal(hasSouvenir(game, 'stars'), true)
  assert.equal(hasSouvenir(game, 'solstice'), false)
  assert.equal(souvenirForIsland(1).id, 'rain')

  const [, body] = islandPanel(game, 1, button)
  assert.match(body, /Keepsake unlocked · Rainfall Arch Keepsake/)
  const [, lockedBody] = islandPanel(game, 4, button)
  assert.match(lockedBody, /Island keepsake · Bloomwake Lantern/)

  const chart = chartPanel(game, button)
  assert.match(chart, /keepsakeShelf/)
  assert.match(chart, /2 \/ 6 collected/)
  assert.match(chart, /Gentle Rain/)
  assert.match(chart, /Starlight Night/)
})

test('civic commissions spend real gold once, host one-turn festivals, and survive save migration', () => {
  const game = G.initial({ projects: [{ id: 'parallax', name: 'Parallax' }], tasks: [] })
  game.gold = 100
  assert.equal(buyCommission(game, 'parallax', 'benches', 'Parallax'), true)
  assert.equal(game.gold, 88)
  assert.equal(hasCommission(game, 'parallax', 'benches'), true)
  assert.equal(buyCommission(game, 'parallax', 'benches', 'Parallax'), false, 'cannot buy same prop twice')
  assert.equal(game.history[0].kind, 'commission')

  assert.equal(isFestivalActive(game, 'parallax', 5), false)
  assert.equal(buyCommission(game, 'parallax', 'festival', 'Parallax'), true)
  assert.equal(isFestivalActive(game, 'parallax', 5), true)
  game.turn = 2
  assert.equal(isFestivalActive(game, 'parallax', 5), false, 'one-turn festival expires next turn')
  assert.equal(isFestivalActive(game, 'parallax', 36), true, '36+ city is always festive')

  customizeCity(game, 'parallax', {
    motto: 'Measure twice, ship once',
    ware: 'Porcelain',
    sigil: 'compass',
    color: '#2f6a4f',
    mood: 'morning',
    weather: 'clear',
  })
  // Locked souvenir moods/weathers are refused until discovered.
  customizeCity(game, 'parallax', { mood: 'night', weather: 'rain' })
  const profile = cityProfile(game, 'parallax')
  assert.equal(profile.mood, 'morning')
  assert.equal(profile.weather, 'clear')
  assert.equal(profile.motto, 'Measure twice, ship once')
  assert.equal(goods('parallax', game), 'Porcelain')

  assert.equal(buyCommission(game, 'parallax', 'trees', 'Parallax'), true)
  assert.equal(buyCommission(game, 'parallax', 'sundial', 'Parallax'), true)
  assert.equal(buyCommission(game, 'parallax', 'gazebo', 'Parallax'), true)
  assert.equal(hasCommission(game, 'parallax', 'gazebo'), true)

  // Spatial plaza arrangement moves props, swaps cleanly on collision, and survives migration.
  assert.equal(propSpot(cityProfile(game, 'parallax'), 'cat').id, 'west-quay')
  customizeCity(game, 'parallax', { layout: { cat: 'east-plaza' } })
  assert.equal(propSpot(cityProfile(game, 'parallax'), 'cat').id, 'east-plaza')
  assert.equal(propSpot(cityProfile(game, 'parallax'), 'gazebo').id, 'west-quay', 'swapped cleanly with displaced prop')

  const migrated = G.migrate(structuredClone(game))
  assert.deepEqual(cityProfile(migrated, 'parallax'), cityProfile(game, 'parallax'))
  assert.ok(COMMISSIONS.every((c) => c.cost > 0))
  assert.equal(PLAZA_SPOTS.length, 8)
})

test('driftBottle surfaces Chronicle memories and degrades cleanly on a fresh save', () => {
  const fresh = G.initial({ projects: [], tasks: [] })
  const emptyBottle = driftBottle(fresh)
  assert.match(emptyBottle.kicker, /Unwritten/)

  fresh.history.push({
    kind: 'complete',
    project: 'parallax',
    title: 'Ship living cities',
    turn: 4,
    time: Date.UTC(2026, 5, 1),
  })
  const mem = driftBottle(fresh, (id) => (id === 'parallax' ? 'Parallax' : id), 0)
  assert.equal(mem.title, 'Ship living cities')
  assert.match(mem.note, /Parallax/)
  assert.equal(mem.project, 'parallax')
})

test('stage backdrops, eras, framing, mood, and council visitors adapt across development stages', () => {
  const game = { pins: G.maps.map((m) => m.cities), history: [] }
  const expected = {
    parallax: 'crownlands',
    graft: 'skyreach',
    deputy: 'citadel',
    dsprrr: 'coast',
    crucible: 'blossom',
    dowbench: 'harbor',
  }
  for (const [cityId, family] of Object.entries(expected)) {
    const place = site(game, cityId)
    assert.equal(backdropFor(place, 0), `clearing-${family}`)
    assert.equal(backdropFor(place, 2), `clearing-${family}`)
    assert.equal(backdropFor(place, 3), `village-${family}`)
    assert.equal(backdropFor(place, 11), `village-${family}`)
    assert.ok(!backdropFor(place, 12).startsWith('village-'))
  }
  assert.deepEqual([0, 1, 3, 12, 24, 36].map((n) => eraFor(n).id), [
    'open',
    'camp',
    'village',
    'town',
    'city',
    'festival',
  ])
  assert.ok(eraFraming(1).zoom > eraFraming(24).zoom)
  assert.equal(resolveMood({ mood: 'auto', festival: true }), 'night')
  assert.equal(resolveMood({ mood: 'auto', focusing: true }), 'golden')
  assert.equal(resolveWeather({ weather: 'season', season: 3 }), 'winter')

  const mistVisitors = councilVisitors({ n: 8, upkeepStage: 'misted', envoys: [{ id: 't1', yours: true }] })
  assert.deepEqual(
    mistVisitors.map((v) => v.who),
    ['wren', 'maud'],
  )
  const openVisitors = councilVisitors({ n: 0 })
  assert.equal(openVisitors[0].who, 'tolliver')
})

test('living town actors, all townsfolk poses, wildlife, and stage-aware paint render cleanly', () => {
  const ctx = mockCanvas()
  for (const action of ['walk', 'carry', 'hammer', 'idle', 'sell', 'wave', 'sit', 'cheer', 'lantern', 'play', 'sketch']) {
    person(ctx, { x: 100, y: 200, action, time: 1.5, variant: 2, umbrella: action === 'walk' })
  }
  for (const kind of ['heart', 'note', 'chat', 'sparkle', 'wish']) {
    emoteBubble(ctx, { x: 120, y: 150, kind, alpha: 0.9, time: 1.2 })
  }
  cat(ctx, { x: 300, y: 600, time: 2, petted: 0.8 })
  swan(ctx, { x: 500, y: 780, time: 2, facing: 1 })
  pigeon(ctx, { x: 750, y: 500, time: 2, flying: false })
  pigeon(ctx, { x: 750, y: 500, time: 2, flying: true, lift: 40 })
  campfire(ctx, { x: 836, y: 492, time: 2, stoked: 0.9, night: true })
  assert.ok(ctx.ops.length > 50)

  const life = createTownLife()
  life.petCat(1)
  life.stokeFire(1)
  life.ringBell(1)
  life.tossCoin(1)
  life.chimeSundial(1)
  life.burstPetals(642, 468, 1)
  life.splashWater(600, 780, 1)
  life.releaseLantern(800, 300, 1)
  life.wavePerson(2, 500, 500, 1)
  life.celebrate(1)
  life.step(0.1, 1.1)
  assert.ok(life.isCatPetted(1.1) > 0)
  assert.ok(life.isBellRinging(1.1) > 0)
  assert.ok(life.isSundialChiming(1.1) > 0)
  assert.ok(life.pigeons.every((p) => p.flying))
  assert.ok(life.lanterns.length >= 4)
  assert.equal(life.petals.length, 12)

  // Hover reactivity: water wakes & cat tail excitement.
  const wakesBefore = life.ripples.length
  life.hover(368, 630, 5, { n: 24, profile: { props: ['cat'], layout: {} } })
  assert.equal(life.isCatExcited(5.2), true)
  life.hover(500, 760, 5.2, { n: 24, profile: { props: [], layout: {} } })
  assert.equal(life.ripples.length, wakesBefore + 1)

  const game = { pins: G.maps.map((m) => m.cities), history: [], built: [0, 1, 2] }
  const place = site(game, 'parallax')
  for (const n of [0, 1, 5, 14, 26, 40]) {
    const model = { id: 'parallax', place, n, land: plots(place, n), routes: [] }
    const env = {
      n,
      place,
      name: 'Parallax',
      season: n % 4,
      upkeepStage: n === 5 ? 'misted' : 'lit',
      festival: n >= 36,
      mood: n >= 36 ? 'night' : 'auto',
      weather: n === 14 ? 'rain' : 'season',
      profile: {
        props: ['benches', 'trees', 'lamps', 'cat', 'sundial', 'swans', 'musician', 'monument', 'gazebo'],
        color: '#286093',
        motto: '',
        ware: '',
        layout: {},
      },
      errands: [{ id: 'e1', kind: 'loose', title: 'Commit changes', hint: '2 days' }],
      envoys: [{ id: 't1', yours: true }],
      pennants: [{ id: 'p1', title: 'First Arc' }],
      openTasks: [{ id: 't2', title: 'Next step' }],
      regionWonders: [0, 1, 2],
      souvenirs: ['rain', 'shells', 'hearth'],
      arranging: n === 14 ? 'cat' : null,
    }
    life.step(0.5, 6 + n, env, voyageFrame(10), true, null)
    const res = paint(mockCanvas(), {}, model, 6 + n, voyageFrame(10), null, 1, [], env, life)
    assert.ok(Array.isArray(res.crowd))
    assert.ok(Array.isArray(res.hits))
    assert.ok(res.hits.length > 0, `Stage n=${n} should expose interactive hotspots`)
    if (n === 14) {
      assert.ok(res.crowd.some((p) => p.umbrella), 'walking villagers open umbrellas in rain')
      assert.equal(res.hits.filter((h) => h.kind === 'spot').length, PLAZA_SPOTS.length)
      assert.ok(res.hits.some((h) => h.kind === 'scrapbook'))
      assert.ok(res.hits.some((h) => h.kind === 'trees'))
      assert.ok(res.hits.some((h) => h.kind === 'sundial'))
      assert.ok(res.hits.some((h) => h.kind === 'gazebo'))
    }
  }
})

test('hosted Lantern Night lights up early-stage cities on the world map without changing default renders', () => {
  const game = { pins: G.maps.map((m) => m.cities), history: [] }
  const place = site(game, 'parallax')
  assert.doesNotMatch(buildings(place, 5), /skyLight/)
  assert.match(buildings(place, 5, 5, 0, { festival: true }), /skyLight/)
  assert.match(buildings(place, 5, 5, 0, { festival: true }), /lamplight/)
})

test('world-toys accurately identifies water zones on the region maps', () => {
  assert.equal(inWaterZone(0, 0.67, 0.82), true, 'Crownlands inner bay is water')
  assert.equal(inWaterZone(0, 0.2, 0.2), false, 'Crownlands alpine peak is land')
})

test('city camera viewpoints and era lenses have distinct, clear names', () => {
  assert.deepEqual(
    VIEWPOINTS.map((v) => v.name),
    ['Overview', 'Terrace', 'Harbor'],
  )
  const eraNames = new Set(ERAS.map((e) => e.name.toLowerCase()))
  for (const vp of VIEWPOINTS) {
    assert.ok(!eraNames.has(vp.name.toLowerCase()), `Viewpoint "${vp.name}" must not collide with era names`)
  }
})
