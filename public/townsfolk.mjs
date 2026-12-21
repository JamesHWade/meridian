// Small, self-contained canvas figures for the living map.  The drawing uses a
// 44-unit tall model and scales it around the villager's feet, so callers can
// place people in the same scene coordinate system as the map artwork.

const TAU = Math.PI * 2
const MODEL_HEIGHT = 44

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const number = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback)

const PALETTES = [
  {
    coat: '#277c79',
    coatLight: '#53b3a0',
    coatShadow: '#18505c',
    trim: '#f0bb58',
    hat: '#246b70',
    hatLight: '#4da598',
    hatShadow: '#173f53',
    leg: '#35466b',
    legShadow: '#202d51',
    boot: '#5b3d3d',
    skin: '#d59a73',
    skinLight: '#f0c293',
    skinShadow: '#9d5f51',
    hair: '#452d39',
    hairLight: '#754753',
    accent: '#e36f55',
    apron: '#f2d98d',
  },
  {
    coat: '#b85d45',
    coatLight: '#e58b61',
    coatShadow: '#71384a',
    trim: '#e6b84f',
    hat: '#d17a4c',
    hatLight: '#f0ac69',
    hatShadow: '#773b43',
    leg: '#3d4267',
    legShadow: '#292949',
    boot: '#573d35',
    skin: '#9b5a43',
    skinLight: '#c9805b',
    skinShadow: '#663a3a',
    hair: '#241e30',
    hairLight: '#4b2f3c',
    accent: '#56a7a0',
    apron: '#f0cd82',
  },
  {
    coat: '#4d4e93',
    coatLight: '#7776c1',
    coatShadow: '#2b2d68',
    trim: '#e8bb55',
    hat: '#37396f',
    hatLight: '#6263ad',
    hatShadow: '#20244f',
    leg: '#31345e',
    legShadow: '#202344',
    boot: '#463444',
    skin: '#6f413d',
    skinLight: '#a86654',
    skinShadow: '#472d37',
    hair: '#171b2e',
    hairLight: '#343957',
    accent: '#de7a65',
    apron: '#d7e1c2',
  },
  {
    coat: '#638b5b',
    coatLight: '#a3be72',
    coatShadow: '#365d50',
    trim: '#e8bc55',
    hat: '#416d5c',
    hatLight: '#77a778',
    hatShadow: '#29484a',
    leg: '#3a4a56',
    legShadow: '#263641',
    boot: '#6c4936',
    skin: '#e1af83',
    skinLight: '#f5d2a5',
    skinShadow: '#a96c59',
    hair: '#623e32',
    hairLight: '#93614a',
    accent: '#d76654',
    apron: '#f0dca4',
  },
  {
    coat: '#d39a35',
    coatLight: '#f0c55b',
    coatShadow: '#8b5337',
    trim: '#f5e2a1',
    hat: '#a94d52',
    hatLight: '#dc7561',
    hatShadow: '#693345',
    leg: '#334862',
    legShadow: '#222f4d',
    boot: '#49383c',
    skin: '#b96e4e',
    skinLight: '#e0a072',
    skinShadow: '#78443f',
    hair: '#2b2032',
    hairLight: '#64404a',
    accent: '#4a9e9a',
    apron: '#f7e0a3',
  },
  {
    coat: '#9a577c',
    coatLight: '#d7869d',
    coatShadow: '#58365e',
    trim: '#eac158',
    hat: '#356d83',
    hatLight: '#62a4ad',
    hatShadow: '#23445e',
    leg: '#38415d',
    legShadow: '#242b49',
    boot: '#5c3c4a',
    skin: '#754b48',
    skinLight: '#ad7562',
    skinShadow: '#4f3440',
    hair: '#181c2d',
    hairLight: '#39324b',
    accent: '#e9ad4d',
    apron: '#e7d7a0',
  },
]

function shape(ctx, fill, stroke, width, draw) {
  ctx.beginPath()
  draw(ctx)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = width
    ctx.stroke()
  }
}

function stroke(ctx, color, width, draw) {
  ctx.beginPath()
  draw(ctx)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function ovalPath(ctx, x, y, rx, ry) {
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU)
    return
  }
  // ellipse() is present in every browser Canvas 2D context; this fallback is
  // useful for the tiny recording contexts used by local smoke tests.
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(rx, ry)
  ctx.arc(0, 0, 1, 0, TAU)
  ctx.restore()
}

function oval(ctx, x, y, rx, ry, fill, outline = null, width = 0.7) {
  ctx.beginPath()
  ovalPath(ctx, x, y, rx, ry)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (outline) {
    ctx.strokeStyle = outline
    ctx.lineWidth = width
    ctx.stroke()
  }
}

function poly(ctx, points, fill, outline = null, width = 0.7) {
  shape(ctx, fill, outline, width, (path) => {
    path.moveTo(points[0][0], points[0][1])
    for (let i = 1; i < points.length; i++) path.lineTo(points[i][0], points[i][1])
    path.closePath()
  })
}

function line(ctx, x1, y1, x2, y2, color, width = 0.8) {
  stroke(ctx, color, width, (path) => {
    path.moveTo(x1, y1)
    path.lineTo(x2, y2)
  })
}

function drawLeg(ctx, hipX, kneeX, ankleX, lift, p, outline) {
  shape(ctx, p.leg, outline, 0.72, (path) => {
    path.moveTo(hipX - 1.25, -12)
    path.quadraticCurveTo(hipX - 1.45, -9, kneeX - 1.05, -6.2)
    path.lineTo(ankleX - 1.02, -1.25 - lift)
    path.lineTo(ankleX + 1.05, -1.25 - lift)
    path.lineTo(kneeX + 1.05, -5.9)
    path.quadraticCurveTo(hipX + 1.35, -9.1, hipX + 1.25, -12)
    path.closePath()
  })
  shape(ctx, p.legShadow, null, 0, (path) => {
    path.moveTo(ankleX + 0.2, -1.55 - lift)
    path.lineTo(ankleX + 1.05, -1.25 - lift)
    path.lineTo(ankleX + 1.05, -0.85 - lift)
    path.lineTo(ankleX - 0.05, -0.86 - lift)
    path.closePath()
  })
  // Boots point in the villager's facing direction (positive model x).
  shape(ctx, p.boot, outline, 0.68, (path) => {
    path.moveTo(ankleX - 1.2, -1.55 - lift)
    path.quadraticCurveTo(ankleX - 0.5, -2.2 - lift, ankleX + 0.4, -1.7 - lift)
    path.quadraticCurveTo(ankleX + 1.55, -1.55 - lift, ankleX + 2.05, -0.65 - lift)
    path.quadraticCurveTo(ankleX + 1.45, 0.05 - lift, ankleX - 0.55, -0.25 - lift)
    path.lineTo(ankleX - 1.45, -0.7 - lift)
    path.closePath()
  })
  line(ctx, ankleX - 0.6, -1.3 - lift, ankleX + 1.1, -0.92 - lift, p.trim, 0.42)
}

function drawArm(ctx, shoulder, elbow, hand, p, outline, sleeveColor = p.coat) {
  // A dark outer stroke gives the tiny articulated arm a clear silhouette;
  // the narrower colored strokes add the sunlit fabric and warm skin.
  stroke(ctx, outline, 4.25, (path) => {
    path.moveTo(shoulder[0], shoulder[1])
    path.lineTo(elbow[0], elbow[1])
    path.lineTo(hand[0], hand[1])
  })
  stroke(ctx, sleeveColor, 3.35, (path) => {
    path.moveTo(shoulder[0], shoulder[1])
    path.lineTo(elbow[0], elbow[1])
  })
  stroke(ctx, p.skin, 2.15, (path) => {
    path.moveTo(elbow[0], elbow[1])
    path.lineTo(hand[0], hand[1])
  })
  oval(ctx, hand[0], hand[1], 1.26, 1.15, p.skinLight, outline, 0.5)
  oval(ctx, elbow[0], elbow[1], 0.66, 0.66, p.skin, null)
  line(ctx, shoulder[0] - 0.3, shoulder[1] + 0.2, elbow[0] - 0.22, elbow[1] + 0.1, p.coatLight, 0.42)
}

function drawHair(ctx, p, variant, outline) {
  const style = variant % 4
  if (style === 0) {
    oval(ctx, -3.75, -32.3, 2.4, 4.3, p.hair, outline, 0.7)
    oval(ctx, 3.65, -32.3, 2.4, 4.3, p.hair, outline, 0.7)
    oval(ctx, -4.35, -29.7, 1.35, 2.4, p.hairLight, null)
    oval(ctx, 4.05, -29.3, 1.2, 2.6, p.hairLight, null)
  } else if (style === 1) {
    oval(ctx, -3.85, -32.4, 2.25, 4.5, p.hair, outline, 0.7)
    oval(ctx, 3.7, -32.5, 2.05, 4.7, p.hair, outline, 0.7)
    oval(ctx, -4.8, -30.2, 1.1, 2, p.hairLight, null)
    oval(ctx, 4.72, -28.9, 1.25, 2.9, p.hairLight, outline, 0.42)
    oval(ctx, 4.86, -26.35, 0.9, 1.25, p.hair, outline, 0.46)
  } else if (style === 2) {
    shape(ctx, p.hair, outline, 0.7, (path) => {
      path.moveTo(-4.9, -35.3)
      path.quadraticCurveTo(-4.8, -38.7, -1.2, -38.7)
      path.quadraticCurveTo(2.7, -39.1, 4.8, -35.1)
      path.lineTo(4.4, -29.1)
      path.quadraticCurveTo(3.5, -27.1, 2.7, -29.1)
      path.lineTo(1.1, -27.7)
      path.lineTo(-0.5, -29)
      path.lineTo(-2.2, -27.5)
      path.lineTo(-4.6, -29.1)
      path.closePath()
    })
    line(ctx, -3.45, -35.7, -1.2, -37.2, p.hairLight, 0.55)
  } else {
    oval(ctx, -4.25, -31.8, 2.2, 4.7, p.hair, outline, 0.7)
    oval(ctx, 4.12, -32, 2.25, 4.5, p.hair, outline, 0.7)
    oval(ctx, -4.85, -29.5, 1.1, 2.1, p.hairLight, null)
    oval(ctx, 4.75, -29.7, 1.05, 2.3, p.hairLight, null)
  }
}

function drawFace(ctx, p, variant, look, outline) {
  shape(ctx, p.skin, outline, 0.75, (path) => {
    path.moveTo(-3.65, -34.9)
    path.quadraticCurveTo(-2.9, -38, 0.45, -38.2)
    path.quadraticCurveTo(3.6, -37.6, 4.15, -34.3)
    path.lineTo(3.72, -29.4)
    path.quadraticCurveTo(2.3, -26.8, -0.2, -26.65)
    path.quadraticCurveTo(-3.15, -27.1, -4.1, -30.3)
    path.closePath()
  })
  // Warm sunlight from upper left, cool indigo on the far cheek.
  shape(ctx, p.skinLight, null, 0, (path) => {
    path.moveTo(-3.18, -35.8)
    path.quadraticCurveTo(-1.8, -37.6, 0.1, -37.3)
    path.quadraticCurveTo(-1.55, -34.6, -1.05, -31.2)
    path.quadraticCurveTo(-1.4, -29.1, -2.6, -28.3)
    path.quadraticCurveTo(-3.8, -30.7, -3.18, -35.8)
    path.closePath()
  })
  shape(ctx, p.skinShadow, null, 0, (path) => {
    path.moveTo(2.05, -37.2)
    path.quadraticCurveTo(4.15, -35.75, 3.72, -29.4)
    path.quadraticCurveTo(2.35, -27.1, 1.05, -27.1)
    path.quadraticCurveTo(2.5, -30.5, 2.05, -37.2)
    path.closePath()
  })

  const eyeFar = -1.05
  const eyeNear = 1.5
  oval(ctx, eyeFar, -33.25, 0.78, 0.63, '#fff5dc', outline, 0.35)
  oval(ctx, eyeNear, -33.12, 0.86, 0.68, '#fff8e8', outline, 0.35)
  oval(ctx, eyeFar + look * 0.34, -33.22, 0.34, 0.4, '#293052', null)
  oval(ctx, eyeNear + look * 0.38, -33.1, 0.38, 0.43, '#202849', null)
  oval(ctx, eyeFar + look * 0.34 - 0.08, -33.34, 0.11, 0.12, '#ffffff', null)
  oval(ctx, eyeNear + look * 0.38 - 0.08, -33.22, 0.12, 0.13, '#ffffff', null)
  stroke(ctx, p.hair, 0.52, (path) => {
    path.moveTo(-1.95, -34.25)
    path.quadraticCurveTo(-1.05, -34.65, -0.25, -34.22)
    path.moveTo(0.8, -34.2)
    path.quadraticCurveTo(1.65, -34.62, 2.37, -34.12)
  })
  // A tiny profile nose keeps the face readable even when the sprite is small.
  shape(ctx, p.skinLight, outline, 0.36, (path) => {
    path.moveTo(2.82, -32.1)
    path.lineTo(4.18, -31.3)
    path.lineTo(2.78, -30.85)
    path.closePath()
  })
  stroke(ctx, p.skinShadow, 0.42, (path) => {
    path.moveTo(2.75, -29.65)
    path.quadraticCurveTo(3.2, -29.28, 3.78, -29.58)
  })
  stroke(ctx, p.hair, 0.58, (path) => {
    path.moveTo(0.45, -28.72)
    path.quadraticCurveTo(1.45, -28.12, 2.5, -28.77)
  })
  oval(ctx, -2.7, -30.8, 0.52, 0.3, p.accent, null)
  // Variant six gets a cheek dimple/beauty mark for an extra bit of life.
  if (variant % 6 === 5) oval(ctx, 2.72, -32.05, 0.18, 0.2, p.hair, null)
}

function drawHat(ctx, p, variant, time, outline) {
  const style = variant % 5
  if (style === 0) {
    shape(ctx, p.hat, outline, 0.78, (path) => {
      path.moveTo(-4.55, -36.2)
      path.quadraticCurveTo(-3.9, -39.5, -1.25, -40.3)
      path.quadraticCurveTo(0.1, -43.15, 1.35, -41.65)
      path.quadraticCurveTo(2.3, -39.9, 3.85, -37)
      path.quadraticCurveTo(1.55, -36.1, -0.55, -36.3)
      path.quadraticCurveTo(-2.5, -35.95, -4.55, -36.2)
      path.closePath()
    })
    shape(ctx, p.hatLight, null, 0, (path) => {
      path.moveTo(-2.4, -39.25)
      path.quadraticCurveTo(-0.1, -41.4, 0.8, -41.4)
      path.lineTo(0.15, -37.05)
      path.lineTo(-2.4, -37.25)
      path.closePath()
    })
    line(ctx, -4.25, -36.25, 3.6, -36.95, p.trim, 0.8)
    oval(ctx, 1.05, -40.65, 0.42, 0.42, p.trim, outline, 0.3)
  } else if (style === 1) {
    oval(ctx, -0.2, -36.25, 5.55, 1.18, p.hatShadow, outline, 0.7)
    shape(ctx, p.hat, outline, 0.75, (path) => {
      path.moveTo(-3.35, -36.65)
      path.quadraticCurveTo(-3.3, -40.25, -1.15, -41.05)
      path.quadraticCurveTo(1.45, -42.05, 2.75, -39.15)
      path.lineTo(3.02, -36.55)
      path.closePath()
    })
    shape(ctx, p.hatLight, null, 0, (path) => {
      path.moveTo(-2.35, -39.65)
      path.quadraticCurveTo(-0.2, -41.2, 1.9, -39.55)
      path.lineTo(1.88, -38.18)
      path.lineTo(-2.25, -38.42)
      path.closePath()
    })
    line(ctx, -4.8, -36.2, 4.5, -36.1, p.trim, 0.72)
    line(ctx, -1.8, -40.05, 2, -39.72, p.trim, 0.5)
  } else if (style === 2) {
    oval(ctx, 0.2, -38.05, 4.1, 3.2, p.hat, outline, 0.78)
    oval(ctx, -1.4, -38.25, 2.75, 2.35, p.hatLight, null)
    oval(ctx, 3.35, -37.05, 1.75, 1.45, p.hatShadow, outline, 0.55)
    line(ctx, -3.55, -36.15, 3.65, -36.75, p.trim, 0.75)
    oval(ctx, -2.35, -39.3, 0.35, 0.35, p.trim, null)
  } else if (style === 3) {
    shape(ctx, p.hat, outline, 0.78, (path) => {
      path.moveTo(-4.6, -35.75)
      path.quadraticCurveTo(-4.4, -39.9, -1.55, -41.1)
      path.quadraticCurveTo(1.25, -42.4, 3.65, -39.25)
      path.lineTo(4.75, -36.05)
      path.quadraticCurveTo(1.4, -35.5, -0.2, -36.4)
      path.quadraticCurveTo(-2.6, -35.2, -4.6, -35.75)
      path.closePath()
    })
    shape(ctx, p.hatLight, null, 0, (path) => {
      path.moveTo(-3.4, -38.8)
      path.quadraticCurveTo(-1.55, -40.7, 0.15, -40.95)
      path.lineTo(-0.75, -36.1)
      path.lineTo(-3.35, -36.7)
      path.closePath()
    })
    line(ctx, -4.2, -35.9, 4.35, -36.55, p.trim, 0.7)
    line(ctx, 2.5, -40.05, 4.2, -41.35, p.trim, 0.46)
    oval(ctx, 4.3, -41.45, 0.5, 0.72, p.accent, outline, 0.35)
  } else {
    oval(ctx, -0.25, -36.25, 5.25, 1.02, p.hatShadow, outline, 0.7)
    shape(ctx, p.hat, outline, 0.72, (path) => {
      path.moveTo(-3.1, -36.7)
      path.quadraticCurveTo(-2.5, -40.8, -0.2, -41.65)
      path.quadraticCurveTo(2.5, -41.35, 3.08, -36.55)
      path.closePath()
    })
    shape(ctx, p.hatLight, null, 0, (path) => {
      path.moveTo(-1.95, -39.85)
      path.quadraticCurveTo(-0.35, -41.15, 1.1, -40.35)
      path.lineTo(1.55, -37.25)
      path.lineTo(-1.55, -37.55)
      path.closePath()
    })
    line(ctx, -4.55, -36.1, 4.25, -36.35, p.trim, 0.72)
    oval(ctx, -2.5, -38.1, 0.5, 0.62, p.accent, outline, 0.35)
  }
  // A soft sunlit edge on every cap keeps the silhouette from disappearing
  // against the indigo map shadows.
  stroke(ctx, p.hatLight, 0.42, (path) => {
    path.moveTo(-2.7, -40.2)
    path.quadraticCurveTo(-0.55, -42, 1.25, -40.8)
  })
  if (Math.sin(time * 1.1 + variant) > 0.85) {
    oval(ctx, 3.3, -41.05, 0.22, 0.22, p.trim, null)
  }
}

function drawTorso(ctx, p, variant, outline) {
  const skirt = variant % 6 === 5
  if (skirt) {
    shape(ctx, p.coat, outline, 0.82, (path) => {
      path.moveTo(-3.8, -24.5)
      path.quadraticCurveTo(-5.25, -19.5, -6.9, -11.35)
      path.quadraticCurveTo(-3.1, -9.7, 0.05, -10.1)
      path.quadraticCurveTo(3.7, -9.75, 6.7, -11.35)
      path.quadraticCurveTo(5.2, -19.35, 3.75, -24.5)
      path.closePath()
    })
    shape(ctx, p.coatLight, null, 0, (path) => {
      path.moveTo(-3.5, -23.9)
      path.lineTo(-1.2, -24.6)
      path.lineTo(-2.3, -11.05)
      path.lineTo(-5.35, -11.75)
      path.closePath()
    })
    line(ctx, -5.75, -12.1, 5.8, -11.95, p.trim, 0.7)
  } else {
    shape(ctx, p.coat, outline, 0.82, (path) => {
      path.moveTo(-3.85, -24.2)
      path.quadraticCurveTo(-4.75, -20.8, -5.05, -15.3)
      path.lineTo(-4.65, -11.25)
      path.quadraticCurveTo(-1.3, -10.35, 0, -10.7)
      path.quadraticCurveTo(1.8, -10.3, 4.8, -11.35)
      path.lineTo(5.2, -15.6)
      path.quadraticCurveTo(4.9, -20.9, 3.75, -24.2)
      path.quadraticCurveTo(0, -26.1, -3.85, -24.2)
      path.closePath()
    })
    shape(ctx, p.coatLight, null, 0, (path) => {
      path.moveTo(-3.65, -23.8)
      path.quadraticCurveTo(-4.3, -19.2, -3.48, -12)
      path.lineTo(-1.15, -11)
      path.lineTo(-1.1, -24.9)
      path.closePath()
    })
    shape(ctx, p.coatShadow, null, 0, (path) => {
      path.moveTo(2.2, -25.1)
      path.quadraticCurveTo(4.5, -23, 4.75, -15.4)
      path.lineTo(4.45, -11.8)
      path.lineTo(1.4, -11)
      path.closePath()
    })
    line(ctx, -4.45, -12.05, 4.55, -12.05, p.trim, 0.68)
  }
  // Collar, belt, and one high-contrast sunlit fastening.
  poly(ctx, [[-2.55, -24.35], [0, -21.95], [2.55, -24.35], [1.3, -25.25], [0, -23.4], [-1.25, -25.25]], p.trim, outline, 0.42)
  line(ctx, -4.22, -16.1, 4.3, -16.2, p.coatShadow, 0.58)
  oval(ctx, 0.35, -16.15, 0.72, 0.78, p.trim, outline, 0.4)
  oval(ctx, 0.35, -16.15, 0.22, 0.25, p.accent, null)
  oval(ctx, 0.2, -19.1, 0.35, 0.36, p.trim, null)
  oval(ctx, 0.2, -21.05, 0.32, 0.33, p.trim, null)
  if (variant % 3 === 1) {
    poly(ctx, [[-2.55, -20.2], [1.35, -19.75], [1.45, -11.9], [-2.8, -12.15]], p.apron, outline, 0.55)
    line(ctx, -1.7, -19.5, -1.15, -12.75, p.trim, 0.42)
  }
}

function drawCrate(ctx, p, outline) {
  // A slightly skewed top plane sells the isometric, hand-painted feeling.
  poly(ctx, [[3.55, -19.4], [8.25, -18.45], [8.55, -13.35], [3.72, -14.25]], '#9a593b', outline, 0.78)
  poly(ctx, [[3.55, -19.4], [5.08, -20.45], [9.9, -19.35], [8.25, -18.45]], '#d58b4d', outline, 0.72)
  poly(ctx, [[5.08, -20.45], [9.9, -19.35], [9.65, -14.2], [8.55, -13.35], [8.25, -18.45]], '#754336', outline, 0.68)
  line(ctx, 4.18, -18.55, 8.67, -17.63, '#e4ab58', 0.55)
  line(ctx, 4.02, -15.3, 8.2, -14.45, '#e4ab58', 0.55)
  line(ctx, 5.15, -19.9, 4.95, -14.45, '#4d3240', 0.55)
  line(ctx, 8.58, -18.35, 8.37, -13.55, '#4d3240', 0.55)
  oval(ctx, 6.65, -16.75, 0.58, 0.48, '#e8b45f', '#593443', 0.38)
  line(ctx, 6.36, -16.75, 6.94, -16.75, '#80503a', 0.35)
}

function drawTray(ctx, p, outline) {
  poly(ctx, [[2.7, -18.75], [7.1, -18.15], [8.05, -18.65], [3.6, -19.25]], '#895039', outline, 0.62)
  line(ctx, 3.65, -18.9, 7.45, -18.4, '#f0b75c', 0.46)
  oval(ctx, 4.4, -19.3, 0.52, 0.56, p.accent, outline, 0.35)
  oval(ctx, 5.65, -19.05, 0.5, 0.52, p.trim, outline, 0.35)
  oval(ctx, 6.75, -18.8, 0.45, 0.46, '#7ab37a', outline, 0.35)
  line(ctx, 3.15, -18.65, 3.05, -16.6, outline, 0.55)
  line(ctx, 7.6, -18.15, 7.78, -16.35, outline, 0.55)
}

function drawHammer(ctx, p, lift, outline) {
  const handX = 5.4 + lift * 1.8
  const handY = -18.1 - lift * 10.9
  const headX = handX + 1.35 + lift * 1.05
  const headY = handY - 2.2 + lift * 0.15
  line(ctx, handX, handY, headX, headY, '#8f5b3e', 1.02)
  line(ctx, handX + 0.35, handY - 0.3, headX + 0.2, headY - 0.3, '#e0a24e', 0.28)
  shape(ctx, '#754640', outline, 0.58, (path) => {
    path.moveTo(headX - 1.35, headY - 1.35)
    path.quadraticCurveTo(headX - 0.2, headY - 1.8, headX + 1.5, headY - 1.2)
    path.lineTo(headX + 1.55, headY + 0.35)
    path.quadraticCurveTo(headX + 0.1, headY + 0.85, headX - 1.35, headY + 0.38)
    path.closePath()
  })
  line(ctx, headX - 0.95, headY - 0.95, headX + 1.05, headY - 0.55, '#d58a4d', 0.38)
  // Gold sparks sit on the forward side of the hammer.  The outer facing
  // transform puts them on world-right whenever facing is +1.
  const spark = (dx, dy, length, phase) => {
    const pulse = 0.65 + 0.35 * Math.sin(phase + lift * Math.PI)
    ctx.globalAlpha = pulse
    line(ctx, headX + dx, headY + dy, headX + dx + length, headY + dy - length * 0.45, '#ffe7a3', 0.52)
    oval(ctx, headX + dx + length * 1.05, headY + dy - length * 0.5, 0.26, 0.26, '#ffd05b', null)
  }
  spark(2.15, -0.65, 1.4, 0.3)
  spark(2.75, 1.05, 0.95, 1.9)
  spark(1.7, 1.95, 0.75, 3.8)
  ctx.globalAlpha = 1
}

function drawScarf(ctx, p, outline, variant) {
  if (variant % 3 === 2) {
    shape(ctx, p.accent, outline, 0.48, (path) => {
      path.moveTo(-3.25, -25.25)
      path.quadraticCurveTo(-0.1, -23.7, 3.35, -25.25)
      path.lineTo(2.62, -23.75)
      path.quadraticCurveTo(-0.05, -22.8, -2.8, -24.05)
      path.closePath()
    })
    poly(ctx, [[2.05, -24.5], [4.45, -25.9], [3.78, -21.65], [2.15, -23.05]], p.accent, outline, 0.48)
  }
}

function drawSellFingers(ctx, p, handX, handY, outline) {
  // Open hand and a little beckoning curl, visible even at map scale.
  line(ctx, handX + 0.45, handY - 0.45, handX + 1.8, handY - 1.35, p.skinLight, 0.58)
  line(ctx, handX + 0.55, handY - 0.1, handX + 1.95, handY - 0.45, p.skinLight, 0.55)
  line(ctx, handX + 0.55, handY + 0.15, handX + 1.7, handY + 0.35, p.skinLight, 0.5)
  oval(ctx, handX + 1.95, handY - 0.46, 0.27, 0.25, p.skinLight, null)
}

/**
 * Draw one animated villager with feet centred at (x, y).
 *
 * `height` is measured in the caller's scene coordinates.  `time` is in
 * seconds and may already contain a per-person phase offset.  All animation
 * stays inside this function; the caller owns the frame loop and placement.
 */
export function person(ctx, options = {}) {
  if (!ctx || typeof ctx.save !== 'function') return
  const params = options || {}
  const x = number(params.x, 0)
  const y = number(params.y, 0)
  const height = clamp(number(params.height, 42), 18, 68)
  const facing = number(params.facing, 1) < 0 ? -1 : 1
  const time = number(params.time, 0)
  const variant = Math.abs(Math.trunc(number(params.variant, 0))) % PALETTES.length
  const requestedAction = typeof params.action === 'string' ? params.action : 'idle'
  const action = ['walk', 'carry', 'hammer', 'idle', 'sell'].includes(requestedAction)
    ? requestedAction
    : 'idle'
  const p = PALETTES[variant]
  const outline = '#202846'
  const scale = height / MODEL_HEIGHT
  const phase = variant * 0.83 + 0.37
  const strideWave = Math.sin(time * (action === 'carry' ? 5.7 : 7.2) + phase)
  const stride = action === 'walk' ? strideWave * 2.2 : action === 'carry' ? strideWave * 1.55 : 0
  const bounce = action === 'walk' ? Math.max(0, Math.sin(time * 7.2 + phase)) * 0.38 : action === 'carry' ? Math.max(0, Math.sin(time * 5.7 + phase)) * 0.22 : 0
  const look = action === 'idle' ? Math.sin(time * 1.55 + phase) * 0.85 : action === 'sell' ? Math.sin(time * 1.1 + phase) * 0.26 : 0
  const tilt = action === 'idle' ? Math.sin(time * 1.18 + phase) * 0.045 : action === 'sell' ? Math.sin(time * 1.5 + phase) * 0.018 : 0

  ctx.save()
  ctx.translate(x, y)
  ctx.scale(facing * scale, scale)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // A cool indigo contact shadow anchors the tiny figure to the painted map.
  ctx.globalAlpha = 0.24
  oval(ctx, -0.4, -0.25, 7.65, 1.6, '#182541', null)
  ctx.globalAlpha = 1

  ctx.save()
  ctx.translate(0, -bounce)

  // Feet and legs are drawn behind the coat, with opposite natural stride.
  drawLeg(ctx, -1.8, -2.1 - stride * 0.45, -2.05 - stride, Math.max(0, -stride) * 0.18, p, outline)
  drawLeg(ctx, 1.8, 2.1 + stride * 0.45, 2.08 + stride, Math.max(0, stride) * 0.18, p, outline)

  // The rear arm disappears under the torso, which makes the pose read as a
  // body with joints rather than a set of disconnected lines.
  if (action === 'carry') {
    drawArm(ctx, [-3.55, -23.15], [0.7, -20.65], [4.2, -17.55], p, outline, p.coatShadow)
  } else if (action === 'hammer') {
    drawArm(ctx, [-3.55, -23.15], [-4.8, -19.25], [-4.55, -15.75], p, outline, p.coatShadow)
  } else if (action === 'sell') {
    drawArm(ctx, [-3.55, -23.15], [0.8, -21.05], [3.35, -18.9], p, outline, p.coatShadow)
  } else {
    drawArm(ctx, [-3.55, -23.15], [-4.7 - stride * 0.36, -19.05], [-4.45 - stride * 0.65, -15.95], p, outline, p.coatShadow)
  }

  drawTorso(ctx, p, variant, outline)
  drawScarf(ctx, p, outline, variant)

  if (action === 'carry') {
    drawArm(ctx, [3.55, -23.15], [4.95, -20.05], [7.35, -17.2], p, outline)
    drawCrate(ctx, p, outline)
  } else if (action === 'hammer') {
    const lift = (Math.sin(time * 4.5 + phase) + 1) / 2
    const elbow = [4.7 + lift * 1.15, -20.5 - lift * 8]
    const hand = [5.4 + lift * 1.8, -18.1 - lift * 10.9]
    drawArm(ctx, [3.55, -23.15], elbow, hand, p, outline)
    drawHammer(ctx, p, lift, outline)
  } else if (action === 'sell') {
    drawTray(ctx, p, outline)
    drawArm(ctx, [3.55, -23.15], [5.45, -22.25], [7.25, -18.4], p, outline)
    drawSellFingers(ctx, p, 7.25, -18.4, outline)
  } else {
    const armSwing = stride * 0.72
    drawArm(ctx, [3.55, -23.15], [4.7 + armSwing, -19.25], [4.55 + armSwing * 1.25, -15.55], p, outline)
  }

  // Head turns independently of the feet, giving idle and selling villagers
  // a little social life while preserving a clean silhouette.
  ctx.save()
  ctx.translate(0, -31.35)
  ctx.rotate(tilt)
  ctx.translate(0, 31.35)
  drawHair(ctx, p, variant, outline)
  drawFace(ctx, p, variant, look, outline)
  drawHat(ctx, p, variant, time, outline)
  ctx.restore()

  // A bright shoulder seam and tiny hem glints finish the upper-left light.
  stroke(ctx, p.coatLight, 0.46, (path) => {
    path.moveTo(-3.3, -23.55)
    path.quadraticCurveTo(-2.25, -24.7, -1.4, -24.5)
  })
  line(ctx, -3.9, -11.92, -1.1, -11.5, p.trim, 0.36)
  ctx.restore()

  ctx.restore()
}

