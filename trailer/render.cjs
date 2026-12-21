// Render with a clean, offline Chromium context. The browser sees only the files below.
const { chromium } = require('playwright')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const out = process.argv[2]
const times = process.argv.slice(3).map(Number)
const base = 'https://meridian.invalid'
const artNames = [
  'kingdom',
  'reach',
  'isles',
  'caravel',
  'guide',
  'guild',
  'wards',
  'spires',
  'wonders',
  'mist',
  'compass',
  'landfall',
]
const fonts = {
  Cinzel: 'Cinzel-Bold.ttf',
  Source: 'SourceSans3-Bold.ttf',
  Medium: 'SourceSans3-Semibold.ttf',
}
const files = new Map()
function add(name, file, type) {
  files.set('/' + name, { body: readFileSync(join(__dirname, file)), contentType: type })
}
for (const name of artNames) {
  let ext = name === 'compass' ? 'svg' : 'webp'
  add(
    name,
    (name === 'landfall' ? '' : '../public/art/') + name + '.' + ext,
    ext === 'svg' ? 'image/svg+xml' : 'image/webp',
  )
}
for (const [name, file] of Object.entries(fonts)) add(name, '../public/fonts/' + file, 'font/ttf')
for (const file of ['film.mjs', 'draw.mjs', 'voyage-shot.mjs']) {
  add(file, file, 'text/javascript')
}
files.set('/', {
  body: '<!doctype html><html><meta charset="utf-8"><canvas width="1920" height="1080"></canvas></html>',
  contentType: 'text/html',
})
async function render() {
  const browser = await chromium.launch({ args: ['--disable-gpu'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
    page.on('pageerror', (e) => console.error(e))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      const local = url.origin === base && files.get(url.pathname)
      return local ? route.fulfill(local) : route.abort()
    })
    await page.goto(base)
    await page.evaluate(
      async ({ artNames, fonts }) => {
        let art = {}
        await Promise.all(
          artNames.map(async (name) => {
            const im = new Image()
            im.src = '/' + name
            await im.decode()
            art[name] = im
          }),
        )
        for (const font of fonts) {
          const face = new FontFace(font, 'url(/' + font + ')', { weight: '700' })
          document.fonts.add(await face.load())
        }
        document.fonts.add(await new FontFace('Source', 'url(/Medium)', { weight: '600' }).load())
        const { frame } = await import('/film.mjs')
        const canvas = document.querySelector('canvas')
        const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
        window.atTime = (t, quality) => {
          ctx.reset()
          ctx.imageSmoothingQuality = 'high'
          frame(ctx, art, t)
          return canvas.toDataURL('image/jpeg', quality).split(',')[1]
        }
      },
      { artNames, fonts: Object.keys(fonts) },
    )
    async function sample(t, q) {
      return Buffer.from(await page.evaluate(([t, q]) => window.atTime(t, q), [t, q]), 'base64')
    }
    if (times.length) {
      for (const t of times)
        writeFileSync(
          join(out, 'frame-' + String(Math.round(t * 100)).padStart(4, '0') + '.jpg'),
          await sample(t, 0.96),
        )
    } else {
      const encoder = spawn(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          '-framerate',
          '30',
          '-i',
          'pipe:0',
          '-vf',
          'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-colorspace',
          'bt709',
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-crf',
          '15',
          '-threads',
          '6',
          '-an',
          out,
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] },
      )
      const finished = once(encoder, 'close')
      for (let i = 0; i < 900; i++) {
        const jpeg = await sample(i / 30, 0.977)
        if (!encoder.stdin.write(jpeg)) await once(encoder.stdin, 'drain')
        if (i % 90 === 0) console.log(i + ' / 900')
      }
      encoder.stdin.end()
      if ((await finished)[0]) throw Error('Encoding failed')
    }
  } finally {
    await browser.close()
  }
}
render().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
