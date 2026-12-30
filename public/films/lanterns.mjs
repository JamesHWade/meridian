import { gold, pale, ink, aqua, copper, ember, slate, sea, mix, cycle, rise, noise } from './engraving.mjs'

function lamp({ shape, box, line, glow, oval, flame, flow, fade, brass }, t) {
  const air = rise(t, 4, 10),
    draft = rise(t, 10, 14)
  box(213, 267, 174, 16, brass(213, 174), gold)
  box(253, 212, 94, 54, brass(253, 94), gold)
  oval(300, 210, 72, 14, copper, gold)
  fade(draft, () => {
    shape('M225 209 C183 162 236 134 236 99 V42 H364 V99 C364 134 417 162 375 209Z', '#73cddd18', aqua)
    line([244, 53, 244, 99, 225, 142], pale, 3)
  })
  glow(300, 138, 90 + 77 * draft, gold, 0.22 + 0.29 * draft)
  for (const s of [-1, 1]) {
    box(288 + s * 29, 180, 24, 32, slate, pale)
    flame(300 + 29 * s, 181, 56 + 42 * draft, t + s)
    fade(air, () => {
      flow(
        [300 + 128 * s, 228, 300 + 73 * s, 187, 300 + 56 * s, 118, 300 + 49 * s, 51],
        t * (0.34 + draft * 0.2),
        8,
      )
      flow([300 + 8 * s, 250, 300 + 8 * s, 181, 300 + 10 * s, 61], t * (0.34 + draft * 0.2), 8)
    })
  }
  oval(300, 180, 42, 8, gold, pale)
  oval(300, 180, 17, 5, ink, aqua)
}

function oxygen({ box, shape, line, bead, glow, at, brass, fade }, t) {
  const beam = 0.07 * Math.sin(3 * t) * (1 - rise(t, 0, 4))
  box(288, 96, 24, 172, brass(288, 24), gold)
  box(191, 266, 218, 15, copper, gold)
  at(300, 89, beam, () => {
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
    const p = rise(t, 4 + i * 0.36, 7 + i * 0.36)
    bead(
      mix(110 + noise(i) * 68, 120 + (i % 5) * 12, p),
      mix(111 + noise(i + 93) * 53 + 4 * Math.sin(t + i), 184 - Math.floor(i / 5) * 10, p) - y,
      4.6,
      ember,
    )
  }
  box(412, 159 + y, 86, 64, brass(412, 86), gold, 11)
  bead(455, 148 + y, 13, gold)
  fade(rise(t, 11, 14), () => {
    line([268, 166, 332, 166], pale, 5)
    line([268, 187, 332, 187], pale, 5)
  })
}

function soda({ box, shape, line, bead, vapor, glow, fade, at, flame }, t) {
  box(78, 151, 183, 108, copper, gold)
  for (let i = 0; i < 4; i++) line([79, 168 + 25 * i, 260, 168 + 25 * i], gold, 1)
  box(103, 190, 68, 69, ink, gold, 14)
  flame(137, 252, 56, t)
  box(196, 68, 48, 107, copper, gold)
  box(191, 64, 58, 14, slate, gold)
  for (let i = 0; i < 54; i++) {
    const u = i / 54,
      x = 86 + 88 * noise(i)
    if (t < u * 4 + 1)
      bead(x, 149 - 55 * (1 - Math.abs(x - 130) / 48) * noise(i + 18) + 85 * rise(t, u * 4, u * 4 + 1), 3, pale)
    const p = rise(t, 3 + u * 4, 6 + u * 4)
    if (p) bead(240 + 90 * noise(i) * p, 254 - 58 * noise(i + 11) * p, 3, pale)
  }
  fade(rise(t, 4, 8), () => {
    vapor(221, 65, 23, 37, t, pale)
    for (let i = 0; i < 35; i++) {
      const p = cycle(t * 0.13 + i / 35)
      glow(219 + 306 * p, 51 + 102 * p * p + Math.sin(5 * t + i) * 9, 34, '#e1e88a', 0.25)
    }
  })
  for (let i = 0; i < 5; i++)
    at(372 + 35 * i, 266, 0.06 * Math.sin(t + i), () => {
      const wilt = rise(t, 10 + i * 0.8, 14 + i * 0.8)
      line([0, 0, 0, -103], gold)
      for (const sign of [-1, 1])
        at(0, -46, sign * (0.6 + wilt * 1.5), () => {
          shape('M0 0 Q-29 -32 0 -60 Q22 -42 0 0Z', wilt > 0.5 ? copper : '#8ac773', gold, 1)
        })
    })
}

function condenser({ box, line, oval, bead, brass, flow, vapor, glow, fade }, t) {
  const split = rise(t, 4, 8),
    stroke = (1 - Math.cos(t * 2)) * 0.5
  const piston = 90 + 104 * stroke
  const cold = split + (1 - split) * (1 - stroke)
  glow(193, 195, 135, ember, 0.7 * cold)
  box(127, 71, 132, 205, brass(127, 132), gold)
  box(140, 79, 106, 190, ink, pale)
  box(140, piston, 106, 269 - piston, cold > 0.5 ? '#d688415e' : sea)
  box(187, piston - 67, 12, 68, brass(187, 12), gold)
  box(142, piston, 102, 15, copper, gold)
  vapor(194, 258, 69, 241 - piston, t, pale)
  fade(1 - split, () => flow([75, 82, 75, 207, 147, 224, 219, 257], t * 0.52, 8))
  fade(split, () => {
    const pipe = [248, 250, 315, 250, 315, 110, 438, 110, 438, 143]
    line(pipe, gold, 16)
    line(pipe, ink, 11)
    flow(pipe, t * 0.41, 12, pale)
    glow(439, 205, 102, aqua, 0.3)
    box(376, 142, 126, 132, sea, aqua, 14)
    box(393, 141, 92, 103, ink, pale, 10)
    for (let i = 0; i < 9; i++) {
      const p = cycle(t * 0.83 + i / 9)
      bead(406 + noise(i) * 63, 155 + 73 * p * p, 2 + 2 * p, aqua)
    }
    oval(439, 230, 43, 8, aqua)
  })
}

function bleach({ box, line, shape, oval, glow, at, wash, fade }, t) {
  const sun = rise(t, 0, 7)
  const x = 83 + 408 * sun,
    y = 97 - 43 * Math.sin(Math.PI * sun)
  glow(x, y, 83, gold)
  oval(x, y, 23, 23, gold, pale)
  line([76, 119, 524, 119], gold, 3)
  for (let i = 0; i < 4; i++)
    at(103 + 106 * i, 121, 0.03 * Math.sin(i + t), () => {
      const clean = i ? rise(t, 12 + i, 13 + i) : sun
      box(0, 0, 83, 121, wash(0, 0, 83, 0, '#bb894e', '#e2b975', '#bd9161'), gold)
      if (clean) box(0, 0, 83, 121 * clean, wash(0, 0, 83, 0, pale, '#fff', pale))
      for (let j = 0; j < 4; j++) line([8 + 20 * j, 4, 5 + 20 * j, 116], '#62492c42', 1)
      for (const u of [8, 69]) box(u, -11, 6, 21, copper, gold)
    })
  fade(rise(t, 5, 7), () =>
    at(64 + 375 * rise(t, 7, 14), 274, 0, () => {
      shape('M-35 -64 Q-46 -25 -35 9 H35 Q46 -25 35 -64Z', copper, gold)
      for (const v of [-54, -7]) line([-38, v, 38, v], ink, 6)
      oval(0, -64, 35, 8, pale, gold)
    }),
  )
}

function pile({ box, oval, brass, line, flow, fade }, t) {
  const wire = [157, 72, 157, 43, 385, 43, 385, 221]
  const back = [484, 221, 484, 85, 540, 85, 540, 293, 157, 293, 157, 268]
  for (let i = 0; i < 15; i++) {
    const y = 264 - i * 13 - 110 * (1 - rise(t, i * 0.29, i * 0.29 + 1.5))
    if (t < i * 0.29) continue
    const fill = [brass(94, 126), slate, aqua][i % 3]
    box(94, y - 10, 126, 12, fill)
    oval(157, y - 10, 63, 9, fill, ink)
  }
  box(331, 131, 205, 143, '#28647c6b', aqua, 9)
  box(337, 166, 193, 100, sea, aqua)
  fade(rise(t, 5, 8), () => {
    for (const path of [wire, back]) {
      line(path, gold, 5)
      flow(path, t * 0.35, 10, pale, 3)
    }
  })
  fade(rise(t, 10, 12), () => {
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
