// ice-orb: local module copy (vendored until the standalone ice-orb package is published; then this
// file is replaced by `import ... from 'ice-orb'` and nothing else changes).
//
// The ice sphere from the voice-lanes canvas film: an ice-white glass sphere (radial
// #FFFFFF -> #D6E6FF -> #7FA3D6, highlight at 0.4 / 0.36), a soft halo and an inner bloom, nine drifting
// navy specks, a slow breath, and thin listen rings while the caller speaks. Its inputs are continuous
// envelopes (listen 0..1, talk 0..1), not discrete modes: that is this orb's ethos and the adapter keeps it.
// Pure: iceOrbSvg(cx, cy, r, input) -> SVG markup string, deterministic for the same input.

export const CORE = Object.freeze(['#ffffff', '#d6e6ff', '#7fa3d6'])

/** The film's drawings differ only in these numbers. `canvas` = the docked call-panel orb. */
export const LOOKS = Object.freeze({
  canvas: { haloK: 3.4, haloA: 0.55, bloomK: 1.9, bloomA: 0.6, glowMid: 0.32, rings: 2, ring: '#cfe0ff', ringGrow: 0.9, ringA: 0.7 },
  hero: { haloK: 3.2, haloA: 0.5, bloomK: 1.8, bloomA: 0.55, glowMid: 0.3, rings: 3, ring: '#e08a5e', ringGrow: 1.1, ringA: 0.8 }
})

/** Themeable colours (the sphere itself is fixed ice-white glass in every theme). */
export const ICE_THEME = Object.freeze({ halo: '#9fc6ff', haloK: 1, bloom: '#f2f7ff', bloomK: 1, speck: '#0a2a3a', ring: null, rim: null, rimA: 0, shadow: null, shadowA: 0 })

/** The film's integer hash (u32 maths), 0..1. */
export function hash(i) {
  let x = (Math.imul(i >>> 0, 2654435761) ^ 0x9e3779b9) >>> 0
  x = (x ^ (x >>> 15)) >>> 0
  x = Math.imul(x, 2246822519) >>> 0
  x = (x ^ (x >>> 13)) >>> 0
  return (x % 10000) / 10000
}

/** Breathing radius factor: slow breath plus a flutter while the voice talks. */
export const breath = (t, talk = 0) => 1 + 0.03 * Math.sin(t * 2.1) + 0.08 * talk * Math.abs(Math.sin(t * 17))

const f = v => (Math.round(v * 10) / 10).toFixed(1)
const f2 = v => (Math.round(v * 100) / 100).toFixed(2)

function glow(cx, cy, r, c, o, id, mid) {
  if (o <= 0.003) return ''
  return `<defs><radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${c}" stop-opacity="0.85"/><stop offset="0.35" stop-color="${c}" stop-opacity="${mid}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>` +
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(Math.max(0.01, r))}" fill="url(#${id})" opacity="${f2(o)}"/>`
}

/**
 * One ice orb.
 * @param {number} cx @param {number} cy @param {number} r token radius
 * @param {{t:number, listen?:number, talk?:number, o?:number, look?:object, theme?:object, id?:string}} i
 */
export function iceOrbSvg(cx, cy, r, i) {
  const o = i.o ?? 1
  if (o <= 0.003) return ''
  const t = i.t
  const l = i.look ?? LOOKS.canvas
  const th = { ...ICE_THEME, ...(i.theme ?? {}) }
  const id = i.id ?? 'ice'
  const rr = r * breath(t, i.talk ?? 0)
  const v = [glow(cx, cy, rr * l.haloK, th.halo, l.haloA * th.haloK * o, `${id}g0`, l.glowMid), glow(cx, cy, rr * l.bloomK, th.bloom, l.bloomA * th.bloomK * o, `${id}g1`, l.glowMid)]
  if (th.shadowA > 0) {
    v.push(`<defs><radialGradient id="${id}sh" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${th.shadow}" stop-opacity="1"/><stop offset="0.6" stop-color="${th.shadow}" stop-opacity="0.35"/><stop offset="1" stop-color="${th.shadow}" stop-opacity="0"/></radialGradient></defs>` +
      `<ellipse cx="${f(cx)}" cy="${f(cy + rr * 0.16)}" rx="${f(rr * 1.22)}" ry="${f(rr * 1.18)}" fill="url(#${id}sh)" opacity="${f2(th.shadowA * o)}"/>`)
  }
  v.push(`<defs><radialGradient id="${id}core" cx="0.4" cy="0.36" r="0.7"><stop offset="0" stop-color="${CORE[0]}"/><stop offset="0.55" stop-color="${CORE[1]}"/><stop offset="1" stop-color="${CORE[2]}"/></radialGradient></defs>` +
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(Math.max(0.01, rr))}" fill="url(#${id}core)" opacity="${f2(o)}"/>`)
  if (th.rimA > 0) v.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(Math.max(0.01, rr - 0.5))}" fill="none" stroke="${th.rim}" stroke-width="1" opacity="${f2(th.rimA * o)}"/>`)
  for (let k = 0; k < 9; k++) {
    const a = t * (0.9 + 0.13 * k) + k * 0.7
    const rad = rr * (0.32 + 0.38 * hash(k))
    v.push(`<circle cx="${f(cx + rad * Math.cos(a))}" cy="${f(cy + rad * Math.sin(a) * 0.8)}" r="${f(Math.max(0.01, rr * 0.06))}" fill="${th.speck}" opacity="${f2(0.22 * o)}"/>`)
  }
  const listen = i.listen ?? 0
  if (listen > 0.01) {
    for (let j = 0; j < l.rings; j++) {
      const ph = (((t * 0.9 + j / l.rings) % 1) + 1) % 1
      v.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(Math.max(0.01, rr * (1.15 + l.ringGrow * ph)))}" fill="none" stroke="${th.ring ?? l.ring}" stroke-width="2.5" opacity="${f2(listen * (1 - ph) * l.ringA * o)}"/>`)
    }
  }
  return v.join('')
}
