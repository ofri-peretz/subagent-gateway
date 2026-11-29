import { expect, test } from 'claude-code/testing'

import { escalationOf, escalationRates, runOf, summarize } from '../scripts/model-mix-core.mjs'

const line = (o: object) => JSON.stringify(o)

test('a run takes the model its requests actually used, and sums their tokens', async () => {
  const lines = [
    line({ type: 'user', timestamp: '2026-11-25T10:00:00Z' }),
    line({ type: 'assistant', message: { model: '<synthetic>', content: [] } }),
    line({
      type: 'assistant',
      message: {
        model: 'claude-haiku-5-5',
        usage: { input_tokens: 2, cache_creation_input_tokens: 100, cache_read_input_tokens: 50, output_tokens: 10 },
        content: [{ type: 'text', text: 'Found it at src/a.ts:3.' }],
      },
    }),
  ]
  expect(runOf({ agentType: 'subagent-gateway:repo-searcher', finished: true }, lines)).toEqual({
    day: '2026-11-25',
    type: 'subagent-gateway:repo-searcher',
    model: 'haiku',
    tokens: 162,
    empty: false,
  })
})

test('a meta with no transcript is not counted as a run', async () => {
  expect(runOf({ agentType: 'general-purpose', model: 'claude-sonnet-5-5' }, [])).toBe(null)
})

test('a finished run whose answer says it could not do the work is empty', async () => {
  const lines = [
    line({ type: 'user', timestamp: '2026-11-25T10:00:00Z' }),
    line({ type: 'assistant', message: { model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'I could not get the logs: the run is still in progress.' }] } }),
  ]
  expect(runOf({ agentType: 'subagent-gateway:log-reader', finished: true }, lines)?.empty).toBe(true)
})

test('the summary gives the Haiku share and totals by model and agent type', async () => {
  const r = (model: string, type: string, empty = false) => ({ day: '2026-11-25', type, model, tokens: 10, empty })
  const s = summarize([r('haiku', 'Explore'), r('sonnet', 'general-purpose'), r('sonnet', 'general-purpose', true), r('haiku', 'Explore')])
  expect(s.total).toBe(4)
  expect(s.haikuShare).toBe(0.5)
  expect(s.byModel.sonnet).toEqual({ runs: 2, tokens: 20, empty: 1 })
  expect(s.byType['general-purpose → sonnet']).toEqual({ runs: 2, empty: 1 })
  expect(s.byDay['2026-11-25']).toEqual({ haiku: 2, sonnet: 2 })
})

const esc = { day: '2026-11-25', task: 'reachability-audit', worker: 'subagent-gateway:repo-searcher', why: 'listed call sites, could not say which were reachable', fixedBy: 'sonnet' as const }

test('a malformed escalation record is refused, not counted', async () => {
  expect(escalationOf(esc)).toEqual(esc)
  for (const bad of [null, { ...esc, fixedBy: 'haiku' }, { ...esc, why: ' ' }, { ...esc, task: 'Reachability Audit' }, { ...esc, day: '25/11/2026' }, { ...esc, worker: undefined }]) {
    expect(() => escalationOf(bad)).toThrow(/malformed escalation/)
  }
})

test('escalation rate is escalations over the Haiku runs of the worker, and moves a type up past the threshold', async () => {
  const run = (type: string, model = 'haiku') => ({ day: '2026-11-25', type, model, tokens: 1, empty: false })
  const runs = [...Array(20)].map(() => run('subagent-gateway:repo-searcher')).concat([run('subagent-gateway:repo-searcher', 'sonnet'), run('subagent-gateway:log-reader')])
  const e = escalationRates(runs, [esc, esc, esc, { ...esc, task: 'log-triage', worker: 'subagent-gateway:log-reader' }])
  expect(e.total).toBe(4)
  // Sonnet runs of the same type are not in the denominator.
  expect(e.byWorker['subagent-gateway:repo-searcher']).toEqual({ escalations: 3, haikuRuns: 20, rate: 0.15, moveUp: true })
  // One Haiku run is too few to move anything, whatever the rate.
  expect(e.byWorker['subagent-gateway:log-reader']).toEqual({ escalations: 1, haikuRuns: 1, rate: 1, moveUp: false })
  expect(e.byTask['reachability-audit']?.rate).toBe(0.15)
  expect(escalationRates(runs, [esc]).byTask['reachability-audit']?.moveUp).toBe(false)
})
