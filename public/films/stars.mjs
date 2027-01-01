import { gold, pale, ink, aqua, copper, ember, slate, sea, mix, cycle, rise, noise } from './engraving.mjs'

function table({ ctx, at, box, line, bead, star, shape }, t) {
  // Series 3–5, groups I–VII of the 1871 table. Cards arrive in discovery order.
  const gaps = [16, 9, 17]
  const letters = ['Ga', 'Sc', 'Ge']
  for (let i = 0; i < 21; i++) {
    const missing = gaps.indexOf(i)
    const x = 300 + 62 * ((i % 7) - 3),
      y = 166 + 79 * (Math.floor(i / 7) - 1)
    const p = missing < 0 ? rise(t, i * 0.16, i * 0.16 + 1.6) : rise(t, 12 + missing * 1.55, 13 + missing * 1.55)
    box(x - 27, y - 35, 54, 70, ink, missing >= 0 ? gold : slate, 5)
    if (missing >= 0 && p === 0) {
      const reveal = rise(t, 4.6, 6.2)
      if (reveal > 0) star(x, y, reveal * (6 + 3 * Math.sin(t * 2)), gold)
      continue
    }
    const deal = missing < 0 ? 1 - p : 0
    at(mix(x, 300, deal), mix(y, 162, deal), deal * (noise(i) - 0.5), () => {
      if (missing >= 0) ctx.scale(p, p)
      box(-26, -34, 52, 68, missing < 0 ? pale : aqua, gold, 5)
      box(-22, -30, 44, 60, null, copper, 3, 0.7)
      if (missing < 0) {
        const r = 4 + (i % 7)
        bead(0, -6, r, [copper, sea, slate][(i % 7) % 3])
        for (let j = 0; j <= i % 3; j++) line([-10, 11 + j * 4, 10, 11 + j * 4], ink, 1)
      } else {
        // Engraved chemical symbols, readable without a downloaded typeface.
        const strokes = {
          Ga: ['M-4 -8 Q-17 -16 -17 0 Q-17 15 -5 8 V0 H-10', 'M2 -3 Q13 -10 13 2 V10 M13 0 Q0 -3 1 6 Q2 15 13 6'],
          Sc: ['M-3 -8 C-15 -18 -23 -3 -10 0 C4 5 -10 16 -17 8', 'M15 -3 C1 -11 0 16 15 8'],
          Ge: ['M-4 -8 Q-17 -16 -17 0 Q-17 15 -5 8 V0 H-10', 'M2 2 H15 C15 -9 2 -9 2 2 Q3 15 15 8'],
        }
        for (const stroke of strokes[letters[missing]]) shape(stroke, null, ink, 2.5)
      }
    })
  }
}

function bromine({ box, line, bead, glow, flow, fade, oval }, t) {
  box(101, 111, 253, 157, sea, aqua)
  box(101, 71, 253, 197, null, gold, 9, 3)
  const tube = [354, 92, 464, 92, 464, 197]
  line(tube, gold, 19)
  line(tube, ink, 14)
  box(418, 193, 92, 81, '#70eeee30', aqua, 14)
  line([140, 44, 315, 44], gold, 6)
  box(208, 34, 39, 20, slate, pale, 4)
  for (const x of [140, 315]) {
    line([x, 44, x, 201], gold, 9)
    bead(x, 44, 5, pale)
    flow([x, 44, x, 201], (x === 140 ? t : -t) * 0.5, 6, pale)
  }
  for (let i = 0; i < 36; i++) {
    const p = rise(t, 3 + noise(i) * 7, 9 + noise(i) * 6)
    const x = mix(128 + noise(i + 22) * 184, 336, p)
    const y = mix(141 + noise(i + 45) * 103, 94, p) + 4 * Math.sin(t + i)
    if (p < 1) {
      bead(x, y, 4, pale)
      fade(rise(p, 0, 0.25), () => bead(x, y, 4, ember))
    }
  }
  fade(rise(t, 10.2, 12.6), () => {
    flow(tube, t * 0.38, 8, ember)
    glow(458, 236, 55, ember)
    const h = rise(t, 10, 18) * 61
    box(423, 268 - h, 82, h, '#b74421', ember)
    const sparger = [65, 198, 65, 253, 336, 253]
    line(sparger, gold, 11)
    line(sparger, ink, 7)
    flow(sparger, t * 0.38, 13, aqua, 2)
    for (let i = 0; i < 9; i++) {
      const x = 119 + i * 26
      oval(x, 248, 3, 2, ink)
      for (let j = 0; j < 3; j++) {
        const p = cycle(t * 0.57 + noise(i) + j / 3)
        oval(x + 5 * Math.sin(i + p * 9), 246 - 132 * p, 2 + p * 2, 2 + p * 2, null, aqua)
      }
    }
  })
}

function ammonia({ box, line, glow, bead, fade, oval, brass }, t) {
  const wall = rise(t, 10, 14)
  box(190, 49, 220, 240, brass(190, 220), gold, 49)
  box(210, 66, 180, 206, ink, pale, 35)
  for (let i = 0; i < 7; i++) for (const x of [186, 414]) bead(x, 94 + i * 25, 7, gold)
  fade(wall, () => {
    box(213, 70, 174, 198, null, aqua, 34, 8)
    box(165, 36, 270, 265, null, slate, 55, 12)
    box(164, 36, 272, 265, null, pale, 55, 2)
    for (const x of [165, 435]) for (const y of [95, 164, 182, 249]) oval(x, y, 3.5, 3.5, ink, gold, 1)
  })
  // Follow two nitrogen atoms and three pairs of hydrogen atoms through
  // each pass. Each outgoing molecule keeps one nitrogen and three hydrogens.
  for (const [a, b, y] of [
    [61, 223, 129],
    [377, 539, 211],
  ]) {
    box(a, y - 23, b - a, 46, ink, gold, 4, 2)
    box(a === 61 ? b - 6 : a - 4, y - 21, 10, 42, ink)
  }
  for (let i = 0; i < 4; i++) {
    const p = cycle(t * 0.14 + i / 4)
    const x = mix(65, 535, p)
    const y = mix(129, 211, rise(x, 232, 361))
    const join = rise(x, 246, 351)
    const split = 8 + join * 13
    fade(rise(p, 0, 0.065) * (1 - rise(p, 0.94, 1)), () => {
      for (const s of [-1, 1]) {
        const nx = x + s * split
        bead(nx, y, 8, aqua)
        for (let j = 0; j < 3; j++) {
          const a = j * 2.094 + t
          const hx = mix(x + (j - 1) * 34 + s * 4, nx + 13 * Math.cos(a), join)
          const hy = mix(y + (j === 1 ? -14 : 13), y + 13 * Math.sin(a), join)
          bead(hx, hy, 4, pale)
        }
      }
    })
  }
  fade(rise(t, 4, 8) * (1 - wall), () => {
    for (let i = 0; i < 4; i++) {
      const y = 104 + i * 37
      glow(398, y, 31, ember)
      line([390, y, 402, y + 3, 395, y + 13, 409, y + 20], ink, 3)
    }
  })
}

function aluminum({ box, line, glow, flow, bead, fade, wash, oval }, t) {
  box(99, 124, 402, 148, slate, gold, 12)
  box(112, 134, 376, 124, ink)
  const bath = rise(t, 5.4, 8.2),
    metal = rise(t, 11.4, 17.5)
  fade(bath, () => {
    box(113, 147, 374, 110, wash(0, 147, 0, 253, ember, '#b43726'), gold)
    glow(300, 180, 132, ember, 0.4)
  })
  // Beat 1 charges dry alumina powder into the crucible before the cryolite bath melts.
  for (let i = 0; i < 34; i++) {
    const settle = rise(t, noise(i) * 2.4, 2.2 + noise(i) * 2.4)
    const x = 133 + noise(i) * 327,
      y = mix(118 + noise(i + 20) * 14, 230 - noise(i + 41) * 43, settle)
    const p = rise(t, 6.2 + noise(i) * 3, 10.6 + noise(i) * 3)
    if (p < 1) bead(x, y - 31 * p, 6 * (1 - p), pale)
  }
  line([463, 264, 527, 264, 527, 42], gold, 6)
  box(122, 257, 357, 13, ink, pale)
  for (let i = 0; i < 3; i++) {
    const x = 192 + 108 * i
    box(x - 25, 72, 50, 101, slate, pale)
    line([x, 42, x, 72], gold, 8)
    fade(rise(t, 10.6, 12.6), () => {
      flow([x, 79, x, 253], t * 0.42, 6, aqua)
      for (let j = 0; j < 10; j++) {
        const p = cycle(t * 0.75 + j / 10)
        const dx = (j % 2 ? 1 : -1) * (17 + 19 * rise(p, 0, 0.35))
        oval(x + dx, 187 - 50 * p, 2 + 3 * p, 2 + 3 * p, null, pale, 1)
      }
    })
  }
  line([129, 42, 469, 42], gold, 7)
  if (metal) box(113, 257 - 45 * metal, 374, 45 * metal, wash(113, 0, 487, 0, slate, pale, '#c4dfed', slate), pale)
}

function solvay({ flame, box, line, flow, bead, oval, glow, fade, brass }, t) {
  box(173, 49, 137, 224, brass(173, 137), gold, 22)
  box(190, 61, 104, 200, ink, pale, 10)
  for (let i = 0; i < 5; i++) line([192, 86 + 37 * i, 291, 86 + 37 * i], copper, 3)
  for (let i = 0; i < 6; i++) {
    const x = 204 + i * 15
    flow([x, 76, x, 242], t * 0.32 + i * 0.137, 6, aqua, 2.5)
    for (let j = 0; j < 4; j++) oval(x + 4, 242 - 167 * cycle(t * 0.43 + i * 0.17 + j / 4), 4, 4, null, gold, 1)
  }
  box(391, 163, 102, 107, sea, aqua, 13)
  fade(rise(t, 7, 9) - rise(t, 11, 13), () => {
    for (const x of [419, 442, 465]) flame(x, 302, 34, t + x)
  })
  const outlet = [295, 216, 442, 216, 442, 243]
  line(outlet, gold, 12)
  line(outlet, ink, 9)
  fade(rise(t, 4, 7), () => {
    flow(outlet, t * 0.35, 8, pale)
    for (let i = 0; i < 44 * rise(t, 5, 14); i++) bead(398 + noise(i) * 86, 263 - 26 * noise(i + 77), 3, pale)
  })
  fade(rise(t, 11.4, 13.4), () => {
    const loop = [443, 162, 443, 72, 335, 72, 335, 32, 109, 32, 109, 236, 189, 236]
    line(loop, gold, 14)
    line(loop, ink, 11)
    flow(loop, t * 0.22, 19, gold, 3)
    glow(443, 161, 41, gold)
  })
}

function penicillin({ box, line, fade, glow, at, brass, oval, bead }, t) {
  function vial(x, y, scale, full) {
    at(x, y, 0, () => {
      const w = 40 * scale
      box(-w / 2, -w * 1.4, w, w * 1.4, '#89e6ff40', aqua, 6)
      box(-w * 0.35, -w * 1.65, w * 0.7, w * 0.25, gold, pale)
      if (full) box(-w * 0.4, -w * full - 2, 0.8 * w, w * full, gold)
      line([-w * 0.3, -w * 1.22, -w * 0.3, -w * 0.34], pale, 2)
    })
  }
  fade(1 - rise(t, 5, 6), () => {
    glow(300, 168, 149, aqua, 0.25)
    vial(300, 266, 3, 1 - rise(t, 0, 5))
  })
  // Pull back from one empty vial to the factory and the hospital supply.
  fade(rise(t, 5.6, 7), () => {
    for (const x of [113, 205]) box(x, 252, 16, 37, slate, gold)
    box(86, 60, 162, 213, brass(86, 162), pale, 43)
    oval(167, 63, 58, 11, copper, gold)
    box(140, 37, 54, 22, slate, gold)
    for (const y of [93, 230]) box(80, y, 174, 11, copper, gold)
    for (const x of [94, 120, 145, 189, 215, 240]) for (const y of [98, 235]) bead(x, y, 3, pale)
    box(131, 115, 72, 100, ink, pale, 30)
    box(137, 122, 60, 86, '#a85a26', gold, 26)
    for (let i = 0; i < 15; i++) {
      const p = cycle(noise(i) + t * 0.35)
      oval(167 + Math.sin(i * 2.5 + t) * 19, 196 - 60 * p, 2 + p, 2 + p, null, pale, 1)
    }
    line([154, 133, 147, 142, 147, 177], pale, 3)
    line([206, 62, 206, 35, 300, 35, 300, 48], gold, 7)
    box(290, 44, 20, 7, slate, pale)
    glow(166, 167, 54, gold, 0.3)
    for (let i = 0; i < 3; i++) {
      const y = 119 + 82 * i
      box(282, y, 257, 9, slate, gold)
      for (let j = 0; j < 6; j++) {
        const start = 7 + 3 * i + 0.44 * j
        vial(305 + j * 42, y, 0.86, 0.94 * rise(t, start, start + 1.3))
      }
    }
  })
}

export const stars = {
  'periodic-table': table,
  'bromine-from-brine': bromine,
  'ammonia-from-air': ammonia,
  'hall-heroult-aluminum': aluminum,
  'solvay-soda': solvay,
  'deep-tank-penicillin': penicillin,
}
