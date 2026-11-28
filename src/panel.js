// LanesPanel: the composed view. Orb + orbit on the left with the call line under it, the lane rail
// beside it, the blackboard feed below. Pure: renderLanesPanel(view, t) -> HTML string. The mount
// helper updates its regions separately so the orbit can redraw every frame without touching the rows.
import { renderBlackboardFeed } from './feedView.js'
import { esc } from './math.js'
import { renderLaneOrbit } from './orbit.js'
import { renderLaneRail, typed } from './rail.js'
import { theme } from './themes.js'

const CALL_WORD = {
  idle: 'Ready', listening: 'Listening', speaking: 'Speaking', thinking: 'Thinking', working: 'Working',
  searching: 'Searching', answered: 'Answering', verified: 'Verified', corrected: 'Corrected', 'barge-in': 'Interrupted', error: 'Error'
}

/** The call line under the orb: what the voice is doing and the words in play. */
export function renderCallLine(view, t, o = {}) {
  const call = view?.call ?? {}
  const state = call.state ?? 'idle'
  const said = call.said ? typed(call.said, call.saidAt, t, o.reduce) : ''
  const heard = call.heard ?? ''
  return `<div class="lk-call" data-state="${esc(state)}"><span class="lk-call-state"><i></i>${esc(CALL_WORD[state] ?? state)}</span>` +
    (heard ? `<p class="lk-heard"><span class="lk-micro">YOU</span>${esc(heard)}</p>` : '') +
    (said ? `<p class="lk-said"><span class="lk-micro">VOICE</span>${esc(said)}</p>` : '') + '</div>'
}

/** The regions of a panel frame, each an HTML string. */
export function panelParts(view, t, o = {}) {
  const th = theme(o.theme)
  const opts = { ...o, theme: th }
  return {
    orbit: renderLaneOrbit(view, t, opts),
    call: renderCallLine(view, t, opts),
    rail: renderLaneRail(view, t, opts),
    feed: view?.feed ? renderBlackboardFeed(view.feed, t, { ...opts, lanes: view.lanes }) : ''
  }
}

/**
 * One whole LanesPanel frame. Pure and deterministic given (view, t).
 * @param {{call?:object, lanes:object[], epoch?:number, feed?:object}} view
 * @param {number} t
 * @param {{theme?:string|object, size?:number, reduce?:boolean, orbitT?:number}} [o]
 */
export function renderLanesPanel(view, t, o = {}) {
  const p = panelParts(view, t, o)
  return `<div class="lk-root lk-panel" data-lk-theme="${theme(o.theme).name}">` +
    `<div class="lk-stage"><div class="lk-orbit-host">${p.orbit}</div><div class="lk-call-host">${p.call}</div></div>` +
    `<div class="lk-rail-host">${p.rail}</div><div class="lk-feed-host">${p.feed}</div></div>`
}
