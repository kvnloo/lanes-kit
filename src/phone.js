// Phone layout: the same view, arranged for one 390x844 screen. The desktop panel stacks three equal
// regions (orb, lane rows, blackboard) and says the same thing twice; on a phone that is six screens of
// scrolling with no hierarchy. Here the important state fits on one screen, top to bottom:
//   1. a status strip: what the voice is doing (said once), the council round, the epoch chip;
//   2. the orb and its orbit (no slate, no SVG text), the hero;
//   3. the conversation caption: your line, then what the voice is saying, the biggest text on screen;
//   4. "what we know": the board once, newest first, each entry tagged with its lane; a correction
//      carries the draft it replaced as one struck line; a barge-in folds the cancelled epoch into one line;
//   5. a dock of one-line lane controls (role ring, short model name, state glyph), no quotes;
//   6. a bottom sheet (now-playing style) with the full history, every lane's words, or one lane's detail.
// Pure like the rest: phoneParts(view, t, o) -> HTML strings. `o.ui` = {sheet, at, focus} drives the sheet;
// its progress is computed from `o.uiT` (the mount's real-time clock, or t for scripted clips).
import { chainOf } from './feed.js'
import { LAND, renderBlackboardFeed } from './feedView.js'
import { inferRole } from './model.js'
import { clamp01, eo, esc, io, n2 } from './math.js'
import { laneSplit, renderLaneOrbit } from './orbit.js'
import { laneRow, renderLaneRail, streamWords } from './rail.js'
import { laneHue, roleTint, theme } from './themes.js'
import { CB_LAYOUT, renderContextBoard } from './contextView.js'
import { contextBoard } from './context.js'
import { jarvisNative, laneDotHtml } from './jarvisDot.js'

/** Container width (px) under which mountLanesPanel switches to the phone layout. */
export const PHONE_MAX = 560

const WORD = {
  idle: 'Ready', listening: 'Listening', speaking: 'Speaking', thinking: 'Thinking', working: 'Working', dispatching: 'Handing off',
  searching: 'Searching', escalating: 'Escalating', answered: 'Speaking', verified: 'Verified', council: 'Deliberating',
  corrected: 'Corrected', conflict: 'Lanes disagree', 'barge-in': 'Interrupted', error: 'Error'
}
const RETIRE_S = 0.9

/** A model name short enough for a chip: vendor prefix, quantisation and version noise dropped. */
export function shortLabel(lane) {
  let s = String(lane?.label ?? lane?.id ?? '')
  s = s.replace(/^Claude\s+/i, '').replace(/\s+Q\d+(_\w+)?$/i, '').replace(/\s+instant$/i, '')
  s = s.replace(/^(DeepSeek)\s+V[\d.]+\s+/i, '$1 ').replace(/^\w+\s+council$/i, 'Council')
  return s
}

// ------------------------------------------------------------------ glyphs (14 px, currentColor)
const SVG = body => `<svg class="lk-glyph" viewBox="0 0 14 14" aria-hidden="true">${body}</svg>`
const G = {
  check: SVG('<path d="M3 7.4l2.6 2.6L11 4.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),
  dot: SVG('<circle cx="7" cy="7" r="3.4" fill="currentColor"/>'),
  draft: SVG('<circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="7" cy="7" r="1.7" fill="currentColor"/>'),
  ring: SVG('<circle cx="7" cy="7" r="3.6" fill="none" stroke="currentColor" stroke-width="1.5"/>'),
  redo: SVG('<path d="M10.6 5.2A4.2 4.2 0 1 0 11.2 8.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M11.4 2.6v3h-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  cross: SVG('<path d="M4 4l6 6M10 4l-6 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>'),
  slash: SVG('<circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M4.2 9.8l5.6-5.6" stroke="currentColor" stroke-width="1.4"/>'),
  lock: SVG('<rect x="3.2" y="6.4" width="7.6" height="5.4" rx="1.2" fill="currentColor"/><path d="M4.9 6.4V5a2.1 2.1 0 0 1 4.2 0v1.4" fill="none" stroke="currentColor" stroke-width="1.4"/>'),
  up: SVG('<path d="M4.6 2.8h6.6v6.6M11 3L3.4 10.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  scale: SVG('<path d="M7 2.4v9.2M3.4 11.6h7.2M2.4 4.4h9.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M2.4 4.6L1.2 7.6h2.4zM11.6 4.6l-1.2 3h2.4z" fill="currentColor"/>')
}
function dotsGlyph(t, reduce) {
  const op = i => (reduce ? 0.8 : 0.3 + 0.7 * Math.max(0, Math.sin(t * 6.2 - i * 0.95)))
  return SVG([3, 7, 11].map((x, i) => `<circle cx="${x}" cy="7" r="1.5" fill="currentColor" opacity="${n2(op(i))}"/>`).join(''))
}

/** The glyph + tone + accessible word for a lane state. */
function laneGlyph(lane, t, th, reduce, board, backing) {
  const s = lane.state ?? 'idle'
  if (s === 'thinking') return { g: dotsGlyph(t, reduce), tone: th.accent, word: 'thinking' }
  if (s === 'retrying') return { g: G.redo, tone: th.warn, word: 'retrying', spin: true }
  // Board v2: a lane's unverified answer is a draft that lives in its chip, not on the board.
  if (board === 'v2' && ['answered', 'verified', 'corrected'].includes(s)) {
    return backing?.has(lane.id) ? { g: G.check, tone: th.ok, word: 'on the board (backs a card)' } : { g: G.draft, tone: th.info, word: 'draft (kept in the lane, not on the board)' }
  }
  if (s === 'answered') return { g: G.dot, tone: th.info, word: 'answered' }
  if (s === 'verified') return { g: G.check, tone: th.ok, word: 'verified' }
  if (s === 'corrected') return { g: G.redo, tone: th.warn, word: 'corrected' }
  if (s === 'superseded') return { g: G.slash, tone: th.muted, word: 'replaced' }
  if (s === 'blocked') return { g: G.lock, tone: th.lock, word: 'blocked by the privacy filter' }
  if (s === 'timeout' || s === 'failed' || s === 'dead') return { g: G.cross, tone: th.bad, word: s === 'timeout' ? 'timed out' : s }
  if (s === 'retired') return { g: G.check, tone: th.muted, word: 'done' }
  return { g: G.ring, tone: th.muted, word: s }
}

/** Entrance (spin-up) and exit (retire) of a lane, 0..1, the same timing the rail rows use. */
function laneIn(lane, t, th, reduce) {
  let k = reduce ? 1 : eo(clamp01(laneSplit({ ...lane, retiredAt: null }, t, th.motion)))
  if (lane.retiredAt != null) {
    const exit = reduce ? (t >= lane.retiredAt ? 0 : 1) : 1 - io(clamp01((t - lane.retiredAt - 0.5) / RETIRE_S))
    k = Math.min(k, exit)
  }
  return k
}

// ------------------------------------------------------------------ status strip
/** Council progress from the fx stream: null, or {label, k} while a session sits. */
export function councilStatus(view, t, reduce) {
  const fx = view?.fx ?? []
  const starts = fx.filter(f => f.kind === 'council-start' && f.at <= t)
  const s = starts[starts.length - 1]
  if (!s) return null
  const close = fx.find(f => f.kind === 'council-close' && f.at >= s.at && f.at <= t)
  const verdict = fx.find(f => f.kind === 'council-verdict' && f.at >= s.at && f.at <= t)
  const end = verdict ?? close
  const k = (reduce ? 1 : io(clamp01((t - s.at) / 0.45))) * (end ? 1 - (reduce ? 1 : io(clamp01((t - end.at - 0.6) / 0.45))) : 1)
  if (k <= 0.003) return null
  const rounds = fx.filter(f => f.kind === 'council-round' && f.at >= s.at && f.at <= t)
  const last = rounds[rounds.length - 1]
  return { label: last ? `COUNCIL ${last.n}/${last.of ?? s.rounds ?? 3}` : 'COUNCIL', k, seats: s.seats?.length ?? 3 }
}

export function renderPhoneTop(view, t, o = {}) {
  const th = theme(o.theme)
  const call = view?.call ?? {}
  const state = call.state ?? 'idle'
  const ease = th.motion?.ease ?? 0.44
  const k = o.reduce || call.prev == null || call.at == null ? 1 : io(clamp01((t - call.at) / ease))
  const word = s => esc(WORD[s] ?? s)
  const st = k < 1
    ? `<span class="lk-call-state lk-xfade"><span class="lk-cs" data-state="${esc(call.prev)}" style="opacity:${n2(1 - Math.min(1, 2 * k))}"><i></i>${word(call.prev)}</span><span class="lk-cs" data-state="${esc(state)}" style="opacity:${n2(Math.max(0, 2 * k - 1))}"><i></i>${word(state)}</span></span>`
    : `<span class="lk-call-state"><span class="lk-cs" data-state="${esc(state)}"><i></i>${word(state)}</span></span>`
  const council = councilStatus(view, t, o.reduce)
  const cc = council ? `<span class="lk-council-chip" style="opacity:${n2(council.k)};transform:translateY(${n2((1 - council.k) * -4)}px)">${esc(council.label)}</span>` : ''
  // The epoch chip flashes and its number rolls when a barge-in bumps it.
  const fx = view?.fx ?? []
  const bump = [...fx].reverse().find(f => f.kind === 'bump' && f.at <= t)
  const flash = bump && !o.reduce ? 1 - clamp01((t - bump.at) / 0.9) : 0
  const epoch = Number(view?.epoch ?? 0)
  let num = `${epoch}`
  if (bump && !o.reduce && t - bump.at < ease) {
    const r = io((t - bump.at) / ease)
    num = `<span class="lk-roll"><span style="opacity:${n2(1 - r)};transform:translateY(${n2(-8 * r)}px)">${bump.from}</span><span style="opacity:${n2(r)};transform:translateY(${n2(8 * (1 - r))}px)">${epoch}</span></span>`
  }
  const ep = `<span class="lk-epoch" title="Blackboard epoch: bumps on every barge-in"${flash > 0 ? ` style="--lk-flash:${n2(flash)}"` : ''}>EPOCH ${num}</span>`
  return `<div class="lk-top" data-state="${esc(state)}">${st}<span class="lk-top-end">${cc}${ep}</span></div>`
}

// ------------------------------------------------------------------ caption
/**
 * The conversation: the newest utterance is the big line. While the voice speaks, its words stream in
 * large under your smaller line; while lanes work, your question is the big line.
 */
export function renderPhoneCaption(view, t, o = {}) {
  const call = view?.call ?? {}
  const heardWps = (call.cps ?? 15) / 5.5
  const heard = call.heard ? streamWords(call.heard, call.heardAt, t, o.reduce, heardWps).html : ''
  const saidS = call.said ? streamWords(call.said, call.saidAt, t, o.reduce, 15 / 5.5) : null
  const said = saidS?.html ?? ''
  const voiceLead = Boolean(said) && (call.heardAt == null || (call.saidAt ?? 0) >= call.heardAt)
  // A line that has started but streamed no word yet keeps its slot (no flash of the empty hint).
  if (!call.heard && !said) return '<div class="lk-caption lk-caption-empty"><p class="lk-cap-hint">Ask something. Helper lanes appear when the voice hands work off.</p></div>'
  const you = call.heard ? `<p class="lk-cap-you${voiceLead ? '' : ' lk-cap-lead'}"><span class="lk-micro">YOU</span>${heard || '&nbsp;'}</p>` : ''
  const voice = said ? `<p class="lk-cap-voice${voiceLead ? ' lk-cap-lead' : ''}"><span class="lk-micro">VOICE</span>${said}${saidS.done ? '' : '<span class="lk-caret"></span>'}</p>` : ''
  return `<div class="lk-caption" data-lead="${voiceLead ? 'voice' : 'you'}">${you}${voice}</div>`
}

// ------------------------------------------------------------------ lane chips
export function renderLaneChips(view, t, o = {}) {
  const th = theme(o.theme)
  const lanes = view?.lanes ?? []
  const ease = th.motion?.ease ?? 0.44
  const focus = o.ui?.sheet ? o.ui.focus ?? null : null
  const chips = []
  // Board v2: which lanes back a visible card (their chip shows a check; others keep a draft ring).
  const backing = o.board === 'v2' && view?.context ? new Set(contextBoard(view.context.at(t), t, { cap: CB_LAYOUT.phone.cap }).visible.flatMap(c => c.support.filter(s => t >= s.at).map(s => s.lane))) : null
  for (const lane of lanes) {
    const k = laneIn(lane, t, th, o.reduce)
    if (k <= 0.003) continue
    const c = laneHue(th, lane)
    const rc = roleTint(th, lane.role)
    const g = laneGlyph(lane, t, th, o.reduce, o.board, backing)
    // A state change rings the chip once in the new state's tone.
    const since = lane.stateAt != null && lane.prevState != null && !o.reduce ? (t - lane.stateAt) / (ease * 1.6) : 1
    const flash = since >= 0 && since < 1 ? 1 - since : 0
    const spin = g.spin && !o.reduce ? ` style="transform:rotate(${Math.round((t * 300) % 360)}deg)"` : ''
    const style = [`--lk-c:${c}`, `--lk-rc:${rc}`, `--lk-tone:${g.tone}`, `opacity:${n2(k)}`, `transform:scale(${n2(0.86 + 0.14 * k)})`]
    if (flash > 0) style.push(`--lk-flash:${n2(flash)}`)
    chips.push(`<button type="button" class="lk-chip${flash > 0 ? ' lk-chip-flash' : ''}" data-lk-chip="${esc(lane.id)}" data-role="${esc(lane.role)}" data-state="${esc(lane.state ?? 'idle')}" aria-pressed="${focus === lane.id}" title="${esc(String(lane.role).toUpperCase())} · ${esc(lane.label ?? lane.id)} · ${esc(g.word)}" style="${style.join(';')}">` +
      // jarvis: the dot is the lane's sub-orb (driven by the same cues); the glyph stays as the accessible name only
      `${jarvisNative(th) ? laneDotHtml(lane, view?.fx, t, th, o.reduce) : '<span class="lk-swatch" aria-hidden="true"><i></i></span>'}<span class="lk-chip-name">${esc(shortLabel(lane))}</span>` +
      `<span class="lk-chip-state" role="img" aria-label="${esc(g.word)}"><span class="lk-glyph-wrap"${spin}>${g.g}</span></span></button>`)
  }
  const title = `<header class="lk-dock-head"><span class="lk-micro">HELPER LANES</span>${chips.length ? `<span class="lk-count">${chips.length}</span>` : ''}</header>`
  if (!chips.length) return `${title}<div class="lk-chips lk-chips-empty"><span class="lk-chips-note">${lanes.length ? 'All lanes done.' : 'No helper lanes yet.'}</span></div>`
  return `${title}<div class="lk-chips" role="group" aria-label="Helper lanes">${chips.join('')}</div>`
}

// ------------------------------------------------------------------ what we know
function who(author, lanes) {
  const lane = lanes.find(l => l.id === author)
  return { lane: lane ?? { id: author, role: inferRole(author) }, role: lane?.role ?? inferRole(author, lane?.role) }
}

function statusGlyph(item, t, th, lanes) {
  const sinceStatus = t - (item.statusAt + LAND)
  const shown = item.prevStatus && sinceStatus < 0 ? item.prevStatus : item.status
  if (item.view === 'blocked') return { g: G.lock, tone: th.lock, word: 'not sent: privacy filter' }
  if (item.kind === 'meta') return { g: G.up, tone: th.accent, word: `escalated to ${who(item.to, lanes).role}` }
  if (item.kind === 'verdict') return { g: G.scale, tone: th.ok, word: 'council verdict' }
  if (item.kind === 'progress') return { g: G.check, tone: th.ok, word: 'progress' }
  if (shown === 'verified') return { g: G.check, tone: th.ok, word: `verified${item.verifiedBy ? ` by ${who(item.verifiedBy, lanes).role}` : ''}`, fresh: sinceStatus >= 0 && sinceStatus < 0.7 }
  if (shown === 'corrected') return { g: G.redo, tone: th.warn, word: 'correction' }
  return { g: G.ring, tone: th.muted, word: 'draft' }
}

function knowItem(item, feed, lanes, t, th, o, leave = 0) {
  const w = who(item.author, lanes)
  const c = laneHue(th, w.lane)
  const rc = roleTint(th, w.role)
  const ease = th.motion?.ease ?? 0.44
  const at = item.at + (item.view === 'current' ? LAND : 0)
  // Newest first, so an arrival opens its slot at the top (height), then fades and drops in.
  const hK = (o.reduce ? 1 : io(clamp01((t - at) / (ease * 0.8)))) * (1 - leave)
  const inK = (o.reduce ? 1 : io(clamp01((t - at - ease * 0.15) / (ease * 0.85)))) * (1 - Math.min(1, leave * 1.6))
  if (hK <= 0.003) return ''
  const s = statusGlyph(item, t, th, lanes)
  const conf = item.confidence != null && item.kind !== 'progress' && item.view === 'current' ? `<span class="lk-conf">${Math.round(item.confidence * 100)}%</span>` : ''
  const chain = item.view === 'current' ? chainOf(feed, item) : []
  let body = `<p class="lk-text">${esc(item.text)}</p>`
  if (item.kind === 'progress') {
    const steps = [...chainOf(feed, item), item]
    const prevP = steps.length > 1 ? steps[steps.length - 2].progress ?? 0 : 0
    const pk = o.reduce ? 1 : io(clamp01((t - at) / ease))
    const p = prevP + ((item.progress ?? 0) - prevP) * pk
    body = `<p class="lk-text">${esc(item.text)}</p><div class="lk-progress-row"><div class="lk-progress"><i style="width:${(p * 100).toFixed(1)}%"></i></div><span class="lk-conf">${steps.length} step${steps.length === 1 ? '' : 's'} · ${Math.round(p * 100)}%</span></div>`
  }
  // A correction carries the draft it replaced, folded to one struck line.
  let was = ''
  if (chain.length && item.kind !== 'progress') {
    const old = chain[chain.length - 1]
    const k = o.reduce ? 1 : clamp01((t - at) / ease)
    const strike = Math.round(io(clamp01(k * 1.6)) * 100)
    was = `<p class="lk-know-was" style="opacity:${n2(0.35 + 0.65 * io(clamp01((k - 0.2) / 0.8)))}"><span class="lk-was-tag">${esc(who(old.author, lanes).role.toUpperCase())} DRAFT</span><s style="--lk-strike:${strike}%">${esc(old.text)}</s></p>`
  }
  const land = o.reduce ? 0 : 1 - clamp01((t - at) / 0.7)
  const styles = [`--lk-c:${c}`, `--lk-rc:${rc}`, `--lk-tone:${s.tone}`, `opacity:${n2(inK)}`]
  if (inK < 1) styles.push(`transform:translateY(${n2((1 - inK) * -10)}px)`)
  if (hK < 1) styles.push(`max-height:${(hK * 170).toFixed(1)}px`, 'overflow:hidden', `margin-top:${(hK * 8).toFixed(1)}px`)
  if (land > 0) styles.push(`--lk-land:${n2(land)}`)
  // The lane tag: role, then the short model name unless it only repeats the role ("COUNCIL Council").
  const lab = String(w.lane.label ?? '') && shortLabel(w.lane).toLowerCase() !== String(w.role).toLowerCase() ? w.lane.label : ''
  return `<li class="lk-know-item${land > 0 ? ' lk-landing' : ''}${s.fresh ? ' lk-fresh' : ''}" data-view="${esc(item.view)}" data-kind="${esc(item.kind)}" data-status="${esc(item.status)}" data-author="${esc(item.author)}" style="${styles.join(';')}">` +
    `<div class="lk-know-head"><i class="lk-dot"></i><span class="lk-role">${esc(w.role.toUpperCase())}</span>${lab ? `<span class="lk-author">${esc(shortLabel(w.lane))}</span>` : ''}` +
    `<span class="lk-know-status" role="img" aria-label="${esc(s.word)}" title="${esc(s.word)}">${s.g}</span>${conf}</div>${body}${was}</li>`
}

/** Entries the phone feed lists (in board order) and the barge-ins that fold a cancelled epoch away. */
export function knowRows(feed, t, o = {}) {
  const items = feed?.items ?? []
  const pending = i => {
    if (i.view !== 'superseded' || o.reduce) return false
    const by = items.find(x => x.id != null && x.id === i.supersededBy)
    return by && t < by.at + LAND
  }
  const rows = []
  const ease = o.ease ?? 0.44
  for (const i of items) {
    const view = pending(i) ? 'current' : i.view
    // Exits: a replaced draft folds away as its correction lands; a barge-in folds the old epoch away.
    if (!o.reduce && (view === 'superseded' || view === 'stale')) {
      const by = view === 'superseded' ? items.find(x => x.id != null && x.id === i.supersededBy) : null
      const goneAt = by ? by.at + LAND : i.viewAt ?? i.staleAt
      if (goneAt != null && t >= goneAt && t - goneAt < ease) rows.push({ at: i.at + LAND, item: { ...i, view: 'current' }, leave: io((t - goneAt) / ease) })
      continue
    }
    if (!(view === 'current' || view === 'blocked')) continue
    const visibleAt = i.at + (view === 'current' ? LAND : 0)
    if (!o.reduce && t < visibleAt) continue
    // A correction moves to the top (it is the newest thing we know); a verify does not reorder.
    rows.push({ at: visibleAt, item: view === i.view ? i : { ...i, view } })
  }
  for (const b of feed?.bumps ?? []) {
    if (b.at > t && !o.reduce) continue
    const stale = items.filter(i => i.view === 'stale' && i.epoch === b.epoch - 1).length
    const refused = items.filter(i => i.view === 'dropped' && i.epoch === b.epoch - 1 && (o.reduce || i.at <= t)).length
    rows.push({ at: b.at, bump: b, stale, refused })
  }
  return rows.sort((a, b) => b.at - a.at)
}

export function renderKnowFeed(feed, t, o = {}) {
  const th = theme(o.theme)
  const lanes = o.lanes ?? []
  const ease = th.motion?.ease ?? 0.44
  const rows = knowRows(feed, t, { ...o, ease })
  const html = rows.map(r => {
    if (!r.bump) return knowItem(r.item, feed, lanes, t, th, o, r.leave ?? 0)
    const k = o.reduce ? 1 : eo(clamp01((t - r.bump.at) / ease))
    const bits = [r.stale ? `${r.stale} cancelled` : '', r.refused ? `${r.refused} refused` : ''].filter(Boolean).join(' · ')
    // Nothing from the new epoch yet: say the lanes are on it instead of leaving a hole.
    const grow = k < 1 ? `;max-height:${(k * 40).toFixed(1)}px;overflow:hidden;margin-top:${(k * 11).toFixed(1)}px` : ''
    const wait = r === rows[0] && !o.reduce ? `<li class="lk-know-wait" style="opacity:${n2(k)}${grow}">${dotsGlyph(t, o.reduce)}<span>Lanes are working on epoch ${r.bump.epoch}.</span></li>` : ''
    const bump = `<li class="lk-know-bump" title="${esc(bits.replace('refused', 'late writes refused'))}" style="opacity:${n2(k)};--lk-grow:${n2(k)}${grow}"><span class="lk-bump-word">${esc(String(r.bump.reason ?? 'barge-in').toUpperCase())} → EPOCH ${r.bump.epoch}</span>${bits ? `<span class="lk-bump-sum">${esc(bits)}</span>` : ''}</li>`
    return wait + bump
  }).join('')
  const current = rows.filter(r => r.item && r.item.view === 'current').length
  return `<section class="lk-know" aria-label="What we know"><header class="lk-head"><span class="lk-micro">WHAT WE KNOW</span><span class="lk-count">${current ? `${current} current` : ''}</span></header>` +
    `<ol class="lk-know-list" tabindex="0" aria-label="Findings, newest first">${html || '<li class="lk-empty">Answers land here as lanes write them.</li>'}</ol></section>`
}

// ------------------------------------------------------------------ the sheet
/** 0..1: how far the sheet is open. `ui.at` and `uiT` share a clock. */
export function sheetOpen(ui, uiT, th, reduce) {
  if (!ui) return 0
  const ease = (th.motion?.ease ?? 0.44) * 0.9
  const k = reduce || ui.at == null || uiT == null ? 1 : io(clamp01((uiT - ui.at) / ease))
  return ui.sheet ? k : 1 - k
}

export function renderSheetPeek(view, t, o = {}) {
  const th = theme(o.theme)
  const feed = view?.feed ?? { items: [], bumps: [] }
  const items = feed.items.filter(i => i.view !== 'evicted' && (o.reduce || t >= i.at + (i.view === 'current' || i.view === 'superseded' ? LAND : 0)))
  const replaced = items.filter(i => i.view === 'superseded').length
  const cancelled = items.filter(i => i.view === 'stale' || i.view === 'dropped').length
  const k = sheetOpen(o.ui, o.uiT, th, o.reduce)
  // The focused lane names the peek while the sheet is open or sliding; a closed sheet is History.
  const focus = o.ui?.focus && k > 0.003 ? (view?.lanes ?? []).find(l => l.id === o.ui.focus) : null
  const title = focus ? `${String(focus.role).toUpperCase()} lane` : 'History'
  // Short enough for 360 px in a monospace theme: the write count only when nothing else needs saying.
  const extra = [replaced ? `${replaced} replaced` : '', cancelled ? `${cancelled} cancelled` : ''].filter(Boolean)
  const sum = focus ? esc(focus.label ?? focus.id) : (extra.length ? extra.join(' · ') : `${items.length} write${items.length === 1 ? '' : 's'}`)
  return `<span class="lk-sheet-title">${esc(title)}</span><span class="lk-sheet-sum">${sum}</span>` +
    `<span class="lk-chev" aria-hidden="true" style="transform:rotate(${Math.round(180 * k)}deg)">${SVG('<path d="M3.5 8.8L7 5.3l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>')}</span>`
}

export function renderSheetBody(view, t, o = {}) {
  const lanes = view?.lanes ?? []
  const focus = o.ui?.focus ? lanes.find(l => l.id === o.ui.focus) : null
  const opts = { ...o, lanes }
  if (focus) {
    const mine = { ...view.feed, items: (view.feed?.items ?? []).filter(i => i.author === focus.id), bumps: [] }
    return `<section class="lk-sheet-lane"><ol class="lk-rows">${laneRow(focus, t, o, lanes) || ''}</ol></section>` +
      renderBlackboardFeed(mine, t, { ...opts, max: 20 }).replace('BLACKBOARD', 'WRITES')
  }
  return renderBlackboardFeed(view?.feed ?? { items: [], bumps: [] }, t, { ...opts, max: 40 }).replace('BLACKBOARD', 'BOARD HISTORY') + renderLaneRail(view, t, o)
}

/** All phone regions as HTML strings (the mount fills its persistent hosts with these). */
export function phoneParts(view, t, o = {}) {
  const th = theme(o.theme)
  const opts = { ...o, theme: th }
  const k = sheetOpen(o.ui, o.uiT, th, o.reduce)
  return {
    top: renderPhoneTop(view, t, opts),
    orbit: renderLaneOrbit(view, t, { ...opts, compact: true, size: o.phoneSize ?? 216 }),
    caption: renderPhoneCaption(view, t, opts),
    chips: renderLaneChips(view, t, opts),
    know: o.board === 'v2' && view?.context ? renderContextBoard(view, t, opts) : view?.feed ? renderKnowFeed(view.feed, t, { ...opts, lanes: view.lanes }) : '',
    peek: renderSheetPeek(view, t, opts),
    body: k > 0.003 ? renderSheetBody(view, t, opts) : '',
    sheet: k
  }
}

/** The phone panel's skeleton: persistent hosts, so the sheet keeps its scroll position across frames. */
export const PHONE_SKELETON = '<div class="lk-phone"><div class="lk-top-host"></div><div class="lk-orbit-host"></div><div class="lk-caption-host"></div><div class="lk-know-host"></div><div class="lk-chips-host"></div></div>' +
  '<div class="lk-scrim" data-lk-scrim></div><section class="lk-sheet" aria-label="Details"><button type="button" class="lk-sheet-peek" data-lk-sheet aria-expanded="false"></button><div class="lk-sheet-body"></div></section>'

/** One whole phone frame as a string (pure; films and tests). */
export function renderPhonePanel(view, t, o = {}) {
  const th = theme(o.theme)
  const p = phoneParts(view, t, o)
  return `<div class="lk-root lk-panel" data-lk-theme="${th.name}" data-lk-layout="phone" style="--lk-sheet:${n2(p.sheet)}">` +
    `<div class="lk-phone"><div class="lk-top-host">${p.top}</div><div class="lk-orbit-host">${p.orbit}</div><div class="lk-caption-host">${p.caption}</div><div class="lk-know-host">${p.know}</div><div class="lk-chips-host">${p.chips}</div></div>` +
    `<div class="lk-scrim" data-lk-scrim></div><section class="lk-sheet" aria-label="Details"${p.sheet > 0.5 ? ' data-open' : ''}><button type="button" class="lk-sheet-peek" data-lk-sheet aria-expanded="${p.sheet > 0.5}">${p.peek}</button><div class="lk-sheet-body">${p.body}</div></section></div>`
}

