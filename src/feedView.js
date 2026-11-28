// BlackboardFeed: the results blackboard as a list. A correction shows the draft it superseded struck
// through beneath it; a barge-in draws an epoch divider and fades the cancelled epoch's entries; a late
// write the board refused is drawn struck with why. Pure: renderBlackboardFeed(feed, t, o) -> HTML.
import { chainOf } from './feed.js'
import { inferRole } from './model.js'
import { clamp01, esc, n2 } from './math.js'
import { roleTint, theme } from './themes.js'

const STATUS_WORD = { draft: 'DRAFT', verified: 'VERIFIED', corrected: 'CORRECTED' }

function who(author, lanes) {
  const lane = lanes.find(l => l.id === author)
  return { name: lane?.label ?? author, role: lane?.role ?? inferRole(author, lane?.role) }
}

function entryHtml(item, feed, lanes, t, th, o) {
  const w = who(item.author, lanes)
  const c = roleTint(th, w.role)
  const fade = o.reduce ? 1 : clamp01((t - item.at) / 0.4)
  const view = item.view
  let tag = ''
  if (view === 'stale') tag = `<span class="lk-tag" data-tag="stale">CANCELLED · EPOCH ${item.epoch}</span>`
  else if (view === 'dropped') tag = `<span class="lk-tag" data-tag="dropped">LATE · DROPPED (EPOCH ${item.epoch} &lt; ${item.refusedAt})</span>`
  else tag = `<span class="lk-status" data-status="${item.status}">${STATUS_WORD[item.status] ?? esc(item.status.toUpperCase())}${item.verifiedBy ? ` BY ${esc(who(item.verifiedBy, lanes).role.toUpperCase())}` : ''}</span>`
  const conf = item.confidence != null && view === 'current' ? `<span class="lk-conf" title="confidence">${Math.round(item.confidence * 100)}%</span>` : ''
  const flash = !o.reduce && item.statusAt > item.at && t - item.statusAt < 1.2 ? ' lk-flash' : ''
  const was = chainOf(feed, item).map(old =>
    `<p class="lk-was"><span class="lk-was-tag">${esc(who(old.author, lanes).role.toUpperCase())} ${STATUS_WORD[old.status] ?? ''} · SUPERSEDED</span><s>${esc(old.text)}</s></p>`).join('')
  return `<li class="lk-entry${flash}" data-view="${view}" data-status="${item.status}" data-author="${esc(item.author)}" style="--lk-c:${c};opacity:${n2(fade * (view === 'stale' || view === 'dropped' ? 0.55 : 1))}">` +
    `<div class="lk-entry-head"><i class="lk-dot"></i><span class="lk-role">${w.role.toUpperCase()}</span><span class="lk-author">${esc(w.name)}</span>${tag}${conf}</div>` +
    `<p class="lk-text">${esc(item.text)}</p>${was}</li>`
}

/**
 * One BlackboardFeed frame.
 * @param {{epoch:number, items:object[], bumps:object[]}} feed from feedReduce
 * @param {number} t
 * @param {{theme?:any, lanes?:object[], max?:number, reduce?:boolean}} [o]
 */
export function renderBlackboardFeed(feed, t, o = {}) {
  const th = theme(o.theme)
  const lanes = o.lanes ?? []
  const shown = (feed?.items ?? []).filter(i => i.view !== 'superseded' && i.view !== 'evicted')
  const rows = []
  for (const item of shown) rows.push({ at: item.at, html: entryHtml(item, feed, lanes, t, th, o) })
  for (const b of feed?.bumps ?? []) {
    rows.push({ at: b.at, bump: true, html: `<li class="lk-bump" style="opacity:${n2(o.reduce ? 1 : clamp01((t - b.at) / 0.4))}"><span>${esc(b.reason ?? 'barge-in').toUpperCase()} · EPOCH ${b.epoch}</span></li>` })
  }
  rows.sort((a, b) => a.at - b.at || (a.bump ? 1 : 0) - (b.bump ? 1 : 0))
  const max = o.max ?? 8
  const tail = rows.slice(-max)
  return `<section class="lk-feed" aria-label="Blackboard"><header class="lk-head"><span class="lk-micro">BLACKBOARD</span>` +
    `<span class="lk-count">${shown.filter(i => i.view === 'current').length} current</span></header>` +
    `<ol class="lk-entries">${tail.map(r => r.html).join('') || '<li class="lk-empty">Nothing on the board yet.</li>'}</ol></section>`
}
