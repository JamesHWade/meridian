import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import * as G from './public/game.mjs'
import { sea as seaData } from './public/world.mjs'
import { CALLINGS } from './public/calling.mjs'
import { FOLLIES } from './public/follies.mjs'
import { foot } from './public/town-sites.mjs'
import { site, buildings, land, lightSheetOf, sheetOf } from './public/cities.mjs'
import { scenery, plots } from './public/square.mjs'
import { backdropFor } from './public/town-life.mjs'
import { residentCount, residentPortrait } from './public/townsfolk.mjs'
import { goods, wareCell } from './public/town.mjs'
import { islandPanel } from './public/sea.mjs'
import { islands } from './public/voyage.mjs'
import { decrees } from './public/decrees.mjs'
import * as R from './public/realm.mjs'
import * as P from './public/panels.mjs'
import { button, esc } from './public/dom.mjs'
import { pins } from './fixtures.mjs'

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
    ...G.maps.flatMap((m) => [m.districtSheet, m.follySheet].flatMap((sheet) => [`${sheet}.webp`, `${sheet}-lights.webp`])),
    ...pins.flat().flatMap((id) => [sheetOf, lightSheetOf].map((sheet) => sheet(site({ pins }, id))?.slice(4))),
    'follies-wheel-lights.webp',
    `${seaData.art}.webp`,
    ...['town', 'skyport', 'citadel', 'lemon', 'blossom', 'harbor'].map((s) => `${s}.webp`),
    ...['crownlands', 'skyreach', 'coast', 'blossom', 'citadel', 'harbor'].flatMap((r) => [
      `clearing-${r}.webp`,
      `village-${r}.webp`,
    ]),
    ...islands.flatMap((_, n) => [`isle-${n}.webp`, `isle-${n}-lights.webp`]),
    ...Object.values(decrees).map((d) => `${d.advisor}.webp`),
    'guild.webp',
    'spires.webp',
    'wards.webp',
    'cargo.webp',
    'dockhands.webp',
    'quay-market.webp',
    'quay-crew.webp',
    'cottages.webp',
    'terraces.webp',
    'towers.webp',
    'props.webp',
    'residents.webp',
    'street-props.webp',
    'square-props.webp',
    'flags.webp',
    'advisors.webp',
    'wonders.webp',
    'wonders-lights.webp',
    'wonders-reach.webp',
    'wonders-reach-lights.webp',
    'wonders-coast.webp',
    'wonders-coast-lights.webp',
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
    // A sheet of lights is mostly empty.
    assert.ok(stat.size > (file.endsWith('-lights.webp') ? 5000 : 10000), `Asset ${file} looks unexpectedly tiny (${stat.size} bytes)`)
  }
})

test('all six Crownlands cities use distinct town squares, biome-matched early backdrops, and regional growth sheets', () => {
  const game = { pins, region: 0, history: [] }
  const scenes = pins[0].map((id) => scenery(site(game, id)))
  assert.deepEqual(new Set(scenes), new Set(['town', 'skyport', 'citadel', 'lemon', 'blossom', 'harbor']))
  const clearings = new Set(pins[0].map((id) => backdropFor(site(game, id), 0)))
  const villages = new Set(pins[0].map((id) => backdropFor(site(game, id), 5)))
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

test('Veiled Sea islands, council advisors, errands, wares, and wonders wire new art', () => {
  const game = {
    turn: 1,
    gold: 500,
    region: 1,
    pins,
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

  // Wares resolve valid cells 0..5.
  for (const id of [...pins.flat(), 'mystery-repo']) {
    const cell = wareCell(goods(id, { pins }))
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

test('realm maps and badges use every tier, watchport and seal at their painted sizes', async () => {
  const { realms } = await import('./public/world.mjs')
  const { realmMap, siteBadge, portSeal } = await import('./public/realm-map.mjs')
  const { ESTATE_STAGES } = await import('./public/athenaeum.mjs')
  const { EMBASSY_TIERS } = await import('./public/foreign.mjs')
  const { chartPanel } = await import('./public/sea.mjs')
  const game = G.initial({ projects: [], tasks: [] })
  game.portSeals.push({ name: 'Reef' })
  const chart = chartPanel(game, button)
  assert.ok(chart.includes(portSeal()))
  const dir = path.join(artDir, 'realms')
  let html = chart
  for (const [key, stages] of [['foreign', EMBASSY_TIERS], ['athenaeum', ESTATE_STAGES]]) {
    const realm = realms[key]
    const entries = stages.map(({ name, tier }) => ({ name: '<port>', stage: name, tier }))
    const map = realmMap(key, [...entries, ...entries])
    assert.equal(map.match(/data-act="realm-site"/g).length, stages.length)
    const widths = [...map.matchAll(/--span:([\d.]+)%/g)].map((m) => Number(m[1]))
    assert.equal(widths.length, realm.sites.length)
    const depths = realm.sites.map(([, y]) => y)
    assert.ok(widths[depths.indexOf(Math.min(...depths))] < widths[depths.indexOf(Math.max(...depths))])
    assert.ok(map.includes('&lt;port&gt;') && !map.includes('<port>'))
    assert.ok(realmMap(key, []).includes(realm.art + '.webp'))
    entries.forEach((site, n) => {
      const file = realm.stages[n] + '.webp'
      assert.ok(siteBadge(key, site, n).includes(file))
      assert.ok(map.includes(file))
    })
    html += map
  }
  html += realmMap('foreign', [{ name: 'Reef', stage: 'Camp', tier: 1, watchport: true }], { evening: true })
  html += realmMap(
    'foreign',
    EMBASSY_TIERS.map(({ name, tier }) => ({ name: 'Port', stage: name, tier })),
    { evening: true },
  )
  const used = new Set([...html.matchAll(/art\/realms\/([\w-]+\.webp)/g)].map((m) => m[1]))
  // In the evening the hall and every Estate lay a sheet of lights over their picture.
  const { art, stages } = realms.athenaeum
  for (const name of [art, ...stages]) used.add(name + '-lights.webp')
  assert.deepEqual([...used].sort(), fs.readdirSync(dir).filter((f) => f.endsWith('.webp')).sort())
  assert.equal(used.size, 27)
  for (const file of used) {
    const data = fs.readFileSync(path.join(dir, file))
    const painting = ['foreign.webp', 'athenaeum.webp'].includes(file)
    assert.equal(data.toString('ascii', 8, 16), painting ? 'WEBPVP8 ' : 'WEBPVP8X')
    if (painting) assert.deepEqual([data.readUInt16LE(26), data.readUInt16LE(28)], [1672, 941])
    else {
      assert.ok(data[20] & 16, file + ' needs transparency')
      const size = ['athenaeum-lights.webp', 'foreign-lights.webp'].includes(file) ? [1672, 941] : [192, 192]
      assert.deepEqual([data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1], size)
    }
  }
})

test('launcher icons are opaque, the tab icon is transparent and all match their advertised sizes', () => {
  const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8')
  function link(rel, size) {
    const tag = html.match(new RegExp('<link [^>]*rel="' + rel + '"[^>]*>'))?.[0]
    assert.ok(tag, rel + ' missing')
    if (size) assert.ok(tag.includes(`sizes="${size}x${size}"`))
    return path.join(publicDir, tag.match(/href="([^"]+)"/)[1])
  }
  assert.equal(checkSize(link('icon', 32), 32)[25], 6, 'The tab icon needs an alpha channel')
  // A small color change can stop Apple from separating the compass from
  // the ivory. Keep the exact exports that passed the dark icon check on Mac.
  const approved = {
    180: 'd54348f14a34a4937f08fa650e63c587b20f1d9f2efb1505bf8ecf05e18f3707',
    192: 'e57b58fc90c5df6ebb9c697df893af74f1f60a8cbb54c7c4e72f41cd65a7ede2',
    512: '6decd996c9c9a9be9b37f0fbd3f4c8704bb3d5d315f1d048a85c8d77c9d0064a',
    1024: 'f597ab1f3785232401c0b653ca75c145223a541a424f4387d840fb3846c154ea',
  }
  checkPng(link('apple-touch-icon', 180), 180)
  const file = link('manifest')
  const { icons } = JSON.parse(fs.readFileSync(file, 'utf8'))
  function checkSize(file, size) {
    const data = fs.readFileSync(file)
    assert.equal(data.toString('hex', 0, 8), '89504e470d0a1a0a')
    assert.equal(data.readUInt32BE(16), size)
    assert.equal(data.readUInt32BE(20), size)
    return data
  }
  function checkPng(file, size) {
    const data = checkSize(file, size)
    assert.equal(createHash('sha256').update(data).digest('hex'), approved[size], `Recheck the ${size}px dark icon`)
    assert.ok([2, 3].includes(data[25]), 'RGB or indexed color without an alpha channel')
    for (let start = 8; start < data.length; start += 12 + data.readUInt32BE(start))
      assert.notEqual(data.toString('ascii', start + 4, start + 8), 'tRNS', 'Keep the ivory field opaque')
  }
  for (const size of [192, 512, 1024]) {
    const image = icons.find((icon) => icon.sizes === `${size}x${size}`)
    assert.ok(image, `Missing ${size}px icon`)
    assert.equal(image.type, 'image/png')
    const purposes = (image.purpose || 'any').split(' ')
    assert.ok(purposes.includes('any'))
    assert.equal(purposes.includes('maskable'), size !== 1024)
    checkPng(path.join(path.dirname(file), image.src), size)
  }
})

function size(file) {
  const data = fs.readFileSync(path.join(artDir, file))
  const kind = data.toString('ascii', 12, 16)
  if (kind === 'VP8X') return { alpha: !!(data[20] & 16), wide: data.readUIntLE(24, 3) + 1, high: data.readUIntLE(27, 3) + 1 }
  return { alpha: false, wide: data.readUInt16LE(26) & 0x3fff, high: data.readUInt16LE(28) & 0x3fff }
}

test('each painted resident keeps the same face when changing jobs', () => {
  const faces = new Set()
  for (let variant = 0; variant < residentCount; variant++) {
    const face = residentPortrait({ variant, action: 'idle' })
    assert.match(face, /art\/residents\.webp/)
    for (const action of ['sell', 'hammer', 'carry', 'walk', 'wave'])
      assert.equal(residentPortrait({ variant, action }), face)
    faces.add(face)
  }
  assert.ok(faces.size > 6)
  assert.equal(faces.size, residentCount)
  assert.equal(residentPortrait({}), residentPortrait({ variant: 0 }))
  assert.equal(residentPortrait({ variant: -1 }), residentPortrait({ variant: residentCount - 1 }))
  assert.deepEqual(size('residents.webp'), { alpha: true, wide: 11 * 128, high: faces.size * 3 * 128 })
  assert.deepEqual(size('street-props.webp'), { alpha: true, wide: 4 * 192, high: 4 * 192 })
})

test('each island’s evening lights are clear around the edges and lie true to the chart', () => {
  const chart = size(`${seaData.art}.webp`)
  assert.deepEqual(chart, { alpha: false, wide: 1672, high: 941 })
  islands.forEach(({ lights: [, , w, h] }, n) => {
    const cut = size(`isle-${n}-lights.webp`)
    assert.ok(cut.alpha, `The lights of island ${n} need transparency`)
    // Cut from the painting at its own size, so every window lands on its house.
    assert.ok(Math.abs((w * chart.wide) / 100 - cut.wide) < 0.2, `island ${n} is ${cut.wide} wide`)
    assert.ok(Math.abs((h * chart.high) / 100 - cut.high) < 0.2, `island ${n} is ${cut.high} high`)
  })
})

test('painted flags, advisors, square props, hero props, and wonder dusk lights match their expected grids', () => {
  assert.deepEqual(size('flags.webp'), { alpha: true, wide: 1024, high: 512 })
  assert.deepEqual(size('advisors.webp'), { alpha: true, wide: 768, high: 512 })
  assert.deepEqual(size('square-props.webp'), { alpha: true, wide: 1024, high: 512 })
  assert.deepEqual(size('quill.webp'), { alpha: true, wide: 240, high: 480 })
  assert.deepEqual(size('lantern.webp'), { alpha: true, wide: 240, high: 360 })
  assert.deepEqual(size('bottle.webp'), { alpha: true, wide: 256, high: 256 })
  assert.deepEqual(size('wagon.webp'), { alpha: true, wide: 256, high: 256 })
  assert.deepEqual(size('whale.webp'), { alpha: true, wide: 256, high: 256 })
  assert.deepEqual(size('lemon.webp'), { alpha: false, wide: 1672, high: 941 })
  for (const sheet of ['wonders', 'wonders-reach', 'wonders-coast']) {
    assert.deepEqual(size(sheet + '-lights.webp'), size(sheet + '.webp'), sheet + '-lights')
  }
  const campaignsCss = fs.readFileSync(path.join('public', 'campaigns.css'), 'utf8')
  const reduced = campaignsCss.slice(campaignsCss.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.match(reduced, /:is\(\.pennants,\s*\.standard,\s*\.trek \.finish\) \.flag i\s*\{[^}]*animation:\s*none/)
})

test('each region paints every folly and a footing, with lights that fit over them', () => {
  assert.equal(new Set(G.maps.map((m) => m.follySheet)).size, G.maps.length)
  for (const { follySheet } of G.maps)
    for (const file of [follySheet, follySheet + '-lights']) assert.deepEqual(size(file + '.webp'), { alpha: true, wide: 3 * 512, high: 2 * 512 }, file)
  assert.equal(FOLLIES.length, 5, 'the sixth cell is the footing')
  for (const file of ['follies-wheel', 'follies-wheel-lights']) assert.deepEqual(size(file + '.webp'), { alpha: true, wide: 4 * 512, high: G.maps.length * 512 }, file)
})

test('calling district sheets and dusk light masks cover all three regions and six callings with clean transparency', () => {
  assert.equal(CALLINGS.length, 6)
  for (const region of G.maps) {
    assert.ok(region.districtSheet, `Region ${region.id} missing districtSheet`)
    for (const file of [`${region.districtSheet}.webp`, `${region.districtSheet}-lights.webp`]) {
      const data = fs.readFileSync(path.join(artDir, file))
      assert.equal(data.toString('ascii', 8, 16), 'WEBPVP8X', `${file} must use extended WebP for alpha`)
      assert.ok(data[20] & 16, `${file} needs transparency`)
      assert.deepEqual(
        [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1],
        [1536, 1024],
        `${file} must be a 3x2 sheet of 512x512 cells`,
      )
    }
    for (let cell = 0; cell < CALLINGS.length; cell++) {
      assert.equal(foot(region.districtSheet, cell), 486 / 512)
    }
  }
})
