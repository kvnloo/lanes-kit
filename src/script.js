// The view engine. buildView(reads, config, t) turns the reads a host has polled so far into what the
// renderers draw at time t: lanes with their spin-up / state-change / rebind / retire times, the feed
// history, the animation events and the council. The live store and scripted scenarios both use it, so
// a scripted film and a real call animate the same way.
// createScenario(spec) runs a script of board operations once and gives a seekable viewAt(t):
// the same t always gives the same view, so ?t= and window.__lanesKit.seek(t) are frame-exact.
import { createBlackboard } from './board.js'
import { feedFrom, supersededOf } from './feed.js'
import { fxFrom } from './fx.js'
import { normalize } from './model.js'

const cache = new WeakMap()
/** normalize() memoised per (read object, config object). */
function norm(read, cfg) {
  let m = cache.get(read)
  if (!m) cache.set(read, (m = new Map()))
  if (!m.has(cfg)) m.set(cfg, normalize(read, cfg))
  return m.get(cfg)
}

const HOLD = new Set(['timeout', 'failed'])

/**
 * Lanes at t with their history stamps.
 * since: spin-up time · stateAt/prevState: last state change · textAt: when the current words arrived ·
 * modelAt/prevLabel/prevProvider: last rebind · hold: [[from, to|null]] stalled spans · retiredAt ·
 * superseded: {text, by} when the lane's newest words were replaced by another lane.
 */
export function deriveLanes(rs, cfg, t, feed) {
  if (!rs.length) return []
  const norms = rs.map(r => norm(r.read, cfg))
  const last = norms[norms.length - 1]
  const epoch = last.epoch
  return last.lanes.filter(l => l.since == null || l.since <= t).map(l => {
    let firstSeen = null
    let textAt = null
    let state = null
    let stateAt = null
    let prevState = null
    let label = null
    let provider = null
    let modelAt = null
    let prevLabel = null
    let prevProvider = null
    let retiredAt = null
    let holdFrom = null
    const hold = []
    for (let i = 0; i < rs.length; i++) {
      const x = norms[i].lanes.find(y => y.id === l.id)
      if (!x) continue
      const at = rs[i].at
      if (firstSeen == null) firstSeen = at
      if (x.text === l.text && l.text) { if (textAt == null) textAt = at } else textAt = null
      if (x.state !== state) {
        if (state != null) { prevState = state; stateAt = at }
        if (HOLD.has(x.state) && holdFrom == null) holdFrom = at
        if (!HOLD.has(x.state) && holdFrom != null) { hold.push([holdFrom, at]); holdFrom = null }
        if (x.state === 'retired' && retiredAt == null) retiredAt = at
        state = x.state
      }
      if (x.label !== label) {
        if (label != null) { prevLabel = label; prevProvider = provider; modelAt = at }
        label = x.label
        provider = x.provider
      }
    }
    if (holdFrom != null) hold.push([holdFrom, null])
    const since = l.since ?? firstSeen ?? 0
    const out = { ...l, since, textAt, pulseAt: textAt, stateAt: stateAt ?? since, prevState, modelAt, prevLabel, prevProvider, hold, retiredAt }
    // A lane whose newest draft was superseded keeps its words (struck) and says who replaced it.
    if (!l.text && feed) {
      const sup = supersededOf(feed, l.id)
      const supItem = sup && feed.items.find(i => i.author === l.id && i.view === 'superseded' && i.text === sup.text)
      if (sup && supItem && supItem.epoch === epoch) {
        out.superseded = sup
        if (!['thinking', 'failed', 'timeout', 'retrying', 'blocked', 'retired'].includes(l.state)) {
          out.prevState = out.state
          out.state = 'superseded'
          out.stateAt = sup.at
        }
      }
    }
    return out
  })
}

/** Where the voice is at t: {state, at, prev, heard, heardAt, said, saidAt, cps}. `track` = [[from, state, extra]]. */
export function callAt(track, t) {
  let call = { state: 'idle', at: 0, prev: null }
  for (const [at, state, extra = {}] of track ?? []) {
    if (t < at) break
    call = { ...call, ...extra, prev: call.state === state ? call.prev : call.state, at: call.state === state ? call.at : at, state }
  }
  return call
}

/**
 * The view at t from the reads polled so far.
 * @param {Array<{at:number, read:object}>} reads in time order
 * @param {object[]} cfg lane config
 * @param {number} t
 * @param {{call?:object, fx?:object[]}} [extra] the voice's state; precomputed events (else derived)
 */
export function buildView(reads, cfg, t, extra = {}) {
  let k = reads.length
  while (k > 0 && reads[k - 1].at > t) k--
  const rs = reads.slice(0, k)
  const last = rs.length ? rs[rs.length - 1].read : { epoch: 0, entries: [], lanes: {} }
  const feed = feedFrom(rs, t)
  const fx = (extra.fx ?? fxFrom(rs)).filter(f => f.at <= t)
  return {
    call: extra.call ?? { state: 'idle', at: 0 },
    lanes: deriveLanes(rs, cfg, t, feed),
    epoch: Number(last.epoch ?? 0),
    feed,
    fx,
    council: last.council ?? null
  }
}

/**
 * A deterministic, seekable scripted call.
 * @param {{id:string, title:string, blurb?:string, duration:number, lanes:object[], call:Array, ops:Array,
 *   captions?:Array<[number,string]>, moments?:Record<string,number>, theme?:string, limit?:number}} spec
 *   `ops` = [[t, (board, ids) => void]], run in time order on a createBlackboard().
 */
export function createScenario(spec) {
  const cfg = spec.lanes
  const ops = [...spec.ops].map((o, i) => [o[0], o[1], i]).sort((a, b) => a[0] - b[0] || a[2] - b[2])
  let clock = 0
  const board = createBlackboard({ now: () => clock, limit: spec.limit ?? 8 })
  const ids = {}
  const reads = [{ at: 0, read: board.read() }]
  for (const [at, op] of ops) {
    clock = at
    op(board, ids)
    reads.push({ at, read: board.read() })
  }
  const fx = fxFrom(reads)
  const captions = spec.captions ?? []
  return {
    id: spec.id,
    title: spec.title,
    blurb: spec.blurb ?? '',
    duration: spec.duration,
    theme: spec.theme ?? 'talk',
    zoom: spec.zoom ?? null,
    lanes: cfg,
    moments: spec.moments ?? {},
    captions,
    reads,
    fx,
    viewAt(t) {
      const call = callAt(spec.call, t)
      return buildView(reads, cfg, t, { call, fx })
    },
    /** The beat caption at t, with the previous one for a crossfade: {text, at, prev}. */
    captionAt(t) {
      let cur = { text: '', at: 0, prev: '' }
      for (const [at, text] of captions) if (t >= at) cur = { text, at, prev: cur.text }
      return cur
    }
  }
}
