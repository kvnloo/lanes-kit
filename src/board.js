// A small in-memory blackboard with the same semantics and read() shape as hermes-talk's
// talk_blackboard.Blackboard (one call): versioned entries, draft -> verified, corrections that
// supersede, and epochs that refuse late writes. For demos, tests and films; Talk keeps its own.

export class StaleEpoch extends Error {}

export function createBlackboard({ now = () => 0, limit = 8 } = {}) {
  let epoch = 0
  let reason = null
  let seq = 0
  const entries = new Map()
  let lanes = {}
  const dropped = []

  function write({ author, text, epoch: at, confidence = null, status = 'draft', kind = 'answer', supersedes = null }) {
    if (!['draft', 'verified', 'corrected'].includes(status)) throw new Error(`unknown status: ${status}`)
    const body = String(text ?? '').trim()
    if (!body) throw new Error('entry text must be non-empty')
    if (at < epoch) {
      dropped.push({ author, text: body, epoch: at })
      throw new StaleEpoch(`epoch ${at} was cancelled (now ${epoch})`)
    }
    if (supersedes != null) {
      const old = entries.get(supersedes)
      if (!old || old.superseded_by != null) throw new Error('no current entry to supersede')
    }
    const id = ++seq
    const t = now()
    entries.set(id, { id, epoch: at, author, kind, text: body, confidence: confidence == null ? null : Math.max(0, Math.min(1, confidence)), status, supersedes, superseded_by: null, created: t, updated: t })
    if (supersedes != null) Object.assign(entries.get(supersedes), { superseded_by: id, updated: t })
    return id
  }

  return {
    get epoch() { return epoch },
    bump(why = 'barge-in') { epoch += 1; reason = why; lanes = {}; return epoch },
    write,
    /** write() that records a refused late write instead of throwing (Talk's note_result does this). */
    tryWrite(args) { try { return write(args) } catch (e) { if (e instanceof StaleEpoch) return null; throw e } },
    verify(id, { author }) {
      const e = entries.get(id)
      if (!e || e.status !== 'draft' || e.superseded_by != null || e.epoch < epoch) return false
      Object.assign(e, { status: 'verified', verified_by: author, updated: now() })
      return true
    },
    correct(id, { author, text, confidence = null }) {
      const old = entries.get(id)
      if (!old || old.superseded_by != null) throw new Error('no current entry to correct')
      return write({ author, text, epoch: old.epoch, confidence, status: 'corrected', kind: old.kind, supersedes: id })
    },
    setLane(author, state, { epoch: at }) { if (at < epoch) return false; lanes = { ...lanes, [author]: state }; return true },
    /** Talk's read() shape, plus the optional `dropped` extension lanes-kit understands. */
    read() {
      const current = [...entries.values()].filter(e => e.epoch === epoch && e.superseded_by == null).map(e => ({ ...e }))
      return { epoch, entries: current.slice(-limit), lanes: { ...lanes }, ...(reason ? { reason } : {}), dropped: dropped.map(d => ({ ...d })) }
    },
    history(id) {
      const chain = []
      let cur = id
      while (cur != null && entries.has(cur)) { chain.push({ ...entries.get(cur) }); cur = entries.get(cur).supersedes }
      return chain.reverse()
    }
  }
}
