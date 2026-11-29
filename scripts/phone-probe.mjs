// Debug probe: print the phone feed's rows (class, opacity, rect, text) at a scenario time.
//   node scripts/phone-probe.mjs <scenario> <theme> <t> [ui]
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

const [sc, th, t, ui] = process.argv.slice(2)
const server = await serve(0)
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await page.goto(`http://127.0.0.1:${server.address().port}/demo/?capture&scenario=${sc}&theme=${th}${ui ? `&ui=${encodeURIComponent(ui)}` : ''}`)
  await page.waitForFunction(() => window.__lanesKit)
  await page.evaluate(s => window.__lanesKit.seek(s), Number(t))
  const rows = await page.evaluate(() => [...document.querySelectorAll('.lk-know-list > li')].map(li => {
    const r = li.getBoundingClientRect()
    return { cls: li.className, view: li.dataset.view, op: getComputedStyle(li).opacity, y: Math.round(r.top), h: Math.round(r.height), text: li.textContent.slice(0, 60) }
  }))
  const list = await page.evaluate(() => { const r = document.querySelector('.lk-know-list').getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height) } })
  console.log(JSON.stringify({ list, rows }, null, 1))
} finally { await browser.close(); server.close() }
