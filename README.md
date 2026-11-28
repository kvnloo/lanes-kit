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

### Themes

`theme: 'talk'` matches the hermes-talk panel: dark glass, `#2a2a2a` borders, `#8b8b8b` muted, blue
`#3b82f6` accent, and the green / amber / red status colours. It reads the host's `--border`,
`--muted-foreground`, `--foreground` and `--ht-accent` first. `theme: 'canvas'` is a navy and ice look
with a soft orb glow. Every colour is a CSS custom property on `.lk-root[data-lk-theme]`. SVG frames
carry literal colours, so they stay correct when rasterised on their own.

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

## Demo

```sh
npm run demo        # http://127.0.0.1:4173/demo/  (?t=12.6 seeks, ?play autoplays, ?theme=canvas)
```

A deterministic, scripted call of about 27 s. The orb starts idle, then the user asks "Did the test
run pass?" (listening). Six lanes spin up one by one: 2 fast, 2 small, 1 large and a council. A fast
lane drafts, the large lane verifies one draft and corrects another (the correction supersedes the
draft). The voice starts answering, the user barges in, the epoch bumps, the old entries fade, and a
late write is visibly dropped. The lanes then report on the new question, and the voice answers once.
`window.__lanesKit.seek(t)` draws the frame at `t` exactly, for capture.

## Tests

```sh
npm test                 # node --test: orbit math, state→mode map, blackboard supersede/stale, snapshots
npm run test:render      # headless Chromium (playwright-core): seeks the demo, asserts, screenshots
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
