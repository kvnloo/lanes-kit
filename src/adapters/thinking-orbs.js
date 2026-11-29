// thinking-orbs adapter (the default voice orb). Ethos of the base library, kept as-is: nine discrete
// animations played from its own engine at native speed, depth-shaded dots and lines. The layer never
// interpolates between two z-sorted frames: a state change swaps whole frames and crossfades the old
// mode out and the new one in over the theme's ease (~0.44 s). The terminal theme draws the very same
// frames rasterised onto a braille dot grid (a render target for text surfaces; geometry and timing are
// untouched).
import { MODE_FRAMES, resolvePreset } from 'thinking-orbs/engine'

import { clamp01, mix, n, n2 } from '../math.js'

/**
 * Call state -> one of the library's nine animations:
 * listening, searching, connecting, solving, weaving, shaping, composing, breathing, working.
 */
export const ORB_MODE = Object.freeze({
  idle: 'breathing', // the still ring: nothing is happening
  listening: 'listening', // a waveform rolling through the rings: the user is speaking
  speaking: 'composing', // an undulating sash: the voice is talking
  thinking: 'solving', // bands scramble and click back: lanes are reasoning
  working: 'working', // particles on tilted orbits: tools / a background run
  dispatching: 'working', // lanes being handed the question
  searching: 'searching', // a sweep: looking things up, or an escalation hunting a bigger lane
  escalating: 'searching',
  answered: 'composing', // the voice is saying the answer
  verified: 'weaving', // strands interlock: a slower lane confirmed a draft
  council: 'weaving', // the seats deliberate
  corrected: 'shaping', // the form re-shapes: a draft was superseded
  conflict: 'shaping', // two lanes disagree
  'barge-in': 'connecting', // the user cut in: links snap to the new turn
  error: 'breathing' // still, drawn in the error tone
})

/** States drawn as the library's static frame (no motion even when motion is allowed). */
export const STILL_STATES = new Set(['idle', 'error'])

export const orbMode = state => ORB_MODE[state] ?? ORB_MODE.idle

const SOURCE = 64 // the engine's avatar preset
const STILL = 0.6 // the library's own static frame time

function frameOf(state, t, reduce) {
  const preset = resolvePreset(orbMode(state), SOURCE)
  const animated = !reduce && !STILL_STATES.has(state)
  return MODE_FRAMES[preset.mode](SOURCE, animated ? t * preset.speed : STILL, preset.opts)
}

/** The frame as depth-shaded SVG marks in the 64-unit source space. */
function vectorMarks(frame, ink) {
  const out = frame.lines.map(l =>
    `<line x1="${n(l.x1)}" y1="${n(l.y1)}" x2="${n(l.x2)}" y2="${n(l.y2)}" stroke="${ink(l.white)}" stroke-width="${n(l.w)}" stroke-opacity="${n2(l.a ?? 1)}"/>`)
  for (const d of frame.dots) out.push(`<circle cx="${n(d.x)}" cy="${n(d.y)}" r="${n(d.r)}" fill="${ink(d.white)}" fill-opacity="${n2(d.a ?? 1)}"/>`)
  return out.join('')
}

const BR_COLS = 16 // braille cells across; each cell is 2 x 4 dots, so the grid is 32 x 32 dots
const BR_ROWS = 8

/** The same frame on a braille grid: every dot or line sample lights the nearest braille dot. */
function brailleMarks(frame, ink) {
  const W = BR_COLS * 2
  const H = BR_ROWS * 4
  const near = new Float32Array(W * H).fill(2)
  const alpha = new Float32Array(W * H)
  const hit = (x, y, w, a) => {
    const ix = Math.floor((x / SOURCE) * W)
    const iy = Math.floor((y / SOURCE) * H)
    if (ix < 0 || iy < 0 || ix >= W || iy >= H) return
    const k = iy * W + ix
    if (w < near[k]) near[k] = w
    if (a > alpha[k]) alpha[k] = a
  }
  for (const d of frame.dots) hit(d.x, d.y, d.white, d.a ?? 1)
  for (const l of frame.lines) {
    const len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1)
    const steps = Math.max(1, Math.ceil(len / 1.2))
    for (let s = 0; s <= steps; s++) hit(l.x1 + ((l.x2 - l.x1) * s) / steps, l.y1 + ((l.y2 - l.y1) * s) / steps, l.white, l.a ?? 1)
  }
  const cw = SOURCE / BR_COLS
  const ch = SOURCE / BR_ROWS
  const out = []
  for (let iy = 0; iy < H; iy++) {
    for (let ix = 0; ix < W; ix++) {
      const k = iy * W + ix
      if (alpha[k] < 0.22) continue
      const cx = Math.floor(ix / 2) * cw + (ix % 2 ? 0.68 : 0.32) * cw
      const cy = Math.floor(iy / 4) * ch + (0.14 + 0.24 * (iy % 4)) * ch
      out.push(`<rect x="${n(cx - 0.55)}" y="${n(cy - 0.55)}" width="1.1" height="1.1" rx="0.3" fill="${ink(near[k])}" fill-opacity="${n2(Math.min(1, 0.35 + alpha[k]))}"/>`)
    }
  }
  return out.join('')
}

export const thinkingOrbsAdapter = {
  name: 'thinking-orbs',
  ethos: 'Nine discrete library animations at native speed; whole frames swap, modes crossfade, nothing is tweened between frames.',
  modeOf: orbMode,
  pad: (size, th) => (th?.glow ? size * 0.5 : 2),
  /**
   * @param {string} state call state
   * @param {number} t seconds
   * @param {{cx:number, cy:number, size:number, theme:object, reduce?:boolean, prev?:string, since?:number}} o
   */
  marks(state, t, o) {
    const th = o.theme
    const size = o.size
    const { cx, cy } = o
    const out = []
    if (th.glow) {
      const id = `lkg${Math.round(cx)}x${Math.round(cy)}`
      const breathe = 1 + 0.03 * Math.sin((o.reduce ? 0 : t) * 2.1)
      const a = th.glow.a ?? 0.38
      out.push(
        `<defs><radialGradient id="${id}o"><stop offset="0" stop-color="${th.glow.outer}" stop-opacity="${n2(a)}"/><stop offset="1" stop-color="${th.glow.outer}" stop-opacity="0"/></radialGradient>` +
          `<radialGradient id="${id}i"><stop offset="0" stop-color="${th.glow.inner}" stop-opacity="${n2(a * 0.58)}"/><stop offset="1" stop-color="${th.glow.inner}" stop-opacity="0"/></radialGradient></defs>`,
        `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(size * 0.95 * breathe)}" fill="url(#${id}o)"/>`,
        `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(size * 0.62 * breathe)}" fill="url(#${id}i)"/>`
      )
    }
    if (state === 'listening' && !o.reduce) {
      // Two rings ripple out while the user speaks (the film's listen rings).
      for (let j = 0; j < 2; j++) {
        const ph = (((t * 0.9 + j * 0.5) % 1) + 1) % 1
        out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(size * 0.5 * (1.05 + 0.6 * ph))}" fill="none" stroke="${th.accent}" stroke-width="1.5" stroke-opacity="${n2(0.55 * (1 - ph))}"/>`)
      }
    }
    const k = size / SOURCE
    const draw = (st, op) => {
      if (op <= 0.003) return ''
      const err = st === 'error'
      const ink = w => (err ? th.bad : mix(th.orbNear, th.orbFar, clamp01(w)))
      const frame = frameOf(st, t, o.reduce)
      const body = th.orbStyle === 'braille' ? brailleMarks(frame, ink) : vectorMarks(frame, ink)
      return `<g data-orb="${st}" data-orb-mode="${orbMode(st)}" opacity="${n2(op)}" transform="translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${k.toFixed(4)})">${body}</g>`
    }
    // Crossfade between modes: the old mode's whole frame fades out while the new one fades in.
    const ease = th.motion?.ease ?? 0.44
    const x = o.reduce || o.prev == null || o.since == null || o.prev === state ? 1 : clamp01((t - o.since) / ease)
    if (x < 1 && orbMode(o.prev) !== orbMode(state)) out.push(draw(o.prev, 1 - x).replace('data-orb=', 'data-orb-out='))
    out.push(draw(state, x < 1 && orbMode(o.prev) !== orbMode(state) ? x : 1))
    return out.join('')
  }
}
