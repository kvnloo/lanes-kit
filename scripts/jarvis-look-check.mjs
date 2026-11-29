// Browser check for the Jarvis design language (theme `jarvis`, orb `jarvis-orb`), desktop and phone:
//   look   - every label is >= 14 px on screen (HTML and SVG text), tags track 0.06em, lane chips and rail rows carry a
//            sub-orb dot with the state glyph kept for assistive tech only, CHANGED uses the orb's rose (#CC4466 family),
//            amber is not on a card, no backdrop-filter, no sideways scroll, the mote field / wakes / epoch dust are drawn,
//            dipole loops on desktop only
//   bloom  - the text-safe bloom gate: with every text colour made transparent the pixels under each text rect (the
//            orb canvas, the dust, the glass, the theme wash) stay at luminance <= 0.087 under fg text (7:1) and <= 0.029
//            under muted text (4.5:1); other text is held to 4.5:1 against its own colour. Worst case included: the
//            `compact` reaction (the orb's brightest) and the board's busiest moments.
// Usage: node scripts/jarvis-look-check.mjs [outDir] [--only=look|bloom]   (env CHROMIUM=/path/to/chrome overrides the browser)
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

const args = process.argv.slice(2)
const out = args.find(a => !a.startsWith('--')) ?? 'shots-jarvis-look'
const only = args.find(a => a.startsWith('--only='))?.slice(7) ?? 'all'
mkdirSync(out, { recursive: true })
const server = await serve(0)
const base = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-color-profile=srgb'], ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) })
let passed = 0
let failed = 0
const check = (ok, msg) => { if (!ok) { console.log(`FAIL ${msg}`); failed++ } else passed++ }
const errors = []

const VIEWPORTS = [
  ['desktop', { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]
]
const SCENES = [
  ['context-board', [3, 9.5, 14, 26.4, 29.4, 34, 41]],
  ['ci-triage', [3, 6.4, 11.2, 15.4, 18, 23]]
]

// Text rects + the facts about each text-bearing element, read in the page.
const READ = () => {
  const root = document.querySelector('.lk-root')
  // text counts when it is readable: shown, and not fading in or out (effective opacity >= 0.5)
  const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; let o = 1; for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') return false; o *= Number(s.opacity) } return o >= 0.5 }
  const lum = c => { const m = /rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(c); if (!m) return 0.9; const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(+m[1]) + 0.7152 * f(+m[2]) + 0.0722 * f(+m[3]) }
  const rows = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue.trim()) continue
    const el = node.parentElement
    if (!el || el.closest('title, script, style') || !vis(el)) continue
    const svg = el.closest('svg')
    const cs = getComputedStyle(el)
    let px = parseFloat(cs.fontSize)
    if (svg && el.ownerSVGElement) { const m = el.getScreenCTM(); px = parseFloat(el.getAttribute('font-size') || cs.fontSize) * (m ? m.a : 1) }
    const range = document.createRange(); range.selectNodeContents(node)
    let rects = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1).map(r => [r.left, r.top, r.width, r.height])
    // a board card clips its content (clip-path): text outside the card's box while it opens or closes is not drawn
    const card = el.closest('.lk-cb-card')
    if (card) { const c = card.getBoundingClientRect(); rects = rects.filter(([x, y, w, h]) => Math.min(y + h, c.bottom - 1) - Math.max(y, c.top + 1) >= 0.6 * h) }
    if (!rects.length) continue
    const fill = svg ? getComputedStyle(el).fill : cs.color
    const clip = cs.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || cs.color === 'rgba(0, 0, 0, 0)'
    rows.push({ text: node.nodeValue.trim().slice(0, 40), px, ls: parseFloat(cs.letterSpacing) || 0, upper: cs.textTransform === 'uppercase', mono: /mono|menlo|courier/i.test(cs.fontFamily) && !/inter/i.test(cs.fontFamily.split(',')[0]), cls: el.className?.baseVal ?? el.className, L: clip ? 0.4 : lum(fill), color: fill, rects, svg: Boolean(svg) })
  }
  const bad = []
  for (const el of root.querySelectorAll('*')) { const s = getComputedStyle(el); if ((s.backdropFilter && s.backdropFilter !== 'none') || (s.webkitBackdropFilter && s.webkitBackdropFilter !== 'none')) bad.push(el.className) }
  return { rows, backdrop: bad, sw: document.documentElement.scrollWidth, iw: innerWidth }
}

const LABEL_CLASS = /\b(lk-micro|lk-role|lk-pill|lk-badge|lk-status|lk-tag|lk-epoch|lk-conf|lk-was-tag|lk-council-chip|lk-sheet-title|lk-know-bump|lk-bump|lk-cb-tag|lk-cb-speaking|lk-cb-conf|lk-cb-was-tag|lk-vs-sum)\b/

const worst = { ratio: 0 }
const probePage = await browser.newPage()
try {
  for (const [vpName, vp] of VIEWPORTS) {
    for (const [scene, times] of SCENES) {
      const page = await browser.newPage(vp)
      page.on('pageerror', e => errors.push(String(e)))
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
      await page.goto(`${base}/demo/?capture&theme=jarvis&scenario=${scene}${scene === 'context-board' ? '' : '&board=v1'}`)
      await page.waitForFunction(() => window.__lanesKit && window.__jarvisOrb)
      // the busiest moments: the orb's `compact` reaction (bump) and a conflict, from the scenario's own events
      const extra = await page.evaluate(async scene => {
        const m = await import('/demo/scenarios.js')
        const cb = scene === 'context-board' ? (await import('/demo/context-board.js')).contextBoard : m.SCENARIOS[scene]
        const v = cb.viewAt(cb.duration ?? 40)
        const ts = []
        for (const f of v.fx ?? []) if (f.kind === 'bump' || f.kind === 'conflict') ts.push(f.at + 0.6, f.at + 1.4)
        return ts.filter(t => t < (cb.duration ?? 60)).slice(0, 4)
      }, scene)
      const sampled = [...times, ...extra]
      const lookSeen = { jdot: 0, field: 0, wakes: 0, loops: 0, rose: 0, needs: 0 }
      for (const t of sampled) {
        await page.evaluate(s => window.__lanesKit.seek(s), t)
        await page.waitForTimeout(120)
        const info = await page.evaluate(READ)
        const tag = `${vpName} ${scene} t=${t}`
        if (only !== 'bloom') {
          const small = info.rows.filter(r => r.px < 13.99)
          check(small.length === 0, `${tag}: every label is >= 14 px (smallest ${info.rows.map(r => r.px).sort((a, b) => a - b)[0]?.toFixed(2)} px${small[0] ? `: "${small[0].text}" ${small[0].px.toFixed(1)}px` : ''})`)
          const loose = info.rows.filter(r => r.upper && r.mono && LABEL_CLASS.test(String(r.cls)) && Math.abs(r.ls / r.px - 0.06) > 0.006)
          check(loose.length === 0, `${tag}: tags track 0.06em${loose[0] ? ` ("${loose[0].text}" ${(loose[0].ls / loose[0].px).toFixed(3)}em)` : ''}`)
          check(info.backdrop.length === 0, `${tag}: no backdrop-filter ${JSON.stringify(info.backdrop.slice(0, 2))}`)
          check(info.sw <= info.iw, `${tag}: no sideways scroll (${info.sw} > ${info.iw})`)
          const facts = await page.evaluate(() => {
            const chips = [...document.querySelectorAll('.lk-chip')]
            const rows = [...document.querySelectorAll('.lk-row')]
            const g = el => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height } }
            return {
              chips: chips.length, chipDots: chips.filter(c => c.querySelector('.lk-jdot')).length, chipSwatch: chips.filter(c => c.querySelector('.lk-swatch')).length,
              chipTitle: chips.every(c => /·/.test(c.title) && c.title.length > 8), glyphDrawn: chips.filter(c => g(c.querySelector('.lk-chip-state')).w > 2).length,
              chipH: chips.filter(c => /transform:scale\(1\.00\)/.test(c.getAttribute('style') ?? '')).map(c => g(c).h), rowDots: rows.filter(r => r.querySelector('.lk-jdot')).length, rows: rows.length,
              field: document.querySelectorAll('.lk-field').length, rings: document.querySelectorAll('.lk-track.lk-field').length, wakes: document.querySelectorAll('.lk-wakes circle').length, loops: document.querySelectorAll('.lk-loops').length,
              oldRings: document.querySelectorAll('circle.lk-track').length, epochDash: document.querySelectorAll('circle.lk-epoch-ring').length,
              changed: [...document.querySelectorAll('.lk-cb-card[data-kind="changed"]')].map(c => ({ tag: getComputedStyle(c.querySelector('.lk-cb-tag')).color, left: getComputedStyle(c).borderLeftColor, w: getComputedStyle(c).borderLeftWidth })),
              needs: document.querySelectorAll('.lk-cb-card[data-kind="needs"]').length
            }
          })
          if (facts.chips) {
            check(facts.chipDots === facts.chips && facts.chipSwatch === 0, `${tag}: every lane chip's dot is its sub-orb (${facts.chipDots}/${facts.chips}, no flat swatch)`)
            check(facts.glyphDrawn === 0 && facts.chipTitle, `${tag}: the state glyph is not drawn (kept as the accessible name) and the title names the state`)
            check(facts.chipH.every(h => h >= 39.5), `${tag}: chips are >= 40 px tall (${facts.chipH.map(h => h.toFixed(1)).join(',')})`)
          }
          if (facts.rows) check(facts.rowDots === facts.rows, `${tag}: every rail row's dot is its sub-orb`)
          check(facts.oldRings === 0 && facts.epochDash === 0, `${tag}: no stroked rings: the orbit is a mote field (${facts.oldRings} rings, ${facts.epochDash} epoch strokes)`)
          check(facts.field >= 1, `${tag}: the field is drawn (${facts.field} groups)`)
          if (vpName === 'phone') check(facts.loops === 0, `${tag}: no dipole loops on a phone (mote bands only)`)
          for (const c of facts.changed) {
            check(c.tag === 'rgb(255, 138, 166)' && c.w === '1px', `${tag}: CHANGED uses the orb's rose, not amber (${c.tag}, left border ${c.w})`)
            lookSeen.rose++
          }
          lookSeen.jdot += facts.chipDots + facts.rowDots; lookSeen.field += facts.rings; lookSeen.wakes += facts.wakes; lookSeen.loops += facts.loops; lookSeen.needs += facts.needs
        }
        if (only !== 'look') {
          // ---- bloom gate: text made transparent, pixels under each text rect read back
          if (process.env.BLOOM_RED) await page.addStyleTag({ content: '.lk-cb-card, .lk-chip, .lk-row { background: #707070 !important; }' }) // red run: the gate must fail on a lit card
          await page.addStyleTag({ content: '.lk-root, .lk-root * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; } .lk-root svg text { fill: transparent !important; } .lk-root .lk-call-state, .lk-root .lk-cs { background: none !important; } .lk-root s { background-image: none !important; } .lk-root, .lk-root * { text-decoration-color: transparent !important; } .lk-root .lk-caret { background: transparent !important; } .lk-root .lk-cb-fly { visibility: hidden !important; } .lk-root .lk-glyph, .lk-root .lk-cb-check path { stroke: transparent !important; }', })
          await page.waitForTimeout(60)
          const png = await page.screenshot({ type: 'png' })
          if (process.env.BLOOM_SHOTS) writeFileSync(join(out, `bloom-${vpName}-${scene}-${t}.png`), png)
          const dsf = vp.deviceScaleFactor
          const probe = await probePage.evaluate(async ({ b64, rows, dsf }) => {
            const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode()
            const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
            const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0)
            const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
            const res = []
            for (const r of rows) {
              let top = 0
              for (const [x, y, w, h] of r.rects) {
                const X = Math.max(0, Math.floor(x * dsf)), Y = Math.max(0, Math.floor(y * dsf)), W = Math.min(img.width - X, Math.ceil(w * dsf)), H = Math.min(img.height - Y, Math.ceil(h * dsf))
                if (W < 1 || H < 1) continue
                const d = g.getImageData(X, Y, W, H).data
                const ls = []
                for (let i = 0; i < d.length; i += 4) ls.push(0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]))
                ls.sort((a, b) => a - b)
                top = Math.max(top, ls[Math.min(ls.length - 1, Math.floor(ls.length * 0.99))])
              }
              res.push(top)
            }
            return res
          }, { b64: png.toString('base64'), rows: info.rows.map(r => ({ rects: r.rects })), dsf })
          await page.evaluate(() => { for (const s of [...document.querySelectorAll('style')].slice(-1)) if (/transparent !important/.test(s.textContent)) s.remove() })
          info.rows.forEach((r, i) => {
            const limit = r.L >= 0.8 ? 0.087 : Math.max(0.004, (r.L + 0.05) / 4.5 - 0.05)
            const ratio = probe[i] / limit
            if (ratio > worst.ratio) Object.assign(worst, { ratio, tag, text: r.text, lum: probe[i], limit })
            if (ratio > 1) check(false, `bloom gate ${tag}: under "${r.text}" luminance ${probe[i].toFixed(4)} > ${limit.toFixed(4)} (text L ${r.L.toFixed(2)})`)
          })
          passed++ // the sample as a whole
        }
      }
      if (only !== 'bloom') {
        if (scene === 'context-board') check(lookSeen.rose > 0, `${vpName}: a CHANGED card was checked`)
        check(lookSeen.jdot > 0 && lookSeen.field > 0, `${vpName} ${scene}: sub-orb dots and mote bands seen (${lookSeen.jdot} dots, ${lookSeen.field} bands)`)
        if (scene === 'ci-triage') check(lookSeen.wakes > 0, `${vpName} ${scene}: mote wakes are drawn (${lookSeen.wakes})`)
        if (vpName === 'desktop') check(lookSeen.loops > 0, `desktop ${scene}: the dipole loops are drawn`)
      }
      await page.close()
    }
  }
  if (only !== 'look') console.log(`bloom gate: worst ratio ${worst.ratio.toFixed(3)} (${worst.tag}: "${worst.text}" luminance ${worst.lum?.toFixed(4)} vs limit ${worst.limit?.toFixed(4)})`)
  check(errors.length === 0, `no page errors ${JSON.stringify(errors.slice(0, 3))}`)
} finally {
  await browser.close()
  server.close()
}
console.log(`jarvis look check${only === 'all' ? '' : ` (${only})`}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
