import { test } from 'node:test'
import assert from 'node:assert/strict'

import { mountVoiceOrb } from '../src/index.js'

// node has no rAF: the loop only schedules it, tests draw with seek().
globalThis.requestAnimationFrame ??= () => 1
globalThis.cancelAnimationFrame ??= () => {}

// A minimal element: mountVoiceOrb only touches classList, dataset and innerHTML in node.
const fakeEl = () => ({ classList: { add() {} }, dataset: {}, innerHTML: '' })

test('mountVoiceOrb returns the handle a host drives: setState, setLevel, seek, destroy', () => {
  const el = fakeEl()
  const orb = mountVoiceOrb(el, { orb: 'thinking-orbs', state: 'idle', size: 40, reduce: true })
  for (const k of ['setState', 'setLevel', 'seek', 'destroy']) assert.equal(typeof orb[k], 'function', k)
  orb.setState('thinking')
  orb.seek(1)
  assert.match(el.innerHTML, /<svg/)
  orb.destroy()
  assert.equal(el.innerHTML, '')
})

test('setLevel reaches orbs that take a level and clamps bad values to silence', () => {
  const el = fakeEl()
  // reduce: false, because reduced motion draws one settled pose that ignores the voice level.
  const orb = mountVoiceOrb(el, { orb: 'jarvis-orb', state: 'speaking', size: 120, reduce: false })
  orb.setLevel(0)
  orb.seek(1)
  const rest = el.innerHTML
  orb.setLevel(1)
  orb.seek(1)
  assert.notEqual(el.innerHTML, rest, 'a loud voice draws a different jarvis orb')
  orb.setLevel(NaN)
  orb.setLevel(-3)
  orb.seek(1)
  assert.equal(el.innerHTML, rest, 'NaN and negatives clamp to silence')
  orb.destroy()
})
