// Related tasks can go out as one T3 thread group, new or already in T3. Each task
// keeps a session of its own. The save holds the group's name, who went and who
// may still follow.
import { phases } from './handoff.mjs'

export const NAME_LIMIT = 48
const KEPT = 40
// Every member of a T3 group gives the same ID, name and icon. This is the icon
// for a group that starts here.
const ICON = { kind: 'lucide', name: 'link', color: 'teal' }

const plain = (text, max) =>
  String(text ?? '').replace(/[\s\x00-\x1f\x7f]+/g, ' ').trim().slice(0, max).trim()
const strings = (list) => (Array.isArray(list) ? [...new Set(list.filter((x) => typeof x === 'string' && x))] : [])

// Keep a name and icon from T3 exactly as they are. A group can have no icon,
// which is null. Without the field, the group started here.
const exact = (name) => (typeof name === 'string' && name.trim() ? name.slice(0, 200) : '')
function iconOf(icon) {
  if (icon === null) return null
  if (typeof icon?.kind !== 'string') return
  return Object.fromEntries(Object.entries(icon).filter(([, value]) => typeof value === 'string'))
}

// A theme's outcome is a sentence. Cut it between words to name the group.
export function groupName(text) {
  const whole = plain(text, 400)
  if (whole.length <= NAME_LIMIT) return whole
  return whole.slice(0, whole.lastIndexOf(' ', NAME_LIMIT) > 0 ? whole.lastIndexOf(' ', NAME_LIMIT) : NAME_LIMIT)
}

export function tidyGroups(raw, envoys = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
  const out = new Set(Object.values(envoys || {}).map((e) => e?.group))
  const kept = Object.entries(raw)
    .map(([id, g]) => [id, {
      name: exact(g?.name),
      outcome: plain(g?.outcome, 400),
      at: Number(g?.at) || 0,
      sent: strings(g?.sent),
      later: strings(g?.later),
      ...(iconOf(g?.icon) !== undefined && { icon: iconOf(g.icon) }),
    }])
    .filter(([id, g]) => id && g.name && g.sent.length)
    .sort(([a, x], [b, y]) => out.has(b) - out.has(a) || y.at - x.at)
    .slice(0, KEPT)
  return kept.length ? Object.fromEntries(kept) : undefined
}

// Record where a task went. Without a group, it leaves any it was in.
export function join(game, id, group, now = Date.now()) {
  // An ID from T3 can be any word, even one every object already has, such as
  // `constructor`. A Map holds only what is put in it.
  const groups = new Map(Object.entries(game.groups || {}).map(([key, g]) =>
    [key, { ...g, sent: g.sent.filter((x) => x !== id), later: g.later.filter((x) => x !== id) }]))
  if (group) {
    const g = groups.get(group.id) || { outcome: plain(group.outcome, 400), at: now, sent: [], later: [] }
    const sent = [...g.sent, id]
    // The player can rename a group in T3, so the latest name wins.
    const { name, icon } = group
    const later = strings([...g.later, ...(group.tasks || [])]).filter((x) => !sent.includes(x))
    groups.set(group.id, { ...g, name, ...(icon !== undefined && { icon }), sent, later })
  }
  const kept = tidyGroups(Object.fromEntries(groups), game.envoys)
  if (kept) game.groups = kept
  else delete game.groups
}

export const named = (game, id) => (Object.hasOwn(game.groups || {}, id) ? { id, ...game.groups[id] } : null)
export const groupOf = (game, task) => named(game, game.envoys?.[task]?.group)
// The group a task was left out of because it wasn't ready.
export const groupWaiting = (game, task) =>
  game.envoys?.[task] ? null : named(game, Object.keys(game.groups || {}).find((id) => game.groups[id].later.includes(task)))

// Everyone else who went out in a group, and where they are now.
export function mates(game, group, task, tasks, team = []) {
  return (group?.sent || []).filter((id) => id !== task).map((id) => {
    const t = tasks.get(id)
    const e = team.find((e) => e.id === id)
    // A session that's out but can't be read hasn't come back.
    const back = t?.status === 'done' || !game.envoys?.[id] || !!e && phases[e.phase].yours
    return { id, task: t, done: t?.status === 'done', phase: e?.phase, back }
  })
}

// Groups with someone still out, newest first.
export const outings = (game, tasks, team) =>
  Object.keys(game.groups || {})
    .map((id) => named(game, id))
    .filter((g) => g.sent.length > 1 && team.some((e) => e.group === g.id))
    .sort((a, b) => b.at - a.at)
    .map((g) => ({ ...g, total: g.sent.length, back: mates(game, g, '', tasks, team).filter((m) => m.back).length }))

// Joining is the agent's first step, so give it time before saying it didn't.
// An older server doesn't report groups at all, and that says nothing.
export const strayed = (e, now = Date.now()) =>
  !!e?.group && e.joined !== undefined && e.joined !== e.group && e.phase !== 'lost' &&
  (phases[e.phase].yours || now - e.at > 5 * 60000)

// T3's command line can't group a thread, so each session does it for itself.
// Another project's name must not end up in this one's history.
export function sharedNote({ id, name, outcome, icon = ICON }, others) {
  const told = (list) => {
    const names = list.map((o) => `"${plain(o.title, 200)}" in ${plain(o.project, 100)}`)
    return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0]
  }
  const out = others.filter((o) => !o.done)
  // A group in T3 can last for weeks, so name only the latest few.
  const done = others.filter((o) => o.done).slice(-3)
  const lines = [
    plain(outcome || name, 400).replace(/[.!?]?$/, '.'),
    out.length && `${out.length > 1 ? 'Other sessions have' : 'Another session has'} ${told(out)}.`,
    done.length && `Already done: ${told(done)}.`,
    `Work only in this project${out.length ? `, and don't wait for the other session${out.length > 1 ? 's' : ''}` : ''}.`,
    others.length && 'Keep other projects and their tasks out of your commits, issues and pull requests.',
  ]
  const group = { id, name, ...(icon && { icon }) }
  return `Shared outcome
${lines.filter(Boolean).join(' ')}

T3 thread group
Before you start, put this thread in its group so I can find the sessions together. Call the T3 Code tool t3_thread_group once with exactly this input:
${JSON.stringify({ action: 'group', group })}
If you don't have that tool or it fails, carry on without it. Don't group, rename or message any other thread.`
}
