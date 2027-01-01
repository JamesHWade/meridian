import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { dayOf } from './public/calendar.mjs'
import * as F from './public/folly-view.mjs'
import { FOLLIES, layFooting, putAway, raiseFolly, spotOf, spots } from './public/follies.mjs'
import { buildPanel } from './public/panels.mjs'
import { span } from './public/wonders.mjs'
import { maps } from './public/world.mjs'

const inv = { projects: [{ id: 'tidepool', name: 'Tidepool', repo: 'harbor/tidepool' }], tasks: [] }
// A usual day here is 200 gold.
function realm(more) {
  const time = Date.now() - 24 * 60 * 60 * 1000
  const game = Object.assign(G.initial(inv), { gold: 10000, built: [0], ...more })
  game.history = [{ kind: 'complete', project: 'tidepool', task: 't', title: 'Task', time, day: dayOf(time), turn: 1, gold: 200 }]
  return game
}
const section = (game) => buildPanel({ game })[1].split('id="follies"')[1]
const cards = (game) => section(game).split('<article').slice(1)

test('a folly is drawn in the style of the region it stands in, from its own cell', () => {
  const sheets = new Set()
  for (const [region, map] of maps.entries())
    for (const [n, { id }] of FOLLIES.entries()) {
      const art = F.picture(id, region)
      assert.ok(art.includes(`art/${map.follySheet}.webp) ${(n % 3) * 50}% ${Math.floor(n / 3) * 100}%`), art)
      sheets.add(map.follySheet)
    }
  assert.equal(sheets.size, maps.length)
  const game = realm()
  raiseFolly(game, 'tree', 'fallsstrait')
  raiseFolly(game, 'gate', 'veilpool')
  assert.ok(F.mapFollies(game, 0).includes('follies-crownlands') && !F.mapFollies(game, 0).includes('skyreach'))
  assert.ok(F.mapFollies(game, 1).includes('follies-skyreach'))
  assert.equal(F.mapFollies(game, 2), '')
})

test('a footing says what is still to pay, and pressing it raises the folly once there is enough', () => {
  const game = realm({ gold: 300 })
  layFooting(game, 'wheel', 'archbay')
  const saving = F.mapFollies(game, 0)
  assert.match(saving, /2,100 gold<span> to go<\/span></)
  assert.match(saving, /aria-label="Footing for the Starlight Wheel at Arch Bay · 2,100 gold to go"/)
  assert.match(saving, /data-act="folly"/)
  assert.match(F.craft(game), /data-act="build"[^>]*data-id="follies"/)
  game.gold = 2200
  assert.match(F.mapFollies(game, 0), /data-act="folly-site"[^>]*data-id="wheel"/)
  assert.match(F.craft(game), /data-act="folly-site"[^>]*data-id="wheel"/)
})

test('the one being moved leaves its old spot while the player chooses', () => {
  const game = realm()
  raiseFolly(game, 'tree', 'fallsstrait')
  raiseFolly(game, 'sundial', 'archbay')
  assert.doesNotMatch(F.mapFollies(game, 0, { lifted: 'tree' }), /folly-tree/)
  assert.match(F.mapFollies(game, 0, { lifted: 'tree' }), /folly-sundial/)
  assert.deepEqual(F.litFollies(game, 0, { lifted: 'tree' }).map((f) => f.id), ['sundial'])
  assert.match(F.ghost('tree', spotOf('veilpool')), /follies-skyreach/)
})

test('only a folly that stands has lamps, and it says where it is and when it rose', () => {
  const game = realm()
  raiseFolly(game, 'tree', 'fallsstrait')
  raiseFolly(game, 'gate', 'archbay')
  putAway(game, 'gate')
  game.gold = 500
  layFooting(game, 'wheel', 'archbay')
  assert.deepEqual(F.litFollies(game, 0).map((f) => f.id), ['tree'])
  assert.match(F.mapFollies(game, 0), /The Lantern Tree at Falls Strait · Raised /)
  game.follies.tree.day = ''
  assert.match(F.mapFollies(game, 0), /Raised some time ago/)
})

test('the page shows every price before anything is paid, and waits for the first wonder', () => {
  assert.equal(section(realm({ built: [] })), undefined)
  const rich = cards(realm())
  assert.equal(rich.length, FOLLIES.length + 1)
  FOLLIES.forEach(({ name, days }, n) => {
    assert.ok(rich[n].includes(name) && rich[n].includes(`${(days * 200).toLocaleString('en')} gold · ${days} usual days`), rich[n])
    assert.match(rich[n], /Choose a spot/)
  })
  assert.match(rich.at(-1), /A footing costs a usual day/)
  // Too poor for anything, a player can still see each one on the map.
  for (const card of cards(realm({ gold: 20 })).slice(0, -1)) {
    assert.match(card, /See it on the map/)
    assert.match(card, /180 more gold lays its footing/)
  }
  const saving = realm({ gold: 250 })
  layFooting(saving, 'tree', 'archbay')
  assert.match(cards(saving)[2], /1,000 gold · 200 paid[^]*Give it up[^]*750 gold to go/)
})

test('a folly stretches with the painted map, so its lights stay on it in a window of any shape', () => {
  const game = realm({ gold: 1e5 })
  for (const [n, { id }] of FOLLIES.slice(0, 3).entries()) raiseFolly(game, id, maps[0].follySpots[n].id)
  raiseFolly(game, 'wheel', 'veilpool')
  for (const [region, turning] of [[0, false], [1, false], [1, true]]) {
    const map = F.mapFollies(game, region, { turning })
    for (const { id, parts, moving = '' } of F.litFollies(game, region, { turning })) {
      const own = map.slice(map.indexOf(`folly ${id}`))
      for (const html of [own, moving].filter(Boolean)) {
        const [wide, high] = ['width', 'height'].map((side) => Number(html.match(`[;"]${side}:([\\d.]+)%`)[1]))
        const [, , w, h] = parts[0].box
        assert.ok(Math.abs((wide / 100) * 1619 - w) < 1 && Math.abs((high / 100) * 971 - h) < 1, `${id} is ${wide}% by ${high}%`)
      }
    }
  }
})

test('no folly at any spot stands on ground a wonder could take', () => {
  // How far in from the side of its cell each painting starts, at the least.
  const bare = { sundial: 0.04, fountain: 0.04, tree: 0.04, gate: 0.09, wheel: 0.13 }
  for (const spot of spots)
    for (const { id } of FOLLIES) {
      const game = { ...realm(), follies: { [id]: { spot: spot.id, day: '' } } }
      const [x, y, wide, high] = F.litFollies(game, spot.region)[0].parts[0].box
      for (const ground of maps[spot.region].grounds)
        for (const type of [0, 1, 2]) {
          const plinth = (span(ground, type) / 100) * 1619
          const [gx, gy] = [(ground.at[0] / 100) * 1619, (ground.at[1] / 100) * 971]
          const across = Math.min(x + wide * (1 - bare[id]), gx + plinth * 0.47) - Math.max(x + wide * bare[id], gx - plinth * 0.47)
          const down = Math.min(y + high, gy + plinth * 0.1) - Math.max(y, gy - plinth * 0.85)
          // A few pixels of the painting, which is 1619 wide, can't be seen.
          assert.ok(across <= 4 || down <= 0, `${id} at ${spot.id} covers ${across.toFixed(1)} px of ${ground.id}`)
        }
    }
})

test('a city’s lights stay off a folly and a footing in front of it', () => {
  const game = realm()
  raiseFolly(game, 'tree', 'fallsstrait')
  game.gold = 250
  layFooting(game, 'wheel', 'archbay')
  const prints = F.footprints(game, 0)
  assert.equal(prints.length, 2)
  for (const [x, y, wide, high] of prints) assert.ok([x, y, wide, high].every(Number.isFinite) && wide > 7 && high > 12)
  assert.deepEqual(F.footprints(game, 1), [])
})

test('the wheel turns in the style of its region once its parts are here, and its lamps go with it', () => {
  const game = realm({ gold: 1e5 })
  raiseFolly(game, 'wheel', 'archbay')
  const still = F.mapFollies(game, 0)
  assert.ok(still.includes('follies-crownlands') && !still.includes('gondola'))
  const gondolas = (html) => html.match(/class="gondola"/g)?.length
  assert.equal(gondolas(F.mapFollies(game, 0, { turning: true })), 8)
  assert.equal(gondolas(F.mapFollies(game, 0, { turning: true, rising: 'wheel' })), undefined, 'it rises in one piece')
  assert.match(F.litFollies(game, 0)[0].parts[0].lights, /follies-crownlands-lights/)
  assert.equal(F.litFollies(game, 0)[0].moving, undefined)
  const rows = ['archbay', 'veilpool', 'crescentbay'].map((spot, region) => {
    game.follies.wheel.spot = spot
    const map = F.mapFollies(game, region, { turning: true })
    const [lit] = F.litFollies(game, region, { turning: true })
    assert.equal(lit.parts.length, 2, 'what stands behind the wheel and in front of it')
    assert.equal(gondolas(lit.moving), 8)
    const [row] = map.match(/--row:\d/)
    assert.ok(lit.moving.includes(row))
    for (const { cell } of lit.parts) assert.equal(cell[1], region / 3)
    return row
  })
  assert.equal(new Set(rows).size, 3)
  assert.deepEqual(F.litFollies(game, 2, { turning: true, rising: 'wheel' }), [], 'its lamps wait until it stands')
})
