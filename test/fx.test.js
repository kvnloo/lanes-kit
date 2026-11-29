// State reducers: events derived from successive reads, lane history stamps, and the orb adapter layer.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  buildView, callAt, createBlackboard, createScenario, fxFrom, fxFromReads, orbAdapter, orbAdapters, orbitLayout,
  registerOrbAdapter, renderLaneOrbit, renderVoiceOrb, theme, voiceOrbMarks
} from '../src/index.js'

function run(ops) {
  let clock = 0
  const b = createBlackboard({ now: () => clock })
  const ids = {}
  const reads = [{ at: 0, read: b.read() }]
  for (const [at, op] of ops) { clock = at; op(b, ids); reads.push({ at, read: b.read() }) }
  return reads
}

test('fxFromReads: one event per cause, with lane and target', () => {
  const reads = run([
    [1, b => b.setLane('fast-1', 'thinking', { epoch: 0 })],
    [2, (b, id) => { id.a = b.write({ author: 'fast-1', text: 'draft', epoch: 0 }) }],
    [3, (b, id) => { b.verify(id.a, { author: 'large-1' }) }],
    [4, (b, id) => { id.c = b.write({ author: 'small-1', text: 'other', epoch: 0 }) }],
    [5, (b, id) => { b.correct(id.c, { author: 'large-1', text: 'fixed' }) }],
    [6, (b, id) => { b.write({ author: 'large-2', text: 'no', epoch: 0, disputes: id.a }) }],
    [7, b => { b.write({ author: 'small-1', kind: 'meta', to: 'large-1', text: 'over to you', epoch: 0 }) }],
    [8, b => b.convene({ id: 'c', seats: ['a', 'b', 'c'], rounds: 2 })],
    [9, b => b.round(1)],
    [10, b => b.verdict()],
    [11, b => b.closeCouncil()],
    [12, b => b.setLane('small-2', 'timeout', { epoch: 0 })],
    [13, b => { b.rebind('small-2', 'qwen3.5-4b'); b.setLane('small-2', 'retrying', { epoch: 0 }) }],
    [14, b => b.block('small-3', 'not approved', { epoch: 0 })],
    [15, b => b.bump('barge-in')],
    [16, b => b.tryWrite({ author: 'fast-1', text: 'late', epoch: 0 })],
    [17, b => b.setLane('fast-1', 'retired', { epoch: 1 })]
  ])
  const fx = fxFrom(reads)
  const at = k => fx.filter(f => f.kind === k)
  assert.deepEqual(at('think').map(f => [f.at, f.lane]), [[1, 'fast-1']])
  assert.deepEqual(at('packet').map(f => [f.at, f.lane]), [[2, 'fast-1'], [4, 'small-1'], [6, 'large-2']])
  assert.deepEqual(at('verify').map(f => [f.lane, f.target]), [['large-1', 'fast-1']])
  assert.deepEqual(at('correct').map(f => [f.lane, f.target]), [['large-1', 'small-1']])
  assert.deepEqual(at('conflict').map(f => [f.lane, f.target]), [['large-2', 'large-1']], 'disputing a verified entry is a fight with its verifier')
  assert.deepEqual(at('escalate').map(f => [f.lane, f.target]), [['small-1', 'large-1']])
  assert.deepEqual(['council-start', 'council-round', 'council-verdict', 'council-close'].map(k => at(k).length), [1, 1, 1, 1])
  assert.deepEqual(at('error').map(f => f.lane), ['small-2'])
  assert.deepEqual(at('rebind').map(f => [f.lane, f.to]), [['small-2', 'qwen3.5-4b']])
  assert.deepEqual(at('retry').map(f => f.lane), ['small-2'])
  assert.deepEqual(at('block').map(f => f.lane), ['small-3'])
  assert.deepEqual(at('bump').map(f => [f.epoch, f.from]), [[1, 0]])
  assert.deepEqual(at('refused').map(f => [f.lane, f.epoch, f.now]), [['fast-1', 0, 1]])
  assert.deepEqual(at('retire').map(f => f.lane), ['fast-1'])
  assert.deepEqual(fxFromReads(reads[3].read, reads[3].read, 3), [], 'no change, no event')
})

test('deriveLanes stamps state changes, stalls, rebinds and retirement', () => {
  const reads = run([
    [1, b => b.setLane('small-1', 'thinking', { epoch: 0 })],
    [3, b => b.setLane('small-1', 'timeout', { epoch: 0 })],
    [5, b => { b.rebind('small-1', 'qwen3.5-4b'); b.setLane('small-1', 'retrying', { epoch: 0 }) }],
    [7, b => { b.write({ author: 'small-1', text: 'done', epoch: 0 }); b.setLane('small-1', 'answered', { epoch: 0 }) }],
    [9, b => b.setLane('small-1', 'retired', { epoch: 0 })]
  ])
  const cfg = [{ id: 'small-1', role: 'small', model: 'claude-haiku-4-5' }]
  const at = t => buildView(reads, cfg, t).lanes[0]
  assert.equal(at(2).state, 'thinking')
  assert.deepEqual([at(4).state, at(4).prevState, at(4).stateAt], ['timeout', 'thinking', 3])
  assert.deepEqual(at(4).hold, [[3, null]])
  const r = at(6)
  assert.deepEqual([r.state, r.label, r.prevLabel, r.modelAt, r.provider, r.prevProvider], ['retrying', 'Qwen3.5 4B', 'Claude Haiku 4.5', 5, 'local', 'anthropic'])
  assert.deepEqual(r.hold, [[3, 5]], 'the stall ends when the retry starts')
  assert.equal(at(8).textAt, 7)
  assert.equal(at(10).retiredAt, 9)
})

test('a stalled lane freezes on its ring, then resumes from where it stopped', () => {
  const lane = { id: 'a', role: 'fast', since: 0, hold: [[2, 4]] }
  const p = t => orbitLayout([lane], t)[0].theta
  assert.ok(Math.abs(p(2) - p(3.5)) < 1e-9, 'frozen during the stall')
  assert.ok(Math.abs((p(5) - p(4)) - (p(2) - p(1))) < 1e-9, 'same speed after')
})

test('seats ease apart when a lane joins its ring (no jump)', () => {
  const lanes = [{ id: 'a', role: 'fast', since: 0 }, { id: 'b', role: 'fast', since: 5 }, { id: 'c', role: 'fast', since: 10 }]
  const theta = t => orbitLayout(lanes, t)[1].theta - orbitLayout(lanes, t)[0].theta
  const dt = 1 / 60
  for (let t = 10; t < 11.2; t += dt) assert.ok(Math.abs(theta(t + dt) - theta(t)) < 0.035, `smooth at ${t.toFixed(2)}`)
  assert.ok(Math.abs(theta(11.01) - (2 * Math.PI) / 3) < 1e-6)
})

test('callAt keeps the previous state and when it changed (for crossfades)', () => {
  const track = [[0, 'idle'], [1, 'listening', { heard: 'hi' }], [2, 'thinking'], [2.5, 'thinking', { x: 1 }]]
  assert.deepEqual([callAt(track, 1.5).state, callAt(track, 1.5).prev, callAt(track, 1.5).at], ['listening', 'idle', 1])
  const c = callAt(track, 3)
  assert.deepEqual([c.state, c.prev, c.at, c.heard], ['thinking', 'listening', 2, 'hi'])
})

test('orb modes crossfade as whole frames: two frame groups during the ease, one after', () => {
  const o = { cx: 50, cy: 50, size: 60, prev: 'listening', since: 1 }
  const mid = voiceOrbMarks('thinking', 1.2, o)
  assert.equal((mid.match(/data-orb=/g) ?? []).length, 1)
  assert.equal((mid.match(/data-orb-out=/g) ?? []).length, 1)
  const after = voiceOrbMarks('thinking', 2, o)
  assert.equal((after.match(/data-orb-out=/g) ?? []).length, 0)
})

test('orb adapters: thinking-orbs by default, ice-orb for canvas, pluggable, pure', () => {
  assert.equal(orbAdapter(undefined, theme('talk')).name, 'thinking-orbs')
  assert.equal(orbAdapter(undefined, theme('canvas')).name, 'ice-orb')
  assert.equal(orbAdapter('ice-orb').name, 'ice-orb')
  const ice = renderVoiceOrb('listening', 2, { orb: 'ice-orb', size: 80 })
  assert.equal(ice, renderVoiceOrb('listening', 2, { orb: 'ice-orb', size: 80 }))
  // The published ice-orb library draws it (ice-orb/bare), unchanged: its own colours, nine specks,
  // two listen rings only while listening.
  assert.match(ice, /#D6E6FF/i)
  assert.match(ice, /#7FA3D6/i)
  const rest = renderVoiceOrb('idle', 1, { orb: 'ice-orb', size: 80 })
  assert.equal((rest.match(/fill="#0A2A3A"/gi) ?? []).length, 9, 'nine specks')
  assert.equal((ice.match(/stroke-width="2.5"/g) ?? []).length, 2, 'two listen rings')
  assert.equal((rest.match(/stroke-width="2.5"/g) ?? []).length, 0)
  assert.notEqual(renderVoiceOrb('thinking', 3, { orb: 'ice-orb', size: 80 }), renderVoiceOrb('idle', 3, { orb: 'ice-orb', size: 80 }), 'thinking quickens the drift')
  registerOrbAdapter('test-dot', { marks: (s, t, o) => `<circle data-orb="${s}" cx="${o.cx}" cy="${o.cy}" r="3"/>` })
  assert.ok(orbAdapters['test-dot'])
  assert.match(renderLaneOrbit({ lanes: [] }, 1, { orb: 'test-dot' }), /<circle data-orb="idle"/)
  assert.throws(() => registerOrbAdapter('bad', {}))
})

test('createScenario is frame-exact and independent of seek order', () => {
  const sc = createScenario({ id: 'x', title: 'x', duration: 5, lanes: [{ id: 'fast-1', role: 'fast', since: 0.5 }], call: [[0, 'idle'], [1, 'thinking']],
    ops: [[0.8, b => b.setLane('fast-1', 'thinking', { epoch: 0 })], [2, b => b.write({ author: 'fast-1', text: 'hi', epoch: 0 })]] })
  const a = JSON.stringify(sc.viewAt(3))
  sc.viewAt(0.2); sc.viewAt(4.9)
  assert.equal(JSON.stringify(sc.viewAt(3)), a)
  assert.equal(sc.viewAt(0.2).lanes.length, 0, 'not spun up yet')
})
