// Jarvis design language: a lane's state shown in the sub-orb's own material, on the chip / rail dot as well as on the
// orbiting sub-orb. The dot is driven by the very output the sub-orb is drawn from (jarvis-orb mood.js subOrbOf), so a
// chip and its sub-orb can never disagree. The state glyph stays in the accessible name / title only.
import { lookOf, subOrbOf } from './adapters/jarvis-orb/mood.js'
import { conflictK, laneAges } from './orbit.js'
import { n2 } from './math.js'
import { roleTint } from './themes.js'

const rgb = c => c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(' ')

/** Is this theme the Jarvis design language (and so these dots)? */
export const jarvisNative = th => Boolean(th?.jarvis?.native)

/**
 * CSS custom properties for a lane's dot at t: the sub-orb's two band colours (`--jd-c1`, `--jd-c2`, as `r g b`), its
 * glow colour and strength, the alert overlay, its size and alpha, and the wobble the displacement cue asks for
 * (transform-only; a closed form in t so films stay frame-exact). `data-wob` marks a dot that moves at all.
 * @returns {{style:string, wob:boolean}}
 */
export function laneDot(lane, fx, t, th, reduce = false) {
  const stalled = (lane.hold ?? []).some(([h0, h1]) => t >= h0 && (h1 == null || t < h1))
  const p = {
    id: lane.id, i: 0, role: lane.role, tint: parseInt(roleTint(th, lane.role).slice(1), 16), x: 0, y: 0, split: 1, a: 1,
    t, state: lane.state ?? 'idle', prevState: lane.prevState ?? null, stateAt: lane.stateAt ?? null,
    born: null, retiring: false, parked: lane.state === 'failed' && !(lane.hold ?? []).length, away: Boolean(lane.away),
    blocked: lane.state === 'blocked', stalled, wake: [],
    conflict: reduce ? 0 : conflictK(fx ?? [], lane.id, t), ages: reduce ? {} : laneAges(fx ?? [], lane, t)
  }
  const s = subOrbOf(p, lookOf(th))
  const amp = Math.max(0, Math.min(1.6, s.displacement / 0.06 - 1 + 0.35 * (1 - s.cue.grey)))
  const wob = !reduce && amp > 0.08 && s.cue.grey < 0.5
  const ph = (2 * Math.PI * t) / 6.3
  const wx = wob ? 0.07 * amp * Math.sin(ph) : 0
  const wy = wob ? 0.05 * amp * Math.sin(ph + 1.1) : 0
  const style = [
    `--jd-c1:${rgb(s.color1)}`, `--jd-c2:${rgb(s.color2)}`, `--jd-gc:${rgb(s.glowColor)}`, `--jd-g:${n2(Math.max(0, s.glow - 0.1))}`,
    `--jd-al:${n2(s.alertMix)}`, `--jd-a:${n2(s.alpha)}`, `--jd-wx:${n2(wx)}`, `--jd-wy:${n2(wy)}`
  ].join(';')
  return { style, wob }
}

/** The dot's markup (a 15 px sub-orb) for a lane. */
export const laneDotHtml = (lane, fx, t, th, reduce) => {
  const d = laneDot(lane, fx, t, th, reduce)
  return `<span class="lk-jdot" aria-hidden="true"${d.wob ? ' data-wob="1"' : ''} style="${d.style}"></span>`
}
