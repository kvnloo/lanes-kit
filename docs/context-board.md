# Context board (board v2): design proposal

Status: design preview on the local branch `context-board-v2`. v1 (the full blackboard feed) is still the
default everywhere; v2 is opt-in with `mountLanesPanel(el, { board: 'v2' })` and a view that carries
`context` (a `contextTimeline()`). Demo: `demo/?scenario=context-board` (v2) and `&board=v1` (the same call
on the classic feed). Seekable: `&t=26.4`.

## Why

The v1 board lists every lane write: drafts, verifies, corrections, cancelled epochs. On a phone that is a
scrolling log the user has to read to know where things stand, which pulls them out of the conversation.
The context board keeps only the few conclusions that matter right now, one per part of the question, and
lets everything else live where it came from (the lanes) or fade (earlier topics).

## Rules

1. **Cards are conclusions per question slot, not lane outputs.** The editor splits a question into slots
   ("Did the run pass?", "Why did CI go red?"). Each slot shows one card: a one-line claim, confidence, and
   small backer dots in the lanes' role colours. Agreement raises confidence (a dot is added); it never adds
   a card.
2. **Drafts stay off the board.** A lane's draft lives in its chip (phone) or its rail row's state pill
   (desktop; the v2 rail shows state only, no answer quotes). A claim is promoted only when it is verified
   or two independent lanes agree (`editSlot`).
3. **Hard cap, ranked.** At most 4 visible cards on the phone and 5 on desktop (`CB_LAYOUT.*.cap`, applied
   with `contextBoard(state, t, { cap })`; the state's own `cap`, 3-5, is the ceiling), ranked: relevance to
   the current question > needs action > confidence. Overflow goes to the Earlier shelf.
4. **Kinds:** NEEDS YOU (a decision or approval, pinned on top, and kept pinned across topic changes until it
   is answered) / CONCLUSION / OPEN (one line: "Why CI went red · Opus checking") / CHANGED (revised after
   the user heard it; brief warn highlight, old value struck).
5. **Ephemeral.** Cards belong to the current topic. On a topic change they slide down to the Earlier shelf,
   which fades after `fadeAfter` seconds (180 by default); an unanswered NEEDS YOU card stays on the board
   instead. A barge-in still bumps the epoch and voids in-flight work. At call end the board is discarded
   unless the user says "keep that", which keeps the current topic's cards only (a "Kept to notes" toast).
6. **Heard-tracking.** Each card knows whether the user heard its current version. Unheard cards carry a
   small accent dot. The voice speaks only new or changed cards. A correction to a heard card is the only
   interrupt ("Actually, 3 were skipped, not 0."); its new claim starts with no backers and re-earns its dots
   (evidence from before the correction does not count). A correction to an unheard card silently replaces
   it.
7. **The editor merges, it does not append.** Lane evidence flies into the card as dots, each from its own
   lane's chip (phone) or rail row (desktop); the card grows from OPEN to CONCLUSION; nothing new is stacked.

## Layout

Phone: unchanged (status strip, orb, caption, lane chips, the board, the history sheet). Desktop (v0.2.0): the orb is
the hero in the left column (drawn 1.2x larger inside its rings, vertically centred, no unlabelled slate; the
orbit's ring carries the one EPOCH label); the right column holds the lane rail (role, model, badges, state pill;
no answer quotes), the board under it and, under the board, the "What the voice sees" panel, closed by
default (`mountLanesPanel(el, { dev: true })` or `?dev=1` opens it). Its text crossfades when the readout
changes. The two columns come out about as tall as each other, so there is no empty column.

## Slotting in Talk (next step)

Talk does not split questions into slots yet. The plan: start with simple deterministic rules in the
blackboard code, and add a small model editor step later. No Talk change is part of this preview.

## Data

`src/context.js` is a pure reducer: `contextReduce(state, event) -> state`, with `contextTimeline(events)`
for seekable snapshots. Events: `topic`, `ask`, `slot`, `work`, `evidence`, `decision`, `resolve`, `speak`,
`heard`, `read`, `bump`, `end`. A card holds `slot` question, `kind` (derived by `cardKind`), `support[]`
(one entry per backing lane), `confidence` (noisy-OR of the backers, damped by `LANE_WEIGHT`, floored at
`VERIFIED_FLOOR` when verified), `heardAt` / `heardVersion`, `topic`, and `history[]` (superseded claims,
kept as evidence under the card).

`readContext(state)` is the compact shape `read_blackboard` would hand the voice:

```json
{
  "topic": "CI run",
  "cards": [
    {"id": "run", "kind": "changed", "slot": "Did the test run pass?", "claim": "Passed: 212 tests, 3 skipped", "confidence": 0.85, "backers": ["agent"], "verified": true, "heard": false, "was": "Passed: 212 tests, 0 skipped"},
    {"id": "ci-red", "kind": "conclusion", "slot": "Why did CI go red?", "claim": "A flaky end-to-end test; it passed on retry", "confidence": 0.85, "backers": ["agent", "large"], "verified": true, "heard": true}
  ],
  "open": [],
  "new_since_last_read": [],
  "interrupt": {"card": "run", "say": "Actually, 3 were skipped, not 0."}
}
```

`cards` never holds drafts and never more than `cap`; NEEDS YOU cards carry `ask` and `actions` instead of
a claim. `interrupt` is non-null only while a heard card is CHANGED and not yet re-said. The two keys
beyond the minimum, `topic` and `interrupt`, stay: the voice needs the topic to phrase a reply and the
interrupt to know it may cut in.

## Motion

Every motion means something arrived, over the theme ease (0.42-0.45 s): a slot opens its height, then its
OPEN line fades in; a promotion crossfades OPEN into CONCLUSION (old face out first) while the card grows;
each backer flies in as a dot from its lane's chip (the host measures where the chip is) and lands with a ring, and the confidence number eases up
with each landing; a verify draws its check; while the voice says a card its edge glows, and once heard the
unheard dot shrinks away; a decision pins on top and the others slide down; a topic change sends the cards
down and out (top first, 60 ms apart) while the Earlier shelf fades in under the new topic's cards.
Positions are absolute and eased between board snapshots, so any re-rank slides rather than jumps.
