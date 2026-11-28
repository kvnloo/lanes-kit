// The data contract. The kit renders straight from hermes-talk's Blackboard.read() JSON
// ({epoch, entries, lanes: {author: state}}) plus an optional lanes config list, or from
// z0live's GET /v1/lanes/status ({session_id, open, revision, lanes: [...]}). No adapters needed.

export const ROLES = Object.freeze(['fast', 'small', 'large', 'council'])
export const LANE_STATES = Object.freeze(['idle', 'thinking', 'answered', 'verified', 'corrected', 'failed'])

/**
 * A few well-known lane models, so a config can name just `model` and still get a label and badges.
 * Hosts pass their own fields (label, provider, billing, effort) to override or add.
 */
export const CATALOG = Object.freeze({
  'qwen3-0.6b-q8': { label: 'Qwen3 0.6B Q8', provider: 'local', billing: 'free', effort: 'min' },
  'qwen3-1.7b': { label: 'Qwen3 1.7B', provider: 'local', billing: 'free', effort: 'min' },
  'qwen3.5-4b': { label: 'Qwen3.5 4B', provider: 'local', billing: 'free', effort: 'standard' },
  'llama-3.1-8b-instant': { label: 'Llama 3.1 8B', provider: 'groq', billing: 'free', effort: 'min' },
  'claude-haiku-4-5': { label: 'Claude Haiku 4.5', provider: 'anthropic', billing: 'subscription', effort: 'min' },
  'claude-sonnet-5': { label: 'Claude Sonnet 5', provider: 'anthropic', billing: 'subscription', effort: 'high' },
  'claude-opus-5-5': { label: 'Claude Opus 5.5', provider: 'anthropic', billing: 'subscription', effort: 'high' },
  'deepseek-v4.1-flash-free': { label: 'DeepSeek V4.1 Flash', provider: 'opencode', billing: 'free', effort: 'standard' },
  'socratic-council': { label: 'Socratic council', provider: 'multi', billing: 'subscription', effort: 'max' }
})

export const EFFORT_PIPS = Object.freeze({ min: 1, standard: 2, high: 3, max: 4 })

/** A role from config, else from the author's name ("fast-1", "large"), else small. */
export function inferRole(name, role) {
  if (role && ROLES.includes(role)) return role
  const m = /fast|small|large|council/i.exec(String(name ?? ''))
  return m ? m[0].toLowerCase() : 'small'
}

const laneStateOf = s => (s === 'dead' ? 'failed' : LANE_STATES.includes(s) ? s : 'idle')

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
  const cfgs = Array.isArray(config) ? config : []
  const ids = [...cfgs.map(c => String(c.id ?? c.author)), ...Object.keys(states), ...entries.map(e => String(e.author))]
  const seen = new Set()
  const lanes = []
  for (const id of ids) {
    if (!id || id === 'undefined' || seen.has(id)) continue
    seen.add(id)
    const cfg = cfgs.find(c => String(c.id ?? c.author) === id) ?? { id }
    const own = entries.filter(e => String(e.author) === id)
    const checked = entries.filter(e => e.verified_by != null && String(e.verified_by) === id)
    const last = own[own.length - 1]
    const lastCheck = checked[checked.length - 1]
    const raw = states[id]
    let state = raw === 'failed' ? 'failed' : raw === 'thinking' ? 'thinking' : raw ? laneStateOf(raw) : 'idle'
    let text = null
    let entryId = null
    // The lane's newest words: its own newest entry, or the draft it verified if that came later.
    const latest = lastCheck && (!last || (lastCheck.updated ?? 0) > (last.updated ?? 0)) ? lastCheck : last
    if (latest) {
      text = latest.text
      entryId = latest.id
      if (state !== 'thinking' && state !== 'failed') {
        state = latest === lastCheck && latest !== last ? 'verified'
          : latest.status === 'verified' ? 'verified' : latest.status === 'corrected' ? 'corrected' : 'answered'
      }
    }
    lanes.push({ id, role: inferRole(id, cfg.role), model: cfg.model ?? null, ...describe(cfg), state, text, entryId, since: cfg.since, away: Boolean(cfg.away) })
  }
  return { epoch: Number(src.epoch ?? 0), entries, lanes, open: true }
}

function fromLaneStatus(src) {
  const lanes = src.lanes.map((l, i) => {
    const id = l.id ?? `${l.role}:${l.model ?? i}`
    const cfg = { id, role: l.role, model: l.resolved ?? l.model }
    return {
      id, role: inferRole(id, l.role), model: cfg.model, ...describe(cfg),
      state: laneStateOf(l.state), text: l.state === 'dead' ? (l.error ?? 'not answering') : l.entry?.text ?? (l.researching ? `Working on “${l.researching}”` : null),
      entryId: null, since: undefined, away: false
    }
  })
  return { epoch: Number(src.epoch ?? 0), entries: [], lanes, open: src.open !== false }
}
