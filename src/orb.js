// VoiceOrb: the voice orb is pluggable. lanes-kit is a layer: it adds lanes, the blackboard and the
// council around an orb library and never restyles that library's look or motion. Each library plugs in
// through a small adapter (see README "Orb adapters"). `thinking-orbs` is the default; `ice-orb` ships
// as a second family. A theme may name its orb (`theme.orb`); `o.orb` overrides it.
import { ORB_MODE, STILL_STATES, orbMode, thinkingOrbsAdapter } from './adapters/thinking-orbs.js'
import { iceOrbAdapter } from './adapters/ice-orb.js'
import { jarvisVectorAdapter } from './adapters/jarvis-orb/adapter.js'
import { n } from './math.js'
import { theme } from './themes.js'

export { ORB_MODE, STILL_STATES, orbMode }
export const ORB_STATES = Object.freeze(Object.keys(ORB_MODE))

/**
 * @typedef {object} OrbAdapter
 * @property {string} name
 * @property {string} ethos one line: what the base library is, which the layer must not change
 * @property {(state:string) => string} modeOf the library's own name for what a call state shows
 * @property {(state:string, t:number, o:{cx:number, cy:number, size:number, theme:object, reduce?:boolean, prev?:string, since?:number, fx?:object[], lanes?:object[]}) => string} marks
 *   pure SVG markup centred at (cx, cy), `size` px across; `prev`/`since` = the state it is changing from and when;
 *   `fx`/`lanes` = the board's events and the lanes (inside a LaneOrbit), for orbs that react to them (jarvis-orb)
 * @property {(size:number, theme:object) => number} pad room a standalone frame leaves around the orb for glows
 * @property {(el:Element, o:object) => {setState(s:string):void, seek(t:number|null):void, destroy():void}} [mount]
 *   optional native mount for libraries that draw to canvas / WebGL themselves
 */

/** @type {Record<string, OrbAdapter>} */
// `jarvis-orb` here is the dependency-free build (the same orb drawn as vectors); register
// `lanes-kit/adapters/jarvis-orb` under the same name to draw it with three.js / WebGL.
export const orbAdapters = { 'thinking-orbs': thinkingOrbsAdapter, 'ice-orb': iceOrbAdapter, 'jarvis-orb': jarvisVectorAdapter }

/** Add an orb library. The adapter must be pure in (state, t) for frame-exact films. */
export function registerOrbAdapter(name, adapter) {
  if (!adapter || typeof adapter.marks !== 'function') throw new Error('an orb adapter needs marks(state, t, o)')
  orbAdapters[name] = { name, modeOf: s => s, pad: () => 2, ...adapter }
  return orbAdapters[name]
}

/** The adapter for a name / theme, defaulting to thinking-orbs. */
export const orbAdapter = (name, th) => orbAdapters[name ?? th?.orb ?? 'thinking-orbs'] ?? thinkingOrbsAdapter

/**
 * The orb's marks inside a group centred at (cx, cy), `size` px across. Pure: (state, t) -> markup.
 * @param {string} state call state (see ORB_MODE)
 * @param {number} t seconds of animation time
 * @param {{cx?:number, cy?:number, size?:number, theme?:string|object, reduce?:boolean, orb?:string, prev?:string, since?:number}} [o]
 */
export function voiceOrbMarks(state, t, o = {}) {
  const th = theme(o.theme)
  const size = o.size ?? 64
  const a = orbAdapter(o.orb, th)
  return a.marks(state, t, { ...o, theme: th, size, cx: o.cx ?? size / 2, cy: o.cy ?? size / 2 })
}

/**
 * A standalone VoiceOrb frame. Pure and deterministic given (state, t).
 * @returns {string} an <svg> document string
 */
export function renderVoiceOrb(state, t, o = {}) {
  const th = theme(o.theme)
  const size = o.size ?? 64
  const pad = orbAdapter(o.orb, th).pad(size, th)
  const w = size + pad * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" class="lk-orb" width="${n(w)}" height="${n(w)}" viewBox="0 0 ${n(w)} ${n(w)}" role="img" aria-label="voice: ${state}">` +
    voiceOrbMarks(state, t, { ...o, cx: w / 2, cy: w / 2, size }) + '</svg>'
}
