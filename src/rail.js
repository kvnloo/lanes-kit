// LaneRail: one row per lane. Size (FAST / SMALL / LARGE / COUNCIL), model name, badges
// (LOCAL / FREE / SUB, effort pips), a state pill, and the lane's newest words as speech.
// Ported from Glide's lanesPopup.ts rows and the film's rail rows (typed-on words, slide-in on spin-up).
import { EFFORT_PIPS } from './model.js'
import { eo, esc, n2 } from './math.js'
import { laneSplit } from './orbit.js'
import { roleTint, stateTone, theme } from './themes.js'

const BILL = { free: 'FREE', subscription: 'SUB', paid: 'PAID' }
/** Characters per second the words type on at (the film's rail). */
export const TYPE_CPS = 46

/** The words a lane has said by time t: typed on from `textAt` unless motion is reduced. */
export function typed(text, textAt, t, reduce) {
  if (!text) return ''
  if (reduce || textAt == null) return text
  const k = Math.max(0, Math.floor((t - textAt) * TYPE_CPS))
  return text.slice(0, k)
}

export function badges(lane) {
  const out = []
  if (lane.provider === 'local') out.push({ text: 'LOCAL', kind: 'local' })
  if (lane.billing && BILL[lane.billing]) out.push({ text: BILL[lane.billing], kind: lane.billing })
  if (lane.effort && EFFORT_PIPS[lane.effort]) out.push({ text: lane.effort.toUpperCase(), kind: 'effort', pips: EFFORT_PIPS[lane.effort] })
  return out
}

function badgeHtml(b) {
  const pips = b.pips ? `<span class="lk-pips" aria-hidden="true">${[0, 1, 2, 3].map(i => `<i${i < b.pips ? ' class="on"' : ''}></i>`).join('')}</span>` : ''
  return `<span class="lk-badge" data-badge="${b.kind}">${pips}${esc(b.text)}</span>`
}

/** One rail row as HTML. */
export function laneRow(lane, t, o = {}) {
  const th = theme(o.theme)
  const c = lane.hue ?? roleTint(th, lane.role)
  const tone = stateTone(th, lane.state)
  const rk = o.reduce ? 1 : eo(laneSplit(lane, t))
  if (rk <= 0.003) return ''
  const words = typed(lane.text, lane.textAt, t, o.reduce)
  const typing = words.length < (lane.text ?? '').length
  const line = words
    ? `<p class="lk-words">“${esc(words)}${typing ? '' : '”'}${typing ? '<span class="lk-caret"></span>' : ''}</p>`
    : lane.state === 'thinking' ? '<p class="lk-words lk-wait"><i></i><i></i><i></i></p>' : ''
  const style = `--lk-c:${c};--lk-tone:${tone};opacity:${n2(rk)};transform:translateX(${n2((1 - rk) * 18)}px)`
  return `<li class="lk-row" data-lane="${esc(lane.id)}" data-role="${lane.role}" data-state="${esc(lane.state)}" style="${style}">` +
    `<div class="lk-row-head"><span class="lk-swatch" aria-hidden="true"><i></i></span>` +
    `<span class="lk-role">${lane.role.toUpperCase()}</span>` +
    `<span class="lk-model" title="${esc(lane.model ?? lane.label)}">${esc(lane.label ?? lane.id)}</span>` +
    `<span class="lk-pill" data-state="${esc(lane.state)}"><i></i>${esc(lane.state.toUpperCase())}</span></div>` +
    (badges(lane).length ? `<div class="lk-badges">${badges(lane).map(badgeHtml).join('')}</div>` : '') +
    line + '</li>'
}

/**
 * One LaneRail frame. Pure given (view, t).
 * @param {{lanes:object[], epoch?:number}} view
 */
export function renderLaneRail(view, t, o = {}) {
  const lanes = view?.lanes ?? []
  const rows = lanes.map(l => laneRow(l, t, o)).join('')
  const live = lanes.filter(l => l.state === 'thinking').length
  return `<section class="lk-rail" aria-label="Helper lanes"><header class="lk-head"><span class="lk-micro">HELPER LANES</span>` +
    `<span class="lk-count">${lanes.length ? `${lanes.length} lanes${live ? ` · ${live} thinking` : ''}` : 'no lanes yet'}</span>` +
    `<span class="lk-epoch" title="Blackboard epoch: bumps on every barge-in">epoch ${Number(view?.epoch ?? 0)}</span></header>` +
    `<ol class="lk-rows">${rows || '<li class="lk-empty">Helper lanes appear here when the voice hands work off.</li>'}</ol></section>`
}
