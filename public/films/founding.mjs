import { gold, pale, ink, aqua, copper, ember, slate, sea, mix, rise, noise } from './engraving.mjs'

function salt({ box, line, shape, bead, flow, flame, vapor, wheel, oval, fade }, t) {
  const depth = rise(t, 0, 6)
  box(80, 171, 441, 112, '#604232', gold)
  for (let i = 0; i < 5; i++) line([81, 180 + i * 20, 220, 196 + i * 20, 519, 180 + i * 20], copper, 3)
  oval(190, 247, 102, 23, sea, aqua)
  oval(278, 213, 65, 14, ink, gold)
  line([110, 170, 161, 55, 212, 170, 110, 170, 186, 112, 137, 112, 212, 170], gold, 5)
  wheel(161, 61, 20, Math.sin(t * 5) * 0.9, 7)
  box(151, 170, 20, depth * 74, ink)
  const y = 143 + 99 * depth - 19 * Math.abs(Math.sin(t * 3)) * (1 - depth)
  line([161, 61, 161, y], pale, 2)
  shape(`M151 ${y} l10 -16 l10 16 v5 h-20Z`, slate, gold)
  fade(rise(t, 5, 8), () => {
    const gas = [278, 213, 278, 128, 422, 128, 422, 115]
    line(gas, gold, 10)
    line(gas, ink, 7)
    flow(gas, t * 0.3, 9, gold)
    flow([167, 245, 167, 139], t * 0.45, 7, aqua, 2)
  })
  shape('M355 89 Q422 146 489 89Z', slate, pale)
  line([348, 89, 496, 89], gold, 5)
  fade(rise(t, 10, 12), () => {
    for (const x of [397, 422, 447]) flame(x, 138, 28, t + x)
    vapor(422, 86, 87, 51, t, pale)
    for (let i = 0; i < 50 * rise(t, 12, 18); i++) {
      const dx = 86 * noise(i) - 43
      bead(422 + dx, 85 - (30 - Math.abs(dx) * 0.68) * noise(i + 50), 3, pale)
    }
  })
}

function bronze({ at, box, line, shape, fade, brass, glow, oval }, t) {
  const gap = 103 * (1 - rise(t, 0, 5)) + 114 * rise(t, 12, 16)
  const pour = rise(t, 5, 8) - rise(t, 10, 11)
  glow(300, 155, 143, ember, pour * 0.7)
  at(300, 0, 0, () => {
    for (const x of [-61, 61]) line([x, 197, x * 1.2, 270], gold, 11)
    shape('M-82 102 Q-94 239 0 237 Q94 239 82 102Z', slate, pale)
  })
  fade(rise(t, 5, 9), () => {
    if (pour > 0) line([249, 39, 249, 156], ember, 13 * pour)
    shape('M209 102 Q202 241 300 238 Q398 241 391 102Z', brass(209, 182), pale, 3)
    for (const y of [119, 129, 168, 178]) line([218, y, 382, y], ink, 2)
    for (let i = -2; i <= 2; i++) {
      const x = 300 + i * 30
      line([x - 12, 149, x, 136, x + 12, 149, x, 162, x - 12, 149], sea, 4)
    }
    oval(300, 101, 95, 11, ink, gold, 5)
    glow(300, 147, 113, ember, pour)
  })
  for (const sign of [-1, 1])
    at(300 + sign * gap, 0, 0, () => {
      const x = sign * 104
      box(Math.min(0, x), 91, 104, 156, copper, gold, 9)
      for (let i = 0; i < 6; i++)
        line([x * 0.08, 115 + i * 20, x * 0.56, 102 + i * 20, x * 0.92, 115 + i * 20], gold, 2)
      fade(rise(t, 11, 13), () => line([x * 0.29, 91, x * 0.74, 154, x * 0.4, 172, x * 0.87, 247], ink, 4))
    })
}

function glass({ line, bead, oval, glow, wash, fade, flame }, t) {
  const melt = rise(t, 5, 10),
    blow = rise(t, 11, 17)
  for (let i = 0; i < 6; i++) flame(149 + i * 28, 276, 35, t + i)
  line([99, 148, 127, 236, 310, 236, 338, 148], gold, 6, '#793e29')
  fade(1 - melt, () => {
    for (let i = 0; i < 98; i++) {
      const x = 219 + 167 * (noise(i) - 0.5)
      const y = 222 - (80 - Math.abs(x - 219) * 0.59) * noise(i + 57)
      const ash = i % 3 === 0
      if (!ash || t > 3)
        bead(x, y - (ash ? 112 * (1 - rise(t, 3 + i / 98, 5 + i / 98)) : 0), 4, ash ? slate : pale)
    }
  })
  fade(melt, () => {
    glow(220, 194, 131, ember)
    oval(220, 184, 90, 32, sea, aqua)
  })
  const x = 234 + 142 * rise(t, 8, 12),
    y = 176 - 47 * rise(t, 8, 12)
  fade(rise(t, 7, 9), () => {
    line([83, 65, x, y], gold, 11)
    line([83, 65, x, y], ink, 5)
    const r = 19 + 64 * blow
    glow(x + r, y, r * 1.7, aqua, 0.32)
    oval(x + r, y, r, r * 0.93, wash(x, y - r, x + 2 * r, y + r, aqua, sea, '#184454', aqua), pale, 2.6)
    oval(x + r * 0.61, y - r * 0.49, r * 0.26, r * 0.1, pale)
    oval(x + r, y, r * 0.9, r * 0.83, null, aqua, 1)
  })
}

function iron({ box, shape, line, flame, glow, bead, oval, brass, fade, at }, t) {
  const seal = rise(t, 3, 6) - rise(t, 13, 16),
    heat = rise(t, 5, 8) - rise(t, 11, 15)
  const reveal = rise(t, 13, 17)
  for (let i = 0; i < 7; i++) flame(213 + i * 29, 278, 22 + heat * 58, t + i)
  shape('M191 92 L224 245 H376 L409 92Z', brass(191, 218), pale, 3)
  shape('M209 105 L237 226 H363 L391 105Z', ink, gold)
  fade(1 - rise(t, 6, 9), () => {
    for (let i = 0; i < 14; i++) {
      const x = 255 + noise(i) * 86,
        y = 208 - noise(i + 11) * 51
      box(x - 13, y - 11, 26, 23, slate, pale)
      at(x, y - 46 + heat * 40, i, () => oval(0, 0, 13, 5, '#83bd67', gold))
    }
  })
  fade(rise(t, 6, 10) * (1 - rise(t, 12, 15)), () => {
    box(234, 173, 132, 47, ember, gold)
    glow(300, 182, 150, ember, 0.82 * heat)
  })
  const y = 46 + 46 * seal
  fade(1 - rise(t, 13, 15), () => {
    box(183, y - 15, 234, 18, brass(183, 234), pale)
    bead(300, y - 20, 8, gold)
  })
  const u = 300 + reveal * 147,
    v = 184 - 77 * Math.sin(reveal * Math.PI)
  fade(rise(t, 12, 15), () => {
    oval(u, v + 19, 61, 25, slate, pale)
    oval(u, v, 61, 25, '#9bc8da', pale, 3)
    line([u - 30, v + 9, u + 9, v - 12], pale, 2)
  })
}

function concrete({ box, line, oval, flow, glow, fade, at }, t) {
  box(116, 52, 368, 228, slate, gold, 8, 3)
  for (let i = 0; i < 130; i++) {
    const x = 129 + noise(i) * 341,
      y = 64 + noise(i + 132) * 201
    at(x, y, i, () => oval(0, 0, 3 + noise(i + 330) * 9, 4, i % 5 ? ink : pale, '#70868a', 1))
  }
  const crack = [287, 52, 320, 112, 274, 157, 315, 205, 285, 280]
  line(crack, ink, 19)
  glow(291, 142, 48, gold)
  oval(291, 142, 16, 12, pale, gold)
  fade(rise(t, 4, 6), () => {
    line(crack, sea, 9)
    flow(crack, t * 0.22, 12, aqua)
  })
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 10; j++) {
      const x = mix(crack[i * 2], crack[i * 2 + 2], j / 10),
        y = mix(crack[i * 2 + 1], crack[i * 2 + 3], j / 10)
      const r = rise(t, 8 + noise(i * 10 + j) * 6, 17)
      if (r) at(x, y, j * 1.9, () => box(-10 * r, -9 * r, 20 * r, 18 * r, pale, gold, 1))
    }
}

function soap({ shape, box, line, flow, oval, fade, wash, vapor, at }, t) {
  const boiling = rise(t, 4, 7)
  shape('M77 151 Q98 341 274 253 L315 151Z', wash(77, 0, 315, 0, copper, gold, copper), pale)
  oval(196, 151, 119, 24, ink, gold, 3)
  oval(196, 153, 109, 19, '#92a250', pale)
  for (let i = 0; i < 2; i++) {
    const x = 118 + i * 156
    at(x, 78, i ? 0.64 : -0.64, () => box(-26, -28, 52, 54, i ? gold : slate, pale, 12))
    if (t < 8) flow([x, 92, 196, 149], t * 0.65, 10, i ? gold : pale)
  }
  fade(boiling, () => {
    vapor(196, 149, 91, 83, t, pale)
    line([196 + 54 * Math.sin(t * 3), 150, 211, 55], gold, 7)
    oval(196, 151, 68, 9, null, pale, 2)
  })
  for (let i = 0; i < 28; i++) {
    const p = rise(t, 8 + i * 0.27, 10 + i * 0.27)
    if (p)
      box(
        mix(212, 348 + 44 * (i % 4) + 13 * (Math.floor(i / 4) % 2), p),
        mix(149, 246 - 27 * Math.floor(i / 4), p) - 55 * Math.sin(p * Math.PI),
        40,
        23,
        i % 5 ? '#b5c66e' : pale,
        gold,
      )
  }
}

export const founding = { salt, bronze, glass, iron, concrete, 'alkali-soap': soap }
