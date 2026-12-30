import { esc, option } from './dom.mjs'
import { callHost } from './host.mjs'

// Never pass a folder in a URL, browser storage or a game save.
export async function connectionRequest(source, action, fields = {}) {
  const response = await callHost('/api/connections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Meridian-Connections': '1' },
    body: JSON.stringify({ ...fields, source, action }),
  })
  if (response.status === 400) throw new Error((await response.json()).error)
  if (response.status === 500) throw new Error('Could not update the portfolio. Check the save folder on the host.')
  if (!response.ok) throw new Error('Could not read your connections. Restart Meridian and try again.')
  return response.json()
}

const input = 'required autocomplete="off" spellcheck="false" autocapitalize="none" autocorrect="off"'
const form = (fields, label, action = 'add') =>
  `<form data-form="connection" data-action="${action}" autocomplete="off">
    ${fields}
    <button class="${action === 'add' ? 'gold' : 'secondary'}" type="submit">${label}</button>
    <p class="connectionStatus" role="status"></p>
  </form>`

function vaultPicker({ choices, local }) {
  const menu = choices.length ? form(
    `<label>Obsidian vault<select name="choice" required>
      <option value="">Choose a vault…</option>${choices.map((item) => option(item.key, item.name)).join('')}
    </select></label>`, 'Connect vault') : ''
  if (!local) return menu + '<p class="subtle">To add a folder that isn’t listed, open Meridian on the computer running the game.</p>'
  const manual = form(
    `<label>Vault folder on this computer<input name="path" ${input} maxlength="4096" placeholder="~/Documents/Notes"></label>
    <p class="subtle">Paste the full path to the folder containing your Markdown notes.</p>`,
    'Connect folder')
  return menu ? menu + `<details class="extras"><summary>Use a different folder</summary>${manual}</details>` : manual
}

export function connectionPanel(source, model) {
  const vault = source === 'vault'
  const hint = vault
    ? 'The Athenaeum reads Markdown notes and tasks from the folder you choose. Your files stay untouched.'
    : 'Follow a public GitHub repository on Foreign Shores. No local copy or home city slot needed.'
  const add = vault ? vaultPicker(model) : form(
    `<label>GitHub repository<input name="repo" ${input} maxlength="180" placeholder="owner/repository"></label>
    <p class="subtle">You can also paste a GitHub repository URL.</p>`, 'Add watchport')
  const remove = vault ? 'Disconnect vault' : 'Stop following'
  const list = model.connected.map(({ name, key, custom }) =>
    `<details class="extras connectedSource">
      <summary>${esc(name)}</summary>
      ${form(`<input type="hidden" name="key" value="${esc(key)}">
        <p>${vault ? 'Disconnect this vault from The Athenaeum? The notes will stay on disk.' : 'Remove this watchport from Foreign Shores? This only changes Meridian.'}
        ${custom ? 'This will also remove its custom portfolio settings.' : ''}</p>`, remove, 'remove')}
    </details>`).join('')
  return `<div class="connectionIntro"><img src="art/realms/${vault ? 'archive' : 'lighthouse'}.webp" alt=""><p>${hint}</p></div>
    ${add}
    ${list ? `<h3>${vault ? 'Connected vaults' : 'Following'} · ${model.connected.length}</h3>${list}` : ''}`
}
