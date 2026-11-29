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
import { drawnOf, frameOf, lookOf, moodOf, orbitOrbSize, subOrbOf, SUB } from './mood.js'
import { MAX_LOBES, birthPlans, clayPose, retireTrack, worldAngle } from './clay.js'
import { HALF_VIEW, ORB_R, vectorMarks } from './vector.js'

/** How much of the orb's square the layer draws, in units of the orb size: the frame spans +-HALF_VIEW world units
 *  around an orb of radius ORB_R (the motes and the incoming particles need the room). */
export const SPREAD = HALF_VIEW / ORB_R

/** World units per user unit for an orb drawn `size` across. */
const unitsPerWorld = size => size / 2 / ORB_R

/**
 * Lane planets (orbit.js, user units around the orb centre, y down) -> the original's sub-orbs (world units, y up),
 * each born from the orb's own surface like clay (clay.js): the lobes they put on the main orb come back too.
 * @param {object[]} planets
 * @param {number} size the orb's size in user units
 * @param {object} look
 * @param {object} [ctx] the main orb now (clay.js clayPose ctx); without it (or under reduced motion) a lane simply
 *   fades in at its seat
 * @returns {object[]} sub-orbs; `.lobes` on the array holds the main orb's lobes (at most MAX_LOBES)
 */
export function subOrbsOf(planets, size, look, ctx = null) {
  const k = unitsPerWorld(size)
  const plans = ctx && !ctx.reduce ? birthPlans(planets.map(p => ({ since: p.since ?? null, entry: worldAngle(p.entry ?? p.theta ?? 0), role: p.role }))) : planets.map(() => null)
  const lobes = []
  const subs = planets.map((p, i) => {
    const wake = (p.wake ?? []).map(q => ({ x: q.x / k, y: -q.y / k, split: q.split }))
    if (!ctx || ctx.reduce || p.ring == null) {
      // no clay: at its seat; reduced motion fades it in (and out on retire) where it sits
      const fade = ctx?.reduce ? (p.born == null ? 1 : Math.min(1, Math.max(0, p.born / 0.4))) * (p.retireAge == null ? 1 : Math.max(0, 1 - p.retireAge / 0.4)) : null
      const base = subOrbOf({ ...p, x: p.x / k, y: -p.y / k, wake, ...(fade != null ? { born: null, retiring: false, a: fade } : {}) }, look)
      return fade != null ? { ...base, wake: [] } : base
    }
    const base = subOrbOf({ ...p, x: 0, y: 0, born: null, retiring: false, a: 1, wake }, look)
    const rFinal = SUB.r * base.s
    const c = clayPose({
      born: p.born, retireAge: p.retireAge, role: p.role, ring: (p.ring ?? 0) / k, alpha: worldAngle(p.theta ?? 0),
      omega: p.omega ?? 0, tug: [(p.tug?.[0] ?? 0) / k, -(p.tug?.[1] ?? 0) / k], rFinal, plan: plans[i], seed: (p.since ?? 0) + i * 0.013
    }, ctx)
    if (c.lobe) lobes.push({ ...c.lobe, tint: base.glowColor })
    const sub = c.sub
    return {
      ...base,
      x: sub.visible ? sub.x : 0, y: sub.visible ? sub.y : 0,
      s: sub.visible ? sub.r / SUB.r : 0,
      alpha: sub.visible ? base.alpha : 0,
      stretch: sub.e, axis: sub.axis, hand: sub.hand, field: sub.field, motes: sub.motes,
      wake: base.wake.map(q => ({ ...q, a: q.a * sub.wakeK }))
    }
  })
  // newest lobes win when more are live than the shader takes
  subs.lobes = lobes.slice(-MAX_LOBES)
  return subs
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
    /** The dotted track of a retiring lane follows its sub-orb in (orbit.js asks; see clay.js retireTrack). */
    retireTrack,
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
      let subs = []
      if (orbit) {
        // the main orb now and at other moments (a birth's snap pose is read at its own snap time)
        const ev = { prev: o.prev, since: o.since, fx: o.fx, lanes: o.lanes, level: o.level, planets: true }
        const dm = new Map()
        const drawnAt = tt => { if (!dm.has(tt)) dm.set(tt, drawnOf(frameOf(state, tt, ev), look)); return dm.get(tt) }
        const dr = drawnOf(f, look)
        const ctx = {
          t: f.t, scale: dr.scale, disp: dr.displacement, rotX: f.rotX, rotY: f.rotY, reduce: Boolean(o.reduce),
          clear: (o.clear ?? Infinity) / unitsPerWorld(o.size), scaleAt: tt => drawnAt(tt).scale, dispAt: tt => drawnAt(tt).displacement
        }
        subs = subOrbsOf(o.planets, o.size, look, ctx)
      }
      const lobes = subs.lobes ?? []
      // The pose is the whole input of a frame: key the cache on it, not on the event lists.
      const key = JSON.stringify([f, subs, lobes, L, o.cx, o.cy, o.theme?.name, o.theme?.jarvis?.look])
      let body = memo.get(key)
      if (body === undefined) {
        const url = frame ? frame(f, look, L, half, subs, lobes) : null
        body = url
          ? `<image href="${url}" x="${n(o.cx - L / 2)}" y="${n(o.cy - L / 2)}" width="${n(L)}" height="${n(L)}" preserveAspectRatio="none"/>`
          : vectorMarks(f, look, { cx: o.cx, cy: o.cy, L, half, subs, id: `jv${Math.round(o.cx)}x${Math.round(o.cy)}` })
        if (memo.size > 6) memo.delete(memo.keys().next().value)
        memo.set(key, body)
      }
      return `<g data-orb="${state}" data-orb-mode="${this.modeOf(state)}" data-orb-mood="${f.mood}" data-orb-reaction="${f.reaction ?? 'none'}"${orbit ? ` data-planets="sub-orbs" data-sub-orbs="${subs.filter(s => s.s > 1e-4).length}" data-lobes="${lobes.length}"` : ''}>${body}</g>`
    }
  }
}

/** The dependency-free build: the same orb drawn as vectors. */
export const jarvisVectorAdapter = createJarvisAdapter({ name: 'jarvis-orb' })
