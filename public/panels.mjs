// Pure HTML modal panels extracted from app.mjs so view templates stay easy to
// read, test, and evolve without bloating the application controller.

import * as G from './game.mjs'
import { canUndoLayout } from './layout.mjs'
import { destinations } from './destinations.mjs'
import { projectsSetup, issueStatus } from './setup.mjs'
import { icon as i, coin, gem } from './icons.mjs'
import { esc, button, ib } from './dom.mjs'
import { count, kinds } from './errands.mjs'
import { decree, decrees } from './decrees.mjs'
import { ageName, horizon } from './ages.mjs'
import { FRESH_DAYS } from './roadmap.mjs'
import { thumbnail } from './cities.mjs'
import { snapshot } from './visits.mjs'
import * as D from './dialogue.mjs'
import { advisorBar, aside, face, gallery, hall } from './cast.mjs'
import * as R from './realm.mjs'
import * as W from './wonders.mjs'

const empty = (text) => `<p class="blank">${esc(text)}</p>`
const row = (...cells) => `<div class="row">${cells.join('')}</div>`
const submit = (text) => `<button class="gold" type="submit">${text}</button>`
const field = (label, input) => `<label>${label}${input}</label>`
const form = (type, content, id = '') =>
  `<form data-form="${type}" data-id="${esc(id)}">${content}</form>`

function caravanNews(tribute, crest, projectName) {
  if (!tribute.worked)
    return '<p>No caravans came. They set out when a turn has something finished to celebrate.</p>'
  if (tribute.came) return '<p>The caravans already came today. They set out again tomorrow.</p>'
  return R.caravans(tribute, crest, projectName, esc)
}

export function councilPanel({ game, dawn, survey, offers, crest, projectName }) {
  const current = decree(game)
  const cards = R.decreeCards(offers, current?.id, button, esc)
  const locked = current && game.decree.earned !== G.earned(game).length
  const settle = row(button('undecided', dawn || !current ? 'Decide later' : 'Back to map', 'text'))
  const talk = game.chatter !== false && game.talk?.turn === game.turn && game.talk.lines
  const banner = talk
    ? hall(talk)
    : `<div class="storyBanner"><img src="art/council-hall.webp" alt="" draggable="false"></div>`
  if (dawn) {
    return [
      G.date(game),
      `${banner}
      ${survey ? caravanNews(dawn.tribute, crest, projectName) : ''}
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
    `${advisorBar('wren', D.pages.routes())}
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
    `<p>${swap ? 'Make room for “' + esc(tasks.get(id).title) + '”. The task you replace stays in your list.' : 'Choose up to three tasks. Each pays 5 extra gold the first time you complete it.'}</p>${rows}
    ${game.plan.length < 3 ? row(button('pick', i('plus', 16) + 'Choose a task', 'gold'), button('suggest', 'Fill open slots', 'secondary')) : ''}
    ${!swap && game.plan.length === 2 ? button('compare', i('map', 17) + 'Compare last slot', 'secondary') : ''}
    ${!swap ? row(button('tasks', 'All tasks', 'text'), button('close', 'Back to map', 'text')) : ''}`,
    '',
    'Turn ' + game.turn + ' · ' + game.plan.length + '/3',
  ]
}

export function regionPanel({ key, id, game, projectName, previews = {} }) {
  const pin = key === 'pin'
  const regions = G.maps.length
  const totalCities = regions * 6
  const counts = new Map(snapshot(game).projects.map((p) => [p.project, p.completions.length]))
  return [
    pin ? 'Place ' + projectName(id) : 'World atlas',
    (pin
      ? '<p>Choose a city to replace. Mapped projects trade places. All work stays in the project list.</p>'
      : row(button('layout', i('map', 16) + 'Suggest layout', 'gold'),
          canUndoLayout(game) ? button('layout-undo', 'Undo layout', 'secondary') : '') + destinations(previews)) +
      G.maps
        .map(
          (m, n) => `<div class="regionrow">
      ${button('travel', `${thumbnail(game, n, counts)}<span>${esc(m.name)}<small>${game.built.filter((k) => Math.floor(k / G.wonders.length) === n).length} of ${G.wonders.length} wonders</small></span>${i('right')}`, 'regioncard', n)}
      <div class="pinlist">${game.pins[n].map((pid, s) => button(pin ? 'move' : 'choose', pid ? esc(projectName(pid)) : 'Open slot', 'small', n * 6 + s)).join('')}</div></div>`,
        )
        .join('') +
      (pin ? '' : '<p>Select a region to travel or a name to replace the project at that site.</p>'),
    'detail',
    `${regions} ${regions === 1 ? 'region' : 'regions'} · ${totalCities} cities`,
  ]
}

export function chroniclePanel({ game, tasks, projectName, watchHtml, stageHtml = '' }) {
  return [
    'Chronicle',
    `${advisorBar('hartley', D.pages.chronicle(G.earned(game).length), `<div class="stats">${coin} ${game.gold} gold ${gem} ${G.earned(game).length} renown ${i('cities', 19)} ${game.built.length}/${G.totalWonders} wonders ${i('crown', 19)} ${ageName(G.ageOf(game))}</div>`)}
    ${watchHtml}
    ${stageHtml}
    ${G.earned(game).length ? button('history-growth', i('repeat', 17) + ' Watch your cities grow', 'secondary') : ''}
    ${
      game.history
        .map(
          (
            e,
          ) => `<div class="event">${i({ discovery: 'compass', embark: 'anchor', age: 'crown', ground: 'hammer', build: 'cities', commission: 'palette', focus: 'clock', turn: 'flag', campaign: 'map', renown: 'globe', dispatch: 'megaphone', decree: decrees[e.decree]?.icon, study: 'book', complete: kinds[e.errand]?.icon || 'check', repeat: 'check', reopen: 'repeat' }[e.kind] || 'star')}
      <div><small>Turn ${e.turn} · ${new Date(e.time).toLocaleDateString()} ${e.project ? ' · ' + esc(projectName(e.project)) : ''}${e.links?.length ? ' · ' + e.links.length + ' ticket' + (e.links.length === 1 ? '' : 's') : ''}</small>
      ${e.kind === 'discovery' ? button('explore', esc(e.title), 'text') : e.kind === 'campaign' ? button('triumph', esc(e.title), 'text', e.campaign) : /^https?:\/\//i.test(e.url || '') ? `<a href="${esc(e.url)}" target="_blank" rel="noreferrer">${esc(e.title)} ${i('out', 14)}</a>` : e.task && tasks.has(e.task) ? button('task', esc(e.title), 'text', e.task) : `<strong>${esc(e.title)}</strong>`}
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

// The architect's table. Each wonder is a sheet that turns from a drawing into
// a building as the work goes on.
export function buildPanel({ game }) {
  const road = horizon(game)
  const region = G.maps[game.region]
  const kinds = G.wonders.length
  const left = (view) => count(view.left, 'finished task') + ' to go'
  const sheet = (w, n) => {
    const idx = game.region * kinds + n
    const view = W.prospect(game, idx)
    const { state, rank, price } = view
    const next = rank ? 'Raise to ' + G.numeral(rank + 1) : 'Build'
    const ground = G.standing(game, game.region).get(idx)?.name
    const deed = {
      ready: () => button('site', `${rank ? next : 'Choose ground'} · ${price} ${coin}`, 'gold', idx),
      saving: () => button('site', `${next} · ${price} ${coin}`, 'secondary', idx, view.short + ' gold to go', 'disabled'),
      waiting: () => button('site', `${next} · ${price} ${coin}`, 'secondary', idx, '', 'disabled'),
      rising: () => W.courses(view.left),
      done: () => '',
    }[state]()
    const word = {
      ready: () => (rank ? 'It rises where it stands' : 'Ready to build'),
      saving: () => view.short + ' gold to go',
      waiting: () => 'After the ' + view.after,
      rising: () => left(view),
      done: () => 'Rises again in the ' + road.next,
    }[state]()
    const row = state === 'rising' ? G.COURSES - view.left : 0
    return `<article class="sheet region${game.region} ${rank || state === 'rising' ? 'inked' : 'draft'}">
      <div class="drawing">${W.portrait(idx, { rank: state === 'rising' ? rank : 1, rising: state === 'rising', row })}</div>
      <h2>${w.name}</h2>
      ${ground ? `<small>${rank ? 'Rank ' + G.numeral(rank) : 'Rising'}<span> · ${esc(ground)}</span></small>` : ''}
      <p>${w.effect}${rank > 1 ? ` <b>Pays ${rank} times over.</b>` : ''}</p>
      <div class="deed">${deed}<span class="${state}">${word}</span></div>
    </article>`
  }
  // One line for each region, so work far away is never out of sight.
  const ledger = G.maps.map((m, r) => {
    const all = G.wonders.map((_, n) => W.prospect(game, r * kinds + n))
    const rising = all.findIndex((v) => v.state === 'rising')
    const open = all.some((v) => v.state === 'ready')
    const saving = all.filter((v) => v.state === 'saving').map((v) => v.short)
    const news =
      rising >= 0
        ? G.wonders[rising].name + ' · ' + count(all[rising].left, 'task') + ' to go'
        : open
          ? 'Ready to build'
          : saving.length
            ? Math.min(...saving) + ' gold to go'
            : 'All standing'
    return button('table', `<strong>${esc(m.name)}</strong><small>${news}</small>`, open || rising >= 0 ? 'live' : '', r, '', `aria-pressed="${r === game.region}"`)
  })
  return [
    'Build wonders',
    `${advisorBar('ashlar', D.pages.build(D.few(G.COURSES)), `<div class="stats">${coin} ${game.gold} gold · ${game.built.length} of ${G.totalWonders} wonders</div>`)}
    ${road.ready ? R.ageRoad(road, button) : ''}
    <div class="ledger">${ledger.join('')}</div>
    <div class="drafting">${G.wonders.map(sheet).join('')}</div>
    ${road.age > 1 ? '<div class="storyBanner"><img src="art/golden-age.webp" alt="" draggable="false"></div>' : ''}
    ${road.ready ? '' : R.ageRoad(road, button)}
    <p class="subtle">Each day, a city’s first three tasks pay 10 gold, the next three pay 5 and the rest pay 2. A planned task pays 5 more, and finishing all three in one turn pays a bonus.</p>`,
    'wide',
    region.name + ' · ' + ageName(road.age),
  ]
}

// Look back once before moving on. Each age is a stretch of real work.
export function agePanel({ game }) {
  const age = G.ageOf(game)
  const [now, before] = game.history.filter((e) => e.kind === 'age')
  const span = (e) => !before || e.time > before.time
  const wins = G.earned(game).filter((e) => e.time <= now.time && span(e))
  const cities = new Set(wins.map((e) => e.project)).size
  const dawns = G.days(game, (e) => e.time <= now.time && span(e))
  return [
    'The ' + ageName(age) + ' begins',
    `<div class="storyBanner"><img src="art/golden-age.webp" alt="" draggable="false"></div>
    ${aside('hartley', `The ${ageName(age - 1)} is written down: ${count(wins.length, 'completion')} in ${count(cities, 'city', 'cities')} over ${count(dawns, 'city-day')}. I’ve left room for this one.`)}
    <p>All ${G.totalWonders} wonders can now rise to rank ${G.numeral(age)}, and each will add its bonus again.</p>
    ${row(button('build', i('hammer', 16) + 'See the wonders', 'gold'), button('close', 'Back to map', 'text'))}`,
    'detail',
    G.date(game),
  ]
}

export function turnPanelView({ game, tasks, light, survey, crest, projectName, taskList, short, posture = null }) {
  const { carry, gold, done, tribute } = G.report(game, tasks, light, posture)
  const misted = tribute.cities.filter((c) => c.stage === 'misted').length
  const besieged = tribute.cities.filter((c) => c.posture === 'besieged' || c.posture === 'raided').length
  const next = G.date({ turn: game.turn + 1 })
  const road = horizon(game)
  const lit = G.days(game, (e) => G.dayOf(e.time) === G.today())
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
         ? tribute.came
           ? '<p>The caravans already came today, so this turn brings no tribute. They set out again tomorrow.</p>'
           : `<p class="purse"><strong>+${tribute.gold}</strong> ${coin} tribute is on the road.${misted ? ` ${button('needs', count(misted, 'city', 'cities') + ' under mist', 'text')} will send nothing.` : ''}${besieged ? ` ${button('needs', count(besieged, 'city', 'cities') + ' under attack', 'text')} will hold tribute until defended.` : ''}</p>`
         : '<p>Finish one task or errand before you end the turn, and your lit cities will send tribute.</p>'
   }
   <p>${i('crown', 15)} ${count(lit, 'city-day')} today · ${road.ready ? `The ${road.next} is ${button('build', 'ready to begin', 'text')}` : `${road.days.count} of ${road.days.need} toward the ${road.next}`}.</p>
   <p>${carry.length ? carry.length + ' unfinished ' + (carry.length === 1 ? 'task carries' : 'tasks carry') + ' over. ' : ''}${taskList.some((t) => t.status === 'blocked') ? 'Blocked tasks stay in the backlog. ' : ''}Next up is ${next}.</p>
   ${form(
     'end',
     field(
       'Chronicle entry · optional',
       `<textarea name="note" rows="3" placeholder="What changed? What comes next?"></textarea>`,
     ) +
       `<div class="ghostwriter">${face('hartley')}${button('draft', 'Let Hartley write it', 'text')}</div>` +
       row(
         submit('Begin turn ' + (game.turn + 1) + ' ' + i('arrow', 17)),
         button('back', 'Keep working', 'text'),
       ),
   )}`,
    'detail',
    G.date(game),
  ]
}

export function settingsPanel({ key, game, inventory, busy, projectName, watchHtml, stageHtml = '', sources = '', setup = {} }) {
  if (key === 'guide') {
    return [
      'How to play',
      `
    <div class="storyBanner"><img src="art/golden-age.webp" alt="A Golden Age in Meridian" draggable="false"></div>
    ${row(button('prologue', i('scroll', 16) + 'Watch the opening', 'secondary'))}
    <h3>Keep the lamps lit</h3><p>Each city has a rhythm: weekly, monthly, quarterly or resting. Commit, merge or finish a task within it and the city stays lit. Past it the light fades, and at twice the rhythm the mist rolls in. Mist takes nothing from you. The city stops sending tribute, and its bounty grows until you return. Change a rhythm from the city’s panel, or let a project rest.</p>
    <h3>Run errands</h3><p>The round badges beside a city are chores Meridian found in its checkout: old uncommitted changes, unpushed commits, stale branches, forgotten stashes, repo detritus, merge conflicts, a missing remote or a branch that has fallen behind. There is nothing to tick. Do the work, come back to this window, and the errand pays when Git shows it is done. Draft for agent or Copy brief hands an errand to an agent with the evidence attached. Use Keep on branches, files or advisories you mean to leave alone, or Leave it be to put an errand aside. Restore kept items from Left alone in the city’s panel.</p>
    <h3>Defend your cities</h3><p>Unaddressed problems put real pressure on a settlement—without ever erasing levels or wonders you earned. Tracked junk, oversized blobs, lockfile drift and old stashes clutter the quay. Failing CI, failing CRAN checks, stale pull requests and unanswered bugs strain the walls and halve daily tribute. Dependency CVEs (from GitHub Dependabot and local OSV.dev lockfile checks) launch raids or full crimson sieges—and exposed secrets leave the treasury gate open. Besieged cities pause tribute until you patch them (or switch Peril to Cozy in Settings), and breaking a siege pays a hefty defense bounty.</p>
    <h3>Play well with others</h3><p>Sharing work with the wider world is encouraged and never required. Public repositories surface GitHub stars, external contributors, releases, community health and CRAN, PyPI, npm or crates.io downloads inside each city’s Harbor &amp; world standing card. Opt-in RSS feeds, Bluesky, Mastodon, Hacker News mentions and OpenAlex citations (configured in .private/portfolio.json) plus manual Log a dispatch entries celebrate milestones in the Chronicle.</p>
    <h3>Issue a decree</h3><p>Each turn the council offers three decrees. Yours changes what pays best until the turn ends, and you can swap it until your first completion.</p>
    <h3>Meet the council</h3><p>Six advisors keep the realm running while you work. Select a portrait to talk to one. Turn chatter off in Settings and they only speak when spoken to.</p>
    ${gallery()}
    <h3>Watch a city grow</h3><p>Every city starts as open land. Finish one task to pitch a camp. Three make a village with a square to visit, twelve a town, and twenty-four complete the landmark. Select a city’s picture to replay its history or use Chronicle to review the last 24 hours. Drag the timeline to see the work behind each change.</p>
    <h3>Knowledge</h3><p>Open Knowledge on the map to visit The Athenaeum. Start a personal study for writing or research, or connect a vault. Finish personal tasks here. Check off note tasks in their source and rescan to grow your estate.</p>
    <h3>Beyond the mist</h3><p>Open Explore to sail the Veiled Sea. Each first completion moves your ship one league. Pick a course, let your crew choose, or charter a ship with gold. Landfalls bring treasure and open new routes. When every shore is charted, sail again for richer treasure. Later voyages follow city-days.</p>
    <h3>Work on GitHub</h3><p>Every five minutes Meridian checks GitHub for PRs you authored or merged and issues you closed. Your activity grows cities and sails the ship even if the work was never on your turn plan. Chronicle links back to the evidence.</p>
    <h3>Know your backlog</h3><p>Open work comes from two places: the ticket files in each project’s .scratch folder and its open GitHub issues. A city’s panel says how many it has of each and where they were read. A ticket that is closed on a branch waits there until you merge it, and Meridian won’t suggest it again.</p>
    <h3>Visit your cities</h3><p>Select the land or skyline above any city name to step inside—from an open clearing and frontier campfire to a timber village, royal market square, grand capital, and twilight festival city. Use the Era lens to revisit past stages, switch viewpoints, or enter Focus Sanctuary with an ambient soundscape mixer. Tap residents, visiting advisors, the plaza notice board, errands on the quay, the harbor bell, the fountain, the bay water, or the harbor cat. Commission benches, lamps, swans, a lute player, or a lantern night in Craft, and save a framed PNG postcard at any time. Discovering islands in the Veiled Sea unlocks new lighting moods, weather, and harbor keepsakes.</p>
    <h3>Choose your cities</h3><p>Each city is a project. The number on its nameplate counts open tasks. Select the region name to travel or replace a city with another project. Drag to explore and scroll to zoom. Routes shows work waiting on another project. Use the Unlocks work filter in Tasks to find your next move.</p>
    <h3>Plan a turn</h3><p>Pick up to three tasks with the flag or plus controls. A turn lasts as long as you need. Use the first task’s buttons to focus or copy a brief. The copy icon above it includes the whole open plan. A gold path shows what the next task can unlock across cities. Suggestions fill empty slots only when you accept them.</p>
    <h3>Grow the realm</h3><p>Finish a task for 1 renown and up to 10 gold, plus 5 if planned. A city pays full gold for three tasks a day, half for the next three and 2 after that. Every three first completions level up a city. Earn 15 bonus gold for a full plan completed in one turn. End a turn with something finished and every lit city sends tribute, once a day. Larger cities send more, and a realm with no dark cities sends half as much again.</p>
    <h3>Build a wonder</h3><p>Choose a wonder, pick its ground on the map and break it. The next three tasks you finish, in any city, raise the walls, set the crown and unveil it. Its bonus starts then. Each region can raise one at a time. Press Escape to skip a ceremony.</p>
    <h3>Enter a new age</h3><p>Build all nine wonders, gather city-days and finish three deeds. A city earns one city-day whenever you finish something there, however much you finish. Then begin the Golden Age, and every wonder can rise another rank. Each age asks for more. Build wonders shows the road ahead.</p>
    <p>When a merged PR updates a matching Markdown ticket, the map carries over its checked steps. Completing that ticket through a PR gives credit once. A PR that also closes a separate GitHub issue can earn both rewards.</p>
    <h3>Send work to an agent</h3><p>Tasks marked Agent-ready can go straight to an agent. Send a scout first when the task still asks a question. It reads, reports and proposes a finish line, and Build from this turns its report into the next brief. Choose T3 Code, Claude Code, Codex or your own command in Sessions. Use Copy brief to work in another app. When you merge its PR, the task finishes here.</p>
    <p>Choose Draft for agent on a task or use ⌘/Ctrl+K to search and ⌘/Ctrl+Enter to draft the first task. Choose an existing session or start a new one. In the message box, ⌘/Ctrl+Enter sends. Choose Repo cleanup in a city or a blank session to draft a cleanup with checks for the detected languages. Use Add repo checks on other drafts to include the same guidance. Review the instructions, provider, model, effort and workspace. Start session sends the prompt to your agent. T3 can allow commands and file changes with full access. Open in T3 shows approvals, diffs and stop controls. Sending work earns no rewards.</p>
    <h3>Send the morning dispatch</h3><p>Open it from your turn panel, from Sessions or with M. It suggests a few builds, a scout or two and one task for you. Swap or remove anything, then send it all at once. It returns tomorrow.</p>
    <h3>Review what comes back</h3><p>When an agent returns, open the review desk. Tick what you have seen work and look at the marked places first. Open the pull request, ask for a second opinion or send it back with notes—or mark local work without a pull request complete right on the desk. Errands check Git live so you can complete verified work, keep remaining items or leave them be. Detach session stops watching the thread while leaving the task open.</p>
    <h3>Follow a campaign</h3><p>Open Tasks, then Campaigns, to see efforts with an order and an end. Follow one and its next step stays on the map. New tickets join only if you add them. When it ends, a pennant flies by its city.</p>
    <h3>Know where a project is going</h3><p>Each city shows whether its roadmap answers five questions: where it is going, what comes next, how you will know it worked, what can wait and which open work leads there. Meridian quotes the answers it finds. Only you can say whether the plan is compelling. Your verdict lasts ${FRESH_DAYS} days or until the headings change. Draft roadmap asks an agent to propose a direction. In Projects, Needs a roadmap lists the mapped projects still without one.</p>
    <h3>Keep work local</h3><p>Editing or completing a task in Meridian changes your game. It does not send work to an agent or update any source tracker.</p>
    <p class="subtle">N to add a task · / or ⌘/Ctrl+K to search · Enter to open a result · M for the morning dispatch · B to build · Enter on the map to press the turn button · Esc to return</p>
    ${button('close', 'Explore the map', 'gold')}`,
      'detail',
      'Field guide',
    ]
  }
  const imported = inventory.tasks.filter((t) => t.source === 'github').length
  const sections = {
    play: 'Gameplay and sound', projects: 'Projects and realms', agents: 'Agents',
    refresh: 'GitHub and refresh', saves: 'Saves and exports',
  }
  const current = Object.hasOwn(sections, setup.section) ? setup.section : 'play'
  const section = (id) => `<section class="setupSection" ${current === id ? '' : 'hidden'}><h2>${sections[id]}</h2>`
  const ambienceOn = game.ambience !== false
  const musicOn = game.music !== false
  return [
    'Settings',
    `<div role="navigation" class="setupNav" aria-label="Settings sections">${Object.entries(sections).map(([id, title]) =>
      button('settings-section', title, 'secondary', id, '', current === id ? 'aria-current="true"' : '')
    ).join('')}${button('guide', i('book', 16) + 'How to play', 'text')}</div>
    ${section('play')}
    <p>These preferences travel with your local save.</p>
    ${row(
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
      button(
        'chatter',
        i('sessions', 16) + (game.chatter !== false ? 'Chatter on' : 'Chatter off'),
        'secondary',
        '',
        'Whether the council speaks up on its own',
      ),
      button(
        'peril',
        i('shield', 16) + (game.peril === 'cozy' ? 'Peril: Cozy' : 'Peril: Standard'),
        'secondary',
        '',
        'Standard pauses tribute during raids and sieges; Cozy keeps visuals and bounties without reducing tribute',
      ),
    )}
    </section>
    ${section('projects')}${projectsSetup(game, inventory, { ...setup, busy })}</section>
    ${section('agents')}
    <p>Choose the default for new Sessions and Morning dispatch in this browser. Changing it leaves existing assignments alone and starts no session.</p>
    <div id="agentOptions" aria-live="polite">Checking destinations…</div>
    ${button('check-agents', 'Check destinations', 'secondary')}
    </section>
    ${section('refresh')}
    ${watchHtml}
    ${stageHtml}
    <details class="extras"><summary>What gets checked?</summary>
    <p>Meridian checks GitHub every five minutes while the launcher runs. A merged PR you authored or merged and each issue you close earn one reward apiece. The first check covers 24 hours. The watch only reads GitHub.</p>
    <p>Signals check Dependabot alerts, CI status, stale PRs and issues, local lockfiles via OSV.dev, and (for public repositories only) CRAN/PyPI/npm/crates.io stats. Private repository names are never sent to public registries. Configure optional blog RSS feeds, Bluesky, Mastodon or ORCID/DOIs under <code>"outreach"</code> in <code>.private/portfolio.json</code>.</p>
    </details>
    <h3>Project sources</h3>
    ${issueStatus(inventory, imported)}
    ${busy ? '<p>Refreshing projects…</p>' : row(button('rescan', 'Rescan local', 'secondary'), button('sync-all', i('repeat', 16) + 'Refresh mapped issues', 'secondary'))}
    <p>${inventory.tasks.length - imported} open tickets in .scratch folders and ${imported} open GitHub issues, from ${inventory.projects.length} local projects.</p>
    <p>Meridian reads .scratch every two minutes while it is in view. It uses the newest copy it finds in your folder or on the shared branch from your last fetch. Open GitHub issues for mapped projects you own refresh about once an hour, up to the newest 100 for each.</p>
    ${sources ? `<details class="extras"><summary>Open work by project</summary>${sources}</details>` : ''}
    <p>To find errands, Meridian runs read-only Git commands in your checkouts when you open the game, return to its window and every two minutes while it is in view. It never fetches, so it only knows what your last fetch or pull saw. It also reads each project’s roadmap. Copied briefs can include file names, branch names and lines from the roadmap.</p>
    ${inventory.truncated.length ? `<p>Latest 100 only · ${esc(inventory.truncated.map(projectName).join(', '))}</p>` : ''}
    </section>
    ${section('saves')}
    <h3>Local save</h3><p>Progress saves automatically on this computer. The default save folder is .private in the Meridian checkout. Downloads can contain private task notes.</p>
    ${row(button('export', i('download', 16) + 'Download save', 'gold'), button('csv', i('download', 16) + 'Export tasks CSV', 'secondary'))}</section>`,
    'detail',
  ]
}
