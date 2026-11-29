import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { serve } from './serve.mjs'

const demo = process.env.DEMO_URL
const out = process.argv[2]
if (out) await mkdir(out, { recursive: true })
const server = demo ? null : await serve(0)
const url = new URL(demo ?? `http://127.0.0.1:${server.address().port}/demo/`)
const failures = []
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  })
  console.log(`Chromium ${browser.version()} | ${url}`)
  const canvas = await browser.newPage()
  for (const [name, viewport, phone, outgoing] of [
    ['desktop', { width: 1440, height: 900 }, false, 'Answering'],
    ['phone', { width: 390, height: 844 }, true, 'Speaking']
  ]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort())
    const panel = page.locator('#panel')
    const label = panel.locator('.lk-call-state')
    const open = async (theme, reduce = false) => {
      url.search = `?orb=jarvis&t=14${theme === 'jarvis' ? '' : `&theme=${theme}`}${reduce ? '&reduce' : ''}`
      assert.equal((await page.goto(url.href)).status(), 200)
      await label.waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await panel.getAttribute('data-lk-theme'), theme)
      assert.equal(await panel.getAttribute('data-lk-layout'), phone ? 'phone' : 'wide')
      assert.equal(await page.locator('#clock').textContent(), '14.00 s')
    }
    const check = async (frame, word, opacity, invisibleWord) => {
      const layers = await label.evaluate(el => [...el.children].map(child => ({
        word: child.textContent.trim(), opacity: Number(getComputedStyle(child).opacity)
      })))
      assert.deepEqual(layers.filter(layer => layer.opacity > 0).map(layer => layer.word), [word], `${name}/${frame}: visible word`)
      const visible = layers.find(layer => layer.opacity > 0).opacity
      assert.ok(opacity === 'partial' ? visible < 1 : visible === 1, `${name}/${frame}: visible opacity ${visible}`)
      assert.deepEqual(layers.filter(layer => layer.opacity === 0).map(layer => layer.word), invisibleWord ? [invisibleWord] : [])
      const rect = await label.boundingBox()
      const clip = { x: Math.floor(rect.x - 2), y: Math.floor(rect.y - 2), width: Math.ceil(rect.width + 5), height: Math.ceil(rect.height + 5) }
      const shot = () => page.screenshot({ clip, scale: 'device' })
      const before = await shot()
      const repeat = await shot()
      // Keep the same grid geometry while removing invisible glyphs from paint.
      await label.evaluate(el => {
        for (const child of el.children) if (getComputedStyle(child).opacity === '0') child.style.visibility = 'hidden'
      })
      const withoutInvisible = await shot()
      await label.evaluate(el => { for (const child of el.children) child.style.visibility = 'hidden' })
      const blank = await shot()
      await label.evaluate(el => { for (const child of el.children) child.style.removeProperty('visibility') })
      const [noise, ghost, painted] = await canvas.evaluate(async images => {
        const pixels = await Promise.all(images.map(async data => {
          const image = new Image()
          image.src = `data:image/png;base64,${data}`
          await image.decode()
          const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')
          ctx.drawImage(image, 0, 0)
          return new Uint32Array(ctx.getImageData(0, 0, image.width, image.height).data.buffer)
        }))
        const diff = (a, b) => a.reduce((count, pixel, i) => count + Number(pixel !== b[i]), 0)
        return [diff(pixels[0], pixels[1]), diff(pixels[1], pixels[2]), diff(pixels[2], pixels[3])]
      }, [before, repeat, withoutInvisible, blank].map(png => png.toString('base64')))
      if (out && frame === 'start') await writeFile(join(out, `${name}.png`), before)
      const line = `${name}/${frame}: ${word} @ ${visible}; repeat=${noise}, ghost=${ghost}, painted=${painted} pixels`
      console.log(line)
      if (noise !== 0 || ghost !== 0 || painted === 0) failures.push(line)
    }
    const seek = t => page.evaluate(t => window.__lanesKit.seek(t), t)
    await open('jarvis')
    await check('start', outgoing, 'full', 'Interrupted')
    await seek(14.35)
    await check('fade-in', 'Interrupted', 'partial', outgoing)
    await seek(14.5)
    await check('settled', 'Interrupted', 'full')
    await open('jarvis', true)
    await check('reduced-motion', 'Interrupted', 'full')
    await open('talk')
    await check('talk', outgoing, 'full', 'Interrupted')
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser?.close()
  server?.close()
}
assert.deepEqual(failures, [], 'Zero-opacity labels must contribute no pixels, and visible labels must paint')
