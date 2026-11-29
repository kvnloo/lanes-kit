// LanesPanel: the composed view. Orb + orbit with the call line under it, the lane rail beside it, the
// blackboard feed below (or as a third column when the panel is wide). Pure: renderLanesPanel(view, t)
// -> HTML string. The mount helper updates its regions separately so the orbit can redraw every frame
// without touching the rows.
import { renderBlackboardFeed } from './feedView.js'
import { renderContextBoard } from './contextView.js'
import { clamp01, esc, io, n2 } from './math.js'
import { renderLaneOrbit } from './orbit.js'
import { renderPhonePanel } from './phone.js'
import { renderLaneRail, streamWords } from './rail.js'
import { theme } from './themes.js'

export const CALL_WORD = {
  idle: 'Ready', listening: 'Listening', speaking: 'Speaking', thinking: 'Thinking', working: 'Working', dispatching: 'Handing off',
  searching: 'Searching', escalating: 'Escalating', answered: 'Answering', verified: 'Verified', council: 'Council in session',
  corrected: 'Corrected', conflict: 'Lanes disagree', 'barge-in': 'Interrupted', error: 'Error'
}

/** Speech speed for the voice's caption (characters per second, ~15 for natural speech). */
export const SPEECH_CPS = 15

/** The call line under the orb: what the voice is doing (crossfaded) and the words in play, at speech speed. */
export function renderCallLine(view, t, o = {}) {
  const th = theme(o.theme)
  const call = view?.call ?? {}
  const state = call.state ?? 'idle'
  const ease = th.motion?.ease ?? 0.44
  const k = o.reduce || call.prev == null || call.at == null ? 1 : io(clamp01((t - call.at) / ease))
  const word = s => esc(CALL_WORD[s] ?? s)
  const stateHtml = k < 1
    ? `<span class="lk-call-state lk-xfade"><span class="lk-cs" data-state="${esc(call.prev)}" style="opacity:${n2(1 - Math.min(1, 2 * k))}"><i></i>${word(call.prev)}</span><span class="lk-cs" data-state="${esc(state)}" style="opacity:${n2(Math.max(0, 2 * k - 1))}"><i></i>${word(state)}</span></span>`
    : `<span class="lk-call-state"><span class="lk-cs" data-state="${esc(state)}"><i></i>${word(state)}</span></span>`
  const heardWps = (call.cps ?? SPEECH_CPS) / 5.5
  const heard = call.heard ? streamWords(call.heard, call.heardAt, t, o.reduce, heardWps).html : ''
  const said = call.said ? streamWords(call.said, call.saidAt, t, o.reduce, SPEECH_CPS / 5.5).html : ''
  return `<div class="lk-call" data-state="${esc(state)}">${stateHtml}` +
    (heard ? `<p class="lk-heard"><span class="lk-micro">YOU</span>${heard}</p>` : '') +
    (said ? `<p class="lk-said"><span class="lk-micro">VOICE</span>${said}</p>` : '') + '</div>'
}

/** The regions of a panel frame, each an HTML string. */
export function panelParts(view, t, o = {}) {
  const th = theme(o.theme)
  const opts = { ...o, theme: th }
  const v2 = o.board === 'v2' && view?.context
  // Board v2 (wide): the rail shows each lane's state only (no answer quotes; drafts live in the lanes,
  // conclusions on the board), and notes from before the current topic clear.
  const railOpts = v2 ? { ...opts, noQuotes: true, topicAt: view.context.at(t).topics.at(-1)?.at ?? null } : opts
  return {
    // v2 (wide): the orb is the hero (a larger sphere inside its rings, no unlabelled slate: the board is right there)
    orbit: renderLaneOrbit(view, t, v2 ? { ...opts, hero: true } : opts),
    call: renderCallLine(view, t, opts),
    rail: renderLaneRail(view, t, railOpts),
    // v2: the board sits under the lane rail (right column) with the 'What the voice sees' panel under it, so the
    // orb column and the board column are about as tall as each other.
    feed: v2 ? renderContextBoard(view, t, { ...opts, wide: true }) : view?.feed ? renderBlackboardFeed(view.feed, t, { ...opts, lanes: view.lanes }) : ''
  }
}

/**
 * One whole LanesPanel frame. Pure and deterministic given (view, t).
 * @param {{call?:object, lanes:object[], epoch?:number, feed?:object, fx?:object[]}} view
 * @param {number} t
 * @param {{theme?:string|object, size?:number, reduce?:boolean, orbitT?:number, orb?:string}} [o]
 */
export function renderLanesPanel(view, t, o = {}) {
  if (o.layout === 'phone') return renderPhonePanel(view, t, o)
  const p = panelParts(view, t, o)
  const v2 = o.board === 'v2' && view?.context ? ' data-lk-board="v2" data-lk-layout="wide"' : ''
  return `<div class="lk-root lk-panel" data-lk-theme="${theme(o.theme).name}"${v2}>` +
    `<div class="lk-grid"><div class="lk-stage"><div class="lk-orbit-host">${p.orbit}</div><div class="lk-call-host">${p.call}</div></div>` +
    `<div class="lk-rail-host">${p.rail}</div><div class="lk-feed-host">${p.feed}</div></div></div>`
}
