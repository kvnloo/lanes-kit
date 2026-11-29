# lanes-kit × Jarvis orb: a design language for everything that is not the orb

Status: **P1 and P2 shipped in v0.2.0** (`theme: 'jarvis'`, `theme.jarvis.native`); P3 is design only. The orb is
[TheStack-ai/jarvis-orb](https://github.com/TheStack-ai/jarvis-orb) (MIT); every number below is read from its
`orb/src/orb.js` or its landing page.

| | what | where it lives |
|---|---|---|
| P1 | palette / type / motion tokens, every label >= 14 px (tracking 0.06em), lane chips and rail rows as sub-orb dots driven by `subOrbOf`, glass cards, CHANGED (the orb's rose) and NEEDS YOU treatments, the text-safe bloom gate | `src/themes/jarvis.css`, `src/jarvisDot.js`, `scripts/jarvis-look-check.mjs` |
| P2 | mote density bands instead of dotted rings (same radii), mote wakes instead of comet trails, a closed-form momentum / gravity model, conflict repulsion, backers launched and landed as clay | `src/jarvisNative.js`, `src/orbit.js`, `src/contextView.js`, `test/jarvis-native.test.js` |
| P3 | card condense from motes, bow-wave field disturbance, retrying / blocked / progress material cues | not built |

Decisions that settle the spec's open questions: CHANGED uses the orb's rose `#CC4466` (amber is for the epoch only); the
14 px floor applies to every label in the jarvis theme (tracking 0.06em); a conflict makes the two lanes push apart
(like poles); idle sag starts only after 6 s idle; the dipole field-line loops are drawn on desktop only (a phone
keeps the mote bands).

Other themes and orb families are untouched: everything here is keyed on `theme.jarvis.native` and the adapter drawing
the lanes as sub-orbs, and the non-jarvis demo screenshots are byte-identical before and after.

**The idea in one line.** The orb is a *wet, lit, slightly messy material that is always breathing*. Everything around it should be made of that material or be moved by it: density instead of strokes, wakes instead of tails, mass and viscosity instead of linear tweens, and surfaces that condense out of the same dust the orb sheds. Rings, badges, zig-zag tension lines and spinner arcs are the "lanes-kit generic look" and go away in `?orb=jarvis`.

Notation: `orb.js:N` is a line in the original `orb/src/orb.js`; `landing:N` is its `landing/index.html`; `clay.js` / `mood.js` / `scene.js` are the adapter files in `src/adapters/jarvis-orb/`; `orbit.js` is `src/orbit.js`. Lengths in "units" are lane-orbit viewBox units (rings 60/76/92/108/120, epoch ring 132, centre 144; on the phone 1 unit = 0.85 CSS px).

---

## 0. What the original actually gives us to borrow

| Ingredient | In the original | Where |
|---|---|---|
| One material, one noise | single-octave simplex, `snoise(position*1.8 + uTime*0.3)`, comment "smooth, not busy" | `orb.js:71-78` |
| Fresnel rim + iridescence | `pow(1-dot(view,n),2)`, `iriPhase = y*4 + x*3 + uTime*0.6`, three sines 2π/3 apart, alpha 0.9 | `orb.js:96-121` |
| Palette | teal `#4A9EBF`, purple `#6B4FA0`, glow `#5BB8D4`, alert `#CC4466`, flash `#00D4FF`, violet `#9B60FF/#BB80FF`, particles `#80E0FF`, disconnected `#555566/#444455/#556677` | `orb.js:152-157, 231, 418, 463-464, 359-363` |
| Ambient dust | 30 motes, radius 1.1-1.7, additive points, size 0.01, opacity 0.25, glow colour, orbit about y at `speed*0.15` rad/s | `orb.js:171-194, 280-290` |
| Event particles | 50 motes, shell 1.8-2.4, inward velocity `-1.2*pos`, damped `×0.985`/frame, fade `×0.992`/frame, size 0.05, `#80E0FF`, additive | `orb.js:219-239, 309-342` |
| Time constant | every uniform `lerp(…, 0.03)` per frame = τ 0.547 s (95 % in 1.64 s) | `orb.js:273-277`, `mood.js TAU` |
| Breathing, spin | `sin(0.6 t)*0.025`, rotation 0.06 rad/s | `orb.js:263-267` |
| Event vocabulary | memory_save, contradict, entity_update, search, compact, dispatch → glow/displacement/scale/bloom/colour targets, held 2.5-4 s | `orb.js:389-476` |
| Bloom | strength 0.12 at rest, up to 0.3; radius 1.0; threshold 0.8; "barely visible, just softens edges" | `orb.js:136-145, 250, 399-449` |
| Restraint | header: "Premium quality. Less is more. Desaturated cyan/purple + subtle bloom + minimal particles." | `orb.js:6-9` |
| Their own UI | Inter 400-700 + JetBrains Mono 400; labels 13 px / 600 / uppercase / 0.06em in teal; h2 tracking -0.035em; hover 0.3 s; fade-in 0.8 s ease; cards radius 20 px with a teal-tinted soft shadow (`0 2px 40px rgba(74,158,191,.1)`); install box radius 14 px, text `#8EE4FF`; nav `blur(20px) saturate(180%)`; a 1200 px blurred halo pulsing over 6 s | `landing:17-28, 59, 84-120, 175-181, 215-218, 148-161`; `orb/index.html:14, 77` |

What lanes-kit already got right and must be kept: sub-orbs are the original's own material (`scene.js planetOrb`), lane state cues are the original's uniforms (`mood.js subOrbOf`), the clay birth/retire (`clay.js`). The gap is everything *between and around* them: rings (`orbit.js tracks()`), dot trails (`trail()` / `planetInfo` wake), linear `springK` splits, the zig-zag conflict line (`orbit.js:539-545`), chip glyphs, flat cards.

---

## 1. Orbit paths: from hard rings to a mote field

**Now.** `tracks()` draws one dotted circle per role (`trackDash '1 6'`, stroke 0.7-1.1, opacity 0.42) plus a dashed epoch ring at r 132. It reads as a diagram laid over a living material.

**Jarvis-native.** No stroke anywhere. Each ring becomes a *density band* of the orb's own ambient dust, at the same radii (the layout does not move). Dust brightens where a lane passes and is shouldered aside by its bow wave. Optionally two pairs of sparse dipole loops show the orb's field.

**Why.** The orb's only decoration is dust (`orb.js:171-194`); the rings should be made of that dust. Their landing page never uses a hairline to describe space either, it uses blurred radial glows (`landing:37-43, 148-157`).

**Parameters** (`FIELD`, `src/jarvisNative.js`):

| | value | note |
|---|---|---|
| motes per ring | N = ring radius: fast 60, small 76, large 92, council 108, agent 124 | ≈ 340 points for 4 rings, 460 max; one additive `Points`, same material as `orb.js:185-193` |
| radial scatter | `R·(1 + 0.03·g)`, g ≈ N(0,1) seeded per ring | bands, not lines |
| size / alpha | 1.5 px × (0.7-1.3); α 0.34 × (0.55-1) | demo look has `dust 0.025`, `dustOpacity 0.5` (`mood.js LOOKS.demo`), same order |
| drift | each mote `speed ∈ [0.1,0.4]` × 0.15 rad/s, same direction as its lanes | `orb.js:182, 285` |
| gather near a lane | `α × (1 + 1.6·exp(−Δφ²/2·0.45²))`, colour → `#8EE4FF` | density *is* the cue; Δφ = angle to nearest lane on that ring |
| field squeeze | radius × `(1 + 0.045 cos 2(φ − axis))`, axis precesses with the orb spin (0.06 rad/s) | the rings feel the orb's "field" without a drawn line |
| bow wave | see §3.f | |
| dipole loops (optional) | circles tangent at the orb, `x²+y² = 2a·x`, a = 46 and 58 units, both sides; 46 motes each, α 0.16 fading in from r 46 to 66 | the "magnetic field lines bending round the orb" read; hide on phone if it crowds (P3) |
| epoch ring | 92 motes at r 132, α 0.18; on a bump it flares amber `#ffb47a` for 0.9 s (existing `flash`) | replaces the dashed circle |
| ring appears | band density fades in as its first lane splits out (existing `split`) | same as `tracks()` today |
| reduced motion | field frozen at `t = 3.1 s` (`mood.js STILL_T`), no bow | |

---

## 2. Trails: a mote wake instead of a dotted comet

**Now.** `planetInfo` keeps `m.trail = 8` samples spaced `trailDt 0.055 s × √(ω/ω_fast)`: 0.44 s on a fast lane, 0.15 s on council/agent, i.e. a 66° stub on a fast lane but only 3° (a few dots at the planet) on council/agent (`themes.js jarvis.motion`; arcs = ω × span).

**Jarvis-native.** The wake is shed matter: soft additive motes born on the lane's path, shrinking and fading, pulled slightly toward the orb, ending as part of the ring dust. Longer and sparser than today, scaled by clay mass, so lap speed reads in a still frame.

**Why.** It *is* the original's particle system: additive points, `#80E0FF`-family colour, fade `×0.992/frame` (`orb.js:321, 326`), inward damping `×0.985/frame` (`orb.js:316-318`). `scene.js` already draws shed motes with the same dot texture (`dotTex`); this spec only retunes their life, size and alpha curve.

**Parameters** (`WAKE`):

| role | life (s) | motes | arc swept (ω·life) | |
|---|---|---|---|---|
| fast | 0.95 | 16 | 143° | today: 8 dots over 0.44 s = 66° |
| small | 1.35 | 14 | 101° | today 0.31 s = 23° |
| large | 1.9 | 12 | 71° | today 0.22 s = 8° |
| council | 2.6 | 10 | 49° | today 0.16 s = 3° |
| agent | 3.0 | 10 | 56° | today 0.16 s = 3° |

- Mote *k* of N has age `(k+½)/N · life` and sits at the lane's own closed-form position at `t − age` (the existing `trailPoint`), so frames stay seekable.
- Alpha `α(u) = 0.9·(1−u)^1.4`, `u = age/life` (0.86 → 0.31 at half life → 0.01 at the end; dies exactly at life end).
- Size 3.2 → 1.2 px, × (0.85-1.15 seeded) × (0.8 + 0.2·mass^⅓).
- Inward settle `× (1 − 0.05(1 − e^(−age/0.9)))`; lateral jitter ±1.6 units growing with age.
- Colour: `lerp(#5BB8D4 → role tint, 0.4)` (the existing `SUB_TINT.glow` lean), brighter toward `#8EE4FF` when young (`(1−u)·0.55`).
- A thinking lane lengthens its wake ×1.6 (existing); a stalled lane stops emitting (existing `hold`) and its wake finishes fading in place.
- Budget: ≤ 16 per lane, `MAX_WAKE = 16`, `MAX_PLANETS = 24` (`scene.js`) already allow it (384 points).

---

## 3. Momentum and gravity: one closed-form model

Everything is a pure function of `t` and the event ages already present in `planetInfo` (`ages`, `stateAt`, `hold`, `conflict`). No integrator, no per-frame state, so seek, film and reduced-motion keep working (README: "the same `(state, t)` always gives the same bytes").

**Why.** The orb itself is a first-order system with τ 0.547 s (`orb.js:273-277`) and a deliberately slow breathing; the clay births are springs with measured constants (`clay.js CLAY`). Lanes that obey no mass and no inertia are the one part of the scene that is not material.

**Mass.** Clay volume by role: fast 0.6, small 1.0, large 1.8, council 3.0, agent 3.4. Sub-orb radius ∝ mass^⅓ (fast ×0.84 … agent ×1.50). Lap speed stays as it is (`PERIOD` 2.4/4.8/9.6/19.2/19.2 s: seamless 19.2 s loop, fast races, council drifts). Momentum time constant `τm = 0.10 + 0.22·√mass` s: fast 0.27, small 0.32, large 0.40, council 0.48, agent 0.51.

**a. Orbit speed changes carry momentum.** A step Δω in a lane's target speed at `t0` moves the angle by
`θ(t) = θ_target(t) − Δω·τm·(1 − e^(−(t−t0)/τm))`.
A stall (timeout/failure) is Δω = −ω, so the lane *coasts* ω·τm before it stops (fast 41°, small 24°, large 15°, council 9°, agent 9°) instead of freezing on the frame (`laneClock` today subtracts the hold interval hard). Resume is Δω = +ω and it spins up with the same lag. Continuous in angle and speed (asserted in the test).

**b. Ease in/out like viscous clay.** Entering/leaving a ring uses critically damped `x(u) = 1 − (1 + u/τ)·e^(−u/τ)` (no overshoot), `τ = 0.18 + 0.07·mass` s: fast 0.22, small 0.25, large 0.31, council 0.39, agent 0.42. This replaces the underdamped `springK` for *position* (`laneSplit`). The spawn itself keeps clay.js's underdamped spring (w 7.2, z 3.9, launch 6): that overshoot is the pinch-off, and it is the only overshoot in the system.

**c. Gravitational sag when idle.** `idle` = seconds since the last event or state change touching the lane. Radius `ρ = R − min(cap, R·0.035·√mass)·(1 − e^(−idle/2.5))`, plus a droop `+0.9·mass·(1 − e^(−idle/2.5))` units downward on screen. Asymptotes: fast 1.6, small 2.7, large 4.3, council 6.6, agent 6.7 units, capped at 6.7 (0.42 of the 16-unit ring gap, so rings never touch). The orb's breath couples in: `−R·0.4·0.025·sin(0.6t − atan(0.6·0.547))` (≈ 1 %). Any event snaps `idle` to 0 and the lane lifts back with the viscous ease in b.

**d. Attraction on absorb.** A packet/progress event (the orb's `memory_save`) pulls the lane inward by `−R·0.08/√mass·(age/0.28)·e^(1 − age/0.28)`: peak at 0.28 s (fast 6.2 units, small 6.1, council 5.0), back to rest by ~1.6 s. Simultaneously the orb does its own absorb (scale 1.1, glow 0.8, bloom 0.25, 50 motes falling in: `orb.js:394-400`, `mood.js REACTIONS.absorb`).

**e. Repulsion on conflict.** Like poles: the two lanes push *apart* along their separation axis, momentum-weighted, `d_i = D·m_j/(m_i+m_j)`, `D = 7·k(t)·(1 + 0.25·sin 9t)` units, k = smoothstep 0.45 s in/out around the existing `conflictK` window; fast-vs-council moves 7.3 vs 1.5 units (m·d equal; asserted). Today they tug *toward* each other with a zig-zag line (`orbit.js:524-546`). In jarvis, the line is replaced by 14 motes streaming between the pair along a lens-shaped curve that bows *outward* (iron filings between like poles); the two sub-orbs take the orb's contradiction material (`alertMix 0.8`, displacement 0.28: already in `subOrbOf`).

**f. Field disturbance as a sub-orb passes.** A ring mote at relative vector **r** from a sub-orb with direction **v**: `Δ = a·mass^⅓·exp(−|r|²/2σ²)` pushed away from the body, plus a sideways drag `−v·0.5·Δ` on the trailing side; σ = 7 units, a = 2.4 units (peak push 1.5 units at 7 units distance for small). Beyond ~3σ the field is untouched (asserted). This is what makes the bands visibly part-and-close behind a lane.

**g. Seek safety.** `θ`, `ρ` and the pushes are all evaluated from `(t, event times)`. The only dependence on history is the list of step times already stored on the lane (`hold`, `stateAt`, event `at`).

---

## 4. Lane state cues in the sub-orb's own material (no badges)

**Now.** `mood.js subOrbOf` already maps thinking/verified/conflict/write/stalled onto the sub-orb. The chip row still ends in a glyph (✓, ⟳, ⊘, ⋯, ●), and a few states (retrying, blocked, progress) still draw badges on the planet (`planetMarks` spinner arc, padlock, progress ring) in non-orb adapters.

**Jarvis-native.** One material channel per state, at the original's numbers, shown identically on the orbiting sub-orb *and* on the chip dot (the chip dot is driven by the same `subOrbOf` output, so they cannot disagree). The glyph stays only in the accessible name/`title`.

**Why.** `orb.js` already speaks in uniforms; the ones the orb uses for events are exactly the ones a lane needs: `uColor1/2`, `uGlowIntensity`, `uDisplacement`, `uAlertMix`, `uScale`.

| state | channel | numbers | source |
|---|---|---|---|
| idle | glow rest | glow 0.3, displacement 0.06 (sub-orb), iridescence rides | `orb.js:155, 208` |
| thinking | colour band shift to violet, +rough, −10 % size | `#9B60FF`/`#BB80FF`, displacement ×1.6, glow 0.7, scale ×0.9 | `orb.js:461-470` |
| verified | cyan flash + swell | `#00D4FF`, scale ×1.15, displacement ×1.8, glow 0.7, 1.2 s | `orb.js:412-420` |
| written (packet/progress) | glow + swell | glow 0.8, displacement ×1.5, scale ×1.1, 0.6 s | `orb.js:394-400` |
| conflict / corrected | contradiction overlay, roughest surface | `uAlertMix 0.8` toward `#CC4466`, displacement ×1.9, glow 0.7 | `orb.js:403-410` |
| stalled / timeout / refused / parked | the original's *disconnected* grey, calm | `#555566/#444455`, glow 0.1, displacement ×0.4, scale ×0.8; the wake stops | `orb.js:359-363, 353-354` |
| blocked (privacy) | frosted, still: matte | iridescence 0 (`uIriBase`, `uIriFresnel` → 0), alpha 0.5, grey ×0.6; no padlock | new, uses existing uniforms |
| retrying | lumpy shiver | displacement `0.06 + 0.14·(0.5 + 0.5·sin 2π·3t)` (3 Hz), glow 0.4; replaces the spinner arc | new, uses existing uniforms |
| progress p | colour band rises | `uColor1 → lerp(c1, c2, 0.6·p)`; no ring | new, JS only (no shader change) |
| away | half alpha, wake off | alpha 0.5 | existing |

Chip dot = 15 px sub-orb: `radial-gradient` core (c1→c2, role lean 24 %/18 %), `inset` fresnel rim, tint glow `box-shadow` driven by the same `glow` cue (replaces `.lk-chip-flash` ring), `transform`-only wobble (6.3 s) whose amplitude is the `displacement` cue. Static for idle/stalled/blocked; at most 12 dots animate at once.

---

## 5. Context-board cards and lane chips

**Now.** Flat dark cards with a 1 px hairline, a 2 px warn-orange left border on CHANGED, an accent hairline on NEEDS YOU, 8 px solid role dots for backers, a height-grow + crossfade on promotion (`contextView.js`, `base.css:299-379`).

**Jarvis-native.**

- **Surface (glass, not blur).** Fill `rgba(120,170,255,.045)` + a top sheen `rgba(142,228,255,.075) → 0 → rgba(107,79,160,.03)`, hairline `rgba(140,180,230,.15)`, radius 12. No `backdrop-filter` (it janks over a moving canvas on phones). Their landing's soft teal shadow idea becomes `0 0 24px rgba(74,158,191,.08)` on promoted cards only.
- **The iridescent palette, sparingly.** The cyan → violet → mint hairline (`jarvis.css` header rule already uses it) appears only on: the newest promoted card (first 0.9 s, then fades), NEEDS YOU (always), a pressed chip (static 0.6). Phase `0.6 rad/s` (10.5 s period) like `iriPhase`, so it drifts at the orb's own speed. Never on resting cards.
- **Backer dots = tiny sub-orbs.** 9 px, same recipe as the chip dot, role tint 24 %. They launch from the lane chip as clay: stretch along velocity 1.45 → 1 over 0.5 s, spring w 7.2, z 3.9, launch 6 (`clay.js CLAY.small`), 18 px arc, land with a ripple (`RIPPLE 0.028 · cos(9x)·e^(−x²/0.2)` → a 24 px expanding ring at 0.35 α).
- **A conclusion card condenses from motes when promoted.**

  Timeline (s): 0.00 OPEN line stays (dashed); 0.05-0.55 46 motes fall in from the lane-chip side on the orb's inward law `p(t) = target + (start − target)·e^(−6.3(t − t0 − δ))` (δ ≤ 0.22; the orb's own is `e^(−0.9t)` over 3 s, sped up to fit; `orb.js:336`); 0.30-0.85 glass fill follows the absorbed share (smoothstep) and the dashed outline fades; 0.68 one hairline sweep (iridescent, α 0.28, once); 0.62-1.02 text resolves (opacity, translateY 5 → 0 px; **no blur on text**); 0.55 / 0.71 backers land (b = 0.16 s apart); 1.4 s end to end, text readable from 0.8 s. Motes fade over their last 26 px (orb absorbs at r < 0.78: `mood.js ABSORB_R`). Rendered by the pure renderer as 46 absolutely positioned `<i>` elements with closed-form transforms (film-exact, no canvas needed).
- **CHANGED reads as the orb's contradiction.** Surface takes the orb's alert overlay at 0.35 of its 0.8 (`#CC4466`), left edge a 24 px rose gradient (not a border), tag in `#ff8aa6` (9.4:1; `#CC4466` itself is 4.6:1 on black, too thin for 14 px), WAS line struck in rose, decays over the existing 1.6 s `--lk-hl`. Warn amber stays for epoch/bump only.
- **NEEDS YOU reads as the orb listening.** Full iridescent hairline, tinted fill `rgba(91,184,212,.07)`, and the surface *layer* breathes ±0.8 % on `sin 0.6t` (the orb's `listen` mood: displacement 0.12, glow 0.4 → `mood.js HELD.listen`). Text never scales (it sits above the breathing layer). Primary button = pill with a teal→violet fill at 0.35 α and a `#8EE4FF` rim; secondary = ghost pill.
- **Lane chips.** Pill 40 px, radius 999 (existing), glass fill; the left dot is the sub-orb above; the right glyph is removed (state is the dot). A pressed chip gets the 0.6 static iridescent hairline; `lk-chip-flash` ring is replaced by the dot's own glow.

---

## 6. Typography, palette, bloom, motion

**Type** (from their landing, `landing:17-28, 59, 84-120`): Inter 400/500/600 (the kit loads no fonts; hosts provide it; keep the existing stack with `system-ui` fallback), JetBrains Mono 400 for tags, ids and numbers. Display: Inter 600 at ≥ 18 px with tracking −0.01em (their −0.035em is for 28-80 px headlines; do not use below 24 px). Body 15-16 px / 500. Tags: mono **14 px**, uppercase, tracking **0.06em** (their label tracking; the current 0.1em at 12 px would be 17 % wider at 14 px). Labels in their style are uppercase 600 teal; ours stay muted (`#8a97ab`) except NEEDS YOU / CHANGED.

**Palette tokens** (`--jv-*`, mapped onto the existing `--lk-*`); contrast measured on `#000` / panel `#07080c` :

| token | value | role | contrast |
|---|---|---|---|
| `--jv-teal` | `#4A9EBF` | band/gradient start, rare text | 6.9 / 6.6 |
| `--jv-purple` | `#6B4FA0` | gradient end, surfaces only | 3.25 / 3.1 (never text) |
| `--jv-glow` | `#5BB8D4` | accent (replaces `#4fd4ee`), dust, rims | 9.3 / 8.8 |
| `--jv-holo` | `#8EE4FF` | highlight, NEEDS YOU tag | 14.7 / 14.0 |
| `--jv-violet` / `-hi` | `#9B60FF` / `#BB80FF` | thinking / violet text | 5.5 / 7.6 |
| `--jv-flash` | `#00D4FF` | verified flash | n/a (fill) |
| `--jv-alert` / `-text` | `#CC4466` / `#ff8aa6` | contradiction fill / CHANGED text | 4.6 / 9.4 |
| `--jv-grey` | `#555566`, `#444455`, `#556677` | stalled fills | 2.9-3.6: fills only, never text |
| `--jv-ink` / `--jv-mute` | `#eef6fb` / `#8a97ab` | text | 19.2 / 7.1 |
| mint `#7fe8c8` | OK marks only | not in the original palette, kept as the iridescence's third hue | 14.3 |

**Bloom limits (text stays crisp).** Bloom lives only in the orb canvas (strength 0.12 idle, peak 0.3; radius 1.0; threshold 0.8: `orb.js:139-145`). Rules: (1) all text is DOM above the canvas, never drawn into it; (2) the canvas box ends ≥ 24 px above the first text row with a feathered edge (`mask-image: radial-gradient(...)`); (3) gate: the luminance under any text rect, read back from the canvas plus theme wash, must stay ≤ **0.087** (≈ sRGB 83) for `#eef6fb` text to keep 7:1, and ≤ **0.029** (≈ sRGB 47) under `#8a97ab` muted text to keep 4.5:1; (4) never exceed the original's 0.3 bloom, and the `compact` reaction (glow 0.9) is the worst case to test; (5) dust and wake motes are additive and capped at α 0.95; none sit under text rows.

**Motion tokens.**

| token | value | origin |
|---|---|---|
| `--jv-tau` | 547 ms | `orb.js` 0.03/frame @60 fps; ambient state shifts (glow, hue); 95 % in 1.64 s |
| `--jv-dur-tap` | 160 ms | press feedback (landing hovers use 300 ms: `landing:65`) |
| `--jv-dur-base` | 440 ms | existing theme `ease 0.45` (kept) |
| `--jv-dur-fade` | 800 ms | landing `fade-in` (`landing:116-120`), entrances of rows |
| `--jv-dur-condense` | 1400 ms | §5 |
| `--jv-breathe` | 10.47 s (0.6 rad/s) | `orb.js:267`; hairline phase, NEEDS YOU breath |
| `--jv-hold` | 2.5 / 3.0 / 3.5 / 4.0 s | event holds `orb.js:393-431`; how long a reaction colours a lane |
| `--jv-ease-viscous` | `linear(0, 0.035, 0.116, 0.218, 0.324, 0.427, 0.521, 0.604, 0.676, 0.736, 0.787, 0.829, 0.863, 0.891, 0.914, 0.932, 0.946, 0.958, 0.967, 0.974, 0.98, 1)` over 1.1 s | critically damped τ = 0.18 s, no overshoot: layout, enter/leave |
| `--jv-ease-clay` | `linear(0, 0.241, 0.47, 0.676, 0.85, 0.987, 1.089, 1.157, 1.196, 1.21, 1.206, 1.188, 1.162, 1.131, 1.1, 1.069, 1.042, 1.019, 1.001, 0.988, 0.979, 0.974, 0.972, 0.973, 0.975, 1)` over 1.0 s | `clay.js CLAY.small` (w 7.2, z 3.9, launch 6; 21 % overshoot): spawn and backer landing only, never layout |
| spring table | fast `w 8.5 z 4.4 e0 1.5` · small `7.2/3.9/1.42` · large `6.0/3.4/1.3` · council `5.6/3.2/1.26` · agent `5.4/3.1/1.24` | `clay.js CLAY` |
| reduced motion | one still pose at t = 3.1 s; field and wakes frozen, no breath, hairline static | `mood.js STILL_T` |

---

## 7. What must NOT change

1. **lanes-kit is a layer, not a replacement** (README "Orb adapters"). We never touch the orb's own shader, colours, bloom, noise or reactions; every new thing is outside the orb or is a lane's sub-orb driven by the original's own uniforms. Other themes and adapters render exactly as today: all of this is keyed on the `jarvis` theme/adapter (`theme.motion.mass`, `theme.cards = 'orb'`), defaults off.
2. **Pure renderers.** `renderX(state, t)` stays a pure function returning a string: same input, same bytes. No hidden state, no `Math.random()` (seeded `rng` only), no per-frame integrators. The mount keeps its 30 fps cap, tab-hidden pause, hover pause, `prefers-reduced-motion` still frame. No fonts loaded, no network, `.lk-` prefix on every selector, `dist/` committed.
3. **The phone layout.** Same rows, order, heights and x-extents (chips grid and cards both span 16-374 px at 390 px; chips 40 px; card heights 44/64/84/72; sheet at the bottom). Mote bands sit on the old ring radii.
4. **Legibility ≥ 14 px.** Every readable string in the jarvis theme is ≥ 14 px (the kit today has 11-13 px labels: `base.css` tags 12, confidence 12, chips 13, counts 13, sheet 12; raising them is part of P1). Contrast ≥ 4.5:1 for text, ≥ 3:1 for non-text. Tap targets ≥ 40 px (44 for lone buttons). Text never animates scale or blur. State is never colour-only (the title/aria-label keeps the glyph word).
5. **Perf budget.** One extra additive `Points` draw (≤ 460 field + ≤ 384 wake + 216 shed + 50 burst + 30 ambient ≈ 1.1 k points); no `backdrop-filter` on cards; ≤ 2 animated gradient hairlines at once; chip/backer wobble is transform-only and ≤ 12 animated dots; the condense is 46 `<i>` for 1.4 s. Measure on the S25 and a Pixel profile with the touch-frame A/B method (a real CDP touch pan + pinch, frame times p50 / p90 / p99): p99 frame within 2× of the current jarvis theme, no frame > 33 ms added by the field.
6. **Epoch, council and slate semantics.** Rings still mean role, one dot = one lane, the epoch still shows a bump. Only the *material* of those marks changes.

---

## 8. Prioritised implementation list

Effort = one engineer-day (incl. tests and one rendered-qualification pass), estimates not measurements.

**P1: material and tokens (≈ 3 d). Big visible change, low risk, no motion model.**
1. `jarvis.css` tokens, type scale, ≥ 14 px lift for tags/conf/chips/counts, tag tracking 0.06em, `--jv-*` motion tokens + the two `linear()` easings. 0.5 d
2. Chip dot as sub-orb driven by `subOrbOf` output (CSS vars from the renderer), drop the trailing glyph visually, keep `title`/aria. 1 d
3. Glass card surface, backer dots as tiny sub-orbs, CHANGED (rose) and NEEDS YOU (breathing surface layer, iridescent hairline). 1 d
4. Bloom gate: canvas feather + luminance read-back test under text rects (0.087 / 0.029). 0.5 d

**P2: orbit field, wake, momentum (≈ 4.5 d). The part that makes it move like the orb.**
5. Mote ring field replaces `tracks()` for jarvis (one `Points`, seeded, gather near lanes, epoch dust ring). 1 d
6. Wake retune (life/size/alpha/colour per role, table in §2). 0.5 d
7. Momentum model behind `theme.motion.mass`: stall coast, viscous enter/leave, idle sag, absorb pull; ported to `src/jarvisNative.js` with `test/jarvis-native.test.js`. 2 d
8. Conflict repulsion + streamline motes replacing the zig-zag line. 0.5 d
9. Backer-dot clay landing + ripple. 0.5 d

**P3: condense, field disturbance, extras (≈ 4 d).**
10. Card condense from 46 closed-form `<i>` motes, 1.4 s. 1.5 d
11. Bow-wave field disturbance and optional dipole loops (phone: off by default if it crowds). 1 d
12. Retrying/blocked/progress material cues (no shader change). 0.5 d
13. Qualification: phone UX gate (rule: no sideways scroll, targets ≥ 40 px), frame budget A/B on S25 + Pixel, re-render the 12 s film and the clay strips with the new field. 1 d

---

## 10. Implementation notes (v0.2.0)

- The mote field, the epoch dust, the dipole loops and the wakes are drawn as SVG in the lane orbit, not as a WebGL
  `Points` draw: that keeps per-mote size and alpha exact (the wake shrinks 3.2 to 1.2 px), costs a few dozen `<path>`
  elements (a band is bucketed into zero-length round-capped strokes by colour, alpha and size) plus at most 16
  `<circle>` per wake, and stays a pure function of `(view, t)` like every other mark. The three.js scene still draws the
  orb, the lane sub-orbs, the clay lobes and the shed motes.
- Gravity, the stall coast and the viscous enter ease are in `orbit.js` behind `theme.motion.mass`; conflict repulsion,
  the field, wakes and loops behind `theme.jarvis.native` (the jarvis theme sets both). `src/jarvisNative.js` holds the
  closed-form pieces and `test/jarvis-native.test.js` the invariants (determinism, speed and mass order, stall
  continuity, `m d` conserved on a conflict, sag zero before 6 s and capped under half a ring gap, budgets).
- The bloom gate is `npm run test:bloom` (`scripts/jarvis-look-check.mjs --only=bloom`): it makes every text colour
  transparent, reads the pixels under each text rect back and fails above 0.087 (fg) / 0.029 (muted) / 4.5:1 for any
  other text colour. `npm run test:look` checks the 14 px floor, tracking, the chip dots, the rose CHANGED and the
  field on desktop and a phone.
