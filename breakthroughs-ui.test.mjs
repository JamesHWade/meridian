import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import { catalog, mergeStoryPacks } from './public/breakthroughs.mjs'
import {
  answerQuestion,
  selectBreakthrough,
} from './public/breakthrough-rules.mjs'
import {
  breakthroughHud,
  hallPanel,
  morningBreakthroughInsert,
  storyPacksSettingsBox,
  storyPanel,
  tomorrowDecreesPreview,
} from './public/breakthroughs-ui.mjs'
import * as P from './public/panels.mjs'
import * as E from './public/evening.mjs'
import * as M from './public/morning.mjs'
import { batchFoot } from './public/desk.mjs'
import { crowding, room, usedExtraBuildCapacity } from './public/dispatch.mjs'
import { counsel, tomorrowCounsel } from './public/decrees.mjs'

const inv = () => ({ projects: [{ id: 'alpha', name: 'Alpha' }], tasks: [] })

test('Hall of Breakthroughs shows unlocks and sparks before choosing, displays days not points, and never leaks XSS from packs', () => {
  const game = G.migrate(G.initial(inv()), inv())
  const [, starterHtml] = hallPanel({ game, cat: catalog, tab: 'starter', day: '2026-03-10' })
  assert.match(starterHtml, /Paper/)
  assert.match(starterHtml, /Buy a fresh set of decrees/)
  assert.match(starterHtml, /Finish a writing task/)
  assert.match(starterHtml, /Blast Furnace/)
  assert.doesNotMatch(starterHtml, /\bpoints\b/i)

  // Selecting Paper shows days remaining in HUD and Hall spotlight.
  selectBreakthrough(game, 'paper', { day: '2026-03-10' })
  const hudHtml = breakthroughHud(game, { cat: catalog, day: '2026-03-10' })
  assert.match(hudHtml, /Paper/)
  assert.match(hudHtml, /About 4 working days/)
  assert.doesNotMatch(hudHtml, /\bpoints\b/i)

  // All 6 ages tab renders era music button and entries.
  const [, agesHtml] = hallPanel({ game, cat: catalog, tab: 'ages', ageFilter: 3, day: '2026-03-10' })
  assert.match(agesHtml, /The Argand Lamp/)
  assert.match(agesHtml, /Listen to era theme/)

  // Untrusted text from a private story pack is strictly escaped.
  const merged = mergeStoryPacks([
    {
      id: 'evil-pack',
      title: '<script>alert(1)</script> Pack',
      breakthroughs: [
        {
          id: 'safe-id',
          title: '<img src=x onerror=alert(1)>',
          era: '2026',
          place: '<b>Nowhere</b>',
          hook: 'Hook with <script>bad()</script>',
          nugget: 'Nugget',
          story: 'Story text with <svg onload=alert(1)>.',
          harm: 'Harm note',
          unlock: { id: 'fresh_decrees', title: 'Fresh decrees', summary: 'Summary' },
          spark: { kind: 'writing', text: 'Finish a writing task' },
          art: 'art/x.webp',
          question: { prompt: 'Q?', choices: ['A', 'B'], answer: 0, explanation: 'E' },
          sources: [
            { title: 'Safe', publisher: 'Pub', url: 'https://example.org', free: true },
            { title: 'Two', publisher: 'Pub', url: 'https://example.com', free: false },
          ],
        },
      ],
    },
  ])
  const [, packHtml] = hallPanel({
    game,
    cat: merged,
    tab: 'packs',
    day: '2026-03-10',
    packProblems: [{ file: 'broken.json', errors: ['Invalid JSON near <tag>'] }],
  })
  assert.doesNotMatch(packHtml, /<script>/)
  assert.doesNotMatch(packHtml, /<img src=x/)
  assert.doesNotMatch(packHtml, /<svg onload=/)
  assert.match(packHtml, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.match(packHtml, /Invalid JSON near &lt;tag&gt;/)
})

test('Story folio renders artwork, story, harms, council aside, verified sources, and next-morning quiz', () => {
  const game = G.migrate(G.initial(inv()), inv())
  game.breakthroughs.completed.paper = {
    day: '2026-03-09',
    turn: 2,
    time: 1000,
    seen: false,
    unlock: 'fresh_decrees',
    set: 'golden',
  }
  const entry = catalog.byId('paper')
  const [title, html] = storyPanel({ game, entry, cat: catalog, day: '2026-03-10', unveiling: true })
  assert.equal(title, 'Paper')
  assert.match(html, /Breakthrough complete/)
  assert.match(html, /art\/breakthroughs\/paper\.webp/)
  assert.match(html, /Cai Lun/)
  assert.match(html, /The cost &amp; who was left out/)
  assert.match(html, /Buy a fresh set of decrees/)
  assert.match(html, /Visit the council/)
  assert.match(html, /Free to read/)
  assert.match(html, /Next-morning check/)

  // Morning report insert shows unveiling invite and optional next-morning check.
  const insert = morningBreakthroughInsert(game, { cat: catalog, day: '2026-03-10' })
  assert.match(insert, /Read the story/)
  assert.match(insert, /Next-morning check/)

  // Wrong answer reveals the right answer gently and costs nothing.
  const wrongChoice = (entry.question.answer + 1) % 4
  const res = answerQuestion(game, 'paper', wrongChoice, { day: '2026-03-10' })
  const after = morningBreakthroughInsert(game, { cat: catalog, day: '2026-03-10', answered: { entry, result: res } })
  assert.match(after, /costs nothing/)
  assert.match(after, /Animal-gelatin sizing/)
})

test('locked choices never appear before their breakthrough is finished, and appear cleanly once unlocked', () => {
  const game = G.migrate(G.initial(inv()), inv())
  const offers = counsel(game, { misted: 1, errands: 1 })

  // Before breakthroughs: none of the 6 unlock controls appear.
  const [, councilBefore] = P.councilPanel({ game, offers })
  assert.doesNotMatch(councilBefore, /fresh decrees/i)

  const planBefore = M.dayPage({
    game,
    tasks: new Map(),
    slots: ['', '', ''],
    crest: () => '',
    projectName: (x) => x,
    short: (t) => t.title,
  }).body
  assert.doesNotMatch(planBefore, /fourth/i)

  const footBefore = batchFoot({ id: 'b1', status: 'open' })
  assert.doesNotMatch(footBefore, /Swap batch/)

  const closeBefore = E.closePage({
    game,
    standing: null,
    text: '',
    ghost: false,
    crest: () => '',
    projectName: (x) => x,
  }).body
  assert.doesNotMatch(closeBefore, /Tomorrow’s council/)

  // After unlocks: tomorrow preview & batch swap render cleanly.
  const tomorrow = tomorrowDecreesPreview(tomorrowCounsel(game, { misted: 1 }))
  assert.match(tomorrow, /Tomorrow’s council/)
  const footAfter = batchFoot({ id: 'b1', status: 'open' }, { ok: true })
  assert.match(footAfter, /Swap batch/)

  const settingsPacks = storyPacksSettingsBox({
    packs: [{ id: 'harbor-crafts', title: 'Harbor Crafts', count: 2 }],
    problems: [],
  })
  assert.match(settingsPacks, /Harbor Crafts/)
})

test('Mechanical Clock extra build slot raises dispatch capacity and crowding cap while respecting review limits', () => {
  assert.equal(room([], 0).builds, 3)
  assert.equal(room([], 1).builds, 4)
  assert.match(crowding([], [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], 0), /Three is a day/)
  assert.equal(crowding([], [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], 1), '')
  assert.match(crowding([], [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }], 1), /4 is a day/)

  // When review queue is already at limit (3 awaiting review), extra build cannot override it.
  const atLimit = [{ phase: 'back' }, { phase: 'back' }, { phase: 'back' }]
  assert.equal(room(atLimit, 1).builds, 0)
  assert.match(crowding(atLimit, [{ id: 'a' }], 1), /waiting for you/i)

  // Capacity accounting matches room(): with 1 scout out, sending 3 builds uses the extra build slot.
  const oneScoutOut = [{ id: 's1', mode: 'scout', phase: 'working' }]
  assert.equal(usedExtraBuildCapacity(oneScoutOut, 2), false)
  assert.equal(usedExtraBuildCapacity(oneScoutOut, 3), true)
  assert.equal(usedExtraBuildCapacity([], 3), false)
  assert.equal(usedExtraBuildCapacity([], 4), true)
})

test('answered quiz feedback expires across days and never hides another eligible morning check', () => {
  const game = G.migrate(G.initial(inv()), inv())
  game.breakthroughs.completed.paper = { day: '2026-03-09', turn: 1, time: 1, seen: true, unlock: 'fresh_decrees', set: 'golden' }
  game.breakthroughs.completed.printing = { day: '2026-03-09', turn: 1, time: 2, seen: true, unlock: 'fourth_plan_slot', set: 'golden' }
  const paper = catalog.byId('paper')
  const res = answerQuestion(game, 'paper', paper.question.answer, { cat: catalog, day: '2026-03-10' })
  const answered = { entry: paper, result: res, day: '2026-03-10' }

  // Same day: both the answered Paper feedback AND the next eligible Printing question appear.
  const morningSameDay = morningBreakthroughInsert(game, { cat: catalog, day: '2026-03-10', answered })
  assert.match(morningSameDay, /Correct!/)
  assert.match(morningSameDay, /Printing/)
  assert.match(morningSameDay, /bt-answer/)

  // Next morning: stale feedback from 2026-03-10 expires and Printing appears cleanly alone.
  const [, hallNextDay] = hallPanel({ game, cat: catalog, day: '2026-03-11', answeredQuiz: answered })
  assert.doesNotMatch(hallNextDay, /Correct!/)
  assert.match(hallNextDay, /Printing/)
})
