// Browser check for the jarvis-orb adapter's WebGL build (the unit tests cover the maths and the vector build in node):
//   - the three.js scene is live and draws a lit orb for every state (not blank, bright core, transparent corners)
//   - frame-exact: the same (state, t) gives the same bytes, in any order of asking, across an error/normal palette switch
//   - the moods look different from each other, and t moves the orb; reduced motion holds still
//   - the demo and the 1080p film stage with ?orb=jarvis seek to identical pixels twice, with no page errors
// Usage: node scripts/jarvis-check.mjs [outDir]   (env CHROMIUM=/path/to/chrome overrides the browser)
import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

const out = process.argv.slice(2).find(a => !a.startsWith('--')) ?? 'shots-jarvis'
mkdirSync(out, { recursive: true })
const server = await serve(0)
const base = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) })
let passed = 0
let failed = 0
const check = (ok, msg) => { if (!ok) { console.log(`FAIL ${msg}`); failed++ } else passed++ }
const sha = b => createHash('sha256').update(b).digest('hex').slice(0, 12)
const STATES = ['idle', 'listening', 'thinking', 'speaking', 'answered', 'verified', 'barge-in', 'error']

try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(`${base}/demo/?capture&orb=jarvis`)
  await page.waitForFunction(() => window.__lanesKit && window.__jarvisOrb)
  check(await page.evaluate(() => window.__jarvisOrb.jarvisRenderer()) === 'webgl', 'the three.js scene is live (WebGL available)')

  // Everything below runs in the page, on the real adapter and theme.
  const report = await page.evaluate(async STATES => {
    const { THEMES } = await import('/dist/lanes-kit.js')
    const { jarvisOrbAdapter: ad, setJarvisRenderer } = window.__jarvisOrb
    const th = THEMES.jarvis
    const cap = { cx: 100, cy: 100, size: 84, theme: th }
    const frame = (state, t, extra = {}) => { ad.clearCache(); return ad.marks(state, t, { ...cap, ...extra }) }
    const url = m => /href="(data:[^"]+)"/.exec(m)?.[1] ?? null
    const pixels = async u => {
      const img = new Image(); img.src = u; await img.decode()
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const g = c.getContext('2d'); g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height).data
      const at = (x, y) => { const i = (Math.floor(y * c.height) * c.width + Math.floor(x * c.width)) * 4; return d[i + 3] }
      let lit = 0, sum = 0
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 24) lit++; sum += (d[i] + d[i + 1] + d[i + 2]) * d[i + 3] }
      return { w: c.width, lit: lit / (c.width * c.height), core: at(0.5, 0.5), corner: Math.max(at(0.02, 0.02), at(0.98, 0.02), at(0.02, 0.98), at(0.98, 0.98)), energy: sum / (d.length / 4) }
    }
    const r = { states: {}, ms: [] }
    for (const s of STATES) {
      const t0 = performance.now(); const m = frame(s, 6, { prev: 'idle', since: 1 }); r.ms.push(performance.now() - t0)
      const u = url(m)
      r.states[s] = u ? { ...(await pixels(u)), len: u.length, hash: u.slice(-64) } : null
    }
    // frame-exact: twice, then in a scrambled order, then across the error tint
    const a = url(frame('thinking', 4.25, { prev: 'idle', since: 2 }))
    for (const t of [9, 0.1, 7, 3]) frame('verified', t, { prev: 'thinking', since: 1 })
    frame('error', 8, { prev: 'thinking', since: 1 })
    const b = url(frame('thinking', 4.25, { prev: 'idle', since: 2 }))
    r.exact = a === b && a !== null
    r.moves = url(frame('thinking', 2)) !== url(frame('thinking', 2.5))
    r.reduceHolds = url(frame('thinking', 1, { reduce: true })) === url(frame('thinking', 8, { reduce: true }))
    r.reduceDiffersFromMotion = url(frame('thinking', 1, { reduce: true })) !== url(frame('thinking', 1))
    // the vector build is still reachable and different from the WebGL frame
    setJarvisRenderer('vector'); const v = frame('thinking', 4.25); setJarvisRenderer('auto')
    r.vector = !/<image/.test(v) && /<circle/.test(v)
    r.webglMarks = /<image/.test(frame('thinking', 4.25))
    return r
  }, STATES)
  for (const s of STATES) {
    const p = report.states[s]
    check(p && p.core > 100 && p.lit > 0.02 && p.corner < 8, `${s}: a lit orb with a bright core and clear corners ${JSON.stringify(p && { lit: +p.lit.toFixed(3), core: p.core, corner: p.corner })}`)
  }
  const idleE = report.states.idle.energy
  check(report.states.thinking.energy > idleE, 'thinking is brighter than idle')
  check(report.states.verified.energy > idleE, 'success is brighter than idle')
  check(new Set(['idle', 'thinking', 'answered', 'barge-in', 'error'].map(s => report.states[s].hash)).size === 5, 'the moods and the error tone all draw differently')
  check(report.exact, 'frame-exact: the same (state, t) is the same bytes, in any order and across the error tint')
  check(report.moves, 't moves the orb')
  check(report.reduceHolds && report.reduceDiffersFromMotion, 'reduce holds one pose (the settled one)')
  check(report.vector && report.webglMarks, 'WebGL marks embed an <image>; the vector build is one call away')
  report.ms.shift() // the first frame builds the scene (shaders, geometry); the film seeks, so only steady frames are timed
  // Software GL (SwiftShader) here; a GPU draws the same frame in a fraction of this. The budget guards a seek, not the live loop.
  check(Math.max(...report.ms) < 400, `a steady frame draws in ${Math.round(Math.max(...report.ms))} ms on software GL (budget 400 ms for a seek)`)

  // prefers-reduced-motion in the real mount: one frame per change, no loop.
  const rp = await browser.newPage({ viewport: { width: 400, height: 400 } })
  await rp.emulateMedia({ reducedMotion: 'reduce' })
  await rp.goto(`${base}/demo/?capture&orb=jarvis`)
  await rp.waitForFunction(() => window.__lanesKit && window.__jarvisOrb)
  const rm = await rp.evaluate(async () => {
    const { mountVoiceOrb } = await import('/dist/lanes-kit.js')
    const el = document.createElement('div'); document.body.append(el)
    const orb = mountVoiceOrb(el, { theme: 'jarvis', orb: 'jarvis-orb', state: 'thinking' })
    orb.seek(1); const a = el.innerHTML
    orb.seek(8); const b = el.innerHTML
    await new Promise(r => setTimeout(r, 400))
    return { same: a === b, real: /<image/.test(a) }
  })
  check(rm.real && rm.same, 'prefers-reduced-motion: the mounted orb holds one frame as t moves')
  await rp.close()

  // The demo and the film stage seek to identical pixels, twice, in any order.
  const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))))
  // The orb (the .lk-orbit element) must be byte-identical; the whole panel may differ only by sub-visible raster
  // noise at a corner (a handful of pixels, a few levels), which Chromium's gradient and rounded-corner raster adds.
  const diffPixels = (p, a, b) => p.evaluate(async ([x, y]) => {
    const load = async b64 => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data }
    const [da, db] = [await load(x), await load(y)]
    let n = 0, max = 0
    for (let k = 0; k < da.length; k += 4) { const d = Math.max(Math.abs(da[k] - db[k]), Math.abs(da[k + 1] - db[k + 1]), Math.abs(da[k + 2] - db[k + 2])); if (d > 12) n++; if (d > max) max = d }
    return { n, max }
  }, [a.toString('base64'), b.toString('base64')])
  const shot = async (url, ts, w, h) => {
    const p = await browser.newPage({ viewport: { width: w, height: h } })
    p.on('pageerror', e => errors.push(String(e)))
    await p.goto(url)
    await p.waitForFunction(() => window.__lanesKit)
    const first = {}
    const res = { orbBad: [], panelBad: [], panelNoise: 0 }
    for (const t of [...ts, ...ts.slice().reverse()]) {
      await p.evaluate(s => window.__lanesKit.seek(s), t)
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))))
      const orb = await p.locator('#panel .lk-orbit').first().screenshot()
      const panel = await p.locator('#panel').screenshot()
      if (first[t]) {
        if (sha(first[t].orb) !== sha(orb)) res.orbBad.push(t)
        if (sha(first[t].panel) !== sha(panel)) {
          const d = await diffPixels(p, first[t].panel, panel)
          res.panelNoise = Math.max(res.panelNoise, d.max)
          if (d.n > 0) res.panelBad.push([t, d])
        }
      } else first[t] = { orb, panel }
    }
    await p.close()
    return res
  }
  void settle
  for (const [name, url, w, h] of [
    ['demo', `${base}/demo/?capture&orb=jarvis`, 1200, 900],
    ['stage', `${base}/demo/stage.html?orb=jarvis&scenario=ci-triage`, 1920, 1080]
  ]) {
    const r = await shot(url, [3, 6.4, 11.2, 15.4, 23], w, h)
    check(r.orbBad.length === 0, `${name} (?orb=jarvis): the orbit (orb + lanes) is byte-identical on a repeat seek, in any order ${JSON.stringify(r.orbBad)}`)
    check(r.panelBad.length === 0, `${name} (?orb=jarvis): the whole panel matches on a repeat seek (noise <= 12 levels: ${r.panelNoise}) ${JSON.stringify(r.panelBad)}`)
  }
  check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(' | ')}`)
  writeFileSync(join(out, 'jarvis-check.json'), JSON.stringify({ passed, failed, report: { ...report, states: Object.fromEntries(Object.entries(report.states).map(([k, v]) => [k, { ...v, hash: undefined }])) } }, null, 2))
} finally {
  await browser.close()
  server.close()
}
console.log(`jarvis check: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
