# Changelog

## Unreleased

### Added
- `mountVoiceOrb(...).setLevel(0..1)`: a host passes its mic / playback level to any orb that takes one. Clamped; NaN is
  silence. Lets a host app drive a single orb (see "Driving one orb from a host app" in the README).

## 0.2.0

The Jarvis orb joins as the third orb family, with its own design language, and the context board (board v2) arrives.

### Added
- **jarvis-orb**, the third orb family ([TheStack-ai/jarvis-orb](https://github.com/TheStack-ai/jarvis-orb), MIT): its
  orb ported as a framework-free three.js scene (`lanes-kit/adapters/jarvis-orb`; the core registers a dependency-free
  vector build), frame-exact in `(state, t)`. Lanes are the orb's own sub-orbs, **born from its surface like clay** (a
  lobe grows out of the displacement field, necks, pinches off and is pulled onto its ring) and taken back the same
  way played in reverse.
- **The Jarvis design language** (`theme: 'jarvis'`, [docs/jarvis-design-language.md](docs/jarvis-design-language.md)):
  - tokens and type: `--jv-*` palette and motion tokens, every label at least 14 px (mono caps, tracking 0.06em);
  - lane chips and rail rows show the lane's sub-orb (driven by the same cues as the orbiting one), the state glyph
    stays in the accessible name; backers are tiny sub-orbs launched and landed as clay;
  - glass cards (no `backdrop-filter`), CHANGED in the orb's contradiction rose, NEEDS YOU as a breathing surface with an
    iridescent hairline;
  - the orbit: density bands of the orb's dust replace the dotted rings (same radii), the epoch ring is dust, mote wakes
    replace comet tails, desktop-only dipole loops;
  - a closed-form momentum / gravity model: stall coast, viscous ease onto the ring, idle sag after 6 s, an absorb pull,
    and a conflict that pushes the two lanes apart like like poles;
  - a text-safe bloom gate (`npm run test:bloom`) and a look check (`npm run test:look`).
- **Context board (board v2)**: one card per question (NEEDS YOU / CONCLUSION / OPEN / CHANGED), heard-tracking, topic
  shelves, and the "What the voice sees" readout (`mountLanesPanel(el, { board: 'v2' })`, `readContext`). Design in
  [docs/context-board.md](docs/context-board.md).
- `scripts/jarvis-look-check.mjs`, `scripts/context-check.mjs`, `scripts/readme-media-v2.sh`; `npm run test:all` now runs
  the context, jarvis and look checks too.

### Changed
- Desktop board v2: the board sits under the lane rail so the two columns balance, EPOCH shows once (on the orbit
  ring), the orb is drawn 1.2x larger inside its rings, and the unlabelled BOARD slate is gone (a landing packet glows the
  ring's bottom arc).
- Every other theme and orb family is unchanged: the non-jarvis demo screenshots (7 themes x desktop / phone x board
  v1 / v2, plus the thinking-orbs and ice-orb families) are byte-identical to the previous build.

## 0.1.0

First public release: eight themes, three renderers per component, a one-screen phone layout, six deterministic
scenarios, committed `dist/` (one ES module plus plain CSS), the thinking-orbs and ice-orb adapters.
