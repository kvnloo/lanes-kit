// The data contract. The kit renders straight from hermes-talk's Blackboard.read() JSON
// ({epoch, entries, lanes: {author: state}}) plus an optional lanes config list, or from
// z0live's GET /v1/lanes/status ({session_id, open, revision, lanes: [...]}). No adapters needed.
// Optional read() extensions the kit also understands (all additive; Talk can grow into them):
//   models  {author: model}     a lane was rebound to another model (retry on a different provider)
//   blocked [{author, reason}]  the privacy filter refused to send a question to that lane's provider
//   council {id, topic, seats, round, rounds, status}  a council convened (status convening|debating|verdict|closed)
//   entry.kind  answer | meta (an escalation, entry.to = lane it hands to) | progress (entry.progress 0..1) | verdict
//   entry.disputes  id of the entry this one disagrees with

export const ROLES = Object.freeze(['fast', 'small', 'large', 'council', 'agent'])
export const LANE_STATES = Object.freeze(['idle', 'thinking', 'answered', 'verified', 'corrected', 'superseded', 'failed', 'timeout', 'retrying', 'blocked', 'retired'])

/**
 * A few well-known lane models, so a config can name just `model` and still get a label and badges.
 * Hosts pass their own fields (label, provider, billing, effort) to override or add.
 */
export const CATALOG = Object.freeze({
  'qwen3-0.6b-q8': { label: 'Qwen3 0.6B Q8', provider: 'local', billing: 'free', effort: 'min' },
  'qwen3-1.7b': { label: 'Qwen3 1.7B', provider: 'local', billing: 'free', effort: 'min' },
  'qwen3.5-4b': { label: 'Qwen3.5 4B', provider: 'local', billing: 'free', effort: 'standard' },
  'qwen3.5-27b': { label: 'Qwen3.5 27B', provider: 'local', billing: 'free', effort: 'high' },
  'llama-3.1-8b-instant': { label: 'Llama 3.1 8B', provider: 'groq', billing: 'free', effort: 'min' },
  'claude-haiku-4-5': { label: 'Claude Haiku 4.5', provider: 'anthropic', billing: 'subscription', effort: 'min' },
  'claude-sonnet-5': { label: 'Claude Sonnet 5', provider: 'anthropic', billing: 'subscription', effort: 'high' },
  'claude-opus-5-5': { label: 'Claude Opus 5.5', provider: 'anthropic', billing: 'subscription', effort: 'high' },
  'gpt-5.2': { label: 'GPT-5.2', provider: 'openai', billing: 'subscription', effort: 'high' },
  'gpt-5-mini': { label: 'GPT-5 mini', provider: 'openai', billing: 'subscription', effort: 'standard' },
  'gemini-3-pro': { label: 'Gemini 3 Pro', provider: 'google', billing: 'subscription', effort: 'high' },
  'gemini-3-flash': { label: 'Gemini 3 Flash', provider: 'google', billing: 'free', effort: 'min' },
  'deepseek-v4.1-flash-free': { label: 'DeepSeek V4.1 Flash', provider: 'opencode', billing: 'free', effort: 'standard' },
  'socratic-council': { label: 'Socratic council', provider: 'multi', billing: 'subscription', effort: 'max' },
  'coding-agent': { label: 'Coding agent', provider: 'anthropic', billing: 'subscription', effort: 'max' }
})

export const EFFORT_PIPS = Object.freeze({ min: 1, standard: 2, high: 3, max: 4 })

/** A role from config, else from the author's name ("fast-1", "large"), else small. */
export function inferRole(name, role) {
  if (role && ROLES.includes(role)) return role
  const m = /fast|small|large|council|agent/i.exec(String(name ?? ''))
  return m ? m[0].toLowerCase() : 'small'
}

const laneStateOf = s => (s === 'dead' ? 'failed' : LANE_STATES.includes(s) ? s : 'idle')
const PINNED = new Set(['thinking', 'failed', 'timeout', 'retrying', 'blocked', 'retired'])

/** Is this z0live's /v1/lanes/status shape? */
export const isLaneStatus = x => Boolean(x) && Array.isArray(x.lanes) && ('session_id' in x || 'open' in x || 'revision' in x)

function describe(cfg) {
  const known = CATALOG[cfg.model] ?? {}
  return {
    label: cfg.label ?? known.label ?? cfg.model ?? cfg.id,
    provider: cfg.provider ?? known.provider ?? null,
    billing: cfg.billing ?? known.billing ?? null,
    effort: cfg.effort ?? known.effort ?? null
  }
}

/**
 * One normalized view of the call: lanes (config order, then any unknown authors), current entries, epoch.
 * Pure. `config` is an optional list of {id, role, model, label?, provider?, billing?, effort?}.
 * @param {object} input Blackboard.read() JSON or z0live lane status
 * @param {Array<object>} [config]
 */
export function normalize(input, config = []) {
  const src = input ?? {}
  if (isLaneStatus(src)) return fromLaneStatus(src)
  const entries = Array.isArray(src.entries) ? src.entries : []
  const states = src.lanes && typeof src.lanes === 'object' && !Array.isArray(src.lanes) ? src.lanes : {}
  const models = src.models && typeof src.models === 'object' ? src.models : {}
  const blocked = Array.isArray(src.blocked) ? src.blocked : []
  const cfgs = Array.isArray(config) ? config : []
  const ids = [...cfgs.map(c => String(c.id ?? c.author)), ...Object.keys(states), ...entries.map(e => String(e.author))]
  const seen = new Set()
  const lanes = []
  for (const id of ids) {
    if (!id || id === 'undefined' || seen.has(id)) continue
    seen.add(id)
    const base = cfgs.find(c => String(c.id ?? c.author) === id) ?? { id }
    // A rebind swaps the model; the catalog then supplies the new label / provider / badges.
    const cfg = models[id] && models[id] !== base.model ? { id, role: base.role, model: models[id], since: base.since } : base
    const own = entries.filter(e => String(e.author) === id)
    const checked = entries.filter(e => e.verified_by != null && String(e.verified_by) === id)
    const last = own[own.length - 1]
    const lastCheck = checked[checked.length - 1]
    const raw = states[id]
    let state = raw ? laneStateOf(raw) : 'idle'
    let text = null
    let entryId = null
    let kind = null
    let progress = null
    let to = null
    // The lane's newest words: its own newest entry, or the draft it verified if that came later.
    const latest = lastCheck && (!last || (lastCheck.updated ?? 0) > (last.updated ?? 0)) ? lastCheck : last
    if (latest) {
      text = latest.text
      entryId = latest.id
      kind = latest === last ? latest.kind ?? 'answer' : 'answer'
      if (kind === 'meta') to = latest.to ?? null
      if (!PINNED.has(state)) {
        state = latest === lastCheck && latest !== last ? 'verified'
          : latest.status === 'verified' ? 'verified' : latest.status === 'corrected' ? 'corrected' : 'answered'
      }
    }
    const prog = own.filter(e => e.kind === 'progress').pop()
    if (prog) progress = Number(prog.progress ?? 0)
    const block = blocked.filter(b => String(b.author) === id).pop()
    lanes.push({
      id, role: inferRole(id, cfg.role), model: cfg.model ?? null, ...describe(cfg), state, text, entryId, kind, to, progress,
      note: block ? block.reason ?? 'blocked by the privacy filter' : null, since: base.since, away: Boolean(base.away)
    })
  }
  return { epoch: Number(src.epoch ?? 0), entries, lanes, open: true, council: src.council ?? null }
}

function fromLaneStatus(src) {
  const lanes = src.lanes.map((l, i) => {
    const id = l.id ?? `${l.role}:${l.model ?? i}`
    const cfg = { id, role: l.role, model: l.resolved ?? l.model }
    return {
      id, role: inferRole(id, l.role), model: cfg.model, ...describe(cfg),
      state: laneStateOf(l.state), text: l.state === 'dead' ? (l.error ?? 'not answering') : l.entry?.text ?? (l.researching ? `Working on “${l.researching}”` : null),
      entryId: null, kind: null, to: null, progress: null, note: null, since: undefined, away: false
    }
  })
  return { epoch: Number(src.epoch ?? 0), entries: [], lanes, open: src.open !== false, council: null }
}
