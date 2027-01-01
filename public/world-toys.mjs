// Tactile world-map and Veiled Sea micro-interactions: water ripples,
// airship whistles, standing-wonder shows, gold coin arcs, tribute caravans,
// and breaching whales. Pure sensory joy—zero fake rewards.

import { atmosphereFor, islands, maps } from './world.mjs'
import { site } from './cities.mjs'
import { reducedMotion, theatre } from './fx.mjs'

function fxLayer(stage) {
  if (!stage) return null
  let layer = stage.querySelector('#fx')
  if (!layer) {
    layer = document.createElement('div')
    layer.id = 'fx'
    layer.setAttribute('aria-hidden', 'true')
    stage.append(layer)
  }
  return layer
}

export function waterRipple(stage, xPct, yPct, { grand = false } = {}) {
  if (!stage || reducedMotion()) return
  const layer = fxLayer(stage)
  if (!layer) return
  const node = document.createElement('span')
  node.className = 'mapRipple' + (grand ? ' grand' : '')
  node.style.left = xPct + '%'
  node.style.top = yPct + '%'
  layer.append(node)
  setTimeout(() => node.remove(), grand ? 1500 : 1050)
}

export function whaleBreach(stage, xPct, yPct) {
  if (!stage || reducedMotion()) return
  const layer = fxLayer(stage)
  if (!layer) return
  waterRipple(stage, xPct, yPct, { grand: true })
  const fluke = document.createElement('span')
  fluke.className = 'seaWhale'
  fluke.style.left = xPct + '%'
  fluke.style.top = yPct + '%'
  fluke.innerHTML =
    '<svg viewBox="0 0 64 42" aria-hidden="true"><path d="M32 38C30 24 22 14 4 14c10-6 21-3 28 7 7-10 18-13 28-7-18 0-26 10-28 24Z" fill="#235478" stroke="#9beaf0" stroke-width="2" stroke-linejoin="round"/></svg>'
  layer.append(fluke)
  setTimeout(() => fluke.remove(), 1850)
}

export function airshipSalute(stage, xPct, yPct) {
  if (!stage || reducedMotion()) return
  const layer = fxLayer(stage)
  if (!layer) return
  const show = theatre(layer, [xPct, yPct], Math.max(46, stage.offsetWidth * 0.044))
  show.sparks(16, { low: -0.1, reach: 0.42, rise: 0.55, wait: 0.18 })
  setTimeout(() => show.close(), 3400)
}

export function birdScatter(stage, xPct, yPct) {
  if (!stage || reducedMotion()) return
  const layer = fxLayer(stage)
  if (!layer) return
  const show = theatre(layer, [xPct, yPct], Math.max(48, stage.offsetWidth * 0.045))
  show.doves(4)
  setTimeout(() => show.close(), 4300)
}

// Standing wonder micro-animation right on the world map when clicked.
export function admireWonderFX(stage, index, at, sound) {
  if (!stage) return
  const type = index % 3
  const pan = at[0] / 50 - 1
  if (type === 1) sound?.play('bell', { pan, pitch: 523.25 })
  else sound?.play('sunbeam', { pan })
  if (reducedMotion()) return
  const layer = fxLayer(stage)
  if (!layer) return
  const unit = Math.max(60, stage.offsetWidth * 0.068)
  const show = theatre(layer, at, unit)
  if (type === 0) {
    // Observatory: radiant star sparks drifting skyward.
    show.sparks(28, { low: -0.35, reach: 0.36, rise: 1.0, wait: 0.35 })
  } else if (type === 1) {
    // Guildhall: warm golden chimes + doves.
    show.sparks(18, { low: -0.2, reach: 0.42, rise: 0.65, wait: 0.25 })
    show.doves(5)
  } else {
    // Sunspire: dazzling sun flare + upward light + doves.
    show.sparks(42, { low: -0.45, reach: 0.48, rise: 1.15, wait: 0.4 })
    show.doves(6)
    const flare = document.createElement('i')
    flare.className = 'mapSunFlare'
    flare.style.left = at[0] + '%'
    flare.style.top = at[1] - 3 + '%'
    layer.append(flare)
    setTimeout(() => flare.remove(), 1500)
  }
  setTimeout(() => show.close(), 4300)
}

// Arc gleaming gold coins from a city up into the HUD gold resource counter.
const coinStar = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path fill="currentColor" d="M6 1l1.4 3.6L11 6 7.4 7.4 6 11 4.6 7.4 1 6l3.6-1.4Z"/></svg>'
export function goldArc(stage, [xPct, yPct], targetEl, count = 4) {
  if (!stage || !targetEl || reducedMotion()) return
  const stageRect = stage.getBoundingClientRect()
  const goalRect = targetEl.getBoundingClientRect()
  if (!stageRect.width || !goalRect.width) return
  const startX = stageRect.left + (xPct / 100) * stageRect.width
  const startY = stageRect.top + (yPct / 100) * stageRect.height
  const endX = goalRect.left + goalRect.width / 2
  const endY = goalRect.top + goalRect.height / 2
  const n = Math.max(2, Math.min(6, count))
  for (let k = 0; k < n; k++) {
    const chip = document.createElement('span')
    chip.className = 'flyingCoin'
    chip.innerHTML = coinStar
    chip.setAttribute('aria-hidden', 'true')
    document.body.append(chip)
    const midX = (startX + endX) / 2 + (k - (n - 1) / 2) * 32
    const midY = Math.min(startY, endY) - 65 - (k % 2) * 24
    const anim = chip.animate?.(
      [
        { transform: `translate(${startX}px, ${startY}px) scale(0.5)`, opacity: 0 },
        { opacity: 1, offset: 0.14 },
        { transform: `translate(${midX}px, ${midY}px) scale(1.12)`, opacity: 1, offset: 0.52 },
        { transform: `translate(${endX}px, ${endY}px) scale(0.55)`, opacity: 0 },
      ],
      { duration: 760 + k * 75, delay: k * 65, easing: 'cubic-bezier(0.22, 0.85, 0.36, 1)' },
    )
    const clean = () => chip.remove()
    if (anim) anim.onfinish = anim.oncancel = clean
    else setTimeout(clean, 1000)
  }
}

// Arc gleaming emerald-gold sparks along dependency routes when finishing a task
// unlocks downstream work in other cities (or blooms locally in the same city).
export function unlockSparks(stage, fromSite, targetSites = [], sound = null) {
  if (!stage || !fromSite || reducedMotion()) return
  const layer = fxLayer(stage)
  if (!layer) return
  const [ax, ay] = fromSite
  const targets = targetSites.filter(Boolean)
  if (!targets.length) {
    const halo = document.createElement('span')
    halo.className = 'unlockHalo'
    halo.style.left = ax + '%'
    halo.style.top = ay + '%'
    layer.append(halo)
    setTimeout(() => halo.remove(), 1100)
    return
  }
  const w = stage.offsetWidth || 1000
  const h = stage.offsetHeight || 600
  targets.forEach(([bx, by], idx) => {
    const same = Math.hypot(bx - ax, by - ay) < 1
    if (same) {
      const halo = document.createElement('span')
      halo.className = 'unlockHalo'
      halo.style.left = bx + '%'
      halo.style.top = by + '%'
      layer.append(halo)
      setTimeout(() => halo.remove(), 1100)
      return
    }
    const spark = document.createElement('i')
    spark.className = 'unlockSpark'
    spark.style.left = ax + '%'
    spark.style.top = ay + '%'
    layer.append(spark)
    // Match routeMap's quadratic curve bend direction.
    const lift = bx >= ax ? -6.7 : 6.7
    const dx = ((bx - ax) / 100) * w
    const dy = ((by - ay) / 100) * h
    const bendPx = (lift / 100) * h
    const steps = Array.from({ length: 13 }, (_, k) => {
      const t = k / 12
      const tx = dx * t
      const ty = dy * t + 4 * t * (1 - t) * bendPx
      return {
        opacity: k === 0 ? 0 : k === 12 ? 0 : 1,
        transform: `translate(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px)) scale(${k === 12 ? 1.5 : (0.7 + 0.45 * Math.sin(t * Math.PI)).toFixed(2)})`,
      }
    })
    const delay = idx * 120
    const anim = spark.animate?.(steps, { duration: 920, delay, easing: 'cubic-bezier(0.22, 0.85, 0.36, 1)' })
    const land = () => {
      spark.remove()
      const halo = document.createElement('span')
      halo.className = 'unlockHalo'
      halo.style.left = bx + '%'
      halo.style.top = by + '%'
      layer.append(halo)
      sound?.play('tick', { done: true })
      setTimeout(() => halo.remove(), 1100)
    }
    if (anim) {
      anim.onfinish = land
      anim.oncancel = () => spark.remove()
    } else {
      setTimeout(land, 950 + delay)
    }
  })
}

// Celebratory sunbreak sparks and doves when a city's siege or raid is lifted.
export function siegeLiftFX(stage, at) {
  if (!stage || !at || reducedMotion()) return
  const layer = fxLayer(stage)
  if (!layer) return
  const unit = Math.max(54, stage.offsetWidth * 0.056)
  const show = theatre(layer, at, unit)
  show.sparks(22, { low: -0.3, reach: 0.44, rise: 0.85, wait: 0.2 })
  show.doves(4)
  setTimeout(() => show.close(), 4300)
}

// Send golden tribute caravans rolling from lit cities toward the capital.
export function sendCaravans(stage, region, litIds, pins) {
  if (!stage || reducedMotion()) return
  const layer = fxLayer(stage)
  if (!layer) return
  const map = maps[region]
  if (!map) return
  const capital = map.sites[0]
  const row = pins[region] || []
  const w = stage.offsetWidth || 1000
  const h = stage.offsetHeight || 600
  litIds.forEach((id, n) => {
    const slot = row.indexOf(id)
    if (slot <= 0) return
    const [a, b] = map.sites[slot]
    const [x, y] = capital
    const dot = document.createElement('i')
    dot.className = 'caravanToken'
    dot.style.left = a + '%'
    dot.style.top = b + '%'
    layer.append(dot)
    const dx = ((x - a) / 100) * w
    const dy = ((y - b) / 100) * h
    const bendPx = ((slot % 2 ? -5 : 5) / 100) * h
    const steps = Array.from({ length: 11 }, (_, k) => {
      const t = k / 10
      const tx = dx * t
      const ty = dy * t + 4 * t * (1 - t) * bendPx
      return {
        opacity: k === 0 || k === 10 ? 0 : 1,
        transform: `translate(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px)) scale(${k === 10 ? 0.5 : 1})`,
      }
    })
    const anim = dot.animate?.(steps, { duration: 1200, delay: n * 130, easing: 'ease-in-out' })
    const clean = () => dot.remove()
    if (anim) anim.onfinish = anim.oncancel = clean
    else setTimeout(clean, 1600)
  })
}

// The first sign of the next season blows across the map.
const drifts = ['petal', 'mote', 'leaf', 'flake']
export function seasonDrift(stage, season) {
  if (!stage || reducedMotion()) return
  const layer = fxLayer(stage)
  const w = stage.offsetWidth || 1200
  const h = stage.offsetHeight || 720
  for (let k = 0; k < 34; k++) {
    const bit = document.createElement('i')
    bit.className = 'drift ' + drifts[season]
    const y = ((k * 37) % 100) - 12
    const fall = 16 + ((k * 13) % 22)
    const size = 0.7 + ((k * 7) % 10) / 12
    bit.style.left = '-6%'
    bit.style.top = y + '%'
    layer.append(bit)
    const anim = bit.animate?.(
      [0, 0.25, 0.5, 0.75, 1].map((t) => ({
        opacity: t === 0 || t === 1 ? 0 : 0.95,
        transform: `translate(${(1.12 * w * t).toFixed(1)}px, ${(((fall * t + Math.sin(t * 9 + k) * 2.5) / 100) * h).toFixed(1)}px) rotate(${(k % 2 ? 1 : -1) * 540 * t}deg) scale(${size})`,
      })),
      { duration: 3600 + ((k * 211) % 1500), delay: (k * 83) % 1700, fill: 'backwards', easing: 'linear' },
    )
    const clean = () => bit.remove()
    if (anim) anim.onfinish = anim.oncancel = clean
    else setTimeout(clean, 1)
  }
}

export function inWaterZone(regionIndex, xFrac, yFrac) {
  const atmo = atmosphereFor(regionIndex)
  const isNamedRealm = typeof regionIndex === 'string' && regionIndex !== 'sea'
  return (atmo?.water || []).some((raw) => {
    const [cx, cy, rx, ry] = isNamedRealm ? [raw[0] + raw[2] / 2, raw[1] + raw[3] / 2, raw[2] / 2, raw[3] / 2] : raw
    const dx = (xFrac - cx) / Math.max(0.01, rx)
    const dy = (yFrac - cy) / Math.max(0.01, ry)
    return dx * dx + dy * dy <= 1.25
  })
}

// Bind playful terrain/sea click interactions onto the main world #stage.
export function bindWorldToys({ stage, getGame, getState, sound, deeds }) {
  if (!stage) return
  stage.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.target.closest('button, a')) return
    if (document.body.classList.contains('ceremony') || stage.parentElement?.classList.contains('siting')) return
    const game = getGame()
    const state = getState()
    if (!game) return
    const r = stage.getBoundingClientRect()
    if (!r.width || !r.height) return
    const xPct = ((e.clientX - r.left) / r.width) * 100
    const yPct = ((e.clientY - r.top) / r.height) * 100
    const pan = xPct / 50 - 1

    if (state.sea) {
      // Avoid splashing dry land inside any island.
      if (islands.some((p) => Math.hypot(xPct - p.x, yPct - p.y) < 6.5)) return
      // Deep-water whale zones on the Veiled Sea chart.
      const nearWhale =
        Math.hypot(xPct - 42, yPct - 48) < 12 ||
        Math.hypot(xPct - 68, yPct - 46) < 12 ||
        (yPct > 80 && xPct > 20 && xPct < 80)
      if (nearWhale) {
        whaleBreach(stage, xPct, yPct)
        sound?.play('whale', { pan })
      } else {
        waterRipple(stage, xPct, yPct)
        sound?.play('splash', { pan })
      }
      return
    }

    if (state.athenaeum) {
      if (inWaterZone('athenaeum', xPct / 100, yPct / 100)) {
        waterRipple(stage, xPct, yPct)
        sound?.play('splash', { pan })
      } else {
        birdScatter(stage, xPct, yPct)
        sound?.play('flutter', { pan })
      }
      return
    }

    // Check if the click poked an active city's flying airship/balloon/dragon kite.
    const pins = game.pins[game.region] || []
    for (const id of pins) {
      if (!id || deeds(id) < 9) continue
      const place = site(game, id)
      if (place.ship === 3) continue
      const [lx, ly] = place.lane
      if (Math.hypot(xPct - lx, yPct - (ly - 2.5)) < 5.2) {
        airshipSalute(stage, lx, ly - 2.5)
        sound?.play('airship', { pan })
        return
      }
    }

    // Water splash vs. hillside bird scatter.
    if (inWaterZone(game.region, xPct / 100, yPct / 100)) {
      waterRipple(stage, xPct, yPct)
      sound?.play('splash', { pan })
    } else {
      birdScatter(stage, xPct, yPct)
      sound?.play('flutter', { pan })
    }
  })
}
