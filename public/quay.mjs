// One 23-second voyage, sampled from the same clock as the hull. No timers,
// queued callbacks or saved cargo. An export runs the freight path in reverse.
import { contact } from './town-sites.mjs'

export const voyageLength = 23
const ramp = (t, start, end) => {
  const p = Math.max(0, Math.min(1, (t - start) / (end - start)))
  return p * p * (3 - 2 * p)
}
const mix = (a, b, p) => a + (b - a) * p
const { sin, cos, PI } = Math

// The lower sheave is at (39, 130) in the 512 px painting.
export const pulley = { x: 990 + 171 * (39 / 512 - 0.5), y: 613 + 171 * (130 / 512 - 0.94) }
const dock = { x: 908, y: 615 }
const stop = { x: 781, y: 544 }
const counter = { x: 728, y: 465 }
const deckX = 53
const deckY = 34
const bed = 31
const sling = 46
// Odd trips mirror the hull horizontally, flipping the barge's open cargo deck
// to the port side so the crate never lands on its silk canopy roof.
const deckOffset = (trip) => (trip.direction < 0 ? -48 : deckX)

export function craneFrame(trip, incoming) {
  const t = incoming ? trip.t : voyageLength - trip.t
  const payOut = ramp(t, 7.2, 9)
  const raise = ramp(t, 9, 11.2)
  const settle = ramp(t, 11.2, 12)
  const release = ramp(t, 12, 13.3)
  const swing = sin((trip.trip * voyageLength + trip.t) * 1.8)
  const idle = pulley.x + 3.6 * swing
  const deck = trip.y - deckY
  const high = pulley.y + 32
  const lowered = mix(high, deck - sling, payOut)
  const lifted = mix(lowered, high, raise)
  return {
    t,
    x: mix(idle, mix(832 + deckOffset(trip), dock.x, raise), payOut - release) + 3 * swing * (raise - settle),
    y: mix(lifted, dock.y - bed - sling, settle - release),
  }
}

// Track a single point on the crate (middle of its base). At each change of
// hands the two supports coincide, including the bob of the deck at pickup.
export function marketFrame(trip, incoming) {
  const hook = craneFrame(trip, incoming)
  const { t } = hook
  const travel = ramp(t, 12.6, 16.6) - ramp(t, 19, 22.8)
  const north = 1 - (1 - travel) ** 3
  const cart = {
    x: mix(dock.x, stop.x, travel),
    y: mix(dock.y, stop.y, north),
    rear: travel < 0.45,
    moving: travel > 0 && travel < 1,
    returning: t > 18.8 && travel > 0 && travel < 1,
    // Distance drives the painted stride and wheel, even while slowing down.
    distance: 43 * north + 112 * travel,
  }
  const handoff = ramp(t, 16.8, 18.1)
  let crate
  if (t < 9) crate = { x: trip.x + deckOffset(trip), y: trip.y - deckY, on: 'ship' }
  else if (t < 12) crate = { x: hook.x, y: hook.y + sling, on: 'hook' }
  else if (t < 16.8) crate = { x: cart.x, y: cart.y - bed, on: 'cart' }
  else crate = {
    x: mix(stop.x, counter.x, handoff),
    y: mix(stop.y - bed, counter.y, handoff) - 12 * sin(PI * handoff),
    on: handoff < 1 ? 'vendor' : 'stall',
  }
  // On an export the vendor packs the crate. Only imports are sold here.
  const sale = incoming ? ramp(t, 18.6, 20.1) : 0
  const goods = {
    x: mix(crate.x, 800, sale),
    y: mix(crate.y - 12, 477, ramp(sale, 0, 0.58)),
  }
  const payment = incoming ? ramp(t, 19.3, 20.15) : 0
  return { t, hook, cart, crate, goods, sale, payment, incoming }
}

// All sheets have four columns of 192 px squares. Anchors are measured
// within each cell, so changing stride keeps the hands on the shafts.
function tile(ctx, sheet, cell, x, y, size, ax = 0.5, ay = 0.96, flip = false) {
  ctx.save()
  ctx.translate(x, y)
  if (flip) ctx.scale(-1, 1)
  ctx.drawImage(sheet, (cell % 4) * 192, Math.floor(cell / 4) * 192, 192, 192,
    -ax * size, -ay * size, size, size)
  ctx.restore()
}

function ground(ctx, x, y, radius) {
  contact(ctx, x + 2, y, radius * 2.1)
}

function drawBarrow(ctx, images, scene, hits) {
  const { x, y, distance, rear, moving, returning } = scene.cart
  const worker = x + 51
  const feet = y + (moving && rear ? 8 : 3)
  ground(ctx, x, y, 26)
  ground(ctx, worker, feet, 16)
  if (moving) {
    // Advance the stride forward on the return walk instead of playing it backwards.
    const stride = returning ? 155 - distance : distance
    const frame = ((Math.floor(stride / 12) % 4) + 4) % 4
    tile(ctx, images.dockhands, frame + (rear ? 4 : 0), worker, feet, 61, 0.5, 0.96, true)
  } else if (scene.t > 16.6 && scene.t < 17.6) {
    tile(ctx, images['quay-crew'], 7, worker - 6, feet, 62)
  } else tile(ctx, images['quay-crew'], 0, worker, feet, 60, 0.5, 0.96, true)
  tile(ctx, images.dockhands, 11, x, y, 59, 0.66, 0.87, true)
  ctx.save()
  // Align rotating wheel center to the cart axle painted in dockhands cell 11.
  ctx.translate(x - 4.7, y - 12)
  ctx.rotate(-distance / 12)
  tile(ctx, images['quay-market'], 2, 0, 0, 36, 0.5, 0.53)
  ctx.restore()
  hits.push({ kind: 'freight', x: worker, y: feet - 27, r: 26 }, { kind: 'freight', x, y: y - 16, r: 25 })
}

function drawStall(ctx, images, scene, hits) {
  const crew = images.dockhands
  const market = images['quay-market']
  const poses = images['quay-crew']
  const { t, incoming, payment } = scene
  ground(ctx, 719, 498, 44)
  tile(ctx, market, 0, 719, 498, 110)
  ground(ctx, 760, 503, 16)
  if (t > 16.3 && t < 17.45) tile(ctx, market, 4, 760, 503, 59, 0.5, 0.94)
  else if (t >= 17.45 && t < 19.3) tile(ctx, poses, 2, 760, 503, 59)
  else if (incoming && t > 20.25 && t < 22.6) tile(ctx, market, 5, 760, 503, 58)
  else if (incoming && t >= 19.3 && t <= 20.25) tile(ctx, crew, 8, 760, 503, 59)
  else tile(ctx, poses, 1, 760, 503, 58)
  ground(ctx, 817, 500, 16)
  if (incoming && t >= 20.1) tile(ctx, market, 7, 817, 500, 58)
  else if (incoming && t >= 18.4 && t < 19.3) tile(ctx, market, 6, 817, 500, 58)
  else if (incoming && t >= 19.3) tile(ctx, crew, 10, 817, 500, 59)
  else tile(ctx, poses, 3, 817, 500, 58)
  if (payment > 0 && payment < 1) {
    tile(ctx, market, 3, mix(798, 775, payment), 461 - 17 * sin(PI * payment), 16, 0.5, 0.52)
  }
  hits.push({ kind: 'freight', x: 719, y: 448, r: 44 },
    { kind: 'freight', x: 760, y: 477, r: 24 }, { kind: 'freight', x: 817, y: 477, r: 24 })
}

function drawLoad(ctx, market, wares, cell, scene, hits) {
  const { hook, crate, goods, sale, t } = scene
  const { x, y } = crate
  if (t >= 9 && t <= 12) {
    ctx.beginPath()
    ctx.moveTo(x - 16, y - 14)
    ctx.lineTo(hook.x, hook.y + 6)
    ctx.lineTo(x + 16, y - 14)
    ctx.strokeStyle = '#623b1c'
    ctx.lineWidth = 1.8
    ctx.stroke()
  }
  tile(ctx, market, 1, x, y, 45, 0.5, 0.85)
  if (sale < 1) {
    const size = mix(32, 21, sale)
    ctx.drawImage(wares, (cell % 3) * 512, Math.floor(cell / 3) * 512, 512, 512,
      goods.x - size / 2, goods.y - size, size, size)
  }
  hits.push({ kind: 'freight', x, y: y - 19, r: 23 })
}

export function collectMarket(push, ctx, images, trip, scene, cell, hits) {
  const market = images['quay-market']
  const { cart, crate, t } = scene
  push(503, 'market', () => drawStall(ctx, images, scene, hits))
  push(618, 'operator', () => {
    ground(ctx, 1040, 618, 19)
    if (t > 7.2 && t < 13.3) {
      const pull = sin(t * 4.5) > 0
      const x = pull ? 1030 : 1020
      ctx.strokeStyle = '#673b1b'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(1021, 502)
      ctx.lineTo(x, pull ? 580 : 568)
      ctx.stroke()
      tile(ctx, images['quay-crew'], pull ? 5 : 6, 1040, 618, 63)
    } else if (t > 6.4 && t < 14) tile(ctx, images.dockhands, 9, 1040, 618, 63)
    else tile(ctx, images['quay-crew'], 4, 1040, 618, 62)
    hits.push({ kind: 'freight', x: 1040, y: 590, r: 28 })
  })
  push(cart.y, 'cart', () => drawBarrow(ctx, images, scene, hits))
  // The sling starts in front of the hull. The cart has its own ground
  // depth, independent of the height of the goods stacked on it.
  const depth = crate.on === 'ship' || crate.on === 'hook' ? trip.y + 1 :
    crate.on === 'cart' ? cart.y + 1 : crate.on === 'vendor' ? stop.y + 1 : 504
  push(depth, 'freight', () => drawLoad(ctx, market, images.wares, cell, scene, hits))
}
