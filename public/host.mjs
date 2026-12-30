// Meridian's own server runs on the player's computer. When it doesn't answer,
// the browser only says "Failed to fetch", so every screen asks through here
// and says what happened and what to do instead.

export const STOPPED = 'Meridian isn’t running. Start it again on your computer, then try again.'

export async function callHost(url, options) {
  try {
    return await fetch(url, options)
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    throw new Error(STOPPED, { cause: err })
  }
}

// What a refused save means to the player. Only a newer save asks for a reload.
export function troubleSaving(err, stale) {
  return stale
    ? { title: 'Meridian is open in another window', text: 'That window has a newer save. Reload to carry on from it.' }
    : { title: 'Your last change isn’t saved yet', text: err.message }
}
