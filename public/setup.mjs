// Only summaries and dates belong in Settings. Provider diagnostics can include
// local paths, note titles or command output, so never render raw errors here.
import { button, esc } from './dom.mjs'
import { count, momentOf } from './say.mjs'
import { allLeagues } from './leagues.mjs'
import { estatesOf } from './athenaeum.mjs'
import { backendPicker, chooseBackend, unavailableGuide } from './backends.mjs'

export function lastRefresh(value, interval = Infinity) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const stale = Date.now() - date.getTime() > interval ? 'Stale · ' : ''
  return stale + 'Last successful refresh ' + momentOf(date)
}

// The Chronicle says when it last checked, so it only repeats an older answer
// when that check is late or came back empty.
export function staleRefresh(value, interval, failing = false) {
  const note = lastRefresh(value, interval)
  return failing || note.startsWith('Stale') ? note : ''
}

export function agentOptions(backends, preference) {
  if (!backends?.length) return '<p>Agent list unavailable. You can still copy a brief.</p>'
  const selected = chooseBackend(backends, preference)
  const chosen = backends.find((b) => b.id === selected)
  const ready = backends.filter((b) => b.state === 'ready').map((b) => esc(b.name))
  let notice = ''
  if (chosen && (chosen.state === 'missing' || chosen.state === 'signed_out')) {
    const guide = unavailableGuide(chosen)
    const cmd = guide.command ? ` <code>${esc(guide.command)}</code>` : ''
    notice = `<p class="subtle">${esc(guide.title)}. ${esc(guide.text)}${cmd}</p>`
  }
  return backendPicker(backends, selected) +
    (preference && selected !== preference ? '<p>Your saved destination is unavailable. Showing the fallback.</p>' : '') +
    notice +
    `<p class="subtle">Available now · ${ready.join(', ') || 'None'}</p>`
}

export function projectsSetup(game, inventory, { ports = [], feed, failed, busy, suggestions = 0 }) {
  const leagues = allLeagues(game, inventory.portfolio)
  const estates = estatesOf(game, feed)
  const followed = inventory.portfolio?.watchports?.length || 0
  const notes = !feed || feed.errors?.length ? 'Vault unavailable or incomplete'
    : !feed.providers?.includes('obsidian') ? 'No vault configured'
    : feed.estates.length ? 'Vault connected' : 'Vault scanned · No estates found'
  const scanned = lastRefresh(inventory.scannedAt, 5 * 60000)
  const scan = busy ? 'Refreshing projects…' : button('rescan', 'Rescan local', 'secondary')
  return `<h3>Local projects · ${count(inventory.projects.length, 'project')}</h3>
    <p>${failed || inventory.scanUnavailable ? 'Scan unavailable · Check the host projects folder, then retry' : inventory.projects.length ? 'Portfolio connected' : 'Scan complete · No projects found'}</p>
    <p class="subtle">${scanned}</p>
    <div class="row">${scan}${button('projects', 'Open Projects', 'secondary')}</div>
    <h3>Leagues · ${leagues.length}</h3>
    <p>${count(suggestions, 'suggestion')} · Review related projects or select Form a league to choose members. Leagues you form stay in this save.</p>
    ${button('leagues', 'Leagues', 'secondary')}
    <h3>Foreign Shores · ${count(ports.length, 'port')}</h3>
    <p>${followed ? count(followed, 'watchport') + ' configured' : 'No watchports configured'}. Follow a public GitHub repository without a local copy.</p>
    <div class="row">${button('connections', followed ? 'Manage watchports' : 'Add watchport', 'gold', 'watchport')}${button('foreign', 'Foreign Shores', 'secondary')}</div>
    <h3>The Athenaeum · ${count(estates.length, 'estate')}</h3>
    <p>${notes}</p><p class="subtle">${lastRefresh(feed?.lastSuccess * 1000, 3600000)}</p>
    <p>Read an Obsidian vault or start a personal study in this save.</p>
    <div class="row">${button('connections', feed?.providers?.includes('obsidian') ? 'Manage vaults' : 'Connect a vault', 'gold', 'vault')}${button('athenaeum', 'The Athenaeum', 'secondary')}${button('new-project', 'New personal study', 'secondary', 'study')}${button('rescan-notes', 'Rescan notes', 'secondary')}</div>`
}

export function issueStatus(inventory, imported, azureImported = 0) {
  const latest = Object.values(inventory.synced || {}).sort().at(-1)
  const errors = Object.keys(inventory.errors || {}).length
  const hasGithub = inventory.projects.some((p) => p.repo)
  const hasAzure = inventory.projects.some((p) => p.host?.kind === 'azure' && p.host?.work)
  if (!hasAzure) {
    const status = errors
      ? count(errors, 'repository', 'repositories') + ' unavailable · Cached results retained'
      : latest
        ? count(imported, 'open GitHub issue')
        : hasGithub
          ? 'GitHub issues have not been read yet'
          : 'No GitHub repositories configured'
    return `<p>${status}</p><p class="subtle">${lastRefresh(latest, 3600000)}</p>`
  }
  const parts = []
  if (hasGithub) parts.push(count(imported, 'open GitHub issue'))
  parts.push(count(azureImported, 'open Azure DevOps work item'))
  const status = errors
    ? count(errors, 'repository', 'repositories') + ' unavailable · Cached results retained'
    : latest
      ? parts.join(' · ')
      : 'Work items have not been read yet'
  return `<p>${status}</p><p class="subtle">${lastRefresh(latest, 3600000)}</p>`
}
