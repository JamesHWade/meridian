// Turns a painted portrait into a face that can act. One mesh carries everything:
//
// - The mouth morphs between paintings. Matched points along each pair of lips tell
//   the mesh how to bend every painting onto the same lips, so nothing cross-fades
//   and nothing jumps.
// - Eyelids slide over the eyeball and the iris moves underneath them.
// - Nearer parts of the head travel farther than the rest when it turns.
//
// Points are in the pixels of the 1254 px paintings. See rigs.mjs.
export const SIZE = 1254
export const PAD = 170
export const SPAN = SIZE + 2 * PAD
const STEP = 6
const CURVE = 128
export const SHAPES = ['ah', 'shut', 'ee', 'oh']

const vertex = `#version 300 es
in vec2 at, dShut, dEe, dOh;
in vec4 part; // painted once only, head, depth, prop
in vec4 gaps; // how far apart the lips are here in ah, shut, ee, oh
uniform vec4 bend; // how far towards ah, shut, ee, oh
uniform vec2 pivot, turn, propPivot, propMove, squash, lean;
uniform float tilt, breath, propTurn, press, tuck, neck;
uniform vec4 earA, earB; // root, tip
uniform vec2 flick, slim;
uniform vec3 browA, browB; // x, y, reach
uniform vec2 liftA, liftB; // height, slant
uniform vec4 corners; // left, right
uniform vec2 smile;
uniform vec4 lip; // middle of the lower lip, reach
out vec2 onShut, onAh, onEe, onOh;
out float within, gap;
out vec4 deep;
vec2 spin(vec2 p, vec2 o, float a) {
  float s = sin(a), c = cos(a);
  p -= o;
  return o + vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}
float ear(vec2 p, vec4 e) {
  vec2 d = e.zw - e.xy;
  float along = dot(p - e.xy, d) / dot(d, d);
  float off = length(p - e.xy - d * clamp(along, 0., 1.)) / length(d);
  return smoothstep(-.05, .9, along) * (1. - smoothstep(slim.x, slim.y, off));
}
float blob(vec2 p, vec2 o, vec2 r) {
  vec2 d = (p - o) / r;
  return exp(-dot(d, d));
}
vec2 brow(vec2 p, vec3 b, vec2 lift) {
  float w = blob(p, b.xy, vec2(b.z, b.z * .42));
  return vec2(0, -w * (lift.x + lift.y * (p.x - b.x) / b.z));
}
void main() {
  onAh = at;
  onShut = at + dShut;
  onEe = at + dEe;
  onOh = at + dOh;
  within = part.x;
  gap = dot(gaps, bend);
  deep = gaps;
  vec2 p = at + bend.y * dShut + bend.z * dEe + bend.w * dOh;
  vec2 q = p;
  // Lips press together on M, B and P. The lower one tucks in on F and V.
  float low = blob(q, lip.xy, vec2(lip.z, lip.w));
  p.y -= (press * 3.5 + tuck * 7.) * low;
  p += vec2(-smile.x * .55, -smile.x) * blob(q, corners.xy, vec2(46.));
  p += vec2(smile.y * .55, -smile.y) * blob(q, corners.zw, vec2(46.));
  p += brow(q, browA, liftA) + brow(q, browB, liftB);
  p = mix(p, spin(p, earA.xy, flick.x), ear(p, earA));
  p = mix(p, spin(p, earB.xy, flick.y), ear(p, earB));
  p += turn * part.z;
  p = mix(p, spin(p, pivot, tilt), part.y);
  p = mix(p, spin(p, propPivot, propTurn) + propMove, part.w);
  float up = clamp(1. - p.y / ${SIZE}., 0., 1.);
  p.y -= breath * smoothstep(0., .3, up);
  p.x += breath * .3 * smoothstep(neck - 160., neck + 190., p.y) * smoothstep(0., .25, up) * (p.x - pivot.x) / 600.;
  p += lean * up * up;
  p = vec2(${SIZE / 2}. + (p.x - ${SIZE / 2}.) * squash.x, ${SIZE}. + (p.y - ${SIZE}.) * squash.y);
  p = (p + ${PAD}.) / ${SPAN}. * 2. - 1.;
  gl_Position = vec4(p.x, -p.y, 0, 1);
}`

const fragment = `#version 300 es
precision highp float;
in vec2 onShut, onAh, onEe, onOh;
in float within, gap;
in vec4 deep;
uniform sampler2D still, ah, ee, oh, lids, curves;
uniform vec4 shape; // how much of the ah, shut, ee, oh paint
uniform vec4 box[2]; // left, right, reach above, reach below
uniform vec4 iris[2]; // centre, radii
uniform float slant[2];
uniform vec2 gaze[2];
uniform vec3 lid[2]; // closed, wide, squint
uniform vec4 white[2]; // colour, and how far to borrow colour from around the iris
uniform vec4 rim[2]; // spectacles: centre, outer radii
uniform float hoop, sharp;
uniform vec2 edge[2]; // where each eye starts and ends
uniform vec4 cut[2]; // the part of the mouth and lid paintings that was kept
out vec4 color;

// The eyes borrow paint from elsewhere. Without the true scale, a shrunken painting
// shows a thin line wherever that jumps.
vec2 across, down;
const vec4 whole = vec4(0, 0, ${SIZE}, ${SIZE});
vec4 tex(sampler2D s, vec4 k, vec2 p) { return textureGrad(s, (p - k.xy) / k.zw, across / k.zw, down / k.zw); }
vec4 row(int e, float x) {
  float u = clamp((x - box[e].x) / (box[e].y - box[e].x), 0., 1.) * ${CURVE - 1}.;
  int i = int(floor(u));
  return mix(texelFetch(curves, ivec2(i, e), 0), texelFetch(curves, ivec2(min(i + 1, ${CURVE - 1}), e), 0), fract(u));
}
vec2 ring(int e, vec2 p) {
  float s = sin(slant[e]), c = cos(slant[e]);
  vec2 d = p - iris[e].xy;
  return vec2(c * d.x + s * d.y, -s * d.x + c * d.y) / iris[e].zw;
}
// The nose-bridge bar connecting the two spectacle rims.
float bridge(vec2 p) {
  vec2 d = rim[1].xy - rim[0].xy;
  float L = length(d);
  if (L < 1.) return 0.;
  vec2 u = d / L, n = vec2(u.y, -u.x);
  vec2 a = rim[0].xy + u * rim[0].z * .92 + n * 10.;
  vec2 b = rim[1].xy - u * rim[1].z * .92 + n * 10.;
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / max(1., dot(ab, ab)), 0., 1.);
  vec2 q = a + ab * t + n * 10. * sin(3.14159265 * t);
  return 1. - smoothstep(4., 9., length(p - q));
}
// Skin with the spectacles taken off, for when it slides under them.
vec4 bare(sampler2D s, vec4 k, vec2 p) {
  if (hoop > 0.) {
    for (int e = 0; e < 2; e++) {
      vec2 d = (p - rim[e].xy) / rim[e].zw;
      float r = length(d), mid = (1. + hoop) * .5;
      if (r > hoop - .09 && r < 1.1) p = rim[e].xy + d / r * (r < mid ? hoop - .1 : 1.12) * rim[e].zw;
    }
    if (bridge(p) > .2) {
      vec2 d = normalize(rim[1].xy - rim[0].xy);
      p += vec2(d.y, -d.x) * 10.;
    }
  }
  return tex(s, k, p);
}
// The painted eyeball, with the iris anywhere, including parts the lids once hid.
vec4 eyeball(int e, vec2 p, float top, float low) {
  vec4 k = row(e, p.x);
  float opened = smoothstep(.5, 3., max(k.r - top, low - k.g));
  float moved = max(opened, smoothstep(.2, 1.4, length(gaze[e])));
  vec4 still_ = tex(still, whole, p);
  if (moved < .001 && top <= k.r + .5) return still_;
  float seen = max(1. - opened, smoothstep(.5, 3.5, p.y - k.r) * smoothstep(.5, 2.5, k.g - p.y));
  vec4 fill = vec4(white[e].rgb, 1.);
  if (white[e].w > 0.) {
    vec2 d = p - iris[e].xy;
    float a = atan(d.y, d.x);
    fill = vec4(0);
    for (int i = -4; i <= 4; i++) {
      float b = a + float(i) * .16;
      vec2 q = iris[e].xy + vec2(cos(b), sin(b)) * iris[e].zw * white[e].w;
      vec4 m = row(e, q.x);
      q.y = clamp(q.y, m.r + 4., m.g - 3.);
      fill += bare(still, whole, q) / 9.;
    }
  } else fill.rgb *= mix(.8, 1., smoothstep(0., 16., p.y - top));
  vec4 c = mix(fill, still_, seen * smoothstep(1.06, 1.16, length(ring(e, p))));
  vec2 o = p - gaze[e];
  float now = length(ring(e, o));
  if (now < 1.12) {
    vec4 m = row(e, o.x);
    vec2 s = o;
    float hidden = 1. - smoothstep(m.r + 1., m.r + 5., s.y);
    vec2 back = 2. * iris[e].xy - s;
    m = row(e, back.x);
    back.y = clamp(back.y, m.r + 4., m.g - 3.);
    m = row(e, s.x);
    s.y = clamp(s.y, m.r + 2.5, m.g - 2.);
    vec4 eye = tex(still, whole, s);
    if (hidden > 0.) eye = mix(eye, vec4(tex(still, whole, back).rgb * .5, 1.), hidden);
    c = mix(eye, c, smoothstep(1. - .5 / iris[e].z, 1. + 1.6 / iris[e].z, now));
  }
  c = mix(still_, c, moved);
  // A lid that has moved casts a little shade.
  c.rgb *= 1. - .26 * smoothstep(1., 9., abs(top - k.r)) * exp(-max(0., p.y - top) / 6.);
  return c;
}
vec4 face(vec2 p) {
  vec4 plain = tex(still, whole, p), c = plain;
  for (int e = 0; e < 2; e++) {
    if (p.x < box[e].x || p.x > box[e].y) continue;
    vec4 k = row(e, p.x);
    float end = smoothstep(box[e].x, edge[e].x, p.x) * smoothstep(box[e].y, edge[e].y, p.x);
    float shut = lid[e].x, open = max(0., k.g - k.r);
    float room = smoothstep(0., 22., open) * (1. - shut);
    float top = mix(k.r, k.b, shut * end) - lid[e].y * room;
    float low = mix(k.g, k.b, shut * shut * end) - lid[e].z * room;
    low = max(low, top);
    if (p.y < k.r - box[e].z - 30. || p.y > max(k.g, k.b) + box[e].w + 10.) continue;
    // The shut painting supplies the lid as soon as it stirs, and its lash corners at the end.
    float outside = smoothstep(0., 7., max(edge[e].x - p.x, p.x - edge[e].y));
    float stirred = smoothstep(.015, .16, shut);
    // Beside the eye, the painted outline goes only where the lid has already passed it.
    vec4 near = row(e, clamp(p.x, edge[e].x + 10., edge[e].y - 10.));
    float passed = stirred * smoothstep(-3., 7., mix(near.r, near.b, shut) - p.y);
    float known = mix(stirred, max(passed, smoothstep(.55, 1., shut)), outside);
    vec4 lash;
    if (p.y < (top + low) * .5) {
      float f = 1. - smoothstep(0., box[e].z, top - p.y);
      lash = mix(bare(still, whole, p + vec2(0, (k.r - top) * f)), bare(lids, cut[1], p + vec2(0, (k.b - top) * f)), known);
    } else {
      float f = 1. - smoothstep(0., box[e].w, p.y - low);
      lash = mix(bare(still, whole, p + vec2(0, (k.g - low) * f)), bare(lids, cut[1], p + vec2(0, (k.b - low) * f)), known * smoothstep(.3, 1., shut));
    }
    float ball = smoothstep(-.7, .7, p.y - top) * smoothstep(-.7, .7, low - p.y) * smoothstep(0., 2., low - top) * step(.5, open);
    vec4 made = mix(lash, eyeball(e, p, top, low), ball);
    c = mix(plain, made, smoothstep(0., .02, shut + abs(lid[e].y) + abs(lid[e].z) + length(gaze[e])));
  }
  if (hoop > 0.) {
    for (int e = 0; e < 2; e++) {
      vec2 d = (p - rim[e].xy) / rim[e].zw;
      float r = length(d);
      c = mix(c, plain, smoothstep(hoop - .03, hoop + .01, r) * (1. - smoothstep(1.01, 1.05, r)));
    }
    c = mix(c, plain, bridge(p));
  }
  return c;
}
void main() {
  across = dFdx(onAh);
  down = dFdy(onAh);
  vec4 w = max(shape, 0.);
  if (gap >= 0.) {
    // Inside the lips. One painting's teeth and tongue win, and it is dark in there
    // until the mouth is open enough to let the light in.
    w = pow(w * vec4(1, 0, 1.15, 1), vec4(6)) * smoothstep(1., 6., deep);
    w /= max(1e-9, w.x + w.z + w.w);
    color = tex(ah, cut[0], onAh) * w.x + tex(ee, cut[0], onEe) * w.z + tex(oh, cut[0], onOh) * w.w;
    color.rgb *= mix(.34, 1., smoothstep(2., 20., gap));
    color *= within * smoothstep(1.6, 4.5, gap);
    return;
  }
  w = pow(w, vec4(sharp));
  w /= max(1e-6, w.x + w.y + w.z + w.w);
  w = mix(w, vec4(0, 1, 0, 0), within);
  color = face(onShut) * w.y;
  if (w.x > .001) color += tex(ah, cut[0], onAh) * w.x;
  if (w.z > .001) color += tex(ee, cut[0], onEe) * w.z;
  if (w.w > .001) color += tex(oh, cut[0], onOh) * w.w;
}`

// Curves ----------------------------------------------------------------------

function along(points, count) {
  const far = [0]
  for (let i = 1; i < points.length; i++) far.push(far[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  return Array.from({ length: count }, (_, k) => {
    const d = (k / (count - 1)) * far.at(-1)
    let i = 1
    while (i < far.length - 1 && far[i] < d) i++
    const u = (d - far[i - 1]) / (far[i] - far[i - 1] || 1)
    return [0, 1].map((c) => points[i - 1][c] + u * (points[i][c] - points[i - 1][c]))
  })
}

const height = (points, x) => {
  if (x <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++)
    if (x <= points[i][0]) {
      const [a, b] = [points[i - 1], points[i]]
      return a[1] + ((x - a[0]) / (b[0] - a[0] || 1)) * (b[1] - a[1])
    }
  return points.at(-1)[1]
}

// A thin plate through matched points, as in classic image morphing.
function plate(from, to) {
  const n = from.length, m = n + 3 // prettier-ignore
  const u = (r2) => (r2 < 1e-6 ? 0 : r2 * Math.log(r2))
  const A = from.map((p, i) => [...from.map((q, j) => (i === j ? 40 : u((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2))), 1, p[0], p[1], to[i][0] - p[0], to[i][1] - p[1]])
  for (let k = 0; k < 3; k++) A.push([...from.map((q) => [1, q[0], q[1]][k]), 0, 0, 0, 0, 0])
  for (let c = 0; c < m; c++) {
    let best = c
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[best][c])) best = r
    ;[A[c], A[best]] = [A[best], A[c]]
    for (let r = c + 1; r < m; r++) {
      const f = A[r][c] / A[c][c]
      if (f) for (let k = c; k < m + 2; k++) A[r][k] -= f * A[c][k]
    }
  }
  const w = [0, 1].map((d) => {
    const x = Array(m).fill(0)
    for (let r = m - 1; r >= 0; r--) {
      let s = A[r][m + d]
      for (let k = r + 1; k < m; k++) s -= A[r][k] * x[k]
      x[r] = s / A[r][r]
    }
    return x
  })
  return (x, y) => w.map((k) => from.reduce((s, q, i) => s + k[i] * u((x - q[0]) ** 2 + (y - q[1]) ** 2), k[n] + k[n + 1] * x + k[n + 2] * y))
}

const smooth = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return k * k * (3 - 2 * k)
}

// Some of the cast only move their heads. Their mouth and eyes sit off the canvas.
const speck = { upper: [[-99, -99], [-98, -99]], lower: [[-99, -98], [-98, -98]] } // prettier-ignore
const blind = { top: [[-99, -99], [-90, -99]], low: [[-99, -98], [-90, -98]], iris: [-95, -99, 1, 1, 0] } // prettier-ignore
const plain = { ring: [-100, -100, -97, -97], mouths: { shut: speck, ah: speck }, eyes: [blind, blind], ears: [[0, 0, 1, 1], [0, 0, 1, 1]], brows: [[0, 0, 1], [0, 0, 1]] } // prettier-ignore

function build(rig) {
  // The mouth paintings lend only their mouths. Everything else comes from the resting
  // one: the eyes, which move on their own, and fur behind the jaw, which would show twice.
  const jaw = rig.mouths.ah.chin && along(rig.mouths.ah.chin, 40)
  const beyond = (x, y) => Math.max(1 - smooth(0, 18, Math.min(x - rig.ring[0], rig.ring[2] - x, y - rig.ring[1], rig.ring[3] - y)), behind(x, y))
  const behind = (x, y) => {
    if (!jaw || x < jaw.at(-1)[0] || y < jaw[0][1] - 40) return 0
    const near = jaw.reduce((a, b) => (Math.hypot(a[0] - x, a[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? a : b))
    const middle = rig.mouths.ah.upper[Math.floor(rig.mouths.ah.upper.length / 2)]
    const out = (x - near[0]) * (near[0] - middle[0]) + (y - near[1]) * (near[1] - middle[1]) > 0
    return out ? smooth(rig.behind ?? 4, (rig.behind ?? 4) + 16, Math.hypot(near[0] - x, near[1] - y)) * smooth(jaw.at(-1)[0], jaw.at(-1)[0] + 40, x) : 0
  }
  const across = Math.ceil(SIZE / STEP) + 1
  const spots = across * across
  const at = new Float32Array(spots * 2), part = new Float32Array(spots * 4) // prettier-ignore
  const moves = Object.fromEntries(SHAPES.slice(1).map((k) => [k, new Float32Array(spots * 2)]))
  const [l, t, r, b] = rig.ring
  const lips = (m) => [...along(m.upper, 15), ...along(m.lower, 21).slice(1, -1), ...(m.chin ? along(m.chin, 9) : [])]
  const hold = []
  for (let i = 0; i <= 8; i++) hold.push([l + ((r - l) * i) / 8, t], [l + ((r - l) * i) / 8, b])
  for (let i = 1; i < 5; i++) hold.push([l, t + ((b - t) * i) / 5], [r, t + ((b - t) * i) / 5])
  hold.push(...(rig.hold || []))
  const open = rig.mouths.ah
  const bends = {}
  for (const k of SHAPES.slice(1)) if (rig.mouths[k]) bends[k] = plate([...lips(open), ...hold], [...lips(rig.mouths[k]), ...hold])
  // The inside of the mouth is a sheet stretched between the two lips.
  const sheet = (u, v) => {
    const out = {}
    for (const s of SHAPES) {
      const lip = rails[s]
      if (!lip) continue
      const k = Math.min(lip[0].length - 1.001, u * (lip[0].length - 1)), i = Math.floor(k), f = k - i // prettier-ignore
      const [a, b] = lip.map((r) => [0, 1].map((c) => r[i][c] + f * (r[i + 1][c] - r[i][c])))
      const deep = Math.max(0, b[1] - a[1])
      const y = v[0] * deep + Math.max(-1.4, Math.min(1.4, v[1]))
      out[s] = [a[0] + (b[0] - a[0]) * v[0], a[1] + (deep < 2 && v[1] ? v[0] * deep : y), deep]
    }
    return out
  }
  const rails = Object.fromEntries(SHAPES.map((s) => [s, rig.mouths[s] && [along(rig.mouths[s].upper, 61), along(rig.mouths[s].lower, 61)]]))
  const known = []
  for (let i = 0; i <= 60; i++) for (let j = 0; j <= 16; j++) known.push(sheet(i / 60, [j / 16, 0]))
  const roof = [...open.upper], floor = [...open.lower] // prettier-ignore
  const inside = (x, y) => {
    const mouth = [...roof, ...[...floor].reverse()]
    let hit = false
    for (let i = 0, j = mouth.length - 1; i < mouth.length; j = i++) {
      const [a, c] = [mouth[i], mouth[j]]
      if (a[1] > y !== c[1] > y && x < ((c[0] - a[0]) * (y - a[1])) / (c[1] - a[1]) + a[0]) hit = !hit
    }
    return hit
  }
  const { skull, muzzle, prop } = rig
  // How much each spot follows the head, comes forward when it turns, and follows the hand.
  const weigh = (x, y) => {
    let head = 1 - smooth(rig.neck - 90, rig.neck + 170, y)
    let held = 0
    if (prop) {
      for (const [px, py, a, c] of [prop.area, prop.also || prop.area]) held = Math.max(held, 1 - smooth(0.55, 1.05, Math.hypot((x - px) / a, (y - py) / c)))
      if (prop.over) held *= smooth(prop.over - 60, prop.over + 60, y)
      if (prop.apart) head *= 1 - held
      // The bottom edge stays put, or lifting a hand would show there is nothing below it.
      held *= 1 - smooth(SIZE - 240, SIZE, y)
    }
    const dome = Math.max(0, 1 - ((x - skull[0]) / skull[2]) ** 2 - ((y - skull[1]) / skull[3]) ** 2)
    const snout = Math.exp(-(((x - muzzle[0]) / muzzle[2]) ** 2) - ((y - muzzle[1]) / muzzle[3]) ** 2)
    const back = -0.35 * smooth(skull[1] - 0.5 * skull[3], skull[1] - 1.25 * skull[3], y)
    const depth = head * (0.62 * Math.sqrt(dome) + 0.62 * snout + back)
    return [head, depth, held]
  }
  for (let j = 0, i = 0; j < across; j++)
    for (let k = 0; k < across; k++, i++) {
      const x = Math.min(SIZE, k * STEP), y = Math.min(SIZE, j * STEP) // prettier-ignore
      at.set([x, y], i * 2)
      if (x > l && x < r && y > t && y < b) {
        const edge = Math.min(x - l, r - x, y - t, b - y)
        const hold = smooth(0, 16, edge)
        const within = inside(x, y) && known.reduce((a, b) => (Math.hypot(a.ah[0] - x, a.ah[1] - y) < Math.hypot(b.ah[0] - x, b.ah[1] - y) ? a : b))
        for (const s in bends) moves[s].set(within ? [within[s][0] - within.ah[0], within[s][1] - within.ah[1]] : bends[s](x, y).map((v) => v * hold * (1 - behind(x, y))), i * 2)
      }
      // Weighed where it rests with the mouth shut. The lips meet there, so they have to
      // travel together, or they part and grind as the head turns.
      part.set([beyond(x, y), ...weigh(x + moves.shut[i * 2], y + moves.shut[i * 2 + 1])], i * 4)
    }
  const faces = new Uint32Array((across - 1) ** 2 * 6)
  for (let j = 0, i = 0; j < across - 1; j++)
    for (let k = 0; k < across - 1; k++) {
      const a = j * across + k
      for (const v of [a, a + 1, a + across, a + 1, a + across + 1, a + across]) faces[i++] = v
    }
  const lining = { at: [], part: [], gaps: [], shut: [], ee: [], oh: [], faces: [] }
  const rows = [[0, -1.3, 0], [0, 0.9, 1], ...[1, 2, 3, 4, 5, 6, 7].map((k) => [k / 8, 0, 1]), [1, -0.9, 1], [1, 1.3, 0]] // prettier-ignore
  for (let i = 0; i <= 60; i++)
    rows.forEach(([v, off, solid], j) => {
      const p = sheet(i / 60, [v, off])
      lining.at.push(p.ah[0], p.ah[1])
      for (const s of SHAPES.slice(1)) lining[s].push(...(p[s] ? [p[s][0] - p.ah[0], p[s][1] - p.ah[1]] : [0, 0]))
      lining.gaps.push(...SHAPES.map((s) => p[s]?.[2] || 0))
      lining.part.push(solid, ...weigh(...p.shut))
      if (i && j) {
        const a = i * rows.length + j, b = a - rows.length // prettier-ignore
        lining.faces.push(b - 1, a - 1, b, a - 1, a, b)
      }
    })
  const curves = new Float32Array(CURVE * 2 * 4)
  const box = rig.eyes.map((eye, e) => {
    const all = [...eye.top, ...eye.low, ...(eye.lash || [])].map((p) => p[0])
    const spare = eye.spare ?? 4, x0 = Math.min(...all) - spare, x1 = Math.max(...all) + spare // prettier-ignore
    for (let i = 0; i < CURVE; i++) {
      const x = x0 + ((x1 - x0) * i) / (CURVE - 1)
      const inEye = x >= Math.max(eye.top[0][0], eye.low[0][0]) && x <= Math.min(eye.top.at(-1)[0], eye.low.at(-1)[0])
      const up = height(eye.top, x), down = inEye ? Math.max(up, height(eye.low, x)) : up // prettier-ignore
      curves.set([up, down, eye.lash ? height(eye.lash, x) : down, 0], (e * CURVE + i) * 4)
    }
    return [x0, x1, eye.above ?? 60, eye.below ?? 34, Math.max(x0 + 3, Math.min(eye.top[0][0], eye.low[0][0])), Math.min(x1 - 3, Math.max(eye.top.at(-1)[0], eye.low.at(-1)[0]))]
  })
  const skin = { at, part, gaps: new Float32Array(spots * 4).fill(-1), ...moves, faces }
  return { layers: [skin, lining], curves, box }
}

// Drawing ---------------------------------------------------------------------

let gl, program
let px = SPAN
let shrunk = false
const where = new Map()
const spot = (name) => (where.has(name) || where.set(name, gl.getUniformLocation(program, name)), where.get(name))
const set = (name, ...v) => gl[`uniform${v.length}f`](spot(name), ...v)

/** How wide a painting will be on screen, in pixels. Without this it is drawn at full size. */
export function stage(width) {
  px = Math.max(64, Math.min(SPAN, Math.ceil((width * SPAN) / SIZE)))
  shrunk = true
}

/** Let go of the paintings and the graphics memory behind them. */
export function strike() {
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  gl = null
  for (const kept of [where, ready, images]) kept.clear()
}

function start() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  gl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: true })
  if (!gl) throw Error('The puppets need WebGL 2')
  program = gl.createProgram()
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { // prettier-ignore
    const shader = gl.createShader(kind)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.enable(gl.BLEND)
  for (const [i, name] of ['still', 'ah', 'ee', 'oh', 'lids', 'curves'].entries()) gl.uniform1i(spot(name), i)
}

// A mouth painting lends only its mouth and a shut one only its lids. In the game, where
// memory matters, the rest never reaches the graphics card.
const WHOLE = [0, 0, SIZE, SIZE]
function keep(rig) {
  if (!shrunk) return [WHOLE, WHOLE]
  const around = (x0, y0, x1, y1) => {
    const [left, top] = [Math.max(0, Math.floor(x0 - 46)), Math.max(0, Math.floor(y0 - 46))]
    return [left, top, Math.min(SIZE, Math.ceil(x1 + 46)) - left, Math.min(SIZE, Math.ceil(y1 + 46)) - top]
  }
  const lids = rig.eyes.map((eye) => {
    const all = [...eye.top, ...eye.low, ...(eye.lash || [])]
    const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])]
    return [Math.min(...xs) - (eye.spare ?? 4), Math.min(...ys) - (eye.above ?? 60) - 30, Math.max(...xs) + (eye.spare ?? 4), Math.max(...ys) + (eye.below ?? 34) + 10]
  })
  return [around(...rig.ring), around(...[0, 1].map((k) => Math.min(lids[0][k], lids[1][k])), ...[2, 3].map((k) => Math.max(lids[0][k], lids[1][k])))]
}
function trim(image, [x, y, w, h]) {
  if (w === SIZE && h === SIZE) return image
  const k = image.width / SIZE
  const canvas = new OffscreenCanvas(Math.round(w * k), Math.round(h * k))
  canvas.getContext('2d').drawImage(image, x * k, y * k, w * k, h * k, 0, 0, canvas.width, canvas.height)
  return canvas
}

function texture(image) {
  const made = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, made)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
  if (shrunk) gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, shrunk ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
  return made
}

// The average colour of the eyeball where neither lid nor iris covers it.
function pale(image, eye) {
  const [cx, cy, a, b, slant] = eye.iris
  const [x0, x1] = [eye.top[0][0], eye.top.at(-1)[0]]
  const all = [...eye.top, ...eye.low].map((p) => p[1])
  const [left, top] = [Math.floor(x0), Math.floor(Math.min(...all))]
  const [wide, tall] = [Math.ceil(x1) - left + 1, Math.ceil(Math.max(...all)) - top + 1]
  const c = new OffscreenCanvas(wide, tall).getContext('2d', { willReadFrequently: true })
  c.drawImage(image, -left, -top, SIZE, SIZE)
  const seen = c.getImageData(0, 0, wide, tall).data
  const sum = [0, 0, 0, 0]
  for (let x = Math.ceil(x0) + 5; x < x1 - 5; x++)
    for (let y = Math.ceil(height(eye.top, x)) + 9; y < height(eye.low, x) - 5; y++) {
      const [u, v] = [x - cx, y - cy]
      const away = Math.hypot((Math.cos(slant) * u + Math.sin(slant) * v) / a, (Math.cos(slant) * v - Math.sin(slant) * u) / b)
      if (away < 1.2) continue
      for (let i = 0; i < 3; i++) sum[i] += seen[((y - top) * wide + x - left) * 4 + i] / 255
      sum[3]++
    }
  return sum[3] > 12 ? sum.slice(0, 3).map((v) => v / sum[3]) : [0.94, 0.86, 0.78]
}

const ready = new Map()
const images = new Map()
function prepare(art, rig) {
  const made = build(rig)
  const layers = made.layers.map((layer) => {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    for (const [name, data, size] of [['at', layer.at, 2], ['part', layer.part, 4], ['gaps', layer.gaps, 4], ['dShut', layer.shut, 2], ['dEe', layer.ee, 2], ['dOh', layer.oh, 2]]) { // prettier-ignore
      const i = gl.getAttribLocation(program, name)
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0)
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(layer.faces), gl.STATIC_DRAW)
    return [vao, layer.faces.length]
  })
  const cuts = keep(rig)
  const paint = (image, cut = WHOLE) => {
    const kept = images.get(image) || images.set(image, new Map()).get(image)
    if (!kept.has(cut.join())) kept.set(cut.join(), texture(trim(image, cut)))
    return kept.get(cut.join())
  }
  const mouth = (image) => paint(image, cuts[0])
  const skins = [paint(art.still), mouth(art.ah || art.still), mouth(art.ee || art.ah || art.still), mouth(art.oh || art.ah || art.still), paint(art.lids || art.still, cuts[1])]
  const curves = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, curves)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, CURVE, 2, 0, gl.RGBA, gl.FLOAT, made.curves)
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)
  return { layers, cuts, skins: [...skins, curves], box: made.box, whites: rig.eyes.map((eye) => eye.white || pale(art.still, eye)) }
}

/** Get somebody ready before they are needed. It takes a moment. */
export function dress(name, art, bones) {
  if (!gl) start()
  if (!ready.has(name)) ready.set(name, prepare(art, { ...plain, ...bones }))
  return ready.get(name)
}

/**
 * Draw one pose with its feet at x, y. Size is the width of the painting.
 *
 * mouth: weights for ah, ee and oh. What is left over stays shut.
 * eyes: closed, wide and squint, with gaze in painting pixels.
 */
export function puppet(c, name, art, bones, x, y, size, pose = {}, flip = false) {
  const rig = { ...plain, ...bones }
  const { layers, cuts, skins, box, whites } = dress(name, art, bones)
  if (gl.isContextLost()) throw Error('The puppets lost their stage')
  if (gl.canvas.width !== px) gl.canvas.width = gl.canvas.height = px
  gl.viewport(0, 0, px, px)
  skins.forEach((skin, i) => {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, skin)
  })
  const { mouth = {}, press = 0, tuck = 0, smile = [0, 0], brows = [[0, 0], [0, 0]], lids = [0, 0], wide = 0, squint = 0, gaze = [0, 0] } = pose // prettier-ignore
  const { tilt = 0, turn = [0, 0], breath = 0, ears = [0, 0], squash = [1, 1], lean = [0, 0], prop = [0, 0, 0] } = pose
  let { ah = 0, ee = 0, oh = 0 } = mouth
  if (!rig.mouths.ee) (ah += ee * 0.3), (ee = 0)
  if (!rig.mouths.oh) (ah += oh * 0.55), (oh = 0)
  set('bend', ah, 1 - ah - ee - oh, ee, oh)
  // Without a painting of its own, an oh is the open mouth drawn in at the corners.
  if (!art.oh) (ah += oh), (oh = 0)
  set('shape', ah, 1 - ah - ee - oh, ee, oh)
  const lower = rig.mouths.ah.lower
  const [mid, first, last] = [lower[Math.floor(lower.length / 2)], rig.mouths.shut.upper[0], rig.mouths.shut.upper.at(-1)]
  set('lip', mid[0], (rig.mouths.shut.upper[Math.floor(rig.mouths.shut.upper.length / 2)][1] + mid[1]) / 2, (last[0] - first[0]) * 0.42, 34)
  set('press', press)
  set('tuck', tuck)
  set('corners', ...first, ...last)
  set('smile', ...smile)
  set('pivot', ...rig.pivot)
  set('neck', rig.neck)
  set('tilt', tilt)
  set('turn', ...turn)
  set('breath', breath)
  set('squash', ...squash)
  set('lean', ...lean)
  set('earA', ...rig.ears[0])
  set('earB', ...rig.ears[1])
  set('flick', ...ears)
  set('slim', ...(rig.slim || [0.45, 0.95]))
  set('browA', ...rig.brows[0])
  set('browB', ...rig.brows[1])
  set('liftA', ...brows[0])
  set('liftB', ...brows[1])
  set('propPivot', ...(rig.prop?.pivot || [0, 0]))
  set('propMove', prop[0], prop[1])
  set('propTurn', prop[2])
  rig.eyes.forEach((eye, e) => {
    const far = eye.travel ?? 1
    set(`box[${e}]`, ...box[e].slice(0, 4))
    set(`edge[${e}]`, ...box[e].slice(4))
    set(`iris[${e}]`, ...eye.iris.slice(0, 4))
    set(`slant[${e}]`, eye.iris[4] || 0)
    set(`gaze[${e}]`, gaze[0] * far, gaze[1])
    set(`lid[${e}]`, art.lids ? Math.min(1, Math.max(0, lids[e])) : 0, wide * (eye.widen ?? 1), squint)
    set(`white[${e}]`, ...whites[e], eye.borrow || 0)
    set(`rim[${e}]`, ...(rig.rims?.[e] || [0, 0, 1, 1]))
  })
  cuts.forEach((cut, i) => set(`cut[${i}]`, ...cut))
  set('hoop', rig.hoop || 0)
  set('sharp', rig.sharp || 1.5)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  for (const [vao, count] of layers) {
    // The skin replaces whatever it folds over. The lining lies on top of it.
    gl.blendFunc(gl.ONE, vao === layers[0][0] ? gl.ZERO : gl.ONE_MINUS_SRC_ALPHA)
    gl.bindVertexArray(vao)
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0)
  }
  const k = size / SIZE
  c.save()
  c.translate(x, y)
  c.scale(flip ? -k : k, k)
  c.drawImage(gl.canvas, -SIZE / 2 - PAD, -SIZE - PAD, SPAN, SPAN)
  c.restore()
}
