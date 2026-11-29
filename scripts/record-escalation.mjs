// record-escalation: the main thread calls this when a Haiku worker's answer had to be redone or
// overridden by a Sonnet or Opus run on the same question. One JSONL line per escalation, read by
// scripts/model-mix.mjs. Stays on this machine.
//
//   node scripts/record-escalation.mjs --task reachability-audit --worker subagent-gateway:repo-searcher \
//     --why "listed call sites but could not say which were reachable" --fixed-by sonnet
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

import { escalationOf } from './model-mix-core.mjs'
import { ESCALATIONS } from './model-mix.mjs'

const args = process.argv.slice(2)
const arg = name => {
  const i = args.indexOf(`--${name}`)
  return i < 0 ? undefined : args[i + 1]
}
const record = escalationOf({ day: new Date().toISOString().slice(0, 10), task: arg('task'), worker: arg('worker'), why: arg('why'), fixedBy: arg('fixed-by') })
mkdirSync(dirname(ESCALATIONS), { recursive: true })
appendFileSync(ESCALATIONS, `${JSON.stringify(record)}\n`)
console.log(`recorded in ${ESCALATIONS}`)
