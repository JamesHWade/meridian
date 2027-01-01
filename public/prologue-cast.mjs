// Who is in the opening, where they stand and how they play it. Each line is a
// recording, a mouth that says it and a small performance. The performances hang on
// the words, so a line can be recorded again without acting it again. See ../VOICES.md.
//
// People come on before they speak and stay to listen. Whoever is listening has a
// performance too, or at least good manners.
//
// Without sound the mouths still move. Without WebGL 2 or motion, still portraits
// speak instead.

import { act, keyed, pulse } from './acting.mjs'
import { PAD, SIZE, SPAN, dress, stage, strike } from './puppet.mjs'
import rigs from './rigs.mjs'
import voices from './voices.json' with { type: 'json' }

// Everybody has a side. A second painting of somebody is a role of its own. `front`
// marks the ones painted facing you. The others look towards the middle. `shift` moves
// somebody in from the edge of the window, by a share of their width.
export const roles = {
  hartley: { side: 'left', skin: 'stag' },
  herald: { side: 'left', skin: 'herald', as: 'hartley', shift: 0.035 },
  rue: { side: 'left', skin: 'rue', as: 'hartley' },
  ashlar: { side: 'left', skin: 'badger', size: 0.86, shift: 0.06 },
  mason: { side: 'left', skin: 'mason', as: 'ashlar', size: 0.86, shift: 0.1 },
  tolliver: { side: 'right', skin: 'fox' },
  scribe: { side: 'right', skin: 'scribe', as: 'tolliver' },
  shrug: { side: 'right', skin: 'shrug', as: 'tolliver', front: true },
  burnt: { side: 'right', skin: 'burnt', as: 'tolliver', front: true, lead: 0.16 },
  maud: { side: 'right', skin: 'owl' },
  offer: { side: 'right', skin: 'offer', as: 'maud' },
  calm: { side: 'right', skin: 'calm', as: 'maud' },
}
/** Whose face this is, whichever painting is up. */
export const person = (who) => roles[who]?.as || who

// ---------------------------------------------------------------------------
// Blocking.

const LEAD = 0.46 // On stage this long before the first word.
const CLEAR = 0.2 // Somebody else needs this long to get out of the way.
const LULL = 2.7 // Nobody stands about through a silence longer than this.

/**
 * Who stands where, and when, as [from, to, who] for each side. A cue is
 * [from, to, who, words]. One without words puts somebody on stage until `to`.
 */
export function block(cues) {
  const talk = cues.filter((cue) => cue[3])
  // The end of the conversation that is going on at this moment.
  const lull = (from) => {
    let end = from
    for (const [start, to] of talk) if (start >= from - 0.01 && start - end < LULL) end = Math.max(end, to)
    return end + 0.3
  }
  const out = { left: [], right: [] }
  for (const [from, to, who, words] of cues) {
    const { side, lead = LEAD } = roles[who]
    const last = out[side].at(-1)
    const until = words ? lull(to) : to
    let start = words ? from - lead : from
    if (last && person(last[2]) === person(who) && last[1] >= start) {
      if (last[2] === who) {
        last[1] = until
        continue
      }
      // The same person strikes another pose, just ahead of the word.
      start = words ? from - 0.2 : from
      last[1] = start
    } else if (last) last[1] = Math.min(last[1], Math.max(last[0], start - CLEAR))
    out[side].push([start, until, who])
  }
  return out
}
export const standing = (spans, t) => spans.find(([from, to]) => t >= from && t < to)?.[2] ?? null

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-'
const MOST = 1.2
/** What the mouth does, thirty times a second. The other half of pack() in prologue/voices.py. */
export const unpack = (track) => Float32Array.from(track, (letter) => (LETTERS.indexOf(letter) / 63) * MOST)

/** The recording of a caption: its file, its length and when each word starts. */
export const voice = (text) => voices[text]

// ---------------------------------------------------------------------------
// The performances. `w` holds when each word starts. Pixels are those of the
// 1254 px painting. x runs towards the caption, except for the shrugging and the burnt
// fox, who are painted facing you and stand on its right.

const up = (a, b = a) => [[a, 0], [b, 0]] // prettier-ignore
const worried = (lift, slant) => [[lift, slant], [lift, -slant]] // prettier-ignore
// The quill turns on its nib. He stops now and then to think.
const scribble = (t, much = 1) => [0, 0, much * ease(1.7 + 2.4 * Math.sin(t * 1.7)) * (0.02 * Math.sin(t * 27) + 0.011 * Math.sin(t * 43 + 1))]

const scores = {
  // He has practised this in front of a mirror.
  'h-dark': (w) => (t) => ({
    tilt: keyed(t, 0.06, [[w[0], -0.03, 0.7], [w[2] + 0.5, -0.055, 0.5], [w[5] - 0.12, 0.07, 0.45, 1.1]]),
    turn: keyed(t, [2, 16], [[w[0], [6, -6], 0.8], [w[3] - 0.1, [-12, -2], 0.4], [w[5] - 0.12, [16, 10], 0.45]]),
    gaze: keyed(t, [4, 10], [[0.02, [4, -1], 0.12], [w[2] + 0.1, [6, -6], 0.12], [w[3] - 0.15, [-7, 0], 0.1], [w[5] - 0.15, [8, 1], 0.1]]),
    lids: keyed(t, 0.6, [[0.02, 0, 0.3], [w[5] - 0.1, 0.34, 0.35]]),
    brows: keyed(t, up(-2), [[w[2] - 0.05, up(12), 0.4], [w[5] - 0.12, up(-7), 0.35]]),
    ears: keyed(t, [0, 0], [[w[5] - 0.1, [-0.07, 0.07], 0.4]]),
    prop: keyed(t, [0, 12, 0], [[w[2] - 0.1, [2, -16, -0.015], 0.6], [w[5] - 0.1, [0, 8, 0.01], 0.4]]),
  }),
  // The lamp first, then the owl, then the joke.
  'm-dark': (w, end) => (t) => ({
    tilt: keyed(t, 0.03, [[w[0], 0.075, 0.45], [w[4] - 0.1, 0.01, 0.35], [w[5], 0.06, 0.3, 1.2]]),
    turn: keyed(t, [16, 4], [[w[2] - 0.1, [6, -8], 0.4], [w[4] - 0.1, [14, -4], 0.3], [w[5], [8, 5], 0.35]]),
    gaze: keyed(t, [13, 1], [[w[2] - 0.1, [3, 1], 0.1], [w[4] - 0.15, [13, 5], 0.09], [w[5] - 0.05, [12, -1], 0.09]]),
    lids: keyed(t, 0.12, [[w[3], 0.05, 0.2], [w[5], 0.42, 0.3], [end + 0.3, 0.16, 0.3]]),
    brows: keyed(t, up(5), [[w[2] - 0.1, up(12), 0.25], [w[5], worried(5, 4), 0.3]]),
    prop: keyed(t, [0, 34, 0], [[-0.25, [6, -34, 0.03], 0.55, 1.4], [w[4] - 0.1, [14, -44, 0.04], 0.3, 1.4], [end, [0, -8, 0], 0.6]]),
  }),
  // As he was saying.
  'h-without': (w, end) => (t) => ({
    tilt: keyed(t, -0.05, [[w[2], 0.03, 0.35], [w[3] - 0.05, -0.045, 0.4], [w[5], 0.045, 0.35, 1.3]]),
    turn: keyed(t, [16, -4], [[w[2], [2, 4], 0.35], [w[3] - 0.05, [-14, -8], 0.45], [w[5], [10, 6], 0.4]]),
    gaze: keyed(t, [14, 1], [[w[1] + 0.05, [2, 0], 0.09], [w[3] - 0.1, [-8, -4], 0.1], [w[5] - 0.05, [7, 5], 0.1], [end + 0.1, [3, 0], 0.1]]),
    lids: keyed(t, 0.42, [[w[1], 0.06, 0.2], [w[5], 0.24, 0.25], [end + 0.1, 0.05, 0.2]]),
    brows: keyed(t, up(-4), [[w[1], up(3, 9), 0.25], [w[4] - 0.05, up(14), 0.25], [w[5] + 0.1, up(5), 0.3]]),
    prop: keyed(t, [0, 0, 0], [[w[3] - 0.05, [-10, -14, -0.02], 0.4], [w[5], [10, 8, 0.015], 0.4]]),
  }),
  // Scribbling. He looks up once, wounded, and goes back to it.
  't-drawing': (w, end) => (t) => ({
    tilt: keyed(t, 0.06, [[w[3] - 0.08, -0.06, 0.18, 1.6], [end - 0.2, 0.055, 0.25]]),
    turn: keyed(t, [-5, 12], [[w[3] - 0.08, [16, -14], 0.18, 1.4], [end - 0.2, [2, 12], 0.25]]),
    gaze: keyed(t, [2, 12], [[w[3] - 0.14, [12, -4], 0.07], [end - 0.27, [0, 12], 0.07]]),
    lids: keyed(t, 0.3, [[w[3] - 0.14, 0, 0.09], [end - 0.27, 0.3, 0.1]]),
    wide: keyed(t, 0, [[w[3] - 0.1, 3, 0.12], [end - 0.27, 0, 0.1]]),
    brows: keyed(t, up(-2), [[w[3] - 0.1, worried(16, 11), 0.15, 1.5], [end - 0.2, up(-3), 0.25]]),
    ears: keyed(t, [-0.05, 0.05], [[w[3] - 0.08, [-0.2, 0.2], 0.2, 1.4], [end - 0.2, [-0.04, 0.04], 0.3]]),
    prop: scribble(t, 1.4 - 1.4 * pulse(t, w[3] - 0.05, 0.12, 0.7)),
  }),
  // Up with the mountains, then all the way down to the sea.
  'h-rivers': (w) => (t) => ({
    tilt: keyed(t, 0.02, [[w[0], -0.07, 0.6], [w[2] - 0.1, 0.01, 0.35], [w[4], 0.075, 0.9], [w[8], 0.01, 0.45, 1.3]]),
    turn: keyed(t, [0, 8], [[w[0], [2, -16], 0.6], [w[2] - 0.1, [-16, 0], 0.4], [w[3], [18, 10], 1.3], [w[8], [6, -2], 0.45]]),
    gaze: keyed(t, [0, 4], [[w[0], [-3, -6], 0.2], [w[2] - 0.12, [-9, 2], 0.1], [w[3], [9, 7], 1.1], [w[8], [3, 0], 0.12]]),
    lids: keyed(t, 0.1, [[w[0], 0, 0.2], [w[3], 0.22, 0.9], [w[8], 0.05, 0.2]]),
    brows: keyed(t, up(0), [[w[0], up(12), 0.35], [w[2] - 0.1, up(3), 0.3], [w[8], up(9), 0.3]]),
    prop: keyed(t, [0, 26, 0.05], [[w[0] - 0.1, [0, -16, -0.03], 0.55, 1.4], [w[2] - 0.1, [-12, 0, -0.05], 0.4], [w[3], [14, 14, 0.07], 1.3], [w[8] + 0.1, [0, -6, 0], 0.5]]),
  }),
  // The coast is done. He would like it noticed.
  't-welcome': (w) => (t) => ({
    tilt: keyed(t, 0.03, [[0.02, -0.085, 0.3, 1.6], [w[1] + 0.3, -0.04, 0.4]]),
    turn: keyed(t, [0, 8], [[0.02, [12, -20], 0.3, 1.4]]),
    gaze: keyed(t, [4, 8], [[0.02, [8, -2], 0.08], [w[1] + 0.55, [-14, 1], 0.09]]),
    lids: keyed(t, 0.2, [[0.1, 0.5, 0.25], [w[1] + 0.5, 0.25, 0.2]]),
    brows: keyed(t, up(4), [[0.05, up(16, 9), 0.25, 1.4]]),
    smile: keyed(t, [4, 2], [[0.1, [16, 8], 0.3]]),
    ears: keyed(t, [0, 0], [[0.05, [0.1, -0.08], 0.2, 2]]),
    prop: keyed(t, [0, 10, 0], [[0, [2, -26, -0.03], 0.35, 1.6]]),
  }),
  // He is telling you this in confidence by the end.
  'h-ideas': (w) => (t) => ({
    tilt: keyed(t, -0.02, [[w[3] - 0.1, -0.06, 0.25, 1.4], [w[4] - 0.08, 0.05, 0.14, 1.5], [w[6] - 0.1, 0, 0.35], [w[9], 0.085, 0.6], [w[13] + 0.35, 0.05, 0.4]]),
    turn: keyed(t, [0, 4], [[w[3] - 0.1, [8, -14], 0.3, 1.3], [w[4] - 0.08, [16, 6], 0.16, 1.4], [w[6] - 0.1, [-8, -2], 0.4], [w[9], [18, 12], 0.6]]),
    gaze: keyed(t, [2, 0], [[w[3] - 0.15, [4, -5], 0.09], [w[4] - 0.12, [5, 1], 0.08], [w[6] - 0.12, [-9, -2], 0.1], [w[8] + 0.05, [6, 2], 0.1], [w[13] + 0.3, [-6, 1], 0.1]]),
    lids: keyed(t, 0, [[w[4] - 0.08, 0.2, 0.12], [w[6] - 0.1, 0, 0.15], [w[9], 0.42, 0.5], [w[13] + 0.35, 0.2, 0.25]]),
    wide: keyed(t, 0, [[w[3] - 0.1, 2, 0.15], [w[4] - 0.1, 0, 0.12]]),
    brows: keyed(t, up(3), [[w[3] - 0.1, up(14), 0.2, 1.3], [w[4] - 0.08, up(-6), 0.12], [w[6] - 0.1, up(6), 0.25], [w[9], up(12, 2), 0.4]]),
    ears: keyed(t, [0, 0], [[w[3] - 0.1, [0.08, -0.08], 0.2, 1.8], [w[9], [-0.06, 0.06], 0.5]]),
    prop: keyed(t, [0, 0, 0], [[w[3] - 0.1, [0, -18, -0.02], 0.3, 1.4], [w[4], [0, 8, 0.01], 0.1], [w[6], [0, 0, 0], 0.4], [w[9], [-6, 12, 0], 0.6]]),
  }),
  // Pointing out what is left of the paper.
  't-ideas': (w, end, second) => (t) => ({
    tilt: keyed(t, 0.04, [[0.02, -0.05, 0.2, 1.4], [second - 0.25, 0.07, 0.3], [end - 0.5, -0.03, 0.3, 1.3]]),
    turn: keyed(t, [-2, 10], [[0.02, [14, -12], 0.2, 1.3], [second - 0.25, [-14, 12], 0.3], [second + 0.45, [12, 13], 0.4], [end - 0.5, [8, -6], 0.3]]),
    gaze: keyed(t, [0, 12], [[0.02, [12, -2], 0.07], [second - 0.3, [-9, 12], 0.08], [second + 0.4, [10, 12], 0.1], [end - 0.55, [2, -1], 0.08]]),
    lids: keyed(t, 0.24, [[0.02, 0, 0.08], [second - 0.3, 0.2, 0.12], [end - 0.55, 0, 0.1]]),
    wide: keyed(t, 0, [[0.05, 5, 0.12], [second - 0.25, 0, 0.2], [end - 0.5, 3, 0.15]]),
    brows: keyed(t, up(0), [[0.02, up(17, 14), 0.16, 1.5], [second - 0.2, up(-5), 0.25], [end - 0.5, worried(15, 12), 0.2, 1.3]]),
    ears: keyed(t, [0, 0], [[0.02, [0.09, -0.09], 0.16, 2.2], [second - 0.2, [-0.18, 0.18], 0.35]]),
    prop: scribble(t, 1 - ease(t / 0.2)),
  }),
  't-view': (w, end, second) => (t) => ({
    tilt: keyed(t, 0.04, [[0.02, -0.04, 0.2, 1.3], [second - 0.2, 0.05, 0.3], [end - 0.5, -0.05, 0.35, 1.4]]),
    turn: keyed(t, [-2, 10], [[0.02, [12, -8], 0.2], [second - 0.2, [-6, 12], 0.3], [end - 0.5, [12, -14], 0.35, 1.3]]),
    gaze: keyed(t, [0, 12], [[0.02, [11, -1], 0.07], [second - 0.25, [0, 12], 0.08], [end - 0.55, [2, -1], 0.08]]),
    lids: keyed(t, 0.24, [[0.02, 0, 0.1], [second - 0.2, 0.28, 0.2], [end - 0.5, 0.14, 0.2]]),
    brows: keyed(t, up(0), [[0.02, up(11, 8), 0.18, 1.3], [second - 0.2, up(1), 0.25], [end - 0.5, up(14, 10), 0.25, 1.3]]),
    smile: keyed(t, [0, 0], [[end - 0.6, [13, 7], 0.35]]),
    ears: keyed(t, [0, 0], [[end - 0.5, [0.08, -0.08], 0.25, 1.8]]),
    prop: scribble(t, 1 - ease(t / 0.2) + 0.9 * pulse(t, second, 0.15, end - second - 0.4)),
  }),
  // Not sorry at all.
  't-guessed': (w, end) => (t) => ({
    tilt: keyed(t, 0.05, [[w[1] - 0.1, -0.04, 0.3], [w[5] - 0.1, 0.06, 0.2, 1.5]]),
    turn: keyed(t, [-2, 10], [[w[1] - 0.1, [12, -8], 0.3], [w[5] - 0.1, [-4, 6], 0.25, 1.3]]),
    gaze: keyed(t, [0, 12], [[w[1] - 0.15, [11, -2], 0.08], [w[5] - 0.15, [-13, 0], 0.08], [end - 0.2, [2, 0], 0.08]]),
    lids: keyed(t, 0.24, [[w[1] - 0.15, 0, 0.1], [w[5], 0.18, 0.2]]),
    brows: keyed(t, up(0), [[w[1] - 0.1, up(13, 10), 0.2, 1.3], [w[5] - 0.1, up(4, 15), 0.2, 1.4]]),
    smile: keyed(t, [0, 0], [[w[7], [15, 8], 0.3]]),
    mouth: { ee: 0.5 * pulse(t, end - 0.02, 0.12, 0.9) },
    ears: keyed(t, [0, 0], [[w[5] - 0.1, [-0.14, 0.14], 0.25, 1.4]]),
    prop: scribble(t, 1 - ease(t / 0.3)),
  }),
  // Her whole job, and she is pleased you asked.
  'm-lamps': (w, end) => (t) => ({
    tilt: keyed(t, 0.02, [[w[1] - 0.1, 0.06, 0.4], [w[4], 0.02, 0.5], [end - 0.5, 0.07, 0.4, 1.2]]),
    turn: keyed(t, [12, 0], [[w[1] - 0.1, [16, 10], 0.4], [w[4], [4, 12], 0.6], [end - 0.5, [4, -4], 0.4]]),
    gaze: keyed(t, [12, 0], [[w[1] - 0.15, [13, 8], 0.09], [w[4], [6, 9], 0.3], [end - 0.55, [0, 0], 0.09]]),
    lids: keyed(t, 0.1, [[w[1] - 0.1, 0.28, 0.25], [end - 0.55, 0.06, 0.12], [end, 0.36, 0.35]]),
    brows: keyed(t, up(4), [[w[1] - 0.1, up(8), 0.25], [end - 0.5, up(11), 0.25]]),
    prop: keyed(t, [0, 4, 0], [[w[1] - 0.12, [12, -38, 0.045], 0.4, 1.5], [w[4], [4, -30, -0.03], 0.5], [end - 0.4, [0, -12, 0], 0.6]]),
  }),
  // Sleeves up, plans out, and nobody has thought about where.
  'a-where': (w, end) => (t) => ({
    tilt: keyed(t, 0.05, [[w[0], 0.085, 0.14, 1.3], [w[0] + 0.35, -0.02, 0.3], [w[4] - 0.05, 0.04, 0.25], [end + 0.15, -0.03, 0.4], [end + 0.85, 0.05, 0.35]]),
    turn: keyed(t, [4, 14], [[w[0], [8, 20], 0.14], [w[0] + 0.35, [16, -8], 0.3], [w[4] - 0.05, [6, 6], 0.25], [w[5], [14, -8], 0.3], [end + 0.45, [-14, -2], 0.3], [end + 0.95, [2, 0], 0.3]]),
    gaze: keyed(t, [5, 12], [[w[0] + 0.3, [13, -1], 0.08], [w[4] - 0.1, [7, 11], 0.08], [w[5], [13, -1], 0.08], [end + 0.4, [-13, 0], 0.08], [end + 0.9, [-5, 0], 0.08]]),
    lids: keyed(t, 0.3, [[w[0] + 0.3, 0, 0.1], [w[4] - 0.1, 0.2, 0.15], [w[5], 0, 0.1], [end + 0.95, 0.16, 0.25]]),
    brows: keyed(t, up(-5), [[w[0] + 0.35, up(5), 0.2], [w[5] - 0.1, up(15, 11), 0.2, 1.3], [end + 0.9, up(4, 16), 0.25]]),
    ears: keyed(t, [0, 0], [[w[5] - 0.05, [0.08, -0.08], 0.2, 1.8]]),
    prop: keyed(t, [0, 0, 0], [[w[0] - 0.05, [0, 16, 0], 0.12], [w[0] + 0.3, [0, -20, -0.02], 0.3, 1.5], [w[4] - 0.05, [0, 6, 0.01], 0.2], [w[5], [10, -14, -0.01], 0.3, 1.4], [end + 0.8, [0, 0, 0], 0.4]]),
  }),
  // He takes his time over the last word. Everybody knows it.
  'h-tuesday': (w) => (t) => ({
    tilt: keyed(t, -0.03, [[w[2], 0.02, 0.6], [w[6], -0.045, 0.5], [w[8] + 0.15, 0.02, 0.6], [w[10] - 0.05, 0.085, 0.35, 1.2]]),
    turn: keyed(t, [4, -8], [[w[2], [-10, -2], 0.7], [w[6], [10, -14], 0.5], [w[8] + 0.2, [-6, 2], 0.6], [w[10] - 0.05, [4, 18], 0.4]]),
    gaze: keyed(t, [4, -5], [[w[2], [-7, -2], 0.12], [w[6], [5, -5], 0.12], [w[8] + 0.35, [-8, 1], 0.1], [w[10] + 0.1, [3, 8], 0.12]]),
    lids: keyed(t, 0.05, [[w[8] + 0.35, 0.12, 0.3], [w[10] + 0.1, 0.5, 0.35]]),
    brows: keyed(t, up(4), [[w[6], up(9), 0.3], [w[8] + 0.2, worried(4, 4), 0.5], [w[10] - 0.05, worried(8, 7), 0.25]]),
    ears: keyed(t, [0.05, -0.05], [[w[8] + 0.2, [-0.05, 0.05], 0.6], [w[10], [-0.13, 0.13], 0.4]]),
    prop: keyed(t, [0, 6, 0], [[w[6], [0, -8, 0], 0.5], [w[10] - 0.1, [0, 12, 0.01], 0.4]]),
  }),
  // She has been through worse Tuesdays.
  'm-mist': (w, end) => (t) => ({
    tilt: keyed(t, 0.02, [[0.05, 0.075, 0.4], [w[4] - 0.1, -0.02, 0.35], [w[7], 0.05, 0.4]]),
    turn: keyed(t, [8, 6], [[0.05, [14, 0], 0.4], [w[4] - 0.1, [6, 14], 0.4], [w[8] - 0.05, [10, -4], 0.4]]),
    gaze: keyed(t, [8, 8], [[0.02, [13, -1], 0.09], [w[4] - 0.15, [8, 10], 0.09], [w[8] - 0.1, [2, 0], 0.09]]),
    lids: keyed(t, 0.2, [[0.05, 0.32, 0.3], [w[4] - 0.1, 0.12, 0.15], [end, 0.34, 0.35]]),
    brows: keyed(t, up(-2), [[0.05, worried(7, 5), 0.4], [w[4] - 0.1, up(10), 0.25], [w[8], up(6), 0.3]]),
    prop: keyed(t, [0, 16, 0], [[w[4] - 0.12, [12, -34, 0.035], 0.45, 1.4], [end, [0, -10, 0], 0.5]]),
  }),
  // Both hands, all the way out. It has been hers for a long time.
  'm-take': (w, end) => (t) => ({
    tilt: keyed(t, 0, [[w[0], 0.055, 0.3], [w[1] - 0.05, 0.02, 0.3], [w[3], -0.02, 0.3], [w[6], 0.06, 0.4, 1.2]]),
    turn: keyed(t, [4, 8], [[w[0], [2, 10], 0.3], [w[1] - 0.05, [6, 2], 0.3], [w[3], [12, 8], 0.4], [w[6], [2, -4], 0.4]]),
    gaze: keyed(t, [6, 9], [[w[0] + 0.1, [0, 0], 0.09], [w[2], [5, 9], 0.09], [w[3], [12, 6], 0.09], [w[6] - 0.05, [0, 0], 0.09]]),
    lids: keyed(t, 0.2, [[w[0] + 0.1, 0.06, 0.15], [w[2], 0.25, 0.2], [w[6], 0.1, 0.2], [end, 0.32, 0.4]]),
    brows: keyed(t, up(3), [[w[1] - 0.05, up(9), 0.25, 1.2], [w[6], up(12), 0.25]]),
    prop: keyed(t, [-14, 14, 0], [[w[0] - 0.05, [2, -6, 0], 0.4, 1.3], [w[1] - 0.05, [18, -16, 0], 0.4, 1.3], [end, [14, -10, 0], 0.5]]),
  }),
  'm-underneath': (w) => (t) => ({
    tilt: keyed(t, -0.05, [[0.05, 0.06, 0.4, 1.2], [w[1] - 0.1, -0.02, 0.4], [w[3], 0.045, 0.4], [w[6], 0.02, 0.4]]),
    turn: keyed(t, [16, -6], [[0.05, [12, 10], 0.4], [w[3], [6, 14], 0.4], [w[6], [6, -4], 0.4]]),
    gaze: keyed(t, [12, 2], [[w[1] - 0.15, [11, 9], 0.1], [w[5], [0, 0], 0.1]]),
    lids: keyed(t, 0.05, [[0.1, 0.45, 0.4], [w[1] - 0.1, 0.2, 0.2], [w[6], 0.4, 0.4]]),
    brows: keyed(t, up(10), [[0.05, up(3), 0.35], [w[3], up(9), 0.25], [w[6], up(5), 0.4]]),
    prop: keyed(t, [0, -8, 0], [[0.05, [0, 8, 0], 0.6], [w[3], [0, 2, 0], 0.4]]),
  }),
  // The whole arrangement, in six words.
  'a-deal': (w, end) => (t) => ({
    tilt: keyed(t, 0, [[w[0] - 0.05, 0.04, 0.2, 1.3], [w[2] - 0.05, 0.075, 0.16], [w[3] - 0.15, -0.035, 0.3], [w[5] - 0.08, 0.06, 0.14, 1.4], [end + 0.1, 0.01, 0.4]]),
    turn: keyed(t, [8, 0], [[w[0] - 0.05, [-4, 0], 0.22], [w[2] - 0.05, [-2, 12], 0.18], [w[3] - 0.15, [10, -10], 0.3], [w[5] - 0.08, [6, 12], 0.14], [end + 0.1, [14, 0], 0.4]]),
    gaze: keyed(t, [9, 0], [[w[0] - 0.1, [-4, 0], 0.08], [w[3] - 0.15, [2, 0], 0.1], [end + 0.05, [13, 4], 0.09]]),
    lids: keyed(t, 0.1, [[w[2], 0.24, 0.15], [w[3] - 0.1, 0.05, 0.15], [w[5], 0.26, 0.15]]),
    brows: keyed(t, up(2), [[w[0] - 0.05, up(4, 13), 0.2, 1.3], [w[3] - 0.1, up(9), 0.2], [w[5] - 0.08, up(-6), 0.14]]),
    smile: keyed(t, [0, 0], [[end - 0.1, [11, 5], 0.35]]),
    squash: keyed(t, 0, [[w[4] - 0.05, -0.012, 0.2], [w[5] - 0.02, 0.028, 0.09], [w[5] + 0.1, 0, 0.3, 1.6]]),
    prop: keyed(t, [0, 0, 0], [[w[4] - 0.1, [-2, -11, -0.02], 0.25, 1.2], [w[5] - 0.08, [0, 8, 0.012], 0.12], [w[5] + 0.12, [0, 0, 0], 0.35, 1.4]]),
  }),
  // He knows what the word means now.
  't-atent': (w, end) => (t) => ({
    tilt: keyed(t, 0.05, [[w[0], 0.02, 0.25], [w[2] - 0.08, 0.075, 0.18, 1.5], [end + 0.2, -0.02, 0.4]]),
    turn: keyed(t, [16, 14], [[w[2] - 0.08, [8, 2], 0.22, 1.3], [end + 0.2, [18, -4], 0.35]]),
    gaze: keyed(t, [12, 11], [[w[2] - 0.05, [-15, 0], 0.08], [end + 0.2, [13, 0], 0.08]]),
    lids: keyed(t, 0.05, [[w[2] - 0.05, 0.36, 0.14]]),
    brows: keyed(t, up(10), [[w[2] - 0.08, up(0, 12), 0.18, 1.4], [end + 0.2, up(8), 0.3]]),
    smile: keyed(t, [0, 0], [[w[2] + 0.1, [10, 5], 0.35]]),
    ears: keyed(t, [0.08, -0.08], [[w[2] - 0.08, [-0.08, 0.08], 0.2, 1.6]]),
    prop: keyed(t, [0, 20, 0], [[end + 0.1, [0, 0, 0], 0.4]]),
  }),
  // One nod is a rave review.
  'a-start': (w, end) => (t) => ({
    tilt: keyed(t, -0.03, [[w[2] - 0.1, 0.075, 0.16, 1.4], [end + 0.1, 0, 0.4]]),
    turn: keyed(t, [16, 6], [[w[2] - 0.1, [10, 18], 0.16, 1.2], [end + 0.1, [4, -4], 0.4]]),
    gaze: keyed(t, [13, 6], [[end + 0.05, [-4, 0], 0.09]]),
    lids: keyed(t, 0.14, [[w[2] - 0.1, 0.32, 0.14], [end + 0.05, 0.12, 0.2]]),
    brows: keyed(t, up(4, 9), [[w[2] - 0.1, up(-3, 3), 0.14], [end + 0.1, up(5, 15), 0.25]]),
    smile: keyed(t, [0, 0], [[end - 0.1, [9, 4], 0.3]]),
    prop: keyed(t, [0, 0, 0], [[w[2] - 0.1, [0, 7, 0.01], 0.14], [w[2] + 0.1, [0, 0, 0], 0.35, 1.4]]),
  }),
  'h-village': (w, end) => (t) => ({
    tilt: keyed(t, 0.03, [[w[2], -0.04, 0.5], [w[5] - 0.2, 0, 0.3], [w[7], 0.05, 0.25], [w[8] - 0.08, -0.065, 0.2, 1.6], [end - 0.1, 0.04, 0.4]]),
    turn: keyed(t, [-4, 6], [[w[2], [12, -10], 0.5], [w[5] - 0.2, [-8, 2], 0.35], [w[7], [2, 6], 0.25], [w[8] - 0.08, [18, -14], 0.2, 1.4], [end - 0.1, [12, 2], 0.4]]),
    gaze: keyed(t, [6, 6], [[w[2], [8, 0], 0.2], [w[5] - 0.25, [0, 6], 0.1], [w[8] - 0.12, [6, -4], 0.08], [end - 0.15, [-7, 1], 0.1]]),
    lids: keyed(t, 0.1, [[w[7], 0.25, 0.2], [w[8] - 0.1, 0, 0.1], [end - 0.1, 0.3, 0.25]]),
    wide: keyed(t, 0, [[w[8] - 0.08, 2.5, 0.12], [end - 0.1, 0, 0.3]]),
    brows: keyed(t, up(3), [[w[2], up(9), 0.4], [w[5] - 0.2, up(2), 0.3], [w[8] - 0.08, up(16, 12), 0.18, 1.4], [end - 0.1, up(13, 1), 0.35]]),
    ears: keyed(t, [0, 0], [[w[8] - 0.08, [0.1, -0.1], 0.18, 2]]),
    prop: keyed(t, [0, 6, 0], [[w[2], [0, -10, 0], 0.5], [w[5], [0, 4, 0], 0.3], [w[8] - 0.08, [2, -26, -0.025], 0.22, 1.6]]),
  }),
  // The whole of Ashlar's opinion.
  'a-stand': (w, end) => (t) => ({
    tilt: keyed(t, -0.05, [[w[2] - 0.12, 0.075, 0.16, 1.3], [end - 0.1, 0.02, 0.5]]),
    turn: keyed(t, [10, -12], [[w[2] - 0.12, [8, 18], 0.16, 1.2], [end - 0.1, [12, 0], 0.5]]),
    gaze: keyed(t, [9, -8], [[w[1], [8, 0], 0.1]]),
    lids: keyed(t, 0.05, [[w[2] - 0.1, 0.38, 0.15], [end, 0.15, 0.4]]),
    brows: keyed(t, up(9), [[w[2] - 0.12, up(-7), 0.14], [end - 0.05, up(4), 0.4]]),
    smile: keyed(t, [0, 0], [[end - 0.2, [10, 4], 0.4]]),
    squash: keyed(t, -0.01, [[w[2] - 0.05, 0.028, 0.09], [w[2] + 0.08, 0, 0.3, 1.6]]),
    prop: keyed(t, [0, -26, -0.02], [[w[2] - 0.12, [0, 20, 0.01], 0.14, 1.4], [end - 0.1, [0, 0, 0], 0.4]]),
  }),
  // Not him.
  't-castle': (w, end) => (t) => ({
    tilt: keyed(t, -0.09, [[w[1], -0.03, 0.25, 1.3], [w[3] - 0.05, 0.065, 0.2, 1.5]]),
    turn: keyed(t, [12, -24], [[w[1], [18, -8], 0.25], [w[3] - 0.05, [-6, 4], 0.22, 1.3]]),
    gaze: keyed(t, [13, -9], [[w[1] + 0.1, [12, 2], 0.08], [w[3] - 0.1, [-16, 0], 0.07], [end, [12, -4], 0.08]]),
    wide: keyed(t, 8, [[w[3], 4, 0.3]]),
    brows: keyed(t, up(24, 21), [[w[3] - 0.05, [[6, 6], [20, 0]], 0.2, 1.4]]),
    smile: keyed(t, [-8, -4], [[w[3], [4, 2], 0.4]]),
    ears: keyed(t, [0.16, -0.16], [[w[1], [0.05, -0.05], 0.3, 1.8], [w[3] - 0.05, [-0.12, 0.12], 0.2]]),
    squash: keyed(t, -0.05, [[0.02, 0.02, 0.1], [0.12, 0, 0.25, 1.7]]),
    prop: keyed(t, [0, -30, -0.03], [[0.05, [0, 12, 0], 0.18, 1.6], [w[3], [0, 0, 0], 0.3]]),
  }),
  // Arithmetic, as far as she is concerned.
  'a-adds': (w, end) => (t) => ({
    tilt: keyed(t, 0.02, [[w[0], -0.03, 0.25], [w[1] - 0.1, 0.02, 0.25], [w[3] - 0.08, 0.07, 0.16, 1.4], [end + 0.1, 0.01, 0.4]]),
    turn: keyed(t, [16, -10], [[w[0], [18, 0], 0.25], [w[0] + 0.3, [6, 2], 0.2], [w[1] - 0.1, [12, -6], 0.25], [w[3] - 0.08, [6, 14], 0.18]]),
    gaze: keyed(t, [12, -7], [[w[0] - 0.05, [14, 1], 0.08], [w[1] - 0.1, [-4, 0], 0.09], [end + 0.05, [13, 1], 0.09]]),
    lids: keyed(t, 0, [[w[0], 0.2, 0.2], [w[3], 0.3, 0.16]]),
    brows: keyed(t, up(8), [[w[0], up(-4), 0.2], [w[1] - 0.05, up(5, 13), 0.2, 1.3], [w[3] - 0.05, up(-1, 8), 0.18]]),
    smile: keyed(t, [0, 0], [[end - 0.15, [12, 5], 0.3]]),
    squash: keyed(t, 0, [[w[3] - 0.03, 0.022, 0.09], [w[3] + 0.08, 0, 0.3, 1.6]]),
    prop: keyed(t, [0, 0, 0], [[w[1] - 0.1, [0, -9, -0.015], 0.3, 1.2], [w[3] - 0.08, [0, 7, 0.01], 0.13], [w[3] + 0.1, [0, 0, 0], 0.35, 1.3]]),
  }),
  'h-cities': (w, end) => (t) => ({
    tilt: keyed(t, -0.03, [[w[2], 0.03, 0.3], [w[3] - 0.1, -0.03, 0.4], [w[6], 0.045, 0.4], [w[8] - 0.1, -0.075, 0.3, 1.4]]),
    turn: keyed(t, [-14, -4], [[w[2] - 0.05, [16, -4], 0.35], [w[3] - 0.1, [4, 0], 0.4], [w[6], [10, 8], 0.4], [w[8] - 0.1, [10, -16], 0.3, 1.3]]),
    gaze: keyed(t, [-9, -2], [[w[1] + 0.1, [9, -2], 0.35], [w[3] - 0.15, [2, 1], 0.1], [w[6], [-3, 1], 0.1], [w[8] - 0.15, [5, -4], 0.09]]),
    lids: keyed(t, 0, [[w[6], 0.18, 0.3], [w[8] - 0.1, 0, 0.1]]),
    brows: keyed(t, up(9), [[w[3] - 0.1, up(3), 0.3], [w[6], up(7), 0.3], [w[8] - 0.1, up(14), 0.2, 1.3]]),
    ears: keyed(t, [0, 0], [[w[8] - 0.1, [0.09, -0.09], 0.2, 1.8]]),
    prop: keyed(t, [-10, 4, -0.05], [[w[2] - 0.05, [12, 0, 0.06], 0.4, 1.2], [w[3], [0, 18, 0.02], 0.5], [w[8] - 0.12, [0, -20, -0.04], 0.3, 1.7]]),
  }),
  // So proud that he shuts his eyes, which is why he misses what comes next.
  'h-wonders': (w, end) => (t) => ({
    tilt: keyed(t, -0.09, [[w[1] - 0.1, 0, 0.35], [w[2], 0.05, 0.2], [w[3], -0.02, 0.3], [w[7], 0.03, 0.3], [end - 0.35, -0.06, 0.4, 1.2]]),
    turn: keyed(t, [14, -22], [[w[1] - 0.1, [2, 2], 0.35], [w[2], [-10, 4], 0.2], [w[3], [10, 2], 0.3], [w[7], [14, 6], 0.3], [end - 0.35, [4, -18], 0.45]]),
    gaze: keyed(t, [6, -6], [[w[1] - 0.15, [-4, 0], 0.1], [w[3], [5, 1], 0.1]]),
    wide: keyed(t, 3, [[w[1] - 0.1, 0, 0.3]]),
    lids: keyed(t, 0, [[w[2], 0.15, 0.2], [w[7], 0.05, 0.2], [end - 0.3, 1, 0.3]]),
    brows: keyed(t, up(17), [[w[1] - 0.1, up(4), 0.3], [w[2], up(-3), 0.15], [w[7], up(9), 0.2], [end - 0.35, up(13), 0.3]]),
    smile: keyed(t, [4, 2], [[w[1], [0, 0], 0.3], [end - 0.2, [14, 6], 0.35]]),
    ears: keyed(t, [0.1, -0.1], [[w[1], [0, 0], 0.4]]),
    prop: keyed(t, [4, -40, -0.035], [[w[1] - 0.05, [0, 0, 0], 0.45], [end - 0.3, [0, -12, -0.01], 0.4]]),
  }),
  // Eyes only.
  't-once': (w, end) => (t) => ({
    tilt: keyed(t, -0.03, [[0.02, 0.02, 0.2, 1.3], [end + 0.05, 0.05, 0.3]]),
    turn: keyed(t, [0, 6], [[end + 0.05, [8, 8], 0.35]]),
    gaze: keyed(t, [-13, 0], [[0.02, [0, 0], 0.07], [end - 0.1, [-13, -1], 0.07], [end + 0.4, [12, 4], 0.09]]),
    wide: keyed(t, 4, [[end, 0, 0.3]]),
    lids: keyed(t, 0, [[end + 0.05, 0.22, 0.2]]),
    brows: keyed(t, up(8), [[0.02, up(2, 16), 0.15, 1.5], [end, worried(9, 10), 0.3]]),
    smile: keyed(t, [0, 0], [[end + 0.1, [-9, -9], 0.3]]),
    ears: keyed(t, [-0.12, 0.12], [[0.02, [0.04, -0.04], 0.2, 2.2], [end, [-0.3, 0.3], 0.35]]),
  }),
  'h-golden': (w) => (t) => ({
    tilt: keyed(t, 0.03, [[w[1], 0.06, 0.4], [w[3] - 0.15, 0.02, 0.2], [w[4] - 0.08, -0.085, 0.45, 1.3]]),
    turn: keyed(t, [14, 4], [[w[0] + 0.1, [0, 6], 0.35], [w[1], [2, 12], 0.4], [w[4] - 0.08, [10, -20], 0.45, 1.2]]),
    gaze: keyed(t, [13, 3], [[w[0] + 0.1, [2, 0], 0.1], [w[4] - 0.2, [3, -5], 0.1]]),
    lids: keyed(t, 0.3, [[w[1], 0.9, 0.3], [w[3] - 0.05, 0, 0.16]]),
    brows: keyed(t, up(-3), [[w[0] + 0.1, up(4), 0.3], [w[1], up(9), 0.3], [w[4] - 0.1, up(16), 0.25, 1.3]]),
    ears: keyed(t, [0, 0], [[w[4] - 0.08, [0.1, -0.1], 0.25, 1.8]]),
    prop: keyed(t, [0, 26, 0.05], [[w[1], [0, 30, 0.06], 0.4], [w[4] - 0.12, [0, -22, -0.05], 0.4, 1.7]]),
  }),
  // He printed it himself.
  't-brochure': (w, end) => (t) => ({
    tilt: keyed(t, -0.02, [[0.02, 0.03, 0.2, 1.3], [w[2] - 0.08, -0.06, 0.2, 1.5]]),
    turn: keyed(t, [12, -6], [[0.05, [2, 0], 0.2], [w[2] - 0.08, [-4, 4], 0.22, 1.3], [end + 0.35, [10, -2], 0.4]]),
    gaze: keyed(t, [15, -8], [[w[1], [-3, 0], 0.08], [end + 0.35, [14, 0], 0.09]]),
    lids: keyed(t, 0.05, [[w[1], 0.35, 0.15], [end + 0.3, 0.05, 0.2]]),
    brows: keyed(t, up(6), [[w[2] - 0.08, up(16, 3), 0.18, 1.5], [end + 0.3, up(8), 0.3]]),
    smile: keyed(t, [0, 0], [[end - 0.1, [10, 5], 0.3]]),
    ears: keyed(t, [0, 0], [[w[2] - 0.08, [0.09, -0.05], 0.22, 1.5]]),
    prop: keyed(t, [0, 8, 0], [[w[2] - 0.1, [2, -20, -0.02], 0.2, 1.7], [end + 0.1, [0, 0, 0], 0.4]]),
  }),
  // He means this one.
  't-yours': (w, end) => (t) => ({
    tilt: keyed(t, 0.045, [[w[2] - 0.05, -0.03, 0.3, 1.2]]),
    turn: keyed(t, [13, 5], [[w[2] - 0.05, [-3, -3], 0.3], [end + 0.05, [9, 6], 0.35]]),
    gaze: keyed(t, [15, 7], [[w[2] - 0.1, [-4, 0], 0.08], [end + 0.1, [13, 8], 0.09]]),
    lids: keyed(t, 0.1, [[w[2] - 0.05, 0, 0.2]]),
    brows: keyed(t, up(7), [[w[2] - 0.05, up(14, 12), 0.22, 1.2]]),
    smile: keyed(t, [3, 1], [[w[2] + 0.1, [11, 6], 0.35], [end + 0.1, [2, 0], 0.3]]),
    ears: keyed(t, [0, 0], [[w[2] - 0.05, [0.07, -0.06], 0.2, 1.7]]),
    prop: keyed(t, [0, 4, 0], [[w[2] - 0.05, [0, -9, -0.01], 0.3, 1.3], [end, [0, 0, 0], 0.4]]),
  }),
  // The small print. One shrug, and his shoulders come down with the full stop.
  't-grass': (w, end) => (t) => ({
    tilt: keyed(t, 0.02, [[w[0] - 0.02, -0.045, 0.22, 1.3], [end - 0.1, 0.02, 0.4]]),
    turn: keyed(t, [0, 2], [[w[0] - 0.02, [6, -6], 0.22, 1.2], [end - 0.1, [0, 0], 0.4]]),
    gaze: keyed(t, [0, 0], [[w[0] + 0.12, [-14, 5], 0.09], [w[2], [0, 0], 0.09]]),
    lids: keyed(t, 0.1, [[w[1], 0.28, 0.2], [end - 0.1, 0.08, 0.2]]),
    brows: keyed(t, up(8), [[w[0], worried(8, 7), 0.2], [end - 0.15, up(12, 9), 0.3]]),
    smile: keyed(t, [0, 0], [[w[0], [-3, -1], 0.25], [end - 0.2, [11, 6], 0.35]]),
    ears: keyed(t, [0, 0], [[w[0], [-0.12, 0.12], 0.3], [end - 0.1, [0, 0], 0.4]]),
    prop: keyed(t, [0, 6, 0], [[w[0] - 0.02, [0, -20, 0], 0.22, 1.5], [w[2] + 0.1, [0, 8, 0], 0.4]]),
  }),
  // He has read the Chronicle.
  't-busy': (w, end) => (t) => ({
    tilt: keyed(t, 0.01, [[w[0], 0.04, 0.25], [w[2] - 0.08, -0.05, 0.22, 1.3]]),
    turn: keyed(t, [9, 6], [[w[0], [12, 6], 0.25], [w[2] - 0.08, [-2, 4], 0.25, 1.2]]),
    gaze: keyed(t, [13, 8], [[w[2] - 0.1, [-3, 0], 0.08]]),
    lids: keyed(t, 0.05, [[w[2] - 0.08, 0.2, 0.2]]),
    brows: keyed(t, up(10), [[w[2] - 0.08, up(17, 11), 0.2, 1.4], [end + 0.1, up(9), 0.4]]),
    smile: keyed(t, [2, 0], [[w[2], [13, 7], 0.35]]),
    ears: keyed(t, [0, 0], [[w[2] - 0.08, [0.1, -0.09], 0.2, 1.8]]),
    prop: keyed(t, [0, 0, 0], [[w[2] - 0.1, [0, -12, -0.01], 0.22, 1.5], [end, [0, 0, 0], 0.4]]),
  }),
  't-ask': (w, end) => (t) => ({
    tilt: keyed(t, -0.02, [[end - 0.9, 0.05, 0.35], [end - 0.25, -0.045, 0.3, 1.4]]),
    turn: keyed(t, [4, 2], [[end - 0.8, [15, 3], 0.35], [end - 0.2, [-3, -4], 0.35]]),
    gaze: keyed(t, [-3, 0], [[end - 0.9, [15, 7], 0.09], [end - 0.2, [-3, 0], 0.09]]),
    brows: keyed(t, up(6), [[end - 0.6, up(17, 14), 0.3, 1.3], [end + 0.4, up(9, 7), 0.5]]),
    smile: keyed(t, [6, 3], [[end - 0.2, [14, 8], 0.35]]),
    ears: keyed(t, [0, 0], [[end - 0.5, [0.09, -0.08], 0.25, 1.8]]),
    prop: keyed(t, [0, 4, 0], [[end - 0.7, [1, -16, -0.015], 0.3, 1.5], [end + 0.2, [0, 0, 0], 0.5]]),
  }),
  't-spot': (w, end) => (t) => ({
    tilt: keyed(t, 0.02, [[0.02, -0.05, 0.25, 1.5], [end - 0.2, 0.03, 0.4]]),
    turn: keyed(t, [0, 8], [[0.02, [16, -8], 0.25, 1.3]]),
    gaze: keyed(t, [8, 8], [[end - 0.3, [13, -2], 0.09]]),
    brows: keyed(t, up(4), [[0.02, up(15, 12), 0.2, 1.4], [end, up(8), 0.4]]),
    smile: keyed(t, [6, 3], [[0.15, [17, 8], 0.3]]),
    ears: keyed(t, [0, 0], [[0.02, [0.1, -0.09], 0.2, 2]]),
    prop: keyed(t, [0, 8, 0], [[0.02, [2, -22, -0.02], 0.25, 1.6], [end, [0, 0, 0], 0.4]]),
  }),
  't-goose': (w, end) => (t) => ({
    tilt: keyed(t, 0, [[0.02, -0.06, 0.3, 1.3], [w[2] - 0.15, 0.055, 0.2, 1.3], [w[4], 0.085, 0.2]]),
    turn: keyed(t, [0, 6], [[0.02, [16, -14], 0.35], [w[2] - 0.15, [6, 6], 0.25], [w[4], [18, 6], 0.25]]),
    gaze: keyed(t, [8, 4], [[0.05, [13, -5], 0.1], [w[2] - 0.2, [-16, 0], 0.08], [w[3] + 0.05, [13, 4], 0.08]]),
    lids: keyed(t, 0, [[0.2, 0.3, 0.3], [w[2] - 0.2, 0, 0.1], [w[4], 0.25, 0.2]]),
    wide: keyed(t, 0, [[w[2] - 0.15, 4, 0.12], [w[4], 0, 0.3]]),
    brows: keyed(t, up(6), [[0.05, up(13), 0.25], [w[2] - 0.15, worried(12, 9), 0.18], [w[4], up(0, 14), 0.2]]),
    smile: keyed(t, [12, 6], [[w[2] - 0.15, [-6, -3], 0.2], [end, [4, 2], 0.4]]),
    ears: keyed(t, [0.04, -0.04], [[w[2] - 0.15, [-0.2, 0.2], 0.2, 1.5]]),
    prop: keyed(t, [0, 0, 0], [[0.02, [0, -16, 0], 0.35], [w[2] - 0.15, [0, 6, 0], 0.25]]),
  }),
  // The same terms as before, and now they are yours.
  'a-bring': (w, end) => (t) => ({
    tilt: keyed(t, 0.01, [[w[0], 0.05, 0.2, 1.2], [w[2], 0.02, 0.25], [w[3] - 0.12, -0.035, 0.3], [w[6] - 0.08, 0.055, 0.18, 1.4]]),
    turn: keyed(t, [10, 0], [[w[0] - 0.05, [-4, 4], 0.22], [w[1], [-2, 10], 0.18], [w[3] - 0.12, [6, -8], 0.3], [w[6] - 0.08, [-2, 6], 0.2]]),
    gaze: keyed(t, [12, 1], [[w[0] - 0.1, [-4, 0], 0.08]]),
    lids: keyed(t, 0.08, [[w[1], 0.2, 0.15], [w[3] - 0.1, 0.04, 0.15], [w[6], 0.22, 0.2]]),
    brows: keyed(t, up(3), [[w[1] - 0.05, up(5, 14), 0.18, 1.3], [w[3] - 0.1, up(8), 0.2], [w[6] - 0.05, up(0, 12), 0.2]]),
    smile: keyed(t, [0, 0], [[w[6] + 0.1, [13, 6], 0.35]]),
    prop: keyed(t, [0, 0, 0], [[w[3] - 0.1, [-2, -11, -0.02], 0.3, 1.2], [w[6] - 0.05, [0, 6, 0.01], 0.14], [w[6] + 0.12, [0, 0, 0], 0.35, 1.4]]),
  }),
} // prettier-ignore

// What somebody does about a line while somebody else says it: "<painting> <recording>".
// Gaze runs towards the speaker. Every one starts from about where its owner left off.
export const hears = {
  // Upstaged in his first sentence.
  'stag m-dark': (w, end) => (t) => ({
    tilt: keyed(t, 0.07, [[0.2, -0.04, 0.2, 1.5], [w[4], 0, 0.5], [end, -0.045, 0.5]]),
    turn: keyed(t, [16, 10], [[0.2, [20, -6], 0.2, 1.3], [end - 0.1, [14, -8], 0.5]]),
    gaze: keyed(t, [8, 1], [[0.12, [14, 2], 0.07], [w[5], [-4, 1], 0.1], [end + 0.1, [13, 1], 0.1]]),
    lids: keyed(t, 0.34, [[0.12, 0, 0.08], [w[4] + 0.1, 0.45, 0.3]]),
    wide: keyed(t, 0, [[0.14, 3, 0.1], [w[3], 0, 0.4]]),
    brows: keyed(t, up(-7), [[0.14, up(16, 13), 0.14, 1.4], [w[4], up(-4, 5), 0.35]]),
    smile: keyed(t, [0, 0], [[w[4], [-7, -4], 0.3], [end + 0.1, [0, 0], 0.4]]),
    ears: keyed(t, [-0.07, 0.07], [[0.14, [0.14, -0.14], 0.16, 2], [w[4], [-0.1, 0.1], 0.4]]),
    prop: keyed(t, [0, 8, 0.01], [[0.16, [0, -10, 0], 0.16, 1.5], [w[4], [0, 6, 0], 0.4]]),
  }),
  // He did ask for ink. He did not ask for remarks.
  'stag t-drawing': (w, end) => (t) => ({
    tilt: keyed(t, 0.04, [[w[1], -0.02, 0.5], [end, -0.05, 0.4]]),
    turn: keyed(t, [10, 6], [[w[1], [20, 2], 0.5], [end, [2, -10], 0.4]]),
    gaze: keyed(t, [3, 0], [[0.15, [14, 3], 0.09], [end - 0.05, [4, -4], 0.1]]),
    lids: keyed(t, 0.1, [[0.2, 0.4, 0.25], [end, 0.1, 0.25]]),
    brows: keyed(t, up(5), [[0.2, up(-2, 11), 0.25], [end, up(9), 0.3]]),
    prop: keyed(t, [0, 4, 0], [[end - 0.1, [0, -6, 0], 0.4]]),
  }),
  // The arm comes down. So does everything else.
  'herald t-welcome': (w, end) => (t) => ({
    tilt: keyed(t, 0.01, [[0.3, 0.02, 0.5], [end - 0.1, 0.07, 0.5]]),
    turn: keyed(t, [6, -2], [[0.3, [18, 0], 0.5], [end - 0.1, [10, 12], 0.5]]),
    gaze: keyed(t, [3, 0], [[0.18, [14, 3], 0.09]]),
    lids: keyed(t, 0.05, [[0.25, 0.3, 0.3], [end - 0.1, 0.55, 0.35]]),
    brows: keyed(t, up(9), [[0.25, up(-4), 0.35]]),
    ears: keyed(t, [0, 0], [[end - 0.1, [-0.1, 0.1], 0.5]]),
    prop: keyed(t, [0, -6, 0], [[0.3, [6, 30, 0.07], 0.8]]),
  }),
  // Lettering as fast as they come. The last one wakes him up.
  'scribe h-ideas': (w, end) => (t) => {
    const up = pulse(t, w[9], 0.3, 1.6)
    return {
      tilt: 0.045 + 0.02 * Math.sin(t * 1.6) - 0.08 * up,
      turn: [-4 + 7 * Math.sin(t * 0.9) + 12 * up, 11 - 14 * up],
      gaze: keyed(t, [0, 12], [[w[9] - 0.05, [12, 0], 0.08], [end - 0.1, [0, 12], 0.08]]),
      lids: keyed(t, 0.26, [[w[9], 0.5, 0.5], [end - 0.1, 0.24, 0.2]]),
      brows: [[-2 + 12 * up, 0], [-2 + 9 * up, 0]],
      ears: [-0.12 * up, 0.12 * up],
      prop: scribble(t, 1.2 * (1 - up)),
    }
  },
  // Up the mountains and back down the rivers, one line behind.
  'scribe h-rivers': (w) => (t) => ({
    tilt: keyed(t, 0.03, [[w[0] + 0.2, -0.05, 0.5], [w[2] - 0.05, 0.07, 0.35], [w[4], 0.02, 1.2]]),
    turn: keyed(t, [2, 12], [[w[0] + 0.2, [-8, 4], 0.5], [w[2] - 0.05, [-12, 14], 0.35], [w[3], [16, 12], 1.5]]),
    gaze: keyed(t, [0, 12], [[w[0] + 0.15, [-6, 8], 0.1], [w[2] - 0.1, [-9, 12], 0.09], [w[3], [11, 12], 1.4]]),
    lids: keyed(t, 0.24, [[w[2], 0.1, 0.12]]),
    wide: keyed(t, 0, [[w[2] - 0.05, 3, 0.12], [w[5], 0, 0.6]]),
    brows: keyed(t, up(-2), [[w[2] - 0.05, worried(10, 8), 0.2, 1.3], [w[6], up(-4), 0.5]]),
    ears: keyed(t, [0, 0], [[w[2] - 0.05, [-0.16, 0.16], 0.2, 1.6]]),
    prop: scribble(t, 1.7),
  }),
  'stag m-lamps': (w, end) => (t) => ({
    tilt: keyed(t, 0, [[w[1], 0.03, 0.6], [end - 0.4, 0.06, 0.6]]),
    turn: keyed(t, [16, 0], [[w[3], [12, 12], 0.7]]),
    gaze: keyed(t, [13, 0], [[w[3] + 0.1, [9, 9], 0.12], [end - 0.2, [13, 0], 0.1]]),
    lids: keyed(t, 0, [[w[3], 0.2, 0.5]]),
    brows: keyed(t, up(4), [[w[3], worried(8, 4), 0.5]]),
    smile: keyed(t, [0, 0], [[w[5], [10, 5], 0.6]]),
  }),
  // Nobody has told her. Maud would like somebody else to.
  'owl a-where': (w, end) => (t) => ({
    tilt: keyed(t, 0.04, [[w[1], -0.02, 0.5], [end + 0.2, 0.06, 0.5]]),
    turn: keyed(t, [8, 2], [[0.1, [16, -2], 0.4], [end + 0.25, [2, 0], 0.45]]),
    gaze: keyed(t, [4, 2], [[0.05, [13, -1], 0.09], [end + 0.2, [-1, 0], 0.09]]),
    lids: keyed(t, 0.2, [[0.1, 0, 0.12], [end + 0.2, 0.22, 0.3]]),
    brows: keyed(t, up(6), [[w[5], up(12), 0.3]]),
    prop: keyed(t, [0, -12, 0], [[w[1], [0, 0, 0], 0.6]]),
  }),
  // She knew it was a Tuesday from "And then".
  'owl h-tuesday': (w) => (t) => ({
    tilt: keyed(t, 0.02, [[w[3], -0.01, 0.7], [w[8] + 0.3, 0.06, 0.8]]),
    turn: keyed(t, [14, 0], [[w[3], [8, 8], 0.8], [w[10], [2, 14], 0.6]]),
    gaze: keyed(t, [13, 0], [[w[3], [9, 9], 0.12], [w[8] + 0.2, [13, 0], 0.1], [w[10] + 0.2, [6, 10], 0.12]]),
    lids: keyed(t, 0.05, [[w[3], 0.2, 0.5], [w[10] + 0.2, 0.4, 0.4]]),
    brows: keyed(t, up(4), [[w[3], worried(5, 4), 0.6], [w[8] + 0.2, worried(2, 8), 0.7]]),
    prop: keyed(t, [0, -4, 0], [[w[8], [0, 20, 0], 1.2]]),
  }),
  'rue m-mist': (w, end) => (t) => ({
    tilt: keyed(t, 0.08, [[0.35, 0.02, 0.6], [w[4], 0.05, 0.6]]),
    turn: keyed(t, [4, 18], [[0.35, [16, 4], 0.6], [w[5], [12, 14], 0.6]]),
    gaze: keyed(t, [3, 8], [[0.25, [13, 1], 0.1], [w[5], [10, 9], 0.1], [end - 0.1, [13, 0], 0.1]]),
    lids: keyed(t, 0.5, [[0.25, 0.14, 0.3]]),
    brows: keyed(t, worried(8, 7), [[w[5], worried(12, 4), 0.5]]),
    ears: keyed(t, [-0.13, 0.13], [[w[5], [0.1, -0.1], 0.6, 1.3]]),
    prop: keyed(t, [0, 12, 0.01], [[w[5], [0, 2, 0], 0.6]]),
  }),
  'rue m-take': (w) => (t) => ({
    tilt: keyed(t, 0.04, [[0.1, 0, 0.4], [w[3], 0.05, 0.6]]),
    turn: keyed(t, [12, 10], [[0.1, [16, 4], 0.4], [w[3], [2, 6], 0.6]]),
    gaze: keyed(t, [13, 0], [[0.1, [13, 6], 0.1], [w[2], [14, 1], 0.1], [w[3] + 0.1, [-3, 0], 0.1]]),
    lids: 0.1,
    brows: keyed(t, worried(12, 4), [[w[2], up(13), 0.4]]),
    ears: keyed(t, [0.1, -0.1], [[w[2], [0.16, -0.16], 0.3, 1.6]]),
    prop: [0, 2, 0],
  }),
  'calm a-deal': (w, end) => (t) => ({
    tilt: keyed(t, 0.02, [[w[0] + 0.2, 0.045, 0.5], [w[3], 0, 0.5], [end - 0.2, 0.05, 0.5]]),
    turn: keyed(t, [8, 0], [[w[0], [16, -4], 0.5], [w[3], [14, 2], 0.6]]),
    gaze: keyed(t, [4, 0], [[0.05, [13, -1], 0.09], [w[2], [0, 0], 0.09], [w[3] + 0.1, [13, -1], 0.09]]),
    lids: keyed(t, 0.3, [[w[0], 0.12, 0.3], [end - 0.1, 0.4, 0.4]]),
    brows: keyed(t, up(5), [[w[3], up(11), 0.4]]),
  }),
  // Looking it over for faults.
  'mason t-atent': (w, end) => (t) => ({
    tilt: keyed(t, 0.02, [[0.1, 0.05, 0.4], [end, 0, 0.3]]),
    turn: keyed(t, [14, 2], [[0.1, [14, 14], 0.4], [w[2] + 0.2, [18, 2], 0.4]]),
    gaze: keyed(t, [13, 4], [[0.05, [10, 10], 0.09], [w[2] + 0.2, [14, 1], 0.09], [end, [12, 9], 0.09]]),
    lids: keyed(t, 0.1, [[0.1, 0.24, 0.2]]),
    brows: keyed(t, up(-3), [[w[2] + 0.2, up(2, 13), 0.25]]),
    smile: keyed(t, [9, 4], [[0.1, [0, 0], 0.4]]),
  }),
  // It is growing faster than he can draw it.
  'scribe h-village': (w, end) => (t) => ({
    tilt: keyed(t, 0.04, [[w[2], 0.06, 0.5], [w[5] - 0.1, 0.03, 0.3], [w[8] - 0.05, -0.07, 0.25, 1.5], [end + 0.35, 0.065, 0.3]]),
    turn: keyed(t, [-2, 11], [[w[1], [-10, 13], 0.5], [w[3], [8, 13], 0.6], [w[5] - 0.1, [-6, 11], 0.4], [w[8] - 0.05, [16, -15], 0.25, 1.3], [end + 0.35, [-4, 14], 0.3]]),
    gaze: keyed(t, [0, 12], [[w[1], [-8, 12], 0.1], [w[3], [9, 12], 0.4], [w[5] - 0.1, [-4, 12], 0.1], [w[8] - 0.1, [11, -6], 0.07], [end + 0.3, [-3, 12], 0.08]]),
    lids: keyed(t, 0.26, [[w[8] - 0.1, 0, 0.08], [end + 0.3, 0.16, 0.1]]),
    wide: keyed(t, 0, [[w[8] - 0.08, 5, 0.12], [end + 0.35, 1, 0.3]]),
    brows: keyed(t, up(-3), [[w[8] - 0.08, up(16, 13), 0.16, 1.5], [end + 0.35, worried(6, 9), 0.3]]),
    ears: keyed(t, [0, 0], [[w[8] - 0.05, [0.14, -0.14], 0.2, 2], [end + 0.35, [-0.14, 0.14], 0.3]]),
    prop: scribble(t, t < w[8] ? 1.3 : 2 * ease((t - end - 0.4) / 0.2)),
  }),
  // He checks the map. It is not on the map.
  'scribe a-stand': (w, end) => (t) => ({
    tilt: keyed(t, 0.065, [[0.15, 0, 0.3], [end + 0.05, 0.075, 0.35], [end + 1.2, -0.06, 0.35, 1.4]]),
    turn: keyed(t, [-4, 14], [[0.15, [16, 0], 0.3], [end + 0.05, [2, 15], 0.35], [end + 0.6, [-10, 14], 0.35], [end + 1.2, [14, -15], 0.35]]),
    gaze: keyed(t, [-3, 12], [[0.1, [13, 0], 0.08], [end, [4, 13], 0.08], [end + 0.55, [-8, 13], 0.08], [end + 1.15, [12, -7], 0.08]]),
    lids: keyed(t, 0.16, [[0.1, 0.04, 0.1], [end, 0.2, 0.12], [end + 1.15, 0, 0.08]]),
    wide: keyed(t, 1, [[end, 0, 0.2], [end + 1.15, 4, 0.12]]),
    brows: keyed(t, worried(6, 9), [[0.15, up(3, 13), 0.2], [end + 0.05, worried(2, 9), 0.25], [end + 1.15, up(17, 14), 0.18, 1.4]]),
    ears: keyed(t, [-0.14, 0.14], [[0.15, [0, 0], 0.3], [end + 0.05, [-0.16, 0.16], 0.3], [end + 1.15, [0.14, -0.14], 0.2, 1.8]]),
  }),
  // It might have been her.
  'badger t-castle': (w, end) => (t) => ({
    tilt: keyed(t, -0.05, [[w[3], 0, 0.5], [end - 0.1, 0.04, 0.4]]),
    turn: keyed(t, [12, -16], [[w[1], [18, -2], 0.4], [w[3] + 0.1, [2, 12], 0.4]]),
    gaze: keyed(t, [11, -8], [[w[1], [13, 0], 0.09], [w[3], [6, 13], 0.09], [end, [13, 0], 0.09]]),
    lids: keyed(t, 0, [[w[3], 0.3, 0.2]]),
    brows: keyed(t, up(9), [[w[1], up(3, 14), 0.25]]),
    smile: keyed(t, [0, 0], [[w[3], [12, 5], 0.4]]),
    prop: keyed(t, [0, 0, 0], [[w[3], [0, -14, 0], 0.4]]),
  }),
  // Carrying the one.
  'fox a-adds': (w, end) => (t) => ({
    tilt: keyed(t, 0.05, [[0.1, 0.01, 0.3], [w[0] + 0.6, -0.06, 0.4], [w[3] + 0.1, 0.03, 0.25, 1.4]]),
    turn: keyed(t, [-4, 4], [[0.1, [18, 0], 0.3], [w[0] + 0.6, [-6, -10], 0.4], [w[3] + 0.1, [16, -2], 0.25]]),
    gaze: keyed(t, [12, -3], [[0.05, [14, 1], 0.08], [w[0] + 0.55, [-7, -9], 0.1], [w[3] + 0.1, [13, 0], 0.07]]),
    lids: keyed(t, 0, [[w[0] + 0.55, 0.15, 0.2], [w[3] + 0.1, 0, 0.08]]),
    wide: keyed(t, 4, [[0.1, 0, 0.3], [w[3] + 0.1, 5, 0.12]]),
    brows: keyed(t, up(6, 18), [[w[0] + 0.55, worried(6, 8), 0.3], [w[3] + 0.1, up(19, 16), 0.15, 1.5]]),
    smile: keyed(t, [2, 1], [[w[3] + 0.2, [9, 5], 0.4]]),
    ears: keyed(t, [-0.08, 0.08], [[w[3] + 0.1, [0.12, -0.12], 0.2, 2]]),
  }),
  // He has thought of something that will improve it.
  'fox h-cities': (w) => (t) => ({
    tilt: keyed(t, 0, [[w[2], 0.05, 0.5], [w[5], -0.02, 0.5], [w[7], 0.075, 0.4, 1.3]]),
    turn: keyed(t, [16, -4], [[w[2], [4, 4], 0.5], [w[3], [18, 4], 0.5], [w[6], [-16, 4], 0.4]]),
    gaze: keyed(t, [13, 0], [[w[2] - 0.1, [2, 5], 0.3], [w[3], [13, 3], 0.3], [w[5] + 0.1, [-15, 2], 0.08], [w[7], [12, 0], 0.08], [w[7] + 0.5, [-15, 2], 0.08]]),
    lids: keyed(t, 0, [[w[5] + 0.1, 0.32, 0.2]]),
    brows: keyed(t, up(14, 12), [[w[3], up(6), 0.4], [w[5] + 0.1, up(-2, 16), 0.25, 1.4]]),
    smile: keyed(t, [9, 5], [[w[5] + 0.2, [18, 9], 0.4]]),
    ears: keyed(t, [0, 0], [[w[5] + 0.1, [-0.1, 0.1], 0.2, 1.8]]),
    prop: keyed(t, [0, 0, 0], [[w[7], [0, 14, 0], 0.4]]),
  }),
  // He has been in the tent. He recommends it.
  'fox a-tent': (w, end) => (t) => ({
    tilt: keyed(t, 0.03, [[0.1, -0.01, 0.4], [w[4], 0.05, 0.4], [end - 0.2, 0.075, 0.3, 1.4]]),
    turn: keyed(t, [16, -4], [[0.1, [20, 0], 0.4], [w[4], [4, 4], 0.45], [end - 0.2, [-4, 8], 0.3]]),
    gaze: keyed(t, [13, -2], [[0.1, [14, 1], 0.08], [w[4], [-15, 0], 0.08]]),
    lids: keyed(t, 0.05, [[w[4], 0.24, 0.2]]),
    brows: keyed(t, up(8), [[w[2], up(13, 10), 0.3], [w[4], up(3, 15), 0.25, 1.3]]),
    smile: keyed(t, [6, 3], [[w[5], [15, 8], 0.4]]),
    ears: keyed(t, [0, 0], [[w[2], [0.08, -0.08], 0.2, 1.8]]),
    prop: keyed(t, [0, 0, 0], [[end - 0.2, [0, -12, 0], 0.3, 1.4]]),
  }),
  // His eyes open first. He does not want to turn round.
  'stag t-once': () => (t) => ({
    tilt: keyed(t, -0.06, [[0.85, 0.03, 0.75]]),
    turn: keyed(t, [4, -18], [[0.85, [22, 2], 0.8]]),
    gaze: keyed(t, [5, 1], [[0.6, [15, 3], 0.1]]),
    lids: keyed(t, 1, [[0.36, 0, 0.12], [1.35, 0.32, 0.4]]),
    wide: keyed(t, 0, [[0.4, 4, 0.12], [1.3, 0, 0.4]]),
    brows: keyed(t, up(13), [[0.38, up(18), 0.12], [1.2, up(-6), 0.4]]),
    smile: keyed(t, [14, 6], [[0.5, [-7, -4], 0.4]]),
    ears: keyed(t, [0, 0], [[0.38, [0.12, -0.12], 0.14, 2], [1.2, [-0.12, 0.12], 0.5]]),
    prop: keyed(t, [0, -12, -0.01], [[0.9, [0, 8, 0], 0.6]]),
  }),
} // prettier-ignore
hears['stag m-lamp-one'] = hears['stag m-lamps']
hears['fox a-ladder'] = hears['fox a-tent']

// Some performances serve several lines.
const manner = (file, text) => {
  if (file === 't-ideas-0') return scores['t-guessed']
  if (/^t-ideas/.test(file)) return /coastline/.test(text) ? scores['t-ideas'] : scores['t-view']
  if (file === 't-next' || file === 't-grass-though') return scores['t-ask']
  if (file === 't-spot-3') return scores['t-goose']
  if (/^t-spot/.test(file)) return scores['t-spot']
  if (file === 'm-lamp-one') return scores['m-lamps']
  if (file === 'a-tent' || file === 'a-ladder') return scores['a-bring']
  return scores[file]
}

const cache = new Map()
/** Everything needed to perform a caption, or nothing when it has no recording. */
export function performance(text) {
  if (cache.has(text)) return cache.get(text)
  const spoken = voices[text]
  let made = null
  if (spoken) {
    const parts = text.split(' ')
    const w = spoken.words
    const lips = Object.fromEntries(Object.entries(spoken.lips).map(([k, track]) => [k, unpack(track)]))
    // Where the second sentence starts, for the lines that turn on it.
    const second = w[parts.findIndex((_, n) => n && /[.!?]$/.test(parts[n - 1]))] ?? w[0]
    const say = (part, t) => {
      const track = lips[part]
      const k = t * 30
      if (k <= 0 || k >= track.length - 1) return 0
      const i = Math.floor(k)
      return track[i] + (track[i + 1] - track[i]) * (k - i)
    }
    // People blink as they turn from one phrase to the next.
    const blink = parts.flatMap((_, n) => (n && /[.!?,]$/.test(parts[n - 1]) && w[n] - w[n - 1] > 0.3 ? [w[n] - 0.24] : []))
    const build = manner(spoken.file, text)
    made = { ...spoken, say, blink, score: build ? build(w, spoken.seconds - 0.1, second) : () => ({}) }
  }
  cache.set(text, made)
  return made
}

const chance = (n) => {
  const k = Math.sin((n + 7.3) * 241.97) * 5638.714
  return k - Math.floor(k)
}
const ease = (x) => Math.min(1, Math.max(0, x)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, x)))
// Every few seconds, never on the beat, and never two people at once.
const blinks = (t, seed) => [-1, 0].map((k) => (Math.floor(t / 3.2 + seed) + k - seed) * 3.2 + 0.6 + 2.2 * chance(Math.floor(t / 3.2 + seed) + k + seed * 9))

const nothing = (v) => (Array.isArray(v) ? v.map(nothing) : v && typeof v === 'object' ? {} : 0)
const mix = (a, b, k) =>
  Array.isArray(a) || Array.isArray(b)
    ? (Array.isArray(a) ? a : b).map((_, n) => mix(a?.[n] ?? a, b?.[n] ?? b, k))
    : typeof a === 'object' || typeof b === 'object'
      ? blend(a, b, k)
      : a + (b - a) * k
/** One pose on its way to another. */
export function blend(a, b, k) {
  if (k <= 0) return a
  if (k >= 1) return b
  const out = {}
  for (const part of new Set([...Object.keys(a), ...Object.keys(b)])) out[part] = mix(a[part] ?? nothing(b[part]), b[part] ?? nothing(a[part]), k)
  return out
}

// Good manners: look at whoever is talking, glance at the map, now and then at you.
const glances = [
  { tilt: 0.015, turn: [12, -2], gaze: [13, -1] },
  { tilt: -0.03, turn: [7, -9], gaze: [7, -8], brows: up(6) },
  { tilt: 0.045, turn: [9, 5], gaze: [12, 4], lids: 0.14, brows: up(2) },
  { tilt: 0, turn: [2, 0], gaze: [2, 0], brows: up(3) },
]
const order = [0, 1, 0, 2, 3, 0, 2, 1]
export const attend = (seed, front) => (t) => {
  const beat = t / 1.9 + seed * 3.7
  const n = Math.floor(beat)
  const at = (k) => glances[order[((k % order.length) + order.length) % order.length]]
  const pose = blend(at(n - 1), at(n), ease(((beat - n) * 1.9) / 0.3))
  if (!front) return pose
  return { ...pose, tilt: -pose.tilt, turn: [-pose.turn[0], pose.turn[1]], gaze: [-pose.gaze[0], pose.gaze[1]] }
}
// The one with the quill has work to do.
const toil = (t) => ({
  tilt: 0.045 + 0.02 * Math.sin(t * 1.6),
  turn: [-3 + 8 * Math.sin(t * 0.9), 11],
  gaze: [6 * Math.sin(t * 0.9), 12],
  lids: 0.25,
  prop: scribble(t, 1.3),
})
const idle = (who, seed) => (roles[who].skin === 'scribe' ? toil : attend(seed, roles[who].front))

// ---------------------------------------------------------------------------

const RISE = 0.46
const DROP = 0.22
const BLEND = 0.26
// Up from the bottom edge, a touch too far, and settle.
const back = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2)

// `wings` are the two places on stage. `load` fetches an image.
export function createTroupe({ wings, sound, load, still = false }) {
  const paintings = {}
  const reels = new Map()
  const sides = Object.fromEntries(Object.entries(wings).map(([side, node]) => [side, { side, node, img: node.querySelector('img'), canvas: node.querySelector('canvas'), cast: [], who: null }]))
  const each = Object.values(sides)
  let alive = false
  let live = null

  function measure() {
    const ratio = Math.min(devicePixelRatio || 1, 2)
    for (const wing of each) wing.width = Math.round(wing.node.clientWidth * ratio) || 300
    if (!alive) return
    stage(Math.max(...each.map((wing) => wing.width)))
    for (const { canvas, width } of each) canvas.width = canvas.height = Math.round((width * SPAN) / SIZE)
  }

  // The paintings come first, then each puppet is strung, so nobody stumbles on
  // the way in. The still portraits stay underneath in case that fails.
  async function gather() {
    const skins = Object.values(roles).map((r) => r.skin)
    const parts = (skin) => (still ? ['neutral'] : ['neutral', 'ah', ...['ee', 'oh'].filter((k) => rigs[skin].mouths[k] && !rigs[skin].mouths[k].paint), 'blink'])
    await Promise.all(skins.flatMap((skin) => parts(skin).map(async (part) => (paintings[`${skin}-${part}`] = await load(`art/cast/${skin}-${part}.webp`)))))
    if (still) return
    try {
      alive = true
      measure()
      for (const skin of skins) {
        const of = (part) => paintings[`${skin}-${part}`]
        if (!of('neutral') || !of('ah') || !of('blink')) throw Error('Some of the cast are missing: ' + skin)
        dress(skin, { still: of('neutral'), ah: of('ah'), ee: of('ee'), oh: of('oh'), lids: of('blink') }, rigs[skin])
        // One at a time, so the title card keeps moving.
        await new Promise((done) => setTimeout(done))
      }
    } catch (err) {
      dismiss(err)
    }
  }
  function dismiss(err) {
    console.error(err)
    alive = false
    for (const wing of each) {
      wing.node.classList.remove('acting')
      portrait(wing)
    }
    strike()
  }

  const listen = (texts) => {
    for (const text of texts) {
      if (reels.has(text) || !voices[text]) continue
      const reel = sound.reel?.(`audio/voices/${voices[text].file}.mp3`, { gain: 1.35 })
      if (reel) reels.set(text, reel)
    }
  }

  // Without puppets, one still portrait a side.
  function portrait({ node, img, side, who }) {
    node.className = `who ${side}${alive ? ' acting' : ''}${who ? ' on ' + who : ''}`
    const src = who && `art/cast/${roles[who].skin}-neutral.webp`
    if (src && img.getAttribute('src') !== src) img.src = src
  }

  const direct = (actor, play, at) => {
    actor.turns = [...actor.turns.filter((turn) => turn.at > at - 1.5 || turn === actor.turns.at(-1)), { at, play }]
  }

  /** Who should be on each side now. Anybody else makes way. */
  function set(places, now) {
    for (const wing of each) {
      const who = places[wing.side] ?? null
      if (who === wing.who) continue
      const here = wing.cast.at(-1)
      const stays = here && here.gone > now && who && person(who) === person(wing.who)
      wing.who = who
      portrait(wing)
      if (stays) {
        here.poses.push({ who, at: now + 0.07 })
        // Whatever the other painting was holding is not in this one.
        direct(here, idle(who, here.seed), now)
      } else {
        if (here) here.gone = Math.min(here.gone, now)
        if (who) {
          const seed = chance(wing.cast.length + who.length * 5 + who.charCodeAt(1))
          const actor = { seed, born: now, gone: Infinity, poses: [{ who, at: -Infinity }], turns: [] }
          actor.turns.push({ at: -Infinity, play: idle(who, seed) })
          wing.cast.push(actor)
        }
      }
      wing.cast = wing.cast.filter((actor) => actor.gone + DROP > now)
    }
  }

  /** Somebody new speaks, or nobody does. Returns whether there is a voice to hear. */
  function cue(who, text, now) {
    live?.reel?.stop(0.12)
    live = null
    const role = roles[who]
    if (!role) return false
    if (sides[role.side].who !== who) set({ ...Object.fromEntries(each.map((w) => [w.side, w.who])), [role.side]: who }, now)
    const part = performance(text)
    const reel = reels.get(text)
    const line = { began: now, part }
    for (const wing of each) {
      const actor = wing.cast.at(-1)
      if (!actor || !wing.who) continue
      if (wing.side === role.side) {
        actor.line = line
        direct(actor, (u) => part.score(u - line.began), now)
      } else {
        const minds = part && hears[`${roles[wing.who].skin} ${part.file}`]
        const play = minds?.(part.words, part.seconds - 0.1)
        direct(actor, play ? (u) => play(u - line.began) : idle(wing.who, actor.seed), now)
      }
    }
    live = { line, part, reel: reel?.play({ fade: 0.004 }) ? reel : null }
    return !!live.reel
  }

  // What somebody means to do at a moment, easing out of whatever came before.
  const pose = (actor, watch) => (u) => {
    let n = 0
    while (n < actor.turns.length - 1 && actor.turns[n + 1].at + BLEND <= u) n++
    let made = actor.turns[n].play(u)
    for (n++; n < actor.turns.length && actor.turns[n].at < u; n++) made = blend(made, actor.turns[n].play(u), ease((u - actor.turns[n].at) / BLEND))
    if (watch) made = blend(made, { ...made, ...watch }, ease((u - actor.watched) / 0.3))
    let squash = made.squash || 0
    for (const { at } of actor.poses) if (Number.isFinite(at)) squash += 0.11 * pulse(u, at - 0.07, 0.07, 0.2) - 0.035 * pulse(u, at + 0.13, 0.08, 0.16)
    squash -= 0.05 * pulse(u, actor.born + 0.04, 0.12, 0.26)
    const flop = 0.3 * pulse(u, actor.born, 0.1, 0.42)
    const [a = 0, b = 0] = made.ears || []
    return { ...made, squash, ears: [a - flop, b + flop] }
  }

  // `watch` is where the people named in it are looking, from -1 to 1 across the screen.
  function draw(now, watch = {}) {
    if (!alive) return
    if (live) {
      // The ear decides, and the clock carries on when it stops. A frame is seen a
      // little after it is drawn.
      const heard = live.reel?.time() != null ? live.reel.heard() : null
      if (heard != null) live.line.began = now - heard - 0.02
    }
    for (const wing of each) {
      const { canvas, width } = wing
      const c = (wing.c ||= canvas.getContext('2d'))
      wing.cast = wing.cast.filter((actor) => actor.gone + DROP > now)
      if (!wing.cast.length) {
        if (wing.drawn) c.clearRect(0, 0, canvas.width, canvas.height)
        wing.drawn = false
        continue
      }
      wing.drawn = true
      c.clearRect(0, 0, canvas.width, canvas.height)
      for (const actor of wing.cast) {
        const idx = actor.poses.findLastIndex(({ at }) => at <= now)
        const { who, at: swapped } = actor.poses[idx]
        const prev = idx > 0 ? roles[actor.poses[idx - 1].who] : null
        const curr = roles[who]
        const { skin, front, side } = curr
        const swapK = prev ? ease((now - swapped) / BLEND) : 1
        const size = prev ? (prev.size ?? 1) + ((curr.size ?? 1) - (prev.size ?? 1)) * swapK : curr.size ?? 1
        const shift = prev ? (prev.shift || 0) + ((curr.shift || 0) - (prev.shift || 0)) * swapK : curr.shift || 0
        const { line } = actor
        // Done talking. Look around rather than freeze.
        if (line && now - line.began > (line.part?.seconds ?? 2) + 1.2 && !line.over) {
          line.over = true
          direct(actor, idle(who, actor.seed), now)
        }
        let eyes = null
        if (watch[who] && !(line && now - line.began < (line.part?.seconds ?? 2) + 0.2)) {
          const [x, y] = watch[who]
          const way = side === 'right' && !front ? -1 : 1
          actor.watched ??= now
          eyes = { gaze: [x * 15 * way, y * 10], turn: [x * 14 * way, y * 9] }
        } else actor.watched = null
        const wide = width * size
        const pad = (PAD / SIZE) * width
        const up = back((now - actor.born) / RISE) - (now > actor.gone ? ((now - actor.gone) / DROP) ** 2 : 0)
        const x = side === 'left' ? pad + wide / 2 + shift * width : canvas.width - pad - wide / 2 - shift * width
        try {
          act(c, paintings, skin, x, canvas.height - pad + (1 - up) * 0.86 * wide - (width - wide) * 0.19, wide, now, pose(actor, eyes), {
            say: line?.part && ((part, u) => line.part.say(part, u - line.began)),
            blink: [...(line?.part?.blink || []).map((b) => b + line.began), ...blinks(now, actor.seed)],
            flip: side === 'right' && !front,
          })
        } catch (err) {
          return dismiss(err)
        }
      }
    }
  }

  return {
    gather,
    listen,
    set,
    cue,
    draw,
    measure,
    /** Whether somebody is part way through a line. */
    busy: (now) => !!live?.part && (live.reel ? live.reel.time() != null : now - live.line.began < live.part.seconds),
    /** Whether they can be heard, so the music knows to step back. */
    heard: () => live?.reel?.time() != null,
    voiced: () => reels.size > 0,
    hush: (fade = 0.3) => live?.reel?.stop(fade),
    pause: () => live?.reel?.pause(),
    resume: () => live?.reel?.resume(),
    leave() {
      live?.reel?.stop(0.3)
      if (alive) strike()
      alive = false
    },
  }
}
