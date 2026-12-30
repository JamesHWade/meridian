import test from 'node:test'
import assert from 'node:assert/strict'
import * as W from './public/watch.mjs'

const host = (name, more = {}) => ({ name, viewer: 'player', lastSuccess: '2026-12-28T10:00:00Z', failing: false, ...more })
const watch = (hosts, more = {}) => ({
  enabled: true, paused: false, running: false, viewer: 'player',
  checked: '2026-12-28T12:00:00Z', errors: hosts.some((h) => h.failing) ? ['x'] : [], hosts, ...more,
})
const github = host('GitHub')
const azure = host('Azure DevOps', { viewer: 'p@example.com', lastSuccess: '2026-12-27T10:00:00Z' })

test('a watch that follows only GitHub reads as it always has', () => {
  assert.equal(W.accounts(watch([github])), 'GitHub · player')
  assert.equal(W.activityText(watch([github], { paused: true })), 'GitHub paused')
  assert.equal(W.activityText(watch([github], { running: true })), 'Checking GitHub…')
  assert.equal(W.silence(watch([github])), '')
  const down = watch([{ ...github, failing: true }])
  assert.equal(W.activityText(down), 'GitHub needs attention')
  assert.equal(W.unavailable(down), 'GitHub unavailable. Check the host connection and sign-in.')
  assert.match(W.silence(down), /^GitHub isn’t answering\. It last did on .+\. Anything it reports later will arrive as late news\.$/)
  // The page starts with no hosts, and so does a server it cannot reach.
  const cold = { enabled: false, errors: ['Unavailable'], events: [] }
  assert.equal(W.accounts(cold), 'GitHub')
  assert.equal(W.activityText({ ...cold, enabled: true }), 'GitHub needs attention')
  assert.match(W.silence({ ...cold, enabled: true }), /^GitHub isn’t answering\. Anything/)
})

test('with two hosts, only the one that fails is blamed', () => {
  assert.equal(W.accounts(watch([github, azure])), 'GitHub · player, Azure DevOps · p@example.com')
  assert.equal(W.activityText(watch([github, azure], { running: true })), 'Checking GitHub and Azure DevOps…')
  const one = watch([github, { ...azure, failing: true }])
  assert.equal(W.activityText(one), 'Azure DevOps needs attention')
  assert.equal(W.unavailable(one), 'Azure DevOps unavailable. Check the host connection and sign-in.')
  const told = { ...azure, failing: true, problems: ['Run az login.'] }
  assert.equal(W.unavailable(watch([github, told])), 'Azure DevOps: Run az login.')
  assert.equal(
    W.unavailable(watch([{ ...github, failing: true }, told])),
    'GitHub unavailable. Check the host connection and sign-in. Azure DevOps: Run az login.',
  )
  assert.match(W.silence(one), /^Azure DevOps isn’t answering\. It last did on Sunday/)
  const both = watch([github, azure].map((h) => ({ ...h, failing: true })))
  assert.equal(W.activityText(both), 'GitHub and Azure DevOps need attention')
  assert.match(W.silence(both), /^GitHub and Azure DevOps aren’t answering\. They last did/)
  assert.equal(W.lastHeard(watch([github, azure])), azure.lastSuccess)
  assert.equal(W.lastHeard(watch([github, { ...azure, lastSuccess: null }])), null)
})
