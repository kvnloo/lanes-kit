// Context board (blackboard v2): an ephemeral board of the most important CONCLUSIONS, one card per
// question slot, instead of one entry per lane write. Pure and deterministic: contextReduce(state, event)
// returns a new state and never mutates its input; the same events always give the same board.
//
// The model, in plain words:
//   - A user question is split into SLOTS ("Did the run pass?", "Why did CI go red?"). Each slot owns ONE
//     card. Lanes contribute EVIDENCE to a slot; they never add cards.
//   - The EDITOR (editSlot) groups a slot's evidence by claim. A claim is promoted onto the card only when
//     it is verified or two independent lanes agree. Until then the drafts stay in the lane chips (off the
//     board) and the card is a one-line OPEN line ("Why CI went red · Opus checking").
//   - Agreement adds backers (dots) and raises confidence; it never adds a card.
//   - Kinds: needs (a decision for the user, pinned, even across topics, until answered) / conclusion /
//     open / changed (revised after the user heard it). A correction to a HEARD card is the only interrupt;
//     its new claim starts with no backers and re-earns them. A correction to an unheard card silently
//     replaces it (the replaced claim stays as history evidence under the card).
//   - At most `cap` (3-5) cards are visible, ranked: relevance to the current question > needs action >
//     confidence. Overflow and every card of a previous TOPIC sit on the Earlier shelf, which fades after
//     `fadeAfter` seconds. A barge-in bumps the epoch and voids in-flight work. At call end the board is
//     discarded unless the user says "keep that" (which keeps the current topic's cards only).
//   - readContext(state) is the compact shape the voice gets from read_blackboard:
//     {topic, cards: [...<= cap], open: [...], new_since_last_read: [...], interrupt}.
//
// Events (all carry `at`, seconds on the caller's clock):
//   {type:'topic', id, title}                      new topic; the old topic's cards go to the Earlier shelf
//   {type:'ask', id, text}                         the current question (relevance for ranking)
//   {type:'slot', id, question, label, q?}         the editor split a question into a slot (an OPEN card)
//   {type:'work', slot, lane, role, label?, epoch?}   a lane started on a slot (in-flight work)
//   {type:'evidence', slot, lane, role, claim, text, detail?, confidence, verified?, corrects?, say?, epoch?}
//   {type:'decision', id, text, actions, lane?, role?}  a NEEDS YOU card (pinned)
//   {type:'resolve', id, choice}                   the user answered a decision
//   {type:'speak', ids}                            the voice started saying these cards
//   {type:'heard', ids}                            the voice finished saying them (heard = this version)
//   {type:'read'}                                  the voice read the board (new_since_last_read resets)
//   {type:'bump', reason?}                         barge-in: epoch + 1, in-flight work is voided
//   {type:'end', keep?}                            call end: discard, or keep to notes

export const CONTEXT_CAP = 5
export const CONTEXT_KINDS = Object.freeze(['needs', 'conclusion', 'open', 'changed'])
/** Who leads an OPEN line when several lanes work a slot (most capable first). */
export const LEAD_ORDER = Object.freeze(['large', 'agent', 'council', 'small', 'fast'])
/** How much one lane's confidence counts (lanes share training data, so they are not independent). */
export const LANE_WEIGHT = 0.7
/** A verified claim is at least this confident. */
export const VERIFIED_FLOOR = 0.85

const r2 = x => Math.round(x * 100) / 100
const clone = s => (typeof structuredClone === 'function' ? structuredClone(s) : JSON.parse(JSON.stringify(s)))

export function contextInit(opts = {}) {
  return {
    cap: Math.max(3, Math.min(5, opts.cap ?? CONTEXT_CAP)),
    fadeAfter: opts.fadeAfter ?? 180,
    epoch: 0,
    at: 0,
    topic: null,
    topics: [],
    question: null,
    questions: [],
    cards: [],
    voided: [],
    interrupts: [],
    reads: [],
    ended: null,
    kept: null
  }
}

/** Combined confidence of independent lanes backing one claim (noisy-OR, damped by LANE_WEIGHT). */
export function combineConfidence(list, verified = false) {
  let miss = 1
  for (const c of list) miss *= 1 - LANE_WEIGHT * Math.max(0, Math.min(1, c ?? 0))
  const p = 1 - miss
  return r2(Math.min(0.99, verified ? Math.max(VERIFIED_FLOOR, p) : p))
}

/** The kind a card shows now. */
export function cardKind(c) {
  if (c.needs) return c.needs.resolved != null ? 'resolved' : 'needs'
  if (c.claim == null) return 'open'
  if (c.changedAt != null && (c.heardAt == null || c.heardAt < c.changedAt)) return 'changed'
  return 'conclusion'
}

/** Has the user heard the current version of this card? */
export const isHeard = c => c.heardVersion != null && c.heardVersion === c.version

/**
 * The editor: merge a slot's evidence into its one card. Groups by claim, drops refuted claims, promotes
 * the best claim that is verified or backed by two independent lanes, and records what it replaced.
 */
export function editSlot(card, at, state) {
  const refuted = new Set(card.evidence.filter(e => e.corrects != null).map(e => e.corrects))
  const groups = new Map()
  // After a correction to a HEARD card, evidence from before it does not count: the new claim starts
  // fresh and re-earns its backers (old backers never carry over).
  for (const e of card.evidence) {
    if (card.floor != null && e.at < card.floor) continue
    if (!groups.has(e.claim)) groups.set(e.claim, { claim: e.claim, text: e.text, detail: e.detail ?? null, lanes: new Map(), verified: false, at: e.at, say: null })
    const g = groups.get(e.claim)
    const prev = g.lanes.get(e.lane)
    // One lane counts once per claim: keep its strongest word.
    if (!prev || (e.verified && !prev.verified) || (e.confidence ?? 0) > (prev.confidence ?? 0)) g.lanes.set(e.lane, { lane: e.lane, role: e.role, label: e.label ?? null, at: prev?.at ?? e.at, confidence: e.confidence ?? 0, verified: Boolean(e.verified) })
    if (e.verified) g.verified = true
    if (e.say) g.say = e.say
    g.at = Math.max(g.at, e.at)
  }
  const promotable = [...groups.values()].filter(g => !refuted.has(g.claim) && (g.verified || g.lanes.size >= 2))
  for (const g of promotable) g.confidence = combineConfidence([...g.lanes.values()].map(l => l.confidence), g.verified)
  promotable.sort((a, b) => Number(b.verified) - Number(a.verified) || b.confidence - a.confidence || b.at - a.at)
  const win = promotable[0]
  // A claim that lost its standing (refuted, nothing better yet) falls back to OPEN.
  if (!win) {
    if (card.claim != null && refuted.has(card.claim)) {
      card.history.push({ claim: card.claim, text: card.text, detail: card.detail, confidence: card.confidence, support: card.support, until: at, heard: isHeard(card) })
      Object.assign(card, { claim: null, text: null, detail: null, confidence: null, support: [], verified: false, version: card.version + 1, revisedAt: at })
    }
    return card
  }
  const support = [...win.lanes.values()].sort((a, b) => a.at - b.at)
  if (card.claim == null) {
    // A heard claim that was refuted (the card fell back to OPEN while the correction re-earned backers)
    // still counts as a correction when its replacement lands: CHANGED, and the interrupt.
    const lost = card.history[card.history.length - 1]
    const regained = lost?.heard && lost.until === card.revisedAt
    Object.assign(card, { claim: win.claim, text: win.text, detail: win.detail, confidence: win.confidence, support, verified: win.verified, promotedAt: at, version: card.version + 1 })
    if (regained) {
      card.changedAt = at
      state.interrupts.push({ card: card.id, at, from: lost.text, to: win.text, say: win.say ?? `Correction: ${win.text}` })
    }
  } else if (win.claim !== card.claim) {
    const heardOld = isHeard(card)
    card.history.push({ claim: card.claim, text: card.text, detail: card.detail, confidence: card.confidence, support: card.support, until: at })
    const from = card.text
    Object.assign(card, { claim: win.claim, text: win.text, detail: win.detail, confidence: win.confidence, support, verified: win.verified, version: card.version + 1 })
    if (heardOld) {
      // The user already heard the old claim: this is the only thing allowed to interrupt.
      card.changedAt = at
      state.interrupts.push({ card: card.id, at, from, to: win.text, say: win.say ?? `Correction: ${win.text}` })
    } else {
      card.revisedAt = at // silent replace
    }
  } else {
    Object.assign(card, { text: win.text, detail: win.detail, confidence: win.confidence, support, verified: win.verified })
  }
  return card
}

function newCard(state, id, at, extra) {
  return {
    id, topic: state.topic, q: state.question, question: null, label: null, claim: null, text: null, detail: null,
    confidence: null, support: [], verified: false, evidence: [], history: [], working: [], needs: null,
    version: 0, createdAt: at, promotedAt: null, changedAt: null, revisedAt: null, speakingAt: null,
    heardAt: null, heardVersion: null, shelvedAt: null, endedAt: null, floor: null, ...extra
  }
}

/** Fold one event into the board. Pure: returns a new state. Unknown events are ignored. */
export function contextReduce(prev, ev) {
  if (!ev || typeof ev !== 'object') return prev
  const s = clone(prev)
  const at = Number(ev.at ?? s.at ?? 0)
  s.at = Math.max(s.at, at)
  const card = id => s.cards.find(c => c.id === id)
  const stale = e => e.epoch != null && e.epoch < s.epoch
  switch (ev.type) {
    case 'topic': {
      if (ev.id === s.topic) break
      // An unanswered NEEDS YOU card stays pinned across topics until it is answered.
      for (const c of s.cards) if (c.topic === s.topic && c.shelvedAt == null && !(c.needs && c.needs.resolved == null)) c.shelvedAt = at
      s.topic = ev.id
      s.topics.push({ id: ev.id, title: ev.title ?? ev.id, at })
      break
    }
    case 'ask':
      s.question = ev.id
      s.questions.push({ id: ev.id, text: ev.text ?? '', at })
      break
    case 'slot':
      if (!card(ev.id)) s.cards.push(newCard(s, ev.id, at, { question: ev.question ?? ev.label ?? ev.id, label: ev.label ?? ev.question ?? ev.id, tag: ev.tag ?? ev.label ?? ev.id, q: ev.q ?? s.question }))
      break
    case 'work': {
      if (stale(ev)) { s.voided.push({ ...ev, at, why: 'stale epoch' }); break }
      const c = card(ev.slot)
      if (!c) break
      for (const o of s.cards) o.working = o.working.filter(w => w.lane !== ev.lane)
      c.working.push({ lane: ev.lane, role: ev.role ?? 'small', label: ev.label ?? null, at, epoch: ev.epoch ?? s.epoch })
      break
    }
    case 'evidence': {
      if (stale(ev)) { s.voided.push({ ...ev, at, why: 'stale epoch' }); break }
      const c = card(ev.slot)
      if (!c || c.shelvedAt != null || s.ended != null) break
      c.working = c.working.filter(w => w.lane !== ev.lane)
      if (ev.corrects != null && ev.corrects === c.claim && isHeard(c)) c.floor = at
      c.evidence.push({ lane: ev.lane, role: ev.role ?? 'small', label: ev.label ?? null, claim: ev.claim ?? ev.text, text: ev.text ?? ev.claim, detail: ev.detail ?? null, confidence: ev.confidence ?? 0, verified: Boolean(ev.verified), corrects: ev.corrects ?? null, say: ev.say ?? null, at, epoch: ev.epoch ?? s.epoch })
      editSlot(c, at, s)
      break
    }
    case 'decision':
      if (!card(ev.id)) s.cards.push(newCard(s, ev.id, at, { question: ev.text, label: 'Needs you', claim: ev.id, text: ev.text, version: 1, promotedAt: at, needs: { actions: ev.actions ?? [], resolved: null, resolvedAt: null }, support: ev.lane ? [{ lane: ev.lane, role: ev.role ?? 'agent', at, confidence: 1, verified: true }] : [] }))
      break
    case 'resolve': {
      const c = card(ev.id)
      if (c?.needs) Object.assign(c.needs, { resolved: ev.choice ?? 'done', resolvedAt: at })
      break
    }
    case 'speak':
      for (const id of ev.ids ?? []) { const c = card(id); if (c) c.speakingAt = at }
      break
    case 'heard':
      for (const id of ev.ids ?? []) { const c = card(id); if (c) Object.assign(c, { heardAt: at, heardVersion: c.version, speakingAt: null }) }
      break
    case 'read':
      s.reads.push(at)
      break
    case 'bump': {
      s.epoch += 1
      for (const c of s.cards) {
        for (const w of c.working) s.voided.push({ type: 'work', slot: c.id, lane: w.lane, role: w.role, at, why: ev.reason ?? 'barge-in' })
        c.working = []
      }
      break
    }
    case 'end':
      s.ended = at
      for (const c of s.cards) if (c.endedAt == null) c.endedAt = at
      // "keep that" keeps only the current topic's cards (same shape: a list of topics).
      s.kept = ev.keep ? { at, topics: s.topics.filter(t => t.id === s.topic).map(t => ({ ...t, cards: s.cards.filter(c => c.topic === t.id && c.claim != null && cardKind(c) !== 'resolved').map(c => ({ id: c.id, kind: cardKind(c), slot: c.question, claim: c.text })) })).filter(t => t.cards.length) } : null
      break
    default:
      return prev
  }
  return s
}

/** Sort key: needs pinned > relevance to the current question > needs action > confidence > age. */
export function rankCards(state) {
  // Live: this topic's unshelved cards, plus any unanswered NEEDS YOU card from an earlier topic (pinned).
  const live = state.cards.filter(c => (c.topic === state.topic || cardKind(c) === 'needs') && c.shelvedAt == null && state.ended == null && cardKind(c) !== 'resolved')
  const key = c => {
    const kind = cardKind(c)
    return [kind === 'needs' ? 0 : 1, c.q === state.question ? 0 : 1, kind === 'changed' ? 0 : 1, -(c.confidence ?? -1), c.createdAt, state.cards.indexOf(c)]
  }
  return live.sort((a, b) => {
    const ka = key(a)
    const kb = key(b)
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i]
    return 0
  })
}

/**
 * What the board shows at time `t`: up to `cap` visible cards, and the Earlier shelf (overflow plus
 * previous topics' cards that have not faded yet), grouped by topic. `opts.cap` lowers the cap for one
 * view (the phone shows 4, desktop 5); it never raises it above the state's cap.
 */
export function contextBoard(state, t = state.at, opts = {}) {
  const ranked = rankCards(state)
  const cap = Math.min(state.cap, opts.cap ?? Infinity)
  const visible = ranked.slice(0, cap)
  const overflow = ranked.slice(cap)
  const shelf = []
  if (state.ended == null) {
    for (const top of state.topics) {
      const cards = state.cards.filter(c => c.topic === top.id && c.shelvedAt != null && t - c.shelvedAt < state.fadeAfter && cardKind(c) !== 'resolved' && cardKind(c) !== 'open')
      if (cards.length) shelf.push({ topic: top.id, title: top.title, at: Math.min(...cards.map(c => c.shelvedAt)), cards: cards.map(c => c.id), waiting: cards.filter(c => cardKind(c) === 'needs').length })
    }
    if (overflow.length) shelf.push({ topic: state.topic, title: 'More on this', at: state.at, cards: overflow.map(c => c.id), waiting: overflow.filter(c => cardKind(c) === 'needs').length, overflow: true })
  }
  return { topic: state.topics.find(x => x.id === state.topic) ?? null, visible, shelf, ended: state.ended, kept: state.kept }
}

/** When this card last said something new to the voice (promoted, changed or silently revised). */
const newsAt = c => Math.max(c.promotedAt ?? -Infinity, c.changedAt ?? -Infinity, c.revisedAt ?? -Infinity, c.needs ? c.createdAt : -Infinity)

/**
 * The compact readout the voice gets from read_blackboard. Drafts never appear. `since` defaults to the
 * last read event, so new_since_last_read lists what the voice has not read yet.
 */
export function readContext(state, opts = {}) {
  const t = opts.t ?? state.at
  const since = opts.since ?? (state.reads.filter(r => r <= t).pop() ?? -Infinity)
  const { visible, topic } = contextBoard(state, t)
  const cards = visible.filter(c => c.claim != null).map(c => {
    const kind = cardKind(c)
    if (c.needs) return { id: c.id, kind, ask: c.text, actions: [...c.needs.actions], from: c.support.map(x => x.role)[0] ?? null, heard: isHeard(c) }
    const out = { id: c.id, kind, slot: c.question, claim: c.text, confidence: c.confidence, backers: c.support.map(x => x.role), verified: c.verified, heard: isHeard(c) }
    if (kind === 'changed') out.was = c.history[c.history.length - 1]?.text ?? null
    return out
  })
  const open = visible.filter(c => c.claim == null).map(c => ({ id: c.id, slot: c.question, working: c.working.map(w => w.role) }))
  const pending = state.interrupts.filter(i => { const c = state.cards.find(x => x.id === i.card); return c && cardKind(c) === 'changed' && visible.includes(c) }).pop()
  return {
    topic: topic?.title ?? null,
    cards,
    open,
    new_since_last_read: visible.filter(c => newsAt(c) > since).map(c => c.id),
    interrupt: pending ? { card: pending.card, say: pending.say } : null
  }
}

/**
 * A seekable timeline of board states: one snapshot after each instant that has events. `at(t)` is the
 * newest snapshot at or before t. Live hosts can append(event) as events arrive (in time order).
 */
export function contextTimeline(events = [], opts = {}) {
  const sorted = events.map((e, i) => [e, i]).sort((a, b) => (a[0].at ?? 0) - (b[0].at ?? 0) || a[1] - b[1]).map(x => x[0])
  const init = contextInit(opts)
  const snaps = [{ at: -Infinity, state: init }]
  const tl = {
    opts,
    snaps,
    events: [],
    append(ev) {
      const last = snaps[snaps.length - 1]
      const next = contextReduce(last.state, ev)
      const at = Number(ev.at ?? 0)
      if (last.at === at) last.state = next
      else snaps.push({ at, state: next })
      tl.events.push(ev)
      return tl
    },
    /** Index of the newest snapshot at or before t. */
    index(t) {
      let lo = 0
      let hi = snaps.length - 1
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (snaps[mid].at <= t) lo = mid; else hi = mid - 1 }
      return lo
    },
    at(t) { return snaps[tl.index(t)].state }
  }
  for (const e of sorted) tl.append(e)
  return tl
}
