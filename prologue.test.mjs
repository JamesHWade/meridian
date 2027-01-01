import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { follow, keepTime, penmanship, score, skyline } from './public/prologue.mjs'
import { block, hears, performance as perform, person, roles, standing as onstage, unpack, voice } from './public/prologue-cast.mjs'
import { cast } from './public/cast.mjs'
import rigs from './public/rigs.mjs'
import { ASPECT, lens } from './public/prologue-table.mjs'
import { standing } from './public/cities.mjs'
import { firstStep, prologue as words } from './public/dialogue.mjs'
import { anthem, maps, musicTracks } from './public/world.mjs'
import districts from './public/districts.json' with { type: 'json' }
import chart from './public/chart.json' with { type: 'json' }
import voices from './public/voices.json' with { type: 'json' }

const near = (a, b, slack = 1e-6) => assert.ok(Math.abs(a - b) <= slack, `${a} is not ${b}`)

test('the story keeps time with whatever recording it is given', () => {
  const same = keepTime()
  for (const t of [0, 7.5, 21, 45, 60]) near(same.story(t), t)

  // A slower take: every landmark arrives when the music does.
  const heard = { tent: 9, castle: 24, cities: 28, hush: 40, golden: 43, end: 56 }
  const slow = keepTime(heard)
  for (const [name, at] of Object.entries(heard)) near(slow.story(at), score[name])
  for (const t of [3, 12, 26, 41, 50]) near(slow.heard(slow.story(t)), t)
  let last = -1
  for (let t = 0; t < 70; t += 0.25) {
    const story = slow.story(t)
    assert.ok(story > last, 'the story ran backwards at ' + t)
    last = story
  }

  // Marks written down out of order would fold time. Ignore them instead.
  const muddled = keepTime({ ...heard, castle: 8 })
  for (const t of [0, 8, 30]) near(muddled.story(t), t)
  assert.deepEqual(Object.keys(anthem).filter((name) => !(name in score)), [], 'world.json names a mark the story does not have')
})

test('the larger paintings match the ones they stand in for', () => {
  const size = (file) => {
    const b = fs.readFileSync(file)
    if (b.toString('latin1', 12, 16) === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
  }
  const { art } = maps[0]
  const paintings = ['chart', 'golden-age', art + '-wild', ...districts[art].map((_, n) => `${art}-${n}`)].map((name) => name + '.webp')
  assert.deepEqual(fs.readdirSync('public/art/fine').sort(), paintings.sort())
  for (const name of paintings) {
    const large = size('public/art/fine/' + name)
    size('public/art/' + name).forEach((side, n) => near(large[n], side * 2.5, 0.51))
    assert.ok(Math.max(...large) <= 4096, name + ' is too big for some graphics cards')
  }
})

test('the camera can put the lamp under the pointer from any angle', () => {
  for (const view of [
    { x: 0.5, y: 0.5, span: 1, pitch: 0, yaw: 0 },
    { x: 0.52, y: 0.41, span: 0.48, pitch: 0.72, yaw: 0.14 },
    { x: 0.5, y: 0.5, span: 1.1, pitch: 0.2, yaw: -0.07 },
  ])
    for (const [w, h] of [[1440, 900], [390, 844]])
      for (const [u, v] of [[0.5, 0.5], [0.2, 0.7], [0.8, 0.3]]) {
        const eye = lens(view, w, h)
        const { x, y } = eye.project(u, v)
        const back = eye.unproject(x, y)
        near(back[0], u, 1e-4)
        near(back[1], v, 1e-4)
      }
  // Seen from straight above, the sheet is exactly the map it turns into.
  const flat = lens({ x: 0.5, y: 0.5, span: 1, aspect: ASPECT }, 1000, 1000 * ASPECT)
  near(flat.project(0, 0).x, 0)
  near(flat.project(1, 1).y, 1000 * ASPECT, 1e-3)
})

test('the pop-up book ends with every city the game would build', () => {
  const sheets = districts[maps[0].art]
  sheets.forEach(({ pieces }, city) => {
    const left = skyline.filter((s) => s.city === city && s.born < score.hush && s.gone > score.hush).map((s) => s.piece)
    assert.deepEqual(new Set(left), new Set(standing(pieces, 24)), maps[0].art + ' ' + city)
  })
  for (const { born, gone } of skyline) assert.ok(Number.isFinite(born) && gone > born)
  near(Math.min(...skyline.map((s) => s.born)), score.tent)
  assert.ok(skyline.some((s) => s.born === score.castle && s.city === 0), 'nothing goes up on the big chord')
})

test('the opening’s lines are finished, readable and in order', () => {
  const told = [words.chart, ...[0, 1, 3, 13].map(words.ideas), words.mist, words.rise, words.yours(true), words.yours(false)]
  for (const lines of told) {
    let end = 0
    for (const [from, to, who, text] of lines) {
      assert.ok(from >= end, 'two people talking at once: ' + text)
      end = to
      assert.ok(who)
      assert.doesNotMatch(text, /undefined|null|NaN|['"]/, text)
      // Slow readers get about 15 characters a second, and a moment to look up.
      assert.ok(to - from >= Math.max(1.4, text.length / 15), `${text} is up for only ${(to - from).toFixed(1)} seconds`)
    }
  }
  assert.ok(words.rise.at(-1)[1] < score.end)
  assert.equal(words.guesses.length, maps[0].sites.length)
  // The joke about the fire depends on the music stopping for it.
  const once = words.rise.find(([, , who]) => who === 'burnt')
  assert.ok(once[0] >= score.hush && once[1] <= score.golden)
})

// Everything anybody can say, as [who, text].
const counts = Array.from({ length: 41 }, (_, n) => n)
const scenes = [words.chart, ...counts.map(words.ideas), words.mist, words.rise, words.yours(true), words.yours(false)]
const spoken = new Map([
  ...scenes.flat().map(([, , who, text]) => [text, who]),
  ...[true, false].map((grown) => [words.choose(grown), 'tolliver']),
  ...words.chosen.map((text) => [text, 'tolliver']),
  ...[true, false].map((built) => [words.builder(built), 'mason']),
])

test('every line in the opening has been recorded, word for word', () => {
  const files = new Set(fs.readdirSync('public/audio/voices'))
  for (const [text, who] of spoken) {
    const said = voice(text)
    assert.ok(said, `“${text}” has no recording. See VOICES.md.`)
    assert.ok(files.delete(said.file + '.mp3'), said.file + ' is missing or used twice')
    assert.equal(said.words.length, text.split(' ').length, text)
    said.words.forEach((at, n) => assert.ok(at >= (said.words[n - 1] ?? 0) && at < said.seconds, `${text}: word ${n}`))
    for (const [part, track] of Object.entries(said.lips)) {
      const open = unpack(track)
      near(open.length, said.seconds * 30, 1)
      assert.ok(open.every((v) => v >= 0 && v <= 1.21), `${text}: ${part}`)
    }
    // Faces come from the same place as voices.
    assert.equal(said.file[0], person(who)[0], 'somebody else recorded this: ' + text)
  }
  assert.deepEqual([...files], [], 'nobody says these any more')
  assert.deepEqual(Object.keys(voices).filter((text) => !spoken.has(text)), [])
})

test('everybody has a job, a rig and all their paintings', () => {
  const drawn = new Set(fs.readdirSync('public/art/cast'))
  for (const who in roles) {
    const { skin } = roles[who]
    assert.ok(cast[person(who)].role, who)
    // A beak needs no ee and no oh. Some mouths borrow the paint of another.
    const painted = Object.entries(rigs[skin].mouths).filter(([name, mouth]) => name !== 'shut' && !mouth.paint)
    for (const part of ['neutral', 'blink', ...painted.map(([name]) => name)]) assert.ok(drawn.delete(`${skin}-${part}.webp`), skin + ' ' + part)
  }
  assert.deepEqual([...drawn], [], 'nobody wears these')
  // Everybody who is in the story gets to say what they are there for.
  assert.deepEqual(new Set([...spoken.values()].map(person)), new Set(['hartley', 'tolliver', 'maud', 'ashlar']))
})

test('people arrive before they speak, stay to listen and never share a spot', () => {
  for (const lines of scenes) {
    const spans = block(lines)
    for (const side of ['left', 'right'])
      spans[side].forEach(([from, to, who], n) => {
        assert.equal(roles[who].side, side)
        assert.ok(to > from, who + ' leaves before arriving')
        assert.ok(from >= (spans[side][n - 1]?.[1] ?? -9), who + ' stands on somebody')
      })
    lines.forEach(([from, , who, text], n) => {
      const here = spans[roles[who].side]
      assert.equal(onstage(here, from), who, 'who says ' + text)
      // Nobody leaves in the middle of a word.
      const until = here.find((span) => from >= span[0] && from < span[1])[1]
      assert.ok(until > from + voice(text).seconds - 0.3, `${who} leaves ${(from + voice(text).seconds - until).toFixed(2)} seconds too soon: ${text}`)
      if (n) assert.ok(until >= from + 1)
    })
  }
  // One person in two poses changes on the spot. Two people take turns.
  const { left } = block([[1, 3, 'ashlar', 'a'], [3.4, 5, 'mason', 'b'], [5.7, 7, 'hartley', 'c'], [15, 16, 'hartley', 'd']])
  assert.deepEqual(left.map(([, , who]) => who), ['ashlar', 'mason', 'hartley', 'hartley'])
  near(left[0][1], left[1][0])
  assert.ok(left[2][0] > left[1][1] && left[3][0] > left[2][1] + 5)
  // Told to go, they go.
  assert.equal(onstage(block([[1, 3, 'tolliver', 'a'], [2, 4, 'tolliver'], [3, 9, 'hartley', 'b']]).right, 4.1), null)
})

test('the pen never jumps, and the ink waits for it', () => {
  const hand = penmanship(chart.nib, 6, 14, 17)
  let [x, y, , ink] = hand.at(5.9)
  for (let t = 5.9; t < 17.2; t += 1 / 60) {
    const [u, v, high, drawn] = hand.at(t)
    const went = Math.hypot(u - x, (v - y) * ASPECT)
    assert.ok(went <= (high ? 3.2 : 1.6), `the pen moved ${went.toFixed(1)}% of the sheet in a frame at ${t.toFixed(2)}`)
    assert.ok(high >= 0 && high <= 1 && drawn >= ink - 1e-9)
    ;[x, y, ink] = [u, v, drawn]
  }
  near(hand.at(17.1)[3], 1.03, 1e-3)
  // The lamp and the camera follow at a walk.
  for (let t = 6; t < 17; t += 1 / 60) {
    const [[a, b], [c, d]] = [hand.near(t, 1), hand.near(t + 1 / 60, 1)]
    assert.ok(Math.hypot(a - c, (b - d) * ASPECT) < 0.8, 'the camera lurches at ' + t.toFixed(2))
  }
})

test('nobody is interrupted', () => {
  const { heard } = keepTime(anthem)
  for (const lines of scenes)
    lines.forEach(([from, to, , text], n) => {
      const until = lines[n + 1]?.[0] ?? to
      // The last scene keeps time with the music, so measure it on that clock.
      const room = lines === words.rise ? heard(until) - heard(from) : until - from
      assert.ok(room >= voice(text).seconds, `“${text}” needs ${voice(text).seconds} seconds and has ${room.toFixed(2)}`)
    })
})

test('every performance holds together from before the line to long after it', () => {
  const within = (pose, name, t) => {
    for (const [part, most] of Object.entries(limits))
      for (const v of [pose[part] ?? 0].flat(2)) assert.ok(Math.abs(v) <= most, `${name} ${part} is ${v} at ${t.toFixed(2)}`)
  }
  const limits = { tilt: 0.16, turn: 32, gaze: 19, lids: 1, wide: 10, brows: 28, smile: 20, ears: 0.4, squash: 0.08, prop: 60 }
  for (const text of spoken.keys()) {
    const part = perform(text)
    const poses = new Set()
    for (let t = -0.7; t < part.seconds + 6; t += 0.05) {
      const pose = part.score(t)
      within(pose, part.file, t)
      for (const name of ['ah', 'ee', 'oh', 'press', 'tuck', 'loud']) assert.ok(Number.isFinite(part.say(name, t)))
      poses.add(JSON.stringify(pose))
    }
    assert.ok(poses.size > 8, part.file + ' only stands there')
    // The mouth is closed before the first word and after the last.
    assert.equal(part.say('ah', -0.2) + part.say('ah', part.seconds + 0.2), 0)
  }
  // Listening is a performance too.
  const skins = new Set(Object.values(roles).map((r) => r.skin))
  for (const [name, play] of Object.entries(hears)) {
    const [skin, file] = name.split(' ')
    const said = Object.values(voices).find((v) => v.file === file)
    assert.ok(skins.has(skin) && said, name)
    const score = play(said.words, said.seconds - 0.1)
    for (let t = -0.3; t < said.seconds + 6; t += 0.05) within(score(t), name, t)
  }
})

test('what was sent to be recorded is what the game says', () => {
  const { cast, lines } = JSON.parse(fs.readFileSync('prologue/voices/script.json', 'utf8'))
  assert.deepEqual(new Set(lines.map((l) => l.said)), new Set(spoken.keys()))
  for (const line of lines) {
    assert.equal(voices[line.said].file, line.id)
    assert.ok(fs.existsSync('prologue/voices/' + line.take), line.take)
    assert.match(cast[line.who]?.id || '', /^\w{20}$/, 'which voice is ' + line.who)
  }
})

test('the first thing the fox suggests is true', () => {
  const next = { id: 't1', title: 'Write the first page.' }
  const fresh = firstStep({ id: 'moth', name: 'Moth', built: 0 }, next)
  assert.match(fresh.text, /Moth it is\. “Write the first page” is ready/)
  assert.match(fresh.text, /tent/)
  assert.deepEqual([fresh.act, fresh.id], ['task', 't1'])
  // Nobody with a castle is promised a tent.
  assert.doesNotMatch(firstStep({ id: 'moth', name: 'Moth', built: 14 }, next).text, /tent/)
  assert.deepEqual([firstStep({ id: 'moth', name: 'Moth' }).act, firstStep({ id: 'moth', name: 'Moth' }).id], ['new', 'moth'])
  assert.equal(firstStep('').act, 'pick')
})

test('the opening has its music, its map and names of its own', () => {
  for (const cue of ['overture', 'anthem']) assert.ok(fs.existsSync('public/' + musicTracks[cue][0]), cue + ' is missing')
  let last = 0
  for (const [x, y, at] of chart.nib) {
    assert.ok(x >= -5 && x <= 105 && y >= -5 && y <= 105 && at >= last)
    last = at
  }
  // This stylesheet loads with all the others. A shared animation name would
  // quietly replace one of theirs.
  const read = (f) => fs.readFileSync('public/' + f, 'utf8')
  const frames = (css) => [...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1])
  const others = fs.readdirSync('public').filter((f) => f.endsWith('.css') && f !== 'prologue.css').flatMap((f) => frames(read(f)))
  assert.deepEqual(frames(read('prologue.css')).filter((name) => others.includes(name)), [])
})

test('the camera eases between marks and holds the last one', () => {
  const marks = [[1, [0, 10]], [3, [2, 20]]]
  assert.deepEqual(follow(0, marks), [0, 10])
  assert.deepEqual(follow(2, marks), [1, 15])
  assert.deepEqual(follow(9, marks), [2, 20])
})

test('every rig chin runs right-to-left and mouth rings clear spectacles', () => {
  for (const [name, rig] of Object.entries(rigs)) {
    for (const [shape, mouth] of Object.entries(rig.mouths || {})) {
      if (!mouth.chin) continue
      assert.ok(mouth.chin[0][0] > mouth.chin.at(-1)[0], `${name}.${shape}.chin must run right-to-left`)
    }
    if (rig.rims && rig.ring) {
      const lowRim = rig.rims[0][1] + rig.rims[0][3]
      assert.ok(rig.ring[1] >= lowRim, `${name}.ring overlaps spectacles (${rig.ring[1]} < ${lowRim})`)
    }
  }
  assert.equal(rigs.owl.prop.apart, true)
})
