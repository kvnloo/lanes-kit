/*! lanes-kit adapter: jarvis-orb. The orb is jarvis-ai-orb-web-animation by cyber1443
 *  (https://github.com/cyber1443/jarvis-ai-orb-web-animation, https://cyber1443.github.io/jarvis-ai-orb-web-animation/).
 *
 *  MIT License
 *
 *  Copyright (c) 2026 cyber1443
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
// original, kept: one glowing particle sphere with a bright core, thin dashed orbital rings and chunky flat
// bands, filaments and data packets, driven by four moods (idle, thinking, success, alert) that ease into
// each other, plus a pulse on every change. The library is React + three.js with a per-frame loop, so its
// visual logic is ported framework-free (./jarvis-orb/: same geometry, shaders, palette and per-frame
// formulas), posed from a closed-form function of (state, prev, since, t) instead of a running loop. That
// is what makes seek(t) frame-exact. The layer maps call states onto the moods and never restyles the orb:
// its cyan palette is its own whatever the theme; the only additions are the error tone and a voice throb.
//
// marks() is pure SVG like every adapter: with WebGL it embeds one frame of the real three.js scene as an
// <image>; without it (node, a locked-down browser) the same pose is drawn as vectors.
import { createJarvisAdapter, presetFor } from './jarvis-orb/adapter.js'
import { createJarvisScene } from './jarvis-orb/scene.js'

export { MOOD_OF as JARVIS_MOOD, MOODS, PALETTES, STATE_TARGETS, frameOf, moodOf } from './jarvis-orb/mood.js'
export { SPREAD } from './jarvis-orb/adapter.js'

const TEXTURE_PER_UNIT = 3.5 // device pixels of a WebGL frame per user unit (a panel orb is ~430 px)
// PNG keeps the alpha the additive glow needs and is the fastest encoder here (about 10 ms at 430 px; lossy WebP
// took 50 to 200 ms for the same frame), which is what lets the live loop keep up.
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

function sceneFor(presetName, px) {
  const key = `${presetName}:${px}`
  if (!scenes.has(key)) {
    if (scenes.size >= 3) { const [k, s] = scenes.entries().next().value; s.dispose(); scenes.delete(k) }
    scenes.set(key, createJarvisScene(presetName, px))
  }
  return scenes.get(key)
}

function webglFrame(f, palette, L) {
  if (!webglAvailable()) return null
  const px = Math.max(192, Math.min(768, Math.round(L * TEXTURE_PER_UNIT)))
  try {
    return sceneFor(presetFor(L), px).draw(f, palette).toDataURL(ENCODING.type)
  } catch {
    gl = false // context lost or refused: stay on vectors
    return null
  }
}

export const jarvisOrbAdapter = createJarvisAdapter({ name: 'jarvis-orb', frame: webglFrame })

/** Force a renderer: 'webgl' (the real three.js scene), 'vector' (hand-projected SVG) or 'auto'. */
export function setJarvisRenderer(m) {
  mode = m
  jarvisOrbAdapter.clearCache()
}

/** Which renderer is live right now: 'webgl' or 'vector'. */
export const jarvisRenderer = () => (webglAvailable() ? 'webgl' : 'vector')
