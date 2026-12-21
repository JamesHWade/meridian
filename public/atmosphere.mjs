const TAU = Math.PI * 2

const WATER = [
  [
    [0.67, 0.82, 0.31, 0.17],
    [0.49, 0.73, 0.17, 0.18],
    [0.49, 0.53, 0.045, 0.19],
    [0.72, 0.56, 0.05, 0.19],
  ],
  [
    [0.6, 0.26, 0.24, 0.15],
    [0.39, 0.5, 0.14, 0.18],
    [0.63, 0.68, 0.22, 0.17],
    [0.73, 0.88, 0.22, 0.12],
    [0.18, 0.28, 0.12, 0.17],
  ],
  [
    [0.18, 0.19, 0.18, 0.13],
    [0.75, 0.19, 0.2, 0.17],
    [0.5, 0.48, 0.29, 0.29],
    [0.78, 0.73, 0.19, 0.17],
    [0.28, 0.86, 0.23, 0.12],
    [0.06, 0.56, 0.12, 0.2],
  ],
  [
    [0.5, 0.4, 0.45, 0.06],
    [0.52, 0.91, 0.48, 0.06],
    [0.08, 0.17, 0.08, 0.08],
    [0.43, 0.68, 0.05, 0.18],
  ],
]
const SITES = [
  [
    [0.5, 0.44],
    [0.22, 0.27],
    [0.75, 0.25],
    [0.85, 0.55],
    [0.59, 0.76],
  ],
  [
    [0.5, 0.43],
    [0.2, 0.23],
    [0.78, 0.23],
    [0.86, 0.55],
    [0.57, 0.78],
  ],
  [
    [0.5, 0.45],
    [0.2, 0.23],
    [0.78, 0.23],
    [0.86, 0.55],
    [0.57, 0.78],
  ],
  [
    [0.1, 0.42],
    [0.3, 0.31],
    [0.55, 0.32],
    [0.82, 0.28],
  ],
]
const SEASONS = [
  { mote: '#fff2be', glint: '#d9fbf5' },
  { mote: '#ffe5a1', glint: '#e8fff8' },
  { mote: '#f1a45e', glint: '#d5f5e9' },
  { mote: '#eaf7ff', glint: '#efffff' },
]

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const randomizer = (seed) => {
  let value = seed >>> 0
  return () => (value = (value * 1664525 + 1013904223) >>> 0) / 4294967296
}

export function animate(canvas, regionIndex = 0, seasonIndex = 0) {
  if (!canvas || typeof canvas.getContext !== 'function') return () => {}
  const context = canvas.getContext('2d')
  if (!context) return () => {}
  const region = clamp(Number(regionIndex) || 0, 0, 3) | 0
  const season = clamp(Number(seasonIndex) || 0, 0, 3) | 0
  const random = randomizer((region + 1) * 7919 + (season + 1) * 104729)
  const palette = SEASONS[season]
  const [glints, motes, sparkles, flocks] = [[], [], [], []]
  let [width, height, unit, elapsed, last, frame] = [1, 1, 1, 0, 0, null]
  let [disposed, paused] = [false, false]

  WATER[region].forEach((zone) => {
    const count = region === 2 ? 5 : 4
    for (let i = 0; i < count; i++) {
      const a = random() * TAU
      const radius = Math.sqrt(random())
      glints.push({
        x: zone[0] + Math.cos(a) * zone[2] * radius,
        y: zone[1] + Math.sin(a) * zone[3] * radius,
        phase: random() * TAU,
        length: 0.006 + random() * 0.018,
        drift: 0.001 + random() * 0.002,
      })
    }
  })
  for (let i = 0; i < (season === 3 ? 12 : 16); i++) {
    motes.push({
      x: random(),
      y: random(),
      phase: random() * TAU,
      angle: random() * TAU,
      vx: (random() - 0.5) * (season === 2 ? 0.018 : 0.009),
      vy: season === 0 ? -0.004 - random() * 0.004 : 0.004 + random() * 0.008,
      spin: (random() - 0.5) * 2,
      size: 0.0018 + random() * 0.0035,
    })
  }
  SITES[region].forEach(([x, y], i) =>
    sparkles.push({
      x: x + (random() - 0.5) * 0.025,
      y: y + (random() - 0.5) * 0.025,
      phase: random() * TAU,
      speed: 0.55 + random() * 0.65,
      size: 0.002 + (i % 2) * 0.001,
    }),
  )
  const flockCount = season === 3 ? 1 : region === 2 ? 3 : 2
  for (let i = 0; i < flockCount; i++)
    flocks.push({
      x: random(),
      y: 0.13 + random() * 0.5,
      speed: 0.006 + random() * 0.008,
      phase: random() * TAU,
      period: 23 + random() * 17,
    })

  const resize = () => {
    const rect = canvas.getBoundingClientRect?.()
    width = Math.max(1, rect?.width || canvas.clientWidth || canvas.width || 1)
    height = Math.max(1, rect?.height || canvas.clientHeight || canvas.height || 1)
    unit = Math.min(width, height)
    const ratio = Math.min(2, globalThis.devicePixelRatio || 1)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    context.setTransform?.(ratio, 0, 0, ratio, 0, 0)
  }
  const now = () => globalThis.performance?.now?.() || Date.now()
  const raf = globalThis.requestAnimationFrame
    ? (callback) => globalThis.requestAnimationFrame(callback)
    : (callback) => setTimeout(() => callback(now()), 16)
  const caf = globalThis.cancelAnimationFrame
    ? (handle) => globalThis.cancelAnimationFrame(handle)
    : (handle) => clearTimeout(handle)
  const documentRef = typeof document === 'undefined' ? null : document
  paused = documentRef?.hidden === true
  const media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') || null

  const draw = (time) => {
    context.clearRect(0, 0, width, height)
    context.save()
    context.lineCap = 'round'
    context.strokeStyle = palette.glint
    for (const glint of glints) {
      const pulse = 0.1 + 0.22 * ((Math.sin(time * 0.0011 + glint.phase) + 1) / 2)
      const x = (glint.x + Math.sin(time * glint.drift + glint.phase) * 0.002) * width
      const y = glint.y * height
      context.globalAlpha = pulse
      context.lineWidth = Math.max(0.45, unit * 0.0011)
      context.beginPath()
      context.moveTo(x - unit * glint.length, y)
      context.lineTo(x + unit * glint.length, y - unit * 0.0015)
      context.stroke()
    }
    context.restore()

    context.save()
    context.fillStyle = palette.mote
    for (const mote of motes) {
      mote.x += (mote.vx * (time - (mote.last ?? time))) / 1000
      mote.y += (mote.vy * (time - (mote.last ?? time))) / 1000
      mote.last = time
      mote.angle += mote.spin * 0.002
      if (mote.y < -0.04) mote.y = 1.04
      if (mote.y > 1.04) mote.y = -0.04
      if (mote.x < -0.04) mote.x = 1.04
      if (mote.x > 1.04) mote.x = -0.04
      const alpha = 0.16 + 0.18 * ((Math.sin(time * 0.0013 + mote.phase) + 1) / 2)
      context.globalAlpha = alpha
      const x = mote.x * width
      const y = mote.y * height
      const size = unit * mote.size
      if (season === 2) {
        context.save()
        context.translate(x, y)
        context.rotate(mote.angle)
        context.fillRect(-size, -size * 0.35, size * 2, size * 0.7)
        context.restore()
      } else {
        context.beginPath()
        context.arc(x, y, size, 0, TAU)
        context.fill()
      }
    }
    context.restore()

    context.save()
    context.strokeStyle = '#fff9d9'
    context.lineWidth = Math.max(0.55, unit * 0.0012)
    context.lineCap = 'round'
    for (const sparkle of sparkles) {
      const pulse = Math.max(0, Math.sin(time * 0.001 * sparkle.speed + sparkle.phase))
      if (pulse < 0.06) continue
      const x = sparkle.x * width
      const y = sparkle.y * height
      const radius = unit * sparkle.size * (0.7 + pulse)
      context.globalAlpha = 0.08 + pulse * 0.25
      context.beginPath()
      context.moveTo(x - radius, y)
      context.lineTo(x + radius, y)
      context.moveTo(x, y - radius)
      context.lineTo(x, y + radius)
      context.stroke()
    }
    context.restore()

    context.save()
    context.strokeStyle = '#fffdf5'
    context.lineWidth = Math.max(0.55, unit * 0.0011)
    const seconds = time / 1000
    for (const flock of flocks) {
      const cycle = (seconds / flock.period + flock.phase / TAU) % 1
      const visibility = cycle < 0.5 ? Math.sin(cycle * TAU) : 0
      if (visibility < 0.015) continue
      const x = ((flock.x + seconds * flock.speed) % 1.18) - 0.09
      const y = flock.y + Math.sin(seconds * 0.18 + flock.phase) * 0.014
      context.globalAlpha = 0.12 + visibility * 0.24
      for (let i = 0; i < 3; i++) {
        const bx = (x + (i - 1) * 0.012 + Math.sin(seconds * 0.4 + i) * 0.002) * width
        const by = (y + (i % 2) * 0.009) * height
        const span = unit * (0.006 + i * 0.0007)
        const wing = Math.sin(seconds * 5.2 + flock.phase + i * 0.8) * unit * 0.004
        context.beginPath()
        context.moveTo(bx - span, by + wing)
        context.quadraticCurveTo(bx - span * 0.35, by, bx, by)
        context.quadraticCurveTo(bx + span * 0.35, by, bx + span, by - wing)
        context.stroke()
      }
    }
    context.restore()
  }

  const reduced = () => media?.matches === true
  const shouldRun = () => !disposed && !paused && !reduced()
  const tick = (timestamp) => {
    frame = null
    if (!shouldRun()) return
    const delta = last ? Math.min(0.05, (timestamp - last) / 1000) : 0
    last = timestamp
    elapsed += delta
    draw(elapsed * 1000)
    frame = raf(tick)
  }
  const schedule = () => {
    if (shouldRun() && frame === null) {
      last = now()
      frame = raf(tick)
    }
  }
  const stop = () => {
    if (frame !== null) {
      caf(frame)
      frame = null
    }
  }
  const onVisibility = () => {
    paused = documentRef.hidden
    paused ? stop() : schedule()
  }
  const onMotionChange = () => {
    stop()
    draw(elapsed * 1000)
    schedule()
  }

  resize()
  draw(0)
  if (documentRef) documentRef.addEventListener('visibilitychange', onVisibility)
  if (media?.addEventListener) media.addEventListener('change', onMotionChange)
  else media?.addListener?.(onMotionChange)
  const observer = globalThis.ResizeObserver ? new globalThis.ResizeObserver(resize) : null
  if (observer) observer.observe(canvas)
  else globalThis.addEventListener?.('resize', resize)
  schedule()

  return () => {
    disposed = true
    stop()
    observer?.disconnect()
    if (!observer) globalThis.removeEventListener?.('resize', resize)
    documentRef?.removeEventListener('visibilitychange', onVisibility)
    if (media?.removeEventListener) media.removeEventListener('change', onMotionChange)
    else media?.removeListener?.(onMotionChange)
    context.clearRect(0, 0, width, height)
  }
}
