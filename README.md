# lanes-kit

A framework-free UI kit for **voice lanes**: a live voice orb with helper-model lanes orbiting it, a
lane rail, and a results-blackboard feed. It is built to drop into a plain-JS voice panel (such as the
hermes-talk Talk panel) behind an Experimental toggle.

- **Pure renderers.** Every `renderX(state, t)` returns an SVG or HTML string, and the same `(state, t)`
  always returns the same bytes. A film renderer can capture any frame exactly.
- **Thin mounts.** `mountX(el, opts)` adds a `requestAnimationFrame` loop (capped at 30 fps). It pauses
  while the tab is hidden, honours `prefers-reduced-motion` (one still frame per change), and pauses
  the orbit while the pointer is over it. Data goes in through `update(blackboardJson)`.
- **No framework, no build step for hosts.** `dist/lanes-kit.js` is one committed ES module (about
  65 kB, with the thinking-orbs engine inlined). `dist/lanes-kit.css` holds every `.lk-` style. The
  kit loads no fonts and uses no CDN.
- **One runtime dependency:** [`thinking-orbs`](https://github.com/Jakubantalik/thinking-orbs)'s portable
  engine (`thinking-orbs/engine`) draws the voice orb. The orbiting lanes are plain coloured dots with
  comet trails. They are deliberately not orbs.

## Components

| Component | Pure renderer | Mount | Shows |
|---|---|---|---|
| VoiceOrb | `renderVoiceOrb(state, t, o)` | `mountVoiceOrb(el, o)` | the call's state as one of the library's 9 animations |
| LaneOrbit | `renderLaneOrbit(view, t, o)` | `mountLaneOrbit(el, o)` | orb plus one dashed ring per role. Lanes spring out of the orb when they spin up, fast lanes lap 8x faster than council, trails get longer on faster lanes, thinking lanes glow, each write sends out a ring, a failed lane is parked struck-through, and an away lane leaves an empty socket |
| LaneRail | `renderLaneRail(view, t, o)` | `mountLaneRail(el, o)` | per lane: FAST / SMALL / LARGE / COUNCIL, model name, LOCAL / FREE / SUB plus effort-pip badges, a state pill (thinking / answered / verified / corrected / failed), and the lane's newest words typed on as speech |
| BlackboardFeed | `renderBlackboardFeed(feed, t, o)` | `mountBlackboardFeed(el, o)` | entries with status and confidence. A correction shows the draft it superseded struck through beneath it. A barge-in draws an epoch divider and fades the cancelled epoch's entries, and a refused late write is struck through with the reason |
| LanesPanel | `renderLanesPanel(view, t, o)` | `mountLanesPanel(el, o)` | all of the above composed. The layout stacks below 560 px (container query) |

### Call state → orb animation (`ORB_MODE`)

| state | idle | listening / speaking | thinking | working | searching | answered | verified | corrected | barge-in |
|---|---|---|---|---|---|---|---|---|---|
| mode | breathing (still) | listening | solving | working | searching | composing | weaving | shaping | connecting |

Every animation state (spawn, thinking, streaming, draft landed, verified, superseded, conflict, council,
escalation, barge-in, stale write refused, timeout / retry, rebind, privacy block, long-run progress,
retire, speaking) is listed with its board field, animation and duration in [STATES.md](STATES.md).

### Themes

Seven themes, each a full token set (world and surface, ink, accent, role tints, provider hues, state
tones, orb ink and orb family, planet / track / trail style, and a motion personality: spring stiffness
and overshoot, trail length, pulse rate, ease). They differ in structure as well as colour.

| Theme | Look | Motion |
|---|---|---|
| `talk` | the hermes-talk panel: dark glass, `#2a2a2a` hairlines, blue accent; reads the host's `--border`, `--muted-foreground`, `--foreground`, `--ht-accent` first | default spring |
| `canvas` | the lanes film: navy and ice, rounded cards, and the film's **ice-orb** sphere as the voice | default, longer trails |
| `dash` | warm night black, champagne gold kept light (`#f0dcae` / `#e6cd96`, rim-lit, never brown), cool cyan partner, serif titles, glass cards with a top sheen | slow and weighty, long trails |
| `glass` | frosted translucent panel over a blurred, textured wallpaper; bright rim, soft shadow, glass planets | soft, springy overshoot |
| `terminal` | Talk's CLI surface: all monospace, box-drawing tree rail, bracketed pills, braille-grid orb, square glyph planets, pixel trails | crisp, no overshoot |
| `paper` | light editorial: ink on warm paper, serif, hairlines, underlined state words, ink-disc planets with pen-stroke trails | gentle, no bounce |
| `synth` | neon night: magenta and cyan, glow strokes, light-streak trails, grid floor | bouncy and quick |

Pick one with `mountLanesPanel(el, { theme: 'dash' })` (demo: `?theme=`). Every colour is a CSS custom
property on `.lk-root[data-lk-theme]`. SVG frames carry literal colours, so they stay correct when
rasterised on their own. A partial theme object is merged over `talk`.

### Orb adapters: a layer, not a replacement

lanes-kit is a **layer**. It adds lanes, the blackboard, the council and their motion around an existing
voice-orb library, and it never restyles that library's own look or motion. The orb plugs in through a
small adapter:

```js
import { registerOrbAdapter } from 'lanes-kit'
registerOrbAdapter('my-orb', {
  ethos: 'one line: what this orb is, which the layer must not change',
  modeOf: state => 'my-mode',                    // the library's name for what a call state shows
  marks: (state, t, { cx, cy, size, theme, reduce, prev, since }) => '<g>…</g>',   // pure SVG markup
  pad: (size, theme) => size * 0.5,              // room a standalone frame leaves for glows
  mount: (el, opts) => ({ setState, seek, destroy })   // optional: libraries that draw canvas / WebGL
})
mountLanesPanel(el, { theme: 'talk', orb: 'my-orb' })   // or set `orb` on a theme
```

- `marks` must be pure in `(state, t)` so films stay frame-exact. `prev` / `since` say which state it is
  changing from and when, so the adapter can transition in its own way.
- **`thinking-orbs`** (default): the library's nine discrete animations at native speed. The layer never
  tweens between z-sorted frames; a state change swaps whole frames and crossfades the two modes. The
  terminal theme rasterises the same frames onto a braille dot grid (a render target; geometry and timing
  are untouched).
- **`ice-orb`**: the canvas film's ice sphere (radial `#FFFFFF → #D6E6FF → #7FA3D6`, halo and bloom, nine
  drifting navy specks, a breath, listen rings, a talking flutter). It has continuous inputs, not modes,
  so call states only drive its `listen` and `talk` envelopes (eased); it gets no invented "thinking"
  look. It is vendored as a local module copy in `src/adapters/ice-orb/` until the standalone package is
  published, then that import is the only line that changes. `canvas` uses it by default.

## Install

```sh
npm install lanes-kit           # or vendor dist/lanes-kit.js + dist/lanes-kit.css (no build needed)
```

```js
import { mountLanesPanel } from 'lanes-kit'   // or './vendor/lanes-kit.js'
const panel = mountLanesPanel(document.querySelector('#lanes'), { theme: 'talk' })
panel.update(await (await fetch('/blackboard?call=…')).json())
panel.setCall('listening', { heard: 'Did the test run pass?' })
```

## Data contract

The kit renders the output of hermes-talk's `talk_blackboard.Blackboard.read()` directly. There is no
adapter:

```jsonc
{
  "epoch": 1,                       // bumps on every barge-in
  "entries": [{                     // current epoch only, superseded versions hidden
    "id": 7, "epoch": 1, "author": "large-1", "kind": "answer",
    "text": "End-to-end: all 40 passed; one needed a retry.",
    "confidence": 0.92, "status": "corrected",   // draft | verified | corrected
    "supersedes": 5, "superseded_by": null,
    "verified_by": "large-1",                    // present once verified
    "created": 1795908277.8, "updated": 1795908277.8
  }],
  "lanes": { "fast-1": "thinking", "large-1": "answered" },   // set_lane: thinking | answered | failed
  "reason": "barge-in",             // optional: why the epoch last bumped
  "dropped": [{ "author": "fast-2", "text": "…", "epoch": 0 }]   // optional: writes refused as StaleEpoch
}
```

- **Optional extensions** (additive; a host that sends them gets them animated): `models: {author: model}`
  (a rebind), `blocked: [{author, reason}]` (privacy filter), `council: {id, topic, seats, round, rounds,
  status}`, entry `kind: 'meta' | 'progress' | 'verdict'` with `to` / `progress`, and entry `disputes: id`.
  Lane states also accept `timeout`, `retrying`, `blocked` and `retired`. `createBlackboard()` implements
  all of them (`rebind`, `block`, `convene` / `round` / `verdict` / `closeCouncil`).
- **Lanes config (optional).** Pass `config: [{ id, role, model, label?, provider?, billing?, effort? }]`.
  `id` matches an entry `author` or a `lanes` key. Lanes missing from the config are still drawn, with
  the role guessed from the name (`fast-1` → fast, otherwise small). `CATALOG` knows a few common
  models, so a config entry can name only `model`.
- **Lane pill.** Thinking and failed come from `lanes`. Otherwise the pill follows the lane's newest
  entry: draft → answered, verified → verified, corrected → corrected. A lane that verified someone
  else's draft shows that draft's words.
- **History.** `read()` shows only the current version of each fact. The feed reducer (`feedReduce`)
  folds successive reads into a history, so it can draw what changed: superseded drafts, stale epochs
  and refused late writes. `dropped` is an optional extension; Talk logs refused writes today, and a
  host that sends them gets them drawn.
- **z0live `/v1/lanes/status`** (`{session_id, open, revision, lanes: [{role, model, resolved, state,
  researching, error, entry}]}`) is detected and accepted as-is.
- `createBlackboard()` is a small JS board with the same `read()` semantics, for demos, tests and
  films. `test/fixtures/talk-read.json` was produced by the real `talk_blackboard.py`, and the tests
  prove the JS board matches it.

## hermes-talk integration (Experimental · Lanes)

In `ui/talk-surface.js`, under the hero (`h("section", { className: "ht-hero" }, …)`), and only when the
Experimental toggle is on. Talk's panel is React supplied by the host SDK, so a ref plus an effect is
all the glue it needs. This assumes Talk exposes `Blackboard.read()` as a GET route; the
lanes-blackboard branch has the board but no route yet.

```js
import { mountLanesPanel } from "./vendor/lanes-kit.js";          // dist/lanes-kit.js, vendored
function LanesSection({ callId, live }) {
  const ref = useRef(null), kit = useRef(null);
  useEffect(() => {                                                // mount once, tear down on unmount
    kit.current = mountLanesPanel(ref.current, { theme: "talk" });
    return () => kit.current.destroy();
  }, []);
  useEffect(() => {                                                // poll the board while a call is up
    if (!callId) return;
    const tick = () => apiCall("/blackboard?call=" + encodeURIComponent(callId))
      .then((board) => kit.current.update(board)).catch(() => {});
    tick(); const id = setInterval(tick, 700); return () => clearInterval(id);
  }, [callId]);
  useEffect(() => { kit.current.setCall(/Listen/.test(live) ? "listening" : /Think/.test(live) ? "thinking" : live ? "answered" : "idle"); }, [live]);
  return h("div", { ref, className: "ht-lanes" });
}
// in the page: status && status.lanesBlackboard && h(LanesSection, { callId, live })
```

Load `dist/lanes-kit.css` beside `dashboard/dist/style.css`. Every selector is prefixed `.lk-`, so it
never restyles the host.

## Demo, scenarios and gallery

```sh
npm run demo   # http://127.0.0.1:4173/demo/?scenario=ci-triage&theme=talk&t=12.4  (?play autoplays)
               # http://127.0.0.1:4173/demo/gallery.html   every theme on one scenario + the states strip
               # http://127.0.0.1:4173/demo/stage.html?scenario=…&theme=…&t=…   1920x1080 film stage
```

Six deterministic, seekable workflows (`demo/scenarios.js`, built with `createScenario`). Content is neutral
and Talk-shaped. `window.__lanesKit.seek(t)` draws the frame at `t` exactly, for capture.

| Scenario | Length | What happens |
|---|---|---|
| `ci-triage` | 30 s | "Did the test run pass?": six lanes draft, verify and correct; a barge-in cancels epoch 0; a late write bounces; the voice answers once; lanes retire |
| `parallel-research` | 34 s | "Compare zod, valibot and arktype": seven lanes across local Qwen, Haiku, Gemini Flash, GPT, Opus and Gemini Pro fan out and converge; two large lanes disagree; one escalates to council; the verdict lands |
| `council-dispute` | 32 s | two large lanes disagree about dropping an endpoint; a three-seat council debates three rounds; the verdict corrects the earlier verified entry |
| `interrupt-storm` | 30 s | two barge-ins, epochs 0 → 1 → 2, three stale writes refused at the epoch ring, the voice recovers and answers once |
| `delegate-long-run` | 36 s | a background agent fixes a flaky test and opens a PR, posting milestones, while the voice keeps chatting about the calendar; it announces once |
| `lane-failure` | 30 s | a personal question: the privacy filter locks out a non-approved provider, a lane times out and retries on a local model (rebind), the rest verify |

`STATES` in the same file has one tiny loop per animation state, for the gallery's states strip.
`?film` still plays the original 46 s film script (`demo/film-timeline.js`).

## Tests

```sh
npm test                 # node --test: orbit math, state→mode map, blackboard, event reducers, lane history,
                         # orb adapters, scenario determinism (same t → same SVG in every theme), snapshots
npm run test:render      # headless Chromium: every scenario x every theme at its moments; asserts each state
                         # is on screen, no overflow, body text >= 14 px, no page errors
node scripts/capture.mjs # frame-exact stage capture (stills, or numbered frames for ffmpeg)
```

`npm run build` rebuilds `dist/` with esbuild. `UPDATE_SNAPSHOTS=1 npm test` re-records the snapshot
hashes after a deliberate visual change.

## Credits

- Voice orb: [thinking-orbs](https://github.com/Jakubantalik/thinking-orbs) by **Jakub Antalik**, MIT.
  The engine (`MODE_FRAMES`, `resolvePreset`) is used unmodified and inlined into `dist/lanes-kit.js`.
  The state → mode mapping follows Glide's orb.
- The orbit, spring split-out, trails and rail rows are ported from the voice-lanes canvas film and
  Glide's lane orbit.

MIT © Kevin Rajan
