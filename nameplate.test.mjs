// The short name a player gives a city or an Estate for its plate on the map.
import test from 'node:test'
import assert from 'node:assert/strict'
import { MAP_NAME_LIMIT, buyCommission, customizeCity, tidyMapName } from './public/delight.mjs'
import * as G from './public/game.mjs'
import { mapName, mapNameField, plateLabel, plateName, whenNamed } from './public/nameplate.mjs'
import { saves } from './screens/saves.mjs'

const LONG = 'The Very Long Lighthouse Keeper’s Almanac and Tide Tables'
const inventory = { projects: [{ id: 'almanac', name: LONG }, { id: 'moth', name: 'Moth' }], tasks: [] }
const start = () => G.initial(structuredClone(inventory))
const reopened = (game) => G.migrate(JSON.parse(JSON.stringify(game)), structuredClone(inventory))

test('a short name shows on the nameplate and lasts, and the full name stays with it', () => {
  const game = start()
  customizeCity(game, 'almanac', { mapName: '  Tide \n Tables ' })
  const again = reopened(game)
  assert.equal(mapName(again, 'almanac'), 'Tide Tables')
  const plate = plateName(again, 'almanac', LONG)
  assert.match(plate, />Tide Tables<\/strong>$/)
  assert.ok(plate.includes(`title="${LONG}"`))
  assert.equal(plateLabel(again, 'almanac', LONG), LONG + ' · Tide Tables on the map')
  // Clearing the field brings the project's own name back.
  customizeCity(again, 'almanac', { mapName: '' })
  assert.equal(plateName(reopened(again), 'almanac', LONG), `<strong title="${LONG}">${LONG}</strong>`)
})

test('an older save and every bad value show the project’s own name', () => {
  const plain = `<strong title="Moth">Moth</strong>`
  const older = start()
  assert.equal(plateName(reopened(older), 'moth', 'Moth'), plain)
  older.cities = { moth: { props: ['benches'], motto: 'Toward the lamp' } }
  assert.equal(plateName(reopened(older), 'moth', 'Moth'), plain)

  const tooLong = 'x'.repeat(MAP_NAME_LIMIT + 1)
  for (const bad of ['', '   ', '\n\t', tooLong, 42, true, null, ['Tides'], { name: 'Tides' }, '\u200b\u200b', '\u202e', '\u200d', '\ud83d']) {
    const game = start()
    game.cities = { moth: { motto: 'Toward the lamp', mapName: bad } }
    // As it is drawn before the save has been read again, and after.
    assert.equal(plateName(game, 'moth', 'Moth'), plain, JSON.stringify(bad))
    const read = reopened(game)
    assert.deepEqual(read.cities, { moth: { motto: 'Toward the lamp' } }, JSON.stringify(bad))
    assert.equal(plateLabel(read, 'moth', 'Moth'), 'Moth')
    // Choosing it replaces an earlier name in the same way.
    customizeCity(game, 'moth', { mapName: 'Lanterns' })
    customizeCity(game, 'moth', { mapName: bad ?? '' })
    assert.equal(plateName(game, 'moth', 'Moth'), plain, JSON.stringify(bad))
  }
  assert.equal(tidyMapName('x'.repeat(MAP_NAME_LIMIT)).length, MAP_NAME_LIMIT)
  assert.equal(tidyMapName('Tide\u202e Log'), 'Tide Log', 'marks that turn text around are left out')
  assert.equal(tidyMapName('می\u200cروم'), 'می\u200cروم', 'joiners stay')
})

test('a short name is only ever text', () => {
  const game = start()
  customizeCity(game, 'moth', { mapName: '"><i>x</i>' })
  for (const html of [plateName(game, 'moth', 'Moth'), mapNameField(game, 'moth')]) {
    assert.ok(html.includes('&quot;&gt;&lt;i&gt;x&lt;/i&gt;'), html)
    assert.ok(!html.includes('<i>'), html)
  }
  assert.ok(mapNameField(game, '"><b>').includes('data-map-name="&quot;&gt;&lt;b&gt;"'))
})

test('Enter and leaving the field both save the name, even if the browser reports no change', () => {
  // A browser sends no change for a field that was redrawn while it was in use.
  const saved = []
  const send = (type, field, more = {}) => {
    const panel = Object.assign(new EventTarget(), { matches: (css) => field && css === '[data-map-name]' })
    whenNamed(panel, (el) => saved.push(el === panel && type))
    panel.dispatchEvent(Object.assign(new Event(type), more))
    return saved.splice(0)
  }
  assert.deepEqual(send('keydown', true, { key: 'Enter' }), ['keydown'])
  assert.deepEqual(send('focusout', true), ['focusout'])
  assert.deepEqual(send('keydown', true, { key: 'a' }), [])
  assert.deepEqual(send('keydown', true, { key: 'Enter', isComposing: true }), [], 'that Enter only picks a character')
  assert.deepEqual(send('keydown', false, { key: 'Enter' }), [], 'another field')
})

test('two cities may share a short name, and each stays itself', () => {
  const game = start()
  for (const id of ['almanac', 'moth']) customizeCity(game, id, { mapName: 'Tides' })
  const read = reopened(game)
  assert.match(plateName(read, 'moth', 'Moth'), /title="Moth">Tides</)
  assert.ok(plateName(read, 'almanac', LONG).includes(`title="${LONG}">Tides<`))
  assert.notEqual(plateLabel(read, 'moth', 'Moth'), plateLabel(read, 'almanac', LONG))
  customizeCity(read, 'moth', { mapName: '' })
  assert.deepEqual([mapName(read, 'moth'), mapName(read, 'almanac')], ['', 'Tides'])
})

test('naming a city pays nothing and leaves the rest of the city alone', () => {
  const game = start()
  game.gold = 100
  buyCommission(game, 'moth', 'benches', 'Moth')
  customizeCity(game, 'moth', { motto: 'Toward the lamp', sigil: 'compass' })
  const { cities: was, ...before } = structuredClone(game)
  customizeCity(game, 'moth', { mapName: 'Lanterns' })
  const { cities, ...after } = game
  assert.deepEqual(after, before)
  assert.deepEqual(cities, { moth: { ...was.moth, mapName: 'Lanterns' } })
  // Undo puts back the save from before the change, and the name goes with it.
  assert.equal(mapName({ ...before, cities: was }, 'moth'), '')
})

test('the made-up map has a short name in every place, and an Estate has one too', () => {
  const { named, late } = saves()
  const [towns] = named.game.pins
  const long = towns.filter((id) => mapName(named.game, id).length === MAP_NAME_LIMIT)
  assert.ok(towns.every((id) => mapName(named.game, id)))
  // The first and fifth places have the least room, so they get the longest names.
  assert.ok(long.includes(towns[0]) && long.includes(towns[4]))
  assert.equal(mapName(named.game, towns[0]), mapName(named.game, towns[4]))
  assert.ok(mapName(reopened(named.game), 'athenaeum:reading'))
  assert.ok(!late.game.cities, 'the late game keeps its full names')
})
