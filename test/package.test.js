// The package surface Talk imports: every export-map target exists in the committed dist, each theme
// file stands alone (its tokens, motion tokens and structure, nothing for other themes), and the
// adapter entry points plug into the core through registerOrbAdapter.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

import { THEME_NAMES, registerOrbAdapter, renderVoiceOrb } from '../dist/lanes-kit.js'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const root = new URL('../', import.meta.url)

test('every export-map target exists (themes/* expands to every theme file)', () => {
  for (const [key, target] of Object.entries(pkg.exports)) {
    const t = typeof target === 'string' ? target : target.import
    if (t.includes('*')) {
      if (key.startsWith('./themes')) for (const n of THEME_NAMES) assert.ok(existsSync(new URL(t.replace('*', n), root)), `${key} -> ${n}`)
      continue
    }
    assert.ok(existsSync(new URL(t, root)), `${key} -> ${t}`)
  }
})

test('each theme file is standalone: own tokens + motion tokens, no other theme', () => {
  for (const n of THEME_NAMES) {
    const css = readFileSync(new URL(`dist/themes/${n}.css`, root), 'utf8')
    assert.match(css, new RegExp(`data-lk-theme='${n}'`))
    for (const k of ['--lk-fg', '--lk-accent', '--lk-motion-ease', '--lk-motion-split', '--lk-role-fast', '--lk-provider-local']) assert.ok(css.includes(k), `${n} ${k}`)
    for (const other of THEME_NAMES.filter(o => o !== n)) assert.ok(!css.includes(`data-lk-theme='${other}'`), `${n} leaks ${other}`)
  }
  const all = readFileSync(new URL('dist/lanes-kit.css', root), 'utf8')
  const base = readFileSync(new URL('dist/lanes-kit.base.css', root), 'utf8')
  assert.ok(!/data-lk-theme='/.test(base), 'base is theme-agnostic')
  for (const n of THEME_NAMES) assert.ok(all.includes(`data-lk-theme='${n}'`), `lanes-kit.css has ${n}`)
})

test('adapter entry points register into the core and draw their library unchanged', async () => {
  const { iceOrbAdapter } = await import('../dist/adapters/ice-orb.js')
  const { thinkingOrbsAdapter } = await import('../dist/adapters/thinking-orbs.js')
  registerOrbAdapter('ice-orb-ext', iceOrbAdapter)
  registerOrbAdapter('thinking-orbs-ext', thinkingOrbsAdapter)
  assert.equal(renderVoiceOrb('listening', 2, { orb: 'ice-orb-ext', size: 80 }), renderVoiceOrb('listening', 2, { orb: 'ice-orb', size: 80 }))
  assert.equal(renderVoiceOrb('thinking', 2, { orb: 'thinking-orbs-ext', size: 80 }), renderVoiceOrb('thinking', 2, { size: 80 }))
  // jarvis-orb: three.js inlined, so it imports in node too; without WebGL it draws the same vectors as the core's build
  const { jarvisOrbAdapter, jarvisRenderer } = await import('../dist/adapters/jarvis-orb.js')
  registerOrbAdapter('jarvis-orb-ext', jarvisOrbAdapter)
  assert.equal(jarvisRenderer(), 'vector')
  assert.equal(renderVoiceOrb('thinking', 2, { orb: 'jarvis-orb-ext', size: 80, theme: 'jarvis' }).replace(/jv\d+x\d+/g, 'ID'), renderVoiceOrb('thinking', 2, { orb: 'jarvis-orb', size: 80, theme: 'jarvis' }).replace(/jv\d+x\d+/g, 'ID'))
})

test('dependencies: ice-orb from its GitHub repo pinned to a commit, thinking-orbs from npm', () => {
  assert.match(pkg.dependencies['ice-orb'], /^github:kvnloo\/ice-orb#[0-9a-f]{40}$/)
  assert.match(pkg.dependencies['thinking-orbs'], /^\^0\.3\./)
})
