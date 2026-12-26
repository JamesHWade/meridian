import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import {
  applyAthenaeum,
  charterBrief,
  estatesOf,
  estateStanding,
  keepKnowledgeItem,
  knowledgeUpkeep,
  linkedNotesFor,
} from './public/athenaeum.mjs'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-06-15T12:00:00Z')

test('The Athenaeum unites Obsidian estates and personal projects, tracks study-days, and honors Keep waivers', () => {
  const game = G.initial({ projects: [{ id: 'web-app', name: 'Web App' }], tasks: [] })
  game.custom.push({ id: 'personal:book', name: 'Book Notes', group: 'Personal', founded: NOW - 2 * DAY })

  const feed = {
    estates: [
      { id: 'athenaeum:strategy', name: 'Strategy', source: 'obsidian', folder: 'Strategy', noteCount: 4, lastTouched: Math.floor((NOW - DAY) / 1000) },
    ],
    tasks: [
      { id: 'note:main/Strategy/a.md#1', estate: 'athenaeum:strategy', title: 'Draft outline', status: 'done', updatedAt: Math.floor((NOW - 2 * DAY) / 1000) },
      { id: 'note:main/Strategy/a.md#2', estate: 'athenaeum:strategy', title: 'Review draft', status: 'done', updatedAt: Math.floor((NOW - DAY) / 1000) },
      { id: 'note:main/Strategy/a.md#3', estate: 'athenaeum:strategy', title: 'Share with team', status: 'done', updatedAt: Math.floor((NOW - DAY) / 1000) },
      { id: 'note:main/Strategy/a.md#4', estate: 'athenaeum:strategy', title: 'Follow up', status: 'todo', updatedAt: Math.floor((NOW - DAY) / 1000) },
    ],
    inquiries: [
      { id: 'inquiry:main/Strategy/a.md', estate: 'athenaeum:strategy', project: 'web-app', projects: ['web-app'], leagues: ['suite'], title: 'Q3 Architecture', kind: 'draft', ref: 'Strategy/a.md', source: 'obsidian' },
    ],
    signals: [
      { id: 'cooling_draft:main/Strategy/a.md', estate: 'athenaeum:strategy', kind: 'cooling_draft', title: 'Q3 Architecture', ref: 'Strategy/a.md', days: 25 },
      { id: 'loose_inbox:main/Inbox/raw.md', estate: 'athenaeum:strategy', kind: 'loose_inbox', title: 'Raw Note', ref: 'Inbox/raw.md', days: 9 },
    ],
    activity: [],
  }

  const estates = estatesOf(game, feed)
  assert.deepEqual(estates.map((e) => e.id), ['personal:book', 'athenaeum:strategy'])

  // Importing historical checked notes must NOT advance active wonder construction.
  game.gold = 200
  assert.equal(G.build(game, 0), true)
  assert.equal(G.works(game)[0].done, 0)

  const credited = applyAthenaeum(game, feed, NOW)
  assert.equal(credited.length, 3)
  assert.equal(G.works(game)[0].done, 0)
  assert.deepEqual(G.settle(game), [])
  // Private Obsidian checkbox text must never leak into saved history.
  const savedJson = JSON.stringify(game)
  assert.ok(!savedJson.includes('Draft outline'))
  assert.ok(!savedJson.includes('Review draft'))
  assert.ok(!savedJson.includes('Share with team'))
  // Re-applying is idempotent.
  assert.equal(applyAthenaeum(game, feed, NOW).length, 0)

  const standing = estateStanding(estates[1], game, feed, NOW)
  assert.equal(standing.stage.name, 'Garden Cloister')
  assert.equal(standing.studyDays, 2)
  assert.equal(standing.lightStage, 'lit')
  assert.equal(standing.openTasks.length, 1)

  // Personal study estates include effective open tasks from game.copies + game.changes.
  game.copies['manual:1'] = { id: 'manual:1', project: 'personal:book', title: 'Read chapter 4', status: 'todo', source: 'manual' }
  game.copies['manual:2'] = { id: 'manual:2', project: 'personal:book', title: 'Outline chapter 1', status: 'todo', source: 'manual' }
  game.copies['manual:3'] = { id: 'manual:3', project: 'personal:book', title: 'Old draft idea', status: 'todo', source: 'manual' }
  game.changes['manual:2'] = { status: 'done' }
  game.changes['manual:3'] = { archived: true }
  const personalStanding = estateStanding(estates[0], game, feed, NOW)
  assert.deepEqual(
    personalStanding.openTasks.map((t) => t.title),
    ['Read chapter 4'],
  )
  const { tasks } = G.catalog({ projects: [{ id: 'web-app', name: 'Web App' }], tasks: [] }, game, NOW)
  const personalFromCatalog = estateStanding(estates[0], game, feed, NOW, tasks)
  assert.deepEqual(
    personalFromCatalog.openTasks.map((t) => t.title),
    ['Read chapter 4'],
  )

  // Upkeep signals honor per-item Keep waivers and auto-clear when fixed in the vault.
  assert.equal(knowledgeUpkeep(feed, game).length, 2)
  assert.equal(keepKnowledgeItem(game, 'athenaeum:strategy', 'cooling_draft', 'Strategy/a.md'), true)
  assert.equal(knowledgeUpkeep(feed, game).length, 1)

  // Cross-links and chartering connect notes cleanly to coding cities.
  const linked = linkedNotesFor('web-app', feed, ['suite'])
  assert.equal(linked.length, 1)
  const brief = charterBrief(linked[0], { id: 'web-app', name: 'Web App', path: 'web-app' })
  assert.match(brief, /Charter from The Athenaeum · Q3 Architecture/)
  assert.match(brief, /Source note: Strategy\/a\.md/)
  assert.match(brief, /Do not modify the Obsidian vault/)
})
