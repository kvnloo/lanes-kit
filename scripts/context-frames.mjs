// Frame-exact capture of the context-board scenario (demo/index.html, capture mode) for clips and filmstrips.
//   node scripts/context-frames.mjs <outDir> <t0> <t1> <fps> [--w=390 --h=844 --dpr=2 --theme=talk --q=extra&query --workers=4 --clip=x,y,w,h]
// Seeks window.__lanesKit.seek(t) per frame (no wall clock) and writes f000000.jpg... plus a receipt line.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

const [out, a, b, f] = process.argv.slice(2)
const flag = (k, d) => { const x = process.argv.find(y => y.startsWith(`--${k}=`)); return x ? x.split('=').slice(1).join('=') : d }
const w = Number(flag('w', 390)); const h = Number(flag('h', 844)); const dpr = Number(flag('dpr', 2))
const phone = w < 600
const t0 = Number(a); const t1 = Number(b); const fps = Number(f)
const clip = flag('clip', null)?.split(',').map(Number)
mkdirSync(out, { recursive: true })
const server = await serve(0)
const url = `http://127.0.0.1:${server.address().port}/demo/${flag('page', 'index.html')}?capture&scenario=context-board&theme=${flag('theme', 'talk')}${flag('q', '') ? '&' + flag('q', '') : ''}`
const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ['--force-color-profile=srgb'] })
const errors = []
async function open() {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: phone, hasTouch: phone })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(url)
  await page.waitForFunction(() => window.__lanesKit)
  return page
}
const n = Math.max(1, Math.round((t1 - t0) * fps))
const workers = Number(flag('workers', 4))
try {
  const pages = await Promise.all(Array.from({ length: workers }, open))
  let next = 0
  await Promise.all(pages.map(async page => {
    while (next < n) {
      const i = next++
      await page.evaluate(s => window.__lanesKit.seek(s), t0 + i / fps)
      await page.screenshot({ type: 'jpeg', quality: 92, path: join(out, `f${String(i).padStart(6, '0')}.jpg`), ...(clip ? { clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3] } } : {}) })
    }
  }))
  console.log(JSON.stringify({ frames: n, fps, t0, t1, w, h, dpr, errors }))
} finally {
  await browser.close()
  server.close()
}
process.exit(errors.length ? 1 : 0)
