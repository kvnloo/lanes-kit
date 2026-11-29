/*! 3D simplex noise, a line-for-line JS copy of the GLSL `snoise` in TheStack-ai/jarvis-orb orb/src/orb.js
 *  (itself Ashima Arts / Stefan Gustavson's webgl-noise, MIT). MIT, Copyright (c) 2026 thestack-ai, see ./LICENSE.
 *  The vector build and the tests use it to find the same silhouette the vertex shader displaces. */

const mod289 = x => x - Math.floor(x * (1 / 289)) * 289
const permute = x => mod289((x * 34 + 1) * x)
const taylorInvSqrt = r => 1.79284291400159 - 0.85373472095314 * r

/** snoise(vec3) in [-1, 1], as the shader computes it (float maths aside). */
export function snoise(vx, vy, vz) {
  const C0 = 1 / 6
  const C1 = 1 / 3
  // First corner
  const s = (vx + vy + vz) * C1
  let ix = Math.floor(vx + s)
  let iy = Math.floor(vy + s)
  let iz = Math.floor(vz + s)
  const t = (ix + iy + iz) * C0
  const x0x = vx - ix + t
  const x0y = vy - iy + t
  const x0z = vz - iz + t
  // Other corners: g = step(x0.yzx, x0.xyz); l = 1 - g; i1 = min(g, l.zxy); i2 = max(g, l.zxy)
  const gx = x0x >= x0y ? 1 : 0
  const gy = x0y >= x0z ? 1 : 0
  const gz = x0z >= x0x ? 1 : 0
  const lx = 1 - gx
  const ly = 1 - gy
  const lz = 1 - gz
  const i1x = Math.min(gx, lz)
  const i1y = Math.min(gy, lx)
  const i1z = Math.min(gz, ly)
  const i2x = Math.max(gx, lz)
  const i2y = Math.max(gy, lx)
  const i2z = Math.max(gz, ly)
  const x1x = x0x - i1x + C0
  const x1y = x0y - i1y + C0
  const x1z = x0z - i1z + C0
  const x2x = x0x - i2x + C1
  const x2y = x0y - i2y + C1
  const x2z = x0z - i2z + C1
  const x3x = x0x - 0.5
  const x3y = x0y - 0.5
  const x3z = x0z - 0.5
  // Permutations
  ix = mod289(ix)
  iy = mod289(iy)
  iz = mod289(iz)
  const pz = [iz, iz + i1z, iz + i2z, iz + 1].map(permute)
  const py = [iy, iy + i1y, iy + i2y, iy + 1].map((v, k) => permute(pz[k] + v))
  const p = [ix, ix + i1x, ix + i2x, ix + 1].map((v, k) => permute(py[k] + v))
  // Gradients: 7x7 points over a square, mapped onto an octahedron.
  // The constant as the GPU holds it (float32 rounds it just above 1/7). In doubles the decimal sits just below
  // 1/7, and floor(p / 49) / floor(j / 7) then land one cell off at exact multiples (gradients out of range).
  const n_ = Math.fround(0.142857142857)
  const nsx = n_ * 2 - 0 // D.wyz - D.xzx with D = (0, .5, 1, 2): ns = n_ * (2, .5, 1) - (0, 1, 0)
  const nsy = n_ * 0.5 - 1
  const nsz = n_ * 1 - 0
  const g = []
  for (let k = 0; k < 4; k++) {
    const j = p[k] - 49 * Math.floor(p[k] * nsz * nsz)
    const x_ = Math.floor(j * nsz)
    const y_ = Math.floor(j - 7 * x_)
    const x = x_ * nsx + nsy
    const y = y_ * nsx + nsy
    const h = 1 - Math.abs(x) - Math.abs(y)
    const sx = Math.floor(x) * 2 + 1
    const sy = Math.floor(y) * 2 + 1
    const sh = h <= 0 ? -1 : 0 // -step(h, 0)
    let gxk = x + sx * sh
    let gyk = y + sy * sh
    let gzk = h
    const norm = taylorInvSqrt(gxk * gxk + gyk * gyk + gzk * gzk)
    gxk *= norm
    gyk *= norm
    gzk *= norm
    g.push([gxk, gyk, gzk])
  }
  const xs = [[x0x, x0y, x0z], [x1x, x1y, x1z], [x2x, x2y, x2z], [x3x, x3y, x3z]]
  let sum = 0
  for (let k = 0; k < 4; k++) {
    const [a, b, c] = xs[k]
    let m = Math.max(0.6 - (a * a + b * b + c * c), 0)
    m *= m
    sum += m * m * (g[k][0] * a + g[k][1] * b + g[k][2] * c)
  }
  return 42 * sum
}
