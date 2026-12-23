import { width, height } from './square.mjs'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// Keep the waterfront and upper terrace in the first view. At narrow sizes
// the rest of the square is reachable by dragging. Zoom around the pointer.
export function framing(w, h, zoom = 1, x = width / 2, y = height / 2) {
  const scale = Math.max(h / height, Math.min(w / width, (h / height) * 1.1))
  const sx = Math.max(scale, w / width) * zoom,
    sy = scale * zoom
  const dx = w / (2 * sx),
    dy = h / (2 * sy)
  return { w, h, zoom, sx, sy, x: clamp(x, dx, width - dx), y: clamp(y, dy, height - dy) }
}

export function magnify(view, factor, px = view.w / 2, py = view.h / 2) {
  const { w, h, zoom, x, y, sx, sy } = view
  const next = clamp(zoom * factor, 1, 2.8)
  const delta = 1 - zoom / next
  return framing(w, h, next, x + ((px - w / 2) * delta) / sx, y + ((py - h / 2) * delta) / sy)
}

export function lens(canvas, onChange, select, signal) {
  const point = (e) => {
    const r = canvas.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const touches = new Map()
  let view, moved, start
  const set = (next) => {
    view = next
    onChange(view)
  }
  const center = (x, y, zoom = 1) =>
    set(framing(canvas.clientWidth, canvas.clientHeight, zoom, x, y))
  const resize = () => center(view?.x, view?.y, view?.zoom)
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  resize()

  const bind = (type, action) => canvas.addEventListener(type, action, { signal, passive: false })
  bind('wheel', (e) => {
    e.preventDefault()
    set(magnify(view, Math.exp(-e.deltaY * 0.002), ...point(e)))
  })
  bind('pointerdown', (e) => {
    if (e.button !== 0 || touches.size >= 2) return
    canvas.setPointerCapture(e.pointerId)
    start = point(e)
    touches.set(e.pointerId, start)
    moved = touches.size > 1
  })
  const pinch = () => {
    const [[x, y], [a, b]] = [...touches.values()]
    return [Math.hypot(a - x, b - y), (x + a) / 2, (y + b) / 2]
  }
  bind('pointermove', (e) => {
    if (!touches.has(e.pointerId)) return
    const [px, py] = touches.get(e.pointerId)
    const [x, y] = point(e)
    if (touches.size === 2) {
      const [before] = pinch()
      touches.set(e.pointerId, [x, y])
      const [after, cx, cy] = pinch()
      if (before > 0) set(magnify(view, after / before, cx, cy))
    } else {
      if (!moved && Math.hypot(x - start[0], y - start[1]) < 5) return
      moved = true
      touches.set(e.pointerId, [x, y])
      set(
        framing(
          view.w,
          view.h,
          view.zoom,
          view.x - (x - px) / view.sx,
          view.y - (y - py) / view.sy,
        ),
      )
    }
  })
  bind('pointerup', (e) => {
    if (!touches.delete(e.pointerId) || moved) return
    const [x, y] = point(e)
    select(view.x + (x - view.w / 2) / view.sx, view.y + (y - view.h / 2) / view.sy)
  })
  bind('lostpointercapture', (e) => touches.delete(e.pointerId))
  let flight = 0
  const stopFlight = () => {
    cancelAnimationFrame(flight)
    flight = 0
  }
  signal.addEventListener('abort', stopFlight, { once: true })
  const glideTo = (x = width / 2, y = height / 2, zoom = 1, ms = 520) => {
    stopFlight()
    if (!view || ms <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return center(x, y, zoom)
    }
    const from = { x: view.x, y: view.y, zoom: view.zoom }
    let t0
    const step = (now) => {
      t0 ??= now
      const p = Math.min(1, (now - t0) / ms)
      const e = p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2
      set(
        framing(
          view.w,
          view.h,
          from.zoom + (zoom - from.zoom) * e,
          from.x + (x - from.x) * e,
          from.y + (y - from.y) * e,
        ),
      )
      if (p < 1 && !signal.aborted) flight = requestAnimationFrame(step)
      else flight = 0
    }
    flight = requestAnimationFrame(step)
  }
  bind('pointerdown', () => stopFlight())
  bind('wheel', () => stopFlight())
  return {
    center,
    glideTo,
    zoom: (factor) => {
      stopFlight()
      set(magnify(view, factor))
    },
    track(x) {
      return (view = framing(view.w, view.h, view.zoom, x, view.y))
    },
  }
}
