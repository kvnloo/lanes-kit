// Easing and timing helpers, ported from the canvas film renderer (prog / eo / io / spring / win).
// All pure: the same inputs always give the same number, so frames are exact.

export const TAU = Math.PI * 2

export const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x)

/** Progress of `t` through [a, b], clamped to 0..1. */
export const prog = (t, a, b) => clamp01((t - a) / (b - a))

/** Ease out (exponential). */
export const eo = x => {
  x = clamp01(x)
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)
}

/** Ease in-out (cubic). */
export const io = x => {
  x = clamp01(x)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/** A damped spring from 0 to 1 that overshoots once: how a lane splits out of the orb. */
export const spring = x => {
  x = clamp01(x)
  return x >= 1 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(9 * x) * Math.pow(1 - x, 0.3)
}

/**
 * A theme's spring: 0 -> 1 with `decay` damping and `freq` wobble. Low decay + high freq overshoots
 * (glass, synth); a tiny freq is critically damped (terminal). Ends exactly at 1.
 */
export const springK = (x, decay = 6.5, freq = 9) => {
  x = clamp01(x)
  return x >= 1 ? 1 : 1 - Math.exp(-decay * x) * Math.cos(freq * x) * Math.pow(1 - x, 0.3)
}

export const lerp = (a, b, k) => a + (b - a) * k

/** A window: fades in over `f` after `a`, out over `f` before `b`. */
export const win = (t, a, b, f) => prog(t, a, a + f) * (1 - prog(t, b - f, b))

/** A stable pseudo-random 0..1 for an integer. */
export const hash = i => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453
  return s - Math.floor(s)
}

/** One decimal: short, stable SVG numbers (no -0.0). */
export const n = v => {
  const s = (Math.round(v * 10) / 10).toFixed(1)
  return s === '-0.0' ? '0.0' : s
}

export const n2 = v => (Math.round(v * 100) / 100).toFixed(2)

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
/** Escape text for HTML/SVG markup. */
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c])

/** Linear mix of two #rrggbb colours. */
export function mix(a, b, k) {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const ch = sh => Math.round(((pa >> sh) & 255) * (1 - k) + ((pb >> sh) & 255) * k)
  return '#' + [16, 8, 0].map(sh => ch(sh).toString(16).padStart(2, '0')).join('')
}

export const rgba = (hex, a) => {
  const p = parseInt(hex.slice(1), 16)
  return `rgba(${(p >> 16) & 255},${(p >> 8) & 255},${p & 255},${a})`
}
