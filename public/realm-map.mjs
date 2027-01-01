import { realms } from './world.mjs'
import { button, esc } from './dom.mjs'

const picture = (art, cls = '') => `<img class="${cls}" src="art/realms/${art}.webp" alt="" draggable="false">`
export const portSeal = () => picture(realms.foreign.seal, 'portSeal')
export const landscape = (key) => picture(realms[key].art, 'realmLandscape')

function marker(key, site, map, evening = false) {
  const realm = realms[key]
  const art = map && site.watchport ? realm.watchport : realm.stages[site.tier]
  return picture(art, 'markerArt') + (evening ? picture(art + '-lights', 'markerLights') : '')
}

export function siteBadge(key, site, index) {
  return `<div class="realmBadge">${marker(key, site, false)}${index < realms[key].sites.length ? `<b>${index + 1}</b>` : ''}</div>`
}

// The list is authoritative. The painting is a shortcut to its first five
// entries, including the ports with outstanding replies first.
export function realmMap(key, entries, { evening = false } = {}) {
  const { art, sites, atmosphere } = realms[key]
  const water = atmosphere.water.map(([x, y, w, h], n) =>
    `<i class="glimmer" style="left:${100 * x}%;top:${100 * y}%;width:${100 * w}%;height:${100 * h}%;animation-delay:-${(n * 1.3).toFixed(1)}s"></i>`).join('')
  const stars = atmosphere.sparkles.map(([x, y], n) =>
    `<i class="sunFleck" style="left:${100 * x}%;top:${100 * y}%;animation-delay:-${(n * 0.7).toFixed(1)}s"></i>`).join('')
  const lights = evening ? picture(art + '-lights', 'realmLights') : ''
  const pins = entries.slice(0, sites.length).map((entry, n) => {
    const [x, y] = sites[n]
    // Like Wonders, nearer buildings have a larger footprint. The inset
    // maps are about twice as close to the ground as the coding regions.
    const span = (10 + y * 0.05).toFixed(1)
    const urgent = entry.needsReply ? ' · Needs your reply' : ''
    const title = `${n + 1}. ${entry.name} · ${entry.watchport ? 'Watchport · ' : ''}${entry.stage}${urgent}`
    return button('realm-site', marker(key, entry, true, evening) + `<b>${n + 1}</b><span>${esc(entry.name)}</span>`,
      'realmMarker' + (entry.needsReply ? ' needsReply' : ''), n, title, `style="left:${x}%;top:${y}%;--span:${span}%"`)
  }).join('')
  return `<div class="realmMap realm-${esc(key)}${evening ? ' evening' : ''}">${landscape(key)}${water}${stars}${lights}${pins}</div>`
}
