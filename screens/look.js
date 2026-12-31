// What a script can notice on the screen that is open. look.py runs this in the
// page. Each finding is [kind, where and what].
(() => {
  const CONTROLS = 'button, a[href], input, select, textarea, summary, [role="button"], [tabindex="0"]'
  const box = (el) => el.getBoundingClientRect()
  const shown = (el) => {
    const r = box(el)
    return r.width > 1 && r.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  }
  const root = () => document.querySelector('dialog[open]') || document.querySelector('.prologue, #prologue') || document.body
  const label = (el) => {
    const act = el.dataset?.act ? `[${el.dataset.act}]` : ''
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : ''
    const inside = el.closest('[data-key]')
    return (el.id ? '#' + el.id : el.localName + cls + act) + (inside && inside !== el && !act ? ` in ${inside.dataset.key}` : '') +
      ' “' + (el.textContent || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 40) + '”'
  }
  const name = (el) =>
    (el.getAttribute('aria-label') || el.title || el.textContent.trim() || el.placeholder || '').trim() ||
    [...(el.labels || [])].map((l) => l.textContent.trim()).join(' ') ||
    [...el.querySelectorAll('img[alt]')].map((x) => x.alt).join('') ||
    (el.getAttribute('aria-labelledby') || '').split(' ').map((id) => document.getElementById(id)?.textContent || '').join('')
  const lines = (node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    return [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1)
  }
  const texts = (el) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const all = []
    while (walk.nextNode()) if (walk.currentNode.data.trim() && shown(walk.currentNode.parentElement)) all.push(walk.currentNode)
    return all
  }
  const drawn = (style) =>
    style.backgroundClip !== 'text' && (style.borderTopWidth !== '0px' || style.backgroundImage !== 'none' || !/^rgba\(.*, 0\)$|^transparent$/.test(style.backgroundColor))

  // What can be seen of a control inside the boxes that scroll or clip it. One
  // that has scrolled under a bar at the foot of its page isn't in its way.
  const seen = (el) => {
    const r = box(el)
    const part = { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
      const style = getComputedStyle(up)
      if (/auto|scroll|hidden|clip/.test(style.overflowX + style.overflowY)) {
        const edge = box(up)
        part.left = Math.max(part.left, edge.left)
        part.right = Math.min(part.right, edge.right)
        part.top = Math.max(part.top, edge.top)
        part.bottom = Math.min(part.bottom, edge.bottom)
      }
      if (style.position === 'fixed') break
    }
    return part
  }
  const pinned = (el) => {
    for (let up = el; up && up !== document.body; up = up.parentElement) if (getComputedStyle(up).position === 'sticky') return up
    return null
  }
  // A small control may carry a larger, unseen area around it, and still be
  // easy to press. Otherwise see whether a finger 12px off the middle hits it.
  const reachable = (el) => {
    const halo = getComputedStyle(el, '::after')
    if (halo.position === 'absolute' && parseFloat(halo.width) >= 24 && parseFloat(halo.height) >= 24) return true
    const r = box(el)
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2]
    return [[-11.5, 0], [11.5, 0], [0, -11.5], [0, 11.5]].every(([a, b]) => {
      const at = document.elementFromPoint(x + a, y + b)
      return at && (el.contains(at) || at.closest('label')?.control === el)
    })
  }

  // How far the map can be dragged from where it is. Drag it to both corners,
  // as a player would, and put it back.
  const travel = () => {
    const stage = document.querySelector('#stage')
    const drag = (x, y) => {
      const [at, by] = [box(stage), { pointerId: 99, button: 0, bubbles: true }]
      stage.dispatchEvent(new PointerEvent('pointerdown', { ...by, clientX: 0, clientY: 0 }))
      window.dispatchEvent(new PointerEvent('pointermove', { ...by, clientX: x, clientY: y }))
      window.dispatchEvent(new PointerEvent('pointerup', by))
      return { x: box(stage).x - at.x, y: box(stage).y - at.y }
    }
    const high = drag(9999, 9999)
    const across = drag(-9999, -9999)
    const low = { x: high.x + across.x, y: high.y + across.y }
    drag(-low.x, -low.y)
    return [low, high]
  }

  // The panels that lie over the map.
  const panels = () =>
    [...document.querySelectorAll('#hud > *, #focusbar > *, #news > *, .proclaim.still')]
      .flatMap((el) => (drawn(getComputedStyle(el)) || getComputedStyle(el).pointerEvents !== 'none' ? el : [...el.children]))
      .filter((el) => shown(el) && (drawn(getComputedStyle(el)) || el.childElementCount))
  // What a city's name must come out from under. A phone's window is small, so
  // there it is only the turn's panels at its foot, and an open plan is folded.
  const over = () => {
    const phone = innerWidth <= 680 && innerHeight > 500
    const parts = [...document.querySelectorAll(phone ? '#hud .plan.folded, #hud .turnDock > *' : '#hud .turnDock > *, #hud .fox, #hud .medal')].filter(shown)
    // A notice goes within seconds, so one stacked under news that stays is let off.
    const stays = [...document.querySelectorAll('#intro, #save-error')].some(shown)
    return (phone ? parts : [...panels(), ...parts]).filter((el) => !stays || el.id !== 'notice').map(box)
  }
  const hides = (over, r, x = 0, y = 0) => over.some((s) => Math.min(r.right + x - s.left, s.right - r.left - x, r.bottom + y - s.top, s.bottom - r.top - y) > 3)
  const named = (plate) => plate.querySelector('strong')?.textContent.slice(0, 30)

  function look() {
    const found = []
    const say = (kind, what) => found.some(([k, w]) => k === kind && w === what) || found.push([kind, what])
    const top = root()
    const wide = document.scrollingElement
    if (wide.scrollWidth > innerWidth + 1) say('sideways', `the page scrolls ${wide.scrollWidth - innerWidth}px sideways`)
    const content = document.querySelector('dialog[open] .content')
    if (content && content.scrollWidth > content.clientWidth + 1) {
      const edge = box(content).right
      const who = [...content.querySelectorAll('*')].filter((el) => shown(el) && box(el).right > edge + 1).at(-1)
      say('sideways', `the page scrolls ${content.scrollWidth - content.clientWidth}px sideways: ${who ? label(who) : ''}`)
    }

    for (const node of texts(top)) {
      const el = node.parentElement
      if (el.closest('script, style, option, .visually-hidden, .srOnly, canvas, #fx')) continue
      const rects = lines(node)
      if (!rects.length) continue
      // Text outside the nearest thing with an edge of its own.
      let host = el
      while (host && host !== top && !drawn(getComputedStyle(host))) host = host.parentElement
      let clipped = el
      while (clipped && clipped !== host && !/hidden|clip|auto|scroll/.test(getComputedStyle(clipped).overflowX)) clipped = clipped.parentElement
      if (host && host !== top && clipped === host && host !== document.body && !host.closest('#stage') && getComputedStyle(host).display !== 'inline') {
        const r = box(host)
        const out = Math.max(...rects.map((t) => Math.max(t.right - r.right, r.left - t.left, t.bottom - r.bottom - 3, r.top - t.top - 3)))
        const scrolls = /auto|scroll/.test(getComputedStyle(host).overflow + getComputedStyle(host).overflowX)
        if (out > 2 && !scrolls) say('spills', `${Math.round(out)}px of “${node.data.trim().slice(0, 30)}” outside ${label(host)}`)
      }
      // Text its own box cuts short, with no other way to read it.
      for (let up = el; up && up !== top; up = up.parentElement) {
        const style = getComputedStyle(up)
        if (/auto|scroll/.test(style.overflowX)) break
        if (!/hidden|clip/.test(style.overflowX + style.overflowY)) continue
        const r = box(up)
        const down = /auto|scroll/.test(style.overflowY) ? 0 : 1
        const cut = Math.max(...rects.map((t) => Math.max(t.right - r.right, r.left - t.left, down * (t.bottom - r.bottom - 4))))
        if (cut > 2 && !up.closest('#stage') && !up.closest('[title]') && !up.closest('[aria-label]')) say('cut off', `“${node.data.trim().slice(0, 40)}” in ${label(up)}`)
        break
      }
    }

    // Words that start or end under a picture. The page says what is on top
    // there. News may pass over words, though never over something to press.
    for (const node of texts(top)) {
      const el = node.parentElement
      if (el.closest('#stage, #fx, option') || getComputedStyle(el).pointerEvents === 'none') continue
      for (const r of lines(node)) {
        const y = r.top + r.height / 2
        for (const x of [r.left + 3, r.right - 3]) {
          const over = document.elementFromPoint(x, y)
          if (over?.localName === 'img' && !el.contains(over) && !over.closest('#notice')) say('covered', `“${node.data.trim().slice(0, 40)}” by the picture in ${label(over.closest(CONTROLS) || over.parentElement)}`)
        }
      }
    }

    // A name the player chose so that it would fit on the map.
    for (const el of top.querySelectorAll('.plate .mapName'))
      if (shown(el) && el.scrollWidth > el.clientWidth + 1) say('cut off', `the map name “${el.textContent}”`)

    // A hint that is longer than its field.
    const pen = document.createElement('canvas').getContext('2d')
    for (const el of top.querySelectorAll('input[placeholder]')) {
      if (!shown(el) || el.value) continue
      const style = getComputedStyle(el)
      pen.font = style.font
      const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      if (pen.measureText(el.placeholder).width > room + 1) say('cut off', `the hint “${el.placeholder}”`)
    }

    // An icon that starts a line of its own while its label starts the next.
    for (const icon of top.querySelectorAll('svg, img.crest, .crest')) {
      if (!shown(icon) || icon.closest('#stage, .site')) continue
      let next = icon.nextSibling
      while (next && next.nodeType === 3 && !next.data.trim()) next = next.nextSibling
      const text = next && (next.nodeType === 3 ? next : next.nodeType === 1 && shown(next) && texts(next)[0])
      if (!text || !text.data.trim()) continue
      const r = box(icon)
      const first = lines(text)[0]
      const column = icon.parentElement && /column|grid/.test(getComputedStyle(icon.parentElement).flexDirection + getComputedStyle(icon.parentElement).display)
      if (first && r.height < 40 && first.top >= r.bottom - 2 && !column && first.left < r.left) say('icon apart', `“${text.data.trim().slice(0, 40)}” in ${label(icon.parentElement)}`)
    }

    const controls = [...top.querySelectorAll(CONTROLS)].filter((el) => shown(el) && !el.closest('[inert]'))
    for (const el of controls) {
      const r = box(el)
      if (!name(el)) say('no name', label(el))
      const inline = el.localName === 'a' && getComputedStyle(el).display === 'inline'
      const boxed = el.matches('input') && el.closest('label')
      // One that pulses is measured at rest.
      const hit = boxed ? box(el.closest('label')) : el.getAnimations().length ? { width: el.offsetWidth, height: el.offsetHeight } : r
      if (!inline && !el.disabled && (hit.width < 23.5 || hit.height < 23.5) && !reachable(el)) say('small', `${Math.round(Math.min(hit.width, hit.height))}px ${label(el).replace(/ “.*/, '')}`)
    }
    // A control hanging over the edge of its panel.
    for (const el of controls) {
      let host = el.parentElement
      let flows = getComputedStyle(el).position !== 'absolute'
      while (host && host !== top && !/auto|scroll|hidden|clip/.test(getComputedStyle(host).overflowX) && getComputedStyle(host).borderRightWidth === '0px') {
        flows &&= getComputedStyle(host).position !== 'absolute'
        host = host.parentElement
      }
      if (!flows || !host || host === top || host.closest('#stage') || getComputedStyle(host).borderRightWidth === '0px') continue
      const out = Math.max(box(el).right - box(host).right, box(host).left - box(el).left)
      if (out > 1) say('spills', `${Math.round(out)}px of ${label(el)} outside ${label(host)}`)
    }
    // Controls and panels on top of each other. Cities may crowd on the map.
    const cross = (a, b) => {
      const [r, s] = [seen(a), seen(b)]
      return Math.min(Math.min(r.right, s.right) - Math.max(r.left, s.left), Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top))
    }
    // News comes and goes by itself, so it must never land on something to press.
    // While a wonder is raised or unveiled, the map's panels are only a backdrop.
    const ceremony = document.querySelector('.ceremony')
    for (const news of ceremony ? [] : document.querySelectorAll('#notice.visible, .proclaim.still'))
      for (const el of controls) if (!el.closest('#stage, #news, #notice') && cross(news, el) > 3) say('covered', `${label(el)} by ${label(news)}`)
    // A drawer the player opened may cover what is behind it.
    const drawer = top.querySelector('.townDrawer:not([hidden])')
    const behind = (a, b) => drawer && drawer.contains(a) !== drawer.contains(b)
    const apart = (list, much) => {
      list.forEach((a, n) => list.slice(n + 1).forEach((b) => {
        if (!a.contains(b) && !b.contains(a) && !behind(a, b) && pinned(a) === pinned(b) && cross(a, b) > much) say('overlap', `${label(a)} and ${label(b)}`)
      }))
    }
    if (!ceremony && !document.querySelector('dialog[open]')) {
      apart(panels(), 1)
      for (const el of panels()) {
        const r = box(el)
        if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.top < -1) say('off screen', label(el))
      }
    }
    // A nameplate that stays under a panel however far the map is dragged. An
    // empty plot has no name, and an unveiled wonder is the only thing to look at.
    if (!ceremony && !document.querySelector('dialog[open], .proclaim') && document.querySelector('#hud .plan')) {
      const [low, high] = travel()
      const [above, top] = [over(), box(document.querySelector('#world')).top]
      const between = (from, to) => Array.from({ length: Math.floor((to - from) / 8) + 2 }, (_, n) => Math.min(to, from + n * 8))
      for (const plate of document.querySelectorAll('#towns .plate:has(.crest)')) {
        const r = box(plate)
        // In the window, or no further out of it than where it is now.
        const clear = (x, y) => r.left + x >= Math.min(0, r.left) && r.right + x <= Math.max(innerWidth, r.right) &&
          r.top + y >= top && r.bottom + y <= innerHeight && !hides(above, r, x, y)
        if (!between(low.y, high.y).some((y) => between(low.x, high.x).some((x) => clear(x, y))))
          say('covered', `the nameplate “${named(plate)}”, however the map is dragged`)
      }
    }
    apart(controls.filter((el) => !el.closest('#stage, #news, #notice') && !el.matches('.card, article, summary') && getComputedStyle(el).position !== 'absolute'), 3)
    return found
  }

  // The look of whatever has focus now, against how it looks without it.
  const walked = new Set()
  function lookFocus() {
    const el = document.activeElement
    if (!el || el === document.body) return walked.size ? 'again' : ''
    if (walked.has(el)) return 'again'
    walked.add(el)
    // A search box is drawn by the frame around it, and so is its ring.
    const frame = el.matches('input, select, textarea') && el.closest('label, .query')
    const parts = (n) => [n, frame, n.firstElementChild].filter(Boolean).map((x) => {
      const s = getComputedStyle(x)
      return [s.outlineStyle === 'none' || s.outlineWidth === '0px' ? '' : s.outline, s.boxShadow, s.borderColor, s.backgroundColor, s.filter, s.color, s.textDecorationLine].join()
    }).join('|')
    const seen = parts(el)
    const at = box(el)
    const off = at.width < 2 || at.bottom < 0 || at.top > innerHeight || at.right < 0 || at.left > innerWidth
    const ringed = [el, frame].filter(Boolean).some((x) => {
      const s = getComputedStyle(x)
      return s.boxShadow !== 'none' || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2)
    })
    el.blur()
    const rest = parts(el)
    el.focus({ preventScroll: true })
    if (off) return 'focus goes out of sight: ' + label(el)
    // Someone moving by keyboard can't drag the map, so it has to follow them.
    const plate = !document.querySelector('.ceremony, .proclaim') && el.closest('#towns .site')?.querySelector('.plate:has(.crest)')
    if (plate && hides(over(), box(el.matches('.pip') ? el : plate))) return `the nameplate “${named(plate)}”, or a badge beside it, is covered when it has the focus`
    return seen === rest ? label(el) : ringed ? '' : 'faint: ' + label(el)
  }
  // How tall the window must be to show the whole page without scrolling.
  function lookHeight() {
    const content = document.querySelector('dialog[open] .content')
    if (!content || content.scrollHeight <= content.clientHeight + 4) return 0
    return innerHeight + content.scrollHeight - content.clientHeight
  }
  Object.assign(window, { look, lookFocus, lookHeight })
})()
