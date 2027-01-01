import { gold, pale, ink, aqua, copper, ember, slate, sea, tau, mix, cycle, rise, noise } from './engraving.mjs'

function catalysts({ line, bead, fade, glow, at }, t) {
  const cut = rise(t, 4.3, 5.9)
  fade(1 - cut, () => {
    for (let row = -3; row <= 3; row++)
      for (let col = -4; col <= 4; col++) {
        const x = 300 + col * 39,
          y = 169 + row * 44 + (col % 2) * 22
        if (Math.hypot(x - 300, y - 169) > 136 || Math.abs(y - 169) > 126) continue
        const points = []
        for (let j = 0; j <= 6; j++)
          points.push(x + 25 * Math.cos((j * tau) / 6), y + 25 * Math.sin((j * tau) / 6))
        line(points, gold, 2.5, ink)
        bead(x, y, 3 + 2 * Math.sin(t * 3 + row), aqua)
      }
  })
  fade(cut, () => {
    for (let k = 0; k < 2; k++)
      at(300, 111 + 116 * k, 0, () => {
        const p = rise(t, 5 + 6 * k, 11.8 + 6 * k)
        for (const s of [-1, 1]) {
          line([-209, 49 * s, 209, 49 * s], gold, 6)
          for (let i = -8; i <= 8; i++) bead(i * 24, s * 43, 6, pale)
        }
        const x = mix(-194, 194, p),
          y = 28 * Math.sin(p * Math.PI)
        const split = rise(p, 0.43, 0.64)
        glow(0, 25, 68, aqua, Math.sin(p * Math.PI) * 0.6)
        fade(rise(p, 0, 0.09) * (1 - rise(p, 0.92, 1)), () => {
          if (!k) {
            bead(x, y, 11, slate)
            bead(x - 19, y, 10, ember)
            bead(mix(18, x + 19, split), mix(28, y, split), 10, ember)
          } else {
            for (const s of [-1, 1]) {
              bead(x + s * (32 - 22 * split), y, 10, aqua)
              bead(mix(x + 50 * s, s * 29, split), mix(y, 28, split), 9, ember)
            }
          }
        })
      })
  })
}

function silicon({ oval, box, line, glow, fade, wash }, t) {
  const spread = rise(t, 0, 4),
    lift = rise(t, 11, 14),
    mask = rise(t, 5, 7) - lift
  const top = 61 - 37 * lift
  oval(300, 221, 195, 75, slate, pale)
  oval(300, 213, 195, 75, wash(105, 0, 495, 0, sea, '#568b9a', '#cd81ac', sea), aqua)
  fade(1 - rise(t, 11, 13.5), () => oval(300, 213, 193 * spread, 73 * spread, '#d79858af', gold))
  glow(300, 64, 113, '#c695ff', mask * 0.6)
  fade(mask, () => box(116, top, 368, 53, ink, gold))
  for (let i = -5; i <= 5; i++) {
    const x = 300 + 31 * i
    const beamY = 213 + Math.sqrt(Math.max(0, 1 - (i / 5.7) ** 2)) * 52
    fade(mask, () => {
      box(x - 8, top + 8, 16, 36, '#a075ed', pale)
      line([x - 8, top + 44, x - 12, beamY, x + 12, beamY, x + 8, top + 44], '#e1c7ff73', 1, '#b579f963')
    })
    for (let j = -3; j <= 3; j++) {
      if ((i / 5.7) ** 2 + (j / 3.9) ** 2 > 1) continue
      const y = 213 + j * 17
      const etch = 11.1 + (j + 3) * 0.43 + (i + 5) * 0.18
      fade(rise(t, etch, etch + 1.1), () => {
        box(x - 14, y - 7, 28, 14, ink, aqua, 1, 0.8)
        line([x - 10, y - 4, x - 4, y - 4, x - 4, y + 3, x + 4, y + 3, x + 4, y - 4, x + 10, y - 4], gold, 1)
      })
    }
  }
}

function recycling({ shape, line, box, oval, glow, flame, at, fade, wash }, t) {
  const count = rise(t, 10, 16)
  for (let i = 0; i < 20; i++) {
    const x = 70 + i * 23
    const full = rise(t, i * 0.15, i * 0.15 + 0.6)
    box(x, 47, 17, 27, ink, gold)
    if (full) box(x, 74 - 27 * full, 17, 27 * full, gold)
  }
  // Draw the far rim first. The near wall masks cans as they sink.
  for (let i = 0; i < 4; i++) flame(282 + 36 * i, 284, 46, t + i)
  oval(338, 188, 91, 17, ember, pale)
  for (let i = 0; i < 3; i++) {
    const drop = rise(t, 5.2 + (2 - i) * 1.4, 8.3 + (2 - i) * 1.4)
    const x = mix(90 + 55 * i, 310 + 27 * i, rise(drop, 0, 0.82))
    const y = 208 - 69 * Math.sin(Math.PI * drop) + 52 * drop ** 4
    fade(1 - rise(drop, 0.78, 0.99), () =>
      at(x, y, drop * 2.5, () => {
        box(-20, -32, 40, 64, wash(-20, 0, 20, 0, slate, pale, '#8ba4b7', slate), pale)
        oval(0, -32, 20, 5, slate, pale)
        line([-8, -32, 6, -32], ink, 3)
      }),
    )
  }
  shape('M247 188 C247 211 429 211 429 188 V244 Q338 267 247 244Z', copper, gold)
  glow(336, 183, 84, ember)
  fade(count, () => {
    box(70, 89, 17, 27, aqua, pale)
    box(450, 225, 95, 33, wash(450, 0, 545, 0, slate, pale, slate), pale)
    line([459, 234, 532, 234], pale)
  })
}

function osmosis({ box, line, bead, flow, fade }, t) {
  const thin = rise(t, 6, 10.2),
    backing = rise(t, 11, 13.5),
    push = rise(t, 0, 16)
  const width = mix(69, 7, thin)
  box(71, 77, 462, 192, '#164d61', pale, 8)
  box(83, 81, 171 * push, 184, slate, gold)
  for (const y of [126, 172, 218]) {
    const x = 91 + 143 * push
    line([x - 16, y - 12, x, y, x - 16, y + 12], gold, 4)
  }
  box(300, 78, width, 190, gold, pale)
  fade(backing, () => {
    for (let i = 0; i < 7; i++) box(308, 79 + i * 29, 39, 13, slate, aqua, 2)
  })
  const x = 84 + 171 * push
  // Dissolved salt concentrates smoothly ahead of the piston without teleporting backwards.
  for (let i = 0; i < 32; i++) {
    const base = mix(89 + noise(i) * 198, 260 + noise(i) * 30, push)
    const sx = Math.max(x + 6, Math.min(293, base + Math.sin(t * 1.5 + i * 2.1) * 4))
    const sy = 89 + noise(i + 39) * 168 + Math.cos(t * 1.3 + i) * 2
    bead(sx, sy, 4, ember)
  }
  // Smooth continuous acceleration once the thin membrane opens up.
  const ramp = Math.max(0, t - 7.5)
  const accel = ramp < 4 ? (ramp * ramp) / 8 : ramp - 2
  for (let i = 0; i < 6; i++) {
    const y = 99 + i * 29
    const phase = t * 0.13 + accel * 0.38 + i * 0.47
    flow([x, y, 519, y], phase, 4, aqua, 3)
    fade(thin, () => {
      for (const offset of [0.125, 0.375, 0.625]) bead(mix(x, 519, cycle(phase + offset)), y, 3, aqua)
    })
  }
}

function lithium({ box, line, bead, glow, fade, flow, oval }, t) {
  box(79, 102, 442, 176, '#14546273', gold, 10)
  const charge = rise(t, 4.8, 5.5) - rise(t, 10.2, 11)
  const lit = rise(t, 11.8, 12.4) - rise(t, 16.8, 17.5)
  for (const path of [
    [117, 108, 117, 63, 277, 63],
    [323, 63, 483, 63, 483, 108],
  ]) {
    line(path, gold, 6)
    fade(charge, () => flow(path, -t * 0.48, 7, aqua))
    fade(lit, () => flow(path, t * 0.48, 7, aqua))
  }
  for (const x of [106, 472]) box(x, 108, 22, 163, copper, gold)
  for (let i = 0; i < 7; i++) {
    const y = 116 + i * 24
    box(128, y, 111, 8, slate, pale)
    box(361, y, 111, 8, sea, aqua)
  }
  for (let i = 0; i < 18; i++) {
    const y = 133 + 24 * (i % 6)
    const delay = i * 0.1
    const reverse = (17 - i) * 0.1
    const p = 1 - rise(t, 5 + delay, 9 + delay) + rise(t, 12 + reverse, 15.6 + reverse)
    const dx = Math.floor(i / 6) * 33
    const settle = (1 - charge) * (1 - lit) * Math.sin(t * 2.4 + i) * 2
    bead(mix(148 + dx, 382 + dx, p) + settle, y, 5, gold)
  }
  // The charger and lamp take turns on the same two terminals.
  fade(1 - rise(t, 10.7, 11.8), () => {
    box(277, 42, 46, 42, ink, pale, 6)
    line([284, 63, 295, 63], aqua, 3)
    line([304, 63, 316, 63], gold, 3)
    line([310, 57, 310, 69], gold, 3)
  })
  fade(rise(t, 10.7, 11.8), () => {
    glow(300, 63, 72, gold, lit)
    oval(300, 63, 23, 23, ink, pale)
    fade(lit, () => oval(300, 63, 23, 23, gold, pale))
    line([286, 69, 294, 52, 306, 74, 314, 57], gold, 3)
    fade(lit, () => line([286, 69, 294, 52, 306, 74, 314, 57], ink, 3))
  })
}

function solar({ box, line, star, glow, fade, wheel, flow, bead }, t) {
  glow(114, 72, 70, gold)
  star(114, 72, 31, gold)
  box(98, 146, 278, 102, sea, aqua)
  for (let i = 0; i < 14; i++) line([110 + i * 19, 152, 110 + i * 19, 241], '#80c8cf57', 1)
  const wires = [
    [357, 146, 390, 146, 390, 265, 434, 265],
    [520, 265, 520, 294, 370, 294, 370, 245],
  ]
  for (const path of wires) {
    line(path, gold, 4)
    bead(path[0], path[1], 5, gold)
    fade(rise(t, 0, 2), () => flow(path, t * 0.41, 8, aqua, 2.5))
  }
  line([434, 265, 520, 265], copper, 8)
  wheel(477, 156, 65, 0.75 * t, 8)
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8 + t * 0.75
    const x = 477 + 65 * Math.sin(a),
      y = 156 - 65 * Math.cos(a)
    line([x, y, x, y + 10], gold)
    box(x - 9, y + 9, 18, 12, copper, pale)
  }
  line([434, 265, 477, 156, 520, 265], gold, 5)
  const escape = rise(t, 5.8, 7.6)
  const mirror = rise(t, 11.4, 13.4)
  fade(mirror, () => box(94, 248, 263, 11, pale, gold))
  for (let i = 0; i < 4; i++) {
    const p = cycle(t * 0.46 + i * 0.25)
    const x = 115 + 44 * i
    const through = i % 2 === 0
    const stop = through ? 174 : 110
    line([x, 74, x + stop * 0.45, 74 + stop], gold, 1.5)
    const travel = p * (through ? 256 : stop)
    if (travel <= stop) star(x + travel * 0.45, 74 + travel, 4)
    if (!through) {
      glow(x + stop * 0.45, 184, 28, gold, 0.8 * rise(p, 0.6, 1))
      continue
    }
    for (const s of [1, -1])
      fade(s > 0 ? escape * (1 - mirror) : mirror, () => {
        const end = s > 0 ? 57 : 82
        line([x + 174 * 0.45, 248, x + (174 + end) * 0.45, 248 + s * end], s > 0 ? gold : pale, 1.5)
        const v = travel - 174
        if (v > 0 && v <= end) star(x + travel * 0.45, 248 + s * v, 4)
        if (s < 0) glow(x + 256 * 0.45, 166, 32, gold, rise(v, 36, 81) * 0.9)
      })
  }
}

export const legends = {
  'modern-catalysts': catalysts,
  'silicon-computing': silicon,
  'closed-loop-recycling': recycling,
  'reverse-osmosis': osmosis,
  'lithium-ion': lithium,
  photovoltaics: solar,
}
