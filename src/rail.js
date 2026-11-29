// LaneRail: one row per lane. Size (FAST / SMALL / LARGE / COUNCIL / AGENT), model name, badges
// (LOCAL / FREE / SUB, effort pips), a state pill, and the lane's newest words streamed in at speech speed.
// Every change animates over the theme's ease: rows slide in on spin-up and out on retire, the pill
// crossfades between states, a rebind flips the model badge, a superseded lane keeps its words struck
// with who replaced them, a stalled lane says why, a blocked lane shows the lock.
import { EFFORT_PIPS } from './model.js'
import { clamp01, eo, esc, io, n2 } from './math.js'
import { laneSplit } from './orbit.js'
import { laneHue, roleTint, stateTone, theme } from './themes.js'
import { jarvisNative, laneDotHtml } from './jarvisDot.js'

const BILL = { free: 'FREE', subscription: 'SUB', paid: 'PAID' }
/** Characters per second for the legacy typed() helper (the film's rail). */
export const TYPE_CPS = 46
/** Words per second lanes' words arrive at: speech speed (~190 wpm). */
export const WORDS_PER_S = 3.2
const RETIRE_S = 0.9

/** The words a lane has said by time t: typed on from `textAt` unless motion is reduced. */
export function typed(text, textAt, t, reduce) {
  if (!text) return ''
  if (reduce || textAt == null) return text
  const k = Math.max(0, Math.floor((t - textAt) * TYPE_CPS))
  return text.slice(0, k)
}

/**
 * Words streamed at speech speed: each word fades in over 0.25 s, `wps` words per second.
 * @returns {{html:string, done:boolean}}
 */
export function streamWords(text, at, t, reduce, wps = WORDS_PER_S) {
  if (!text) return { html: '', done: true }
  if (reduce || at == null) return { html: esc(text), done: true }
  const words = text.split(/(\s+)/)
  let i = 0
  const out = []
  let done = true
  for (const w of words) {
    if (/^\s+$/.test(w)) { out.push(w); continue }
    const k = clamp01((t - at - i / wps) / 0.25)
    i++
    if (k <= 0) { done = false; break }
    if (k < 1) done = false
    out.push(k < 1 ? `<span style="opacity:${n2(k)}">${esc(w)}</span>` : esc(w))
  }
  return { html: out.join('').replace(/\s+$/, ''), done }
}

export function badges(lane) {
  const out = []
  if (lane.provider === 'local') out.push({ text: 'LOCAL', kind: 'local' })
  if (lane.billing && BILL[lane.billing]) out.push({ text: BILL[lane.billing], kind: lane.billing })
  if (lane.effort && EFFORT_PIPS[lane.effort]) out.push({ text: lane.effort.toUpperCase(), kind: 'effort', pips: EFFORT_PIPS[lane.effort] })
  return out
}

function badgeHtml(b) {
  // Effort shows as pips only (the word is the tooltip), so a row's badges stay on one line.
  if (b.pips) return `<span class="lk-badge" data-badge="effort" title="effort: ${esc(b.text.toLowerCase())}"><span class="lk-pips" aria-label="effort ${esc(b.text.toLowerCase())}">${[0, 1, 2, 3].map(i => `<i${i < b.pips ? ' class="on"' : ''}></i>`).join('')}</span></span>`
  return `<span class="lk-badge" data-badge="${b.kind}">${esc(b.text)}</span>`
}

const PILL_WORD = { superseded: 'REPLACED', retrying: 'RETRYING', timeout: 'TIMED OUT', blocked: 'BLOCKED', retired: 'DONE' }
const pillWord = s => PILL_WORD[s] ?? String(s ?? 'idle').toUpperCase()

/** The pill; for one ease after a change the old state fades out under the new one. */
function pillHtml(lane, t, th, o) {
  const ease = th.motion?.ease ?? 0.44
  const k = o.reduce || lane.prevState == null || lane.stateAt == null ? 1 : io(clamp01((t - lane.stateAt) / ease))
  const one = (s, op, cls) => `<span class="lk-pill${cls}" data-state="${esc(s)}" style="--lk-tone:${stateTone(th, s)}${op < 1 ? `;opacity:${n2(op)}` : ''}"><i></i>${esc(pillWord(s))}</span>`
  if (k >= 1) return `<span class="lk-pills">${one(lane.state, 1, '')}</span>`
  // Sequential crossfade (old word out, then new word in) so two words never sit on top of each other.
  return `<span class="lk-pills">${one(lane.prevState, 1 - Math.min(1, 2 * k), ' lk-pill-out')}${one(lane.state, Math.max(0, 2 * k - 1), '')}</span>`
}

/** The model name; a rebind flips it like a card (old label folds away, new one unfolds). */
function modelHtml(lane, t, th, o) {
  const ease = th.motion?.ease ?? 0.44
  const label = esc(lane.label ?? lane.id)
  if (o.reduce || lane.modelAt == null || t - lane.modelAt >= ease || !lane.prevLabel) return `<span class="lk-model" title="${esc(lane.model ?? lane.label)}">${label}</span>`
  const k = clamp01((t - lane.modelAt) / ease)
  const old = k < 0.5
  const s = old ? 1 - io(k * 2) : io(k * 2 - 1)
  return `<span class="lk-model lk-flip" style="transform:scaleY(${n2(Math.max(0.02, s))})">${old ? esc(lane.prevLabel) : label}</span>`
}

/** A line under the words: why a lane is stalled / blocked / replaced, or where it handed off. */
function noteHtml(lane, t, th, o, lanes) {
  const roleOf = id => (lanes.find(l => l.id === id)?.role ?? String(id ?? '')).toUpperCase()
  const ease = th.motion?.ease ?? 0.44
  const fade = at => (o.reduce || at == null ? 1 : io(clamp01((t - at) / ease)))
  if (lane.state === 'blocked') return `<p class="lk-note" data-note="blocked" style="opacity:${n2(fade(lane.stateAt))}"><span class="lk-lock" aria-hidden="true"></span>${esc(lane.note ?? 'Blocked by the privacy filter.')}</p>`
  if (lane.state === 'timeout') return `<p class="lk-note" data-note="timeout" style="opacity:${n2(fade(lane.stateAt))}">No answer in time. Dropped from this turn.</p>`
  if (lane.state === 'retrying') return `<p class="lk-note" data-note="retry" style="opacity:${n2(fade(lane.stateAt))}">${lane.prevLabel ? `Timed out on ${esc(lane.prevLabel)}. Retrying on ${esc(lane.label)}.` : 'Retrying.'}</p>`
  if (lane.kind === 'meta' && lane.to) return `<p class="lk-note" data-note="escalated" style="opacity:${n2(fade(lane.textAt))}">Escalated to ${esc(roleOf(lane.to))}.</p>`
  if (lane.superseded) {
    // A replaced draft from before the current topic (o.topicAt, board v2) is old news: its note fades out.
    const old = o.topicAt != null && lane.superseded.at < o.topicAt
    const op = old ? 1 - fade(o.topicAt) : fade(lane.superseded.at)
    if (!old || op > 0.003) return `<p class="lk-note" data-note="replaced" style="opacity:${n2(op)}">Replaced by ${esc(roleOf(lane.superseded.by))}.</p>`
  }
  return ''
}

/** One rail row as HTML. */
export function laneRow(lane, t, o = {}, lanes = []) {
  const th = theme(o.theme)
  const c = laneHue(th, lane)
  const rc = roleTint(th, lane.role)
  let rk = o.reduce ? 1 : eo(clamp01(laneSplit({ ...lane, retiredAt: null }, t, th.motion)))
  let exit = 1
  if (lane.retiredAt != null) {
    exit = o.reduce ? (t >= lane.retiredAt ? 0 : 1) : 1 - io(clamp01((t - lane.retiredAt - 0.5) / RETIRE_S))
    if (exit <= 0.003) return ''
    rk = Math.min(rk, exit)
  }
  if (rk <= 0.003) return ''
  let words = ''
  if (o.noQuotes) {
    // Board v2: state only (role, model, badges, pill); the answers live on the board, drafts in the lane.
  } else if (lane.superseded && !lane.text) {
    words = `<p class="lk-words lk-struck">“<s>${esc(lane.superseded.text)}</s>”</p>`
  } else if (lane.text) {
    const s = streamWords(lane.text, lane.textAt, t, o.reduce)
    words = s.html ? `<p class="lk-words">“${s.html}${s.done ? '”' : '<span class="lk-caret"></span>'}</p>` : ''
  } else if (lane.state === 'thinking' || lane.state === 'retrying') {
    words = '<p class="lk-words lk-wait"><i></i><i></i><i></i></p>'
  }
  const prog = lane.progress != null ? `<div class="lk-progress" role="progressbar" aria-valuenow="${Math.round(lane.progress * 100)}"><i style="width:${(clamp01(lane.progress) * 100).toFixed(1)}%"></i></div>` : ''
  const collapse = exit < 1 ? `;max-height:${(exit * 140).toFixed(1)}px;overflow:hidden` : ''
  const style = `--lk-c:${c};--lk-rc:${rc};opacity:${n2(rk)};transform:translateX(${n2((1 - rk) * (exit < 1 ? -18 : 18))}px)${collapse}`
  return `<li class="lk-row" data-lane="${esc(lane.id)}" data-role="${lane.role}" data-state="${esc(lane.state)}" style="${style}">` +
    `<div class="lk-row-head">${jarvisNative(th) ? laneDotHtml(lane, o.fx, t, th, o.reduce) : '<span class="lk-swatch" aria-hidden="true"><i></i></span>'}` +
    `<span class="lk-role">${lane.role.toUpperCase()}</span>` +
    modelHtml(lane, t, th, o) +
    (badges(lane).length ? `<span class="lk-badges">${badges(lane).map(badgeHtml).join('')}</span>` : '') +
    pillHtml(lane, t, th, o) + '</div>' +
    words + prog + noteHtml(lane, t, th, o, lanes) + '</li>'
}

/**
 * One LaneRail frame. Pure given (view, t).
 * @param {{lanes:object[], epoch?:number}} view
 */
export function renderLaneRail(view, t, o = {}) {
  const lanes = view?.lanes ?? []
  const ro = jarvisNative(theme(o.theme)) ? { ...o, fx: view?.fx ?? [] } : o
  const rows = lanes.map(l => laneRow(l, t, ro, lanes)).join('')
  const active = lanes.filter(l => l.state !== 'retired').length
  const live = lanes.filter(l => l.state === 'thinking' || l.state === 'retrying').length
  const count = lanes.length ? `${active} lane${active === 1 ? '' : 's'}${live ? ` · ${live} thinking` : ''}` : 'no lanes yet'
  return `<section class="lk-rail" aria-label="Helper lanes"><header class="lk-head"><span class="lk-micro">HELPER LANES</span>` +
    `<span class="lk-count">${count}</span>` +
    `<span class="lk-epoch" title="Blackboard epoch: bumps on every barge-in">epoch ${Number(view?.epoch ?? 0)}</span></header>` +
    `<ol class="lk-rows">${rows || '<li class="lk-empty">Helper lanes appear here when the voice hands work off.</li>'}</ol></section>`
}
