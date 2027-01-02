import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import * as G from './public/game.mjs'
import * as R from './public/realm.mjs'
import * as P from './public/panels.mjs'
import { applySurvey, errandCheck, keepItems, lights, postures, unwaive, waive, waivedList } from './public/upkeep.mjs'
import { DAY, errandId, evidence, mergedVulns, noFix } from './public/errands.mjs'
import { brief } from './public/brief.mjs'
import { counsel, proclaim } from './public/decrees.mjs'
import { deeds } from './public/ages.mjs'
import { applyRenown, cityStanding, logDispatch, realmStanding } from './public/renown.mjs'
import { envoys, handoff, returnedErrands, send } from './public/handoff.mjs'
import { rank } from './public/dispatch.mjs'
import { button, esc } from './public/dom.mjs'

const NOW = Date.parse('2026-09-15T12:00:00Z')
// These tests play out around one fixed moment.
mock.timers.enable({ apis: ['Date'], now: NOW })
const sec = (daysAgo) => Math.floor((NOW - daysAgo * DAY) / 1000)

function baseCity(more = {}) {
  return {
    last: sec(2),
    mine: sec(2),
    weeks: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
    branch: 'main',
    remote: true,
    behind: 0,
    upstream: 'origin/main',
    loose: { count: 0, oldest: 0, newest: 0, files: [] },
    unsent: { count: 0, since: 0, branches: [] },
    idle: { count: 0, since: 0, branches: [] },
    stashes: { count: 0, since: 0, items: [] },
    detritus: { count: 0, files: [], large: [], worktrees: [], drift: [] },
    secrets: { count: 0, files: [] },
    conflicts: { count: 0, state: '', files: [] },
    hygiene: { readme: true, license: true, gitignore: true, contributing: true, packages: [], lockfiles: [], coauthors: 0, posts: [] },
    ...more,
  }
}

function makeRealm(cities, signals = { cities: {}, outreach: {} }) {
  const list = Object.keys(cities).map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), path: id, repo: 'me/' + id }))
  const projects = new Map(list.map((p) => [p.id, p]))
  const game = G.initial({ projects: list, tasks: [] })
  const survey = { cities }
  const look = (now = NOW, sig = signals) => applySurvey(game, survey, projects, 'me', now, sig)
  const lightMap = (now = NOW) => lights(game, survey, projects, 'me', now)
  return { game, survey, signals, projects, look, lightMap }
}

test('critical CVEs besiege a city, pause tribute in standard mode, and pay a siege bounty when patched', () => {
  const signals = {
    cities: {
      alpha: {
        github: {
          isPrivate: false,
          stars: 12,
          ci: { state: 'SUCCESS', branch: 'main' },
          alerts: [
            {
              id: 'CVE-2026-9999',
              cve: 'CVE-2026-9999',
              severity: 'CRITICAL',
              package: 'urllib3',
              ecosystem: 'PyPI',
              manifest: 'uv.lock',
              fixed: '2.2.3',
              summary: 'Proxy auth leak',
            },
          ],
          secretAlerts: [],
          stalePrs: [],
          staleIssues: [],
        },
      },
    },
    outreach: {},
  }
  const r = makeRealm({ alpha: baseCity(), beta: baseCity() }, signals)
  const res = r.look()
  const cveId = errandId('alpha', 'cve')
  assert.ok(res.posted.includes(cveId))
  assert.equal(r.game.errands[cveId].critical, true)

  const lm = r.lightMap()
  const pm = postures(r.game, lm)
  assert.equal(pm.get('alpha').state, 'besieged')
  assert.equal(pm.get('beta').state, 'calm')

  // In standard peril mode, besieged alpha sends 0 tribute while beta sends full tribute.
  G.record(r.game, 'complete', 'Done', { project: 'beta', time: NOW, gold: 10 })
  const tribStd = G.tribute(r.game, lm, pm)
  assert.equal(tribStd.cities.find((c) => c.id === 'alpha').gold, 0)
  assert.ok(tribStd.cities.find((c) => c.id === 'beta').gold > 0)

  // In cozy peril mode, tribute is untouched even during a siege.
  r.game.peril = 'cozy'
  const tribCozy = G.tribute(r.game, lm, pm)
  assert.ok(tribCozy.cities.find((c) => c.id === 'alpha').gold > 0)
  r.game.peril = 'standard'

  // Brief hands the exact CVE & fixed version to T3.
  const { tasks } = G.catalog({ projects: [...r.projects.values()], tasks: [] }, r.game, NOW)
  const text = brief(tasks.get(cveId), r.projects, tasks, r.survey, { signals })
  assert.match(text, /CVE-2026-9999/)
  assert.match(text, /fix >= 2\.2\.3/)
  assert.match(text, /uv\.lock/)

  // Hold the Walls decree adds +25 gold on clearing a defense errand.
  const offered = counsel(r.game, { threats: 1 })
  assert.equal(offered[0].id, 'bulwark')
  proclaim(r.game, 'bulwark', G.earned(r.game).length)

  // Once the CVE is patched, the next signal check clears it and credits the Defend deed.
  signals.cities.alpha.github.alerts = []
  const cleared = r.look(NOW + DAY)
  assert.equal(cleared.cleared.length, 1)
  assert.equal(cleared.cleared[0].errand, 'cve')
  assert.equal(cleared.cleared[0].gold, 100) // 50 base + 25 critical + 25 Hold the Walls
  assert.equal(postures(r.game, lm).get('alpha').state, 'calm')
  assert.equal(deeds.find((d) => d.id === 'defend').count(r.game), 1)
})

test('local detritus, stashes, broken CI and CRAN checks escalate by tier and respect Keep and Resting', () => {
  const signals = {
    cities: {
      alpha: {
        github: { ci: { state: 'FAILURE', branch: 'main' }, alerts: [], secretAlerts: [], stalePrs: [], staleIssues: [] },
        packages: [{ ecosystem: 'CRAN', name: 'alpha', version: '0.2.0', checkStatus: 'ERROR', downloadsMonth: 1200 }],
      },
    },
    outreach: {},
  }
  const r = makeRealm(
    {
      alpha: baseCity({
        detritus: { count: 2, files: ['.DS_Store'], large: [{ path: 'big.bin', bytes: 8_000_000 }], worktrees: [], drift: [] },
        stashes: { count: 1, since: sec(20), items: [{ ref: 'stash@{0}', at: sec(20), subject: 'wip' }] },
      }),
    },
    signals,
  )
  const posted = r.look().posted
  assert.ok(posted.includes(errandId('alpha', 'ci')))
  assert.ok(posted.includes(errandId('alpha', 'cran')))
  assert.ok(posted.includes(errandId('alpha', 'detritus')))
  assert.ok(posted.includes(errandId('alpha', 'stashes')))

  const lm = r.lightMap()
  assert.equal(postures(r.game, lm).get('alpha').state, 'strained')

  // Keeping the large blob narrows detritus without waiving .DS_Store.
  const detId = errandId('alpha', 'detritus')
  keepItems(r.game, detId, ['blob:big.bin'], r.survey, r.projects, 'me', NOW, signals)
  assert.equal(r.game.errands[detId].left, 1)
  assert.deepEqual(evidence('detritus', r.survey.cities.alpha, NOW, r.game.waived[detId]), ['Tracked junk · .DS_Store'])

  // Resting silences all threats cleanly.
  r.game.rhythms = { alpha: 'resting' }
  const restingMap = r.lightMap()
  assert.equal(postures(r.game, restingMap).get('alpha').state, 'calm')

  // Waiving a CVE or CI check removes it cleanly.
  r.game.rhythms = { alpha: 'monthly' }
  assert.equal(waive(r.game, errandId('alpha', 'ci'), r.survey.cities.alpha, signals.cities.alpha), true)
  assert.equal(r.game.errands[errandId('alpha', 'ci')], undefined)
})

test('playing well with others awards one-time world milestones and supports manual dispatches', () => {
  const signals = {
    cities: {
      tidepool: {
        github: {
          isPrivate: false,
          stars: 55,
          forks: 7,
          contributors: ['carol'],
          releases: { count: 2, latest: { tag: 'v0.5.0', url: 'https://github.com/me/tidepool/releases/tag/v0.5.0' }, downloads: 180 },
          community: { health: 100, missing: [] },
        },
        packages: [
          { ecosystem: 'CRAN', name: 'tidepool', version: '0.5.0', downloadsMonth: 2400, revdeps: 3, checkStatus: 'OK', url: 'https://cran.r-project.org/package=tidepool' },
        ],
      },
    },
    outreach: {
      posts: [{ source: 'rss', title: 'Introducing Tidepool', url: 'https://blog.example/tidepool', at: '2026-09-10', project: 'tidepool' }],
      social: [{ source: 'hn', text: 'Show HN: Tidepool', url: 'https://news.ycombinator.com/item?id=42', at: '2026-09-11', likes: 90, project: 'tidepool' }],
      citations: { total: 14, works: 2, byProject: { tidepool: { doi: '10.5281/zenodo.1', count: 14, url: 'https://doi.org/10.5281/zenodo.1' } } },
    },
  }
  const r = makeRealm({ tidepool: baseCity() }, signals)

  const standing = cityStanding('tidepool', r.survey, signals, r.game)
  assert.equal(standing.stars, 55)
  assert.equal(standing.downloadsMonth, 2400)
  assert.equal(standing.revdeps, 3)
  assert.equal(standing.rank, 'Renowned Capital')

  const first = applyRenown(r.game, r.projects, r.survey, signals, NOW)
  // Anti-flood: 55 stars awards only the highest tier (50) and silently marks 10 seen;
  // 2400 downloads awards only 1000 and silently marks 100 seen.
  assert.ok(first.some((e) => e.milestone === 'stars:tidepool:50'))
  assert.ok(!first.some((e) => e.milestone === 'stars:tidepool:10'))
  assert.ok(r.game.milestones['stars:tidepool:10'])
  assert.ok(first.some((e) => e.milestone === 'dl:tidepool:CRAN:1000'))
  assert.ok(!first.some((e) => e.milestone === 'dl:tidepool:CRAN:100'))
  assert.ok(r.game.milestones['dl:tidepool:CRAN:100'])
  assert.ok(first.length >= 6)
  // Running again never double-awards any milestone.
  assert.deepEqual(applyRenown(r.game, r.projects, r.survey, signals, NOW + DAY), [])

  // Historical RSS posts older than 45 days are marked seen without spamming Chronicle.
  signals.outreach.posts.push({ source: 'rss', title: 'Ancient post', url: 'https://blog.example/old', at: '2024-01-01', project: 'tidepool' })
  assert.deepEqual(applyRenown(r.game, r.projects, r.survey, signals, NOW + DAY), [])
  assert.ok(r.game.milestones['post:https://blog.example/old'])

  // Manual dispatch pays once per day and respects Open the Gates decree.
  proclaim(r.game, 'gates', G.earned(r.game).length)
  const d1 = logDispatch(r.game, { title: 'Spoke on podcast', channel: 'talk', project: 'tidepool', url: 'https://example.com/ep1' }, NOW)
  assert.equal(d1.gold, 20)
  const d2 = logDispatch(r.game, { title: 'Second post same day', channel: 'blog', project: 'tidepool' }, NOW + 1000)
  assert.equal(d2.gold, 0)

  // Diplomacy deed counts both automatic renown milestones and manual dispatches.
  assert.ok(deeds.find((d) => d.id === 'diplomacy').count(r.game) >= 8)

  // Realm UI helpers render cleanly with proper escaping.
  const realm = realmStanding(r.projects, r.survey, signals, r.game)
  assert.equal(realm.stars, 55)
  assert.equal(realm.downloadsMonth, 2400)
  assert.match(R.harborStanding(standing, r.projects.get('tidepool'), button, esc), /Renowned Capital/)
  assert.match(R.worldStageBox(realm, { checked: '2026-09-15T12:00:00Z' }, button, esc), /55 stars/)
  assert.match(R.siegeLayer(r.game, new Map([['tidepool', { state: 'besieged', tier: 4 }]])), /siegeAura besieged/)
  const [, settingsBody] = P.settingsPanel({
    key: '',
    game: r.game,
    inventory: { projects: [], tasks: [], errors: {}, truncated: [] },
    busy: false,
    projectName: (id) => id,
    watchHtml: '',
  })
  assert.match(settingsBody, /data-id="standard"[^>]*aria-pressed="true"/)
  assert.match(settingsBody, /data-id="cozy"[^>]*aria-pressed="false"/)
})

test('handoff keeps secrets and human replies with you, while dispatch prioritizes critical CVEs and skips guest alerts', () => {
  assert.equal(handoff({ source: 'errand', kind: 'secret' }).lane, 'self')
  assert.equal(handoff({ source: 'errand', kind: 'prs' }).lane, 'self')
  assert.equal(handoff({ source: 'errand', kind: 'issues' }).lane, 'self')
  assert.equal(handoff({ source: 'errand', kind: 'cve', defense: true }).lane, 'send')

  // Morning Dispatch ranks a critical CVE siege ahead of ordinary chores.
  const r = makeRealm({ alpha: baseCity(), beta: baseCity() })
  r.game.errands = {
    [errandId('alpha', 'cve')]: { kind: 'cve', project: 'alpha', at: NOW, n: 1, left: 1, critical: true },
    [errandId('beta', 'loose')]: { kind: 'loose', project: 'beta', at: NOW, n: 2, left: 2, since: NOW - 3 * DAY },
  }
  const { tasks } = G.catalog({ projects: [...r.projects.values()], tasks: [] }, r.game, NOW)
  const pools = rank({ game: r.game, tasks, projects: r.projects, now: NOW })
  assert.equal(pools.send[0], errandId('alpha', 'cve'))

  // A guest repository (owned by another org) does not generate maintainer CI/CVE alerts for you.
  const guestProjects = new Map([['upstream', { id: 'upstream', name: 'Upstream', path: 'upstream', repo: 'other-org/upstream' }]])
  const guestGame = G.initial({ projects: [...guestProjects.values()], tasks: [] })
  guestGame.rhythms = { upstream: 'monthly' }
  const guestSignals = {
    cities: {
      upstream: {
        github: {
          ci: { state: 'FAILURE', branch: 'main' },
          alerts: [{ id: 'CVE-2026-1', severity: 'CRITICAL', package: 'x' }],
          stalePrs: [{ number: 1, title: 'Old', days: 40 }],
          staleIssues: [],
        },
      },
    },
  }
  const res = applySurvey(guestGame, { cities: { upstream: baseCity() } }, guestProjects, 'me', NOW, guestSignals)
  assert.deepEqual(res.posted, [])
})

test('a signal source that does not answer never clears an errand or pays', () => {
  const known = {
    ci: { state: 'FAILURE', branch: 'main' },
    alerts: [{ id: 'CVE-1', cve: 'CVE-1', severity: 'HIGH', package: 'a' }],
    secretAlerts: [],
    stalePrs: [{ number: 1 }],
    staleIssues: [{ number: 2 }],
  }
  const r = makeRealm({ alpha: baseCity() }, { cities: { alpha: { github: known } }, outreach: {} })
  r.look()
  const ids = ['cve', 'ci', 'prs', 'issues'].map((kind) => errandId('alpha', kind))
  for (const id of ids) assert.ok(r.game.errands[id], id)

  const silent = { ci: { state: 'PENDING' }, alerts: null, secretAlerts: null, stalePrs: null, staleIssues: null }
  const { cleared } = r.look(NOW, { cities: { alpha: { github: silent, osv: { vulns: null } } }, outreach: {} })
  assert.equal(cleared.length, 0)
  for (const id of ids) assert.ok(r.game.errands[id] && !r.game.errands[id].done, id)
})

test('advisories that were only in an old checkout leave without pay', () => {
  const id = errandId('alpha', 'cve')
  const vuln = (n) => ({ id: 'CVE-' + n, cve: 'CVE-' + n, severity: 'HIGH', package: 'a', manifest: 'uv.lock', source: 'osv' })
  const at = (vulns, rest) => ({ cities: { alpha: { osv: { vulns, total: vulns.length, ...rest } } }, outreach: {} })
  const later = (first, next) => {
    const r = makeRealm({ alpha: baseCity() }, first)
    r.look()
    const { gold } = r.game
    const { cleared } = r.look(NOW + 1000, next)
    assert.equal(cleared.length > 0, r.game.gold > gold)
    const e = r.game.errands[id]
    return cleared[0]?.title || (e ? `${e.left} left of ${e.n}` : 'dropped')
  }
  const old = at([vuln(1), vuln(2)])
  const main = { ref: 'origin/main' }
  // The version before this one read whatever was checked out. The server says
  // when main left the versions they were about.
  const stray = (...ns) => ({ ...main, strays: ns.map((n) => ({ id: 'CVE-' + n, package: 'A', left: sec(1) })) })
  assert.equal(later(old, at([], stray(1, 2))), 'dropped')
  assert.equal(later(old, at([vuln(2)], stray(1))), '1 left of 1')
  // Anything else that went missing was patched, such as one only Dependabot listed.
  assert.equal(later(old, at([], main)), 'Patched 2 security advisories')
  assert.equal(later(old, at([], stray(1))), 'Patched 1 security advisory')
  const since = { ...main, strays: [{ id: 'CVE-1', package: 'a', left: NOW / 1000 + 1 }, ...stray(2).strays] }
  assert.equal(later(old, at([], since)), 'Patched 1 security advisory')
  // One patched before the update still counts.
  const r = makeRealm({ alpha: baseCity() }, at([vuln(1), vuln(2), vuln(3)]))
  for (const sig of [at([vuln(1), vuln(2), vuln(3)]), at([vuln(1), vuln(2)])]) r.look(NOW, sig)
  assert.equal(r.look(NOW + 1000, at([], stray(1, 2))).cleared[0].title, 'Patched 1 security advisory')
  // From then on main is what counts, whatever is checked out.
  assert.equal(later(at([vuln(1)], main), at([], main)), 'Patched 1 security advisory')
  // Losing the remote leaves only the checkout to read, and that proves no patch.
  assert.equal(later(at([vuln(1)], main), at([], { ref: '' })), 'dropped')
  assert.equal(later(at([vuln(1), vuln(2)], main), at([vuln(2)], { ref: '' })), '1 left of 1')
  // GitHub reads main itself, so what it says still counts.
  const both = (alerts, vulns, rest) => {
    const sig = at(vulns, rest)
    sig.cities.alpha.github = { alerts }
    return sig
  }
  const lost = { ref: '' }
  assert.equal(later(both([vuln(1)], [], main), both([], [], lost)), 'Patched 1 security advisory')
  assert.equal(later(both([vuln(1)], [vuln(1)], main), both([], [], lost)), 'Patched 1 security advisory')
  assert.equal(later(both([vuln(1)], [vuln(2)], main), both([], [], lost)), 'Patched 1 security advisory')
  assert.equal(later(both([vuln(1)], [vuln(2)], main), both([vuln(1)], [], lost)), '1 left of 1')
  // So does a patch seen while the remote could still be read, whichever one it was.
  for (const first of [1, 2]) {
    const s = makeRealm({ alpha: baseCity() }, at([vuln(1), vuln(2)], main))
    for (const sig of [at([vuln(1), vuln(2)], main), at([vuln(3 - first)], main)]) s.look(NOW, sig)
    assert.equal(s.look(NOW + 1000, at([], lost)).cleared[0].title, 'Patched 1 security advisory')
  }
  // The last look says who listed it, not the first.
  const t = makeRealm({ alpha: baseCity() }, both([vuln(1)], [vuln(1)], main))
  for (const sig of [both([vuln(1)], [vuln(1)], main), both([], [vuln(1)], main)]) t.look(NOW, sig)
  assert.deepEqual([t.look(NOW + 1000, both([], [], lost)).cleared, t.game.errands[id]], [[], undefined])
  assert.deepEqual(evidence('cve', baseCity(), NOW, null, at([vuln(1)], main).cities.alpha), [
    'HIGH · CVE-1 · a · uv.lock on origin/main',
  ])
})

test('checks that never started are not broken CI', () => {
  const id = errandId('alpha', 'ci')
  const at = (ci) => ({ cities: { alpha: { github: { ci: { branch: 'main', ...ci } } } }, outreach: {} })
  const failing = at({ state: 'FAILURE', failing: ['macos', 'lint'] })
  const unstarted = at({ state: 'UNSTARTED', reason: 'The job was not started because recent account payments have failed.' })
  const seen = (signals) => evidence('ci', baseCity(), NOW, null, signals.cities.alpha)
  assert.deepEqual(seen(failing), ['Default branch (main) checks are FAILURE: macos, lint'])
  assert.deepEqual(seen(at({ state: 'FAILURE' })), ['Default branch (main) checks are FAILURE'])
  assert.deepEqual(seen(unstarted), [
    'Default branch (main) checks never started, so they say nothing about the code. GitHub: The job was not started because recent account payments have failed.',
  ])
  assert.deepEqual(makeRealm({ alpha: baseCity() }, unstarted).look().posted, [])

  // An errand for a real failure waits, because nobody knows whether it is fixed.
  const r = makeRealm({ alpha: baseCity() }, failing)
  assert.deepEqual(r.look().posted, [id])
  const { gold } = r.game
  assert.deepEqual(r.look(NOW + 1000, unstarted).cleared, [])
  assert.ok(r.game.errands[id])
  assert.equal(r.look(NOW + 2000, at({ state: 'SUCCESS' })).cleared.length, 1)
  assert.ok(r.game.gold > gold)

  // An older version couldn't tell them apart. Its errand leaves without pay when
  // GitHub had already refused the jobs long before it was posted.
  const later = (refusedAt) => {
    const old = makeRealm({ alpha: baseCity() }, at({ state: 'FAILURE' }))
    old.look()
    const before = old.game.gold
    const waiting = at({ state: 'UNSTARTED', reason: 'The job was not started.', refusedAt })
    assert.equal(old.look(NOW + 1000, waiting).cleared.length, 0)
    assert.equal(old.game.gold, before)
    if (!old.game.errands[id]) return 'dropped'
    return old.look(NOW + 2000, at({ state: 'SUCCESS' })).cleared[0].title
  }
  const hours = (n) => (NOW + n * 3600_000) / 1000
  assert.equal(later(hours(-5)), 'dropped')
  // Otherwise the code may really have been broken, and mending it still pays.
  for (const unsure of [hours(-1), hours(0), undefined]) assert.equal(later(unsure), 'Repaired default-branch CI')
})

test('an unknown CRAN status or an unread checkout proves nothing', () => {
  const at = (checkStatus, secretAlerts = []) => ({
    cities: { alpha: { github: { secretAlerts }, packages: [{ ecosystem: 'CRAN', name: 'a', checkStatus }] } },
    outreach: {},
  })
  const r = makeRealm({ alpha: baseCity({ secrets: { count: 1, files: ['.env'] } }) }, at('ERROR'))
  r.look()
  const [cran, secret] = ['cran', 'secret'].map((kind) => errandId('alpha', kind))
  assert.ok(r.game.errands[cran] && r.game.errands[secret])

  r.survey.cities.alpha = baseCity({ detritus: { count: 1, files: ['.DS_Store'] }, secrets: { count: 1, files: ['.env'] } })
  r.look()
  const junk = errandId('alpha', 'detritus')
  assert.ok(r.game.errands[junk])
  r.survey.cities.alpha = baseCity({ detritus: null, secrets: { count: 1, files: ['.env'] } })
  r.look()
  assert.ok(!r.game.errands[junk].done)

  r.survey.cities.alpha = { error: 'Could not read this checkout' }
  assert.equal(r.look(NOW, at('')).cleared.length, 0)
  assert.ok(!r.game.errands[cran].done && !r.game.errands[secret].done)

  r.survey.cities.alpha = baseCity()
  r.look(NOW, at('OK'))
  assert.ok(r.game.errands[cran].done && r.game.errands[secret].done)
})

test('items left alone are named for a person, not by their saved key', () => {
  const game = { waived: { 'errand:alpha/detritus': ['junk:.DS_Store'], 'errand:alpha/cve': ['CVE-1:urllib3'] } }
  const labels = waivedList(game, 'alpha').map((row) => row.label)
  assert.ok(labels[0].endsWith('· .DS_Store'))
  assert.ok(labels[1].endsWith('· CVE-1 in urllib3'))
})

test('keeping every listed item leaves the unlisted ones outstanding', () => {
  const alert = { id: 'CVE-1', cve: 'CVE-1', severity: 'HIGH', package: 'a' }
  const signals = { cities: { alpha: { github: { alerts: [alert], alertsTotal: 3 } } }, outreach: {} }
  const r = makeRealm({ alpha: baseCity({ detritus: { count: 5, files: ['.DS_Store'] } }) }, signals)
  r.look()
  for (const [kind, key, left] of [
    ['cve', 'CVE-1:a', 2],
    ['detritus', 'junk:.DS_Store', 4],
  ]) {
    const id = errandId('alpha', kind)
    keepItems(r.game, id, [key], r.survey, r.projects, 'me', NOW, signals)
    assert.ok(r.game.errands[id] && !r.game.errands[id].done, kind)
    assert.equal(r.game.errands[id].left, left, kind)
  }
})

// A threat nobody can patch yet, until the test gives it a fixed version.
function stuckRealm(alerts = [{ severity: 'CRITICAL' }]) {
  const rows = alerts.map((a, n) => ({ id: `CVE-${n + 1}`, cve: `CVE-${n + 1}`, package: 'lamp-oil', fixed: '', unfixed: !a.fixed, ...a }))
  const signals = { cities: { alpha: { github: { alerts: rows, alertsTotal: rows.length } } }, outreach: {} }
  const r = makeRealm({ alpha: baseCity(), beta: baseCity() }, signals)
  const found = r.look()
  const id = errandId('alpha', 'cve')
  const task = () => G.catalog({ projects: [...r.projects.values()], tasks: [] }, r.game, NOW).tasks.get(id)
  const keep = (keys) => keepItems(r.game, id, keys, r.survey, r.projects, 'me', NOW, signals)
  const check = () => errandCheck(r.game, id, r.survey, r.projects, 'me', NOW, signals)
  const state = () => postures(r.game, r.lightMap()).get('alpha').state
  return { ...r, rows, id, found, task, keep, check, state }
}

test('a siege nobody can patch yet offers a lookout, and comes back when a fix ships', () => {
  const r = stuckRealm()
  const gold = r.game.gold
  assert.equal(r.state(), 'besieged')
  assert.equal(r.task().stuck, true)
  assert.match(r.task().title, /no fix yet/)
  assert.deepEqual(r.check().stuck, ['CVE-1:lamp-oil'])

  // Posting a lookout lifts the siege, and pays nothing because nothing is fixed.
  const posted = r.keep(r.check().stuck)
  assert.equal(posted.lookouts, 1)
  assert.deepEqual(posted.cleared, [])
  assert.equal(r.state(), 'calm')
  assert.equal(r.game.gold, gold)
  const [row] = waivedList(r.game, 'alpha')
  assert.ok(row.lookout && row.label.includes('CVE-1 in lamp-oil'))

  // It stays quiet while there is still no fix, or while nobody can say.
  for (const unfixed of [true, undefined]) {
    r.rows[0].unfixed = unfixed
    assert.deepEqual(r.look(NOW + DAY).posted, [])
  }

  // A fix ships. The errand is back, says so, and now pays like any other.
  Object.assign(r.rows[0], { fixed: '2.0.0', unfixed: false })
  const back = r.look(NOW + 2 * DAY)
  assert.deepEqual([back.posted, back.shipped], [[r.id], [r.id]])
  assert.equal(r.state(), 'besieged')
  assert.equal(r.task().stuck, false)
  assert.match(r.task().notes, /fix .* shipped/)
  assert.deepEqual([r.game.lookouts, r.game.waived], [undefined, {}])
  r.signals.cities.alpha.github = { alerts: [], alertsTotal: 0 }
  assert.equal(r.look(NOW + 3 * DAY).cleared.length, 1)
  assert.equal(r.look(NOW + 4 * DAY).cleared.length, 0)
})

test('only the advisories without a fix go on lookout', () => {
  const r = stuckRealm([{ severity: 'HIGH', fixed: '2.0.0' }, { severity: 'CRITICAL' }])
  assert.equal(r.task().stuck, false)
  assert.deepEqual(r.check().stuck, ['CVE-2:lamp-oil'])
  assert.deepEqual(r.check().items.map((x) => !!x.stuck), [true, false])

  // The one that can be patched still holds the city until it is.
  r.keep(['CVE-2:lamp-oil'])
  assert.equal(r.state(), 'raided')
  assert.equal(r.game.errands[r.id].left, 1)

  // Once its fix ships and is taken, the errand stops talking about it.
  Object.assign(r.rows[1], { fixed: '3.0.0', unfixed: false })
  assert.deepEqual(r.look().shipped, [r.id])
  assert.match(r.task().notes, /has shipped/)
  Object.assign(r.rows[1], { id: 'CVE-3', cve: 'CVE-3', fixed: '', unfixed: true })
  r.look()
  assert.doesNotMatch(r.task().notes, /has shipped/)
  r.keep(['CVE-3:lamp-oil'])

  // Keeping a fixable one is for good, so a newer fix doesn't bring it back.
  assert.equal(r.keep(['CVE-1:lamp-oil']).lookouts, 0)
  assert.equal(r.state(), 'calm')
  r.rows[0].fixed = '2.0.1'
  assert.deepEqual(r.look(NOW + DAY).posted, [])
  assert.deepEqual(r.game.lookouts, { [r.id]: ['CVE-3:lamp-oil'] })
})

test('an advisory dismissed or brought back leaves no lookout behind', () => {
  const r = stuckRealm()
  waive(r.game, r.id, r.survey.cities.alpha, r.signals.cities.alpha)
  assert.deepEqual(r.game.waived[r.id], ['CVE-1:lamp-oil'])
  Object.assign(r.rows[0], { fixed: '2.0.0', unfixed: false })
  assert.deepEqual(r.look(NOW + DAY).posted, [], 'dismissed for good')

  const s = stuckRealm()
  s.keep(['CVE-1:lamp-oil'])
  assert.ok(unwaive(s.game, s.id, 'CVE-1:lamp-oil'))
  assert.deepEqual([s.game.lookouts, s.game.waived], [undefined, {}])
  assert.deepEqual(s.look(NOW + DAY).posted, [s.id])

  // The advisory can also go away by itself, and its lookout goes with it.
  const u = stuckRealm()
  u.keep(['CVE-1:lamp-oil'])
  u.signals.cities.alpha.github = { alerts: [], alertsTotal: 0 }
  assert.deepEqual(u.look(NOW + DAY).cleared, [])
  assert.deepEqual([u.game.lookouts, u.game.waived], [undefined, {}])
})

test('a signal or save from before lookouts reads as it always did', () => {
  // Nobody said there is no fix, so the errand still asks for the upgrade.
  const r = stuckRealm([{ severity: 'CRITICAL', unfixed: undefined }])
  assert.equal(r.task().stuck, false)
  assert.match(r.task().title, /^Lift CVE siege/)
  assert.deepEqual(r.check().stuck, [])

  // An errand saved without the count learns it from the next survey.
  r.rows[0].unfixed = true
  assert.equal('unfixed' in r.game.errands[r.id], false)
  r.look(NOW + DAY)
  assert.equal(r.task().stuck, true)

  // An old save has dismissals and no lookouts. They stay dismissed.
  const old = stuckRealm()
  delete old.game.errands[old.id]
  old.game.waived = { [old.id]: ['CVE-1:lamp-oil'] }
  delete old.game.lookouts
  Object.assign(old.rows[0], { fixed: '2.0.0', unfixed: false })
  const look = old.look(NOW + DAY)
  assert.deepEqual([look.posted, look.shipped], [[], []])
})

test('a saved lookout survives loading, and a broken one is dropped', () => {
  const r = stuckRealm()
  r.keep(['CVE-1:lamp-oil'])
  const source = { projects: [...r.projects.values()], tasks: [] }
  const load = (game) => G.migrate(structuredClone(game), source)
  assert.deepEqual(load(r.game).lookouts, { [r.id]: ['CVE-1:lamp-oil'] })
  for (const lookouts of [null, [], 'x', { [r.id]: ['CVE-9:other', 4] }, { elsewhere: ['CVE-1:lamp-oil'] }, { [r.id]: true }])
    assert.equal(load({ ...r.game, lookouts }).lookouts, undefined, JSON.stringify(lookouts))
})

test('either source can know of a fix', () => {
  const row = { id: 'CVE-1', cve: 'CVE-1', package: 'lamp-oil', severity: 'HIGH' }
  const merge = (a, b) => mergedVulns({ github: { alerts: [{ ...row, ...a }] }, osv: { vulns: [{ ...row, ...b }] } })
  const [fix] = merge({ fixed: '', unfixed: true }, { fixed: '2.0.0', unfixed: false })
  assert.deepEqual([fix.fixed, noFix(fix)], ['2.0.0', false])
  assert.equal(noFix(merge({ fixed: '' }, { fixed: '', unfixed: true })[0]), true)
  assert.equal(noFix(merge({ fixed: '' }, { fixed: '' })[0]), false)
})

test('the brief for a siege with no fix asks for a way around it', () => {
  const r = stuckRealm()
  const { tasks } = G.catalog({ projects: [...r.projects.values()], tasks: [] }, r.game, NOW)
  const text = brief(tasks.get(r.id), r.projects, tasks, r.survey, { signals: r.signals })
  assert.match(text, /no fix yet/)
  assert.match(text, /remove or replace/i)
  assert.doesNotMatch(text, /first patched version/)
  assert.equal(handoff(tasks.get(r.id)).lane, 'scout')
})

test('a recent stash can stay once the forgotten one is gone', () => {
  const stash = (days) => ({ at: sec(days), ref: `stash@{${days}}`, subject: 'work' })
  const r = makeRealm({ alpha: baseCity({ stashes: { count: 2, since: sec(30), items: [stash(30), stash(1)] } }) })
  r.look()
  const id = errandId('alpha', 'stashes')
  assert.equal(r.game.errands[id].left, 1)
  r.survey.cities.alpha.stashes = { count: 1, since: sec(1), items: [stash(1)] }
  assert.equal(r.look().cleared.length, 1)
})

test('a returned errand needs fresh evidence and pays only once, even on first sight after reload', () => {
  const signals = { cities: { alpha: { github: { staleIssues: [{ number: 78 }] } } } }
  const r = makeRealm({ alpha: baseCity() }, signals)
  r.look()
  const id = errandId('alpha', 'issues')
  const task = { id, project: 'alpha', source: 'errand', kind: 'issues' }
  send(r.game, task, { thread: 'agent', mode: 'build' })
  const reports = new Map()
  const seen = new Map()
  const check = (status, waiting = false) => {
    reports.set('agent', { status, waiting })
    return returnedErrands(envoys(r.game, new Map([[id, task]]), reports), reports, seen)
  }
  assert.deepEqual(check('completed'), { local: ['alpha'], remote: ['alpha'] })
  assert.deepEqual(r.look().cleared, [])
  assert.deepEqual(check('completed'), { local: [], remote: [] })
  for (const status of ['running', 'failed', 'interrupted', 'stopped'])
    assert.deepEqual(check(status).local, [])
  assert.deepEqual(check('idle', true).local, [])
  assert.deepEqual(check('idle').remote, ['alpha'])
  signals.cities.alpha.github.staleIssues = []
  assert.equal(r.look().cleared.length, 1)
  assert.equal(r.game.envoys[id], undefined)
  assert.deepEqual(r.look().cleared, [])
})

test('every browser module in public/ parses without syntax errors', () => {
  for (const name of fs.readdirSync('public').filter((f) => f.endsWith('.mjs'))) {
    execFileSync(process.execPath, ['--check', `public/${name}`], { stdio: 'pipe' })
  }
})

test('siegeLayer emits a one-shot lifting transition when a city recovers from siege to calm', () => {
  const r = makeRealm({ alpha: baseCity() })
  const drawn = new Map()
  const besieged = new Map([['alpha', { state: 'besieged', tier: 4 }]])
  const calm = new Map([['alpha', { state: 'calm', tier: 0 }]])

  assert.match(R.siegeLayer(r.game, besieged, drawn), /siegeAura besieged/)
  assert.equal(drawn.get('alpha'), 'besieged')

  // Dropping from besieged to calm emits a lifting celebration aura once.
  const liftedHtml = R.siegeLayer(r.game, calm, drawn)
  assert.match(liftedHtml, /siegeAura lifting/)
  assert.equal(drawn.get('alpha'), '')

  // Subsequent calm renders emit nothing.
  assert.equal(R.siegeLayer(r.game, calm, drawn), '')
})

test('milestones in someone else’s repository are news, not the player’s achievement', () => {
  const famous = () => ({
    github: {
      isPrivate: false,
      stars: 1200,
      contributors: ['ada', 'bo', 'cy', 'dee', 'eli'],
      releases: { count: 9, latest: { tag: 'v9.0.0', url: '' }, downloads: 0 },
      community: { health: 100, missing: [] },
    },
    packages: [{ ecosystem: 'PyPI', name: 'famous', version: '9', downloadsMonth: 90000, revdeps: 40, url: '' }],
  })
  const list = [
    { id: 'mine', name: 'Mine', repo: 'me/mine' },
    { id: 'shared', name: 'Shared', repo: 'org/shared' },
    { id: 'checkout', name: 'Checkout', repo: 'org/checkout' },
    { id: 'watchport:org/lighthouse', name: 'Lighthouse', repo: 'org/lighthouse', watchport: true },
  ]
  const projects = new Map(list.map((p) => [p.id, p]))
  const survey = {
    cities: { mine: baseCity(), shared: baseCity({ mine: sec(3) }), checkout: baseCity({ mine: 0 }) },
  }
  const signals = {
    cities: Object.fromEntries(list.map((p) => [p.id, famous()])),
    outreach: {
      posts: [],
      social: list.map((p) => ({ source: 'hn', text: p.name, url: 'https://news.ycombinator.com/item?id=' + p.id, at: '2026-09-11', project: p.id })),
      citations: { total: 0, works: 0, byProject: {} },
    },
  }
  const game = G.initial({ projects: list, tasks: [] })
  // An award from before this rule stays in the Chronicle and is never taken back.
  game.milestones = { 'stars:checkout:100': NOW - DAY }
  const before = game.gold
  const light = lights(game, survey, projects, 'me', NOW)
  assert.deepEqual(list.map((p) => light.get(p.id).stance), ['sovereign', 'allied', 'foreign', 'foreign'])

  const earned = applyRenown(game, projects, survey, signals, NOW, light)
  const paid = (id) => earned.filter((e) => e.project === id)
  // Stars, a package, its downloads and dependents, contributors, community,
  // a release and Hacker News: eight for each city the player helps build.
  assert.equal(paid('mine').length, 8)
  assert.equal(paid('shared').length, 8)
  assert.deepEqual(paid('checkout'), [])
  assert.deepEqual(paid('watchport:org/lighthouse'), [])
  assert.equal(game.gold - before, earned.reduce((sum, e) => sum + e.gold, 0))
  assert.deepEqual(Object.keys(game.milestones).filter((k) => /checkout|lighthouse/.test(k)), ['stars:checkout:100'])
  assert.equal(deeds.find((d) => d.id === 'diplomacy').count(game), 16)

  // Without a reading of the realm, a watchport still isn't the player's own.
  const fresh = G.initial({ projects: list, tasks: [] })
  assert.ok(!applyRenown(fresh, projects, survey, signals, NOW).some((e) => e.project.startsWith('watchport:')))

  // The world stage adds up the player's cities, and each port keeps its news.
  const realm = realmStanding(projects, survey, signals, game, light)
  assert.equal(realm.stars, 2400)
  assert.equal(realm.packages, 2)
  assert.equal(realm.byCity.get('watchport:org/lighthouse').stars, 1200)
})
