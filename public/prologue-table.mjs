// The mapmaker's table. One sheet of parchment under one camera, drawn in ink,
// washed with colour, hidden by mist and stood up like a pop-up book.
//
// Nothing here keeps time. The prologue sets `look` and `view`, then calls draw.

export const WIDE = 1619
export const HIGH = 971
export const ASPECT = HIGH / WIDE
const FOCAL = 1.6

// Where a spot on the map falls on the screen, and back again. `u` and `v` run
// from 0 to 1 across the painting, `z` is height above the paper in map widths.
export function lens(view, width, height) {
  const { x, y, span, pitch = 0, yaw = 0, aspect = ASPECT } = view
  const far = span * FOCAL
  const [c, s] = [Math.cos(pitch), Math.sin(pitch)]
  const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)]
  return {
    project(u, v, z = 0) {
      const dx = u - x
      const dt = (y - v) * aspect
      const across = dx * cy - dt * sy
      const along = dx * sy + dt * cy
      const depth = Math.max(0.02, far + along * s - z * c)
      const k = (FOCAL / depth) * width
      return { x: width / 2 + across * k, y: height / 2 - (along * c + z * s) * k, k }
    },
    unproject(px, py) {
      const sx = (px - width / 2) / width
      const up = (height / 2 - py) / width
      const along = (up * far) / Math.max(0.05, FOCAL * c - up * s)
      const across = (sx * (far + along * s)) / FOCAL
      return [x + across * cy + along * sy, y - (along * cy - across * sy) / aspect]
    },
  }
}

const common = `
precision highp float;
uniform vec2 size;
uniform vec4 eye;      // x, y, distance, aspect
uniform vec4 turn;     // cos pitch, sin pitch, cos yaw, sin yaw
const float F = ${FOCAL.toFixed(2)};
const float A = ${ASPECT.toFixed(6)};
`

const paperShader = `${common}
uniform sampler2D ink, order, land, letters, wash;
uniform float time, drawn, frame, mist, day, settle, blank;
uniform vec4 bloom;    // x, y, radius, how much ink the paint keeps
uniform vec4 lamp;     // x, y, reach, strength

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = .5, n = 0.;
  for (int k = 0; k < 5; k++) { n += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= .5; }
  return n;
}
vec2 strike(vec2 s, float z) {
  float along = (s.y * (eye.z - z * turn.x) - F * z * turn.y) / max(.05, F * turn.x - s.y * turn.y);
  float across = s.x * (eye.z + along * turn.y - z * turn.x) / F;
  return vec2(eye.x + across * turn.z + along * turn.w, eye.y - (along * turn.z - across * turn.w) / eye.w);
}
float box(vec2 p, vec2 lo, vec2 hi) { vec2 d = max(lo - p, p - hi); return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
float rule(float d, float w) { return 1. - smoothstep(w, w + .0011, abs(d)); }

void main() {
  vec2 s = vec2(gl_FragCoord.x / size.x - .5, (gl_FragCoord.y - size.y * .5) / size.x);
  vec2 uv = strike(s, 0.);
  vec2 p = vec2(uv.x, uv.y * A);
  vec2 hi = vec2(1., A);
  vec2 q = clamp(uv, 0., 1.);
  float inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
  vec3 paint = texture2D(land, q).rgb;
  float stroke = texture2D(ink, q).r;

  // Once the paint is dry and it is broad daylight, everything below comes to nothing.
  if (inside * settle * day * (1. - blank) > .9999 && mist <= .002) {
    gl_FragColor = vec4(paint, 1.);
    return;
  }

  // Old oak, and the shadow the sheet throws on it. Fade grain near the horizon to prevent aliasing.
  float horizon = smoothstep(.05, .24, F * turn.x - s.y * turn.y);
  float grain = mix(.5, fbm(vec2(p.x * 2.2, p.y * 26.) + fbm(p * 3.) * 1.4), horizon);
  vec3 col = mix(vec3(.105, .06, .036), vec3(.25, .142, .078), grain) * mix(.9, .72 + .5 * fbm(p * 1.7), horizon);
  float plank = abs(fract(p.y * 3.1 + .17) - .5);
  col *= mix(1., .5 + .5 * smoothstep(.0, .016, .5 - plank), horizon);
  float under = box(p - vec2(.012, .02), vec2(-.05), hi + .05);
  col *= .3 + .7 * smoothstep(-.02, .085, under);

  float ragged = (fbm(p * 21.) - .5) * .019 + (fbm(p * 70.) - .5) * .006;
  float sheet = box(p, vec2(-.05), hi + .05) + ragged;
  float on = 1. - smoothstep(-.0012, .0012, sheet);

  if (on > 0.) {
    float cloud = fbm(p * 4.2 + 3.);
    vec3 paper = mix(vec3(.80, .675, .47), vec3(.945, .87, .70), cloud * .8 + .32);
    paper *= .965 + .07 * noise(p * vec2(420., 160.)) * noise(p * 90.);
    paper = mix(paper, vec3(.52, .35, .19), .8 * smoothstep(-.055, .004, sheet + (cloud - .5) * .05));
    paper *= 1. - .1 * smoothstep(.62, .8, fbm(p * 2.1 + 11.));
    // Two folds, pressed flat but not forgiven.
    for (int k = 1; k < 3; k++) {
      float d = p.x - float(k) / 3.;
      paper *= 1. + .055 * exp(-abs(d) * 160.) * sign(d);
    }

    vec3 sepia = vec3(.215, .125, .07), wet = vec3(.06, .05, .085);
    float at = texture2D(order, q).r;
    float line = stroke * inside;
    float shown = smoothstep(at, at + .016, drawn * 1.03);
    float fresh = (1. - smoothstep(.0, .07, drawn * 1.03 - at)) * step(drawn, .999);
    float edge = box(p, vec2(0.), hi);
    float ticks = step(.5, fract((abs(p.x - .5) / .5 > abs(p.y / A - .5) / .5 * 1. ? p.y : p.x) * 20.));
    float border = max(rule(edge - .0065, .0009), max(rule(edge - .0155, .0022), rule(edge - .011, .0026) * ticks));
    float sweep = smoothstep(0., .12, frame * 1.15 - fract(atan(p.y - A * .5, p.x - .5) / 6.2832 + .75));
    vec4 word = texture2D(letters, q) * inside;
    vec3 sketch = mix(paper, mix(sepia, wet, fresh), line * shown * .84);
    sketch = mix(sketch, sepia, border * sweep * .85);
    sketch = mix(sketch, word.rgb / max(word.a, .001), word.a);

    // Watercolour finds its own edge and leaves the most pigment there.
    float reach = bloom.z - length((uv - bloom.xy) * vec2(1., A));
    float bleed = fbm(p * 17.) * .62 + fbm(p * 58.) * .38;
    vec2 creep = vec2(fbm(p * 9. + 2.), fbm(p * 9. + 31.)) - .48;
    float soak = max(texture2D(wash, clamp(q + creep * .085, 0., 1.)).r, smoothstep(-.09, .06, reach + creep.x * .16));
    float a = smoothstep(.0, .13, soak * 1.12 - bleed * .92) * inside;
    a = mix(a, inside, settle);
    float rim = a * (1. - a) * 4. * (1. - settle);
    vec3 stain = paint * mix(vec3(1.), paper * 1.12, .5) * (.95 + .12 * cloud);
    stain = mix(stain, sepia, line * shown * bloom.w);
    // Only the lettering stains the paint. The rubbed-out paper around it doesn't.
    stain *= mix(vec3(1.), min(vec3(1.), word.rgb / max(word.a, .001) / vec3(.91, .84, .67)), word.a * (1. - settle) * .75);
    sketch = mix(sketch, mix(stain, paint, settle), a);
    sketch *= 1. - rim * .2;
    sketch = mix(sketch, paper, blank);
    col = mix(col, sketch, on);
  }

  // Lamplight is warm, close and never quite still.
  float d = length((uv - lamp.xy) * vec2(1., A));
  float flick = 1. + .045 * sin(time * 9.1) * sin(time * 5.3 + 1.) + .03 * sin(time * 17.);
  float pool = lamp.w * exp(-d * d / (lamp.z * lamp.z)) * flick;
  vec3 night = mix(vec3(.2, .145, .105), vec3(.115, .135, .22), mist) + pool * vec3(1.18, .93, .58);
  float close = 1. - smoothstep(.32, .78, length(s * vec2(1., 1.25)));
  col *= mix(night, vec3(1.), day) * mix(mix(.35, 1., close), 1., max(day * .55, settle * day));

  if (mist > .002) {
    for (int k = 0; k < 2; k++) {
      float z = .02 + float(k) * .035;
      vec2 m = strike(s, z);
      vec2 w = vec2(m.x, m.y * A);
      vec2 drift = vec2(time * .011, -time * .004) * (1. + float(k) * .7);
      vec2 curl = vec2(fbm(w * 3.1 + drift), fbm(w * 3.1 - drift + 9.));
      float body = fbm(w * (3.4 + float(k) * 1.9) + curl * 1.25 + drift * 3.);
      float puff = 1. - abs(2. * fbm(w * (6.5 + float(k) * 3.) + curl * 1.7 + drift * 5.) - 1.);
      float lit = body - fbm(w * (3.4 + float(k) * 1.9) + curl * 1.25 + drift * 3. + vec2(.13, .17)) + (puff - .74) * .32;
      float reach = bloom.z - length((m - bloom.xy) * vec2(1., A));
      float open = max(texture2D(wash, clamp(m + (curl - .48) * .11, 0., 1.)).r, smoothstep(-.1, .05, reach + (curl.x - .48) * .2));
      float bank = smoothstep(.5 - mist * .52, .86 - mist * .46, body + (1. - open) * .16) * (1. - smoothstep(.12, .62, open + (body - .5) * .5));
      bank *= smoothstep(.16, -.04, box(w, vec2(-.02), hi + .02)) * mist;
      float ld = length((m - lamp.xy) * vec2(1., A));
      float glow = lamp.w * exp(-ld * ld / (lamp.z * lamp.z * 1.7)) * flick;
      vec3 cool = mix(vec3(.205, .25, .39), vec3(.80, .84, .93), clamp(.42 + lit * 3.6, 0., 1.));
      vec3 tone = cool * (.62 + .3 * day) + glow * vec3(.62, .43, .2) * (.75 + lit * 2.);
      col = mix(col, tone, bank * (k == 0 ? .93 : .72));
    }
  }
  col += (hash(gl_FragCoord.xy + fract(time)) - .5) * .014 * (1. - settle);
  gl_FragColor = vec4(col, 1.);
}`

const cardVertex = `${common}
attribute vec4 spot;   // u, v, z, dimming
attribute vec3 cell;   // texture x, y, alpha
varying vec3 at;
varying float dim;
void main() {
  float dx = spot.x - eye.x, dt = (eye.y - spot.y) * eye.w;
  float across = dx * turn.z - dt * turn.w, along = dx * turn.w + dt * turn.z;
  float depth = max(.02, eye.z + along * turn.y - spot.z * turn.x);
  gl_Position = vec4(2. * F * across, 2. * F * (along * turn.x + spot.z * turn.y) * size.x / size.y, 0., depth);
  at = cell; dim = spot.w;
}`

const cardShader = `
precision highp float;
uniform sampler2D art;
uniform vec3 light;
varying vec3 at;
varying float dim;
void main() {
  vec4 c = texture2D(art, at.xy);
  gl_FragColor = vec4(c.rgb * (1. - dim) * light, c.a) * at.z;
}`

function program(gl, vertex, fragment) {
  const made = gl.createProgram()
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(kind)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
      throw new Error('Prologue shader: ' + gl.getShaderInfoLog(shader))
    gl.attachShader(made, shader)
  }
  gl.linkProgram(made)
  const spots = new Map()
  const where = (name) => {
    if (!spots.has(name)) spots.set(name, gl.getUniformLocation(made, name))
    return spots.get(name)
  }
  return { made, where }
}

const scratch = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })

// Returns null when the browser has no WebGL. The prologue then tells a shorter
// story over the plain painting.
export function createTable(canvas, art) {
  let gl
  try {
    const wish = { alpha: false, antialias: true, powerPreference: 'high-performance' }
    gl = canvas.getContext('webgl2', wish) || canvas.getContext('webgl', wish)
  } catch {}
  if (!gl) return null

  const plane = program(gl, `attribute vec2 corner; void main() { gl_Position = vec4(corner, 0., 1.); }`, paperShader)
  const cards = program(gl, cardVertex, cardShader)
  const whole = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, whole)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const quads = gl.createBuffer()

  const upload = (texture, source, alpha = false) => {
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, alpha)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  }
  // Paintings are often shown smaller than they are, and shimmer without mipmaps.
  // The first WebGL only has those for square ones.
  const mipmaps = 'texStorage2D' in gl
  const slant = gl.getExtension('EXT_texture_filter_anisotropic')
  const texture = (source, alpha, painted = false) => {
    const made = gl.createTexture()
    upload(made, source, alpha)
    if (painted && mipmaps) {
      gl.generateMipmap(gl.TEXTURE_2D)
      if (slant) gl.texParameterf(gl.TEXTURE_2D, slant.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(slant.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
    }
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, painted && mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, key, value)
    return made
  }

  // Two sheets the prologue may write on: names in ink, and where the mist has
  // been swept away.
  const crisp = art.crisp ? 2 : 1
  const letters = scratch(WIDE * crisp, HIGH * crisp)
  const wash = scratch(270, 162)
  const ink = { letters: letters.getContext('2d'), wash: wash.getContext('2d') }
  ink.letters.scale(crisp, crisp)
  ink.wash.fillStyle = '#000'
  ink.wash.fillRect(0, 0, wash.width, wash.height)
  const sheets = {
    ink: texture(art.ink, false, true),
    order: texture(art.order),
    land: texture(art.land, false, true),
    letters: texture(letters, true),
    wash: texture(wash),
  }
  const stale = new Set()
  // Sent ahead, because sending one takes longer than a frame and they go up on the beat.
  const made = new Map((art.cutouts || []).map((source) => [source, texture(source, true, true)]))

  // Mist is slow to draw, parchment less so, and dry paint is nearly free. Each gets as
  // many pixels as this machine can manage, and a slow one doesn't blur the others.
  const LEAST = 2.6e6
  const kinds = { mist: { room: LEAST, detail: 1 }, paper: { room: LEAST, detail: 1 }, paint: { room: LEAST, detail: 1 } }
  const kindOf = (look) => (look.mist > 0.002 ? 'mist' : look.settle > 0.999 && look.day > 0.999 ? 'paint' : 'paper')
  let kind = kinds.paper
  let slow = 0
  const sharpest = () => Math.min(globalThis.devicePixelRatio || 1, 2)
  function resize(width, height) {
    const ratio = Math.min(sharpest(), Math.sqrt(kind.room / (width * height))) * kind.detail
    const [w, h] = [Math.max(2, Math.round(width * ratio)), Math.max(2, Math.round(height * ratio))]
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
  }
  // Give up a little sharpness before giving up smooth movement. A screen held
  // at 30 frames a second to save its battery is not struggling.
  function pace(dt) {
    slow = dt > 0.037 ? slow + 1 : Math.max(0, slow - 0.5)
    if (slow > 30 && kind.detail > 0.5) {
      kind.detail *= 0.8
      slow = 0
    }
  }
  // Time a few frames of each kind behind the title, and leave half of every
  // sixtieth of a second for everybody else.
  function rehearse(width, height) {
    if (width * height * sharpest() ** 2 <= LEAST) return
    const view = { x: 0.5, y: 0.45, span: 0.6, pitch: 0.6, yaw: 0 }
    const pixel = new Uint8Array(4)
    for (const [name, look] of Object.entries({
      mist: { mist: 1, day: 0.3, settle: 0 },
      paper: { mist: 0, day: 0.6, settle: 0 },
      paint: { mist: 0, day: 1, settle: 1 },
    })) {
      let best = Infinity
      for (let k = 0; k < 7; k++) {
        const from = performance.now()
        draw(view, { time: k, drawn: 1, frame: 1, bloom: [0.5, 0.5, 0.3, 0.45], lamp: [0.5, 0.45, 0.2, 1], ...look }, [], width, height)
        // Reading a pixel back waits for the drawing to finish.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        best = Math.min(best, performance.now() - from)
        // The first frame is always slow. If the second is too, this machine has no room.
        if (k && best > 40) return
      }
      kinds[name].room = Math.max(LEAST, Math.min(16e6, (LEAST * 8) / Math.max(best, 0.1)))
    }
  }

  const aim = ({ where }, view, width, height) => {
    const { x, y, span, pitch = 0, yaw = 0, aspect = ASPECT } = view
    gl.uniform2f(where('size'), canvas.width, (canvas.width * height) / width)
    gl.uniform4f(where('eye'), x, y, span * FOCAL, aspect)
    gl.uniform4f(where('turn'), Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw))
  }

  function draw(view, look, stand, width, height) {
    if (gl.isContextLost()) return
    kind = kinds[kindOf(look)]
    resize(width, height)
    for (const name of stale) upload(sheets[name], name === 'letters' ? letters : wash, name === 'letters')
    stale.clear()
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.disable(gl.BLEND)
    gl.useProgram(plane.made)
    aim(plane, view, width, height)
    for (const key of ['time', 'drawn', 'frame', 'mist', 'day', 'settle', 'blank']) gl.uniform1f(plane.where(key), look[key] || 0)
    gl.uniform4f(plane.where('bloom'), ...look.bloom)
    gl.uniform4f(plane.where('lamp'), ...look.lamp)
    Object.entries(sheets).forEach(([name, sheet], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, sheet)
      gl.uniform1i(plane.where(name), unit)
    })
    gl.bindBuffer(gl.ARRAY_BUFFER, whole)
    const corner = gl.getAttribLocation(plane.made, 'corner')
    gl.enableVertexAttribArray(corner)
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (stand.length) raise(view, look, stand, width, height)
  }

  // A cutout is `art` cropped to `from`, standing on the map at `on`. `size` is what
  // `from` was measured on, in case the art is a larger copy. The whole
  // city shares one hinge, so its pieces still meet when the page tilts.
  function raise(view, look, stand, width, height) {
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(cards.made)
    aim(cards, view, width, height)
    const sun = 0.42 + 0.58 * (look.day || 0)
    gl.uniform3f(cards.where('light'), sun, sun, Math.min(1, sun * 1.05))
    gl.uniform1i(cards.where('art'), 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindBuffer(gl.ARRAY_BUFFER, quads)
    const [spot, cell] = ['spot', 'cell'].map((name) => gl.getAttribLocation(cards.made, name))
    gl.enableVertexAttribArray(spot)
    gl.enableVertexAttribArray(cell)

    const lean = (view.pitch || 0) * 0.82
    const [c, s] = [Math.cos(lean), Math.sin(lean)]
    const aspect = view.aspect ?? ASPECT
    for (const { art: source, size, from, on, hinge, grow = 1, wide = grow, alpha = 1 } of stand) {
      if (alpha <= 0 || grow <= 0.001) continue
      if (!made.has(source)) made.set(source, texture(source, true, true))
      const [W, H] = size || [source.width, source.height]
      const [x, y, w, h] = on
      const base = y + h
      const points = (shade) => {
        const out = []
        for (const [i, j] of [
          [0, 0], [1, 0], [0, 1],
          [0, 1], [1, 0], [1, 1],
        ]) {
          const px = x + w * (0.5 + (i - 0.5) * wide)
          const py = base - h * (1 - j) * grow
          // Above the hinge the card leaves the page.
          const up = Math.max(0, ((hinge - py) / HIGH) * aspect)
          const flat = shade ? 1 : c
          const v = up > 0 ? hinge / HIGH - (up * flat) / aspect : py / HIGH
          const reach = shade ? up * s * 0.34 : 0
          out.push(px / WIDE + reach, v + reach * 0.3, shade ? 0 : up * s, shade ? 1 : 0)
          out.push((from[0] + from[2] * i) / W, (from[1] + from[3] * j) / H, alpha * (shade ? 0.3 * Math.min(1, s * 2.4) : 1))
        }
        return out
      }
      const list = new Float32Array([...points(true), ...points(false)])
      gl.bindTexture(gl.TEXTURE_2D, made.get(source))
      gl.bufferData(gl.ARRAY_BUFFER, list, gl.STREAM_DRAW)
      gl.vertexAttribPointer(spot, 4, gl.FLOAT, false, 28, 0)
      gl.vertexAttribPointer(cell, 3, gl.FLOAT, false, 28, 16)
      gl.drawArrays(gl.TRIANGLES, s > 0.02 ? 0 : 6, s > 0.02 ? 12 : 6)
    }
    gl.disableVertexAttribArray(cell)
  }

  return {
    draw,
    pace,
    rehearse,
    crisp,
    letters: ink.letters,
    wash: ink.wash,
    touch: (name) => stale.add(name),
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
