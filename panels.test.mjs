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
  assert.ok(settingsMuted.includes('Sound off'))
  assert.ok(settingsMuted.includes('data-act="music"'))
  assert.ok(settingsMuted.includes('data-act="ambience"'))
  assert.ok(settingsMuted.includes('disabled'))

  game.sound = true
  const [, settingsOn] = P.settingsPanel({
    key: 'settings',
    game,
    inventory,
    busy: false,
    projectName,
    watchHtml: '',
  })
  assert.ok(settingsOn.includes('Sound on'))
  assert.ok(settingsOn.includes('Music on'))
  assert.ok(settingsOn.includes('Ambience on'))
  assert.ok(!settingsOn.includes('disabled'))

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

  const [turnTitle, turnBody] = P.turnPanelView({
    game,
    tasks,
    light: new Map(),
    survey: null,
    crest,
    projectName,
    taskList: [tasks.get('t1')],
    short: (t) => t.title,
  })
  assert.equal(turnTitle, 'Today so far')
  assert.ok(turnBody.includes('Build &lt;Observatory&gt;'))
})
