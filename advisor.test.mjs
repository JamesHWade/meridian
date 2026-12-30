import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as G from './public/game.mjs'
import {
  advisorButton,
  advisorEnabled,
  advisorSettingsView,
  chosenAdvisorBackend,
  previewView,
  restoreApprovedScope,
  resultView,
  tidyAdvisor,
} from './public/advisor.mjs'

const hostile = [
  '<img src=x onerror=alert(1)>',
  '"><script>alert(1)</script>',
  "' onmouseover='alert(1)",
  '</summary></details></div><svg onload=alert(1)>',
]

const TAGS = new Set(
  'article b button code details div h3 h4 input label li option p path select small span strong summary svg ul circle rect'.split(' '),
)
const ATTRS = new Set(
  'class type value maxlength placeholder checked disabled role title data-act data-id data-adv data-adv-project data-adv-notes data-adv-dismiss data-adv-plan data-advisor-backend data-advisor-model selected viewBox fill stroke stroke-width stroke-linecap stroke-linejoin d width height cx cy r x y rx aria-hidden'.split(' '),
)

function safe(html, label) {
  const rest = html.replace(/<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/g, (whole, end, tag, attrs) => {
    assert.ok(TAGS.has(tag), `${label}: disallowed tag <${tag}> in ${whole}`)
    for (const [, key] of attrs.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
      assert.ok(ATTRS.has(key), `${label}: disallowed attr ${key} in ${whole}`)
    }
    return ''
  })
  assert.doesNotMatch(rest, /[<>]/, `${label}: loose markup in ${rest.slice(0, 200)}`)
}

test('advisor defaults off, survives migration on older saves, and sanitizes settings', () => {
  const inv = { projects: [{ id: 'tidepool', name: 'Tidepool' }], tasks: [] }
  const older = G.migrate({ gold: 40, pins: [['tidepool', null, null, null, null, null]], history: [] }, inv)
  assert.equal(older.advisor, undefined)
  assert.equal(advisorEnabled(older), false)
  assert.deepEqual(tidyAdvisor(older.advisor), { enabled: false, backend: '', model: '' })
  assert.equal(advisorButton(older, 'next'), '')

  const clean = G.migrate(
    {
      ...older,
      advisor: { enabled: true, backend: 'claude', model: 'claude-haiku-4-5' },
    },
    inv,
  )
  assert.deepEqual(clean.advisor, { enabled: true, backend: 'claude', model: 'claude-haiku-4-5' })
  assert.equal(advisorEnabled(clean), true)
  const btn = advisorButton(clean, 'batch', 'Check against finish line', 'github:harbor/tidepool#41')
  assert.match(btn, /data-act="advisor"/)
  assert.match(btn, /data-id="batch\|github:harbor\/tidepool#41"/)

  assert.deepEqual(tidyAdvisor({ enabled: 'yes', backend: 'bad backend!', model: 'a; rm -rf /' }), {
    enabled: false,
    backend: '',
    model: '',
  })
})

test('chosenAdvisorBackend respects saved choice, then ready CLI, then offline practice', () => {
  const backends = [
    { id: 'claude', name: 'Claude Code', state: 'missing', offline: false },
    { id: 'codex', name: 'Codex', state: 'ready', offline: false },
    { id: 'practice', name: 'Practice advisor (offline)', state: 'ready', offline: true },
  ]
  assert.equal(chosenAdvisorBackend({ advisor: { enabled: true, backend: 'practice' } }, backends), 'practice')
  assert.equal(chosenAdvisorBackend({ advisor: { enabled: true, backend: '' } }, backends), 'codex')
  assert.equal(
    chosenAdvisorBackend({ advisor: { enabled: true, backend: '' } }, [
      { id: 'claude', name: 'Claude Code', state: 'missing', offline: false },
      { id: 'practice', name: 'Practice advisor (offline)', state: 'ready', offline: true },
    ]),
    'practice',
  )
})

test('restoreApprovedScope preserves narrowed project selection and notes opt-in across reopens', () => {
  const selectable = [
    { id: 'tidepool', name: 'Tidepool' },
    { id: 'moth', name: 'Moth' },
    { id: 'quay', name: 'Quay' },
  ]
  const fresh = restoreApprovedScope(selectable, null)
  assert.deepEqual([...fresh.chosen], ['tidepool', 'moth', 'quay'])
  assert.equal(fresh.includeNotes, false)

  // Reopening with a narrowed cached scope never widens back to deselected projects.
  const narrowed = restoreApprovedScope(selectable, {
    chosen: ['tidepool', 'removed-project'],
    includeNotes: true,
  })
  assert.deepEqual([...narrowed.chosen], ['tidepool'])
  assert.equal(narrowed.includeNotes, true)
})

test('advisorSettingsView hides fields when off, shows sign-in hints, and hides model input for offline practice', () => {
  const backends = [
    { id: 'claude', name: 'Claude Code', state: 'ready', offline: false, supportsModel: true, custom: false },
    {
      id: 'copilot',
      name: 'GitHub Copilot',
      state: 'signed_out',
      offline: false,
      supportsModel: true,
      custom: false,
      setup: { loginCommand: 'copilot login' },
    },
    { id: 'practice', name: 'Practice advisor (offline)', state: 'ready', offline: true, supportsModel: false, custom: false },
  ]
  const offHtml = advisorSettingsView({ advisor: { enabled: false } }, backends)
  assert.match(offHtml, /Advisor passes: Off/)
  assert.doesNotMatch(offHtml, /data-advisor-backend/)

  const claudeHtml = advisorSettingsView({ advisor: { enabled: true, backend: 'claude', model: 'haiku' } }, backends)
  assert.match(claudeHtml, /Advisor passes: On/)
  assert.match(claudeHtml, /data-advisor-backend/)
  assert.match(claudeHtml, /data-advisor-model/)

  const copilotHtml = advisorSettingsView({ advisor: { enabled: true, backend: 'copilot', model: '' } }, backends)
  assert.match(copilotHtml, /Sign in required/)
  assert.match(copilotHtml, /<code>copilot login<\/code>/)

  const previewHtml = previewView({
    description: 'Check next steps',
    backend: {
      id: 'copilot',
      name: 'GitHub Copilot',
      state: 'signed_out',
      offline: false,
      setup: { loginCommand: 'copilot login' },
    },
    counts: { tasks: 1 },
    fields: [],
    excluded: [],
  })
  assert.match(previewHtml, /is not signed in/)
  assert.match(previewHtml, /<code>copilot login<\/code>/)
  assert.match(previewHtml, /data-adv="run"\s+disabled/)

  const practiceHtml = advisorSettingsView({ advisor: { enabled: true, backend: 'practice', model: '' } }, backends)
  assert.match(practiceHtml, /data-advisor-backend/)
  assert.doesNotMatch(practiceHtml, /data-advisor-model/)
})

test('resultView re-verifies live task eligibility and respects plan cap, dismissal, and Chronicle state', () => {
  const tasks = new Map([
    ['t1', { id: 't1', project: 'tidepool', title: 'Ready task', status: 'todo' }],
    ['t2', { id: 't2', project: 'moth', title: 'Planned task', status: 'todo' }],
    ['t3', { id: 't3', project: 'moth', title: 'Blocked task', status: 'blocked' }],
  ])
  const game = {
    plan: ['t2'],
    envoys: {},
    batches: [{ id: 'github:harbor/tidepool#41', project: 'tidepool', status: 'open', prs: [{ number: 41 }] }],
  }
  const data = {
    backend: { name: 'Practice advisor (offline)' },
    result: {
      summary: 'Next moves',
      picks: [
        { kind: 'batch', id: 'github:harbor/tidepool#41', project: 'tidepool', reason: 'Judge PR', relation: 'suggested' },
        { kind: 'task', id: 't1', project: 'tidepool', reason: 'Ready', relation: 'dependency' },
        { kind: 'task', id: 't2', project: 'moth', reason: 'Already planned', relation: 'suggested' },
        { kind: 'task', id: 't3', project: 'moth', reason: 'Blocked now', relation: 'suggested' },
        { kind: 'task', id: 't-gone', project: 'moth', reason: 'Completed since', relation: 'suggested' },
      ],
      themes: [],
    },
  }
  const html = resultView('next', data, {
    game,
    tasks,
    projectName: (id) => id,
    short: (t) => t.title,
    canPlan: (t) => t.status === 'todo',
    dismissed: new Set(['pick:task:t3']),
  })
  assert.match(html, /Judge batch/)
  assert.match(html, /data-adv-plan="t1"/)
  assert.doesNotMatch(html, /data-adv-plan="t2"/)
  assert.match(html, /In today’s plan/)
  assert.doesNotMatch(html, /Blocked task/)
  assert.match(html, /No longer in open tasks/)

  // When plan is full (3 tasks), ready task shows Plan full instead of Add to turn.
  const fullHtml = resultView('next', data, {
    game: { ...game, plan: ['t2', 'a', 'b'] },
    tasks,
    projectName: (id) => id,
    short: (t) => t.title,
    canPlan: (t) => t.status === 'todo',
  })
  assert.doesNotMatch(fullHtml, /data-adv-plan="t1"/)
  assert.match(fullHtml, /Plan full/)

  // Reflect lens offers Use in Chronicle when closable/closed and Copy entry otherwise.
  const reflectData = {
    backend: { name: 'Practice advisor (offline)' },
    result: { summary: 'Week', chronicleDraft: 'Finished calibration across Tidepool.', patterns: [] },
  }
  assert.match(
    resultView('reflect', reflectData, { game, tasks, projectName: (id) => id, short: (t) => t.title, canUseChronicle: true }),
    /data-adv="use-draft"/,
  )
  assert.match(
    resultView('reflect', reflectData, { game, tasks, projectName: (id) => id, short: (t) => t.title, canUseChronicle: false }),
    /data-adv="copy-draft"/,
  )
})

test('hostile strings in settings, preview, and all six advisor lenses stay escaped text', () => {
  const game = { plan: [], envoys: {}, batches: [] }
  const tasks = new Map([['t1', { id: 't1', project: 'p1', title: hostile[0], status: 'todo' }]])
  for (const bad of hostile) {
    safe(
      advisorSettingsView(
        { advisor: { enabled: true, backend: 'claude', model: bad } },
        [{ id: 'claude', name: bad, state: 'ready', offline: false, supportsModel: true, custom: true }],
      ),
      'settings',
    )
    safe(
      previewView(
        {
          description: bad,
          backend: { id: 'claude', name: bad, model: bad, state: 'missing', offline: false },
          counts: { tasks: 2 },
          omitted: { tasks: 3, [bad]: 1 },
          estimatedTokens: 120,
          costNote: bad,
          fields: [bad],
          excluded: [bad],
        },
        {
          selectableProjects: [{ id: 'p1', name: bad }, { id: 'p2', name: bad }],
          chosenProjects: new Set(['p1']),
          canIncludeNotes: true,
          includeNotes: true,
          error: bad,
        },
      ),
      'preview',
    )
    const common = { game, tasks, projectName: () => bad, short: () => bad }
    safe(
      resultView(
        'next',
        {
          backend: { name: bad, model: bad },
          result: {
            summary: bad,
            picks: [{ kind: 'task', id: 't1', project: 'p1', reason: bad, relation: 'suggested' }],
            themes: [{ title: bad, outcome: bad, why: bad, relation: 'dependency', taskIds: ['t1'] }],
          },
        },
        common,
      ),
      'next',
    )
    safe(
      resultView(
        'batch',
        {
          backend: { name: bad },
          result: {
            summary: bad,
            riskLevel: 'high',
            riskWhy: bad,
            question: bad,
            criteria: [{ text: bad, status: 'missing', where: bad, note: bad }],
            watchOut: [{ path: bad, note: bad }],
          },
        },
        common,
      ),
      'batch',
    )
    safe(
      resultView(
        'dispatch',
        {
          backend: { name: bad },
          result: {
            summary: bad,
            adjustments: [{ taskId: 't1', project: 'p1', suggestedLane: 'scout', why: bad, waitsOnTaskId: 't1' }],
          },
        },
        common,
      ),
      'dispatch',
    )
    safe(
      resultView(
        'roadmap',
        {
          backend: { name: bad },
          result: {
            summary: bad,
            answers: { goal: bad, next: bad },
            drift: [{ kind: 'drift', note: bad }],
            staleTasks: [{ taskId: 't1', why: bad }],
          },
        },
        common,
      ),
      'roadmap',
    )
    safe(
      resultView(
        'reflect',
        {
          backend: { name: bad },
          result: { summary: bad, chronicleDraft: bad, patterns: [{ title: bad, detail: bad, project: 'p1' }] },
        },
        { ...common, canUseChronicle: true },
      ),
      'reflect',
    )
    safe(
      resultView(
        'connect',
        {
          backend: { name: bad },
          result: {
            summary: bad,
            campaigns: [{ name: bad, goal: bad, why: bad, taskIds: ['t1'] }],
            noteLinks: [{ inquiryId: bad, inquiryTitle: bad, project: 'p1', why: bad }],
          },
        },
        common,
      ),
      'connect',
    )
  }
})
