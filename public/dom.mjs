// Shared HTML builders and a tiny focus/animation-preserving DOM morpher.
// Keeping existing nodes in place stops background refreshes and HUD updates
// from dropping focus, aborting hover states, or restarting CSS animations.

import { icon as i } from './icons.mjs'

export const esc = (str) =>
  String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

export const button = (action, label, cls = '', id = '', title = '', other = '') =>
  `<button type="button" class="${cls}" data-act="${action}" data-id="${esc(id)}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ''} ${other}>${label}</button>`

export const ib = (a, ic, title, id = '', cls = 'bare', sz = 19) => button(a, i(ic, sz), cls, id, title)

// A link that looks and lines up like the buttons beside it.
export const linkButton = (href, label, cls = 'secondary', { icon = 'out', away = true, title = '' } = {}) =>
  `<a class="btn ${cls}" href="${esc(href)}"${away ? ' target="_blank" rel="noreferrer"' : ''}${title ? ` title="${esc(title)}" aria-label="${esc(title)}"` : ''}>${icon ? i(icon, 15) : ''}${label}</a>`

// An empty place says why it is empty, and what to do about it if anything.
export const empty = (text, ...actions) =>
  `<div class="blank"><p>${esc(text)}</p>${actions.filter(Boolean).length ? `<div class="row">${actions.filter(Boolean).join('')}</div>` : ''}</div>`

// Search and filters come first, then the page's own actions. Each group stays
// together when it wraps, and the main action always leads.
export const toolbar = (find, acts = []) =>
  `<div class="toolbar"><div class="find">${find.filter(Boolean).join('')}</div>${acts.filter(Boolean).length ? `<div class="acts">${acts.filter(Boolean).join('')}</div>` : ''}</div>`

export const option = (v, label, current) =>
  `<option value="${esc(v)}" ${current === v ? 'selected' : ''}>${esc(label)}</option>`

function nodeKey(node) {
  if (!node || node.nodeType !== 1) return null
  const explicit = node.getAttribute?.('data-key')
  if (explicit) return 'k:' + explicit
  const id = node.getAttribute?.('id')
  if (id) return 'id:' + id
  const act = node.getAttribute?.('data-act')
  if (act) return 'act:' + act + '|' + (node.getAttribute?.('data-id') ?? '')
  return null
}

function sameKind(a, b) {
  if (!a || !b || a.nodeType !== b.nodeType) return false
  if (a.nodeType !== 1) return true
  return a.tagName === b.tagName && (a.namespaceURI || '') === (b.namespaceURI || '')
}

function syncAttributes(fromEl, toEl) {
  const toAttrs = toEl.attributes ? [...toEl.attributes] : []
  const toNames = new Set(toAttrs.map((a) => a.name))
  const fromAttrs = fromEl.attributes ? [...fromEl.attributes] : []
  for (const attr of fromAttrs) {
    if (!toNames.has(attr.name) && !attr.name.startsWith('data-fx-')) {
      fromEl.removeAttribute(attr.name)
    }
  }
  for (const attr of toAttrs) {
    if (fromEl.getAttribute(attr.name) !== attr.value) {
      fromEl.setAttribute(attr.name, attr.value)
    }
  }
  // Keep live form properties aligned unless the player is actively typing here.
  const active = fromEl.ownerDocument?.activeElement === fromEl
  if (!active) {
    if (fromEl.tagName === 'INPUT' || fromEl.tagName === 'TEXTAREA') {
      const nextVal = toEl.getAttribute?.('value') ?? ''
      if (fromEl.tagName === 'INPUT' && (fromEl.type === 'checkbox' || fromEl.type === 'radio')) {
        const checked = toEl.hasAttribute?.('checked') ?? false
        if (fromEl.checked !== checked) fromEl.checked = checked
      } else if ('value' in fromEl && fromEl.value !== nextVal) {
        fromEl.value = nextVal
      }
    } else if (fromEl.tagName === 'OPTION') {
      const selected = toEl.hasAttribute?.('selected') ?? false
      if (fromEl.selected !== selected) fromEl.selected = selected
    }
  }
}

function patchElement(fromEl, toEl) {
  // Identical inline SVGs (such as crisp icons) need zero work.
  if (
    fromEl.namespaceURI === 'http://www.w3.org/2000/svg' &&
    fromEl.outerHTML !== undefined &&
    fromEl.outerHTML === toEl.outerHTML
  ) {
    return
  }
  // Some elements are drawn on after the page is built, and look after themselves.
  if (fromEl.hasAttribute?.('data-own') && toEl.hasAttribute?.('data-own')) return
  syncAttributes(fromEl, toEl)
  // Animated counters manage their own displayed digits via fx.mjs.
  if (fromEl.hasAttribute?.('data-counter')) return
  patchChildren(fromEl, [...toEl.childNodes])
}

export function patchChildren(parent, nextNodes) {
  const existing = [...parent.childNodes]
  const keyed = new Map()
  for (const node of existing) {
    const key = nodeKey(node)
    if (key && !keyed.has(key)) keyed.set(key, node)
  }
  const nextKeys = new Set()
  for (const node of nextNodes) {
    const key = nodeKey(node)
    if (key) nextKeys.add(key)
  }

  let cursor = parent.firstChild
  for (const next of nextNodes) {
    // Drop obsolete keyed siblings ahead of cursor first so surviving nodes
    // stay untouched in place instead of being repositioned around doomed ones.
    while (cursor) {
      const ck = nodeKey(cursor)
      if (ck && !nextKeys.has(ck)) {
        const obsolete = cursor
        cursor = cursor.nextSibling
        parent.removeChild(obsolete)
        continue
      }
      if (
        next.nodeType === 1 &&
        cursor.nodeType === 3 &&
        !(cursor.nodeValue || '').trim() &&
        cursor.nextSibling &&
        nodeKey(cursor.nextSibling) === nodeKey(next)
      ) {
        const ws = cursor
        cursor = cursor.nextSibling
        parent.removeChild(ws)
        continue
      }
      break
    }

    const key = nodeKey(next)
    let match = null
    if (key && keyed.has(key)) {
      const candidate = keyed.get(key)
      keyed.delete(key)
      if (sameKind(candidate, next)) match = candidate
    }
    if (!match && cursor && !nodeKey(cursor) && sameKind(cursor, next)) {
      match = cursor
    }

    if (match) {
      if (match.nodeType === 1) {
        patchElement(match, next)
      } else if (match.nodeValue !== next.nodeValue) {
        match.nodeValue = next.nodeValue
      }
      // Only reposition if actually out of order; calling insertBefore on an
      // already-positioned node can drop browser focus.
      if (match !== cursor) parent.insertBefore(match, cursor)
      cursor = match.nextSibling
    } else {
      parent.insertBefore(next, cursor)
    }
  }

  while (cursor) {
    const trailing = cursor.nextSibling
    parent.removeChild(cursor)
    cursor = trailing
  }
}

export function morphChildren(container, html) {
  if (!container) return
  const doc = container.ownerDocument || globalThis.document
  if (!doc || typeof doc.createElement !== 'function') {
    container.innerHTML = html
    return
  }
  const tpl = doc.createElement('template')
  tpl.innerHTML = html
  patchChildren(container, [...tpl.content.childNodes])
}
