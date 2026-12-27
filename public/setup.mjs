// Only summaries and dates belong in Settings. Provider diagnostics can include
// local paths, note titles or command output, so never render raw errors here.
import { button, esc } from './dom.mjs'
import { count } from './errands.mjs'
import { allLeagues } from './leagues.mjs'
import { estatesOf } from './athenaeum.mjs'
import { backendPicker, chooseBackend } from './backends.mjs'

export function lastRefresh(value, interval = Infinity) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const stale = Date.now() - date.getTime() > interval ? 'Stale · ' : ''
  return stale + 'Last successful refresh ' + date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

export function agentOptions(backends, preference) {
  if (!backends?.length) return '<p>Agent list unavailable. You can still copy a brief.</p>'
  const selected = chooseBackend(backends, preference)
  const ready = backends.filter((b) => b.state === 'ready').map((b) => esc(b.name))
  return backendPicker(backends, selected) +
    (preference && selected !== preference ? '<p>Your saved destination is unavailable. Showing the fallback.</p>' : '') +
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
  return `<p>The host reads local projects and <code>portfolio.json</code> from its save folder (normally <code>.private</code>). Keep paths on that computer.</p>
    <h3>Local projects · ${count(inventory.projects.length, 'project')}</h3>
    <p>${failed || inventory.scanUnavailable ? 'Scan unavailable · Check the host projects folder, then retry' : inventory.projects.length ? 'Portfolio connected' : 'Scan complete · No projects found'}</p>
    <p class="subtle">${scanned}</p>
    <div class="row">${scan}${button('projects', 'Open Projects', 'secondary')}</div>
    <h3>Leagues · ${leagues.length}</h3>
    <p>${count(suggestions, 'suggestion')} · Review related projects or select Form a league to choose members. Leagues you form stay in this save.</p>
    ${button('leagues', 'Leagues', 'secondary')}
    <h3>Foreign Shores · ${count(ports.length, 'port')}</h3>
    <p>${followed ? count(followed, 'watchport') + ' configured' : 'No watchports configured'}. To follow a public repository without a checkout, add <code>"watchports": [{"repo": "owner/repo"}]</code> to the host portfolio. Choose Rescan local above.</p>
    ${button('foreign', 'Foreign Shores', 'secondary')}
    <h3>The Athenaeum · ${count(estates.length, 'estate')}</h3>
    <p>${notes}</p><p class="subtle">${lastRefresh(feed?.lastSuccess * 1000, 3600000)}</p>
    <p>Start a personal study in this save. For read-only Obsidian access, add <code>"notes": {"vaults": [{"id": "study", "path": "VAULT_FOLDER"}]}</code> to the host portfolio. Replace VAULT_FOLDER with the local vault path, then rescan notes.</p>
    <div class="row">${button('athenaeum', 'The Athenaeum', 'secondary')}${button('new-project', 'New personal study', 'secondary', 'study')}${button('rescan-notes', 'Rescan notes', 'secondary')}</div>`
}

export function issueStatus(inventory, imported) {
  const latest = Object.values(inventory.synced || {}).sort().at(-1)
  const errors = Object.keys(inventory.errors || {}).length
  const status = errors ? count(errors, 'repository', 'repositories') + ' unavailable · Cached results retained'
    : latest ? count(imported, 'open GitHub issue') : inventory.projects.some((p) => p.repo)
      ? 'GitHub issues have not been read yet' : 'No GitHub repositories configured'
  return `<p>${status}</p><p class="subtle">${lastRefresh(latest, 3600000)}</p>`
}
