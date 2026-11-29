/*! Jarvis orb moods: state targets, palettes and size presets ported from jarvis-ai-orb-web-animation
 *  (https://github.com/cyber1443/jarvis-ai-orb-web-animation, MIT, Copyright (c) 2026 cyber1443; the licence
 *  notice is in ./LICENSE and is bundled into dist/adapters/jarvis-orb.js). The numbers below are the
 *  original's, unchanged. What is new here is only the time model: the original eases its moods with a
 *  per-frame lerp and accumulates rotation with a per-frame dt, which cannot be replayed. This file keeps
 *  the same motion as closed-form functions of (state, prev, since, t), so any frame can be drawn on its
 *  own (frame-exact film capture, seek). */
import { clamp01, io, mix } from '../../math.js'

/** The orb's own four moods (a copy of the original's STATE_TARGETS). */
export const STATE_TARGETS = Object.freeze({
  idle: { energy: 0.72, rotationSpeed: 0.48, particleSpeed: 0.55, shellRadius: 1.0, ringSpread: 0.88, filamentOpacity: 0.34, coreScale: 0.92, bloom: 0.55 },
  thinking: { energy: 1.08, rotationSpeed: 1.35, particleSpeed: 1.24, shellRadius: 1.06, ringSpread: 1.06, filamentOpacity: 0.5, coreScale: 1.05, bloom: 0.82 },
  success: { energy: 1.24, rotationSpeed: 0.82, particleSpeed: 1.08, shellRadius: 1.12, ringSpread: 1.16, filamentOpacity: 0.64, coreScale: 1.18, bloom: 1.0 },
  alert: { energy: 0.94, rotationSpeed: 0.92, particleSpeed: 0.92, shellRadius: 1.04, ringSpread: 0.98, filamentOpacity: 0.46, coreScale: 1.0, bloom: 0.74 }
})
export const MOODS = Object.freeze(Object.keys(STATE_TARGETS))
const CHANNELS = Object.keys(STATE_TARGETS.idle)

/** The original's size presets (geometry density). */
export const SIZE_PRESETS = Object.freeze({
  hero: { px: 640, particleCount: 660, filamentCount: 74, ringSegments: 168, sceneScale: 0.82, dpr: 2 },
  panel: { px: 320, particleCount: 460, filamentCount: 50, ringSegments: 144, sceneScale: 0.88, dpr: 2.25 },
  avatar: { px: 112, particleCount: 165, filamentCount: 18, ringSegments: 128, sceneScale: 0.82, dpr: 3.5 }
})

/** The original's built-in palettes (hex numbers, as in the original). */
export const PALETTES = Object.freeze({
  cyan: { core: 0xeaffff, primary: 0x38f4ff, secondary: 0x19a8ff, tertiary: 0x7fffee, deep: 0x063952 },
  aurora: { core: 0xf2ffff, primary: 0x58f7ff, secondary: 0x2cc7ff, tertiary: 0x9afff4, deep: 0x073a66 },
  ember: { core: 0xffffff, primary: 0x4df6ff, secondary: 0x0ea5e9, tertiary: 0x99fff0, deep: 0x052f4a }
})

/**
 * lanes-kit call state -> the orb's mood.
 *   idle -> idle · listening / thinking (and the lane work states) -> thinking
 *   answered / verified -> success · barge-in / error (and a conflict) -> alert
 * `speaking` has no mood of its own: the voice is talking, so the orb rests at idle and pulses (see SPEAK).
 */
export const MOOD_OF = Object.freeze({
  idle: 'idle',
  listening: 'thinking',
  thinking: 'thinking',
  dispatching: 'thinking',
  working: 'thinking',
  searching: 'thinking',
  escalating: 'thinking',
  council: 'thinking',
  corrected: 'thinking',
  speaking: 'idle',
  answered: 'success',
  verified: 'success',
  conflict: 'alert',
  'barge-in': 'alert',
  error: 'alert'
})

export const moodOf = state => MOOD_OF[state] ?? 'idle'

/** Does this call state make the orb throb with the voice? */
export const isSpeaking = state => state === 'speaking'

/** The one state drawn in the error tone (the orb's cyan is mixed toward the theme's `bad`). */
export const isError = state => state === 'error'

/** The original's pulse kick on a state change (its setState: idle 0.2, thinking 0.62, alert 0.88, success 1.25). */
export const PULSE_KICK = Object.freeze({ idle: 0.2, thinking: 0.62, alert: 0.88, success: 1.25 })

/** The original eases every channel with lerp 0.08 per 60 fps frame: a time constant of 0.2 s. */
export const TAU_STATE = 0.2
/** The original decays a pulse by 0.925 per 60 fps frame: exp(-4.68 t). */
export const PULSE_DECAY = -60 * Math.log(0.925)
/** The voice pulse: the orb throbs at this rate (Hz) while the voice talks, between these pulse levels. */
export const SPEAK = Object.freeze({ hz: 2.6, lo: 0.12, hi: 0.5 })
/** The original's breathing (its `breathing` prop): sin(elapsed * 1.55). */
export const BREATH_RATE = 1.55
/** The still moment a reduced-motion frame shows (a settled orb, one fixed pose). */
export const STILL_T = 3.1

/** The palette the orb draws with: its own, never the theme's accent (the layer does not restyle it). */
export const paletteOf = th => PALETTES[th?.jarvis?.palette] ?? PALETTES.cyan

const hex = n => '#' + (n >>> 0).toString(16).padStart(6, '0')
const num = h => parseInt(h.slice(1), 16)
const ERROR_CORE = '#ffe8e4'

/** The palette tinted toward the error tone by `k` (0 = the orb's own cyan). */
export function tintedPalette(palette, bad, k) {
  if (!k) return palette
  return {
    ...palette,
    core: num(mix(hex(palette.core), ERROR_CORE, k)),
    primary: num(mix(hex(palette.primary), bad, k)),
    secondary: num(mix(hex(palette.secondary), bad, k * 0.85)),
    tertiary: num(mix(hex(palette.tertiary), '#ffb4a8', k))
  }
}

/** Piece of the settle curve: v(t) = T + (P - T) * exp(-t / TAU), its integral, per channel. */
const settle = (P, T, dt) => T + (P - T) * Math.exp(-dt / TAU_STATE)
const settleIntegral = (P, T, dt) => T * dt + (P - T) * TAU_STATE * (1 - Math.exp(-dt / TAU_STATE))

/**
 * The orb's whole state at time t, as plain numbers: every eased channel, the accumulated rotation phases,
 * the pulse and the tint. Pure in its arguments; no history is kept, so a frame never depends on the one
 * drawn before it.
 * @param {string} state call state
 * @param {number} t seconds
 * @param {{prev?:string|null, since?:number|null, ease?:number, reduce?:boolean}} [o]
 */
export function frameOf(state, t, o = {}) {
  const ease = o.ease ?? 0.44
  const mood = moodOf(state)
  const T = STATE_TARGETS[mood]
  if (o.reduce) {
    // One settled pose: the mood's own channels, no motion between frames, no pulse.
    return { ...T, mood, t: STILL_T, rs: T.rotationSpeed * STILL_T, ps: T.particleSpeed * STILL_T, pulse: 0, breath: 0, tint: isError(state) ? 1 : 0, settled: true }
  }
  const changing = o.prev != null && o.since != null && o.prev !== state
  const since = changing ? o.since : null
  const dt = since == null ? Infinity : Math.max(0, t - since)
  const moving = since != null && t > since && dt < 12 * TAU_STATE
  const P = changing ? STATE_TARGETS[moodOf(o.prev)] : T
  const f = { mood, t, settled: !moving }
  for (const c of CHANNELS) f[c] = !changing || t <= since ? (changing ? P[c] : T[c]) : settle(P[c], T[c], dt)
  // Accumulated phases: the integral of the eased speed (the original adds dt * speed every frame).
  const steady = !changing || t <= since // before the change the orb is still at its previous mood
  const from = changing ? P : T
  const integral = c => (steady ? from[c] * t : P[c] * since + settleIntegral(P[c], T[c], dt))
  f.rs = integral('rotationSpeed')
  f.ps = integral('particleSpeed')
  // Pulse: the original's kick on entering a mood, decaying away, plus the voice throb while speaking.
  const kick = changing && t >= since ? PULSE_KICK[mood] * Math.exp(-PULSE_DECAY * dt) : 0
  let talk = 0
  if (isSpeaking(state)) talk = changing ? io(clamp01(dt / ease)) : 1
  else if (changing && isSpeaking(o.prev)) talk = 1 - io(clamp01(dt / ease))
  const beat = SPEAK.lo + (SPEAK.hi - SPEAK.lo) * (0.5 + 0.5 * Math.sin(t * SPEAK.hz * 2 * Math.PI))
  f.pulse = Math.min(1.7, Math.max(kick, beat * talk))
  f.breath = Math.sin(t * BREATH_RATE)
  // Error tone, eased in and out over the theme's ease.
  const tintTo = isError(state) ? 1 : 0
  const tintFrom = changing && isError(o.prev) ? 1 : 0
  f.tint = changing ? tintFrom + (tintTo - tintFrom) * io(clamp01(dt / ease)) : tintTo
  return f
}
