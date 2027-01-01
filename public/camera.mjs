let stage,
  viewport,
  scale = 1,
  x = 0,
  y = 0,
  flight = 0,
  heading = 0,
  rest = 0,
  held = true // The player has moved the map, so it stays where they put it.
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))

// A length the stylesheet sets for the map's window.
const style = (name) => parseFloat(getComputedStyle(viewport).getPropertyValue(name))
const size = (name) => style(name) || 0
// How far the map may go each way. Panels lie over its top and its foot, so it
// may move past its own edge there to bring a name out from under them.
function reach(scale) {
  const dx = (stage.offsetWidth * scale - viewport.clientWidth) / 2
  const dy = (stage.offsetHeight * scale - viewport.clientHeight) / 2
  return { left: -dx, right: dx, up: -dy - size('--foot'), down: dy + size('--head') }
}
function within({ x, y, scale }) {
  const { left, right, up, down } = reach(scale)
  return { scale, x: clamp(x, left, right), y: clamp(y, up, down) }
}

// What lies over the map. News passes by itself, so the map opens as if it
// weren't there.
const PANELS = '#hud :is(.frame, .guide, .fox, .season, .endturn, .medal), #focusbar .frame'
const NEWS = '#news > :not(#notice), .foxSays'
const NOTICE = '#notice' // Gone within seconds, whatever the player does.
const NAMES = '#towns .plate:has(.crest)' // An empty plot has none.
const SIGHTS = '#landmarks :is(.folly, .wonder)' // What the player raised to look at.
const boxes = (which) =>
  [...document.querySelectorAll(which)].map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height)
const under = (r, panels, x, y) =>
  panels.some((p) => r.left + x < p.right && r.right + x > p.left && r.top + y < p.bottom && r.bottom + y > p.top)
const GAP = 3 // What a name that has to move leaves between itself and an edge.

// The least move up or down that leaves the fewest names under a panel or out of
// the window. The best place is always none at all, or just past an edge. Where
// that leaves a choice, it shows as many `sights` as it can.
export function clearest(names, panels, box, { up, down }, sights = []) {
  const covered = (list, y) => list.filter((r) => r.top + y < box.top || r.bottom + y > box.bottom || under(r, panels, 0, y)).length
  const at = (y) => ({ y, hidden: [covered(names, y), covered(sights, y), Math.abs(y)] })
  const better = (a, b) => {
    const n = a.hidden.findIndex((v, k) => v !== b.hidden[k])
    return n >= 0 && a.hidden[n] < b.hidden[n]
  }
  return [...names, ...sights]
    .flatMap((r) => panels.flatMap((p) => [p.top - GAP - r.bottom, p.bottom + GAP - r.top]))
    .filter((y) => y >= up && y <= down)
    .map(at)
    .reduce((best, next) => (better(next, best) ? next : best), at(0)).y
}
// The shortest move that brings something out from under everything and leaves
// it in the window, or no further out than it was. Null when there isn't one.
export function way(r, panels, box, { left, right, up, down }) {
  const inside = (x, y) =>
    r.left + x >= Math.min(box.left, r.left) && r.right + x <= Math.max(box.right, r.right) && r.top + y >= box.top && r.bottom + y <= box.bottom
  const across = [0, box.left + GAP - r.left, box.right - GAP - r.right, ...panels.flatMap((p) => [p.left - GAP - r.right, p.right + GAP - r.left])]
  const along = [0, box.top + GAP - r.top, box.bottom - GAP - r.bottom, ...panels.flatMap((p) => [p.top - GAP - r.bottom, p.bottom + GAP - r.top])]
  let best = null
  for (const x of across)
    for (const y of along) {
      if (x < left || x > right || y < up || y > down) continue
      if (best && Math.hypot(x, y) >= Math.hypot(...best)) continue
      if (inside(x, y) && !under(r, panels, x, y)) best = [x, y]
    }
  return best
}
// Where the map rests, up or down, while nobody has moved it. A phone's window
// shows only part of the map, so there the stylesheet says.
const phone = () => !Number.isNaN(style('--raised'))
function opening() {
  if (phone()) return -size('--raised')
  const home = (r) => ({ left: r.left, right: r.right, top: r.top - y, bottom: r.bottom - y })
  // A folly's picture has room to spare around what is painted in it.
  const painted = (r) => ({ left: r.left + r.width * 0.15, right: r.right - r.width * 0.15, top: r.top + r.height * 0.2, bottom: r.bottom - r.height * 0.08 })
  const sights = boxes(SIGHTS).map((r) => home(painted(r)))
  return clearest(boxes(NAMES).map(home), boxes(PANELS), viewport.getBoundingClientRect(), reach(1), sights)
}

function paint() {
  ;({ x, y } = within({ x, y, scale }))
  stage.style.transform = 'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'
  stage.style.setProperty('--counter', 1 / scale)
  // Moving reuses the last drawing. At rest the map is drawn again, sharply.
  stage.style.willChange = 'transform'
  clearTimeout(rest)
  rest = setTimeout(() => (stage.style.willChange = 'auto'), 140)
}
// Any deliberate move takes the camera back from a glide.
function land() {
  cancelAnimationFrame(flight)
  flight = 0
}
export const view = () => ({ x, y, scale, held })
export const isAt = (spot) => Math.abs(x - spot.x) < 1 && Math.abs(y - spot.y) < 1 && Math.abs(scale - spot.scale) < 0.01
// Move smoothly to an earlier view, or to a spot given in percent. `lift`
// leaves the spot that share of the viewport below the middle. Returns where it
// is going, so a caller can tell later whether the map is still there.
export function glide(to, { zoom: near = 1, ms = 900, lift = 0 } = {}) {
  land()
  held = to.held ?? true
  const from = view()
  const goal = within(Array.isArray(to)
    ? {
        scale: near,
        x: (0.5 - to[0] / 100) * stage.offsetWidth * near,
        y: (0.5 - to[1] / 100) * stage.offsetHeight * near + lift * viewport.clientHeight,
      }
    : to)
  heading = goal.y
  const fromFx = from.x / from.scale
  const fromFy = from.y / from.scale
  const goalFx = goal.x / goal.scale
  const goalFy = goal.y / goal.scale
  let start
  const step = (now) => {
    start ??= now
    const t = Math.min(1, (now - start) / Math.max(1, ms))
    const ease = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
    scale = from.scale + (goal.scale - from.scale) * ease
    // Interpolate world-space focus so deep zoom tracks travel in a straight visual line.
    x = (fromFx + (goalFx - fromFx) * ease) * scale
    y = (fromFy + (goalFy - fromFy) * ease) * scale
    paint()
    flight = t < 1 ? requestAnimationFrame(step) : 0
  }
  if (ms) flight = requestAnimationFrame(step)
  else {
    ;({ x, y, scale } = goal)
    paint()
  }
  return goal
}
// Open the map where the most names can be read.
function open() {
  held = false
  scale = 1
  paint()
  y = opening()
  paint()
}
export function home() {
  land()
  x = 0
  open()
}
// The panels have changed. Make room for them, unless the player has moved the map.
export function settle() {
  if (held || phone()) return
  const goal = opening()
  if (Math.abs(goal - (flight ? heading : y)) < 1) return
  glide({ x, y: goal, scale, held }, { ms: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320 })
}
// Bring a place to the middle, as far as the map goes. Without a height, only
// from side to side. A wide window shows the whole height of the map already.
export function center([across, down]) {
  land()
  x = (0.5 - across / 100) * stage.offsetWidth
  open()
  if (down === undefined || !phone()) return
  y = (0.5 - down / 100) * stage.offsetHeight
  paint()
}
// How far to slide so that a span from `from` to `to` lies inside `low` to
// `high`. A span that is already inside stays put, and one that can't fit is
// centered.
export function nudge(from, to, low, high) {
  if (to - from > high - low) return (low + high - from - to) / 2
  return from < low ? low - from : to > high ? high - to : 0
}
// Slide just far enough to bring something on the map out from the edges, where
// the bar and the controls lie over it, and a city's name out from under
// whatever else covers it.
export function reveal(node) {
  const at = node.getBoundingClientRect()
  const box = viewport.getBoundingClientRect()
  const side = Math.min(70, box.width / 6)
  const dx = nudge(at.left, at.right, box.left + side, box.right - side)
  const dy = nudge(at.top, at.bottom, box.top + box.height * 0.16, box.bottom - Math.max(box.height * 0.2, size('--shelf')))
  // Only a panel takes a wide window's map past the edge of its painting.
  const spare = phone() ? 0 : 1
  const { up, down } = reach(scale)
  slide(dx, clamp(y + dy, Math.min(y, up + spare * size('--foot')), Math.max(y, down - spare * size('--head'))) - y)
  const far = reach(scale)
  const room = { left: far.left - x, right: far.right - x, up: far.up - y, down: far.down - y }
  const lasting = [...boxes(PANELS), ...boxes(NEWS)]
  const over = [...lasting, ...boxes(NOTICE)]
  // A badge beside a city's name comes out together with it, if both fit.
  const plate = node.closest('.site')?.querySelector('.plate')
  const [own, name] = [node, plate || node].map((el) => el.getBoundingClientRect())
  const both = {
    left: Math.min(own.left, name.left), right: Math.max(own.right, name.right),
    top: Math.min(own.top, name.top), bottom: Math.max(own.bottom, name.bottom),
  }
  const badge = plate && node.matches('.pip')
  const alone = badge ? own : name
  slide(...((badge && way(both, over, box, room)) || way(alone, over, box, room) || way(alone, lasting, box, room) || [0, 0]))
}
function slide(dx, dy) {
  if (!dx && !dy) return
  land()
  const from = view()
  x += dx
  y += dy
  paint()
  held ||= x !== from.x || y !== from.y
}
export function zoom(factor, px = 0, py = 0) {
  land()
  const before = scale
  scale = clamp(scale * factor, 1, 2.7)
  if (scale === before) return
  held = true
  x = px - ((px - x) * scale) / before
  y = py - ((py - y) * scale) / before
  paint()
}
export function camera(node) {
  stage = node
  viewport = stage.parentElement
  const touches = new Map()
  let moved = false,
    start,
    dist
  const distance = () => {
    const [a, b] = [...touches.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  viewport.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      const box = viewport.getBoundingClientRect()
      zoom(Math.exp(-e.deltaY * 0.0016), e.clientX - box.width / 2, e.clientY - box.top - box.height / 2)
    },
    { passive: false },
  )
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    land()
    if (!touches.size) {
      moved = false
      start = { x: e.clientX, y: e.clientY }
    }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.size === 2) dist = distance()
  })
  // Someone moving by keyboard can't drag, so the map follows the focus.
  stage.addEventListener('focusin', (e) => {
    if (e.target.matches(':focus-visible')) reveal(e.target)
  })
  window.addEventListener('pointermove', (e) => {
    const p = touches.get(e.pointerId)
    if (!p) return
    const tx = e.clientX - p.x,
      ty = e.clientY - p.y
    p.x = e.clientX
    p.y = e.clientY
    if (Math.hypot(p.x - start.x, p.y - start.y) > 5 || touches.size === 2) moved = true
    if (!moved) return
    if (touches.size === 2) {
      const d = distance()
      if (dist) {
        const [a, b] = [...touches.values()]
        const box = viewport.getBoundingClientRect()
        const px = (a.x + b.x) / 2 - box.left - box.width / 2
        const py = (a.y + b.y) / 2 - box.top - box.height / 2
        zoom(d / dist, px, py)
      }
      dist = d
    } else {
      held = true
      x += tx
      y += ty
      paint()
    }
  })
  for (const event of ['pointerup', 'pointercancel'])
    window.addEventListener(event, (e) => touches.delete(e.pointerId))
  stage.addEventListener(
    'click',
    (e) => {
      if (moved && e.detail) {
        e.preventDefault()
        e.stopPropagation()
        moved = false
      }
    },
    true,
  )
  new ResizeObserver(() => {
    // How much taller the map is drawn than it was painted, for its width.
    const ratio = viewport.classList?.contains('atSea') || viewport.classList?.contains('inAthenaeum') ? 1672 / 941 : 1619 / 971
    stage.style.setProperty('--tall', (stage.offsetHeight / stage.offsetWidth) * ratio)
    held || phone() ? paint() : open()
  }).observe(viewport)
  paint()
}
