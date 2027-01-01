import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import * as P from './public/panels.mjs'

test('extracted modal panels render expected content, escaping, and audio controls', () => {
  const inventory = {
    projects: [{ id: 'tidepool', name: 'Tidepool <HQ>' }],
    tasks: [
      {
        id: 't1',
        project: 'tidepool',
        source: 'local',
        title: 'Build <Observatory>',
        ref: 'issue.md',
        status: 'todo',
        blockedBy: [],
        requires: '',
        checklist: [],
      },
    ],
    synced: {},
    errors: {},
    truncated: [],
  }
  const game = G.initial(inventory)
  const { tasks, projects } = G.catalog(inventory, game)
  const projectName = (id) => projects.get(id)?.name || id
  const crest = (id) => `<i>${id}</i>`

  const [guideTitle, guideBody] = P.settingsPanel({
    key: 'guide',
    game,
    inventory,
    busy: false,
    projectName,
    watchHtml: '',
  })
  assert.equal(guideTitle, 'How to play')
  assert.ok(guideBody.includes('Keep the lamps lit'))

  const [settingsTitle, settingsMuted] = P.settingsPanel({
    key: 'settings',
    game,
    inventory,
    busy: false,
    projectName,
    watchHtml: '<div>watch</div>',
  })
  assert.equal(settingsTitle, 'Settings')
  const set = (html, act) => html.match(new RegExp(`data-act="${act}"[^>]*>`))[0]
  assert.match(set(settingsMuted, 'sound'), /role="switch" aria-checked="false"/)
  for (const act of ['music', 'ambience'])
    assert.match(set(settingsMuted, act), /aria-checked="true" disabled/, 'nothing plays while all sound is off')
  assert.doesNotMatch(set(settingsMuted, 'reveal-all'), /disabled/)

  game.sound = true
  game.reveal = { all: true, shown: [], introduced: [], starter: '' }
  const [, settingsOn] = P.settingsPanel({
    key: 'settings',
    game,
    inventory,
    busy: false,
    projectName,
    watchHtml: '',
  })
  for (const act of ['sound', 'music', 'ambience']) {
    assert.match(set(settingsOn, act), /aria-checked="true"/)
    assert.doesNotMatch(set(settingsOn, act), /disabled/)
  }
  assert.match(settingsOn, /data-act="reveal-all"[^>]*disabled[^>]*>.*?Everything shown/s)

  const [buildTitle, buildBody] = P.buildPanel({ game })
  assert.equal(buildTitle, 'Build wonders')
  assert.ok(buildBody.includes('Observatory'))

  const [atlasTitle, atlasBody] = P.regionPanel({ key: 'regions', id: '', game, projectName })
  assert.equal(atlasTitle, 'World atlas')
  assert.ok(atlasBody.includes('Tidepool &lt;HQ&gt;'))

  const [chronTitle, chronBody] = P.chroniclePanel({
    game,
    tasks,
    projectName,
    watchHtml: '',
  })
  assert.equal(chronTitle, 'Chronicle')
  assert.ok(chronBody.includes('25 gold'))
})

test('the Chronicle offers the last report before what Meridian last checked', () => {
  const game = G.initial({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
  const page = () => P.chroniclePanel({ game, tasks: new Map(), projectName: (id) => id, watchHtml: '<div>watch</div>' })[1]
  assert.doesNotMatch(page(), /Read the last report/)
  game.rise = { ...game.rise, was: { read: '', mark: 0, seen: '' } }
  assert.ok(page().indexOf('Read the last report') > 0)
  assert.ok(page().indexOf('Read the last report') < page().indexOf('<div>watch</div>'))
})

test('the Chronicle says how verdicts turned out and how safe unjudged work was', () => {
  const game = G.initial({ projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] })
  const prs = (number) => [{ number, title: 'Work', url: `https://github.com/player/tidepool/pull/${number}`, at: '2026-10-05T12:00:00Z' }]
  game.batches = [{ id: 'github:player/tidepool#1', project: 'tidepool', host: 'github', repo: 'player/tidepool', day: '2026-10-05', prs: prs(1), status: 'judged', verdict: 'accept' }]
  const outcome = { result: 'wrong', day: '2026-10-08', gold: 0 }
  game.verdicts = { days: { '2026-10-05': [
    { id: 'github:player/tidepool#1', project: 'tidepool', verdict: 'accept', gold: 5, at: 1, teammate: false, outcome },
    { id: 'teammate:github:player/quay#4', project: 'quay', verdict: 'accept', gold: 5, at: 2, teammate: true, outcome: { result: 'held', day: '2026-10-08', gold: 30 } },
  ] } }
  game.history.unshift({ kind: 'verdict', title: 'Verdict (Accepted) · #1', batch: 'github:player/tidepool#1', project: 'tidepool', gold: 5, time: 1, day: '2026-10-05', turn: 1 })
  const page = (rates) => P.chroniclePanel({ game, tasks: new Map(), projectName: (id) => id, watchHtml: '', rates })[1]
  const words = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
  const few = page({ light: { total: 40, repaired: 3 }, random: { total: 6, repaired: 1 } })
  assert.match(few, /tidepool · Needed a repair<\/small>/)
  assert.doesNotMatch(few, /quay|teammate/i, 'a teammate’s change never enters the Chronicle')
  assert.match(words(few), /Light accepts: 3 of 40 needed a repair, or 8%\./)
  assert.match(words(few), /Random picks: 1 of 6 needed a repair\. Too few for a rate yet\./)
  assert.doesNotMatch(words(few), /17%/)
  Object.assign(outcome, { result: 'held', gold: 30 })
  assert.match(page({ light: { total: 0, repaired: 0 }, random: { total: 0, repaired: 0 } }), /tidepool · Held up · \+30 gold<\/small>/)
  const none = { total: 0, repaired: 0 }
  assert.match(words(page({ light: none, random: none })), /Light accepts: none checked yet\. Random picks: none settled yet\./)
})
