// Headless render check: serve the demo, seek to each scripted moment with window.__lanesKit.seek(t),
// assert the right pieces are on screen and nothing overflows, and save a screenshot per moment.
// Usage: node scripts/render-check.mjs [outDir] [--film]   (env CHROMIUM=/path/to/chrome overrides the browser)
// --film checks the demo film's script (demo/film-timeline.js, ?film) instead of the 27 s demo.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

const film = process.argv.includes('--film')
const { MOMENTS } = await import(film ? '../demo/film-timeline.js' : '../demo/timeline.js')
const out = process.argv.slice(2).find(a => !a.startsWith('--')) ?? 'shots'
mkdirSync(out, { recursive: true })
const server = await serve(0)
const base = `http://127.0.0.1:${server.address().port}/demo/`
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
let failed = 0
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failed++ }

try {
  for (const themeName of ['talk', 'canvas']) {
    for (const [width, label] of [[860, 'wide'], [420, 'narrow']]) {
      if (themeName === 'canvas' && label === 'narrow') continue
      const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2 })
      const errors = []
      page.on('pageerror', e => errors.push(String(e)))
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
      await page.goto(`${base}?capture&theme=${themeName}${film ? '&film' : ''}`)
      await page.waitForFunction(() => window.__lanesKit)
      for (const [name, t] of Object.entries(MOMENTS)) {
        if (label === 'narrow' && !['spinUp', 'bargeIn', 'answer'].includes(name)) continue
        await page.evaluate(s => window.__lanesKit.seek(s), t)
        const info = await page.evaluate(() => {
          const panel = document.getElementById('panel')
          const rect = el => el.getBoundingClientRect()
          const over = [...panel.querySelectorAll('.lk-row, .lk-entry, .lk-call')].filter(el => el.scrollWidth > el.clientWidth + 1).length
          const pr = rect(panel)
          const outside = [...panel.querySelectorAll('.lk-row, .lk-entry, .lk-orbit')].filter(el => { const r = rect(el); return r.right > pr.right + 1 || r.left < pr.left - 1 }).length
          return {
            orb: document.querySelector('.lk-orbit [data-orb]')?.getAttribute('data-orb'),
            planets: document.querySelectorAll('.lk-planet').length,
            rows: document.querySelectorAll('.lk-row').length,
            superseded: document.querySelectorAll('.lk-was').length,
            stale: document.querySelectorAll('.lk-entry[data-view="stale"]').length,
            dropped: document.querySelectorAll('.lk-entry[data-view="dropped"]').length,
            over, outside
          }
        })
        const file = join(out, `${themeName}-${label}-${String(t).padStart(4, '0')}-${name}.png`)
        await page.locator('#panel').screenshot({ path: file })
        console.log(`     ${file} ${JSON.stringify(info)}`)
        check(info.over === 0 && info.outside === 0, `${themeName}/${label} ${name}: no overflow`)
        if (name === 'idle') check(info.orb === 'idle' && info.planets === 0, 'idle: still orb, no planets')
        if (name === 'listening') check(info.orb === 'listening', 'listening orb')
        if (name === 'spinUp') check(info.planets >= 5 && info.rows >= 5, 'lanes spun up as planets + rows')
        if (name === 'supersede') check(info.superseded >= 1, 'correction shows superseded draft')
        if (name === 'bargeIn') check(info.stale >= 1 && info.dropped === 1, 'barge-in: stale epoch faded, late write dropped')
        if (name === 'answer') check(info.orb === 'answered', 'voice answers')
      }
      check(errors.length === 0, `${themeName}/${label}: no page errors ${errors.join(' | ')}`)
      await page.close()
    }
  }
} finally {
  await browser.close()
  server.close()
}
console.log(failed ? `${failed} check(s) failed` : 'render check passed')
process.exit(failed ? 1 : 0)
