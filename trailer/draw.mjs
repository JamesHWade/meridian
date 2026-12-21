// Transparent sprite layers, camera work and typography for the trailer.
export const w = 1920,
  h = 1080,
  tau = 2 * Math.PI,
  gold = '#ffd888',
  cream = '#fff6d8'
export const clamp = (x) => Math.min(1, Math.max(0, x))
export const mix = (a, b, t) => a + (b - a) * t
export const rise = (t, a, b) => clamp((t - a) / (b - a))
export const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
export const ease = (x) => 1 - (1 - clamp(x)) ** 3
export const step = (t, a, b) => smooth(rise(t, a, b))
export const pop = (x) => 1 + (clamp(x) - 1) ** 2 * (2.7 * (clamp(x) - 1) + 1.7)
export const rand = (n) => {
  let k = Math.sin((n + 7.3) * 241.97) * 5638.714
  return k - Math.floor(k)
}
export function local(c, x, y, s, r, draw) {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  c.rotate(r)
  draw()
  c.restore()
}
export function alpha(c, n, fn) {
  if (n <= 0) return
  c.save()
  c.globalAlpha *= clamp(n)
  fn()
  c.restore()
}
export function gradient(c, x, y, u, v, ...colors) {
  let g = c.createLinearGradient(x, y, u, v)
  colors.forEach((k, i) => g.addColorStop(i / (colors.length - 1), k))
  return g
}
export function fill(c, color) {
  c.fillStyle = color
  c.fillRect(0, 0, w, h)
}
export function glow(c, x, y, r, k, intensity = 1, squash = 1) {
  if (r <= 0 || intensity <= 0) return
  c.save()
  c.globalAlpha *= clamp(intensity)
  c.translate(x, y)
  c.scale(1, squash)
  let g = c.createRadialGradient(0, 0, 0, 0, 0, r)
  g.addColorStop(0, k)
  g.addColorStop(1, k.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(-r, -r, r * 2, 2 * r)
  c.restore()
}
export function vignette(c, amount = 0.54) {
  const g = c.createRadialGradient(975, 460, 170, 960, 540, 1140)
  g.addColorStop(0, '#03172a00')
  g.addColorStop(0.58, '#04162721')
  g.addColorStop(1, 'rgba(1,12,26,' + amount + ')')
  fill(c, g)
}
export function line(c, x1, y1, x2, y2, color, width) {
  c.beginPath()
  c.moveTo(x1, y1)
  c.lineTo(x2, y2)
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}
export function star(c, x, y, r, k = '#ffffdf', spin = 0) {
  if (r < 0.1) return
  local(c, x, y, r, spin, () => {
    c.beginPath()
    c.moveTo(0, -1)
    for (let i = 0; i < 4; i++) {
      c.quadraticCurveTo(0.08, -0.08, 1, 0)
      c.rotate(tau / 4)
    }
    c.closePath()
    c.fillStyle = k
    c.fill()
  })
}
export function glint(c, x, y, size) {
  if (size <= 0) return
  glow(c, x, y, size * 2, '#ffad30', 0.58)
  glow(c, x, y, size * 3.5, '#ffeb7a', 0.72, 0.055)
  star(c, x, y, size)
}
export function label(
  c,
  str,
  x,
  y,
  size,
  color = cream,
  font = 'Source',
  align = 'center',
  spacing = 0,
  shadow = false,
) {
  c.save()
  c.font = '700 ' + size + 'px ' + font
  c.textAlign = align
  c.textBaseline = 'middle'
  c.letterSpacing = spacing + 'px'
  if (shadow) {
    c.shadowColor = '#000f20'
    c.shadowBlur = 14
    c.shadowOffsetY = 5
  }
  c.fillStyle = color
  c.fillText(str, x, y)
  c.restore()
}
export function serif(c, str, x, y, size, align = 'center', tint = false, tracking = 0) {
  const ink = tint
    ? gradient(c, x, y - size * 0.45, x, y + size * 0.28, '#fffbd3', '#ffe7a1', '#e6a647')
    : gradient(c, x, y - size * 0.42, x, y + size * 0.43, '#fffffe', '#fff8de', '#ffe2a9')
  label(c, str, x, y, size, ink, 'Cinzel', align, tracking, true)
}
export function strokeOrnament(c, x, y, len, scale = 1) {
  for (const d of [1, -1]) {
    line(
      c,
      x + d * 15 * scale,
      y,
      x + d * len,
      y,
      gradient(c, x, y, x + d * len, y, gold, '#ffcd6d99', '#ffcd6d00'),
      1.9 * scale,
    )
    let a = x + d * 27 * scale
    local(c, a, y, scale, 0.785, () => {
      c.fillStyle = gold
      c.fillRect(-3, -3, 6, 6)
    })
  }
  star(c, x, y, 10 * scale, gold)
}
export function caption(c, str, t, duration, size = 81) {
  const p = ease(t / 0.34),
    fade = p * (1 - step(t, duration - 0.23, duration))
  alpha(c, fade, () => {
    fill(c, gradient(c, 0, 626, 0, 1080, '#061a2b00', '#061a2b78', '#021220ed'))
    const y = 911 + (1 - p) * 40
    serif(c, str, 960, y, size)
    strokeOrnament(c, 960, y + 70, 250)
  })
}
const cache = new Map()
export function soften(image, radius) {
  if (!radius) return image
  const k = image.src + ':' + radius
  if (!cache.has(k)) {
    const b = document.createElement('canvas')
    b.width = image.width
    b.height = image.height
    const q = b.getContext('2d')
    q.filter = 'blur(' + radius + 'px)'
    q.drawImage(image, 0, 0)
    cache.set(k, b)
  }
  return cache.get(k)
}
export function camera(c, im, zoom, fx, fy, blur = 0) {
  let width = zoom * w,
    height = (width * im.height) / im.width
  const x = Math.min(-1, Math.max(w - width + 1, w / 2 - fx * width))
  const y = Math.min(-1, Math.max(h - height + 1, h / 2 - fy * height))
  c.drawImage(soften(im, blur), x, y, width, height)
  return (u, v) => [x + width * u, y + height * v]
}
export function image(c, im, x, y, width, foot = 0.5, rot = 0) {
  const height = (width * im.height) / im.width
  local(c, x, y, 1, rot, () => c.drawImage(im, -width / 2, -height * foot, width, height))
}
export function piece(c, art, name, i, x, y, size, ay = 0.95, rot = 0, flip = false) {
  if (size < 0.1) return
  const sheet = art[name],
    cell = sheet.width / 3
  local(c, x, y, 1, rot, () => {
    if (flip) c.scale(-1, 1)
    const cut = name === 'guild' && i === 2 ? 0.905 : 1
    c.drawImage(
      sheet,
      (i % 3) * cell,
      Math.floor(i / 3) * cell,
      cell,
      cell * cut,
      -size / 2,
      -size * ay,
      size,
      size * cut,
    )
  })
}
export function air(c, t, k = 72, night = false) {
  // Wind, with different speeds for foreground and distant dust.
  c.save()
  c.globalCompositeOperation = 'screen'
  for (let i = 0; i < k; i++) {
    const d = rand(i + 40),
      x = ((rand(i) * 2110 + t * (17 + 56 * d)) % 2110) - 90
    const y = 1170 - ((rand(i + 1043) * 1310 + t * (18 + 55 * d)) % 1310) + 16 * Math.sin(t * 1.6 + i)
    const p = (0.5 + 0.5 * Math.cos(i * 1.3 + t * (1.5 + d))) ** 2
    if (p < 0.05) continue
    c.globalAlpha = 0.38 + 0.61 * p
    glow(c, x, y, (4 + 11 * d) * p, night ? '#ff942b' : '#ffef9c', 0.94)
    star(c, x, y, (2 + 5 * d) * p, '#ffffcd', t * 0.46 + i)
  }
  c.restore()
}
export function flock(c, t, x, y, s = 1, n = 8) {
  c.save()
  c.lineCap = 'round'
  for (let i = 0; i < n; i++) {
    const speed = rand(i + 16) * 29 + 112
    let px = x + (speed * t - i * 39) * s,
      py = y + (i % 2 ? -1 : 1) * i * 13 * s + Math.sin(t * 2 + i) * 8 * s
    let b = (10 + rand(i + 40) * 13) * s,
      lift = b * (Math.sin(9 * t + i * 5) * 0.46 + 0.22)
    c.beginPath()
    c.moveTo(px - b, py - lift)
    c.quadraticCurveTo(px - 0.48 * b, py - lift - 3, px, py + 3 * s)
    c.quadraticCurveTo(px + 0.35 * b, py - lift - 3, px + b, py - lift)
    c.strokeStyle = '#20394490'
    c.lineWidth = 4.5 * s
    c.stroke()
    c.strokeStyle = '#fffbe8'
    c.lineWidth = 2.6 * s
    c.stroke()
  }
  c.restore()
}
export function blast(c, x, y, t, size = 1, seed = 0) {
  if (t < 0 || t > 1.5) return
  const progress = clamp(t / 1.5)
  glow(c, x, y, 430 * size, '#ffb828', 0.82 * (1 - progress) ** 6)
  glow(c, x, y, 260 * size, '#fff9d3', 0.92 * (1 - progress) ** 7, 0.24)
  c.save()
  c.globalCompositeOperation = 'screen'
  for (let i = 0; i < 52; i++) {
    const j = i + seed,
      v = rand(j + 12),
      a = rand(j) * tau
    const k = clamp(t / (0.65 + 0.8 * v)),
      r = size * (40 + v * 382) * ease(k)
    const xx = x + Math.cos(a) * r,
      yy = y + Math.sin(a) * r * 0.72 - 135 * size * k + 193 * size * k * k
    c.globalAlpha = (1 - k) ** 0.65
    if (i % 3 === 0) star(c, xx, yy, Math.sin(k * Math.PI) * 24 * size, '#fff7b4', a + t * 3)
    else
      line(
        c,
        xx,
        yy,
        xx + Math.cos(a) * 16 * (1 - k),
        yy + Math.sin(a) * 16 * (1 - k),
        '#ffc657',
        size * (2 + 5 * rand(j + 8)),
      )
  }
  c.restore()
}
export function clouds(c, art, t, amount = 1) {
  alpha(c, 0.84 * amount, () => {
    image(c, art.mist, 74 + t * 54, 1150 - t * 28, 1030, 0.5, -0.08)
    image(c, art.mist, 1960 - t * 61, 1040 + t * 10, 890, 0.5, 0.21)
    image(c, art.mist, 1590 + t * 44, -180, 1070, 0.5, 0.055)
    image(c, art.mist, -85 + t * 37, -36, 920, 0.5, -0.19)
  })
}
export function cloudCut(c, art, t, duration = 0.72) {
  if (Math.abs(t) > duration / 2) return
  let k = t / duration + 0.5
  for (let i = 0; i < 6; i++) {
    let x = mix(3600, -1660, k) + (i % 2 ? 1 : -1) * 420
    let y = 18 + 205 * i + Math.sin(i + 2 * k) * 210
    image(c, art.mist, x, y, 1920 + rand(i) * 390, 0.5, -0.13)
  }
}
