import { icon as i, coin } from './icons.mjs'
import { portSeal } from './realm-map.mjs'
import { destinations } from './destinations.mjs'
import { esc, morphChildren } from './dom.mjs'
import { count, num, purse, stat } from './say.mjs'
import { voyage, islands } from './voyage.mjs'
import { sea } from './world.mjs'
import { aside } from './cast.mjs'
import { shores } from './dialogue.mjs'
import { SOUVENIRS, souvenirForIsland, unlockedSouvenirs } from './delight.mjs'

const total = islands.length - 1
const leagues = (n) => count(n, 'league')
export const lapName = (lap) => (lap > 1 ? 'Voyage ' + lap : 'First voyage')
// What moves the ship. Later voyages follow attention instead of volume.
const pace = (lap) =>
  lap > 1
    ? 'Each city you finish something in brings you one league closer, once a day.'
    : 'Each merged PR, closed issue or completed task takes you one league closer.'

// The art is a 16:9 chart (1672×941). Routes and the moving ship use the same coordinates.
const CHART_W = 1672
const CHART_H = 941
export function leg(n) {
  const p = islands[n],
    [x, y] = islands[p.from].port,
    [u, v] = p.port
  const bend = (n % 2 ? 1 : -1) * 3
  const sx = (v0) => +((v0 / 100) * CHART_W).toFixed(1)
  const sy = (v0) => +((v0 / 100) * CHART_H).toFixed(1)
  return {
    path: `M${sx(x)} ${sy(y)} Q${sx((x + u) / 2)} ${sy((y + v) / 2 + bend)} ${sx(u)} ${sy(v)}`,
    at: (t) => [x + (u - x) * t, y + (v - y) * t + 2 * bend * t * (1 - t)],
  }
}

// Evening falls on the painting and the mist. The lights shine through it, and
// what the player reads and presses stays above them both.
export const seaStage = `<img draggable="false" src="art/${esc(sea.art)}.webp" alt=""><canvas aria-hidden="true"></canvas><div id="veil" aria-hidden="true"></div><div id="dusk"></div><div id="shoreLights" aria-hidden="true"></div><div id="ocean"></div><div id="fx" aria-hidden="true"></div>`

// Mist hides every island the ship hasn't reached, and parts over a new one.
export function veil(game, reveal = []) {
  const { ports } = voyage(game)
  return islands
    .map((p, n) =>
      ports.has(n) && !reveal.includes(n)
        ? ''
        : `<div data-key="fog-${n}" class="fog bank${n} ${ports.has(n) ? 'lift' : ''}" style="left:${p.x}%;top:${p.y}%"></div>`,
    )
    .join('')
}

// Evening lights, for the harbor and the islands the ship has reached. An island
// still in the mist gets none, not even a hidden one, so nothing gives it away.
export function shoreLights(game, reveal = []) {
  const { ports } = voyage(game)
  return islands
    .map(({ lights: [x, y, w, h] }, n) =>
      ports.has(n)
        ? `<img data-key="lights-${n}" class="${reveal.includes(n) ? 'kindling' : ''}" draggable="false" src="art/isle-${n}-lights.webp" alt="" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%">`
        : '',
    )
    .join('')
}

// Draw those lights in the evening, so a day at sea downloads none of them. By
// day the last evening's stay where they are and fade out with the dusk.
export function lightShores(layer, game, reveal, { evening, reduced = false }) {
  if (!layer || !evening) return
  const kindling = new Set(reveal)
  if (!reduced && layer.children) {
    for (const el of layer.children) {
      if (el.classList?.contains?.('kindling')) {
        const id = Number(el.dataset?.key?.replace('lights-', ''))
        if (Number.isInteger(id)) kindling.add(id)
      }
    }
  }
  morphChildren(layer, shoreLights(game, [...kindling]))
  if (reduced) return
  if (layer.children) {
    for (const el of layer.children) {
      if (el.classList?.contains?.('kindling') && !el.dataset?.kindlingBound) {
        if (el.dataset) el.dataset.kindlingBound = '1'
        el.addEventListener?.('animationend', () => el.classList.remove('kindling'), { once: true })
      }
    }
  }
  // One that is still loading stays dark, then fades in. A new island has its own wait.
  const loading = [...layer.querySelectorAll('img:not(.kindling)')].filter((img) => !img.complete)
  return Promise.all(
    loading.map((img) => {
      const fade = img.animate({ opacity: [0, 1] }, 1300)
      fade.pause()
      return img.decode().then(() => fade.play(), () => fade.cancel())
    }),
  )
}

export function ocean(game, button) {
  const { ports, available, target, miles } = voyage(game)
  const routes = [],
    marks = []
  islands.forEach((p, n) => {
    const known = ports.has(n),
      reachable = available.includes(n)
    if (n && (known || reachable)) {
      const { path } = leg(n)
      routes.push(
        `<path class="seaLine ${n === target ? 'sailing' : known ? 'discovered' : 'option'}" d="${path}"/>`,
      )
    }
    const label = known ? p.name : reachable ? p.hint : 'Uncharted waters'
    const marker = known
      ? `<span class="harbour">${i(n ? 'flag' : 'anchor', 16)}${p.name}</span>`
      : `<span class="medallion">${n === target ? i('compass', 30) : reachable ? '?' : i('lock', 18)}</span>${reachable ? `<small>${p.hint}</small>` : ''}`
    marks.push(
      button(
        'island',
        marker,
        'isle ' + (known ? 'known' : n === target ? 'destination' : reachable ? 'possible' : 'distant'),
        n,
        label,
        `data-key="isle-${n}" style="left:${p.x}%;top:${known ? (n === 0 ? 58 : n % 2 ? 31 : 74) : p.y}%"`,
      ),
    )
  })
  const [sx, sy] = target ? leg(target).at(miles / islands[target].miles) : islands[6].port
  const headingLeft = target ? islands[target].port[0] < islands[islands[target].from].port[0] : false
  // Keep the floating drift bottle in clear open water, away from islands, labels, and fog banks.
  let bx = Math.max(12, Math.min(88, sx + (sx > 55 ? -10 : 10)))
  let by = Math.max(16, Math.min(84, sy + (sy > 55 ? -10 : 11)))
  const clearOfIslands = (x, y) =>
    islands.every((p, n) => {
      const known = ports.has(n)
      const my = known ? (n === 0 ? 58 : n % 2 ? 31 : 74) : p.y
      const clearLabel = Math.hypot(x - p.x, y - my) > 10.5
      const clearLand = Math.hypot(x - p.x, y - p.y) > (known ? 11 : 16.5)
      return clearLabel && clearLand
    })
  if (!clearOfIslands(bx, by)) {
    for (const [cx, cy] of [
      [sx - 12, sy - 11],
      [sx + 12, sy - 11],
      [sx - 12, sy + 12],
      [sx + 12, sy + 12],
      [42, 48],
      [66, 48],
      [50, 82],
      [34, 78],
    ]) {
      const nx = Math.max(12, Math.min(88, cx))
      const ny = Math.max(16, Math.min(84, cy))
      if (clearOfIslands(nx, ny)) {
        bx = nx
        by = ny
        break
      }
    }
  }
  const bottle = button(
    'bottle',
    '<span class="bottleGlow"></span><img src="art/bottle.webp" alt="" draggable="false">',
    'driftBottle',
    '',
    'Open drift bottle · A memory from your Chronicle',
    `data-key="drift-bottle" style="left:${bx}%;top:${by}%"`,
  )
  return (
    `<svg data-key="sea-paths" class="paths" aria-hidden="true" viewBox="0 0 ${CHART_W} ${CHART_H}" preserveAspectRatio="none">${routes.join('')}</svg>
   <div data-key="vessel" class="vessel${headingLeft ? ' westbound' : ''}" data-target="${target || 0}" data-miles="${miles}" style="left:${sx}%;top:${sy}%"><img draggable="false" alt="" src="art/caravel.webp"></div>` +
    bottle +
    marks.join('')
  )
}

export function seaControls(game, button, ib, says = '') {
  const { lap, log, target, miles, missing } = voyage(game),
    dest = islands[target]
  return `<div data-key="sea-head" class="seaHeader">
  ${button('world', i('left', 17) + 'Cities', 'frame return')}
  ${button('chart', i('compass', 19) + '<strong>The Veiled Sea</strong> <small>' + log.length + ' / ' + total + '</small>', 'frame chartTitle')}
  ${button('chronicle', coin + '<b data-counter="gold" data-value="' + game.gold + '">' + num(game.gold) + '</b>' + i('book', 17), 'frame bookGold', '', 'Open Chronicle')}
 </div>
 ${destinations({}, true)}
 <div data-key="sea-journey" class="frame journey">
  ${says}${button('ask', '<img alt="" src="art/guide.webp" draggable="false">', 'fox', '', 'Ask Tolliver how far it is')}
  <div class="course">
   <small>${dest ? 'Sailing to ' + dest.hint.toLowerCase() : lapName(lap) + ' complete'}</small>
   <strong>${dest ? leagues(missing) + ' to landfall' : 'Master of the Veiled Sea'}</strong>
   <div class="gauge"><b style="width:${dest ? (miles / dest.miles) * 100 : 100}%"></b></div>
  </div>
  ${button('chart', i('compass', 17) + (dest ? 'Set course' : 'Atlas'), 'secondary')}
  ${dest ? button('island', i('anchor', 16) + 'Charter', 'gold', target, 'Charter passage') : button('embark', i('anchor', 16) + 'Sail again', 'gold', '', 'Set out on voyage ' + (lap + 1))}
 </div>
 <div data-key="sea-zoom" class="seaZoom frame">${ib('zoomIn', 'plus', 'Zoom in')}${ib('home', 'target', 'Find the ship')}${ib('zoomOut', 'minus', 'Zoom out')}</div>`
}

function again(lap, button) {
  return `<p>Every shore is charted. Set out again and the mist closes behind you. Voyage ${lap + 1} counts city-days: a city where you finish something brings one league a day, however much you finish there. ${lap > 1 ? 'The islands hold more treasure each time.' : 'The islands hold ten times the treasure.'}</p>
 <div class="row">${button('embark', i('anchor', 16) + 'Set out on voyage ' + (lap + 1), 'gold')}</div>`
}

export function chartPanel(game, button) {
  const { lap, ports, available, target, miles, loot } = voyage(game)
  const earnedIds = new Set(unlockedSouvenirs(game).map((s) => s.id))
  const shelf = `<div class="keepsakeShelf" aria-label="Island keepsakes">
    <div class="keepsakeHead"><strong>Island keepsakes</strong><small>${earnedIds.size} / ${SOUVENIRS.length} collected</small></div>
    <div class="keepsakeGrid">${SOUVENIRS.map((s) => {
      const has = earnedIds.has(s.id)
      const isle = islands[s.island]
      return button(
        'island',
        i(has ? s.icon || 'sparkle' : 'lock', 15) + `<span>${has ? s.short : isle.hint}</span>`,
        'keepsakeChip' + (has ? ' earned' : ''),
        s.island,
        has ? `${s.name} · ${s.description}` : `Discover ${isle.hint.toLowerCase()} to unlock ${s.name}`,
      )
    }).join('')}</div>
  </div>`
  const seals = Array.isArray(game.portSeals) ? game.portSeals : []
  const sealShelf = seals.length
    ? `<div class="keepsakeShelf" aria-label="Port Seals">
    <div class="keepsakeHead"><strong>Port Seals</strong><small>${seals.length} ratified</small></div>
    <div class="keepsakeGrid">${seals
      .map(
        (s) =>
          `<span data-seal="${esc(s.id)}" tabindex="-1" class="keepsakeChip earned" title="Treaty ratified at ${esc(s.name)}${s.repo ? ' (' + esc(s.repo) + ')' : ''}">${portSeal()}<span>${esc(s.name)}</span></span>`,
      )
      .join('')}</div>
  </div>`
    : ''
  const rule =
    lap > 1
      ? 'You know these waters now, so the ship follows your attention. A city where you finish something brings one league a day, however much you finish there. Treasure is richer on every voyage.'
      : 'Earn one league when a PR you authored merges, you merge a PR, close an issue or finish a task. Your ship sails automatically. Steer toward another shore at any time and keep your distance.'
  return `${target ? `<p>${rule}</p>` : again(lap, button)}${shelf}${sealShelf}
 <div class="seaList">${[
   ...available,
   ...islands.map((_, i) => i).filter((n) => n && !available.includes(n)),
 ]
   .map((n) => {
     const p = islands[n],
       known = ports.has(n),
       reach = available.includes(n)
     const left = Math.max(0, p.miles - miles)
     const hint = known
       ? 'Discovered'
       : reach
         ? `${n === target ? 'On course · ' : ''}${leagues(left)} left · ${num(loot(n))} gold`
         : `${num(loot(n))} gold · Explore the nearer island first`
     return button(
       'island',
       i(known ? 'flag' : reach ? 'compass' : 'lock') +
         `<span>${known ? p.name : p.hint}<small>${hint}</small></span>` +
         i('right', 15),
       'seaItem',
       n,
     )
   })
   .join('')}</div>`
}

export function islandPanel(game, n, button) {
  const { lap, ports, target, available, miles, price, loot, log } = voyage(game)
  const p = islands[n],
    known = ports.has(n)
  const entry = log.find((e) => e.island === n)
  const keepsake = souvenirForIsland(n)
  const keepsakeBox = keepsake
    ? `<div class="souvenirBox ${known ? 'earned' : ''}">${i(keepsake.icon || 'sparkle', 18)}<div><strong>${known ? 'Keepsake unlocked · ' : 'Island keepsake · '}${keepsake.name}</strong><small>${keepsake.description}</small></div></div>`
    : ''
  if (known)
    return [
      p.name,
      `<div class="postcard"><img src="art/isle-${n}.webp" alt="${p.name}" draggable="false"></div>
  <p>${p.text}</p>${keepsakeBox}${game.chatter === false ? '' : aside('tolliver', shores[n])}${entry ? `<div class="stats">${stat(i('flag', 17), 'Turn ' + entry.turn)}${stat(i('anchor', 17), leagues(entry.sailed) + ' sailed')}${stat(coin, num(loot(n)) + ' gold found')}</div>` : ''}
  <div class="row">${button('close', 'Back to sea', 'gold')}${button('chart', 'View atlas', 'text')}</div>`,
      'Port of call',
    ]
  if (!available.includes(n))
    return [
      'Uncharted waters',
      `<p>The mist is too thick to pass. First follow the trail to ${islands[p.from].hint.toLowerCase()}.</p>${keepsakeBox}${button('chart', 'View routes', 'gold')}`,
      'Beyond the mist',
    ]
  const left = Math.max(0, p.miles - miles)
  const active = n === target
  return [
    p.hint,
    `<div class="sailView"><img alt="" src="art/caravel.webp"><div><h3>${miles} / ${p.miles} leagues</h3><p>${stat(coin, num(loot(n)) + ' gold at landfall')}</p></div></div>
 <p>${!left ? 'The winds are with you. This island is within reach.' : `${active ? 'Your crew is already on course.' : 'Changing course keeps the distance you’ve sailed.'} ${pace(lap)}`}</p>
 ${keepsakeBox}
 ${active ? `<p>You have ${num(game.gold)} gold. Charter a faster ship for ${num(price)} gold to land now.</p>` : ''}
 <div class="row">${active ? button('charter', '<span>Charter · ' + purse(price) + '</span>', 'gold', n, '', game.gold < price ? 'disabled' : '') : button('steer', i('compass', 18) + (left ? 'Set course' : 'Make landfall'), 'gold', n)}
 ${button('close', active ? 'Keep sailing' : 'Cancel', 'text')}</div>`,
    active ? 'Current voyage' : 'Open route',
  ]
}
