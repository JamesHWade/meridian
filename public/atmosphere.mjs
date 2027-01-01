import { atmosphereFor, seasonPalettes, maps } from './world.mjs'

const TAU = Math.PI * 2

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const randomizer = (seed) => {
  let value = seed >>> 0
  return () => (value = (value * 1664525 + 1013904223) >>> 0) / 4294967296
}

export function animate(canvas, regionIndex = 0, seasonIndex = 0) {
  if (!canvas || typeof canvas.getContext !== 'function') return () => {}
  const context = canvas.getContext('2d')
  if (!context) return () => {}
  const isSea = regionIndex === 'sea' || Number(regionIndex) >= maps.length
  const isNamedRealm = typeof regionIndex === 'string' && regionIndex !== 'sea'
  const region = isSea ? maps.length : clamp(Number(regionIndex) || 0, 0, maps.length - 1) | 0
  const season = clamp(Number(seasonIndex) || 0, 0, seasonPalettes.length - 1) | 0
  const atmo = atmosphereFor(isNamedRealm ? regionIndex : isSea ? 'sea' : region)
  const seedKey = isNamedRealm
    ? [...regionIndex].reduce((n, c) => n + c.charCodeAt(0), 17)
    : region + 1
  const random = randomizer(seedKey * 7919 + (season + 1) * 104729)
  const palette = seasonPalettes[season]
  const [glints, motes, sparkles, flocks] = [[], [], [], []]
  let [width, height, unit, elapsed, last, frame] = [1, 1, 1, 0, 0, null]
  let [disposed, paused] = [false, false]

  const glintsPerZone = atmo.glintsPerZone || 4
  atmo.water.forEach((raw) => {
    // Named realms store water zones as [left, top, width, height]; regions and sea use [cx, cy, rx, ry].
    const zone = isNamedRealm ? [raw[0] + raw[2] / 2, raw[1] + raw[3] / 2, raw[2] / 2, raw[3] / 2] : raw
    for (let i = 0; i < glintsPerZone; i++) {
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
  atmo.sparkles.forEach(([x, y], i) =>
    sparkles.push({
      x: x + (random() - 0.5) * 0.025,
      y: y + (random() - 0.5) * 0.025,
      phase: random() * TAU,
      speed: 0.55 + random() * 0.65,
      size: 0.002 + (i % 2) * 0.001,
    }),
  )
  const flockCount = season === 3 ? 1 : atmo.flocks || 2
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
    if (!reduced()) draw(elapsed * 1000)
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
    if (reduced()) return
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
      const dt = (time - (mote.last ?? time)) / 1000
      mote.x += mote.vx * dt
      mote.y += mote.vy * dt
      mote.last = time
      mote.angle += mote.spin * dt * 0.16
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
        context.beginPath()
        context.moveTo(-size * 1.25, 0)
        context.quadraticCurveTo(0, -size * 0.72, size * 1.25, 0)
        context.quadraticCurveTo(0, size * 0.72, -size * 1.25, 0)
        context.fill()
        context.restore()
      } else {
        context.beginPath()
        context.arc(x, y, size, 0, TAU)
        context.fill()
      }
    }
    context.restore()

    context.save()
    context.fillStyle = '#fff9d9'
    for (const sparkle of sparkles) {
      const pulse = Math.max(0, Math.sin(time * 0.001 * sparkle.speed + sparkle.phase))
      if (pulse < 0.06) continue
      const x = sparkle.x * width
      const y = sparkle.y * height
      const r = unit * sparkle.size * (0.75 + pulse * 0.95)
      const w = r * 0.24
      context.globalAlpha = 0.08 + pulse * 0.26
      context.beginPath()
      context.moveTo(x, y - r)
      context.quadraticCurveTo(x + w * 0.4, y - w * 0.4, x + r, y)
      context.quadraticCurveTo(x + w * 0.4, y + w * 0.4, x, y + r)
      context.quadraticCurveTo(x - w * 0.4, y + w * 0.4, x - r, y)
      context.quadraticCurveTo(x - w * 0.4, y - w * 0.4, x, y - r)
      context.fill()
    }
    context.restore()

    context.save()
    context.strokeStyle = '#fffdf5'
    context.lineCap = 'round'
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
        const wing = Math.sin(seconds * 5.2 + flock.phase + i * 0.8) * unit * 0.0038
        const arch = -Math.abs(wing) * 0.35 - unit * 0.0008
        context.beginPath()
        context.moveTo(bx - span, by + wing)
        context.quadraticCurveTo(bx - span * 0.42, by + arch, bx, by)
        context.quadraticCurveTo(bx + span * 0.42, by + arch, bx + span, by + wing)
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
