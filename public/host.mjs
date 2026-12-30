// Meridian's own server runs on the player's computer. When it doesn't answer,
// the browser only says "Failed to fetch", so every screen asks through here
// and says what happened and what to do instead. The server may have stopped or
// this device may be offline, and the browser can't tell which.

export const STOPPED = 'Can’t reach Meridian. Check that it’s running and this device is online, then try again.'

export async function callHost(url, options) {
  try {
    return await fetch(url, options)
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    // Still a TypeError, as the browser's own was. Sending work reads that as
    // "it may have started", so it never starts the same work twice.
    throw new TypeError(STOPPED, { cause: err })
  }
}

// What a refused save means to the player. Only a newer save asks for a reload.
export function troubleSaving(err, stale) {
  return stale
    ? { title: 'Meridian is open in another window', text: 'That window has a newer save. Reload to carry on from it.' }
    : { title: 'Your last change isn’t saved yet', text: err.message }
}
