// BlackboardFeed state: Blackboard.read() only shows the current version of each fact in the current
// epoch. To show *what changed* (a draft superseded by a correction, a whole epoch cancelled by a
// barge-in, a late write refused), the feed folds successive reads into a history. Pure reducer:
// feedReduce(prev, read, at) -> next. `at` is the caller's clock (seconds) and only drives fades.

/** @typedef {'current'|'superseded'|'stale'|'dropped'|'evicted'} EntryView */

export const feedInit = () => ({ epoch: 0, items: [], bumps: [] })

const key = e => String(e.id)

/**
 * Fold one Blackboard.read() JSON into the feed.
 * Optional extension: `read.dropped = [{author, text, epoch}]` lists writes the board refused
 * (StaleEpoch). hermes-talk logs them today; a host that surfaces them gets them drawn struck-through.
 * @param {{epoch:number, items:object[], bumps:object[]}} prev
 * @param {{epoch?:number, entries?:object[], dropped?:object[]}} read
 * @param {number} at
 */
export function feedReduce(prev, read, at = 0) {
  const src = read ?? {}
  const epoch = Number(src.epoch ?? prev.epoch ?? 0)
  const entries = Array.isArray(src.entries) ? src.entries : []
  const byId = new Map(prev.items.map(i => [i.key, { ...i }]))
  const live = new Set()
  for (const e of entries) {
    const k = key(e)
    live.add(k)
    const old = byId.get(k)
    const status = e.status ?? 'draft'
    byId.set(k, {
      key: k, id: e.id, author: String(e.author ?? ''), text: String(e.text ?? ''), kind: e.kind ?? 'answer',
      confidence: e.confidence ?? null, epoch: Number(e.epoch ?? epoch), status,
      supersedes: e.supersedes ?? null, supersededBy: e.superseded_by ?? null, verifiedBy: e.verified_by ?? null,
      at: old?.at ?? at, statusAt: old && old.status !== status ? at : old?.statusAt ?? at,
      view: 'current', viewAt: old?.view === 'current' ? old.viewAt : at
    })
  }
  // An entry that left the read: superseded by a correction, cancelled by an epoch bump, or evicted.
  for (const [k, item] of byId) {
    if (live.has(k) || item.view === 'dropped') continue
    const by = entries.find(e => e.supersedes != null && String(e.supersedes) === k)
    if (item.view === 'current') {
      if (by || item.supersededBy != null) {
        item.view = 'superseded'
        item.supersededBy = by ? by.id : item.supersededBy
      } else {
        item.view = item.epoch < epoch ? 'stale' : 'evicted'
      }
      item.viewAt = at
    }
    if (item.epoch < epoch && !item.staleAt) item.staleAt = at
  }
  for (const d of Array.isArray(src.dropped) ? src.dropped : []) {
    const k = `dropped:${d.author}:${d.epoch}:${d.text}`
    if (!byId.has(k)) {
      byId.set(k, { key: k, id: null, author: String(d.author ?? ''), text: String(d.text ?? ''), kind: 'answer', confidence: null,
        epoch: Number(d.epoch ?? 0), status: 'draft', supersedes: null, supersededBy: null, verifiedBy: null,
        at, statusAt: at, view: 'dropped', viewAt: at, refusedAt: epoch })
    }
  }
  const bumps = epoch > prev.epoch ? [...prev.bumps, { epoch, at, reason: src.reason ?? 'barge-in' }] : prev.bumps
  const items = [...byId.values()].sort((a, b) => a.at - b.at || (a.id ?? 1e9) - (b.id ?? 1e9) || (a.key < b.key ? -1 : 1))
  return { epoch, items, bumps }
}

/** Fold a list of reads in order: [{at, read}] -> feed. Seekable: replay up to t. */
export const feedFrom = (reads, t = Infinity) =>
  reads.filter(r => r.at <= t).reduce((f, r) => feedReduce(f, r.read, r.at), feedInit())

/** The supersede chain that ends at `item`, oldest first (mirrors Blackboard.history()). */
export function chainOf(feed, item) {
  const out = []
  let cur = item
  const seen = new Set()
  while (cur && cur.supersedes != null && !seen.has(cur.key)) {
    seen.add(cur.key)
    cur = feed.items.find(i => i.key === String(cur.supersedes))
    if (cur) out.unshift(cur)
  }
  return out
}
