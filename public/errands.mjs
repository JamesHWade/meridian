import { gitCleanup } from './cleanup.mjs'

// Errands are work the game can see in a repository. Nobody ticks them off.
// They clear when the next survey finds the work done.
export const DAY = 24 * 60 * 60 * 1000
export const MAX_SHOWN = 12
export const ITEM_KINDS = new Set(['idle', 'loose', 'unsent'])
export const count = (n, word, many = word + 's') => n.toLocaleString('en') + ' ' + (n === 1 ? word : many)
export const days = (from, now) => Math.max(0, Math.floor((now - from) / DAY))
const ago = (from, now) => (days(from, now) ? count(days(from, now), 'day') + ' ago' : 'today')

export const kinds = {
  quiet: {
    icon: 'lantern',
    base: 25,
    cap: 50,
    title: () => 'Make one small improvement',
    story: (e, now) => `No sign of you for ${count(days(e.tended, now), 'day')}. The mist came in behind you.`,
    reason: (e, now) => count(days(e.tended, now), 'day') + ' quiet',
    done: (e, now) => `Ended ${count(days(e.tended, now), 'quiet day')}`,
    clears: () => 'Commit to any branch, merge a PR or finish a task here.',
    advice:
      'Find one small, finished improvement that is worth shipping on its own. Prefer a ready task or an open issue. If the project should stop, say so and explain why.',
  },
  loose: {
    icon: 'crate',
    base: 15,
    cap: 25,
    title: (e) => 'Commit or clear ' + count(e.left, 'change'),
    story: (e, now) => `Crates have sat on the quay for ${count(days(e.since, now), 'day')}.`,
    reason: (e, now) => 'Loose for ' + count(days(e.since, now), 'day'),
    done: (e) => 'Put away ' + count(e.cleared ?? e.n, 'change'),
    clears: () => 'The working tree is clean.',
    advice:
      'Read the changes before deciding. Commit finished work in small, described commits. Ask before discarding anything you cannot account for.',
  },
  unsent: {
    icon: 'letter',
    base: 10,
    cap: 25,
    title: (e) => 'Push ' + count(e.left, 'commit'),
    story: (e, now) => `Letters written ${ago(e.since, now)} are still at the dock.`,
    reason: (e, now) => 'Unsent for ' + count(days(e.since, now), 'day'),
    done: (e) => 'Sent ' + count(e.cleared ?? e.n, 'commit'),
    clears: () => 'Every tracked branch is level with its remote.',
    advice:
      'Check that each commit is ready to share and contains no secrets, then push it. Do not force-push. If a branch has diverged, explain the options first.',
  },
  beacon: {
    icon: 'beacon',
    base: 30,
    cap: 0,
    title: () => 'Add a remote backup',
    story: () => 'One lost laptop would take the whole city with it.',
    reason: () => 'No backup',
    done: () => 'Added a remote backup',
    clears: () => 'The repository has a Git remote.',
    advice:
      'Check for secrets and large files first. Ask where the repository should live and whether it should be private before creating anything.',
  },
  idle: {
    icon: 'scaffold',
    base: 20,
    cap: 10,
    title: (e) => 'Finish or delete ' + count(e.n - e.goal, 'old branch', 'old branches'),
    story: (e) =>
      e.goal
        ? `Scaffolding from ${e.n} old projects still stands. Five will do for now.`
        : 'Scaffolding from old projects still stands.',
    reason: (e) => {
      const target = e.target ?? e.n - e.goal
      const gone = e.removed ?? Math.max(0, e.n - e.left)
      const need = Math.max(0, Math.min(e.left, target - gone))
      return gone > 0
        ? `${need} of ${target} to go`
        : count(e.n, 'old branch', 'old branches')
    },
    done: (e) => 'Cleared ' + count(e.cleared ?? e.n - e.goal, 'old branch', 'old branches'),
    clears: (e) =>
      (e.goal ? `No more than ${count(e.goal, 'branch has', 'branches have')}` : 'No branch has') +
      ' gone a month without a commit.',
    advice: gitCleanup.join(' '),
  },
  behind: {
    icon: 'download',
    base: 5,
    cap: 0,
    title: (e) => 'Pull ' + count(e.left, 'commit'),
    story: () => 'News from the wider world is piling up at the gate.',
    reason: (e) => count(e.left, 'commit') + ' behind',
    done: (e) => 'Caught up on ' + count(e.n, 'commit'),
    clears: () => 'The current branch is level with its remote.',
    advice: 'Bring the current branch up to date without losing local work. Stop if there are conflicts.',
  },
}

export const errandId = (project, kind) => 'errand:' + project + '/' + kind

// The longer trouble waits, the more the city will pay to be rid of it.
export function bounty(e, now) {
  const { base, cap } = kinds[e.kind]
  return base + Math.min(cap, Math.floor(days(e.since || e.at, now) / 3))
}

// Errands share the plan, focus timer and briefs with every other task.
export function errandTask(id, e, now) {
  const kind = kinds[e.kind]
  return {
    id,
    project: e.project,
    source: 'errand',
    kind: e.kind,
    title: e.done ? kind.done(e, e.done) : kind.title(e),
    notes: kind.story(e, e.done || now),
    hint: kind.reason(e, e.done || now),
    clears: kind.clears(e),
    receipt: id + '@' + e.at,
    bounty: bounty(e, e.done || now),
    status: e.done ? 'done' : 'todo',
    finished: e.done,
    ref: '',
    role: '',
    requires: '',
    blockedBy: [],
    checklist: [],
  }
}

// What the survey actually saw, in the words an agent or a person can check.
export function evidenceItems(kind, city, now = Date.now(), kept = null) {
  if (!city || city.error) return { items: [], extra: 0 }
  const skip = kept instanceof Set ? kept : Array.isArray(kept) ? new Set(kept) : null
  if (kind === 'loose') {
    const raw = city.loose.files || []
    const keptCount = skip ? raw.filter((f) => skip.has(f)).length : 0
    const open = skip ? raw.filter((f) => !skip.has(f)) : raw
    const total = Math.max(open.length, (city.loose.count || 0) - keptCount)
    const shown = open.slice(0, MAX_SHOWN)
    return { items: shown.map((f) => ({ key: f, text: f })), extra: Math.max(0, total - shown.length) }
  }
  if (kind === 'unsent') {
    const raw = city.unsent.branches || []
    const open = skip ? raw.filter((b) => !skip.has(b.name)) : raw
    const shown = open.slice(0, MAX_SHOWN)
    return {
      items: shown.map((b) => ({ key: b.name, text: `${b.name} · ${count(b.count, 'commit')} to push` })),
      extra: Math.max(0, open.length - shown.length),
    }
  }
  if (kind === 'idle') {
    const raw = city.idle.branches || []
    const keptCount = skip ? raw.filter((b) => skip.has(b.name)).length : 0
    const open = skip ? raw.filter((b) => !skip.has(b.name)) : raw
    const total = Math.max(open.length, (city.idle.count || 0) - keptCount)
    const shown = open.slice(0, MAX_SHOWN)
    return {
      items: shown.map((b) => ({
        key: b.name,
        text: `${b.name} · ${ago(b.at * 1000, now)} · ${b.merged ? 'already merged' : b.subject || 'not merged'}`,
      })),
      extra: Math.max(0, total - shown.length),
    }
  }
  if (kind === 'behind')
    return {
      items: [{ key: '', text: `${city.branch} is ${count(city.behind, 'commit')} behind ${city.upstream} at the last fetch` }],
      extra: 0,
    }
  if (kind === 'beacon') return { items: [{ key: '', text: 'No Git remote is configured' }], extra: 0 }
  return {
    items: [{ key: '', text: city.last ? 'Last commit ' + ago(city.last * 1000, now) : 'No commits yet' }],
    extra: 0,
  }
}

export function evidence(kind, city, now = Date.now(), kept = null) {
  const { items, extra } = evidenceItems(kind, city, now, kept)
  return [...items.map((x) => x.text), ...(extra ? [`and ${extra} more`] : [])]
}
