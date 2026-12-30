import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  catalog,
  ages,
  breakthroughs,
  starterBreakthroughs,
  byAge,
  byId,
  fanfare,
  KNOWN_UNLOCKS,
  validateBreakthroughs,
  validateStoryPack,
  compileBreakthroughs,
  readingMinutes,
} from './public/breakthroughs.mjs'

function readWebpDimensions(filePath) {
  const buf = fs.readFileSync(filePath)
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${filePath} must be RIFF`)
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP', `${filePath} must be WEBP`)
  const chunk = buf.toString('ascii', 12, 16)
  if (chunk === 'VP8 ') {
    return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff]
  }
  if (chunk === 'VP8X') {
    return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1]
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21)
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
  }
  throw new Error(`Unsupported WebP chunk ${chunk} in ${filePath}`)
}

test('public/breakthroughs.json passes schema validation with 6 ages and 36 breakthroughs', () => {
  assert.deepEqual(validateBreakthroughs(catalog.raw), [])
  assert.equal(ages.length, 6)
  assert.equal(breakthroughs.length, 36)
  assert.equal(KNOWN_UNLOCKS.size, 36)
  for (const age of ages) {
    assert.equal(byAge(age.id).length, 6, `Age ${age.id} should have 6 breakthroughs`)
    assert.equal(byAge(age.age).length, 6, `Age ${age.age} should have 6 breakthroughs`)
  }
})

test('first six starter breakthroughs and planned age anchors match the roadmap issues (#97, #98, #107, #108)', () => {
  assert.deepEqual(
    starterBreakthroughs.map((b) => b.id),
    ['paper', 'printing', 'mechanical-clock', 'distillation', 'glass-lenses', 'blast-furnace'],
  )
  assert.equal(byId('paper').unlock.id, 'fresh_decrees')
  assert.equal(byId('printing').unlock.id, 'fourth_plan_slot')
  assert.equal(byId('mechanical-clock').unlock.id, 'extra_dispatch_build')
  assert.equal(byId('distillation').unlock.id, 'swap_batch')
  assert.equal(byId('glass-lenses').unlock.id, 'preview_tomorrow_decrees')
  assert.equal(byId('blast-furnace').unlock.id, 'two_wonders_region')
  assert.equal(byId('argand-lamp').unlock.id, 'shared_light')
  assert.equal(byId('submarine-telegraph').unlock.id, 'shared_cargo')
})

test('every breakthrough story is about a minute to read, states harms, has a quiz question and 2+ sources', () => {
  for (const b of breakthroughs) {
    assert.ok(b.words >= 150 && b.words <= 300, `${b.id} has ${b.words} words`)
    assert.ok(readingMinutes(b.story) >= 0.7 && readingMinutes(b.story) <= 1.4, `${b.id} reading time`)
    assert.ok(b.hook.length >= 40, `${b.id} needs a substantial hook`)
    assert.ok(b.nugget.length >= 40, `${b.id} needs a concrete takeaway nugget`)
    assert.ok(b.harm.length >= 30, `${b.id} must describe harms or who was left out`)
    assert.equal(b.question.choices.length, 4, `${b.id} question should have 4 choices`)
    assert.ok(b.sources.length >= 2, `${b.id} needs at least 2 sources`)
    assert.ok(
      b.sources.some((s) => s.free),
      `${b.id} needs at least 1 free-to-read source`,
    )
    for (const s of b.sources) {
      assert.ok(s.url.startsWith('https://'), `${b.id} source must use https://`)
    }
  }
})

test('every breakthrough painting exists at 1024x576 WebP with no unused files', () => {
  const dir = path.resolve('public/art/breakthroughs')
  const expected = breakthroughs.map((b) => path.basename(b.art)).sort()
  const actual = fs.readdirSync(dir).filter((f) => f.endsWith('.webp')).sort()
  assert.deepEqual(actual, expected)
  for (const b of breakthroughs) {
    const abs = path.resolve('public', b.art)
    assert.ok(fs.existsSync(abs), `Missing ${b.art}`)
    const stat = fs.statSync(abs)
    assert.ok(stat.size > 25000, `${b.art} looks unexpectedly small (${stat.size} bytes)`)
    assert.deepEqual(readWebpDimensions(abs), [1024, 576], `${b.art} must be 1024x576`)
  }
})

test('every age music track and the breakthrough unveiling fanfare exist on disk', () => {
  const audioDir = path.resolve('public/audio/breakthroughs')
  const expected = [...ages.map((a) => path.basename(a.music)), path.basename(fanfare)].sort()
  const actual = fs.readdirSync(audioDir).filter((f) => f.endsWith('.mp3')).sort()
  assert.deepEqual(actual, expected)
  for (const rel of [...ages.map((a) => a.music), fanfare]) {
    const abs = path.resolve('public', rel)
    assert.ok(fs.existsSync(abs), `Missing audio ${rel}`)
    const stat = fs.statSync(abs)
    assert.ok(stat.size > 50000, `${rel} looks unexpectedly small (${stat.size} bytes)`)
  }
})

test('story pack validator accepts valid private packs and rejects unsafe URLs, unknown unlocks, and executable fields', () => {
  const samplePack = {
    id: 'harbor-chemistry',
    title: 'Harbor Chemistry Notes',
    breakthroughs: [
      {
        id: 'indigo-vats',
        title: 'Natural Indigo Vats',
        era: 'c. 2000 BCE – 1800',
        place: 'Indus Valley · West Africa · Bengal',
        hook: 'Indigo turns blue only after cloth leaves the vat and meets oxygen in the air.',
        nugget: 'Fermentation vats reduced insoluble blue indigotin into pale yellow leuco-indigo so fibers could bind it.',
        story: 'Indigo dyers across South Asia and West Africa mastered reduction chemistry long before formulas existed.',
        unlock: {
          id: 'fresh_decrees',
          title: 'Buy a fresh set of decrees',
          summary: 'Reuse an existing Meridian unlock cleanly.',
        },
        spark: { kind: 'writing', text: 'Finish a writing task' },
        art: 'art/indigo-vats.webp',
        question: {
          prompt: 'When does indigo-dyed cloth turn its signature deep blue?',
          choices: ['When exposed to oxygen in the air after leaving the vat.', 'While boiling in salt brine.'],
          answer: 0,
          explanation: 'Oxidation in air turns soluble yellow-green leuco-indigo back into insoluble blue indigotin.',
        },
        sources: [
          { title: 'Indigo', publisher: 'Britannica', url: 'https://www.britannica.com/technology/indigo-dye', free: true },
          { title: 'Indigo History', publisher: 'Science History Institute', url: 'https://www.sciencehistory.org/', free: true },
        ],
      },
    ],
  }
  assert.deepEqual(validateStoryPack(samplePack), [])

  const badPack = structuredClone(samplePack)
  badPack.rules = 'gold += 999'
  badPack.breakthroughs[0].unlock.id = 'invented_cheat_rule'
  badPack.breakthroughs[0].art = '../secret.webp'
  badPack.breakthroughs[0].sources[0].url = 'javascript:alert(1)'
  const errors = validateStoryPack(badPack).join(' ')
  assert.match(errors, /executable code/)
  assert.match(errors, /unknown unlock/)
  assert.match(errors, /safe relative art path/)
  assert.match(errors, /safe https:\/\/ URL/)

  const brokenCatalog = structuredClone(catalog.raw)
  brokenCatalog.breakthroughs = brokenCatalog.breakthroughs.slice(0, 3)
  assert.throws(() => compileBreakthroughs(brokenCatalog))
})

test('breakthrough prompts and curatorial docs stay in sync and contain no local paths', () => {
  const artMd = fs.readFileSync(path.resolve('ART.md'), 'utf8')
  const musicMd = fs.readFileSync(path.resolve('MUSIC.md'), 'utf8')
  const assetsMd = fs.readFileSync(path.resolve('ASSETS.md'), 'utf8')
  const curatorialMd = fs.readFileSync(path.resolve('docs/history-of-science.md'), 'utf8')
  const catalogJson = fs.readFileSync(path.resolve('public/breakthroughs.json'), 'utf8')

  for (const b of breakthroughs) {
    assert.ok(artMd.includes(`public/${b.art}`), `ART.md should document public/${b.art}`)
    assert.ok(curatorialMd.includes(`id="${b.id}"`), `docs/history-of-science.md should document ${b.id}`)
  }
  assert.deepEqual(readWebpDimensions(path.resolve('public/art/breakthroughs-hall.webp')), [1024, 576])
  assert.ok(artMd.includes('public/art/breakthroughs-hall.webp'), 'ART.md should document breakthroughs-hall.webp')
  for (const rel of ['docs/story-packs/sample-pack/art/indigo-vats.webp', 'docs/story-packs/sample-pack/art/tidal-mills.webp']) {
    assert.deepEqual(readWebpDimensions(path.resolve(rel)), [1024, 576])
    assert.ok(artMd.includes(rel), `ART.md should document ${rel}`)
  }
  for (const age of ages) {
    assert.ok(musicMd.includes(`public/${age.music}`), `MUSIC.md should document public/${age.music}`)
  }
  assert.ok(musicMd.includes(`public/${fanfare}`), `MUSIC.md should document public/${fanfare}`)
  assert.ok(assetsMd.includes('public/art/breakthroughs/'), 'ASSETS.md should credit breakthrough art')
  assert.ok(assetsMd.includes('public/audio/breakthroughs/'), 'ASSETS.md should credit breakthrough music')

  for (const [name, content] of [
    ['public/breakthroughs.json', catalogJson],
    ['docs/history-of-science.md', curatorialMd],
    ['ART.md', artMd],
    ['MUSIC.md', musicMd],
    ['ASSETS.md', assetsMd],
  ]) {
    assert.doesNotMatch(content, /\/Users\/|C:\\Users\\/i, `${name} must not leak local machine paths`)
  }
})
