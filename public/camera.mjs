let stage,
  viewport,
  scale = 1,
  x = 0,
  y = 0,
  flight = 0,
  rest = 0
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))

// A length the stylesheet sets for the map's window.
const size = (name) => parseFloat(getComputedStyle(viewport).getPropertyValue(name)) || 0
// Keep the map over its window. On a phone the plan and the next step lie over
// its foot, so there it may come up from under them.
function within({ x, y, scale }) {
  const dx = (stage.offsetWidth * scale - viewport.clientWidth) / 2
  const dy = (stage.offsetHeight * scale - viewport.clientHeight) / 2
  return { scale, x: clamp(x, -dx, dx), y: clamp(y, -dy - size('--foot'), dy) }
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
const land = () => cancelAnimationFrame(flight)
export const view = () => ({ x, y, scale })
// Move smoothly to an earlier view, or to a spot given in percent. `lift`
// leaves the spot that share of the viewport below the middle.
export function glide(to, { zoom: near = 1, ms = 900, lift = 0 } = {}) {
  land()
  const from = view()
  const goal = within(Array.isArray(to)
    ? {
        scale: near,
        x: (0.5 - to[0] / 100) * stage.offsetWidth * near,
        y: (0.5 - to[1] / 100) * stage.offsetHeight * near + lift * viewport.clientHeight,
      }
    : to)
  let start
  const step = (now) => {
    start ??= now
    const t = Math.min(1, (now - start) / Math.max(1, ms))
    const ease = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
    scale = from.scale + (goal.scale - from.scale) * ease
    x = from.x + (goal.x - from.x) * ease
    y = from.y + (goal.y - from.y) * ease
    paint()
    if (t < 1) flight = requestAnimationFrame(step)
  }
  if (ms) flight = requestAnimationFrame(step)
  else {
    ;({ x, y, scale } = goal)
    paint()
  }
}
// A tall phone has room to start with the southern city's name in the clear.
export function home() {
  land()
  x = 0
  y = -size('--raised')
  scale = 1
  paint()
}
// Bring a place to the middle, as far as the map goes. Without a height, only
// from side to side.
export function center([across, down]) {
  land()
  scale = 1
  x = (0.5 - across / 100) * stage.offsetWidth
  y = Math.min(-size('--raised'), down === undefined ? 0 : (0.5 - down / 100) * stage.offsetHeight)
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
// the bar and the controls lie over it.
export function reveal(node) {
  const at = node.getBoundingClientRect()
  const box = viewport.getBoundingClientRect()
  const side = Math.min(70, box.width / 6)
  const dx = nudge(at.left, at.right, box.left + side, box.right - side)
  const dy = nudge(at.top, at.bottom, box.top + box.height * 0.16, box.bottom - Math.max(box.height * 0.2, size('--shelf')))
  if (!dx && !dy) return
  land()
  x += dx
  y += dy
  paint()
}
export function zoom(factor, px = 0, py = 0) {
  land()
  const before = scale
  scale = clamp(scale * factor, 1, 2.7)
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
      if (dist) zoom(d / dist)
      dist = d
    } else {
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
  new ResizeObserver(paint).observe(viewport)
  paint()
}
