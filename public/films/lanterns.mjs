import { gold, pale, ink, aqua, copper, ember, slate, sea, mix, cycle, rise, noise } from './engraving.mjs'

function lamp({ shape, box, line, glow, oval, flame, flow, fade, brass, wash }, t) {
  const curl = rise(t, 0.8, 5.2),
    air = rise(t, 6, 10),
    draft = rise(t, 11.4, 14.4)
  box(213, 267, 174, 16, brass(213, 174), gold)
  box(253, 212, 94, 54, brass(253, 94), gold)
  oval(300, 210, 72, 14, copper, gold)
  fade(draft, () => {
    shape('M225 209 C183 162 236 134 236 99 V42 H364 V99 C364 134 417 162 375 209Z', '#73cddd18', aqua)
    line([244, 53, 244, 99, 225, 142], pale, 3)
  })
  // Beat 1 curls a flat wick ribbon into a hollow brass-sleeved cylinder.
  const outerRx = mix(16, 42, curl)
  oval(300, 180, outerRx, 8, gold, pale)
  fade(curl, () => {
    oval(300, 180, 17 * curl, 5 * curl, ink, aqua)
    shape('M249 239 H282 V181 H318 V239 H351 V255 H249Z', ink, gold)
  })
  fade(1 - curl, () => box(284, 180, 32, 32, slate, pale))
  glow(300, 134, 92 + 88 * draft, gold, 0.24 + 0.34 * draft)
  // Cohesive tubular mantle flame when the chimney draft draws both streams upward.
  fade(curl, () => {
    const h = 58 + 46 * draft
    shape(
      `M260 181 Q258 ${181 - h * 0.72} 300 ${181 - h * 1.08} Q342 ${181 - h * 0.72} 340 181Z`,
      wash(0, 181 - h, 0, 181, '#fff9be', '#ffc24d', '#ff6921cc'),
      null,
    )
    shape(
      `M278 181 Q282 ${181 - h * 0.56} 300 ${181 - h * 0.8} Q318 ${181 - h * 0.56} 322 181Z`,
      '#fffbe0cc',
      null,
    )
  })
  for (const s of [-1, 1]) {
    fade(curl, () => box(288 + s * 29, 180, 24, 32, slate, pale))
    flame(300 + mix(0, 24, curl) * s, 181, 48 + 38 * draft, t + s)
    fade(air, () => {
      // Outer air enters under the chimney gallery vents, never passing through the glass wall.
      flow(
        [300 + 114 * s, 224, 300 + 70 * s, 212, 300 + 50 * s, 182, 300 + 44 * s, 118, 300 + 38 * s, 51],
        t * (0.34 + draft * 0.2),
        8,
      )
      flow(
        [300 + 69 * s, 247, 300 + 15 * s, 247, 300 + 8 * s, 230, 300 + 8 * s, 181, 300 + 10 * s, 61],
        t * (0.34 + draft * 0.2),
        8,
      )
    })
  }
}

function oxygen({ box, shape, line, bead, glow, at, brass, fade }, t) {
  const beam = 0.07 * Math.sin(3 * t) * (1 - rise(t, 0, 4))
  box(288, 96, 24, 172, brass(288, 24), gold)
  box(191, 266, 218, 15, copper, gold)
  shape('M265 49 Q300 32 335 49', null, pale, 2)
  line([300, 33, 300, 48], aqua, 3)
  at(300, 89, beam, () => {
    line([0, 0, 0, -46], gold, 4)
    line([-168, 0, 168, 0], gold, 7)
    bead(0, 0, 13, gold)
    for (const x of [-155, 155])
      at(x, 0, -beam, () => {
        line([-78, 136, 0, 0, 78, 136], gold, 1.6)
        shape('M-80 136 Q0 177 80 136Z', copper, pale)
      })
  })
  const y = Math.sin(beam) * 155
  box(98, 96 - y, 94, 127, '#71c3e245', aqua, 12)
  box(110, 87 - y, 70, 11, copper, gold)
  box(112, 190 - y, 66, 30, slate, gold)
  glow(145, 191 - y, 59, ember, 0.6 * Math.sin(Math.PI * rise(t, 3, 15)))
  for (let i = 0; i < 15; i++) {
    const p = rise(t, 3 + i * 0.41, 6 + i * 0.41)
    bead(
      mix(110 + noise(i) * 68, 120 + (i % 5) * 12, p),
      mix(111 + noise(i + 93) * 53 + 4 * Math.sin(t + i), 184 - Math.floor(i / 5) * 10, p) - y,
      4.6,
      ember,
    )
  }
  box(412, 159 + y, 86, 64, brass(412, 86), gold, 11)
  bead(455, 148 + y, 13, gold)
  fade(rise(t, 12.2, 14.5), () => {
    const pulse = 0.55 + 0.35 * Math.sin(t * 4)
    glow(300, 41, 28, aqua, pulse * 0.55)
    glow(455, 190 + y, 52, gold, pulse * 0.28)
  })
  fade(rise(t, 2, 4) - rise(t, 10, 13), () => {
    shape('M41 127 L48 106 L146 201Z', '#ffc96166', gold, 1)
    glow(46, 115, 40, gold)
    bead(46, 115, 13, gold)
  })
}

function soda({ box, shape, line, bead, vapor, glow, fade, at, flame }, t) {
  box(78, 151, 183, 108, copper, gold)
  for (let i = 0; i < 4; i++) line([79, 168 + 25 * i, 260, 168 + 25 * i], gold, 1)
  box(103, 190, 68, 69, ink, gold, 14)
  flame(137, 252, 56, t)
  box(196, 68, 48, 107, copper, gold)
  box(191, 64, 58, 14, slate, gold)
  shape('M85 87 H178 L146 143 V170 H117 V143Z', slate, gold)
  shape('M235 214 H272 L288 243 H335 L329 262 H240Z', ink, gold)
  box(242, 251, 100, 12, copper, gold)
  for (let i = 0; i < 54; i++) {
    const u = i / 54,
      fall = rise(t, u * 4.5, u * 4.5 + 1.5)
    const x = 131 + (noise(i) - 0.5) * 64 * (1 - 0.75 * fall)
    if (fall < 1) bead(x, mix(98 + noise(i + 58) * 10, 164, fall), 3, pale)
    const p = rise(t, 4 + u * 4, 5.6 + u * 4)
    if (p) bead(mix(247, 262 + 65 * noise(i), p), mix(222, 247 - noise(i + 11) * 16, p * p), 3, pale)
  }
  fade(rise(t, 4, 8), () => {
    vapor(221, 65, 23, 37, t, pale)
    for (let i = 0; i < 14; i++) {
      const p = cycle(t * 0.13 + i / 14)
      glow(219 + 306 * p, 51 + 102 * p * p + Math.sin(5 * t + i) * 9, 38, '#e1e88a', 0.3)
    }
  })
  for (let i = 0; i < 5; i++)
    at(372 + 35 * i, 266, 0.06 * Math.sin(t + i), () => {
      const wilt = rise(t, 10 + i * 0.8, 14 + i * 0.8)
      line([0, 0, 0, -103], gold)
      for (const sign of [-1, 1])
        at(0, -46, sign * (0.6 + wilt * 1.5), () => {
          shape('M0 0 Q-29 -32 0 -60 Q22 -42 0 0Z', '#8ac773', gold, 1)
          fade(wilt, () => shape('M0 0 Q-29 -32 0 -60 Q22 -42 0 0Z', copper, gold, 1))
        })
    })
}

function condenser({ box, line, oval, bead, brass, flow, vapor, glow, fade }, t) {
  const split = rise(t, 6, 9),
    condense = rise(t, 11, 13.5),
    stroke = (1 - Math.cos(t * 2)) * 0.5
  const piston = 90 + 104 * stroke
  const hot = split + (1 - split) * (1 - stroke)
  glow(193, 195, 135, ember, 0.7 * hot)
  box(127, 71, 132, 205, brass(127, 132), gold)
  box(140, 79, 106, 190, ink, pale)
  box(140, piston, 106, 269 - piston, '#64462d')
  fade(1 - hot, () => box(140, piston, 106, 269 - piston, sea))
  box(187, piston - 67, 12, 68, brass(187, 12), gold)
  box(142, piston, 102, 15, copper, gold)
  vapor(194, 258, 69, 241 - piston, t, pale)
  fade(1 - split, () => {
    const feed = [75, 82, 75, 207, 147, 224]
    line(feed, gold, 14)
    line(feed, ink, 10)
    fade(stroke, () => flow([...feed, 219, 257], t * 0.52, 11))
  })
  fade(split, () => {
    const pipe = [248, 250, 315, 250, 315, 110, 438, 110, 438, 143]
    line(pipe, gold, 16)
    line(pipe, ink, 11)
    flow(pipe, t * 0.41, 12, pale)
    glow(439, 205, 102, aqua, 0.25 + 0.2 * condense)
    box(376, 142, 126, 132, sea, aqua, 14)
    box(393, 141, 92, 103, ink, pale, 10)
    fade(condense, () => {
      for (let i = 0; i < 9; i++) {
        const p = cycle(t * 0.83 + i / 9)
        bead(406 + noise(i) * 63, 155 + 73 * p * p, 2 + 2 * p, aqua)
      }
      oval(439, 230, 43, 8 * condense, aqua)
    })
  })
}

function bleach({ box, line, shape, oval, glow, at, wash, fade, flow }, t) {
  const sun = rise(t, 0, 7)
  const change = rise(t, 5.5, 7.5)
  fade(1 - change, () => {
    const x = 83 + 408 * sun,
      y = 97 - 43 * Math.sin(Math.PI * sun)
    glow(x, y, 83, gold)
    oval(x, y, 23, 23, gold, pale)
    shape('M112 126 Q276 102 493 126 L555 276 H44Z', wash(0, 121, 0, 276, '#476936', '#799745'), gold)
    for (let i = 0; i < 50; i++) {
      const x = 117 + noise(i) * 361,
        y = 133 + noise(i + 98) * 142
      line([x - 4, y - 5, x, y, x + 3, y - 7], '#bae081', 1.5)
    }
    for (let i = 0; i < 4; i++) {
      const sheet = `M${129 + i * 92} 139 h70 l${i * 23 - 18} 113 h-92Z`
      shape(sheet, '#b7874a', gold)
      fade(sun, () => shape(sheet, pale, null))
    }
  })
  fade(change, () => {
    box(192, 185, 324, 88, slate, gold, 11)
    oval(354, 185, 162, 27, sea, aqua, 3)
    // First sheet whitens in Beat 2 liquid bleach; the next two whiten as Tennant's cask pours in Beat 3.
    const starts = [7.4, 13.0, 14.3]
    for (let i = 0; i < 3; i++) {
      const x = 239 + 89 * i
      const clean = rise(t, starts[i], starts[i] + 1.5)
      box(x, 124, 71, 104, '#c3945c', gold)
      if (clean) box(x, 228 - 104 * clean, 71, 104 * clean, wash(x, 0, x + 71, 0, pale, '#fff', pale))
      for (let j = 1; j < 4; j++) line([x + 17 * j, 125, x + 17 * j, 227], '#62492c42', 1)
    }
    shape('M192 185 Q348 226 516 185 V257 Q357 304 192 257Z', '#167988bc', aqua)
    fade(rise(t, 10.6, 12), () => {
      at(117, 114, 0.83 * rise(t, 11.4, 13), () => {
        shape('M-35 -54 Q-46 -18 -35 35 H35 Q46 -18 35 -54Z', copper, gold)
        for (const y of [-41, 21]) line([-37, y, 37, y], ink, 6)
        oval(0, -54, 35, 8, pale, gold)
      })
      fade(rise(t, 12.2, 13) - rise(t, 15.2, 16.2), () => flow([181, 103, 208, 132, 225, 183], t * 0.8, 10, pale, 3))
    })
  })
}

function pile({ box, oval, brass, line, flow, fade }, t) {
  const wire = [157, 72, 157, 43, 385, 43, 385, 115]
  const back = [484, 115, 484, 85, 540, 85, 540, 293, 157, 293, 157, 268]
  // Each cell has a wet separator between copper and zinc. Adjacent cells touch metal to metal.
  for (let i = 0; i < 15; i++) {
    const appear = rise(t, i * 0.29, i * 0.29 + 0.45)
    if (!appear) continue
    const y = 264 - i * 13 - 43 * (1 - rise(t, i * 0.29, i * 0.29 + 1.5))
    const fill = [brass(94, 126), aqua, slate][i % 3]
    fade(appear, () => {
      box(94, y - 10, 126, 12, fill)
      oval(157, y - 10, 63, 9, fill, ink)
    })
  }
  box(331, 131, 205, 143, '#28647c6b', aqua, 9)
  box(337, 166, 193, 100, sea, aqua)
  fade(rise(t, 5.8, 8.2), () => {
    for (const x of [385, 484]) box(x - 5, 112, 10, 114, brass(x - 5, 10), pale)
    for (const path of [wire, back]) {
      line(path, gold, 5)
      flow(path, t * 0.35, 10, pale, 3)
    }
  })
  fade(rise(t, 11.4, 13), () => {
    for (let i = 0; i < 24; i++) {
      const p = cycle(t * 0.5 + i / 24)
      oval((i % 3 ? 385 : 484) + 11 * Math.sin(t * 2 + i), 220 - 65 * p, 2 + 3 * p, 2 + 3 * p, null, pale, 1.3)
    }
  })
}

export const lanterns = {
  'argand-lamp': lamp,
  oxygen,
  'soda-from-salt': soda,
  'steam-condenser': condenser,
  'chlorine-bleaching': bleach,
  'voltaic-pile': pile,
}
