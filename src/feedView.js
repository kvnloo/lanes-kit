// BlackboardFeed: the results blackboard as a list. Entries land when their packet reaches the slate
// (FX_DUR.packet after the write), sliding in with a flash in the lane's colour. A verify sweeps a check
// across the entry. A correction takes the old entry's place: the old words are struck and slide under
// it. A barge-in draws an epoch divider and crossfades the cancelled epoch's entries down; a refused late
// write shakes in struck through with why; a privacy block shows a lock; an escalation, a verdict and a
// long run's milestones each get their own card. Pure: renderBlackboardFeed(feed, t, o) -> HTML.
import { chainOf } from './feed.js'
import { FX_DUR } from './fx.js'
import { inferRole } from './model.js'
import { clamp01, eo, esc, io, n2 } from './math.js'
import { laneHue, roleTint, theme } from './themes.js'

const STATUS_WORD = { draft: 'DRAFT', verified: 'VERIFIED', corrected: 'CORRECTED' }
/** Seconds from a write to its entry landing: the packet's flight to the slate. */
export const LAND = FX_DUR.packet

function who(author, lanes) {
  const lane = lanes.find(l => l.id === author)
  return { name: lane?.label ?? author, role: lane?.role ?? inferRole(author, lane?.role), lane: lane ?? { role: inferRole(author) } }
}

const CHECK = k => `<svg class="lk-check" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.4l2.4 2.4l5.2-5.6" pathLength="1" stroke-dasharray="${n2(k)} 1"/></svg>`

function entryHtml(item, feed, lanes, t, th, o, extraOpacity = 1, collapse = 1) {
  const w = who(item.author, lanes)
  const c = laneHue(th, w.lane)
  const rc = roleTint(th, w.role)
  const ease = th.motion?.ease ?? 0.44
  const view = item.view
  const lands = view === 'current' || view === 'superseded'
  const at = item.at + (lands ? LAND : 0)
  // A correction does not enter: it takes over the slot of the entry it supersedes and morphs in place.
  const morphs = view === 'current' && item.supersedes != null && feed.items.some(i => i.key === String(item.supersedes))
  const inK = o.reduce || (morphs && t >= at) ? 1 : io(clamp01((t - at) / ease))
  if (inK <= 0.003) return ''
  let tag = ''
  const sinceStatus = t - (item.statusAt + LAND)
  if (view === 'stale') tag = `<span class="lk-tag" data-tag="stale">CANCELLED · EPOCH ${item.epoch}</span>`
  else if (view === 'dropped') tag = `<span class="lk-tag" data-tag="dropped">LATE · REFUSED (EPOCH ${item.epoch} &lt; ${item.refusedAt})</span>`
  else if (view === 'blocked') tag = '<span class="lk-tag" data-tag="blocked"><span class="lk-lock" aria-hidden="true"></span>PRIVACY · NOT SENT</span>'
  else if (item.kind === 'meta') tag = `<span class="lk-tag" data-tag="meta">ESCALATED → ${esc(who(item.to, lanes).role.toUpperCase())}</span>`
  else if (item.kind === 'verdict') tag = `<span class="lk-status" data-status="verdict">VERDICT${item.seats ? ` · ${item.seats} SEATS` : ''}${item.rounds ? ` · ${item.rounds} ROUNDS` : ''}</span>`
  else if (item.kind === 'progress') tag = `<span class="lk-status" data-status="progress">${Math.round((item.progress ?? 0) * 100)}%</span>`
  else {
    // A status flip waits for its packet too; the old word crossfades out under the new one.
    const shown = item.prevStatus && sinceStatus < 0 ? item.prevStatus : item.status
    const k = o.reduce || !item.prevStatus ? 1 : io(clamp01(sinceStatus / ease))
    const check = shown === 'verified' ? CHECK(o.reduce ? 1 : clamp01(sinceStatus / 0.4)) : ''
    const word = s => `${STATUS_WORD[s] ?? esc(String(s).toUpperCase())}${s === 'verified' && item.verifiedBy ? ` BY ${esc(who(item.verifiedBy, lanes).role.toUpperCase())}` : ''}`
    tag = `<span class="lk-status" data-status="${shown}"${k < 1 && shown === item.status ? ` style="opacity:${n2(k)}"` : ''}>${check}${word(shown)}</span>`
  }
  const dis = item.disputes != null && view === 'current' ? `<span class="lk-tag" data-tag="disputes">DISPUTES ${esc(who(feed.items.find(i => i.id === item.disputes)?.author, lanes).role.toUpperCase())}</span>` : ''
  const conf = item.confidence != null && view === 'current' && item.kind !== 'progress' ? `<span class="lk-conf" title="confidence">${Math.round(item.confidence * 100)}%</span>` : ''
  // Flash on landing (lane colour) and a sweep when a verify lands.
  const land = o.reduce ? 0 : 1 - clamp01((t - at) / 0.7)
  const sweep = !o.reduce && item.status === 'verified' && sinceStatus >= 0 && sinceStatus < 0.7 ? sinceStatus / 0.7 : -1
  const chain = chainOf(feed, item)
  let was = ''
  let body = `<p class="lk-text">${esc(item.text)}</p>`
  if (item.kind === 'progress') {
    // A long run's milestones: one card, a checklist that grows and a bar that fills.
    const steps = [...chain, item]
    const prevP = chain.length ? chain[chain.length - 1].progress ?? 0 : 0
    const pk = o.reduce ? 1 : io(clamp01((t - at) / ease))
    const p = prevP + ((item.progress ?? 0) - prevP) * pk
    body = `<ol class="lk-steps">${steps.map((s, i) => `<li${i === steps.length - 1 ? ` class="lk-step-new" style="opacity:${n2(pk)}"` : ''}>${CHECK(1)}${esc(s.text)}</li>`).join('')}</ol>` +
      `<div class="lk-progress"><i style="width:${(p * 100).toFixed(1)}%"></i></div>`
  } else if (chain.length && view === 'current') {
    // The correction took the old entry's place: old words strike, then slide under.
    const k = o.reduce ? 1 : clamp01((t - at) / ease)
    const strike = Math.round(io(clamp01(k * 1.6)) * 100)
    const slide = io(clamp01((k - 0.3) / 0.7))
    was = chain.map(old => `<p class="lk-was" style="opacity:${n2(0.4 + 0.6 * slide)};transform:translateY(${n2((1 - slide) * -10)}px)">` +
      `<span class="lk-was-tag">${esc(who(old.author, lanes).role.toUpperCase())} ${STATUS_WORD[old.status] ?? ''} · SUPERSEDED</span><s style="--lk-strike:${strike}%">${esc(old.text)}</s></p>`).join('')
    body = `<p class="lk-text" style="opacity:${n2(o.reduce ? 1 : io(clamp01(k * 1.4)))}">${esc(item.text)}</p>`
  }
  // Stale entries crossfade down when the epoch bumps; refused writes shake in.
  let op = inKOp(view, item, t, ease, o)
  op *= extraOpacity
  let dx = 0
  if (view === 'dropped' && !o.reduce) { const k = clamp01((t - item.at) / 0.6); dx = 7 * Math.sin(k * Math.PI * 5) * (1 - k) }
  const dy = (1 - inK) * -10
  const styles = [`--lk-c:${c}`, `--lk-rc:${rc}`, `opacity:${n2(op * inK)}`]
  if (dx || dy) styles.push(`transform:translate(${n2(dx)}px,${n2(dy)}px)`)
  if (land > 0) styles.push(`--lk-land:${n2(land)}`)
  if (sweep >= 0) styles.push(`--lk-sweep:${(sweep * 140 - 20).toFixed(1)}%`)
  if (collapse < 1) styles.push(`max-height:${(collapse * 160).toFixed(1)}px`, 'overflow:hidden', `margin-top:${(collapse * 6).toFixed(1)}px`)
  const cls = `lk-entry${land > 0 ? ' lk-landing' : ''}${sweep >= 0 ? ' lk-sweep' : ''}`
  return `<li class="${cls}" data-view="${view}" data-kind="${esc(item.kind)}" data-status="${item.status}" data-author="${esc(item.author)}" style="${styles.join(';')}">` +
    `<div class="lk-entry-head"><i class="lk-dot"></i><span class="lk-role">${w.role.toUpperCase()}</span><span class="lk-author">${esc(w.name)}</span>${dis}${tag}${conf}</div>` +
    body + was + '</li>'
}

function inKOp(view, item, t, ease, o) {
  if (view === 'stale') {
    const at = item.viewAt ?? item.staleAt ?? 0
    return 1 - 0.45 * (o.reduce ? 1 : io(clamp01((t - at) / ease)))
  }
  if (view === 'dropped' || view === 'blocked') return view === 'dropped' ? 0.7 : 1
  return 1
}

/** Where an entry sits: a correction takes the place of the draft it superseded. */
function sortAt(item, feed) {
  const chain = chainOf(feed, item)
  return chain.length ? chain[0].at : item.at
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
  const ease = th.motion?.ease ?? 0.44
  // A superseded draft stays in its slot until the correction's packet lands, then morphs into it.
  const pending = i => {
    if (i.view !== 'superseded' || o.reduce) return false
    const by = feed.items.find(x => x.id != null && x.id === i.supersededBy)
    return by && t < by.at + LAND
  }
  const shown = (feed?.items ?? []).filter(i => (i.view !== 'superseded' || pending(i)) && i.view !== 'evicted').map(i => (pending(i) ? { ...i, view: 'current' } : i))
  const rows = []
  for (const item of shown) {
    const lands = item.view === 'current'
    const visibleAt = item.at + (lands ? LAND : 0)
    if (!o.reduce && t < visibleAt) continue
    rows.push({ at: sortAt(item, feed), key: item.key, appear: visibleAt, item })
  }
  for (const b of feed?.bumps ?? []) rows.push({ at: b.at, bump: b, appear: b.at, key: `bump:${b.epoch}` })
  rows.sort((a, b) => a.at - b.at || (a.bump ? 1 : 0) - (b.bump ? 1 : 0))
  const max = o.max ?? 8
  // The newest arrival pushes the oldest out: it fades and collapses instead of vanishing.
  const tail = rows.slice(-max)
  const gone = rows.length > max ? rows[rows.length - max - 1] : null
  const newest = Math.max(...tail.map(r => r.appear), -Infinity)
  const html = []
  if (gone && !o.reduce && t - newest < ease) {
    const k = 1 - io(clamp01((t - newest) / ease))
    html.push(gone.bump ? '' : entryHtml(gone.item, feed, lanes, t, th, o, k, k))
  }
  for (const r of tail) {
    if (r.bump) {
      const k = o.reduce ? 1 : eo(clamp01((t - r.bump.at) / ease))
      html.push(`<li class="lk-bump" style="opacity:${n2(k)};--lk-grow:${n2(k)}"><span>${esc(r.bump.reason ?? 'barge-in').toUpperCase()} · EPOCH ${r.bump.epoch}</span></li>`)
    } else html.push(entryHtml(r.item, feed, lanes, t, th, o))
  }
  const current = shown.filter(i => i.view === 'current' && (o.reduce || t >= i.at + LAND)).length
  return `<section class="lk-feed" aria-label="Blackboard"><header class="lk-head"><span class="lk-micro">BLACKBOARD</span>` +
    `<span class="lk-count">${current} current</span></header>` +
    `<ol class="lk-entries">${html.join('') || '<li class="lk-empty">Nothing on the board yet.</li>'}</ol></section>`
}
