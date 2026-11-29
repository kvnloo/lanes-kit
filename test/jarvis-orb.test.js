// jarvis-orb adapter: the call-state -> mood mapping, the closed-form time model (determinism, continuity, seek
// order independence), the pulse and voice throb, the error tone, reduced motion, the vector build's purity,
// and the bundle contract (core dependency-free, adapter self-contained, original's licence carried).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { JARVIS_MOOD, ORB_STATES, THEMES, orbAdapters, renderLaneOrbit, renderVoiceOrb } from '../src/index.js'
import { MOODS, MOOD_OF, PALETTES, PULSE_KICK, SPEAK, STATE_TARGETS, TAU_STATE, frameOf, isSpeaking, moodOf, tintedPalette } from '../src/adapters/jarvis-orb/mood.js'
import { jarvisVectorAdapter } from '../src/adapters/jarvis-orb/adapter.js'

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`)
const root = new URL('../', import.meta.url)

test('call states map onto the four moods: idle, listening/thinking -> thinking, answered/verified -> success, barge-in/error -> alert', () => {
  assert.equal(moodOf('idle'), 'idle')
  for (const s of ['listening', 'thinking']) assert.equal(moodOf(s), 'thinking', s)
  for (const s of ['answered', 'verified']) assert.equal(moodOf(s), 'success', s)
  for (const s of ['barge-in', 'error']) assert.equal(moodOf(s), 'alert', s)
  assert.equal(moodOf('speaking'), 'idle', 'speaking rests at idle and throbs')
  assert.equal(moodOf('no-such-state'), 'idle')
  assert.equal(JARVIS_MOOD, MOOD_OF)
})

test('every kit state is mapped to one of the orb\'s four moods, and all four are reachable', () => {
  for (const s of [...ORB_STATES, 'speaking']) assert.ok(MOODS.includes(MOOD_OF[s]), `${s} is mapped`)
  assert.deepEqual([...new Set(Object.values(MOOD_OF))].sort(), [...MOODS].sort())
  assert.deepEqual([...MOODS].sort(), ['alert', 'idle', 'success', 'thinking'])
})

test('the moods keep the original\'s numbers (cyber1443/jarvis-ai-orb-web-animation STATE_TARGETS)', () => {
  assert.deepEqual(STATE_TARGETS.idle, { energy: 0.72, rotationSpeed: 0.48, particleSpeed: 0.55, shellRadius: 1.0, ringSpread: 0.88, filamentOpacity: 0.34, coreScale: 0.92, bloom: 0.55 })
  assert.deepEqual(STATE_TARGETS.thinking, { energy: 1.08, rotationSpeed: 1.35, particleSpeed: 1.24, shellRadius: 1.06, ringSpread: 1.06, filamentOpacity: 0.5, coreScale: 1.05, bloom: 0.82 })
  assert.deepEqual(STATE_TARGETS.success, { energy: 1.24, rotationSpeed: 0.82, particleSpeed: 1.08, shellRadius: 1.12, ringSpread: 1.16, filamentOpacity: 0.64, coreScale: 1.18, bloom: 1.0 })
  assert.deepEqual(STATE_TARGETS.alert, { energy: 0.94, rotationSpeed: 0.92, particleSpeed: 0.92, shellRadius: 1.04, ringSpread: 0.98, filamentOpacity: 0.46, coreScale: 1.0, bloom: 0.74 })
  assert.equal(PALETTES.cyan.primary, 0x38f4ff)
  assert.deepEqual(PULSE_KICK, { idle: 0.2, thinking: 0.62, alert: 0.88, success: 1.25 })
})

test('frameOf is pure: the same arguments give the same frame, in any order of asking', () => {
  const o = { prev: 'thinking', since: 2, ease: 0.44 }
  const direct = frameOf('answered', 5.3, o)
  for (const t of [0, 1.7, 2.1, 9, 3.3, 5.3]) frameOf('answered', t, o) // asking elsewhere first changes nothing
  assert.deepEqual(frameOf('answered', 5.3, o), direct)
  assert.deepEqual(frameOf('answered', 5.3, { ...o }), direct)
})

test('a change eases from the previous mood to the new one and stays continuous (no cut, no jump in the phase)', () => {
  const o = { prev: 'idle', since: 3, ease: 0.44 }
  const before = frameOf('thinking', 3 - 1e-6, o)
  const at = frameOf('thinking', 3, o)
  for (const c of Object.keys(STATE_TARGETS.idle)) { close(before[c], STATE_TARGETS.idle[c], 1e-6); close(at[c], STATE_TARGETS.idle[c], 1e-9) }
  close(before.rs, at.rs, 1e-4)
  close(before.ps, at.ps, 1e-4)
  // one time constant in, 63% of the way; long after, settled on the target
  const tau = frameOf('thinking', 3 + TAU_STATE, o)
  close(tau.rotationSpeed, STATE_TARGETS.idle.rotationSpeed + (STATE_TARGETS.thinking.rotationSpeed - STATE_TARGETS.idle.rotationSpeed) * (1 - Math.exp(-1)), 1e-9)
  const late = frameOf('thinking', 3 + 10, o)
  for (const c of Object.keys(STATE_TARGETS.thinking)) close(late[c], STATE_TARGETS.thinking[c], 1e-6)
  assert.equal(late.settled, true)
  // monotonic approach, and the phase never runs backwards
  let last = -Infinity
  let lastRs = -Infinity
  for (let t = 3; t < 5; t += 0.05) {
    const f = frameOf('thinking', t, o)
    assert.ok(f.rotationSpeed >= last - 1e-12)
    assert.ok(f.rs >= lastRs)
    last = f.rotationSpeed
    lastRs = f.rs
  }
})

test('the phase is the integral of the eased speed (no per-frame state): numerical check', () => {
  const o = { prev: 'idle', since: 1, ease: 0.44 }
  let rs = frameOf('thinking', 0, o).rs
  const dt = 0.001
  for (let t = 0; t < 4; t += dt) rs += frameOf('thinking', t + dt / 2, o).rotationSpeed * dt
  close(frameOf('thinking', 4, o).rs, rs, 2e-3)
})

test('a state change kicks the pulse as the original does, then it decays; speaking throbs between its bounds', () => {
  const o = { prev: 'idle', since: 2, ease: 0.44 }
  close(frameOf('thinking', 2, o).pulse, PULSE_KICK.thinking, 1e-9)
  close(frameOf('answered', 2, { ...o, prev: 'thinking' }).pulse, PULSE_KICK.success, 1e-9)
  assert.ok(frameOf('thinking', 2.5, o).pulse < frameOf('thinking', 2.1, o).pulse)
  assert.ok(frameOf('thinking', 9, o).pulse < 0.01)
  assert.equal(isSpeaking('speaking'), true)
  assert.equal(frameOf('thinking', 30, { prev: 'idle', since: 1 }).pulse < 0.01, true, 'no voice throb outside speaking')
  const beats = []
  for (let t = 10; t < 11; t += 0.01) beats.push(frameOf('speaking', t, { prev: 'thinking', since: 1 }).pulse)
  assert.ok(Math.min(...beats) >= SPEAK.lo - 1e-9 && Math.max(...beats) <= SPEAK.hi + 1e-9)
  assert.ok(Math.max(...beats) - Math.min(...beats) > 0.3, 'it actually throbs')
  // eased in and out, not cut
  assert.ok(frameOf('speaking', 1.0, { prev: 'thinking', since: 1 }).pulse < PULSE_KICK.idle + 1e-9 + 0.0)
  assert.ok(frameOf('idle', 5 + 0.2, { prev: 'speaking', since: 5 }).pulse > 0, 'still throbbing as it fades')
})

test('the error state tints the orb toward the theme\'s bad tone, eased, and back', () => {
  const o = { prev: 'thinking', since: 4, ease: 0.44 }
  assert.equal(frameOf('error', 4, o).tint, 0)
  const mid = frameOf('error', 4.22, o).tint
  assert.ok(mid > 0 && mid < 1)
  assert.equal(frameOf('error', 6, o).tint, 1)
  assert.equal(frameOf('idle', 6, { prev: 'error', since: 4, ease: 0.44 }).tint, 0)
  assert.equal(frameOf('barge-in', 6, o).tint, 0, 'alert without the error tone keeps the orb\'s own cyan')
  assert.deepEqual(tintedPalette(PALETTES.cyan, '#ff5d6c', 0), PALETTES.cyan)
  assert.equal(tintedPalette(PALETTES.cyan, '#ff5d6c', 1).primary, 0xff5d6c)
})

test('reduced motion: one settled pose, independent of t, no pulse', () => {
  for (const s of ['idle', 'thinking', 'speaking', 'verified', 'error']) {
    const a = frameOf(s, 1, { reduce: true, prev: 'idle', since: 0.5 })
    assert.deepEqual(a, frameOf(s, 77, { reduce: true, prev: 'thinking', since: 60 }), s)
    assert.equal(a.pulse, 0)
  }
})

test('jarvis theme pairs with the jarvis-orb adapter, which is registered in the core as the vector build', () => {
  assert.equal(THEMES.jarvis.orb, 'jarvis-orb')
  assert.equal(orbAdapters['jarvis-orb'], jarvisVectorAdapter)
  const svg = renderVoiceOrb('thinking', 2, { theme: 'jarvis', size: 84 })
  assert.match(svg, /data-orb="thinking" data-orb-mode="jarvis-thinking" data-orb-mood="thinking"/)
  assert.equal(svg, renderVoiceOrb('thinking', 2, { orb: 'jarvis-orb', theme: 'jarvis', size: 84 }))
  assert.match(renderVoiceOrb('speaking', 2, { theme: 'jarvis' }), /data-orb-mode="jarvis-idle-speaking"/)
})

test('the orb draws with its own palette whatever the theme: the layer does not restyle it', () => {
  const cyan = '#38f4ff'
  for (const theme of ['talk', 'dash', 'paper', 'synth', 'jarvis']) assert.match(renderVoiceOrb('idle', 3, { orb: 'jarvis-orb', theme }), new RegExp(cyan), theme)
})

test('renderVoiceOrb (jarvis) is pure and moves with t; reduced motion holds one frame', () => {
  for (const s of ['idle', 'listening', 'thinking', 'speaking', 'answered', 'verified', 'barge-in', 'error']) {
    assert.equal(renderVoiceOrb(s, 2.5, { theme: 'jarvis' }), renderVoiceOrb(s, 2.5, { theme: 'jarvis' }), s)
  }
  assert.notEqual(renderVoiceOrb('thinking', 1, { theme: 'jarvis' }), renderVoiceOrb('thinking', 1.5, { theme: 'jarvis' }))
  assert.equal(renderVoiceOrb('thinking', 1, { theme: 'jarvis', reduce: true }), renderVoiceOrb('thinking', 7, { theme: 'jarvis', reduce: true }))
  // seek order does not matter: the film can ask for frame 90 before frame 3
  const late = renderVoiceOrb('thinking', 9, { theme: 'jarvis', prev: 'idle', since: 2 })
  renderVoiceOrb('thinking', 3, { theme: 'jarvis', prev: 'idle', since: 2 })
  assert.equal(renderVoiceOrb('thinking', 9, { theme: 'jarvis', prev: 'idle', since: 2 }), late)
})

test('error is drawn in the theme\'s bad tone; the other states are not', () => {
  const th = THEMES.jarvis
  const err = renderVoiceOrb('error', 5, { theme: 'jarvis', prev: 'thinking', since: 1 })
  assert.ok(err.includes(th.bad), 'the error orb carries the bad tone')
  assert.ok(!renderVoiceOrb('verified', 5, { theme: 'jarvis' }).includes(th.bad))
})

test('the orb sits inside the lane orbit unchanged by the lanes (the layer adds lanes around it)', () => {
  const view = { call: { state: 'thinking', prev: 'listening', at: 1 }, lanes: [{ id: 'a', role: 'fast', state: 'thinking', since: 0.5 }], fx: [] }
  const svg = renderLaneOrbit(view, 3, { theme: 'jarvis' })
  assert.match(svg, /data-orb-mood="thinking"/)
  assert.match(svg, /lk-planet|<circle/)
})

test('dist: the core carries no three.js; the jarvis adapter bundle is self-contained and carries the original\'s licence', () => {
  const core = readFileSync(new URL('dist/lanes-kit.js', root), 'utf8')
  assert.ok(!/from\s*["']three["']/.test(core) && !/WebGLRenderer/.test(core), 'core is dependency-free')
  const adapter = readFileSync(new URL('dist/adapters/jarvis-orb.js', root), 'utf8')
  assert.ok(!/^import\s.*from\s*["']three["']/m.test(adapter), 'three is inlined')
  assert.match(adapter, /WebGLRenderer/)
  assert.match(adapter, /Copyright \(c\) 2026 cyber1443/)
  assert.match(adapter, /Permission is hereby granted/)
  assert.match(readFileSync(new URL('src/adapters/jarvis-orb/LICENSE', root), 'utf8'), /Copyright \(c\) 2026 cyber1443/)
  const pkg = JSON.parse(readFileSync(new URL('package.json', root)))
  assert.equal(pkg.exports['./adapters/jarvis-orb'], './dist/adapters/jarvis-orb.js')
  assert.ok(!pkg.dependencies.three, 'three is not a runtime dependency of the core')
})
