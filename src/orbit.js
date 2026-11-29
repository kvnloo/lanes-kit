// LaneOrbit: the voice orb with its helper lanes circling it as small coloured planets with comet
// trails, an epoch ring around them and the blackboard slate below. Planets are plain dots (never
// orbs), unless the orb adapter draws its own (`drawsPlanets`: jarvis-orb's sub-orbs). Every motion is caused by an event (fx.js): a draft flies a packet to the slate, a verify locks
// a ring, a correction strikes the replaced lane, an escalation hands a packet to a bigger lane, a
// barge-in sends a shockwave and voids in-flight packets, a refused late write bounces off the epoch
// ring, a council forms its seats, a stalled lane freezes, a rebind crossfades its hue, a retired lane
// sinks back into the orb. Pure: renderLaneOrbit(view, t) -> SVG string.
import { orbAdapter, voiceOrbMarks } from './orb.js'
import { CATALOG } from './model.js'
import { FX_DUR } from './fx.js'
import { TAU, clamp01, eo, esc, io, lerp, mix, n, n2, prog, springK } from './math.js'
import { laneHue, roleTint, theme } from './themes.js'
import { STILL_T, absorbDr, breatheDr, conflictPush, dipoleLoops, epochDust, holdAngle, massOf, ringField, sag, streamlines, tauEase, viscous, wakeMarks } from './jarvisNative.js'

/** Ring radius per role, in viewBox units (fast inner, agent outer). */
export const ORBIT_R = Object.freeze({ fast: 60, small: 76, large: 92, council: 108, agent: 120 })
/** The epoch ring: late writes from a cancelled epoch bounce off it. */
export const EPOCH_R = 132
/**
 * Seconds per lap. Each divides 19.2 s so a cached loop is seamless; fast laps 8x per loop, council once,
 * so a fast lane visibly races and a council lane drifts.
 */
export const PERIOD = Object.freeze({ fast: 2.4, small: 4.8, large: 9.6, council: 19.2, agent: 19.2 })
export const LOOP = 19.2
const PHASE = { fast: 0, small: Math.PI / 2, large: Math.PI, council: (3 * Math.PI) / 2, agent: Math.PI / 3 }
export const PLANET = 6.5
export const VIEW = 2 * (EPOCH_R + 12) // 288
export const SLATE_Y = VIEW / 2 + EPOCH_R + 20
export const VIEW_H = SLATE_Y + 14
const C = VIEW / 2
export const ORB = 84 // the voice orb as drawn at the centre: big, alone, the hero
/** Board v2 on a wide panel: the orb is drawn this much larger (it was small inside its innermost ring). */
export const HERO = 1.2
/** Seconds a lane takes to spring out of the orb onto its ring (default motion). */
export const SPLIT_S = 1.2
const SEAT_EASE = 1.0 // seats slide apart gently (sine ease, peak ~1.6 rad/s), slower than a fast lane laps
const RETIRE_S = 0.9

export const orbitRadius = role => ORBIT_R[role] ?? ORBIT_R.small
export const lanePeriod = role => PERIOD[role] ?? PERIOD.small
export const angularSpeed = role => TAU / lanePeriod(role)

/** How far a lane has sprung out (0 in the orb, overshoots past 1 per the theme's spring, then 1); retire sinks it back. */
export function laneSplit(lane, t, motion) {
  const m = motion ?? { split: SPLIT_S, decay: 6.5, freq: 9 }
  // jarvis (motion.mass): a lane eases onto its ring like viscous clay, critically damped, no overshoot
  let s = lane.since == null ? 1 : m.mass ? viscous(t - lane.since, tauEase(lane.role)) : springK(prog(t, lane.since, lane.since + m.split), m.decay, m.freq)
  if (lane.retiredAt != null) s *= 1 - io(prog(t, lane.retiredAt, lane.retiredAt + RETIRE_S))
  return s
}

/** Orbit time for a lane: its clock stops while it is stalled (timeout / failure) and resumes after. */
function laneClock(lane, t) {
  let lost = 0
  for (const [a, b] of lane.hold ?? []) {
    if (t <= a) continue
    lost += Math.min(t, b ?? Infinity) - a
  }
  return t - lost
}

/**
 * Where every lane's planet sits at time t, centre (0,0). Pure.
 * Seats on a ring ease to even spacing when a lane joins (never jump), a stalled lane freezes in place,
 * a retiring lane spirals into the orb.
 * @param {Array<{id:string, role:string, state?:string, since?:number, away?:boolean, hold?:Array, retiredAt?:number}>} lanes
 * @param {number} t orbit seconds
 * @param {boolean} [reduce] reduced motion: fixed seats, no spin
 * @param {number} [splitT] clock for the spring-out (defaults to t; differs only while hover-paused)
 * @param {object} [motion] the theme's motion personality
 */
export function orbitLayout(lanes, t, reduce = false, splitT = t, motion) {
  const roleLanes = new Map()
  for (const l of lanes) if (!(l.state === 'failed' && !(l.hold ?? []).length)) {
    if (!roleLanes.has(l.role)) roleLanes.set(l.role, [])
    roleLanes.get(l.role).push(l)
  }
  const total = [...roleLanes.values()].reduce((a, b) => a + b.length, 0)
  const parked = new Map()
  let k = 0
  return lanes.map(lane => {
    const r = orbitRadius(lane.role)
    const split = reduce ? (lane.retiredAt != null && splitT >= lane.retiredAt + RETIRE_S ? 0 : 1) : laneSplit(lane, splitT, motion)
    if (lane.state === 'failed' && !(lane.hold ?? []).length) {
      // A lane reported dead with no history waits at the top of its ring as a struck ring, never hidden.
      const j = parked.get(r) ?? 0
      parked.set(r, j + 1)
      const theta = Math.PI + j * 0.45
      return { id: lane.id, role: lane.role, r, split, theta, x: r * split * Math.sin(theta), y: r * split * Math.cos(theta), parked: true }
    }
    const peers = roleLanes.get(lane.role)
    const j = peers.indexOf(lane)
    // Seats: lanes already out ease from the old spacing to the new one when a peer joins.
    const out = peers.filter(p => p.since == null || p.since <= splitT)
    const kNow = Math.max(1, out.length)
    let offset = (TAU * j) / Math.max(kNow, j + 1)
    if (!reduce && kNow >= 2 && j < kNow - 1) {
      const newest = out[kNow - 1].since
      if (newest != null) offset = lerp((TAU * j) / (kNow - 1), (TAU * j) / kNow, (1 - Math.cos(Math.PI * prog(splitT, newest, newest + SEAT_EASE))) / 2)
    }
    let theta
    if (reduce) theta = (Math.PI * (k + 0.5)) / Math.max(1, total)
    else {
      // jarvis (motion.mass): a stall is a step in the target speed, so the lane coasts omega * tau before it stops
      theta = Math.PI / 4 + (PHASE[lane.role] ?? 0) + offset + (motion?.mass ? holdAngle(lane.role, angularSpeed(lane.role), t, lane.hold) : angularSpeed(lane.role) * laneClock(lane, t))
      if (lane.retiredAt != null) theta += Math.PI * io(prog(splitT, lane.retiredAt, lane.retiredAt + RETIRE_S))
    }
    k++
    return { id: lane.id, role: lane.role, r, split, theta, x: r * split * Math.sin(theta), y: r * split * Math.cos(theta), parked: false }
  })
}

/** A lane's position `dt` seconds ago (its comet tail), including its spring at that moment. */
export function trailPoint(lane, lanes, t, dt, splitT = t, motion) {
  const s = orbitLayout(lanes, t - dt, false, splitT - dt, motion).find(p => p.id === lane.id)
  return s ? { x: s.x, y: s.y, split: s.split } : { x: 0, y: 0, split: 0 }
}

// ---------------------------------------------------------------- planet bodies, one per theme style

const ROLE_SHAPE = { fast: 'diamond', small: 'circle', large: 'square', council: 'triangle', agent: 'hex' }

function shape(kind, x, y, r, attrs) {
  if (kind === 'diamond') return `<path d="M${n(x)} ${n(y - r * 1.25)}L${n(x + r * 1.25)} ${n(y)}L${n(x)} ${n(y + r * 1.25)}L${n(x - r * 1.25)} ${n(y)}Z" ${attrs}/>`
  if (kind === 'square') return `<rect x="${n(x - r)}" y="${n(y - r)}" width="${n(2 * r)}" height="${n(2 * r)}" ${attrs}/>`
  if (kind === 'triangle') return `<path d="M${n(x)} ${n(y - r * 1.3)}L${n(x + r * 1.2)} ${n(y + r * 0.85)}L${n(x - r * 1.2)} ${n(y + r * 0.85)}Z" ${attrs}/>`
  if (kind === 'hex') return `<path d="${[0, 1, 2, 3, 4, 5].map(i => `${i ? 'L' : 'M'}${n(x + r * 1.15 * Math.cos((Math.PI / 3) * i))} ${n(y + r * 1.15 * Math.sin((Math.PI / 3) * i))}`).join('')}Z" ${attrs}/>`
  return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${attrs}/>`
}

function body(th, role, x, y, r, c) {
  switch (th.planet) {
    case 'glyph':
      return shape(ROLE_SHAPE[role] ?? 'circle', x, y, r * 0.86, `fill="${c}"`)
    case 'ink':
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r + 1.6)}" fill="${th.panel}" stroke="${c}" stroke-width="0.8"/>` +
        `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.78)}" fill="${c}"/>`
    case 'gem':
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r + 2.4)}" fill="none" stroke="${c}" stroke-width="0.7" stroke-opacity="0.55"/>` +
        `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${c}" stroke="${th.bg}" stroke-width="0.9"/>` +
        `<circle cx="${n(x - r * 0.32)}" cy="${n(y - r * 0.32)}" r="${n(r * 0.3)}" fill="#fffaf0" fill-opacity="0.6"/>`
    case 'glass':
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${c}" fill-opacity="0.72" stroke="#ffffff" stroke-width="1" stroke-opacity="0.85"/>` +
        `<path d="M${n(x - r * 0.62)} ${n(y - r * 0.12)}A${n(r * 0.66)} ${n(r * 0.66)} 0 0 1 ${n(x + r * 0.2)} ${n(y - r * 0.64)}" fill="none" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round" stroke-opacity="0.9"/>`
    case 'neon':
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 2.3)}" fill="${c}" fill-opacity="0.16"/>` +
        `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 1.45)}" fill="${c}" fill-opacity="0.28"/>` +
        `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="#ffffff" stroke="${c}" stroke-width="1.8"/>`
    default:
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${c}" stroke="${th.bg}" stroke-width="0.9"/>` +
        `<circle cx="${n(x - r * 0.3)}" cy="${n(y - r * 0.3)}" r="${n(r * 0.33)}" fill="#ffffff" fill-opacity="0.45"/>`
  }
}

/** The comet tail in the theme's style: dots, pixels, an ink arc or a neon streak. */
function trail(th, pts, c) {
  const out = []
  const N = pts.length
  if (!N) return ''
  if (th.trailStyle === 'arc' || th.trailStyle === 'streak') {
    for (let i = 0; i < N - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      const k = 1 - i / N
      const vis = clamp01(Math.min(a.split, b.split) * 1.6)
      if (th.trailStyle === 'streak') {
        out.push(`<line x1="${n(C + a.x)}" y1="${n(C + a.y)}" x2="${n(C + b.x)}" y2="${n(C + b.y)}" stroke="${c}" stroke-width="${n(PLANET * 1.6 * k)}" stroke-linecap="round" stroke-opacity="${n2(0.16 * k * vis)}"/>`,
          `<line x1="${n(C + a.x)}" y1="${n(C + a.y)}" x2="${n(C + b.x)}" y2="${n(C + b.y)}" stroke="${c}" stroke-width="${n(1.6 * k + 0.4)}" stroke-linecap="round" stroke-opacity="${n2(0.85 * k * vis)}"/>`)
      } else {
        out.push(`<line x1="${n(C + a.x)}" y1="${n(C + a.y)}" x2="${n(C + b.x)}" y2="${n(C + b.y)}" stroke="${c}" stroke-width="${n(0.6 + 2.2 * k)}" stroke-linecap="round" stroke-opacity="${n2(0.7 * k * vis)}"/>`)
      }
    }
    return out.join('')
  }
  for (let i = N - 1; i >= 1; i--) {
    const p = pts[i]
    const vis = clamp01(p.split * 1.6)
    const rr = Math.max(1.1, PLANET * (1 - (i / N) * 0.75))
    const a = (0.45 - (i / N) * 0.4) * vis
    if (th.trailStyle === 'pixels') out.push(`<rect x="${n(C + p.x - rr * 0.55)}" y="${n(C + p.y - rr * 0.55)}" width="${n(rr * 1.1)}" height="${n(rr * 1.1)}" fill="${c}" fill-opacity="${n2(a)}"/>`)
    else out.push(`<circle cx="${n(C + p.x)}" cy="${n(C + p.y)}" r="${n(rr)}" fill="${c}" fill-opacity="${n2(a)}"/>`)
  }
  return out.join('')
}

const arc = (x, y, r, k, attrs) => {
  const len = TAU * r
  return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="none" stroke-dasharray="${n(len * clamp01(k))} ${n(len)}" transform="rotate(-90 ${n(x)} ${n(y)})" ${attrs}/>`
}

/** A lane's colour at t: its provider hue, crossfading from the old provider's after a rebind; bad when stalled. */
function hueAt(th, lane, t) {
  let c = laneHue(th, lane)
  const ease = th.motion?.ease ?? 0.44
  if (lane.modelAt != null && t - lane.modelAt < ease) {
    const was = laneHue(th, { ...lane, provider: lane.prevProvider })
    c = mix(was, c, io(clamp01((t - lane.modelAt) / ease)))
  }
  const stalled = lane.state === 'timeout' || (lane.state === 'failed' && (lane.hold ?? []).length)
  if (stalled) c = mix(c, th.bad, io(clamp01((t - (lane.stateAt ?? 0)) / ease)))
  else if ((lane.prevState === 'timeout' || lane.prevState === 'failed') && lane.stateAt != null && t - lane.stateAt < ease) c = mix(th.bad, c, io(clamp01((t - lane.stateAt) / ease)))
  return c
}

function planetMarks(lane, s, lanes, t, th, o, st, tug) {
  const c = hueAt(th, lane, st)
  const a = clamp01(s.split * 1.6)
  if (a <= 0.003) return ''
  const out = []
  const title = `<title>${esc(lane.role.toUpperCase())} · ${esc(lane.label ?? lane.id)} · ${esc(lane.state ?? 'idle')}</title>`
  const x = C + s.x + (tug?.x ?? 0)
  const y = C + s.y + (tug?.y ?? 0)
  if (s.parked) {
    const r = PLANET
    out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="none" stroke="${th.bad}" stroke-width="1.3"/>`,
      `<line x1="${n(x - r * 0.6)}" y1="${n(y - r * 0.6)}" x2="${n(x + r * 0.6)}" y2="${n(y + r * 0.6)}" stroke="${th.bad}" stroke-width="1.3"/>`)
    return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="failed" opacity="${n2(a)}">${title}${out.join('')}</g>`
  }
  if (lane.away) {
    out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(PLANET)}" fill="none" stroke="${c}" stroke-width="1.3" stroke-dasharray="2 2.4" stroke-opacity="0.8"/>`)
    return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="away" opacity="${n2(a)}">${title}${out.join('')}</g>`
  }
  const m = th.motion
  const busy = lane.state === 'thinking'
  const stalled = (lane.hold ?? []).some(([h0, h1]) => st >= h0 && (h1 == null || st < h1))
  if (!o.reduce && !o.paused && !stalled) {
    // The tail spans more time on a fast lane (sqrt of angular speed), so fast reads fast; a thinking lane's tail lengthens.
    const stretch = Math.sqrt(angularSpeed(lane.role) / angularSpeed('fast'))
    const grow = busy ? 1.6 : 1
    const count = Math.round(m.trail * grow)
    const pts = [{ x: s.x, y: s.y, split: s.split }]
    for (let k = 1; k <= count; k++) pts.push(trailPoint(lane, lanes, t, k * m.trailDt * stretch, st, m))
    out.push(trail(th, pts, c))
  }
  if (busy) {
    const pulse = o.reduce ? 0.5 : 0.5 + 0.5 * Math.sin(st * m.pulse)
    const grow = io(clamp01((st - (lane.stateAt ?? 0)) / m.ease))
    out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(PLANET * (1.9 + 0.4 * pulse) * grow)}" fill="${c}" fill-opacity="${n2((0.14 + 0.12 * pulse) * grow)}"/>`)
  }
  if (lane.pulseAt != null && st >= lane.pulseAt && st < lane.pulseAt + 0.9) {
    // A write: one ring rings out from the planet.
    const ph = (st - lane.pulseAt) / 0.9
    out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(PLANET * (1.2 + 2.2 * eo(ph)))}" fill="none" stroke="${c}" stroke-width="1.2" stroke-opacity="${n2(0.8 * (1 - ph))}"/>`)
  }
  const blocked = lane.state === 'blocked'
  const r = PLANET * (busy ? 1.1 : 1)
  let bx = x
  if (blocked && !o.reduce) {
    const k = clamp01((st - (lane.stateAt ?? 0)) / 0.5)
    bx += 2.2 * Math.sin(st * 38) * (1 - k)
  }
  out.push(`<g opacity="${n2(blocked ? lerp(1, 0.42, io(clamp01((st - (lane.stateAt ?? 0)) / m.ease))) : 1)}">${body(th, lane.role, bx, y, r, c)}</g>`)
  const ease = m.ease
  if (lane.state === 'timeout') {
    const k = io(clamp01((st - (lane.stateAt ?? 0)) / ease))
    out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(PLANET + 4)}" fill="none" stroke="${th.bad}" stroke-width="1.3" stroke-dasharray="2.2 2.2" stroke-opacity="${n2(0.9 * k)}"/>`,
      `<path d="M${n(x)} ${n(y - 2.6)}V${n(y)}L${n(x + 2)} ${n(y + 1.4)}" fill="none" stroke="${th.bg}" stroke-width="1.2" stroke-linecap="round" opacity="${n2(k)}"/>`)
  }
  if (lane.state === 'retrying' && !o.reduce) {
    const k = io(clamp01((st - (lane.stateAt ?? 0)) / ease))
    const rr = PLANET + 4
    out.push(`<g transform="rotate(${n((st * 300) % 360)} ${n(x)} ${n(y)})">${arc(x, y, rr, 0.3, `stroke="${th.warn}" stroke-width="1.5" stroke-linecap="round" stroke-opacity="${n2(k)}"`)}</g>`)
  }
  if (blocked) {
    // A padlock: the privacy filter kept the question from this provider.
    const k = io(clamp01((st - (lane.stateAt ?? 0)) / ease))
    const lx = x + PLANET + 5
    const ly = y - PLANET - 3
    out.push(`<g opacity="${n2(k)}" transform="translate(${n(lx)} ${n(ly)}) scale(${n2(0.7 + 0.3 * springK(clamp01((st - (lane.stateAt ?? 0)) / 0.6), 6, 10))})">` +
      `<rect x="-4.2" y="-1" width="8.4" height="6.6" rx="1.2" fill="${th.lock}"/>` +
      `<path d="M-2.6 -1V-3.2A2.6 2.6 0 0 1 2.6 -3.2V-1" fill="none" stroke="${th.lock}" stroke-width="1.4"/>` +
      `<circle cx="0" cy="2.2" r="0.9" fill="${th.bg}"/></g>`)
  }
  if (lane.progress != null && !blocked) {
    const k = clamp01(lane.progress)
    out.push(arc(x, y, PLANET + 4.5, 1, `stroke="${th.faint}" stroke-width="1.6"`), arc(x, y, PLANET + 4.5, k, `stroke="${th.ok}" stroke-width="1.6" stroke-linecap="round"`))
  }
  return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="${esc(lane.state ?? 'idle')}" opacity="${n2(a)}">${title}${out.join('')}</g>`
}

/** 0..1: how hard a conflict pulls on this lane at t (until a verdict, a close or an epoch bump resolves it). */
export function conflictK(fx, id, t) {
  let best = 0
  for (const f of fx) {
    if (f.kind !== 'conflict' || !f.target || (f.lane !== id && f.target !== id) || f.at > t) continue
    const endF = fx.find(x => (x.kind === 'council-verdict' || x.kind === 'council-close' || x.kind === 'bump') && x.at > f.at)
    const end = endF ? endF.at : f.at + 4
    best = Math.max(best, io(clamp01((t - f.at) / 0.45)) * (1 - io(clamp01((t - end) / 0.45))))
  }
  return best
}

/** Seconds since the latest fx (at or before t, within `win` s) that `match`es, or null. */
export function lastAge(fx, t, match, win = 4) {
  let age = null
  for (const f of fx) if (f.at <= t && t - f.at < win && match(f)) age = age == null ? t - f.at : Math.min(age, t - f.at)
  return age
}

/**
 * What an adapter that draws its own planets (`drawsPlanets`, e.g. jarvis-orb's sub-orbs) needs per lane: where it
 * is (the same orbit maths as every theme, user units around the orb centre), how visible, its role tint, its state
 * and the board events that touch it, and its wake (where it was, as the comet tail would be). Pure.
 */
function entryTheta(lane, lanes, m) {
  const at = lane.since + ENTRY_DT
  const before = lanes.filter(l => l.since != null && (l.since < lane.since || l === lane))
  return orbitLayout(before, at, false, at, m).find(p => p.id === lane.id)?.theta ?? 0
}
/** Seconds after its spin-up at which a lane's orbit angle counts as where it enters its ring. */
const ENTRY_DT = 0.9

function planetInfo(view, lane, s, lanes, t, th, o, st, tug, i, raw = s.split) {
  const fx = view.fx ?? []
  const m = th.motion
  const stalled = (lane.hold ?? []).some(([h0, h1]) => st >= h0 && (h1 == null || st < h1))
  const busy = lane.state === 'thinking'
  const wake = []
  if (!s.parked && !lane.away && !o.reduce && !o.paused && !stalled && !o.nat) {
    const stretch = Math.sqrt(angularSpeed(lane.role) / angularSpeed('fast'))
    const count = Math.round(m.trail * (busy ? 1.6 : 1))
    for (let k = 1; k <= count; k++) wake.push(trailPoint(lane, lanes, t, k * m.trailDt * stretch, st, m))
  }
  return {
    id: lane.id, i, role: lane.role, tint: parseInt(roleTint(th, lane.role).slice(1), 16),
    x: s.x + (tug?.x ?? 0), y: s.y + (tug?.y ?? 0), split: s.split, a: clamp01(s.split * 1.6),
    t: st, state: lane.state ?? 'idle', prevState: lane.prevState ?? null, stateAt: lane.stateAt ?? null,
    born: lane.since != null ? st - lane.since : null, retiring: lane.retiredAt != null && st >= lane.retiredAt,
    // for adapters that animate their own births (jarvis-orb's clay): the ring (seat-scaled), the orbit angle now,
    // the lap speed, the spin-up / retire clocks and the orbit angle the lane enters at (fixed once it spins up:
    // only it and the lanes before it count)
    ring: s.r * (raw > 1e-9 ? Math.min(1, s.split / raw) : 1), theta: s.theta, omega: s.parked || stalled || o.orbitT != null ? 0 : angularSpeed(lane.role),
    since: lane.since ?? null, retireAge: lane.retiredAt != null && st >= lane.retiredAt ? st - lane.retiredAt : null,
    entry: lane.since != null ? entryTheta(lane, lanes, m) : s.theta, tug: [tug?.x ?? 0, tug?.y ?? 0],
    parked: Boolean(s.parked), away: Boolean(lane.away), blocked: lane.state === 'blocked', stalled,
    conflict: o.reduce ? 0 : conflictK(fx, lane.id, st),
    ages: o.reduce ? {} : laneAges(fx, lane, st),
    wake: wake.map(q => ({ x: q.x, y: q.y, split: q.split }))
  }
}

/** A lane drawn by the orb adapter still owns a hit target (and its title) in the layer, invisible. */
function planetHit(lane, s, th, tug) {
  const a = clamp01(s.split * 1.6)
  if (a <= 0.003) return ''
  const x = C + s.x + (tug?.x ?? 0)
  const y = C + s.y + (tug?.y ?? 0)
  const title = `<title>${esc(lane.role.toUpperCase())} · ${esc(lane.label ?? lane.id)} · ${esc(lane.state ?? 'idle')}</title>`
  return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="${esc(s.parked ? 'failed' : lane.away ? 'away' : lane.state ?? 'idle')}" data-planet="sub-orb">${title}<circle cx="${n(x)}" cy="${n(y)}" r="${n(PLANET + 2)}" fill="${th.bg}" fill-opacity="0"/></g>`
}

/**
 * Jarvis-native: the rings are density bands of the orb's own dust (same radii), brighter near their lanes. One path
 * per bucket of motes; see jarvisNative.js ringField.
 */
function fieldTracks(lanes, layout, th, follow, t, o) {
  const roles = [...new Set(lanes.map(l => l.role))]
  return roles.map(role => {
    const idx = layout.map((p, i) => ({ p, i })).filter(({ p }) => p.role === role)
    const shares = idx.map(({ p, i }) => follow?.(i, p) ?? { k: Math.min(1, p.split), a: Math.min(1, p.split) })
    const k = Math.max(...shares.map(s => s.k))
    const a = Math.max(...shares.map(s => s.a))
    if (k <= 0.003 || a <= 0.003) return ''
    const thetas = idx.filter(({ p }) => !p.parked && p.split > 0.05).map(({ p }) => p.theta)
    return `<g class="lk-track lk-field" data-ring="${role}">${ringField({ role, tint: roleTint(th, role), k, a, thetas, t: o.reduce ? STILL_T : t, C, R: orbitRadius(role) })}</g>`
  }).join('')
}

/** Seconds since the last event that touched a lane (spin-up, state change, a write, a model change, a board event). */
function idleOf(view, lane, t) {
  let at = 0
  const pick = x => { if (x != null && x <= t && x > at) at = x }
  pick(lane.since); pick(lane.stateAt); pick(lane.pulseAt); pick(lane.textAt); pick(lane.modelAt)
  for (const f of view.fx ?? []) if (f.at <= t && (f.lane === lane.id || f.target === lane.id)) pick(f.at)
  return t - at
}

/**
 * Jarvis-native gravity: an idle lane sags toward the orb (only after `sagAfter` s idle) and droops a little, the
 * orb's breath reaches the rings, a write pulls the lane in and lets it go. Returns the seat with its ring / y moved.
 */
function lifted(view, lane, s, t, th, o) {
  if (o.reduce || s.parked || lane.retiredAt != null) return s
  const R = s.r
  const idle = idleOf(view, lane, t)
  const g = sag(lane.role, idle, R, th.motion.sagAfter)
  const wAge = lane.pulseAt != null && t >= lane.pulseAt && t - lane.pulseAt < 4 ? t - lane.pulseAt : null
  const dr = g.dr + breatheDr(R, t) + absorbDr(lane.role, R, wAge)
  const rr = R + dr
  return { ...s, x: rr * s.split * Math.sin(s.theta), y: rr * s.split * Math.cos(s.theta) + g.dy * s.split, r: rr }
}

/** Seconds since each board event that touches a lane (the orb's reactions read these). */
export function laneAges(fx, lane, st) {
  return {
    verify: lastAge(fx, st, f => f.kind === 'verify' && f.lane === lane.id),
    correct: lastAge(fx, st, f => f.kind === 'correct' && (f.target ?? f.lane) === lane.id),
    escalate: lastAge(fx, st, f => f.kind === 'escalate' && f.target === lane.id),
    write: lane.pulseAt != null && st >= lane.pulseAt && st - lane.pulseAt < 4 ? st - lane.pulseAt : null
  }
}

/** The ring per role in use, fading in as its first lane springs out. */
function tracks(lanes, layout, th, follow) {
  const roles = [...new Set(lanes.map(l => l.role))]
  return roles.map(role => {
    // `follow(i)` (adapters that draw their own retire, e.g. jarvis-orb's clay) replaces a retiring lane's own shrink:
    // the radius and opacity shares of the ring it should show instead
    const shares = layout.map((p, i) => ({ p, i })).filter(({ p }) => p.role === role).map(({ p, i }) => follow?.(i, p) ?? { k: Math.min(1, p.split), a: Math.min(1, p.split) })
    const k = Math.max(...shares.map(s => s.k))
    const a = Math.max(...shares.map(s => s.a))
    if (k <= 0.003 || a <= 0.003) return ''
    const dash = th.trackDash ? ` stroke-dasharray="${th.trackDash}" stroke-linecap="round"` : ''
    return `<circle class="lk-track" data-ring="${role}" cx="${C}" cy="${C}" r="${n(orbitRadius(role) * k)}" fill="none" stroke="${roleTint(th, role)}" stroke-width="${th.trackDash ? 1.1 : 0.7}"${dash} stroke-opacity="${n2(th.track * a)}"/>`
  }).join('')
}

// ---------------------------------------------------------------- events

/** Quadratic bezier from a planet to the slate. */
function toSlate(p0) {
  const end = { x: 0, y: SLATE_Y - C - 7 }
  const ctl = { x: p0.x * 1.35, y: Math.max(p0.y, 0) * 0.6 + 70 }
  return u => ({ x: (1 - u) * (1 - u) * p0.x + 2 * (1 - u) * u * ctl.x + u * u * end.x, y: (1 - u) * (1 - u) * p0.y + 2 * (1 - u) * u * ctl.y + u * u * end.y })
}
function between(p0, p1, bend = 0.35) {
  const mx = (p0.x + p1.x) / 2
  const my = (p0.y + p1.y) / 2
  const ctl = { x: mx * (1 - bend), y: my * (1 - bend) }
  return u => ({ x: (1 - u) * (1 - u) * p0.x + 2 * (1 - u) * u * ctl.x + u * u * p1.x, y: (1 - u) * (1 - u) * p0.y + 2 * (1 - u) * u * ctl.y + u * u * p1.y })
}

function packetDot(th, x, y, c, kind, op) {
  if (op <= 0.003) return ''
  if (kind === 'meta') return `<path d="M${n(x)} ${n(y - 4)}L${n(x + 4)} ${n(y)}L${n(x)} ${n(y + 4)}L${n(x - 4)} ${n(y)}Z" fill="${c}" stroke="${th.bg}" stroke-width="0.8" opacity="${n2(op)}"/>`
  if (th.planet === 'glyph') return `<rect x="${n(x - 2.6)}" y="${n(y - 2.6)}" width="5.2" height="5.2" fill="${c}" opacity="${n2(op)}"/>`
  return `<circle cx="${n(x)}" cy="${n(y)}" r="3.2" fill="${c}" stroke="${th.bg}" stroke-width="0.8" opacity="${n2(op)}"/>`
}

/** A packet in flight along `path` over [a, a+dur], with a short trail; voided if the epoch bumped mid-flight. */
function flight(th, path, a, dur, t, c, kind, voidAt) {
  if (t < a) return ''
  const u = clamp01((t - a) / dur)
  if (u >= 1 && (voidAt == null || voidAt > a + dur)) return ''
  let op = 1
  const out = []
  if (voidAt != null && t >= voidAt && voidAt < a + dur) {
    const k = clamp01((t - voidAt) / 0.35)
    if (k >= 1) return ''
    op = 1 - k
    const p = path(io(clamp01((voidAt - a) / dur)))
    out.push(`<circle cx="${n(C + p.x)}" cy="${n(C + p.y)}" r="${n(3 + 9 * eo(k))}" fill="none" stroke="${th.warn}" stroke-width="1" stroke-dasharray="1.5 2" stroke-opacity="${n2(0.9 * (1 - k))}"/>`)
    out.push(packetDot(th, C + p.x, C + p.y, c, kind, op * 0.6))
    return out.join('')
  }
  for (let i = 4; i >= 1; i--) {
    const q = path(io(clamp01(u - i * 0.035)))
    out.push(`<circle cx="${n(C + q.x)}" cy="${n(C + q.y)}" r="${n(2.6 - i * 0.4)}" fill="${c}" fill-opacity="${n2(0.4 - i * 0.08)}"/>`)
  }
  const p = path(io(u))
  out.push(packetDot(th, C + p.x, C + p.y, c, kind, op))
  return out.join('')
}

function laneById(lanes, id) { return lanes.find(l => l.id === id) }

function fxMarks(view, lanes, layoutAt, t, th, o) {
  const nat = Boolean(o.nat)
  const fx = view.fx ?? []
  if (!fx.length || o.reduce) return { under: '', over: '', tug: new Map(), landed: [] }
  const under = []
  const over = []
  const landed = []
  const tug = new Map()
  const posAt = (id, time) => {
    const i = lanes.findIndex(l => l.id === id)
    if (i < 0) return null
    const p = layoutAt(time)[i]
    return { x: p.x, y: p.y }
  }
  const bumps = fx.filter(f => f.kind === 'bump')
  const voidFor = f => bumps.find(b => b.at > f.at && b.epoch > (f.epoch ?? 0))?.at ?? null
  const flightDur = FX_DUR.packet
  for (const f of fx) {
    const age = t - f.at
    const lane = laneById(lanes, f.lane)
    const c = lane ? hueAt(th, lane, t) : th.accent
    if (['packet', 'correct', 'verdict', 'progress', 'verify'].includes(f.kind) && age <= flightDur + 0.5) {
      const from = f.kind === 'verdict' ? { x: 0, y: ORB * 0.5 } : posAt(f.lane, f.at)
      if (from) {
        const col = f.kind === 'verify' ? th.ok : f.kind === 'correct' ? th.warn : f.kind === 'verdict' ? th.ok : c
        over.push(flight(th, toSlate(from), f.at, flightDur, t, col, f.entry, voidFor(f)))
        const v = voidFor(f)
        if (v == null || v > f.at + flightDur) landed.push({ at: f.at + flightDur, c: col })
      }
    }
    // (an adapter that draws its own planets shows these on the planet itself: no badges here)
    if (f.kind === 'verify' && age <= FX_DUR.verify && !o.subOrbs) {
      const p = posAt(f.lane, t)
      const q = posAt(f.target, t)
      if (p) {
        const k = io(clamp01(age / 0.45))
        const fade = 1 - prog(age, 0.9, 1.4)
        over.push(arc(C + p.x, C + p.y, PLANET + 5, k, `stroke="${th.ok}" stroke-width="1.6" stroke-linecap="round" stroke-opacity="${n2(fade)}"`))
        const ck = clamp01((age - 0.3) / 0.3)
        if (ck > 0) over.push(`<path d="M${n(C + p.x - 3)} ${n(C + p.y)}l2.2 2.4l4 -4.6" fill="none" stroke="${th.bg}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${n(10 * ck)} 10" opacity="${n2(fade)}"/>`)
        if (q) under.push(`<line x1="${n(C + p.x)}" y1="${n(C + p.y)}" x2="${n(C + q.x)}" y2="${n(C + q.y)}" stroke="${th.ok}" stroke-width="1" stroke-dasharray="1.5 3" stroke-opacity="${n2(0.7 * (1 - prog(age, 0.5, 1.0)) * prog(age, 0, 0.2))}"/>`)
      }
    }
    if (f.kind === 'correct' && f.target && f.target !== f.lane && age <= FX_DUR.correct && !o.subOrbs) {
      const q = posAt(f.target, t)
      if (q) {
        const k = io(clamp01(age / 0.45))
        const fade = 1 - prog(age, 0.7, 1.2)
        const r = PLANET + 3
        over.push(`<path d="M${n(C + q.x - r)} ${n(C + q.y - r)}L${n(C + q.x - r + 2 * r * k)} ${n(C + q.y - r + 2 * r * k)}" stroke="${th.warn}" stroke-width="1.8" stroke-linecap="round" opacity="${n2(fade)}"/>`,
          `<circle cx="${n(C + q.x)}" cy="${n(C + q.y)}" r="${n(PLANET + 6 - 4 * k)}" fill="none" stroke="${th.warn}" stroke-width="1" stroke-opacity="${n2(0.8 * fade)}"/>`)
      }
    }
    if (f.kind === 'escalate' && age <= FX_DUR.escalate + 0.4) {
      const p = posAt(f.lane, f.at)
      const q = f.target ? posAt(f.target, Math.min(t, f.at + 0.75)) : { x: 0, y: 0 }
      if (p && q) {
        over.push(flight(th, between(p, q), f.at, 0.75, t, c, 'meta', voidFor(f)))
        const fl = clamp01((age - 0.75) / 0.6)
        if (fl > 0 && fl < 1 && !o.subOrbs) {
          const qq = posAt(f.target, t) ?? q
          over.push(`<circle cx="${n(C + qq.x)}" cy="${n(C + qq.y)}" r="${n(PLANET * (1.4 + 2.4 * eo(fl)))}" fill="none" stroke="${c}" stroke-width="1.6" stroke-opacity="${n2(0.9 * (1 - fl))}"/>`)
        }
      }
    }
    if (f.kind === 'refused' && age <= FX_DUR.refused) {
      // A late write from a cancelled epoch flies out, hits the epoch ring and bounces back, void.
      const p = posAt(f.lane, f.at)
      if (p) {
        const path = toSlate(p)
        let uHit = 1
        for (let i = 0; i <= 40; i++) { const q = path(i / 40); if (Math.hypot(q.x, q.y) >= EPOCH_R - 3) { uHit = i / 40; break } }
        const tHit = 0.55
        if (age < tHit) {
          const u = uHit * io(age / tHit)
          const q = path(u)
          over.push(packetDot(th, C + q.x, C + q.y, c, 'answer', 1))
        } else {
          const b = clamp01((age - tHit) / 0.6)
          const hit = path(uHit)
          const d = Math.hypot(hit.x, hit.y) || 1
          const q = { x: hit.x - (hit.x / d) * 22 * eo(b), y: hit.y - (hit.y / d) * 22 * eo(b) }
          over.push(packetDot(th, C + q.x, C + q.y, mix(c, th.bad, clamp01(b * 2)), 'answer', 1 - b))
          const ang = Math.atan2(hit.y, hit.x)
          const fl = 1 - clamp01((age - tHit) / 0.5)
          const a0 = ang - 0.28
          const a1 = ang + 0.28
          over.push(`<path d="M${n(C + EPOCH_R * Math.cos(a0))} ${n(C + EPOCH_R * Math.sin(a0))}A${EPOCH_R} ${EPOCH_R} 0 0 1 ${n(C + EPOCH_R * Math.cos(a1))} ${n(C + EPOCH_R * Math.sin(a1))}" fill="none" stroke="${th.bad}" stroke-width="2.4" stroke-linecap="round" stroke-opacity="${n2(fl)}"/>`)
        }
      }
    }
    if (f.kind === 'bump' && age <= FX_DUR.bump) {
      const k = io(clamp01(age / 0.65))
      over.push(`<circle cx="${C}" cy="${C}" r="${n(lerp(ORB * 0.5, EPOCH_R, k))}" fill="none" stroke="${th.warn}" stroke-width="${n(2.6 - 1.6 * k)}" stroke-opacity="${n2(0.9 * (1 - prog(age, 0.45, FX_DUR.bump)))}"/>`)
    }
    if (f.kind === 'rebind' && age <= FX_DUR.rebind && !o.subOrbs) {
      const p = posAt(f.lane, t)
      if (p) {
        const k = clamp01(age / FX_DUR.rebind)
        over.push(`<circle cx="${n(C + p.x)}" cy="${n(C + p.y)}" r="${n(PLANET * (1.3 + 1.8 * eo(k)))}" fill="none" stroke="${c}" stroke-width="1.4" stroke-dasharray="3 2" stroke-opacity="${n2(0.9 * (1 - k))}"/>`)
      }
    }
    if (f.kind === 'think' && age <= 0.6 && lane && lane.since != null && Math.abs(f.at - lane.since) < 0.6 && !o.subOrbs) {
      // spawn: a ring opens at the orb's rim as the planet splits out
      const k = clamp01(age / 0.6)
      under.push(`<circle cx="${C}" cy="${C}" r="${n(ORB * 0.5 + 6 * eo(k))}" fill="none" stroke="${c}" stroke-width="1.2" stroke-opacity="${n2(0.6 * (1 - k))}"/>`)
    }
    if (f.kind === 'retire' && age <= FX_DUR.retire + 0.4 && !o.subOrbs) {
      const k = clamp01((age - 0.75) / 0.5)
      if (k > 0 && k < 1) under.push(`<circle cx="${C}" cy="${C}" r="${n(ORB * 0.5 + 2 - 4 * eo(k))}" fill="none" stroke="${c}" stroke-width="1.6" stroke-opacity="${n2(0.8 * (1 - k))}"/>`)
    }
  }
  // Conflicts: two planets tug toward each other with a tension line until a verdict or close resolves it.
  for (const f of fx.filter(x => x.kind === 'conflict' && x.target)) {
    const endF = fx.find(x => (x.kind === 'council-verdict' || x.kind === 'council-close' || x.kind === 'bump') && x.at > f.at)
    const end = endF ? endF.at : f.at + 4
    if (t > end + 0.45) continue
    const k = io(clamp01((t - f.at) / 0.45)) * (1 - io(clamp01((t - end) / 0.45)))
    if (k <= 0.003) continue
    const p = posAt(f.lane, t)
    const q = posAt(f.target, t)
    if (!p || !q) continue
    const dx = q.x - p.x
    const dy = q.y - p.y
    const d = Math.hypot(dx, dy) || 1
    if (nat) {
      // like poles: the two lanes push apart along their axis, momentum-weighted; motes stream between them, bowing outward
      const mi = massOf(laneById(lanes, f.lane)?.role)
      const mj = massOf(laneById(lanes, f.target)?.role)
      const cp = conflictPush(mi, mj, t - f.at, end - f.at)
      tug.set(f.lane, { x: (-dx / d) * cp.di, y: (-dy / d) * cp.di })
      tug.set(f.target, { x: (dx / d) * cp.dj, y: (dy / d) * cp.dj })
      const pa = { x: p.x - (dx / d) * cp.di, y: p.y - (dy / d) * cp.di }
      const qa = { x: q.x + (dx / d) * cp.dj, y: q.y + (dy / d) * cp.dj }
      under.push(streamlines({ C, p: pa, q: qa, t, k, color: th.jarvis?.alertText ?? th.bad }))
      continue
    }
    const pull = 4.5 * k * (0.6 + 0.4 * Math.sin(t * 5))
    tug.set(f.lane, { x: (dx / d) * pull, y: (dy / d) * pull })
    tug.set(f.target, { x: (-dx / d) * pull, y: (-dy / d) * pull })
    const pts = []
    for (let i = 0; i <= 16; i++) {
      const u = i / 16
      const w = Math.sin(u * Math.PI * 6 + t * 9) * 2.6 * Math.sin(u * Math.PI)
      pts.push(`${i ? 'L' : 'M'}${n(C + p.x + dx * u + (-dy / d) * w + (dx / d) * pull * (1 - 2 * u))} ${n(C + p.y + dy * u + (dx / d) * w + (dy / d) * pull * (1 - 2 * u))}`)
    }
    under.push(`<path d="${pts.join('')}" fill="none" stroke="${th.warn}" stroke-width="1.3" stroke-opacity="${n2(0.85 * k)}"/>`)
  }
  return { under: under.join(''), over: over.join(''), tug, landed }
}

/** 0..1: how far a council session is open at t (seats formed), for hiding the council lane's planet. */
function councilOpen(view, t, o) {
  const fx = view.fx ?? []
  const starts = fx.filter(f => f.kind === 'council-start' && f.at <= t)
  const s = starts[starts.length - 1]
  if (!s) return 0
  const close = fx.find(f => f.kind === 'council-close' && f.at >= s.at && f.at <= t)
  return (o.reduce ? 1 : eo(clamp01((t - s.at) / 0.9))) * (close ? 1 - io(clamp01((t - close.at) / 0.6)) : 1)
}

/** The council: seats ring the orb on the council track, rounds pulse around them, the verdict converges. */
function councilMarks(view, t, th, o) {
  const fx = view.fx ?? []
  const starts = fx.filter(f => f.kind === 'council-start' && f.at <= t)
  const s = starts[starts.length - 1]
  if (!s) return ''
  const close = fx.find(f => f.kind === 'council-close' && f.at >= s.at && f.at <= t)
  if (close && t > close.at + 0.6) return ''
  const appear = (o.reduce ? 1 : eo(clamp01((t - s.at) / 0.9))) * (close ? 1 - io(clamp01((t - close.at) / 0.6)) : 1)
  if (appear <= 0.003) return ''
  const seats = s.seats?.length ? s.seats : ['seat-1', 'seat-2', 'seat-3']
  const N = seats.length
  const R = ORBIT_R.council
  const spin = o.reduce ? 0 : (t - s.at) * 0.08
  const tint = roleTint(th, 'council')
  const pos = i => { const a = -Math.PI / 2 + (TAU * i) / N + spin; return { x: C + R * Math.cos(a), y: C + R * Math.sin(a) } }
  const out = [`<circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="${tint}" stroke-width="1.4" stroke-opacity="${n2(0.5 * appear)}"/>`]
  const rounds = fx.filter(f => f.kind === 'council-round' && f.at >= s.at && f.at <= t)
  const verdict = fx.find(f => f.kind === 'council-verdict' && f.at >= s.at && f.at <= t)
  const lastRound = rounds[rounds.length - 1]
  for (let i = 0; i < N; i++) {
    const p = pos(i)
    const prov = CATALOG[seats[i]]?.provider
    const c = (prov && th.providers[prov]) || tint
    const si = o.reduce ? 1 : springK(clamp01((t - s.at - 0.14 * i) / 0.7), th.motion.decay, th.motion.freq)
    const chord = appear * (verdict ? 1 - clamp01((t - verdict.at) / 0.6) : 1)
    out.push(`<line x1="${n(p.x)}" y1="${n(p.y)}" x2="${n(C + (p.x - C) * (ORB * 0.55) / R)}" y2="${n(C + (p.y - C) * (ORB * 0.55) / R)}" stroke="${c}" stroke-width="0.9" stroke-dasharray="1.5 3" stroke-opacity="${n2(0.55 * chord * clamp01(si))}"/>`)
    let flash = 0
    if (lastRound && !o.reduce) {
      const ph = (t - lastRound.at) / 0.9
      const mine = i / N
      if (ph >= 0 && ph <= 1.2) flash = Math.max(0, 1 - Math.abs(ph - mine) * 4)
    }
    out.push(`<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n((PLANET + 3.5 + 2.5 * flash) * Math.max(0, si))}" fill="${th.bg}" stroke="${c}" stroke-width="${n(1.4 + flash)}" opacity="${n2(appear)}"/>`,
      `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n(3 * Math.max(0, si))}" fill="${c}" opacity="${n2(appear * (0.6 + 0.4 * flash))}"/>`)
    if (verdict && !o.reduce) {
      const k = clamp01((t - verdict.at) / 0.55)
      if (k < 1) out.push(packetDot(th, lerp(p.x, C, io(k)), lerp(p.y, C, io(k)), c, 'answer', 1 - k * 0.4))
    }
  }
  if (lastRound && !o.reduce) {
    // A pulse runs seat to seat around the ring for each round.
    const ph = clamp01((t - lastRound.at) / 0.9)
    if (ph < 1) {
      const a = -Math.PI / 2 + spin + TAU * io(ph)
      out.push(`<circle cx="${n(C + R * Math.cos(a))}" cy="${n(C + R * Math.sin(a))}" r="3" fill="${tint}" opacity="${n2(appear * (1 - ph * 0.5))}"/>`)
    }
  }
  if (verdict && !o.reduce) {
    const k = clamp01((t - verdict.at - 0.5) / 0.6)
    if (k > 0 && k < 1) out.push(`<circle cx="${C}" cy="${C}" r="${n(ORB * 0.5 + 10 * eo(k))}" fill="none" stroke="${th.ok}" stroke-width="2" stroke-opacity="${n2(1 - k)}"/>`)
  }
  const label = verdict ? 'VERDICT' : lastRound ? `ROUND ${lastRound.n} / ${lastRound.of ?? 3}` : 'CONVENING'
  // Compact (phone): the round shows in the status strip as real text, not as 6 px SVG type.
  const cfs = o.nat ? (14 * VIEW) / (o.px || 240) : 9
  if (!o.compact) out.push(`<text x="${C}" y="${n(C + R + (o.nat ? 8 + cfs : 17))}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="${o.nat ? n2(cfs) : 9}" letter-spacing="${o.nat ? n2(cfs * 0.06) : 1.2}" fill="${tint}" opacity="${n2(appear)}">COUNCIL · ${label}</text>`)
  return `<g class="lk-council">${out.join('')}</g>`
}

/** The epoch ring and the slate the packets land on. */
function frameMarks(view, t, th, o, landed) {
  const out = []
  const fx = view.fx ?? []
  const bump = [...fx].reverse().find(f => f.kind === 'bump' && f.at <= t)
  const flash = bump && !o.reduce ? 1 - clamp01((t - bump.at) / 0.9) : 0
  // jarvis-native: the epoch ring is dust (a bump flares it amber); its label is 14 px on screen (a lane's own scale)
  const fs = o.nat ? (14 * VIEW) / (o.px || 240) : 9
  if (o.nat) out.push(`<g class="lk-epoch-ring lk-field">${epochDust({ C, R: EPOCH_R, t: o.reduce ? STILL_T : t, flash, muted: th.muted, warn: th.warn })}</g>`)
  else out.push(`<circle class="lk-epoch-ring" cx="${C}" cy="${C}" r="${EPOCH_R}" fill="none" stroke="${mix(th.muted, th.warn, flash)}" stroke-width="${n(0.8 + 1.2 * flash)}" stroke-dasharray="1 3.5" stroke-opacity="${n2(0.4 + 0.5 * flash)}"/>`)
  const epoch = Number(view.epoch ?? 0)
  const lab = (e, op) => `<text x="${C}" y="${n(C - EPOCH_R - 4)}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="${o.nat ? n2(fs) : 9}" letter-spacing="${o.nat ? n2(fs * 0.06) : 1.4}" fill="${th.muted}" opacity="${n2(op)}">EPOCH ${e}</text>`
  if (o.compact) {
    // Phone: no slate and no SVG labels (the epoch is a chip in the status strip). Packets fly down
    // out of the orbit toward the feed below it, and the ring's bottom arc glows as each one lands.
    for (const l of landed) {
      const k = (t - l.at) / 0.5
      if (k < 0 || k >= 1) continue
      const a0 = Math.PI / 2 - 0.34 - 0.2 * eo(k)
      const a1 = Math.PI / 2 + 0.34 + 0.2 * eo(k)
      out.push(`<path d="M${n(C + EPOCH_R * Math.cos(a1))} ${n(C + EPOCH_R * Math.sin(a1))}A${EPOCH_R} ${EPOCH_R} 0 0 0 ${n(C + EPOCH_R * Math.cos(a0))} ${n(C + EPOCH_R * Math.sin(a0))}" fill="none" stroke="${l.c}" stroke-width="2.4" stroke-linecap="round" stroke-opacity="${n2(1 - k)}"/>`)
    }
    return out.join('')
  }
  if (bump && !o.reduce && t - bump.at < th.motion.ease) {
    const k = io((t - bump.at) / th.motion.ease)
    out.push(lab(bump.from, 1 - k), lab(epoch, k))
  } else out.push(lab(epoch, 1))
  // The slate: the blackboard every packet lands on; it glows in the colour of what just landed.
  let glow = ''
  for (const l of landed) {
    const k = (t - l.at) / 0.45
    if (k >= 0 && k < 1) glow += `<rect x="${n(C - 26 - 5 * eo(k))}" y="${n(SLATE_Y - 9 - 3 * eo(k))}" width="${n(52 + 10 * eo(k))}" height="${n(18 + 6 * eo(k))}" rx="6" fill="none" stroke="${l.c}" stroke-width="1.5" stroke-opacity="${n2(1 - k)}"/>`
  }
  // Hero (board v2): the context board sits right under the orb, so there is no slate box or label; a packet
  // landing on it glows the ring's bottom arc, like the phone's.
  if (o.hero) {
    for (const l of landed) {
      const k = (t - l.at) / 0.5
      if (k < 0 || k >= 1) continue
      const a0 = Math.PI / 2 - 0.34 - 0.2 * eo(k)
      const a1 = Math.PI / 2 + 0.34 + 0.2 * eo(k)
      out.push(`<path d="M${n(C + EPOCH_R * Math.cos(a1))} ${n(C + EPOCH_R * Math.sin(a1))}A${EPOCH_R} ${EPOCH_R} 0 0 0 ${n(C + EPOCH_R * Math.cos(a0))} ${n(C + EPOCH_R * Math.sin(a0))}" fill="none" stroke="${l.c}" stroke-width="2.4" stroke-linecap="round" stroke-opacity="${n2(1 - k)}"/>`)
    }
    return out.join('')
  }
  if (o.nat) {
    const sw = 26 + fs * 1.2
    const sh = 9 + fs * 0.4
    out.push(glow,
      `<rect x="${n(C - sw)}" y="${n(SLATE_Y - sh)}" width="${n(2 * sw)}" height="${n(2 * sh)}" rx="4" fill="${th.panel}" stroke="${th.border}" stroke-width="1"/>`,
      `<text x="${C}" y="${n(SLATE_Y + fs * 0.35)}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="${n2(fs)}" letter-spacing="${n2(fs * 0.06)}" fill="${th.muted}">BOARD</text>`)
    return out.join('')
  }
  out.push(glow,
    `<rect x="${C - 26}" y="${SLATE_Y - 9}" width="52" height="18" rx="4" fill="${th.panel}" stroke="${th.border}" stroke-width="1"/>`,
    `<text x="${C}" y="${SLATE_Y + 3}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="8.5" letter-spacing="1.4" fill="${th.muted}">BOARD</text>`)
  return out.join('')
}

/** A lane's mote wake (jarvis-native): shed motes along its own path; a stalled lane stops emitting and the wake finishes in place. */
function nativeWake(view, lane, s, lanes, ot, t, th) {
  if (s.parked || lane.away || lane.state === 'blocked') return ''
  const hold = (lane.hold ?? []).find(([h0, h1]) => t >= h0 && (h1 == null || t < h1))
  const born = lane.since != null ? t - lane.since : null
  const retire = lane.retiredAt != null && t >= lane.retiredAt ? Math.max(0, 1 - (t - lane.retiredAt) / 0.45) : 1
  const arrive = born == null ? 1 : io(clamp01((born - 0.4) / 1.0))
  const a = arrive * retire
  if (a <= 0.003) return ''
  return wakeMarks({
    role: lane.role, tint: roleTint(th, lane.role), seed: `${lane.id}`, a, C,
    stretch: lane.state === 'thinking' ? 1.6 : 1, shift: hold ? t - hold[0] : 0,
    at: age => trailPoint(lane, lanes, ot, age, t, th.motion)
  })
}

/**
 * One LaneOrbit frame. Pure and deterministic given (view, t).
 * @param {{call?:{state?:string, prev?:string, at?:number}, lanes:object[], fx?:object[], epoch?:number}} view
 * @param {number} t seconds; drives the voice orb and the events
 * @param {{theme?:string|object, size?:number, reduce?:boolean, orbitT?:number, paused?:boolean, orb?:string}} [o]
 *   `orbitT` freezes the planets (hover pause) while the orb keeps `t`.
 */
export function renderLaneOrbit(view, t, o = {}) {
  const th = theme(o.theme)
  const lanes = view?.lanes ?? []
  const ot = o.orbitT ?? t
  const size = o.size ?? 240
  const m = th.motion
  const layout = orbitLayout(lanes, ot, o.reduce, t, m)
  const memo = new Map()
  const layoutAt = time => { if (!memo.has(time)) memo.set(time, orbitLayout(lanes, time === t ? ot : time, o.reduce, time, m)); return memo.get(time) }
  memo.set(t, layout)
  const call = view?.call ?? {}
  const state = call.state ?? 'idle'
  // The layer seam: an orb adapter may draw the lanes itself (jarvis-orb draws them as its own sub-orbs); every
  // other adapter gets lanes-kit's planets in the theme's style.
  const subOrbs = Boolean(orbAdapter(o.orb, th).drawsPlanets)
  // jarvis design language (theme.jarvis.native): mote field, mote wakes, momentum / gravity, like-pole conflict
  const nat = Boolean(subOrbs && th.jarvis?.native)
  const lo = subOrbs ? { ...o, subOrbs, nat, px: size } : o
  // an adapter that draws its own retire (jarvis-orb's clay) also says how the retiring lane's track follows it in
  const retireTrack = subOrbs && !o.reduce ? orbAdapter(o.orb, th).retireTrack : null
  const clearR = Math.min(...Object.values(ORBIT_R))
  const followRetire = retireTrack
    ? (i, p) => (lanes[i].retiredAt != null && ot >= lanes[i].retiredAt ? retireTrack(p.role, ot - lanes[i].retiredAt, orbitRadius(p.role), clearR) : null)
    : null
  const fx = fxMarks(view ?? {}, lanes, layoutAt, t, th, lo)
  // While a council sits, the council lane's planet unfolds into the seats (drawn by councilMarks).
  const seated = councilOpen(view ?? {}, t, o)
  const layoutN = nat ? layout.map((s, i) => lifted(view ?? {}, lanes[i], s, t, th, o)) : layout
  const seat = (l, i) => (l.role === 'council' && seated > 0 ? { ...layoutN[i], split: layoutN[i].split * (1 - seated) } : layoutN[i])
  const planets = lanes.map((l, i) => (subOrbs ? planetHit(l, seat(l, i), th, fx.tug.get(l.id)) : planetMarks(l, seat(l, i), lanes, ot, th, o, t, fx.tug.get(l.id)))).join('')
  const planetData = subOrbs ? lanes.map((l, i) => planetInfo(view ?? {}, l, seat(l, i), lanes, ot, th, lo, t, fx.tug.get(l.id), i, layout[i].split)) : undefined
  const vh = o.compact ? VIEW : VIEW_H
  const h = Math.round((size * vh) / VIEW)
  return `<svg xmlns="http://www.w3.org/2000/svg" class="lk-orbit" width="${size}" height="${h}" viewBox="0 0 ${VIEW} ${vh}" role="img" aria-label="voice ${esc(state)}, ${lanes.length} lane${lanes.length === 1 ? '' : 's'}">` +
    frameMarks(view ?? {}, t, th, lo, fx.landed) +
    (nat ? fieldTracks(lanes, layout, th, followRetire, ot, o) : tracks(lanes, layout, th, followRetire)) +
    // the orb's own field: sparse dipole loops (desktop only; a phone keeps the mote bands)
    (nat && !o.compact && th.jarvis.loops !== false ? `<g class="lk-loops lk-field">${dipoleLoops({ C, t: ot, reduce: o.reduce })}</g>` : '') +
    (th.orbBackdrop ? `<defs><radialGradient id="lkob${th.name}"><stop offset="0.55" stop-color="${th.orbBackdrop.color}" stop-opacity="${th.orbBackdrop.a}"/><stop offset="1" stop-color="${th.orbBackdrop.color}" stop-opacity="0"/></radialGradient></defs><circle cx="${C}" cy="${C}" r="${n(ORB * 0.85)}" fill="url(#lkob${th.name})"/>` : '') +
    voiceOrbMarks(state, t, { cx: C, cy: C, size: o.compact ? ORB * 1.12 : o.hero ? ORB * HERO : ORB, theme: th, reduce: o.reduce, orb: o.orb, prev: call.prev, since: call.at, fx: view?.fx, lanes, ...(subOrbs ? { planets: planetData, extent: VIEW, clear: Math.min(...Object.values(ORBIT_R)) } : {}) }) +
    (nat && !o.reduce && !o.paused ? `<g class="lk-wakes">${lanes.map((l, i) => nativeWake(view ?? {}, l, layout[i], lanes, ot, t, th)).join('')}</g>` : '') +
    councilMarks(view ?? {}, t, th, lo) +
    fx.under + planets + fx.over + '</svg>'
}
