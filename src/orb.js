// VoiceOrb: one frame of the thinking-orbs engine as SVG, picked by the call's state.
// Port of Glide's chrome/orb.ts orbSvg + LIBRARY_STATE, without the frame cache (the host may add one).
import { MODE_FRAMES, resolvePreset } from 'thinking-orbs/engine'

import { mix, n, n2 } from './math.js'
import { theme } from './themes.js'

/**
 * Call / lane state -> one of the library's nine animations.
 * listening, searching, connecting, solving, weaving, shaping, composing, breathing, working.
 */
export const ORB_MODE = Object.freeze({
  idle: 'breathing', // the still ring: nothing is happening
  listening: 'listening', // a waveform rolling through the rings: the user is speaking
  speaking: 'listening',
  thinking: 'solving', // bands scramble and click back: lanes are reasoning
  working: 'working', // particles on tilted orbits: tools running
  searching: 'searching',
  answered: 'composing', // an undulating sash: the voice is saying the answer
  verified: 'weaving', // strands interlock: a slower lane confirmed a draft
  corrected: 'shaping', // the form re-shapes: a draft was superseded
  'barge-in': 'connecting', // the user cut in: links snap to the new turn
  error: 'breathing'
})

export const ORB_STATES = Object.freeze(Object.keys(ORB_MODE))

/** States drawn as the library's static frame (no motion even when motion is allowed). */
export const STILL_STATES = new Set(['idle', 'error'])

/** The library's mode for a call state; unknown states read as idle. */
export const orbMode = state => ORB_MODE[state] ?? ORB_MODE.idle

const SOURCE = 64 // the engine's avatar preset
const STILL = 0.6 // the library's own static frame time

/**
 * The orb's marks inside a group centred at (cx, cy), `size` px across. Pure: (state, t) -> markup.
 * @param {string} state call state (see ORB_MODE)
 * @param {number} t seconds of animation time
 * @param {{cx?:number, cy?:number, size?:number, theme?:string|object, reduce?:boolean}} [o]
 */
export function voiceOrbMarks(state, t, o = {}) {
  const th = theme(o.theme)
  const size = o.size ?? 64
  const cx = o.cx ?? size / 2
  const cy = o.cy ?? size / 2
  const mode = orbMode(state)
  const preset = resolvePreset(mode, SOURCE)
  const animated = !o.reduce && !STILL_STATES.has(state)
  const frame = MODE_FRAMES[preset.mode](SOURCE, animated ? t * preset.speed : STILL, preset.opts)
  const err = state === 'error'
  // The library's `white` is depth: 0 nearest. Ink runs near -> far in the theme.
  const ink = w => (err ? th.bad : mix(th.orbNear, th.orbFar, Math.min(1, Math.max(0, w))))
  const out = []
  if (th.glow) {
    // The canvas look: a soft ice glow behind the dots (two radial gradients, no filters).
    const id = `lkg${Math.round(cx)}x${Math.round(cy)}`
    const breathe = 1 + 0.03 * Math.sin((o.reduce ? 0 : t) * 2.1)
    out.push(
      `<defs><radialGradient id="${id}o"><stop offset="0" stop-color="${th.glow.outer}" stop-opacity="0.38"/><stop offset="1" stop-color="${th.glow.outer}" stop-opacity="0"/></radialGradient>` +
        `<radialGradient id="${id}i"><stop offset="0" stop-color="${th.glow.inner}" stop-opacity="0.22"/><stop offset="1" stop-color="${th.glow.inner}" stop-opacity="0"/></radialGradient></defs>`,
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
  if (state === 'barge-in') {
    out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(size * 0.5)}" fill="none" stroke="${th.warn}" stroke-width="1.6" stroke-opacity="0.85"/>`)
  }
  const k = size / SOURCE
  const marks = frame.lines.map(l =>
    `<line x1="${n(l.x1)}" y1="${n(l.y1)}" x2="${n(l.x2)}" y2="${n(l.y2)}" stroke="${ink(l.white)}" stroke-width="${n(l.w)}" stroke-opacity="${n2(l.a ?? 1)}"/>`)
  for (const d of frame.dots) {
    marks.push(`<circle cx="${n(d.x)}" cy="${n(d.y)}" r="${n(d.r)}" fill="${ink(d.white)}" fill-opacity="${n2(d.a ?? 1)}"/>`)
  }
  out.push(`<g data-orb="${state}" data-orb-mode="${mode}" transform="translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${(k).toFixed(4)})">${marks.join('')}</g>`)
  return out.join('')
}

/**
 * A standalone VoiceOrb frame. Pure and deterministic given (state, t).
 * @returns {string} an <svg> document string
 */
export function renderVoiceOrb(state, t, o = {}) {
  const size = o.size ?? 64
  const pad = theme(o.theme).glow ? size * 0.5 : 2
  const w = size + pad * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" class="lk-orb" width="${n(w)}" height="${n(w)}" viewBox="0 0 ${n(w)} ${n(w)}" role="img" aria-label="voice: ${state}">` +
    voiceOrbMarks(state, t, { ...o, cx: w / 2, cy: w / 2, size }) + '</svg>'
}

