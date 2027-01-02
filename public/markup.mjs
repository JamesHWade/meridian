// Text that an agent, a diff or a code host wrote is untrusted. These show its
// shape without letting it make a page.
import { esc } from './dom.mjs'
import { icon as i } from './icons.mjs'
import { leaves } from './say.mjs'

// Characters that hide or reorder text are shown, so what is read is what runs.
const unseen = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g
export const reveal = (text) =>
  String(text ?? '').replace(unseen, (c) => `[U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}]`)
export const plain = (text) => esc(reveal(text))
// Names sit on one line, whatever they contain.
export const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
export const name = (text) => plain(oneLine(text))
// The same for a message, where a hidden character would reach the agent unseen.
export const said = (text) => reveal(oneLine(text)).slice(0, 300)

export function githubLink(url) {
  try {
    const { protocol, host, username, password, href } = new URL(url)
    return protocol === 'https:' && host === 'github.com' && !username && !password ? href : ''
  } catch {
    return ''
  }
}

const AZURE_LEGACY = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.visualstudio\.com$/
export function hostLink(url) {
  try {
    const { protocol, host, hostname, port, username, password, href } = new URL(url)
    if (protocol !== 'https:' || username || password || port) return ''
    if (host === 'github.com' || host === 'dev.azure.com' || AZURE_LEGACY.test(hostname)) return href
    return ''
  } catch {
    return ''
  }
}

export function hostNameOf(facts, fallbackUrl = '') {
  if (facts?.host?.name) return facts.host.name
  const sample = fallbackUrl || facts?.pull?.url || facts?.pulls?.[0]?.url || ''
  if (sample && !githubLink(sample) && hostLink(sample)) return 'Azure DevOps'
  return 'GitHub'
}

export const link = (url, label, cls = 'link') => {
  const href = hostLink(url)
  return href
    ? `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noreferrer">${label}${leaves(14)}</a>`
    : `<span>${label}</span>`
}

// Agents write Markdown. Show its shape without letting it make a page.
const span =
  /`([^`\n]+)`|\*\*([^*\n]+)\*\*|!?\[([^\]\n]*)\]\(([^()\s]+)\)|(https:\/\/(?:github\.com|dev\.azure\.com|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.visualstudio\.com)\/[^\s<>"'`)\]]*[^\s<>"'`)\].,;:])/g
export function inline(text) {
  let html = '',
    at = 0
  for (const m of text.matchAll(span)) {
    const [whole, code, bold, label, url, bare] = m
    html += plain(text.slice(at, m.index))
    at = m.index + whole.length
    if (code) html += `<code>${plain(code)}</code>`
    else if (bold) html += `<strong>${plain(bold)}</strong>`
    else if (bare) html += link(bare, plain(bare))
    // A link elsewhere keeps its address in view and is not made clickable.
    else if (hostLink(url)) html += link(url, plain(label || url))
    else html += plain(label) + (/^https?:/i.test(url) ? ` (${plain(url)})` : '')
  }
  return html + plain(text.slice(at))
}

// A table needs its row of dashes. Without one, the lines stay as they were.
function table(lines) {
  const cells = (line) => line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.replaceAll('\\|', '|').trim())
  const [head, rule, ...body] = lines.map(cells)
  if (!rule?.every((cell) => /^:?-+:?$/.test(cell))) return `<pre>${lines.map(plain).join('\n')}</pre>`
  return `<table><thead><tr>${head.map((cell) => `<th scope="col">${inline(cell)}</th>`).join('')}</tr></thead><tbody>${body
    .map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`
}

export function prose(text = '') {
  const out = []
  let kind = '',
    lines = []
  const flush = () => {
    if (lines.length)
      out.push(
        kind === 'code'
          ? `<pre>${lines.map(plain).join('\n')}</pre>`
          : kind === 'table'
            ? table(lines)
            : kind === 'list'
              ? `<ul>${lines.join('')}</ul>`
              : `<p>${lines.map(inline).join('\n')}</p>`,
      )
    lines = []
  }
  const into = (next) => {
    if (kind !== next) flush()
    kind = next
  }
  for (const line of String(text).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      into(kind === 'code' ? '' : 'code')
      continue
    }
    if (kind === 'code') {
      lines.push(line)
      continue
    }
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*$/)
    const item = line.match(/^(\s*)(?:[-*+]|(\d+[.)]))\s+(?:\[([ xX])\]\s+)?(.+)$/)
    if (heading) {
      into('')
      out.push(`<h4>${inline(heading[1])}</h4>`)
    } else if (item) {
      into('list')
      const [, indent, number, tick, body] = item
      const mark = tick ? i(tick === ' ' ? 'minus' : 'check', 13) : esc(number || '')
      lines.push(`<li class="${indent.length > 1 ? 'deep' : ''} ${mark ? 'marked' : ''}">${mark ? `<b>${mark}</b>` : ''}<span>${inline(body)}</span></li>`)
    } else if (!line.trim()) into('')
    else if (/^\s*\|/.test(line)) {
      into('table')
      lines.push(line)
    } else if (kind === 'list' && /^\s{2,}/.test(line)) lines.push(`<li class="deep more"><span>${inline(line.trim())}</span></li>`)
    else {
      into('text')
      lines.push(line)
    }
  }
  flush()
  return out.join('')
}

// One number column leaves a phone room to read the code beside it.
export function diff(patch) {
  let before = 0,
    after = 0
  return patch
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => {
      const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/)
      if (hunk) {
        before = +hunk[1]
        after = +hunk[2]
        return `<div class="hunk"><b></b><span>${hunk[3] ? plain(hunk[3]) : 'Line ' + (after || before)}</span></div>`
      }
      const sign = line[0]
      if (sign === '\\') return ''
      const gone = sign === '-'
      const n = gone ? before++ : after++
      if (sign !== '+' && !gone) before++
      return `<div class="${gone ? 'gone' : sign === '+' ? 'added' : ''}"><b>${n}</b><i>${gone ? '−' : sign === '+' ? '+' : ' '}</i><span>${plain(line.slice(1))}</span></div>`
    })
    .join('')
}
