// Two made-up weeks of play for replay.mjs and its tests. Every name is
// invented, and the times are local so each day lands where it should.
import { pins } from './fixtures.mjs'

const at = (day, hour, minute = 0) => +new Date(2026, 2, 2 + day, hour, minute)

export function sample() {
  const history = []
  let n = 0
  const log = (day, hour, kind, fields = {}, minute = 0) =>
    history.push({ kind, title: kind, time: at(day, hour, minute), turn: 1, gold: 0, ...fields })
  const finish = (day, hour, project, count = 1, fields = {}) => {
    for (let k = 0; k < count; k++)
      log(day, hour, 'complete', { project, task: `gh:player/${project}#${++n}`, origin: 'pr', gold: k < 3 ? 10 : k < 6 ? 5 : 2, ...fields }, k)
  }
  const errand = (day, hour, project, kind, gold, fields = {}) =>
    log(day, hour, 'complete', { project, task: `errand:${project}/${kind}@${at(day, 0)}`, origin: 'errand', errand: kind, gold, ...fields })

  // Week one. A busy Monday, one city all Tuesday, then a wide Wednesday.
  finish(0, 10, 'tidepool', 4)
  finish(0, 14, 'moth', 2)
  finish(1, 10, 'tidepool', 9)
  finish(2, 9, 'tidepool')
  finish(2, 10, 'moth')
  finish(2, 11, 'foxglove')
  finish(2, 13, 'saltmarsh')
  finish(2, 15, 'acorn')
  // Thursday clears a siege, and Friday lifts the mist.
  errand(3, 9, 'saltmarsh', 'ci', 30, { defense: true })
  errand(3, 10, 'saltmarsh', 'cve', 60, { defense: true })
  errand(4, 9, 'kite', 'quiet', 30)
  errand(4, 10, 'pebble', 'quiet', 40)
  log(4, 12, 'ground', { gold: -120, wonder: 0, rank: 1 })
  finish(4, 13, 'tidepool', 3)
  log(4, 14, 'build', { wonder: 0, rank: 1 })
  // Nothing happens at the weekend.
  // Week two. Work that opens other work, a release, and a treaty.
  finish(7, 10, 'foxglove', 2, { opened: 1 })
  finish(7, 11, 'moth', 1, { opened: 2 })
  log(8, 9, 'renown', { project: 'tidepool', gold: 10, milestone: 'release:tidepool:v1', diplomacy: true })
  finish(8, 10, 'tidepool', 2)
  errand(9, 9, 'moth', 'loose', 18)
  errand(9, 10, 'acorn', 'idle', 25)
  errand(9, 11, 'foxglove', 'unsent', 12)
  // One note on Thursday, and a long Friday after a voyage lands.
  log(10, 9, 'complete', { project: 'acorn', task: 'manual:note', gold: 10 })
  finish(11, 9, 'tidepool', 7)
  finish(11, 11, 'moth', 7)
  log(11, 12, 'discovery', { gold: 40, island: 0 })
  log(11, 18, 'turn', { gold: 60, tribute: 45, full: true })

  return { schema: 1, turn: 2, gold: 300, pins: structuredClone(pins), plan: [], built: [0], raised: {}, history: history.reverse() }
}
