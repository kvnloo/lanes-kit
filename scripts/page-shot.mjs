// Screenshot any URL at a viewport: node scripts/page-shot.mjs <url> <out.png> <w> <h> [--dpr=2] [--mobile] [--full]
import { chromium } from 'playwright-core'
const [url, out, w, h] = process.argv.slice(2)
const flag = (k, d) => { const f = process.argv.find(x => x.startsWith(`--${k}=`)); return f ? f.split('=')[1] : d }
const mobile = process.argv.includes('--mobile')
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {})
try {
  const ctx = await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: Number(flag('dpr', 1)), isMobile: mobile, hasTouch: mobile })
  const page = await ctx.newPage()
  await page.goto(url, { waitUntil: 'networkidle' })
  const sw = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  await page.screenshot({ path: out, fullPage: process.argv.includes('--full') })
  console.log(out, JSON.stringify({ scrollWidth: sw[0], innerWidth: sw[1] }))
} finally { await browser.close() }
