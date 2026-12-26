// The cast can act anywhere. For Came Tuesday, their mouths follow timing.json.
import { act as perform, within } from '../../public/acting.mjs'
import timing from './timing.json' with { type: 'json' }

export { keyed, kick, pulse, spot, trail, within } from '../../public/acting.mjs'

const voices = {
  fox: 'tolliver',
  scribe: 'tolliver',
  shrug: 'tolliver',
  burnt: 'tolliver',
  owl: 'maud',
  offer: 'maud',
  calm: 'maud',
  badger: 'ashlar',
  mason: 'ashlar',
  stag: 'hartley',
  herald: 'hartley',
  rue: 'hartley',
}

export function act(c, a, name, x, y, size, t, score, options) {
  const said = timing.mouths[voices[name]] || {}
  const say = (part, u) => {
    const track = said[part]
    if (!track) return 0
    const k = within(u * 30, 0, track.length - 1.001), i = Math.floor(k) // prettier-ignore
    return track[i] + ((track[i + 1] ?? 0) - track[i]) * (k - i)
  }
  perform(c, a, name, x, y, size, t, score, { ...options, say })
}
