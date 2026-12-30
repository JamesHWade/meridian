// Azure DevOps work item UI helpers: URL validation, ask-once city picker,
// and the separate unassigned team work items view.

import { button, empty, esc, option } from './dom.mjs'
import { leaves, shortDate } from './say.mjs'
import { icon as i } from './icons.mjs'
import { today } from './calendar.mjs'

const AZURE_WI_ID = /^ado:[a-z0-9-]+#\d+$/i
const AZURE_SCOPE = /^[a-z0-9-]+\/[0-9a-f-]{36}$/i
const AZURE_GUID = /^[0-9a-f-]{36}$/i

export function azureUrl(url) {
  if (typeof url !== 'string' || !url) return ''
  try {
    const parsed = new URL(url)
    if (
      parsed.protocol === 'https:' &&
      parsed.host === 'dev.azure.com' &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port
    ) {
      return parsed.href
    }
  } catch {}
  return ''
}

export function azurePrUrl(project, number) {
  if (!Number.isSafeInteger(number) || number < 1) return ''
  const key = project?.host?.key
  if (typeof key !== 'string' || !key.startsWith('dev.azure.com/')) return ''
  const parts = key.split('/')
  if (parts.length !== 4) return ''
  const [, org, area, repo] = parts
  return azureUrl(`https://dev.azure.com/${org}/${area}/_git/${repo}/pullrequest/${number}`)
}

export const hasAzureWork = (inventory) =>
  !!inventory?.projects?.some((p) => p.host?.kind === 'azure' && p.host?.work === true)

export function azureProjectIds(inventory) {
  return (inventory?.projects || [])
    .filter((p) => p.host?.kind === 'azure' && p.host?.work === true)
    .map((p) => p.id)
}

export function azureSiblingCities(task, projects) {
  if (task?.source !== 'azure') return []
  const current = projects.get(task.project)
  const key = current?.host?.key
  if (typeof key !== 'string' || !key.startsWith('dev.azure.com/')) return []
  const prefix = key.split('/').slice(0, 3).join('/').toLowerCase() + '/'
  return [...projects.values()]
    .filter((p) => typeof p.host?.key === 'string' && p.host.key.toLowerCase().startsWith(prefix))
    .map((p) => p.id)
    .sort()
}

export function unresolvedAmbiguous(inventory, game, projects, cityId = '') {
  const saved = game?.azure?.cities || {}
  return (inventory?.azure?.ambiguous || []).filter((item) => {
    if (!item?.id) return false
    const chosen = saved[item.id.toLowerCase()] || saved[item.id]
    if (chosen && projects.has(chosen)) return false
    const cands = (item.candidates || []).filter((pid) => projects.has(pid))
    if (!cands.length) return false
    return !cityId || cands.includes(cityId)
  })
}

export function chooseCity(game, workItemId, projectId) {
  if (
    typeof workItemId !== 'string' ||
    !AZURE_WI_ID.test(workItemId) ||
    typeof projectId !== 'string' ||
    !projectId.trim()
  ) {
    return false
  }
  game.azure ||= {}
  game.azure.cities ||= {}
  game.azure.cities[workItemId.toLowerCase()] = projectId.trim()
  return true
}

export function setTeamChoices(game, scopes, selectedPairs) {
  const next = { ...(game.azure?.teams || {}) }
  for (const scope of scopes) {
    if (typeof scope === 'string' && AZURE_SCOPE.test(scope)) {
      delete next[scope.toLowerCase()]
    }
  }
  for (const raw of selectedPairs || []) {
    if (typeof raw !== 'string') continue
    const cut = raw.lastIndexOf('|')
    if (cut < 0) continue
    const scope = raw.slice(0, cut).toLowerCase()
    const tid = raw.slice(cut + 1).toLowerCase()
    if (!AZURE_SCOPE.test(scope) || !AZURE_GUID.test(tid)) continue
    const list = (next[scope] ||= [])
    if (!list.includes(tid)) list.push(tid)
  }
  game.azure ||= {}
  if (Object.keys(next).length) game.azure.teams = next
  else delete game.azure.teams
  if (!game.azure.teams && !game.azure.cities) delete game.azure
  return true
}

export function selectedTeamIds(game, scope) {
  const ids = game?.azure?.teams?.[String(scope || '').toLowerCase()] || []
  return new Set(ids.map((x) => String(x).toLowerCase()))
}

const metaChips = (item) => {
  const parts = []
  if (item.completed) parts.push('Completed')
  if (item.workItemType) parts.push(esc(item.workItemType))
  if (item.sourceState && (!item.completed || item.sourceState.toLowerCase() !== 'completed')) {
    parts.push(esc(item.sourceState))
  }
  if (item.sourcePriority) parts.push('P' + esc(item.sourcePriority))
  if (item.due) {
    const cls = item.due <= today() ? ' class="due"' : ''
    parts.push(`<span${cls}>Due ${esc(shortDate(item.due))}</span>`)
  }
  if (item.checklist?.length) {
    const n = item.checklist.length
    parts.push(`${n} acceptance ${n === 1 ? 'check' : 'checks'}`)
  }
  return parts.join(' · ')
}

export function ambiguousBanner(items, projects, projectLabel) {
  if (!items.length) return ''
  const rows = items
    .map((item) => {
      const cands = (item.candidates || []).filter((pid) => projects.has(pid))
      const href = azureUrl(item.url)
      const link = href
        ? `<a class="link" href="${esc(href)}" target="_blank" rel="noreferrer">Work item ${esc(item.ref || '')}${leaves(13)}</a>`
        : esc(item.ref || '')
      const options = cands.map((pid) => option(pid, projectLabel(pid))).join('')
      return `<div class="azureCityRow">
        <div class="azureCityInfo">
          <strong>${esc(item.title)}</strong>
          <small>${link}${metaChips(item) ? ' · ' + metaChips(item) : ''}</small>
        </div>
        <form class="azureCityForm" data-form="azure-city" data-id="${esc(item.id)}">
          <label class="azureSelectWrap"><span>City</span><select name="city" required aria-label="City for ${esc(item.title)}">${options}</select></label>
          <button class="gold small" type="submit">Assign city</button>
        </form>
      </div>`
    })
    .join('')
  return `<section class="azureBanner" aria-label="Work items waiting for a city">
    <div class="azureBannerHead">
      <strong>Work items waiting for a city · ${items.length}</strong>
      <p class="subtle">These Azure DevOps work items belong to a project with multiple repositories and have no linked pull request or branch yet. Choose a city once and Meridian remembers it.</p>
    </div>
    ${rows}
  </section>`
}

export function teamWorkPanel({ inventory, game, projects, projectLabel, busy = false }) {
  const teams = inventory?.azure?.teams || []
  const unassigned = inventory?.azure?.unassigned || []
  const savedCities = game?.azure?.cities || {}
  const byScope = new Map()
  for (const team of teams) {
    if (!team?.scope || !team.id) continue
    const group = byScope.get(team.scope) || {
      scope: team.scope,
      areaName: team.areaName || team.scope,
      org: team.org || '',
      teams: [],
    }
    group.teams.push(team)
    byScope.set(team.scope, group)
  }

  const chosenCount = Object.values(game?.azure?.teams || {}).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0,
  )

  const teamSection = byScope.size
    ? `<form class="azureTeamForm" data-form="azure-teams">
        ${[...byScope.values()]
          .map((group) => {
            const picked = selectedTeamIds(game, group.scope)
            return `<fieldset class="azureTeamGroup">
              <legend>${esc(group.areaName)}${group.org ? ` <span class="subtle">· ${esc(group.org)}</span>` : ''}</legend>
              <div class="azureTeamChecks">
                ${group.teams
                  .map(
                    (team) => `<label class="azureTeamCheck">
                      <input type="checkbox" name="team" value="${esc(group.scope + '|' + team.id)}" ${picked.has(team.id.toLowerCase()) ? 'checked' : ''}>
                      <span>${esc(team.name)}</span>
                    </label>`,
                  )
                  .join('')}
              </div>
            </fieldset>`
          })
          .join('')}
        <div class="row">
          <button class="gold" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Refreshing…' : 'Save teams & refresh'}</button>
          ${button('sync-azure', i('repeat', 16) + (busy ? 'Refreshing…' : 'Refresh work items'), 'secondary', '', '', busy ? 'disabled' : '')}
        </div>
      </form>`
    : `<div class="azureEmptyTeams">
        <p>Refresh your Azure DevOps projects first so Meridian can read their teams.</p>
        ${button('sync-azure', i('repeat', 16) + (busy ? 'Refreshing…' : 'Refresh work items'), 'gold', '', '', busy ? 'disabled' : '')}
      </div>`

  const rows = unassigned
    .map((item) => {
      const href = azureUrl(item.url)
      const planned = game?.plan?.includes(item.id)
      const copied = !!game?.copies?.[item.id]
      const savedCity = savedCities[item.id.toLowerCase()] || savedCities[item.id] || ''
      const resolvedCity =
        (savedCity && projects.has(savedCity) ? savedCity : '') ||
        (item.project && projects.has(item.project) ? item.project : '')
      const cands = (item.candidates || []).filter((pid) => projects.has(pid))
      const openLink = href
        ? `<a class="btn text" href="${esc(href)}" target="_blank" rel="noreferrer">Open in Azure DevOps${leaves(14)}</a>`
        : ''

      let actionHtml = ''
      if (planned) {
        actionHtml = `<span class="chip">In this turn</span>${button('task', 'Open task', 'secondary small', item.id)}`
      } else if (copied && resolvedCity) {
        actionHtml = `${button('plan', i('plus', 15) + 'Add to turn', 'gold small', item.id)}${button('task', 'Open task', 'secondary small', item.id)}`
      } else if (resolvedCity) {
        actionHtml = `<form class="azureUnassignedForm" data-form="azure-add-unassigned" data-id="${esc(item.id)}">
          <input type="hidden" name="city" value="${esc(resolvedCity)}">
          <span class="subtle">${esc(projectLabel(resolvedCity))}</span>
          <button class="gold small" type="submit">${i('plus', 15)}Add to turn</button>
        </form>`
      } else if (cands.length) {
        const opts = cands.map((pid) => option(pid, projectLabel(pid))).join('')
        actionHtml = `<form class="azureUnassignedForm" data-form="azure-add-unassigned" data-id="${esc(item.id)}">
          <label class="azureSelectWrap"><span>City</span><select name="city" required aria-label="City for ${esc(item.title)}">${opts}</select></label>
          <button class="gold small" type="submit">${i('plus', 15)}Add to turn</button>
        </form>`
      }

      const checks = (item.checklist || []).slice(0, 3)
      return `<article class="azureUnassignedRow">
        <div class="azureUnassignedBody">
          <strong>${esc(item.title)}</strong>
          <small>${esc(item.teamName || 'Team')} · Work item ${esc(item.ref || '')}${metaChips(item) ? ' · ' + metaChips(item) : ''}</small>
          ${item.notes ? `<p class="subtle azureExcerpt">${esc(item.notes)}</p>` : ''}
          ${
            checks.length
              ? `<ul class="azureChecks">${checks.map((c) => `<li>${esc(c.text)}</li>`).join('')}${item.checklist.length > 3 ? `<li class="subtle">and ${item.checklist.length - 3} more</li>` : ''}</ul>`
              : ''
          }
        </div>
        <div class="azureUnassignedActions">
          ${actionHtml}
          ${openLink}
        </div>
      </article>`
    })
    .join('')

  const listBody = !chosenCount
    ? empty('Choose one or more teams above to view their unassigned work items.')
    : rows || empty('No open unassigned work items found in your chosen teams.')

  return [
    'Team work items',
    `<p class="subtle">Read-only view of unassigned Azure DevOps work items from teams you choose. Adding one to your day keeps it in Meridian only — it never assigns or edits the work item in Azure DevOps. Use <strong>Open in Azure DevOps</strong> to assign it there.</p>
    <section class="azureTeamBox" aria-label="Choose Azure DevOps teams">
      <h3>Choose teams</h3>
      ${teamSection}
    </section>
    <section class="azureUnassigned" aria-label="Unassigned team work items">
      <h3>Unassigned work items · ${unassigned.length}</h3>
      ${listBody}
    </section>`,
    'wide',
    `${chosenCount} ${chosenCount === 1 ? 'team' : 'teams'} chosen · ${unassigned.length} unassigned`,
  ]
}
