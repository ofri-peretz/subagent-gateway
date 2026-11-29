// The pure half of scripts/model-mix.mjs: no imports, so the plugin's test runner can load it.

const FAMILY = /(opus|sonnet|haiku|fable)/i
const EMPTY = /\b(could not|couldn't|unable to|was blocked|is blocked|permission (prompt|denied)|not permitted)\b/i

/** One subagent run from its meta and transcript lines. */
export function runOf(meta, lines) {
  let tokens = 0
  let at = null
  let last = ''
  let model = meta.model ?? null
  for (const line of lines) {
    if (!line.trim()) continue
    let o
    try {
      o = JSON.parse(line)
    } catch {
      continue
    }
    at ??= o.timestamp ?? null
    if (o.type !== 'assistant') continue
    const m = o.message ?? {}
    if (m.model && m.model !== '<synthetic>') model = m.model
    const u = m.usage ?? {}
    tokens += (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.output_tokens ?? 0)
    const text = (m.content ?? []).filter(c => c.type === 'text').map(c => c.text).join(' ')
    if (text) last = text
  }
  // A meta with no transcript is a subagent that never ran or was not recorded: not a run.
  if (!at) return null
  const family = (FAMILY.exec(model ?? '')?.[1] ?? 'unknown').toLowerCase()
  return { day: at ? at.slice(0, 10) : null, type: meta.agentType ?? 'unknown', model: family, tokens, empty: Boolean(meta.finished) && EMPTY.test(last.slice(-600)) }
}

/** Totals by model, by agent type and model, and per day. */
export function summarize(runs) {
  const byModel = {}
  const byType = {}
  const byDay = {}
  for (const r of runs) {
    const m = (byModel[r.model] ??= { runs: 0, tokens: 0, empty: 0 })
    m.runs++
    m.tokens += r.tokens
    if (r.empty) m.empty++
    const t = (byType[`${r.type} → ${r.model}`] ??= { runs: 0, empty: 0 })
    t.runs++
    if (r.empty) t.empty++
    if (r.day) (byDay[r.day] ??= {})[r.model] = ((byDay[r.day] ?? {})[r.model] ?? 0) + 1
  }
  const total = runs.length
  const haiku = byModel.haiku?.runs ?? 0
  return { total, haikuShare: total ? haiku / total : 0, byModel, byType, byDay }
}


// Escalations: a Haiku worker's answer redone by a stronger tier on the same question. The main
// thread records each one with scripts/record-escalation.mjs; nothing detects them automatically.
const TIERS = ['sonnet', 'opus']
const SLUG = /^[a-z0-9][a-z0-9:-]*$/

/** One escalation record, checked. Throws on a malformed one, so a bad line is never counted. */
export function escalationOf(o) {
  const bad = why => {
    throw new Error(`malformed escalation: ${why}: ${JSON.stringify(o)}`)
  }
  if (!o || typeof o !== 'object') bad('not an object')
  if (typeof o.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.day)) bad('day is not YYYY-MM-DD')
  if (typeof o.task !== 'string' || !SLUG.test(o.task)) bad('task is not a kebab-case slug')
  if (typeof o.worker !== 'string' || !SLUG.test(o.worker)) bad('worker is not an agent type')
  if (typeof o.why !== 'string' || !o.why.trim()) bad('why is empty')
  if (!TIERS.includes(o.fixedBy)) bad(`fixedBy is not one of ${TIERS.join(', ')}`)
  return { day: o.day, task: o.task, worker: o.worker, why: o.why.trim(), fixedBy: o.fixedBy }
}

// A task type moves up a tier once its escalation rate passes this, over at least MIN_RUNS
// Haiku runs. ponytail: fixed numbers; tune them here once there is enough data to argue with.
export const MOVE_UP_RATE = 0.1
export const MIN_RUNS = 20

/** Escalation rate per worker and per task type, over the Haiku runs of the workers involved. */
export function escalationRates(runs, escalations) {
  const haikuRuns = {}
  for (const r of runs) if (r.model === 'haiku') haikuRuns[r.type] = (haikuRuns[r.type] ?? 0) + 1
  const rate = (n, of) => ({ escalations: n, haikuRuns: of, rate: of ? n / of : null, moveUp: of >= MIN_RUNS && n / of > MOVE_UP_RATE })
  const count = key => {
    const out = {}
    for (const e of escalations) ((out[e[key]] ??= { n: 0, workers: new Set() }).n++, out[e[key]].workers.add(e.worker))
    return out
  }
  const byWorker = {}
  for (const [w, { n }] of Object.entries(count('worker'))) byWorker[w] = rate(n, haikuRuns[w] ?? 0)
  const byTask = {}
  // ponytail: a task type's denominator is every Haiku run of the workers it was escalated from,
  // since a run does not record its task type. That makes the rate a lower bound.
  for (const [t, { n, workers }] of Object.entries(count('task'))) byTask[t] = rate(n, [...workers].reduce((s, w) => s + (haikuRuns[w] ?? 0), 0))
  return { total: escalations.length, byWorker, byTask }
}
