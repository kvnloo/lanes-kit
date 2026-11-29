// Phone screenshots of the demo at a phone viewport (isMobile, touch, DPR 2), frame-exact via seek(t).
//   node scripts/phone-shots.mjs <outDir> <scenario:theme:t[:ui]>... [--w=390] [--h=844] [--dpr=2] [--root=<repo>] [--full]
// `ui` is the demo's ?ui= script with ';' for ',' (e.g. 8:history). --root serves another checkout
// (used for before/after pairs). Prints one JSON line per shot.
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const flag = (k, d) => { const f = args.find(x => x.startsWith(`--${k}=`)); return f ? f.split('=').slice(1).join('=') : d }
const [out, ...specs] = args.filter(a => !a.startsWith('--'))
const root = resolve(flag('root', fileURLToPath(new URL('..', import.meta.url))))
const W = Number(flag('w', 390)), H = Number(flag('h', 844)), DPR = Number(flag('dpr', 2))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }
mkdirSync(out, { recursive: true })
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '')
  const file = join(root, path.endsWith('/') || path === '' ? join(path, 'index.html') : path)
  if (!file.startsWith(root) || file.split(sep).includes('node_modules')) { res.writeHead(403).end(); return }
  let body
  try { body = await readFile(file) } catch { res.writeHead(404).end(); return }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const port = server.address().port
const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ['--force-color-profile=srgb'] })
let errs = 0
try {
  for (const spec of specs) {
    const [sc, th, t, ...rest] = spec.split(':')
    const ui = rest.join(':')
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true })
    const errors = []
    page.on('pageerror', e => errors.push(String(e)))
    await page.goto(`http://127.0.0.1:${port}/demo/?capture&scenario=${sc}&theme=${th}${ui ? `&ui=${encodeURIComponent(ui.replace(/;/g, ','))}` : ''}${flag('q', '') ? '&' + flag('q', '') : ''}`)
    await page.waitForFunction(() => window.__lanesKit)
    await page.evaluate(s => window.__lanesKit.seek(s), Number(t))
    await page.waitForTimeout(60)
    const file = join(out, `${sc}-${th}-${String(t).padStart(4, '0')}${ui ? '-' + ui.replace(/[^a-z0-9]+/gi, '_') : ''}.png`)
    await page.screenshot({ path: file, fullPage: args.includes('--full') })
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    console.log(JSON.stringify({ file, errors, pageHeight: height }))
    errs += errors.length
    await page.close()
  }
} finally { await browser.close(); server.close() }
process.exit(errs ? 1 : 0)
