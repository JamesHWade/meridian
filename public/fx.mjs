// Map celebrations, wonder arrivals, fox cheers, and animated HUD counters.
// All map effects render onto a dedicated #fx layer so DOM morphs never clip
// or abort an in-flight celebration.

import { coin } from './icons.mjs'
import { esc } from './dom.mjs'

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true

export function createFx() {
  const shown = new Map()
  const timers = new Map()
  let pending = []

  function ensureLayer(stage) {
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

  function cityBurst(stage, [x, y], { amount = 0, label = '', grand = false } = {}) {
    if (!stage || reducedMotion()) return
    const layer = ensureLayer(stage)
    if (!layer) return
    const node = document.createElement('div')
    node.className = 'fxBurst' + (grand ? ' grand' : '')
    node.style.left = x + '%'
    node.style.top = y + '%'
    node.innerHTML =
      `<span class="fxRing"></span>` +
      (label ? `<span class="fxBanner">${esc(label)}</span>` : '') +
      (amount ? `<span class="fxPill">+${amount}${coin}</span>` : '')
    layer.append(node)

    const sparks = grand ? 22 : 14
    for (let k = 0; k < sparks; k++) {
      const mote = document.createElement('b')
      mote.className = 'fxMote'
      mote.textContent = k % 3 === 0 ? '✧' : '✦'
      node.append(mote)
      const angle = (k / sparks) * Math.PI * 2 + (k % 2 ? 0.14 : -0.08)
      const dist = (grand ? 64 : 44) + (k % 4) * 16
      mote.animate?.(
        [
          { transform: 'translate(-50%,-50%) scale(0.25)', opacity: 0 },
          { opacity: 1, offset: 0.18 },
          {
            transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist - 14}px)) scale(0.65)`,
            opacity: 0,
          },
        ],
        { duration: (grand ? 1200 : 920) + k * 24, easing: 'cubic-bezier(0.18, 0.84, 0.32, 1)' },
      )
    }
    setTimeout(() => node.remove(), grand ? 2250 : 1800)
  }

  function wonderBurst(stage, [x, y], name, goldenAge = false) {
    if (!stage || reducedMotion()) return
    const layer = ensureLayer(stage)
    if (!layer) return
    const node = document.createElement('div')
    node.className = 'fxBurst grand wonderFx'
    node.style.left = x + '%'
    node.style.top = y + '%'
    node.innerHTML = `<span class="fxRing"></span><span class="fxDust"></span><span class="fxBanner">${esc(goldenAge ? 'Golden Age · ' + name : name + ' built')}</span>`
    layer.append(node)
    for (let k = 0; k < 24; k++) {
      const mote = document.createElement('b')
      mote.className = 'fxMote'
      mote.textContent = k % 2 ? '✦' : '✧'
      node.append(mote)
      const angle = (k / 24) * Math.PI * 2
      const dist = 56 + (k % 4) * 20
      mote.animate?.(
        [
          { transform: 'translate(-50%,-50%) scale(0.3)', opacity: 0 },
          { opacity: 1, offset: 0.2 },
          {
            transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist - 26}px)) scale(0.7)`,
            opacity: 0,
          },
        ],
        { duration: 1250 + k * 22, easing: 'cubic-bezier(0.18, 0.84, 0.32, 1)' },
      )
    }
    setTimeout(() => node.remove(), 2400)
  }

  function pulseLandedWonder(stage, index) {
    if (!stage || reducedMotion()) return
    const el = stage.querySelector(`#landmarks [data-key="wonder-${index}"]`)
    el?.animate?.(
      [
        { transform: 'translate(-50%, -135%) scale(0.65)', filter: 'brightness(2.2) drop-shadow(0 0 18px #ffe488)', opacity: 0 },
        { transform: 'translate(-50%, -86%) scale(1.08)', filter: 'brightness(1.35) drop-shadow(0 0 12px #ffd86b)', opacity: 1, offset: 0.58 },
        { transform: 'translate(-50%, -90%) scale(1)', filter: 'drop-shadow(1px 5px 4px #071914aa)', opacity: 1 },
      ],
      { duration: 760, easing: 'cubic-bezier(0.22, 0.86, 0.36, 1.15)' },
    )
  }

  function cheerFox(root = globalThis.document) {
    if (!root || reducedMotion()) return
    const fox = root.querySelector?.('.fold img')
    fox?.animate?.(
      [
        { transform: 'translateY(0) rotate(0deg) scale(1)' },
        { transform: 'translateY(-7px) rotate(-4deg) scale(1.06)', offset: 0.38 },
        { transform: 'translateY(1px) rotate(2deg) scale(0.99)', offset: 0.72 },
        { transform: 'translateY(0) rotate(0deg) scale(1)' },
      ],
      { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }

  function syncCounters(root = globalThis.document) {
    if (!root?.querySelectorAll) return
    for (const el of root.querySelectorAll('[data-counter]')) {
      const key = el.getAttribute('data-counter')
      const target = Number(el.getAttribute('data-value'))
      if (!Number.isFinite(target)) continue
      const prev = shown.get(key)
      if (prev === undefined || prev === target || reducedMotion()) {
        shown.set(key, target)
        el.textContent = String(target)
        continue
      }
      if (timers.has(key)) cancelAnimationFrame(timers.get(key))
      const from = Number(el.textContent)
      const startVal = Number.isFinite(from) && from !== target ? from : prev
      const delta = target - startVal
      const duration = Math.min(680, 260 + Math.abs(delta) * 12)
      const t0 = performance.now()
      const holder = el.closest('.resource')
      holder?.animate?.(
        delta > 0
          ? [
              { filter: 'brightness(1)', transform: 'scale(1)' },
              { filter: 'brightness(1.38) drop-shadow(0 0 8px #ffd978aa)', transform: 'scale(1.07)', offset: 0.3 },
              { filter: 'brightness(1)', transform: 'scale(1)' },
            ]
          : [
              { transform: 'scale(1)' },
              { transform: 'scale(0.95)', offset: 0.35 },
              { transform: 'scale(1)' },
            ],
        { duration: 480, easing: 'ease-out' },
      )
      const step = (now) => {
        const p = Math.min(1, (now - t0) / duration)
        const eased = 1 - (1 - p) ** 3
        const val = Math.round(startVal + delta * eased)
        el.textContent = String(val)
        if (p < 1) {
          timers.set(key, requestAnimationFrame(step))
        } else {
          timers.delete(key)
          shown.set(key, target)
          el.textContent = String(target)
        }
      }
      shown.set(key, target)
      timers.set(key, requestAnimationFrame(step))
    }
  }

  function queue(entry) {
    pending.push(entry)
  }

  function flush(run) {
    if (!pending.length) return
    const items = pending
    pending = []
    items.forEach((item, index) => {
      if (index === 0) run(item)
      else setTimeout(() => run(item), index * 240)
    })
  }

  return {
    cityBurst,
    wonderBurst,
    pulseLandedWonder,
    cheerFox,
    syncCounters,
    queue,
    flush,
  }
}
