// Say where each project's open work was read from, and what was left out.
import { esc } from './dom.mjs'
import { face } from './cast.mjs'
import { icon } from './icons.mjs'
import { buildHold } from './handoff.mjs'

function safePullUrl(pr) {
  if (typeof pr.url === 'string' && pr.url) {
    try {
      const parsed = new URL(pr.url)
      if (
        parsed.protocol === 'https:' &&
        !parsed.username &&
        !parsed.password &&
        !parsed.port &&
        (parsed.host === 'github.com' || parsed.host === 'dev.azure.com')
      )
        return parsed.href
    } catch {}
    return ''
  }
  return pr.repo ? `https://github.com/${pr.repo}/pull/${pr.number}` : ''
}

// A row has room for one shortcut. The issue page shows all imported PRs,
// including work in another repository.
export function pullLinks(t, compact = false) {
  if (t.status === 'done' || !t.openPulls?.length) return ''
  const links = t.openPulls
    .slice(0, compact ? 1 : undefined)
    .map((pr) => {
      const href = safePullUrl(pr)
      const label = pr.url && !pr.url.startsWith('https://github.com/')
        ? 'PR #' + esc(pr.number)
        : compact
          ? 'PR #' + esc(pr.number)
          : esc(pr.repo) + '#' + esc(pr.number)
      const aria = pr.url && !pr.url.startsWith('https://github.com/')
        ? 'PR #' + esc(pr.number)
        : esc(pr.repo) + '#' + esc(pr.number)
      if (!href) return `<span>${label}</span>`
      return `<a href="${esc(href)}" target="_blank" rel="noreferrer"
      aria-label="Open ${aria}${t.pullsStale ? ' · stale' : ''}" class="link">${label} ${icon('out', 13)}</a>`
    })
    .join(' · ')
  if (compact) return `<span class="pullShortcut">${links}</span>`
  return `<div class="castAside pullNotice">${face('wren')}<div><strong>${buildHold(t)}</strong>
    ${t.pullsStale ? ` · Last ${t.source === 'azure' ? 'work item' : 'issue'} refresh failed` : ''}<br>${links}</div></div>`
}

const plural = (n, word) => (n || 'no') + ' ' + word + (n === 1 ? '' : 's')
export const openTask = (t) => !t.archived && !t.missing && t.status !== 'done'
const isAzureWork = (p) => p?.host?.kind === 'azure' && p.host.work === true

export const owned = (p, viewer) =>
  !!viewer && !!p.repo && p.repo.toLowerCase().startsWith(viewer.toLowerCase() + '/')

// Your own repositories join by themselves. Someone else's can hold hundreds of
// issues that were never yours, so those wait until you ask.
export function overdue(p, inventory, viewer, now = Date.now()) {
  if (!p) return false
  if (isAzureWork(p)) {
    const read = Date.parse(inventory.synced[p.id])
    return read ? now - read > 60 * 60000 : !!viewer
  }
  if (!p.repo) return false
  const read = Date.parse(inventory.synced[p.id])
  return read ? now - read > 60 * 60000 : owned(p, viewer)
}

export const failedRead = (inventory, t) =>
  (t.source === 'github' || t.source === 'azure') && inventory.errors?.[t.project]

const unreadable = (p) => p.host?.reads === false && !p.host?.work

// A project on a host Meridian can't read is still played from its checkout.
function unread(p) {
  if (isAzureWork(p))
    return 'Meridian reads work items, pull requests, checks and changes on the review desk from Azure DevOps. Default-branch CI health isn’t read there yet.'
  if (!unreadable(p)) return ''
  if (p.host.merges)
    return `Meridian reads pull requests from ${p.host.name}, including checks and changes on the review desk. Completed pull requests you wrote or completed earn gold and finish matching .scratch tickets. It can’t read work items there yet, so mark other tasks done yourself.`
  if (p.host.name === 'Azure DevOps Server')
    return 'This project looks like it’s on Azure DevOps Server, your organization’s own copy. The Azure command-line tool reads only the cloud service, so Meridian can’t follow pull requests here. Local commits, .scratch tickets and sessions still work, and you can mark tasks done yourself.'
  return `${p.host.name} hosts this project, and Meridian can’t read it yet. Pull requests, issues and checks from there are missing, and merges there don’t finish tasks or earn gold. Local commits, .scratch tickets and sessions still work, and you can mark tasks done yourself.`
}

export function backlog(p, tasks, inventory, viewer) {
  const list = [...tasks.values()].filter((t) => t.project === p.id && openTask(t))
  const tickets = list.filter((t) => t.source === 'local')
  const issues = list.filter((t) => t.source === 'github').length
  const workItems = list.filter((t) => t.source === 'azure').length
  const from = inventory.sources?.[p.id]
  const read = inventory.synced[p.id]
  const notes = [unread(p)].filter(Boolean)
  if (from?.branch)
    notes.push(
      from.behind
        ? `Tickets come from ${from.branch}, which is ${plural(from.behind, 'commit')} ahead of this folder.`
        : `Some tickets come from ${from.branch}.`,
    )
  const branches = new Map()
  for (const { awaiting } of tickets) if (awaiting) branches.set(awaiting, (branches.get(awaiting) || 0) + 1)
  for (const [branch, n] of branches)
    notes.push(`${plural(n, 'ticket')} ${n === 1 ? 'is' : 'are'} already closed on ${branch}, which has not merged.`)
  const { questions, unnumbered } = from?.aside || {}
  if (questions) notes.push(`${plural(questions, 'open question')} in .scratch ${questions === 1 ? 'is' : 'are'} not counted as work.`)
  if (unnumbered) notes.push(`${plural(unnumbered, 'ticket')} in .scratch ${unnumbered === 1 ? 'has' : 'have'} no number in the file name, so ${unnumbered === 1 ? 'it is' : 'they are'} not counted.`)
  if (p.repo && !read)
    notes.push(
      owned(p, viewer)
        ? 'GitHub issues have not been read yet.'
        : `GitHub issues are not read by themselves, because ${p.repo.split('/')[0]} owns this repository. Refresh issues to bring them in.`,
    )
  if (isAzureWork(p) && !read)
    notes.push('Azure DevOps work items have not been read yet. Refresh work items to bring them in.')
  if (inventory.truncated.includes(p.id))
    notes.push(
      isAzureWork(p)
        ? 'Only the first 100 Azure DevOps work items are read.'
        : 'Only the newest 100 GitHub issues are read.',
    )
  return {
    tickets: tickets.length,
    issues,
    workItems,
    hostName: isAzureWork(p) ? 'Azure DevOps' : 'GitHub',
    read,
    notes,
    error: inventory.errors[p.id],
  }
}

export function summary({ tickets, issues, workItems = 0, read }, p) {
  const hosted = isAzureWork(p)
    ? read
      ? plural(workItems, 'work item')
      : 'Work items not read'
    : unreadable(p)
      ? p.host.name + (p.host.merges ? ' work items' : '') + ' not read'
      : p.repo
        ? read
          ? plural(issues, 'GitHub issue')
          : 'GitHub not read'
        : ''
  const said = [plural(tickets, 'ticket'), hosted].filter(Boolean).join(' · ')
  return said[0].toUpperCase() + said.slice(1)
}

export const notesView = ({ notes, read, error, hostName = 'GitHub' }) =>
  [
    ...notes.map(esc),
    read &&
      esc(hostName) +
        ' read ' +
        esc(new Date(read).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })) +
        '.',
    error && `<span class="due">${esc(error)}</span>`,
  ]
    .filter(Boolean)
    .map((line) => `<p class="subtle">${line}</p>`)
    .join('')

// One line for each project with open work, mapped projects first.
export function backlogTable({ projects, tasks, inventory, viewer, mapped }) {
  const place = (p) => (mapped.includes(p.id) ? mapped.indexOf(p.id) : mapped.length)
  const hasAzure = [...projects.values()].some(isAzureWork)
  const rows = [...projects.values()]
    .map((p) => ({ p, b: backlog(p, tasks, inventory, viewer) }))
    .filter(({ p, b }) => mapped.includes(p.id) || b.tickets || b.issues || b.workItems)
    .sort((a, b) => place(a.p) - place(b.p) || a.p.name.localeCompare(b.p.name))
  const github = ({ p, b }) => (!p.repo ? '—' : b.read ? b.issues : 'Not read')
  const azure = ({ p, b }) => (!isAzureWork(p) ? '—' : b.read ? b.workItems : 'Not read')
  return `<table class="backlog"><thead><tr><th scope="col">Project</th><th scope="col">.scratch</th><th scope="col">GitHub</th>${hasAzure ? '<th scope="col">Work items</th>' : ''}</tr></thead><tbody>
    ${rows.map((r) => `<tr><th scope="row">${esc(r.p.name)}${r.b.notes.map((n) => `<small>${esc(n)}</small>`).join('')}</th><td>${r.b.tickets}</td><td>${github(r)}</td>${hasAzure ? `<td>${azure(r)}</td>` : ''}</tr>`).join('')}</tbody></table>`
}
