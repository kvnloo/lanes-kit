// The jarvis-orb adapter, built on a frame source. Pure in (state, t): marks() poses the orb from mood.js
// and hands the pose to either the three.js scene (an <image> of one frame, see ../jarvis-orb.js) or the
// hand-projected vector drawing (vector.js, no dependencies). The core bundle registers the vector build,
// so the `jarvis` theme works with no extra install; `lanes-kit/adapters/jarvis-orb` swaps in WebGL.
// Orb: jarvis-ai-orb-web-animation (MIT, Copyright (c) 2026 cyber1443, see ./LICENSE).
import { n } from '../../math.js'
import { frameOf, isSpeaking, moodOf, paletteOf, tintedPalette } from './mood.js'
import { vectorMarks } from './vector.js'

/** How much of the orb's square the layer draws, in units of the orb size (the glow needs room). */
export const SPREAD = 1.45

/** The original's size preset by drawn size (user units): its own hero / panel / avatar split. */
export const presetFor = L => (L >= 400 ? 'hero' : L >= 100 ? 'panel' : 'avatar')

/**
 * @param {{name?:string, frame?:(f:object, palette:object, L:number)=>string|null}} [src] `frame` returns a data URL of
 *   the real scene for a pose, or null to fall back to vectors
 */
export function createJarvisAdapter({ name = 'jarvis-orb', frame = null } = {}) {
  const memo = new Map()
  return {
    name,
    ethos: 'A glowing particle sphere with orbital rings, four eased moods (idle, thinking, success, alert) and a pulse on every change. Its own cyan palette; the layer only maps states and adds a voice throb.',
    modeOf: state => `jarvis-${moodOf(state)}${isSpeaking(state) ? '-speaking' : ''}`,
    pad: size => size * (SPREAD - 1) * 0.5,
    clearCache: () => memo.clear(),
    /**
     * @param {string} state call state
     * @param {number} t seconds
     * @param {{cx:number, cy:number, size:number, theme:object, reduce?:boolean, prev?:string, since?:number}} o
     */
    marks(state, t, o) {
      const th = o.theme
      const f = frameOf(state, t, { prev: o.prev, since: o.since, ease: th?.motion?.ease ?? 0.44, reduce: o.reduce })
      const palette = tintedPalette(paletteOf(th), th?.bad ?? '#ef4444', f.tint)
      const L = o.size * SPREAD
      const key = [state, o.prev, o.since, t, o.reduce, L, th?.name, o.cx, o.cy].join('|')
      let body = memo.get(key)
      if (body === undefined) {
        const url = frame ? frame(f, palette, L) : null
        body = url
          ? `<image href="${url}" x="${n(o.cx - L / 2)}" y="${n(o.cy - L / 2)}" width="${n(L)}" height="${n(L)}" preserveAspectRatio="none"/>`
          : vectorMarks(f, palette, { cx: o.cx, cy: o.cy, L, presetName: presetFor(L), id: `jv${Math.round(o.cx)}x${Math.round(o.cy)}` })
        if (memo.size > 6) memo.delete(memo.keys().next().value)
        memo.set(key, body)
      }
      return `<g data-orb="${state}" data-orb-mode="${this.modeOf(state)}" data-orb-mood="${f.mood}">${body}</g>`
    }
  }
}

/** The dependency-free build: the same orb drawn as vectors. */
export const jarvisVectorAdapter = createJarvisAdapter({ name: 'jarvis-orb' })
