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
    shape('M54 130 Q89 84 168 100 Q263 119 296 165 Q251 193 150 175 L53 150Z', '#63784c', gold)
    shape('M161 148 Q191 125 181 63 L212 54 Q200 126 226 151 L193 140Z', copper, gold)
    for (const [x, y, r] of [
      [159, 58, 25],
      [196, 47, 29],
      [229, 62, 24],
      [188, 67, 20],
    ])
      oval(x, y, r, r * 0.75, '#387459', '#a6c767')
    for (let i = 0; i < 3; i++) line([184, 84 + i * 9, 207, 97 + i * 9], pale, 2)
    line([207, 115, 221, 119], gold, 4)
    bead(221, 121 + 23 * cycle(t) ** 2, 4, pale)
    shape('M201 144 H241 Q222 178 201 144Z', slate, gold)
    oval(221, 144, 19, 4, pale, gold)
  })
  for (const x of [106, 496]) {
    box(x - 40, 41, 80, 65, slate, gold)
    oval(x, 73, 26, 26, pale, gold)
    at(x, 77, -0.8 + 1.45 * rise(t, x === 106 ? 11.5 : 15.5, x === 106 ? 11.9 : 15.9), () => {
      line([0, 0, 0, -23], ink, 3)
      bead(0, 0, 4, copper)
    })
  }
  const pulse = rise(t, 11.5, 15.5)
  if (pulse) {
    const x = 106 + 390 * pulse,
      y = 96 + 139 * (1 - (2 * pulse - 1) ** 2)
    glow(x, y, 42, aqua)
    bead(x, y, 6, pale)
  }
  fade(rise(t, 15.5, 16.5), () => flow(wire, (t - 15.5) * 0.35, 6, aqua))
}

function platinum({ box, line, bead, glow, fade }, t) {
  const poison = rise(t, 4, 8) - rise(t, 12, 15),
    filter = rise(t, 10, 12)
  box(62, 89, 476, 158, '#29485788', gold, 14, 3)
  for (let i = 0; i < 9; i++) {
    const x = 279 + 23 * i
    const coat = rise(poison, i / 10 - 0.08, i / 10 + 0.08)
    for (const s of [-1, 1]) {
      const y = 168 + s * 63
      bead(x, y, 12, '#d1d7df')
      fade(coat, () => bead(x, y - 14 * s, 7 * (0.4 + 0.6 * coat), ember))
    }
  }
  for (let i = 0; i < 33; i++) {
    const p = cycle(t * 0.28 + i / 33)
    const x = 74 + 448 * p,
      y = 172 + 39 * Math.sin(2 * t + i * 7)
    const dustOn = i % 4 === 0 ? rise(t, 3.8, 4.8) : 0
    // Decide at the instant this particle reached the filter. Particles that
    // already passed it keep travelling as the screen closes.
    const crossed = t - (x - 199) / (448 * 0.28)
    const visible = dustOn > 0 && x > 199 ? 1 - dustOn * rise(crossed, 10, 12) : 1
    const react = (1 - dustOn) * rise(x, 315, 360) * (1 - rise(poison, 0.3, 0.7))
    fade(visible, () => {
      bead(x, y, 5, gold)
      fade(dustOn, () => bead(x, y, 5, ember))
      fade(react, () => {
        glow(x, y, 13, aqua, 0.3)
        bead(x, y, 5, aqua)
        bead(x + 7, y - 5, 3, pale)
      })
    })
  }
  fade(filter, () => {
    for (let i = 0; i < 14; i++) line([191, 89 + i * 11, 207, 99 + i * 11], aqua, 5)
    for (let i = 0; i < 9; i++) bead(181, 232 - 18 * i * rise(t, 11 + i / 5, 15 + i / 5), 5, ember)
  })
}

function rubber({ ctx, shape, oval, bead, line, box, fade, glow }, t) {
  box(79, 258, 432, 13, copper, gold)
  fade(1 - rise(t, 7, 9), () => {
    shape('M285 38 C255 94 344 38 338 113 Q340 133 354 117', null, '#99d087', 4)
    shape('M308 70 Q309 33 367 42 Q349 80 308 70Z', '#599967', gold)
    shape('M335 91 Q299 101 291 81 Q270 59 258 102 Q269 139 291 103Z', '#b98cea', pale)
    bead(353 + 48 * cycle(t * 0.68), 119 + 84 * cycle(t * 0.68) ** 2, 5, aqua)
  })
  fade(1 - rise(t, 9, 12), () => {
    for (let i = 0; i < 2; i++) {
      const x = 193 + 214 * i,
        p = cycle(t * 0.55),
        bounce = rise(t, 3, 7)
      const height = i ? mix(59, 168, bounce) : 59
      const y = 226 - height * 4 * p * (1 - p)
      const squash = Math.max(0, 1 - Math.min(p, 1 - p) * 16)
      oval(x, 253, 38 - (226 - y) * 0.13, 5, ink)
      // Squash vertically against the floor before applying ball rotation.
      ctx.save()
      ctx.translate(x, y + 10 * squash)
      ctx.scale(1 + 0.19 * squash, 1 - 0.31 * squash)
      ctx.rotate(t * 2)
      oval(0, 0, 32, 32, slate, pale, 2)
      oval(0, 0, 13, 32, null, gold, 2)
      ctx.restore()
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

function mauve({ shape, line, bead, glow, fade, wash }, t) {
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
  for (let i = 0; i < 12; i++) {
    const dropY = 64 + 142 * cycle(t * 0.5 + i / 12)
    const x = 160 + noise(i) * 40
    bead(x, dropY, 3, pale)
    if (i % 3 === 0) fade(extract * rise(dropY, 165, 204), () => bead(x, dropY, 3, purple))
  }
  fade(rise(t, 8, 11), () => {
    line([324, 60, 524, 60], gold, 6)
    const silk =
      'M345 60 H503 Q501 168 519 249 Q500 266 471 252 T421 252 T371 252 Q349 240 329 253 Q351 174 345 60Z'
    const edge = 292 - 271 * rise(t, 10.5, 17)
    shape(silk, wash(0, edge - 17, 0, edge + 17, pale, '#f3c2f4', purple, '#a14bc9'), gold)
    // Soft vertical highlights share the curved hem of the fabric.
    shape(
      silk,
      wash(
        335,
        0,
        509,
        0,
        '#2b0a5275',
        '#ffffff36',
        '#390b5272',
        '#ffffff67',
        '#1c013e90',
        '#ffffff49',
        '#3905528a',
        '#ffffff68',
        '#1f0f3d74',
      ),
      null,
    )
    for (let i = 0; i < 4; i++) {
      const x = 360 + 43 * i
      shape(`M${x} 63 q${-5 + Math.sin(t + i) * 3} 70 ${(x - 424) * 0.12} 174`, null, '#fff4ea55', 1.6)
    }
  })
}

function steel({ ctx, at, shape, box, bead, line, flame, glow, flow, fade, wash }, t) {
  const angle = 1.83 * rise(t, 11, 17.3)
  const blow = rise(t, 0, 3) - rise(t, 10, 12)
  // Rotate the open vessel about its bearings. The lower lip sets the
  // spilling level in world coordinates, so the free surface stays level.
  const lipX = 43 * Math.cos(angle) + 104 * Math.sin(angle)
  const lipY = 43 * Math.sin(angle) - 104 * Math.cos(angle)
  const depth = Math.max(-4, lipY - 3)
  const pour = rise(lipY, -1, 5)
  const shell = 'M-43 -104 L-95 -19 Q-116 99 0 99 Q116 99 95 -19 L43 -104'
  line([96, 280, 335, 280], gold, 8)
  for (const x of [121, 309]) box(x - 10, 157, 20, 122, copper, gold)
  at(215, 157, angle, () => {
    shape(shell, slate, gold, 4)
    ctx.save()
    ctx.clip(new Path2D(shell))
    ctx.rotate(-angle)
    box(-130, depth, 260, 125, wash(0, depth, 0, 104, pale, ember, '#bf3e19'), null, 0)
    line([-130, depth, 130, depth], pale, 3)
    ctx.restore()
    shape(shell, null, gold, 3)
    glow(0, 1, 100, ember, blow * 0.83)
    fade(blow, () => {
      for (let i = -2; i <= 2; i++) {
        flow([i * 15, 85, i * 18, -5], t * 0.7 + i * 0.24, 4, aqua)
        flame(i * 19, -4, 60 + rise(t, 4, 8) * 64, t + i)
      }
    })
  })
  line([121, 157, 309, 157], ink, 8)
  line([121, 157, 309, 157], gold, 4)
  for (const x of [121, 215, 309]) bead(x, 157, 10, gold)
  box(336, 252, 149, 45, slate, gold)
  fade(pour, () => {
    const x = 215 + lipX,
      y = 157 + lipY
    const h = 32 * rise(t, 14.8, 17.8)
    box(340, 293 - h, 141, h, ember, pale)
    shape(`M${x} ${y - 9} Q389 ${y - 5} 413 ${290 - h} H397 Q380 ${y + 6} ${x - 2} ${y + 2}Z`, ember, pale)
    glow(404, 285 - h, 53, ember)
  })
}

function fertilizer({ box, line, bead, oval, at, shape, fade }, t) {
  box(69, 154, 462, 133, '#563d30', gold)
  const growth = rise(t, 9, 17)
  for (let i = 0; i < 63; i++) bead(82 + noise(i) * 432, 167 + noise(i + 77) * 108, 2, copper)
  for (let i = 0; i < 30; i++) {
    const p = rise(t, 5 + noise(i) * 5, 11 + noise(i) * 5)
    const x = 151 + noise(i) * 87,
      y = 204 + noise(i + 51) * 48
    const root = (i % 7) - 3
    const tip = 254 - 3 * root * root
    const bx = mix(x, 345 + 24 * root, p)
    const by = mix(y, tip, p) + Math.sin(Math.PI * p) * 16
    const r = 7 - 4 * p
    bead(bx, by, r, gold)
    fade(rise(p, 0, 0.28), () => bead(bx, by, r, aqua))
  }
  fade(rise(t, 3, 6) - rise(t, 9, 12), () => {
    shape('M86 39 H119 V51 C119 81 149 41 196 66 L193 77 Q153 65 122 99 H82 Q102 66 86 39Z', slate, gold)
    line([155, 76, 228, 76], gold, 6)
    oval(232, 76, 7, 11, slate, gold, 1.5)
    for (let i = 0; i < 7; i++) {
      const drop = cycle(t * 0.69 + noise(i))
      bead(155 + i * 13 + drop * (i - 3) * 2.5, 80 + 128 * drop, 3.5, aqua)
    }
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
