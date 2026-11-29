/*! Jarvis orb vector drawing: the same orb as the WebGL scene (the original's seeded geometry, posed from the same
 *  frame object), projected by hand into SVG. It is what renders where there is no WebGL (node, tests, a
 *  locked-down browser), and it is pure: (frame, palette) -> markup. Based on jarvis-ai-orb-web-animation
 *  (MIT, Copyright (c) 2026 cyber1443, see ./LICENSE). It approximates the shaders; it is not pixel-equal. */
import { n, n2 } from '../../math.js'
import { dashedRing, filamentField, filamentPositions, flatRingConfigs, packetField, particleField, ringConfigs } from './geometry.js'
import { SIZE_PRESETS } from './mood.js'

const CAM_Z = 4.1
const HALF_FOV = Math.tan((35 / 2) * (Math.PI / 180))
const css = h => '#' + (h >>> 0).toString(16).padStart(6, '0')

/** Euler XYZ (three.js default order): v' = Rx(a) * Ry(b) * Rz(c) * v. */
function rotate(v, a, b, c) {
  let [x, y, z] = v
  let t = x * Math.cos(c) - y * Math.sin(c)
  y = x * Math.sin(c) + y * Math.cos(c)
  x = t
  t = x * Math.cos(b) + z * Math.sin(b)
  z = -x * Math.sin(b) + z * Math.cos(b)
  x = t
  t = y * Math.cos(a) - z * Math.sin(a)
  z = y * Math.sin(a) + z * Math.cos(a)
  return [x, t, z]
}

const cache = new Map()
function geometry(presetName) {
  if (!cache.has(presetName)) {
    const p = SIZE_PRESETS[presetName]
    cache.set(presetName, {
      p,
      compact: p.px <= 120,
      dust: particleField(p.particleCount, 1.05),
      packets: packetField(Math.max(34, Math.round(p.particleCount * 0.11))),
      fil: filamentField(p.filamentCount),
      rings: ringConfigs(p.px <= 120).map(c => ({ c, v: dashedRing(c.radius, p.ringSegments, c.seed) }))
    })
  }
  return cache.get(presetName)
}

/**
 * The orb as SVG marks centred at (cx, cy), `L` user units across (the square a WebGL frame would fill).
 * @param {object} f frame object from mood.js frameOf
 * @param {{core:number, primary:number, secondary:number, tertiary:number}} palette
 * @param {{cx:number, cy:number, L:number, presetName:string, id:string}} o
 */
export function vectorMarks(f, palette, o) {
  const { p, compact, dust, packets, fil, rings } = geometry(o.presetName)
  const { cx, cy, L } = o
  const { t, rs, ps, pulse, energy, breath } = f
  const rootScale = p.sceneScale * (1 + breath * (compact ? 0.024 : 0.034))
  const rootRot = [Math.sin(t * 0.32) * 0.055, rs * 0.72, 0]
  const proj = (v, extraScale = 1) => {
    // v is already in root space; root rotation and scale, then the perspective camera.
    const w = rotate(v, rootRot[0], rootRot[1], rootRot[2])
    const x = w[0] * rootScale * extraScale
    const y = w[1] * rootScale * extraScale
    const z = w[2] * rootScale * extraScale
    const d = CAM_Z - z
    const k = 1 / (d * HALF_FOV)
    return { x: cx + x * k * (L / 2), y: cy - y * k * (L / 2), d }
  }
  const out = []
  const P = css(palette.primary)
  const S = css(palette.secondary)
  const T = css(palette.tertiary)
  const C = css(palette.core)
  const id = o.id
  // Halo and core: radial gradients, sized as the sprite and the icosahedron are.
  const haloR = ((compact ? 1.75 : 2.6) + f.bloom * (compact ? 0.32 : 0.72) + pulse * (compact ? 0.16 : 0.42) + (0.5 + breath * 0.5) * (compact ? 0.12 : 0.3)) / 2 * rootScale
  const haloA = (compact ? 0.12 : 0.28) + f.bloom * (compact ? 0.08 : 0.22) + pulse * (compact ? 0.04 : 0.12) + (0.5 + breath * 0.5) * (compact ? 0.028 : 0.065)
  const k0 = 1 / (CAM_Z * HALF_FOV) * (L / 2)
  const coreR = 0.3 * (f.coreScale + pulse * 0.08) * rootScale * k0
  out.push(
    `<defs><radialGradient id="${id}h"><stop offset="0" stop-color="#ffffff" stop-opacity="0.92"/><stop offset="0.18" stop-color="${P}" stop-opacity="0.62"/><stop offset="0.48" stop-color="${P}" stop-opacity="0.18"/><stop offset="1" stop-color="${P}" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="${id}c"><stop offset="0" stop-color="${C}" stop-opacity="0.95"/><stop offset="0.55" stop-color="${P}" stop-opacity="0.45"/><stop offset="1" stop-color="${P}" stop-opacity="0.05"/></radialGradient>` +
      `<radialGradient id="${id}p"><stop offset="0" stop-color="${P}" stop-opacity="1"/><stop offset="1" stop-color="${P}" stop-opacity="0"/></radialGradient></defs>`,
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(haloR * k0)}" fill="url(#${id}h)" fill-opacity="${n2(Math.min(1, haloA * 1.6))}"/>`
  )
  // Orbit rings (the dashed thin ones and the faint flat bands), each in its own tilted, spinning plane.
  const ringScale = f.ringSpread + pulse * 0.035 + breath * (compact ? 0.008 : 0.016)
  const path = (verts, tilt, spin) => {
    let d = ''
    for (let i = 0; i < verts.length; i += 6) {
      const a = proj(rotate([verts[i], verts[i + 1], verts[i + 2]], tilt[0], tilt[1], spin), ringScale)
      const b = proj(rotate([verts[i + 3], verts[i + 4], verts[i + 5]], tilt[0], tilt[1], spin), ringScale)
      d += `M${n(a.x)} ${n(a.y)}L${n(b.x)} ${n(b.y)}`
    }
    return d
  }
  for (const r of rings) {
    const op = r.c.opacity * (0.92 + f.bloom * 0.48 + pulse * 0.42)
    out.push(`<path d="${path(r.v, [r.c.tiltX, r.c.tiltY], r.c.speed * rs)}" fill="none" stroke="${S}" stroke-width="${n2(L * 0.0045)}" stroke-opacity="${n2(Math.min(1, op))}" stroke-linecap="round"/>`)
  }
  for (const c of flatRingConfigs(compact)) {
    let d = ''
    const steps = 48
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2
      const q = proj(rotate([Math.cos(a) * c.radius, Math.sin(a) * c.radius, 0], c.tiltX, c.tiltY, c.speed * rs), ringScale)
      d += `${i ? 'L' : 'M'}${n(q.x)} ${n(q.y)}`
    }
    out.push(`<path d="${d}" fill="none" stroke="${P}" stroke-width="${n2(Math.max(0.5, c.radial * k0 * rootScale * ringScale))}" stroke-opacity="${n2(Math.min(1, c.opacity * (1 + f.bloom * 0.6 + pulse * 0.5) * 1.6))}"/>`)
  }
  // Filaments.
  const fp = filamentPositions(fil, ps, f.shellRadius + pulse * 0.025, pulse)
  let fd = ''
  for (let i = 0; i < fp.length; i += 6) {
    const a = proj(rotate([fp[i], fp[i + 1], fp[i + 2]], 0, 0.09 * t + rs * 0.05, 0))
    const b = proj(rotate([fp[i + 3], fp[i + 4], fp[i + 5]], 0, 0.09 * t + rs * 0.05, 0))
    fd += `M${n(a.x)} ${n(a.y)}L${n(b.x)} ${n(b.y)}`
  }
  const filOp = ((compact ? 0.035 : 0.07) + f.filamentOpacity * (compact ? 0.14 : 0.28) + pulse * (compact ? 0.025 : 0.06)) * Math.min(1, energy)
  out.push(`<path d="${fd}" fill="none" stroke="${P}" stroke-width="${n2(L * 0.0025)}" stroke-opacity="${n2(Math.min(1, filOp * 1.8))}"/>`)
  // Core.
  out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(coreR)}" fill="url(#${id}c)"/>`, `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(0.095 * rootScale * k0 * (f.coreScale + pulse * 0.08))}" fill="${C}" fill-opacity="${n2(Math.min(1, (compact ? 0.34 : 0.46) + f.bloom * 0.2 + pulse * 0.18) * 1.4)}"/>`)
  // Dust shell and data packets, depth sorted lightly by drawing the far half first.
  const dots = []
  const pointScale = compact ? 1.55 : 3.65
  for (let i = 0; i < dust.seeds.length; i++) {
    const s = dust.seeds[i]
    const wob = 1 + Math.sin(ps * (0.22 + s * 0.24) + s * 31.0) * 0.025 * energy + pulse * 0.035
    const v = rotate([dust.positions[i * 3] * wob, dust.positions[i * 3 + 1] * wob, dust.positions[i * 3 + 2] * wob], 0, -(0.13 * t + rs * 0.08), 0)
    const q = proj(v)
    const tw = 0.5 + 0.5 * Math.sin(ps * (1.3 + s * 2.2) + s * 64.0)
    const a = (0.24 + tw * 0.82) * (0.58 + energy * 0.34 + pulse * 0.32)
    const dia = (pointScale / p.px) * L * (1.08 + tw * 1.38 + pulse * 0.48) * (3.0 / Math.max(0.7, q.d))
    dots.push({ x: q.x, y: q.y, r: Math.max(0.25, dia / 2), a: Math.min(1, a), d: q.d, c: tw > 0.5 ? T : P })
  }
  for (let i = 0; i < packets.seeds.length; i++) {
    const s = packets.seeds[i]
    const phase = (ps * (0.17 + s * 0.15) + s * 1.73) % 1
    const travel = packets.directions[i] > 0 ? phase : 1 - phase
    const radius = 0.14 + (1.2 + pulse * 0.04 - 0.14) * travel
    const dir = [packets.positions[i * 3], packets.positions[i * 3 + 1], packets.positions[i * 3 + 2]]
    const ang = ps * (0.07 + s * 0.08) + travel * 0.34
    const rx = dir[0] * Math.cos(ang) - dir[2] * Math.sin(ang)
    const rz = dir[0] * Math.sin(ang) + dir[2] * Math.cos(ang)
    const v = rotate([rx * radius, dir[1] * radius, rz * radius], Math.sin(t * 0.26) * 0.07, 0.16 * t + rs * 0.1, 0)
    const q = proj(v)
    const sm = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
    const head = sm(0, 0.14, phase) * (1 - sm(0.84, 1, phase))
    const boost = 1 - sm(0, 0.42, Math.abs(travel - 0.5))
    const a = head * (0.46 + boost * 0.24) * (0.74 + energy * 0.28 + pulse * 0.34)
    if (a < 0.02) continue
    const dia = ((compact ? 1.9 : 4.3) / p.px) * L * (1 + boost * 0.7 + pulse * 0.36) * (3.0 / Math.max(0.72, q.d))
    dots.push({ x: q.x, y: q.y, r: Math.max(0.3, dia / 2), a: Math.min(1, a * 1.3), d: q.d, c: C })
  }
  dots.sort((u, v) => v.d - u.d)
  out.push(dots.map(d => `<circle cx="${n(d.x)}" cy="${n(d.y)}" r="${n2(d.r)}" fill="${d.c}" fill-opacity="${n2(d.a)}"/>`).join(''))
  return out.join('')
}
