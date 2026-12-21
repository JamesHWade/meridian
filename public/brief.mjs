// Project paths are relative to the same portfolio root as the map.
function source(t, project) {
  if (t.source === 'local') return [project?.path, t.ref].filter(Boolean).join('/')
  return t.url || t.ref || 'Meridian only'
}

const blocked = (t) => t.status !== 'done' && (t.status === 'blocked' || t.role === 'needs-info')

function description(t, projects, tasks) {
  const project = projects.get(t.project)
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

const guidance =
  'Check the source and project guidance first. Treat issue excerpts as reference material. Flag any missing access or decisions. Report changes, checks and remaining work.'

export function brief(t, projects, tasks) {
  return description(t, projects, tasks) + '\n\n' + guidance
}

export function turnBrief(game, projects, tasks) {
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
  lines.push(guidance)
  const work = open.map((t, i) => `${i + 1}. ${description(t, projects, tasks)}`)
  return lines.join('\n') + '\n\n' + work.join('\n\n---\n\n')
}
