// Pure HTML modal panels extracted from app.mjs so view templates stay easy to
// read, test, and evolve without bloating the application controller.

import { batchDeskId, kindLabel } from './batches.mjs'
import * as G from './game.mjs'
import { canUndoLayout } from './layout.mjs'
import { destinations } from './destinations.mjs'
import { projectsSetup, issueStatus } from './setup.mjs'
import { icon as i, coin, gem } from './icons.mjs'
import { esc, button, empty, ib } from './dom.mjs'
import { kinds } from './errands.mjs'
import { count, dateOf, num, purse, stat, stats, leaves } from './say.mjs'
import { decree, decreeEarnedCount, decreeLocked, decrees, describeDecreeSummary } from './decrees.mjs'
import { activeDayRule, ageName, horizon } from './ages.mjs'
import { FRESH_DAYS } from './roadmap.mjs'
import { rules } from './rules.mjs'
import { thumbnail } from './cities.mjs'
import { snapshot } from './visits.mjs'
import * as D from './dialogue.mjs'
import { advisorBar, aside, gallery, hall } from './cast.mjs'
import { playReportEnabled, playReportSettingsView } from './play-report.mjs'
import * as R from './realm.mjs'
import { allRevealed } from './reveal.mjs'
import * as W from './wonders.mjs'
import { section as follySection } from './folly-view.mjs'

const row = (...cells) => `<div class="row">${cells.join('')}</div>`
const submit = (text) => `<button class="gold" type="submit">${text}</button>`
const field = (label, input) => `<label>${label}${input}</label>`
const form = (type, content, id = '') =>
  `<form data-form="${type}" data-id="${esc(id)}">${content}</form>`

export function councilPanel({ game, offers, freshDecreeHtml = '', standing = null }) {
  const current = decree(game)
  const cards = R.decreeCards(offers, current?.id, button, esc, {
    gold: game.gold,
    currentStake: current?.stake || 0,
  })
  const locked = decreeLocked(game, decreeEarnedCount(game, G.slotFor(game)))
  const summary = locked ? describeDecreeSummary(G.decreeSummary(game, G.slotFor(game), standing || {}), { open: true }) : null
  const settle = row(button('undecided', current ? 'Back to map' : 'Decide later', 'text'))
  const talk = game.chatter !== false && game.talk?.turn === game.turn && game.talk.lines
  const banner = talk
    ? hall(talk)
    : `<div class="storyBanner"><img src="art/council-hall.webp" alt="" draggable="false"></div>`
  return [
    'The council meets',
    `${banner}
    ${
      locked
        ? `<p>${esc(current.name)} stands until the day ends. ${esc(current.rule)} <strong>Catch:</strong> ${esc(current.catch)}</p>${summary ? `<p class="subtle">${esc(summary.line)}${summary.netText ? ' · ' + esc(summary.netText) : ''}</p>` : ''}${row(button('close', 'Back to map', 'gold'))}`
        : `<p>${
            current
              ? `${esc(current.name)} is in force.${current.stake ? ` ${current.stake} gold staked — switching before finishing anything refunds it.` : ' You can change it until you finish something.'}`
              : 'A decree lasts one day and changes what your work is worth from the moment you choose it. Every decree pairs a bonus with a catch.'
          }</p>${cards}${freshDecreeHtml}${settle}`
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

export function planPanel({ key, id, game, tasks, taskList, crest, projectName, statuses, limit = 3, fourthSlotHtml = '' }) {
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
    `<p>${swap ? 'Make room for “' + esc(tasks.get(id).title) + '”. The task you replace stays in your list.' : `Choose up to ${limit === 4 ? 'four' : 'three'} tasks. Each pays 5 extra gold the first time you complete it.`}</p>${rows}
    ${game.plan.length < limit ? row(button('pick', i('plus', 16) + 'Choose a task', 'gold'), button('suggest', 'Fill open slots', 'secondary')) : ''}
    ${!swap ? fourthSlotHtml : ''}
    ${!swap && game.plan.length === 2 ? button('compare', i('map', 17) + 'Compare last slot', 'secondary') : ''}
    ${!swap ? row(button('tasks', 'All tasks', 'text'), button('close', 'Back to map', 'text')) : ''}`,
    '',
    'Turn ' + game.turn + ' · ' + game.plan.length + '/' + limit,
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

const outcomeWords = ({ verdict, outcome: { result } }) => {
  const problem = verdict === 'problem'
  if (result === 'held') return problem ? 'The problem was real' : 'Held up'
  if (result === 'wrong') return problem ? 'No problem after all' : 'Needed a repair'
  return problem ? 'Can’t tell if it was real' : 'Can’t tell if it held up'
}

// How safe it was to leave work unjudged. A share of a handful says little, so
// it waits for more.
const ENOUGH = 10
export function repairRatesView({ light, random }) {
  const say = ({ total, repaired }, none) =>
    total
      ? `<strong>${repaired} of ${total}</strong> needed a repair${total < ENOUGH ? '. Too few for a rate yet.' : `, or ${Math.round((repaired / total) * 100)}%.`}`
      : none
  return `<div class="watchBox repairRates"><h3>${i('scroll', 17)} How often work needed a repair</h3>
 <p>Light accepts: ${say(light, 'none checked yet.')}</p>
 <p>Random picks: ${say(random, 'none settled yet.')}</p>
 <p class="subtle">Meridian looks at each for three days. A light accept counts once the daily agent has sorted it and the work after it. A random pick is the third batch the desk offers in a day.</p></div>`
}

export function chroniclePanel({ game, tasks, projectName, watchHtml, stageHtml = '', advisorBtn = '', rates = null }) {
  // Only the player's own work appears here. A teammate's change never does.
  const became = new Map(
    Object.values(game.verdicts?.days || {}).flat().filter((v) => v.outcome && !v.teammate).map((v) => [v.id, { words: outcomeWords(v), gold: v.outcome.gold }]),
  )
  // The verdict's own row shows what it paid later, since its gold is the first part.
  const later = ({ words, gold }) => words + (gold ? ` · +${num(gold)} gold` : '')
  const batchByPr = new Map()
  for (const b of game.batches || []) {
    for (const pr of b.prs || []) {
      if (pr.url) batchByPr.set(pr.url, b)
      if (b.host === 'github' && b.repo) batchByPr.set(`gh:${b.repo.toLowerCase()}#${pr.number}`, b)
      if (b.host === 'azure' && b.repo)
        batchByPr.set(`azure:${b.repo.toLowerCase().split('/').slice(0, 2).join('/')}#${pr.number}`, b)
    }
  }
  const batchStatus = (b) => {
    const status =
      b.status === 'light_accept'
        ? 'Light accept'
        : b.status === 'judged'
          ? b.verdict === 'problem'
            ? 'Found a problem'
            : 'Accepted'
          : 'Waiting on review desk'
    const kind = kindLabel(b.kind)
    const repair = b.repairOf
      ? b.repairOf.disputed
        ? 'Repair link disputed'
        : 'Linked repair'
      : ''
    return [status, became.get(b.id)?.words, kind, repair].filter(Boolean).join(' · ')
  }
  // What the player came back to read goes above what Meridian last checked.
  const looksBack = [
    game.rise.was && button('report', i('sun', 17) + ' Read the last report', 'secondary'),
    G.earned(game).length && button('history-growth', i('repeat', 17) + ' Watch your cities grow', 'secondary'),
    advisorBtn,
  ].filter(Boolean).join('')
  return [
    'Chronicle',
    `${advisorBar('hartley', D.pages.chronicle(G.earned(game).length), stats(stat(coin, num(game.gold) + ' gold'), stat(gem, num(G.earned(game).length) + ' renown'), stat(i('cities', 19), game.built.length + '/' + G.totalWonders + ' wonders'), stat(i('crown', 19), ageName(G.ageOf(game)))))}
    ${looksBack ? row(looksBack) : ''}
    ${watchHtml}
    ${rates && game.batches?.length ? repairRatesView(rates) : ''}
    ${stageHtml}
    ${
      game.history
        .map((e) => {
          const batch = e.origin === 'pr' ? batchByPr.get(e.url) || batchByPr.get(String(e.task || '').toLowerCase()) : null
          return `<div class="event">${i({ discovery: 'compass', embark: 'anchor', age: 'crown', ground: 'hammer', build: 'cities', commission: 'palette', district: 'cities', folly: 'sparkle', focus: 'clock', turn: 'flag', late: 'clock', campaign: 'map', renown: 'globe', dispatch: 'megaphone', decree: decrees[e.decree]?.icon, study: 'book', breakthrough: 'flask', unlock_buy: 'sparkle', verdict: 'scroll', complete: kinds[e.errand]?.icon || 'check', repeat: 'check', reopen: 'repeat' }[e.kind] || 'star')}
      <div><small>${e.turn ? 'Turn ' + e.turn : 'Before the first turn'} · ${dateOf(e.day || e.time)}${e.project ? ' · ' + esc(projectName(e.project)) : ''}${e.links?.length ? ' · ' + count(e.links.length, 'ticket') : ''}${batch ? ' · ' + esc(batchStatus(batch)) : became.has(e.batch) ? ' · ' + esc(later(became.get(e.batch))) : ''}</small>
      ${e.kind === 'discovery' ? button('explore', esc(e.title), 'text') : e.kind === 'campaign' ? button('triumph', esc(e.title), 'text', e.campaign) : e.kind === 'breakthrough' && e.breakthrough ? button('breakthrough-story', esc('Breakthrough · ' + e.title), 'text', e.breakthrough) : /^https?:\/\//i.test(e.url || '') ? `<a href="${esc(e.url)}" target="_blank" rel="noreferrer">${esc(e.title)}${leaves(14)}</a>` : e.task && tasks.has(e.task) ? button('task', esc(e.title), 'text', e.task) : `<strong>${esc(e.title)}</strong>`}
      ${batch ? ' ' + button('desk', batch.status === 'open' ? 'Judge batch' : 'Open batch', 'text', batchDeskId(batch.id)) : ''}
      ${e.note ? `<p>${esc(e.note)}</p>` : ''}</div>
      ${e.gold || e.returned ? `<b>${purse(e.gold || e.returned, { sign: true })}</b>` : ''}</div>`
        })
        .join('') || empty('Your chronicle begins when you finish a task or build a wonder.')
    }
      ${row(
        G.closedDay(game) || G.closable(game) ? button('review', G.closedDay(game) ? 'Day closed' : 'Close the day', 'gold') : '',
        playReportEnabled(game) ? button('settings', i('scroll', 16) + 'Weekly play report', 'secondary', 'saves') : '',
        button('export', i('download', 16) + 'Download save', 'secondary'),
      )}`,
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
      ready: () => button('site', `<span>${rank ? next : 'Choose ground'} · ${purse(price)}</span>`, 'gold', idx),
      saving: () => button('site', `<span>${next} · ${purse(price)}</span>`, 'secondary', idx, num(view.short) + ' gold to go', 'disabled'),
      waiting: () => button('site', `<span>${next} · ${purse(price)}</span>`, 'secondary', idx, '', 'disabled'),
      paused: () => button('site', `<span>${next} · ${purse(price)}</span>`, 'secondary', idx, 'Wonder building pauses under Hold the Walls', 'disabled'),
      rising: () => W.courses(view.left),
      done: () => '',
    }[state]()
    const word = {
      ready: () => (rank ? 'It rises where it stands' : 'Ready to build'),
      saving: () => num(view.short) + ' gold to go',
      waiting: () => 'After the ' + view.after,
      paused: () => 'Paused today under Hold the Walls',
      rising: () => (view.paused ? left(view) + ' · paused under Hold the Walls' : left(view)),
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
    const risingList = all.map((v, n) => ({ v, n })).filter(({ v }) => v.state === 'rising')
    const open = all.some((v) => v.state === 'ready')
    const paused = all.some((v) => v.state === 'paused')
    const saving = all.filter((v) => v.state === 'saving').map((v) => v.short)
    const news =
      risingList.length > 1
        ? `${risingList.length} rising${risingList[0].v.paused ? ' · paused' : ''}`
        : risingList.length === 1
          ? G.wonders[risingList[0].n].name + ' · ' + count(risingList[0].v.left, 'task') + ' to go' + (risingList[0].v.paused ? ' · paused' : '')
          : open
            ? 'Ready to build'
            : paused
              ? 'Paused today'
              : saving.length
                ? num(Math.min(...saving)) + ' gold to go'
                : 'All standing'
    return button('table', `<strong>${esc(m.name)}</strong><small>${news}</small>`, open || risingList.length ? 'live' : '', r, '', `aria-pressed="${r === game.region}"`)
  })
  return [
    'Build wonders',
    `${advisorBar('ashlar', D.pages.build(D.few(G.COURSES)), stats(stat(coin, num(game.gold) + ' gold'), stat(i('cities', 19), game.built.length + '/' + G.totalWonders + ' wonders')))}
    ${road.ready ? R.ageRoad(road, button) : ''}
    <div class="ledger">${ledger.join('')}</div>
    <div class="drafting">${G.wonders.map(sheet).join('')}</div>
    ${follySection(game)}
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
  const dawns = G.activeDays(game, (e) => e.time <= now.time && span(e))
  return [
    'The ' + ageName(age) + ' begins',
    `<div class="storyBanner"><img src="art/golden-age.webp" alt="" draggable="false"></div>
    ${aside('hartley', `The ${ageName(age - 1)} is written down: ${count(wins.length, 'completion')} in ${count(cities, 'city', 'cities')} over ${count(dawns, 'active day')}. I’ve left room for this one.`)}
    <p>All ${G.totalWonders} wonders can now rise to rank ${G.numeral(age)}, and each will add its bonus again.</p>
    ${row(button('build', i('hammer', 16) + 'See the wonders', 'gold'), button('close', 'Back to map', 'text'))}`,
    'detail',
    G.date(game),
  ]
}

export function settingsPanel({ key, game, inventory, busy, projectName, watchHtml, stageHtml = '', sources = '', storyPacksHtml = '', setup = {} }) {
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
    <h3>Issue a decree</h3><p>Each day the council offers three decrees suited to today’s board, including the one with the best estimated return (and Hear the Court when enough batches are waiting). Every decree pairs a bonus with a catch and shows an estimate on its card. Yours counts from the moment you choose it until the day ends. You can swap it until you finish something or record a verdict (switching off The Fox’s Wager before earning anything refunds its 20-gold stake), and both Close the day and the morning report show what it earned and what it gave up.</p>
    <h3>Close the day</h3><p>When your plan is done, or after 5 p.m. once you have finished something, the gold button offers to close the day. The caravans arrive, Hartley writes the entry and the season turns. It’s optional. A day left open settles itself at 4 a.m. for the same gold, and anything you finish after closing still counts for that day.</p>
    <h3>Meet the council</h3><p>Six advisors keep the realm running while you work. Select a portrait to talk to one. Turn chatter off in Settings and they only speak when spoken to.</p>
    ${gallery()}
    <h3>Watch a city grow</h3><p>Every city starts as open land. Finish one task to pitch a camp. Three make a village with a square to visit, twelve a town, and twenty-four complete the landmark. Select a city’s picture to replay its history or use Chronicle to review the last 24 hours. Drag the timeline to see the work behind each change.</p>
    <h3>Knowledge</h3><p>Open Knowledge on the map to visit The Athenaeum. Start a personal study for writing or research, or connect a vault. Finish personal tasks here. Check off note tasks in their source and rescan to grow your estate.</p>
    <h3>Beyond the mist</h3><p>Open Explore to sail the Veiled Sea. Each first completion moves your ship one league. Pick a course, let your crew choose, or charter a ship with gold. Landfalls bring treasure and open new routes. When every shore is charted, sail again for richer treasure. Later voyages follow city-days.</p>
    <h3>Work where your code is hosted</h3><p>Every five minutes Meridian checks GitHub for PRs you authored or merged and issues you closed, and Azure DevOps for pull requests you wrote or completed and completed work items. If a merged pull request already paid for a linked work item, it will not pay a second time. Your activity grows cities and sails the ship even if the work was never on your turn plan. Chronicle links back to the evidence.</p>
    <h3>Know your backlog</h3><p>Open work comes from each project’s .scratch folder, its open GitHub issues, and its assigned Azure DevOps work items. For Azure DevOps projects, Team work items also offers unassigned work items from teams you choose without changing anything in Azure DevOps. A city’s panel says how many it has of each and where they were read. A ticket that is closed on a branch waits there until you merge it, and Meridian won’t suggest it again.</p>
    <h3>Visit your cities</h3><p>Select the land or skyline above any city name to step inside—from an open clearing and frontier campfire to a timber village, royal market square, grand capital, and twilight festival city. Use the Era lens to revisit past stages, switch viewpoints, or enter Focus Sanctuary with an ambient soundscape mixer. Tap residents, visiting advisors, the plaza notice board, errands on the quay, the harbor bell, the fountain, the bay water, or the harbor cat. Commission benches, lamps, swans, a lute player, or a lantern night in Craft, and save a framed PNG postcard at any time. Discovering islands in the Veiled Sea unlocks new lighting moods, weather, and harbor keepsakes.</p>
    <h3>Choose your cities</h3><p>Each city is a project. The number on its nameplate counts open tasks. Select the region name to travel or replace a city with another project. Drag to explore and scroll to zoom. Routes shows work waiting on another project. Use the Unlocks work filter in Tasks to find your next move.</p>
    <h3>Start the day</h3><p>The gold button always names the next step. On a new day it opens the morning report, then the council, then your plan. Skip any of them. The turn panel keeps the report for the rest of the day, and Chronicle keeps the last one. A turn is one real day, from 4 a.m. to 4 a.m., and it settles itself. Whatever you don’t finish carries over. Days without work cost nothing.</p>
    <h3>Plan a turn</h3><p>Pick up to three tasks with the flag or plus controls. Use the first task’s buttons to focus or copy a brief. The copy icon above it includes the whole open plan. A gold path shows what the next task can unlock across cities. Suggestions fill empty slots only when you accept them.</p>
    <h3>Grow the realm</h3><p>Finish a task for 1 renown and up to 10 gold, plus 5 if planned. A city pays full gold for three tasks a day, half for the next three and 2 after that. Every three first completions level up a city. Earn 15 bonus gold for a full plan completed in one day. Finish something and every lit city sends tribute when the day ends. If GitHub reports work late, it joins the day it happened and you get the difference. Larger cities send more, and a realm with no dark cities sends half as much again.</p>
    <h3>Build a wonder</h3><p>Choose a wonder, pick its ground on the map and break it. The next three tasks you finish, in any city, raise the walls, set the crown and unveil it. Its bonus starts then. Each region can raise one at a time (or two after Blast Furnace). Press Escape to skip a ceremony.</p>
    <h3>Raise a folly</h3><p>Once your first wonder stands, Build wonders also offers five follies. They pay nothing and look grand. Pick a spot on the map in any region, pay and it rises at once. If you can’t afford one yet, lay its footing for a usual day’s gold. That counts toward the price and keeps it from rising. Select a folly on the map to move it or put it away, for free.</p>
    <h3>Learn through breakthroughs</h3><p>Open the Hall of Breakthroughs (or press K) to pick one breakthrough from the history of science. Real working days and verdicts that hold up carry it forward — about four working days each, however many projects you run — and each has a Spark that jumps it a third of the way once. Gold never buys breakthrough progress, and missed days cost nothing. Finishing one unveils its painting, one-minute story, sources and a new choice in Meridian; the next morning brings one optional question for a little extra progress. Groups can add private story packs in .private/story-packs/.</p>
    <h3>Enter a new age</h3><p>Build all nine wonders, gather ${G.DAYS_PER_AGE} active days and finish three deeds. ${activeDayRule} Then begin the Golden Age, and every wonder can rise another rank. Build wonders shows the road ahead.</p>
    <p>When a merged PR updates a matching Markdown ticket, the map carries over its checked steps. Completing that ticket through a PR gives credit once. A PR that also closes a separate GitHub issue can earn both rewards.</p>
    <h3>Send work to an agent</h3><p>Tasks marked Agent-ready can go straight to an agent. Send a scout first when the task still asks a question. It reads, reports and proposes a finish line, and Build from this turns its report into the next brief. Choose T3 Code, Claude Code, Codex or your own command in Sessions. Use Copy brief to work in another app. When you merge its PR, the task finishes here.</p>
    <p>Choose Draft for agent on a task or use ⌘/Ctrl+K to search and ⌘/Ctrl+Enter to draft the first task. Choose an existing session or start a new one. In the message box, ⌘/Ctrl+Enter sends. Choose Repo cleanup in a city or a blank session to draft a cleanup with checks for the detected languages. Use Add repo checks on other drafts to include the same guidance. Review the instructions, provider, model, effort and workspace. Start session sends the prompt to your agent. T3 can allow commands and file changes with full access. Open in T3 shows approvals, diffs and stop controls. Sending work earns no rewards.</p>
    <h3>Send the morning dispatch</h3><p>Open it from your morning plan, from your turn panel, from Sessions or with M. It suggests a few builds, a scout or two and one task for you, and leaves your planned tasks to you. Swap or remove anything, then send it all at once. It returns tomorrow.</p>
    <h3>Review what comes back</h3><p>When an agent returns or pull requests merge, open the review desk. Answer the short prompt before reading the report, tick what you have seen work and look at the marked places first. One verdict makes the day count and three is enough; Accept and Found a problem pay the same small amount, and Found a problem drafts a Follow-up task with a finish line. On the third morning, the morning report says whether you were right. A verdict that held up then pays about a third of your usual day, and never less than ${rules.verdictHeld} gold. An accept held up if nothing had to repair the work, and a problem was real if its Follow-up was finished. Dispute a repair you don’t agree with. If the daily agent is off, the report asks you. Disputes and answers rest on your word, so they pay ${rules.verdictHeld}. A wrong verdict takes nothing back. When none of your own work is waiting, a teammate’s merged change from a shared project can count for the day while staying private on your computer. Errands check Git live so you can complete verified work, keep remaining items or leave them be. Detach session stops watching the thread while leaving the task open.</p>
    <h3>Follow a campaign</h3><p>Open Tasks, then Campaigns, to see efforts with an order and an end. Follow one and its next step stays on the map. New tickets join only if you add them. When it ends, a pennant flies by its city.</p>
    <h3>Know where a project is going</h3><p>Each city shows whether its roadmap answers five questions: where it is going, what comes next, how you will know it worked, what can wait and which open work leads there. Meridian quotes the answers it finds. Only you can say whether the plan is compelling. Your verdict lasts ${FRESH_DAYS} days or until the headings change. Draft roadmap asks an agent to propose a direction. In Projects, Needs a roadmap lists the mapped projects still without one.</p>
    <h3>Keep work local</h3><p>Editing or completing a task in Meridian changes your game. It does not send work to an agent or update any source tracker. Turn on Weekly play report in Settings → Saves and exports if you want private local counts of days worked, mornings finished, decrees, verdicts and opened screens—nothing is ever sent anywhere, and turning it off deletes the counts.</p>
    <p class="subtle">N to add a task · / or ⌘/Ctrl+K to search · Enter to open a result · M for the morning dispatch · B to build · K for breakthroughs · Enter on the map to press the turn button · Esc to return</p>
    ${button('close', 'Explore the map', 'gold')}`,
      'detail',
      'Field guide',
    ]
  }
  const imported = inventory.tasks.filter((t) => t.source === 'github').length
  const azureImported = inventory.tasks.filter((t) => t.source === 'azure').length
  const hasAzure = inventory.projects.some((p) => p.host?.kind === 'azure' && p.host?.work)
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
      button(
        'reveal-all',
        i('eye', 16) + (allRevealed(game) ? 'Everything shown' : 'Show everything'),
        'secondary',
        '',
        allRevealed(game)
          ? 'Every destination and map control is visible'
          : 'Reveal every destination, HUD control, and map city immediately',
        allRevealed(game) ? 'aria-pressed="true" disabled' : 'aria-pressed="false"',
      ),
    )}
    ${storyPacksHtml}
    </section>
    ${section('projects')}${projectsSetup(game, inventory, { ...setup, busy })}</section>
    ${section('agents')}
    <p>Choose the default for new Sessions and Morning dispatch in this browser. Changing it leaves existing assignments alone and starts no session.</p>
    <div id="agentOptions" aria-live="polite">Checking destinations…</div>
    ${button('check-agents', 'Check destinations', 'secondary')}
    <div id="draftOptions"></div>
    <div id="dailyAgentOptions" aria-live="polite"></div>
    <div id="advisorOptions" aria-live="polite"></div>
    </section>
    ${section('refresh')}
    ${watchHtml}
    ${stageHtml}
    <details class="extras"><summary>What gets checked?</summary>
    <p>Meridian checks GitHub every five minutes while the launcher runs. A merged PR you authored or merged and each issue you close earn one reward apiece. The first check covers 24 hours. Projects on Azure DevOps are checked at the same time through the Azure command-line tool: completed pull requests you wrote or completed and completed work items earn rewards, without paying twice when a merged pull request already paid for a linked work item. The watch only reads.</p>
    <p>Signals check Dependabot alerts, CI status, stale PRs and issues, local lockfiles via OSV.dev, and (for public repositories only) CRAN/PyPI/npm/crates.io stats. Private repository names are never sent to public registries. Configure optional blog RSS feeds, Bluesky, Mastodon or ORCID/DOIs under <code>"outreach"</code> in <code>.private/portfolio.json</code>.</p>
    </details>
    <h3>Project sources</h3>
    ${issueStatus(inventory, imported, azureImported)}
    ${busy ? '<p>Refreshing projects…</p>' : row(button('rescan', 'Rescan local', 'secondary'), button('sync-all', i('repeat', 16) + (hasAzure ? 'Refresh mapped work' : 'Refresh mapped issues'), 'secondary'), hasAzure ? button('azure-teams', 'Team work items', 'secondary') : '')}
    <p>${inventory.tasks.length - imported - azureImported} open tickets in .scratch folders${hasAzure ? `, ${imported} open GitHub issues and ${azureImported} open Azure DevOps work items` : ` and ${imported} open GitHub issues`}, from ${inventory.projects.length} local projects.</p>
    <p>Meridian reads .scratch every two minutes while it is in view. It uses the newest copy it finds in your folder or on the shared branch from your last fetch. Open GitHub issues for mapped projects you own${hasAzure ? ' and Azure DevOps work items' : ''} refresh about once an hour, up to the first 100 for each.</p>
    ${sources ? `<details class="extras"><summary>Open work by project</summary>${sources}</details>` : ''}
    <p>To find errands, Meridian runs read-only Git commands in your checkouts when you open the game, return to its window and every two minutes while it is in view. It never fetches, so it only knows what your last fetch or pull saw. It also reads each project’s roadmap. Copied briefs can include file names, branch names and lines from the roadmap.</p>
    ${inventory.truncated.length ? `<p>Latest 100 only · ${esc(inventory.truncated.map(projectName).join(', '))}</p>` : ''}
    </section>
    ${section('saves')}
    <h3>Local save</h3><p>Progress saves automatically on this computer. The default save folder is .private in the Meridian checkout. Downloads can contain private task notes.</p>
    ${row(button('export', i('download', 16) + 'Download save', 'gold'), button('csv', i('download', 16) + 'Export tasks CSV', 'secondary'))}
    ${playReportSettingsView(game, { week: setup.playReportWeek, format: setup.playReportFormat, today: setup.playReportToday })}</section>`,
    'detail',
  ]
}
