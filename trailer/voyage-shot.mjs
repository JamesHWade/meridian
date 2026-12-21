/*
 * The Veiled Sea / Emberhold
 *
 * This is deliberately a self-contained canvas shot.  The trailer renderer
 * calls it once per frame with a clean 1920 x 1080 context; keeping all the
 * drawing here means the shot can also be rendered by the offline frame
 * checker without booting Meridian itself.
 */

const TAU = Math.PI * 2
const WORLD_W = 1672
const WORLD_H = 941

const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n))
const lerp = (a, b, n) => a + (b - a) * n
const smooth = (n) => {
  n = clamp(n)
  return n * n * (3 - 2 * n)
}
const smoother = (n) => {
  n = clamp(n)
  return n * n * n * (n * (n * 6 - 15) + 10)
}
const easeOut = (n) => 1 - Math.pow(1 - clamp(n), 3)

const route = [
  // Clear water just east of Port Meridian.  The broad first bend keeps the
  // hull out of the red-roofed trees and over the open channel above the
  // shell island.
  [545, 429],
  [652, 429],
  [736, 376],
  [861, 376],
  [972, 376],
  [1026, 362],
  [1112, 332],
]

function cubic(a, b, c, d, t) {
  const u = 1 - t
  return [
    u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
    u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
  ]
}

function routePoint(t) {
  t = clamp(t)
  const scaled = t * 2
  if (scaled <= 1) {
    return cubic(route[0], route[1], route[2], route[3], scaled)
  }
  return cubic(route[3], route[4], route[5], route[6], scaled - 1)
}

function routeTangent(t) {
  const d = 0.002
  const a = routePoint(clamp(t - d))
  const b = routePoint(clamp(t + d))
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length = Math.hypot(dx, dy) || 1
  return [dx / length, dy / length]
}

function imageReady(image) {
  return Boolean(
    image && (image.complete === undefined || image.complete) && (image.naturalWidth || image.width),
  )
}

function imageSize(image, fallbackW, fallbackH) {
  return [
    image?.naturalWidth || image?.width || fallbackW,
    image?.naturalHeight || image?.height || fallbackH,
  ]
}

function drawOceanBase(ctx, width, height) {
  const ocean = ctx.createLinearGradient(0, 0, 0, height)
  ocean.addColorStop(0, '#082d68')
  ocean.addColorStop(0.42, '#075083')
  ocean.addColorStop(0.8, '#063b73')
  ocean.addColorStop(1, '#031d4b')
  ctx.fillStyle = ocean
  ctx.fillRect(0, 0, width, height)
}

function drawMap(ctx, image, camera, scale, width, height) {
  if (!imageReady(image)) return
  ctx.save()
  ctx.translate(width * 0.5, height * 0.5)
  ctx.scale(scale, scale)
  ctx.translate(-camera[0], -camera[1])
  ctx.drawImage(image, 0, 0, WORLD_W, WORLD_H)
  ctx.restore()
}

function worldToScreen(world, camera, scale, width, height) {
  return [width * 0.5 + (world[0] - camera[0]) * scale, height * 0.5 + (world[1] - camera[1]) * scale]
}

function withWorld(ctx, camera, scale, width, height, draw) {
  ctx.save()
  ctx.translate(width * 0.5, height * 0.5)
  ctx.scale(scale, scale)
  ctx.translate(-camera[0], -camera[1])
  draw()
  ctx.restore()
}

function drawRoute(ctx, progress, camera, scale, width, height, time) {
  // A quiet underglow makes the route survive a bright island without turning
  // it into a UI line.  The dotted stroke itself is hand-placed below so its
  // rhythm remains stable at every render size.
  withWorld(ctx, camera, scale, width, height, () => {
    ctx.save()
    ctx.globalAlpha = 0.13 + 0.12 * smooth(progress)
    ctx.strokeStyle = '#c9ecdf'
    ctx.lineWidth = 7 / scale
    ctx.lineCap = 'round'
    ctx.setLineDash([4 / scale, 28 / scale])
    ctx.lineDashOffset = (-time * 38) / scale
    ctx.beginPath()
    ctx.moveTo(route[0][0], route[0][1])
    ctx.bezierCurveTo(route[1][0], route[1][1], route[2][0], route[2][1], route[3][0], route[3][1])
    ctx.bezierCurveTo(route[4][0], route[4][1], route[5][0], route[5][1], route[6][0], route[6][1])
    ctx.stroke()
    ctx.restore()

    const count = 52
    for (let i = 0; i <= count * progress; i += 1) {
      const u = i / count
      const p = routePoint(u)
      const pulse = 0.55 + 0.45 * Math.sin(time * 5.5 - i * 0.78)
      ctx.beginPath()
      ctx.fillStyle = `rgba(246, 239, 179, ${0.54 + 0.43 * pulse})`
      ctx.arc(p[0], p[1], (3.6 + pulse * 2.1) / scale, 0, TAU)
      ctx.fill()
    }

    const current = routePoint(progress)
    const halo = ctx.createRadialGradient(current[0], current[1], 0, current[0], current[1], 28 / scale)
    halo.addColorStop(0, 'rgba(255,248,190,.65)')
    halo.addColorStop(0.25, 'rgba(255,222,114,.2)')
    halo.addColorStop(1, 'rgba(255,211,105,0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(current[0], current[1], 28 / scale, 0, TAU)
    ctx.fill()
  })
}

function drawSeaDetails(ctx, camera, scale, width, height, time) {
  withWorld(ctx, camera, scale, width, height, () => {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.lineCap = 'round'
    for (let i = 0; i < 34; i += 1) {
      const x = 38 + ((i * 293) % 1550)
      const y = 34 + ((i * 157) % 820)
      const drift = Math.sin(time * 0.55 + i * 1.9) * 5
      const alpha = 0.045 + 0.065 * (0.5 + 0.5 * Math.sin(time * 1.7 + i * 2.1))
      ctx.strokeStyle = `rgba(199,244,245,${alpha})`
      ctx.lineWidth = (1.25 + (i % 3) * 0.45) / scale
      ctx.beginPath()
      ctx.moveTo(x + drift, y)
      ctx.lineTo(x + 16 + drift, y - 2.5)
      ctx.stroke()
      if (i % 4 === 0) {
        ctx.strokeStyle = `rgba(255,236,181,${alpha * 0.65})`
        ctx.beginPath()
        ctx.moveTo(x + 25 + drift, y + 5)
        ctx.lineTo(x + 42 + drift, y + 2)
        ctx.stroke()
      }
    }
    ctx.restore()
  })
}

function drawMist(ctx, mist, camera, scale, width, height, time, travel) {
  if (!imageReady(mist)) return
  const [iw, ih] = imageSize(mist, 820, 547)
  withWorld(ctx, camera, scale, width, height, () => {
    // The first bank sweeps away from the route; the second peels off the
    // volcanic island as the ship approaches, making the landfall read like a
    // reveal rather than a static illustration.
    const sweepX = 640 - easeOut(clamp(time / 2.3)) * 580
    const sweepY = 410 + Math.sin(time * 0.55) * 18
    ctx.save()
    ctx.globalAlpha = 0.13 * (1 - smooth(clamp(time / 2.2)))
    ctx.drawImage(mist, sweepX - 270, sweepY - 155, 550, 367)
    ctx.restore()

    const reveal = smooth(clamp((time - 1.5) / 3.4))
    const targetX = 1400 + reveal * 390 + Math.sin(time * 0.31) * 9
    const targetY = 130 - reveal * 36 + Math.cos(time * 0.42) * 8
    ctx.save()
    ctx.globalAlpha = 0.92 * (1 - reveal) + 0.04
    ctx.drawImage(mist, targetX - 380, targetY - 220, 760, 507)
    ctx.restore()

    // A small foreground wisp gives the camera a near layer while leaving the
    // lower caption area calm and open.
    ctx.save()
    ctx.globalAlpha = 0.075 + 0.025 * Math.sin(time * 0.7)
    ctx.drawImage(mist, 920 + time * 15, 640, iw * 0.39, ih * 0.39)
    ctx.restore()
  })
}

function drawWake(ctx, progress, camera, scale, width, height, time) {
  if (progress < 0.002) return
  withWorld(ctx, camera, scale, width, height, () => {
    const tangent = routeTangent(progress)
    const normal = [-tangent[1], tangent[0]]
    const wakeLength = 0.19 + 0.095 * smooth(progress)
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.lineCap = 'round'

    for (let lane = -1; lane <= 1; lane += 1) {
      ctx.beginPath()
      for (let i = 0; i <= 20; i += 1) {
        const q = i / 20
        const u = clamp(progress - q * wakeLength)
        const p = routePoint(u)
        const spread = q * q * (11 + 12 * smooth(progress)) * lane
        const flutter = Math.sin(time * 4.2 + i * 0.9 + lane) * q * 2.8
        const x = p[0] + normal[0] * (spread + flutter)
        const y = p[1] + normal[1] * (spread + flutter) + 6
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.strokeStyle = lane === 0 ? 'rgba(229,253,251,.65)' : 'rgba(191,246,243,.38)'
      ctx.lineWidth = (lane === 0 ? 5.5 : 3.2) / scale
      ctx.stroke()
    }

    for (let i = 0; i < 18; i += 1) {
      const q = (i + 0.5) / 18
      const u = clamp(progress - q * wakeLength * 1.1)
      const p = routePoint(u)
      const side = (i % 2 ? -1 : 1) * (8 + q * 19)
      const wobble = Math.sin(time * 3.4 + i * 2.7) * (2 + q * 4)
      const x = p[0] + normal[0] * (side + wobble)
      const y = p[1] + normal[1] * (side + wobble) + 7
      const r = (1.3 + (1 - q) * 2.8) / scale
      ctx.fillStyle = `rgba(242,255,247,${0.2 + (1 - q) * 0.44})`
      ctx.beginPath()
      ctx.ellipse(x, y, r * 1.7, r * 0.72, 0, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  })
}

function drawEmberholdGlow(ctx, time, camera, scale, width, height) {
  const target = worldToScreen([1426, 92], camera, scale, width, height)
  const landfall = smooth(clamp((time - 3.15) / 1.6))
  if (landfall <= 0) return
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  const glow = ctx.createRadialGradient(target[0], target[1], 12, target[0], target[1], 310 * landfall)
  glow.addColorStop(0, `rgba(255,155,51,${0.22 * landfall})`)
  glow.addColorStop(0.25, `rgba(247,93,26,${0.1 * landfall})`)
  glow.addColorStop(1, 'rgba(235,53,20,0)')
  ctx.fillStyle = glow
  ctx.fillRect(target[0] - 360, target[1] - 360, 720, 720)

  ctx.lineCap = 'round'
  for (let i = 0; i < 28; i += 1) {
    const phase = (time * (0.42 + (i % 5) * 0.075) + i * 0.137) % 1
    const x = target[0] + Math.sin(i * 4.71) * (23 + (i % 7) * 13) + phase * Math.sin(i * 1.7) * 24
    const y = target[1] + 30 - phase * (60 + (i % 5) * 20)
    const r = 1.2 + (i % 3) * 0.65
    const alpha = landfall * (1 - phase) * (0.35 + (i % 4) * 0.12)
    ctx.fillStyle = `rgba(255,${118 + (i % 3) * 34},48,${alpha})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.fill()
    if (i % 5 === 0) {
      ctx.strokeStyle = `rgba(255,199,100,${alpha * 0.6})`
      ctx.lineWidth = 1.3
      ctx.beginPath()
      ctx.moveTo(x - 4, y + 5)
      ctx.lineTo(x + 2, y - 5)
      ctx.stroke()
    }
  }
  ctx.restore()
}

function drawBirds(ctx, camera, scale, width, height, time) {
  const flock = [
    [470, 190, 0.9],
    [523, 168, 0.75],
    [570, 205, 1.15],
    [1120, 430, 0.65],
  ]
  withWorld(ctx, camera, scale, width, height, () => {
    ctx.save()
    ctx.strokeStyle = 'rgba(255,247,214,.6)'
    ctx.lineCap = 'round'
    for (let i = 0; i < flock.length; i += 1) {
      const [x, y, s] = flock[i]
      const wing = 3 + Math.sin(time * 6 + i * 2.4) * 2.6
      ctx.lineWidth = 1.5 / scale
      ctx.beginPath()
      ctx.moveTo(x - 6 * s, y + wing * 0.2)
      ctx.quadraticCurveTo(x - 2 * s, y - wing, x, y)
      ctx.quadraticCurveTo(x + 2 * s, y - wing, x + 6 * s, y + wing * 0.2)
      ctx.stroke()
    }
    ctx.restore()
  })
}

function drawSpray(ctx, ship, progress, camera, scale, width, height, time) {
  const tangent = routeTangent(progress)
  const [nx, ny] = [-tangent[1], tangent[0]]
  const bow = [ship[0] + 89, ship[1] - 48]
  withWorld(ctx, camera, scale, width, height, () => {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (let i = 0; i < 16; i += 1) {
      const age = (time * (0.9 + (i % 4) * 0.16) + i * 0.19) % 1
      const side = ((i % 5) - 2) * 2.6
      const x = bow[0] + age * (28 + (i % 3) * 8) + nx * side
      const y = bow[1] + ny * side - age * (12 + (i % 4) * 4) + Math.sin(i * 5.1 + time * 4) * 3
      const alpha = (1 - age) * (0.25 + (i % 4) * 0.12)
      const radius = (1.05 + (i % 3) * 0.55) / scale
      ctx.fillStyle = `rgba(235,255,249,${alpha})`
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  })
}

function drawShip(ctx, ship, progress, camera, scale, width, height, time, image) {
  if (!imageReady(image)) return
  const size = 201 - 6 * smooth(clamp((progress - 0.22) / 0.78))
  const [sx, sy] = worldToScreen(ship, camera, scale, width, height)
  const tangent = routeTangent(progress)
  const angle = Math.atan2(tangent[1], tangent[0]) * 0.14 + 0.024 * Math.sin(time * 5.1)
  const screenSize = size * scale

  ctx.save()
  ctx.globalAlpha = 0.3
  ctx.filter = 'blur(12px)'
  ctx.fillStyle = '#05152d'
  ctx.beginPath()
  ctx.ellipse(
    sx - screenSize * 0.02,
    sy + screenSize * 0.05,
    screenSize * 0.37,
    screenSize * 0.085,
    angle,
    0,
    TAU,
  )
  ctx.fill()
  ctx.restore()

  // A restrained warm halo separates the illustrated sprite from the blue
  // water without making the vessel look like a UI cursor.
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  const halo = ctx.createRadialGradient(
    sx,
    sy - screenSize * 0.33,
    0,
    sx,
    sy - screenSize * 0.33,
    screenSize * 0.55,
  )
  halo.addColorStop(0, 'rgba(255,230,144,.14)')
  halo.addColorStop(1, 'rgba(255,191,74,0)')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(sx, sy - screenSize * 0.33, screenSize * 0.55, 0, TAU)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.translate(sx, sy + Math.cos(time * 6) * 4)
  ctx.rotate(angle)
  ctx.globalAlpha = 0.98
  ctx.drawImage(image, -screenSize * 0.5, -screenSize * 0.82, screenSize, screenSize)
  // Rolling foam immediately below the hull, in the same local coordinates.
  ctx.scale(screenSize, screenSize)
  ctx.globalCompositeOperation = 'screen'
  for (let i = 0; i < 68; i++) {
    const u = (i * 0.61803 - time * 0.27 + 3) % 1
    const x = -0.394 + u * 0.758
    let y =
      0.166 -
      0.12 * (u - 0.55) ** 2 -
      0.15 * Math.abs(u - 0.55) ** 1.4 +
      0.009 * Math.sin(i * 142 + time * 9)
    ctx.fillStyle = 'rgba(176,248,255,' + (0.32 + 0.33 * Math.cos(i * 18 + time * 6)) + ')'
    ctx.beginPath()
    ctx.ellipse(x, y, 0.023, 0.0045, 0.32 - 0.55 * u, 0, TAU)
    ctx.fill()
  }
  ctx.restore()

  // A pinprick of sunlight runs along the figurehead and the forward rail.
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.strokeStyle = `rgba(255,239,159,${0.3 + 0.08 * Math.sin(time * 4)})`
  ctx.lineWidth = 1.7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(sx + screenSize * 0.37, sy - screenSize * 0.37)
  ctx.lineTo(sx + screenSize * 0.45, sy - screenSize * 0.33)
  ctx.stroke()
  ctx.restore()
}

function drawCompass(ctx, compass, time, travel, width, height) {
  if (!imageReady(compass)) return
  const alpha = 0.58 * (1 - smooth(clamp((time - 0.82) / 0.95)))
  if (alpha <= 0) return
  const size = 68 + 15 * smooth(clamp(time / 0.7))
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(164, 150)
  ctx.rotate(-0.18 + time * 0.42 + travel * 0.75)
  ctx.globalCompositeOperation = 'screen'
  ctx.drawImage(compass, -size * 0.5, -size * 0.5, size, size)
  ctx.restore()
}

function drawAtmosphere(ctx, width, height, time) {
  // A soft grade and low sea haze protect the title-safe lower fifth.  It is a
  // gradient, not a bar, so the shot still reaches the frame edges naturally.
  const grade = ctx.createLinearGradient(0, 0, 0, height)
  grade.addColorStop(0, 'rgba(4,13,46,.22)')
  grade.addColorStop(0.28, 'rgba(3,20,50,0)')
  grade.addColorStop(0.72, 'rgba(3,19,49,.03)')
  grade.addColorStop(1, 'rgba(2,11,35,.74)')
  ctx.fillStyle = grade
  ctx.fillRect(0, 0, width, height)

  const haze = ctx.createLinearGradient(0, height * 0.69, 0, height)
  haze.addColorStop(0, 'rgba(4,25,59,0)')
  haze.addColorStop(0.56, 'rgba(4,24,58,.18)')
  haze.addColorStop(1, 'rgba(2,15,43,.62)')
  ctx.fillStyle = haze
  ctx.fillRect(0, height * 0.68, width, height * 0.32)

  const sheen = ctx.createLinearGradient(0, height * 0.11, width, height * 0.42)
  sheen.addColorStop(0, 'rgba(255,218,136,.025)')
  sheen.addColorStop(0.5, 'rgba(255,242,191,.04)')
  sheen.addColorStop(1, 'rgba(255,168,77,0)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, width, height * 0.58)

  // Very subtle breathing in the atmosphere; never enough to read as a fade.
  ctx.fillStyle = `rgba(255,185,92,${0.008 + 0.005 * Math.sin(time * 1.4)})`
  ctx.fillRect(0, 0, width, height)
}

/**
 * Render the 14–20 second Veiled Sea / Emberhold trailer shot.
 *
 * @param {CanvasRenderingContext2D} ctx A 1920 x 1080 canvas context.
 * @param {Record<string, HTMLImageElement>} art Loaded images keyed by basename.
 * @param {number} t Local shot time in seconds, clamped to [0, 6].
 */
export function voyageShot(ctx, art = {}, t = 0) {
  const width = 1920
  const height = 1080
  const time = clamp(Number.isFinite(Number(t)) ? Number(t) : 0, 0, 6)
  const travel = smoother(clamp((time - 0.45) / 4.72))
  const ship = routePoint(travel)

  // Scale rises into the approach and relaxes just enough for the final
  // landfall frame to breathe.  The camera looks slightly ahead of the bow.
  // It is intentionally much tighter at Emberhold: the volcano and the ship
  // should be legible as hero subjects, not tiny marks on a map.
  let scale
  if (time < 1.05) scale = lerp(1.33, 1.44, smooth(time / 1.05))
  else if (time < 4.35) scale = lerp(1.44, 1.78, smooth((time - 1.05) / 3.3))
  else if (time < 5.05) scale = lerp(1.78, 2.16, easeOut((time - 4.35) / 0.7))
  else scale = lerp(2.16, 2.12, smooth((time - 5.05) / 0.95))
  const lookAhead = lerp(267, 167, smooth(travel))
  // Lift the horizon during the close approach so the ship remains over open
  // water in the lower half while Emberhold's crater and gates stay dominant.
  const landfallLift = 96 * smooth(clamp((time - 2.55) / 1.85))
  const desiredCamera = [ship[0] + lookAhead, ship[1] + lerp(13, -2, travel) - landfallLift]
  // Never expose the ocean backing plate.  The map is scaled above cover and
  // the camera stays inside its valid source rectangle at every keyframe.
  const camera = [
    clamp(desiredCamera[0], width / (2 * scale), WORLD_W - width / (2 * scale)),
    clamp(desiredCamera[1], height / (2 * scale), WORLD_H - height / (2 * scale)),
  ]

  ctx.save()
  ctx.clearRect(0, 0, width, height)
  drawOceanBase(ctx, width, height)
  drawMap(ctx, art.isles, camera, scale, width, height)
  drawSeaDetails(ctx, camera, scale, width, height, time)
  drawMist(ctx, art.mist, camera, scale, width, height, time, travel)
  drawRoute(ctx, travel, camera, scale, width, height, time)
  drawWake(ctx, travel, camera, scale, width, height, time)
  drawEmberholdGlow(ctx, time, camera, scale, width, height)
  drawBirds(ctx, camera, scale, width, height, time)
  drawSpray(ctx, ship, travel, camera, scale, width, height, time)
  drawShip(ctx, ship, travel, camera, scale, width, height, time, art.caravel)
  drawCompass(ctx, art.compass, time, travel, width, height)
  drawAtmosphere(ctx, width, height, time)
  ctx.restore()
}
