// Renders Came Tuesday in a clean, offline headless Chrome over CDP pipe.
// Loads all art, fonts, and ES modules directly from local disk via file://
// (zero port binding, zero network, zero Playwright install required).
//   node render.cjs FOLDER 1.5 17.5 ...   individual JPEG stills
//   node render.cjs OUT.mp4               full 1080p picture stream (no audio)
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')

const FPS = 30
const PAGES = Number(process.env.PAGES || 4)
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const gpu =
  process.env.SOFTWARE === '1'
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : ['--use-angle=metal', '--enable-gpu-rasterization', '--ignore-gpu-blocklist']

const out = process.argv[2]
const times = process.argv.slice(3).map(Number)
const here = (...p) => join(__dirname, ...p)
const root = (...p) => join(__dirname, '../..', ...p)

// Map every named painting to its local file:// URL.
const fineNames = ['kingdom-wild', 'kingdom-0', 'golden-age', 'chart']
const artNames = [
  'kingdom', 'reach', 'coast', 'isles', 'caravel', 'council-hall',
  'guild', 'works', 'wonders', 'cargo', 'mist', 'errands',
  'courier', 'harbormaster', 'chronicler', 'guide', 'warden', 'architect',
  'town', 'blossom', 'lemon', 'spires', 'wards', 'cottages', 'terraces',
  'towers', 'props', 'wares', 'townsfolk', 'chart-order',
  'clearing-crownlands', 'village-crownlands',
] // prettier-ignore
const svgNames = ['compass', 'quill', 'lantern']

const assetUrls = {}
for (const name of fineNames) assetUrls[name] = pathToFileURL(root('public/art/fine', name + '.webp')).href
for (const name of artNames) assetUrls[name] = pathToFileURL(root('public/art', name + '.webp')).href
for (const name of svgNames) assetUrls[name] = pathToFileURL(root('public/art', name + '.svg')).href
for (const folder of [here('../mostly-grass/cast'), here('../mostly-grass/props'), root('prologue/cast')]) {
  for (const file of readdirSync(folder)) {
    if (!file.endsWith('.webp')) continue
    assetUrls[file.slice(0, -5)] = pathToFileURL(join(folder, file)).href
  }
}
assetUrls['burnt-neutral'] = pathToFileURL(here('../landfall.webp')).href

const fontUrls = {
  Cinzel: pathToFileURL(root('public/fonts/Cinzel-Bold.ttf')).href,
  Source: pathToFileURL(root('public/fonts/SourceSans3-Bold.ttf')).href,
  Medium: pathToFileURL(root('public/fonts/SourceSans3-Semibold.ttf')).href,
}
const filmUrl = pathToFileURL(here('film.mjs')).href

function launchChrome(userDir) {
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-crash-reporter',
      '--disable-background-networking',
      '--disable-default-apps',
      '--disable-extensions',
      '--disable-sync',
      '--allow-file-access-from-files',
      '--disable-web-security',
      '--metrics-recording-only',
      '--mute-audio',
      '--window-size=1920,1080',
      ...gpu,
      `--user-data-dir=${userDir}`,
      '--remote-debugging-pipe',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  )
  let buf = ''
  let nextId = 0
  const pending = new Map()
  const listeners = new Map()

  proc.stdio[4].on('data', (chunk) => {
    buf += chunk.toString('utf8')
    let idx
    while ((idx = buf.indexOf('\0')) !== -1) {
      const raw = buf.slice(0, idx)
      buf = buf.slice(idx + 1)
      if (!raw) continue
      const msg = JSON.parse(raw)
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`))
        else resolve(msg.result)
      } else if (msg.method) {
        const key = `${msg.sessionId || ''}:${msg.method}`
        const fns = listeners.get(key)
        if (fns) for (const fn of fns) fn(msg.params)
      }
    }
  })

  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId
      pending.set(id, { resolve, reject })
      const payload = { id, method, params }
      if (sessionId) payload.sessionId = sessionId
      proc.stdio[3].write(JSON.stringify(payload) + '\0')
    })

  const on = (sessionId, method, fn) => {
    const key = `${sessionId || ''}:${method}`
    if (!listeners.has(key)) listeners.set(key, [])
    listeners.get(key).push(fn)
  }

  return { proc, send, on }
}

async function studio(count) {
  const userDir = mkdtempSync(join(tmpdir(), 'meridian-chrome-'))
  const htmlPath = join(userDir, 'stage.html')
  writeFileSync(htmlPath, '<!doctype html><html><meta charset="utf-8"><canvas width="1920" height="1080"></canvas></html>')
  const stageUrl = pathToFileURL(htmlPath).href

  const { proc, send, on } = launchChrome(userDir)
  const { targetInfos } = await send('Target.getTargets')
  const firstPage = targetInfos.find((t) => t.type === 'page')
  const targetIds = [firstPage.targetId]
  for (let i = 1; i < count; i++) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    targetIds.push(targetId)
  }

  const initPage = async (targetId) => {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    await send('Page.enable', {}, sessionId)
    await send('Runtime.enable', {}, sessionId)
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sessionId)

    on(sessionId, 'Runtime.exceptionThrown', (ev) => {
      console.error('PAGE EXCEPTION:', ev.exceptionDetails?.exception?.description || ev.exceptionDetails?.text)
    })
    on(sessionId, 'Runtime.consoleAPICalled', (ev) => {
      if (ev.type === 'error') console.error('CONSOLE ERROR:', ev.args.map((a) => a.value || a.description).join(' '))
    })

    const loaded = new Promise((resolve) => on(sessionId, 'Page.loadEventFired', resolve))
    await send('Page.navigate', { url: stageUrl }, sessionId)
    await loaded

    const setupExpr = `(async () => {
      const assetUrls = ${JSON.stringify(assetUrls)};
      const fontUrls = ${JSON.stringify(fontUrls)};
      const art = {};
      await Promise.all(Object.entries(assetUrls).map(async ([name, url]) => {
        const im = new Image();
        await new Promise((ok, bad) => {
          im.onload = ok;
          im.onerror = () => bad(new Error('Image load failed: ' + name + ' (' + url + ')'));
          im.src = url;
        });
        art[name] = im;
      }));
      for (const [name, url] of Object.entries(fontUrls)) {
        document.fonts.add(await new FontFace(name, 'url(' + JSON.stringify(url) + ')', { weight: '700' }).load());
      }
      const { frame } = await import(${JSON.stringify(filmUrl)});
      const canvas = document.querySelector('canvas');
      const ctx = canvas.getContext('2d', { alpha: false });
      window.atTime = (t, quality) => {
        ctx.reset();
        ctx.imageSmoothingQuality = 'high';
        frame(ctx, art, t);
        return canvas.toDataURL('image/jpeg', quality).split(',')[1];
      };
      return true;
    })()`
    const res = await send('Runtime.evaluate', { expression: setupExpr, awaitPromise: true, returnByValue: true }, sessionId)
    if (res.exceptionDetails) {
      throw new Error('Setup failed: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text))
    }

    return async (t, q) => {
      const r = await send('Runtime.evaluate', { expression: `window.atTime(${t}, ${q})`, returnByValue: true }, sessionId)
      if (r.exceptionDetails) {
        throw new Error(`Frame ${t}s failed: ` + (r.exceptionDetails.exception?.description || r.exceptionDetails.text))
      }
      return Buffer.from(r.result.value, 'base64')
    }
  }

  const close = () => {
    try {
      proc.kill('SIGTERM')
    } catch {}
    try {
      rmSync(userDir, { recursive: true, force: true })
    } catch {}
  }

  try {
    const pages = await Promise.all(targetIds.map(initPage))
    return { pages, close }
  } catch (e) {
    close()
    throw e
  }
}

async function stills() {
  if (!existsSync(out)) mkdirSync(out, { recursive: true })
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
    film.close()
  }
}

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

  let stopped = false
  let written = 0
  const finished = once(encoder, 'close').then(([code]) => {
    stopped = true
    if (code || written < total) throw Error(`ffmpeg stopped early (code=${code}, written=${written}/${total})`)
  })
  encoder.stdin.on('error', () => {})

  const ready = new Map()
  const waiting = new Map()
  let next = 0
  const frame = (i) => (ready.has(i) ? null : new Promise((go) => waiting.set(i, go)))
  const t0 = Date.now()
  try {
    const drawn = Promise.all([
      ...film.pages.map(async (sample) => {
        while (next < total && !stopped) {
          const i = next++
          while (i > written + 12 && !stopped) await new Promise((go) => setTimeout(go, 15))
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
          if ((written + 1) % 150 === 0 || written + 1 === total) {
            const elapsed = ((Date.now() - t0) / 1000).toFixed(1)
            process.stderr.write(`Rendered ${written + 1}/${total} frames (${elapsed}s)\n`)
          }
        }
        encoder.stdin.end()
      })(),
    ])
    await Promise.race([finished, drawn.then(() => finished)])
  } finally {
    film.close()
  }
}

;(times.length ? stills() : movie()).catch((e) => {
  console.error(e)
  process.exitCode = 1
})
