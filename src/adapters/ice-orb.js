// ice-orb adapter. Ethos of the base orb, kept as-is: one ice-white glass sphere that only breathes,
// drifts its nine specks, flutters while the voice talks and rings while the caller speaks. It has no
// "thinking" or "verified" looks, so the layer does not invent any: lanes, the blackboard and the council
// carry those meanings around it. Call states map onto its two continuous inputs (listen, talk), eased
// in and out over the theme's ease so a change never cuts.
import { LOOKS, iceOrbSvg } from './ice-orb/ice-orb.js'
import { clamp01, io } from '../math.js'

/** Which envelope a call state drives (everything else is the resting breath). */
export const ICE_INPUT = Object.freeze({ listening: 'listen', 'barge-in': 'listen', speaking: 'talk', answered: 'talk' })

const env = (state, which) => (ICE_INPUT[state] === which ? 1 : 0)

export const iceOrbAdapter = {
  name: 'ice-orb',
  ethos: 'One ice-white glass sphere: breath, nine drifting specks, listen rings, a talking flutter. Continuous envelopes, no modes.',
  modeOf: state => (ICE_INPUT[state] ? `ice-${ICE_INPUT[state]}` : 'ice-rest'),
  pad: size => size * 0.9,
  marks(state, t, o) {
    const ease = o.theme?.motion?.ease ?? 0.44
    const x = o.reduce || o.prev == null || o.since == null ? 1 : io(clamp01((t - o.since) / ease))
    const mixEnv = which => env(o.prev, which) * (1 - x) + env(state, which) * x
    const listen = o.reduce ? 0 : mixEnv('listen')
    const talk = o.reduce ? 0 : mixEnv('talk')
    const theme = state === 'error' ? { halo: o.theme.bad, bloom: '#ffe8e4' } : {}
    const id = `ice${Math.round(o.cx)}x${Math.round(o.cy)}`
    return `<g data-orb="${state}" data-orb-mode="${this.modeOf(state)}">` +
      iceOrbSvg(o.cx, o.cy, o.size / 2, { t: o.reduce ? 0.6 : t, listen, talk, look: LOOKS.canvas, theme, id }) + '</g>'
  }
}
