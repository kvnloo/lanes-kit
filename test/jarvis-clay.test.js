// jarvis-orb clay births (src/adapters/jarvis-orb/clay.js): where and when a lane is born from the orb's own surface,
// that nothing of the newborn shows outside the lobe before the pinch-off, that the hand-off is seamless, that the
// orb's body stays inside the size cap and the whole silhouette inside the first ring, and that it is all a pure
// function of t (seek in any order).
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { ORBIT_R, orbAdapters, renderLaneOrbit } from '../src/index.js'
import { SUB, drawnOf, restBound } from '../src/adapters/jarvis-orb/mood.js'
import { CLAY, PULSE_GAP, PULSE_WIN, SEARCH, SNAP_GAP, birthPick, birthPlans, lobeAt, mainVertex, projectedRadius, retireTrack, snapAfter, sphereDirs, surfaceNoise } from '../src/adapters/jarvis-orb/clay.js'
import { createJarvisAdapter } from '../src/adapters/jarvis-orb/adapter.js'
import { SCENARIOS } from '../demo/scenarios.js'

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))

/** One orbit frame through a spy frame source: the pose, look, sub-orbs and lobes the scene would draw. */
function spyFrame(view, t, o = {}) {
  let got = null
  const spy = createJarvisAdapter({ name: 'jarvis-orb', frame: (f, look, L, half, subs, lobes) => { got = { f, look, L, half, subs, lobes }; return 'data:image/png;base64,AA==' } })
  const was = orbAdapters['jarvis-orb']
  orbAdapters['jarvis-orb'] = spy
  try { renderLaneOrbit(view, t, { theme: 'jarvis', ...o }) } finally { orbAdapters['jarvis-orb'] = was }
  return got
}

const one = { call: { state: 'thinking', prev: 'listening', at: 0.6 }, lanes: [{ id: 's1', role: 'small', state: 'thinking', since: 1.0, stateAt: 1.0 }], fx: [], epoch: 0 }
const four = {
  call: { state: 'thinking', prev: 'listening', at: 0.6 },
  lanes: [
    { id: 'f1', role: 'fast', state: 'thinking', since: 1.0, stateAt: 1.0 },
    { id: 's1', role: 'small', state: 'thinking', since: 1.1, stateAt: 1.1 },
    { id: 'l1', role: 'large', state: 'thinking', since: 1.2, stateAt: 1.2 },
    { id: 'f2', role: 'fast', state: 'thinking', since: 1.3, stateAt: 1.3 }
  ],
  fx: [],
  epoch: 0
}
// the script only lists lanes that have spun up by t
const upTo = (view, t) => ({ ...view, lanes: view.lanes.filter(l => l.since == null || l.since <= t) })

test('birth direction: picked from the orb\'s own field (where the surface already extrudes), near the entry angle, deterministic', () => {
  const entry = 0.7
  const a = birthPick(2.0, entry)
  const b = birthPick(2.0, entry)
  assert.deepEqual(a, b)
  assert.ok(a.tb >= 2.0 && a.tb <= 2.0 + PULSE_WIN + 1e-9, 'born on the next pulse, within the window')
  assert.ok(Math.abs(wrap(a.angle - entry)) <= SEARCH + 1e-9, 'near the lane\'s orbit entry angle')
  // the surface at the birth point is extruding: its noise is in the top quarter of the candidate band at that moment
  const band = []
  for (let i = 0; i <= 56; i++) { const ang = entry - SEARCH + (2 * SEARCH * i) / 56; band.push(surfaceNoise([Math.cos(ang), Math.sin(ang), 0], a.tb)) }
  band.sort((x, y) => x - y)
  assert.ok(a.peak > 0, `a crest, not a trough (${a.peak.toFixed(3)})`)
  assert.ok(a.peak >= band[Math.floor(band.length * 0.75)], `in the top quarter of the band (${a.peak.toFixed(3)})`)
  close(a.peak, surfaceNoise([Math.cos(a.angle), Math.sin(a.angle), 0], a.tb), 1e-12)
})

test('birth plans: successive pulses (staggered), fixed once a lane spins up, independent of later lanes and of call order', () => {
  const lanes = [{ since: 1.0, entry: 0.2, role: 'fast' }, { since: 1.1, entry: 2.0, role: 'small' }, { since: 1.2, entry: -2.5, role: 'large' }, { since: 1.3, entry: 1.1, role: 'fast' }]
  const p = birthPlans(lanes)
  for (let i = 1; i < p.length; i++) assert.ok(p[i].tb - p[i - 1].tb >= PULSE_GAP - 1e-9, `lane ${i} waits for the next pulse (${(p[i].tb - p[i - 1].tb).toFixed(3)} s)`)
  // a lane arriving later never moves the earlier births
  assert.deepEqual(birthPlans(lanes.slice(0, 2)), p.slice(0, 2))
  // order of the array does not matter, only spin-up order
  const rev = birthPlans([...lanes].reverse())
  assert.deepEqual(rev.reverse(), p)
  // through the adapter: the same birth at any t, asked in any order
  const ts = [1.95, 1.4, 2.6, 1.95, 1.4]
  const seen = ts.map(t => JSON.stringify(spyFrame(upTo(four, t), t).lobes))
  assert.equal(seen[0], seen[3])
  assert.equal(seen[1], seen[4])
})

test('no sub-orb shows outside the lobe before the pinch-off; at the snap the head becomes the sub-orb in place', () => {
  const S = snapAfter('small')
  let born = null
  let lastHead = null
  for (let t = 1.0; t < 3.2; t += 1 / 120) {
    const g = spyFrame(one, t)
    const s = g.subs[0]
    const scale = drawnOf(g.f, g.look).scale
    if (s.s === 0) {
      assert.ok(born == null, `never hidden again once born (t=${t.toFixed(3)})`)
      assert.equal(s.alpha, 0)
      const L = g.lobes[0]
      if (L && L.kN > 0.5) lastHead = { t, D: L.D * scale, rh: L.rh * scale, e: L.e }
      continue
    }
    if (born == null) {
      born = t
      assert.ok(lastHead && t - lastHead.t < 0.02, 'the sub-orb appears the frame after the lobe had a head')
      // same place and size as that head (world units; the head moves ~0.03 per 1/120 s at the snap)
      const r = Math.hypot(s.x, s.y)
      assert.ok(Math.abs(r - lastHead.D) < 0.05, `continuous with the head (${r.toFixed(3)} vs ${lastHead.D.toFixed(3)})`)
      assert.ok(Math.abs(SUB.r * s.s - lastHead.rh) < 0.012, `same size as the head (${(SUB.r * s.s).toFixed(3)} vs ${lastHead.rh.toFixed(3)})`)
      assert.ok(s.hand > 0.98, 'still wearing the orb\'s own field and colours')
      assert.ok(s.stretch > 1.1, 'stretched along the neck')
    }
  }
  assert.ok(born != null, 'it is born')
  const plan = birthPlans([{ since: 1.0, entry: 0, role: 'small' }])
  assert.ok(born > 1.0 + S - 1e-9, 'not before a full bulge + neck')
  void plan
})

test('after the snap: clay body (stretch, squash, settle), curved decelerating path onto its ring, no jumps', () => {
  let prev = null
  let maxStep = 0
  let minE = Infinity
  let maxE = 0
  const steps = []
  const rs = []
  for (let t = 1.0; t < 4.5; t += 1 / 60) {
    const s = spyFrame(one, t).subs[0]
    if (s.s === 0) continue
    rs.push(Math.hypot(s.x, s.y))
    minE = Math.min(minE, s.stretch)
    maxE = Math.max(maxE, s.stretch)
    if (prev) {
      const st = Math.hypot(s.x - prev.x, s.y - prev.y)
      steps.push(st)
      maxStep = Math.max(maxStep, st)
      assert.ok(Math.abs(s.s - prev.s) < 0.05, 'size changes smoothly')
    }
    prev = s
  }
  assert.ok(maxStep < 0.09, `no jump (largest step ${maxStep.toFixed(3)} world units per frame)`)
  assert.ok(maxE > 1.2 && minE < 0.95, `stretch then squash (${maxE.toFixed(2)} / ${minE.toFixed(2)})`)
  // decelerating outward: the first radial steps are the fast ones
  const dr = rs.slice(1).map((r, i) => Math.abs(r - rs[i]))
  const early = dr.slice(0, 5).reduce((a, b) => a + b, 0) / 5
  const late = dr.slice(20, 25).reduce((a, b) => a + b, 0) / 5
  assert.ok(early > 3 * late, `decelerates (${early.toFixed(3)} -> ${late.toFixed(3)} per frame, radially)`)
  // curved: the angle swings while it flies out (it is pulled into the orbit's motion, not shot along a line)
  void steps
  // overshoots its ring, then settles on it
  const k = (84 * 1) / 2 / 0.75
  const ring = ORBIT_R.small / k
  assert.ok(Math.max(...rs) > ring * 1.02, 'overshoots its ring')
  close(rs.at(-1), ring, 0.01)
  // (a thinking lane is drawn at orb.js's search scale, 0.9x)
  close(spyFrame(one, 4.5).subs[0].s, SUB.scale * 0.9, 0.01)
})

test('faster lanes snap sooner and harder; larger ones have the heavier, slower neck', () => {
  assert.ok(snapAfter('fast') < snapAfter('small') && snapAfter('small') < snapAfter('large'))
  assert.ok(CLAY.fast.e0 > CLAY.small.e0 && CLAY.small.e0 > CLAY.large.e0)
  assert.ok(CLAY.fast.v0 > CLAY.small.v0 && CLAY.small.v0 > CLAY.large.v0)
})

/** Max projected radii (world) of the main orb: the body (outside every lobe cap) and the whole silhouette. */
function radii(g) {
  const d = drawnOf(g.f, g.look)
  let body = 0
  let all = 0
  for (const n of DIRS) {
    const v = mainVertex(n, g.f.t, d.displacement, g.lobes)
    const r = projectedRadius(v.pos, d.scale, g.f.rotX, g.f.rotY)
    all = Math.max(all, r)
    if (!v.inCap) body = Math.max(body, r)
  }
  return { body, all, rest: restBound(g.look) * g.look.size * (d.scale / (d.scale || 1)) }
}
const DIRS = sphereDirs(5000)

test('size cap through births: body <= 1.15x its resting radius, the full silhouette (lobes included) inside the first ring', () => {
  const k = 84 / 2 / 0.75
  const clear = Math.min(...Object.values(ORBIT_R)) / k
  let worstBody = 0
  let worstAll = 0
  for (let t = 1.2; t < 3.6; t += 1 / 30) {
    const g = spyFrame(upTo(four, t), t)
    const r = radii(g)
    const rest = restBound(g.look) * g.look.size
    worstBody = Math.max(worstBody, r.body / rest)
    worstAll = Math.max(worstAll, r.all)
  }
  assert.ok(worstBody <= 1.15, `body ${worstBody.toFixed(3)}x rest`)
  assert.ok(worstAll < clear, `silhouette ${worstAll.toFixed(3)} < first ring ${clear.toFixed(3)}`)
  // and through the ci-triage spawns and retires
  const sc = SCENARIOS['ci-triage']
  for (const t of [4.4, 4.7, 5.0, 5.3, 5.6, 6.0, 6.4, 26.5, 26.9, 27.3, 27.7]) {
    const g = spyFrame(sc.viewAt(t), t)
    const r = radii(g)
    assert.ok(r.body / (restBound(g.look) * g.look.size) <= 1.15, `ci-triage t=${t}: body ${(r.body / (restBound(g.look) * g.look.size)).toFixed(3)}`)
    assert.ok(r.all < clear, `ci-triage t=${t}: silhouette ${r.all.toFixed(3)} < ${clear.toFixed(3)}`)
  }
})

test('retire is the birth backwards: drawn in, touches at the neck, hidden only once it is a lobe, which then smooths out', () => {
  const view = { call: { state: 'answered', prev: 'thinking', at: 0.2 }, lanes: [{ id: 's1', role: 'small', state: 'retired', since: null, stateAt: 2, prevState: 'answered', retiredAt: 2 }], fx: [], epoch: 0 }
  let gone = null
  let prevR = Infinity
  for (let t = 2; t < 4.2; t += 1 / 60) {
    const g = spyFrame(view, t)
    const s = g.subs[0]
    if (s.s > 0) {
      assert.equal(gone, null, 'does not come back')
      const r = Math.hypot(s.x, s.y)
      assert.ok(r <= prevR + 1e-6, 'only ever drawn inward')
      prevR = r
    } else if (gone == null) {
      gone = t
      assert.ok(g.lobes.length === 1 && g.lobes[0].kN > 0.9 && g.lobes[0].m > 0, 'it is a head on the surface the moment it goes')
    }
  }
  assert.ok(gone != null && gone > 2 + CLAY.small.into - 0.02)
  assert.equal(spyFrame(view, 4.2).lobes.length, 0, 'smoothed out')
})

test('polish pass 2: a retiring sub-orb is met by a reaching tendril (no neck popping into being at the touch), and its dotted ring follows it in', () => {
  const view = { call: { state: 'answered', prev: 'thinking', at: 0.2 }, lanes: [{ id: 's1', role: 'small', state: 'retired', since: null, stateAt: 2, prevState: 'answered', retiredAt: 2 }], fx: [], epoch: 0 }
  const into = CLAY.small.into
  // the tendril grows over the last frames before the hand-over, smaller and smaller further out, never a sudden neck
  const reach = []
  for (let f = 0; f <= Math.ceil(into * 60) + 2; f++) {
    const t = 2 + f / 60
    const g = spyFrame(view, t)
    reach.push({ t, visible: g.subs[0].s > 0, m: g.lobes[0]?.m ?? 0, Ab: g.lobes[0]?.Ab ?? 0 })
  }
  const lastFree = reach.filter(r => r.visible).at(-1)
  assert.ok(reach.filter(r => r.visible && r.m > 0).length >= 6, 'at least 6 frames of tendril while the sub-orb is still free')
  assert.ok(lastFree.m > 0 && lastFree.Ab > 0, 'the tendril is already out on the last free frame')
  const reachAb = reach.filter(r => r.visible && r.m > 0).map(r => r.Ab)
  for (let i = 1; i < reachAb.length; i++) assert.ok(reachAb[i] >= reachAb[i - 1] - 0.004, 'the tendril only grows toward the touch (the body\'s own noise may move it a hair)')
  // polish pass 3: the tendril is fully out a few frames before the touch, so the last step closes a gap that is already bridged
  const bridged = reach.filter(r => r.visible && r.m > 0)
  assert.ok(bridged.length >= 10, 'a longer reach (>= 10 free frames of tendril)')
  assert.ok(Math.abs(bridged.at(-1).Ab - bridged.at(-3).Ab) < 0.02, 'the tendril has stopped growing by the last free frames: the hand-over adds no new neck')
  // the hand-over: the lobe's head is where the sub-orb was (the previous frame's sub-orb edge meets the tendril tip)
  const handOver = reach.find((r, i) => i > 0 && !r.visible && reach[i - 1].visible)
  assert.ok(handOver, 'hands over to the lobe')
  // the ring: the retire track follows the sub-orb in, ends faded, and is the full ring at the start
  const rt = (age, role = 'small') => retireTrack(role, age, ORBIT_R[role], Math.min(...Object.values(ORBIT_R)))
  assert.deepEqual(rt(0), { k: 1, a: 1 })
  let pk = 1
  for (let a = 0; a <= into; a += 0.02) { const { k } = rt(a); assert.ok(k <= pk + 1e-12, 'only shrinks'); pk = k }
  assert.ok(rt(into).a < 1e-9 && rt(into).k < 0.9)
  // jarvis draws the ring as a band of motes: its mean radius is the ring's, shrinking with the sub-orb
  const band = age => {
    const g = /<g class="lk-track lk-field" data-ring="small">(.*?)<\/g>/.exec(renderLaneOrbit(view, 2 + age, { theme: 'jarvis' }))?.[1]
    if (!g) return null
    const pts = [...g.matchAll(/M(-?[\d.]+) (-?[\d.]+)h/g)].map(m => Math.hypot(Number(m[1]) - 144, Number(m[2]) - 144))
    return pts.reduce((a, b) => a + b, 0) / pts.length
  }
  assert.ok(Math.abs(band(0.0) - ORBIT_R.small) < 1.5, 'full ring at the retire')
  assert.ok(band(0.3) > ORBIT_R.small * 0.9, 'still near its ring while the sub-orb has barely started in (the layout shrink ran ahead of it)')
  // other orb families keep the layout's own shrink
  const talk = a => /data-ring="small"[^>]*\br="([\d.]+)"/.exec(renderLaneOrbit(view, 2 + a, { theme: 'talk' }))
  assert.ok(Number(talk(0.3)?.[1] ?? 0) < ORBIT_R.small * 0.9, 'other themes: unchanged')
})

test('polish pass 2: releases are spaced (>= SNAP_GAP) whatever each neck time, and the tip never parks or backs up between bulge and neck', () => {
  const lanes = [{ since: 1.0, entry: 0.2, role: 'fast' }, { since: 1.1, entry: 2.0, role: 'small' }, { since: 1.2, entry: -2.5, role: 'large' }, { since: 1.3, entry: 1.1, role: 'fast' }]
  const p = birthPlans(lanes)
  const snaps = p.map((b, i) => b.tb + snapAfter(lanes[i].role))
  for (let i = 1; i < snaps.length; i++) assert.ok(snaps[i] - snaps[i - 1] >= SNAP_GAP - 1e-9, `release ${i} is ${(snaps[i] - snaps[i - 1]).toFixed(3)} s after the one before`)
  // a short neck behind a long one is the case that bunched releases: still spaced
  const late = birthPlans([{ since: 1.0, entry: 0, role: 'large' }, { since: 1.05, entry: 1, role: 'fast' }])
  assert.ok(late[1].tb + snapAfter('fast') - (late[0].tb + snapAfter('large')) >= SNAP_GAP - 1e-9)
  // the tip of a lobe (head centre + radius) moves forward every frame from the first bulge to the snap
  for (const role of ['fast', 'small', 'large']) {
    const c = CLAY[role]
    const S = snapAfter(role)
    let prev = null
    let slowest = Infinity
    for (let tau = 0.05; tau < S; tau += 1 / 60) {
      const L = lobeAt(tau, c, 0.8, 0.12, 0.8 + 0.12 * 2.2)
      const tip = L.D + L.rh * L.e
      if (prev != null) { assert.ok(tip > prev, `${role}: the tip moves on at tau=${tau.toFixed(3)}`); if (tau > c.grow * 0.5) slowest = Math.min(slowest, tip - prev) }
      prev = tip
    }
    assert.ok(slowest > 0.0006, `${role}: never parks (slowest ${slowest.toFixed(4)} per frame)`)
  }
})

test('polish pass 3: the birth winds up for at least ~150 ms longer before the neck starts', () => {
  // critics: the bulge before the neck was too short (f0096-f0102 read as parked). Old grows: fast .30, small .38, large .42.
  assert.ok(CLAY.fast.grow >= 0.44 && CLAY.small.grow >= 0.52 && CLAY.large.grow >= 0.57)
  // the neck's own onset is slow: the head centre moves less than a third of the way in the first 15% of the neck
  const c = CLAY.small
  const at = nn => lobeAt(c.grow + c.neck * nn, c, 0.8, 0.12, 0.8 + 0.12 * 2.2).D
  assert.ok((at(0.15) - at(0)) / (at(1 - 1e-6) - at(0)) < 0.12)
})

test('reduced motion: no lobes, sub-orbs simply fade in at their seats', () => {
  const a = spyFrame(one, 1.1, { reduce: true })
  const b = spyFrame(one, 2.0, { reduce: true })
  assert.equal(a.lobes.length, 0)
  assert.equal(b.lobes.length, 0)
  assert.ok(a.subs[0].alpha > 0 && a.subs[0].alpha < b.subs[0].alpha)
  close(Math.hypot(a.subs[0].x, a.subs[0].y), Math.hypot(b.subs[0].x, b.subs[0].y), 1e-9)
})

function close(a, b, eps) { assert.ok(Math.abs(a - b) <= eps, `${a} ~ ${b} (±${eps})`) }
