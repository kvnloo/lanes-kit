// BlackboardFeed state: Blackboard.read() only shows the current version of each fact in the current
// epoch. To show *what changed* (a draft superseded by a correction, a whole epoch cancelled by a
// barge-in, a late write refused, a question the privacy filter blocked), the feed folds successive
// reads into a history. Pure reducer: feedReduce(prev, read, at) -> next. `at` is the caller's clock
// (seconds) and only drives fades.

/** @typedef {'current'|'superseded'|'stale'|'dropped'|'evicted'|'blocked'} EntryView */

export const feedInit = () => ({ epoch: 0, items: [], bumps: [] })

const key = e => String(e.id)

/**
 * Fold one Blackboard.read() JSON into the feed.
 * Optional extensions: `read.dropped = [{author, text, epoch}]` lists writes the board refused
 * (StaleEpoch); `read.blocked = [{author, reason}]` lists questions the privacy filter kept back.
 * @param {{epoch:number, items:object[], bumps:object[]}} prev
 * @param {{epoch?:number, entries?:object[], dropped?:object[], blocked?:object[]}} read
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
      to: e.to ?? null, progress: e.progress ?? null, disputes: e.disputes ?? null, seats: e.seats ?? null, rounds: e.rounds ?? null,
      at: old?.at ?? at, statusAt: old && old.status !== status ? at : old?.statusAt ?? at, prevStatus: old && old.status !== status ? old.status : old?.prevStatus ?? null,
      view: 'current', viewAt: old?.view === 'current' ? old.viewAt : at
    })
  }
  // An entry that left the read: superseded by a correction, cancelled by an epoch bump, or evicted.
  for (const [k, item] of byId) {
    if (live.has(k) || item.view === 'dropped' || item.view === 'blocked') continue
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
  for (const b of Array.isArray(src.blocked) ? src.blocked : []) {
    const k = `blocked:${b.author}:${b.epoch ?? epoch}`
    if (!byId.has(k)) {
      byId.set(k, { key: k, id: null, author: String(b.author ?? ''), text: String(b.reason ?? 'Blocked by the privacy filter.'), kind: 'blocked', confidence: null,
        epoch: Number(b.epoch ?? epoch), status: 'draft', supersedes: null, supersededBy: null, verifiedBy: null, at, statusAt: at, view: 'blocked', viewAt: at })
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

/** The newest superseded entry a lane wrote (so its row can show what it said and who replaced it). */
export function supersededOf(feed, laneId) {
  const mine = (feed?.items ?? []).filter(i => i.author === laneId && i.view === 'superseded')
  const last = mine[mine.length - 1]
  if (!last) return null
  const by = feed.items.find(i => i.id != null && i.id === last.supersededBy)
  return { text: last.text, by: by?.author ?? null, at: last.viewAt }
}
