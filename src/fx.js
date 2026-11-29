// Animation events. Every visible motion is caused by something arriving on the board, so the kit
// derives its events from successive Blackboard.read() JSONs: a new entry flies a packet, a status flip
// to verified locks a ring, a supersede strikes and morphs, an epoch bump sends a shockwave, a refused
// late write bounces off the epoch ring, a lane state change stalls / retries / locks / retires a planet,
// a model change flips the badge, a council record convenes seats. Pure: fxFromReads(prev, next, at).

/** How long each event animates (seconds). Kevin's ~0.42-0.45 s ease is the unit for state changes. */
export const FX_DUR = Object.freeze({
  spawn: 0.6, packet: 0.75, verify: 1.4, correct: 1.2, escalate: 1.0, verdict: 1.0, bump: 0.9, refused: 1.2,
  error: 0.9, retry: 0.9, rebind: 0.9, retire: 1.0, block: 1.2, conflict: 1.0, think: 0.45, progress: 0.75,
  'council-start': 0.9, 'council-round': 1.0, 'council-verdict': 1.0, 'council-close': 0.6
})

/** Lane state -> the event its arrival fires. */
const LANE_FX = { timeout: 'error', failed: 'error', retrying: 'retry', blocked: 'block', retired: 'retire', thinking: 'think' }

/**
 * Events caused by going from read `prev` to read `next` at time `at`.
 * @param {object|null} prev
 * @param {object} next
 * @param {number} at
 * @returns {Array<{kind:string, at:number, lane?:string, target?:string, epoch?:number}>}
 */
export function fxFromReads(prev, next, at) {
  const out = []
  const p = prev ?? { epoch: 0, entries: [], lanes: {}, dropped: [] }
  const n = next ?? {}
  const epoch = Number(n.epoch ?? 0)
  const pe = new Map((p.entries ?? []).map(e => [e.id, e]))
  const ne = new Map((n.entries ?? []).map(e => [e.id, e]))
  if (epoch > Number(p.epoch ?? 0)) out.push({ kind: 'bump', at, epoch, from: Number(p.epoch ?? 0) })
  for (const e of n.entries ?? []) {
    const old = pe.get(e.id)
    if (!old) {
      const author = String(e.author)
      if (e.kind === 'progress') out.push({ kind: 'progress', at, lane: author, epoch: e.epoch, progress: e.progress ?? 0 })
      else if (e.kind === 'verdict') out.push({ kind: 'verdict', at, lane: author, epoch: e.epoch, target: e.supersedes != null ? pe.get(e.supersedes)?.author ?? null : null })
      else if (e.supersedes != null) out.push({ kind: 'correct', at, lane: author, target: pe.get(e.supersedes)?.author ?? null, epoch: e.epoch, entry: e.kind ?? 'answer' })
      else if (e.kind === 'meta') out.push({ kind: 'escalate', at, lane: author, target: e.to ?? null, epoch: e.epoch })
      else out.push({ kind: 'packet', at, lane: author, epoch: e.epoch, entry: e.kind ?? 'answer' })
      if (e.disputes != null) {
        // The disagreement is with whoever stands behind the disputed entry: its verifier, else its author.
        const d = pe.get(e.disputes) ?? ne.get(e.disputes)
        out.push({ kind: 'conflict', at, lane: author, target: d ? String(d.verified_by ?? d.author) : null, epoch: e.epoch })
      }
    } else if (old.status !== 'verified' && e.status === 'verified') {
      out.push({ kind: 'verify', at, lane: e.verified_by != null ? String(e.verified_by) : null, target: String(e.author), epoch: e.epoch })
    }
  }
  const pd = (p.dropped ?? []).length
  for (const d of (n.dropped ?? []).slice(pd)) out.push({ kind: 'refused', at, lane: String(d.author), epoch: Number(d.epoch ?? 0), now: epoch })
  const pl = epoch > Number(p.epoch ?? 0) ? {} : (p.lanes ?? {})
  for (const [id, s] of Object.entries(n.lanes ?? {})) {
    if (pl[id] === s) continue
    const kind = LANE_FX[s]
    if (kind) out.push({ kind, at, lane: id, epoch })
  }
  for (const [id, m] of Object.entries(n.models ?? {})) {
    const was = (p.models ?? {})[id]
    if (was !== m) out.push({ kind: 'rebind', at, lane: id, from: was ?? null, to: m })
  }
  const pc = p.council
  const nc = n.council
  if (nc) {
    if (!pc || pc.id !== nc.id) out.push({ kind: 'council-start', at, id: nc.id, seats: nc.seats ?? [], rounds: nc.rounds ?? 3, topic: nc.topic ?? '' })
    if (pc && pc.id === nc.id && nc.round !== pc.round && nc.round > 0) out.push({ kind: 'council-round', at, id: nc.id, n: nc.round, of: nc.rounds })
    else if ((!pc || pc.id !== nc.id) && nc.round > 0) out.push({ kind: 'council-round', at, id: nc.id, n: nc.round, of: nc.rounds })
    if (nc.status === 'verdict' && pc?.status !== 'verdict') out.push({ kind: 'council-verdict', at, id: nc.id })
    if (nc.status === 'closed' && pc?.status !== 'closed') out.push({ kind: 'council-close', at, id: nc.id })
  }
  return out
}

/** Events over a list of reads [{at, read}], in order. */
export function fxFrom(reads) {
  const out = []
  for (let i = 1; i < reads.length; i++) out.push(...fxFromReads(reads[i - 1].read, reads[i].read, reads[i].at))
  return out
}

/** Events still animating at t (or that frame a lasting look, like an open council). */
export const liveFx = (fx, t, slack = 0) => (fx ?? []).filter(f => f.at <= t && t - f.at <= (FX_DUR[f.kind] ?? 1) + slack)
