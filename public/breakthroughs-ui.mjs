// Pure HTML views for Meridian's Hall of Breakthroughs, unveiling story folio,
// map HUD ribbon, and next-morning check card (#76, #96, #97, #98, #99).

import { button, empty, esc } from './dom.mjs'
import { icon as i } from './icons.mjs'
import { num, purse, stat, stats, leaves } from './say.mjs'
import { advisorBar, aside } from './cast.mjs'
import * as D from './dialogue.mjs'
import { catalog, LIVE_UNLOCKS, shuffledChoices } from './breakthroughs.mjs'
import {
  activeEntry,
  availableBreakthroughs,
  breakthroughSetProgress,
  daysRemainingText,
  DEED_SET_NEED,
  isCompleted,
  pendingQuestion,
  progressFraction,
  progressOf,
  unseenCompletions,
} from './breakthrough-rules.mjs'
import { ageOf } from './game.mjs'

const LETTERS = ['A', 'B', 'C', 'D', 'E']

const UNLOCK_ACTION = {
  fresh_decrees: { act: 'council', label: 'Visit the council' },
  fourth_plan_slot: { act: 'edit-plan', label: 'Open turn plan' },
  extra_dispatch_build: { act: 'morning', label: 'Open Morning dispatch' },
  swap_batch: { act: 'desk', label: 'Open review desk' },
  preview_tomorrow_decrees: { act: 'review', label: 'Open Close the day' },
  two_wonders_region: { act: 'build', label: 'Open Build wonders' },
}

function safeHttps(url) {
  if (typeof url !== 'string') return ''
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname ? parsed.href : ''
  } catch {
    return ''
  }
}

export function eraThemeKey(entry) {
  if (!entry) return 'bt-golden'
  if (entry.isPack) return 'bt-golden'
  return 'bt-' + (entry.ageId || 'golden')
}

// Map HUD pill showing the active breakthrough (or unveiling / morning check).
export function breakthroughHud(game, { cat = catalog, day = '' } = {}) {
  const unseen = unseenCompletions(game, cat)
  if (unseen.length) {
    const next = unseen[0]
    return button(
      'breakthrough-story',
      `<span class="btThumb"><img src="${esc(next.art)}" alt="" draggable="false"></span><span class="milestone">${esc(next.title)}<small>Breakthrough ready · Read story</small></span>${i('sparkle', 17)}`,
      'resource craft btHud ready',
      next.id,
      `Breakthrough complete: ${next.title}. Open to read its story.`,
      'data-key="res-breakthrough"',
    )
  }
  const active = activeEntry(game, cat)
  const quiz = day ? pendingQuestion(game, day, cat) : null
  if (active) {
    const prog = progressOf(game, active.id)
    const pct = Math.round(progressFraction(prog) * 100)
    const left = daysRemainingText(prog)
    return button(
      'breakthroughs',
      `<span class="btThumb"><img src="${esc(active.art)}" alt="" draggable="false"></span><span class="milestone">${esc(active.title)}<small>${esc(quiz ? 'Morning check · ' + left : left)}</small><span class="btMiniBar" aria-hidden="true"><b style="width:${pct}%"></b></span></span>`,
      'resource craft btHud underway' + (quiz ? ' hasCheck' : ''),
      '',
      `Active breakthrough: ${active.title} · ${left}`,
      'data-key="res-breakthrough"',
    )
  }
  if (quiz) {
    return button(
      'breakthroughs',
      `${i('flask', 19)} <span class="milestone">Morning check<small>${esc(quiz.entry.title)}</small></span>`,
      'resource craft btHud hasCheck',
      '',
      `Optional morning question about ${quiz.entry.title}`,
      'data-key="res-breakthrough"',
    )
  }
  const { totalCompleted } = breakthroughSetProgress(game, cat)
  const sub = totalCompleted ? `${totalCompleted} finished · Choose next` : 'Choose one to pursue'
  return button(
    'breakthroughs',
    `${i('flask', 19)} <span class="milestone">Breakthroughs<small>${esc(sub)}</small></span>`,
    'resource craft btHud',
    '',
    'Open the Hall of Breakthroughs · ' + sub,
    'data-key="res-breakthrough"',
  )
}

// Optional next-morning check card (shared by Morning Report, Hall, and Story page).
export function quizCard(entry, { answered = null, compact = false } = {}) {
  if (!entry?.question) return ''
  const { items } = shuffledChoices(entry)
  const header = `<div class="btQuizHead">
    <img class="btQuizThumb" src="${esc(entry.art)}" alt="" draggable="false">
    <div>
      <small>Next-morning check · Optional · ${esc(entry.title)}</small>
      <h3>${esc(entry.question.prompt)}</h3>
    </div>
  </div>`
  if (answered) {
    const rightText = entry.question.choices[entry.question.answer] || ''
    const verdict = answered.correct
      ? `<p class="btQuizResult ok" role="status">${i('check', 16)}<strong>Correct!</strong> ${answered.banked ? 'Extra progress held ready for your next breakthrough.' : 'Added a little extra progress to your active breakthrough.'}</p>`
      : `<p class="btQuizResult gentle" role="status">${i('info', 16)}<strong>Not quite — and it costs nothing.</strong> The answer is: <em>${esc(rightText)}</em></p>`
    return `<section class="btQuiz ${compact ? 'compact' : ''}" data-key="bt-quiz-${esc(entry.id)}" aria-label="Next-morning check">
      ${header}
      ${verdict}
      <p class="btQuizExplain">${esc(entry.question.explanation)}</p>
      <div class="row">${button('breakthrough-story', i('book', 15) + 'Re-read story', 'text', entry.id)}</div>
    </section>`
  }
  const choices = items
    .map(
      (item, pos) =>
        `<button type="button" class="btChoice" data-act="bt-answer" data-id="${esc(entry.id)}|${item.index}"><span class="btLetter">${LETTERS[pos]}</span><span>${esc(item.text)}</span></button>`,
    )
    .join('')
  return `<section class="btQuiz ${compact ? 'compact' : ''}" data-key="bt-quiz-${esc(entry.id)}" aria-label="Next-morning check">
    ${header}
    <p class="btQuizHint">Right answer adds a little extra progress. A wrong guess shows the answer and costs nothing.</p>
    <div class="btChoices" role="group" aria-label="Answer choices">${choices}</div>
    <div class="row">${button('bt-skip-quiz', 'Skip for now', 'text', entry.id)}${button('breakthrough-story', 'Re-read story', 'text', entry.id)}</div>
  </section>`
}

// Morning report compact insert (unveiling invite + optional next-morning check).
export function morningBreakthroughInsert(game, { cat = catalog, day = '', answered = null } = {}) {
  const parts = []
  const unseen = unseenCompletions(game, cat)
  for (const entry of unseen.slice(0, 2)) {
    parts.push(`<section class="btMorningCard" data-key="bt-morning-${esc(entry.id)}">
      <img src="${esc(entry.art)}" alt="" draggable="false">
      <div>
        <small>Breakthrough complete</small>
        <h3>${esc(entry.title)}</h3>
        <p>${esc(entry.hook)}</p>
        <div class="row">${button('breakthrough-story', i('book', 15) + 'Read the story', 'gold', entry.id)}</div>
      </div>
    </section>`)
  }
  const freshAnswer = answered?.entry && (!answered.day || !day || answered.day === day) ? answered : null
  if (freshAnswer) {
    parts.push(quizCard(freshAnswer.entry, { answered: freshAnswer.result, compact: true }))
  }
  const q = day ? pendingQuestion(game, day, cat) : null
  if (q && q.entry.id !== freshAnswer?.entry?.id) {
    parts.push(quizCard(q.entry, { compact: true }))
  }
  return parts.join('')
}

function cardHtml(entry, { game, availableIds, activeId, compact = false }) {
  const done = isCompleted(game, entry.id)
  const isActive = activeId === entry.id
  const prog = progressOf(game, entry.id)
  const pct = Math.round(progressFraction(prog) * 100)
  const sparked = !!game?.breakthroughs?.sparked?.[entry.id]
  const canPick = availableIds.has(entry.id) && !done
  const liveUnlock = LIVE_UNLOCKS.has(entry.unlock.id)

  const badge = done
    ? `<span class="btBadge done">${i('check', 13)} Completed</span>`
    : isActive
      ? `<span class="btBadge active">${i('flask', 13)} In progress</span>`
      : prog > 0
        ? `<span class="btBadge paused">Saved · ${esc(daysRemainingText(prog))}</span>`
        : entry.isPack
          ? `<span class="btBadge pack">Story pack</span>`
          : ''

  const progressRow = !done && (isActive || prog > 0)
    ? `<div class="btProgress"><div class="btBar" aria-hidden="true"><b style="width:${pct}%"></b></div><span>${esc(daysRemainingText(prog))}</span></div>`
    : ''

  const unlockNote = liveUnlock
    ? `<div class="btMetaRow"><strong>Unlocks:</strong> <span>${esc(entry.unlock.title)} — ${esc(entry.unlock.summary)}</span></div>`
    : `<div class="btMetaRow"><strong>Story &amp; craft:</strong> <span>${esc(entry.unlock.title)} <em class="subtle">(planned for ${esc(entry.ageName)})</em></span></div>`

  const sparkNote = `<div class="btMetaRow btSparkRow ${sparked ? 'lit' : ''}"><strong>${sparked ? '✦ Spark lit:' : 'Spark:'}</strong> <span>${esc(entry.spark.text)}</span></div>`

  const action = done
    ? button('breakthrough-story', i('book', 15) + 'Read story', 'secondary', entry.id)
    : isActive
      ? `<span class="btActiveNote">${i('check', 15)} Active · ${esc(daysRemainingText(prog))}</span>`
      : canPick
        ? button('bt-choose', prog > 0 ? 'Resume' : 'Pursue', prog > 0 ? 'gold' : 'secondary', entry.id)
        : `<span class="subtle">Opens in ${esc(entry.ageName)}</span>`

  return `<article class="btCard ${done ? 'done' : ''} ${isActive ? 'active' : ''} ${compact ? 'compact' : ''}" data-bt="${esc(entry.id)}">
    <div class="btPlate">
      <img src="${esc(entry.art)}" alt="${esc(entry.title)} — ${esc(entry.place)}" loading="lazy" draggable="false">
      ${badge}
      <span class="btEra">${esc(entry.era)}</span>
    </div>
    <div class="btCardBody">
      <small class="btPlace">${esc(entry.place)}</small>
      <h3>${esc(entry.title)}</h3>
      <p class="btHook">${esc(entry.hook)}</p>
      ${progressRow}
      <div class="btDetails">
        ${unlockNote}
        ${sparkNote}
      </div>
      <div class="btCardFoot">${action}</div>
    </div>
  </article>`
}

function activeSpotlight(entry, game, { eraPlaying = '' } = {}) {
  const prog = progressOf(game, entry.id)
  const pct = Math.round(progressFraction(prog) * 100)
  const left = daysRemainingText(prog)
  const sparked = !!game?.breakthroughs?.sparked?.[entry.id]
  const themeKey = eraThemeKey(entry)
  const playing = eraPlaying === themeKey
  const liveUnlock = LIVE_UNLOCKS.has(entry.unlock.id)
  return `<section class="btSpotlight" aria-label="Active breakthrough">
    <div class="btSpotArt">
      <img src="${esc(entry.art)}" alt="${esc(entry.title)}" draggable="false">
      <span class="btEra">${esc(entry.ageName)} · ${esc(entry.era)}</span>
      ${button('bt-music', i('music', 15) + (playing ? 'Stop theme' : 'Era theme'), 'frame btMusicBtn' + (playing ? ' on' : ''), themeKey, playing ? 'Return to map music' : 'Listen to ' + entry.ageName + ' theme')}
    </div>
    <div class="btSpotBody">
      <div class="kicker">Currently pursuing</div>
      <h2>${esc(entry.title)}</h2>
      <p class="btHook">${esc(entry.hook)}</p>
      <div class="btProgress large">
        <div class="btBar" aria-hidden="true"><b style="width:${pct}%"></b></div>
        <strong>${esc(left)}</strong>
      </div>
      <p class="subtle">Working days and verdicts that hold up move this forward. Switching keeps every day you’ve earned.</p>
      <div class="btDetails">
        <div class="btMetaRow"><strong>${liveUnlock ? 'Unlocks:' : 'Focus:'}</strong> <span>${esc(entry.unlock.title)} — ${esc(entry.unlock.summary)}</span></div>
        <div class="btMetaRow btSparkRow ${sparked ? 'lit' : ''}"><strong>${sparked ? '✦ Spark lit:' : 'Spark (⅓ head start, once):'}</strong> <span>${esc(entry.spark.text)}</span></div>
      </div>
    </div>
  </section>`
}

export function hallPanel({
  game,
  cat = catalog,
  tab = 'starter',
  ageFilter = 1,
  day = '',
  answeredQuiz = null,
  packProblems = [],
  eraPlaying = '',
} = {}) {
  const active = activeEntry(game, cat)
  const available = availableBreakthroughs(game, cat)
  const availableIds = new Set(available.map((b) => b.id))
  const { totalCompleted, bestCount } = breakthroughSetProgress(game, cat)
  const playerAge = ageOf(game)
  const starterSix = cat.breakthroughs.filter((b) => b.starter && !b.isPack)
  const starterDone = starterSix.filter((b) => isCompleted(game, b.id)).length
  const packEntries = cat.breakthroughs.filter((b) => b.isPack)
  const hasPacks = packEntries.length > 0 || packProblems.length > 0
  const effectiveTab = ['starter', 'ages', 'packs'].includes(tab) ? tab : 'starter'

  const unseen = unseenCompletions(game, cat)
  const unseenBanner = unseen.length
    ? `<div class="btUnseenRow">${unseen
        .map((b) =>
          button('breakthrough-story', i('sparkle', 16) + 'Unveil ' + esc(b.title), 'gold', b.id),
        )
        .join('')}</div>`
    : ''

  const freshQuizAnswer = answeredQuiz?.entry && (!answeredQuiz.day || !day || answeredQuiz.day === day) ? answeredQuiz : null
  const nextPending = day ? pendingQuestion(game, day, cat) : null
  const quizHtml = [
    freshQuizAnswer ? quizCard(freshQuizAnswer.entry, { answered: freshQuizAnswer.result }) : '',
    nextPending && nextPending.entry.id !== freshQuizAnswer?.entry?.id ? quizCard(nextPending.entry) : '',
  ].join('')

  const tabs = [
    ['starter', `First six (${starterDone}/6)`],
    ['ages', 'All six ages (36)'],
    ['packs', hasPacks ? `Story packs (${packEntries.length})` : 'Story packs'],
  ]
  const tabBar = `<div class="btTabs" role="tablist" aria-label="Breakthrough sets">${tabs
    .map(([key, label]) =>
      button('bt-tab', esc(label), 'secondary' + (effectiveTab === key ? ' active' : ''), key, '', `role="tab" aria-selected="${effectiveTab === key}"`),
    )
    .join('')}</div>`

  let content = ''
  if (effectiveTab === 'starter') {
    content = `<p class="btLead">Six breakthroughs open to every player, whatever your age. Finish four of the six for a deed toward the next age (${Math.min(starterDone, DEED_SET_NEED)}/${DEED_SET_NEED}).</p>
      <div class="btGrid">${starterSix
        .map((b) => cardHtml(b, { game, availableIds, activeId: active?.id || '' }))
        .join('')}</div>`
  } else if (effectiveTab === 'ages') {
    const selectedAge = cat.ages.find((a) => a.age === ageFilter) || cat.ages[0]
    const themeKey = 'bt-' + selectedAge.id
    const playing = eraPlaying === themeKey
    const agePills = `<div class="btAgeBar" role="tablist" aria-label="Choose an age">${cat.ages
      .map((a) => {
        const doneInAge = cat.byAge(a.age).filter((b) => isCompleted(game, b.id)).length
        return button(
          'bt-age',
          `<span>Age ${a.age} · ${esc(a.name)}</span>${doneInAge ? `<small>${doneInAge}/6</small>` : ''}`,
          'small' + (a.age === selectedAge.age ? ' active' : ''),
          String(a.age),
          '',
          `role="tab" aria-selected="${a.age === selectedAge.age}"`,
        )
      })
      .join('')}</div>`
    const ageHead = `<div class="btAgeIntro">
      <div><h3>${esc(selectedAge.name)} <small>${esc(selectedAge.era)}</small></h3><p>${esc(selectedAge.summary)}</p></div>
      ${button('bt-music', i('music', 15) + (playing ? 'Stop era theme' : 'Listen to era theme'), 'secondary' + (playing ? ' active' : ''), themeKey)}
    </div>`
    content = `${agePills}${ageHead}<div class="btGrid">${cat
      .byAge(selectedAge.age)
      .map((b) => cardHtml(b, { game, availableIds, activeId: active?.id || '' }))
      .join('')}</div>`
  } else {
    const problemsHtml = packProblems.length
      ? `<div class="btProblems" role="status"><h3>Story pack issues</h3>${packProblems
          .map(
            (p) =>
              `<div class="btProblemItem"><strong>${esc(p.file)}</strong><ul>${(p.errors || [])
                .map((err) => `<li>${esc(err)}</li>`)
                .join('')}</ul></div>`,
          )
          .join('')}</div>`
      : ''
    const packGrid = packEntries.length
      ? `<div class="btGrid">${packEntries
          .map((b) => cardHtml(b, { game, availableIds, activeId: active?.id || '' }))
          .join('')}</div>`
      : `<div class="btEmptyPack">
          <h3>Bring your team or class’s own stories</h3>
          <p>Drop a JSON story pack folder into <code>.private/story-packs/</code> (ignored by Git) to add local breakthroughs, artwork, verified sources, and questions without touching Meridian’s code. See <code>docs/story-packs/README.md</code> and the included <strong>Harbor Crafts</strong> sample pack.</p>
        </div>`
    content = `<div class="row">${button('bt-reload-packs', i('repeat', 15) + 'Reload story packs', 'secondary')}</div>${problemsHtml}${packGrid}`
  }

  return [
    'Hall of Breakthroughs',
    `<div class="storyBanner btHallBanner"><img src="art/breakthroughs-hall.webp" alt="Sunlit Hall of Breakthroughs study table" draggable="false"></div>
    ${advisorBar('hartley', D.pages.breakthroughs(totalCompleted, active?.title), stats(stat(i('flask', 19), totalCompleted + ' finished'), stat(i('flag', 19), Math.min(bestCount, DEED_SET_NEED) + '/' + DEED_SET_NEED + ' for this age’s deed'), stat(i('crown', 19), 'Age ' + playerAge)))}
    ${unseenBanner}
    ${quizHtml}
    ${active ? activeSpotlight(active, game, { eraPlaying }) : ''}
    ${tabBar}
    ${content}`,
    'wide btDialog',
    'History of science · ' + (active ? daysRemainingText(progressOf(game, active.id)) : `${starterDone} of 6 starter`),
  ]
}

// The unveiling & re-readable one-minute story folio (#96, #98).
export function storyPanel({
  game,
  entry,
  cat = catalog,
  day = '',
  unveiling = false,
  eraPlaying = '',
  answeredQuiz = null,
} = {}) {
  if (!entry) return ['Breakthrough', empty('That story is no longer in your local catalog.', button('breakthroughs', 'Open the hall', 'secondary')), 'detail']
  const completedRec = game?.breakthroughs?.completed?.[entry.id]
  const done = !!completedRec
  const themeKey = eraThemeKey(entry)
  const playing = eraPlaying === themeKey
  const [speaker, note] = D.breakthroughAside(entry)
  const liveUnlock = LIVE_UNLOCKS.has(entry.unlock.id)
  const unlockAction = done && liveUnlock ? UNLOCK_ACTION[entry.unlock.id] : null
  const paragraphs = String(entry.story || '')
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p)}</p>`)
    .join('')

  const sourcesHtml = (entry.sources || [])
    .map((s) => {
      const href = safeHttps(s.url)
      const label = href
        ? `<a href="${esc(href)}" target="_blank" rel="noreferrer">${esc(s.title)}${leaves(14)}</a>`
        : `<strong>${esc(s.title)}</strong>`
      return `<li>
        <div>${label} <span class="btPub">· ${esc(s.publisher)}</span> ${s.free ? '<span class="btFree">Free to read</span>' : '<span class="btPay">Book / abstract</span>'}</div>
        ${s.note ? `<small>${esc(s.note)}</small>` : ''}
      </li>`
    })
    .join('')

  const quizDone = game?.breakthroughs?.quizzes?.[entry.id]
  let quizSection = ''
  if (answeredQuiz?.entry?.id === entry.id) {
    quizSection = quizCard(entry, { answered: answeredQuiz.result })
  } else if (done && completedRec.day && day && completedRec.day < day && !quizDone) {
    quizSection = quizCard(entry)
  } else if (done && !quizDone) {
    quizSection = `<p class="btTomorrowHint">${i('sun', 15)} Tomorrow morning, Hartley will offer one optional question about this story for a little extra progress.</p>`
  }

  const active = activeEntry(game, cat)
  const footer = `<div class="btStoryFoot row">
    ${!active ? button('breakthroughs', i('flask', 16) + 'Choose next breakthrough', 'gold') : ''}
    ${button('breakthroughs', 'Hall of Breakthroughs', active ? 'gold' : 'secondary')}
    ${button('close', 'Back to map', 'text')}
  </div>`

  return [
    entry.title,
    `<article class="btStory ${unveiling ? 'unveiling' : ''}">
      ${unveiling ? `<div class="btBannerTag" role="status">${i('sparkle', 16)} Breakthrough complete</div>` : ''}
      <figure class="btHeroPlate">
        <img src="${esc(entry.art)}" alt="${esc(entry.title)} — ${esc(entry.place)}" draggable="false">
        <figcaption>
          <span>${esc(entry.era)} · ${esc(entry.place)}</span>
          ${button('bt-music', i('music', 15) + (playing ? 'Stop theme' : 'Play ' + esc(entry.ageName) + ' theme'), 'frame btMusicBtn' + (playing ? ' on' : ''), themeKey)}
        </figcaption>
      </figure>
      <p class="btStoryHook">${esc(entry.hook)}</p>
      <div class="btNugget">
        <small>${i('star', 14)} Worth telling someone</small>
        <p>${esc(entry.nugget)}</p>
      </div>
      <div class="btProse">${paragraphs}</div>
      ${aside(speaker, note)}
      ${entry.harm ? `<section class="btHarm" aria-label="The cost and who was left out">
        <h3>The cost &amp; who was left out</h3>
        <p>${esc(entry.harm)}</p>
      </section>` : ''}
      <section class="btUnlockCard ${done ? 'earned' : ''}" aria-label="What this unlocks">
        <small>${done ? (liveUnlock ? 'Now open in Meridian' : 'Recorded in your Hall') : 'Unlocks when finished'}</small>
        <h3>${esc(entry.unlock.title)}</h3>
        <p>${esc(entry.unlock.summary)}</p>
        ${unlockAction ? `<div class="row">${button(unlockAction.act, esc(unlockAction.label) + ' ' + i('right', 15), 'secondary')}</div>` : ''}
      </section>
      ${quizSection}
      <section class="btSources" aria-label="Sources">
        <h3>Sources &amp; further reading</h3>
        <ul>${sourcesHtml}</ul>
      </section>
      ${footer}
    </article>`,
    'wide btStoryDialog',
    `${entry.ageName} · ~${entry.minutes || 1} min read`,
  ]
}

// Glass Lenses unlock (#97): tomorrow's council decree preview shown inside Close the day.
export function tomorrowDecreesPreview(offers = []) {
  if (!Array.isArray(offers) || !offers.length) return ''
  return `<section class="btTomorrowCouncil" aria-label="Tomorrow’s council decrees">
    <div class="btTomorrowHead">${i('eye', 16)}<strong>Tomorrow’s council</strong><small>Glass Lenses preview</small></div>
    <div class="btTomorrowGrid">${offers
      .map(
        (d) =>
          `<div class="btTomorrowCard">${i(d.icon || 'scroll', 16)}<div><strong>${esc(d.name)}</strong><small>${esc(d.short || d.rule)}${d.catchShort ? ' · Catch: ' + esc(d.catchShort) : ''}</small>${d.forecast?.summary ? `<small class="btTomorrowForecast">${esc(d.forecast.summary)}</small>` : ''}</div></div>`,
      )
      .join('')}</div>
  </section>`
}

// Settings summary box for private story packs (#99).
export function storyPacksSettingsBox({ packs = [], problems = [], folder = '.private/story-packs' } = {}) {
  const list = packs.length
    ? `<ul class="btPackList">${packs
        .map(
          (p) =>
            `<li><strong>${esc(p.title)}</strong> <small>(${esc(p.id)} · ${p.count} ${p.count === 1 ? 'story' : 'stories'})</small></li>`,
        )
        .join('')}</ul>`
    : `<p class="subtle">No private story packs loaded. Place a pack folder in <code>${esc(folder)}</code> to add group stories without editing Meridian.</p>`
  const issues = problems.length
    ? `<div class="btProblems" role="status">${problems
        .map(
          (p) =>
            `<div class="btProblemItem"><strong>${esc(p.file)}</strong><ul>${(p.errors || [])
              .map((err) => `<li>${esc(err)}</li>`)
              .join('')}</ul></div>`,
        )
        .join('')}</div>`
    : ''
  return `<section class="btSettingsPacks">
    <h3>Breakthroughs &amp; private story packs</h3>
    ${list}
    ${issues}
    <div class="row">${button('breakthroughs', i('flask', 15) + 'Open Hall of Breakthroughs', 'secondary')}${button('bt-reload-packs', i('repeat', 15) + 'Reload story packs', 'text')}</div>
  </section>`
}

export function unlockPurchaseBar({ label, price, canAfford, disabledReason = '', buyAct, buyId = '', undoPrice = 0, undoAct = '' }) {
  const buyBtn = button(
    buyAct,
    `<span>${esc(label)} · ${purse(price)}</span>`,
    'secondary btBuyBtn',
    buyId,
    disabledReason || `${label} for ${num(price)} gold`,
    canAfford ? '' : 'disabled',
  )
  const undoBtn = undoPrice > 0 && undoAct
    ? button(undoAct, `<span>Undo · ${purse(undoPrice, { sign: true })}</span>`, 'text btUndoBtn')
    : ''
  return `<div class="btUnlockBar">${buyBtn}${undoBtn}${!canAfford && disabledReason ? `<small class="subtle">${esc(disabledReason)}</small>` : ''}</div>`
}
