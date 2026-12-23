import test from 'node:test'
import assert from 'node:assert/strict'
import {
  carry,
  chosenIn,
  namedIn,
  recentSkills,
  rememberSkills,
  search,
  suggestSkill,
  withSkills,
  withoutSkills,
} from './public/skills.mjs'

const skill = (name, description = 'About ' + name, source = 'personal') => ({ name, description, source })
const brief = 'Fix the parser\n\nChecks\n- [ ] It parses\n'

test('the skill line comes last and says exactly what T3 needs', () => {
  assert.equal(withSkills('Do it', ['tdd']), 'Do it\n\nUse this skill: $tdd')
  assert.equal(withSkills('Do it', ['tdd', 'kit:fix']), 'Do it\n\nUse these skills: $tdd, $kit:fix')
  assert.equal(withSkills('Look', ['tdd'], true), 'Look\n\nStay read-only and use this skill: $tdd')
  assert.equal(withSkills('Do it', []), 'Do it')
})

test('adding, changing and removing skills never touches the player’s words', () => {
  for (const text of ['', 'One line', brief, '  spaces \n\n\n', 'Use this skill: well', 'Costs $20\nUse $tdd']) {
    let message = text
    for (const names of [['a'], ['a', 'b:c'], ['b:c', 'd-e', 'f_g']]) {
      message = withSkills(message, names, names.length > 1)
      assert.deepEqual(chosenIn(message), names)
      assert.equal(withoutSkills(message), text)
    }
    assert.equal(withSkills(message, []), text)
  }
})

test('edits around the line survive, and an edited line is no longer a choice', () => {
  const message = withSkills('Before', ['tdd'])
  assert.deepEqual(chosenIn(message + '\nAfter'), ['tdd'])
  assert.equal(withoutSkills(message + '\nAfter'), 'Before\nAfter')
  assert.equal(withSkills(message + '\nAfter', ['tdd', 'fix']), 'Before\nAfter\n\nUse these skills: $tdd, $fix')
  assert.equal(withoutSkills('Before\nUse this skill: $tdd'), 'Before')
  for (const changed of [' please', 'Then stop', ', $a, $b, $c']) {
    assert.deepEqual(chosenIn(message + changed), [])
    assert.equal(withoutSkills(message + changed), message + changed)
  }
})

test('other installed skills named in a brief are pointed out', () => {
  const installed = [skill('tdd'), skill('fix'), skill('kit:fix')]
  const message = withSkills('Set $HOME, run $fix. Pay $20. See a$tdd', ['tdd'])
  assert.deepEqual(namedIn(message, installed), ['fix'])
  assert.deepEqual(namedIn('Try $kit:fix', installed), ['kit:fix'])
})

test('a choice follows the provider only when the same skill is there', () => {
  const before = [skill('tdd', 'Test first'), skill('mine', 'Only here')]
  const after = [skill('kit:tdd', 'Test first', 'plugin'), skill('kit:mine', 'Something else', 'plugin')]
  assert.equal(carry('tdd', before, before), 'tdd')
  assert.equal(carry('tdd', before, after), 'kit:tdd')
  assert.equal(carry('mine', before, after), '')
  assert.equal(carry('tdd', [], after), '')
})

test('search puts names before descriptions and hides second copies', () => {
  const installed = [
    skill('notes', 'Write tests for prose', 'project'),
    skill('r-testthat', 'R package tests'),
    skill('tdd', 'Test-driven development'),
    skill('kit:tdd', 'Test-driven development', 'plugin'),
    skill('kit:other', 'Unique', 'plugin'),
  ]
  const names = (query) => search(installed, query).map((s) => s.name)
  assert.deepEqual(names(''), ['notes', 'r-testthat', 'tdd', 'kit:other'])
  assert.deepEqual(names('test'), ['r-testthat', 'notes', 'tdd'])
  assert.deepEqual(names('PACKAGE tests'), ['r-testthat'])
  assert.deepEqual(names('kit:'), ['kit:tdd', 'kit:other'])
  assert.deepEqual(names('nothing'), [])
})

const shelf = ['code-review', 'diagnosing-bugs', 'prototype', 'r-cran-extrachecks', 'r-testthat'].map((name) => skill(name))
const suggested = (title, options, notes = '') => suggestSkill({ title, notes }, shelf, options)?.name

test('a suggestion needs a clear reason', () => {
  assert.deepEqual(suggestSkill({ title: 'Parser crashes on empty files' }, shelf), {
    name: 'diagnosing-bugs',
    why: 'this looks like a bug report',
  })
  for (const title of ['Bug: wrong column order', '[Bug] Login loops', 'Fix flaky upload', 'fix(api): lost header', 'Export fails on Windows'])
    assert.equal(suggested(title), 'diagnosing-bugs', title)
  assert.equal(suggested('Odd totals', {}, '## Steps to reproduce\n1. Open'), 'diagnosing-bugs')
  assert.equal(suggested('Anything at all', { mode: 'review' }), 'code-review')
  assert.equal(suggested('Prototype the new sidebar'), 'prototype')
  assert.equal(suggested('Prepare the CRAN submission'), 'r-cran-extrachecks')
  assert.equal(suggested('Release 1.2.0 to CRAN'), 'r-cran-extrachecks')
  assert.equal(suggested('Add tests for the importer', { stacks: ['r-package'] }), 'r-testthat')
})

test('it stays silent when unsure', () => {
  // Real titles that hold a tempting word.
  for (const title of [
    'Distinguish persistent Feed failures from article preparation and partial success',
    'Upstream: async streaming blocks the R event loop (and track CRAN httr2)',
    'Keep other Readers moving while a provider is slow to respond',
    'Show a message when the import fails',
    'Fix typo in the README',
    'Fix broken links in the docs',
    'Release foxglove 0.1.0',
    'Add provider-side prompt caching support',
    'Establish reproducible environments, continuous tests and reference datasets',
    'Debug menu for developers',
    '',
  ])
    assert.equal(suggested(title, { stacks: ['r-package'] }), undefined, title)
  assert.equal(suggested('Add tests for the importer', { stacks: ['node'] }), undefined)
  assert.equal(suggested('Parser crashes', { mode: 'scout' }), undefined)
  assert.equal(suggestSkill({ title: 'Fix it', source: 'errand' }, shelf), null)
  assert.equal(suggestSkill(undefined, shelf, { mode: 'review' }), null)
})

test('it only offers what is installed, by its full name', () => {
  const task = { title: 'Parser crashes' }
  assert.equal(suggestSkill(task, []), null)
  assert.equal(suggestSkill(task, [skill('diagnosing-bugs-extra')]), null)
  assert.equal(suggestSkill(task, [skill('kit:diagnosing-bugs')]).name, 'kit:diagnosing-bugs')
  assert.equal(suggestSkill(task, [skill('kit:diagnosing-bugs'), skill('diagnosing-bugs')]).name, 'diagnosing-bugs')
})

test('recent choices are kept for each agent and survive bad storage', () => {
  const store = new Map()
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  rememberSkills('codex', ['a', 'b'])
  rememberSkills('codex', ['c', 'a'])
  rememberSkills('claudeAgent', ['z'])
  rememberSkills('', ['lost'])
  assert.deepEqual(recentSkills('codex'), ['c', 'a', 'b'])
  assert.deepEqual(recentSkills('claudeAgent'), ['z'])
  for (const bad of ['{', 'null', '[]', '{"codex":7}', '{"codex":[1,null]}']) {
    store.set('meridian.skills', bad)
    assert.deepEqual(recentSkills('codex'), [])
  }
  globalThis.localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  rememberSkills('codex', ['a'])
  assert.deepEqual(recentSkills('codex'), [])
  delete globalThis.localStorage
})
