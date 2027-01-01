import { gold, pale, ink, aqua, copper, ember, slate, sea, tau, mix, cycle, rise, noise } from './engraving.mjs'

function paper({ box, oval, bead, line, fade, wash, at, brass }, t) {
  const lift = rise(t, 5, 9),
    test = rise(t, 13.3, 14.2)
  const y = 182 - lift * 98
  // A vat seen from above. Fibers gather on the mesh as it breaks the surface.
  oval(300, 215, 188, 73, brass(112, 376), gold)
  oval(300, 206, 184, 73, ink, pale, 3)
  oval(300, 211, 177, 63, wash(0, 148, 0, 270, sea, '#579d99', '#275968'), aqua)
  for (let i = 0; i < 60; i++) {
    const a = i * 1.9 + t * 0.28,
      r = Math.sqrt(noise(i))
    const x = 300 + 155 * Math.sin(a) * r,
      v = 211 + 54 * Math.cos(a) * r
    at(x, v, i + t, () => line([-5, 0, 0, 1, 4, -2], pale, 1.3))
  }
  fade(rise(t, 2.6, 4.3), () => {
    for (let i = 0; i < 22 && y < 147; i++) {
      const p = cycle(t * 1.3 + noise(i)),
        x = 185 + noise(i + 22) * 230
      if (t < 10 + p) bead(x, mix(y + 100, 247, p * p), 2.3, aqua)
    }
    const release = rise(t, 9.4, 11.2)
    fade(1 - release, () =>
      at(0, 60 * release, 0, () => {
        box(157, y, 286, 101, copper, pale, 5, 3)
        box(166, y + 9, 268, 83, sea, ink)
        for (let i = 172; i < 433; i += 8) line([i, y + 9, i, y + 92], gold, 0.7)
        for (let i = 14; i < 92; i += 5) line([166, y + i, 434, y + i], pale, 0.5)
      }),
    )
    fade(rise(t, 5, 8), () => {
      box(168, y + 10, 264, 81, wash(168, y, 435, y + 90, pale, '#fff9e2', '#dbb570'), pale)
      for (let i = 0; i < 95; i++) {
        const x = 171 + noise(i) * 252,
          v = y + 14 + noise(i + 10) * 72
        line([x, v, x + 5, v + noise(i + 8) * 5], '#be823a4d', 0.8)
      }
    })
  })
  // Leave a narrow uncoated strip to show how ink wicks into bare fibers.
  const glaze = rise(t, 11, 13.7)
  if (glaze) {
    const edge = 243 + 188 * glaze
    box(242, y + 11, edge - 242, 79, wash(242, y, edge, y + 80, '#f3b85f70', '#ffdb898f', '#fff6cfbd'))
    line([edge, y + 12, edge, y + 89], gold, 3)
    line([241, y + 13, 241, y + 89], copper, 1)
  }
  fade(rise(t, 11.3, 12.8), () => {
    const r = rise(t, 11.3, 13.5)
    oval(204, y + 51, 12 * r, 10 * r, ink)
    for (let i = 0; i < 48; i++) {
      const a = i * 2.4,
        reach = r * (12 + noise(i) * 12)
      line([204, y + 51, 204 + reach * Math.cos(a), y + 51 + reach * Math.sin(a)], '#09202d94', 1 + noise(i) * 2)
    }
  })
  fade(test, () => {
    const x = 257 + 149 * rise(t, 14, 17.1)
    const stroke = (u) => 10 * Math.sin((u - 257) * 0.105) + 5 * Math.sin((u - 257) * 0.18)
    for (let u = 257; u < x; u++) {
      const v = y + 51 + stroke(u)
      oval(u, v, 1.4, 2.3 + Math.cos((u - 257) * 0.105), ink)
    }
    at(x, y + 51 + stroke(x), 0.75, () => {
      line([0, 0, -6, -19, 0, -27, 6, -19, 0, 0], ink, 1.5, gold)
      line([0, 0, 0, -18], ink, 1)
      box(-5, -94, 10, 70, brass(-5, 10), gold)
    })
  })
}

function printing({ ctx, box, line, bead, brass, at, wash, fade, shape }, t) {
  const press = rise(t, 11.8, 13.5) - rise(t, 14.1, 15.8)
  const slide = rise(t, 15.4, 17.4)
  const frame = rise(t, 9.4, 11.3)
  const y = 55 + 102 * press
  fade(frame, () => {
    for (const x of [103, 467]) {
      box(x, 39, 30, 232, wash(x, 0, x + 30, 0, '#74351e', copper, '#75361c'), gold)
      for (const a of [64, 232]) box(x - 4, a, 38, 12, copper, gold)
    }
    box(88, 259, 424, 19, copper, gold)
  })
  box(132, 220, 336, 33, ink, gold)
  // Individual reversed type faces, first in clay and then in metal.
  const marks = [
    'M-7 -9 H7 V10 H-7Z M-7 0 H7',
    'M-9 10 Q-6 4 -6 -9 H7 V10 H3 M-6 -3 H6 M-6 3 H6',
    'M-8 -4 V8 H8 V-4 M0 -10 V8',
    'M0 -10 V10 H-4 M-9 -3 H-4 L-9 6 M7 -6 L1 -1 L9 7',
    'M-9 -4 H9 M0 -10 V10 M0 -4 L-9 7 M0 -4 L9 7',
    'M0 -10 Q1 5 -8 10 M0 0 L9 9 M-8 -5 L-6 -1 M8 -6 L5 -2',
    'M-7 -3 H7 M0 -9 V9 M-9 9 H9',
    'M-8 -8 H8 V9 H-8Z M-8 0 H8 M0 -8 V9',
    'M-7 -9 H7 V10 H-7Z M-7 -3 H7 M-7 3 H7',
  ]
  for (let i = 0; i < 9; i++) {
    const p = rise(t, i * 0.48, i * 0.48 + 1.8)
    const x = mix(70 + i * 56, 164 + i * 34, p),
      v = mix(102 + 16 * Math.sin(i * 3), 204, p)
    at(x, v, (1 - p) * (i - 4) * 0.15, () => {
      const metal = rise(t, 5.9 + i * 0.19, 6.9 + i * 0.19)
      box(-15, -18, 30, 46, wash(-15, 0, 15, 0, copper, ember, copper), pale)
      fade(metal, () => box(-15, -18, 30, 46, brass(-15, 30), gold))
      fade(1 - frame, () => {
        ctx.scale(-1, 1)
        shape(marks[i], null, ink, 2.2)
      })
      fade(frame, () => box(-10, -10, 20, 28, slate, gold))
      box(-12, -22, 24, 5, ink, gold)
    })
  }
  fade(frame, () => {
    box(291, 51, 18, Math.max(4, y - 51), brass(291, 18), gold, 2)
    for (let v = y; v > 52; v -= 7) line([286, v, 314, v - 5], pale, 3)
    const lever = 258 + 84 * press
    line([256, Math.min(y - 10, 82), lever, Math.min(y - 10, 82)], pale, 4)
    bead(lever, Math.min(y - 10, 82), 5, gold)
    box(123, 36, 354, 17, copper, gold)
    box(135, y, 330, 15, brass(135, 330), pale)
    bead(300, y + 7, 5, ink)
    const v = 173 - 90 * slide
    box(139, v, 322, 8 + 77 * slide, pale, gold)
    if (slide)
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 7; j++) {
          const x = 154 + j * 43
          line(
            [x, v + slide * (15 + i * 13), x + 19 + noise(i * 7 + j) * 18, v + slide * (15 + i * 13)],
            ink,
            3 * slide,
          )
        }
  })
}

function clock({ ctx, at, wheel, shape, line, box, bead, flow, oval, brass, fade }, t) {
  const step = t / 2,
    p = cycle(step),
    move = rise(p, 0.76, 0.97)
  const count = Math.floor(step) + move
  const a = (count * tau) / 12
  wheel(246, 176, 103, a, 12)
  for (let i = 0; i < 12; i++) {
    const turn = (i + Math.floor(step)) % 12
    const position = turn + move
    const angle = (position * tau) / 12
    at(246 + 112 * Math.sin(angle), 176 - 112 * Math.cos(angle), angle, () => {
      shape('M-17 -10 L-13 10 H13 L17 -10Z', brass(-17, 34), gold)
      if (i === 0) bead(0, 14, 5, ember)
      const fill = (turn === 0 ? rise(p, 0, 0.77) : 1) * (1 - rise(position, 2.05, 3.08))
      if (fill > 0) {
        ctx.save()
        ctx.clip(new Path2D('M-16 -9 L-12 9 H12 L16 -9Z'))
        ctx.rotate(-angle)
        box(-22, 16 - 24 * fill, 44, 24, sea, aqua)
        ctx.restore()
      }
    })
  }
  line([118, 39, 246, 39, 246, 45], gold, 8)
  flow([246, 44, 246, 67], t * 2, 5, aqua, 2)
  // Release a pin at two o'clock. Spill over the descending lip, then
  // let each drop fall independently of the wheel's next step.
  for (let i = 0; i < 8; i++) {
    const age = cycle(p - 0.79 - i * 0.021) * 3
    if (age >= 1) continue
    const spill = ((2 + rise(0.79 + i * 0.021, 0.76, 0.97)) * tau) / 12
    const x = 246 + 122 * Math.sin(spill) + 17 * Math.cos(spill)
    const y = 176 - 122 * Math.cos(spill) + 17 * Math.sin(spill)
    fade(1 - rise(age, 0.67, 1), () => bead(x + age * 23, y + age * age * 102, 2.8, aqua))
  }
  const kick = rise(p, 0.68, 0.79) - rise(p, 0.89, 1)
  at(387, 98, -kick * 0.5, () => {
    shape('M-51 29 L-5 -6 L18 -46 L29 -40 L7 8 L-41 38Z', copper, pale)
    box(12, -52, 24, 26, brass(12, 24), gold)
    bead(0, 0, 7, gold)
  })
  fade(rise(t, 10, 12), () => {
    line([246, 190, 455, 270], copper, 3)
    line([246, 161, 465, 241], gold, 3)
    wheel(461, 255, 15, a, 6)
    line([461, 238, 461, 185], gold, 5)
    at(461, 141, -0.35, () => {
      oval(0, 0, 48, 48, ink, gold, 3)
      oval(0, 0, 47, 14, null, gold, 2)
      oval(0, 0, 47 * Math.abs(Math.cos(a * 0.7)), 48, null, pale, 2)
      bead(0, 0, 11, gold)
      bead(46 * Math.cos(a), 14 * Math.sin(a), 5, aqua)
    })
  })
}

function distillation({ shape, line, bead, oval, wash, flame, flow, fade, glow }, t) {
  for (const x of [155, 189, 223]) flame(x, 275, 43 + 6 * Math.sin(t + x), t + x)
  line([101, 282, 280, 282], gold, 6)
  for (const x of [119, 189, 259]) line([x, 244, x + (x - 189) * 0.16, 282], gold, 4)
  line([107, 244, 271, 244], copper, 7)
  shape('M145 130 C36 275 342 275 233 130Z', '#42869555', aqua, 2.5)
  shape(
    'M129 161 Q151 158 181 163 T250 161 C279 265 99 265 129 161Z',
    wash(0, 161, 0, 240, '#fb995e', '#b12f38'),
    pale,
    1.6,
  )
  for (let i = 0; i < 17; i++) {
    const p = cycle(t * 0.52 + i * 0.43),
      x = 189 + 51 * Math.sin(i * 6.7)
    oval(x, 209 - 44 * p, 1 + p * 2, 1 + p * 2, null, pale, 1)
    oval(x, 171 + 4 * Math.sin(x + t), 8, 3, '#ad2548', '#ffbf94', 1)
  }
  shape('M111 127 Q186 -42 280 76 L437 176 L433 184 L259 104 L249 127Z', '#66bfc33b', aqua, 2.5)
  line([111, 129, 250, 129], gold, 6)
  line([145, 92, 167, 68, 181, 62], pale, 3)
  for (let i = 0; i < 3; i++) {
    const x = 151 + 39 * i
    flow([x, 157, x + 6, 128, x - 3, 101, 193 + i * 16, 66], t * 0.29 + i / 7, 4, pale, 2.2)
  }
  fade(rise(t, 5.2, 8), () => {
    glow(249, 78, 53, aqua, 0.45)
    for (let i = 0; i < 6; i++) {
      const p = cycle(t * 0.4 + i / 6)
      oval(195 + i * 11, 46 + p * 22, 2.5, 3.2, aqua)
    }
    flow([218, 60, 270, 87, 434, 180], t * 0.25, 7, aqua, 3)
  })
  shape('M417 204 V227 C355 289 513 289 451 227 V204Z', '#40768170', aqua, 2)
  line([413, 204, 455, 204], gold, 4)
  const fill = rise(t, 11.4, 18)
  if (fill) {
    glow(434, 255, 44, aqua, 0.35 * fill)
    oval(434, 265 - 10 * fill, 26 * Math.sqrt(fill), 11 * fill, aqua)
  }
  fade(rise(t, 10.8, 12.2), () => bead(434, 181 + (82 - 20 * fill) * cycle(t * 0.92) ** 2, 4, pale))
}

function lenses({ box, line, flame, glow, fade, oval, at, arrow }, t) {
  box(298, 50, 200, 236, '#03121f', gold)
  line([118, 169, 490, 169], '#88e4d438', 1)
  box(292, 46, 12, 119, slate, gold)
  box(292, 173, 12, 118, slate, gold)
  box(490, 60, 8, 218, pale, gold)
  for (let y = 76; y <= 262; y += 31) line([486, y, 490, y], gold, 1)
  box(107, 135, 26, 105, '#f8dfa0', pale)
  line([120, 135, 120, 125], ink, 4)
  flame(120, 127, 48, t)
  oval(120, 246, 44, 7, copper, gold)
  glow(298, 169, 28, pale, 0.55)
  // Top rays (gold) cross down during Beat 2; base rays (aqua) cross up during Beat 3.
  for (let i = 0; i < 10; i++) {
    const y = 84 + i * 17
    const topHalf = i < 5
    const start = topHalf ? 4.4 + i * 0.85 : 9.8 + (i - 5) * 0.85
    const p = rise(t, start, start + 3.1)
    if (!p) continue
    const color = topHalf ? gold : aqua
    const endX = mix(120, 490, p)
    const endY = mix(y, 169 + ((169 - y) * 190) / 180, p)
    if (i === 0 || i === 9) arrow(120, y, endX, endY, color, 2.1, 7)
    else line([120, y, endX, endY], color, i % 3 ? 0.9 : 1.8)
  }
  fade(rise(t, 12, 15.5) * 0.82, () =>
    at(484, 169, Math.PI, () => {
      glow(0, 0, 96, pale, 0.34)
      box(-5, -36, 10, 111, '#f9d193', pale)
      flame(0, -40, 48, t)
    }),
  )
}

function furnace({ shape, box, line, wheel, flow, flame, bead, glow, fade, wash }, t) {
  const a = t * 0.9
  wheel(120, 186, 65, a)
  const x = 120 + 31 * Math.cos(a),
    y = 186 + 31 * Math.sin(a)
  // A rigid connecting rod drives a piston with an outlet at either end.
  const piston = x + Math.sqrt(115 ** 2 - (y - 186) ** 2)
  box(189, 165, 95, 42, slate, gold)
  for (const side of [-1, 1]) {
    const port = side < 0 ? 196 : 278
    line([port, 166, port, 135], gold, 10)
    line([port, 166, port, 135], ink, 6)
  }
  line([196, 135, 296, 135], gold, 10)
  line([196, 135, 296, 135], ink, 6)
  for (const side of [-1, 1]) {
    const port = side < 0 ? 196 : 278
    const path = [port, 166, port, 135, 296, 135]
    const pressure = Math.max(0, -side * Math.sin(a))
    fade(pressure, () => flow(path, t * 0.52, 8, aqua, 2.4))
  }
  line([x, y, piston, 186], pale, 5)
  bead(x, y, 6, copper)
  box(piston - 4, 166, 8, 40, gold, ink)
  shape('M305 227 L287 167 L317 52 H381 L411 167 L393 227Z', copper, gold, 3)
  shape(
    'M315 215 L300 169 L327 59 H371 L397 169 L381 215Z',
    wash(0, 59, 0, 220, ink, '#963724', ember, gold),
    pale,
  )
  line([296, 135, 296, 186, 326, 186], gold, 12)
  line([296, 135, 296, 186, 326, 186], ink, 8)
  flow([296, 135, 296, 186, 326, 186], t * 0.65, 6, aqua, 2.6)
  for (let i = 0; i < 32; i++) bead(330 + 38 * noise(i), 65 + cycle(i / 32 + t * 0.09) * 87, 6, slate)
  for (let i = 0; i < 4; i++) flame(319 + i * 21, 205, 42 + rise(t, 4, 9) * 37, t + i)
  const pour = rise(t, 10, 14)
  glow(363, 208, 70, ember, 0.55 + pour * 0.3)
  for (let i = 0; i < 5; i++) {
    const u = 365 + i * 34,
      p = rise(t, 11 + i, 13 + i)
    box(u, 252, 22, 30, slate, gold)
    if (p) box(u + 2, 254, 18, p * 25, ember, pale)
  }
  const end = 376 + 136 * pour
  fade(pour, () => {
    line([362, 213, 376, 244, end, 244], ember, 10)
    flow([362, 213, 376, 244, end, 244], t * 0.6, 10, pale, 2)
    for (let i = 0; i < 5; i++) if (end >= 376 + i * 34) line([376 + i * 34, 244, 376 + i * 34, 258], gold, 6)
  })
}

export const golden = {
  paper,
  printing,
  'mechanical-clock': clock,
  distillation,
  'glass-lenses': lenses,
  'blast-furnace': furnace,
}
