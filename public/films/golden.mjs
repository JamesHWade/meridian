import { gold, pale, ink, aqua, copper, ember, slate, sea, tau, mix, cycle, rise, noise } from './engraving.mjs'

function paper({ box, oval, bead, line, fade, wash, at, brass }, t) {
  const lift = rise(t, 5, 10),
    test = rise(t, 11, 14)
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
  fade(rise(t, 3, 5), () => {
    for (let i = 0; i < 22 && y < 147; i++) {
      const p = cycle(t * 1.3 + noise(i)),
        x = 185 + noise(i + 22) * 230
      if (t < 10 + p) bead(x, mix(y + 100, 247, p * p), 2.3, aqua)
    }
    box(157, y, 286, 101, copper, pale, 5, 3)
    box(166, y + 9, 268, 83, sea, ink)
    for (let i = 172; i < 433; i += 8) line([i, y + 9, i, y + 92], gold, 0.7)
    for (let i = 14; i < 92; i += 5) line([166, y + i, 434, y + i], pale, 0.5)
    fade(rise(t, 5, 8), () => {
      box(168, y + 10, 264, 81, wash(168, y, 435, y + 90, pale, '#fff9e2', '#dbb570'), pale)
      for (let i = 0; i < 95; i++) {
        const x = 171 + noise(i) * 252,
          v = y + 14 + noise(i + 10) * 72
        line([x, v, x + 5, v + noise(i + 8) * 5], '#be823a4d', 0.8)
      }
    })
  })
  fade(test, () => {
    const x = 196 + 208 * rise(t, 13, 17)
    for (let u = 196; u < x; u += 1) {
      const v = y + 51 + 12 * Math.sin(u * 0.16)
      oval(u, v, 1.5, 2.2 + Math.sin(u * 0.16), ink)
    }
    at(x, y + 51 + 12 * Math.sin(x * 0.16), 0.75, () => {
      line([0, 0, -6, -19, 0, -27, 6, -19, 0, 0], ink, 1.5, gold)
      line([0, 0, 0, -18], ink, 1)
      box(-5, -94, 10, 70, brass(-5, 10), gold)
    })
  })
}

function printing({ box, line, bead, brass, at, wash, fade }, t) {
  const press = rise(t, 12, 14) - rise(t, 14.6, 16.5),
    slide = rise(t, 15, 18)
  const y = 55 + 112 * press
  for (const x of [103, 467]) {
    box(x, 39, 30, 232, brass(x, 30), gold)
    for (const a of [64, 232]) box(x - 4, a, 38, 12, copper, gold)
  }
  box(88, 259, 424, 19, copper, gold)
  box(132, 220, 336, 33, ink, gold)
  for (let i = 0; i < 9; i++) {
    const p = rise(t, i * 0.48, i * 0.48 + 1.8)
    const x = mix(70 + i * 56, 164 + i * 34, p),
      v = mix(102 + 16 * Math.sin(i * 3), 204, p)
    at(x, v, (1 - p) * (i - 4) * 0.15, () => {
      box(-15, -18, 30, 46, wash(-15, 0, 15, 0, copper, ember, copper), pale)
      fade(rise(t, 6 + i * 0.23, 7 + i * 0.23), () => box(-15, -18, 30, 46, brass(-15, 30), gold))
      const marks = [
        [-8, -9, 8, -9, 0, -9, 0, 10],
        [-8, -9, -8, 10, -8, 0, 8, 0, 8, -9, 8, 10],
        [7, -9, -7, -9, -7, 9, 7, 9, -7, 9, -7, 0, 4, 0],
        [-7, 9, 0, -9, 7, 9, -5, 4, 5, 4],
      ]
      line(marks[i % 4], ink, 2.5)
      box(-12, -22, 24, 5, ink, gold)
    })
  }
  fade(rise(t, 9, 11), () => {
    for (let v = y; v > 48; v -= 7) line([284, v, 316, v - 5], gold, 4)
    box(141, 36, 318, 17, copper, gold)
    box(135, y, 330, 15, brass(135, 330), pale)
    const v = 174 - 81 * slide
    box(139, v, 322, 8 + 65 * slide, pale, gold)
    if (slide)
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 7; j++) {
          const x = 154 + j * 43
          line(
            [x, v + slide * (15 + i * 13), x + 19 + noise(i * 7 + j) * 18, v + slide * (15 + i * 13)],
            ink,
            3 * slide,
          )
        }
      }
    bead(300, y + 7, 5, ink)
  })
}

function clock({ at, wheel, shape, line, box, bead, flow, oval, brass, fade }, t) {
  const step = t / 2,
    p = cycle(step),
    move = rise(p, 0.76, 0.97)
  const count = Math.floor(step) + move
  const a = (count * tau) / 12
  wheel(246, 176, 103, a, 12)
  for (let i = 0; i < 12; i++) {
    const angle = a + (i * tau) / 12
    at(246 + 112 * Math.sin(angle), 176 - 112 * Math.cos(angle), angle, () => {
      shape('M-17 -10 L-13 10 H13 L17 -10Z', brass(-17, 34), gold)
      if (i === 0) bead(0, 14, 5, ember)
      const n = (i + Math.floor(step)) % 12
      if (n < 4) box(-11, 7 - 15 * (n ? 1 : rise(p, 0, 0.77)), 22, 15 * (n ? 1 : rise(p, 0, 0.77)), sea, aqua, 1)
    })
  }
  line([118, 39, 246, 39, 246, 45], gold, 8)
  flow([246, 44, 246, 67], t * 2, 5, aqua, 2)
  const kick = rise(p, 0.68, 0.79) - rise(p, 0.89, 1)
  at(397, 172, -kick * 0.38, () => {
    shape('M-53 -25 L-35 -25 L0 -5 L19 -58 L30 -54 L6 8 L-52 -10Z', copper, pale)
    box(15, -68, 24, 27, brass(15, 24), gold)
    bead(0, 0, 7, gold)
  })
  fade(rise(t, 10, 12), () => {
    line([246, 190, 455, 270], copper, 3)
    line([246, 161, 465, 241], gold, 3)
    wheel(461, 255, 15, a * 1.6, 6)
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
  fade(rise(t, 4, 7), () => {
    glow(249, 78, 53, aqua, 0.4)
    flow([218, 60, 270, 87, 434, 180], t * 0.25, 7, aqua, 3)
  })
  shape('M417 204 V227 C355 289 513 289 451 227 V204Z', '#40768170', aqua, 2)
  line([413, 204, 455, 204], gold, 4)
  const fill = rise(t, 10, 18)
  oval(434, 265 - 10 * fill, 26 * Math.sqrt(fill), 11 * fill, aqua)
  fade(rise(t, 9, 11), () => bead(434, 181 + (82 - 20 * fill) * cycle(t * 0.92) ** 2, 4, pale))
}

function lenses({ box, line, flame, glow, fade, oval, at }, t) {
  box(298, 50, 200, 236, '#03121f', gold)
  box(292, 46, 12, 119, slate, gold)
  box(292, 173, 12, 118, slate, gold)
  box(490, 60, 8, 218, pale, gold)
  box(107, 135, 26, 105, '#f8dfa0', pale)
  line([120, 135, 120, 125], ink, 4)
  flame(120, 127, 48, t)
  oval(120, 246, 44, 7, copper, gold)
  glow(298, 169, 24, pale, 0.5)
  // The pinhole maps each height to the other side of the optical axis.
  for (let i = 0; i < 10; i++) {
    const y = 84 + i * 17
    const p = rise(t, 4 + i * 0.7, 7 + i * 0.7)
    const color = i < 3 ? gold : aqua
    line([120, y, mix(120, 490, p), mix(y, 169 + ((169 - y) * 190) / 180, p)], color, i % 3 ? 0.9 : 2)
  }
  fade(rise(t, 11, 15), () =>
    at(481, 169, Math.PI, () => {
      box(-7, -35, 14, 111, '#f9d193', pale)
      flame(0, -43, 44, t)
    }),
  )
}

function furnace({ shape, box, line, wheel, flow, flame, bead, glow, fade, wash }, t) {
  wheel(120, 186, 65, t * 0.9)
  const x = 120 + 31 * Math.cos(t * 1.8),
    y = 186 + 31 * Math.sin(t * 1.8)
  const piston = x + 85
  box(181, 165, 103, 42, slate, gold)
  line([x, y, piston, 186], pale, 5)
  bead(x, y, 6, copper)
  box(piston, 165, 9, 42, gold, ink)
  line([282, 186, 320, 186], gold, 15)
  flow([284, 186, 335, 186], t, 5, aqua)
  shape('M305 227 L287 167 L317 52 H381 L411 167 L393 227Z', copper, gold, 3)
  shape(
    'M315 215 L300 169 L327 59 H371 L397 169 L381 215Z',
    wash(0, 59, 0, 220, ink, '#963724', ember, gold),
    pale,
  )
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
