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
  collectStageDrawables,
  createTownLife,
  ERAS,
  eraFor,
  eraFraming,
  resolveMood,
  resolveWeather,
  VIEWPOINTS,
} from './public/town-life.mjs'
import { paint, plots, voyageFrame } from './public/square.mjs'
import { freightFor, goods } from './public/town.mjs'
import { marketFrame } from './public/quay.mjs'
import { residentCount, person, pigeon, campfire, emoteBubble } from './public/townsfolk.mjs'
import { inWaterZone, siegeLiftFX, unlockSparks } from './public/world-toys.mjs'
import { chartPanel, islandPanel, ocean } from './public/sea.mjs'
import * as W from './public/wonders.mjs'
import { islands } from './public/voyage.mjs'
import { button } from './public/dom.mjs'
import { pins } from './fixtures.mjs'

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
  const game = G.initial({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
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
  const game = G.initial({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
  game.gold = 100
  assert.equal(buyCommission(game, 'tidepool', 'benches', 'Tidepool'), true)
  assert.equal(game.gold, 88)
  assert.equal(hasCommission(game, 'tidepool', 'benches'), true)
  assert.equal(buyCommission(game, 'tidepool', 'benches', 'Tidepool'), false, 'cannot buy same prop twice')
  assert.equal(game.history[0].kind, 'commission')

  assert.equal(isFestivalActive(game, 'tidepool', 5), false)
  assert.equal(buyCommission(game, 'tidepool', 'festival', 'Tidepool'), true)
  assert.equal(isFestivalActive(game, 'tidepool', 5), true)
  game.turn = 2
  assert.equal(isFestivalActive(game, 'tidepool', 5), false, 'one-turn festival expires next turn')
  assert.equal(isFestivalActive(game, 'tidepool', 36), true, '36+ city is always festive')

  customizeCity(game, 'tidepool', {
    motto: 'Measure twice, ship once',
    ware: 'Porcelain',
    sigil: 'compass',
    color: '#2f6a4f',
    mood: 'morning',
    weather: 'clear',
  })
  // Locked souvenir moods/weathers are refused until discovered.
  customizeCity(game, 'tidepool', { mood: 'night', weather: 'rain' })
  const profile = cityProfile(game, 'tidepool')
  assert.equal(profile.mood, 'morning')
  assert.equal(profile.weather, 'clear')
  assert.equal(profile.motto, 'Measure twice, ship once')
  assert.equal(goods('tidepool', game), 'Porcelain')

  assert.equal(buyCommission(game, 'tidepool', 'trees', 'Tidepool'), true)
  assert.equal(buyCommission(game, 'tidepool', 'sundial', 'Tidepool'), true)
  assert.equal(buyCommission(game, 'tidepool', 'gazebo', 'Tidepool'), true)
  assert.equal(hasCommission(game, 'tidepool', 'gazebo'), true)

  // Spatial plaza arrangement moves props, swaps cleanly on collision, and survives migration.
  assert.equal(propSpot(cityProfile(game, 'tidepool'), 'cat').id, 'west-quay')
  customizeCity(game, 'tidepool', { layout: { cat: 'east-plaza' } })
  assert.equal(propSpot(cityProfile(game, 'tidepool'), 'cat').id, 'east-plaza')
  assert.equal(propSpot(cityProfile(game, 'tidepool'), 'gazebo').id, 'west-quay', 'swapped cleanly with displaced prop')

  const migrated = G.migrate(structuredClone(game))
  assert.deepEqual(cityProfile(migrated, 'tidepool'), cityProfile(game, 'tidepool'))
  assert.ok(COMMISSIONS.every((c) => c.cost > 0))
  assert.equal(PLAZA_SPOTS.length, 8)
})

test('driftBottle surfaces Chronicle memories and degrades cleanly on a fresh save', () => {
  const fresh = G.initial({ projects: [], tasks: [] })
  const emptyBottle = driftBottle(fresh)
  assert.match(emptyBottle.kicker, /Unwritten/)

  fresh.history.push({
    kind: 'complete',
    project: 'tidepool',
    title: 'Ship living cities',
    turn: 4,
    time: Date.UTC(2026, 5, 1),
  })
  const mem = driftBottle(fresh, (id) => (id === 'tidepool' ? 'Tidepool' : id), 0)
  assert.equal(mem.title, 'Ship living cities')
  assert.match(mem.note, /Tidepool/)
  assert.equal(mem.project, 'tidepool')
})

test('stage backdrops, eras, framing, mood, and council visitors adapt across development stages', () => {
  const game = { pins, history: [] }
  const expected = {
    tidepool: 'crownlands',
    moth: 'skyreach',
    foxglove: 'citadel',
    birdsong: 'coast',
    inkwell: 'blossom',
    lanternfish: 'harbor',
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

test('each resident turns with the street, takes a step by distance and plants both feet at rest', () => {
  const ctx = mockCanvas()
  const images = { residents: {} }
  const frame = (variant, action, extra = {}) => {
    const drawn = []
    let facing = 1
    ctx.scale = (x) => { facing *= x }
    ctx.drawImage = (sheet, x, y, w, h) => {
      assert.equal(sheet, images.residents)
      assert.equal(facing, extra.facing ?? 1)
      assert.equal(w, 128)
      assert.equal(h, 128)
      drawn.push([x / w, y / h - 3 * variant])
    }
    person(ctx, images, { variant, action, x: 200, y: 425, ...extra })
    assert.equal(drawn.length, 1)
    return drawn[0]
  }
  for (let variant = 0; variant < residentCount; variant++) {
    const cells = new Set()
    function record(action, extra) {
      const [column, row] = frame(variant, action, extra)
      assert.ok(column >= 0 && column < 11 && row >= 0 && row < 3)
      cells.add(row * 11 + column)
      return [column, row]
    }
    for (const [depth, row] of [[0, 0], [-1, 1], [1, 2]]) {
      for (const action of ['walk', 'carry', 'lantern']) {
        const moving = { depth, walking: true }
        for (const distance of [0, 10, 20]) {
          const pose = record(action, { ...moving, distance })
          assert.equal(pose[1], row)
          assert.deepEqual(frame(variant, action, { ...moving, distance, facing: -1, time: 20 }), pose)
        }
      }
    }
    for (const action of ['idle', 'sit', 'cheer', 'sell', 'sketch', 'lantern', 'play']) record(action, { walking: false })
    for (const action of ['wave', 'hammer']) for (const time of [0, 1]) record(action, { time })
    record('play', { walking: true, distance: 10 })
    assert.equal(cells.size, 33, 'all poses on the sheet are in use')
  }
  assert.deepEqual(frame(0, 'carry', { walking: false, distance: 10 }), [3, 0])
  assert.deepEqual(frame(0, 'walk', { walking: true, distance: -10 }), [1, 0])
  assert.deepEqual(frame(0, 'lantern', { walking: true, distance: -10 }), [6, 0])
})

test('residents carry umbrellas in the hand opposite the lantern', () => {
  const ctx = mockCanvas()
  const images = { residents: {}, 'street-props': {} }
  const umbrellaX = (extra) => {
    const xs = []
    ctx.drawImage = (sheet, _sx, _sy, _sw, _sh, dx, _dy, dw) => {
      if (sheet === images['street-props']) xs.push(dx + dw / 2)
    }
    person(ctx, images, { x: 200, y: 400, height: 48, variant: 0, action: 'lantern', umbrella: true, ...extra })
    assert.equal(xs.length, 1)
    return xs[0]
  }
  assert.ok(umbrellaX({ walking: false }) < 0)
  assert.ok(umbrellaX({ walking: true, depth: 0 }) < 0)
  assert.ok(umbrellaX({ walking: true, depth: -1 }) < 0)
  assert.ok(umbrellaX({ walking: true, depth: 1 }) > 0)
  assert.ok(umbrellaX({ action: 'sit' }) < umbrellaX({ action: 'idle' }))
})

test('the watch lantern shines through the sky tint only at dusk and night', () => {
  const images = { residents: {} }
  const place = site({ pins }, 'tidepool')
  const model = { id: 'tidepool', place, n: 16, land: plots(place, 16), routes: [] }
  const countFlameCores = (mood) => {
    const stops = []
    const c = {
      ...mockCanvas(),
      createRadialGradient() {
        return { addColorStop(_p, color) { stops.push(color) } }
      },
    }
    const env = {
      n: 16, place, name: 'Tidepool', season: 0, upkeepStage: 'misted', festival: false, mood, weather: 'clear',
      profile: { props: [], layout: {} }, scenes: [{ kind: 'watch', id: 'quiet' }],
    }
    paint(c, images, model, 1, voyageFrame(10), null, 1, [], env, { ...createTownLife(), getCrowd: () => [] })
    return stops.filter((s) => s === '#fffaba').length
  }
  for (const mood of ['morning', 'day', 'golden']) assert.equal(countFlameCores(mood), 0, mood)
  for (const mood of ['dusk', 'night']) assert.equal(countFlameCores(mood), 1, mood)
})

test('painted street props follow Craft placements and keep their targets', () => {
  const profile = {
    props: ['trees', 'gazebo', 'cat', 'sundial', 'swans', 'lamps', 'benches', 'musician'],
    layout: { trees: 'east-plaza', gazebo: 'west-plaza', cat: 'east-quay', sundial: 'north-left', musician: 'north-right' },
  }
  const ctx = mockCanvas(), life = createTownLife()
  const images = { residents: {}, 'street-props': {} }
  const tiles = []
  ctx.drawImage = (sheet, x, y) => {
    if (sheet === images['street-props']) tiles.push((y / 192) * 4 + x / 192)
  }
  const draw = (time) => {
    const { ground, lights } = collectStageDrawables({ n: 32, profile }, life, time, 'night')
    const hits = []
    for (const item of ground) item.draw(ctx, images, hits)
    assert.equal(lights.length, 5, 'four street lamps and the hanging lantern')
    return hits
  }
  const hits = draw(0)
  assert.ok(tiles.includes(10) && !tiles.includes(11), 'the cat sleeps in its basket')
  for (const [kind, rise, radius] of [['trees', 34, 36], ['gazebo', 50, 30], ['cat', 8, 30], ['sundial', 24, 32], ['musician', 22, 32]]) {
    const spot = propSpot(profile, kind)
    const { x, y, r } = hits.find((h) => h.kind === kind)
    assert.deepEqual([x, y, r], [spot.x, spot.y - rise, radius])
  }
  assert.equal(hits.filter((h) => h.kind === 'swan' && h.r === 30).length, 2)
  assert.ok(hits.some((h) => h.kind === 'bell' && h.x === 1228 && h.y === 562 && h.r === 38))
  assert.ok(hits.some((h) => h.kind === 'noticeboard' && h.x === 224 && h.y === 492 && h.r === 46))
  life.petCat(1)
  draw(2)
  assert.ok(tiles.includes(11), 'the cat wakes up')
  for (const variant of [0, 1]) {
    person(ctx, images, { x: 100, y: 200, action: 'walk', variant, umbrella: true })
  }
  assert.deepEqual(new Set(tiles), new Set(Array.from({ length: 16 }, (_, i) => i)))
})

test('living town actors, wildlife, and stage-aware paint render cleanly', () => {
  const ctx = mockCanvas()
  for (const kind of ['heart', 'note', 'chat', 'sparkle', 'wish']) {
    emoteBubble(ctx, { x: 120, y: 150, kind, alpha: 0.9, time: 1.2 })
  }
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

  // Hover reactivity: water wakes & waking the cat.
  const wakesBefore = life.ripples.length
  life.hover(368, 630, 5, { n: 24, profile: { props: ['cat'], layout: {} } })
  assert.equal(life.isCatExcited(5.2), true)
  life.hover(500, 760, 5.2, { n: 24, profile: { props: [], layout: {} } })
  assert.equal(life.ripples.length, wakesBefore + 1)

  const game = { pins, history: [], built: [0, 1, 2] }
  const place = site(game, 'tidepool')
  for (const n of [0, 1, 5, 14, 26, 40]) {
    const model = { id: 'tidepool', place, n, land: plots(place, n), routes: [] }
    const env = {
      n,
      place,
      name: 'Tidepool',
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

test('the painter draws one manifest load and keeps the crate selectable through the sale', () => {
  const game = { pins, cities: { moth: { ware: 'Silk' } } }
  const place = site(game, 'tidepool')
  const model = {
    id: 'tidepool', place, n: 9, land: plots(place, 9), routes: [{ from: 'moth', to: 'tidepool' }],
  }
  const images = { cargo: {}, dockhands: {}, 'quay-crew': {}, 'quay-market': {}, wares: {} }
  for (const t of [8, 10, 14, 17.3, 18.5, 19.5, 21]) {
    const trip = voyageFrame(t)
    trip.freight = freightFor(model, game, trip)
    const ctx = mockCanvas()
    const loads = []
    ctx.drawImage = (sheet, x, y) => {
      if (sheet === images.wares) loads.push([x, y])
    }
    const { hits } = paint(ctx, images, model, t, trip, null, 1, [], null, createTownLife())
    assert.deepEqual(loads, t < 20.1 ? [[0, 512]] : [], 'silk stays visible until wrapped')
    const { crate } = marketFrame(trip, true)
    const top = hits.findLast((h) => Math.hypot(h.x - crate.x, h.y - crate.y + 19) < h.r)
    assert.equal(top?.kind, 'freight')
  }
})

test('hosted Lantern Night lights up early-stage cities on the world map without changing default renders', () => {
  const game = { pins, history: [] }
  const place = site(game, 'tidepool')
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

test('2.5D city painter depth-sorts characters, advisors, stalls, gazebo roof, seawall props, swans, ships, and arrange pads', () => {
  const game = { pins, history: [], built: [] }
  const place = site(game, 'tidepool')
  const model = {
    id: 'tidepool',
    place,
    n: 16,
    land: plots(place, 16),
    routes: [{ from: 'tidepool', to: 'inkwell', partner: 'inkwell', kind: 'activity' }],
  }
  const customCrowd = [
    { id: 'behind-ashlar-front', x: 740, y: 420, height: 42, facing: 1, variant: 0, time: 1, action: 'idle' },
    { id: 'inside-gazebo', x: 1014, y: 471, height: 42, facing: 1, variant: 1, time: 1, action: 'sit' },
    { id: 'front-gazebo', x: 1030, y: 492, height: 42, facing: 1, variant: 2, time: 1, action: 'walk' },
    { id: 'behind-stall', x: 316, y: 510, height: 44, facing: 1, variant: 3, time: 1, action: 'walk' },
    { id: 'front-stall', x: 316, y: 580, height: 46, facing: 1, variant: 4, time: 1, action: 'walk' },
  ]
  const life = {
    ...createTownLife(),
    getCrowd: () => customCrowd,
  }
  const env = {
    n: 16,
    place,
    name: 'Tidepool',
    season: 0,
    upkeepStage: 'lit',
    festival: true,
    mood: 'day',
    weather: 'clear',
    profile: {
      props: ['benches', 'trees', 'lamps', 'cat', 'sundial', 'swans', 'musician', 'monument', 'gazebo'],
      color: '#286093',
      motto: '',
      ware: '',
      layout: {},
    },
    errands: [{ id: 'e1', kind: 'loose', title: 'Commit changes', hint: '1 day' }],
    envoys: [],
    pennants: [],
    openTasks: [],
    regionWonders: [],
    souvenirs: ['hearth'],
    arranging: 'cat',
  }
  // At t=10 the merchant ship is moored at the quay (trip.y ≈ 784); swans at t=1.5 sit at y≈761 (behind) and y≈817 (in front).
  const trip = voyageFrame(10)
  const { hits } = paint(mockCanvas(), { props: {}, cargo: {}, guild: {} }, model, 1.5, trip, null, 1, [], env, life)

  const idxOf = (pred, label) => {
    const idx = hits.findIndex(pred)
    assert.ok(idx >= 0, `expected hit for ${label}`)
    return idx
  }

  // Ashlar (y=360) stands behind a foreground villager at y=420.
  const ashlarIdx = idxOf((h) => h.kind === 'advisor' && h.advisor.who === 'ashlar', 'ashlar')
  const frontOfAshlarIdx = idxOf((h) => h.kind === 'person' && h.person.id === 'behind-ashlar-front', 'villager in front of ashlar')
  assert.ok(ashlarIdx < frontOfAshlarIdx, 'Ashlar at far terrace must paint before villagers in front of him')

  // Gazebo roof (gy+10=478) paints AFTER seated insider (y=471) and BEFORE passerby in front (y=492).
  const insideGazeboIdx = idxOf((h) => h.kind === 'person' && h.person.id === 'inside-gazebo', 'inside gazebo')
  const gazeboRoofIdx = idxOf((h) => h.kind === 'gazebo', 'gazebo roof')
  const frontGazeboIdx = idxOf((h) => h.kind === 'person' && h.person.id === 'front-gazebo', 'in front of gazebo')
  assert.ok(insideGazeboIdx < gazeboRoofIdx && gazeboRoofIdx < frontGazeboIdx, 'villagers inside gazebo must shelter under roof while passersby walk in front')

  // Market stall (y=556) paints AFTER villager behind it (y=510) and BEFORE villager in front (y=580).
  const behindStallIdx = idxOf((h) => h.kind === 'person' && h.person.id === 'behind-stall', 'behind stall')
  const leftStallIdx = idxOf((h) => h.kind === 'stall' && h.side === 'left', 'left stall')
  const frontStallIdx = idxOf((h) => h.kind === 'person' && h.person.id === 'front-stall', 'in front of stall')
  assert.ok(behindStallIdx < leftStallIdx && leftStallIdx < frontStallIdx, 'stall must occlude walkers behind it and yield to walkers in front')

  // Foreground seawall props (bell y=596, cat y=604) paint AFTER mid-plaza walkers (y=580).
  const bellIdx = idxOf((h) => h.kind === 'bell', 'bell')
  const catIdx = idxOf((h) => h.kind === 'cat', 'cat')
  assert.ok(frontStallIdx < bellIdx && bellIdx < catIdx, 'foreground seawall bell & cat must paint in front of plaza walkers')

  // Bay swans Y-sort around the merchant ship by waterline y.
  const swanHits = hits.map((h, i) => [h, i]).filter(([h]) => h.kind === 'swan')
  const shipIdx = idxOf((h) => h.kind === 'ship', 'merchant ship')
  assert.equal(swanHits.length, 2)
  assert.ok(swanHits[0][1] < shipIdx && shipIdx < swanHits[1][1], 'far swan paints behind ship; foreground swan paints in front of ship')

  // Airship & Arrange Plaza placement pads paint at the very top of the stack.
  const airshipIdx = idxOf((h) => h.kind === 'airship', 'airship')
  const spotIndices = hits.map((h, i) => (h.kind === 'spot' ? i : -1)).filter((i) => i >= 0)
  assert.equal(spotIndices.length, PLAZA_SPOTS.length)
  assert.ok(shipIdx < airshipIdx, 'airship must paint above ground & bay objects')
  assert.ok(spotIndices[0] > airshipIdx, 'Arrange Plaza pads must paint unobstructed above everything')
  assert.equal(spotIndices.at(-1), hits.length - 1, 'Arrange Plaza pads sit at the very end of hits')

  // Static footprint clearance: Wren clear of right stall (1355), Dabney clear of Dock Crane (990), loose crate clear of Festival Arch (706).
  const wren = councilVisitors({ n: 16, envoys: [{ id: 't1', yours: true }] }).find((v) => v.who === 'wren')
  const dabney = councilVisitors({ n: 16, errands: [{ id: 'e1', kind: 'loose' }] }).find((v) => v.who === 'dabney')
  const looseErrand = hits.find((h) => h.kind === 'errand' && h.errand.kind === 'loose')
  assert.ok(Math.abs(wren.x - 1355) > 100, 'Wren stands clear of the right market stall')
  assert.ok(Math.abs(dabney.x - 990) > 95, 'Dabney stands clear of the Dock Crane')
  assert.ok(Math.abs(looseErrand.x - 706) > 90, 'Loose errand crate stands clear of the Festival Banner Arch')
})

test('world map wonders depth-sort by y and Veiled Sea drift bottle avoids overlapping islands', () => {
  const game = G.initial({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
  game.built = [2, 0]
  game.grounds = { 2: 'harborhead', 0: 'snowmeadow' } // y = 64.8 (south) vs y = 18.6 (north)
  const html = W.landmarks(game, 0)
  const zNorth = +html.match(/data-key="wonder-0"[^>]*z-index:(\d+)/)[1]
  const zSouth = +html.match(/data-key="wonder-2"[^>]*z-index:(\d+)/)[1]
  assert.ok(zSouth > zNorth, `southern wonder z-index (${zSouth}) should exceed northern (${zNorth})`)

  // Veiled Sea drift bottle always spawns clear of every island marker.
  const seaHtml = ocean(game, button)
  const m = seaHtml.match(/data-key="drift-bottle" style="left:([\d.]+)%;top:([\d.]+)%"/)
  assert.ok(m, 'drift bottle markup present')
  const [bx, by] = [+m[1], +m[2]]
  for (let n = 0; n < islands.length; n++) {
    const p = islands[n]
    const my = n === 0 ? 58 : p.y
    assert.ok(Math.hypot(bx - p.x, by - my) > 8, `drift bottle (${bx},${by}) must stay clear of island ${n} (${p.x},${my})`)
  }
})

test('focus session presets persist cleanly through migration and reject invalid durations', () => {
  assert.deepEqual(G.FOCUS_PRESETS, [15, 25, 45])
  const game = G.initial({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
  assert.equal(G.focusMinutes(game), 25)

  game.focusMin = 45
  assert.equal(G.focusMinutes(game), 45)
  const kept = G.migrate(structuredClone(game))
  assert.equal(kept.focusMin, 45)
  assert.equal(G.focusMinutes(kept), 45)

  const invalid = G.migrate({ ...structuredClone(game), focusMin: 99 })
  assert.equal(invalid.focusMin, undefined)
  assert.equal(G.focusMinutes(invalid), 25)
})

test('town painter renders harbor star pennant, defense embers, and hover halos, and world-toys FX degrade safely without DOM', () => {
  const game = { pins, history: [], built: [] }
  const place = site(game, 'tidepool')
  const model = { id: 'tidepool', place, n: 12, land: plots(place, 12), routes: [] }
  const life = createTownLife()
  const env = {
    n: 12,
    place,
    name: 'Tidepool',
    season: 0,
    upkeepStage: 'lit',
    posture: { state: 'besieged', tier: 4, label: 'Under siege' },
    standing: { stars: 42, downloadsMonth: 1200, contributors: 3, rank: 'Renowned Capital' },
    festival: false,
    mood: 'day',
    weather: 'clear',
    profile: { props: [], color: '#286093', motto: '', ware: '', layout: {} },
    errands: [],
    envoys: [],
    pennants: [],
    openTasks: [],
    regionWonders: [],
    souvenirs: [],
    arranging: null,
  }
  const hovered = { kind: 'bell', x: 1228, y: 598, r: 38 }
  const ctx = mockCanvas()
  const { hits } = paint(ctx, {}, model, 2.5, voyageFrame(10), null, 1, [], env, life, hovered)
  assert.ok(hits.some((h) => h.kind === 'harborStar'), 'expected clickable harborStar standing pennant on the quay')
  assert.ok(ctx.ops.length > 30)

  // Strained posture storm wisps also render cleanly.
  const strainedEnv = { ...env, posture: { state: 'strained', tier: 2, label: 'Walls strained' } }
  assert.doesNotThrow(() => paint(mockCanvas(), {}, model, 3.0, voyageFrame(10), null, 1, [], strainedEnv, life, { kind: 'plot', plot: model.land[0] }))

  // World-toys FX functions degrade cleanly when no DOM stage is available.
  assert.doesNotThrow(() => unlockSparks(null, [20, 30], [[50, 40]]))
  assert.equal(inWaterZone('athenaeum', 0.22, 0.515), true, 'Athenaeum water rectangle center hits water')
  assert.equal(inWaterZone('athenaeum', 0.1, 0.2), false, 'Athenaeum dry lawn misses water')
  assert.doesNotThrow(() => siegeLiftFX(null, [20, 30]))
})

test('the deck, working residents and their supplies all select the same work in paint order', () => {
  const place = site({ pins }, 'tidepool')
  const model = { place, n: 28, land: plots(place, 28), routes: [] }
  const scenes = [{ kind: 'repair', id: 'ci' }, { kind: 'build', id: 'agent' }]
  const env = { n: 28, place, profile: { props: [] }, scenes, mood: 'day', weather: 'clear' }
  const life = createTownLife()
  const frame = (time) => paint(mockCanvas(), { cargo: {} }, model, time, voyageFrame(10), null, 1, [], env, life)
  const { hits, crowd } = frame(1)
  for (const scene of scenes) {
    const group = hits.filter((h) => h.work === scene)
    assert.deepEqual(group.map((h) => h.kind), ['work', 'person', 'person'])
    assert.equal(group[1].person.action, 'hammer')
    assert.ok(!crowd.includes(group[1].person), 'workers do not join unrelated chatter')
  }
  env.scenes = [{ kind: 'watch', id: 'quiet' }]
  const keeper = frame(1).hits.find((h) => h.work)
  assert.equal(keeper.person.action, 'lantern')
  assert.equal(keeper.x, frame(1).hits.find((h) => h.work).x)
  assert.ok(frame(5).hits.find((h) => h.work).x > keeper.x)
  env.scenes = []
  assert.ok(!frame(1).hits.some((h) => h.work), 'clearing work also removes targets while paused')
})
