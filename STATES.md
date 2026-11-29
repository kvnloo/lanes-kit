# Animation states

Every motion in lanes-kit is caused by something arriving: a board write, a status flip, an epoch bump, a
lane state change, a council record. `src/fx.js` derives one event per cause from two successive
`Blackboard.read()` JSONs (`fxFromReads(prev, next, at)`), and the pure renderers draw each event as a
function of `t - event.at`. Nothing just appears: rows, entries, pills, labels and orb modes all enter,
leave and crossfade over the theme's ease (`theme.motion.ease`, 0.42-0.45 s). The live store and the
scripted scenarios share this path (`script.buildView`), so a film and a real call animate the same way.

Taste rules the table follows: colour carries meaning (hue = provider, ring = role, tone = state); fast lanes
lap fast and slow lanes slow; planets are plain dots with trails, never small orbs; the voice orb stays big
and alone in the middle; thinking-orbs frames play at native speed and are never interpolated, a mode change
swaps whole frames and crossfades them; the ice-orb only moves its own continuous inputs.

| State | In the code (board field / event) | Animation | Orb mode (thinking-orbs) | Duration |
|---|---|---|---|---|
| Lane spawn | lane first appears (config `since`, or first read) · fx `think` at spin-up | planet springs out of the orb on the theme's spring (overshoot per theme: glass/synth bouncy, terminal none); a ring opens at the orb's rim; peers on the ring ease apart (sine, 1 s, no jumps); the rail row slides in | `dispatching` → working | split 0.9-1.5 s by theme; seats 1 s |
| Lane thinking | `lanes[id] = 'thinking'` | glow pulses at the theme's pulse rate and grows in over the ease; the comet trail grows 1.6x longer; rail shows three blinking dots; pill crossfades to THINKING | `thinking` → solving | loops |
| Streaming words | entry text arrives (`textAt`) | the lane's words arrive in the rail at speech speed (3.2 words/s), each word fading in over 0.25 s, then the closing quote; the voice caption streams at ~15 chars/s | (unchanged) | length of the text |
| Draft landed | new entry · fx `packet` | a packet (lane hue) flies from the planet to the BOARD slate along a curve; the slate glows in that colour; the feed entry lands only then, sliding down with a flash in the lane's colour; a write ring rings out from the planet | (unchanged) | flight 0.75 s, entry 0.44 s, flash 0.7 s |
| Verified | entry `status: draft → verified`, `verified_by` · fx `verify` | a ring locks round the verifier (arc sweep 0→360°), a check draws inside it, a dotted beam links verifier and author, an OK packet flies to the board; on landing the status crossfades to ✓ VERIFIED BY ROLE and a light sweep crosses the entry | `verified` → weaving | ring 0.45 s, hold to 1.4 s; sweep 0.7 s |
| Corrected / superseded | new entry with `supersedes` · fx `correct` | the replaced lane's planet is struck (X draws, ring closes on it); a warn packet flies to the board; the old entry holds its slot until the packet lands, then the correction takes the slot: old words strike left→right and slide under, new words fade in; the replaced lane's row keeps its words struck and says “Replaced by LARGE.” | `corrected` → shaping | strike/morph 0.44 s |
| Conflict | new entry with `disputes` · fx `conflict` (target = the disputed entry's verifier, else its author) | the two planets tug toward each other on a wavy warn tension line until a verdict, council close or bump; the entry is tagged DISPUTES ROLE | `conflict` → shaping | in/out 0.45 s, holds until resolved |
| Council convene | `council` record appears · fx `council-start` | the council lane's planet unfolds into seats: three seat rings (provider hues) spring onto the council track one by one, dotted chords to the orb; label COUNCIL · CONVENING | `council` → weaving | 0.9 s, seats staggered 0.14 s |
| Council rounds | `council.round` changes · fx `council-round` | a pulse runs seat to seat round the ring, each seat flashing as it passes; label ROUND n / 3 | `council` → weaving | 0.9 s per round |
| Council verdict | `council.status = 'verdict'` + entry `kind: 'verdict'` (usually superseding an entry) · fx `council-verdict`, `verdict` | each seat sends a packet into the orb, the orb rings OK, a verdict packet flies to the board; the verdict card lands with a double rule and VERDICT · 3 SEATS · 3 ROUNDS; on `closed` the seats fade and the planet returns | `verified` → weaving, then `corrected` if it overturned an entry | 0.55 s converge, 0.6 s ring, close 0.6 s |
| Escalation | entry `kind: 'meta'`, `to: <lane>` · fx `escalate` | a diamond meta packet arcs from the small lane to the target lane, which flares on arrival and starts thinking; the card says ESCALATED → ROLE; the row says “Escalated to ROLE.” | `escalating` → searching | flight 0.75 s, flare 0.6 s |
| Barge-in | `epoch` bumps (`reason: 'barge-in'`) · fx `bump` | a warn shockwave expands from the orb to the epoch ring, which flashes; the EPOCH label crossfades n-1 → n; packets still in flight from the old epoch void (dissolve with a dashed burst); old entries crossfade down to CANCELLED; an epoch divider grows from the centre | `barge-in` → connecting | shockwave 0.65 s, fade 0.9 s |
| Stale write refused | write refused as StaleEpoch (`dropped[]`) · fx `refused` | the packet flies out, hits the epoch ring (red arc flash at the hit point) and bounces back inward, turning red and fading; the feed shakes in a struck LATE · REFUSED (EPOCH 0 < 1) entry | (unchanged) | 0.55 s out, 0.6 s bounce |
| Lane timeout / error | `lanes[id] = 'timeout'` (or `failed`) · fx `error` | the planet stops where it is (its orbit clock holds), crossfades to the error tone, gets a dashed red ring and a clock mark; pill TIMED OUT; row: “No answer in time.” | `error` → still, error ink | 0.44 s crossfade, holds |
| Retry | `lanes[id] = 'retrying'` · fx `retry` | the planet resumes from where it froze; a warn arc spins round it; row: “Timed out on X. Retrying on Y.” | `thinking` → solving | spinner loops |
| Lane rebind | `models[id]` changes · fx `rebind` | the model name flips like a card (old folds away, new unfolds), badges update, the planet crossfades from the old provider's hue to the new one with a dashed swap ring | (unchanged) | 0.44 s flip, 0.9 s ring |
| Privacy block | `blocked[]` + `lanes[id] = 'blocked'` · fx `block` | a padlock springs onto the planet, which shakes once and dims to 42%; pill BLOCKED; the feed shows a dashed lock card PRIVACY · NOT SENT with the reason | (unchanged) | shake 0.5 s, lock 0.6 s |
| Long run progress | entry `kind: 'progress'`, `progress` 0..1, each milestone superseding the last · fx `progress` | a progress arc fills round the agent planet; each milestone flies a packet; one card grows a checklist and a bar that eases to the new value; the rail row shows the bar | `working` (voice free to chat) | 0.75 s flight, 0.44 s fill |
| Lane retire | `lanes[id] = 'retired'` · fx `retire` | the planet spirals back into the orb (half a turn while its split eases to 0), the orb's rim rings once as it is absorbed; the row slides out and collapses | (unchanged) | 0.9 s |
| Voice speaking | `call.state = 'answered'` / `speaking`, `call.said` | the orb crossfades to its speaking mode (thinking-orbs composing; ice-orb talk flutter); the caption under it streams at speech speed with each word fading in | `answered` → composing | words at ~15 chars/s |
| Listening | `call.state = 'listening'`, `call.heard` | listen rings ripple out of the orb; the heard line streams at the caller's pace | `listening` → listening | loops |

Durations are the defaults in `FX_DUR` (`src/fx.js`) and `theme.motion`. Reduced motion
(`prefers-reduced-motion` or `reduce: true`) draws each state's end frame with no movement.
