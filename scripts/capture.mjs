// Frame-exact capture of the 1080p stage (demo/stage.html) with headless Chromium.
//   node scripts/capture.mjs shots <outDir> <scenario|state:<id>> <theme> <t1,t2,...> [--w=1600]
//   node scripts/capture.mjs frames <framesDir> <scenario|state:<id>> <theme> <t0> <t1> [--fps=60] [--workers=4] [--from=0]
// `frames` seeks window.__lanesKit.seek(t) for every frame (no wall clock), writes f000000.jpg..., and prints
// a JSON receipt: frame count and the worst layout seen (panel bottom/right vs the frame, overflowing rows).
// Encode with ffmpeg from the numbered JPEGs. Env CHROMIUM=/path/to/chrome-headless-shell picks the browser.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

//   node scripts/capture.mjs page <out.png> <demo page + query> <width> <height> [--full] [--wall=<s>]
//   (any demo page, e.g. "gallery.html?scenario=council-dispute&t=18&paused"; --wall seeks the states strip)
const [mode, out, what, themeName, a1, a2] = process.argv.slice(2)
const flag = (k, d) => { const f = process.argv.find(x => x.startsWith(`--${k}=`)); return f ? f.split('=').slice(1).join('=') : d }
const server = await serve(0)
const port = server.address().port
if (mode === 'page') {
  const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ['--force-color-profile=srgb'] })
  const errs = []
  try {
    const page = await browser.newPage({ viewport: { width: Number(themeName), height: Number(a1) }, deviceScaleFactor: Number(flag('dpr', 1)) })
    page.on('pageerror', e => errs.push(String(e)))
    await page.goto(`http://127.0.0.1:${port}/demo/${what}`)
    await page.waitForFunction(() => window.__lanesKit)
    await page.evaluate(w => { window.__lanesKit.pause?.(); if (w != null) window.__lanesKit.states?.(Number(w)) }, flag('wall', null))
    await page.waitForTimeout(150)
    await page.evaluate(w => { if (w != null) window.__lanesKit.states?.(Number(w)) }, flag('wall', null))
    await page.screenshot({ path: out, fullPage: process.argv.includes('--full') })
    console.log(out, JSON.stringify({ errors: errs }))
  } finally { await browser.close(); server.close() }
  process.exit(errs.length ? 1 : 0)
}
mkdirSync(out, { recursive: true })
const src = what.startsWith('state:') ? `state=${what.slice(6)}` : `scenario=${what}`
const extra = flag('q', '')
const url = `http://127.0.0.1:${port}/demo/stage.html?${src}&theme=${themeName}${extra ? '&' + extra : ''}`
const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ['--force-color-profile=srgb', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
const errors = []
async function open() {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url)
  await page.waitForFunction(() => window.__ready === true)
  return page
}
const worst = { bottom: 0, right: 0, left: 1e9, over: 0 }
const note = l => { worst.bottom = Math.max(worst.bottom, l.bottom); worst.right = Math.max(worst.right, l.right); worst.left = Math.min(worst.left, l.left); worst.over = Math.max(worst.over, l.over) }
try {
  if (mode === 'shots') {
    // Full 1920x1080 PNGs; downscale (e.g. to 1600 px) with ffmpeg afterwards.
    const page = await open()
    for (const t of a1.split(',').map(Number)) {
      await page.evaluate(s => window.__lanesKit.seek(s), t)
      const l = await page.evaluate(() => window.__lanesKit.layout())
      note(l)
      const file = join(out, `${what.replace(':', '-')}-${themeName}-${t.toFixed(1).padStart(4, '0')}.png`)
      await page.screenshot({ type: 'png', path: file })
      console.log(file, JSON.stringify(l))
    }
  } else if (mode === 'frames') {
    const fps = Number(flag('fps', 60))
    const t0 = Number(a1)
    const t1 = Number(a2)
    const from = Number(flag('from', 0))
    const n = Math.round((t1 - t0) * fps)
    const workers = Number(flag('workers', 4))
    const pages = await Promise.all(Array.from({ length: workers }, open))
    let next = 0
    await Promise.all(pages.map(async page => {
      while (next < n) {
        const i = next++
        const t = t0 + i / fps
        await page.evaluate(s => window.__lanesKit.seek(s), t)
        if (i % 15 === 0) note(await page.evaluate(() => window.__lanesKit.layout()))
        await page.screenshot({ type: 'jpeg', quality: 93, path: join(out, `f${String(from + i).padStart(6, '0')}.jpg`) })
      }
    }))
    console.log(JSON.stringify({ frames: n, from, fps, t0, t1, worst, errors }))
  }
} finally {
  await browser.close()
  server.close()
}
if (errors.length) { console.error('page errors:', errors.slice(0, 5).join(' | ')); process.exit(1) }
