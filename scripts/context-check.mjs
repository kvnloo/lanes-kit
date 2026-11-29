// Context board (board v2) render check + screenshots. Seeks the context-board scenario frame-exact
// (window.__lanesKit.seek) at its moments on a phone (390x844 @2x, touch) and a desktop (1440x900), and
// fails (exit 1) on: a page error; sideways scroll; a card outside the viewport or overlapping another
// settled card; more visible cards than the cap (phone 4, desktop 5); a card whose text is cut by its own
// box; text under 12 px; a draft (single-lane, unverified claim) on the board; answer quotes in the desktop
// v2 rail; the voice panel not closed by default (open with ?dev=1); v1 not showing the classic feed.
// Usage: node scripts/context-check.mjs [outDir] [--themes=talk,dash,canvas] [--shots]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'
import { contextBoard as sc } from '../demo/context-board.js'

const args = process.argv.slice(2)
const out = args.find(a => !a.startsWith('--')) ?? 'shots/context'
const flag = (k, d) => { const f = args.find(x => x.startsWith(`--${k}=`)); return f ? f.split('=')[1] : d }
const themes = flag('themes', 'talk,dash,canvas').split(',')
const shots = args.includes('--shots')
mkdirSync(out, { recursive: true })
const server = await serve(0)
const base = `http://127.0.0.1:${server.address().port}/demo/`
const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ['--force-color-profile=srgb'] })
let failed = 0
let passed = 0
const check = (ok, msg) => { if (!ok) { console.log(`FAIL ${msg}`); failed++ } else passed++ }
// cap: visible cards per view (phone 4, desktop 5). dev: the 'What the voice sees' panel (closed by
// default; the desktop-dev pass opens it with ?dev=1 so its text checks still run).
const VIEWS = [
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, cap: 4 },
  { name: 'phone360', viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, cap: 4 },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, cap: 5, dev: 0 },
  { name: 'desktop-dev', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, cap: 5, dev: 1, q: '&dev=1' }
]

async function info(page) {
  return page.evaluate(() => {
    const panel = document.getElementById('panel')
    const vw = innerWidth
    const vh = innerHeight
    const r = el => el.getBoundingClientRect()
    const issues = []
    if (document.documentElement.scrollWidth > vw + 1) issues.push(`sideways scroll ${document.documentElement.scrollWidth}`)
    const cards = [...panel.querySelectorAll('.lk-cb-card')]
    const settled = cards.filter(c => !c.hasAttribute('data-leaving') && Number(c.style.opacity || 1) > 0.98)
    for (const c of settled) {
      const b = r(c)
      if (b.left < -1 || b.right > vw + 1 || b.bottom > vh + 1) issues.push(`card outside viewport ${c.dataset.card} ${Math.round(b.left)},${Math.round(b.bottom)}`)
      for (const el of c.querySelectorAll('.lk-cb-row')) {
        const e = r(el)
        if (e.width && e.bottom > b.bottom + 1.5 && Number(c.style.opacity || 1) > 0.98 && !c.querySelector('.lk-cb-x')) issues.push(`text cut by its card ${c.dataset.card}: ${el.className}`)
      }
    }
    for (let i = 0; i < settled.length; i++) for (let j = i + 1; j < settled.length; j++) {
      const a = r(settled[i]); const b = r(settled[j])
      const ov = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (ov > 1) issues.push(`cards overlap ${settled[i].dataset.card}/${settled[j].dataset.card} by ${Math.round(ov)}`)
    }
    // the peek / bottom sheet must not cover a settled card (phone)
    const peek = panel.querySelector('.lk-sheet')
    if (peek) { const p = r(peek); for (const c of settled) if (r(c).bottom > p.top + 1) issues.push(`card under the sheet peek ${c.dataset.card}`) }
    const small = []
    for (const el of panel.querySelectorAll('.lk-cb *, .lk-vs *')) {
      if (el.closest('svg')) continue
      const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
      if (own && parseFloat(getComputedStyle(el).fontSize) < 11.9) small.push(el.className)
    }
    if (small.length) issues.push(`text under 12 px: ${small.slice(0, 3).join(', ')}`)
    const visible = cards.filter(c => !c.hasAttribute('data-leaving')).length
    return {
      issues, visible, kinds: cards.map(c => c.dataset.kind), heard: cards.map(c => c.dataset.heard),
      shelf: panel.querySelectorAll('.lk-cb-shelf-row').length, toast: panel.querySelectorAll('.lk-cb-toast').length,
      v1: panel.querySelectorAll('.lk-know-item, .lk-entry').length, dev: panel.querySelectorAll('.lk-vs-json').length,
      quotes: panel.querySelectorAll('.lk-rail-host .lk-words').length,
      draftChips: panel.querySelectorAll('.lk-chip-state[aria-label^="draft"]').length,
      claims: cards.map(c => c.querySelector('.lk-cb-claim, .lk-cb-line')?.textContent ?? '')
    }
  })
}

/** What each moment must show (board v2). */
const EXPECT = {
  slots: i => i.kinds.filter(k => k === 'open').length === 2,
  drafts: i => i.kinds.every(k => k === 'open') && !i.claims.some(c => /lint/i.test(c)),
  agree: i => i.kinds.includes('conclusion') && i.visible === 2,
  verify: i => i.kinds.includes('conclusion'),
  speaking: i => i.kinds.includes('conclusion'),
  ciCause: i => i.kinds.filter(k => k === 'conclusion').length === 2,
  changed: i => i.kinds.includes('changed'),
  needs: i => i.kinds[0] === 'needs',
  topic: i => i.shelf === 1 && i.kinds.includes('open') && i.kinds[0] === 'needs',
  kept: i => i.toast === 1
}

try {
  for (const v of VIEWS) {
    for (const th of themes) {
      if ((v.name === 'phone360' || v.name === 'desktop-dev') && th !== 'talk') continue
      const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, hasTouch: v.hasTouch })
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', e => errors.push(String(e)))
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
      await page.goto(`${base}?capture&scenario=context-board&theme=${th}${th === 'canvas' ? '&orb=ice-orb' : ''}${v.q ?? ''}`)
      await page.waitForFunction(() => window.__lanesKit)
      for (const [name, t] of Object.entries(sc.moments)) {
        await page.evaluate(s => window.__lanesKit.seek(s), t)
        await page.waitForTimeout(40)
        const i = await info(page)
        const tag = `${v.name}/${th} ${name}@${t}`
        check(i.issues.length === 0, `${tag}: ${i.issues.join(' | ')}`)
        check(i.visible <= v.cap, `${tag}: at most ${v.cap} cards (${i.visible})`)
        check(i.v1 === 0, `${tag}: no v1 feed entries in v2 (${i.v1})`)
        if (v.dev != null) check(i.dev === v.dev, `${tag}: the voice-sees panel is ${v.dev ? 'open' : 'closed'} (${i.dev})`)
        if (v.name.startsWith('desktop')) check(i.quotes === 0, `${tag}: the v2 rail shows state only (${i.quotes} quotes)`)
        if (EXPECT[name]) check(EXPECT[name](i), `${tag}: shows ${name} ${JSON.stringify({ ...i, issues: undefined })}`)
        if (shots && v.name !== 'phone360' && v.name !== 'desktop-dev') await page.screenshot({ path: join(out, `${v.name}-${th}-${String(t.toFixed(1)).padStart(4, '0')}-${name}.png`) })
      }
      // A backer dot starts its flight on its own lane's chip (phone) / rail swatch (desktop).
      await page.evaluate(s => window.__lanesKit.seek(s), 9.205)
      await page.waitForTimeout(40)
      const fly = await page.evaluate(() => [...document.querySelectorAll('.lk-cb-fly[data-from]')].map(d => {
        const id = d.dataset.from
        const src = document.querySelector(`.lk-chips-host [data-lk-chip="${id}"] .lk-swatch, .lk-rail-host .lk-row[data-lane="${id}"] .lk-swatch`)
        const a = d.getBoundingClientRect(); const b = src?.getBoundingClientRect()
        return b ? Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2) : 1e9
      }))
      check(fly.length > 0 && fly.every(d => d < 4), `${v.name}/${th}: backer dots start on their lane's chip (${fly.map(Math.round).join(',')} px)`)
      check(errors.length === 0, `${v.name}/${th}: no page errors ${errors.join(' | ')}`)
      await ctx.close()
    }
  }
  // v1 beside v2 at the same moment (phone): v1 lists every write, v2 one card per question.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  for (const board of ['v1', 'v2']) {
    await page.goto(`${base}?capture&scenario=context-board&theme=talk&board=${board}`)
    await page.waitForFunction(() => window.__lanesKit)
    for (const t of [26.0, 29.4]) {
      await page.evaluate(s => window.__lanesKit.seek(s), t)
      await page.waitForTimeout(40)
      const i = await info(page)
      if (board === 'v1') check(i.v1 >= 3 && i.visible === 0, `v1@${t}: classic feed (${i.v1} entries)`)
      else check(i.v1 === 0 && i.visible >= 2, `v2@${t}: context board (${i.visible} cards)`)
      if (shots) await page.screenshot({ path: join(out, `pair-${board}-${t.toFixed(1)}.png`) })
    }
  }
  await ctx.close()
} finally {
  await browser.close()
  server.close()
}
console.log(`context check: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
