let stage,
  viewport,
  scale = 1,
  x = 0,
  y = 0
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))

function paint() {
  const dx = (stage.offsetWidth * scale - viewport.clientWidth) / 2
  const dy = (stage.offsetHeight * scale - viewport.clientHeight) / 2
  x = clamp(x, -dx, dx)
  y = clamp(y, -dy, dy)
  stage.style.transform = 'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'
  stage.style.setProperty('--counter', 1 / scale)
}
export function home() {
  x = y = 0
  scale = 1
  paint()
}
export function center([percent]) {
  scale = 1
  y = 0
  x = (0.5 - percent / 100) * stage.offsetWidth
  paint()
}
export function zoom(factor, px = 0, py = 0) {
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
    if (!touches.size) {
      moved = false
      start = { x: e.clientX, y: e.clientY }
    }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.size === 2) dist = distance()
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
