// ice-orb adapter, on the published library (github.com/kvnloo/ice-orb, MIT): one ice-white glass
// sphere that breathes, drifts nine specks, flutters while the voice talks, rings while the caller
// speaks and quickens its drift while it thinks. Its inputs are continuous levels (listen, talk, think
// 0..1), not discrete looks, so the layer keeps that ethos: call states map onto the three levels, eased
// in and out over the theme's ease so a change never cuts. lanes-kit draws the lanes itself, so it uses
// the library's bare entry (no lane orbits) and embeds the orb's own SVG (`bare: true`) unchanged.
import { renderIceOrbSVG } from 'ice-orb/bare'
import { clamp01, io } from '../math.js'

/** Which level a call state drives (everything else is the resting breath). */
export const ICE_INPUT = Object.freeze({
  listening: 'listen', 'barge-in': 'listen',
  speaking: 'talk', answered: 'talk',
  thinking: 'think', dispatching: 'think', working: 'think', searching: 'think', escalating: 'think', council: 'think'
})

const level = (state, which) => (ICE_INPUT[state] === which ? 1 : 0)

export const iceOrbAdapter = {
  name: 'ice-orb',
  ethos: 'One ice-white glass sphere: breath, nine drifting specks, listen rings, a talking flutter, a quicker drift while thinking. Continuous levels, no modes.',
  modeOf: state => (ICE_INPUT[state] ? `ice-${ICE_INPUT[state]}` : 'ice-rest'),
  pad: size => size * 0.9,
  marks(state, t, o) {
    const ease = o.theme?.motion?.ease ?? 0.44
    const x = o.reduce || o.prev == null || o.since == null ? 1 : io(clamp01((t - o.since) / ease))
    const mixed = which => (o.reduce ? 0 : level(o.prev, which) * (1 - x) + level(state, which) * x)
    const theme = state === 'error' ? { glowOuter: o.theme.bad, glowInner: '#ffe8e4' } : undefined
    const id = `ice${Math.round(o.cx)}x${Math.round(o.cy)}`
    return `<g data-orb="${state}" data-orb-mode="${this.modeOf(state)}">` +
      renderIceOrbSVG({ cx: o.cx, cy: o.cy, radius: o.size / 2, listen: mixed('listen'), talk: mixed('talk'), think: mixed('think'), theme, id, bare: true }, o.reduce ? 0.6 : t) + '</g>'
  }
}
