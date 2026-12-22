import { gitCleanup } from './cleanup.mjs'

// Errands are work the game can see in a repository. Nobody ticks them off.
// They clear when the next survey finds the work done.
export const DAY = 24 * 60 * 60 * 1000
export const count = (n, word, many = word + 's') => n.toLocaleString('en') + ' ' + (n === 1 ? word : many)
export const days = (from, now) => Math.max(0, Math.floor((now - from) / DAY))
const ago = (from, now) => (days(from, now) ? count(days(from, now), 'day') + ' ago' : 'today')
const more = (list, total) => (total > list.length ? [`and ${total - list.length} more`] : [])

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
    done: (e) => 'Put away ' + count(e.n, 'change'),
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
    done: (e) => 'Sent ' + count(e.n, 'commit'),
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
    reason: (e) =>
      e.left < e.n
        ? `${e.left - e.goal} of ${e.n - e.goal} to go`
        : count(e.n, 'old branch', 'old branches'),
    done: (e) => 'Cleared ' + count(e.n - e.goal, 'old branch', 'old branches'),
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
export function evidence(kind, city, now = Date.now()) {
  if (!city || city.error) return []
  if (kind === 'loose')
    return [...city.loose.files, ...more(city.loose.files, city.loose.count)]
  if (kind === 'unsent')
    return city.unsent.branches.map((b) => `${b.name} · ${count(b.count, 'commit')} to push`)
  if (kind === 'idle')
    return [
      ...city.idle.branches.map(
        (b) =>
          `${b.name} · ${ago(b.at * 1000, now)} · ${b.merged ? 'already merged' : b.subject || 'not merged'}`,
      ),
      ...more(city.idle.branches, city.idle.count),
    ]
  if (kind === 'behind')
    return [`${city.branch} is ${count(city.behind, 'commit')} behind ${city.upstream} at the last fetch`]
  if (kind === 'beacon') return ['No Git remote is configured']
  return city.last ? ['Last commit ' + ago(city.last * 1000, now)] : ['No commits yet']
}
