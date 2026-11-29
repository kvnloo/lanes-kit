/*! Jarvis orb three.js scene, ported from TheStack-ai/jarvis-orb orb/src/orb.js (MIT, Copyright (c) 2026 thestack-ai,
 *  see ./LICENSE). The vertex shader (single-octave simplex displacement along the normal), the fragment shader
 *  (gradient + gentle fresnel glow + holographic iridescence + alert overlay), the sphere, the ambient motes,
 *  the sub-orbs, the event particles and the EffectComposer + UnrealBloomPass chain are the original's. Only the
 *  driver changed: the original runs a requestAnimationFrame loop with per-frame lerps and Math.random(); this
 *  scene is posed from a frame object (mood.js frameOf), so it can draw any instant on its own. Two uniforms are
 *  lifted out of constants (the iridescence strength and band frequency, the opacity) so the README-demo look can
 *  be expressed. The composer is the original's (RenderPass, then UnrealBloomPass to the screen, which is where
 *  its ACES tone mapping and sRGB encoding happen); the drawn frame (on black) is then read back and its light
 *  turned into coverage, so the orb composites over the lanes the way the original's transparent window
 *  composites over the desktop. */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { AMBIENT, ORIGINAL, SUB, ambientAt, burstAt, colorsOf, drawnOf, glowOf } from './mood.js'
import { HEAD_NOISE, MAX_LOBES, toObj } from './clay.js'

/** Half the frame's height in world units: wide enough for the motes (r <= 1.7) and the incoming burst. */
export const HALF_VIEW = 1.8
/** The original's camera: z = 3, fov 45. Same distance (same perspective on the orb); the fov widens to HALF_VIEW. */
const CAM_Z = 3
const fovOf = half => 2 * Math.atan(half / CAM_Z) * (180 / Math.PI)
/** Point sizes are in pixels per canvas height, so they shrink with a wider fov; this keeps the original's look. */
const pointK = fov => Math.tan((22.5 * Math.PI) / 180) / Math.tan((fov / 2) * (Math.PI / 180))
/** The most lanes a scene draws as sub-orbs, and the mote wake per lane. */
const MAX_PLANETS = 24
const MAX_WAKE = 16
/** The original's sphere radius. */
export const ORB_R = 0.75
/** The original's sphere has 128 segments; a clay lobe's head and neck need finer ones to bend smoothly. */
const MAIN_SEGMENTS = 192
/** Motes shed per birth / merge (clay.js motesAt). */
const SHED = 9

const vertexShader = `
  uniform float uTime;
  uniform float uDisplacement;
  uniform float uScale;
  // lanes-kit clay (clay.js): where this mesh sits in the main orb's noise field (sub-orbs born from it), its
  // stretch along an axis, and the lobes a birth or a retire puts on the main orb
  uniform vec3 uPosOff;
  uniform float uPosK;
  uniform vec4 uStretch;
  uniform int uLobeN;
  uniform vec4 uL0[${MAX_LOBES}];
  uniform vec4 uL1[${MAX_LOBES}];
  uniform vec4 uL2[${MAX_LOBES}];
  uniform vec4 uL3[${MAX_LOBES}];
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying float vDisplacement;

  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0))
      + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m*m, vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
  }

  void main() {
    // The original: single octave, displacement along the normal (posOff / posK are 0 / 1 on the main orb).
    vec3 P = uPosOff + position * uPosK;
    float noise = snoise(P * 1.8 + uTime * 0.3);
    vec3 pos = position + normal * noise * uDisplacement;
    vec3 nrm = normal;
    vec3 vp = P;
    float vd = noise;

    // Clay lobes (clay.js mainVertex is the same maths in JS): a recoil dent and a travelling ripple on the whole
    // surface; inside the cap a cosine bump that is remapped onto a head + neck surface of revolution.
    for (int i = 0; i < ${MAX_LOBES}; i++) {
      if (i >= uLobeN) break;
      vec3 d = uL0[i].xyz;
      float m = uL0[i].w;
      float c = clamp(dot(normal, d), -1.0, 1.0);
      float phi = acos(c);
      float rad = uL3[i].x * exp(-pow(phi / uL3[i].y, 2.0));
      float rx = phi - 2.6 * uL3[i].w;
      rad += uL3[i].z * cos(rx * 9.0) * exp(-rx * rx / 0.2);
      pos += normal * rad;
      float cap = uL2[i].x;
      if (m <= 0.0 || phi >= cap) continue;
      float u = phi / cap;
      vec3 perp = normal - d * c;
      float pl = length(perp);
      perp = pl > 1e-5 ? perp / pl : normalize(abs(d.x) < 0.9 ? vec3(0.0, d.z, -d.y) : vec3(-d.z, 0.0, d.x));
      float bc = pow(0.5 + 0.5 * cos(3.14159265 * u), 1.5);
      vec3 bump = pos + normal * uL2[i].z * bc;
      vec3 lob = bump;
      vec3 ln = normal;
      vec3 lp = vp;
      float ld = vd;
      float D = uL1[i].x;
      float rh = uL1[i].y;
      float rn = uL1[i].z;
      float e = uL1[i].w;
      float kN = uL2[i].y;
      if (kN > 0.0 && rh > 0.0) {
        float se = sqrt(e);
        float psin = 3.14159265 - asin(min(1.0, rn * se / rh));
        vec3 hp;
        vec3 hn;
        vec3 hpos;
        float hd = vd;
        if (u < 0.55) {
          float psi = (u / 0.55) * psin;
          vec3 hdir = d * cos(psi) + perp * sin(psi);
          vec3 C = d * D;
          vec3 hb = C + hdir * rh;
          float hnz = snoise(hb * 1.8 + uTime * 0.3) * (1.0 - smoothstep(0.7, 1.0, u / 0.55));
          vec3 q = hdir * (rh + hnz * uL2[i].w);
          float qa = dot(q, d);
          q = (q - d * qa) / se + d * qa * e;
          hp = C + q;
          float ha = dot(hdir, d);
          hn = normalize((hdir - d * ha) * se + d * (ha / e));
          hpos = hb;
          hd = hnz;
        } else {
          float v = (u - 0.55) / 0.45;
          float zA = D + rh * e * cos(psin);
          float zB = dot(pos, d);
          float rB = length(pos - d * zB);
          float pv = pow(v, 2.5);
          hp = d * mix(zA, zB, v) + perp * mix(rn, rB, pv);
          float dz = zB - zA;
          float dr = (rB - rn) * 2.5 * pow(v, 1.5);
          hn = normalize(d * dr - perp * dz);
          hpos = mix(hp, position, pv);
        }
        lob = mix(bump, hp, kN);
        ln = normalize(mix(normal, hn, kN));
        lp = mix(vp, hpos, kN);
        ld = mix(vd, hd, kN);
      }
      pos = mix(pos, lob, m);
      nrm = normalize(mix(nrm, ln, m));
      vp = mix(vp, lp, m);
      vd = mix(vd, ld, m);
    }

    // stretch along an axis, volume kept (a newborn's squash and stretch); identity on the main orb
    float al = dot(pos, uStretch.xyz);
    pos = (pos - uStretch.xyz * al) / sqrt(uStretch.w) + uStretch.xyz * al * uStretch.w;

    vNormal = nrm;
    vPosition = vp;
    vDisplacement = vd;
    vec3 newPosition = pos * uScale;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.0);
  }
`

const fragmentShader = `
  uniform float uTime;
  uniform vec3 uColor1;
  uniform vec3 uColor2;
  uniform vec3 uGlowColor;
  uniform float uGlowIntensity;
  uniform float uAlertMix;
  uniform vec3 uAlertColor;
  uniform float uIriBase;
  uniform float uIriFresnel;
  uniform float uIriFreq;
  uniform float uIriX;
  uniform float uAlertCalm;
  uniform float uAlpha;
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying float vDisplacement;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vPosition);
    // Gentle fresnel — not aggressive
    float fresnel = pow(1.0 - max(dot(viewDir, vNormal), 0.0), 2.0);

    // Smooth gradient
    float gradient = (vPosition.y + 1.0) * 0.5;
    vec3 baseColor = mix(uColor1, uColor2, gradient + vDisplacement * 0.15);

    // Alert overlay
    baseColor = mix(baseColor, uAlertColor, uAlertMix);

    // Subtle edge glow only
    vec3 glow = uGlowColor * fresnel * uGlowIntensity;

    // Holographic iridescence — shifts with position + viewing angle
    float iriBase = fresnel * uIriFresnel + uIriBase;
    float iriPhase = (vPosition.y * 4.0 + vPosition.x * uIriX) * uIriFreq + uTime * 0.6;
    vec3 iriColor = vec3(
      sin(iriPhase) * iriBase,
      sin(iriPhase + 2.094) * iriBase,
      sin(iriPhase + 4.189) * iriBase
    );

    // (a raw look calms the rim and bands under the alert so the red reads; 0 in orb.js)
    float calm = 1.0 - uAlertMix * uAlertCalm;
    vec3 finalColor = baseColor + (glow + iriColor) * calm;
    float alpha = uAlpha;

    gl_FragColor = vec4(finalColor, alpha);
  }
`

/**
 * Light -> coverage: the frame is drawn on black, so each pixel's brightest channel is how much of it is orb.
 * Unpremultiply by it, and the PNG composited over black gives back the frame exactly; over the lanes it reads
 * like the original's transparent window over the desktop. Integer maths only, so it is deterministic.
 */
export function lightToAlpha(d) {
  for (let i = 0; i < d.length; i += 4) {
    const a = Math.max(d[i], d[i + 1], d[i + 2])
    if (a === 0) { d[i + 3] = 0; continue }
    d[i] = Math.min(255, Math.round((d[i] * 255) / a))
    d[i + 1] = Math.min(255, Math.round((d[i + 1] * 255) / a))
    d[i + 2] = Math.min(255, Math.round((d[i + 2] * 255) / a))
    d[i + 3] = a
  }
  return d
}

/**
 * One scene at one output size. `draw(frame, look, planets)` poses it and returns the canvas.
 * @param {number} px output size in device pixels (square)
 * @param {number} [half] half the frame in world units (wider inside a lane orbit, where the lanes' sub-orbs fly)
 */
export function createJarvisScene(px, half = HALF_VIEW) {
  const FOV = fovOf(half)
  const POINT_K = pointK(FOV)
  const canvas = document.createElement('canvas')
  canvas.width = px
  canvas.height = px
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(px, px, false)
  renderer.setClearColor(0x000000, 0)
  // As in the original. The bloom pass draws to the screen last, through a MeshBasicMaterial copy, which is
  // where this tone mapping and the sRGB output encoding apply.
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.7
  const out = document.createElement('canvas')
  out.width = px
  out.height = px
  const ctx2d = out.getContext('2d', { willReadFrequently: true })

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)
  camera.position.z = CAM_Z

  const composer = new EffectComposer(renderer)
  composer.setPixelRatio(1)
  composer.setSize(px, px)
  composer.addPass(new RenderPass(scene, camera))
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(px, px), 0.12, 1.0, 0.8)
  composer.addPass(bloomPass)

  const makeUniforms = () => ({
    uTime: { value: 0 },
    uDisplacement: { value: 0.08 },
    uScale: { value: 1.0 },
    uColor1: { value: new THREE.Color(ORIGINAL.colors.color1) },
    uColor2: { value: new THREE.Color(ORIGINAL.colors.color2) },
    uGlowColor: { value: new THREE.Color(ORIGINAL.colors.glow) },
    uGlowIntensity: { value: 0.3 },
    uAlertMix: { value: 0.0 },
    uAlertColor: { value: new THREE.Color(ORIGINAL.colors.alert) },
    uIriBase: { value: 0.05 },
    uIriFresnel: { value: 0.3 },
    uIriFreq: { value: 1 },
    uIriX: { value: 3 },
    uAlertCalm: { value: 0 },
    uAlpha: { value: 0.9 },
    uPosOff: { value: new THREE.Vector3() },
    uPosK: { value: 1 },
    uStretch: { value: new THREE.Vector4(1, 0, 0, 1) },
    uLobeN: { value: 0 },
    uL0: { value: Array.from({ length: MAX_LOBES }, () => new THREE.Vector4()) },
    uL1: { value: Array.from({ length: MAX_LOBES }, () => new THREE.Vector4()) },
    uL2: { value: Array.from({ length: MAX_LOBES }, () => new THREE.Vector4()) },
    uL3: { value: Array.from({ length: MAX_LOBES }, () => new THREE.Vector4(0, 1, 0, 0)) }
  })
  const uniforms = makeUniforms()
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(ORB_R, MAIN_SEGMENTS, MAIN_SEGMENTS), new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true }))
  scene.add(mesh)

  // Ambient motes (seeded copies of the original's 30).
  const ambientPos = new Float32Array(AMBIENT.length * 3)
  const ambientGeo = new THREE.BufferGeometry()
  ambientGeo.setAttribute('position', new THREE.BufferAttribute(ambientPos, 3))
  const ambientMat = new THREE.PointsMaterial({ color: ORIGINAL.colors.glow, size: 0.01, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })
  scene.add(new THREE.Points(ambientGeo, ambientMat))

  // Sub-orbs for a dispatch.
  const subOrbs = []
  for (let i = 0; i < 3; i++) {
    const u = { ...makeUniforms(), uScale: { value: 0 }, uDisplacement: { value: 0.06 } }
    const sub = new THREE.Mesh(new THREE.SphereGeometry(0.2, 48, 48), new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: u, transparent: true }))
    sub.visible = false
    scene.add(sub)
    subOrbs.push(sub)
  }

  // Lane planets: more of the original's sub-orbs (its creation code: same geometry, same material, cloned
  // uniforms, uScale 0 until shown, uDisplacement 0.06), made on demand.
  const planetOrbs = []
  const planetOrb = i => {
    while (planetOrbs.length <= i) {
      const u = { ...makeUniforms(), uScale: { value: 0 }, uDisplacement: { value: SUB.displacement } }
      const m = new THREE.Mesh(new THREE.SphereGeometry(SUB.r, SUB.segments, SUB.segments), new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: u, transparent: true }))
      m.visible = false
      scene.add(m)
      planetOrbs.push(m)
    }
    return planetOrbs[i]
  }
  // Their wakes: the original's ambient motes (additive points in the glow colour), left behind along the orbit.
  const wakePos = new Float32Array(MAX_PLANETS * MAX_WAKE * 3)
  const wakeCol = new Float32Array(MAX_PLANETS * MAX_WAKE * 3)
  const wakeGeo = new THREE.BufferGeometry()
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wakePos, 3))
  wakeGeo.setAttribute('color', new THREE.BufferAttribute(wakeCol, 3))
  const wakeMat = new THREE.PointsMaterial({ size: 0.03, vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false })
  const wake = new THREE.Points(wakeGeo, wakeMat)
  wake.visible = false
  scene.add(wake)
  // Motes shed where a newborn's neck snaps (or where a retiring one touches back in).
  const shedPos = new Float32Array(MAX_PLANETS * SHED * 3)
  const shedCol = new Float32Array(MAX_PLANETS * SHED * 3)
  const shedGeo = new THREE.BufferGeometry()
  shedGeo.setAttribute('position', new THREE.BufferAttribute(shedPos, 3))
  shedGeo.setAttribute('color', new THREE.BufferAttribute(shedCol, 3))
  // soft round dots (a tiny radial falloff), so the shed reads as wet specks, not square pixels
  const dotPx = 32
  const dot = new Uint8Array(dotPx * dotPx * 4)
  for (let y = 0; y < dotPx; y++) for (let x = 0; x < dotPx; x++) {
    const r = Math.hypot(x + 0.5 - dotPx / 2, y + 0.5 - dotPx / 2) / (dotPx / 2)
    const a = Math.round(255 * Math.max(0, 1 - r) ** 1.6)
    dot.set([255, 255, 255, a], (y * dotPx + x) * 4)
  }
  const dotTex = new THREE.DataTexture(dot, dotPx, dotPx, THREE.RGBAFormat)
  dotTex.needsUpdate = true
  const shedMat = new THREE.PointsMaterial({ size: 0.05, map: dotTex, vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false })
  const shed = new THREE.Points(shedGeo, shedMat)
  shed.visible = false
  scene.add(shed)

  // Event particles (memory_save): per-particle fade through vertex colours (additive, so colour x alpha).
  const particlePos = new Float32Array(50 * 3)
  const particleCol = new Float32Array(50 * 3)
  const particleGeo = new THREE.BufferGeometry()
  particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3))
  particleGeo.setAttribute('color', new THREE.BufferAttribute(particleCol, 3))
  const particleMat = new THREE.PointsMaterial({ size: 0.05 * POINT_K, vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false })
  const particles = new THREE.Points(particleGeo, particleMat)
  scene.add(particles)
  const particleColor = new THREE.Color(0x80e0ff)

  const c = new THREE.Color()
  // `composer` looks give colours as sRGB hex, as orb.js does through THREE.Color (converted to linear, then tone
  // mapped and encoded on the way out). `raw` looks (the landing page's orb) put the numbers straight in the
  // shader and straight on the screen.
  let raw = false
  const setLinear = (u, rgb) => u.value.setRGB(rgb[0], rgb[1], rgb[2], raw ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace)

  function applyLook(u, f, look, col) {
    u.uTime.value = f.t
    setLinear(u.uColor1, col.color1)
    setLinear(u.uColor2, col.color2)
    setLinear(u.uGlowColor, col.glow)
    setLinear(u.uAlertColor, col.alert)
    u.uGlowIntensity.value = glowOf(f, look)
    u.uAlertMix.value = f.alertMix
    u.uIriBase.value = look.iriBase
    u.uIriFresnel.value = look.iriFresnel
    u.uIriFreq.value = look.iriFreq
    u.uIriX.value = look.iriX
    u.uAlertCalm.value = look.alertCalm
    u.uAlpha.value = look.alpha
  }

  const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
  /**
   * A lane's sub-orb (mood.js subOrbOf + clay.js clayPose) onto one of the original's sub-orb materials. While
   * `hand` is 1 it is still the main orb's own head: the same spot of the orb's noise field, the orb's colours,
   * displacement and spin; it eases into its lane's own look as it flies (0).
   */
  function applySub(m, p, f, look, col, mainDisp) {
    const u = m.material.uniforms
    const hand = p.field ? p.hand ?? 0 : 0
    const k = 1 - hand
    u.uTime.value = f.t + p.phase * k
    setLinear(u.uColor1, mix3(col.color1, p.color1, k))
    setLinear(u.uColor2, mix3(col.color2, p.color2, k))
    setLinear(u.uGlowColor, mix3(col.glow, p.glowColor, k))
    setLinear(u.uAlertColor, p.alert)
    const subGlow = ORIGINAL.idle.glow + (p.glow - ORIGINAL.idle.glow) * look.glowGain
    u.uGlowIntensity.value = subGlow + (glowOf(f, look) - subGlow) * hand
    u.uAlertMix.value = p.alertMix + (f.alertMix - p.alertMix) * hand
    const rot = p.field ? p.field.rot : { rotX: 0, rotY: 0 }
    m.rotation.set(rot.rotX * hand, rot.rotY * hand, 0)
    if (p.field) {
      const c = toObj(p.field.c, rot.rotX, rot.rotY)
      const rhObj = p.field.rh / p.field.scale
      u.uPosOff.value.set((c[0] / p.field.scale) * hand, (c[1] / p.field.scale) * hand, (c[2] / p.field.scale) * hand)
      u.uPosK.value = 1 + (rhObj / SUB.r - 1) * hand
    } else {
      u.uPosOff.value.set(0, 0, 0)
      u.uPosK.value = 1
    }
    const ax = toObj([p.axis?.[0] ?? 1, p.axis?.[1] ?? 0, 0], rot.rotX * hand, rot.rotY * hand)
    u.uStretch.value.set(ax[0], ax[1], ax[2], p.stretch ?? 1)
    u.uIriBase.value = look.iriBase
    u.uIriFresnel.value = look.iriFresnel
    u.uIriFreq.value = look.iriFreq
    u.uIriX.value = look.iriX
    u.uAlertCalm.value = look.alertCalm
    u.uAlpha.value = look.alpha * p.alpha
    u.uScale.value = p.s
    const headDisp = p.field ? (HEAD_NOISE * mainDisp * SUB.r) / (p.field.rh / p.field.scale) : p.displacement
    u.uDisplacement.value = p.displacement + (headDisp - p.displacement) * hand
  }

  /** The lobes clay.js puts on the main orb, into its uniforms. */
  function applyLobes(u, lobes) {
    const n = Math.min(MAX_LOBES, lobes.length)
    u.uLobeN.value = n
    for (let i = 0; i < n; i++) {
      const L = lobes[i]
      u.uL0.value[i].set(L.d[0], L.d[1], L.d[2], L.m)
      u.uL1.value[i].set(L.D, L.rh, L.rn, L.e)
      u.uL2.value[i].set(L.cap, L.kN, L.Ab, L.headDisp)
      u.uL3.value[i].set(L.dentA, L.dentCap, L.rippleA, L.rippleAge)
    }
  }

  /**
   * Pose the scene for `f` (mood.js frameOf) in `look` (mood.js LOOKS), with the lanes' sub-orbs `planets`
   * (adapter.js subOrbsOf), and return the canvas, drawn.
   */
  function draw(f, look, planets = [], lobes = []) {
    raw = look.pipeline === 'raw'
    renderer.toneMapping = raw ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
    renderer.outputColorSpace = raw ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace
    const col = colorsOf(f, look)
    applyLook(uniforms, f, look, col)
    const drawn = drawnOf(f, look)
    uniforms.uScale.value = drawn.scale
    uniforms.uDisplacement.value = drawn.displacement
    applyLobes(uniforms, lobes)
    mesh.rotation.y = f.rotY
    mesh.rotation.x = f.rotX
    bloomPass.strength = f.bloom * look.bloom

    for (let i = 0; i < AMBIENT.length; i++) ambientPos.set(ambientAt(i, f.t), i * 3)
    ambientGeo.attributes.position.needsUpdate = true
    ambientMat.size = look.dust * POINT_K
    ambientMat.opacity = look.dustOpacity
    setLinear({ value: ambientMat.color }, col.glow)

    subOrbs.forEach((s, i) => {
      const sub = f.subs.find(q => q.i === i)
      s.visible = Boolean(sub)
      if (!sub) return
      applyLook(s.material.uniforms, f, look, col)
      s.material.uniforms.uScale.value = sub.s
      s.material.uniforms.uDisplacement.value = 0.06
      s.position.set(sub.x, sub.y, sub.z)
    })

    const shown = planets.slice(0, MAX_PLANETS)
    planetOrbs.forEach((m, i) => { if (i >= shown.length) m.visible = false })
    let w = 0
    let sh = 0
    shown.forEach((p, i) => {
      const m = planetOrb(i)
      m.visible = p.s > 1e-4 && p.alpha > 0.003
      applySub(m, p, f, look, col, drawn.displacement)
      m.position.set(p.x, p.y, 0)
      const gc = p.glowColor
      for (const q of (p.motes ?? []).slice(0, SHED)) {
        if (q.a < 0.01) continue
        shedPos[sh * 3] = q.x
        shedPos[sh * 3 + 1] = q.y
        shedPos[sh * 3 + 2] = 0
        c.setRGB(gc[0], gc[1], gc[2], raw ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace).multiplyScalar(q.a * q.size)
        shedCol[sh * 3] = c.r
        shedCol[sh * 3 + 1] = c.g
        shedCol[sh * 3 + 2] = c.b
        sh++
      }
      for (const q of p.wake.slice(0, MAX_WAKE)) {
        if (q.a < 0.01) continue
        wakePos[w * 3] = q.x
        wakePos[w * 3 + 1] = q.y
        wakePos[w * 3 + 2] = 0
        c.setRGB(gc[0], gc[1], gc[2], raw ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace).multiplyScalar(q.a * q.size)
        wakeCol[w * 3] = c.r
        wakeCol[w * 3 + 1] = c.g
        wakeCol[w * 3 + 2] = c.b
        w++
      }
    })
    wakeGeo.setDrawRange(0, w)
    wake.visible = w > 0
    wakeMat.size = Math.max(look.dust * 4, 0.06) * POINT_K
    wakeGeo.attributes.position.needsUpdate = true
    wakeGeo.attributes.color.needsUpdate = true
    shedGeo.setDrawRange(0, sh)
    shedMat.size = Math.max(look.dust * 2.2, 0.05) * POINT_K
    shed.visible = sh > 0
    shedGeo.attributes.position.needsUpdate = true
    shedGeo.attributes.color.needsUpdate = true

    const burst = burstAt(f.burst)
    particles.visible = burst.length > 0
    particleMat.size = look.burst * POINT_K
    for (let i = 0; i < 50; i++) {
      const p = burst[i] ?? [0, 0, 0, 0]
      particlePos[i * 3] = p[0]
      particlePos[i * 3 + 1] = p[1]
      particlePos[i * 3 + 2] = p[2]
      c.copy(particleColor).multiplyScalar(p[3])
      particleCol[i * 3] = c.r
      particleCol[i * 3 + 1] = c.g
      particleCol[i * 3 + 2] = c.b
    }
    particleGeo.attributes.position.needsUpdate = true
    particleGeo.attributes.color.needsUpdate = true

    composer.render()
    ctx2d.clearRect(0, 0, px, px)
    ctx2d.drawImage(canvas, 0, 0)
    const img = ctx2d.getImageData(0, 0, px, px)
    lightToAlpha(img.data)
    ctx2d.putImageData(img, 0, 0)
    return out
  }

  function dispose() {
    scene.traverse(o => {
      o.geometry?.dispose()
      o.material?.dispose?.()
    })
    composer.dispose?.()
    renderer.dispose()
  }
  return { draw, dispose, canvas: out, px }
}
