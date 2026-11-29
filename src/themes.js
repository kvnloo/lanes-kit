// Themes. Each one is a full token set, not a recolour: world and surface, ink, accent, a role tint per
// ring, a hue per provider (planets are coloured by who runs them), state tones, orb ink and orb style,
// planet / track / trail styles, and a motion personality (spring stiffness, overshoot, trail length,
// pulse rate). The CSS side (lanes-kit.css) mirrors the colours as custom properties on
// .lk-root[data-lk-theme] and adds each theme's structure (type, radii, borders, glass, box drawing).
// SVG frames carry literal colours so they stay correct when a film renderer rasterises them alone.

/**
 * Motion personality. `split` seconds to spring out of the orb; `decay`/`freq` shape the spring
 * (low decay + high freq = bouncy); `trail` comet points and `trailDt` seconds between them; `pulse`
 * rad/s of the thinking glow; `ease` the crossfade length for state changes (Kevin: ~420-450 ms).
 */
const MOTION = { split: 1.2, decay: 6.5, freq: 9, trail: 6, trailDt: 0.06, pulse: 6, ease: 0.44 }

/** `talk`: the hermes-talk panel (dark #101010 glass, #2a2a2a borders, #8b8b8b muted, blue accent). */
const talk = {
  name: 'talk',
  label: 'Talk',
  blurb: 'The hermes-talk panel: dark glass, hairline borders, blue accent.',
  bg: '#101010',
  panel: '#141414',
  fg: '#f5f5f5',
  muted: '#8b8b8b',
  faint: '#2a2a2a',
  border: '#2a2a2a',
  accent: '#3b82f6',
  ok: '#22c55e',
  warn: '#f59e0b',
  bad: '#ef4444',
  info: '#38bdf8',
  lock: '#c084fc',
  orbNear: '#f5f5f5',
  orbFar: '#1c1c1c',
  orbStyle: 'lines',
  glow: null,
  roles: { fast: '#f2b24c', small: '#3fc8b4', large: '#a98bf5', council: '#5aa7ff', agent: '#f472b6' },
  providers: { local: '#3fc8b4', anthropic: '#e8a27a', openai: '#9ae6b4', google: '#7aa8ff', groq: '#f2b24c', opencode: '#c4b5fd', multi: '#5aa7ff' },
  planet: 'sphere',
  trackDash: '2 5',
  trailStyle: 'dots',
  track: 0.55,
  motion: { ...MOTION }
}

/** `canvas`: the navy and ice look of the lanes canvas film. */
const canvas = {
  ...talk,
  name: 'canvas',
  label: 'Canvas',
  blurb: 'The lanes film: navy and ice, rounded cards, and the film\'s own ice-orb sphere as the voice.',
  // The canvas film's voice was the ice sphere, so this theme pairs with the ice-orb adapter by default.
  orb: 'ice-orb',
  bg: '#0a2a3a',
  panel: '#0c2c3c',
  fg: '#f2f7ff',
  muted: '#8fa6ba',
  faint: '#1d4357',
  border: '#24495d',
  accent: '#9fc6ff',
  ok: '#7ccfd8',
  warn: '#e08a5e',
  bad: '#e0675a',
  info: '#cdd9ee',
  lock: '#c6b3ff',
  orbNear: '#ffffff',
  orbFar: '#123649',
  glow: { outer: '#9fc6ff', inner: '#f2f7ff', a: 0.38 },
  roles: { fast: '#7ccfd8', small: '#a9c4f0', large: '#e7c08f', council: '#e0875a', agent: '#c6b3ff' },
  providers: { local: '#7ccfd8', anthropic: '#e7c08f', openai: '#a8e6cf', google: '#a9c4f0', groq: '#f0d58c', opencode: '#c6b3ff', multi: '#e0875a' },
  track: 0.38,
  motion: { ...MOTION, split: 1.3, trail: 7 }
}

/**
 * `dash`: Dash black with pale champagne gold and a cool cyan partner. Gold is kept light (#f0dcae,
 * #e6cd96) so it reads as light on black, never brown; slow, weighty motion with long trails.
 */
const dash = {
  ...talk,
  name: 'dash',
  label: 'Dash',
  blurb: 'Warm night black, champagne gold light and a cool cyan partner; slow and weighty.',
  bg: '#0c0c0a',
  panel: '#13120f',
  fg: '#ece8df',
  muted: '#a49d8f',
  faint: '#2b2820',
  border: '#2f2b22',
  accent: '#e6cd96',
  ok: '#9fdcc0',
  warn: '#f0c27a',
  bad: '#ef8a76',
  info: '#8fdcec',
  lock: '#c9b8ff',
  orbNear: '#fbf1d6',
  orbFar: '#26221a',
  glow: { outer: '#e6cd96', inner: '#fff4d8', a: 0.26 },
  roles: { fast: '#f0dcae', small: '#8fdcec', large: '#e6cd96', council: '#c9d6ff', agent: '#f3b8a0' },
  providers: { local: '#8fdcec', anthropic: '#f0dcae', openai: '#bfe8d4', google: '#a9c8ff', groq: '#f6e3b4', opencode: '#d6c8ff', multi: '#e6cd96' },
  planet: 'gem',
  trackDash: '1 4',
  track: 0.42,
  motion: { split: 1.5, decay: 5.2, freq: 7, trail: 9, trailDt: 0.07, pulse: 4, ease: 0.45 }
}

/** `glass`: a translucent panel over a blurred, textured wallpaper; soft and springy. */
const glass = {
  ...talk,
  name: 'glass',
  label: 'Glass',
  blurb: 'Frosted panel over a blurred wallpaper, bright rim, soft shadow; springy.',
  bg: '#1b2440',
  panel: '#2a3557',
  fg: '#ffffff',
  muted: '#d3dbef',
  faint: '#5c6a92',
  border: '#7d8bb3',
  accent: '#ffffff',
  ok: '#8ef0c6',
  warn: '#ffd38a',
  bad: '#ff9a9a',
  info: '#a8dcff',
  lock: '#e0c8ff',
  orbNear: '#ffffff',
  orbFar: '#56638c',
  glow: { outer: '#ffffff', inner: '#dfe8ff', a: 0.3 },
  roles: { fast: '#ffd98a', small: '#8ef0d6', large: '#d4b8ff', council: '#9fd0ff', agent: '#ffb3d1' },
  providers: { local: '#8ef0d6', anthropic: '#ffcfa8', openai: '#b8f5c8', google: '#a8c8ff', groq: '#ffe08a', opencode: '#e0c8ff', multi: '#9fd0ff' },
  planet: 'glass',
  // A smoked lens behind the orb so its white ink holds contrast over a bright wallpaper.
  orbBackdrop: { color: '#141a3a', a: 0.5 },
  trackDash: '0.1 5.5',
  track: 0.6,
  motion: { split: 1.25, decay: 4.2, freq: 11, trail: 6, trailDt: 0.055, pulse: 5, ease: 0.44 }
}

/** `terminal`: Talk's CLI surface. Monospace TUI, braille orb, square glyph planets, no overshoot. */
const terminal = {
  ...talk,
  name: 'terminal',
  label: 'Terminal',
  blurb: 'Talk in a TUI: monospace, box-drawing rail, braille orb, glyph planets; crisp, no overshoot.',
  bg: '#0a0d0b',
  panel: '#0d110e',
  fg: '#d7e3d4',
  muted: '#8a9d8d',
  faint: '#1f2a22',
  border: '#33453a',
  accent: '#87d787',
  ok: '#87d787',
  warn: '#ffd75f',
  bad: '#ff5f5f',
  info: '#5fd7ff',
  lock: '#d787ff',
  orbNear: '#d7ffd7',
  orbFar: '#2a4a33',
  orbStyle: 'braille',
  roles: { fast: '#ffd75f', small: '#5fd7af', large: '#af87ff', council: '#5fafff', agent: '#ff87af' },
  providers: { local: '#5fd7af', anthropic: '#ffaf87', openai: '#87d787', google: '#5fafff', groq: '#ffd75f', opencode: '#af87ff', multi: '#5fafff' },
  planet: 'glyph',
  trackDash: '1 5',
  trailStyle: 'pixels',
  track: 0.5,
  motion: { split: 0.9, decay: 9, freq: 0.0001, trail: 5, trailDt: 0.05, pulse: 8, ease: 0.42 }
}

/** `paper`: a light editorial theme. Ink on warm paper, serif, hairlines, muted palette, gentle motion. */
const paper = {
  ...talk,
  name: 'paper',
  label: 'Paper',
  blurb: 'Light and editorial: ink on warm paper, serif titles, hairlines, muted inks; gentle.',
  bg: '#f3eee4',
  panel: '#fbf8f1',
  fg: '#1f1c17',
  muted: '#655e52',
  faint: '#e2dacb',
  border: '#d6ccba',
  accent: '#a8452c',
  ok: '#3f7a52',
  warn: '#9a5f14',
  bad: '#a8392e',
  info: '#2f6283',
  lock: '#6a4a8c',
  orbNear: '#1f1c17',
  orbFar: '#ddd3c1',
  roles: { fast: '#b06f24', small: '#477a68', large: '#4f5a92', council: '#94475a', agent: '#8a5a9c' },
  providers: { local: '#477a68', anthropic: '#a8452c', openai: '#3f7a52', google: '#2f6283', groq: '#b06f24', opencode: '#6a4a8c', multi: '#94475a' },
  planet: 'ink',
  trackDash: '',
  trailStyle: 'arc',
  track: 0.45,
  motion: { split: 1.4, decay: 7.5, freq: 3, trail: 8, trailDt: 0.07, pulse: 3.5, ease: 0.45 }
}

/** `synth`: neon over a night grid. Hot magenta and cyan, light-streak trails, bouncy and quick. */
const synth = {
  ...talk,
  name: 'synth',
  label: 'Synth',
  blurb: 'Neon night: magenta and cyan, glow strokes, light-streak trails; bouncy and quick.',
  bg: '#0d0221',
  panel: '#150530',
  fg: '#fdf6ff',
  muted: '#c2aee3',
  faint: '#2c1252',
  border: '#47237a',
  accent: '#ff3cac',
  ok: '#4dffc3',
  warn: '#ffc857',
  bad: '#ff4d6d',
  info: '#2de2e6',
  lock: '#c49bff',
  orbNear: '#ffffff',
  orbFar: '#5b1a8a',
  glow: { outer: '#ff3cac', inner: '#2de2e6', a: 0.34 },
  roles: { fast: '#ffe066', small: '#2de2e6', large: '#ff3cac', council: '#9d7bff', agent: '#ff9e4d' },
  providers: { local: '#2de2e6', anthropic: '#ff9e4d', openai: '#4dffc3', google: '#6c9bff', groq: '#ffe066', opencode: '#c49bff', multi: '#9d7bff' },
  planet: 'neon',
  trackDash: '3 4',
  trailStyle: 'streak',
  track: 0.55,
  motion: { split: 1.0, decay: 4.5, freq: 13, trail: 10, trailDt: 0.045, pulse: 9, ease: 0.42 }
}

/**
 * `jarvis`: black, with the Jarvis orb's own cyan, violet and mint as accents, paired with the jarvis-orb
 * adapter (the way `canvas` pairs with ice-orb). Soft, unhurried motion (the orb eases; so do the lanes),
 * pastel rules and readouts. Distinct from `synth`: no neon magenta, no grid, a true-black world. The orb keeps
 * its own colours; the theme's are taken from it, never pushed onto it.
 */
const jarvis = {
  ...talk,
  name: 'jarvis',
  label: 'Jarvis',
  blurb: 'Black, with the Jarvis orb\'s cyan, violet and mint: soft pastel rules, unhurried motion, and the morphing iridescent orb as the voice.',
  orb: 'jarvis-orb',
  // native: the Jarvis design language (mote field, wakes, momentum, glass cards); alert is the orb's own contradiction rose
  jarvis: { look: 'demo', native: true, loops: true, alert: '#cc4466', alertText: '#ff8aa6' },
  bg: '#000000',
  panel: '#07080c',
  fg: '#eef6fb',
  muted: '#8a97ab',
  faint: '#151a24',
  border: '#1f2633',
  accent: '#4fd4ee',
  ok: '#7fe8c8',
  warn: '#ffb47a',
  bad: '#ff6a5c',
  info: '#5aa8ff',
  lock: '#a48bff',
  orbNear: '#e6f8ff',
  orbFar: '#141a2c',
  glow: { outer: '#4fd4ee', inner: '#a48bff', a: 0.22 },
  roles: { fast: '#7fe8c8', small: '#4fd4ee', large: '#a48bff', council: '#5aa8ff', agent: '#ffb47a' },
  providers: { local: '#7fe8c8', anthropic: '#ffb47a', openai: '#9ef0c6', google: '#6fb2ff', groq: '#ffd68a', opencode: '#c2b0ff', multi: '#4fd4ee' },
  planet: 'sphere',
  trackDash: '1 6',
  trailStyle: 'dots',
  track: 0.42,
  // mass: lanes carry momentum, ease in like viscous clay and sag under gravity after sagAfter idle seconds
  motion: { split: 1.3, decay: 7, freq: 5, trail: 8, trailDt: 0.055, pulse: 4, ease: 0.45, mass: true, sagAfter: 6 }
}

export const THEMES = { talk, canvas, dash, glass, terminal, paper, synth, jarvis }
export const THEME_NAMES = Object.freeze(Object.keys(THEMES))

/** A theme by name, or a partial theme object merged over `talk`. */
export function theme(t) {
  if (!t) return talk
  if (typeof t === 'string') return THEMES[t] ?? talk
  if (t.name && THEMES[t.name] === t) return t
  return { ...talk, ...t, roles: { ...talk.roles, ...(t.roles ?? {}) }, providers: { ...talk.providers, ...(t.providers ?? {}) }, motion: { ...MOTION, ...(t.motion ?? {}) } }
}

export const roleTint = (th, role) => th.roles[role] ?? th.muted

/** A lane's own colour: its provider's hue (hue = provider, ring = role), else its role tint. */
export const laneHue = (th, lane) => lane?.hue ?? (lane?.provider && th.providers?.[lane.provider]) ?? roleTint(th, lane?.role)

/** The pill colour per lane state. */
export function stateTone(th, state) {
  switch (state) {
    case 'thinking': return th.accent
    case 'answered': return th.info
    case 'verified': return th.ok
    case 'corrected': return th.warn
    case 'retrying': return th.warn
    case 'blocked': return th.lock
    case 'timeout':
    case 'failed':
    case 'dead': return th.bad
    default: return th.muted
  }
}
