// Map celebrations, building dust, falling canvas, fox cheers, and animated
// HUD counters. All map effects render onto a dedicated #fx layer so DOM morphs
// never clip or abort an in-flight celebration.

import { coin } from './icons.mjs'
import { esc } from './dom.mjs'

export const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true

export function createFx() {
  const shown = new Map()
  const timers = new Map()
  let pending = []

  function ensureLayer(stage) {
    if (!stage) return null
    let layer = stage.querySelector('#fx')
    if (!layer) {
      layer = document.createElement('div')
      layer.id = 'fx'
      layer.setAttribute('aria-hidden', 'true')
      stage.append(layer)
    }
    return layer
  }

  function cityBurst(stage, [x, y], { amount = 0, label = '', grand = false } = {}) {
    if (!stage || reducedMotion()) return
    const layer = ensureLayer(stage)
    if (!layer) return
    const node = document.createElement('div')
    node.className = 'fxBurst' + (grand ? ' grand' : '')
    node.style.left = x + '%'
    node.style.top = y + '%'
    node.innerHTML =
      `<span class="fxRing"></span>` +
      (label ? `<span class="fxBanner">${esc(label)}</span>` : '') +
      (amount ? `<span class="fxPill">+${amount}${coin}</span>` : '')
    layer.append(node)

    const sparks = grand ? 22 : 14
    for (let k = 0; k < sparks; k++) {
      const mote = document.createElement('b')
      mote.className = 'fxMote' + (k % 3 === 0 ? ' soft' : '')
      node.append(mote)
      const angle = (k / sparks) * Math.PI * 2 + (k % 2 ? 0.14 : -0.08)
      const dist = (grand ? 64 : 44) + (k % 4) * 16
      mote.animate?.(
        [
          { transform: 'translate(-50%,-50%) scale(0.25)', opacity: 0 },
          { opacity: 1, offset: 0.18 },
          {
            transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist - 14}px)) scale(0.65)`,
            opacity: 0,
          },
        ],
        { duration: (grand ? 1200 : 920) + k * 24, easing: 'cubic-bezier(0.18, 0.84, 0.32, 1)' },
      )
    }
    setTimeout(() => node.remove(), Math.max(grand ? 2250 : 1800, label ? 2350 : 0))
  }

  function cheerFox(root = globalThis.document) {
    nod(root?.querySelector?.('.fox img'))
  }
  function nod(portrait) {
    if (reducedMotion()) return
    portrait?.animate?.(
      [
        { transform: 'translateY(0) rotate(0deg) scale(1)' },
        { transform: 'translateY(-7px) rotate(-4deg) scale(1.06)', offset: 0.38 },
        { transform: 'translateY(1px) rotate(2deg) scale(0.99)', offset: 0.72 },
        { transform: 'translateY(0) rotate(0deg) scale(1)' },
      ],
      { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }

  const spoken = (n) => n.toLocaleString('en')
  function syncCounters(root = globalThis.document) {
    if (!root?.querySelectorAll) return
    for (const el of root.querySelectorAll('[data-counter]')) {
      const key = el.getAttribute('data-counter')
      const target = Number(el.getAttribute('data-value'))
      if (!Number.isFinite(target)) continue
      const prev = shown.get(key)
      if (prev === undefined || prev === target || reducedMotion()) {
        shown.set(key, target)
        el.textContent = spoken(target)
        continue
      }
      if (timers.has(key)) cancelAnimationFrame(timers.get(key))
      const from = Number(el.textContent.replaceAll(',', ''))
      const startVal = Number.isFinite(from) && from !== target ? from : prev
      const delta = target - startVal
      const duration = Math.min(680, 260 + Math.abs(delta) * 12)
      const t0 = performance.now()
      const holder = el.closest('.resource')
      holder?.animate?.(
        delta > 0
          ? [
              { filter: 'brightness(1)', transform: 'scale(1)' },
              { filter: 'brightness(1.38) drop-shadow(0 0 8px #ffd978aa)', transform: 'scale(1.07)', offset: 0.3 },
              { filter: 'brightness(1)', transform: 'scale(1)' },
            ]
          : [
              { transform: 'scale(1)' },
              { transform: 'scale(0.95)', offset: 0.35 },
              { transform: 'scale(1)' },
            ],
        { duration: 480, easing: 'ease-out' },
      )
      const step = (now) => {
        const p = Math.min(1, (now - t0) / duration)
        const eased = 1 - (1 - p) ** 3
        const val = Math.round(startVal + delta * eased)
        el.textContent = spoken(val)
        if (p < 1) {
          timers.set(key, requestAnimationFrame(step))
        } else {
          timers.delete(key)
          shown.set(key, target)
          el.textContent = spoken(target)
        }
      }
      shown.set(key, target)
      timers.set(key, requestAnimationFrame(step))
    }
  }

  function queue(entry) {
    pending.push(entry)
  }

  function flush(run) {
    if (!pending.length) return
    const items = pending
    pending = []
    items.forEach((item, index) => {
      if (index === 0) run(item)
      else setTimeout(() => run(item), index * 240)
    })
  }

  return {
    cityBurst,
    cheerFox,
    nod,
    syncCounters,
    queue,
    flush,
  }
}

const TAU = Math.PI * 2
const rand = (low, high) => low + Math.random() * (high - low)

// Soft dots are painted once and stamped often.
function dot(stops) {
  const node = document.createElement('canvas')
  node.width = node.height = 64
  const c = node.getContext('2d')
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  for (const [at, colour] of stops) g.addColorStop(at, colour)
  c.fillStyle = g
  c.fillRect(0, 0, 64, 64)
  return node
}

// The canvas over an unfinished crown. A small net of points falls under its
// own weight once the ropes are cut, pulled off towards one side.
function sheet({ top, hem, left, right }) {
  const cols = 18,
    rows = 11
  const points = []
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= cols; c++) {
      const u = c / cols
      const at = u * (top.length - 1)
      const n = Math.min(top.length - 2, Math.floor(at))
      const crest = top[n] + (top[n + 1] - top[n]) * (at - n)
      const px = left + (right - left) * u
      const py = crest + (Math.max(hem, crest + 0.03) - crest) * (r / rows)
      points.push({ x: px, y: py, px, py, u, v: r / rows })
    }
  const index = (c, r) => r * (cols + 1) + c
  const links = []
  const tie = (a, b) => links.push([a, b, Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y)])
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= cols; c++) {
      if (c < cols) tie(index(c, r), index(c + 1, r))
      if (r < rows) tie(index(c, r), index(c, r + 1))
      if (c < cols && r < rows) tie(index(c, r), index(c + 1, r + 1))
      if (c > 0 && r < rows) tie(index(c, r), index(c - 1, r + 1))
    }
  let age = 0
  return {
    step(dt) {
      age += dt
      for (const p of points) {
        // The rope on the right goes first and drags the rest after it.
        const tug = age < 0.55 ? 5.2 * p.u * p.u : 0.7
        const vx = (p.x - p.px) * 0.985,
          vy = (p.y - p.py) * 0.985
        p.px = p.x
        p.py = p.y
        p.x += vx + (tug + Math.sin(age * 7 + p.v * 5) * 0.5) * dt * dt
        p.y += vy + (age < 0.3 ? 2.2 * p.u : 4.4) * dt * dt
      }
      for (let k = 0; k < 7; k++)
        for (const [a, b, rest] of links) {
          const p = points[a],
            q = points[b]
          const dx = q.x - p.x,
            dy = q.y - p.y
          const d = Math.hypot(dx, dy) || 1e-6
          const fix = ((d - rest) / d) * 0.5
          p.x += dx * fix
          p.y += dy * fix
          q.x -= dx * fix
          q.y -= dy * fix
        }
      for (const p of points)
        if (p.y > 0.05 + p.v * 0.04) {
          p.y = 0.05 + p.v * 0.04
          p.px = p.x - (p.x - p.px) * 0.6
        }
      return age < 2.1
    },
    draw(c, unit) {
      c.globalAlpha = age > 1.45 ? Math.max(0, 1 - (age - 1.45) / 0.6) : Math.min(1, 0.35 + age * 5)
      c.lineWidth = 0.7
      c.lineJoin = 'round'
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < cols; k++) {
          const [a, b, d, e] = [index(k, r), index(k + 1, r), index(k + 1, r + 1), index(k, r + 1)].map((n) => points[n])
          const slack = Math.min(1, Math.hypot(b.x - a.x, b.y - a.y) / ((right - left) / cols))
          const fold = 0.5 + 0.5 * Math.sin(k * 1.25 + r * 0.45 + age * 5 + (1 - slack) * 6)
          const light = 0.34 + fold * 0.46 + (b.y < a.y ? 0.1 : 0) - (1 - slack) * 0.25
          const tone = (dark, bright) => Math.round(dark + (bright - dark) * Math.max(0, Math.min(1, light)))
          c.fillStyle = c.strokeStyle = `rgb(${tone(138, 246)},${tone(112, 230)},${tone(72, 196)})`
          c.beginPath()
          c.moveTo(a.x * unit, a.y * unit)
          c.lineTo(b.x * unit, b.y * unit)
          c.lineTo(d.x * unit, d.y * unit)
          c.lineTo(e.x * unit, e.y * unit)
          c.closePath()
          c.fill()
          c.stroke()
        }
      c.globalAlpha = 1
    },
  }
}

// A small canvas over one site. Its origin is the ground under the wonder and
// one unit is the wonder's own width, so the same show suits every map.
export function theatre(layer, [x, y], unit) {
  const wide = 7,
    high = 5.4,
    floor = 4.3
  const node = document.createElement('canvas')
  const ratio = Math.min(3, (globalThis.devicePixelRatio || 1) * 1.5)
  node.className = 'theatre'
  node.width = Math.round(wide * unit * ratio)
  node.height = Math.round(high * unit * ratio)
  Object.assign(node.style, {
    left: x + '%',
    top: y + '%',
    width: wide * unit + 'px',
    height: high * unit + 'px',
    transform: `translate(-50%, ${(-100 * floor) / high}%)`,
  })
  layer.append(node)
  const c = node.getContext('2d')
  const puff = dot([[0, '#f3e5c4d0'], [0.45, '#dcc79c80'], [1, '#cdb58600']])
  const glow = dot([[0, '#fffdf0'], [0.16, '#ffedabf0'], [0.45, '#ffb8405c'], [1, '#ff9a1a00']])
  let bits = [],
    cloth = null,
    last = 0,
    frame = 0

  const draw = {
    dust(b, t) {
      const size = b.size * (0.5 + t * 1.5)
      c.globalAlpha = b.alpha * (1 - t) * Math.min(1, t * 9)
      c.drawImage(puff, b.x - size, b.y - size * 0.8, size * 2, size * 1.6)
    },
    chip(b, t) {
      c.globalAlpha = 1 - t ** 3
      c.fillStyle = b.tone
      c.save()
      c.translate(b.x, b.y)
      c.rotate(b.turn + t * b.spin)
      c.fillRect(-b.size, -b.size * 0.7, b.size * 2, b.size * 1.4)
      c.restore()
    },
    spark(b, t) {
      const size = b.size * (1 - t * 0.45) * (0.8 + 0.2 * Math.sin(b.turn + t * 34))
      c.globalCompositeOperation = 'lighter'
      c.globalAlpha = Math.min(1, t * 8) * (1 - t) ** 0.7
      c.drawImage(glow, b.x - size, b.y - size, size * 2, size * 2)
      c.globalCompositeOperation = 'source-over'
    },
    dove(b, t) {
      const beat = Math.sin(b.turn + t * b.spin)
      const s = b.size * (1 - t * 0.35)
      const way = Math.sign(b.vx) || 1
      c.save()
      c.globalAlpha = Math.min(1, t * 7) * Math.min(1, (1 - t) * 4)
      c.translate(b.x, b.y)
      c.rotate(Math.atan2(b.vy, Math.abs(b.vx)) * way * 0.5)
      c.scale(way, 1)
      const wing = (depth, colour) => {
        c.fillStyle = colour
        c.beginPath()
        c.moveTo(s * 0.3, 0)
        c.quadraticCurveTo(s * 0.05, -beat * s * 1.1 - depth, -s * 0.75, -beat * s * 1.45 - depth)
        c.quadraticCurveTo(-s * 0.42, -beat * s * 0.4, -s * 0.42, s * 0.05)
        c.fill()
      }
      wing(s * 0.24, '#c5d0dc')
      c.fillStyle = '#fbfaf3'
      c.beginPath()
      c.ellipse(0, 0, s * 0.62, s * 0.18, -0.08, 0, TAU)
      c.fill()
      c.beginPath()
      c.moveTo(-s * 0.45, 0)
      c.lineTo(-s, -s * 0.16)
      c.lineTo(-s * 0.94, s * 0.16)
      c.fill()
      c.beginPath()
      c.arc(s * 0.62, -s * 0.09, s * 0.16, 0, TAU)
      c.fill()
      wing(0, '#ffffff')
      c.restore()
    },
  }

  function tick(now) {
    const dt = Math.min(0.034, last ? (now - last) / 1000 : 0.016)
    last = now
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, node.width, node.height)
    c.setTransform(ratio * unit, 0, 0, ratio * unit, (wide / 2) * unit * ratio, floor * unit * ratio)
    bits = bits.filter((b) => (b.age += dt) < b.life)
    for (const b of bits) {
      if (b.age < 0) continue
      b.vy += b.fall * dt
      b.vx *= 1 - b.drag * dt
      b.vy *= 1 - b.drag * dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      if (b.kind === 'chip' && b.y > b.rest) {
        b.y = b.rest
        b.vy *= -0.35
        b.vx *= 0.6
      }
      if (b.kind !== 'dove') draw[b.kind](b, b.age / b.life)
    }
    if (cloth) {
      c.setTransform(ratio, 0, 0, ratio, (wide / 2) * unit * ratio, floor * unit * ratio)
      // Two short steps keep the cloth stiff at any frame rate.
      const going = cloth.step(dt / 2) && cloth.step(dt / 2)
      cloth.draw(c, unit)
      c.setTransform(ratio * unit, 0, 0, ratio * unit, (wide / 2) * unit * ratio, floor * unit * ratio)
      if (!going) cloth = null
    }
    for (const b of bits) if (b.kind === 'dove' && b.age > 0) draw.dove(b, b.age / b.life)
    c.globalAlpha = 1
    frame = bits.length || cloth ? requestAnimationFrame(tick) : 0
    if (!frame) last = 0
  }
  const add = (kind, fields) => {
    bits.push({ kind, age: 0, life: 1, vx: 0, vy: 0, fall: 0, drag: 0, turn: rand(0, TAU), spin: 0, ...fields })
    frame ||= requestAnimationFrame(tick)
  }

  return {
    dust(px, py, n = 6, size = 0.12) {
      for (let k = 0; k < n; k++)
        add('dust', {
          x: px + rand(-0.05, 0.05),
          y: py + rand(-0.02, 0.02),
          vx: rand(-0.5, 0.5),
          vy: rand(-0.22, -0.02),
          drag: 2.6,
          life: rand(0.6, 1.2),
          size: size * rand(0.7, 1.3),
          alpha: rand(0.4, 0.75),
        })
    },
    chips(px, py, n = 5) {
      for (let k = 0; k < n; k++)
        add('chip', {
          x: px,
          y: py,
          vx: rand(-0.8, 0.8),
          vy: rand(-1.5, -0.5),
          fall: 4.5,
          rest: rand(0, 0.08),
          life: rand(0.5, 0.9),
          size: rand(0.008, 0.017),
          spin: rand(-9, 9),
          tone: ['#e8dcc0', '#cdbb98', '#a98a58'][k % 3],
        })
    },
    sparks(n = 40, { low = 0, reach = 0.45, rise = 0.9, wait = 0.6 } = {}) {
      for (let k = 0; k < n; k++)
        add('spark', {
          x: rand(-reach, reach),
          y: low - rand(0, 0.2),
          vx: rand(-0.28, 0.28),
          vy: -rise * rand(0.35, 1.1),
          drag: 0.35,
          life: rand(1.3, 2.7),
          size: rand(0.018, 0.055),
          age: -rand(0, wait),
        })
    },
    doves(n = 9) {
      for (let k = 0; k < n; k++) {
        const way = k % 2 ? 1 : -1
        add('dove', {
          x: rand(-0.25, 0.25),
          y: rand(-0.7, -0.35),
          vx: way * rand(0.35, 0.95),
          vy: rand(-0.75, -0.35),
          fall: -0.12,
          life: rand(2.6, 3.6),
          size: rand(0.062, 0.088),
          spin: rand(58, 74),
          age: -rand(0, 0.55),
        })
      }
    },
    drop(shape) {
      cloth = sheet(shape)
      frame ||= requestAnimationFrame(tick)
    },
    close() {
      cancelAnimationFrame(frame)
      node.remove()
    },
  }
}
