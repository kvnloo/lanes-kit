/*! Jarvis orb reactions, ported from TheStack-ai/jarvis-orb orb/src/orb.js (https://github.com/TheStack-ai/jarvis-orb,
 *  MIT, Copyright (c) 2026 thestack-ai; the licence notice is in ./LICENSE and is bundled into
 *  dist/adapters/jarvis-orb.js). The uniforms, idle values, per-event targets and timings below are the
 *  original's `targets` / `triggerAnimation` numbers. What is new is only the time model: the original lerps
 *  every uniform 3% per 60 fps frame toward a target that events overwrite, and resets to idle when an
 *  event's timer runs out. That cannot be replayed, so this file writes the same motion in closed form: the
 *  targets form a piecewise signal over (call state, prev, since, fx, lanes), and each uniform is that signal
 *  through the same first-order filter, summed analytically. Any frame can be drawn on its own (seek, film). */
import { clamp01, io } from '../../math.js'

/** The original's lerp factor (0.03 per frame at 60 fps) as a time constant: 1 / (-60 ln 0.97) s. */
export const TAU = -1 / (60 * Math.log(1 - 0.03))

/** The original's uniforms at rest (connected idle) and its colours. */
export const ORIGINAL = Object.freeze({
  idle: { scale: 1.0, displacement: 0.08, glow: 0.3, alertMix: 0, bloom: 0.12 },
  colors: { color1: 0x4a9ebf, color2: 0x6b4fa0, glow: 0x5bb8d4, alert: 0xcc4466, flash: 0x00d4ff, violet1: 0x9b60ff, violet2: 0xbb80ff },
  breathe: { amp: 0.025, rate: 0.6 },
  spin: { y: 0.06, x: 0.03, xAmp: 0.05 },
  noise: { freq: 1.8, speed: 0.3 },
  iri: { speed: 0.6 }
})

/**
 * The original's event reactions (orb.js triggerAnimation): the targets each event sets and how long it holds
 * them before the orb eases back to idle. Displacements are written as offsets from idle so a look with a
 * livelier resting surface (see LOOKS.demo) keeps the same reaction on top of it.
 */
export const REACTIONS = Object.freeze({
  // memory_save: particles fly in and the orb swells and glows
  absorb: { dur: 3.0, set: { glow: 0.8, displacement: 0.22, scale: 1.1, bloom: 0.25 }, burst: true },
  // memory_contradict: the muted red overlay, a rougher surface
  pulse: { dur: 3.5, set: { alertMix: 0.8, displacement: 0.28, glow: 0.7, bloom: 0.3, scale: 1.05 } },
  // entity_update: a bright cyan flash and a scale pulse
  flash: { dur: 2.5, set: { scale: 1.15, displacement: 0.25, glow: 0.7, bloom: 0.2, flash: 1 } },
  // search: the violet shift
  search: { dur: 2.5, set: { violet: 1, scale: 0.9, glow: 0.7, displacement: 0.18, bloom: 0.2 } },
  // context_compact: shrink, brighten, expand (the orb eases back when the hold ends; the hold is shortened
  // from 2.5 s so the expand lands while the new turn starts, not seconds later)
  compact: { dur: 1.1, set: { scale: 0.45, glow: 0.9, displacement: 0.03, bloom: 0.3 } },
  // team_dispatch: the orb shrinks and three sub-orbs bud out (a birth moment here: the lanes' planets take over)
  split: { dur: 2.0, set: { scale: 0.7 }, subs: true }
})
export const REACTION_NAMES = Object.freeze(Object.keys(REACTIONS))

/** Where the original puts its three sub-orbs (world units, camera at z = 3). */
export const SUB_ORBS = Object.freeze([[-1.0, 0.6, 0], [1.0, 0.6, 0], [0, -0.9, 0]])

/**
 * The orb's README table, mapped onto lanes-kit events (fx.js kinds):
 *   memory saved -> a lane's draft / evidence lands on the board      (packet, progress)      -> absorb
 *   contradiction -> a conflict, a correction                          (conflict, correct)      -> pulse
 *   (a refused late write is not one: the epoch ring already bounces it, and the orb stays on the new turn)
 *   entity state changed -> a draft is verified, a verdict lands      (verify, verdict, council-verdict) -> flash
 *   search executed -> an escalation hunts a bigger lane              (escalate)              -> search
 *   context compressed -> the epoch bumps (barge-in, topic change), the board shelves a council (bump, council-close) -> compact
 *   team dispatched -> lanes spin up (lane.since, grouped)                                     -> split
 */
export const FX_REACTION = Object.freeze({
  packet: 'absorb',
  progress: 'absorb',
  conflict: 'pulse',
  correct: 'pulse',
  verify: 'flash',
  verdict: 'flash',
  'council-verdict': 'flash',
  escalate: 'search',
  bump: 'compact',
  'council-close': 'compact'
})

/** Entering a call state fires the same reaction (for hosts that only send call states, no board). */
export const ENTRY_REACTION = Object.freeze({
  verified: 'flash',
  conflict: 'pulse',
  corrected: 'pulse',
  'barge-in': 'compact'
})

/**
 * What a call state holds the orb at between events (its `look`):
 *   idle -> rest · listening -> rest, a little livelier · thinking and the lane work states -> the violet shift
 *   speaking / answered -> rest, breathing with the voice · error -> the red overlay, dimmed
 */
export const MOOD_OF = Object.freeze({
  idle: 'rest',
  listening: 'listen',
  thinking: 'search',
  dispatching: 'search',
  working: 'search',
  searching: 'search',
  escalating: 'search',
  council: 'search',
  corrected: 'rest',
  speaking: 'speak',
  answered: 'speak',
  verified: 'rest',
  conflict: 'rest',
  'barge-in': 'rest',
  error: 'error'
})
export const MOODS = Object.freeze(['rest', 'listen', 'search', 'speak', 'error'])
export const moodOf = state => MOOD_OF[state] ?? 'rest'
export const isSpeaking = state => moodOf(state) === 'speak'

/** Held targets per mood (channels the orb eases toward between events). */
const HELD = {
  rest: {},
  listen: { displacement: 0.12, glow: 0.4 },
  search: REACTIONS.search.set,
  speak: {},
  error: { alertMix: 0.8, displacement: 0.03, glow: 0.1, bloom: 0.12 }
}
export const CHANNELS = Object.freeze(['scale', 'displacement', 'glow', 'alertMix', 'bloom', 'violet', 'flash', 'calm'])
const REST = { ...ORIGINAL.idle, violet: 0, flash: 0, calm: 1 }

/** The voice: the orb breathes with a smoothed level while it talks (never the raw loudness). */
export const SPEAK = Object.freeze({ displacement: 0.1, scale: 0.035, ease: 0.45 })

/** The still moment a reduced-motion frame shows. */
export const STILL_T = 3.1
/** Lanes that spin up within this window of each other are one dispatch (one split). */
export const DISPATCH_GAP = 1.5
/** Events older than this are settled (exp(-HORIZON / TAU) is below 1e-6). */
const HORIZON = 9

const target = (mood, reaction) => {
  const held = { ...REST, ...HELD[mood] }
  if (!reaction) return held
  return { ...held, ...REACTIONS[reaction].set, calm: 0 }
}

/**
 * A smoothed speaking level in 0..1 for time t: a few slow, incommensurate swells (all under 1.7 Hz), so the
 * orb reads as talking without flickering on syllables. A host with a real level passes `level` instead,
 * already smoothed.
 */
export function voiceLevel(t) {
  const v = 0.5 + 0.22 * Math.sin(t * 2.1 * 1.7) + 0.16 * Math.sin(t * 3.7 * 1.1 + 1.3) + 0.12 * Math.sin(t * 5.3 * 0.9 + 0.4)
  return clamp01(v)
}

/** Reaction events (sorted by time) the orb has seen by time t: from the board's fx, call-state entries and lane spawns. */
export function eventsOf(state, t, o = {}) {
  const evs = []
  for (const f of o.fx ?? []) {
    const r = FX_REACTION[f.kind]
    if (r && f.at <= t && t - f.at < HORIZON + REACTIONS[r].dur) evs.push({ r, at: f.at, n: 1 })
  }
  if (o.prev != null && o.since != null && o.prev !== state && ENTRY_REACTION[state] && o.since <= t) {
    // the board usually fires the same reaction a moment earlier; one event per moment
    const r = ENTRY_REACTION[state]
    if (!evs.some(e => e.r === r && Math.abs(e.at - o.since) < 0.6)) evs.push({ r, at: o.since, n: 1 })
  }
  const spawns = (o.lanes ?? []).map(l => l.since).filter(s => s != null && s <= t).sort((a, b) => a - b)
  let group = null
  for (const s of spawns) {
    if (group && s - group.last <= DISPATCH_GAP) { group.last = s; group.n++ } else { group = { r: 'split', at: s, last: s, n: 1 }; evs.push(group) }
  }
  return evs.filter(e => t - e.at < HORIZON + REACTIONS[e.r].dur).sort((a, b) => a.at - b.at || REACTION_NAMES.indexOf(a.r) - REACTION_NAMES.indexOf(b.r))
}

/**
 * The orb's whole pose at time t as plain numbers: every uniform, the spin, the sub-orbs and the particle
 * burst. Pure in its arguments; nothing is kept between calls, so a frame never depends on the one before.
 * @param {string} state call state
 * @param {number} t seconds
 * @param {{prev?:string|null, since?:number|null, fx?:object[], lanes?:object[], reduce?:boolean, level?:number}} [o]
 */
export function frameOf(state, t, o = {}) {
  const mood = moodOf(state)
  if (o.reduce) {
    const T = target(mood, null)
    return { ...T, mood, reaction: null, t: STILL_T, rotY: ORIGINAL.spin.y * STILL_T, rotX: Math.sin(STILL_T * ORIGINAL.spin.x) * ORIGINAL.spin.xAmp, breath: 0, speak: 0, level: 0, subs: [], burst: null, settled: true }
  }
  const changing = o.prev != null && o.since != null && o.prev !== state
  const since = changing ? o.since : -Infinity
  const moodAt = u => (u < since ? moodOf(o.prev) : mood)
  const evs = eventsOf(state, t, o)
  // Latest wins, as in the original (a new event overwrites the targets; its timer restarts).
  const windows = evs.map((e, i) => ({ ...e, end: Math.min(e.at + REACTIONS[e.r].dur, evs[i + 1]?.at ?? Infinity) }))
  const reactionAt = u => {
    for (let i = windows.length - 1; i >= 0; i--) if (windows[i].at <= u) return u < windows[i].end ? windows[i].r : null
    return null
  }
  const targetAt = u => target(moodAt(u), reactionAt(u))
  // Breakpoints of the piecewise target, then the filter's step responses summed in closed form.
  const bps = [...new Set([since, ...windows.flatMap(w => [w.at, w.end])].filter(b => Number.isFinite(b) && b <= t && t - b < HORIZON + 4))].sort((a, b) => a - b)
  const eps = 1e-9
  const start = targetAt((bps[0] ?? t) - eps)
  const f = { mood, t }
  for (const c of CHANNELS) f[c] = start[c]
  let moving = false
  for (const b of bps) {
    const before = targetAt(b - eps)
    const after = targetAt(b)
    const k = 1 - Math.exp(-(t - b) / TAU)
    if (k < 1 - 1e-6) moving = true
    for (const c of CHANNELS) f[c] += (after[c] - before[c]) * k
  }
  f.reaction = reactionAt(t)
  // Breathing: the original targets sin(0.6 t) * 0.025 + 1 while idle; through the same filter that is a
  // slightly smaller, slightly later sine. It only rides while no event holds the orb (the `calm` channel).
  const w = ORIGINAL.breathe.rate
  const gain = 1 / Math.sqrt(1 + (w * TAU) ** 2)
  f.breath = Math.sin(w * t - Math.atan(w * TAU)) * gain * f.calm
  f.scale += ORIGINAL.breathe.amp * f.breath
  // The voice: eased in and out over SPEAK.ease, riding a smoothed level.
  let speak = isSpeaking(state) ? 1 : 0
  if (changing && t >= since) {
    const from = isSpeaking(o.prev) ? 1 : 0
    speak = from + (speak - from) * io(clamp01((t - since) / SPEAK.ease))
  } else if (changing) speak = isSpeaking(o.prev) ? 1 : 0
  f.speak = speak
  f.level = speak ? (o.level ?? voiceLevel(t)) : 0
  f.displacement += SPEAK.displacement * f.level * speak
  f.scale += SPEAK.scale * f.level * speak
  f.rotY = t * ORIGINAL.spin.y
  f.rotX = Math.sin(t * ORIGINAL.spin.x) * ORIGINAL.spin.xAmp
  // Sub-orbs: bud out of the orb toward the original's three spots, hold, then shrink away. Inside a lane orbit
  // (`o.planets`) the lanes' own sub-orbs (subOrbOf) are the split: they bud out of the orb and keep orbiting.
  const sp = o.planets ? null : [...windows].reverse().find(e => e.r === 'split' && e.at <= t && t - e.at < REACTIONS.split.dur + 0.6)
  f.subs = []
  if (sp) {
    const age = t - sp.at
    const out = io(clamp01(age / 0.55))
    const fade = 1 - io(clamp01((age - REACTIONS.split.dur + 0.5) / 1.1))
    const count = Math.min(3, Math.max(sp.n, 3))
    for (let i = 0; i < count; i++) {
      const [x, y, z] = SUB_ORBS[i]
      const s = 0.7 * out * fade
      if (s > 1e-4) f.subs.push({ x: x * out * (1 + 0.15 * (1 - fade)), y: y * out * (1 + 0.15 * (1 - fade)), z, s, i })
    }
  }
  // Particle burst: the latest absorb, as in the original (each emit restarts all 50 particles).
  const ab = [...windows].reverse().find(e => e.r === 'absorb' && e.at <= t)
  f.burst = ab && t - ab.at < 4.5 ? { age: t - ab.at, seed: Math.round(ab.at * 1000) } : null
  f.settled = !moving && !f.subs.length && !f.burst
  return f
}

const hex3 = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]
const mix3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)

/** The colours for a frame: the look's base pair, shifted to violet, then flashed to cyan, as the original sets them. */
export function colorsOf(f, look) {
  const C = ORIGINAL.colors
  const c1 = mix3(mix3(hex3(look.color1), hex3(look.violet1 ?? C.violet1), f.violet), hex3(look.flash ?? C.flash), f.flash)
  const c2 = mix3(hex3(look.color2), hex3(look.violet2 ?? C.violet2), f.violet)
  return { color1: c1, color2: c2, glow: hex3(look.glow), alert: hex3(look.alert ?? C.alert) }
}

/**
 * Looks. `v3` is orb.js as committed (its own comment: "Jarvis Orb v3, desaturated, less is more").
 * `demo` is the orb in the project's README demo (assets/demo.gif), which matches the hero orb on the
 * project's landing page (landing/index.html): the same shader with the landing page's numbers (colours put
 * straight on the screen, horizontal bands sin(y * 4 + 0.6 t) * fresnel * 0.2, a pale cyan rim) and the livelier
 * surface the GIF shows. lanes-kit uses `demo` by default because that is the orb people know from the README.
 */
export const LOOKS = Object.freeze({
  v3: { pipeline: 'composer', size: 1, color1: 0x4a9ebf, color2: 0x6b4fa0, glow: 0x5bb8d4, restDisplacement: 0.08, iriBase: 0.05, iriFresnel: 0.3, iriX: 3, iriFreq: 1, bloom: 1, glowGain: 1, alertCalm: 0, dispGain: 1, burst: 0.05, dust: 0.01, dustOpacity: 0.25, alpha: 0.9 },
  demo: { pipeline: 'raw', color1: 0x44aac6, color2: 0x5c78c4, glow: 0x8fe3ff, size: 1, restDisplacement: 0.2, iriBase: 0.19, iriFresnel: 0.1, iriX: 1, iriFreq: 1.5, bloom: 0.5, glowGain: 0.45, alert: 0xe8503c, alertCalm: 0.75, dispGain: 0.6, burst: 0.11, dust: 0.025, dustOpacity: 0.5, alpha: 0.92 }
})
export const lookOf = th => LOOKS[th?.jarvis?.look] ?? LOOKS.demo

/** Glow as drawn: the resting 0.3 as is, a reaction's rise above it scaled by the look (a raw look has no tone mapping to tame it). */
export const glowOf = (f, look) => ORIGINAL.idle.glow + (f.glow - ORIGINAL.idle.glow) * look.glowGain

/** Displacement as drawn: the look's resting surface plus the reaction's offset from the original's idle (scaled by
 *  the look: on the demo's already lively surface the full offsets push the lobes over the inner lane ring). */
export const displacementOf = (f, look) => Math.max(0, look.restDisplacement + (f.displacement - ORIGINAL.idle.displacement) * look.dispGain)

/** The original's sphere radius (orb.js SphereGeometry(0.75)). */
export const ORB_RADIUS = 0.75
/** How far the shader's single-octave noise reaches out on the rim in practice (its peak over a turn of the orb,
 *  measured on the drawn frames: the resting demo blob's bounding radius is 0.75 + 0.2 x 1.05). */
const NOISE_PEAK = 1.05
/** The resting silhouette's bounding radius for a look, in world units at size 1. */
export const restBound = look => ORB_RADIUS + look.restDisplacement * NOISE_PEAK
/**
 * The size cap. orb.js's own reactions swell the blob (entity_update: scale 1.15 on a 0.25 surface, session_start
 * 1.2), which on screen is ~1.3x the resting silhouette, and the voice adds to it. The motion is kept, but the
 * silhouette's radius passes through a soft knee: it can never pass SIZE_CAP x its resting radius, so the blob
 * never balloons over the lane rings. Below ~1.05x it is untouched (the breathing, the small pulses).
 */
export const SIZE_CAP = 1.1
const knee = x => (x <= 1 ? x : 1 + (SIZE_CAP - 1) * Math.tanh((x - 1) / (SIZE_CAP - 1)))

/** The uniforms as drawn for the main orb: { scale, displacement }, with the size cap applied. */
export function drawnOf(f, look) {
  const displacement = displacementOf(f, look)
  const x = (f.scale * (ORB_RADIUS + displacement * NOISE_PEAK)) / restBound(look)
  return { scale: f.scale * (knee(x) / x) * look.size, displacement }
}

// ---------------------------------------------------------------- lane planets as the original's sub-orbs

/**
 * orb.js's sub-orbs (`subOrbs`: SphereGeometry(0.2, 48, 48), the main orb's own shader material with cloned
 * uniforms, uDisplacement 0.06, shown at uScale 0.7 when a team is dispatched). Inside a lane orbit every lane is
 * one of them: same geometry, material and displacement, at `scale` (lanes are many, so a bit smaller than the
 * dispatch's 0.7: 0.2 x 0.55 = 0.11, ~0.15-0.17x the main orb's radius).
 */
export const SUB = Object.freeze({ r: 0.2, segments: 48, scale: 0.55, displacement: 0.06 })
/** The original's disconnected colours (setConnected(false)): a stalled or refused lane goes grey and still. */
export const DISCONNECTED = Object.freeze({ color1: 0x555566, color2: 0x444455, glow: 0x556677 })
/** How far a sub-orb's colours lean toward its lane's role hue (its gradient stays the orb's). */
export const SUB_TINT = Object.freeze({ color1: 0.24, color2: 0.18, glow: 0.4 })
/**
 * In a lane orbit the main orb is drawn small enough that, even at the size cap, it stays inside the innermost
 * ring (`clear`, world units) with room for that ring's sub-orbs (at their own biggest, a verify flash).
 */
export function orbitOrbSize(look, clear) {
  const room = clear - SUB.r * SUB.scale * 1.15 - 0.05
  return Math.min(1, room / ((SIZE_CAP + 0.03) * restBound(look)))
}

/** A target held on over [0, dur] (seconds since it was set), through the original's 3%-per-frame filter. */
export const held = (age, dur = Infinity) => (age == null || age < 0 ? 0 : 1 - Math.exp(-age / TAU) - (age > dur ? 1 - Math.exp(-(age - dur) / TAU) : 0))
/** A state the lane is in (k -> 1) or just left (k -> 0), through the same filter. */
const inState = (p, pred) => {
  const age = p.stateAt == null ? Infinity : p.t - p.stateAt
  if (pred(p.state)) return held(age)
  return pred(p.prevState) && p.stateAt != null ? Math.exp(-Math.max(0, age) / TAU) : 0
}
const isStalled = s => s === 'timeout' || s === 'failed'

/**
 * One lane's sub-orb at its moment: where it is (world units), its uniforms and its mote wake. Pure.
 * The lane's state cues are the orb's own reactions, scaled to a sub-orb: thinking -> the violet shift (search),
 * verified -> the cyan flash + scale pulse (entity_update), corrected / in conflict -> the red overlay
 * (memory_contradict), a write -> the swell and glow (memory_save), stalled / refused / away -> the original's
 * disconnected grey, dimmed. The role shows only as a lean of the orb's own colours.
 * @param {{x:number, y:number, split:number, a:number, i:number, t:number, tint:number, state?:string, prevState?:string,
 *   stateAt?:number, ages?:object, conflict?:number, away?:boolean, blocked?:boolean, parked?:boolean, stalled?:boolean,
 *   wake?:Array<{x:number, y:number, split:number}>}} p  positions in world units (y up)
 * @param {object} look
 */
export function subOrbOf(p, look) {
  const ages = p.ages ?? {}
  const busy = Math.max(inState(p, s => s === 'thinking'), held(ages.escalate, 1.2))
  const flash = held(ages.verify, 1.2)
  const write = held(ages.write, 0.6)
  const alert = Math.min(1, Math.max(held(ages.correct, 1.6), p.conflict ?? 0))
  let grey = p.parked ? 1 : inState(p, isStalled)
  if (p.blocked) grey = Math.max(grey, 0.8 * inState(p, s => s === 'blocked'))
  if (p.away) grey = Math.max(grey, 0.6)
  // A new lane buds out of the orb: it grows over its first 0.8 s as the spring carries it out (a retiring one
  // shrinks with its spring back into the orb).
  const emerge = (p.born == null ? 1 : io(clamp01(p.born / 0.8))) * (p.retiring ? clamp01(Math.min(1, p.split) * 1.4) : 1)
  // orb.js reaction scales: search 0.9, memory_save 1.1, memory_contradict 1.05, entity_update 1.15
  const s = SUB.scale * emerge * (1 - 0.1 * busy + 0.1 * write + 0.05 * alert + 0.15 * flash) * (1 - 0.2 * grey)
  // orb.js reaction surfaces relative to its 0.08 rest (search 0.18, contradict 0.28, entity 0.25), on the sub-orb's 0.06
  const displacement = SUB.displacement * (1 + 0.6 * busy + 0.9 * alert + 0.8 * flash + 0.5 * write) * (1 - 0.6 * grey)
  const glow = 0.3 + 0.4 * Math.max(busy, flash, write, alert) - 0.2 * grey
  const col = colorsOf({ violet: busy * (1 - flash), flash }, look)
  const tint = hex3(p.tint)
  const lean = (c, k) => mix3(c, tint, k)
  const g3 = h => hex3(h)
  const greyed = (c, h) => mix3(c, g3(h), grey)
  const wake = (p.wake ?? []).map((q, j, all) => {
    const k = 1 - j / Math.max(1, all.length)
    return { x: q.x, y: q.y, a: 0.9 * k * clamp01(q.split * 1.6) * p.a * (1 - 0.7 * grey), size: 0.5 + 0.5 * k }
  })
  return {
    x: p.x, y: p.y, s, displacement, glow, alertMix: 0.8 * alert, phase: p.i * 5.3,
    color1: greyed(lean(col.color1, SUB_TINT.color1), DISCONNECTED.color1),
    color2: greyed(lean(col.color2, SUB_TINT.color2), DISCONNECTED.color2),
    glowColor: greyed(lean(col.glow, SUB_TINT.glow), DISCONNECTED.glow),
    alert: col.alert,
    alpha: p.a * (p.blocked ? 1 - 0.5 * inState(p, st => st === 'blocked') : 1) * (p.away ? 0.5 : 1),
    cue: { busy, flash, write, alert, grey },
    wake
  }
}

/** A small seeded PRNG (mulberry32): the original's Math.random() calls, made repeatable. */
export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = a
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

/** The 30 ambient dust motes (seeded): radius 1.1-1.7, slow orbits about y, as in the original. */
export const AMBIENT = (() => {
  const r = rng(1443)
  const out = []
  for (let i = 0; i < 30; i++) {
    const theta = r() * Math.PI * 2
    const phi = Math.acos(2 * r() - 1)
    const rad = 1.1 + r() * 0.6
    out.push({ x: rad * Math.sin(phi) * Math.cos(theta), y: rad * Math.sin(phi) * Math.sin(theta), z: rad * Math.cos(phi), speed: 0.1 + r() * 0.3 })
  }
  return out
})()

/** Ambient mote i at time t: the original advances its angle about y by speed * 0.15 rad/s. */
export function ambientAt(i, t) {
  const m = AMBIENT[i]
  const r = Math.hypot(m.x, m.z)
  const a = Math.atan2(m.z, m.x) + m.speed * 0.15 * t
  return [Math.cos(a) * r, m.y, Math.sin(a) * r]
}

/** The original's particle damping (pos *= 0.985 per frame) and fade (opacity *= 0.992 per frame), per second. */
const DAMP = -60 * Math.log(0.985)
const FADE = -60 * Math.log(0.992)
/** The orb's surface: a particle that reaches it is absorbed (drawn no more). */
export const ABSORB_R = 0.78

/**
 * The 50 burst particles `age` seconds after an absorb: start on a shell r = 1.8-2.4, fly inward at
 * -1.2 x position, damped; closed form of the original's per-frame step. Each returns [x, y, z, alpha].
 */
export function burstAt(burst) {
  if (!burst) return []
  const r = rng(burst.seed)
  const out = []
  const e = Math.exp(-DAMP * burst.age)
  const k = -1.2 / DAMP + (1 + 1.2 / DAMP) * e // p(t) = p0 * k (dp/dt = -1.2 p0 - DAMP p)
  const op = 0.8 * Math.exp(-FADE * burst.age)
  for (let i = 0; i < 50; i++) {
    const theta = r() * Math.PI * 2
    const phi = Math.acos(2 * r() - 1)
    const rad = 1.8 + r() * 0.6
    const kr = rad * k
    const a = kr > ABSORB_R ? op * clamp01((kr - ABSORB_R) / 0.25) : 0
    out.push([kr * Math.sin(phi) * Math.cos(theta), kr * Math.sin(phi) * Math.sin(theta), kr * Math.cos(phi), a])
  }
  return out
}
