import { esc } from './dom.mjs'

const key = 'meridian.destination'
export const destination = (thread) => thread?.startsWith('local/') ? thread.split('/')[1] : 't3'

// T3 can briefly show idle after a send. Local processes and desktop
// reports have explicit completion events, including during recovery.
export function statusReady(thread, sentAt, now = Date.now()) {
  return destination(thread) !== 't3' || now - sentAt > 20000
}

export function rememberBackend(id) {
  try {
    localStorage.setItem(key, id)
  } catch {
    // A private browser may only keep the current panel's choice.
  }
}

export function preferredBackend() {
  try {
    return localStorage.getItem(key)
  } catch {
    return ''
  }
}

// Never redirect an existing conversation to a different provider. Prefer the
// running T3 host, then an installed CLI. Extensions always require opt-in.
export function chooseBackend(backends, preferred, thread) {
  if (thread) return destination(thread)
  if (backends.some((b) => b.id === preferred)) return preferred
  return ['t3', 'claude', 'codex', 'copilot'].find((id) =>
    backends.some((b) => b.id === id && b.state === 'ready'),
  ) || (backends.some((b) => b.id === 't3' && b.state === 'stopped') ? 't3' : 'manual')
}

export function backendPicker(backends, selected, disabled = false) {
  const options = backends.map(({ id, state, name }) => {
    const suffix = {
      missing: ' · Not installed',
      signed_out: ' · Sign in required',
      stopped: ' · Stopped',
      unavailable: ' · Unavailable',
    }[state]
    return `<option value="${esc(id)}" ${id === selected ? 'selected' : ''}>${esc(name)}${suffix || ''}</option>`
  })
  if (!backends.some((b) => b.id === selected)) options.unshift('<option selected disabled>Unavailable agent</option>')
  return `<label class="agentDestination">Destination<select data-backend ${disabled ? 'disabled' : ''}>${options.join('')}</select></label>`
}

export async function connect(request, backend, projects, action = 'status') {
  if (backend === 'manual')
    return { id: 'manual', state: 'ready', environment: 'manual', models: {}, defaults: [],
      linked: projects.map((p) => p.id), capabilities: {}, name: 'Copy brief' }
  const host = await request(action, { backend })
  return backend === 't3' ? { ...host, name: 'T3 Code', id: backend } : host
}

export function unavailableGuide(host) {
  const name = host?.name || 'This agent'
  const setup = host?.setup && typeof host.setup === 'object' ? host.setup : {}
  const docsUrl = typeof setup.docsUrl === 'string' && setup.docsUrl.startsWith('https://') ? setup.docsUrl : ''
  if (host?.state === 'signed_out') {
    return {
      title: `Sign in to ${name}`,
      text: setup.login || `Sign in to ${name} in a terminal, then refresh.`,
      command: setup.loginCommand || '',
      docsUrl,
    }
  }
  if (host?.state === 'missing') {
    return {
      title: `${name} is not installed`,
      text: setup.install || `Install ${name} on this computer and restart Meridian, or choose Copy brief.`,
      command: setup.installCommand || '',
      docsUrl,
    }
  }
  return {
    title: `${name} is unavailable`,
    text: 'Check its installation and sign-in, or choose Copy brief.',
    command: '',
    docsUrl,
  }
}

export function unavailableNote(host) {
  const guide = unavailableGuide(host)
  return guide.command ? `${guide.title}. Run ${guide.command} in a terminal, then refresh.` : `${guide.title}. ${guide.text}`
}

export function directNotice(id, readOnly = false) {
  if (id === 'manual') return 'Copy and paste into any app. This keeps the task open and starts no session.'
  const policy = id === 'claude' ? (readOnly ? 'Plan mode with read tools.' : 'Default Claude permissions.')
    : id === 'codex' ? (readOnly ? 'Read-only sandbox.' : 'Workspace-write sandbox.')
    : id === 'copilot' ? (readOnly
        ? 'Read-only tools (view, grep, glob); writes, shell, URLs and built-in MCPs denied.'
        : 'File edits allowed in this checkout; shell and external access follow your Copilot permissions.')
    : 'Your command controls permissions, including for scouts.'
  return `Current checkout · ${policy} Only use trusted projects. Usage may cost money.`
}
