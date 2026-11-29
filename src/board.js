// A small in-memory blackboard with the same semantics and read() shape as hermes-talk's
// talk_blackboard.Blackboard (one call): versioned entries, draft -> verified, corrections that
// supersede, and epochs that refuse late writes. For demos, tests and films; Talk keeps its own.
// Additive extensions (see model.js): rebind (models), privacy blocks (blocked), a council record,
// escalations (kind 'meta'), progress milestones (kind 'progress'), disputes and verdicts.

export class StaleEpoch extends Error {}

export function createBlackboard({ now = () => 0, limit = 8 } = {}) {
  let epoch = 0
  let reason = null
  let seq = 0
  const entries = new Map()
  let lanes = {}
  const models = {}
  const blocked = []
  const dropped = []
  let council = null

  function write({ author, text, epoch: at, confidence = null, status = 'draft', kind = 'answer', supersedes = null, ...extra }) {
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
    const more = {}
    for (const k of ['to', 'progress', 'disputes', 'seats', 'rounds']) if (extra[k] != null) more[k] = extra[k]
    entries.set(id, { id, epoch: at, author, kind, text: body, confidence: confidence == null ? null : Math.max(0, Math.min(1, confidence)), status, supersedes, superseded_by: null, created: t, updated: t, ...more })
    if (supersedes != null) Object.assign(entries.get(supersedes), { superseded_by: id, updated: t })
    return id
  }

  return {
    get epoch() { return epoch },
    bump(why = 'barge-in') { epoch += 1; reason = why; lanes = {}; if (council && council.status !== 'closed') council = { ...council, status: 'closed' }; return epoch },
    write,
    /** write() that records a refused late write instead of throwing (Talk's note_result does this). */
    tryWrite(args) { try { return write(args) } catch (e) { if (e instanceof StaleEpoch) return null; throw e } },
    verify(id, { author }) {
      const e = entries.get(id)
      if (!e || e.status !== 'draft' || e.superseded_by != null || e.epoch < epoch) return false
      Object.assign(e, { status: 'verified', verified_by: author, updated: now() })
      return true
    },
    correct(id, { author, text, confidence = null, kind, ...extra }) {
      const old = entries.get(id)
      if (!old || old.superseded_by != null) throw new Error('no current entry to correct')
      return write({ author, text, epoch: old.epoch, confidence, status: 'corrected', kind: kind ?? old.kind, supersedes: id, ...extra })
    },
    setLane(author, state, { epoch: at }) { if (at < epoch) return false; lanes = { ...lanes, [author]: state }; return true },
    /** Swap a lane's model (a retry on another provider). */
    rebind(author, model) { models[author] = model },
    /** The privacy filter refused to send this lane the question. */
    block(author, reason, { epoch: at }) { if (at < epoch) return false; blocked.push({ author, reason, epoch: at }); lanes = { ...lanes, [author]: 'blocked' }; return true },
    /** Convene / advance / close a council. */
    convene({ id = 'c1', topic, seats, rounds = 3 }) { council = { id, topic, seats, round: 0, rounds, status: 'convening' } },
    round(n) { if (council) council = { ...council, round: n, status: 'debating' } },
    verdict() { if (council) council = { ...council, status: 'verdict' } },
    closeCouncil() { if (council) council = { ...council, status: 'closed' } },
    /** Talk's read() shape, plus the optional extensions lanes-kit understands. */
    read() {
      const current = [...entries.values()].filter(e => e.epoch === epoch && e.superseded_by == null).map(e => ({ ...e }))
      const out = { epoch, entries: current.slice(-limit), lanes: { ...lanes }, ...(reason ? { reason } : {}), dropped: dropped.map(d => ({ ...d })) }
      if (Object.keys(models).length) out.models = { ...models }
      const bl = blocked.filter(b => b.epoch === epoch)
      if (bl.length) out.blocked = bl.map(b => ({ ...b }))
      if (council) out.council = { ...council, seats: council.seats ? [...council.seats] : [] }
      return out
    },
    history(id) {
      const chain = []
      let cur = id
      while (cur != null && entries.has(cur)) { chain.push({ ...entries.get(cur) }); cur = entries.get(cur).supersedes }
      return chain.reverse()
    }
  }
}
