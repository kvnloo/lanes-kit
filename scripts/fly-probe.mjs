// Probe: where does each backer dot start its flight, relative to its lane's chip / rail swatch?
//   node scripts/fly-probe.mjs [page] [t] [w] [h]   e.g. "stage.html?scenario=context-board&theme=talk&zoom=1.08&size=340&ph=810" 9.21 1920 1080
// Prints one line per in-flight dot: lane, distance (screen px) from the dot's centre to the swatch centre.
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

const [pg = 'index.html?capture&scenario=context-board&theme=talk', t = '9.21', w = '1440', h = '900'] = process.argv.slice(2)
const server = await serve(0)
const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) })
let worst = 0
try {
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } })
  await page.goto(`http://127.0.0.1:${server.address().port}/demo/${pg}`)
  await page.waitForFunction(() => window.__lanesKit)
  await page.evaluate(s => window.__lanesKit.seek(s), Number(t))
  await page.waitForTimeout(60)
  const rows = await page.evaluate(() => [...document.querySelectorAll('.lk-cb-fly[data-from]')].map(d => {
    const id = d.dataset.from
    const src = document.querySelector(`.lk-chips-host [data-lk-chip="${id}"] .lk-swatch, .lk-rail-host .lk-row[data-lane="${id}"] .lk-swatch`)
    const a = d.getBoundingClientRect(); const b = src?.getBoundingClientRect()
    return { id, r: getComputedStyle(d).getPropertyValue('--lk-r'), dist: b ? Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2) : null }
  }))
  for (const r of rows) { console.log(JSON.stringify(r)); if (Number(r.r) > 0.97) worst = Math.max(worst, r.dist ?? 1e9) }
  console.log(JSON.stringify({ dots: rows.length, worstStartDistancePx: Math.round(worst) }))
} finally { await browser.close(); server.close() }
