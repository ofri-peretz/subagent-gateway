export interface Run {
  day: string | null
  type: string
  model: string
  tokens: number
  empty: boolean
}

export interface Summary {
  total: number
  haikuShare: number
  byModel: Record<string, { runs: number; tokens: number; empty: number }>
  byType: Record<string, { runs: number; empty: number }>
  byDay: Record<string, Record<string, number>>
}

export function runOf(meta: { agentType?: string; model?: string; finished?: boolean }, lines: string[]): Run | null
export function summarize(runs: Run[]): Summary

export interface Escalation {
  day: string
  task: string
  worker: string
  why: string
  fixedBy: 'sonnet' | 'opus'
}

export interface Rate {
  escalations: number
  haikuRuns: number
  rate: number | null
  moveUp: boolean
}

export const MOVE_UP_RATE: number
export const MIN_RUNS: number
export function escalationOf(o: unknown): Escalation
export function escalationRates(runs: Run[], escalations: Escalation[]): { total: number; byWorker: Record<string, Rate>; byTask: Record<string, Rate> }
