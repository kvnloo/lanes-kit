// The Jarvis design language (P2): the closed-form momentum / gravity model, the mote field that replaces the rings,
// mote wakes, like-pole conflict. Pure maths first (ported from the design spec's reference model), then the
// renderer: jarvis-only, deterministic, and other themes untouched.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { ORBIT_R, PERIOD, angularSpeed, orbitLayout, renderLaneOrbit } from '../src/orbit.js'
import { ABSORB, CONFLICT, FIELD, MASS, SAG, WAKE, absorbDr, breatheDr, conflictPush, holdAngle, ringMotes, sag, tauEase, tauM, viscous, wakeMote } from '../src/jarvisNative.js'
import { orbAdapters } from '../src/orb.js'
import { createJarvisAdapter } from '../src/adapters/jarvis-orb/adapter.js'
import { THEMES } from '../src/themes.js'

const ROLES = Object.keys(ORBIT_R)
const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`)

test('model: speed order, mass order, determinism', () => {
  assert.equal(JSON.stringify(wakeMote('fast', 3, 0.3, 0.7)), JSON.stringify(wakeMote('fast', 3, 0.3, 0.7)))
  assert.ok(angularSpeed('fast') > angularSpeed('small') && angularSpeed('small') > angularSpeed('large') && angularSpeed('large') > angularSpeed('council'))
  assert.ok(tauM('agent') > tauM('large') && tauM('large') > tauM('small') && tauM('small') > tauM('fast'))
  assert.ok(PERIOD.fast < PERIOD.small && MASS.fast < MASS.small && MASS.small < MASS.large && MASS.large < MASS.council)
})

test('model: gravity sag is zero until 6 s idle, then monotone toward the orb, capped under half a ring gap', () => {
  assert.equal(SAG.after, 6)
  for (const r of ROLES) {
    assert.deepEqual(sag(r, 0, ORBIT_R[r]), { dr: -0, dy: 0 })
    assert.equal(sag(r, 5.99, ORBIT_R[r]).dr, -0, `${r}: nothing before 6 s idle`)
    let prev = 0
    for (let s = 0; s <= 40; s += 0.5) { const d = -sag(r, s, ORBIT_R[r]).dr; assert.ok(d >= prev - 1e-9); prev = d }
    assert.ok(prev <= 8 && prev <= SAG.cap + 1e-9, `${r} sags ${prev}`)
    assert.ok(sag(r, 6.5, ORBIT_R[r]).dr < 0, `${r}: it starts after 6 s`)
  }
  // the orb's breath couples in as ~1 %
  assert.ok(Math.abs(breatheDr(76, 3)) <= 76 * 0.011)
})

test('model: a stall coasts omega * tau, continuous in angle and speed; resume lags the same way', () => {
  const w = angularSpeed('small')
  const hold = [[5, null]]
  const a0 = holdAngle('small', w, 5, hold)
  close(holdAngle('small', w, 5 + 1e-6, hold) - a0, 0, 1e-5)
  const speed = t => (holdAngle('small', w, t + 1e-4, hold) - holdAngle('small', w, t, hold)) / 1e-4
  close(speed(4.9999), w, 1e-3)
  close(speed(5.0001), w, 1e-2)
  close(holdAngle('small', w, 60, hold) - w * 5, w * tauM('small'), 1e-6)
  // resume at 8: the angle catches up to a lane that lost exactly the stalled interval
  const back = holdAngle('small', w, 60, [[5, 8]])
  close(back, w * (60 - 3), 1e-6)
  assert.ok(holdAngle('small', w, 8.1, [[5, 8]]) > holdAngle('small', w, 8.0, [[5, 8]]))
})

test('model: viscous ease never overshoots; conflict conserves momentum; absorb peaks at 0.28 s', () => {
  let v = 0
  for (let u = 0; u < 3; u += 0.01) { const x = viscous(u, tauEase('small')); assert.ok(x >= v - 1e-12 && x <= 1); v = x }
  assert.ok(viscous(3, 0.25) > 0.999)
  const cp = conflictPush(MASS.fast, MASS.council, 0.9, 4)
  close(MASS.fast * cp.di, MASS.council * cp.dj, 1e-9)
  assert.ok(cp.di > cp.dj, 'the light lane moves more')
  assert.ok(CONFLICT.D <= 7 && cp.di < 8.2)
  let best = 0
  let at = 0
  for (let a = 0; a < 2; a += 0.01) { const d = -absorbDr('small', ORBIT_R.small, a); if (d > best) { best = d; at = a } }
  close(at, ABSORB.tau, 0.02)
  assert.equal(absorbDr('small', 76, 0), 0)
  assert.ok(-absorbDr('small', 76, 3) < 0.2, 'back at rest')
})

test('model: wakes fade and shrink with age, bounded by life', () => {
  for (const r of ROLES) {
    let pa = 9
    let ps = 99
    for (let k = 0; k < WAKE.n[r]; k++) {
      const m = wakeMote(r, k, 0.5, 0.5)
      assert.ok(m.alpha < pa && m.size < ps + 1e-9)
      assert.ok(m.age < WAKE.life[r])
      pa = m.alpha; ps = m.size
    }
    assert.ok(WAKE.n[r] <= 16, 'budget: <= 16 motes per lane')
  }
  assert.equal(Object.values(FIELD.n).reduce((a, b) => a + b, 0) <= 460, true, 'budget: <= 460 field motes')
})

// ---------------------------------------------------------------- the renderer

const lanes = [
  { id: 'f', role: 'fast', state: 'thinking', since: 0.2, stateAt: 0.2 },
  { id: 's', role: 'small', state: 'answered', since: 0.3, stateAt: 2 },
  { id: 'c', role: 'council', state: 'thinking', since: 0.4, stateAt: 0.4 }
]
const view = { call: { state: 'thinking', prev: 'listening', at: 0.1 }, lanes, fx: [], epoch: 0 }
const meanR = (svg, role) => {
  const g = new RegExp(`<g class="lk-track lk-field" data-ring="${role}">(.*?)</g>`).exec(svg)?.[1]
  if (!g) return null
  const pts = [...g.matchAll(/M(-?[\d.]+) (-?[\d.]+)h/g)].map(m => Math.hypot(Number(m[1]) - 144, Number(m[2]) - 144))
  return { n: pts.length, r: pts.reduce((a, b) => a + b, 0) / pts.length }
}

test('field: jarvis draws each ring as a band of motes on the old radius (no stroked ring); other themes keep their rings', () => {
  const svg = renderLaneOrbit(view, 8, { theme: 'jarvis' })
  assert.ok(!/<circle class="lk-track"/.test(svg), 'no dotted ring')
  assert.ok(!/class="lk-epoch-ring" cx=/.test(svg), 'the epoch ring is dust, not a stroke')
  for (const role of ['fast', 'small', 'council']) {
    const f = meanR(svg, role)
    assert.ok(f && f.n > FIELD.n[role] * 0.5, `${role}: ${f?.n} motes`)
    assert.ok(Math.abs(f.r - ORBIT_R[role]) < 2.5, `${role}: band radius ${f.r}`)
  }
  assert.equal(meanR(svg, 'agent'), null, 'a ring appears with its first lane')
  const talk = renderLaneOrbit(view, 8, { theme: 'talk' })
  assert.match(talk, /<circle class="lk-track"/)
  assert.ok(!/lk-field|lk-wakes|lk-loops/.test(talk), 'other themes never see the jarvis marks')
})

test('field: motes gather near their lane (density is the cue) and the field is seed-stable', () => {
  const svg = renderLaneOrbit(view, 8, { theme: 'jarvis' })
  assert.equal(svg, renderLaneOrbit(view, 8, { theme: 'jarvis' }), 'same input, same bytes')
  const a = renderLaneOrbit(view, 3.3, { theme: 'jarvis' })
  assert.equal(renderLaneOrbit(view, 9, { theme: 'jarvis' }).length > 0, true)
  assert.equal(a, renderLaneOrbit(view, 3.3, { theme: 'jarvis' }), 'any order')
  // holo (#8ee4ff) motes exist only where a lane passes
  assert.match(svg, /stroke="#8ee4ff"/)
  const empty = renderLaneOrbit({ ...view, lanes: [] }, 8, { theme: 'jarvis' })
  assert.ok(!/data-ring/.test(empty), 'no lanes, no bands')
})

test('field: dipole loops are desktop only; reduced motion freezes the field', () => {
  assert.match(renderLaneOrbit(view, 8, { theme: 'jarvis' }), /class="lk-loops lk-field"/)
  assert.ok(!/lk-loops/.test(renderLaneOrbit(view, 8, { theme: 'jarvis', compact: true })), 'a phone keeps the mote bands only')
  const a = renderLaneOrbit(view, 4, { theme: 'jarvis', reduce: true })
  const b = renderLaneOrbit(view, 11, { theme: 'jarvis', reduce: true })
  const grab = s => /<g class="lk-track lk-field" data-ring="small">(.*?)<\/g>/.exec(s)?.[1]
  assert.equal(grab(a), grab(b), 'frozen at one pose')
  assert.ok(!/lk-wakes/.test(a), 'no wake under reduced motion')
})

test('wake: motes on the lane\'s own path, fading, longer for slow roles in time, stopped when stalled', () => {
  const wakeOf = (v, t) => /<g class="lk-wakes">(.*?)<\/g>/.exec(renderLaneOrbit(v, t, { theme: 'jarvis' }))?.[1] ?? ''
  const circles = s => [...s.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="(#[0-9a-f]{6})" fill-opacity="([\d.]+)"\/>/g)].map(m => ({ x: +m[1], y: +m[2], r: +m[3], a: +m[5] }))
  const one = { ...view, lanes: [{ id: 'f', role: 'fast', state: 'idle', since: 0.2 }] }
  const w = circles(wakeOf(one, 8))
  assert.ok(w.length >= 12, `${w.length} motes`)
  assert.ok(w.every(m => m.a <= 0.95), 'additive motes are capped at 0.95')
  assert.ok(w[0].a > w.at(-1).a && w[0].r > w.at(-1).r, 'younger motes are brighter and bigger')
  // stalled at 8: the wake stops emitting and fades in place (gone ~1 s later)
  const stalled = { ...view, lanes: [{ id: 'f', role: 'fast', state: 'timeout', since: 0.2, stateAt: 8, hold: [[8, null]] }] }
  assert.ok(circles(wakeOf(stalled, 8.3)).length > 0 && circles(wakeOf(stalled, 8.3)).length < w.length + 1)
  assert.equal(circles(wakeOf(stalled, 10)).length, 0, 'the wake has finished fading')
})

test('gravity: sag only after 6 s idle; an event snaps back; the lane stays inside half a ring gap', () => {
  let subs = null
  const spy = createJarvisAdapter({ name: 'jarvis-orb', frame: (f, look, L, half, s) => { subs = s; return 'data:image/png;base64,AA==' } })
  const was = orbAdapters['jarvis-orb']
  orbAdapters['jarvis-orb'] = spy
  const rho = (v, t) => { renderLaneOrbit(v, t, { theme: 'jarvis' }); return Math.hypot(subs[0].x, subs[0].y) * (84 / 2 / 0.75) }
  try {
    const idle = { ...view, lanes: [{ id: 'c', role: 'council', state: 'idle', since: 0.4, stateAt: 0.4 }] }
    const R = ORBIT_R.council
    const calm = [4, 4.2, 5.5].map(t => rho(idle, t))
    assert.ok(calm.every(r => Math.abs(r - R) < 1.2), `before 6 s idle the ring holds (${calm.map(r => r.toFixed(2))})`)
    const late = rho(idle, 25)
    assert.ok(late < R - 3 && late > R - 8.3, `late sag ${(R - late).toFixed(2)} units`)
    // a write at 24 lifts it back toward the ring (the event resets idle to 0)
    const poked = { ...idle, lanes: [{ ...idle.lanes[0], pulseAt: 24 }] }
    assert.ok(rho(poked, 27) > late + 2, 'an event lifts it back')
  } finally { orbAdapters['jarvis-orb'] = was }
})

test('conflict: the pair pushes apart (like poles), momentum-weighted, with streamlines bowing outward; other themes still pull', () => {
  // (both lanes were touched at 8 s in either case, so gravity does not differ between the two)
  const pair = [{ id: 'f', role: 'fast', state: 'idle', since: 0.2, stateAt: 8 }, { id: 'c', role: 'council', state: 'idle', since: 0.3, stateAt: 8 }]
  const quiet = { call: view.call, lanes: pair, fx: [], epoch: 0 }
  const fight = { ...quiet, fx: [{ kind: 'conflict', at: 8, lane: 'f', target: 'c' }] }
  const dist = (v, t, theme) => {
    let subs = null
    const spy = createJarvisAdapter({ name: 'jarvis-orb', frame: (f, look, L, half, s) => { subs = s; return 'data:image/png;base64,AA==' } })
    const was = orbAdapters['jarvis-orb']
    orbAdapters['jarvis-orb'] = spy
    try { renderLaneOrbit(v, t, { theme }) } finally { orbAdapters['jarvis-orb'] = was }
    return { d: Math.hypot(subs[0].x - subs[1].x, subs[0].y - subs[1].y) * (84 / 2 / 0.75), subs }
  }
  const k = 84 / 2 / 0.75
  const a = dist(quiet, 8.9, 'jarvis')
  const b = dist(fight, 8.9, 'jarvis')
  assert.ok(b.d > a.d + 3, `apart: ${a.d.toFixed(2)} -> ${b.d.toFixed(2)}`)
  const mf = Math.hypot(b.subs[0].x - a.subs[0].x, b.subs[0].y - a.subs[0].y) * k
  const mc = Math.hypot(b.subs[1].x - a.subs[1].x, b.subs[1].y - a.subs[1].y) * k
  assert.ok(mf > mc, `the light fast lane moves more (${mf.toFixed(2)} vs ${mc.toFixed(2)} units)`)
  assert.ok(mf * MASS.fast / (mc * MASS.council) > 0.8 && mf * MASS.fast / (mc * MASS.council) < 1.25, 'm d is about equal')
  const svg = renderLaneOrbit(fight, 8.9, { theme: 'jarvis' })
  assert.ok(!/stroke-opacity="[\d.]+"\/>/.test(/<path d="M[^"]*L[^"]*" fill="none" stroke="#ff6a5c"/.exec(svg)?.[0] ?? ''), 'no zig-zag line')
  assert.ok((svg.match(/fill="#ff8aa6"/g) ?? []).length >= 10, 'iron-filing motes between the pair')
  // another theme: the old tug toward each other with a zig-zag line
  const talkPair = { ...fight }
  const t0 = renderLaneOrbit(talkPair, 8.9, { theme: 'talk' })
  assert.match(t0, /<path d="M[\d.]+ [\d.]+(L[\d.]+ [\d.]+)+" fill="none" stroke="#f59e0b"/)
})

test('seat layout: other themes keep their time model (no momentum, springK split); jarvis uses viscous ease', () => {
  const l = [{ id: 'a', role: 'small', state: 'timeout', since: 0.2, hold: [[5, null]] }]
  const talk = t => orbitLayout(l, t, false, t, THEMES.talk.motion)[0].theta
  const jar = t => orbitLayout(l, t, false, t, THEMES.jarvis.motion)[0].theta
  // talk: a hard stop (angle frozen at the hold); jarvis: still coasting a moment after
  assert.equal(talk(5), talk(5.4))
  assert.ok(jar(5.4) > jar(5) + 0.1)
  // no overshoot in jarvis' split
  let s = 0
  for (let t = 0.2; t < 3; t += 0.02) { const k = orbitLayout([{ id: 'a', role: 'small', since: 0.2 }], t, false, t, THEMES.jarvis.motion)[0].split; assert.ok(k <= 1 + 1e-9 && k >= s - 1e-9); s = k }
})
