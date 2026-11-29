// Context board view (blackboard v2). Pure: renderContextBoard(view, t, o) -> HTML string, where
// view.context is a contextTimeline(). One card per question slot, capped, ranked; drafts never land here.
// Motion follows the house rules: everything enters and leaves over the theme's ease (0.42-0.45 s), and
// every motion means something arrived:
//   - a slot opens as a one-line OPEN card (height opens, then the line fades in);
//   - the editor promotes a claim: the card grows from OPEN to CONCLUSION and its backers fly in as dots
//     (lane role colours) from the lane side, one per lane; each landing pulses and nudges confidence up;
//   - agreement adds a dot, never a card; a verify draws the check;
//   - while the voice says a card its edge glows; when it has been said the unheard dot shrinks away;
//   - a correction to a heard card turns it CHANGED (warn edge, the old value struck under the new one);
//   - a decision pins a NEEDS YOU card on top and the rest slide down;
//   - a topic change sends the cards down into the Earlier shelf, which then fades with age;
//   - call end: cards leave; "keep that" shows a Kept to notes toast.
// Positions are absolute inside the stack and eased between board snapshots, so a re-rank slides.
import { cardKind, combineConfidence, contextBoard, isHeard, readContext, LEAD_ORDER } from './context.js'
import { clamp01, esc, io, n2 } from './math.js'
import { roleTint, theme } from './themes.js'
import { CLAY, springTo } from './adapters/jarvis-orb/clay.js'

/**
 * Card heights per kind (px). Text is one line per row, so heights are fixed and positions exact.
 * `cap`: visible cards per view (phone 4, desktop 5). `fly`: the fallback start offset of a backer dot
 * when no host has measured where its lane's chip is (string-only renders); mountLanesPanel replaces it
 * with the real offset to the lane's chip (phone) or rail swatch (desktop).
 */
export const CB_LAYOUT = Object.freeze({
  phone: { open: 44, conclusion: 64, changed: 84, needs: 72, gap: 8, fly: [-26, -86], cap: 4 },
  wide: { open: 50, conclusion: 76, changed: 98, needs: 84, gap: 10, fly: [-150, -28], cap: 5 }
})
const FLY_S = 0.62

const SVG = body => `<svg class="lk-glyph" viewBox="0 0 14 14" aria-hidden="true">${body}</svg>`
const CHECK = k => `<svg class="lk-cb-check" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.4l2.4 2.4l5.2-5.6" pathLength="1" stroke-dasharray="${n2(k)} 1"/></svg>`
const CHEV = SVG('<path d="M3.5 5.2L7 8.7l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>')
const NOTE = SVG('<rect x="3" y="2.2" width="8" height="9.6" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5 5.2h4M5 7.4h4M5 9.4h2.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>')

/** The card's kind before its newest kind change, and when that change happened. */
function kindStep(c, t) {
  const steps = [['open', c.createdAt]]
  if (c.needs) return { kind: cardKind(c), prev: null, at: c.createdAt }
  if (c.promotedAt != null && c.promotedAt <= t) steps.push(['conclusion', c.promotedAt])
  if (c.changedAt != null && c.changedAt <= t) steps.push(['changed', c.changedAt])
  if (c.changedAt != null && c.heardAt != null && c.heardAt > c.changedAt && c.heardAt <= t) steps.push(['conclusion', c.heardAt])
  const last = steps[steps.length - 1]
  const prev = steps.length > 1 ? steps[steps.length - 2][0] : null
  return { kind: last[0], prev, at: last[1] }
}

function layoutOf(state, at, L) {
  const b = contextBoard(state, at, { cap: L.cap })
  let y = 0
  const items = new Map()
  for (const c of b.visible) {
    const h = L[cardKind(c)] ?? L.conclusion
    items.set(c.id, { y, h, op: 1, s: 1 })
    y += h + L.gap
  }
  return { items, total: Math.max(0, y - L.gap), shelved: new Set(state.cards.filter(c => c.shelvedAt != null).map(c => c.id)), ended: state.ended != null }
}

/** Ease one board layout into the next. `from` items keep their last eased place. */
function blend(from, to, dt, ease, reduce) {
  const e = reduce ? 1 : io(clamp01(dt / ease))
  const out = new Map()
  for (const [id, p] of to.items) {
    const f = from.get(id)
    if (f) out.set(id, { y: f.y + (p.y - f.y) * e, h: f.h + (p.h - f.h) * e, op: f.op + (1 - f.op) * e, s: f.s + (1 - f.s) * e })
    // Entering: the slot opens (height first), then the card fades in.
    else out.set(id, { y: p.y, h: p.h * e, op: clamp01((e - 0.3) / 0.7), s: 1, enter: true })
  }
  // Leaving, top card first (60 ms apart): down toward the Earlier shelf (topic change) or out in place (call end).
  const leaving = [...from].filter(([id, f]) => !to.items.has(id) && f.op > 0.003).sort((a, b) => a[1].y - b[1].y)
  leaving.forEach(([id, f], i) => {
    const ei = reduce ? 1 : io(clamp01((dt - 0.06 * i) / ease))
    const drift = to.shelved.has(id) ? 18 : 8
    out.set(id, { y: f.y + drift * ei, h: f.h, op: f.op * (1 - ei), s: f.s - 0.03 * ei, leave: true })
  })
  return out
}

const memo = new WeakMap()
/** Eased card positions at t (chained across snapshots so a quick second change continues the first). */
function positions(tl, t, L, name, ease, reduce) {
  let m = memo.get(tl)
  if (!m) memo.set(tl, (m = {}))
  const key = `${name}:${ease}:${reduce ? 1 : 0}`
  if (!m[key] || m[key].n !== tl.snaps.length) m[key] = { n: tl.snaps.length, starts: [new Map()], layouts: [] }
  const c = m[key]
  const lay = k => (c.layouts[k] ??= layoutOf(tl.snaps[k].state, tl.snaps[k].at, L))
  const k = tl.index(t)
  for (let i = c.starts.length; i <= k; i++) {
    const prevAt = tl.snaps[i - 1].at
    const dt = tl.snaps[i].at - (Number.isFinite(prevAt) ? prevAt : tl.snaps[i].at - 99)
    c.starts[i] = i === 1 ? new Map() : blend(c.starts[i - 1], lay(i - 1), dt, ease, reduce)
  }
  if (k === 0) return new Map()
  return blend(c.starts[k], lay(k), t - tl.snaps[k].at, ease, reduce)
}

/** Confidence the card shows at t: grows as each backer's dot lands. */
function shownConfidence(c, t, flyAt, reduce) {
  if (c.confidence == null) return null
  const landed = c.support.filter((s, i) => reduce || t >= flyAt(s, i) + FLY_S)
  if (!landed.length) return null
  // Confidence is what the landed backers support: each landing raises it (never a dip).
  const conf = list => (list.length === c.support.length ? c.confidence : combineConfidence(list.map(s => s.confidence), list.some(s => s.verified)))
  const n = landed.length
  const target = conf(landed)
  const prev = n > 1 ? conf(landed.slice(0, -1)) : target * 0.6
  const lastAt = flyAt(landed[n - 1], c.support.indexOf(landed[n - 1])) + FLY_S
  const k = reduce ? 1 : io(clamp01((t - lastAt) / 0.44))
  return prev + (target - prev) * k
}

function dotsHtml(c, t, th, L, reduce, flyAt) {
  const out = []
  c.support.forEach((s, i) => {
    const col = roleTint(th, s.role)
    const at = flyAt(s, i)
    const k = reduce ? 1 : clamp01((t - at) / FLY_S)
    if (k <= 0) return
    const style = [`--lk-dc:${col}`]
    let cls = 'lk-cb-dot'
    if (k < 1) {
      // In flight from its lane's chip, on a curve, shrinking as it arrives. --lk-fx/--lk-fy is the offset
      // from the dot's place to the chip: L.fly here, the measured one once a host places it (data-from).
      const nat = Boolean(th.jarvis?.native)
      // jarvis: launched like clay (the small clay's underdamped spring, overshooting its seat once), stretched along
      // its velocity 1.45 -> 1 over the first 0.5 s, on an 18 px arc
      const cl = CLAY.small
      // (the last 20 % of the flight settles the overshoot onto the seat, so the hand-over to the landed dot does not jump)
      const sp = springTo(k * FLY_S, cl.w, cl.z, cl.v0)
      const e = nat ? sp + (1 - sp) * io(clamp01((k - 0.8) / 0.2)) : io(k)
      const [fx, fy] = L.fly
      style.push(`--lk-fx:${fx}px`, `--lk-fy:${fy}px`, `--lk-r:${n2(1 - e)}`, `--lk-arc:${n2((nat ? 18 : 26) * Math.sin(Math.PI * clamp01(e)))}px`, `--lk-s:${n2(1.5 - 0.5 * clamp01(e))}`, `opacity:${n2(0.35 + 0.65 * Math.min(1, k * 3))}`)
      if (nat) style.push(`--lk-sx:${n2(1 + 0.45 * Math.pow(1 - clamp01((k * FLY_S) / 0.5), 1.5))}`)
      cls += ' lk-cb-fly'
    } else {
      const land = reduce ? 1 : clamp01((t - at - FLY_S) / 0.6)
      if (land < 1) { style.push(`--lk-ring:${n2(land)}`); cls += ' lk-cb-landed' }
    }
    out.push(`<i class="${cls}"${k < 1 ? ` data-from="${esc(s.lane)}"` : ''} title="${esc(String(s.role).toUpperCase())}${s.label ? ` · ${esc(s.label)}` : ''}${s.verified ? ' · verified' : ''}" style="${style.join(';')}"></i>`)
  })
  return out.join('')
}

function workDots(c, t, th, reduce) {
  return c.working.map((w, i) => {
    const op = reduce ? 0.9 : 0.35 + 0.65 * Math.max(0, Math.sin(t * 5.2 - i * 1.1))
    const inK = reduce ? 1 : io(clamp01((t - w.at) / 0.44))
    return `<i class="lk-cb-wdot" style="--lk-dc:${roleTint(th, w.role)};opacity:${n2(op * inK)};transform:scale(${n2(0.4 + 0.6 * inK)})"></i>`
  }).join('')
}

function openLine(c) {
  const lead = [...c.working].sort((a, b) => LEAD_ORDER.indexOf(a.role) - LEAD_ORDER.indexOf(b.role))[0]
  if (!lead) return `${c.label} · lanes starting`
  return `${c.label} · ${lead.label ?? String(lead.role)} checking`
}

/** The inner content of one card for a kind (crossfaded when the kind changes). */
function cardInner(c, kind, t, th, L, o, flyAt) {
  const reduce = o.reduce
  const heard = isHeard(c)
  // Unheard marker: a small accent dot that shrinks away once the voice has said this version.
  const hk = c.heardAt != null && heard ? (reduce ? 0 : 1 - io(clamp01((t - c.heardAt) / 0.44))) : 1
  const mark = hk > 0.01 && kind !== 'open' ? `<i class="lk-cb-new" title="not heard yet" style="transform:scale(${n2(hk)});opacity:${n2(hk)};width:${n2(6 * hk)}px;margin-right:${n2(7 * hk)}px"></i>` : ''
  if (kind === 'open') {
    return `<div class="lk-cb-row lk-cb-open-row"><span class="lk-cb-spin" aria-hidden="true">${workDots(c, t, th, reduce) || '<i class="lk-cb-wdot" style="opacity:0.4"></i>'}</span><span class="lk-cb-line">${esc(openLine(c))}</span></div>`
  }
  const conf = shownConfidence(c, t, flyAt, reduce)
  const confHtml = conf != null && !c.needs ? `<span class="lk-cb-conf">${Math.round(conf * 100)}%</span>` : ''
  const verified = c.verified && !c.needs
  // The check draws when the first verifying backer lands.
  const vAt = verified ? Math.min(...c.support.filter(s => s.verified).map(s => flyAt(s, c.support.indexOf(s)) + FLY_S)) : null
  const vk = verified ? (reduce ? 1 : clamp01((t - vAt) / 0.4)) : 0
  const check = verified && vk > 0 ? `<span class="lk-cb-verified" title="verified" style="opacity:${n2(Math.min(1, vk * 2))}">${CHECK(vk)}</span>` : ''
  const tag = kind === 'needs' ? 'NEEDS YOU' : kind === 'changed' ? 'CHANGED' : String(c.tag ?? c.label ?? '').toUpperCase()
  const dots = c.needs ? '' : `<span class="lk-cb-dots">${dotsHtml(c, t, th, L, reduce, flyAt)}</span>`
  const head = `<div class="lk-cb-row lk-cb-head">${mark}<span class="lk-cb-tag">${esc(tag)}</span><span class="lk-cb-end">${check}${dots}${confHtml}</span></div>`
  if (kind === 'needs') {
    const acts = (c.needs.actions ?? []).map((a, i) => `<button type="button" class="lk-cb-act${i === 0 ? ' lk-cb-primary' : ''}" data-lk-act="${esc(a)}">${esc(a)}</button>`).join('')
    return head + `<div class="lk-cb-row lk-cb-ask"><span class="lk-cb-claim">${esc(c.text)}</span><span class="lk-cb-acts">${acts}</span></div>`
  }
  // A silent replacement (unheard) or a change crossfades the claim; CHANGED keeps the old value struck.
  const swapAt = c.changedAt ?? c.revisedAt
  const sk = swapAt != null && !reduce ? io(clamp01((t - swapAt) / 0.44)) : 1
  const old = c.history[c.history.length - 1]
  let claim = `<span class="lk-cb-claim">${esc(c.text)}</span>`
  if (sk < 1 && old) claim = `<span class="lk-cb-swap"><span class="lk-cb-claim" style="opacity:${n2(1 - sk)};transform:translateY(${n2(-6 * sk)}px)">${esc(old.text)}</span><span class="lk-cb-claim" style="opacity:${n2(sk)};transform:translateY(${n2(6 * (1 - sk))}px)">${esc(c.text)}</span></span>`
  let body = `<div class="lk-cb-row lk-cb-body">${claim}</div>`
  if (o.wide && c.detail) body += `<div class="lk-cb-row lk-cb-detail">${esc(c.detail)}</div>`
  if (kind === 'changed' && old) {
    const strike = reduce ? 100 : Math.round(io(clamp01((t - c.changedAt - 0.2) / 0.5)) * 100)
    body += `<div class="lk-cb-row lk-cb-was"><span class="lk-cb-was-tag">WAS</span><s style="--lk-strike:${strike}%">${esc(old.text)}</s></div>`
  }
  return head + body
}

/**
 * One context board frame (phone or wide). `view.context` is a contextTimeline().
 * @param {object} view a lanes view with .context
 * @param {number} t
 * @param {{theme?:any, reduce?:boolean, wide?:boolean, dev?:boolean}} [o]
 */
export function renderContextBoard(view, t, o = {}) {
  const th = theme(o.theme)
  const tl = view?.context
  const ease = th.motion?.ease ?? 0.44
  const name = o.wide ? 'wide' : 'phone'
  const L = CB_LAYOUT[name]
  if (!tl) return `<section class="lk-cb" data-lk-cb="${name}"><header class="lk-head"><span class="lk-micro">CONTEXT</span></header></section>`
  const state = tl.at(t)
  const board = contextBoard(state, t, { cap: L.cap })
  const pos = positions(tl, t, L, name, ease, o.reduce)
  const flyAt = c => (s, i) => Math.max(s.at, c.promotedAt ?? s.at) + (c.promotedAt != null && s.at <= c.promotedAt ? i * 0.16 : 0)
  // Cards to draw: visible now, plus any still leaving.
  const byId = id => state.cards.find(c => c.id === id)
  const cards = []
  let bottom = 0
  for (const [id, p] of pos) {
    const c = byId(id)
    if (!c || p.op <= 0.003) continue
    const ks = kindStep(c, t)
    const kr = o.reduce || ks.prev == null ? 1 : clamp01((t - ks.at) / ease)
    const fa = flyAt(c)
    let inner = cardInner(c, ks.kind, t, th, L, o, fa)
    if (kr < 1) {
      // Sequential crossfade: the old face leaves in the first 45%, the new one arrives after it.
      const old = c.history[c.history.length - 1]
      const was = ks.kind === 'changed' && old ? { ...c, text: old.text, support: old.support, confidence: old.confidence, changedAt: null, revisedAt: null, history: c.history.slice(0, -1) } : c
      const outK = 1 - io(clamp01(kr / 0.5))
      const inK = io(clamp01((kr - 0.3) / 0.7))
      inner = `<div class="lk-cb-x" style="opacity:${n2(outK)}">${cardInner(was, ks.prev, t, th, L, { ...o, reduce: true }, fa)}</div><div class="lk-cb-x lk-cb-x-in" style="opacity:${n2(inK)};transform:translateY(${n2(4 * (1 - inK))}px)">${inner}</div>`
    }
    const kind = ks.kind
    const styles = [`top:${n2(p.y)}px`, `height:${n2(p.h)}px`, `opacity:${n2(p.op)}`]
    if (p.s !== 1) styles.push(`transform:scale(${n2(p.s)})`)
    // CHANGED: a brief warn highlight; landing / promotion: a short glow.
    const flash = c.changedAt != null && !o.reduce ? 1 - clamp01((t - c.changedAt) / 1.6) : 0
    if (flash > 0) styles.push(`--lk-hl:${n2(flash)}`)
    const glow = c.promotedAt != null && !o.reduce && !c.needs ? 1 - clamp01((t - c.promotedAt) / 0.9) : 0
    if (glow > 0 && flash <= 0) styles.push(`--lk-glow:${n2(glow)}`)
    const pin = c.needs && !o.reduce ? 1 - clamp01((t - c.createdAt) / 0.9) : 0
    if (pin > 0) styles.push(`--lk-glow:${n2(pin)}`)
    const speaking = c.speakingAt != null && c.speakingAt <= t && !isHeard(c)
    if (speaking) styles.push(`--lk-say:${n2(o.reduce ? 1 : 0.55 + 0.45 * Math.sin((t - c.speakingAt) * 3.4) ** 2)}`)
    // jarvis: the iridescent hairline drifts at the orb's own speed (0.6 rad/s) and NEEDS YOU's surface layer breathes on sin 0.6 t
    if (th.jarvis?.native) { const ph = (0.6 * t) / (2 * Math.PI); styles.push(`--jv-ph:${n2(ph - Math.floor(ph))}`, `--jv-br:${o.reduce ? 0 : n2(Math.sin(0.6 * t))}`) }
    cards.push(`<li class="lk-cb-card${flash > 0 ? ' lk-cb-hl' : ''}${glow > 0 || pin > 0 ? ' lk-cb-glow' : ''}${speaking ? ' lk-cb-say' : ''}" data-kind="${kind}" data-card="${esc(c.id)}" data-heard="${isHeard(c)}"${p.leave ? ' data-leaving' : ''} style="${styles.join(';')}">${inner}</li>`)
    if (!p.leave) bottom = Math.max(bottom, p.y + p.h)
  }
  // Earlier shelf: one line per previous topic (and any overflow), fading with age.
  const shelf = board.shelf.map(sh => {
    const age = t - sh.at
    const inK = o.reduce ? 1 : io(clamp01((age - 0.45) / ease))
    const fade = 1 - 0.55 * clamp01(age / state.fadeAfter)
    const outK = o.reduce ? 1 : 1 - io(clamp01((age - state.fadeAfter + ease) / ease))
    const n = sh.cards.length
    const bits = [`${n} card${n === 1 ? '' : 's'}`, sh.waiting ? `${sh.waiting} waiting on you` : ''].filter(Boolean).join(' · ')
    return `<li class="lk-cb-shelf-row" style="opacity:${n2(inK * fade * outK)};max-height:${n2(40 * inK)}px;transform:translateY(${n2((1 - inK) * -8)}px)"><span class="lk-cb-tag">EARLIER</span><span class="lk-cb-shelf-title">${esc(sh.title)}</span><span class="lk-cb-shelf-sum">${esc(bits)}</span>${sh.waiting ? '<i class="lk-cb-wait"></i>' : ''}<span class="lk-cb-chev">${CHEV}</span></li>`
  }).join('')
  // Header: the topic (crossfades on a topic change) and how many cards the user has not heard.
  const topics = state.topics
  const cur = topics[topics.length - 1]
  const prevT = topics.length > 1 ? topics[topics.length - 2] : null
  const tk = cur && prevT && !o.reduce ? io(clamp01((t - cur.at) / ease)) : 1
  const tOut = 1 - Math.min(1, 2 * tk)
  const tIn = Math.max(0, 2 * tk - 1)
  const title = cur ? (tk < 1 ? `<span class="lk-cb-topic lk-xfade"><span style="opacity:${n2(tOut)};transform:translateY(${n2(-5 * (1 - tOut))}px)">${esc(prevT.title)}</span><span style="opacity:${n2(tIn)};transform:translateY(${n2(5 * (1 - tIn))}px)">${esc(cur.title)}</span></span>` : `<span class="lk-cb-topic"><span>${esc(cur.title)}</span></span>`) : ''
  const unheard = board.visible.filter(c => c.claim != null && !isHeard(c) && cardKind(c) !== 'open').length
  const count = state.ended == null && unheard ? `<span class="lk-cb-count"><i class="lk-cb-new"></i>${unheard} new</span>` : '<span class="lk-cb-count"></span>'
  // Kept to notes toast (call end + "keep that").
  let toast = ''
  if (state.kept?.topics.length) {
    const k = o.reduce ? 1 : io(clamp01((t - state.kept.at - 0.35) / ease))
    const what = state.kept.topics.map(x => x.title).join(' + ')
    const n = state.kept.topics.reduce((a, x) => a + x.cards.length, 0)
    toast = `<div class="lk-cb-toast" role="status" style="opacity:${n2(k)};transform:translate(-50%,${n2(14 * (1 - k))}px)"><span class="lk-cb-toast-ic">${NOTE}</span><span class="lk-cb-toast-main">Kept to notes</span><span class="lk-cb-toast-sum">${esc(what)} · ${n} card${n === 1 ? '' : 's'}</span></div>`
  } else if (state.ended != null) {
    const k = o.reduce ? 1 : io(clamp01((t - state.ended - 0.35) / ease))
    toast = `<div class="lk-cb-toast lk-cb-toast-quiet" role="status" style="opacity:${n2(k)};transform:translate(-50%,${n2(14 * (1 - k))}px)"><span class="lk-cb-toast-main">${state.kept ? 'Nothing to keep on this topic' : 'Board cleared'}</span></div>`
  }
  const empty = !cards.length && !shelf && !toast ? `<li class="lk-cb-empty">Conclusions land here, one per question.</li>` : ''
  // The dev panel follows the board unless the host places it elsewhere (the wide panel puts it under the rail).
  const dev = o.wide && !o.noDev ? renderVoiceSees(state, t, { ...o, tl }) : ''
  return `<section class="lk-cb" data-lk-cb="${name}" aria-label="Context board"><header class="lk-head"><span class="lk-micro">CONTEXT</span>${title}${count}</header>` +
    `<ol class="lk-cb-stack" style="--lk-cb-h:${n2(bottom)}px">${cards.join('')}${empty}</ol>` +
    `<ol class="lk-cb-shelf">${shelf}</ol>${toast}</section>${dev}`
}

/** Compact JSON: top-level keys on their own lines, one line per card (wrapped by CSS). */
export function compactJson(obj) {
  const one = v => JSON.stringify(v).replace(/","/g, '", "').replace(/":/g, '": ').replace(/,"/g, ', "')
  const lines = Object.entries(obj).map(([k, v]) => {
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') return `  "${k}": [\n${v.map(x => `    ${one(x)}`).join(',\n')}\n  ]`
    return `  "${k}": ${one(v)}`
  })
  return `{\n${lines.join(',\n')}\n}`
}

/** Syntax-tinted JSON (keys, strings, numbers), escaped; ids new since the last read are marked. */
function tintJson(obj, fresh = new Set()) {
  const json = compactJson(obj)
  return esc(json)
    .replace(/(&quot;[a-z_]+&quot;)(: )/g, '<span class="lk-j-k">$1</span>$2')
    .replace(/(&quot;id&quot;<\/span>: )&quot;([a-z0-9-]+)&quot;/g, (m, k, id) => `${k}<span class="lk-j-s${fresh.has(id) ? ' lk-j-fresh' : ''}">&quot;${id}&quot;</span>`)
    .replace(/(<\/span>: )(-?\d+(\.\d+)?|true|false|null)(?=[,}\]\n]|$)/g, '$1<span class="lk-j-n">$2</span>')
}

/** One readout as panel parts: tinted JSON lines and the one-line summary. */
function readoutParts(read) {
  const lines = tintJson(read, new Set(read.new_since_last_read)).split('\n').map(l => {
    const ind = l.length - l.trimStart().length
    return `<span class="lk-j-l" style="padding-left:${ind + 2}ch">${l.trimStart()}</span>`
  }).join('')
  const n = read.cards.length
  return { lines, sum: `${n} card${n === 1 ? '' : 's'} · ${read.open.length} open` }
}

const vsMemo = new WeakMap()
/**
 * The readout in force at t and the one before it (for the crossfade). The readout only changes at a
 * snapshot (it reads no clock), so it is computed once per snapshot and memoized per timeline.
 */
function readoutStep(tl, t) {
  let m = vsMemo.get(tl)
  if (!m || m.n !== tl.snaps.length) vsMemo.set(tl, (m = { n: tl.snaps.length, parts: [], start: [] }))
  const at = k => (Number.isFinite(tl.snaps[k].at) ? tl.snaps[k].at : 0)
  const part = k => (m.parts[k] ??= readoutParts(readContext(tl.snaps[k].state, { t: at(k) })))
  const same = (a, b) => a.lines === b.lines && a.sum === b.sum
  const k = tl.index(t)
  if (m.start[k] == null) { let j = k; while (j > 0 && same(part(j - 1), part(k))) j--; m.start[k] = j }
  const j = m.start[k]
  return { cur: part(k), prev: j > 0 ? part(j - 1) : null, at: at(j) }
}

/**
 * The dev panel: exactly what read_blackboard would hand the voice at t. Closed unless o.dev is true.
 * With a timeline (o.tl) a change crossfades over the theme ease (old out, new in) instead of snapping.
 */
export function renderVoiceSees(state, t, o = {}) {
  const open = o.dev === true
  const step = o.tl ? readoutStep(o.tl, t) : { cur: readoutParts(readContext(state, { t })), prev: null, at: -Infinity }
  const ease = theme(o.theme).motion?.ease ?? 0.44
  const k = step.prev && !o.reduce ? io(clamp01((t - step.at) / ease)) : 1
  const fade = (pick, wrap) => (k >= 1 || pick(step.prev) === pick(step.cur) ? wrap(pick(step.cur), '') : wrap(pick(step.prev), ` style="opacity:${n2(1 - k)}"`) + wrap(pick(step.cur), ` style="opacity:${n2(k)}"`))
  const xf = k < 1 ? ' lk-vs-xf' : ''
  const body = open ? `<pre class="lk-vs-json${xf}">${fade(p => p.lines, (s, st) => `<span class="lk-vs-layer"${st}>${s}</span>`)}</pre>` : ''
  const sum = `<span class="lk-vs-sum${xf}">${fade(p => p.sum, (s, st) => `<span${st}>${esc(s)}</span>`)}</span>`
  return `<section class="lk-vs" data-open="${open}"><button type="button" class="lk-vs-head" data-lk-dev aria-expanded="${open}"><span class="lk-micro">WHAT THE VOICE SEES</span>${sum}<span class="lk-cb-chev" style="transform:rotate(${open ? 180 : 0}deg)">${CHEV}</span></button>${body}</section>`
}

