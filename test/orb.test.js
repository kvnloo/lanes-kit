import { test } from 'node:test'
import assert from 'node:assert/strict'

import { ORB_MODE, orbMode, renderVoiceOrb } from '../src/index.js'

const LIBRARY = ['listening', 'searching', 'connecting', 'solving', 'weaving', 'shaping', 'composing', 'breathing', 'working']

test('the call states map onto the library modes', () => {
  assert.equal(orbMode('idle'), 'breathing')
  assert.equal(orbMode('listening'), 'listening')
  assert.equal(orbMode('thinking'), 'solving')
  assert.equal(orbMode('answered'), 'composing')
  assert.equal(orbMode('verified'), 'weaving')
  assert.equal(orbMode('corrected'), 'shaping')
  assert.equal(orbMode('barge-in'), 'connecting')
  assert.equal(orbMode('no-such-state'), 'breathing')
})

test('every mapped mode is one of the nine, and all nine are reachable', () => {
  for (const m of Object.values(ORB_MODE)) assert.ok(LIBRARY.includes(m), m)
  assert.deepEqual([...new Set(Object.values(ORB_MODE))].sort(), [...LIBRARY].sort())
})

test('renderVoiceOrb is pure: same (state, t) gives the same SVG', () => {
  for (const s of Object.keys(ORB_MODE)) assert.equal(renderVoiceOrb(s, 2.5), renderVoiceOrb(s, 2.5))
})

test('animated states move with t; idle stays the still frame', () => {
  assert.notEqual(renderVoiceOrb('thinking', 1), renderVoiceOrb('thinking', 1.5))
  assert.equal(renderVoiceOrb('idle', 1), renderVoiceOrb('idle', 9))
  assert.equal(renderVoiceOrb('thinking', 1, { reduce: true }), renderVoiceOrb('thinking', 7, { reduce: true }))
})

test('themes change the ink, the canvas theme adds its glow', () => {
  const talk = renderVoiceOrb('listening', 1, { theme: 'talk' })
  const canvas = renderVoiceOrb('listening', 1, { theme: 'canvas' })
  assert.notEqual(talk, canvas)
  assert.ok(!talk.includes('radialGradient'))
  assert.ok(canvas.includes('radialGradient'))
  assert.match(renderVoiceOrb('error', 0), /#ef4444/)
})
