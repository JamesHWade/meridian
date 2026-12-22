// Pure HTML modal panels extracted from app.mjs so view templates stay easy to
// read, test, and evolve without bloating the application controller.

import * as G from './game.mjs'
import { icon as i, coin, gem } from './icons.mjs'
import { esc, button, ib } from './dom.mjs'
import { count, kinds } from './errands.mjs'
import { decree, decrees } from './decrees.mjs'
import { FRESH_DAYS } from './roadmap.mjs'
import * as R from './realm.mjs'

const empty = (text) => `<p class="blank">${esc(text)}</p>`
const row = (...cells) => `<div class="row">${cells.join('')}</div>`
const submit = (text) => `<button class="gold" type="submit">${text}</button>`
const field = (label, input) => `<label>${label}${input}</label>`
const form = (type, content, id = '') =>
  `<form data-form="${type}" data-id="${esc(id)}">${content}</form>`

export function councilPanel({ game, dawn, survey, offers, crest, projectName }) {
  const current = decree(game)
  const cards = R.decreeCards(offers, current?.id, button, esc)
  const locked = current && game.decree.earned !== G.earned(game).length
  const settle = row(button('undecided', dawn || !current ? 'Decide later' : 'Back to map', 'text'))
  const banner = `<div class="storyBanner"><img src="art/council-hall.webp" alt="" draggable="false"></div>`
  if (dawn) {
    return [
      G.date(game),
      `${banner}
      ${survey ? (dawn.tribute.worked ? R.caravans(dawn.tribute, crest, projectName, esc) : '<p>No caravans came. They set out when a turn has something finished to celebrate.</p>') : ''}
      ${dawn.gold ? `<p class="purse"><strong>+${dawn.gold}</strong> ${coin} for finishing the full plan</p>` : ''}
      <h3>What will this turn be about?</h3>${cards}${settle}`,
      'wide dawn',
      'Turn ' + game.turn + ' begins',
    ]
  }
  return [
    'The council meets',
    `${banner}
    ${
      locked
        ? `<p>${esc(current.name)} stands until the turn ends. ${esc(current.rule)}</p>${row(button('close', 'Back to map', 'gold'))}`
        : `<p>${
            current
              ? `${esc(current.name)} is in force. You can change it until you finish something.`
              : 'A decree lasts one turn and changes what your work is worth. Choose the one that fits the day you want to have.'
          }</p>${cards}${settle}`
    }`,
    'wide',
    'Turn ' + game.turn + ' · ' + G.date(game),
  ]
}

export function routePanel({ links, statuses, crest, projectName }) {
  const routeEnd = (t) =>
    button(
      'task',
      crest(t.project) +
        `<div><small>${esc(projectName(t.project))} · ${statuses[t.status]}</small>${esc(t.title)}</div>`,
      'tasktitle',
      t.id,
    )
  return [
    'Project routes',
    `${R.advisorBar('courier', '<p>Each route begins at a prerequisite and ends at the task waiting for it. Select either task to inspect its requirements.</p>')}
    ${
      links
        .map(([a, b]) => `<div class="routePair">${routeEnd(a)}${i('arrow', 17)}${routeEnd(b)}</div>`)
        .join('') ||
      empty(
        'No open links between projects. Edit a task and choose a prerequisite from another project.',
      )
    }`,
    'wide',
    'Across all regions · ' + links.length + ' dependencies',
  ]
}

export function planPanel({ key, id, game, tasks, taskList, crest, projectName, statuses }) {
  const swap = key === 'swap'
  const rows = taskList
    .map(
      (t, k) => `<div class="taskrow">
    ${crest(t.project)}${button('task', `<strong>${esc(t.title)}</strong><small>${esc(projectName(t.project))} · ${statuses[t.status]}</small>`, 'tasktitle', t.id)}
    ${swap ? button('replace', 'Replace', 'small', t.id) : (k ? ib('raise', 'up', 'Move up', t.id) : '') + ib('unplan', 'cross', 'Remove from turn', t.id)}
    </div>`,
    )
    .join('')
  return [
    swap ? 'Choose a task to swap' : 'Turn plan',
    `<p>${swap ? 'Make room for “' + esc(tasks.get(id).title) + '”. The task you replace stays in your list.' : 'Choose up to three tasks. Each earns 15 gold the first time you complete it.'}</p>${rows}
    ${game.plan.length < 3 ? row(button('pick', i('plus', 16) + 'Choose a task', 'gold'), button('suggest', 'Fill open slots', 'secondary')) : ''}
    ${!swap ? row(button('tasks', 'All tasks', 'text'), button('close', 'Back to map', 'text')) : ''}`,
    '',
    'Turn ' + game.turn + ' · ' + game.plan.length + '/3',
  ]
}

export function regionPanel({ key, id, game, projectName }) {
  const pin = key === 'pin'
  const regions = G.maps.length
  const totalCities = regions * 6
  return [
    pin ? 'Place ' + projectName(id) : 'World atlas',
    (pin
      ? '<p>Choose a city to replace. Mapped projects trade places. All work stays in the project list.</p>'
      : '') +
      G.maps
        .map(
          (m, n) => `<div class="regionrow">
      ${button('travel', `<img src="art/${m.art}.webp" alt=""><span>${esc(m.name)}<small>${game.built.filter((k) => Math.floor(k / G.wonders.length) === n).length} of ${G.wonders.length} wonders</small></span>${i('right')}`, 'regioncard', n)}
      <div class="pinlist">${game.pins[n].map((pid, s) => button(pin ? 'move' : 'choose', pid ? esc(projectName(pid)) : 'Open slot', 'small', n * 6 + s)).join('')}</div></div>`,
        )
        .join('') +
      (pin ? '' : '<p>Select a region to travel or a name to replace the project at that site.</p>'),
    'detail',
    `${regions} ${regions === 1 ? 'region' : 'regions'} · ${totalCities} cities`,
  ]
}

export function chroniclePanel({ game, tasks, projectName, watchHtml }) {
  return [
    'Chronicle',
    `${R.advisorBar('chronicler', `<div class="stats">${coin} ${game.gold} gold ${gem} ${G.earned(game).length} renown ${i('cities', 19)} ${game.built.length}/${G.totalWonders} wonders</div>`)}
    ${watchHtml}
    ${G.earned(game).length ? button('history-growth', i('repeat', 17) + ' Watch your cities grow', 'secondary') : ''}
    ${
      game.history
        .map(
          (
            e,
          ) => `<div class="event">${i({ discovery: 'compass', build: 'cities', focus: 'clock', turn: 'flag', decree: decrees[e.decree]?.icon, complete: kinds[e.errand]?.icon || 'check', repeat: 'check', reopen: 'repeat' }[e.kind] || 'star')}
      <div><small>Turn ${e.turn} · ${new Date(e.time).toLocaleDateString()} ${e.project ? ' · ' + esc(projectName(e.project)) : ''}${e.links?.length ? ' · ' + e.links.length + ' ticket' + (e.links.length === 1 ? '' : 's') : ''}</small>
      ${e.kind === 'discovery' ? button('explore', esc(e.title), 'text') : e.origin && /^https:\/\/github\.com\//i.test(e.url) ? `<a href="${esc(e.url)}" target="_blank" rel="noreferrer">${esc(e.title)} ${i('out', 14)}</a>` : e.task && tasks.has(e.task) ? button('task', esc(e.title), 'text', e.task) : `<strong>${esc(e.title)}</strong>`}
      ${e.note ? `<p>${esc(e.note)}</p>` : ''}</div>
      ${e.gold ? `<b>${e.gold > 0 ? '+' : ''}${e.gold} ${coin}</b>` : ''}</div>`,
        )
        .join('') || empty('Your chronicle begins when you finish a task, build a wonder or end a turn.')
    }
      ${row(button('review', 'Review turn', 'gold'), button('export', i('download', 16) + 'Download save', 'secondary'))}`,
    'detail',
    G.date(game),
  ]
}

export function buildPanel({ game }) {
  const goldenAge = game.built.length === G.totalWonders
  const region = G.maps[game.region]
  const sheetStyle =
    region.wonderSheet && region.wonderSheet !== 'wonders'
      ? ` style="background-image:url(art/${esc(region.wonderSheet)}.webp)"`
      : ''
  return [
    'Build wonders',
    `${goldenAge ? '<div class="storyBanner"><img src="art/golden-age.webp" alt="" draggable="false"></div>' : ''}
    ${R.advisorBar('architect', `<div class="stats">${coin} ${game.gold} gold · ${game.built.length} of ${G.totalWonders} wonders</div><p>Each wonder appears on this map and benefits all projects. Bonuses from different regions add up, and every wonder makes the next one dearer.</p>`)}
    <div class="buildgrid">${G.wonders
      .map((w, n) => {
        const idx = game.region * G.wonders.length + n,
          owned = game.built.includes(idx)
        return `<article><span class="sprite sprite${n} region${game.region}"${sheetStyle}></span><h2>${w.name}</h2>
        <p>${w.effect}</p>${button('buy', owned ? i('check', 16) + 'Built' : 'Build · ' + G.price(game, idx) + ' ' + coin, owned ? 'secondary' : 'gold', idx, '', owned || game.gold < G.price(game, idx) ? 'disabled' : '')}</article>`
      })
      .join('')}</div>
    ${goldenAge ? `<h2>A golden age</h2><p>All ${G.totalWonders} wonders stand. Keep growing your cities and recording your work.</p>` : '<p>Earn 15 gold per planned task, 10 for other tasks and a bonus for completing all three in a turn.</p>'}`,
    'wide',
    region.name,
  ]
}

export function turnPanelView({ game, tasks, light, survey, crest, projectName, taskList, short }) {
  const { carry, gold, done, tribute } = G.report(game, tasks, light)
  const misted = tribute.cities.filter((c) => c.stage === 'misted').length
  const next = G.date({ turn: game.turn + 1 })
  const wins = G.earned(game).filter((e) => e.turn === game.turn)
  const income = wins.reduce((sum, e) => sum + e.gold, 0)
  const grouped = new Map()
  for (const e of wins) grouped.set(e.project, (grouped.get(e.project) || 0) + 1)
  return [
    'End turn ' + game.turn + '?',
    `<div class="stats">${i('tasks')} ${game.plan.length ? done.length + ' / ' + game.plan.length + ' planned' : 'No plan'} ${coin} +${income} earned ${gold ? '+ ' + gold + ' bonus' : ''}</div>
    ${wins.length ? `<div class="meta">${[...grouped].map(([id, n]) => `<span class="gain">${crest(id, 14)}${esc(projectName(id))} +${n} ${gem}</span>`).join('')}</div>` : ''}
   ${taskList
     .map(
       (t) =>
         `<div class="taskrow">${i(t.status === 'done' ? 'check' : t.status === 'blocked' ? 'lock' : 'arrow', 17)}<strong>${esc(short(t))}</strong></div>`,
     )
     .join('')}
   ${
     !survey
       ? ''
       : tribute.worked
         ? `<p class="purse"><strong>+${tribute.gold}</strong> ${coin} tribute is on the road.${misted ? ` ${button('needs', count(misted, 'city', 'cities') + ' under mist', 'text')} will send nothing.` : ''}</p>`
         : '<p>Finish one task or errand before you end the turn, and your lit cities will send tribute.</p>'
   }
   <p>${carry.length ? carry.length + ' unfinished ' + (carry.length === 1 ? 'task carries' : 'tasks carry') + ' over. ' : ''}${taskList.some((t) => t.status === 'blocked') ? 'Blocked tasks stay in the backlog. ' : ''}Next up is ${next}.</p>
   ${form(
     'end',
     field(
       'Chronicle entry · optional',
       `<textarea name="note" rows="3" placeholder="What changed? What comes next?"></textarea>`,
     ) +
       row(
         submit('Begin turn ' + (game.turn + 1) + ' ' + i('arrow', 17)),
         button('back', 'Keep working', 'text'),
       ),
   )}`,
    'detail',
    G.date(game),
  ]
}

export function settingsPanel({ key, game, inventory, busy, projectName, watchHtml }) {
  if (key === 'guide') {
    return [
      'How to play',
      `
    <div class="storyBanner"><img src="art/golden-age.webp" alt="A Golden Age in Meridian" draggable="false"></div>
    <h3>Keep the lamps lit</h3><p>Each city has a rhythm: weekly, monthly, quarterly or resting. Commit, merge or finish a task within it and the city stays lit. Past it the light fades, and at twice the rhythm the mist rolls in. Mist takes nothing from you. The city stops sending tribute, and its bounty grows until you return. Change a rhythm from the city’s panel, or let a project rest.</p>
    <h3>Run errands</h3><p>The round badges beside a city are chores Meridian found in its checkout: old uncommitted changes, unpushed commits, stale branches, a missing remote or a branch that has fallen behind. There is nothing to tick. Do the work, come back to this window, and the errand pays when Git shows it is done. Copy brief hands an errand to Codex or Claude with the evidence attached. Leave it be puts one aside.</p>
    <h3>Issue a decree</h3><p>Each turn the council offers three decrees. Yours changes what pays best until the turn ends, and you can swap it until your first completion.</p>
    <h3>Watch a city grow</h3><p>Each first completion helps build its city. At three, a district opens. At nine, trade begins. At twelve, a landmark rises. Select a city’s picture to replay its history or use Chronicle to review the last 24 hours. Drag the timeline to see the work behind each change.</p>
    <h3>Beyond the mist</h3><p>Open Explore to sail the Veiled Sea. Each first completion moves your ship one league. Pick a course, let your crew choose, or charter a ship with gold. Landfalls bring treasure and open new routes.</p>
    <h3>Work on GitHub</h3><p>Every five minutes Meridian checks GitHub for PRs you authored or merged and issues you closed. Your activity grows cities and sails the ship even if the work was never on your turn plan. Chronicle links back to the evidence.</p>
    <h3>Visit the market</h3><p>Select the buildings above a city name to enter its square. Tap a resident or a building, or use the hammer to replay construction. Inspect the ship for its cargo and select its flag to visit its trading partner. The merchants carry imaginary goods. Project routes show real prerequisites.</p>
    <h3>Choose your cities</h3><p>Each city is a project. The number on its nameplate counts open tasks. Select the region name to travel or replace a city with another project. Drag to explore and scroll to zoom. Routes shows work waiting on another project. Use the Unlocks work filter in Tasks to find your next move.</p>
    <h3>Plan a turn</h3><p>Pick up to three tasks with the flag or plus controls. The first plan follows your first-investigation tickets. A turn lasts as long as you need. Use the first task’s buttons to focus or copy a brief. The copy icon above it includes the whole open plan. A gold path shows what the next task can unlock across cities. Suggestions fill empty slots only when you accept them.</p>
    <h3>Grow the realm</h3><p>Finish a task for 1 renown and 10 gold, or 15 gold if planned. Every three first completions level up a city. Earn 15 bonus gold for a full plan completed in one turn. End a turn with something finished and every lit city sends tribute. Larger cities send more, and a realm with no dark cities sends half as much again. Each wonder you build raises the price of the next. Build all nine to reach a golden age.</p>
    <p>When a merged PR updates a matching Markdown ticket, the map carries over its checked steps. Completing that ticket through a PR gives credit once. A PR that also closes a separate GitHub issue can earn both rewards.</p>
    <h3>Send work to T3 Code</h3><p>Choose Draft in T3 on a task or use ⌘/Ctrl+K to search and ⌘/Ctrl+Enter to draft the first task. Choose an existing session or start a new one. In the message box, ⌘/Ctrl+Enter sends. Choose Repo cleanup in a city or a blank session to draft a cleanup with checks for the detected languages. Use Add repo checks on other drafts to include the same guidance. Review the instructions, provider, model and workspace. Start session sends the prompt to your agent. T3 can allow commands and file changes with full access. Open in T3 shows approvals, diffs and stop controls. Sending work earns no rewards.</p>
    <h3>Know where a project is going</h3><p>Each city shows whether its roadmap answers five questions: where it is going, what comes next, how you will know it worked, what can wait and which open work leads there. Meridian quotes the answers it finds. Only you can say whether the plan is compelling. Your verdict lasts ${FRESH_DAYS} days or until the headings change. Shape in T3 asks an agent to propose a direction. In Projects, Needs a roadmap lists the mapped projects still without one.</p>
    <h3>Keep work local</h3><p>Editing or completing a task in Meridian changes your game. It does not send work to T3 or update any source tracker.</p>
    <p class="subtle">N to add a task · / or ⌘ K to search · Enter to open a result · B to build · Enter on the map to press the turn button · Esc to return</p>
    ${button('close', 'Explore the map', 'gold')}`,
      'detail',
      'Field guide',
    ]
  }
  const imported = inventory.tasks.filter((t) => t.source === 'github').length
  const ambienceOn = game.ambience !== false
  const musicOn = game.music !== false
  return [
    'Settings',
    `${row(
      button('guide', i('book', 16) + 'How to play', 'secondary'),
      button('sound', i(game.sound ? 'sound' : 'mute', 16) + (game.sound ? 'Sound on' : 'Sound off'), 'secondary'),
      button(
        'music',
        i(musicOn ? 'sound' : 'mute', 16) + (musicOn ? 'Music on' : 'Music off'),
        'secondary',
        '',
        'Gentle regional and seasonal soundtrack when sound is on',
        game.sound ? '' : 'disabled',
      ),
      button(
        'ambience',
        i(ambienceOn ? 'sound' : 'mute', 16) + (ambienceOn ? 'Ambience on' : 'Ambience off'),
        'secondary',
        '',
        'Gentle breeze and harbor soundscape when sound is on',
        game.sound ? '' : 'disabled',
      ),
    )}
    ${watchHtml}
    <p>Meridian checks GitHub every five minutes while the launcher runs. A merged PR you authored or merged and each issue you close earn one reward apiece. The first check covers 24 hours. The watch only reads GitHub.</p>
    <h3>Project sources</h3>
    <p>${inventory.projects.length} local projects · ${inventory.tasks.length - imported} Markdown tickets · ${imported} GitHub issues from ${Object.keys(inventory.synced).length} repositories</p>
    <p>Rescan local checkouts or refresh open issues for mapped projects through the GitHub CLI. Other projects can refresh from their city. Imports are read-only and limited to the latest 100 open issues per repository.</p>
    <p>To find errands, Meridian runs read-only Git commands in your checkouts when you open the game, return to its window and every two minutes while it is in view. It never fetches, so it only knows what your last fetch or pull saw. It also reads each project’s roadmap. Copied briefs can include file names, branch names and lines from the roadmap.</p>
    ${busy ? '<p>Refreshing projects…</p>' : row(button('rescan', 'Rescan local', 'secondary'), button('sync-all', i('repeat', 16) + 'Refresh mapped issues', 'secondary'))}
    ${Object.entries(inventory.errors)
      .map(([k, v]) => `<p class="due">${esc(projectName(k))} · ${esc(v)}</p>`)
      .join('')}
    ${inventory.truncated.length ? `<p>Latest 100 only · ${esc(inventory.truncated.map(projectName).join(', '))}</p>` : ''}
    <h3>Local save</h3><p>Progress saves automatically on this computer. The default save folder is .private in the Meridian checkout. Downloads can contain private task notes.</p>
    ${row(button('export', i('download', 16) + 'Download save', 'gold'), button('csv', i('download', 16) + 'Export tasks CSV', 'secondary'))}`,
    'detail',
  ]
}
