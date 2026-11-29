/*! Jarvis orb vector drawing: the same orb as the WebGL scene, posed from the same frame object, drawn as SVG. It is
 *  what renders where there is no WebGL (node, tests, a locked-down browser), and it is pure: (frame, look) ->
 *  markup. The silhouette is the shader's own: the same simplex noise (./noise.js) displaces the rim of the
 *  rotated sphere. The fill approximates the fragment shader (gradient + iridescent bands + fresnel rim) with SVG
 *  gradients; it is not pixel-equal. Based on TheStack-ai/jarvis-orb (MIT, Copyright (c) 2026 thestack-ai, see ./LICENSE). */
import { n, n2 } from '../../math.js'
import { snoise } from './noise.js'
import { AMBIENT, ORIGINAL, ambientAt, burstAt, colorsOf, drawnOf, glowOf } from './mood.js'

export const HALF_VIEW = 1.8
export const ORB_R = 0.75
const RIM_STEPS = 96

// The shader writes its sums straight to the screen (no output colour pass), with colours given as sRGB hex that
// three converts to linear. So a displayed byte is the linear value: convert inputs, never re-encode outputs.
const lin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
const enc = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
// three's ACESFilmicToneMapping, fitted (Narkowicz), at the original's exposure 0.7.
const aces = v => { const x = v * 0.7 / 0.6; return Math.max(0, Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14))) }
let raw = true
const toLin = rgb => (raw ? rgb : rgb.map(lin))
const out3 = rgb => (raw ? rgb : rgb.map(v => enc(aces(v))))
const byte = v => Math.round(Math.max(0, Math.min(1, v)) * 255)
const css = rgb => '#' + rgb.map(v => byte(v).toString(16).padStart(2, '0')).join('')

/** Object-space point -> after the mesh's rotation (three's default XYZ Euler: v' = Rx * Ry * v, no z). */
function rot(v, ax, ay) {
  let [x, y, z] = v
  const x1 = x * Math.cos(ay) + z * Math.sin(ay)
  const z1 = -x * Math.sin(ay) + z * Math.cos(ay)
  x = x1
  z = z1
  const y2 = y * Math.cos(ax) - z * Math.sin(ax)
  const z2 = y * Math.sin(ax) + z * Math.cos(ax)
  return [x, y2, z2]
}
/** The inverse: a view-space direction back into object space. */
function unrot(v, ax, ay) {
  let [x, y, z] = v
  const y1 = y * Math.cos(-ax) - z * Math.sin(-ax)
  const z1 = y * Math.sin(-ax) + z * Math.cos(-ax)
  y = y1
  z = z1
  return [x * Math.cos(-ay) + z * Math.sin(-ay), y, -x * Math.sin(-ay) + z * Math.cos(-ay)]
}

/** The displaced rim of a sphere of radius r at (ox, oy) in world units, as an SVG path in frame units. */
function rimPath(r, disp, scale, t, ax, ay, map, ox = 0, oy = 0) {
  let d = ''
  for (let i = 0; i <= RIM_STEPS; i++) {
    const a = (i / RIM_STEPS) * Math.PI * 2
    const dir = [Math.cos(a), Math.sin(a), 0]
    const o = unrot(dir, ax, ay).map(v => v * r)
    const k = snoise(o[0] * ORIGINAL.noise.freq + t * ORIGINAL.noise.speed, o[1] * ORIGINAL.noise.freq + t * ORIGINAL.noise.speed, o[2] * ORIGINAL.noise.freq + t * ORIGINAL.noise.speed)
    const rr = (r + k * disp) * scale
    const [x, y] = map(ox + dir[0] * rr, oy + dir[1] * rr)
    d += `${i ? 'L' : 'M'}${n(x)} ${n(y)}`
  }
  return d + 'Z'
}

/** The fragment shader's colour at an object-space point (its own normal; the shader's fresnel mixes object-space
 *  normals with the world camera, which is what lights the bands as the mesh turns), as displayed RGB. */
function shade(p, f, col, look) {
  const len = Math.hypot(p[0], p[1], p[2]) || 1
  const nrm = p.map(v => v / len)
  const vd = [-p[0], -p[1], 3 - p[2]]
  const vl = Math.hypot(vd[0], vd[1], vd[2])
  const fresnel = Math.pow(1 - Math.max((vd[0] * nrm[0] + vd[1] * nrm[1] + vd[2] * nrm[2]) / vl, 0), 2)
  const gradient = (p[1] + 1) * 0.5
  const c1 = toLin(col.color1)
  const c2 = toLin(col.color2)
  const al = toLin(col.alert)
  let base = c1.map((v, i) => v + (c2[i] - v) * gradient)
  base = base.map((v, i) => v + (al[i] - v) * f.alertMix)
  const phase = (p[1] * 4 + p[0] * look.iriX) * look.iriFreq + f.t * ORIGINAL.iri.speed
  const ib = fresnel * look.iriFresnel + look.iriBase
  const g = toLin(col.glow).map(v => v * fresnel * glowOf(f, look))
  const calm = 1 - f.alertMix * look.alertCalm
  return out3([base[0] + (g[0] + Math.sin(phase) * ib) * calm, base[1] + (g[1] + Math.sin(phase + 2.094) * ib) * calm, base[2] + (g[2] + Math.sin(phase + 4.189) * ib) * calm])
}

/**
 * The orb as SVG marks centred at (cx, cy), `L` user units across (the square a WebGL frame would fill).
 * @param {object} f frame object from mood.js frameOf
 * @param {object} look mood.js LOOKS entry
 * @param {{cx:number, cy:number, L:number, id:string}} o
 */
export function vectorMarks(f, look, o) {
  const { cx, cy, L, id } = o
  raw = look.pipeline === 'raw'
  const k = L / 2 / (o.half ?? HALF_VIEW)
  const map = (x, y) => [cx + x * k, cy - y * k]
  const col = colorsOf(f, look)
  const glow = toLin(col.glow)
  const out = []
  const drawn = drawnOf(f, look)
  const disp = drawn.displacement
  const size = drawn.scale / f.scale
  // Bloom: a soft halo, as strong as the bloom pass is.
  const bloomA = Math.min(0.9, f.bloom * look.bloom * 1.6)
  // Bands: sample the shader along the iridescence gradient (object x * 3 + y * 4), seen through the mesh's spin.
  const dirObj = [3 / 5, 4 / 5, 0]
  const dv = rot(dirObj, f.rotX, f.rotY)
  const len = Math.hypot(dv[0], dv[1]) || 1
  const ux = dv[0] / len
  const uy = dv[1] / len
  const R = ORB_R * f.scale * size
  const stops = []
  for (let i = 0; i <= 12; i++) {
    const s = -1 + (i / 12) * 2
    const view = [ux * s * R / f.scale, uy * s * R / f.scale, Math.sqrt(Math.max(0, 1 - s * s)) * ORB_R]
    const p = unrot(view, f.rotX, f.rotY)
    stops.push(`<stop offset="${n2(i / 12)}" stop-color="${css(shade(p, f, col, look))}"/>`)
  }
  const [x1, y1] = map(-ux * R, -uy * R)
  const [x2, y2] = map(ux * R, uy * R)
  out.push(`<defs>` +
    `<linearGradient id="${id}b" gradientUnits="userSpaceOnUse" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}">${stops.join('')}</linearGradient>` +
    `<radialGradient id="${id}r" gradientUnits="userSpaceOnUse" cx="${n(cx)}" cy="${n(cy)}" r="${n(R * k * 1.12)}"><stop offset="0.55" stop-color="${css(glow)}" stop-opacity="0"/><stop offset="1" stop-color="${css(glow)}" stop-opacity="${n2(Math.min(1, glowOf(f, look) * 0.9))}"/></radialGradient>` +
    `<radialGradient id="${id}h" gradientUnits="userSpaceOnUse" cx="${n(cx)}" cy="${n(cy)}" r="${n(R * k * 1.7)}"><stop offset="0.45" stop-color="${css(glow)}" stop-opacity="${n2(bloomA * 0.5)}"/><stop offset="1" stop-color="${css(glow)}" stop-opacity="0"/></radialGradient>` +
    `</defs>`)
  out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(R * k * 1.7)}" fill="url(#${id}h)"/>`)
  // Motes behind and in front are drawn together: they are faint and tiny either way.
  const mote = css(glow)
  for (let i = 0; i < AMBIENT.length; i++) {
    const [x, y, z] = ambientAt(i, f.t)
    const [sx, sy] = map(x * (CAM / (CAM - z)), y * (CAM / (CAM - z)))
    out.push(`<circle cx="${n(sx)}" cy="${n(sy)}" r="${n2(Math.max(0.35, look.dust * k * 0.9))}" fill="${mote}" fill-opacity="${n2(look.dustOpacity)}"/>`)
  }
  const rim = rimPath(ORB_R, disp, drawn.scale, f.t, f.rotX, f.rotY, map)
  out.push(`<path d="${rim}" fill="url(#${id}b)" fill-opacity="${n2(look.alpha)}"/>`, `<path d="${rim}" fill="url(#${id}r)"/>`)
  for (const s of f.subs) {
    const p = rimPath(0.2, 0.06, s.s, f.t, f.rotX, f.rotY, map, s.x, s.y)
    out.push(`<path d="${p}" fill="url(#${id}b)" fill-opacity="${n2(look.alpha)}"/>`)
  }
  // Lane planets: the original's sub-orbs (mood.js subOrbOf), each with its own colours, and their mote wakes.
  ;(o.subs ?? []).forEach((s, i) => {
    for (const q of s.wake) {
      if (q.a < 0.01) continue
      const [wx, wy] = map(q.x, q.y)
      out.push(`<circle cx="${n(wx)}" cy="${n(wy)}" r="${n2(Math.max(0.4, look.dust * k * 0.9 * (0.6 + q.size)))}" fill="${css(toLin(s.glowColor))}" fill-opacity="${n2(Math.min(1, q.a))}"/>`)
    }
    if (s.s <= 1e-4 || s.alpha <= 0.003) return
    const [sx, sy] = map(s.x, s.y)
    const sr = 0.2 * s.s * k
    const sf = { ...f, t: f.t + s.phase, alertMix: s.alertMix, glow: s.glow }
    const sc = { color1: s.color1, color2: s.color2, glow: s.glowColor, alert: s.alert }
    const mid = shade([0, 0, 0.2], sf, sc, look)
    const top = shade([0, 0.2, 0], sf, sc, look)
    out.push(`<defs><radialGradient id="${id}s${i}" gradientUnits="userSpaceOnUse" cx="${n(sx)}" cy="${n(sy - sr * 0.2)}" r="${n(sr * 1.15)}"><stop offset="0.3" stop-color="${css(mid)}"/><stop offset="1" stop-color="${css(top)}"/></radialGradient></defs>`,
      `<path d="${rimPath(0.2, s.displacement, s.s, f.t + s.phase, 0, 0, map, s.x, s.y)}" fill="url(#${id}s${i})" fill-opacity="${n2(look.alpha * s.alpha)}"/>`)
  })
  const pc = css(toLin([0x80 / 255, 0xe0 / 255, 1]))
  for (const [x, y, z, a] of burstAt(f.burst)) {
    if (a < 0.02) continue
    const [sx, sy] = map(x * (CAM / (CAM - z)), y * (CAM / (CAM - z)))
    out.push(`<circle cx="${n(sx)}" cy="${n(sy)}" r="${n2(Math.max(0.5, look.burst * k * 0.6))}" fill="${pc}" fill-opacity="${n2(a)}"/>`)
  }
  return out.join('')
}
const CAM = 3
