// LaneOrbit: the voice orb with its helper lanes circling it as small coloured planets with comet
// trails. Ported from the lanes canvas film (lane_split / lane_dot_d / lanes_svg) and Glide's
// voice/orbit.ts (one ring per role, periods that divide the loop, reduced-motion seats).
// Planets are plain dots, never orbs themselves. Pure: renderLaneOrbit(view, t) -> SVG string.
import { voiceOrbMarks } from './orb.js'
import { TAU, clamp01, esc, n, n2, prog, spring } from './math.js'
import { roleTint, theme } from './themes.js'

/** Ring radius per role, in viewBox units (fast inner, council outer). */
export const ORBIT_R = Object.freeze({ fast: 52, small: 68, large: 84, council: 100 })
/**
 * Seconds per lap. Each divides 19.2 s so a cached loop is seamless; fast laps 8x per loop, council once,
 * so a fast lane visibly races and a council lane drifts.
 */
export const PERIOD = Object.freeze({ fast: 2.4, small: 4.8, large: 9.6, council: 19.2 })
export const LOOP = 19.2
const PHASE = { fast: 0, small: Math.PI / 2, large: Math.PI, council: (3 * Math.PI) / 2 }
export const PLANET = 5.5
const HALO = 12
export const VIEW = Math.ceil(2 * (ORBIT_R.council + HALO + 2)) // 228
const ORB = 60 // the voice orb as drawn at the centre
/** Seconds a lane takes to spring out of the orb onto its ring. */
export const SPLIT_S = 1.2

export const orbitRadius = role => ORBIT_R[role] ?? ORBIT_R.small
export const lanePeriod = role => PERIOD[role] ?? PERIOD.small
export const angularSpeed = role => TAU / lanePeriod(role)

/** How far a lane has sprung out (0 in the orb, overshoots past 1 once, then 1). `since` undefined = out. */
export function laneSplit(lane, t) {
  if (lane.since == null) return 1
  return spring(prog(t, lane.since, lane.since + SPLIT_S))
}

/**
 * Where every lane's planet sits at time t, centre (0,0). Pure.
 * @param {Array<{id:string, role:string, state?:string, since?:number, away?:boolean}>} lanes
 * @param {number} t orbit seconds
 * @param {boolean} [reduce] reduced motion: fixed seats, no spin
 * @param {number} [splitT] clock for the spring-out (defaults to t; differs only while hover-paused)
 */
export function orbitLayout(lanes, t, reduce = false, splitT = t) {
  const count = new Map()
  for (const l of lanes) if (l.state !== 'failed') count.set(l.role, (count.get(l.role) ?? 0) + 1)
  const total = [...count.values()].reduce((a, b) => a + b, 0)
  const seat = new Map()
  const parked = new Map()
  let k = 0
  return lanes.map(lane => {
    const r = orbitRadius(lane.role)
    const split = reduce ? 1 : laneSplit(lane, splitT)
    if (lane.state === 'failed') {
      // A failed lane waits at the top of its ring as a struck ring, never hidden.
      const j = parked.get(r) ?? 0
      parked.set(r, j + 1)
      const theta = Math.PI + j * 0.45
      return { id: lane.id, role: lane.role, r, split, theta, x: r * split * Math.sin(theta), y: r * split * Math.cos(theta), parked: true }
    }
    const j = seat.get(lane.role) ?? 0
    seat.set(lane.role, j + 1)
    const theta = reduce
      ? (Math.PI * (k + 0.5)) / Math.max(1, total)
      : Math.PI / 4 + (PHASE[lane.role] ?? 0) + (TAU * j) / (count.get(lane.role) ?? 1) + angularSpeed(lane.role) * t
    k++
    return { id: lane.id, role: lane.role, r, split, theta, x: r * split * Math.sin(theta), y: r * split * Math.cos(theta), parked: false }
  })
}

/** A lane's position `dt` seconds ago (its comet tail), including its spring at that moment. */
export function trailPoint(lane, lanes, t, dt, splitT = t) {
  const s = orbitLayout(lanes, t - dt, false, splitT - dt).find(p => p.id === lane.id)
  return s ? { x: s.x, y: s.y, split: s.split } : { x: 0, y: 0, split: 0 }
}

const TRAIL = 6

function planetMarks(lane, s, lanes, t, th, o, st = t) {
  const c = lane.hue ?? roleTint(th, lane.role)
  const C = VIEW / 2
  const a = clamp01(s.split * 1.6)
  if (a <= 0.003) return ''
  const out = []
  const title = `<title>${esc(lane.role.toUpperCase())} · ${esc(lane.label ?? lane.id)} · ${esc(lane.state ?? 'idle')}</title>`
  if (s.parked) {
    const r = PLANET
    out.push(`<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(r)}" fill="none" stroke="${th.bad}" stroke-width="1.3"/>`,
      `<line x1="${n(C + s.x - r * 0.6)}" y1="${n(C + s.y - r * 0.6)}" x2="${n(C + s.x + r * 0.6)}" y2="${n(C + s.y + r * 0.6)}" stroke="${th.bad}" stroke-width="1.3"/>`)
    return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="failed" opacity="${n2(a)}">${title}${out.join('')}</g>`
  }
  if (lane.away) {
    // A dot that is out working leaves an empty socket on its track.
    out.push(`<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(PLANET)}" fill="none" stroke="${c}" stroke-width="1.3" stroke-dasharray="2 2.4" stroke-opacity="0.8"/>`)
    return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="away" opacity="${n2(a)}">${title}${out.join('')}</g>`
  }
  if (!o.reduce && !o.paused) {
    // The tail spans more time on a fast lane (kf: dt grows with sqrt of angular speed), so fast reads fast.
    const stretch = Math.sqrt(angularSpeed(lane.role) / angularSpeed('fast'))
    for (let k = TRAIL; k >= 1; k--) {
      const p = trailPoint(lane, lanes, t, k * 0.06 * stretch, st)
      out.push(`<circle cx="${n(C + p.x)}" cy="${n(C + p.y)}" r="${n(Math.max(1.1, PLANET * (1 - k * 0.12)))}" fill="${c}" fill-opacity="${n2((0.42 - k * 0.06) * clamp01(p.split * 1.6))}"/>`)
    }
  }
  const busy = lane.state === 'thinking'
  if (busy) {
    const pulse = o.reduce ? 0.5 : 0.5 + 0.5 * Math.sin(st * 6)
    out.push(`<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(PLANET * (1.9 + 0.35 * pulse))}" fill="${c}" fill-opacity="${n2(0.16 + 0.12 * pulse)}"/>`)
  }
  if (lane.pulseAt != null && st >= lane.pulseAt && st < lane.pulseAt + 0.9) {
    // A write: one ring rings out from the planet.
    const ph = (st - lane.pulseAt) / 0.9
    out.push(`<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(PLANET * (1.2 + 2.2 * ph))}" fill="none" stroke="${c}" stroke-width="1.2" stroke-opacity="${n2(0.8 * (1 - ph))}"/>`)
  }
  const r = PLANET * (busy ? 1.1 : 1)
  out.push(`<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(r)}" fill="${c}" stroke="${th.bg}" stroke-width="0.9"/>`,
    `<circle cx="${n(C + s.x - r * 0.3)}" cy="${n(C + s.y - r * 0.3)}" r="${n(r * 0.33)}" fill="#ffffff" fill-opacity="0.45"/>`)
  return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="${esc(lane.state ?? 'idle')}" opacity="${n2(a)}">${title}${out.join('')}</g>`
}

/** The dashed ring per role in use, fading in as its first lane springs out. */
function tracks(lanes, layout, th) {
  const C = VIEW / 2
  const roles = [...new Set(lanes.map(l => l.role))]
  return roles.map(role => {
    const split = Math.max(...layout.filter(p => p.role === role).map(p => Math.min(1, p.split)))
    if (split <= 0.003) return ''
    return `<circle class="lk-track" data-ring="${role}" cx="${C}" cy="${C}" r="${n(orbitRadius(role) * split)}" fill="none" stroke="${roleTint(th, role)}" stroke-width="1.1" stroke-dasharray="2 5" stroke-opacity="${n2(th.track * split)}"/>`
  }).join('')
}

/**
 * One LaneOrbit frame. Pure and deterministic given (view, t).
 * @param {{call?:{state?:string}, lanes:object[]}} view normalized view (see model.normalize)
 * @param {number} t seconds; drives the voice orb
 * @param {{theme?:string|object, size?:number, reduce?:boolean, orbitT?:number, paused?:boolean}} [o]
 *   `orbitT` freezes the planets (hover pause) while the orb keeps `t`.
 */
export function renderLaneOrbit(view, t, o = {}) {
  const th = theme(o.theme)
  const lanes = view?.lanes ?? []
  const ot = o.orbitT ?? t
  const size = o.size ?? 240
  const layout = orbitLayout(lanes, ot, o.reduce, t)
  const C = VIEW / 2
  const state = view?.call?.state ?? 'idle'
  const planets = lanes.map((l, i) => planetMarks(l, layout[i], lanes, ot, th, o, t)).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" class="lk-orbit" width="${size}" height="${size}" viewBox="0 0 ${VIEW} ${VIEW}" role="img" aria-label="voice ${esc(state)}, ${lanes.length} lanes">` +
    tracks(lanes, layout, th) +
    voiceOrbMarks(state, t, { cx: C, cy: C, size: ORB, theme: th, reduce: o.reduce }) +
    planets + '</svg>'
}
