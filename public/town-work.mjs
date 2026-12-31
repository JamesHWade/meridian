import { DEFAULT_LAYOUT, propSpot } from './delight.mjs'

// A projection of the last observations, never a source of task progress.
// GitHub is checked hourly, local checkouts on patrol, busy sessions every 45s.
const minute = 60_000
const recent = (at, now, limit) => Number.isFinite(at) && at > 0 && at <= now && now - at <= limit

// Preserve the last session status for the review desk. Only an explicit
// answer to this poll is evidence that the crew is still on site.
export function observeSessions(reports, asked, threads, now = Date.now()) {
  for (const { thread } of asked) {
    const report = threads?.[thread]
    if (report) reports.set(thread, { ...report, observedAt: now })
    else if (reports.has(thread)) reports.set(thread, { ...reports.get(thread), observedAt: 0 })
  }
}

export function workScenes({ repo, github, local, stage, errands, envoys, reports }, now = Date.now()) {
  const list = []
  const remote = recent(github?.checkedAt * 1000, now, 60 * minute) && !github.error
  const known = (field) => remote && !github.unread?.includes(field)
  const surveyed = recent(local?.at * 1000, now, 30 * minute) && !local.error
  const task = (kind) => errands.find((e) => e.kind === kind && !e.archived && e.status !== 'done')
  const link = /^[\w-]+\/[\w.-]+$/.test(repo) && !/\/\.{1,2}$/.test(repo) ? 'https://github.com/' + repo : ''

  // One repair site, even when two things are broken. Human requests come
  // before unattended builders, then celebrations and the quiet watch.
  const repair = (surveyed && local.conflicts?.count > 0 && task('conflicts')) ||
    (known('ci') && ['FAILURE', 'ERROR'].includes(github.ci?.state) && task('ci'))
  if (repair) list.push({ kind: 'repair', label: 'Repair crew', detail: repair.title, act: 'task', id: repair.id })

  if (link && known('reviewDuties') && Array.isArray(github.reviewDuties)) {
    const pr = github.reviewDuties.find((p) => !p?.draft && Number.isSafeInteger(p?.number) && p.number > 0)
    if (pr) list.push({ kind: 'review', label: 'Site inspection', detail: 'Review PR #' + pr.number,
      href: link + '/pull/' + pr.number })
  }

  const builder = envoys.find((e) => {
    const report = reports.get(e.thread)
    return e.phase === 'working' && report?.status === 'running' && !report.waiting && !report.missing &&
      recent(report.observedAt, now, 2 * minute)
  })
  if (builder) list.push({ kind: 'build', label: builder.mode === 'scout' ? 'Survey crew' : 'Builders',
    detail: builder.task.title, scout: builder.mode === 'scout', act: 'envoy', id: builder.id, thread: builder.thread })

  const release = known('releases') && github.releases?.latest
  if (link && typeof release?.tag === 'string' && release.tag && !/^\.{1,2}$/.test(release.tag) &&
      recent(Date.parse(release.at), now, 24 * 60 * minute)) {
    list.push({ kind: 'parade', label: 'Release parade', detail: release.tag,
      href: link + '/releases/tag/' + encodeURIComponent(release.tag) })
  }
  const quiet = !list.length && surveyed && stage === 'misted' && task('quiet')
  if (quiet) list.push({ kind: 'watch', label: 'Night watch', detail: quiet.title, act: 'task', id: quiet.id })
  return list.slice(0, 2)
}

// Follow the same strip of paving out and back, stopping to work at each end.
// Time comes from the city clock so pausing also freezes the handoffs.
function patrol(t, distance, pause) {
  const leg = distance / 46
  const half = pause + leg
  const back = t % (2 * half) >= half
  const walk = Math.max(0, (t % half - pause) / leg)
  return { offset: distance * (back ? 1 - walk : walk), facing: back ? -1 : 1, walking: walk > 0 }
}

export function workParty(scenes, land, pad, time, profile) {
  const people = []
  const stations = []
  for (const work of scenes) {
    const add = (x, y, facing, action, variant, delay = 0, walking = action === 'walk' || action === 'carry') =>
      people.push({ x, y, facing, action, variant, time: time + delay, height: 51, work, walking })
    if (work.kind === 'parade') {
      // The front of the compass stays clear of the fountain and banners.
      // Shorten the procession on the side already occupied by a crew.
      const start = scenes.length === 1 || scenes[0].kind === 'repair' ? 724 : 778
      const end = scenes[0].kind === 'repair' ? 854 : 948
      const march = patrol(time, end - start, 1.6)
      for (let i = -1; i <= 1; i++) {
        add(start + march.offset + i * 40, 531 + i * 3, march.facing,
          i === 0 ? 'play' : march.walking ? 'walk' : 'cheer', i + 2, (i + 1) * 0.35, march.walking)
      }
      continue
    }
    if (work.kind === 'watch') {
      const walk = patrol(time, 152, 3)
      add(760 + walk.offset, 531, walk.facing, 'lantern', 2, 0, walk.walking)
      continue
    }
    // Work on the apron just outside the ward. A second crew takes the
    // opposite approach, leaving the central fountain and quay clear.
    const east = work.kind === 'repair' || (work.kind === 'build' && scenes[0].kind === 'review')
    const wing = land.find((b) => east ? b.at === 6 || b.at === 4 : b.at === 3)
    const inward = east ? -1 : 1
    // Keep both sides of the workbench inside the phone's camera controls
    // even before the eastern cottages are built.
    const edge = wing ? wing.x + inward * (wing.size * 0.45 + 92) : 660
    const x = east ? 963 : Math.max(edge, 660)
    // When the player furnishes this side of the square, move out from
    // under the canopies. Leave their commissioned layout untouched.
    const furnished = profile?.props?.some((key) => {
      if (!Object.hasOwn(DEFAULT_LAYOUT, key)) return false
      const spot = propSpot(profile, key)
      return spot.y <= 468 && Math.abs(spot.x - x) < 125
    })
    const y = (wing?.y ?? pad) + (furnished ? 169 : 69)
    if (work.kind === 'review' || work.scout) {
      const walk = patrol(time, 85, 3.4)
      add(x - inward * walk.offset, y, -inward * walk.facing, walk.walking ? 'walk' : 'sketch', 5)
      add(x + inward * (40 - walk.offset), y + 8, -inward * walk.facing, walk.walking ? 'walk' : 'idle', 1, 0.4)
    } else if (work.kind === 'repair') {
      stations.push({ work, x, y })
      add(x - 38, y + 5, 1, 'hammer', 0)
      add(x + 38, y + 5, -1, 'hammer', 3, 0.6)
    } else {
      stations.push({ work, x, y })
      add(x - 12 * inward, y - 34, inward, 'hammer', 4)
      const route = patrol(time, 77, 1.8)
      add(x - inward * (42 + route.offset), y + 5, -inward * route.facing,
        route.walking ? (route.facing === 1 ? 'walk' : 'carry') : 'idle', 2)
    }
  }
  return { people, stations }
}
