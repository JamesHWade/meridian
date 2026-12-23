import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import * as G from './public/game.mjs'
import { sea as seaData } from './public/world.mjs'
import { site, buildings, land, sheetOf } from './public/cities.mjs'
import { scenery, plots } from './public/square.mjs'
import { backdropFor } from './public/town-life.mjs'
import { goods, wareCell, speakerCell } from './public/town.mjs'
import { islandPanel } from './public/sea.mjs'
import { islands } from './public/voyage.mjs'
import { decrees } from './public/decrees.mjs'
import * as R from './public/realm.mjs'
import * as P from './public/panels.mjs'
import { button, esc } from './public/dom.mjs'

const artDir = path.resolve('public/art')
const publicDir = path.resolve('public')

test('every WebP asset in public/art is used by the game and all referenced art files exist', () => {
  const files = fs.readdirSync(artDir).filter((f) => f.endsWith('.webp')).sort()
  assert.ok(files.length >= 42, `Expected at least 42 WebP assets, found ${files.length}`)

  const sources = fs
    .readdirSync(publicDir)
    .filter((f) => f.endsWith('.mjs') || f.endsWith('.css') || f.endsWith('.html'))
    .map((f) => fs.readFileSync(path.join(publicDir, f), 'utf8'))
    .join('\n')

  // Direct art/*.webp references in source must exist on disk.
  const directRefs = [...sources.matchAll(/art\/([a-z0-9-]+\.webp)/g)].map((m) => m[1])
  for (const ref of directRefs) {
    assert.ok(files.includes(ref), `Referenced asset art/${ref} does not exist`)
  }

  // Dynamic asset families resolved at runtime:
  const dynamicUsed = new Set([
    ...G.maps.map((m) => `${m.art}.webp`),
    ...G.maps.map((m, region) => `${land(region)}.webp`),
    ...G.maps
      .flatMap((m) => m.cities)
      .map((id) => sheetOf(site({ pins: G.maps.map((m) => m.cities) }, id))?.slice(4)),
    `${seaData.art}.webp`,
    ...['town', 'skyport', 'citadel', 'lemon', 'blossom', 'harbor'].map((s) => `${s}.webp`),
    ...['crownlands', 'skyreach', 'coast', 'blossom', 'citadel', 'harbor'].flatMap((r) => [
      `clearing-${r}.webp`,
      `village-${r}.webp`,
    ]),
    ...islands.map((_, n) => `isle-${n}.webp`),
    ...Object.values(decrees).map((d) => `${d.advisor}.webp`),
    'guild.webp',
    'spires.webp',
    'wards.webp',
    'cargo.webp',
    'cottages.webp',
    'terraces.webp',
    'towers.webp',
    'props.webp',
    'wonders.webp',
    'wonders-reach.webp',
    'wonders-coast.webp',
    'works.webp',
    'warden.webp',
    'architect.webp',
    'courier.webp',
    'chronicler.webp',
    'harbormaster.webp',
    'fox-wager.webp',
  ])

  const referenced = new Set([...directRefs, ...dynamicUsed])
  for (const file of files) {
    assert.ok(referenced.has(file), `Unused WebP asset in public/art: ${file}`)
    const stat = fs.statSync(path.join(artDir, file))
    assert.ok(stat.size > 10000, `Asset ${file} looks unexpectedly tiny (${stat.size} bytes)`)
  }
})

test('all six Crownlands cities use distinct town squares, biome-matched early backdrops, and regional growth sheets', () => {
  const game = { pins: G.maps.map((m) => m.cities), region: 0, history: [] }
  const scenes = G.maps[0].cities.map((id) => scenery(site(game, id)))
  assert.deepEqual(new Set(scenes), new Set(['town', 'skyport', 'citadel', 'lemon', 'blossom', 'harbor']))
  const clearings = new Set(G.maps[0].cities.map((id) => backdropFor(site(game, id), 0)))
  const villages = new Set(G.maps[0].cities.map((id) => backdropFor(site(game, id), 5)))
  assert.equal(clearings.size, 6, 'all 6 themes have distinct clearing backdrops')
  assert.equal(villages.size, 6, 'all 6 themes have distinct village backdrops')

  for (const id of game.pins.flat()) {
    const place = site(game, id)
    assert.ok(['town', 'skyport', 'citadel', 'lemon', 'blossom', 'harbor'].includes(scenery(place)))
    for (const n of [0, 1, 3, 12, 24, 36]) {
      const bg = `${backdropFor(place, n)}.webp`
      assert.ok(fs.existsSync(path.join(artDir, bg)), `Stage backdrop missing: ${bg}`)
    }
    const own = `art/${G.maps[place.region].art}-${place.slot}.webp`
    for (const n of [1, 3, 12, 24]) assert.ok(buildings(place, n).includes(own), `${id} at ${n}`)

    const early = plots(place, 2)
    assert.equal(early[0].sheet, 'cottages')
    const mature = plots(place, 28)
    assert.equal(mature.find((b) => b.at === 18).sheet, 'terraces')
    assert.equal(mature.find((b) => b.at === 24).sheet, 'towers')
  }
})

test('Veiled Sea islands, council advisors, errands, wares, townsfolk, and wonders wire new art', () => {
  const game = {
    turn: 1,
    gold: 500,
    region: 1,
    pins: G.maps.map((m) => m.cities),
    built: [],
    history: islands.slice(1).map((_, i) => ({
      kind: 'discovery',
      island: i + 1,
      turn: 1,
      sailed: 2,
      gold: 5,
    })),
  }

  // Every Veiled Sea island renders its bespoke postcard painting.
  for (let n = 0; n < islands.length; n++) {
    const [, body] = islandPanel(game, n, button)
    assert.ok(body.includes(`art/isle-${n}.webp`), `Island ${n} missing bespoke postcard`)
  }

  // All 6 decrees have unique painted advisor portraits and render on the Council panel.
  const offers = Object.entries(decrees).map(([id, d]) => ({ id, ...d, why: 'Test counsel' }))
  assert.equal(new Set(offers.map((d) => d.advisor)).size, 6)
  const [, councilBody] = P.councilPanel({
    game,
    dawn: null,
    survey: null,
    offers: offers.slice(0, 3),
    crest: () => '',
    projectName: (id) => id,
  })
  assert.ok(councilBody.includes('art/council-hall.webp'))
  for (const d of offers.slice(0, 3)) {
    assert.ok(councilBody.includes(`art/${d.advisor}.webp`))
  }

  // Errands use illustrated art badges.
  for (const kind of ['quiet', 'loose', 'unsent', 'beacon', 'idle', 'behind']) {
    const html = R.errandBadge(kind, false)
    assert.ok(html.includes('artSeal'))
    assert.ok(html.includes('background-position:'))
  }

  // Wares and townsfolk resolve valid cells 0..5.
  for (const id of ['parallax', 'crucible', 'deputy', 'rill', 'graft', 'mystery-repo']) {
    const cell = wareCell(goods(id))
    assert.ok(cell >= 0 && cell <= 5)
  }
  const place = site(game, 'crucible')
  for (const action of ['sell', 'hammer', 'carry', 'walk', 'idle']) {
    const cell = speakerCell({ action, variant: 3 }, place)
    assert.ok(cell >= 0 && cell <= 5)
  }

  // Regional wonders class and Golden Age banner.
  const [, reachBuild] = P.buildPanel({ game })
  assert.ok(reachBuild.includes('region1'))
  assert.ok(reachBuild.includes('art/architect.webp'))
  assert.ok(!reachBuild.includes('art/golden-age.webp'))

  game.built = [0, 1, 2, 3, 4, 5, 6, 7, 8]
  G.record(game, 'age', 'The Golden Age began', { age: 2 })
  const [, goldenBuild] = P.buildPanel({ game })
  assert.ok(goldenBuild.includes('art/golden-age.webp'))
})
