import { gitCleanup } from './cleanup.mjs'
import { count } from './say.mjs'
export { count }

// Errands are work the game can see in a repository or its live signals.
// Nobody ticks them off. They clear when the next survey or check proves the
// work is done.
export const DAY = 24 * 60 * 60 * 1000
export const MAX_SHOWN = 12
export const KNOWLEDGE_ERRAND_KINDS = new Set(['cooling_draft', 'open_followups', 'loose_inbox'])
export const ITEM_KINDS = new Set([
  'idle',
  'loose',
  'unsent',
  'detritus',
  'cve',
  'resupply',
  ...KNOWLEDGE_ERRAND_KINDS,
])

// How many old branches an errand asks for, five at most. The goal can't say,
// because it rises whenever another branch grows old.
export const BRANCHES = 5
export const branchTarget = (e) => e.target ?? Math.min(BRANCHES, e.n)

export const DEFENSE_KINDS = new Set(['cve', 'secret', 'ci', 'cran', 'conflicts'])
export const THREAT_KINDS = new Set([
  'cve',
  'secret',
  'ci',
  'cran',
  'conflicts',
  'prs',
  'issues',
  'detritus',
  'stashes',
])
export const days = (from, now) => Math.max(0, Math.floor((now - from) / DAY))
const ago = (from, now) => (days(from, now) ? count(days(from, now), 'day') + ' ago' : 'today')

const fmtBytes = (n) => (n >= 1024 * 1024 ? (n / (1024 * 1024)).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB')

export const kinds = {
  quiet: {
    icon: 'lantern',
    tier: 0,
    base: 25,
    cap: 50,
    title: () => 'Make one small improvement',
    story: (e, now) => `No sign of you for ${count(days(e.tended, now), 'day')}. The mist came in behind you.`,
    reason: (e, now) => count(days(e.tended, now), 'day') + ' quiet',
    done: (e, now) => `Ended ${count(days(e.tended, now), 'quiet day')}`,
    clears: (e) =>
      e?.estate
        ? 'Check off a note item, finish a study task, or tend a draft here.'
        : 'Commit to any branch, merge a PR or finish a task here.',
    advice:
      'Find one small, finished improvement that is worth shipping on its own. Prefer a ready task or an open issue. If the project should stop, say so and explain why.',
  },
  loose: {
    icon: 'crate',
    tier: 1,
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
    tier: 1,
    base: 10,
    cap: 25,
    title: (e) => 'Push ' + count(e.left, 'commit'),
    story: (e, now) => `Letters written ${ago(e.since, now)} are still at the dock.`,
    reason: (e, now) => 'Unsent for ' + count(days(e.since, now), 'day'),
    done: (e) => 'Sent ' + count(e.cleared ?? e.n, 'commit'),
    clears: () => 'Every commit on a tracked branch is on a remote.',
    advice:
      'Check that each commit is ready to share and contains no secrets, then push each branch under its own name, whatever it tracks. Do not force-push. If a branch has to be compared with its remote copy, explain the options first.',
    // What the errand says while no branch it lists can simply be pushed.
    apart: {
      title: (e) => 'Compare ' + count(e.left, 'commit') + ' with their remote',
      story: () => 'Two copies of the same letter disagree. Find out which one is right before you send anything.',
      clears: 'Every commit here is on a remote, or its branch is gone.',
      advice:
        'Each branch and its remote copy have commits the other lacks. The remote copy is often a newer version of the same work, so there may be nothing to push. Compare them with git range-diff and name anything only this checkout has. Put that on a new branch. Ask before deleting a branch. Do not force-push.',
    },
  },
  beacon: {
    icon: 'beacon',
    tier: 1,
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
    tier: 1,
    base: 20,
    cap: 10,
    title: (e) => 'Finish or delete ' + count(branchTarget(e), 'old branch', 'old branches'),
    story: (e) =>
      e.goal
        ? `Scaffolding from ${count(e.left, 'old project')} still stands. Clearing ${branchTarget(e)} will do for now.`
        : 'Scaffolding from old projects still stands.',
    reason: (e) => {
      const target = branchTarget(e)
      const gone = e.removed ?? Math.max(0, e.n - e.left)
      const need = Math.max(0, Math.min(e.left, target - gone))
      return gone > 0
        ? `${need} of ${target} to go`
        : count(e.n, 'old branch', 'old branches')
    },
    done: (e) => 'Cleared ' + count(e.cleared ?? branchTarget(e), 'old branch', 'old branches'),
    clears: (e) =>
      (e.goal ? `No more than ${count(e.goal, 'branch has', 'branches have')}` : 'No branch has') +
      ' gone a month without a commit.',
    advice: gitCleanup.join(' '),
  },
  behind: {
    icon: 'download',
    tier: 0,
    base: 5,
    cap: 0,
    title: (e) => 'Pull ' + count(e.left, 'commit'),
    story: () => 'News from the wider world is piling up at the gate.',
    reason: (e) => count(e.left, 'commit') + ' behind',
    done: (e) => 'Caught up on ' + count(e.n, 'commit'),
    clears: () => 'The current branch is level with its remote.',
    advice: 'Bring the current branch up to date without losing local work. Stop if there are conflicts.',
  },
  // --- Threats, decay & security defenses ---
  cve: {
    icon: 'flame',
    tier: 4,
    base: 50,
    cap: 40,
    title: (e) =>
      e.critical
        ? 'Lift CVE siege · ' + count(e.left, 'advisory', 'advisories')
        : 'Patch ' + count(e.left, 'security advisory', 'security advisories'),
    story: (e) =>
      e.shipped?.length
        ? 'The fix your lookout was waiting for has shipped. Upgrade to steady the walls.'
        : e.critical
          ? 'A critical vulnerability has laid siege to the walls. Tribute halts until it is patched.'
          : 'Raiders are testing weak stones in your dependencies. Patch them to steady the walls.',
    reason: (e) =>
      (e.critical ? 'Critical CVE · ' : e.high ? 'High CVE · ' : 'CVE · ') +
      count(e.left, 'alert'),
    done: (e) =>
      e.critical
        ? 'Lifted CVE siege · patched ' + count(e.cleared ?? e.n, 'advisory', 'advisories')
        : 'Patched ' + count(e.cleared ?? e.n, 'security advisory', 'security advisories'),
    clears: () => 'No unwaived advisory remains in Dependabot or in the default branch’s lockfiles.',
    advice:
      'Upgrade the affected dependencies to at least their first patched versions, refresh the lockfile, run the test suite, and open a draft pull request.',
    // What the errand says while no release fixes anything it lists.
    stuck: {
      title: (e) => (e.critical ? 'Hold off a CVE siege · ' : 'Hold off a raid · ') + count(e.left, 'advisory', 'advisories') + ', no fix yet',
      story: () => 'No release fixes this yet. Post a lookout and Meridian brings the errand back when one does, or find a way around it now.',
      clears: 'The advisory is gone from Dependabot and the lockfiles, because a fix shipped or the package was removed or replaced.',
      advice:
        'No patched release is listed for any of these, so an upgrade alone won’t help. Find out whether this project uses the affected code, and say how you know. Then give the cheapest way to remove or replace the package, and any setting or check that limits the risk until a fix ships. Don’t dismiss the alert.',
    },
  },
  secret: {
    icon: 'key',
    tier: 4,
    base: 75,
    cap: 0,
    title: () => 'Seal exposed secret',
    story: () => 'A treasury gate was left unbolted. Rotate credentials and untrack sensitive files.',
    reason: () => 'Exposed secret',
    done: () => 'Sealed exposed secret',
    clears: () => 'No open secret-scanning alerts or tracked private key / .env files remain.',
    advice:
      'Rotate any exposed credential immediately, remove tracked secret files from Git (adding them to .gitignore), and resolve open secret-scanning alerts. Never paste secret values into issues or commits.',
  },
  ci: {
    icon: 'bolt',
    tier: 2,
    base: 30,
    cap: 20,
    title: () => 'Repair broken CI',
    story: () => 'The bridge on the default branch is out. Checks are failing and caravans slow down.',
    reason: () => 'CI failing',
    done: () => 'Repaired default-branch CI',
    clears: () => 'Default-branch status checks pass on GitHub.',
    advice:
      'Inspect the failing GitHub Actions run on the default branch, reproduce locally, fix the root cause, and verify checks pass on a pull request.',
  },
  cran: {
    icon: 'anchor',
    tier: 2,
    base: 35,
    cap: 20,
    title: () => 'Clear CRAN check alert',
    story: () => 'Harbor inspectors flagged package check warnings or errors on CRAN / R-universe.',
    reason: (e) => 'CRAN ' + (e.status || 'check failing'),
    done: () => 'Cleared CRAN check alert',
    clears: () => 'CRAN and R-universe package checks return OK.',
    advice:
      'Run R CMD check locally across current and devel checks, resolve every ERROR and WARNING, and verify the fix cleanly.',
  },
  conflicts: {
    icon: 'branch',
    tier: 2,
    base: 25,
    cap: 10,
    title: (e) =>
      e.state
        ? 'Finish or abort ' + e.state
        : 'Resolve ' + count(e.left, 'merge conflict'),
    story: () => 'Two roads collided mid-construction. Nothing moves smoothly until the tangle clears.',
    reason: (e) => (e.state ? 'Mid-' + e.state : count(e.left, 'conflict')),
    done: () => 'Resolved merge conflict',
    clears: () => 'No unfinished merge/rebase or conflict markers remain.',
    advice:
      'Inspect the conflicted files carefully, preserve both sides’ intent, verify tests pass, and complete or cleanly abort the operation.',
  },
  prs: {
    icon: 'branch',
    tier: 2,
    base: 20,
    cap: 15,
    title: (e) => 'Unstick ' + count(e.left, 'stale pull request'),
    story: () => 'Caravans have waited at the gate with conflicts or weeks of silence.',
    reason: (e) => count(e.left, 'stale PR'),
    done: (e) => 'Unstuck ' + count(e.cleared ?? e.n, 'pull request'),
    clears: () => 'No open pull requests have merge conflicts or 3+ weeks without activity.',
    advice:
      'Review each stale or conflicting pull request: rebase and merge what is ready, reply to external contributors, or close superseded drafts with a clear note.',
  },
  issues: {
    icon: 'bug',
    tier: 2,
    base: 20,
    cap: 15,
    title: (e) => 'Answer ' + count(e.left, 'aging issue'),
    story: () => 'Petitioners wait in the rain—unanswered external issues or long-standing bugs need word.',
    reason: (e) => count(e.left, 'aging issue'),
    done: (e) => 'Addressed ' + count(e.cleared ?? e.n, 'aging issue'),
    clears: () => 'External issues have a reply and old bugs have been triaged or closed.',
    advice:
      'Reply warmly to external issue reporters, confirm reproduction steps on old bugs, or close issues that are already fixed or out of scope.',
  },
  detritus: {
    icon: 'broom',
    tier: 1,
    base: 15,
    cap: 15,
    title: (e) => 'Sweep ' + count(e.left, 'piece', 'pieces') + ' of repo detritus',
    story: () => 'Weeds, tracked junk files, prunable worktrees, or oversized blobs are cluttering the quay.',
    reason: (e) => count(e.left, 'detritus item'),
    done: (e) => 'Swept ' + count(e.cleared ?? e.n, 'piece', 'pieces') + ' of detritus',
    clears: () => 'Tracked junk, prunable worktrees, oversized blobs and lockfile drift are cleaned up or kept.',
    advice:
      'Remove tracked OS/editor junk (.DS_Store, __pycache__, .Rhistory) with git rm --cached and update .gitignore, prune stale worktree records, refresh drifted lockfiles, and review any huge tracked blobs.',
  },
  stashes: {
    icon: 'crate',
    tier: 1,
    base: 15,
    cap: 10,
    title: (e) => 'Clear ' + count(e.left, 'forgotten stash', 'forgotten stashes'),
    story: (e, now) => `Stashed crates have sat unopened in the cellar for ${count(days(e.since, now), 'day')}.`,
    reason: (e) => count(e.left, 'old stash', 'old stashes'),
    done: (e) => 'Cleared ' + count(e.cleared ?? e.n, 'stash', 'stashes'),
    clears: () => 'No Git stashes remain older than two weeks.',
    advice:
      'Inspect each stash with git stash show -p. Apply and commit anything worth keeping; drop stashes whose changes are already superseded.',
  },
  resupply: {
    icon: 'crate',
    tier: 1,
    base: 20,
    cap: 15,
    title: (e) => 'Resupply ' + count(e.left, 'upstream dependency', 'upstream dependencies'),
    story: () => 'An upstream library in your realm moved ahead, and this city’s version limit leaves the new one out.',
    reason: (e) => count(e.left, 'drifted pin'),
    done: (e) => 'Resupplied ' + count(e.cleared ?? e.n, 'dependency', 'dependencies'),
    clears: () => 'No version limit here leaves out the upstream version, or the ones that do are kept.',
    advice:
      'The upstream version comes from your own checkout of that project, so first check that it has been released. Then review what changed, loosen or raise the limit in the manifest, run the test suite, and commit. Prefer a minimum version to an exact pin unless the project needs one.',
  },
  review_duty: {
    icon: 'letter',
    tier: 1,
    base: 20,
    cap: 15,
    title: (e) => 'Review ' + count(e.left, 'requested PR', 'requested PRs'),
    story: () => 'Allies are waiting on your review before they can merge.',
    reason: (e) => count(e.left, 'review waiting'),
    done: (e) => 'Reviewed ' + count(e.cleared ?? e.n, 'allied PR', 'allied PRs'),
    clears: () => 'No open pull requests in this allied repository request your review.',
    advice:
      'Read the diff and test plan, leave clear and kind feedback, or approve if ready.',
  },
  assigned_duty: {
    icon: 'scroll',
    tier: 1,
    base: 20,
    cap: 15,
    title: (e) => 'Tend ' + count(e.left, 'assigned issue', 'assigned issues'),
    story: () => 'An issue assigned to you in an allied city has been waiting quietly.',
    reason: (e) => count(e.left, 'assigned issue'),
    done: (e) => 'Tended ' + count(e.cleared ?? e.n, 'assigned issue', 'assigned issues'),
    clears: () => 'No aging issues remain assigned to you here.',
    advice:
      'Post a status update, ship a fix, or hand the issue off if priorities moved.',
  },
  own_pr_stale: {
    icon: 'branch',
    tier: 1,
    base: 20,
    cap: 15,
    title: (e) => 'Answer feedback on ' + count(e.left, 'pull request', 'pull requests'),
    story: () => 'Reviewers replied or merge conflicts appeared on your open pull request.',
    reason: (e) => count(e.left, 'PR needing reply', 'PRs needing reply'),
    done: (e) => 'Updated ' + count(e.cleared ?? e.n, 'pull request', 'pull requests'),
    clears: () => 'Your open pull requests have no unaddressed review feedback or conflicts.',
    advice:
      'Address review notes, resolve any merge conflicts, push updates, and reply on the thread.',
  },
  envoy_reply: {
    icon: 'letter',
    tier: 1,
    base: 25,
    cap: 15,
    title: (e) => 'Reply at court on ' + count(e.left, 'upstream PR', 'upstream PRs'),
    story: () => 'A maintainer replied or requested changes on your open pull request at a Foreign Port.',
    reason: (e) => count(e.left, 'court reply', 'court replies'),
    done: (e) => 'Answered ' + count(e.cleared ?? e.n, 'upstream PR', 'upstream PRs'),
    clears: () => 'All maintainer replies and requested changes on your upstream pull requests are answered.',
    advice:
      'Read the maintainer’s feedback carefully, keep the change small and respectful of upstream conventions, update your branch, and reply warmly.',
  },
  cooling_draft: {
    icon: 'scroll',
    tier: 0,
    base: 10,
    cap: 10,
    title: (e) => 'Tend ' + count(e.left, 'cooling draft', 'cooling drafts'),
    story: () => 'Draft notes in The Athenaeum have sat untouched for three weeks.',
    reason: (e) => count(e.left, 'cooling draft'),
    done: (e) => 'Tended ' + count(e.cleared ?? e.n, 'draft', 'drafts'),
    clears: () => 'Each draft is updated, promoted, archived, or kept.',
    advice: 'Revisit the draft in your notes, decide whether to finish, publish, or archive it.',
  },
  open_followups: {
    icon: 'book',
    tier: 0,
    base: 10,
    cap: 10,
    title: (e) => 'Review ' + count(e.left, 'aging follow-up', 'aging follow-ups'),
    story: () => 'Unchecked items remain in older notes across this Estate.',
    reason: (e) => count(e.left, 'open follow-up'),
    done: (e) => 'Resolved ' + count(e.cleared ?? e.n, 'follow-up', 'follow-ups'),
    clears: () => 'Open checkboxes in older notes are checked off, moved, or kept.',
    advice: 'Open the note, check off finished items, or promote important ones into a city task.',
  },
  loose_inbox: {
    icon: 'letter',
    tier: 0,
    base: 10,
    cap: 10,
    title: (e) => 'Sort ' + count(e.left, 'inbox note', 'inbox notes'),
    story: () => 'Notes have lingered in your vault inbox for more than a week.',
    reason: (e) => count(e.left, 'inbox note'),
    done: (e) => 'Sorted ' + count(e.cleared ?? e.n, 'inbox note', 'inbox notes'),
    clears: () => 'Inbox notes are filed into an Estate or intentionally kept.',
    advice: 'Move each note to its home folder, archive scratch thoughts, or charter actionable ideas into a city.',
  },
}

export const errandId = (project, kind) => 'errand:' + project + '/' + kind

// The longer trouble waits, the more the city will pay to be rid of it.
export function bounty(e, now) {
  const { base, cap } = kinds[e.kind]
  const siegeBonus = e.kind === 'cve' && e.critical ? 25 : 0
  return base + siegeBonus + Math.min(cap, Math.floor(days(e.since || e.at, now) / 3))
}

// Some findings ask for different work than their kind usually does.
export const wording = (t) => (t.stuck && kinds[t.kind].stuck) || (t.apart && kinds[t.kind].apart) || kinds[t.kind]

// Errands share the plan, focus timer and briefs with every other task.
export function errandTask(id, e, now) {
  const kind = kinds[e.kind]
  // Nothing here can be fixed by upgrading, so the errand asks for something else.
  const stuck = e.kind === 'cve' && !e.done && e.left > 0 && (e.unfixed || 0) >= e.left
  const apart = e.kind === 'unsent' && !e.done && e.left > 0 && (e.apart || 0) >= e.left
  const said = wording({ kind: e.kind, stuck, apart })
  return {
    id,
    project: e.project,
    source: 'errand',
    kind: e.kind,
    ...(e.estate ? { estate: true } : {}),
    ...(e.kind === 'cve' ? { stuck } : {}),
    ...(apart ? { apart } : {}),
    tier: e.kind === 'cve' ? (e.critical ? 4 : 3) : kind.tier || 0,
    defense: DEFENSE_KINDS.has(e.kind),
    title: e.done ? kind.done(e, e.done) : said.title(e),
    notes: said.story(e, e.done || now),
    hint: kind.reason(e, e.done || now),
    clears: said === kind ? kind.clears(e) : said.clears,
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

// An empty version can also mean that nobody could look, so a source has to say
// that there is no fix.
export const noFix = (v) => !v.fixed && v.unfixed === true

// The name an advisory is saved under. One can affect several packages.
export const vulnKey = (v) => `${(v.cve || v.id).toUpperCase()}:${(v.package || '').toLowerCase()}`

// Merge Dependabot + OSV vulnerabilities for a project without double-counting.
export function mergedVulns(signal) {
  if (!signal) return []
  const seen = new Map()
  const add = (v) => {
    if (!v || !v.id) return
    const key = vulnKey(v)
    const twin = seen.get(key)
    if (!twin) return seen.set(key, { ...v, key })
    // Either source can be first to hear about a fix.
    if (!twin.fixed && v.fixed) twin.fixed = v.fixed
    if (v.unfixed) twin.unfixed = true
  }
  for (const v of signal.github?.alerts || []) add(v)
  for (const v of signal.osv?.vulns || []) add(v)
  const rank = { CRITICAL: 4, HIGH: 3, MODERATE: 2, LOW: 1 }
  return [...seen.values()].sort((a, b) => (rank[b.severity] || 0) - (rank[a.severity] || 0))
}

const itemWords = {
  idle: ['old branch', 'old branches'],
  loose: ['change', 'changes'],
  unsent: ['commit', 'commits'],
  behind: ['commit', 'commits'],
  cooling_draft: ['cooling draft', 'cooling drafts'],
  open_followups: ['note', 'notes'],
  loose_inbox: ['inbox note', 'inbox notes'],
}
export const itemCount = (n, kind) => count(n, ...(itemWords[kind] || ['item', 'items']))

// A saved key names one item for the game. This is the same item for a person.
export function itemName(kind, key) {
  if (kind === 'detritus') return key.replace(/^(junk|blob|worktree|drift):/, '')
  if (kind === 'cve') return key.replace(':', ' in ')
  if (kind === 'resupply') return key.replace(':', ' → ')
  return key
}

const PRE_ALIAS = { dev: '0dev', a: 'alpha', alpha: 'alpha', b: 'beta', beta: 'beta', pre: 'pre', rc: 'rc' }

function parseVersion(raw) {
  if (typeof raw !== 'string') return null
  const clean = raw.trim().split('+', 1)[0].trim()
  if (!clean) return null
  // Support SemVer prereleases (2.0.0-beta.1), PEP 440 prereleases/postreleases
  // (2.0.0rc1, 2.0.0.dev0, 2.0.0.post1), and wildcard suffixes (1.2.* / 1.x).
  const match = clean.match(
    /^v?(\d+(?:\.\d+){0,3})(?:\.(?:\*|x|X))?(?:-([A-Za-z0-9.-]+)|\.?(a|alpha|b|beta|rc|pre|dev|post)\.?(\d*))?$/i,
  )
  if (!match) return null
  const nums = match[1].split('.').map((n) => Number.parseInt(n, 10))
  let pre = null
  let post = null
  if (match[2]) {
    pre = match[2].split('.').map((seg) => seg.toLowerCase())
  } else if (match[3]) {
    const tag = match[3].toLowerCase()
    if (tag === 'post') post = Number.parseInt(match[4] || '0', 10)
    else pre = [PRE_ALIAS[tag] || tag, match[4] || '0']
  }
  return { nums, pre, post }
}

function comparePre(a, b) {
  if (a === null && b === null) return 0
  // Prerelease always sorts below the corresponding final release.
  if (a !== null && b === null) return -1
  if (a === null && b !== null) return 1
  const len = Math.max(a.length, b.length)
  for (let idx = 0; idx < len; idx++) {
    if (idx >= a.length) return -1
    if (idx >= b.length) return 1
    const left = a[idx]
    const right = b[idx]
    if (left === right) continue
    const leftNum = /^\d+$/.test(left)
    const rightNum = /^\d+$/.test(right)
    if (leftNum && rightNum) return Number.parseInt(left, 10) < Number.parseInt(right, 10) ? -1 : 1
    if (leftNum !== rightNum) return leftNum ? -1 : 1
    return left < right ? -1 : 1
  }
  return 0
}

function compareVersions(a, b) {
  const len = Math.max(a.nums.length, b.nums.length)
  for (let idx = 0; idx < len; idx++) {
    const left = a.nums[idx] || 0
    const right = b.nums[idx] || 0
    if (left !== right) return left < right ? -1 : 1
  }
  const preCmp = comparePre(a.pre, b.pre)
  if (preCmp !== 0) return preCmp
  const leftPost = a.post ?? -1
  const rightPost = b.post ?? -1
  if (leftPost !== rightPost) return leftPost < rightPost ? -1 : 1
  return 0
}

export function semverBehind(declared, upstream) {
  const a = parseVersion(declared)
  const b = parseVersion(upstream)
  if (!a || !b) return false
  return compareVersions(a, b) < 0
}

function prefixMatches(upstream, prefix) {
  if (upstream.pre !== null) return false
  for (let idx = 0; idx < prefix.length; idx++) {
    if ((upstream.nums[idx] || 0) !== prefix[idx]) return false
  }
  return true
}

function clauseSatisfied(clause, upstream) {
  const trimmed = clause.trim()
  if (!trimmed || trimmed === '*' || trimmed === 'x' || trimmed === 'X') return true
  const match = trimmed.match(/^(===|==|!=|>=|<=|~=|~|\^|>|<|=)?\s*(.*)$/)
  if (!match) return null
  const op = match[1] || ''
  const rhs = (match[2] || '').trim()
  const wildcard = /(?:\.|^)(?:\*|x|X)$/.test(rhs)
  const target = parseVersion(rhs)
  if (!target) return null
  if (op === '==' || op === '===' || op === '=' || op === '') {
    return wildcard ? prefixMatches(upstream, target.nums) : compareVersions(upstream, target) === 0
  }
  if (op === '!=') {
    return wildcard ? !prefixMatches(upstream, target.nums) : compareVersions(upstream, target) !== 0
  }
  if (op === '>=') return compareVersions(upstream, target) >= 0
  if (op === '>') return compareVersions(upstream, target) > 0
  if (op === '<=') return compareVersions(upstream, target) <= 0
  if (op === '<') return compareVersions(upstream, target) < 0
  if (op === '~=') {
    if (compareVersions(upstream, target) < 0) return false
    const upperNums =
      target.nums.length >= 2
        ? [...target.nums.slice(0, -2), target.nums[target.nums.length - 2] + 1]
        : [target.nums[0] + 1]
    return compareVersions(upstream, { nums: upperNums, pre: null, post: null }) < 0
  }
  if (op === '~') {
    if (compareVersions(upstream, target) < 0) return false
    const upperNums = target.nums.length === 1 ? [target.nums[0] + 1] : [target.nums[0], target.nums[1] + 1]
    return compareVersions(upstream, { nums: upperNums, pre: null, post: null }) < 0
  }
  if (op === '^') {
    if (compareVersions(upstream, target) < 0) return false
    const firstNonZero = target.nums.findIndex((n) => n > 0)
    const bumpAt = firstNonZero >= 0 ? firstNonZero : target.nums.length - 1
    const upperNums = [...target.nums.slice(0, bumpAt), target.nums[bumpAt] + 1]
    return compareVersions(upstream, { nums: upperNums, pre: null, post: null }) < 0
  }
  return null
}

function unwrapSpec(raw) {
  if (typeof raw !== 'string') return ''
  let clean = raw.split(';', 1)[0].trim()
  while (clean.length >= 2 && clean.startsWith('(') && clean.endsWith(')')) {
    clean = clean.slice(1, -1).trim()
  }
  const low = clean.toLowerCase()
  if (low.startsWith('workspace:')) {
    const rest = clean.slice('workspace:'.length).trim()
    return rest === '*' || rest === '^' || rest === '~' || !rest ? '*' : rest
  }
  if (low.startsWith('npm:') || low.startsWith('jsr:')) {
    const rest = clean.slice(clean.indexOf(':') + 1).trim()
    const at = rest.lastIndexOf('@')
    if (at > 0) return rest.slice(at + 1).trim()
  }
  return clean
}

const ALWAYS_CURRENT_SPEC_RE = /^(?:\*|x|X|latest|(?:file|link|path):.+)$/i

function evaluateSpec(declaredSpec, upstreamVersion) {
  const raw = unwrapSpec(declaredSpec)
  if (!raw) return { recognized: false, excluded: false }
  if (ALWAYS_CURRENT_SPEC_RE.test(raw)) return { recognized: true, excluded: false }
  const upstream = parseVersion(upstreamVersion)
  if (!upstream) return { recognized: false, excluded: false }
  const branches = raw.split('||').map((b) => b.trim()).filter(Boolean)
  let recognizedAny = false
  let unrecognizedAny = false
  for (const branch of branches) {
    const hyphen = branch.match(/^(\S+)\s+-\s+(\S+)$/)
    if (hyphen) {
      const lo = parseVersion(hyphen[1])
      const hi = parseVersion(hyphen[2])
      if (lo && hi) {
        recognizedAny = true
        if (compareVersions(upstream, lo) >= 0 && compareVersions(upstream, hi) <= 0) {
          return { recognized: true, excluded: false }
        }
        continue
      }
    }
    const normalized = branch.replace(/(===|==|!=|>=|<=|~=|~|\^|>|<|=)\s+/g, '$1')
    const clauses = normalized.split(/[\s,]+/).filter(Boolean)
    let branchRecognized = false
    let branchOk = true
    for (const clause of clauses) {
      const verdict = clauseSatisfied(clause, upstream)
      if (verdict === null) {
        unrecognizedAny = true
        branchOk = false
        continue
      }
      branchRecognized = true
      recognizedAny = true
      if (!verdict) {
        branchOk = false
        break
      }
    }
    if (branchRecognized && branchOk) return { recognized: true, excluded: false }
  }
  if (recognizedAny) return { recognized: true, excluded: true }
  return { recognized: !unrecognizedAny, excluded: false }
}

// Whether a declared version constraint explicitly excludes the upstream version.
export function specExcludes(declaredSpec, upstreamVersion) {
  return evaluateSpec(declaredSpec, upstreamVersion).excluded
}

// Whether a constraint holds a project below the upstream version. A minimum the
// upstream already meets holds nothing back, and a limit above it only says that
// the upstream checkout is the older one. Each alternative of `1.0 || 3.0` is
// judged by itself, because the later one doesn't lift the earlier one.
function heldBelow(spec, upstreamVersion) {
  if (!specExcludes(spec, upstreamVersion)) return false
  return unwrapSpec(spec).split('||').some((range) => !semverBehind(upstreamVersion, specLowerHint(range)))
}

// A pin that isn't in the scan was removed only if the scan read both projects.
// Otherwise nobody looked. Keys are the ones an errand was posted for.
export function supplyAccounted(projectId, keys, supplyLines, projects) {
  const listed = new Set(
    supplyLines
      .filter((line) => line?.to === projectId && line.source === 'manifest' && line.package)
      .map((line) => `${line.from}:${line.package.toLowerCase()}`),
  )
  if (!keys.length) return listed.size > 0
  const read = !!projects?.get(projectId)?.path
  const published = new Set(
    [...(projects?.values() || [])].flatMap((p) => (p.packages || []).map((pkg) => `${p.id}:${pkg.name.toLowerCase()}`)),
  )
  return keys.every((key) => listed.has(key) || (read && published.has(key)))
}

export function supplyInconclusiveKeys(projectId, supplyLines = []) {
  const keys = new Set()
  if (!projectId || !Array.isArray(supplyLines)) return keys
  for (const line of supplyLines) {
    if (!line || line.to !== projectId || line.source !== 'manifest' || !line.package) continue
    const specs = specsOf(line)
    const key = `${line.from}:${line.package.toLowerCase()}`
    if (!line.upstreamVersion || !parseVersion(line.upstreamVersion)) {
      const alwaysCurrent =
        specs.length > 0 && specs.every((s) => ALWAYS_CURRENT_SPEC_RE.test(unwrapSpec(s)))
      if (!alwaysCurrent && (specs.length || line.declaredVersion)) keys.add(key)
      continue
    }
    if (!specs.length) continue
    let anyDrifting = false
    let anyUnrecognized = false
    for (const spec of specs) {
      if (heldBelow(spec, line.upstreamVersion)) {
        anyDrifting = true
        break
      }
      if (!evaluateSpec(spec, line.upstreamVersion).recognized) anyUnrecognized = true
    }
    if (!anyDrifting && anyUnrecognized) keys.add(key)
  }
  return keys
}

function specLowerHint(spec) {
  const raw = unwrapSpec(spec)
  if (!raw) return ''
  const normalized = raw.replace(/(===|==|!=|>=|<=|~=|~|\^|>|<|=)\s+/g, '$1')
  let best = null
  let bestStr = ''
  for (const token of normalized.split(/[\s,]+/).filter(Boolean)) {
    if (token === '||' || token === '-' || token.startsWith('<') || token.startsWith('!=')) continue
    const rhs = token.replace(/^(===|==|>=|~=|~|\^|>|=)/, '')
    const parsed = parseVersion(rhs)
    if (!parsed) continue
    if (!best || compareVersions(best, parsed) < 0) {
      best = parsed
      bestStr = rhs
    }
  }
  return bestStr
}

const specsOf = (line) =>
  Array.isArray(line.declaredSpecs) && line.declaredSpecs.length
    ? line.declaredSpecs
    : line.declaredSpec
      ? [line.declaredSpec]
      : []

function driftingSpec(line) {
  const specs = specsOf(line)
  const held = specs.find((spec) => heldBelow(spec, line.upstreamVersion))
  if (held) return held
  if (line.declaredVersion && semverBehind(line.declaredVersion, line.upstreamVersion)) {
    const allExplicitlyCurrent =
      specs.length > 0 && specs.every((spec) => {
        const res = evaluateSpec(spec, line.upstreamVersion)
        return res.recognized
      })
    if (!allExplicitlyCurrent) return line.declaredVersion
  }
  return ''
}

// What a project's manifests say about each dependency, word for word.
export function supplyLimits(projectId, supplyLines = []) {
  const limits = {}
  for (const line of supplyLines) {
    if (line?.to !== projectId || line.source !== 'manifest' || !line.package) continue
    const said = (limits[`${line.from}:${line.package.toLowerCase()}`] ||= new Set())
    for (const spec of [...specsOf(line), line.declaredVersion || '']) said.add(spec)
  }
  return Object.fromEntries(Object.entries(limits).map(([key, said]) => [key, [...said].sort().join(' ').trim()]))
}

// Dependencies an older version called drifted because the version they name
// isn't the upstream one, although nothing holds them back.
export function supplyAllowedKeys(projectId, supplyLines = []) {
  const held = new Set(supplyDriftEntries(projectId, supplyLines, null, { includeForeign: true }).map((x) => x.key))
  return new Set(
    supplyLines
      .filter((line) => line?.to === projectId && line.source === 'manifest' && line.package && line.upstreamVersion)
      .filter((line) =>
        specsOf(line).some(
          (spec) => specExcludes(spec, line.upstreamVersion) || semverBehind(specLowerHint(spec), line.upstreamVersion),
        ),
      )
      .map((line) => `${line.from}:${line.package.toLowerCase()}`)
      .filter((key) => !held.has(key)),
  )
}

export function supplyDriftEntries(projectId, supplyLines = [], lightMap = null, { includeForeign = false } = {}) {
  if (!projectId || !Array.isArray(supplyLines)) return []
  const rows = []
  const seen = new Set()
  for (const line of supplyLines) {
    if (!line || line.to !== projectId || line.source !== 'manifest' || !line.package) continue
    if (!line.upstreamVersion) continue
    const hasSpecs = Array.isArray(line.declaredSpecs) && line.declaredSpecs.length > 0
    if (!line.declaredVersion && !line.declaredSpec && !hasSpecs) continue
    const foreign = lightMap?.get(line.from)?.stance === 'foreign'
    if (foreign && !includeForeign) continue
    const pinLabel = driftingSpec(line)
    if (!pinLabel) continue
    const key = `${line.from}:${line.package.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({
      key,
      from: line.from,
      package: line.package,
      declaredVersion: line.declaredVersion || '',
      declaredSpec: line.declaredSpec || '',
      upstreamVersion: line.upstreamVersion,
      manifest: line.manifest || '',
      foreign,
      text: `${line.package} ${pinText(pinLabel)} (upstream ${line.from} is ${line.upstreamVersion})${line.manifest ? ' · ' + line.manifest : ''}`,
    })
  }
  return rows
}

// "==1.0.0" is a pin. "<2.0.0" is a limit.
function pinText(spec) {
  const exact = unwrapSpec(spec).replace(/^={1,3}\s*/, '')
  return parseVersion(exact) ? 'pinned at ' + exact : 'limited to ' + spec
}

const STASH_IDLE = 14 * DAY

// Recent stashes are work in progress. The survey lists the oldest first.
export function oldStashes(city, now = Date.now()) {
  const { count: total = 0, since = 0, items = [] } = city?.stashes || {}
  const old = (at) => !!at && now - at * 1000 >= STASH_IDLE
  if (!total || !old(since)) return { count: 0, since: 0, items: [] }
  const recent = items.filter((s) => !old(s.at)).length
  return { count: Math.max(1, total - recent), since, items: items.filter((s) => old(s.at)) }
}

export function detritusEntries(city) {
  const d = city?.detritus
  if (!d) return []
  const rows = []
  for (const f of d.files || []) rows.push({ key: 'junk:' + f, text: `Tracked junk · ${f}` })
  for (const blob of d.large || [])
    rows.push({ key: 'blob:' + blob.path, text: `Large blob (${fmtBytes(blob.bytes)}) · ${blob.path}` })
  for (const wt of d.worktrees || []) rows.push({ key: 'worktree:' + wt, text: `Prunable worktree · ${wt}` })
  for (const dr of d.drift || []) rows.push({ key: 'drift:' + dr, text: `Lockfile drift · ${dr}` })
  return rows
}

// A branch can track another one, or a copy of itself that has since changed.
function sending({ tracks, behind, merged }) {
  if (behind)
    return `to compare with ${tracks}, which has ${count(behind, 'commit')} this branch lacks${merged ? ' and is already merged' : ''}`
  return tracks ? `to push under its own name. It tracks ${tracks}, so a plain push could go there` : 'to push'
}

// What the survey or signals actually saw, in words an agent or person can check.
export function evidenceItems(kind, city, now = Date.now(), kept = null, signal = null, extraContext = null) {
  const skip = kept instanceof Set ? kept : Array.isArray(kept) ? new Set(kept) : null
  if (KNOWLEDGE_ERRAND_KINDS.has(kind)) {
    if (!extraContext?.correspondents) {
      return { items: [{ key: '', text: kinds[kind].story() }], extra: 0 }
    }
    const raw = (extraContext.correspondents.signals || []).filter(
      (s) => s && s.kind === kind && (!extraContext.project || s.estate === extraContext.project),
    )
    const open = skip ? raw.filter((s) => !skip.has(s.ref || s.id)) : raw
    return {
      items: open.slice(0, MAX_SHOWN).map((s) => ({
        key: s.ref || s.id,
        text: `${s.title || s.ref}${s.ref ? ' (' + s.ref + ')' : ''} · ${s.days}d${s.count ? ' · ' + count(s.count, 'item') : ''}`,
        uri: s.uri || '',
        ref: s.ref || '',
        title: s.title || '',
      })),
      extra: Math.max(0, open.length - MAX_SHOWN),
    }
  }
  if (kind === 'resupply') {
    const raw = supplyDriftEntries(extraContext?.project, extraContext?.supplyLines, extraContext?.lights)
    const open = skip ? raw.filter((x) => !skip.has(x.key)) : raw
    if (!open.length && !raw.length)
      return { items: [{ key: '', text: 'Update pinned upstream dependencies to the latest upstream version' }], extra: 0 }
    return {
      items: open.slice(0, MAX_SHOWN).map((x) => ({ key: x.key, text: x.text })),
      extra: Math.max(0, open.length - MAX_SHOWN),
    }
  }
  if (kind === 'cve') {
    const raw = mergedVulns(signal)
    const open = skip ? raw.filter((v) => !skip.has(v.key)) : raw
    const shown = open.slice(0, MAX_SHOWN)
    if (!shown.length && !signal)
      return { items: [{ key: '', text: 'Check signals to load vulnerability details' }], extra: 0 }
    return {
      items: shown.map((v) => ({
        key: v.key,
        ...(noFix(v) ? { stuck: true } : {}),
        text: `${v.severity} · ${v.id} · ${v.package}${v.fixed ? ' (fix >= ' + v.fixed + ')' : noFix(v) ? ' (no fix yet)' : ''}${v.manifest ? ' · ' + v.manifest + (v.source === 'osv' && signal.osv?.ref ? ' on ' + signal.osv.ref : '') : ''}${v.summary ? ' — ' + v.summary : ''}`,
      })),
      extra: Math.max(0, open.length - shown.length),
    }
  }
  if (kind === 'secret') {
    const items = []
    for (const a of signal?.github?.secretAlerts || [])
      items.push({ key: '', text: `GitHub secret alert #${a.number} · ${a.type}` })
    for (const f of city?.secrets?.files || [])
      items.push({ key: '', text: `Tracked sensitive file · ${f}` })
    if (!items.length && !city?.error)
      return { items: [{ key: '', text: 'Rotate exposed credentials and untrack sensitive files' }], extra: 0 }
    return { items: items.slice(0, MAX_SHOWN), extra: Math.max(0, items.length - MAX_SHOWN) }
  }
  if (kind === 'ci') {
    const ci = signal?.github?.ci
    if (!ci?.state)
      return { items: [{ key: '', text: 'Default-branch CI status checks are failing' }], extra: 0 }
    return {
      items: [{
        key: '',
        text:
          `Default branch (${ci.branch || 'main'}) checks ` +
          (ci.state === 'UNSTARTED'
            ? `never started, so they say nothing about the code. GitHub: ${ci.reason}`
            : `are ${ci.state}${ci.failing?.length ? ': ' + ci.failing.join(', ') : ''}`),
      }],
      extra: 0,
    }
  }
  if (kind === 'cran') {
    const bad = (signal?.packages || []).filter(
      (p) => p.ecosystem === 'CRAN' && ['ERROR', 'WARN'].includes(p.checkStatus),
    )
    if (!bad.length)
      return { items: [{ key: '', text: 'CRAN / R-universe package check warning or error' }], extra: 0 }
    return {
      items: bad.map((p) => ({
        key: '',
        text: `CRAN / R-universe check ${p.checkStatus} for ${p.name} ${p.version || ''}`.trim(),
      })),
      extra: 0,
    }
  }
  if (kind === 'prs') {
    const raw = signal?.github?.stalePrs || []
    if (!raw.length)
      return { items: [{ key: '', text: 'Open pull requests waiting with conflicts or stale activity' }], extra: 0 }
    return {
      items: raw.slice(0, MAX_SHOWN).map((pr) => ({
        key: '',
        text: `PR #${pr.number} · ${pr.title}${pr.conflicting ? ' · merge conflicts' : ''} · ${pr.days}d stale${pr.external ? ' · by @' + pr.author : ''}`,
      })),
      extra: Math.max(0, raw.length - MAX_SHOWN),
    }
  }
  if (kind === 'issues') {
    const raw = signal?.github?.staleIssues || []
    if (!raw.length)
      return { items: [{ key: '', text: 'Unanswered external issues or long-standing bugs' }], extra: 0 }
    return {
      items: raw.slice(0, MAX_SHOWN).map((iss) => ({
        key: '',
        text: `Issue #${iss.number} · ${iss.title} · ${iss.unanswered ? 'unanswered ' : ''}${iss.days}d${iss.external ? ' · by @' + iss.author : ''}`,
      })),
      extra: Math.max(0, raw.length - MAX_SHOWN),
    }
  }
  if (kind === 'review_duty') {
    const raw = signal?.github?.reviewDuties || []
    if (!raw.length)
      return { items: [{ key: '', text: 'Open pull requests requesting your review' }], extra: 0 }
    return {
      items: raw.slice(0, MAX_SHOWN).map((pr) => ({
        key: '',
        text: `PR #${pr.number} · ${pr.title} · by @${pr.author} · ${pr.days}d`,
      })),
      extra: Math.max(0, raw.length - MAX_SHOWN),
    }
  }
  if (kind === 'assigned_duty') {
    const raw = signal?.github?.assignedDuties || []
    if (!raw.length)
      return { items: [{ key: '', text: 'Aging issues assigned to you' }], extra: 0 }
    return {
      items: raw.slice(0, MAX_SHOWN).map((iss) => ({
        key: '',
        text: `Issue #${iss.number} · ${iss.title} · ${iss.days}d`,
      })),
      extra: Math.max(0, raw.length - MAX_SHOWN),
    }
  }
  if (kind === 'own_pr_stale') {
    const raw = signal?.github?.ownPrFeedback || []
    if (!raw.length)
      return { items: [{ key: '', text: 'Your open PRs with conflicts or review feedback' }], extra: 0 }
    return {
      items: raw.slice(0, MAX_SHOWN).map((pr) => ({
        key: '',
        text: `PR #${pr.number} · ${pr.title}${pr.conflicting ? ' · merge conflicts' : ''}${pr.reviewDecision === 'CHANGES_REQUESTED' ? ' · changes requested' : pr.maintainerReplied ? ' · new comment' : ''}`,
      })),
      extra: Math.max(0, raw.length - MAX_SHOWN),
    }
  }
  if (kind === 'envoy_reply') {
    const raw = (signal?.github?.waitingAtCourt || []).filter((pr) => pr.needsReply)
    if (!raw.length)
      return { items: [{ key: '', text: 'Upstream PRs where a maintainer requested changes or replied' }], extra: 0 }
    return {
      items: raw.slice(0, MAX_SHOWN).map((pr) => ({
        key: '',
        text: `PR #${pr.number} · ${pr.title}${pr.conflicting ? ' · merge conflicts' : ''}${pr.reviewDecision === 'CHANGES_REQUESTED' ? ' · changes requested' : ' · maintainer replied'}`,
      })),
      extra: Math.max(0, raw.length - MAX_SHOWN),
    }
  }
  if (!city || city.error) return { items: [], extra: 0 }
  if (kind === 'detritus') {
    const raw = detritusEntries(city)
    const open = skip ? raw.filter((x) => !skip.has(x.key)) : raw
    if (!open.length && !raw.length)
      return { items: [{ key: '', text: 'Tracked junk files, large blobs, prunable worktrees or lockfile drift' }], extra: 0 }
    return {
      items: open.slice(0, MAX_SHOWN),
      extra: Math.max(0, open.length - MAX_SHOWN),
    }
  }
  if (kind === 'stashes') {
    const { count: total, items: raw } = oldStashes(city, now)
    if (!raw.length)
      return { items: [{ key: '', text: 'Old Git stashes waiting in git stash list' }], extra: 0 }
    return {
      items: raw.slice(0, MAX_SHOWN).map((s) => ({
        key: '',
        text: `${s.ref} · ${ago(s.at * 1000, now)} · ${s.subject}`,
      })),
      extra: Math.max(0, total - Math.min(raw.length, MAX_SHOWN)),
    }
  }
  if (kind === 'conflicts') {
    const c = city.conflicts || {}
    const items = []
    if (c.state) items.push({ key: '', text: `Unfinished ${c.state} in progress` })
    for (const f of c.files || []) items.push({ key: '', text: `Conflict markers in ${f}` })
    if (!items.length)
      return { items: [{ key: '', text: 'Unfinished merge/rebase or conflict markers in working tree' }], extra: 0 }
    return { items: items.slice(0, MAX_SHOWN), extra: Math.max(0, items.length - MAX_SHOWN) }
  }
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
      items: shown.map((b) => ({ key: b.name, text: `${b.name} · ${count(b.count, 'commit')} ${sending(b)}` })),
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

export function evidence(kind, city, now = Date.now(), kept = null, signal = null, extraContext = null) {
  const { items, extra } = evidenceItems(kind, city, now, kept, signal, extraContext)
  return [...items.map((x) => x.text), ...(extra ? [`and ${extra} more`] : [])]
}
