import { agentPolicy, repoGuidance } from './cleanup.mjs'
import { evidence, kinds } from './errands.mjs'

// Project paths are relative to the same portfolio root as the map.
function source(t, project) {
  if (t.source === 'local') return [project?.path, t.ref].filter(Boolean).join('/')
  return t.url || t.ref || 'Meridian only'
}

const blocked = (t) => t.status !== 'done' && (t.status === 'blocked' || t.role === 'needs-info')

// An errand hands over what the survey saw, so nobody has to find it again.
function errand(t, project, city) {
  const seen = evidence(t.kind, city)
  return [
    `${project?.name || t.project} · ${t.title}`,
    project?.path && 'Project: ' + project.path,
    city?.branch && 'Branch: ' + city.branch,
    'Source: local Git survey',
    seen.length && 'Seen:\n' + seen.map((line) => '- ' + line).join('\n'),
    'Done when: ' + t.clears,
    kinds[t.kind]?.advice && 'Approach: ' + kinds[t.kind].advice,
  ]
    .filter(Boolean)
    .join('\n')
}

function description(t, projects, tasks, survey) {
  const project = projects.get(t.project)
  if (t.source === 'errand') return errand(t, project, survey?.cities?.[t.project])
  const lines = []
  if (blocked(t)) {
    lines.push(
      t.role === 'needs-info'
        ? 'BLOCKED — information is missing'
        : 'BLOCKED — check prerequisites before implementation',
    )
  }
  lines.push(`${project?.name || t.project} · ${t.title}`)
  if (project?.path) lines.push('Project: ' + project.path)
  const kind = t.source === 'github' ? 'GitHub' : t.source === 'local' ? 'Tracker' : 'Source'
  lines.push(kind + ': ' + source(t, project))
  lines.push(
    [
      'Status: ' + t.status,
      t.role && 'Triage: ' + t.role,
      t.priority && 'Priority: ' + t.priority,
      t.due && 'Due: ' + t.due,
    ]
      .filter(Boolean)
      .join(' · '),
  )
  if (t.missing) lines.push('Saved copy in Meridian. The current import no longer includes this task.')
  if (t.waiting?.length) lines.push('Prerequisites:')
  for (const id of t.waiting || []) {
    const dep = tasks.get(id)
    if (!dep) {
      lines.push(`- ${id} (missing from this import)`)
      continue
    }
    const p = projects.get(dep.project)
    const owner =
      dep.project === t.project ? '' : (p?.name || dep.project) + (p?.path ? ` (${p.path})` : '') + ': '
    lines.push(`- ${owner}${dep.title} — ${source(dep, p)}`)
  }
  const section = (name, body) => {
    if (body) lines.push(name + ':\n  ' + body.replaceAll('\n', '\n  '))
  }
  section('Requirements', t.requires)
  section(t.source === 'github' ? 'Notes (GitHub excerpt)' : 'Notes', t.notes)
  section('Meridian notes (local-only)', t.memo)
  if (t.checklist?.length) lines.push('Acceptance:')
  for (const c of t.checklist || []) lines.push(`- [${c.done ? 'x' : ' '}] ${c.text}`)
  if (t.unlocks?.length) {
    lines.push('Unblocks:')
    for (const id of t.unlocks) {
      const dep = tasks.get(id)
      if (dep) lines.push(`- ${projects.get(dep.project)?.name || dep.project} · ${dep.title}`)
    }
  }
  return lines.join('\n')
}

// A turn can span projects. Include each relevant profile once.
function promptGuidance(items, projects) {
  const checkouts = items
    .filter((t) => t.source !== 'errand' && !t.archived && !t.missing && t.status !== 'done' && !blocked(t))
    .map((t) => projects.get(t.project))
    .filter((project) => project?.path)
  if (!checkouts.length) return agentPolicy
  const stacks = checkouts.flatMap((project) => project.stacks || [])
  return agentPolicy + '\n\n' + repoGuidance({ stacks })
}

export function brief(t, projects, tasks, survey) {
  return description(t, projects, tasks, survey) + '\n\n' + promptGuidance([t], projects)
}

export function turnBrief(game, projects, tasks, survey) {
  const open = game.plan
    .map((id) => tasks.get(id))
    .filter((t) => t && t.status !== 'done' && !t.archived)
  if (!open.length) return 'No open tasks in this turn.'
  const n = open.filter(blocked).length
  const lines = [`Turn handoff · ${open.length} open task${open.length === 1 ? '' : 's'}`]
  if (n)
    lines.push(
      `${n} ${n === 1 ? 'task is' : 'tasks are'} blocked in this handoff. Leave blocked work on hold.`,
    )
  const work = open.map((t, i) => `${i + 1}. ${description(t, projects, tasks, survey)}`)
  return (
    lines.join('\n') +
    '\n\n' +
    work.join('\n\n---\n\n') +
    '\n\n' +
    promptGuidance(open, projects)
  )
}
