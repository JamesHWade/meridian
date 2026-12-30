import { gold, pale, ink, aqua, copper, ember, slate, sea, tau, mix, cycle, rise, noise } from './engraving.mjs'

function catalysts({ line, bead, fade, glow, at }, t) {
  const cut = rise(t, 3, 6)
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
        const p = rise(t, 4 + 6 * k, 11 + 6 * k)
        for (const s of [-1, 1]) {
          line([-209, 49 * s, 209, 49 * s], gold, 6)
          for (let i = -8; i <= 8; i++) bead(i * 24, s * 43, 6, pale)
        }
        const x = mix(-194, 194, p),
          y = 28 * Math.sin(p * Math.PI)
        const split = rise(p, 0.43, 0.64)
        glow(0, 25, 68, aqua, Math.sin(p * Math.PI) * 0.6)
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
}

function silicon({ oval, box, line, glow, fade, wash }, t) {
  const spread = rise(t, 0, 4),
    mask = rise(t, 4, 8) - rise(t, 11, 15)
  oval(300, 221, 195, 75, slate, pale)
  oval(300, 213, 195, 75, wash(105, 0, 495, 0, sea, '#568b9a', '#cd81ac', sea), aqua)
  oval(300, 213, 193 * spread, 73 * spread, '#d79858af', gold)
  glow(300, 64, 113, '#c695ff', mask * 0.6)
  fade(mask, () => box(116, 48, 368, 53, ink, gold))
  for (let i = -5; i <= 5; i++) {
    const x = 300 + 31 * i
    fade(mask, () => {
      box(x - 8, 56, 16, 36, '#a075ed', pale)
      line([x - 8, 92, x - 11, 214, x + 11, 214, x + 8, 92], '#e1c7ff73', 1, '#b579f963')
    })
    for (let j = -3; j <= 3; j++) {
      if ((i / 5.7) ** 2 + (j / 3.9) ** 2 > 1) continue
      const y = 213 + j * 17
      fade(rise(t, 9 + j * 0.4, 14 + j * 0.4), () => {
        box(x - 14, y - 7, 28, 14, ink, aqua, 1, 0.8)
        line([x - 10, y - 4, x - 4, y - 4, x - 4, y + 3, x + 4, y + 3, x + 4, y - 4, x + 10, y - 4], gold, 1)
      })
    }
  }
}

function recycling({ line, box, oval, glow, flame, at, fade, wash }, t) {
  const scrap = rise(t, 4, 9),
    count = rise(t, 10, 16)
  for (let i = 0; i < 20; i++) {
    const x = 70 + i * 23
    const full = rise(t, i * 0.15, i * 0.15 + 0.6)
    box(x, 47, 17, 27, ink, gold)
    if (full) box(x, 74 - 27 * full, 17, 27 * full, gold)
  }
  const metal = wash(-28, 0, 28, 0, slate, pale, '#8ba4b7', slate)
  fade(1 - rise(t, 7.1, 8.4), () => {
    for (let i = 0; i < 3; i++)
      at(106 + 61 * i + 173 * scrap, 237 - 83 * scrap - 96 * Math.sin(Math.PI * scrap), scrap * 1.1, () => {
        box(-25, -83, 50, 83, metal, pale)
        oval(0, -83, 25, 6, slate, pale)
        line([-11, -84, 6, -84], ink, 3)
      })
  })
  for (let i = 0; i < 4; i++) flame(282 + 36 * i, 284, 46, t + i)
  box(247, 180, 182, 75, copper, gold)
  oval(338, 180, 91, 17, ember, pale)
  glow(336, 183, 84, ember)
  fade(count, () => {
    box(70, 89, 17, 27, aqua, pale)
    box(450, 225, 95, 33, wash(450, 0, 545, 0, slate, pale, slate), pale)
    line([459, 234, 532, 234], pale)
  })
}

function osmosis({ box, line, bead, flow, fade }, t) {
  const thin = rise(t, 4, 9),
    backing = rise(t, 9, 12)
  const width = mix(69, 7, thin)
  box(71, 77, 462, 192, '#164d61', pale, 8)
  box(83, 81, 171 * rise(t, 0, 16), 184, slate, gold)
  for (const y of [126, 172, 218]) {
    const x = 91 + 143 * rise(t, 0, 16)
    line([x - 16, y - 12, x, y, x - 16, y + 12], gold, 4)
  }
  box(300, 78, width, 190, gold, pale)
  fade(backing, () => {
    for (let i = 0; i < 7; i++) box(308, 79 + i * 29, 39, 13, slate, aqua, 2)
  })
  const x = 84 + 171 * rise(t, 0, 16)
  for (let i = 0; i < 32; i++) {
    const p = cycle(noise(i) + 0.05 * t)
    bead(mix(x + 3, 289, p), 89 + noise(i + 39) * 168, 4, ember)
  }
  for (let i = 0; i < 6; i++) {
    const y = 99 + i * 29
    flow([x, y, 519, y], t * 0.13 + Math.max(0, t - 8) * 0.4 + i * 0.47, 4 + Math.round(thin * 3), aqua, 3)
  }
}

function lithium({ box, line, bead, glow, fade, flow, oval }, t) {
  box(79, 102, 442, 176, '#14546273', gold, 10)
  const circuit = [117, 104, 117, 63, 483, 63, 483, 106]
  line(circuit, gold, 6)
  for (const x of [106, 472]) box(x, 108, 22, 163, copper, gold)
  for (let i = 0; i < 7; i++) {
    const y = 116 + i * 24
    box(128, y, 111, 8, slate, pale)
    box(361, y, 111, 8, sea, aqua)
  }
  for (let i = 0; i < 18; i++) {
    const y = 133 + 24 * (i % 6)
    const delay = i * 0.14
    const p = 1 - rise(t, 3 + delay, 7 + delay) + rise(t, 10 + delay, 14 + delay)
    const dx = Math.floor(i / 6) * 33
    bead(mix(148 + dx, 382 + dx, p), y, 5, gold)
  }
  const lit = rise(t, 10, 11) - rise(t, 16, 17.8)
  fade(lit, () => flow(circuit, t * 0.52, 14, aqua, 3))
  glow(300, 63, 72, gold, lit)
  oval(300, 63, 23, 23, lit > 0.4 ? gold : ink, pale)
  line([286, 69, 294, 52, 306, 74, 314, 57], lit > 0.4 ? ink : gold, 3)
}

function solar({ box, line, star, glow, fade, wheel }, t) {
  glow(114, 72, 70, gold)
  star(114, 72, 31, gold)
  box(98, 146, 296, 102, sea, aqua)
  for (let i = 0; i < 15; i++) line([110 + i * 19, 152, 110 + i * 19, 241], '#80c8cf57', 1)
  wheel(477, 156, 65, 0.75 * t, 8)
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8 + t * 0.75
    const x = 477 + 65 * Math.sin(a),
      y = 156 - 65 * Math.cos(a)
    line([x, y, x, y + 10], gold)
    box(x - 9, y + 9, 18, 12, copper, pale)
  }
  line([434, 265, 477, 156, 520, 265], gold, 5)
  const mirror = rise(t, 9, 12)
  fade(mirror, () => box(94, 248, 305, 11, pale, gold))
  for (let i = 0; i < 4; i++) {
    const p = cycle(t * 0.46 + i * 0.25)
    const x = 115 + 44 * i,
      stop = i % 2 ? 110 : 239
    const u = Math.min(stop, 174)
    line([x, 74, x + u * 0.45, 74 + u], gold, 1.5)
    if (i % 2) glow(x + 49, 184, 28, gold, 0.7 * p)
    else if (mirror) line([x + 78, 248, x + 120, 157], pale, 2)
    else line([x + 78, 248, x + 105, 305], gold, 1.2)
    const v = p * stop
    const y = 74 + v - 2 * Math.max(0, v - 174) * mirror
    star(x + v * 0.45, y, 4)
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
