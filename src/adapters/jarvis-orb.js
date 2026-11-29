/*! lanes-kit adapter: jarvis-orb. The orb is TheStack-ai/jarvis-orb's orb (orb/src/orb.js)
 *  (https://github.com/TheStack-ai/jarvis-orb).
 *
 *  MIT License
 *
 *  Copyright (c) 2026 thestack-ai
 *
 *  Permission is hereby granted, free of charge, to any person obtaining a copy
 *  of this software and associated documentation files (the "Software"), to deal
 *  in the Software without restriction, including without limitation the rights
 *  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *  copies of the Software, and to permit persons to whom the Software is
 *  furnished to do so, subject to the following conditions:
 *
 *  The above copyright notice and this permission notice shall be included in all
 *  copies or substantial portions of the Software.
 *
 *  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *  SOFTWARE.
 */
// jarvis-orb adapter (the third orb family, next to thinking-orbs and ice-orb), WebGL build. Ethos of the
// original, kept: "the orb shows what the brain is doing". One noise-displaced iridescent blob with faint dust,
// soft fresnel glow and a subtle bloom, and six reactions (absorb, red pulse, cyan flash, violet shift,
// shrink-brighten-expand, split into sub-orbs). The original is a Tauri app with a requestAnimationFrame loop,
// so its scene (./jarvis-orb/scene.js: same shaders, sphere, particles, sub-orbs, composer and bloom) is posed
// from a closed-form function of (state, prev, since, fx, lanes, t) instead of a running loop. That is what
// makes seek(t) frame-exact. The layer maps lanes-kit events onto the orb's own reactions and never restyles it.
//
// marks() is pure SVG like every adapter: with WebGL it embeds one frame of the real three.js scene as an
// <image>; without it (node, a locked-down browser) the same pose is drawn as vectors.
import { createJarvisAdapter } from './jarvis-orb/adapter.js'
import { createJarvisScene } from './jarvis-orb/scene.js'

export { ENTRY_REACTION, FX_REACTION, LOOKS, MOOD_OF as JARVIS_MOOD, MOODS, REACTIONS, eventsOf, frameOf, moodOf } from './jarvis-orb/mood.js'
export { SPREAD } from './jarvis-orb/adapter.js'

const TEXTURE_PER_UNIT = 3.2 // device pixels of a WebGL frame per user unit
const MAX_PX = 1024 // a whole lane orbit (288 units) at 3.2 px per unit
// PNG keeps the alpha the glow needs and is the fastest encoder here, which is what lets the live loop keep up.
const ENCODING = { type: 'image/png' }

let mode = 'auto' // 'auto' | 'webgl' | 'vector'
let gl // cached availability probe
const scenes = new Map()

function webglAvailable() {
  if (mode === 'vector' || typeof document === 'undefined') return false
  if (gl === undefined) {
    try {
      const c = document.createElement('canvas')
      gl = Boolean(c.getContext('webgl2') || c.getContext('webgl'))
    } catch { gl = false }
  }
  return gl
}

function sceneFor(px, half) {
  const key = `${px}:${half.toFixed(4)}`
  if (!scenes.has(key)) {
    if (scenes.size >= 3) { const [k, s] = scenes.entries().next().value; s.dispose(); scenes.delete(k) }
    scenes.set(key, createJarvisScene(px, half))
  }
  return scenes.get(key)
}

function webglFrame(f, look, L, half, subs, lobes = []) {
  if (!webglAvailable()) return null
  const px = Math.max(256, Math.min(MAX_PX, Math.round((L * TEXTURE_PER_UNIT) / 16) * 16))
  try {
    return sceneFor(px, half).draw(f, look, subs, lobes).toDataURL(ENCODING.type)
  } catch {
    gl = false // context lost or refused: stay on vectors
    return null
  }
}

export const jarvisOrbAdapter = createJarvisAdapter({ name: 'jarvis-orb', frame: webglFrame })

/** Force a renderer: 'webgl' (the real three.js scene), 'vector' (SVG) or 'auto'. */
export function setJarvisRenderer(m) {
  mode = m
  jarvisOrbAdapter.clearCache()
}

/** Which renderer is live right now: 'webgl' or 'vector'. */
export const jarvisRenderer = () => (webglAvailable() ? 'webgl' : 'vector')
