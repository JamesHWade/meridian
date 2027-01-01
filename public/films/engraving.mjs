// The workshop diagrams share a 600 × 337.5 drawing surface. All positions,
// including scattering and sparks, come from film time so a seek is exact.
export const gold = '#efbf70',
  pale = '#fff1bf',
  ink = '#09202d',
  aqua = '#76ecdb'
export const copper = '#c66c3c',
  ember = '#ff9050',
  slate = '#335664',
  sea = '#177986'
export const tau = 2 * Math.PI
export const mix = (a, b, p) => a + (b - a) * p
export const cycle = (t) => t - Math.floor(t)
export const noise = (i) => cycle(Math.sin(72.4 * i + 38) * 7539)
export function rise(t, a, b) {
  const p = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return p * p * (3 - 2 * p)
}

export function pen(ctx) {
  function paint(fill, stroke, width) {
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill()
    }
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = width
      ctx.stroke()
    }
  }
  function box(x, y, w, h, fill, stroke, r = 3, width = 1.6) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    paint(fill, stroke, width)
  }
  function oval(x, y, rx, ry, fill, stroke, width = 1.6) {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, tau)
    paint(fill, stroke, width)
  }
  function line(points, color = gold, width = 2, fill) {
    ctx.beginPath()
    ctx.moveTo(points[0], points[1])
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
    paint(fill, color, width)
  }
  function shape(path, fill, stroke = gold, width = 2) {
    const p = new Path2D(path)
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill(p)
    }
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = width
      ctx.stroke(p)
    }
  }
  function wash(x, y, u, v, ...colors) {
    const g = ctx.createLinearGradient(x, y, u, v)
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c))
    return g
  }
  function brass(x, width) {
    return wash(x, 0, x + width, 0, '#673f29', '#c48443', pale, '#be7339', '#653c2b')
  }
  function glow(x, y, r, color = gold, opacity = 0.6) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, color + '00')
    fade(opacity, () => oval(x, y, r, r, g))
  }
  function bead(x, y, r = 4, color = aqua) {
    oval(x, y + 1, r + 0.6, r + 0.6, ink)
    oval(x, y, r, r, color)
    oval(x - r * 0.25, y - r * 0.35, r * 0.4, r * 0.24, '#ffffffb0')
  }
  function star(x, y, r, color = pale) {
    glow(x, y, 3 * r, color, 0.36)
    line(
      [
        x - r,
        y,
        x - r / 6,
        y - r / 6,
        x,
        y - r * 1.4,
        x + r / 6,
        y - r / 6,
        x + r,
        y,
        x + r / 6,
        y + r / 6,
        x,
        y + r * 1.4,
        x - r / 6,
        y + r / 6,
        x - r,
        y,
      ],
      color,
      0.5,
      color,
    )
  }
  function at(x, y, angle, draw) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    draw()
    ctx.restore()
  }
  function fade(alpha, draw) {
    if (alpha <= 0) return
    ctx.save()
    ctx.globalAlpha *= alpha
    draw()
    ctx.restore()
  }
  // A moving train of points along a polyline with constant speed on every leg.
  function flow(points, phase, count = 9, color = aqua, size = 3) {
    const dist = [0]
    for (let i = 2; i < points.length; i += 2) {
      dist.push(dist.at(-1) + Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]))
    }
    for (let i = 0; i < count; i++) {
      const s = cycle(phase + i / count) * dist.at(-1)
      const j = dist.findIndex((d) => d > s)
      if (j < 1) continue
      const k = 2 * j,
        p = (s - dist[j - 1]) / (dist[j] - dist[j - 1])
      bead(mix(points[k - 2], points[k], p), mix(points[k - 1], points[k + 1], p), size, color)
    }
  }
  function flame(x, y, h, t) {
    glow(x, y - h * 0.4, h * 1.4, ember, 0.52)
    for (let i = 0; i < 3; i++) {
      const r = h * (1 - i * 0.24),
        a = 0.1 * Math.sin(t * 6 + i)
      at(x, y, a, () => {
        ctx.scale(r / 80, (r / 80) * (1 + 0.07 * Math.sin(8 * t + i)))
        shape('M0 0 Q-29 -5 -12 -43 Q-1 -63 0 -80 C25 -44 29 -8 0 0Z', ['#ff6921', '#ffc24d', '#fff9be'][i], null)
      })
    }
  }
  function vapor(x, y, spread, h, t, color = aqua) {
    for (let i = 0; i < 23; i++) {
      const p = cycle(t * 0.33 + noise(i))
      const u = x + (noise(i + 42) - 0.5) * spread + p * 13 * Math.sin(i + t * 2)
      glow(u, y - h * p, 7 + 20 * p, color, (1 - p) * 0.44)
    }
  }
  function wheel(x, y, r, angle, spokes = 10) {
    at(x, y, angle, () => {
      oval(0, 0, r, r, ink, gold, 3)
      oval(0, 0, r - 6, r - 6, null, copper, 5)
      for (let i = 0; i < spokes; i++)
        at(0, 0, (tau * i) / spokes, () => {
          line([0, 0, 0, -r + 5], gold, 4)
          line([1, 0, 1, -r + 5], pale, 1)
          bead(0, -r + 4, 2, pale)
        })
      oval(0, 0, r * 0.21, r * 0.21, brass(-r * 0.21, r * 0.42), gold)
      bead(0, 0, 4, ink)
    })
  }
  function arrow(x1, y1, x2, y2, color = gold, width = 2, head = 7) {
    line([x1, y1, x2, y2], color, width)
    const a = Math.atan2(y2 - y1, x2 - x1)
    line(
      [
        x2 - head * Math.cos(a - 0.52),
        y2 - head * Math.sin(a - 0.52),
        x2,
        y2,
        x2 - head * Math.cos(a + 0.52),
        y2 - head * Math.sin(a + 0.52),
      ],
      color,
      width,
    )
  }
  function hatch(x, y, w, h, step = 10, color = '#e0b76c26', width = 0.8) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, 0)
    ctx.clip()
    for (let u = -h; u < w + h; u += step) line([x + u, y, x + u - h, y + h], color, width)
    ctx.restore()
  }
  return { ctx, box, oval, line, shape, wash, brass, glow, bead, star, at, fade, flow, flame, vapor, wheel, arrow, hatch }
}
