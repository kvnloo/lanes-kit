// Jarvis-native motion and marks for everything that is not the orb: a closed-form momentum / gravity model for the
// lanes, the mote field that replaces the orbit rings, the mote wakes that replace the comet tails, the conflict
// repulsion streamlines and the optional dipole loops. Design: docs/jarvis-design-language.md (written from the orb's
// own numbers: orb.js 0.03/frame lerp = tau 0.547 s, dust, shed motes, fresnel palette).
//
// Everything is a pure function of (t, event times): no integrators, no per-frame state, no Math.random (seeded
// rng only), so seek, film and reduced motion keep working. Only used when `theme.jarvis.native` is set and the
// orb adapter draws the lanes as sub-orbs (orbit.js asks); every other theme / orb family never reaches this file.
import { TAU, clamp01, mix, n, n2 } from './math.js'

export const TAU2 = TAU

/** Clay volume by role: sub-orb radius ~ mass^(1/3); the momentum and ease time constants follow it. */
export const MASS = Object.freeze({ fast: 0.6, small: 1, large: 1.8, council: 3, agent: 3.4 })
export const massOf = role => MASS[role] ?? 1
export const radFactor = role => Math.cbrt(massOf(role))

/** Momentum time constant (s): how long a lane's speed lags a step in its target speed. */
export const tauM = role => 0.1 + 0.22 * Math.sqrt(massOf(role))
/** Critically damped enter / leave time constant (s). */
export const tauEase = role => 0.18 + 0.07 * massOf(role)
/** x(u) = 1 - (1 + u/tau) e^(-u/tau): 0 -> 1, monotone, no overshoot (viscous clay). */
export const viscous = (u, tau) => (u <= 0 ? 0 : 1 - (1 + u / tau) * Math.exp(-u / tau))

/**
 * A lane's orbit angle gained from its stalls: each hold [a, b] is a step -omega at a (and +omega at b), and the
 * angle lags a step dOmega by dOmega * tau * (1 - e^(-s/tau)). So a lane coasts omega * tau before it stops and spins
 * back up with the same lag, continuous in angle and speed. `omega` in rad/s.
 */
export function holdAngle(role, omega, t, holds = []) {
  const tau = tauM(role)
  let a = omega * t
  const step = (at, d) => { if (t > at) { const s = t - at; a += d * (s - tau * (1 - Math.exp(-s / tau))) } }
  for (const [h0, h1] of holds) { step(h0, -omega); if (h1 != null) step(h1, omega) }
  return a
}

/** Gravitational sag of an idle lane toward the orb (and a slight droop), only after `after` seconds of idleness. */
export const SAG = Object.freeze({ g: 0.035, tau: 2.5, cap: 0.42 * 16, droop: 0.9, after: 6 })
export function sag(role, idle, R, after = SAG.after) {
  const k = 1 - Math.exp(-Math.max(0, idle - after) / SAG.tau)
  const d = Math.min(SAG.cap, R * SAG.g * Math.sqrt(massOf(role)))
  return { dr: -d * k, dy: SAG.droop * massOf(role) * k }
}
/** The orb's breath (orb.js: sin(0.6 t) * 0.025) reaches the rings as about 1 %. */
export const breatheDr = (R, t) => -R * 0.4 * 0.025 * Math.sin(0.6 * t - Math.atan(0.6 * 0.547))
/** A packet / progress event pulls a lane inward and lets it go: peak at 0.28 s, rest by ~1.6 s; heavier lanes move less. */
export const ABSORB = Object.freeze({ a: 0.08, tau: 0.28 })
export const absorbDr = (role, R, age) => (age == null || age <= 0 ? 0 : -R * ABSORB.a / Math.sqrt(massOf(role)) * (age / ABSORB.tau) * Math.exp(1 - age / ABSORB.tau))

/** Like poles: a conflicting pair pushes apart along its separation axis, momentum-weighted (m_i d_i = m_j d_j). */
export const CONFLICT = Object.freeze({ D: 7, ramp: 0.45, wob: 0.25, hz: 9 })
export function conflictPush(mi, mj, age, end) {
  const e = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
  const k = e(age / CONFLICT.ramp) * (1 - e((age - end) / CONFLICT.ramp))
  const D = CONFLICT.D * k * (1 + CONFLICT.wob * Math.sin(CONFLICT.hz * age))
  return { di: (D * mj) / (mi + mj), dj: (D * mi) / (mi + mj), k }
}

/** The shed-mote wake per role: life (s), motes alive, look. Mote k of N has age (k + 1/2) / N * life. */
export const WAKE = Object.freeze({
  life: { fast: 0.95, small: 1.35, large: 1.9, council: 2.6, agent: 3.0 },
  n: { fast: 16, small: 14, large: 12, council: 10, agent: 10 },
  size: [3.2, 1.2], a0: 0.9, fadeP: 1.4, inward: 0.05, jitter: 1.6
})
const lerp = (a, b, k) => a + (b - a) * k
export function wakeMote(role, k, seedU, seedV, stretch = 1) {
  const L = (WAKE.life[role] ?? WAKE.life.small) * stretch
  const N = WAKE.n[role] ?? WAKE.n.small
  const age = ((k + 0.5) / N) * L
  const u = age / L
  return {
    age, u,
    size: lerp(WAKE.size[0], WAKE.size[1], u) * (0.85 + 0.3 * seedU) * (0.8 + 0.2 * radFactor(role)),
    alpha: WAKE.a0 * Math.pow(1 - u, WAKE.fadeP),
    jx: (seedU - 0.5) * 2 * WAKE.jitter * u, jy: (seedV - 0.5) * 2 * WAKE.jitter * u,
    pull: 1 - WAKE.inward * (1 - Math.exp(-age / 0.9))
  }
}

/** The ring field: motes per ring (the old dotted ring's radius), and its look. */
export const FIELD = Object.freeze({ n: { fast: 60, small: 76, large: 92, council: 108, agent: 124 }, sigmaR: 0.03, size: 1.5, alpha: 0.34, gather: 1.6, gatherSigma: 0.45, drift: 0.15 })
export const HOLO = '#8ee4ff'
export const GLOW = '#5bb8d4'
export const STILL_T = 3.1

/** Seeded generator (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
}
const gauss = r => { let s = 0; for (let i = 0; i < 6; i++) s += r(); return ((s - 3) / Math.sqrt(0.5)) * 0.5 }
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a))

const motesCache = new Map()
/** The seeded motes of one ring: base angle, radial scatter, drift speed, size and alpha shares. */
export function ringMotes(key, count) {
  const id = `${key}:${count}`
  let m = motesCache.get(id)
  if (!m) {
    const r = rng(hashStr(key) ^ count)
    m = Array.from({ length: count }, () => ({ phi: r() * TAU, g: gauss(r), spd: 0.1 + 0.3 * r(), sz: 0.7 + 0.6 * r(), al: 0.55 + 0.45 * r() }))
    motesCache.set(id, m)
  }
  return m
}

// One path per (colour, alpha, size) bucket: zero-length round-capped strokes are dots, so a band of ~100 motes is a
// handful of elements instead of a hundred.
function dots(bucket, C0) {
  const out = []
  for (const [key, pts] of bucket) {
    const [col, a, w] = key.split('|')
    out.push(`<path d="${pts.join('')}" stroke="${col}" stroke-opacity="${a}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`)
  }
  return out.join('')
}
const put = (bucket, col, alpha, w, x, y) => {
  const key = `${col}|${n2(Math.round(alpha * 14) / 14)}|${n2(Math.round(w * 4) / 4)}`
  let a = bucket.get(key)
  if (!a) bucket.set(key, (a = []))
  a.push(`M${n(x)} ${n(y)}h0.01`)
}

/**
 * The mote field of one ring: a density band at the ring's radius (a share `k` of it, `a` visible), brighter and holo
 * near the ring's lanes (density is the cue), squeezed by the orb's field as it spins. SVG, user units around (C, C).
 * @param {{role:string, tint:string, k:number, a:number, thetas:number[], t:number, C:number, R:number}} q
 */
export function ringField(q) {
  const N = FIELD.n[q.role] ?? FIELD.n.small
  const motes = ringMotes(q.role, N)
  const bucket = new Map()
  const axis = 0.06 * q.t
  const base = mix(q.tint, GLOW, 0.5)
  for (const m of motes) {
    const phi = m.phi + m.spd * FIELD.drift * q.t
    const rr = q.R * q.k * (1 + FIELD.sigmaR * m.g) * (1 + 0.045 * Math.cos(2 * (phi - axis)))
    let near = 0
    for (const th of q.thetas) near = Math.max(near, Math.exp(-(wrapA(phi - th) ** 2) / (2 * FIELD.gatherSigma ** 2)))
    const gather = 1 + FIELD.gather * near
    const alpha = Math.min(0.92, FIELD.alpha * m.al * gather) * q.a
    if (alpha < 0.02) continue
    const col = near > 0.5 ? HOLO : near > 0.15 ? mix(base, HOLO, 0.5) : base
    put(bucket, col, alpha, FIELD.size * m.sz, q.C + rr * Math.sin(phi), q.C + rr * Math.cos(phi))
  }
  return dots(bucket)
}

/** The epoch as dust: a ring of motes at the epoch radius; a bump flares it amber (`flash` 0..1). */
export function epochDust({ C, R, t, flash, muted, warn }) {
  const bucket = new Map()
  const motes = ringMotes('epoch', 92)
  const col = mix(muted, warn, flash)
  for (const m of motes) {
    const phi = m.phi + m.spd * FIELD.drift * 0.5 * t
    const rr = R * (1 + 0.012 * m.g)
    put(bucket, col, Math.min(0.9, 0.18 * m.al + 0.55 * flash * m.al), (1.1 + 0.9 * flash) * m.sz, C + rr * Math.sin(phi), C + rr * Math.cos(phi))
  }
  return dots(bucket)
}

/**
 * Two pairs of sparse dipole loops, the orb's field: circles tangent at the orb (x^2 + y^2 = 2 a x), a = 46 and 58
 * units, both sides, 46 motes each, fading in from r 46 to 66. Desktop only (orbit.js).
 */
export function dipoleLoops({ C, t, reduce }) {
  const bucket = new Map()
  const T = reduce ? STILL_T : t
  const rot = 0.06 * T
  const smooth = x => { const k = clamp01(x); return k * k * (3 - 2 * k) }
  for (const a of [46, 58]) for (const side of [1, -1]) {
    const motes = ringMotes(`loop${a}${side}`, 46)
    motes.forEach((m, i) => {
      const u = ((i / 46) + 0.012 * m.spd * T + 0.02 * m.g) * TAU
      const lx = side * a * (1 + Math.cos(u))
      const ly = a * Math.sin(u)
      const r = Math.hypot(lx, ly)
      const alpha = 0.16 * smooth((r - 46) / 20) * m.al
      if (alpha < 0.012) return
      put(bucket, GLOW, alpha, 1.2 * m.sz, C + lx * Math.cos(rot) - ly * Math.sin(rot), C + lx * Math.sin(rot) + ly * Math.cos(rot))
    })
  }
  return dots(bucket)
}

/**
 * A lane's wake: shed motes on its own path at t - age (closed form, so frames stay seekable), shrinking and
 * fading, drawn slightly toward the orb, in the lane's tint leaning to glow, holo when young.
 * @param {{role:string, tint:string, seed:number, at:(age:number)=>{x:number,y:number,split:number}, stretch:number, shift:number, C:number, a:number}} q
 *   `shift`: seconds a stalled lane's wake has been finishing in place (it stops emitting; ages grow by it).
 */
export function wakeMarks(q) {
  const N = WAKE.n[q.role] ?? WAKE.n.small
  const r = rng(hashStr(`wake${q.seed}`))
  const base = mix(GLOW, q.tint, 0.4)
  const out = []
  for (let k = 0; k < N; k++) {
    const su = r(); const sv = r()
    const m = wakeMote(q.role, k, su, sv, q.stretch)
    const age = m.age + q.shift
    const L = (WAKE.life[q.role] ?? WAKE.life.small) * q.stretch
    const u = age / L
    if (u >= 1) continue
    const alpha = WAKE.a0 * Math.pow(1 - u, WAKE.fadeP) * q.a
    if (alpha < 0.02) continue
    const p = q.at(m.age + q.shift)
    const vis = clamp01(p.split * 1.6)
    const pull = 1 - WAKE.inward * (1 - Math.exp(-age / 0.9))
    const size = lerp(WAKE.size[0], WAKE.size[1], u) * (0.85 + 0.3 * su) * (0.8 + 0.2 * radFactor(q.role))
    const col = mix(base, HOLO, (1 - u) * 0.55)
    out.push(`<circle cx="${n(q.C + p.x * pull + m.jx)}" cy="${n(q.C + p.y * pull + m.jy)}" r="${n2(size * 0.4)}" fill="${col}" fill-opacity="${n2(alpha * vis)}"/>`)
  }
  return out.join('')
}

/**
 * Iron filings between like poles: 14 motes stream between a conflicting pair along a lens that bows outward (away
 * from the orb), each fading in and out along its way. `p`, `q` are the pair's positions (user units, around C).
 */
export function streamlines({ C, p, q, t, k, color }) {
  const dx = q.x - p.x
  const dy = q.y - p.y
  const d = Math.hypot(dx, dy) || 1
  let nx = -dy / d
  let ny = dx / d
  const mx = (p.x + q.x) / 2
  const my = (p.y + q.y) / 2
  if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny }
  const bow = Math.min(18, d * 0.18)
  const out = []
  for (let j = 0; j < 14; j++) {
    const u = (j / 14 + 0.3 * t) % 1
    const side = j % 2 ? 1 : 0.55
    const off = bow * side * Math.sin(Math.PI * u)
    const x = p.x + dx * u + nx * off
    const y = p.y + dy * u + ny * off
    out.push(`<circle cx="${n(C + x)}" cy="${n(C + y)}" r="${n2(0.9 + 0.5 * Math.sin(Math.PI * u))}" fill="${color}" fill-opacity="${n2(0.8 * k * Math.sin(Math.PI * u))}"/>`)
  }
  return out.join('')
}
