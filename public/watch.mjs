// Say which hosts the activity watch follows, and which are not answering.
const list = new Intl.ListFormat('en', { type: 'conjunction' })
const named = (hosts) => list.format(hosts.map((h) => h.name)) || 'GitHub'
const failing = (watch) => (watch.hosts || []).filter((h) => h.failing)

export const followed = (watch) => named(watch.hosts || [])

export function activityText(watch) {
  const all = followed(watch)
  if (!watch.enabled) return 'Background checks off'
  if (watch.paused) return all + ' paused'
  if (watch.running) return `Checking ${all}…`
  if (watch.errors.length) return `${named(failing(watch))} ${failing(watch).length > 1 ? 'need' : 'needs'} attention`
  if (!watch.checked) return `Connecting to ${all}…`
  return 'Synced ' + new Date(watch.checked).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

// A host that can say what went wrong does. The rest get one line between them.
export function unavailable(watch) {
  if (!watch.errors.length) return ''
  const told = failing(watch).filter((h) => h.problems?.length)
  const rest = failing(watch).filter((h) => !h.problems?.length)
  return [
    ...(rest.length || !told.length ? [`${named(rest)} unavailable. Check the host connection and sign-in.`] : []),
    ...told.map((h) => `${h.name}: ${h.problems.join(' ')}`),
  ].join(' ')
}

export const accounts = (watch) =>
  (watch.hosts?.length ? watch.hosts : [{ name: 'GitHub', viewer: watch.viewer }])
    .map((h) => h.name + (h.viewer ? ' · ' + h.viewer : ''))
    .join(', ')

// When each host last answered in full. The oldest answer is the honest one.
export function lastHeard(watch, hosts = watch.hosts || []) {
  if (!hosts.length) return watch.lastSuccess || null
  const times = hosts.map((h) => h.lastSuccess)
  return times.every(Boolean) ? times.sort()[0] : null
}

// The same for the one host a batch came from, as a time. Zero if it never has.
export const hostNames = { github: 'GitHub', azure: 'Azure DevOps' }
export function heardFrom(watch, kind) {
  const host = (watch.hosts || []).find((h) => h.name === hostNames[kind])
  // GitHub answers for the whole watch until its account is known.
  return Date.parse((host || (kind === 'github' ? watch : {})).lastSuccess || '') || 0
}

export function silence(watch) {
  if (!watch.enabled || !watch.errors.length) return ''
  const quiet = failing(watch)
  const at = lastHeard(watch, quiet)
  const heard = at && new Date(at).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })
  const [isnt, it, reports] = quiet.length > 1 ? ['aren’t', 'They', 'they report'] : ['isn’t', 'It', 'it reports']
  return `${named(quiet)} ${isnt} answering${heard ? `. ${it} last did on ${heard}` : ''}. Anything ${reports} later will arrive as late news.`
}
