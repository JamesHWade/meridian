import { gold, pale, ink, aqua, copper, ember, slate, sea, mix, cycle, rise, noise } from './engraving.mjs'

function table({ at, box, line, bead, star, shape }, t) {
  const gaps = [9, 15, 17]
  const letters = ['Ga', 'Sc', 'Ge']
  // This is a sorting desk, not a reproduction of the modern table.
  for (let i = 0; i < 21; i++) {
    const missing = gaps.indexOf(i)
    const x = 300 + 62 * ((i % 7) - 3),
      y = 166 + 79 * (Math.floor(i / 7) - 1)
    const p = missing < 0 ? rise(t, i * 0.19, i * 0.19 + 2) : rise(t, 10 + missing * 2, 12 + missing * 2)
    box(x - 27, y - 35, 54, 70, ink, missing >= 0 ? gold : slate, 5)
    if (missing >= 0 && p === 0) {
      if (t > 5) star(x, y, 6 + 3 * Math.sin(t * 2), gold)
      continue
    }
    at(mix(300, x, p), mix(162, y, p), (1 - p) * (noise(i) - 0.5), () => {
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
  for (const x of [140, 315]) {
    line([x, 44, x, 201], gold, 9)
    flow([x, 44, x, 201], t * 0.5, 6, pale)
  }
  for (let i = 0; i < 36; i++) {
    const p = rise(t, 3 + noise(i) * 7, 9 + noise(i) * 6)
    const x = mix(128 + noise(i + 22) * 184, 336, p)
    const y = mix(141 + noise(i + 45) * 103, 94, p) + 4 * Math.sin(t + i)
    if (p < 1) bead(x, y, 4, p > 0 ? ember : pale)
  }
  fade(rise(t, 8, 12), () => {
    flow(tube, t * 0.38, 8, ember)
    glow(458, 236, 55, ember)
    const h = rise(t, 10, 18) * 61
    box(423, 268 - h, 82, h, '#b74421', ember)
    for (let i = 0; i < 26; i++) oval(114 + noise(i) * 223, 254 - 141 * cycle(t * 0.57 + i / 26), 3, 3, null, aqua)
  })
}

function ammonia({ box, line, glow, bead, fade, flow, brass }, t) {
  const wall = rise(t, 10, 14)
  box(190, 49, 220, 240, brass(190, 220), gold, 49)
  box(210, 66, 180, 206, ink, pale, 35)
  for (let i = 0; i < 7; i++) for (const x of [186, 414]) bead(x, 94 + i * 25, 7, gold)
  line([75, 129, 219, 129], gold, 13)
  flow([75, 129, 219, 129], t * 0.44, 7, aqua)
  line([381, 211, 529, 211], gold, 13)
  flow([381, 211, 529, 211], t * 0.38, 5, pale)
  for (let i = 0; i < 11; i++) {
    const a = t * 0.8 + i * 2.5,
      x = 300 + 60 * Math.sin(a),
      y = 169 + 73 * Math.cos(i + t * 0.59)
    bead(x, y, 8, aqua)
    for (let j = 0; j < 3; j++) bead(x + 13 * Math.cos(a + 2.09 * j), y + 13 * Math.sin(a + 2.09 * j), 4, pale)
  }
  fade(rise(t, 4, 8) * (1 - wall), () => {
    for (let i = 0; i < 4; i++) {
      const y = 104 + i * 37
      glow(398, y, 31, ember)
      line([390, y, 402, y + 3, 395, y + 13, 409, y + 20], ink, 3)
    }
  })
  fade(wall, () => {
    box(213, 70, 174, 198, null, aqua, 34, 8)
    box(165, 36, 270, 265, null, slate, 55, 12)
    box(164, 36, 272, 265, null, pale, 55, 2)
  })
}

function aluminum({ box, line, glow, flow, bead, fade, wash }, t) {
  box(99, 124, 402, 148, slate, gold, 12)
  box(112, 134, 376, 124, ink)
  const bath = rise(t, 4, 7),
    metal = rise(t, 10, 17)
  fade(bath, () => {
    box(113, 147, 374, 110, wash(0, 147, 0, 253, ember, '#b43726'), gold)
    glow(300, 180, 132, ember, 0.4)
  })
  for (let i = 0; i < 34; i++) {
    const x = 133 + noise(i) * 327,
      y = 230 - noise(i + 41) * 43
    const p = rise(t, 5 + noise(i) * 3, 10 + noise(i) * 3)
    if (p < 1) bead(x, y - 31 * p, 6 * (1 - p), pale)
  }
  for (let i = 0; i < 3; i++) {
    const x = 192 + 108 * i
    box(x - 25, 72, 50, 101, slate, pale)
    line([x, 42, x, 72], gold, 8)
    fade(rise(t, 8, 11), () => flow([x, 79, x, 234], t * 0.42, 6, aqua))
  }
  line([129, 42, 469, 42], gold, 7)
  if (metal) box(113, 257 - 45 * metal, 374, 45 * metal, wash(113, 0, 487, 0, slate, pale, '#c4dfed', slate), pale)
}

function solvay({ box, line, flow, bead, oval, glow, fade, brass }, t) {
  box(173, 49, 137, 224, brass(173, 137), gold, 22)
  box(190, 61, 104, 200, ink, pale, 10)
  for (let i = 0; i < 5; i++) line([192, 86 + 37 * i, 291, 86 + 37 * i], copper, 3)
  for (let i = 0; i < 6; i++) {
    const x = 204 + i * 15
    flow([x, 76, x, 242], t * 0.32 + i * 0.137, 6, aqua, 2.5)
    for (let j = 0; j < 4; j++) oval(x + 4, 242 - 167 * cycle(t * 0.43 + i * 0.17 + j / 4), 4, 4, null, gold, 1)
  }
  box(391, 163, 102, 107, sea, aqua, 13)
  const outlet = [295, 216, 442, 216, 442, 243]
  line(outlet, gold, 12)
  line(outlet, ink, 9)
  fade(rise(t, 4, 7), () => {
    flow(outlet, t * 0.35, 8, pale)
    for (let i = 0; i < 44 * rise(t, 5, 14); i++) bead(398 + noise(i) * 86, 263 - 26 * noise(i + 77), 3, pale)
  })
  fade(rise(t, 10, 12), () => {
    const loop = [443, 162, 443, 72, 335, 72, 335, 32, 109, 32, 109, 236, 189, 236]
    line(loop, gold, 14)
    line(loop, ink, 11)
    flow(loop, t * 0.22, 19, gold, 3)
    glow(443, 161, 41, gold)
  })
}

function penicillin({ box, line, fade, glow, at }, t) {
  function vial(x, y, scale, full) {
    at(x, y, 0, () => {
      const w = 40 * scale
      box(-w / 2, -w * 1.4, w, w * 1.4, '#89e6ff40', aqua, 6)
      box(-w * 0.35, -w * 1.65, w * 0.7, w * 0.25, gold, pale)
      if (full) box(-w * 0.4, -w * full - 2, 0.8 * w, w * full, gold)
      line([-w * 0.3, -w * 1.22, -w * 0.3, -w * 0.34], pale, 2)
    })
  }
  fade(1 - rise(t, 4, 7), () => {
    glow(300, 168, 149, aqua, 0.25)
    vial(300, 266, 3, 1 - rise(t, 0, 5))
  })
  fade(rise(t, 4, 7), () => {
    for (let i = 0; i < 3; i++) {
      const y = 124 + 75 * i
      box(81, y, 438, 9, slate, gold)
      for (let j = 0; j < 9; j++) {
        const p = rise(t, 5 + 3.4 * i + 0.37 * j, 7 + 3.4 * i + 0.37 * j)
        if (p) vial(109 + j * 48, y, 0.79 * p, 0.91)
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
