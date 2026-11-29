// The jarvis-orb adapter, built on a frame source. Pure in (state, t, fx, lanes): marks() poses the orb from
// mood.js and hands the pose to either the three.js scene (an <image> of one frame, see ../jarvis-orb.js) or the
// vector drawing (vector.js, no dependencies). The core bundle registers the vector build, so the `jarvis`
// theme works with no extra install; `lanes-kit/adapters/jarvis-orb` swaps in WebGL.
//
// Planets: this adapter also draws the lanes (`drawsPlanets`). Inside a LaneOrbit each lane is one of the
// original's sub-orbs (the ones it shows when a team is dispatched), drawn in the same scene as the main orb with
// the same material and bloom, placed by lanes-kit's orbit maths (orbit.js passes `o.planets`). Other adapters
// keep lanes-kit's own planets.
// Orb: TheStack-ai/jarvis-orb (MIT, Copyright (c) 2026 thestack-ai, see ./LICENSE).
import { n } from '../../math.js'
import { frameOf, lookOf, moodOf, orbitOrbSize, subOrbOf } from './mood.js'
import { HALF_VIEW, ORB_R, vectorMarks } from './vector.js'

/** How much of the orb's square the layer draws, in units of the orb size: the frame spans +-HALF_VIEW world units
 *  around an orb of radius ORB_R (the motes and the incoming particles need the room). */
export const SPREAD = HALF_VIEW / ORB_R

/** World units per user unit for an orb drawn `size` across. */
const unitsPerWorld = size => size / 2 / ORB_R

/**
 * Lane planets (orbit.js, user units around the orb centre, y down) -> the original's sub-orbs (world units, y up).
 * @param {object[]} planets
 * @param {number} size the orb's size in user units
 * @param {object} look
 */
export function subOrbsOf(planets, size, look) {
  const k = unitsPerWorld(size)
  return planets.map(p => subOrbOf({ ...p, x: p.x / k, y: -p.y / k, wake: (p.wake ?? []).map(q => ({ x: q.x / k, y: -q.y / k, split: q.split })) }, look))
}

/**
 * @param {{name?:string, frame?:(f:object, look:object, L:number, half:number, subs:object[])=>string|null}} [src]
 *   `frame` returns a data URL of the real scene for a pose, or null to fall back to vectors
 */
export function createJarvisAdapter({ name = 'jarvis-orb', frame = null } = {}) {
  const memo = new Map()
  return {
    name,
    ethos: 'A noise-displaced, morphing iridescent blob (cyan / blue / violet bands, soft fresnel glow, bloom) with faint dust, that shows what the brain is doing: particles absorb when something is saved, a red pulse on a contradiction, a cyan flash when state changes, a violet shift while searching, shrink-and-expand when context compresses, sub-orbs when a team is dispatched. The layer maps lanes-kit events onto those reactions and adds a voice breath; it never restyles the orb. Its lanes are its own sub-orbs.',
    modeOf: state => `jarvis-${moodOf(state)}`,
    pad: size => size * (SPREAD - 1) * 0.5,
    /** Inside a LaneOrbit the lanes are drawn by marks() as the original's sub-orbs (see orbit.js). */
    drawsPlanets: true,
    clearCache: () => memo.clear(),
    /**
     * @param {string} state call state
     * @param {number} t seconds
     * @param {{cx:number, cy:number, size:number, theme:object, reduce?:boolean, prev?:string, since?:number, fx?:object[], lanes?:object[], level?:number, planets?:object[], extent?:number}} o
     *   `planets` (from orbit.js) = the lanes to draw as sub-orbs, `extent` = the square they need (user units)
     */
    marks(state, t, o) {
      const orbit = Array.isArray(o.planets)
      const base = lookOf(o.theme)
      // in an orbit the orb keeps clear of the innermost ring (`clear`, user units) and its sub-orbs
      const look = orbit ? { ...base, size: base.size * orbitOrbSize(base, (o.clear ?? Infinity) / unitsPerWorld(o.size)) } : base
      const f = frameOf(state, t, { prev: o.prev, since: o.since, fx: o.fx, lanes: o.lanes, reduce: o.reduce, level: o.level, planets: orbit })
      const L = orbit ? Math.max(o.extent ?? 0, o.size * SPREAD) : o.size * SPREAD
      const half = (L / 2) / unitsPerWorld(o.size)
      const subs = orbit ? subOrbsOf(o.planets, o.size, look) : []
      // The pose is the whole input of a frame: key the cache on it, not on the event lists.
      const key = JSON.stringify([f, subs, L, o.cx, o.cy, o.theme?.name, o.theme?.jarvis?.look])
      let body = memo.get(key)
      if (body === undefined) {
        const url = frame ? frame(f, look, L, half, subs) : null
        body = url
          ? `<image href="${url}" x="${n(o.cx - L / 2)}" y="${n(o.cy - L / 2)}" width="${n(L)}" height="${n(L)}" preserveAspectRatio="none"/>`
          : vectorMarks(f, look, { cx: o.cx, cy: o.cy, L, half, subs, id: `jv${Math.round(o.cx)}x${Math.round(o.cy)}` })
        if (memo.size > 6) memo.delete(memo.keys().next().value)
        memo.set(key, body)
      }
      return `<g data-orb="${state}" data-orb-mode="${this.modeOf(state)}" data-orb-mood="${f.mood}" data-orb-reaction="${f.reaction ?? 'none'}"${orbit ? ` data-planets="sub-orbs" data-sub-orbs="${subs.filter(s => s.s > 1e-4).length}"` : ''}>${body}</g>`
    }
  }
}

/** The dependency-free build: the same orb drawn as vectors. */
export const jarvisVectorAdapter = createJarvisAdapter({ name: 'jarvis-orb' })
