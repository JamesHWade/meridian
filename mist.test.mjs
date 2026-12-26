import test from 'node:test'
import assert from 'node:assert/strict'
import { drawMist } from './public/realm.mjs'
import { pins } from './fixtures.mjs'

function map() {
  const children = []
  const layer = {
    children,
    append: (bank) => children.push(bank),
    ownerDocument: {
      createElement() {
        const bank = Object.assign(new EventTarget(), { dataset: {}, style: {} })
        bank.classList = { add: (name) => (bank.className += ' ' + name) }
        bank.remove = () => children.splice(children.indexOf(bank), 1)
        return bank
      },
    },
  }
  const drawn = new Map()
  const lights = new Map([['tidepool', { stage: 'fading' }], ['moth', { stage: 'misted' }]])
  const draw = (options = {}) => drawMist(layer, { pins, region: 0 }, lights, drawn, options)
  return { children, draw, drawn, lights }
}

test('a bank waits for the open page and stays through redraws, even as another city wakes', () => {
  const { children, draw, drawn, lights } = map()
  draw()
  const [first] = children
  lights.get('tidepool').stage = 'lit'
  draw({ hold: true })
  assert.equal(drawn.get('tidepool'), 'fading')
  assert.equal(children[0], first)
  draw()
  const lift = children.find((el) => el.dataset.city === 'tidepool')
  assert.equal(lift.className, 'mistBank parting')
  assert.match(lift.style.cssText, /--thick:0.5/)
  lights.get('moth').stage = 'lit'
  draw()
  assert.equal(children.length, 2)
  assert.ok(children.includes(lift))
  const finish = (animationName) => lift.dispatchEvent(Object.assign(new Event('animationend'), { animationName }))
  finish('gust')
  assert.ok(children.includes(lift))
  finish('unveil')
  draw()
  assert.deepEqual(children.map((el) => el.dataset.city), ['moth'])
  lights.get('moth').stage = 'misted'
  draw()
  assert.equal(children[0].className, 'mistBank rolling')
})

test('reduced motion draws still mist, then clears it without waiting for an animation event', () => {
  const { children, draw, lights } = map()
  draw({ reduced: true })
  assert.ok(children.every((bank) => bank.className === 'mistBank'))
  lights.clear()
  draw({ reduced: true })
  assert.equal(children.length, 0)
})
