// Frame-exact phone screen capture: seeks the demo per frame at a phone viewport (isMobile, DPR 2) and
// encodes an H.264 MP4 with ffmpeg (on PATH, or env FFMPEG).
//   node scripts/phone-clip.mjs <out.mp4> <scenario> <theme> <t0> <t1> [--ui=16:history;18:close] [--fps=30] [--w=390] [--h=844] [--workers=4]
import { mkdirSync, mkdtempSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

const args = process.argv.slice(2)
const flag = (k, d) => { const f = args.find(x => x.startsWith(`--${k}=`)); return f ? f.split('=').slice(1).join('=') : d }
const [out, sc, th, a, b] = args.filter(x => !x.startsWith('--'))
const fps = Number(flag('fps', 30)), W = Number(flag('w', 390)), H = Number(flag('h', 844)), workers = Number(flag('workers', 4))
const ui = flag('ui', '').replace(/;/g, ',')
const t0 = Number(a), t1 = Number(b)
const n = Math.round((t1 - t0) * fps)
mkdirSync(dirname(out), { recursive: true })
const frames = mkdtempSync(join(dirname(out), '.frames-'))
const server = await serve(0)
const url = `http://127.0.0.1:${server.address().port}/demo/?capture&scenario=${sc}&theme=${th}${ui ? `&ui=${encodeURIComponent(ui)}` : ''}`
const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ['--force-color-profile=srgb'] })
const errors = []
try {
  const pages = await Promise.all(Array.from({ length: workers }, async () => {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    page.on('pageerror', e => errors.push(String(e)))
    await page.goto(url)
    await page.waitForFunction(() => window.__lanesKit)
    return page
  }))
  let next = 0
  await Promise.all(pages.map(async page => {
    while (next < n) {
      const i = next++
      // Two rAFs after the seek so the compositor has rastered the new DOM before the shot.
      await page.evaluate(s => { window.__lanesKit.seek(s); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) }, t0 + i / fps)
      await page.screenshot({ type: 'jpeg', quality: 92, path: join(frames, `f${String(i).padStart(6, '0')}.jpg`) })
    }
  }))
} finally { await browser.close(); server.close() }
const got = readdirSync(frames).length
const ff = process.env.FFMPEG ?? 'ffmpeg'
const r = spawnSync(ff, ['-v', 'error', '-y', '-framerate', String(fps), '-i', join(frames, 'f%06d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'slow', '-movflags', '+faststart', out], { stdio: 'inherit' })
console.log(JSON.stringify({ out, frames: got, expected: n, fps, size: `${W * 2}x${H * 2}`, framesDir: frames, errors, ffmpeg: r.status }))
process.exit(errors.length || r.status || got !== n ? 1 : 0)
