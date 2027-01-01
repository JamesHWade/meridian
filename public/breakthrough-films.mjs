// Mount in a dedicated container. Dispose when the host closes.
// No save access. Narration loads only when the player chooses to watch.
import { createAudio } from './audio.mjs'
import { byId } from './breakthroughs.mjs'
import { cast } from './cast.mjs'
import { duration, shotAt, drawFrame } from './films/frame.mjs'
import { captions } from './films/captions.mjs'
import takes from './films/takes.json' with { type: 'json' }

const clock = (t) => '0:' + String(Math.floor(t)).padStart(2, '0')

// The review reel shares one context across all 36 films. In the game, pass
// its own audio engine so the master sound switch governs the narration.
let preview
function reviewAudio() {
  if (!preview) {
    preview = createAudio({ document: null, storage: null })
    preview.configure({ sound: true, ambience: false, music: false, scene: 'none' })
  }
  return preview
}

export function mountFilm(host, id, { sound, muted = false } = {}) {
  const entry = byId(id)
  if (!entry || !Object.hasOwn(takes, id)) return () => {}
  const actor = cast[takes[id].who]
  const film = document.createElement('figure')
  film.className = 'breakthroughFilm'
  film.setAttribute('aria-label', entry.title)
  film.innerHTML = `
    <link rel="stylesheet" href="${new URL('./films/player.css', import.meta.url)}">
    <canvas width="1024" height="576" aria-hidden="true"></canvas>
    <figcaption>
      <img alt="" width="60" height="60" src="${new URL('art/' + actor.art + '.webp', import.meta.url)}">
      <div><b></b><p></p></div>
    </figcaption>
    <div class="filmControls">
      <button type="button" disabled>Play</button>
      <input type="range" min="0" max="${duration}" value="0" step="0.1" aria-label="Film position" disabled>
      <span></span>
      <button type="button"></button>
    </div>`
  film.querySelector('b').textContent = actor.name
  const canvas = film.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const caption = film.querySelector('p')
  const [play, mute] = film.querySelectorAll('button')
  const scrub = film.querySelector('input')
  const time = film.querySelector('span')
  const image = new Image()
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const src = new URL('audio/narration/' + id + '.mp3', import.meta.url)
  let seconds = 0,
    start,
    frame,
    ready = false,
    silent = false
  let previous = -1,
    voice,
    playing = false,
    request = 0
  host.append(film)

  function sizeCanvas() {
    if (!canvas.clientWidth) return false
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2)
    const w = Math.min(1920, Math.max(1024, Math.round(canvas.clientWidth * dpr)))
    const h = Math.round((w * 9) / 16)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      return true
    }
    return false
  }
  function updateSound() {
    mute.textContent = muted ? 'Unmute' : 'Mute'
    mute.hidden = silent || sound?.state?.().enabled === false
    caption.setAttribute('aria-live', muted || mute.hidden ? 'polite' : 'off')
  }
  function show(t) {
    seconds = Math.min(duration, Math.max(0, t))
    const { index, text } = shotAt(id, seconds)
    const resized = sizeCanvas()
    if (ready && (!motion.matches || resized || previous !== index)) drawFrame(ctx, image, id, seconds, motion.matches)
    if (previous !== index) caption.textContent = text
    if (ready) previous = index
    scrub.value = seconds
    const elapsed = clock(seconds) + ' / ' + clock(duration)
    if (time.textContent !== elapsed) {
      time.textContent = elapsed
      scrub.setAttribute('aria-valuetext', Math.floor(seconds) + ' seconds')
    }
    const action = playing ? 'Pause' : seconds === duration ? 'Replay' : 'Play'
    if (play.textContent !== action) play.textContent = action
  }
  function pause(at = seconds) {
    request++
    playing = false
    cancelAnimationFrame(frame)
    voice?.stop(0.02)
    show(at)
  }
  function tick(now) {
    const t = voice?.heard() ?? (now - start) / 1000
    if (t >= duration) return pause(duration)
    frame = requestAnimationFrame(tick)
    show(t)
  }
  play.onclick = async () => {
    if (playing) return pause()
    if (seconds === duration) seconds = 0
    playing = true
    show(seconds)
    const current = ++request
    // A late decode must never start talking over the next story.
    if (!silent) {
      voice ??= (sound || reviewAudio()).reel(src.href, { gain: 1.2, duck: true })
      const loaded = await voice?.ready
      if (current !== request) return
      silent = !loaded || !voice.play({ at: seconds })
      voice?.dip(muted ? 0 : 1, 0.01)
      updateSound()
    }
    start = performance.now() - seconds * 1000
    frame = requestAnimationFrame(tick)
  }
  mute.onclick = () => {
    muted = !muted
    voice?.dip(muted ? 0 : 1)
    updateSound()
  }
  scrub.oninput = () => pause(Number(scrub.value))
  function hide() {
    if (document.hidden && playing) pause()
  }
  function changeMotion() {
    previous = -1
    pause()
  }
  document.addEventListener('visibilitychange', hide)
  motion.addEventListener('change', changeMotion)
  image.onload = () => {
    ready = true
    play.disabled = scrub.disabled = false
    show(0)
  }
  image.onerror = () => {
    canvas.hidden = true
    film.querySelector('.filmControls').hidden = true
    caption.textContent = captions[id].join(' ')
  }
  updateSound()
  show(0)
  image.src = new URL(entry.art, import.meta.url)
  return () => {
    request++
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', hide)
    motion.removeEventListener('change', changeMotion)
    image.onload = image.onerror = null
    voice?.stop(0.02)
    film.remove()
  }
}

// Leave the date, location, era music and full text in the story. Unknown
// entries (including private packs) keep their own illustration.
export function mountStoryFilm(poster, id, sound) {
  if (byId(id)?.art !== poster.getAttribute('src') || !Object.hasOwn(takes, id)) return
  const host = document.createElement('div')
  const dispose = mountFilm(host, id, { sound })
  poster.replaceWith(host)
  return dispose
}
