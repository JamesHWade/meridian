import { gold, pale, ink, aqua, copper, ember, slate, sea, mix, rise, noise } from './engraving.mjs'

function salt({ box, line, shape, bead, flow, flame, vapor, wheel, oval, fade }, t) {
  const depth = rise(t, 0, 6)
  box(80, 171, 441, 112, '#604232', gold)
  for (let i = 0; i < 5; i++) line([81, 180 + i * 20, 220, 196 + i * 20, 519, 180 + i * 20], copper, 3)
  oval(190, 247, 102, 23, sea, aqua)
  oval(278, 213, 65, 14, ink, gold)
  line([110, 170, 161, 55, 212, 170, 110, 170, 186, 112, 137, 112, 212, 170], gold, 5)
  wheel(161, 61, 20, Math.sin(t * 5) * 0.9, 7)
  box(148, 170, 34, depth * 74, ink)
  const y = 143 + 99 * depth - 19 * Math.abs(Math.sin(t * 3)) * (1 - depth)
  fade(1 - rise(t, 5.5, 7.5), () => {
    line([161, 61, 161, y], pale, 2)
    shape(`M151 ${y} l10 -16 l10 16 v5 h-20Z`, slate, gold)
  })
  fade(rise(t, 5.5, 8), () => {
    const gas = [278, 213, 278, 138, 447, 138]
    const brine = [174, 245, 174, 76, 366, 76, 366, 96]
    line(brine, gold, 9)
    line(brine, ink, 6)
    for (let x = 206; x < 364; x += 36) line([x, 70, x, 82], gold, 3)
    flow(brine, t * 0.29, 16, aqua, 2.2)
    line(gas, gold, 10)
    line(gas, ink, 7)
    flow(gas, t * 0.3, 9, gold)
    for (const x of [397, 422, 447]) line([x, 138, x, 134], gold, 6)
  })
  shape('M355 89 Q422 146 489 89Z', slate, pale)
  fade(rise(t, 6.2, 9) - rise(t, 12.5, 16.5), () => shape('M365 92 Q422 136 479 92Z', sea, aqua))
  line([348, 89, 496, 89], gold, 5)
  fade(rise(t, 10.5, 12.5), () => {
    for (const x of [397, 422, 447]) flame(x, 138, 28, t + x)
    vapor(422, 86, 87, 51, t, pale)
    for (let i = 0; i < 50 * rise(t, 12, 18); i++) {
      const dx = 86 * noise(i) - 43
      bead(422 + dx, 85 - (30 - Math.abs(dx) * 0.68) * noise(i + 50), 3, pale)
    }
  })
}

function bronze({ at, box, line, shape, fade, brass, glow, oval }, t) {
  const open = rise(t, 12, 16)
  const gap = 114 * (1 - rise(t, 1.6, 5.6)) + 122 * open
  const pour = rise(t, 5.6, 7) - rise(t, 10, 11.4)
  glow(300, 155, 143, ember, pour * 0.7)
  shape('M219 111 Q215 227 300 227 Q385 227 381 111Z', slate, pale)
  fade(rise(t, 6.8, 10.5), () => {
    fade(open, () => {
      for (const x of [240, 300, 360]) line([x, 208, x + (x - 300) * 0.2, 270], gold, 10)
    })
    shape('M209 102 Q202 241 300 238 Q398 241 391 102Z', brass(209, 182), pale, 3)
    for (const y of [119, 129, 168, 178]) line([218, y, 382, y], ink, 2)
    for (const x of [240, 280, 320, 360]) line([x - 12, 149, x, 136, x + 12, 149, x, 162, x - 12, 149], sea, 4)
    for (const x of [260, 300, 340]) {
      const bottom = x === 300 ? 239 : 230
      line([x, 101, x, bottom], ink, 9)
      line([x, 101, x, bottom], gold, 6)
      for (let y = 116; y < bottom - 6; y += 15) line([x - 3, y, x + 3, y], copper, 2)
    }
    oval(300, 101, 95, 11, ink, gold, 5)
  })
  for (const sign of [-1, 1]) {
    at(300 + sign * gap, 91 + 24 * open, sign * 0.32 * open, () => {
      const x = sign * 104
      box(Math.min(0, x), 0, 104, 158, copper, gold, 9)
      for (let i = 0; i < 6; i++)
        line([x * 0.08, 24 + i * 20, x * 0.56, 11 + i * 20, x * 0.92, 24 + i * 20], gold, 2)
      fade(rise(t, 11, 12.6), () => line([x * 0.29, 0, x * 0.74, 63, x * 0.4, 81, x * 0.87, 158], ink, 4))
    })
  }
  fade(rise(t, 4.8, 5.6) - rise(t, 11.9, 13), () => {
    shape('M270 77 H330 L309 100 H291Z', slate, gold)
    at(300, 58, -0.15 + pour * 0.31, () => {
      shape('M0 0 L-26 16 Q-101 40 -99 -16 H-22Z', copper, gold)
      shape('M-96 -12 L-24 -12 L0 0 L-25 1Z', ember, pale)
    })
    if (pour) {
      line([300, 58, 300, 96], ember, 10 * pour)
      line([300, 58, 300, 90], pale, 3 * pour)
      glow(300, 89, 48, ember, pour)
    }
  })
}

function glass({ line, bead, oval, glow, wash, fade, flame }, t) {
  const melt = rise(t, 7.6, 11.4),
    blow = rise(t, 12.2, 17.2)
  for (let i = 0; i < 6; i++) flame(149 + i * 28, 276, 30 + 10 * melt, t + i)
  line([99, 148, 127, 236, 310, 236, 338, 148], gold, 6, '#793e29')
  fade(1 - melt, () => {
    for (let i = 0; i < 98; i++) {
      const x = 219 + 167 * (noise(i) - 0.5)
      const y = 222 - (80 - Math.abs(x - 219) * 0.59) * noise(i + 57)
      const ash = i % 3 === 0
      if (!ash) {
        bead(x, y, 4, pale)
      } else {
        const drop = rise(t, 5.2 + i / 120, 7.6 + i / 120)
        const alpha = rise(t, 4.9 + i / 180, 5.8 + i / 180)
        fade(alpha, () => bead(x, y - 104 * (1 - drop), 4, slate))
      }
    }
  })
  fade(melt, () => {
    glow(220, 194, 131, ember)
    oval(220, 184, 90, 32, sea, aqua)
  })
  const carry = rise(t, 10.6, 13.2)
  const x = 234 + 132 * carry,
    y = 176 - 38 * carry
  fade(rise(t, 10.2, 11.6), () => {
    line([83, 65, x, y], gold, 11)
    line([83, 65, x, y], ink, 5)
    // Align the molten glass bubble along the axis of the blowpipe.
    const dx = x - 83,
      dy = y - 65,
      len = Math.hypot(dx, dy) || 1
    const r = 18 + 60 * blow
    const bx = x + (dx / len) * (r * 0.92),
      by = y + (dy / len) * (r * 0.92)
    glow(bx, by, r * 1.7, aqua, 0.34)
    oval(bx, by, r, r * 0.93, wash(bx - r, by - r, bx + r, by + r, aqua, sea, '#184454', aqua), pale, 2.6)
    oval(bx - r * 0.34, by - r * 0.44, r * 0.24, r * 0.1, pale)
    oval(bx, by, r * 0.9, r * 0.83, null, aqua, 1)
  })
}

function iron({ ctx, box, shape, line, flame, glow, bead, oval, brass, fade, at }, t) {
  const seal = rise(t, 3, 6) - rise(t, 13, 16),
    heat = rise(t, 5, 8) - rise(t, 11, 15)
  const reveal = rise(t, 14, 17)
  box(178, 276, 244, 14, slate, gold, 3)
  fade(1 - rise(t, 11, 14), () => {
    for (let i = 0; i < 7; i++) flame(213 + i * 29, 276, 22 + heat * 58, t + i)
  })
  const cavity = 'M209 105 L237 226 H363 L391 105Z'
  shape('M191 92 L224 245 H376 L409 92Z', brass(191, 218), pale, 3)
  shape(cavity, ink, gold)
  fade(1 - rise(t, 6, 9), () => {
    for (let i = 0; i < 14; i++) {
      const x = 255 + noise(i) * 86,
        y = 208 - noise(i + 11) * 51
      box(x - 13, y - 11, 26, 23, slate, pale)
      at(x, y - 46 + heat * 40, i, () => oval(0, 0, 13, 5, '#83bd67', gold))
    }
  })
  // Clip molten iron strictly inside the sloped crucible chamber.
  fade(rise(t, 6, 10) * (1 - rise(t, 12, 15)), () => {
    ctx.save()
    ctx.clip(new Path2D(cavity))
    box(214, 173, 172, 56, ember, gold)
    ctx.restore()
    glow(300, 182, 150, ember, 0.82 * heat)
  })
  const y = 46 + 46 * seal
  at(300 - 146 * rise(t, 14.5, 16.7), y, -0.16 * rise(t, 13, 15), () => {
    box(-117, -15, 234, 18, brass(-117, 234), pale)
    bead(0, -20, 8, gold)
  })
  // The cutaway shows the cake settling inside the cooling crucible.
  fade(rise(t, 12, 14.7), () => {
    oval(300, 201, 61, 25, slate, pale)
    oval(300, 182, 61, 25, '#9bc8da', pale, 3)
    fade(reveal, () => {
      glow(300, 182, 76, aqua, 0.25 + 0.1 * Math.sin(t * 3))
      for (let i = -2; i <= 2; i++) {
        const pts = []
        for (let x = -40; x <= 40; x += 2) pts.push(300 + x, 182 + i * 6 + 2.5 * Math.sin(x / 8 + i * 0.6))
        line(pts, '#446e89', 1.5)
      }
      oval(282, 171, 14, 4, '#ffffff80')
    })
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
  const lime = 1 - 0.65 * rise(t, 6, 12)
  oval(291, 142, 16 * lime, 12 * lime, pale, gold)
  fade(rise(t, 4, 6), () => {
    line(crack, sea, 9)
    flow(crack, t * 0.22, 12, aqua)
  })
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 10; j++) {
      const x = mix(crack[i * 2], crack[i * 2 + 2], j / 10),
        y = mix(crack[i * 2 + 1], crack[i * 2 + 3], j / 10)
      const start = 10.6 + Math.abs(i + j / 10 - 1.65) * 2 + noise(i * 10 + j) * 0.38
      const r = rise(t, start, start + 1.65)
      if (r) at(x, y, j * 1.9, () => box(-10 * r, -9 * r, 20 * r, 18 * r, pale, gold, 1))
    }
}

function soap({ shape, box, line, flow, oval, fade, wash, vapor }, t) {
  const boiling = rise(t, 4, 7)
  const cut = rise(t, 9.4, 11.2)
  fade(1 - cut, () => {
    shape('M78 151 C82 268 310 268 314 151Z', wash(78, 0, 314, 0, copper, gold, copper), pale)
    oval(196, 151, 118, 24, ink, gold, 3)
    oval(196, 153, 108, 19, '#92a250', pale)
    // Ash scoop and narrow-necked oil jug.
    fade(1 - rise(t, 7.2, 9), () => {
      shape('M45 41 L81 66 Q97 47 157 90 Q102 119 72 75 L40 52Z', slate, gold)
      for (let i = 0; i < 17; i++) oval(103 + noise(i) * 32, 71 + noise(i + 22) * 12, 4, 3, pale)
      flow([152, 90, 168, 108, 179, 150], t * 0.74, 8, pale, 2.5)
    })
    fade(rise(t, 2, 4) - rise(t, 7.2, 9), () => {
      shape('M285 54 Q338 48 317 92 L301 89 Q322 66 287 66Z', copper, gold)
      shape(
        'M223 90 L251 69 C235 12 331 35 301 93 Q284 114 257 87 L227 100Z',
        wash(243, 0, 305, 0, copper, gold, copper),
        pale,
      )
      oval(225, 95, 5, 8, ink, gold)
      flow([225, 95, 214, 114, 208, 149], t * 0.65, 10, gold)
    })
    fade(boiling, () => {
      vapor(196, 149, 91, 83, t, pale)
      line([196 + 54 * Math.sin(t * 3), 150, 211, 55], gold, 7)
      oval(196, 151, 68, 9, null, pale, 2)
    })
    // Pouring stream guides the eye toward the curing frame during the transition.
    fade(rise(t, 8, 9.5) * (1 - cut), () => flow([258, 160, 326, 202, 368, 250], t * 0.6, 8, '#b5c66e', 4))
  })
  fade(cut, () => {
    // The slab is scored before each bar is lifted from its own place.
    box(66, 240, 237, 56, slate, gold)
    box(344, 270, 198, 8, copper, gold)
    for (let i = 0; i < 20; i++) {
      const row = Math.floor(i / 4),
        col = i % 4
      const p = rise(t, 10.6 + i * 0.24, 12.2 + i * 0.24)
      const x = mix(73 + (i % 10) * 22, 349 + col * 47 + 10 * (row % 2), p)
      const y = mix(244 + Math.floor(i / 10) * 22, 245 - row * 25, p) - 104 * Math.sin(p * Math.PI)
      box(x, y, 21 + 13 * p, 21 + 4 * p, i % 5 ? '#b5c66e' : pale, gold)
      oval(x + 10 + 7 * p, y + 11, 5, 4, null, '#797339', 1)
    }
  })
}

export const founding = { salt, bronze, glass, iron, concrete, 'alkali-soap': soap }
