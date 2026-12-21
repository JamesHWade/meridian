import { voyageShot } from './voyage-shot.mjs'
import {
  w,
  h,
  tau,
  gold,
  cream,
  clamp,
  mix,
  rise,
  smooth,
  ease,
  step,
  pop,
  rand,
  local,
  alpha,
  gradient,
  fill,
  glow,
  vignette,
  line,
  star,
  glint,
  label,
  serif,
  strokeOrnament,
  caption,
  camera,
  image,
  piece,
  air,
  flock,
  blast,
  clouds,
  cloudCut,
} from './draw.mjs'

function plate(c, x, y, b, d, rad = 16) {
  function border(i) {
    const a = x - b / 2 + i,
      btm = y + d / 2 - i,
      r = x + b / 2 - i,
      top = y - d / 2 + i
    c.beginPath()
    c.moveTo(a + rad, top)
    c.lineTo(r - rad, top)
    c.quadraticCurveTo(r - rad * 0.9, top + rad * 0.9, r, top + rad)
    c.lineTo(r, btm - rad)
    c.quadraticCurveTo(r - rad * 0.9, btm - rad * 0.9, r - rad, btm)
    c.lineTo(a + rad, btm)
    c.quadraticCurveTo(a + rad * 0.9, btm - rad * 0.9, a, btm - rad)
    c.lineTo(a, top + rad)
    c.quadraticCurveTo(a + rad * 0.9, top + rad * 0.9, a + rad, top)
    c.closePath()
  }
  c.save()
  border(0)
  c.shadowColor = '#001120cd'
  c.shadowBlur = 34
  c.shadowOffsetY = 11
  c.fillStyle = gradient(
    c,
    x - b / 2,
    y - d / 2,
    x - b * 0.38,
    y + d * 0.55,
    '#224455',
    '#122b3c',
    '#071624',
  )
  c.fill()
  c.shadowColor = 'transparent'
  c.strokeStyle = gradient(
    c,
    x - b / 2,
    y,
    x + b / 2,
    y,
    '#d69c50',
    '#ffe5a0',
    '#fff4c4',
    '#c38b45',
    '#fff2b9',
  )
  c.lineWidth = 4
  c.stroke()
  border(9)
  c.strokeStyle = '#f6cc8687'
  c.lineWidth = 1.5
  c.stroke()
  c.restore()
}
function coin(c, x, y, r, rot = 0, spin = 0) {
  local(c, x, y, r / 50, rot, () => {
    const width = Math.max(0.05, Math.abs(Math.cos(spin)))
    c.save()
    c.scale(width, 1)
    for (let i = 4; i >= 0; i--) {
      c.beginPath()
      c.arc((-i * 2) / width, i * 0.7, 49, 0, tau)
      c.fillStyle = i
        ? gradient(c, 0, -49, 0, 49, '#e98605', '#ffcb32', '#a8510a', '#e39515', '#924c0f')
        : gradient(c, -17, -49, 16, 49, '#fff8b2', '#ffd33d', '#f3a120', '#ffc637')
      c.fill()
    }
    c.lineWidth = 3
    c.strokeStyle = '#ffed93'
    c.stroke()
    c.beginPath()
    c.arc(0, 0, 39, 0, tau)
    c.strokeStyle = '#c37815'
    c.lineWidth = 3
    c.stroke()
    for (let i = 0; i < 20; i++) {
      c.fillStyle = '#ffe693'
      c.fillRect(35, -1, 2, 2)
      c.rotate(tau / 20)
    }
    star(c, 0, 2, 31, '#a5510a')
    star(c, 0, -2, 30, '#fff9b5')
    c.restore()
  })
}
function check(c, x, y, s, k) {
  local(c, x, y, s, 0, () => {
    c.beginPath()
    c.roundRect(-38, -38, 76, 76, 15)
    c.fillStyle = k > 0 ? '#247558' : '#061624'
    c.fill()
    c.strokeStyle = k > 0 ? '#9bf1b9' : gold
    c.lineWidth = 4
    c.stroke()
    if (k <= 0) return
    c.lineCap = 'round'
    c.lineJoin = 'round'
    const a = clamp(k * 3),
      b = clamp((k - 0.3) / 0.7)
    c.beginPath()
    c.moveTo(-21, 0)
    c.lineTo(-21 + 15 * a, 16 * a)
    if (b > 0) c.lineTo(-6 + 40 * b, 16 - 48 * b)
    c.strokeStyle = '#dcffcf'
    c.lineWidth = 11
    c.stroke()
  })
}
function cursor(c, x, y, press) {
  local(c, x, y, 1 - 0.25 * press, -0.23, () => {
    const pointer = new Path2D('M0 0 L16 77 L31 57 L49 90 L66 81 L47 49 L74 45 Z')
    c.shadowColor = '#041527a9'
    c.shadowBlur = 7
    c.shadowOffsetY = 5
    c.strokeStyle = '#0e2030'
    c.lineWidth = 8
    c.lineJoin = 'round'
    c.stroke(pointer)
    c.shadowBlur = 0
    c.fillStyle = gradient(c, 0, 0, 65, 60, '#ffffff', '#ffefa7', '#e3ae46')
    c.fill(pointer)
  })
}
function checkCard(c, t, x, y, text, header, click) {
  const k = rise(t, click, click + 0.18)
  local(c, x, y, 1 - 0.024 * Math.sin(Math.PI * rise(t, click - 0.06, click + 0.16)), 0, () => {
    plate(c, 0, 0, 945, 205, 22)
    check(c, -364, 9, 1.12, k)
    label(c, header, -277, -40, 32, gold, 'Source', 'left', 5)
    label(c, text, -282, 23, 74, k === 1 ? '#dcffdc' : cream, 'Source', 'left')
    if (k > 0) {
      c.save()
      c.font = '700 74px Source'
      line(
        c,
        -281,
        25,
        -281 + c.measureText(text).width * ease(rise(t, click + 0.08, click + 0.44)),
        25,
        '#a7e8be',
        4,
      )
      c.restore()
    }
  })
}
function intro(c, a, t) {
  let z = 1.17 + t * 0.067,
    pos = camera(c, a.kingdom, z, 0.49 + t * 0.012, 0.489 - t * 0.026)
  const [px, py] = pos(0.516, 0.223)
  glint(c, px, py, 31 * Math.max(0, Math.sin(t * 3.3)))
  glow(c, 210, 0, 1100, '#ffdb81', 0.28)
  clouds(c, a, t, 0.92)
  flock(c, t, 371, 308, 0.9, 6)
  vignette(c)
  fill(c, gradient(c, 0, 410, 0, h, '#03131a00', '#071d305c', '#071321dd'))
  air(c, t, 110)
  const open = pop(t / 0.59)
  const cardY = 743 + (1 - open) * 155
  const fx = 398 + Math.sin(t * 2) * 8
  const fy = 1097 + 32 * (1 - ease(t / 0.55)) - 24 * Math.sin(Math.PI * rise(t, 1.49, 1.91))
  glow(c, fx, 855, 470, '#ffd182', 0.32)
  image(c, a.guide, fx, fy, 632, 1, -0.033 + 0.026 * Math.sin(t * 3.7))
  checkCard(c, t, 1140, cardY, 'Fix one tiny typo', 'THIS TURN', 1.5)
  alpha(c, 1 - step(t, 1.75, 2.03), () => {
    const r = step(t, 0.47, 1.44)
    cursor(
      c,
      mix(1740, 773, r),
      mix(940, 750, r) + 108 * Math.sin(Math.PI * r),
      Math.sin(Math.PI * rise(t, 1.39, 1.63)),
    )
  })
  blast(c, 775, cardY + 8, t - 1.52, 0.65)
  const purse = 1 + 0.115 * Math.sin(Math.PI * rise(t, 2.22, 2.62))
  local(c, 1665, 129, purse, 0, () => {
    plate(c, 0, 0, 271, 118, 15)
    coin(c, -68, -2, 35)
    label(c, String(25 + Math.round(15 * step(t, 2.07, 2.55))), 44, -3, 70, gold, 'Cinzel')
  })
  if (t >= 1.57) {
    const p = ease((t - 1.57) / 0.36)
    for (let i = 0; i < 15; i++) {
      const m = rise(t, 1.59 + i * 0.028, 2.14 + i * 0.032)
      if (m === 0 || m === 1) continue
      let x = mix(771, 1598, m) + Math.sin(m * Math.PI) * (-320 + rand(i) * 632)
      let y = mix(744, 129, m) - Math.sin(m * Math.PI) * (185 + rand(i + 60) * 110)
      glow(c, x, y, 83, '#ffb91d', 0.6)
      coin(c, x, y, 30 + 12 * Math.sin(m * Math.PI), 0.3 + m * 1.7, m * 7 + i)
    }
    alpha(c, 1 - step(t, 2.45, 2.86), () => {
      const y = 612 - p * 78 - 28 * (t - 1.57)
      glow(c, 1130, y, 467, '#170f07', 0.83, 0.38)
      label(c, '+15 gold', 1130, y, 98, '#ffed9a', 'Cinzel', 'center', 0, true)
    })
    glint(c, 1625, 99, 51 * Math.sin(Math.PI * rise(t, 2.44, 2.93)))
  }
}
// The last coin comes through the lens, then drops straight into the building site.
function coinCut(c, t) {
  if (t < 3 || t > 3.8) return
  const front = t < 3.47,
    m = front ? rise(t, 3, 3.47) : 1 - ease(rise(t, 3.47, 3.8))
  const r = front ? 36 + 1380 * m ** 3 : 1370 * m
  const x = front ? mix(1596, 960, smooth(m)) : mix(1370, 960, m)
  const y = front ? mix(129, 540, smooth(m)) : mix(742, 540, m)
  glow(c, x, y, r * 1.44, '#ffb935', 0.88)
  coin(c, x, y, r, (t - 3.47) * 2.5, front ? 0.85 * Math.sin(tau * m) : 0.2 * (1 - m))
}
function build(c, a, t) {
  let d = t - 4,
    shake = d > 0 ? Math.exp(-d * 11) * Math.sin(d * 56) : 0
  const z = 1.59 - (t - 3.47) * 0.07
  camera(c, a.kingdom, z, 0.394 - 0.018 * (t - 3.47), 0.455, 2)
  fill(c, gradient(c, 110, 450, 1550, 560, '#021a2ff2', '#062239cf', '#092a3750', '#092a3700'))
  glow(c, 1360, 445, 750, '#fff1a1', 0.62)
  const x = 1366 - 27 * d,
    y = 866 + shake * 15 - 18 * d
  const k = rise(t, 3.54, 4),
    drop = (1 - k * k) * 1050
  glow(c, x + 63, y - 18, 531, '#001e1f', 0.88 * k, 0.18)
  const size = 839 * (1 - 0.048 * d)
  c.save()
  c.translate(x, y - drop)
  c.scale(1 + 0.046 * shake, 1 - 0.084 * shake)
  piece(c, a, 'wonders', 0, 0, 0, size, 0.93)
  c.restore()
  blast(c, x, y - 54, d, 1.28)
  glint(c, x + size * 0.38, y - size * 0.744, 65 * Math.sin(Math.PI * rise(d, 0.23, 0.94)))
  clouds(c, a, t - 3.4, 0.58)
  vignette(c, 0.49)
  alpha(c, ease((d + 0.1) / 0.33), () => {
    local(c, 520, 477 + 22 * (1 - ease((d + 0.1) / 0.33)), 1, 0, () => {
      strokeOrnament(c, 0, -115, 294, 1.32)
      label(c, 'That paid for an', 0, -35, 64, '#fff9df', 'Medium', 'center', 0.8, true)
      serif(c, 'Observatory.', 0, 80, 105, 'center', true)
    })
  })
  air(c, t, 92)
}
function town(c, a, t) {
  const p = rise(t, 6, 10),
    n = step(t, 8.54, 9.78)
  const pos = camera(c, a.kingdom, 1.82 - 0.37 * p + 0.13 * n, 0.477 + 0.039 * ease(p), 0.385 - 0.07 * n)
  let [x, y] = pos(0.515, 0.469)
  const layer = (u, v, k, i, width, name, flip = false) => {
    const delta = t - k
    if (delta <= 0) return
    const [xx, yy] = pos(u, v),
      q = pop(delta / 0.47)
    const size = width * q * (1.08 - 0.14 * p)
    glow(c, xx + size * 0.06, yy - 7, size * 0.61, '#0a2417', 0.75, 0.18)
    piece(c, a, name, i, xx, yy, size, 0.928, 0, flip)
    blast(c, xx, yy - 30, delta, 0.69, i * 12)
  }
  layer(0.382, 0.472, 5.965, 0, 407, 'wards')
  layer(0.647, 0.468, 6.96, 3, 392, 'wards', true)
  layer(0.591, 0.426, 7.955, 0, 399, 'wards', true)
  if (t >= 8.25)
    piece(c, a, 'guild', 0, 1830 - 235 * (t - 8.25), 185 + 15 * Math.sin(t * 4), 247, 0.5, 0.045)
  layer(0.515, 0.468, 8.94, 0, 608, 'spires')
  if (t > 9.31) glint(c, x - 12, y - 494, 47 * Math.sin(Math.PI * rise(t, 9.31, 9.97)))
  flock(c, t - 6, 556, 237, 0.91, 6)
  clouds(c, a, t - 6, 0.72)
  vignette(c)
  caption(c, 'Your projects grow into cities.', t - 6, 4, 77)
  air(c, t, 94)
}
function activity(c, a, t, kite) {
  const j = t - (kite ? 12 : 10)
  const m = 0.18 * ease(j / 0.55) + (0.82 * j) / 2
  const img = kite ? a.kingdom : a.reach
  camera(
    c,
    img,
    kite ? 1.68 + 0.11 * m : 1.52 - 0.17 * m,
    kite ? 0.734 - 0.086 * m : 0.564 - 0.14 * m,
    kite ? 0.388 + 0.051 * m : 0.403 + 0.05 * m,
    1.05,
  )
  glow(c, 353, 103, 760, kite ? '#ff9b44' : '#ffecaa', 0.35)
  vignette(c)
  flock(c, j, 697, 292, 0.82, 10)
  clouds(c, a, j, 0.69)
  const x = 1460 - 986 * m,
    y = 402 + 41 * Math.cos(4 * m + 0.35)
  const s = (kite ? 787 : 684) * (1 + 0.092 * m)
  const tilt = 0.08 * Math.cos(6 * m + 0.48)
  if (kite) {
    c.save()
    c.beginPath()
    c.moveTo(x - 140, y + 76)
    c.bezierCurveTo(x + 126, y + 660, x + 720, y + 210, x + 1240, y + 605)
    c.strokeStyle = '#fff3c990'
    c.lineWidth = 3.5
    c.stroke()
    c.restore()
  } else {
    for (const [n, k, b] of [
      [0, 1, 184],
      [1, 2, 253],
    ]) {
      piece(
        c,
        a,
        'guild',
        1,
        285 + 118 * j + 1020 * n,
        636 - 191 * k - 79 * j + Math.sin(t * 5) * 9,
        b,
        0.51,
        -0.055 + k * 0.042,
      )
    }
  }
  // A stream of gilt flecks and contrails catches the wind behind the craft.
  for (let i = 0; i < 68; i++) {
    const f = (rand(i) + t * 0.63) % 1
    let px = x + s * 0.23 + f * 1100,
      py = y + 53 * Math.sin(i) + Math.sin(6 * f + 12 * rand(i)) * f * 187 + f * 111
    alpha(c, (1 - f) * 0.94, () => {
      line(c, px, py, px + 10 + 37 * f, py + 3, kite ? '#ffe974' : '#fffbde', 2 + rand(i) * 4)
    })
  }
  glow(c, x, y, 655, '#072336', 0.62, 0.66)
  piece(c, a, 'guild', kite ? 2 : 0, x, y, s, kite ? 0.447 : 0.467, tilt)
  if (!kite) glint(c, x - 0.318 * s, y - 0.21 * s, 42 * Math.sin(Math.PI * rise(j, 0.4, 1.05)))
  image(c, a.mist, 2380 - j * 528, 1082 - j * 52, 1480)
  fill(c, gradient(c, 0, 617, 0, h, '#051b2800', '#071b3191', '#041626f0'))
  air(c, t, 125)
  const v = pop((j - 0.015) / 0.37)
  local(c, 960, 892 + 225 * (1 - v), 1, 0, () => {
    const width = kite ? 638 : 953
    plate(c, 0, 0, width, 136, 18)
    const left = -width / 2 + 92
    if (kite) check(c, left, 0, 0.78, ease((j - 0.22) / 0.12))
    else {
      const col = '#dbb8ff'
      c.strokeStyle = col
      c.lineWidth = 7
      c.beginPath()
      c.moveTo(left - 20, -22)
      c.lineTo(left - 20, 27)
      c.moveTo(left - 20, -26)
      c.bezierCurveTo(left - 17, 3, left + 3, 0, left + 24, 10)
      c.stroke()
      for (let [x, y] of [
        [-20, -29],
        [-20, 29],
        [27, 10],
      ]) {
        c.beginPath()
        c.arc(left + x, y, 9, 0, tau)
        c.fillStyle = '#102335'
        c.fill()
        c.stroke()
      }
    }
    label(c, kite ? 'Issue closed' : 'Pull request merged', 53, -3, 68, cream)
    glint(c, width / 2 - 41, -66, 22 * Math.sin(Math.PI * rise(j, 0.32, 1.28)))
  })
}
function sea(c, a, t) {
  voyageShot(c, a, t - 14)
  if (t < 17.53) caption(c, 'Each takes you one league farther.', t - 14.15, 3.24, 70)
  if (t > 17.47) {
    let p = ease((t - 17.54) / 0.4)
    alpha(c, p, () => {
      fill(c, gradient(c, 0, 637, 0, h, '#07183100', '#03142669', '#031426d9'))
      local(c, 960, 906 + 31 * (1 - p), 1, 0, () => {
        label(c, 'ISLAND DISCOVERED', 0, -72, 33, gold, 'Source', 'center', 7, true)
        serif(c, 'Emberhold', 0, 17, 108, 'center', false, 4)
        strokeOrnament(c, 0, 103, 370, 1.1)
      })
    })
  }
  const heat = step(t, 19.33, 20)
  if (heat) {
    glow(c, 1385, 325, 910, '#ff3f00', 0.62 * heat)
    air(c, t, 124, true)
    glow(c, 1315, 350, 1820, '#ffc932', step(t, 19.84, 20))
  }
}
function reaction(c, a, t) {
  const z = t - 20
  camera(c, a.isles, 3.8, 0.84, 0.189, 3.2)
  fill(c, gradient(c, 510, 440, 1530, 490, '#160d1909', '#180f1aba', '#1d0e15ed'))
  glow(c, 358, 355, 883, '#ff7327', 0.5)
  const size = 1076 + 39 * z + 30 * Math.sin(25 * z) * Math.exp(-9 * z)
  const x = 590 - 9 * z,
    y = 1127 + 49 * z
  image(c, a.landfall, x, y, size, 1)
  const fx = x + size * 0.338,
    fy = y - size * 0.395
  c.save()
  c.globalCompositeOperation = 'screen'
  glow(c, fx, fy, 114, '#ff620a', 0.6 + 0.1 * Math.sin(16 * t))
  for (let i = 0; i < 35; i++) {
    const u = (rand(i) + z * (0.45 + 0.4 * rand(i + 1))) % 1
    const px = fx + Math.sin(8 * u + i) * 18 + u * (47 + 60 * rand(i + 2)),
      py = fy - 43 - u * 276
    glow(c, px, py, 16 + 48 * u, '#f6deb6', 0.049 * (1 - u))
    if (i % 3 === 0) glow(c, px, py, 6 * (1 - u), '#ff9b33', 0.92)
  }
  c.restore()
  air(c, t, 76, true)
  vignette(c, 0.44)
  // Hold the stare before the punch line, then leave room for the gull.
  const appear = ease((z - 0.34) / 0.19)
  alpha(c, appear, () => {
    local(c, 1420, 495 + 24 * (1 - appear), 1, 0, () => {
      label(c, '“It’s a', -6, -76, 103, cream, 'Cinzel', 'center', 0, true)
      serif(c, 'dry heat.”', 6, 48, 117, 'center', true)
      strokeOrnament(c, 0, 166, 300, 1.2)
    })
  })
}
function firework(c, x, y, time, size, col, id) {
  if (time < -0.28 || time > 1.35) return
  c.save()
  c.globalCompositeOperation = 'screen'
  if (time < 0) {
    const b = y - time * 1900
    line(c, x, b, x - 3, b + 155, gradient(c, x, b, x, b + 155, '#fffed5', '#ffb72f00'), 5)
    glint(c, x, b, 13)
  } else {
    glow(c, x, y, size * 2, col, 0.83 * Math.exp(-time * 5))
    const k = clamp(time / 1.35)
    for (let i = 0; i < 120; i++) {
      const u = (tau * i) / 120 + rand(i + id) * 0.045
      const r = size * (0.3 + 0.78 * Math.sqrt(rand(i + id + 3)))
      const vx = Math.cos(u) * r,
        vy = Math.sin(u) * r
      c.globalAlpha = (1 - k) ** 0.86 * (0.63 + 0.37 * Math.abs(Math.cos(i + k * 17)))
      for (let j = 0; j < 5; j++) {
        const u = clamp(k - j * 0.022)
        let px = x + vx * (1 - Math.exp(-u * 5.7)),
          py = y + vy * (1 - Math.exp(-u * 5.7)) + 171 * u * u
        c.fillStyle = j > 0 ? col : '#ffffcc'
        c.beginPath()
        c.arc(px, py, 5 - j * 0.99, 0, tau)
        c.fill()
      }
    }
  }
  c.restore()
}
function festival(c, a, t) {
  const j = t - 22.5,
    z = 1.63 - 0.122 * j
  const pos = camera(c, a.kingdom, z, 0.531 - 0.01 * j, 0.379 + 0.021 * j)
  const [x, y] = pos(0.515, 0.478)
  for (let [u, i, name, b] of [
    [0.389, 0, 'wards', 365],
    [0.638, 3, 'wards', 356],
    [0.515, 0, 'spires', 592],
  ]) {
    piece(c, a, name, i, ...pos(u, 0.47), (b * z) / 1.58)
  }
  fill(c, gradient(c, 0, 0, 0, h, '#090736cf', '#08234472', '#06193291'))
  vignette(c, 0.81)
  glow(c, x, y - 100, 540, '#ffad3d', 0.21, 0.62)
  const schedule = [
    [0.0, 348, 342, 240, '#ffbd4a'],
    [0.68, 1568, 244, 242, '#63f6fe'],
    [1.43, 854, 177, 177, '#ffe053'],
    [2.22, 1357, 326, 327, '#ff809a'],
    [2.93, 456, 216, 318, '#ffe459'],
  ]
  schedule.forEach(([start, x, y, r, col], i) => firework(c, x, y, j - start, r, col, 100 * i))
  // Festival lanterns orbiting the central landmark at different depths.
  for (let i = 0; i < 79; i++) {
    const u = rand(i + 161),
      speed = 85 + u * 96
    let xx = rand(i + 400) * 2010 - 48 - 49 * j + 23 * Math.sin(i + j)
    let yy = 1080 - ((rand(i + 274) * 1343 + speed * j) % 1355)
    const size = 3 + 12 * u ** 3
    glow(c, xx, yy, 5 * size, '#ff7b15', 0.64)
    local(c, xx, yy, size, 0.14 * Math.cos(i + j), () => {
      c.fillStyle = gradient(c, 0, -1.25, 0, 1.15, '#fa4c16', '#ffc338', '#fffcb0')
      c.beginPath()
      c.roundRect(-0.79, -1.18, 1.58, 2.36, 0.43)
      c.fill()
      line(c, -0.52, 1.12, 0.52, 1.12, '#d15116', 0.18)
    })
  }
  air(c, t, 115, true)
  fill(c, gradient(c, 0, 596, 0, h, '#03172c00', '#03172c8f', '#041320ee'))
  local(c, 960, 865 + 301 * (1 - pop((j - 0.12) / 0.43)), 0.95, 0, () => {
    checkCard(c, j, 0, 0, 'Fix another typo', 'NEXT TURN', 2.22)
    alpha(c, step(j, 1, 1.27) * (1 - step(j, 2.35, 2.64)), () => {
      const m = step(j, 1.11, 2.165)
      cursor(
        c,
        mix(525, -365, m),
        mix(152, 4, m) - 84 * Math.sin(Math.PI * m),
        Math.sin(Math.PI * rise(j, 2.1, 2.34)),
      )
    })
    blast(c, -365, 0, j - 2.22, 0.56)
  })
}
function end(c, a, t) {
  const j = t - 26,
    open = ease((j + 0.11) / 0.65)
  camera(c, a.kingdom, 1.19 - 0.032 * j, 0.515, 0.452, 1.4)
  fill(c, gradient(c, 0, 0, 0, 1080, '#031426b0', '#061c2ded', '#051929eb', '#032334bf'))
  vignette(c, 0.97)
  glow(c, 960, 321, 682, '#257595', 0.37)
  // Brass engraved compass ring with three scales of markings.
  local(c, 960, 547, 1, 0.06 * j, () => {
    for (let i = 0; i < 144; i++) {
      let span = i % 12 === 0 ? 61 : i % 3 === 0 ? 32 : 13
      line(c, 0, -554, 0, -554 + span, '#edcd7f30', i % 12 === 0 ? 3 : 1.25)
      c.rotate(tau / 144)
    }
    for (let r of [483, 560, 573]) {
      c.beginPath()
      c.arc(0, 0, r, 0, tau)
      c.strokeStyle = '#ddaa5d32'
      c.lineWidth = 1.7
      c.stroke()
    }
  })
  air(c, t, 116, true)
  local(c, 960, 546, 1 + 0.098 * (1 - open) + 0.009 * j, 0, () => {
    const turn = -1.18 * (1 - open) + 0.016 * Math.sin(4 * j)
    glow(c, 0, -226, 263, '#e9ae44', 0.22)
    image(c, a.compass, 0, -225, 259, 0.5, turn)
    for (let dir of [-1, 1]) {
      line(
        c,
        dir * 152,
        -224,
        dir * 660,
        -224,
        gradient(c, dir * 152, 0, dir * 666, 0, '#fac96a', '#e9bc7160', '#ebaa4000'),
        2,
      )
      star(c, dir * 175, -224, 10, gold)
    }
    const title = 'MERIDIAN'
    c.save()
    c.font = '700 213px Cinzel'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.letterSpacing = '17px'
    c.translate(9, 36)
    c.shadowBlur = 34
    c.shadowColor = '#00090e'
    c.shadowOffsetY = 8
    c.lineJoin = 'round'
    c.strokeStyle = '#6b411b'
    c.lineWidth = 7
    c.strokeText(title, 0, 4)
    c.shadowBlur = 0
    c.shadowOffsetY = 0
    c.lineWidth = 3
    c.strokeStyle = '#ffe9aa'
    c.strokeText(title, 0, 0)
    c.fillStyle = gradient(c, 0, -90, 0, 66, '#fff8cc', '#fff2c3', '#f8d279', '#e2a049', '#fff0aa')
    c.fillText(title, 0, 0)
    c.restore()
    strokeOrnament(c, 0, 160, 610 * open, 1.4)
    const u = ease((j - 0.59) / 0.42)
    alpha(c, u, () =>
      label(
        c,
        'Put your to-do list on the map.',
        0,
        249 + 25 * (1 - u),
        61,
        cream,
        'Medium',
        'center',
        1.35,
        true,
      ),
    )
    glint(c, -1, -353, 40 * Math.sin(Math.PI * rise(j, 0.05, 0.8)))
    glint(c, 636, -38, 55 * Math.sin(Math.PI * rise(j, 2.16, 2.96)))
  })
}
export function frame(c, a, t) {
  if (t < 3.47) intro(c, a, t)
  else if (t < 6) build(c, a, t)
  else if (t < 10) town(c, a, t)
  else if (t < 14) activity(c, a, t, t >= 12)
  else if (t < 20) sea(c, a, t)
  else if (t < 22.5) reaction(c, a, t)
  else if (t < 26) festival(c, a, t)
  else end(c, a, t)
  coinCut(c, t)
  for (let [time, len] of [
    [6, 0.54],
    [10, 0.51],
    [14, 0.74],
  ])
    cloudCut(c, a, t - time, len)
  if (Math.abs(t - 26) < 0.28) {
    const p = 1 - smooth(Math.abs(t - 26) / 0.28)
    glow(c, 960, 466, 1690, '#ffdc82', p * 0.87)
    glow(c, 960, 466, 1640, '#fff9ce', p, 0.25)
  }
}
