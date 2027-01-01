import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { beyond, world, validateWorld, compileWorld } from './public/world.mjs'

test('public/world.json passes schema validation and references real map art', () => {
  assert.deepEqual(validateWorld(world.raw), [])
  assert.equal(world.maps.length, 3)
  assert.equal(world.wonders.length, 3)
  assert.equal(world.seasons.length, 4)
  assert.equal(world.islands.length, 7)
  const bland = structuredClone(world.raw)
  bland.regions[0].slots[0].ware = ' '
  assert.match(validateWorld(bland).join(), /invalid ware/)

  const artDir = path.resolve('public/art')
  for (const region of world.maps) {
    assert.ok(fs.existsSync(path.join(artDir, `${region.art}.webp`)), `Missing ${region.art}.webp`)
    assert.ok(
      fs.existsSync(path.join(artDir, `${region.wonderSheet}.webp`)),
      `Missing ${region.wonderSheet}.webp`,
    )
    assert.ok(
      fs.existsSync(path.join(artDir, `${region.districtSheet}.webp`)),
      `Missing ${region.districtSheet}.webp`,
    )
    assert.ok(
      fs.existsSync(path.join(artDir, `${region.districtSheet}-lights.webp`)),
      `Missing ${region.districtSheet}-lights.webp`,
    )
    for (const file of [region.follySheet, `${region.follySheet}-lights`])
      assert.ok(fs.existsSync(path.join(artDir, `${file}.webp`)), `Missing ${file}.webp`)
    assert.equal(region.slots.length, 6)
    assert.ok(region.grounds.length >= 4)
    for (const slot of region.slots) {
      assert.ok(
        fs.existsSync(path.join(artDir, `${slot.scenery}.webp`)),
        `Missing scenery ${slot.scenery}.webp`,
      )
      assert.ok(Array.isArray(slot.districtSpots) && slot.districtSpots.length >= 2)
    }
  }
  assert.ok(fs.existsSync(path.join(artDir, `${world.sea.art}.webp`)))
  const publicDir = path.resolve('public')
  for (const [theme, list] of Object.entries(world.musicTracks)) {
    assert.ok(list.length >= 1, `Theme ${theme} should list at least one track`)
    for (const rel of list) {
      assert.ok(fs.existsSync(path.join(publicDir, rel)), `Missing music track ${rel}`)
    }
  }
})

test('compileWorld supports adding a fourth region dynamically', () => {
  const extended = structuredClone(world.raw)
  const extra = structuredClone(extended.regions[0])
  extra.id = 'emberlands'
  extra.name = 'The Emberlands'
  extra.music = 'coast'
  extended.regions.push(extra)

  assert.deepEqual(validateWorld(extended), [])
  const compiled = compileWorld(extended)
  assert.equal(compiled.maps.length, 4)
  assert.equal(compiled.maps[3].name, 'The Emberlands')
  assert.equal(compiled.atmosphereFor(3), extra.atmosphere)
  assert.equal(compiled.atmosphereFor('sea'), extended.sea.atmosphere)
})

test('validateWorld catches malformed regions, out-of-range coordinates, cyclic sea charts, and unsafe music paths', () => {
  const broken = structuredClone(world.raw)
  broken.regions[0].grounds = broken.regions[0].grounds.filter((g) => g.suits !== 2)
  broken.regions[0].districtSheet = '../escape'
  broken.regions[0].follySheet = 'art/follies'
  broken.regions[1].follySpots[0].at = [50, 101]
  delete broken.regions[2].follySpots[1].name
  broken.regions[0].slots[0].site = [120, 50]
  broken.regions[0].slots[0].districtSpots = [[105, 50, 5]]
  broken.sea.islands[2].from = 5
  delete broken.sea.islands[3].lights
  broken.sea.islands[4].lights = [90, 10, 20, 5]
  broken.music = { crownlands: '../secret.mp3' }
  const errors = validateWorld(broken)
  assert.ok(errors.some((e) => e.includes('a favourite for each wonder')))
  assert.ok(errors.some((e) => e.includes('invalid districtSheet')))
  assert.ok(errors.some((e) => e.includes('invalid follySheet')))
  for (const id of ['skyreach', 'coast']) assert.ok(errors.some((e) => e.includes(`Region ${id} has invalid follySpots`)))
  assert.ok(errors.some((e) => e.includes('invalid site coordinates')))
  assert.ok(errors.some((e) => e.includes('invalid districtSpots')))
  assert.ok(errors.some((e) => e.includes('acyclic chart')))
  for (const n of [3, 4]) assert.ok(errors.some((e) => e.includes(`Sea island ${n} needs a place on the chart`)))
  assert.ok(errors.some((e) => e.includes('safe relative path')))
  assert.equal(world.musicTracks.crownlands[0], 'audio/crownlands.mp3')
  assert.equal(world.musicTracks.crownlands.length, 3)

  // Multi-variant arrays are accepted and preserved.
  const multi = structuredClone(world.raw)
  multi.music.crownlands = ['audio/crownlands.mp3', 'audio/crownlands-2.mp3']
  assert.deepEqual(validateWorld(multi), [])
  assert.deepEqual(compileWorld(multi).musicTracks.crownlands, [
    'audio/crownlands.mp3',
    'audio/crownlands-2.mp3',
  ])
})

test('realm paintings have separate marker positions and lighting without adding city regions', () => {
  for (const key of ['foreign', 'athenaeum']) {
    assert.equal(world.atmosphereFor(key), world.realms[key].atmosphere)
    assert.equal(world.realms[key].sites.length, 5)
  }
  assert.equal(world.maps.flatMap((m) => m.slots).length, 18)
  const broken = structuredClone(world.raw)
  broken.realms.foreign.watchport = '../escape'
  broken.realms.athenaeum.sites[0] = [100, -1]
  broken.realms.foreign.atmosphere.water[0] = [0.9, 0.1, 0.3, 0.2]
  broken.realms.athenaeum.atmosphere.sparkles[0] = [0.5, 2]
  broken.realms.athenaeum.lights[0] = [60, 0, 50, 20]
  broken.realms.athenaeum.lamps[2] = []
  const errors = validateWorld(broken).join()
  for (const message of ['stage art', 'marker coordinates', 'atmosphere water', 'atmosphere sparkles', 'evening lights', 'evening lamps'])
    assert.ok(errors.includes(message))
  assert.throws(() => compileWorld(broken))
})

test('no lamp of an Estate shows a slice of another', () => {
  for (const [tier, lamps] of world.realms.athenaeum.lamps.entries())
    lamps.forEach(([ax, ay, aw, ah], n) => {
      const over = lamps.slice(n + 1).filter(([bx, by, bw, bh]) => ax + aw > bx + 0.01 && bx + bw > ax + 0.01 && ay + ah > by + 0.01 && by + bh > ay + 0.01)
      assert.deepEqual(over, [], `lamp ${n + 1} of ${world.realms.athenaeum.stages[tier]}`)
    })
})

test('the region arrows go around the regions, and through The Athenaeum only when it is open to them', () => {
  const walk = (from, by, hall) => {
    const seen = []
    for (let at = from, n = 0; n < 4; n++) seen.push((at = beyond(at, by, hall)))
    return seen
  }
  assert.deepEqual(walk(0, 1, false), [1, 2, 0, 1])
  assert.deepEqual(walk(0, -1, false), [2, 1, 0, 2])
  assert.deepEqual(walk(0, 1, true), [1, 2, 'athenaeum', 0])
  assert.deepEqual(walk(0, -1, true), ['athenaeum', 2, 1, 0])
  assert.deepEqual([beyond('athenaeum', -1, false), beyond('athenaeum', 1, false)], [2, 0], 'there is always a way out')
})
