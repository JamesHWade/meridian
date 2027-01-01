// Only fixed codes cross this boundary. Never read a title, record ID, URL or form value.
import codes from './usage.json' with { type: 'json' }
import { callHost } from './host.mjs'
import { partForScreen } from './play-report.mjs'

const away = 5 * 60_000
const storageKey = 'meridian.usage'
const lookup = (table, key) => Object.hasOwn(table, key) ? table[key] : undefined
const duration = (ms) => Math.max(0, Math.min(86_400_000, Math.round(ms)))

// Most controls already have a command. Town board attributes hold task IDs,
// so only check their presence.
function command(button) {
  const data = button.dataset
  if (data.act || data.nav) return data.act || data.nav
  for (const key of ['session', 'morning', 'desk', 'town'])
    if (data[key]) return key + ':' + data[key]
  if ('boardPlan' in data) return 'plan'
  if ('boardFocus' in data) return 'focus'
  if ('boardComplete' in data) return 'toggle'
  if (button.type === 'submit') return 'form:' + button.form?.dataset.form
}

export function startUsage(win = window) {
  const doc = win.document
  const device = win.matchMedia('(pointer: coarse)').matches ? 'phone' : 'computer'
  let visit, left, page, lead, since, timer
  let queue = []
  try {
    const [id, time] = (win.sessionStorage.getItem(storageKey) || '').split(' ')
    if (/^[0-9a-f]{8}$/.test(id) && Number.isFinite(Number(time))) {
      visit = id
      left = Number(time)
    }
  } catch {} // A reload without session storage starts a fresh visit.

  function flush() {
    win.clearTimeout(timer)
    timer = undefined
    if (!queue.length) return
    const body = JSON.stringify({ events: queue })
    queue = []
    // Independent of the save queue, even when the server has gone away.
    callHost('/api/usage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
      keepalive: true, mode: 'same-origin', redirect: 'error', referrerPolicy: 'origin',
    }).catch(() => {})
  }

  function record(event, what, elapsed) {
    const ms = elapsed === undefined ? undefined : duration(elapsed)
    queue.push({ at: new Date().toISOString(), event, visit, device, page, what, ms })
    if (queue.length >= 50) flush()
    else if (event !== 'open') timer ??= win.setTimeout(flush, 4000)
  }

  function enter() {
    if (doc.hidden || since !== undefined) return
    since = Date.now()
    if (visit && since >= left && since - left < away) return
    visit = win.crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0')
    record('open')
    if (page) record('view')
    if (lead) record('lead', codes.actions[lead])
  }

  function leave() {
    if (since === undefined) return
    left = Date.now()
    try { win.sessionStorage.setItem(storageKey, visit + ' ' + left) } catch {}
    record('close', undefined, left - since)
    since = undefined
    flush()
  }

  function tap(action, primary = false) {
    const what = lookup(codes.actions, action)
    if (what && since !== undefined)
      record('tap', primary && action === lead ? 'lead:' + lead : what, Date.now() - since)
  }

  // The map paints underneath a deep link. Read the final destination once
  // the synchronous render finishes, without counting each background redraw.
  let next
  function show(screen) {
    next = screen
    queueMicrotask(() => {
      if (!next) return
      const path = lookup(codes.pages, next) || lookup(codes.pages, partForScreen(next)) || codes.pages.other
      const action = next === 'prologue' ? 'begin'
        : next === 'world' ? doc.querySelector('.turnDock .endturn')?.dataset.act : undefined
      next = undefined
      if (page !== path) {
        // Include the initial inventory and save requests in load time.
        // Warm returns already have a page and don't count as loads.
        if (!page && queue[0]?.event === 'open') queue[0].ms = duration(win.performance.now())
        page = path
        if (since !== undefined) {
          since = Date.now()
          record('view')
        }
      }
      const primary = codes.leads.includes(action) ? action : undefined
      if (lead !== primary) {
        lead = primary
        if (lead && since !== undefined) record('lead', codes.actions[lead])
      }
    })
  }

  doc.addEventListener('click', (event) => {
    const button = event.target.closest?.('button')
    if (button && !button.disabled) tap(command(button), button.matches('.endturn, .starts button'))
  }, true)
  doc.addEventListener('visibilitychange', () => doc.hidden ? leave() : enter())
  win.addEventListener('pagehide', leave)
  win.addEventListener('pageshow', enter)
  enter()
  function failed(kind) {
    if (codes.failures.includes(kind)) record('failed', kind)
  }
  return { show, tap, failed }
}
