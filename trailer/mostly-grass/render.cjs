// Renders in a clean, offline Chromium. The browser sees only the files below.
//   node render.cjs FOLDER 1.5 9.98 ...   individual frames
//   node render.cjs OUT.mp4               the whole picture, without sound
const { chromium } = require('playwright')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { readFileSync, readdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const FPS = 30
// Each page holds every painting in memory. PAGES=3 is faster on a roomy machine.
const PAGES = Number(process.env.PAGES || 1)
// A Mac's GPU draws each frame about fifteen times faster. SOFTWARE=1 works anywhere.
const gpu = process.env.SOFTWARE
  ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  : ['--use-angle=metal', '--enable-gpu-rasterization', '--ignore-gpu-blocklist']
const out = process.argv[2]
const times = process.argv.slice(3).map(Number)
const base = 'https://meridian.invalid'
const here = (...path) => join(__dirname, ...path)
const types = {
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  mjs: 'text/javascript',
  json: 'application/json',
}
const paintings = [
  'kingdom', 'kingdom-wild', 'kingdom-0', 'reach', 'council-hall', 'golden-age',
  'guild', 'works', 'wonders', 'cargo', 'mist', 'courier', 'harbormaster', 'chronicler',
] // prettier-ignore
const fonts = { Cinzel: 'Cinzel-Bold.ttf', Source: 'SourceSans3-Bold.ttf', Medium: 'SourceSans3-Semibold.ttf' }

const files = new Map([
  [
    '/',
    {
      body: '<!doctype html><html><meta charset="utf-8"><canvas width="1920" height="1080"></canvas></html>',
      contentType: 'text/html',
    },
  ],
])
const add = (name, path) =>
  files.set('/' + name, { body: readFileSync(path), contentType: types[path.split('.').pop()] })
const images = [...paintings, 'compass']
for (const name of paintings) add(name, here('../../public/art', name + '.webp'))
add('compass', here('../../public/art/compass.svg'))
for (const folder of ['cast', 'props'])
  for (const file of readdirSync(here(folder))) {
    if (!file.endsWith('.webp')) continue
    images.push(file.slice(0, -5))
    add(file.slice(0, -5), here(folder, file))
  }
// The singed fox is the first trailer's painting.
images.push('burnt-neutral')
add('burnt-neutral', here('../landfall.webp'))
for (const [name, file] of Object.entries(fonts)) add(name, here('../../public/fonts', file))
for (const file of ['film.mjs', 'acting.mjs', 'timing.json', 'builds.json']) add('grass/' + file, here(file))
// The game’s opening uses the same puppets.
for (const file of ['acting.mjs', 'puppet.mjs', 'rigs.mjs']) add('public/' + file, here('../../public', file))
add('draw.mjs', here('../draw.mjs'))
add('public/districts.json', here('../../public/districts.json'))

// One browser with a few pages. Each page draws its own frames.
async function studio(count) {
  const browser = await chromium.launch({ args: gpu })
  const page = async () => {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
    const page = await context.newPage()
    page.on('pageerror', (e) => console.error(e))
    page.on('console', (m) => m.type() === 'error' && console.error(m.text()))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      const local = url.origin === base && files.get(url.pathname)
      return local ? route.fulfill(local) : route.abort()
    })
    await page.goto(base)
    await page.evaluate(
      async ({ images, fonts }) => {
        const art = {}
        await Promise.all(
          images.map(async (name) => {
            const im = new Image()
            im.src = '/' + name
            await im.decode()
            art[name] = im
          }),
        )
        for (const font of fonts)
          document.fonts.add(await new FontFace(font, `url(/${font})`, { weight: '700' }).load())
        const { frame } = await import('/grass/film.mjs')
        const canvas = document.querySelector('canvas')
        const ctx = canvas.getContext('2d', { alpha: false })
        window.atTime = (t, quality) => {
          ctx.reset()
          ctx.imageSmoothingQuality = 'high'
          frame(ctx, art, t)
          return canvas.toDataURL('image/jpeg', quality).split(',')[1]
        }
      },
      { images, fonts: Object.keys(fonts) },
    )
    return async (t, q) => Buffer.from(await page.evaluate(([t, q]) => window.atTime(t, q), [t, q]), 'base64')
  }
  try {
    return { pages: await Promise.all(Array.from({ length: count }, page)), close: () => browser.close() }
  } catch (e) {
    await browser.close()
    throw e
  }
}

async function stills() {
  const film = await studio(Math.min(PAGES, times.length))
  const queue = [...times]
  try {
    await Promise.all(
      film.pages.map(async (sample) => {
        while (queue.length) {
          const t = queue.shift()
          const name = `frame-${String(Math.round(t * 100)).padStart(4, '0')}.jpg`
          writeFileSync(join(out, name), await sample(t, 0.93))
        }
      }),
    )
  } finally {
    await film.close()
  }
}

// Frames reach one encoder in order, so the only file written is the picture.
async function movie() {
  const { length } = JSON.parse(readFileSync(here('timing.json')))
  const total = Math.round(length * FPS)
  const film = await studio(PAGES)
  const encoder = spawn(
    'ffmpeg',
    [
      ...`-hide_banner -loglevel error -y -f image2pipe -vcodec mjpeg -framerate ${FPS} -i pipe:0`.split(' '),
      '-vf',
      'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      ...'-color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:v libx264 -preset medium'.split(' '),
      ...`-crf ${process.env.CRF || 20} -maxrate 14M -bufsize 28M -threads 5 -an`.split(' '),
      out,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  // An encoder that stops early, say on a full disk, stops the render too.
  let stopped = false
  const finished = once(encoder, 'close').then(([code]) => {
    stopped = true
    if (code || written < total) throw Error('ffmpeg stopped early. See its message above.')
  })
  encoder.stdin.on('error', () => {})
  const ready = new Map()
  const waiting = new Map()
  let next = 0
  let written = 0
  const frame = (i) => (ready.has(i) ? null : new Promise((go) => waiting.set(i, go)))
  try {
    const drawn = Promise.all([
      ...film.pages.map(async (sample) => {
        while (next < total && !stopped) {
          const i = next++
          // Stay near the encoder, so finished frames don't pile up in memory.
          while (i > written + 8 && !stopped) await new Promise((go) => setTimeout(go, 15))
          ready.set(i, await sample(i / FPS, 0.975))
          waiting.get(i)?.()
        }
      }),
      (async () => {
        for (; written < total; written++) {
          await frame(written)
          const jpeg = ready.get(written)
          ready.delete(written)
          if (!encoder.stdin.write(jpeg)) await new Promise((go) => encoder.stdin.once('drain', go))
        }
        encoder.stdin.end()
      })(),
    ])
    await Promise.race([finished, drawn.then(() => finished)])
  } finally {
    await film.close()
  }
}

;(times.length ? stills() : movie()).catch((e) => {
  console.error(e)
  process.exitCode = 1
})
