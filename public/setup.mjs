// Only summaries and dates belong in Settings. Provider diagnostics can include
// local paths, note titles or command output, so never render raw errors here.
import { button, esc } from './dom.mjs'
import { icon as i } from './icons.mjs'
import { allRevealed } from './reveal.mjs'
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

// One preference to a row: what it is, what it does and how it is set.
const about = (name, does) => `<span><strong>${name}</strong><small>${does}</small></span>`
const toggle = (act, name, does, on, disabled = false) =>
  button(act, about(name, does) + `<b aria-hidden="true">${on ? 'On' : 'Off'}</b><i class="knob" aria-hidden="true"></i>`,
    'pref', '', '', `role="switch" aria-checked="${on}"${disabled ? ' disabled' : ''}`)

export function gameSetup(game) {
  const quiet = !game.sound
  const cozy = game.peril === 'cozy'
  const shown = allRevealed(game)
  const peril = (id, name, on) => button('peril', name, on ? 'gold' : 'secondary', id, '', `aria-pressed="${on}"`)
  return `<p>These preferences travel with your local save.</p>
    <h3>Sound</h3>
    <div class="prefs">
      ${toggle('sound', 'All sound', quiet ? 'Turn this on to hear music and ambience.' : 'Everything you hear in the game.', !quiet)}
      ${toggle('music', 'Music', 'A gentle soundtrack for each region and season.', game.music !== false, quiet)}
      ${toggle('ambience', 'Ambience', 'A light breeze and the sounds of the harbor.', game.ambience !== false, quiet)}
    </div>
    <h3>How it plays</h3>
    <div class="prefs">
      ${toggle('chatter', 'Chatter', 'The council speaks up on its own. Turn it off and they speak only when spoken to.', game.chatter !== false)}
      <div class="pref">${about('Peril', cozy
        ? 'Raids and sieges still show and still pay bounties, but never cut tribute.'
        : 'Raids and sieges pause a city’s tribute until you defend it.')}
        <div class="choice" role="group" aria-label="Peril">${peril('standard', 'Standard', !cozy)}${peril('cozy', 'Cozy', cozy)}</div></div>
      <div class="pref">${about('Show everything', shown
        ? 'Every destination and map control is visible.'
        : 'New parts of the game appear as they become useful. This shows them all now.')}
        ${button('reveal-all', i('eye', 16) + (shown ? 'Everything shown' : 'Show everything'), 'secondary', '', '', shown ? 'disabled' : '')}</div>
    </div>`
}

const hasVault = (feed) => !!feed?.providers?.includes('obsidian')
const vaultStatus = (feed) =>
  !feed || feed.errors?.length ? 'Vault unavailable or incomplete'
    : !hasVault(feed) ? 'No vault configured'
    : feed.estates.length ? 'Vault connected' : 'Vault scanned · No estates found'
const worksInAzure = (inventory) => inventory.projects.some((p) => p.host?.kind === 'azure' && p.host?.work)
const scanFailed = (inventory, failed) => failed || inventory.scanUnavailable

// What Meridian reads. When it last looked belongs to the checks.
export function projectsSetup(game, inventory, { ports = [], feed, failed, busy, suggestions = 0 }) {
  const leagues = allLeagues(game, inventory.portfolio)
  const estates = estatesOf(game, feed)
  const followed = inventory.portfolio?.watchports?.length || 0
  const found = inventory.projects.length
  const unread = scanFailed(inventory, failed)
  // With nothing to open yet, scanning again is the next step.
  const scan = found && !unread ? '' : busy ? 'Refreshing projects…' : button('rescan', 'Rescan local', 'secondary')
  return `<h3>Local projects · ${count(found, 'project')}</h3>
    <p>${unread ? 'Scan unavailable · Check the host projects folder, then retry' : found ? 'Portfolio connected' : 'Scan complete · No projects found'}</p>
    <div class="row">${scan}${button('projects', 'Open Projects', 'secondary')}${button('settings-section', 'Check for changes', 'text', 'refresh')}</div>
    ${worksInAzure(inventory) ? `<h3>Azure DevOps teams</h3>
    <p>Work items assigned to you are already tasks. Choose teams to see their unassigned ones too. Nothing changes in Azure DevOps.</p>
    ${button('azure-teams', 'Team work items', 'secondary')}` : ''}
    <h3>Leagues · ${leagues.length}</h3>
    <p>${count(suggestions, 'suggestion')} · Review related projects or select Form a league to choose members. Leagues you form stay in this save.</p>
    ${button('leagues', 'Leagues', 'secondary')}
    <h3>Foreign Shores · ${count(ports.length, 'port')}</h3>
    <p>${followed ? count(followed, 'watchport') + ' configured' : 'No watchports configured'}. Follow a public GitHub repository without a local copy.</p>
    <div class="row">${button('connections', followed ? 'Manage watchports' : 'Add watchport', 'gold', 'watchport')}${button('foreign', 'Foreign Shores', 'secondary')}</div>
    <h3>The Athenaeum · ${count(estates.length, 'estate')}</h3>
    <p>${vaultStatus(feed)}. Read an Obsidian vault or start a personal study in this save.</p>
    <div class="row">${button('connections', hasVault(feed) ? 'Manage vaults' : 'Connect a vault', 'gold', 'vault')}${button('athenaeum', 'The Athenaeum', 'secondary')}${button('new-project', 'New personal study', 'secondary', 'study')}</div>`
}

// When Meridian last looked at each source, and one button to look again.
export function checksSetup(inventory, { watchHtml = '', stageHtml = '', sources = '', feed, failed, busy, projectName = (id) => id }) {
  const from = (source) => inventory.tasks.filter((t) => t.source === source).length
  const github = from('github')
  const azure = from('azure')
  const hasAzure = worksInAzure(inventory)
  const vault = !feed || feed.errors?.length || hasVault(feed)
  const check = (icon, title, status, act, label) =>
    `<div class="watchBox"><h3>${i(icon, 17)} ${title}</h3><div class="subtle">${status}</div>
      <div class="row">${button(act, busy ? 'Refreshing…' : label, 'small', '', '', busy ? 'disabled' : '')}</div></div>`
  return `<p>Meridian checks these by itself, and only reads. Use a button to look again now.</p>
    <div class="checks">
    ${watchHtml}
    ${check('tasks', 'Open work', issueStatus(inventory, github, azure) +
      (inventory.truncated.length ? `<p>Latest 100 only · ${esc(inventory.truncated.map(projectName).join(', '))}</p>` : ''),
      'sync-all', hasAzure ? 'Refresh mapped work' : 'Refresh mapped issues')}
    ${check('map', 'Local projects', `<p>${scanFailed(inventory, failed)
      ? 'Scan unavailable · Check the host projects folder, then retry'
      : `${count(inventory.tasks.length - github - azure, 'open ticket')} in .scratch folders, from ${count(inventory.projects.length, 'local project')}`}</p>
      <p>${lastRefresh(inventory.scannedAt, 5 * 60000)}</p>`, 'rescan', 'Rescan local')}
    ${stageHtml}
    ${vault ? check('book', 'Notes', `<p>${vaultStatus(feed)}</p><p>${lastRefresh(feed?.lastSuccess * 1000, 3600000)}</p>`, 'rescan-notes', 'Rescan notes') : ''}
    </div>
    ${sources ? `<details class="extras" data-fold="sources"><summary>Open work by project</summary>${sources}</details>` : ''}
    <details class="extras" data-fold="checked"><summary>What gets checked, and how often?</summary>
    <p><strong>Finished work.</strong> Meridian checks GitHub every five minutes while the launcher runs. A merged PR you authored or merged and each issue you close earn one reward apiece. The first check covers 24 hours. Projects on Azure DevOps are checked at the same time through the Azure command-line tool: completed pull requests you wrote or completed and completed work items earn rewards, without paying twice when a merged pull request already paid for a linked work item. The watch only reads.</p>
    <p><strong>Open work.</strong> Open GitHub issues for mapped projects you own${hasAzure ? ' and Azure DevOps work items' : ''} refresh about once an hour, up to the first 100 for each.</p>
    <p><strong>Local projects.</strong> Meridian reads .scratch every two minutes while it is in view. It uses the newest copy it finds in your folder or on the shared branch from your last fetch. To find errands, it runs read-only Git commands in your checkouts when you open the game, return to its window and every two minutes while it is in view. It never fetches, so it only knows what your last fetch or pull saw. It also reads each project’s roadmap. Copied briefs can include file names, branch names and lines from the roadmap.</p>
    <p><strong>World stage and defenses.</strong> Signals check Dependabot alerts, CI status, stale PRs and issues, local lockfiles via OSV.dev, and (for public repositories only) CRAN/PyPI/npm/crates.io stats. Private repository names are never sent to public registries. Configure optional blog RSS feeds, Bluesky, Mastodon or ORCID/DOIs under <code>"outreach"</code> in <code>.private/portfolio.json</code>.</p>
    </details>`
}

export function issueStatus(inventory, imported, azureImported = 0) {
  const latest = Object.values(inventory.synced || {}).sort().at(-1)
  const errors = Object.keys(inventory.errors || {}).length
  const hasGithub = inventory.projects.some((p) => p.repo)
  const hasAzure = worksInAzure(inventory)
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
