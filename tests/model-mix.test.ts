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

// The tests below each pin a line that mutation testing (oxmutate on scripts/model-mix-core.mjs)
// showed no earlier test noticed.

test('a run reads past blank and broken lines and counts only assistant requests', async () => {
  const lines = [
    '',
    '{not json',
    line({ type: 'user', timestamp: '2026-11-25T10:00:00Z', message: { usage: { input_tokens: 500 }, content: [{ type: 'text', text: 'I could not wait.' }] } }),
    line({ type: 'assistant', message: { model: 'claude-sonnet-5-5', usage: { output_tokens: 7 }, content: [{ type: 'text', text: 'Done.' }] } }),
  ]
  expect(runOf({ agentType: 'general-purpose', finished: true }, lines)).toEqual({ day: '2026-11-25', type: 'general-purpose', model: 'sonnet', tokens: 7, empty: false })
})

test('a run keeps its real model over a later synthetic or model-less request, and falls back to the meta', async () => {
  const start = line({ type: 'user', timestamp: '2026-11-25T10:00:00Z' })
  const said = (model?: string) => line({ type: 'assistant', message: { model, content: [] } })
  expect(runOf({}, [start, said('claude-haiku-5-5'), said('<synthetic>'), said()])?.model).toBe('haiku')
  expect(runOf({ model: 'claude-opus-5-5' }, [start, said()])?.model).toBe('opus')
  // No family in the name, no agent type: both say unknown rather than guess.
  expect(runOf({}, [start, said('gpt-5')])).toEqual({ day: '2026-11-25', type: 'unknown', model: 'unknown', tokens: 0, empty: false })
})

test('emptiness reads the last text the run said, across its text blocks, within its last 600 characters', async () => {
  const start = line({ type: 'user', timestamp: '2026-11-25T10:00:00Z' })
  const said = (...texts: string[]) => line({ type: 'assistant', message: { model: 'claude-haiku-5-5', content: texts.map(text => ({ type: 'text', text })) } })
  const read = { type: 'tool_use', name: 'Read', input: {} }
  const toolOnly = line({ type: 'assistant', message: { model: 'claude-haiku-5-5', content: [read, read] } })
  const empty = (...lines: string[]) => runOf({ finished: true }, [start, ...lines])?.empty
  // Parallel tool calls after the answer carry no text, so the answer stays the last thing said.
  expect(empty(said('I could not read the logs.'), toolOnly)).toBe(true)
  // Text blocks join with a space, so a phrase split across two blocks still reads.
  expect(empty(said('The build', 'is blocked.'))).toBe(true)
  // 601 characters: "unable to" starts one character before the window.
  expect(empty(said(`unable to ${'x'.repeat(591)}`))).toBe(false)
  expect(empty(said(`unable to ${'x'.repeat(590)}`))).toBe(true)
})

test('the summary of runs with no Haiku and no day has a zero share and no null day', async () => {
  expect(summarize([]).haikuShare).toBe(0)
  const s = summarize([{ day: null, type: 'Explore', model: 'sonnet', tokens: 1, empty: false }])
  expect(s.haikuShare).toBe(0)
  expect(s.byDay).toEqual({})
})

test('a report that ends with a "Not checked:" line is not empty', () => {
  const said = (text: string) => runOf({ agentType: 'subagent-gateway:repo-searcher', model: 'haiku', finished: true }, [JSON.stringify({ type: 'assistant', timestamp: '2026-12-21T00:00:00Z', message: { content: [{ type: 'text', text }] } })])
  expect(said('src/a.ts:3 sets it.\nNot checked: the tests folder')?.empty).toBe(false)
})

test('an escalation record says which field is wrong', async () => {
  expect(escalationOf({ ...esc, fixedBy: 'opus', why: '  padded  ' })).toEqual({ ...esc, fixedBy: 'opus', why: 'padded' })
  const refused: [unknown, RegExp][] = [
    ['reachability-audit', /not an object/],
    [{ ...esc, day: ['2026-11-25'] }, /day is not YYYY-MM-DD/],
    [{ ...esc, day: '2026-11-25T00' }, /day is not YYYY-MM-DD/],
    [{ ...esc, day: 'on 2026-11-25' }, /day is not YYYY-MM-DD/],
    [{ ...esc, task: ['reachability-audit'] }, /task is not a kebab-case slug/],
    [{ ...esc, task: 'reachability audit' }, /task is not a kebab-case slug/],
    [{ ...esc, worker: undefined }, /worker is not an agent type/],
    [{ ...esc, why: 5 }, /why is empty/],
    [{ ...esc, fixedBy: 'haiku' }, /fixedBy is not one of sonnet, opus/],
  ]
  for (const [bad, why] of refused) expect(() => escalationOf(bad)).toThrow(why)
})

test('a rate exactly at the threshold does not move up, and a worker with no Haiku runs has no rate', async () => {
  const runs = [...Array(20)].map(() => ({ day: '2026-11-25', type: 'subagent-gateway:repo-searcher', model: 'haiku', tokens: 1, empty: false }))
  expect(escalationRates(runs, [esc, esc]).byWorker['subagent-gateway:repo-searcher']).toEqual({ escalations: 2, haikuRuns: 20, rate: 0.1, moveUp: false })
  const none = escalationRates([], [esc])
  expect(none.byWorker['subagent-gateway:repo-searcher']).toEqual({ escalations: 1, haikuRuns: 0, rate: null, moveUp: false })
  expect(none.byTask['reachability-audit']).toEqual({ escalations: 1, haikuRuns: 0, rate: null, moveUp: false })
})
