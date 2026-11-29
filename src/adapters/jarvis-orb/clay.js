/*! Clay births: how a lane's sub-orb is born from the jarvis orb's own surface, and how it goes back.
 *  Original to lanes-kit (MIT, Kevin Rajan). The orb it deforms is TheStack-ai/jarvis-orb (MIT, see ./LICENSE):
 *  the birth is written as extra terms in that orb's own vertex displacement, on top of its simplex noise, so
 *  the lobe, the neck and the newborn are the same material, noise and bloom as the orb.
 *
 *  A birth, in time order (all closed form in t, so any frame can be drawn on its own):
 *   1. pick:   the birth direction and moment come from the orb's own field. The shader's noise is sampled over
 *              the screen-plane rim near the lane's orbit entry angle and over the next ~half second; the birth
 *              goes where (and when) the surface is already extruding most, so it reads as a wave that keeps going.
 *              Lanes that spin up close together take successive pulses (PULSE_GAP apart), never all at once.
 *   2. bulge:  a cosine-cap lobe grows out of that noisy surface (the noise rides on it).
 *   3. neck:   the cap is remapped onto a head + neck surface of revolution: the head moves out, the neck thins.
 *   4. snap:   the head becomes the sub-orb (same place, size, noise field, stretch and colours at that instant);
 *              the main orb's stub snaps back, dents and wobbles, a ripple runs round the surface and a few
 *              motes shed at the neck.
 *   5. clay:   the newborn starts stretched along its velocity, wobbles on a damped spring, and is pulled onto its
 *              ring along a curved, decelerating polar path (its own noise on all along).
 *  A retire is the same played backwards: drawn in along its orbit, it touches at the neck distance, becomes a
 *  head on the surface again, sinks into a bump and smooths out (with the ripple).
 */
import { snoise } from './noise.js'

/** The main orb's sphere radius (orb.js) and the sub-orb mesh radius (orb.js subOrbs). */
const R0 = 0.75
const SUB_R = 0.2
/** The shader's noise: snoise(position * FREQ + uTime * SPEED). */
const FREQ = 1.8
const SPEED = 0.3

/**
 * Per-role clay: fast lanes are born with more snap (short neck, quick spring, more stretch), large ones with a
 * heavier, slower neck. Seconds, and spring rates in 1/s.
 *   grow: bulge time · neck: neck time · e0: stretch at the snap · v0: launch speed (per unit of path) ·
 *   w/z: radial spring (frequency, damping) · wa/za: angular spring · wob/zw: body wobble · into: retire draw-in
 */
export const CLAY = Object.freeze({
  fast: { grow: 0.45, neck: 0.15, e0: 1.5, v0: 7.5, w: 8.5, z: 5.3, wa: 4.6, za: 3.0, wob: 17, zw: 5.0, into: 0.6 },
  small: { grow: 0.53, neck: 0.21, e0: 1.42, v0: 6.0, w: 7.2, z: 4.5, wa: 3.8, za: 2.6, wob: 15, zw: 4.4, into: 0.7 },
  large: { grow: 0.58, neck: 0.27, e0: 1.3, v0: 4.6, w: 6.0, z: 3.7, wa: 3.1, za: 2.2, wob: 12, zw: 3.8, into: 0.8 },
  council: { grow: 0.62, neck: 0.3, e0: 1.26, v0: 4.2, w: 5.6, z: 3.5, wa: 2.9, za: 2.1, wob: 11, zw: 3.6, into: 0.85 },
  agent: { grow: 0.64, neck: 0.32, e0: 1.24, v0: 4.0, w: 5.4, z: 3.4, wa: 2.8, za: 2.0, wob: 10, zw: 3.4, into: 0.9 }
})
const clayOf = role => CLAY[role] ?? CLAY.small

/** Births of lanes that spin up close together sit on successive pulses at least this far apart (s). */
export const PULSE_GAP = 0.42
/** ...and their snaps (the releases the eye counts) at least this far apart, whatever each lane's neck time (s). */
export const SNAP_GAP = 0.3
/** How far ahead of the spin-up the birth may wait for the surface to peak (s). */
export const PULSE_WIN = 0.4
/** The birth direction is searched this far either side of the lane's orbit entry angle (rad). */
export const SEARCH = (70 * Math.PI) / 180
/** The head's share of the cap, and the cap's angular radius on the main orb (rad). */
const UH = 0.55
const CAP = 0.55
/** The head carries this share of the orb's noise amplitude (messy, not lumpy). */
export const HEAD_NOISE = 0.45
/** The head's radius at the snap, as a share of the sub-orb's final radius (it rounds up while it flies). */
const RH_SNAP = 0.78
/** Stretch of the head along the neck at the snap (the clay's pull). */
const NECK_E = 1.15
/** Post-snap: stub snap-back time constant, recoil (dent) amplitude and the ripple. */
const STUB_TAU = 0.045
const DENT = 0.065
/** A retiring sub-orb's tendril: the stub played backwards, reaching out from the body over this long before the touch (s). */
const REACH = 0.17
/** ...and the tendril is fully out this long before the touch, so the last frames close the gap instead of popping a neck into it (s). */
const LEAD = 0.07
/** The draw-in's easing power: the sub-orb's radial (and the ring that follows it, see retireTrack) goes as x^DRAW. */
export const DRAW = 2.4
const RIPPLE = 0.028
/** How long after the snap (or the touch) the main orb still carries a slot's recoil / ripple (s). */
export const AFTER = 0.95
/** The retire's merge: the birth lobe played backwards over this share of its own length. */
const MERGE_K = 0.72
/** How far (rad) a newborn swings round in the orbit's direction as it is pulled out. */
const CURL = 0.45
/** The most lobes the shader takes at once. */
export const MAX_LOBES = 6

const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x)
const smooth = (a, b, x) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k) }
const easeIn = x => { x = clamp01(x); return x * x * x }
const easeInOut = x => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2 }
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))

/** The main orb's spin at t (mood.js frameOf: rotY = 0.06 t, rotX = 0.05 sin(0.03 t)). */
export const spinAt = t => ({ rotY: t * 0.06, rotX: Math.sin(t * 0.03) * 0.05 })

/** World -> the main mesh's object space (three's Euler XYZ: world = Rx Ry obj, so obj = Ry^T Rx^T world). */
export function toObj([x, y, z], rotX, rotY) {
  const cx = Math.cos(rotX), sx = Math.sin(rotX), cy = Math.cos(rotY), sy = Math.sin(rotY)
  const vy = cx * y + sx * z
  const vz = -sx * y + cx * z
  return [cy * x - sy * vz, vy, sy * x + cy * vz]
}
/** Object -> world (Rx Ry). */
export function toWorld([x, y, z], rotX, rotY) {
  const cx = Math.cos(rotX), sx = Math.sin(rotX), cy = Math.cos(rotY), sy = Math.sin(rotY)
  const ux = cy * x + sy * z
  const uz = -sy * x + cy * z
  return [ux, cx * y - sx * uz, sx * y + cx * uz]
}

/** The shader's noise on the undisplaced sphere in world direction `d` at time t (orb at its spin at t). */
export function surfaceNoise(d, t, spin = spinAt(t)) {
  const o = toObj(d, spin.rotX, spin.rotY)
  return snoise(o[0] * R0 * FREQ + t * SPEED, o[1] * R0 * FREQ + t * SPEED, o[2] * R0 * FREQ + t * SPEED)
}

const dirOf = a => [Math.cos(a), Math.sin(a), 0]
/** lanes-kit orbit angle (x = r sin theta, y down = r cos theta) -> world angle (y up). */
export const worldAngle = theta => theta - Math.PI / 2

const memo = new Map()
/**
 * Where and when a lane is born: the screen-plane direction (world angle) and the moment the orb's own surface
 * extrudes most, near the lane's orbit entry angle, no earlier than `lo`. Pure and memoised on its inputs.
 * @param {number} lo earliest birth (the spin-up, or the previous birth + PULSE_GAP)
 * @param {number} entry the lane's orbit entry angle (world, rad)
 * @returns {{tb:number, angle:number, peak:number}}
 */
export function birthPick(lo, entry) {
  const key = `${lo.toFixed(6)}|${entry.toFixed(6)}`
  const hit = memo.get(key)
  if (hit) return hit
  let best = null
  const NA = 28
  const NT = 15
  for (let j = 0; j <= NT; j++) {
    const tb = lo + (PULSE_WIN * j) / NT
    const spin = spinAt(tb)
    for (let i = 0; i <= NA; i++) {
      const off = -SEARCH + (2 * SEARCH * i) / NA
      const a = entry + off
      const n = surfaceNoise(dirOf(a), tb, spin)
      // the surface's own peak, leaning toward the entry angle and toward sooner
      const score = n - 0.3 * (off / SEARCH) ** 2 - 0.22 * (j / NT)
      if (!best || score > best.score + 1e-12) best = { score, tb, angle: wrap(a), peak: n }
    }
  }
  const out = { tb: best.tb, angle: best.angle, peak: best.peak }
  if (memo.size > 512) memo.delete(memo.keys().next().value)
  memo.set(key, out)
  return out
}

/**
 * Birth plans for every lane with a spin-up time, in spin-up order: each takes the next pulse at least PULSE_GAP
 * after the one before. A lane's plan depends only on itself and the lanes that spun up before it, so a lane
 * arriving later never moves an earlier birth.
 * @param {Array<{since:number|null, entry:number, role:string}>} lanes  entry = world angle
 * @returns {Array<{tb:number, angle:number, peak:number}|null>}
 */
export function birthPlans(lanes) {
  const order = lanes.map((l, i) => i).filter(i => lanes[i].since != null).sort((a, b) => lanes[a].since - lanes[b].since || a - b)
  const out = lanes.map(() => null)
  let prev = -Infinity
  let prevSnap = -Infinity
  for (const i of order) {
    // successive pulses, and never two releases within SNAP_GAP of each other (a short neck behind a long one would
    // otherwise snap almost together with it)
    const lo = Math.max(lanes[i].since, prev + PULSE_GAP, prevSnap + SNAP_GAP - snapAfter(lanes[i].role))
    out[i] = birthPick(lo, lanes[i].entry)
    prev = out[i].tb
    prevSnap = out[i].tb + snapAfter(lanes[i].role)
  }
  return out
}

/** A damped spring from 0 to 1 with launch speed v0 (1/s), rate w and damping z; overshoots, settles. */
export function springTo(tau, w, z, v0 = 0) {
  if (tau <= 0) return 0
  const wd = Math.sqrt(Math.max(1e-6, w * w - z * z))
  return 1 - Math.exp(-z * tau) * (Math.cos(wd * tau) + ((z - v0) / wd) * Math.sin(wd * tau))
}

/**
 * The lobe on the main orb `tau` seconds after its birth moment (negative = none yet), in WORLD units.
 * Returns the head (centre distance D, radius rh, neck radius rn, stretch e), the bump amplitude Ab, the
 * bump -> neck blend kN, the cap and whether it has snapped.
 *   rb: the main body's local radius in that direction (world), rhS: head radius at the snap, Dsnap: head
 *   centre at the snap.
 */
export function lobeAt(tau, c, rb, rhS, Dsnap) {
  const G = c.grow
  const N = c.neck
  if (tau < 0) return null
  if (tau < G + N) {
    const g = clamp01(tau / G)
    const nn = clamp01((tau - G) / N)
    // how far the tip has come out of the surface by the end of the bulge. The ease keeps a little speed at its end
    // (and the neck phase starts with some), so the tip never parks between bulge and neck.
    const out = 2.0 * rhS * (0.45 * easeInOut(g) + 0.55 * g)
    const rh = rhS * (0.7 + 0.3 * g)
    const e = 1 + (NECK_E - 1) * easeIn(nn)
    const D = nn > 0 ? rb + rhS + (Dsnap - rb - rhS) * (0.22 * nn + 0.78 * easeIn(nn)) : rb + out - rh
    const rn = rh * (0.95 - 0.8 * Math.pow(nn, 1.6))
    return { snapped: false, D, rh, rn, e, Ab: out, kN: smooth(0.45, 1.0, g), cap: CAP * (0.82 + 0.18 * g) }
  }
  return { snapped: true }
}

/** Times of the lobe for a role: the snap comes this long after the birth moment (s). */
export const snapAfter = role => clayOf(role).grow + clayOf(role).neck

/** Head centre distance at the snap: out past the body, never letting the head's tip reach the inner ring. */
export function dsnapOf(rb, rhS, clear) {
  const tipMax = clear - 0.035
  return Math.max(rb + rhS * 1.5, Math.min(rb + rhS * 2.6, tipMax - rhS * NECK_E))
}

const HIDDEN = Object.freeze({ visible: false, x: 0, y: 0, r: 0, e: 1, axis: [1, 0], hand: 1, motes: [], wakeK: 0, field: null })

/**
 * One lane's clay at time t: the lobe it puts on the main orb (or null) and its sub-orb's pose. World units, y up.
 * @param {{born:number|null, retireAge:number|null, role:string, ring:number, alpha:number, omega:number,
 *   tug:[number,number], rFinal:number, plan:{tb:number, angle:number}|null, seed:number}} q
 *   ring: the lane's ring radius (seat-scaled), alpha: its orbit angle now (world), omega: its angular speed,
 *   rFinal: the sub-orb's settled radius
 * @param {{t:number, scale:number, disp:number, clear:number, rotX:number, rotY:number,
 *   scaleAt:(t:number)=>number, dispAt:(t:number)=>number}} ctx  the main orb now (and at other moments)
 * @returns {{lobe:object|null, sub:object}} sub: { visible, x, y, r, e (stretch), axis (unit, world), hand (1 = still
 *   the orb's own head: noise field, colours, stretch matched to it; 0 = its own lane look), field ({c, rot, scale,
 *   rh}: where the head was in the orb's field), motes, wakeK }
 */
export function clayPose(q, ctx) {
  const c = clayOf(q.role)
  const t = ctx.t
  const rhS = q.rFinal * RH_SNAP
  const S = c.grow + c.neck
  const bodyAt = (d, tt, sc, ds) => (R0 + surfaceNoise(d, tt) * ds) * sc
  const settled = { visible: true, x: q.ring * Math.cos(q.alpha) + q.tug[0], y: q.ring * Math.sin(q.alpha) + q.tug[1], r: q.rFinal, e: 1, axis: [1, 0], hand: 0, motes: [], wakeK: 1, field: null }

  // ---- retire: drawn in along its orbit, touches at the neck distance, becomes a head again, sinks, smooths out
  if (q.retireAge != null && q.retireAge >= 0) {
    const ra = q.retireAge
    const Tin = c.into
    // orbit.js adds a fast retire spiral (pi over 0.9 s) to the lap; the clay takes it out and keeps the lap plus a
    // gentle curl, so the pull reads as drawn in, not whipped round. The touch direction is where that lands at Tin.
    const spiral = x => Math.PI * easeInOut(clamp01(x / 0.9))
    const lap = q.alpha - spiral(ra)
    const curlIn = x => CURL * 0.8 * Math.sign(q.omega || 1) * easeInOut(x)
    const aTouch = lap + q.omega * (Tin - ra) + curlIn(1)
    const d = dirOf(aTouch)
    const rb = bodyAt(d, t, ctx.scale, ctx.disp)
    const Ds = dsnapOf(rb, rhS, ctx.clear)
    if (ra < Tin) {
      const x = ra / Tin
      const rho = q.ring + (Ds - q.ring) * Math.pow(x, DRAW)
      const a = lap + curlIn(x)
      const r = q.rFinal + (rhS - q.rFinal) * smooth(0.3, 1, x)
      const e = 1 + (NECK_E - 1) * smooth(0.4, 1, x) + 0.12 * Math.sin(Math.PI * x)
      const hand = smooth(Tin - 0.3, Tin, ra)
      // velocity: inward (accelerating) and along the orbit
      const vr = ((Ds - q.ring) * DRAW * Math.pow(x, DRAW - 1)) / Tin
      const vx = Math.cos(a) * vr - Math.sin(a) * q.omega * rho
      const vy = Math.sin(a) * vr + Math.cos(a) * q.omega * rho
      const vl = Math.hypot(vx, vy) || 1
      const px = rho * Math.cos(a), py = rho * Math.sin(a)
      // the body reaches for it: the stub of a birth played backwards (a tendril growing out toward the sub-orb),
      // so the neck is already there when they touch, not a frame later
      let reach = null
      if (Tin - ra < REACH + LEAD) {
        const rbR = bodyAt(d, t, ctx.scale, ctx.disp)
        // it points where the sub-orb is now and swings onto the touch direction as they meet (no jump at the hand-over)
        const dReach = dirOf(aTouch + wrap(a - aTouch) * clamp01((Tin - ra) / (REACH + LEAD)))
        const S0 = stubAt(Math.max(0, Tin - ra - LEAD), rbR, Ds, rhS)
        reach = S0.L ? { ...lobeUniform(dReach, S0.L, ctx, null), m: S0.m } : null
      }
      return { lobe: reach, sub: { visible: true, x: px, y: py, r, e, axis: [vx / vl, vy / vl], hand, motes: [], wakeK: 1 - smooth(0, 0.5, x), field: { c: [px, py, 0], rot: { rotX: ctx.rotX, rotY: ctx.rotY }, scale: ctx.scale, rh: r } } }
    }
    const after = ra - Tin
    const M = MERGE_K * S
    if (after > M + AFTER) return { lobe: null, sub: HIDDEN }
    const tauB = S * (1 - after / M)
    const L = tauB > 0 ? lobeAt(Math.min(tauB, S - 1e-6), c, rb, rhS, Ds) : null
    const rec = { dentA: -DENT * 0.6 * Math.exp(-5 * after) * Math.sin(13 * after), rippleA: RIPPLE * smooth(0, 0.05, after) * Math.exp(-2.4 * after), rippleAge: after }
    return { lobe: lobeUniform(d, L, ctx, rec), sub: { ...HIDDEN, motes: motesAt(d, rb, Ds, rhS, after, q.seed + 7) } }
  }

  if (q.plan == null || q.born == null) return { lobe: null, sub: settled }

  const tau = t - q.plan.tb
  const d = dirOf(q.plan.angle)
  if (tau < S) {
    // not born yet: only the lobe (no sub-orb exists outside the orb before the snap)
    if (tau < 0) return { lobe: null, sub: HIDDEN }
    const rb = bodyAt(d, t, ctx.scale, ctx.disp)
    return { lobe: lobeUniform(d, lobeAt(tau, c, rb, rhS, dsnapOf(rb, rhS, ctx.clear)), ctx, null), sub: HIDDEN }
  }

  // ---- born: the head is the sub-orb now. Its snap pose comes from the same closed form at the snap moment.
  const ts = q.plan.tb + S
  const after = t - ts
  if (after > 4) return { lobe: null, sub: settled }
  const scS = ctx.scaleAt(ts)
  const rbS = bodyAt(d, ts, scS, ctx.dispAt(ts))
  const Ds = dsnapOf(rbS, rhS, ctx.clear)
  const d0 = wrap(q.alpha - q.omega * after - q.plan.angle) // its seat at the snap, from the birth angle
  const path = u => {
    const kr = springTo(u, c.w, c.z, c.v0)
    const ka = springTo(u, c.wa, c.za, 0)
    // a curl in the orbit's direction while it flies out (pulled round into the orbit, not shot along a line),
    // gone by the time it settles
    const curl = CURL * Math.sign(q.omega || 1) * clamp01(kr) * Math.exp(-c.za * u)
    const ang = q.plan.angle + (d0 + q.omega * u) * ka + curl
    const rho = Ds + (q.ring - Ds) * kr
    return [rho * Math.cos(ang), rho * Math.sin(ang)]
  }
  const arrive = smooth(0.4, 1.4, after)
  const [px, py] = path(after)
  const [qx, qy] = path(after + 1e-3)
  const vl = Math.hypot(qx - px, qy - py)
  const axis = vl > 1e-9 ? [(qx - px) / vl, (qy - py) / vl] : [d[0], d[1]]
  // clay body: the neck's stretch, a quick extra pull at the snap, then a damped wobble through a squash; it rounds
  // up to its settled size on a spring
  // (the squash half-cycles are damped to 70%: the first one swung the long axis across the path like a flip)
  const wobC = Math.cos(c.wob * after)
  const e = 1 + (c.e0 - 1) * Math.exp(-c.zw * after) * (wobC < 0 ? 0.7 * wobC : wobC) + (NECK_E - c.e0) * Math.exp(-after / 0.02)
  const r = rhS + (q.rFinal - rhS) * springTo(after, c.w * 0.9, c.z, 0)
  const hand = 1 - smooth(0, 0.7, after)
  let lobe = null
  if (after < AFTER) {
    // the stub: what is left of the neck springs back into the body as a thin tendril with a small blob on its end,
    // sinking in (and blending away) within ~5 frames, then the body dents and wobbles
    const rb = bodyAt(d, t, ctx.scale, ctx.disp)
    const { L, m } = stubAt(after, rb, Ds, rhS)
    const U = lobeUniform(d, L, ctx, {
      dentA: -DENT * Math.exp(-c.zw * 0.9 * after) * Math.sin(c.wob * 0.8 * after + 0.6) * smooth(0, 0.03, after),
      rippleA: RIPPLE * Math.exp(-2.4 * after),
      rippleAge: after
    })
    lobe = { ...U, m: L ? m : 0 }
  }
  return {
    lobe,
    sub: {
      visible: true, x: px + q.tug[0] * arrive, y: py + q.tug[1] * arrive, r, e, axis, hand, wakeK: arrive,
      field: { c: [Ds * d[0], Ds * d[1], 0], rot: spinAt(ts), scale: scS, rh: rhS },
      motes: motesAt(d, rbS, Ds, rhS, after, q.seed)
    }
  }
}

/**
 * The tendril a snapped neck leaves on the body (a thin neck with a small bead on its end), `after` seconds after the
 * snap: out at the junction at 0, sinking back into the body within ~5 frames. A retire plays it in reverse before the
 * touch. `m` is how much of it is still out of the body (0..1).
 */
function stubAt(after, rb, Ds, rhS) {
  const rnS = rhS * 0.15
  const tip = Math.max(rnS * 1.8, rhS * 0.32)
  const junction = Ds - rhS * NECK_E * 0.6
  const E = Math.exp(-after / STUB_TAU)
  const Dst = rb + (junction - rb) * E - tip * 1.4 * (1 - E)
  const m = clamp01((Dst + tip - rb) / tip)
  const L = m > 0 ? { snapped: false, D: Dst, rh: tip, rn: rnS, e: 1, Ab: Math.max(0, Dst + tip - rb), kN: 1, cap: CAP } : null
  return { L, m }
}

/**
 * The dotted track a retiring lane leaves behind follows its sub-orb in (the sub-orb's radial goes as x^DRAW over the
 * role's `into` seconds, so the ring does too, easing to where the neck is reached and fading out as it touches), not
 * the layout's own shrink, which would run ahead of it.
 * @param {string} role @param {number} age seconds since the retire
 * @param {number} ring the lane's ring (user units) @param {number} clear the innermost ring (user units)
 * @returns {{k:number, a:number}} the ring's radius as a share of `ring`, and its opacity share
 */
export function retireTrack(role, age, ring, clear) {
  const x = clamp01(age / clayOf(role).into)
  const touch = Math.min(1, (0.9 * clear) / Math.max(ring, 1e-6))
  return { k: 1 - Math.pow(x, DRAW) * (1 - touch), a: 1 - smooth(0.7, 1, x) }
}

/** A few motes shed where the neck snapped (or touched): closed form, seeded by the lane. */
function motesAt(d, rb, Ds, rhS, after, seed) {
  if (after < 0 || after > 1.2) return []
  const out = []
  const base = rb + Math.max(0, Ds - rhS * NECK_E - rb) * 0.5
  let s = (Math.floor(Math.abs(seed) * 1000) + 99991) >>> 0
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
  const k = (1 - Math.exp(-4 * after)) / 4
  for (let j = 0; j < 9; j++) {
    const a = Math.atan2(d[1], d[0]) + (rnd() - 0.5) * 2.4
    const sp = 0.25 + rnd() * 0.55
    const side = (rnd() - 0.5) * 0.06
    out.push({
      x: d[0] * base - d[1] * side + Math.cos(a) * sp * k,
      y: d[1] * base + d[0] * side + Math.sin(a) * sp * k,
      a: 0.85 * Math.exp(-3.2 * after) * smooth(0, 0.04, after),
      size: 0.6 + rnd() * 0.5
    })
  }
  return out
}

/**
 * One lobe as the shader's uniforms (main-orb OBJECT units: divided by the orb's scale, the direction turned into
 * the mesh's frame). `L` is lobeAt's output (or the stub), `rec` the recoil / ripple.
 */
export function lobeUniform(dWorld, L, ctx, rec) {
  const d = toObj(dWorld, ctx.rotX, ctx.rotY)
  const k = 1 / ctx.scale
  const live = L && !L.snapped
  return {
    d,
    m: L ? 1 : 0,
    D: live ? L.D * k : 0,
    rh: live ? L.rh * k : 0,
    rn: live ? L.rn * k : 0,
    e: live ? L.e : 1,
    cap: L ? L.cap : CAP,
    kN: live ? L.kN : 0,
    Ab: L ? L.Ab * k : 0,
    headDisp: ctx.disp * HEAD_NOISE,
    dentA: rec ? rec.dentA * k : 0,
    dentCap: 0.5,
    rippleA: rec ? rec.rippleA * k : 0,
    rippleAge: rec ? rec.rippleAge : 0
  }
}

// ---------------------------------------------------------------- JS mirror of the shader's lobe (tests, measures)

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
const mixv = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

/**
 * The main orb's vertex for unit object normal `nrm` (object units, before the orb's scale), exactly as the
 * vertex shader computes it: the original's noise displacement, then each lobe. `region` reports whether the
 * vertex lies inside some lobe's cap (`cap`) and whether it is on a head (`head`).
 */
export function mainVertex(nrm, t, disp, lobes) {
  const T = t * SPEED
  const noise = snoise(nrm[0] * R0 * FREQ + T, nrm[1] * R0 * FREQ + T, nrm[2] * R0 * FREQ + T)
  let pos = scl(nrm, R0 + noise * disp)
  let inCap = false
  let head = false
  for (const L of lobes) {
    if (!L) continue
    const d = L.d
    const c = Math.max(-1, Math.min(1, dot(nrm, d)))
    const phi = Math.acos(c)
    let rad = L.dentA * Math.exp(-((phi / L.dentCap) ** 2))
    const x = phi - 2.6 * L.rippleAge
    rad += L.rippleA * Math.cos(x * 9) * Math.exp(-(x * x) / 0.2)
    pos = add(pos, nrm, rad)
    if (L.m <= 0 || phi >= L.cap) continue
    inCap = true
    const u = phi / L.cap
    let perp = add(nrm, d, -c)
    const pl = Math.hypot(perp[0], perp[1], perp[2])
    perp = pl > 1e-5 ? scl(perp, 1 / pl) : norm(Math.abs(d[0]) < 0.9 ? [1 - d[0] * d[0], -d[0] * d[1], -d[0] * d[2]] : [-d[1] * d[0], 1 - d[1] * d[1], -d[1] * d[2]])
    const cap = Math.pow(0.5 + 0.5 * Math.cos(Math.PI * u), 1.5)
    const bump = add(pos, nrm, L.Ab * cap)
    let lob = bump
    if (L.kN > 0 && L.rh > 0) {
      const se = Math.sqrt(L.e)
      const psin = Math.PI - Math.asin(Math.min(1, (L.rn * se) / L.rh))
      let hp
      if (u < UH) {
        head = true
        const psi = (u / UH) * psin
        const hdir = add(scl(d, Math.cos(psi)), perp, Math.sin(psi))
        const C = scl(d, L.D)
        const hb = add(C, hdir, L.rh)
        const hn = snoise(hb[0] * FREQ + T, hb[1] * FREQ + T, hb[2] * FREQ + T) * smooth(1, 0.7, u / UH)
        let qv = scl(hdir, L.rh + hn * L.headDisp)
        const qa = dot(qv, d)
        qv = add(scl(add(qv, d, -qa), 1 / se), d, qa * L.e)
        hp = add(C, qv)
      } else {
        const v = (u - UH) / (1 - UH)
        const zA = L.D + L.rh * L.e * Math.cos(psin)
        const zB = dot(pos, d)
        const rB = Math.hypot(...add(pos, d, -zB))
        const z = zA + (zB - zA) * v
        const r = L.rn + (rB - L.rn) * Math.pow(v, 2.5)
        hp = add(scl(d, z), perp, r)
      }
      lob = mixv(bump, hp, L.kN)
    }
    pos = mixv(pos, lob, L.m)
  }
  return { pos, inCap, head }
}

/** Projected (camera z = 3) screen-plane radius of an object-space point of the main orb, in world units. */
export function projectedRadius(pObj, scale, rotX, rotY) {
  const w = toWorld(scl(pObj, scale), rotX, rotY)
  const k = 3 / (3 - w[2])
  return Math.hypot(w[0] * k, w[1] * k)
}

/** Fibonacci directions on the unit sphere (test sampling). */
export function sphereDirs(n) {
  const out = []
  const g = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n
    const r = Math.sqrt(1 - y * y)
    out.push([Math.cos(g * i) * r, y, Math.sin(g * i) * r])
  }
  return out
}

