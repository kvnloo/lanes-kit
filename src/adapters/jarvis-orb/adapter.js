// The jarvis-orb adapter, built on a frame source. Pure in (state, t, fx, lanes): marks() poses the orb from
// mood.js and hands the pose to either the three.js scene (an <image> of one frame, see ../jarvis-orb.js) or the
// vector drawing (vector.js, no dependencies). The core bundle registers the vector build, so the `jarvis`
// theme works with no extra install; `lanes-kit/adapters/jarvis-orb` swaps in WebGL.
// Orb: TheStack-ai/jarvis-orb (MIT, Copyright (c) 2026 thestack-ai, see ./LICENSE).
import { n } from '../../math.js'
import { frameOf, lookOf, moodOf } from './mood.js'
import { HALF_VIEW, ORB_R, vectorMarks } from './vector.js'

/** How much of the orb's square the layer draws, in units of the orb size: the frame spans +-HALF_VIEW world units
 *  around an orb of radius ORB_R (the motes and the incoming particles need the room). */
export const SPREAD = HALF_VIEW / ORB_R

/**
 * @param {{name?:string, frame?:(f:object, look:object, L:number)=>string|null}} [src] `frame` returns a data URL of
 *   the real scene for a pose, or null to fall back to vectors
 */
export function createJarvisAdapter({ name = 'jarvis-orb', frame = null } = {}) {
  const memo = new Map()
  return {
    name,
    ethos: 'A noise-displaced, morphing iridescent blob (cyan / blue / violet bands, soft fresnel glow, bloom) with faint dust, that shows what the brain is doing: particles absorb when something is saved, a red pulse on a contradiction, a cyan flash when state changes, a violet shift while searching, shrink-and-expand when context compresses, sub-orbs when a team is dispatched. The layer maps lanes-kit events onto those reactions and adds a voice breath; it never restyles the orb.',
    modeOf: state => `jarvis-${moodOf(state)}`,
    pad: size => size * (SPREAD - 1) * 0.5,
    clearCache: () => memo.clear(),
    /**
     * @param {string} state call state
     * @param {number} t seconds
     * @param {{cx:number, cy:number, size:number, theme:object, reduce?:boolean, prev?:string, since?:number, fx?:object[], lanes?:object[], level?:number}} o
     */
    marks(state, t, o) {
      const look = lookOf(o.theme)
      const f = frameOf(state, t, { prev: o.prev, since: o.since, fx: o.fx, lanes: o.lanes, reduce: o.reduce, level: o.level })
      const L = o.size * SPREAD
      // The pose is the whole input of a frame: key the cache on it, not on the event lists.
      const key = JSON.stringify([f, L, o.cx, o.cy, o.theme?.name, o.theme?.jarvis?.look])
      let body = memo.get(key)
      if (body === undefined) {
        const url = frame ? frame(f, look, L) : null
        body = url
          ? `<image href="${url}" x="${n(o.cx - L / 2)}" y="${n(o.cy - L / 2)}" width="${n(L)}" height="${n(L)}" preserveAspectRatio="none"/>`
          : vectorMarks(f, look, { cx: o.cx, cy: o.cy, L, id: `jv${Math.round(o.cx)}x${Math.round(o.cy)}` })
        if (memo.size > 6) memo.delete(memo.keys().next().value)
        memo.set(key, body)
      }
      return `<g data-orb="${state}" data-orb-mode="${this.modeOf(state)}" data-orb-mood="${f.mood}" data-orb-reaction="${f.reaction ?? 'none'}">${body}</g>`
    }
  }
}

/** The dependency-free build: the same orb drawn as vectors. */
export const jarvisVectorAdapter = createJarvisAdapter({ name: 'jarvis-orb' })
