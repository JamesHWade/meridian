import test from 'node:test'
import assert from 'node:assert/strict'
import { patchChildren, esc, button } from './public/dom.mjs'

class TextNode {
  constructor(value) {
    this.nodeType = 3
    this.nodeValue = value
    this.parentNode = null
  }
  get nextSibling() {
    if (!this.parentNode) return null
    const i = this.parentNode.childNodes.indexOf(this)
    return i >= 0 ? this.parentNode.childNodes[i + 1] || null : null
  }
}

class ElementNode {
  constructor(tag, attrs = {}, children = [], ownerDocument = null) {
    this.nodeType = 1
    this.tagName = tag.toUpperCase()
    this.namespaceURI = ''
    this.ownerDocument = ownerDocument
    this._attrs = new Map(Object.entries(attrs))
    this.childNodes = []
    this.parentNode = null
    this.moves = 0
    for (const c of children) this.appendChild(c)
  }
  get attributes() {
    return [...this._attrs].map(([name, value]) => ({ name, value }))
  }
  get firstChild() {
    return this.childNodes[0] || null
  }
  get nextSibling() {
    if (!this.parentNode) return null
    const i = this.parentNode.childNodes.indexOf(this)
    return i >= 0 ? this.parentNode.childNodes[i + 1] || null : null
  }
  getAttribute(name) {
    return this._attrs.has(name) ? this._attrs.get(name) : null
  }
  hasAttribute(name) {
    return this._attrs.has(name)
  }
  setAttribute(name, value) {
    this._attrs.set(name, String(value))
  }
  removeAttribute(name) {
    this._attrs.delete(name)
  }
  appendChild(node) {
    if (node.parentNode) node.parentNode.removeChild(node)
    node.parentNode = this
    this.childNodes.push(node)
    return node
  }
  insertBefore(node, ref) {
    if (node.parentNode) {
      node.moves = (node.moves || 0) + 1
      node.parentNode.removeChild(node)
    }
    node.parentNode = this
    if (!ref) {
      this.childNodes.push(node)
      return node
    }
    const idx = this.childNodes.indexOf(ref)
    if (idx < 0) this.childNodes.push(node)
    else this.childNodes.splice(idx, 0, node)
    return node
  }
  removeChild(node) {
    const idx = this.childNodes.indexOf(node)
    if (idx >= 0) this.childNodes.splice(idx, 1)
    node.parentNode = null
    return node
  }
}

const el = (tag, attrs, children = [], doc = null) => new ElementNode(tag, attrs, children, doc)
const txt = (v) => new TextNode(v)

test('patchChildren preserves keyed nodes in place without moving them or losing fx attrs', () => {
  const doc = { activeElement: null }
  const root = el('div', {}, [], doc)
  const region = el('div', { 'data-key': 'region', class: 'region', 'data-fx-glow': '1' }, [txt('Crownlands')], doc)
  const counter = el('b', { 'data-key': 'gold', 'data-counter': 'gold', 'data-value': '25' }, [txt('25')], doc)
  const plan = el('aside', { 'data-key': 'plan', class: 'plan' }, [txt('1/3')], doc)
  root.appendChild(region)
  root.appendChild(counter)
  root.appendChild(plan)

  // Pretend counter is mid-animation at "31" while target becomes "40".
  counter.childNodes[0].nodeValue = '31'

  patchChildren(root, [
    el('div', { 'data-key': 'region', class: 'region' }, [txt('Crownlands')], doc),
    el('b', { 'data-key': 'gold', 'data-counter': 'gold', 'data-value': '40' }, [txt('40')], doc),
    el('aside', { 'data-key': 'plan', class: 'plan done' }, [txt('2/3')], doc),
  ])

  assert.equal(root.childNodes[0], region)
  assert.equal(root.childNodes[1], counter)
  assert.equal(root.childNodes[2], plan)
  assert.equal(region.moves, 0)
  assert.equal(plan.moves, 0)
  // data-fx-* attributes and data-counter displayed text are preserved.
  assert.equal(region.getAttribute('data-fx-glow'), '1')
  assert.equal(counter.getAttribute('data-value'), '40')
  assert.equal(counter.childNodes[0].nodeValue, '31')
  assert.equal(plan.getAttribute('class'), 'plan done')
  assert.equal(plan.childNodes[0].nodeValue, '2/3')
})

test('patchChildren reorders keyed siblings, inserts new ones, and removes stale ones', () => {
  const root = el('div')
  const a = el('button', { 'data-act': 'task', 'data-id': 'a' }, [txt('A')])
  const b = el('button', { 'data-act': 'task', 'data-id': 'b' }, [txt('B')])
  root.appendChild(a)
  root.appendChild(b)

  patchChildren(root, [
    el('button', { 'data-act': 'task', 'data-id': 'b' }, [txt('B!')]),
    el('button', { 'data-act': 'task', 'data-id': 'c' }, [txt('C')]),
  ])

  assert.equal(root.childNodes.length, 2)
  assert.equal(root.childNodes[0], b)
  assert.equal(b.childNodes[0].nodeValue, 'B!')
  assert.equal(root.childNodes[1].getAttribute('data-id'), 'c')
  assert.equal(a.parentNode, null)
})

test('patchChildren removes obsolete leading keyed nodes without moving surviving siblings', () => {
  const root = el('div')
  const svg = el('svg', { 'data-key': 'routes' })
  const slot0 = el('div', { 'data-key': 'slot-0' }, [txt('City 0')])
  const slot1 = el('div', { 'data-key': 'slot-1' }, [txt('City 1')])
  root.appendChild(svg)
  root.appendChild(txt('\n  '))
  root.appendChild(slot0)
  root.appendChild(slot1)

  patchChildren(root, [
    el('div', { 'data-key': 'slot-0' }, [txt('City 0')]),
    el('div', { 'data-key': 'slot-1' }, [txt('City 1')]),
  ])

  assert.equal(root.childNodes.length, 2)
  assert.equal(root.childNodes[0], slot0)
  assert.equal(root.childNodes[1], slot1)
  assert.equal(slot0.moves, 0)
  assert.equal(slot1.moves, 0)
  assert.equal(svg.parentNode, null)
})

test('patchChildren leaves an element that looks after itself alone', () => {
  const root = el('div')
  const lamps = el('span', { 'data-own': '', 'data-drawn': 'lit' }, [el('canvas')])
  root.appendChild(lamps)

  patchChildren(root, [el('span', { 'data-own': '' })])

  assert.equal(root.childNodes[0], lamps)
  assert.equal(lamps.getAttribute('data-drawn'), 'lit')
  assert.equal(lamps.childNodes.length, 1)
})

test('esc and button escape unsafe HTML characters', () => {
  assert.equal(esc('<script>"&\'</script>'), '&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;')
  const html = button('task', 'Go', 'gold', 'a"b', 'Title <1>')
  assert.ok(html.includes('data-id="a&quot;b"'))
  assert.ok(html.includes('title="Title &lt;1&gt;"'))
})
