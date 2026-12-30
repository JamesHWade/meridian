// Single source of truth for Meridian's history-of-science breakthroughs
// across all six ages, plus validation reusable for private story packs (#99).

import catalogData from './breakthroughs.json' with { type: 'json' }

const SAFE_ID = /^[a-z][a-z0-9-]{1,48}$/
const SAFE_REL = (v) =>
  typeof v === 'string' &&
  v.length > 0 &&
  !v.startsWith('/') &&
  !v.includes('..') &&
  !v.includes('\\') &&
  /^[a-zA-Z0-9._/-]+$/.test(v)

const SAFE_HTTPS = (v) => {
  if (typeof v !== 'string') return false
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && Boolean(u.hostname)
  } catch {
    return false
  }
}

const NON_EMPTY = (v) => typeof v === 'string' && v.trim().length > 0
const wordCount = (text) =>
  typeof text === 'string' && text.trim() ? text.trim().split(/\s+/).length : 0

export const LIVE_UNLOCKS = new Set([
  'fresh_decrees',
  'fourth_plan_slot',
  'extra_dispatch_build',
  'swap_batch',
  'preview_tomorrow_decrees',
  'two_wonders_region',
])

export function readingMinutes(text, wpm = 220) {
  const words = wordCount(text)
  return words ? Math.max(0.5, Math.round((words / wpm) * 10) / 10) : 0
}

export function validateSource(source, prefix = 'Source') {
  const errors = []
  if (!source || typeof source !== 'object') return [`${prefix} must be an object.`]
  if (!NON_EMPTY(source.title)) errors.push(`${prefix} requires a title.`)
  if (!NON_EMPTY(source.publisher)) errors.push(`${prefix} requires a publisher.`)
  if (!SAFE_HTTPS(source.url)) errors.push(`${prefix} requires a safe https:// URL.`)
  if (typeof source.free !== 'boolean') errors.push(`${prefix} must specify boolean free.`)
  return errors
}

export function validateQuestion(question, prefix = 'Question') {
  const errors = []
  if (!question || typeof question !== 'object') return [`${prefix} must be an object.`]
  if (!NON_EMPTY(question.prompt)) errors.push(`${prefix} requires a prompt.`)
  if (!Array.isArray(question.choices) || question.choices.length < 2 || question.choices.length > 5) {
    errors.push(`${prefix} must provide between 2 and 5 choices.`)
  } else if (!question.choices.every(NON_EMPTY)) {
    errors.push(`${prefix} choices must all be non-empty strings.`)
  }
  if (
    !Number.isInteger(question.answer) ||
    !Array.isArray(question.choices) ||
    question.answer < 0 ||
    question.answer >= question.choices.length
  ) {
    errors.push(`${prefix} answer index is out of range.`)
  }
  if (!NON_EMPTY(question.explanation)) errors.push(`${prefix} requires an explanation.`)
  return errors
}

export function validateBreakthrough(entry, { knownUnlocks = null, requireFullCatalog = true } = {}) {
  const errors = []
  const label = `Breakthrough ${entry?.id || '(unknown)'}`
  if (!entry || typeof entry !== 'object') return ['Breakthrough entry must be an object.']
  if (!SAFE_ID.test(entry.id || '')) errors.push(`${label} has an invalid id.`)
  if (!NON_EMPTY(entry.title)) errors.push(`${label} requires a title.`)
  if (!NON_EMPTY(entry.era)) errors.push(`${label} requires an era label.`)
  if (!NON_EMPTY(entry.place)) errors.push(`${label} requires a place.`)
  if (!NON_EMPTY(entry.hook)) errors.push(`${label} requires a hook.`)
  if (!NON_EMPTY(entry.nugget)) errors.push(`${label} requires a nugget.`)
  if (!NON_EMPTY(entry.story)) {
    errors.push(`${label} requires a story.`)
  } else if (requireFullCatalog) {
    const words = wordCount(entry.story)
    if (words < 150 || words > 300) {
      errors.push(`${label} story should be ~1 minute to read (150–300 words, got ${words}).`)
    }
  }
  if (requireFullCatalog && !NON_EMPTY(entry.harm)) {
    errors.push(`${label} requires a harm note.`)
  }
  if (!entry.unlock || typeof entry.unlock !== 'object') {
    errors.push(`${label} requires an unlock object.`)
  } else {
    if (!NON_EMPTY(entry.unlock.id) || !/^[a-z][a-z0-9_]{1,48}$/.test(entry.unlock.id)) {
      errors.push(`${label} unlock requires a safe id.`)
    } else if (knownUnlocks && !knownUnlocks.has(entry.unlock.id)) {
      errors.push(`${label} references unknown unlock id: ${entry.unlock.id}.`)
    }
    if (!NON_EMPTY(entry.unlock.title) || !NON_EMPTY(entry.unlock.summary)) {
      errors.push(`${label} unlock requires title and summary.`)
    }
  }
  if (!entry.spark || typeof entry.spark !== 'object') {
    errors.push(`${label} requires a spark object.`)
  } else if (!NON_EMPTY(entry.spark.kind) || !NON_EMPTY(entry.spark.text)) {
    errors.push(`${label} spark requires kind and text.`)
  }
  if (!SAFE_REL(entry.art)) errors.push(`${label} requires a safe relative art path.`)
  errors.push(...validateQuestion(entry.question, `${label} question`))
  if (!Array.isArray(entry.sources) || entry.sources.length < 2) {
    errors.push(`${label} requires at least 2 reliable sources.`)
  } else {
    entry.sources.forEach((s, i) => errors.push(...validateSource(s, `${label} source ${i + 1}`)))
    if (!entry.sources.some((s) => s?.free === true)) {
      errors.push(`${label} requires at least one free-to-read source.`)
    }
  }
  return errors
}

export function validateBreakthroughs(data) {
  const errors = []
  if (!data || typeof data !== 'object') return ['Breakthrough catalog must be an object.']
  if (data.fanfare !== undefined && !SAFE_REL(data.fanfare)) {
    errors.push('Catalog fanfare must be a safe relative audio path.')
  }
  if (!Array.isArray(data.ages) || data.ages.length !== 6) {
    errors.push('Catalog must define 6 ages.')
  }
  const ageIds = new Set()
  const ageNumbers = new Set()
  for (const age of data.ages || []) {
    if (!SAFE_ID.test(age?.id || '') || !Number.isInteger(age?.age) || age.age < 1 || age.age > 6) {
      errors.push(`Age ${age?.id || '(unknown)'} requires a valid id and age number 1..6.`)
    }
    if (!NON_EMPTY(age?.name) || !NON_EMPTY(age?.era) || !NON_EMPTY(age?.summary)) {
      errors.push(`Age ${age?.id || '(unknown)'} requires name, era, and summary.`)
    }
    if (!SAFE_REL(age?.music)) {
      errors.push(`Age ${age?.id || '(unknown)'} requires a safe relative music path.`)
    }
    if (age?.id) {
      if (ageIds.has(age.id)) errors.push(`Duplicate age id: ${age.id}.`)
      ageIds.add(age.id)
    }
    if (Number.isInteger(age?.age)) {
      if (ageNumbers.has(age.age)) errors.push(`Duplicate age number: ${age.age}.`)
      ageNumbers.add(age.age)
    }
  }
  if (!Array.isArray(data.breakthroughs) || !data.breakthroughs.length) {
    errors.push('Catalog must define breakthroughs.')
    return errors
  }
  const ids = new Set()
  const unlocks = new Set()
  const perAge = new Map()
  for (const b of data.breakthroughs) {
    errors.push(...validateBreakthrough(b))
    if (b?.id) {
      if (ids.has(b.id)) errors.push(`Duplicate breakthrough id: ${b.id}.`)
      ids.add(b.id)
    }
    if (b?.unlock?.id) {
      if (unlocks.has(b.unlock.id)) errors.push(`Duplicate unlock id: ${b.unlock.id}.`)
      unlocks.add(b.unlock.id)
    }
    if (!ageIds.has(b?.ageId) || !ageNumbers.has(b?.age)) {
      errors.push(`Breakthrough ${b?.id || '(unknown)'} references an unknown age.`)
    } else {
      perAge.set(b.ageId, (perAge.get(b.ageId) || 0) + 1)
    }
  }
  for (const age of data.ages || []) {
    if (perAge.get(age.id) !== 6) {
      errors.push(`Age ${age.id} must define 6 breakthroughs (got ${perAge.get(age.id) || 0}).`)
    }
  }
  return errors
}

// Validate a private story pack (#99): packs add stories, sources, art, and questions
// using existing unlocks only, with untrusted strings and URLs strictly checked.
export function validateStoryPack(pack, knownUnlocks = KNOWN_UNLOCKS) {
  const errors = []
  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) {
    return ['Story pack must be a JSON object.']
  }
  if (!SAFE_ID.test(pack.id || '')) errors.push('Story pack requires a safe id.')
  if (!NON_EMPTY(pack.title)) errors.push('Story pack requires a title.')
  if ('rules' in pack || 'script' in pack || 'code' in pack) {
    errors.push('Story packs cannot define rules or executable code.')
  }
  if (!Array.isArray(pack.breakthroughs) || !pack.breakthroughs.length) {
    errors.push('Story pack must include at least one breakthrough.')
    return errors
  }
  const seen = new Set()
  for (const entry of pack.breakthroughs) {
    if ('rules' in (entry || {}) || 'script' in (entry || {}) || 'code' in (entry || {})) {
      errors.push(`Breakthrough ${entry?.id || '(unknown)'} cannot contain executable rules or code.`)
    }
    errors.push(...validateBreakthrough(entry, { knownUnlocks, requireFullCatalog: false }))
    if (entry?.id) {
      if (seen.has(entry.id)) errors.push(`Duplicate breakthrough id in pack: ${entry.id}.`)
      seen.add(entry.id)
    }
  }
  return errors
}

export function compileBreakthroughs(data) {
  const errors = validateBreakthroughs(data)
  if (errors.length) throw new Error('Invalid breakthroughs catalog: ' + errors.join(' '))
  const ages = data.ages.map((a) => ({ ...a }))
  const ageById = new Map(ages.map((a) => [a.id, a]))
  const breakthroughs = data.breakthroughs.map((b) => ({
    ...b,
    ageName: ageById.get(b.ageId).name,
    music: ageById.get(b.ageId).music,
    words: wordCount(b.story),
    minutes: readingMinutes(b.story),
  }))
  const index = new Map(breakthroughs.map((b) => [b.id, b]))
  const starter = breakthroughs.filter((b) => b.starter)
  const byAge = (ageOrId) =>
    breakthroughs
      .filter((b) => b.age === ageOrId || b.ageId === ageOrId)
      .sort((a, b) => a.order - b.order)
  const byId = (id) => index.get(id) || null
  return {
    version: data.version || 1,
    raw: data,
    fanfare: data.fanfare,
    ages,
    breakthroughs,
    starter,
    byAge,
    byId,
  }
}

export const catalog = compileBreakthroughs(catalogData)
export const KNOWN_UNLOCKS = new Set(catalog.breakthroughs.map((b) => b.unlock.id))
export const { ages, breakthroughs, starter: starterBreakthroughs, byAge, byId, fanfare } = catalog

// Deterministically shuffle quiz choices by breakthrough ID so the correct
// option is spread across A–D without mutating the catalog or requiring pack
// authors to hand-shuffle their JSON.
export function shuffledChoices(entry) {
  const choices = entry?.question?.choices || []
  const answer = entry?.question?.answer ?? 0
  const items = choices.map((text, index) => ({ text, index }))
  let seed = 2166136261
  const key = String(entry?.id || '') + '|' + String(entry?.question?.prompt || '')
  for (let i = 0; i < key.length; i++) {
    seed ^= key.charCodeAt(i)
    seed = Math.imul(seed, 16777619) >>> 0
  }
  for (let i = items.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const j = seed % (i + 1)
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  const correctDisplayIndex = items.findIndex((item) => item.index === answer)
  return { items, correctDisplayIndex }
}

function encodeRelPath(rel) {
  return String(rel)
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')
}

// Merge validated private story packs (#99) with the built-in catalog. Pack
// entries are namespaced (`pack:<packId>:<id>`) so they can never collide with
// built-in breakthroughs and can be cleanly hidden if the pack is removed.
export function mergeStoryPacks(packs = [], baseCatalog = catalog) {
  const extra = []
  const loadedPacks = []
  const rejectedPacks = []
  const seenPackIds = new Set()

  for (const pack of Array.isArray(packs) ? packs : []) {
    const errors = validateStoryPack(pack, KNOWN_UNLOCKS)
    if (errors.length) {
      rejectedPacks.push({ id: pack?.id || '', title: pack?.title || 'Untitled pack', errors })
      continue
    }
    if (seenPackIds.has(pack.id)) {
      rejectedPacks.push({ id: pack.id, title: pack.title, errors: [`Duplicate story pack id: ${pack.id}.`] })
      continue
    }
    seenPackIds.add(pack.id)
    const packEntries = pack.breakthroughs.map((entry, idx) => {
      const fullId = `pack:${pack.id}:${entry.id}`
      const liveUnlock = LIVE_UNLOCKS.has(entry.unlock.id)
      const builtInUnlock = baseCatalog.breakthroughs.find((b) => b.unlock.id === entry.unlock.id)?.unlock
      return {
        ...entry,
        id: fullId,
        localId: entry.id,
        packId: pack.id,
        packTitle: pack.title,
        isPack: true,
        starter: true,
        age: 0,
        ageId: 'pack:' + pack.id,
        ageName: pack.title,
        order: idx + 1,
        unlock: {
          ...entry.unlock,
          status: liveUnlock ? 'planned' : builtInUnlock?.status || 'proposed',
        },
        art: `api/story-packs/${encodeURIComponent(pack.id)}/${encodeRelPath(entry.art)}`,
        music: baseCatalog.ages[1]?.music || 'audio/breakthroughs/golden.mp3',
        words: wordCount(entry.story),
        minutes: readingMinutes(entry.story),
      }
    })
    extra.push(...packEntries)
    loadedPacks.push({ id: pack.id, title: pack.title, description: pack.description || '', count: packEntries.length })
  }

  const all = [...baseCatalog.breakthroughs, ...extra]
  const index = new Map(all.map((b) => [b.id, b]))
  return {
    ...baseCatalog,
    breakthroughs: all,
    starter: [...baseCatalog.starter, ...extra],
    packs: loadedPacks,
    rejectedPacks,
    byId: (id) => index.get(id) || null,
  }
}
