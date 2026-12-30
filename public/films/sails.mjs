import { gold, pale, ink, aqua, copper, ember, slate, mix, cycle, rise, noise } from './engraving.mjs'

function cable({ line, shape, oval, box, fade, flow, bead, at, glow }, t) {
  // The copper core and jacket share a gentle curve below the waves.
  const wire = []
  for (let i = 0; i <= 60; i++) {
    const x = 106 + i * 6.5,
      y = 96 + 139 * (1 - ((i - 30) / 30) ** 2)
    wire.push(x, y)
  }
  shape('M48 132 Q100 117 150 132 T250 132 T350 132 T450 132 T550 132 V275 H48Z', '#187a8a70', aqua)
  line(wire.slice(0, 2 + 2 * Math.floor(60 * rise(t, 4, 9))), ink, 26)
  line(wire, copper, 9)
  line(wire, gold, 3)
  fade(1 - rise(t, 4, 7), () => {
    line([205, 46, 205, 145], copper, 44)
    for (let i = 0; i < 4; i++) line([186, 58 + i * 14, 224, 87 + i * 14], pale, 2)
    bead(221, 134 + 29 * cycle(t), 5, pale)
    oval(221, 168, 27, 9, pale, gold)
  })
  for (const x of [106, 496]) {
    box(x - 40, 41, 80, 65, slate, gold)
    oval(x, 73, 26, 26, pale, gold)
    at(x, 77, -0.8 + 1.45 * rise(t, x === 106 ? 10 : 14, x === 106 ? 10.4 : 14.4), () => {
      line([0, 0, 0, -23], ink, 3)
      bead(0, 0, 4, copper)
    })
  }
  const pulse = rise(t, 10, 14)
  const i = Math.round(60 * pulse) * 2
  if (pulse) {
    glow(wire[i], wire[i + 1], 42, aqua)
    bead(wire[i], wire[i + 1], 6, pale)
  }
  fade(rise(t, 14, 15), () => flow(wire, (t - 14) * 0.35, 6, aqua))
}

function platinum({ box, line, bead, glow, fade }, t) {
  const poison = rise(t, 4, 8) - rise(t, 12, 15),
    filter = rise(t, 10, 12)
  box(62, 89, 476, 158, '#29485788', gold, 14, 3)
  for (let i = 0; i < 9; i++) {
    const x = 279 + 23 * i
    for (const s of [-1, 1]) {
      const y = 168 + s * 63
      bead(x, y, 12, '#d1d7df')
      if (poison > i / 10) bead(x, y - 14 * s, 7, ember)
    }
  }
  for (let i = 0; i < 33; i++) {
    const p = cycle(t * 0.28 + i / 33)
    const x = 74 + 448 * p,
      y = 172 + 39 * Math.sin(2 * t + i * 7)
    const dust = i % 4 === 0 && t > 4
    if (dust && filter && x > 199) continue
    const active = !dust && x > 340 && poison < 0.5
    bead(x, y, 5, dust ? ember : active ? aqua : gold)
    if (active) {
      glow(x, y, 13, aqua, 0.3)
      bead(x + 7, y - 5, 3, pale)
    }
  }
  fade(filter, () => {
    for (let i = 0; i < 14; i++) line([191, 89 + i * 11, 207, 99 + i * 11], aqua, 5)
    for (let i = 0; i < 9; i++) bead(181, 232 - 18 * i * rise(t, 11 + i / 5, 15 + i / 5), 5, ember)
  })
}

function rubber({ oval, bead, at, line, box, fade, glow }, t) {
  box(79, 258, 432, 13, copper, gold)
  fade(1 - rise(t, 9, 12), () => {
    for (let i = 0; i < 2; i++) {
      const x = 193 + 214 * i,
        p = cycle(t * 0.55),
        bounce = rise(t, 3, 7)
      const height = i ? mix(59, 168, bounce) : 59
      const y = 226 - height * 4 * p * (1 - p)
      const squash = Math.max(0, 1 - Math.min(p, 1 - p) * 16)
      oval(x, 253, 38 - (226 - y) * 0.13, 5, ink)
      at(x, y + 10 * squash, t * 2, () => {
        oval(0, 0, 32 + 6 * squash, 32 - 10 * squash, slate, pale, 2)
        oval(0, 0, 13, 32 - 10 * squash, null, gold, 2)
      })
    }
  })
  fade(rise(t, 9, 12), () => {
    const stretch = 20 + 9 * Math.sin(t * 2)
    for (let j = 0; j < 3; j++) {
      const points = []
      for (let i = -7; i <= 7; i++) points.push(300 + i * stretch, 93 + j * 65 + Math.sin(i * 1.8) * 9)
      line(points, aqua, 3)
      for (let i = 0; i < points.length; i += 2) {
        const x = points[i],
          y = points[i + 1]
        if (j < 2 && i % 8 === 2) {
          line([x, y, x, y + 65], gold, 4)
          glow(x, y + 32, 25, gold)
          bead(x, y + 32, 8, gold)
        }
        bead(x, y, 6, aqua)
      }
    }
  })
}

function mauve({ shape, line, box, bead, glow, fade, wash }, t) {
  const purple = '#c478fc',
    extract = rise(t, 4, 9)
  shape('M148 54 H213 V129 Q348 276 181 276 Q14 276 148 129Z', '#54989944', aqua, 3)
  line([141, 54, 220, 54], gold, 6)
  shape('M101 199 Q182 213 260 199 Q301 276 181 276 Q60 276 101 199Z', '#100e22', pale)
  fade(extract, () => {
    glow(181, 215, 99, purple)
    shape(
      'M101 199 Q182 213 260 199 Q301 276 181 276 Q60 276 101 199Z',
      wash(0, 196, 0, 278, purple, '#742293', '#331446'),
      pale,
    )
  })
  for (let i = 0; i < 12; i++)
    bead(160 + noise(i) * 40, 64 + 142 * cycle(t * 0.5 + i / 12), 3, i % 3 ? pale : purple)
  fade(rise(t, 8, 11), () => {
    line([324, 60, 524, 60], gold, 6)
    for (let i = 0; i < 15; i++) {
      const x = 342 + i * 11,
        y = 64 + 11 * Math.sin(i * 0.71 + t * 0.5)
      const h = 186 - 7 * Math.cos(i * 0.6)
      const dye = rise(t, 10 + i * 0.17, 15 + i * 0.17)
      box(x, y, 12, h, pale)
      if (dye) box(x, y + h * (1 - dye), 12, h * dye, purple)
      box(x, y, 12, h, 'rgba(44,8,67,' + (0.19 + 0.18 * Math.sin(i * 0.91 + t * 0.8)) + ')')
    }
  })
}

function steel({ at, shape, box, bead, line, flame, glow, flow, fade, wash }, t) {
  const tilt = rise(t, 11, 16),
    blow = rise(t, 0, 3) - rise(t, 10, 12)
  for (const x of [127, 291]) box(x, 143, 21, 136, copper, gold)
  line([114, 280, 325, 280], gold, 8)
  at(220, 171, 1.34 * tilt, () => {
    shape('M-43 -104 L-95 -19 Q-116 99 0 99 Q116 99 95 -19 L43 -104Z', slate, gold, 3)
    shape('M-77 -5 Q-86 82 0 82 Q86 82 77 -5Z', wash(0, -5, 0, 82, pale, ember, '#bf3e19'), gold)
    glow(0, 1, 100, ember, blow * 0.83)
    fade(blow, () => {
      for (let i = -2; i <= 2; i++) {
        flow([i * 15, 85, i * 18, -5], t * 0.7 + i * 0.24, 4, aqua)
        flame(i * 19, -4, 60 + rise(t, 4, 8) * 64, t + i)
      }
    })
    bead(-94, 0, 10, gold)
    bead(94, 0, 10, gold)
  })
  box(388, 238, 119, 42, slate, gold)
  fade(rise(t, 15.5, 16), () => {
    shape('M330 184 Q404 184 420 250 H404 Q389 196 324 195Z', ember, pale)
    const h = 29 * rise(t, 15.5, 18)
    box(391, 275 - h, 113, h, ember, pale)
    glow(414, 236, 52, ember)
  })
}

function fertilizer({ box, line, bead, at, shape, fade }, t) {
  box(69, 154, 462, 133, '#563d30', gold)
  const growth = rise(t, 9, 17)
  for (let i = 0; i < 63; i++) bead(82 + noise(i) * 432, 167 + noise(i + 77) * 108, 2, copper)
  for (let i = 0; i < 30; i++) {
    const p = rise(t, 4 + noise(i) * 5, 10 + noise(i) * 6)
    const x = 151 + noise(i) * 87,
      y = 204 + noise(i + 51) * 48
    bead(mix(x, 345, p), mix(y, 171, p) + Math.sin(Math.PI * p) * 16, 7 - 4 * p, p ? aqua : gold)
  }
  fade(rise(t, 3, 6) - rise(t, 9, 12), () => {
    for (let i = 0; i < 7; i++) bead(155 + i * 13, 75 + 134 * cycle(t * 0.69 + noise(i)), 4, aqua)
  })
  for (let i = -3; i < 4; i++) line([345, 154, 345 + i * 8, 197, 345 + i * 24, 254 - 3 * i * i], pale, 2)
  const h = 27 + 81 * growth
  line([345, 154, 345, 154 - h], '#95c57c', 6)
  for (let i = 0; i < 6; i++)
    at(345, 145 - h * (i / 7), i % 2 ? 1.1 : -1.1, () => {
      const r = 0.21 + growth * 0.79
      shape(`M0 0 Q${-33 * r} ${-35 * r} 0 ${-70 * r} Q${33 * r} ${-35 * r} 0 0Z`, '#6ca565', gold, 1)
    })
}

export const sails = {
  'submarine-telegraph': cable,
  'contact-sulfuric-acid': platinum,
  'vulcanized-rubber': rubber,
  mauve,
  'bessemer-steel': steel,
  superphosphate: fertilizer,
}
