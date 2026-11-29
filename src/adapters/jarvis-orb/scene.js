/*! Jarvis orb three.js scene, ported from jarvis-ai-orb-web-animation (MIT, Copyright (c) 2026 cyber1443, see ./LICENSE).
 *  The meshes, shaders, materials and every per-frame formula are the original's. Only the driver changed:
 *  the original runs a requestAnimationFrame loop with per-frame lerps; this scene is posed from a frame
 *  object (mood.js frameOf) so it can draw any instant on its own, and never touches pointer or spin input
 *  (the layer drives it from call state alone). */
import * as THREE from 'three'
import { PALETTES, SIZE_PRESETS } from './mood.js'
import { dashedRing, filamentField, filamentPositions, flatRingConfigs, packetField, particleField, rectRing, ringConfigs, spokeField } from './geometry.js'

export const POINT_BOOST = 1.4
const clamp01 = v => Math.max(0, Math.min(1, v))
const colorUniform = value => ({ value: new THREE.Color(value) })

function haloTexture(color) {
  const size = 192
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  const c = `rgb(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)})`
  g.addColorStop(0, 'rgba(255,255,255,0.92)')
  g.addColorStop(0.18, c.replace('rgb', 'rgba').replace(')', ',0.62)'))
  g.addColorStop(0.48, c.replace('rgb', 'rgba').replace(')', ',0.18)'))
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const coreMaterial = colors => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uCore: colorUniform(colors.core), uPrimary: colorUniform(colors.primary), uEnergy: { value: 0.8 }, uPulse: { value: 0 }, uTime: { value: 0 } },
  vertexShader: `
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vNormal = normalize(normalMatrix * normal);
      vView = normalize(-mvPosition.xyz);
      gl_Position = projectionMatrix * mvPosition;
    }`,
  fragmentShader: `
    uniform vec3 uCore;
    uniform vec3 uPrimary;
    uniform float uEnergy;
    uniform float uPulse;
    uniform float uTime;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 2.35);
      float shimmer = 0.72 + 0.28 * sin(uTime * 3.2 + vNormal.y * 18.0 + vNormal.x * 9.0);
      float alpha = 0.17 + fresnel * (0.72 + uEnergy * 0.16) + uPulse * 0.16;
      vec3 color = mix(uPrimary, uCore, 0.58 + fresnel * 0.38) * shimmer * (0.8 + uEnergy * 0.34 + uPulse * 0.4);
      gl_FragColor = vec4(color, alpha);
    }`
})

const flatRingMaterial = (colors, opacity) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uColor: colorUniform(colors.primary), uOpacity: { value: opacity }, uPulse: { value: 0 }, uTime: { value: 0 } },
  vertexShader: `
    varying vec3 vObjectNormal;
    varying vec3 vViewNormal;
    varying vec3 vView;
    void main() {
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vObjectNormal = normalize(normal);
      vViewNormal = normalize(normalMatrix * normal);
      vView = normalize(-mvPosition.xyz);
      gl_Position = projectionMatrix * mvPosition;
    }`,
  fragmentShader: `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uPulse;
    uniform float uTime;
    varying vec3 vObjectNormal;
    varying vec3 vViewNormal;
    varying vec3 vView;
    void main() {
      float cap = smoothstep(0.58, 0.96, abs(vObjectNormal.z));
      float side = 1.0 - cap;
      float fresnel = pow(1.0 - max(dot(normalize(vViewNormal), normalize(vView)), 0.0), 2.2);
      float shimmer = 0.86 + 0.14 * sin(uTime * 2.0 + vObjectNormal.x * 18.0 + vObjectNormal.y * 9.0);
      vec3 sideColor = uColor * vec3(0.38, 0.72, 0.86);
      vec3 capColor = uColor * 1.34;
      vec3 color = mix(sideColor, capColor, cap) * shimmer;
      float alpha = uOpacity * (0.54 + cap * 0.48 + side * 0.18 + fresnel * 0.34 + uPulse * 0.22);
      gl_FragColor = vec4(color, alpha);
    }`
})

const particleMaterial = (colors, pointScale, dpr) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uPrimary: colorUniform(colors.primary), uAccent: colorUniform(colors.tertiary), uTime: { value: 0 }, uEnergy: { value: 0.8 }, uPulse: { value: 0 }, uPointScale: { value: pointScale }, uPixelRatio: { value: dpr } },
  vertexShader: `
    attribute float aSeed;
    varying float vAlpha;
    varying float vMix;
    uniform float uTime;
    uniform float uEnergy;
    uniform float uPulse;
    uniform float uPointScale;
    uniform float uPixelRatio;
    void main() {
      vec3 p = position;
      float wobble = sin(uTime * (0.22 + aSeed * 0.24) + aSeed * 31.0) * 0.025;
      p *= 1.0 + wobble * uEnergy + uPulse * 0.035;
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      float twinkle = 0.5 + 0.5 * sin(uTime * (1.3 + aSeed * 2.2) + aSeed * 64.0);
      vAlpha = (0.24 + twinkle * 0.82) * (0.58 + uEnergy * 0.34 + uPulse * 0.32);
      vMix = twinkle;
      gl_PointSize = uPixelRatio * uPointScale * (1.08 + twinkle * 1.38 + uPulse * 0.48) * (3.0 / max(0.7, -mvPosition.z));
    }`,
  fragmentShader: `
    varying float vAlpha;
    varying float vMix;
    uniform vec3 uPrimary;
    uniform vec3 uAccent;
    void main() {
      vec2 p = gl_PointCoord.xy - 0.5;
      float d = length(p);
      float alpha = smoothstep(0.5, 0.0, d) * vAlpha;
      vec3 color = mix(uPrimary, uAccent, vMix * 0.5);
      gl_FragColor = vec4(color, alpha);
    }`
})

const packetMaterial = (colors, pointScale, dpr) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uCore: colorUniform(colors.core), uPrimary: colorUniform(colors.primary), uTime: { value: 0 }, uEnergy: { value: 0.8 }, uPulse: { value: 0 }, uPointScale: { value: pointScale }, uPixelRatio: { value: dpr } },
  vertexShader: `
    attribute float aSeed;
    attribute float aDirection;
    varying float vAlpha;
    varying float vMix;
    uniform float uTime;
    uniform float uEnergy;
    uniform float uPulse;
    uniform float uPointScale;
    uniform float uPixelRatio;
    mat2 rot(float a) {
      float c = cos(a);
      float s = sin(a);
      return mat2(c, -s, s, c);
    }
    void main() {
      vec3 dir = normalize(position);
      float speed = 0.17 + aSeed * 0.15;
      float phase = fract(uTime * speed + aSeed * 1.73);
      float travel = aDirection > 0.0 ? phase : 1.0 - phase;
      float radius = mix(0.14, 1.2 + uPulse * 0.04, travel);
      dir.xz = rot(uTime * (0.07 + aSeed * 0.08) + travel * 0.34) * dir.xz;
      dir.xy = rot(sin(uTime * 0.22 + aSeed * 8.0) * 0.06) * dir.xy;
      vec3 p = dir * radius;
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      float head = smoothstep(0.0, 0.14, phase) * (1.0 - smoothstep(0.84, 1.0, phase));
      float coreBoost = 1.0 - smoothstep(0.0, 0.42, abs(travel - 0.5));
      vAlpha = head * (0.46 + coreBoost * 0.24) * (0.74 + uEnergy * 0.28 + uPulse * 0.34);
      vMix = travel;
      gl_PointSize = uPixelRatio * uPointScale * (1.0 + coreBoost * 0.7 + uPulse * 0.36) * (3.0 / max(0.72, -mvPosition.z));
    }`,
  fragmentShader: `
    varying float vAlpha;
    varying float vMix;
    uniform vec3 uCore;
    uniform vec3 uPrimary;
    void main() {
      vec2 p = gl_PointCoord.xy - 0.5;
      float d = length(p);
      float alpha = smoothstep(0.5, 0.0, d) * vAlpha;
      vec3 color = mix(uCore, uPrimary, 0.42 + vMix * 0.4);
      gl_FragColor = vec4(color, alpha);
    }`
})

const attr = (name, array, size) => new THREE.BufferAttribute(array, size)
function geometryOf(positions, extra = {}) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  for (const [k, v] of Object.entries(extra)) g.setAttribute(k, attr(k, v, 1))
  return g
}

/**
 * One scene at one preset and output size. `draw(frame, palette)` poses it and returns the canvas.
 * @param {'hero'|'panel'|'avatar'} presetName
 * @param {number} px output size in device pixels (square)
 */
export function createJarvisScene(presetName, px) {
  const preset = SIZE_PRESETS[presetName]
  const compact = preset.px <= 120
  // The original's point sizes are device pixels on a canvas of about `preset.px` css px (its README's 320 px parent).
  // Its live demo shows the same orb on a ~225 px canvas, where the dust reads chunkier; the boost matches that.
  const dpr = (px / preset.px) * POINT_BOOST
  const canvas = document.createElement('canvas')
  canvas.width = px
  canvas.height = px
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', premultipliedAlpha: false, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(px, px, false)
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
  camera.position.set(0, 0, 4.1)
  const interactionGroup = new THREE.Group()
  const root = new THREE.Group()
  const ringGroup = new THREE.Group()
  const coreGroup = new THREE.Group()
  root.scale.setScalar(preset.sceneScale)
  scene.add(interactionGroup)
  interactionGroup.add(root)
  root.add(coreGroup, ringGroup)

  let colors = PALETTES.cyan
  const hm = { tex: haloTexture(new THREE.Color(colors.primary)), key: '' }
  const haloMaterial = new THREE.SpriteMaterial({ map: hm.tex, color: colors.primary, transparent: true, opacity: compact ? 0.28 : 0.62, blending: THREE.AdditiveBlending, depthWrite: false })
  const halo = new THREE.Sprite(haloMaterial)
  halo.scale.setScalar(compact ? 2.2 : 3.0)
  root.add(halo)

  const coreMat = coreMaterial(colors)
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, compact ? 3 : 4), coreMat)
  coreGroup.add(core)
  const innerMaterial = new THREE.MeshBasicMaterial({ color: colors.core, transparent: true, opacity: compact ? 0.58 : 0.74, blending: THREE.AdditiveBlending, depthWrite: false })
  coreGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.095, 24, 12), innerMaterial))

  const particleMat = particleMaterial(colors, compact ? 1.55 : 3.65, dpr)
  const pf = particleField(preset.particleCount, 1.05)
  const particlePoints = new THREE.Points(geometryOf(pf.positions, { aSeed: pf.seeds }), particleMat)
  root.add(particlePoints)

  const packetMat = packetMaterial(colors, compact ? 1.9 : 4.3, dpr)
  const kf = packetField(Math.max(34, Math.round(preset.particleCount * 0.11)))
  const dataPackets = new THREE.Points(geometryOf(kf.positions, { aSeed: kf.seeds, aDirection: kf.directions }), packetMat)
  root.add(dataPackets)

  const fil = filamentField(preset.filamentCount)
  const filBuffer = new Float32Array(preset.filamentCount * 6)
  filamentPositions(fil, 0, 1, 0, filBuffer)
  const filamentMaterial = new THREE.LineBasicMaterial({ color: colors.primary, transparent: true, opacity: compact ? 0.16 : 0.24, blending: THREE.AdditiveBlending, depthWrite: false })
  const filamentGeometry = geometryOf(filBuffer)
  const filaments = new THREE.LineSegments(filamentGeometry, filamentMaterial)
  root.add(filaments)

  const lineMaterials = [filamentMaterial]
  const ringChildren = []
  for (const c of ringConfigs(compact)) {
    const material = new THREE.LineBasicMaterial({ color: colors.secondary, transparent: true, opacity: c.opacity, blending: THREE.AdditiveBlending, depthWrite: false })
    const ring = new THREE.LineSegments(geometryOf(dashedRing(c.radius, preset.ringSegments, c.seed)), material)
    ring.rotation.x = c.tiltX
    ring.rotation.y = c.tiltY
    ring.userData = { speed: c.speed, baseOpacity: c.opacity }
    material.userData.role = 'ring'
    lineMaterials.push(material)
    ringGroup.add(ring)
    ringChildren.push(ring)
    const bandMaterial = new THREE.MeshBasicMaterial({ color: colors.primary, transparent: true, opacity: c.opacity * 0.16, blending: THREE.AdditiveBlending, depthWrite: false })
    const band = new THREE.Mesh(new THREE.TorusGeometry(c.radius, 0.0045 + c.radius * 0.0025, 6, preset.ringSegments), bandMaterial)
    band.rotation.x = c.tiltX
    band.rotation.y = c.tiltY
    band.userData = { speed: c.speed * 0.72, baseOpacity: c.opacity * 0.16 }
    lineMaterials.push(bandMaterial)
    ringGroup.add(band)
    ringChildren.push(band)
  }
  const flatMaterials = []
  for (const c of flatRingConfigs(compact)) {
    const material = flatRingMaterial(colors, c.opacity)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(rectRing(c.radius, c.radial, c.depth, preset.ringSegments, c.gap, c.dash, c.seed), 3))
    g.computeVertexNormals()
    const flat = new THREE.Mesh(g, material)
    flat.rotation.x = c.tiltX
    flat.rotation.y = c.tiltY
    flat.userData = { speed: c.speed, baseOpacity: c.opacity }
    flatMaterials.push(material)
    ringGroup.add(flat)
    ringChildren.push(flat)
  }
  const spokeMaterial = new THREE.LineBasicMaterial({ color: colors.tertiary, transparent: true, opacity: compact ? 0.11 : 0.16, blending: THREE.AdditiveBlending, depthWrite: false })
  const spokes = new THREE.LineSegments(geometryOf(spokeField(Math.max(26, Math.round(preset.ringSegments * 0.44)))), spokeMaterial)
  spokes.rotation.x = 1.16
  spokes.userData = { speed: -0.18, baseOpacity: 0.12 }
  spokeMaterial.userData.role = 'spoke'
  lineMaterials.push(spokeMaterial)
  spokes.rotation.z = 0.2
  ringGroup.add(spokes)
  ringChildren.push(spokes) // the original's ring loop spins and fades the spokes too

  function applyPalette(next, key) {
    if (key === hm.key) return
    hm.key = key
    colors = next
    coreMat.uniforms.uCore.value.setHex(colors.core)
    coreMat.uniforms.uPrimary.value.setHex(colors.primary)
    particleMat.uniforms.uPrimary.value.setHex(colors.primary)
    particleMat.uniforms.uAccent.value.setHex(colors.tertiary)
    packetMat.uniforms.uCore.value.setHex(colors.core)
    packetMat.uniforms.uPrimary.value.setHex(colors.primary)
    for (const m of flatMaterials) m.uniforms.uColor.value.setHex(colors.primary)
    innerMaterial.color.setHex(colors.core)
    haloMaterial.color.setHex(colors.primary)
    // Built-in colours as at construction: filaments and bands primary, thin rings secondary, spokes tertiary.
    // (The original's setPalette recolours the bands secondary by an indexing slip; the construction colours are kept.)
    for (const m of lineMaterials) m.color.setHex(m.userData.role === 'ring' ? colors.secondary : m.userData.role === 'spoke' ? colors.tertiary : colors.primary)
    hm.tex.dispose()
    hm.tex = haloTexture(new THREE.Color(colors.primary))
    haloMaterial.map = hm.tex
    haloMaterial.needsUpdate = true
  }

  /**
   * Pose the scene for `f` (mood.js frameOf) and return the canvas, drawn.
   * @param {object} f frame object
   * @param {{core:number, primary:number, secondary:number, tertiary:number}} palette resolved palette
   */
  function draw(f, palette) {
    applyPalette(palette, [palette.core, palette.primary, palette.secondary, palette.tertiary].join())
    const { t, rs, pulse, energy, breath } = f
    const hover = 0
    const breathInhale = 0.5 + breath * 0.5
    const breathScale = 1 + breath * (compact ? 0.024 : 0.034)
    const shellRadius = f.shellRadius + pulse * 0.025
    root.scale.setScalar(preset.sceneScale * breathScale)
    root.rotation.y = rs * 0.72
    root.rotation.x = Math.sin(t * 0.32) * 0.055
    particlePoints.rotation.y = -(0.13 * t + rs * 0.08)
    dataPackets.rotation.y = 0.16 * t + rs * 0.1
    dataPackets.rotation.x = Math.sin(t * 0.26) * 0.07
    filaments.rotation.y = 0.09 * t + rs * 0.05
    coreGroup.scale.setScalar(f.coreScale + pulse * 0.08 + breath * (compact ? 0.014 : 0.028))
    ringGroup.scale.setScalar(f.ringSpread + pulse * 0.035 + breath * (compact ? 0.008 : 0.016))
    halo.scale.setScalar((compact ? 1.75 : 2.6) + f.bloom * (compact ? 0.32 : 0.72) + pulse * (compact ? 0.16 : 0.42) + breathInhale * (compact ? 0.12 : 0.3))
    haloMaterial.opacity = (compact ? 0.12 : 0.28) + f.bloom * (compact ? 0.08 : 0.22) + pulse * (compact ? 0.04 : 0.12) + breathInhale * (compact ? 0.028 : 0.065)

    coreMat.uniforms.uTime.value = t
    coreMat.uniforms.uEnergy.value = energy
    coreMat.uniforms.uPulse.value = pulse
    for (const m of [particleMat, packetMat]) {
      m.uniforms.uTime.value = f.ps
      m.uniforms.uEnergy.value = energy
      m.uniforms.uPulse.value = pulse
    }
    filamentPositions(fil, f.ps, shellRadius, pulse, filBuffer)
    filamentGeometry.getAttribute('position').needsUpdate = true
    filamentMaterial.opacity = ((compact ? 0.035 : 0.07) + f.filamentOpacity * (compact ? 0.14 : 0.28) + pulse * (compact ? 0.025 : 0.06)) * clamp01(energy)
    innerMaterial.opacity = (compact ? 0.34 : 0.46) + f.bloom * (compact ? 0.08 : 0.2) + pulse * (compact ? 0.06 : 0.18)

    for (const child of ringChildren) {
      child.rotation.z = child.userData.speed * rs
      const opacity = child.userData.baseOpacity * (0.92 + f.bloom * 0.48 + pulse * 0.42 + hover * 0.18)
      const m = child.material
      if (m.uniforms?.uOpacity) {
        m.uniforms.uOpacity.value = opacity
        m.uniforms.uPulse.value = pulse
        m.uniforms.uTime.value = t
      } else m.opacity = opacity
    }
    spokes.rotation.z = 0.2 + spokes.userData.speed * rs - (0.12 * t + 0.18 * rs) // ring-loop spin, then its own counter-spin
    core.rotation.x = 0.18 * t + 0.12 * rs
    core.rotation.y = -(0.22 * t + 0.18 * rs)
    renderer.render(scene, camera)
    return canvas
  }

  function dispose() {
    scene.traverse(o => {
      o.geometry?.dispose()
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
      for (const m of ms) m.dispose()
    })
    hm.tex.dispose()
    renderer.dispose()
  }
  return { draw, dispose, canvas, px, presetName }
}
