import { test } from 'node:test'
import assert from 'node:assert/strict'

import { LOOP, ORBIT_R, PERIOD, SPLIT_S, angularSpeed, laneSplit, orbitLayout, renderLaneOrbit, trailPoint } from '../src/index.js'

const LANES = [
  { id: 'fast-1', role: 'fast', state: 'thinking' },
  { id: 'fast-2', role: 'fast', state: 'answered' },
  { id: 'small-1', role: 'small' },
  { id: 'large-1', role: 'large' },
  { id: 'council', role: 'council' }
]

test('orbit layout is deterministic for a given t', () => {
  for (const t of [0, 1.234, 7.5, 100.01]) assert.deepEqual(orbitLayout(LANES, t), orbitLayout(LANES, t))
})

test('every lane rides its own role ring once split out', () => {
  for (const s of orbitLayout(LANES, 3.3)) {
    assert.ok(Math.abs(Math.hypot(s.x, s.y) - ORBIT_R[s.role]) < 1e-9, s.id)
  }
})

test('fast lanes are visibly faster: angular speed by role, 8x council', () => {
  assert.ok(angularSpeed('fast') > angularSpeed('small'))
  assert.ok(angularSpeed('small') > angularSpeed('large'))
  assert.ok(angularSpeed('large') > angularSpeed('council'))
  assert.equal(angularSpeed('fast') / angularSpeed('council'), 8)
  const a = orbitLayout(LANES, 1), b = orbitLayout(LANES, 1.1)
  const swept = i => Math.abs(b[i].theta - a[i].theta)
  assert.ok(swept(0) > 3.9 * swept(3), 'fast sweeps 4x the arc of large in the same 0.1 s')
})

test('the loop is seamless: every lane is back where it started after LOOP seconds', () => {
  for (const p of Object.values(PERIOD)) assert.equal(Math.round((LOOP / p) * 1e9) % 1e9, 0)
  const a = orbitLayout(LANES, 2.5), b = orbitLayout(LANES, 2.5 + LOOP)
  a.forEach((s, i) => { assert.ok(Math.abs(s.x - b[i].x) < 1e-6); assert.ok(Math.abs(s.y - b[i].y) < 1e-6) })
})

test('lanes on one ring are spaced evenly', () => {
  const [f1, f2] = orbitLayout(LANES, 0.7)
  assert.ok(Math.abs(Math.abs(f1.theta - f2.theta) - Math.PI) < 1e-9)
})

test('spin-up is a spring: 0 in the orb, overshoots, then settles at 1', () => {
  const lane = { id: 'x', role: 'fast', since: 10 }
  assert.equal(laneSplit(lane, 9), 0)
  assert.equal(laneSplit(lane, 10), 0)
  const samples = Array.from({ length: 60 }, (_, i) => laneSplit(lane, 10 + (i / 60) * SPLIT_S))
  assert.ok(Math.max(...samples) > 1.02, 'overshoots')
  assert.equal(laneSplit(lane, 10 + SPLIT_S), 1)
  assert.equal(laneSplit({ id: 'y', role: 'fast' }, 0), 1, 'no since: already out')
})

test('trail points are the lane position dt ago', () => {
  const t = 4.2
  const p = trailPoint(LANES[0], LANES, t, 0.3)
  const q = orbitLayout(LANES, t - 0.3)[0]
  assert.ok(Math.abs(p.x - q.x) < 1e-12 && Math.abs(p.y - q.y) < 1e-12)
})

test('reduced motion seats lanes and never moves them', () => {
  assert.deepEqual(orbitLayout(LANES, 0, true).map(s => s.theta), orbitLayout(LANES, 9, true).map(s => s.theta))
  const svg = renderLaneOrbit({ call: { state: 'thinking' }, lanes: LANES }, 3, { reduce: true })
  assert.equal(svg, renderLaneOrbit({ call: { state: 'thinking' }, lanes: LANES }, 3, { reduce: true }))
})

test('a failed lane is parked at the top of its ring; an away lane leaves an empty socket', () => {
  const lanes = [{ id: 'a', role: 'large', state: 'failed' }, { id: 'b', role: 'small', away: true }]
  const [a] = orbitLayout(lanes, 5)
  assert.ok(a.parked)
  assert.equal(a.theta, Math.PI)
  const svg = renderLaneOrbit({ lanes }, 5)
  assert.match(svg, /data-lane="a" data-state="failed"/)
  assert.match(svg, /data-lane="b" data-state="away"[^]*stroke-dasharray="2 2.4"/)
})

test('planets are plain dots, not orbs: one orb group per orbit frame', () => {
  const svg = renderLaneOrbit({ call: { state: 'thinking' }, lanes: LANES }, 6)
  assert.equal(svg.match(/data-orb=/g).length, 1)
  assert.equal(svg.match(/class="lk-planet"/g).length, LANES.length)
})

test('orbitT freezes planets (hover pause) while the orb keeps t', () => {
  const view = { call: { state: 'thinking' }, lanes: LANES }
  const a = renderLaneOrbit(view, 5, { orbitT: 2, paused: true })
  const b = renderLaneOrbit(view, 6, { orbitT: 2, paused: true })
  const planets = s => s.slice(s.indexOf('class="lk-planet"'))
  assert.equal(planets(a), planets(b))
  assert.notEqual(a, b)
})
