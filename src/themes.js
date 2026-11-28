// Two themes. The same values are mirrored as CSS custom properties in lanes-kit.css, so HTML parts
// (rail, feed) follow host overrides, while SVG frames carry literal colours and stay correct when a film
// renderer rasterises them standalone. SVG marks use `style="fill:var(--lk-x, #literal)"` where it helps
// hosts recolour live DOM without breaking standalone frames.

/** `talk`: the hermes-talk panel (dark #101010 glass, #2a2a2a borders, #8b8b8b muted, blue accent). */
const talk = {
  name: 'talk',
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
  // Voice orb ink: the library's depth shade runs from `near` (front dots) to `far` (back dots).
  orbNear: '#f5f5f5',
  orbFar: '#1c1c1c',
  glow: null,
  roles: { fast: '#f2b24c', small: '#3fc8b4', large: '#a98bf5', council: '#5aa7ff' },
  track: 0.55
}

/** `canvas`: the navy and ice look of the lanes canvas film. */
const canvas = {
  name: 'canvas',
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
  orbNear: '#ffffff',
  orbFar: '#123649',
  glow: { outer: '#9fc6ff', inner: '#f2f7ff' },
  roles: { fast: '#7ccfd8', small: '#a9c4f0', large: '#e7c08f', council: '#e0875a' },
  track: 0.38
}

export const THEMES = { talk, canvas }

/** A theme by name, or a partial theme object merged over `talk`. */
export function theme(t) {
  if (!t) return talk
  if (typeof t === 'string') return THEMES[t] ?? talk
  return { ...talk, ...t, roles: { ...talk.roles, ...(t.roles ?? {}) } }
}

export const roleTint = (th, role) => th.roles[role] ?? th.muted

/** The pill colour per lane state. */
export function stateTone(th, state) {
  switch (state) {
    case 'thinking': return th.accent
    case 'answered': return th.info
    case 'verified': return th.ok
    case 'corrected': return th.warn
    case 'failed':
    case 'dead': return th.bad
    default: return th.muted
  }
}
