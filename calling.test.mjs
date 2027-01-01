import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import * as D from './public/dialogue.mjs'
import { cast } from './public/cast.mjs'
import { BATCH_KINDS } from './public/batches.mjs'
import { applyDailyRun, nextDailyJob, runDailyJob, tidyDailyAgent } from './public/daily-agent.mjs'
import {
  CALLINGS,
  callingNews,
  callingOf,
  callingView,
  pickCalling,
  settleCallings,
  takesCalling,
  tidyCallings,
} from './public/calling.mjs'

const DAY = 24 * 60 * 60 * 1000
const START = Date.parse('2026-03-01T15:00:00Z')
const NOW = Date.parse('2026-03-30T15:00:00Z')
const project = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1), repo: 'harbor/' + id })
const inv = { projects: [project('tidepool'), project('moth')], tasks: [] }

const win = (id, n) => ({ kind: 'complete', project: id, task: `${id}-${n}`, title: `Task ${n}`, time: START + n, turn: 1, gold: 10 })
const batch = (id, number, kind, more = {}) => ({
  id: `github:harbor/${id}#${number}`,
  project: id,
  host: 'github',
  repo: 'harbor/' + id,
  day: new Date(START + number * DAY / 4).toISOString().slice(0, 10),
  firstAt: START + number * DAY / 4,
  lastAt: START + number * DAY / 4,
  status: 'light_accept',
  prs: [{ number, title: `Change ${number}`, url: '', at: new Date(START + number * DAY / 4).toISOString() }],
  ...(kind ? { kind, sortedAt: 1000, sortedBy: 'practice', sortedPrs: [number] } : {}),
  ...more,
})
// `kinds` reads like a day's work: { release: 3, feature: 2 }.
const batches = (id, kinds, from = 1) =>
  Object.entries(kinds).flatMap(([kind, n]) => Array(n).fill(kind)).map((kind, n) => batch(id, from + n, kind))

function world({ done = 12, kinds = {}, on = true, ran = 12, id = 'tidepool' } = {}) {
  const game = G.initial(inv)
  game.history = Array.from({ length: done }, (_, n) => win(id, n))
  game.batches = batches(id, kinds)
  if (on || ran)
    game.dailyAgent = { ...tidyDailyAgent(null), enabled: on, backend: 'practice', milestones: ran ? { [id]: ran } : {} }
  return game
}
const grow = (game, to, id = 'tidepool') => {
  for (let n = G.earned(game).length; n < to; n++) game.history.unshift(win(id, n))
}
const look = (game, light = new Map(), projects = inv.projects) => settleCallings(game, projects, light, NOW)
const reload = (game) => G.migrate(JSON.parse(JSON.stringify(game)), inv)
const suggested = (game, id = 'tidepool') => game.callings?.[id]?.suggested

test('each kind of work has one calling, and "not sure" has none', () => {
  assert.deepEqual(
    CALLINGS.map((c) => [c.name, c.kind]),
    [
      ['Shipyard', 'release'],
      ['Workshop', 'feature'],
      ['Forge', 'repair'],
      ['Bastion', 'test_or_security'],
      ['Library', 'writing'],
      ['Academy', 'research_and_data'],
    ],
  )
  assert.deepEqual(
    CALLINGS.map((c) => c.kind),
    BATCH_KINDS.map((k) => k.id).filter((id) => id !== 'not_sure'),
  )
  for (const c of CALLINGS) {
    const game = world({ kinds: { [c.kind]: 3, not_sure: 9 } })
    look(game)
    assert.equal(callingOf(game, 'tidepool'), c.id)
    assert.equal(suggested(game).sorted, 3, 'not sure counts for nothing')
  }
})

test('a city is given a calling at 12 completions, and only after the agent has sorted for it', () => {
  const early = world({ done: 11, kinds: { release: 5 }, ran: 0 })
  assert.deepEqual(look(early), [])
  assert.equal(early.callings, undefined)

  // The 12-completion sort hasn't run yet, so its evidence isn't in.
  const waiting = world({ done: 12, kinds: { release: 5 }, ran: 0 })
  assert.deepEqual(look(waiting), [])

  const game = world({ kinds: { release: 4, feature: 2 } })
  assert.deepEqual(look(game), [{ project: 'tidepool', calling: 'shipyard', changed: true }])
  assert.equal(callingOf(game, 'tidepool'), 'shipyard')
  assert.equal(suggested(game).looked, 12)

  const off = world({ kinds: { release: 4 }, on: false })
  assert.deepEqual(look(off), [], 'no look while the agent is off')
})

test('a calling stays put between 12, 24 and 36, through new batches and reloads, and for good after 36', () => {
  let game = world({ kinds: { release: 3 } })
  look(game)
  const chosen = structuredClone(game.callings)

  // Ten repairs land before the next look. None of them count yet.
  game.batches.push(...batches('tidepool', { repair: 10 }, 20))
  for (const done of [13, 17, 23]) {
    grow(game, done)
    assert.deepEqual(look(game), [])
    game = reload(game)
    assert.deepEqual(look(game), [])
    assert.deepEqual(game.callings, chosen)
  }

  grow(game, 24)
  assert.deepEqual(look(game), [], 'waits for the sort at 24')
  game.dailyAgent.milestones.tidepool = 24
  assert.deepEqual(look(game), [{ project: 'tidepool', calling: 'forge', changed: true }])
  assert.equal(suggested(game).looked, 24)

  grow(game, 36)
  game.dailyAgent.milestones.tidepool = 36
  game.batches.push(...batches('tidepool', { writing: 11 }, 40))
  assert.equal(look(game)[0].calling, 'library')

  game.batches.push(...batches('tidepool', { research_and_data: 40 }, 60))
  for (const done of [37, 48, 72]) {
    grow(game, done)
    assert.deepEqual(look(game), [])
  }
  assert.equal(callingOf(reload(game), 'tidepool'), 'library')
})

test('a city that passes several points at once gets one look', () => {
  const game = world({ done: 40, kinds: { writing: 5 }, ran: 36 })
  assert.equal(look(game).length, 1)
  assert.equal(suggested(game).looked, 36)
  assert.deepEqual(look(game), [])

  // Its earlier sort covered 12. The one at 24 is still to come, so wait for it.
  const behind = world({ done: 27, kinds: { writing: 5 }, ran: 12 })
  assert.deepEqual(look(behind), [])
})

test('a tie keeps the calling a city has, and otherwise always lands the same way', () => {
  const kinds = { repair: 3, feature: 3, writing: 3 }
  const orders = [(a) => a, (a) => a.reverse(), (a) => a.sort((x, y) => x.kind.localeCompare(y.kind))]
  for (const order of orders) {
    const game = world({ kinds })
    game.batches = order(game.batches)
    look(game)
    assert.equal(callingOf(game, 'tidepool'), 'workshop')
  }

  const game = world({ kinds: { repair: 3 } })
  look(game)
  game.batches.push(...batches('tidepool', { release: 3 }, 20))
  grow(game, 24)
  game.dailyAgent.milestones.tidepool = 24
  assert.deepEqual(look(game), [{ project: 'tidepool', calling: 'forge', changed: false }])

  // One more release than repairs is enough to move it at the next look.
  game.batches.push(...batches('tidepool', { release: 1 }, 30))
  grow(game, 36)
  game.dailyAgent.milestones.tidepool = 36
  assert.equal(look(game)[0].calling, 'shipyard')
})

test('too little evidence leaves the look open instead of guessing', () => {
  const game = world({ kinds: { release: 2, feature: 2, not_sure: 6 } })
  assert.deepEqual(look(game), [])
  assert.equal(game.callings, undefined)

  // The third release arrives at 15 completions. The first calling comes then, and stays.
  grow(game, 15)
  game.batches.push(...batches('tidepool', { release: 1 }, 30))
  assert.equal(look(game)[0].calling, 'shipyard')
  game.batches.push(...batches('tidepool', { feature: 9 }, 40))
  grow(game, 23)
  assert.deepEqual(look(game), [])

  // The same holds for a finished city.
  const old = world({ done: 50, kinds: { writing: 1 }, ran: 36 })
  assert.deepEqual(look(old), [])
  old.batches.push(...batches('tidepool', { writing: 2 }, 30))
  assert.equal(look(old)[0].calling, 'library')

  // A later sort can take evidence away. The city keeps its calling and the look is spent.
  const thin = world({ kinds: { release: 3 } })
  look(thin)
  for (const b of thin.batches) b.kind = 'not_sure'
  thin.dailyAgent.milestones.tidepool = 24
  grow(thin, 24)
  const before = structuredClone(suggested(thin))
  assert.deepEqual(look(thin), [{ project: 'tidepool', calling: 'shipyard', changed: false }])
  assert.deepEqual(suggested(thin), { ...before, looked: 24 })
  thin.batches.push(...batches('tidepool', { repair: 9 }, 40))
  assert.deepEqual(look(thin), [])
})

test('an existing city gets a calling even if its sort at 12, 24 or 36 ran before callings existed', () => {
  // This is a save from the last version: all three points are recorded as done,
  // so the daily agent has no milestone job left to offer.
  const old = world({ done: 41, kinds: { research_and_data: 4, feature: 1 }, on: false, ran: 36 })
  const save = JSON.parse(JSON.stringify(old))
  const game = G.migrate(save, inv)
  assert.equal(game.callings, undefined)
  game.dailyAgent.enabled = true
  assert.equal(nextDailyJob(game, { day: '2026-03-30', projects: inv.projects, deeds: () => 41 }), null)
  assert.deepEqual(look(game), [{ project: 'tidepool', calling: 'academy', changed: true }])
  assert.deepEqual(look(reload(game)), [])

  // A record that survives only in the run history counts too.
  const runs = world({ kinds: { feature: 3 }, ran: 0 })
  runs.dailyAgent.runs = [
    { id: 'm', trigger: 'milestone', project: 'tidepool', milestone: 12, day: '2026-03-10', at: 1, agent: 'practice', status: 'ok' },
  ]
  assert.equal(look(runs)[0].calling, 'workshop')
})

test('the player’s choice wins, outlasts later looks and can be handed back', () => {
  let game = world({ kinds: { release: 3 } })
  look(game)
  assert.equal(pickCalling(game, 'tidepool', 'library'), true)
  assert.equal(callingOf(game, 'tidepool'), 'library')

  game.batches.push(...batches('tidepool', { repair: 8 }, 20))
  grow(game, 24)
  game.dailyAgent.milestones.tidepool = 24
  assert.deepEqual(look(game), [{ project: 'tidepool', calling: 'forge', changed: false }])
  game = reload(game)
  assert.equal(callingOf(game, 'tidepool'), 'library')
  assert.equal(callingNews([{ project: 'tidepool', calling: 'forge', changed: false }]), null)

  // Going back gives the latest suggestion.
  assert.equal(pickCalling(game, 'tidepool', ''), true)
  assert.equal(callingOf(game, 'tidepool'), 'forge')

  assert.equal(pickCalling(game, 'tidepool', 'casino'), false)
  assert.equal(callingOf(game, 'tidepool'), 'forge')
})

test('without the daily agent a player can choose by hand, before 12 completions too', () => {
  const game = world({ done: 1, on: false, ran: 0 })
  assert.equal(pickCalling(game, 'tidepool', 'academy'), true)
  assert.equal(callingOf(reload(game), 'tidepool'), 'academy')
  assert.equal(callingOf(game, 'moth'), '')
  pickCalling(game, 'tidepool', '')
  assert.equal(reload(game).callings, undefined, 'a cleared choice leaves nothing behind')
})

test('the examples stay as they were when the calling was chosen', () => {
  const game = world({ kinds: { release: 5, feature: 1 } })
  game.batches[4].prs.push({ number: 90, title: 'Tag it', url: '', at: game.batches[4].prs[0].at })
  game.batches[4].diff = '+SECRET'
  look(game)
  const said = structuredClone(suggested(game))
  assert.equal(said.matched, 5)
  assert.equal(said.sorted, 6)
  assert.equal(said.day, '2026-03-30')
  assert.deepEqual(
    said.examples.map((e) => [e.number, e.title, e.more]),
    [[5, 'Change 5', 1], [4, 'Change 4', 0], [3, 'Change 3', 0]],
  )
  assert.deepEqual(Object.keys(said.examples[0]).sort(), ['batch', 'day', 'more', 'number', 'title'])
  for (const b of game.batches) b.prs[0].title = 'Renamed since'
  assert.deepEqual(suggested(reload(game)), said)
})

test('only cities in the player’s own realm have a calling', () => {
  const game = world({ kinds: { release: 4 } })
  const [tidepool] = inv.projects
  const at = (stance) => new Map([['tidepool', { stance }]])
  assert.equal(takesCalling(game, tidepool, at('sovereign')), true)
  assert.equal(takesCalling(game, tidepool, at('allied')), true)
  assert.equal(takesCalling(game, tidepool, at('foreign')), false)
  assert.equal(takesCalling(game, undefined), false)
  assert.equal(takesCalling(game, { id: 'watchport:reef/kelp', repo: 'reef/kelp', watchport: true }), false)
  assert.equal(takesCalling(game, { id: 'athenaeum:notes', estate: true }), false)
  assert.equal(takesCalling({ ...game, athenaeumPins: ['tidepool'] }, tidepool), false)
  assert.deepEqual(look(game, at('foreign')), [])

  // Two hosts can hold the same path. Each folder keeps its own calling.
  const twins = [
    { id: 'port', repo: 'team/port', host: { kind: 'github' } },
    { id: 'port-2', repo: '', host: { kind: 'azure' } },
  ]
  const both = world({ kinds: { release: 3 }, id: 'port' })
  both.batches.push(...batches('port-2', { writing: 3 }))
  both.history.push(...Array.from({ length: 12 }, (_, n) => win('port-2', n)))
  both.dailyAgent.milestones['port-2'] = 12
  look(both, new Map(), twins)
  assert.equal(callingOf(both, 'port'), 'shipyard')
  assert.equal(callingOf(both, 'port-2'), 'library')
})

test('older saves load unchanged, and a damaged entry is dropped without losing the choice', () => {
  const save = { gold: 40, history: [win('tidepool', 1)], pins: [['tidepool', null, null, null, null, null]] }
  assert.equal('callings' in G.migrate(save, inv), false)
  assert.equal('callings' in G.initial(inv), false)
  for (const raw of [null, 7, 'x', [], {}, { tidepool: null }, { tidepool: { picked: 'casino' } }])
    assert.equal(tidyCallings(raw), undefined)

  assert.deepEqual(
    tidyCallings({
      tidepool: {
        picked: 'forge',
        prompt: 'RAW',
        suggested: { calling: 'shipyard', looked: 13, examples: 'no' },
      },
      moth: {
        suggested: {
          calling: 'library',
          looked: 24,
          day: 'yesterday',
          matched: -2,
          sorted: 'many',
          diff: '+SECRET',
          examples: [
            { batch: 'b', day: '2026-03-10', number: 4, title: 'Fine\u202e\ntitle', more: 0, patch: '+SECRET' },
            { batch: 'b', day: '2026-03-10', number: 0, title: 'No number' },
            null,
          ],
        },
      },
    }),
    {
      tidepool: { picked: 'forge' },
      moth: {
        suggested: {
          calling: 'library',
          looked: 24,
          day: '',
          matched: 0,
          sorted: 0,
          examples: [{ batch: 'b', day: '2026-03-10', number: 4, title: 'Fine title', more: 0 }],
        },
      },
    },
  )
})

test('a calling pays nothing: the same play ends the same with and without one', () => {
  const play = (choose) => {
    const game = world({ done: 12, kinds: { release: 6 }, ran: 12 })
    if (choose) {
      look(game)
      pickCalling(game, 'moth', 'forge')
    }
    const { tasks } = G.catalog(
      { ...inv, tasks: [1, 2, 3, 4, 5].map((n) => ({ id: 't' + n, project: n % 2 ? 'tidepool' : 'moth', source: 'local', title: 'Job ' + n, status: 'todo', ref: 'a/b' })) },
      game,
    )
    const paid = [...tasks.values()].map((t) => {
      const parts = G.payout(game, t, NOW)
      G.complete(game, t)
      return parts
    })
    return {
      paid,
      gold: game.gold,
      levels: ['tidepool', 'moth'].map((id) => G.level(game, id)),
      built: game.built,
      works: G.works(game),
      price: G.price(game, 0),
      age: G.ageOf(game),
      days: G.activeDays(game),
      history: game.history.map(({ kind, title, gold, project }) => ({ kind, title, gold, project })),
    }
  }
  assert.deepEqual(play(true), play(false))
})

test('a choice made in another window survives a daily run that finishes later', async () => {
  const start = world({ kinds: { feature: 1 }, ran: 0 })
  start.batches.push(...batches('tidepool', { '': 4 }, 10))
  start.dailyAgent.lastDailyDay = '2026-03-30'
  let live = start
  let disk = structuredClone(start)
  let asked = false
  let conflicts = 0
  const job = nextDailyJob(live, { day: '2026-03-30', projects: inv.projects, deeds: () => 12 })
  assert.equal(job.trigger, 'milestone')

  const outcome = await runDailyJob({
    getGame: () => live,
    job,
    automatic: true,
    persist: async (yields, expected) => {
      if (live !== expected) return false
      if (asked && !conflicts++) {
        // The other window saved first, so this one adopts what it wrote.
        live = structuredClone(disk)
        return false
      }
      disk = structuredClone(live)
      return true
    },
    request: async () => {
      asked = true
      pickCalling(disk, 'tidepool', 'academy')
      return {
        trigger: 'milestone',
        day: '2026-03-30',
        project: 'tidepool',
        milestone: 12,
        backend: { id: 'practice' },
        classifications: start.batches.slice(1).map((b) => ({ batchId: b.id, kind: 'release', repairOf: null })),
      }
    },
    afterApply: (game) => look(game),
    now: () => NOW,
  })
  assert.equal(outcome.ok, true)
  assert.equal(conflicts, 2)
  assert.equal(callingOf(disk, 'tidepool'), 'academy')
  assert.equal(suggested(disk).calling, 'shipyard', 'the run still leaves its suggestion to go back to')

  // The same holds when the choice is made in this window while the run is out.
  applyDailyRun(live, { trigger: 'daily', day: '2026-03-31', classifications: [] }, NOW)
  assert.equal(callingOf(live, 'tidepool'), 'academy')
})

const view = (game, more = {}) =>
  callingView(game, { ...inv.projects[0], ...more })

test('the panel explains a calling, says when it can change and offers the way back', () => {
  const game = world({ kinds: { release: 4, feature: 2 } })
  look(game)
  let html = view(game)
  assert.match(html, /<strong>Shipyard<\/strong>/)
  assert.match(html, /Releases made up 4 of the 6 batches/)
  assert.match(html, /looks again at 24 completions/)
  assert.match(html, /Change 4/)
  assert.match(html, /<option value="" selected>Suggested · Shipyard</)
  assert.doesNotMatch(html, /data-act="calling-follow"/)

  pickCalling(game, 'tidepool', 'library')
  html = view(game)
  assert.match(html, /<strong>Library<\/strong>/)
  assert.match(html, /You chose this/)
  assert.match(html, /<option value="library" selected>/)
  assert.match(html, /data-act="calling-follow" data-id="tidepool"[^>]*>Use Shipyard</)
  assert.match(html, /Why the daily agent suggested Shipyard/)

  pickCalling(game, 'tidepool', 'shipyard')
  assert.doesNotMatch(view(game), /data-act="calling-follow"/, 'nothing to go back to when you agree')

  const last = world({ done: 36, kinds: { release: 4 }, ran: 36 })
  look(last)
  assert.match(view(last), /won’t change unless you choose another/)
})

test('a city without a calling says what would give it one', () => {
  const off = world({ done: 4, on: false, ran: 0 })
  assert.match(view(off), /No calling yet/)
  assert.match(view(off), /Pick one yourself/)
  assert.match(view(off), /data-act="settings" data-id="agents\/dailyAgentOptions"/)
  assert.match(view(off), /<option value="" selected>No calling</)

  assert.match(view(world({ done: 9, ran: 0 })), /3 to go/)
  assert.match(view(world({ kinds: { release: 4 }, ran: 0 })), /after its next run/)
  assert.match(view(world({ kinds: { release: 1 } })), /three batches of the same kind/)
  // With no batches there is no run to wait for.
  assert.match(view(world({ ran: 0 })), /three batches of the same kind/)
  // Open land isn't known for anything yet.
  assert.equal(view(world({ done: 0, on: false, ran: 0 })), '')
})

test('titles from a code host are shown as text', () => {
  const hostile = ['<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', '</summary></details><svg onload=alert(1)>']
  const game = world({ kinds: { release: 3 } })
  game.batches.forEach((b, n) => (b.prs[0].title = hostile[n] + '\u202e'))
  look(game)
  const html = view(game, { id: 'tidepool', name: '<b>Tidepool</b>' })
  assert.doesNotMatch(html, /<(img src=x|script|svg onload|b>Tidepool)/)
  assert.match(html, /&lt;script&gt;/)
  // A hand-edited save goes around the cleaning, so the panel escapes what is left.
  suggested(game).examples[0].title = 'Hidden\u202etext'
  assert.match(view(game), /Hidden\[U\+202E\]text/)
})

test('news names one city, counts several and ignores quiet looks', () => {
  const at = (project, calling) => ({ project, calling, changed: true })
  const name = (id) => project(id).name
  assert.equal(callingNews([], name), null)
  assert.deepEqual(callingNews([at('tidepool', 'academy')], name), {
    text: 'Tidepool is now known as an Academy',
    project: 'tidepool',
    calling: 'academy',
  })
  assert.equal(callingNews([at('tidepool', 'forge'), at('moth', 'forge')], name).text, '2 cities have a new calling')
})

test('every calling has someone to speak for it and something to say in the square', () => {
  const heard = new Set()
  for (const { id } of CALLINGS) {
    const [who, line] = D.callingLine(id)
    assert.ok(cast[who])
    assert.ok(line.length <= 80)
    assert.ok(D.occasions.includes('calling:' + id))
    const talk = (calling) =>
      Array.from({ length: 40 }, (_, n) => D.chatter(n, { action: 'idle' }, { left: 1, city: 'Foxglove', next: 'Camp', calling }).join('|'))
    const own = talk(id).filter((line) => !talk('').includes(line))
    assert.equal(new Set(own).size, 1, id)
    heard.add(own[0])
  }
  assert.equal(heard.size, CALLINGS.length)
})
