// Optional "playing well with others" diplomacy & world standing.
// Encourages openness (stars, contributors, releases, CRAN/PyPI/npm/crates
// downloads, community health, blog posts, social dispatches, citations)
// without ever gating core progression or punishing private/solo work.

import * as G from './game.mjs'
import { decree } from './decrees.mjs'
import { rules } from './rules.mjs'

const STAR_TIERS = [10, 50, 100, 250, 500, 1000]
const DOWNLOAD_TIERS = [100, 1000, 10000, 100000]
const CONTRIBUTOR_TIERS = [1, 5, 15]

export const channels = {
  blog: 'Blog post',
  bluesky: 'Bluesky',
  mastodon: 'Mastodon',
  social: 'Social post',
  release: 'Release announcement',
  talk: 'Talk or podcast',
}

export function cityStanding(id, survey, signals, game) {
  const sc = survey?.cities?.[id] || {}
  const sig = signals?.cities?.[id] || {}
  const gh = sig.github || {}
  const outreach = signals?.outreach || {}

  const stars = gh.stars || 0
  const forks = gh.forks || 0
  const watchers = gh.watchers || 0
  const ghContributors = Array.isArray(gh.contributors) ? gh.contributors : []
  const localCoauthors = sc.hygiene?.coauthors || 0
  const contributors = Math.max(ghContributors.length, localCoauthors)
  const releases = gh.releases || { count: 0, latest: null, downloads: 0 }
  const community = gh.community || null
  const packages = Array.isArray(sig.packages) ? sig.packages : []
  const downloadsMonth = packages.reduce((sum, p) => sum + (p.downloadsMonth || 0), 0)
  const revdeps = packages.reduce((sum, p) => sum + (p.revdeps || 0), 0)
  const citations = outreach.citations?.byProject?.[id] || null

  const localPosts = (sc.hygiene?.posts || []).map((p) => ({
    source: 'local',
    title: p.title,
    url: '',
    at: p.date || '',
    project: id,
  }))
  const rssPosts = (outreach.posts || []).filter((p) => p.project === id)
  const mentions = (outreach.social || []).filter((m) => m.project === id)
  const manual = (game?.dispatches || []).filter((d) => d.project === id)

  const points =
    (stars >= 1 ? 1 : 0) +
    (stars >= 25 ? 1 : 0) +
    (stars >= 100 ? 1 : 0) +
    (contributors >= 1 ? 2 : 0) +
    (packages.length ? 2 : 0) +
    (downloadsMonth >= 500 ? 1 : 0) +
    (releases.count >= 1 ? 1 : 0) +
    (community?.health >= 85 ? 1 : 0) +
    (localPosts.length + rssPosts.length + manual.length > 0 ? 1 : 0)

  const rank =
    points >= 8
      ? 'Renowned Capital'
      : points >= 5
        ? 'Trading Beacon'
        : points >= 3
          ? 'Welcoming Harbor'
          : points >= 1
            ? 'Open Port'
            : ''

  return {
    id,
    stars,
    forks,
    watchers,
    contributors,
    contributorNames: ghContributors,
    releases,
    community,
    packages,
    downloadsMonth,
    revdeps,
    citations,
    posts: [...rssPosts, ...localPosts],
    mentions,
    dispatches: manual,
    rank,
    points,
    hasAny:
      stars > 0 ||
      forks > 0 ||
      contributors > 0 ||
      releases.count > 0 ||
      packages.length > 0 ||
      !!community ||
      !!citations ||
      localPosts.length > 0 ||
      rssPosts.length > 0 ||
      mentions.length > 0 ||
      manual.length > 0,
  }
}

// Someone else's repository can be famous without the player's help. Its news
// belongs on Foreign Shores, and only the player's own treaties pay there.
const abroad = (p, lights) =>
  (lights?.get(p?.id)?.stance ?? (p?.watchport ? 'foreign' : '')) === 'foreign'

export function realmStanding(projects, survey, signals, game, lights = null) {
  let stars = 0
  let downloadsMonth = 0
  let packages = 0
  let releases = 0
  const people = new Set()
  const byCity = new Map()
  for (const p of projects.values()) {
    const s = cityStanding(p.id, survey, signals, game)
    byCity.set(p.id, s)
    if (abroad(p, lights)) continue
    stars += s.stars
    downloadsMonth += s.downloadsMonth
    packages += s.packages.length
    releases += s.releases.count
    for (const login of s.contributorNames) people.add(login.toLowerCase())
  }
  const outreach = signals?.outreach || {}
  const posts = (outreach.posts || []).length + (game?.dispatches || []).length
  const mentions = (outreach.social || []).length
  const citations = outreach.citations?.total || 0
  return {
    stars,
    downloadsMonth,
    packages,
    releases,
    contributors: people.size,
    posts,
    mentions,
    citations,
    byCity,
  }
}

// What a milestone pays before any decree. Its key says what was reached.
export function milestonePay(key) {
  const kind = key.split(':')[0], tier = Number(key.split(':').at(-1))
  if (kind === 'stars') return tier >= 100 ? 20 : 10
  if (kind === 'dl') return tier >= 10000 ? 25 : 15
  if (kind === 'contrib' || kind === 'treaty') return 20
  return kind === 'release' ? 10 : 15
}
export const DISPATCH_PAY = 10

function award(game, key, title, details, now) {
  const milestones = (game.milestones ||= {})
  if (milestones[key]) return null
  const gatesBonus = decree(game)?.id === 'gates' ? rules.gates : 0
  const total = milestonePay(key) + gatesBonus
  milestones[key] = now
  game.gold += total
  G.record(game, 'renown', title, {
    time: now,
    gold: total,
    milestone: key,
    ...(gatesBonus ? { decree: 'gates', decreeGain: gatesBonus } : {}),
    ...details,
  })
  return game.history[0]
}

// Award only the highest unrecorded tier in a progression and silently mark
// lower tiers seen so an already-popular repo doesn't flood the Chronicle.
function awardHighestTier(game, tiers, value, keyOf, build, now) {
  const milestones = (game.milestones ||= {})
  const crossed = tiers.filter((t) => value >= t)
  const fresh = crossed.filter((t) => !milestones[keyOf(t)])
  if (!fresh.length) return null
  const top = fresh.at(-1)
  for (const lower of fresh.slice(0, -1)) milestones[keyOf(lower)] = now
  const { title, details } = build(top)
  return award(game, keyOf(top), title, details, now)
}

const RECENT_OUTREACH_MS = 45 * 24 * 60 * 60 * 1000
function isRecent(at, now) {
  if (!at) return true
  const parsed = Date.parse(at)
  return Number.isFinite(parsed) ? now - parsed <= RECENT_OUTREACH_MS : true
}

// Materialize newly reached external/community milestones once each.
// Quiet periods never remove anything.
export function applyRenown(game, projects, survey, signals, now = Date.now(), lights = null) {
  if (!signals?.cities && !signals?.outreach) return []
  const earned = []
  const push = (entry) => entry && earned.push(entry)

  for (const p of projects.values()) {
    if (abroad(p, lights)) continue
    const s = cityStanding(p.id, survey, signals, game)
    const name = p.name || p.id

    push(
      awardHighestTier(
        game,
        STAR_TIERS,
        s.stars,
        (tier) => `stars:${p.id}:${tier}`,
        (tier) => ({
          title: `${name} reached ${tier.toLocaleString('en')} GitHub stars`,
          details: { project: p.id, diplomacy: true },
        }),
        now,
      ),
    )

    for (const pkg of s.packages) {
      push(
        award(
          game,
          `pkg:${p.id}:${pkg.ecosystem}:${pkg.name}`,
          `${name} chartered on ${pkg.ecosystem} (${pkg.name})`,
          { project: p.id, url: pkg.url, diplomacy: true },
          now,
        ),
      )
      push(
        awardHighestTier(
          game,
          DOWNLOAD_TIERS,
          pkg.downloadsMonth || 0,
          (tier) => `dl:${p.id}:${pkg.ecosystem}:${tier}`,
          (tier) => ({
            title: `${pkg.name} sailed past ${tier.toLocaleString('en')} monthly ${pkg.ecosystem} downloads`,
            details: { project: p.id, url: pkg.url, diplomacy: true },
          }),
          now,
        ),
      )
      if ((pkg.revdeps || 0) >= 1) {
        push(
          award(
            game,
            `revdep:${p.id}:${pkg.ecosystem}`,
            `Allied packages now depend on ${pkg.name}`,
            { project: p.id, url: pkg.url, diplomacy: true },
            now,
          ),
        )
      }
    }

    push(
      awardHighestTier(
        game,
        CONTRIBUTOR_TIERS,
        s.contributors,
        (tier) => `contrib:${p.id}:${tier}`,
        (tier) => ({
          title:
            tier === 1
              ? `${name} welcomed its first external contributor`
              : `${name} reached ${tier} external contributors`,
          details: { project: p.id, diplomacy: true },
        }),
        now,
      ),
    )

    if (s.community && s.community.health >= 100) {
      push(
        award(
          game,
          `harbor:${p.id}`,
          `${name} earned an Open Harbor Charter (100% community profile)`,
          { project: p.id, diplomacy: true },
          now,
        ),
      )
    }

    if (s.releases.latest?.tag) {
      push(
        award(
          game,
          `release:${p.id}:${s.releases.latest.tag}`,
          `Shipped ${name} ${s.releases.latest.tag}`,
          { project: p.id, url: s.releases.latest.url, diplomacy: true },
          now,
        ),
      )
    }
  }

  let newPosts = 0
  for (const post of signals?.outreach?.posts || []) {
    const id = post.url || post.title
    if (!id) continue
    const key = `post:${id}`
    if (!isRecent(post.at, now) || newPosts >= 2) {
      ;(game.milestones ||= {})[key] ||= now
      continue
    }
    const entry = award(
      game,
      key,
      `Published “${post.title}”`,
      { ...(post.project ? { project: post.project } : {}), url: post.url, diplomacy: true },
      now,
    )
    if (entry) {
      newPosts++
      push(entry)
    }
  }

  for (const item of signals?.outreach?.social || []) {
    if (item.source === 'hn' && item.url && !abroad(projects.get(item.project), lights)) {
      const key = `hn:${item.url}`
      if (!isRecent(item.at, now)) {
        ;(game.milestones ||= {})[key] ||= now
        continue
      }
      push(
        award(
          game,
          key,
          `Word reached Hacker News · ${item.text}`,
          { ...(item.project ? { project: item.project } : {}), url: item.url, diplomacy: true },
          now,
        ),
      )
    }
  }

  return earned
}

// Manually log a blog post, talk, podcast, or social post (for platforms without open APIs).
export function logDispatch(game, { title, url = '', channel = 'blog', project = '' }, now = Date.now()) {
  const cleanTitle = String(title || '').trim().slice(0, 140)
  if (!cleanTitle) return null
  const cleanUrl = /^https?:\/\//i.test(String(url || '').trim()) ? String(url).trim().slice(0, 300) : ''
  const cleanChannel = channels[channel] ? channel : 'blog'
  const day = G.dayOn(game, now)
  const paidToday = (game.history || []).some(
    (e) => e.kind === 'dispatch' && G.dayFor(game, e) === day && e.gold > 0,
  )
  const baseGold = paidToday ? 0 : DISPATCH_PAY
  const gatesBonus = !paidToday && decree(game)?.id === 'gates' ? rules.gates : 0
  const gold = baseGold + gatesBonus
  const entry = {
    id: 'dispatch:' + now + ':' + Math.random().toString(36).slice(2, 7),
    title: cleanTitle,
    url: cleanUrl,
    channel: cleanChannel,
    project: project || '',
    at: now,
  }
  ;(game.dispatches ||= []).unshift(entry)
  if (game.dispatches.length > 60) game.dispatches.length = 60
  if (gold) game.gold += gold
  G.record(game, 'dispatch', `${channels[cleanChannel]} · ${cleanTitle}`, {
    time: now,
    gold,
    ...(gatesBonus ? { decree: 'gates', decreeGain: gatesBonus } : {}),
    ...(project ? { project } : {}),
    ...(cleanUrl ? { url: cleanUrl } : {}),
    diplomacy: true,
  })
  return { entry, event: game.history[0], gold }
}
