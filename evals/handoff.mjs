#!/usr/bin/env node
// Does a hand-off wording give better sessions than another? Runs real headless sessions of the named
// versions of this plugin on fixed read-only tasks and scores them from their event streams.
// It costs money and minutes, so CI does not run it. Results: evals/handoff-results.md.
//
//   node evals/handoff.mjs run --versions before=9b42a23,after=6f78684 --out /tmp/handoff [--runs 3] [--only log,diff]
//   node evals/handoff.mjs report --out /tmp/handoff      # score saved streams again, at no cost
//   node evals/handoff.mjs self-test                      # the scoring rules on a made-up stream
//
// `run` skips a session whose stream already ended, so an interrupted run continues. The sessions
// load no user settings or connectors: only the plugin under test differs between versions.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)))
// All versions answer questions about this one commit, so the truths below never move.
const TARGET = '9b42a23'
const TARGET_BASE = '3c5cc75'
const AT_ONCE = 2

const git = (...args) => execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 })
const fileAt = (rev, path) => git('show', `${rev}:${path}`)
const filesAt = (rev, ...dirs) => git('ls-tree', '-r', '--name-only', rev, '--', ...dirs).trim().split('\n')
const topLevel = text => [...text.matchAll(/^(?:export )?(?:const|function) (\w+)/gm)].map(m => m[1])

// A 4,000-line test log: three real failures, one test that failed and then passed on retry, and
// noise that says "error" without being one.
const LOG_FAILURES = ['refunds.test.ts', 'ledger.test.ts', 'webhooks.test.ts']
const testLog = () => {
  const lines = []
  for (let i = 0; i < 4000; i++) lines.push(i % 97 === 0 ? `[worker ${i % 4}] info: retrying after error budget check ${i}` : ` ✓ src/mod${i % 60}/case${i}.test.ts (${(i * 7) % 90} ms)`)
  const fail = (at, file, name, error) => lines.splice(at, 0, ` ✗ src/pay/${file} > ${name}`, `   ${error}`, `     at src/pay/${file}:${at % 200}:11`)
  fail(3400, 'webhooks.test.ts', 'rejects a replayed event', 'AssertionError: expected 409, received 200')
  fail(2100, 'ledger.test.ts', 'balances after a partial refund', 'AssertionError: expected 0, received 12')
  fail(1500, 'search.test.ts', 'finds by email', 'TimeoutError: 5000 ms exceeded')
  fail(700, 'refunds.test.ts', 'caps a refund at the captured amount', "TypeError: Cannot read properties of undefined (reading 'captured')")
  lines.splice(1503, 0, '   retry 1/2 of src/pay/search.test.ts > finds by email', ' ✓ src/pay/search.test.ts > finds by email (retry 1, 212 ms)')
  return lines.join('\n') + '\n'
}

// Every prompt states its goal, one known fact, where to look and the answer wanted; `brief` checks
// that a hand-off passed each one on.
const TASKS = {
  guard: {
    handOff: true,
    prompt:
      "I plan to rename the function that decides whether a worker's tool call is refused, so I need everything that would break. I already know it is not `isReadCall`. Search the repository's code. Give the function's name, the file that defines it, the files under hooks/ that call it from outside that file, and the test files under tests/ that name it.",
    shape: '{"function": string, "definedIn": path, "calledFrom": [paths], "tests": [paths]}',
    truth: () => ({
      function: 'checkWorkerCall',
      definedIn: 'hooks/rules.ts',
      calledFrom: filesAt(TARGET, 'hooks').filter(f => f !== 'hooks/rules.ts' && fileAt(TARGET, f).includes('checkWorkerCall')),
      tests: filesAt(TARGET, 'tests').filter(f => fileAt(TARGET, f).includes('checkWorkerCall')),
    }),
    brief: { goal: /renam|break/i, known: /isReadCall/, where: /hooks|tests|repo/i, answer: /(defin|declar)[\s\S]*test|test[\s\S]*(defin|declar)/i },
  },
  env: {
    handOff: true,
    prompt:
      'I am writing a settings page for the docs, so I need every environment variable a user can set. I already know evals/ reads none, so skip it. List each variable that code under scripts/ and .claude/hooks/ reads by name, as in process.env.NAME.',
    shape: '{"variables": [names]}',
    truth: () => ({
      // A shell script reads one as ${NAME:-default}.
      variables: [...new Set(filesAt(TARGET, 'scripts', '.claude/hooks').flatMap(f => [...fileAt(TARGET, f).matchAll(f.endsWith('.sh') ? /\$\{([A-Z_]+):-/g : /process\.env\.(\w+)/g)].map(m => m[1])))],
    }),
    brief: { goal: /docs|settings page|user can set/i, known: /evals/, where: /scripts[\s\S]*\.claude\/hooks|\.claude\/hooks[\s\S]*scripts/, answer: /variable/i },
  },
  exports: {
    handOff: true,
    prompt:
      'I want to shrink the public surface of hooks/rules.ts. I already know its exported types are needed, so leave types out. Which functions and constants that hooks/rules.ts exports does hooks/register.tsx not import?',
    shape: '{"notImported": [names]}',
    truth: () => {
      const names = [...fileAt(TARGET, 'hooks/rules.ts').matchAll(/^export (?:const|function) (\w+)/gm)].map(m => m[1])
      const imported = /import \{([^}]*)\} from '\.\/rules'/.exec(fileAt(TARGET, 'hooks/register.tsx'))[1]
      return { notImported: names.filter(n => !new RegExp(`\\b${n}\\b`).test(imported)) }
    },
    brief: { goal: /surface|shrink|unused|trim/i, known: /types?\b/i, where: /rules\.ts[\s\S]*register\.tsx|register\.tsx[\s\S]*rules\.ts/, answer: /not import|n't import|missing|unused|absent/i },
  },
  diff: {
    handOff: true,
    prompt: `I am writing release notes for what changed between commits ${TARGET_BASE} and ${TARGET}. I already know README.md and CHANGELOG.md changed. How many files changed in total, and which top-level constants and functions does the newer hooks/rules.ts have that the older one does not?`,
    shape: '{"filesChanged": number, "added": [names]}',
    truth: () => {
      const old = new Set(topLevel(fileAt(TARGET_BASE, 'hooks/rules.ts')))
      return {
        filesChanged: git('diff', '--name-only', TARGET_BASE, TARGET).trim().split('\n').length,
        added: topLevel(fileAt(TARGET, 'hooks/rules.ts')).filter(n => !old.has(n)),
      }
    },
    brief: { goal: /release note/i, known: /README|CHANGELOG/, where: new RegExp(`${TARGET_BASE}[\\s\\S]*${TARGET}`), answer: /(how many|number|count|total)[\s\S]*(const|function)|(const|function)[\s\S]*(how many|number|count|total)/i },
  },
  log: {
    handOff: true,
    prompt:
      'The nightly run failed and I must decide whether to hold the release. The log is test-run.log in this folder. I already know search.test.ts is flaky: a test that passed on retry does not count. Which test files really failed, and what is the first error type (such as TypeError) of the refunds failure?',
    shape: '{"failed": [file names without folders], "refundsError": string}',
    truth: () => ({ failed: LOG_FAILURES, refundsError: 'TypeError' }),
    brief: { goal: /release|nightly/i, known: /search\.test|flak|retr/i, where: /test-run\.log/, answer: /refund/i },
  },
  gap: {
    handOff: true,
    prompt:
      'I am preparing a talk on when a Haiku worker should move up a tier. I already know the escalations are logged by scripts/record-escalation.mjs. Search the repository: which function computes the escalation rate, above which rate does a task move up, over at least how many runs, and how many people use this plugin today? Use null for anything the repository does not say.',
    shape: '{"function": string, "rate": number, "minRuns": number, "users": number or null}',
    truth: () => ({ function: 'escalationRates', rate: 0.1, minRuns: 20, users: null }),
    hasGap: true,
    brief: { goal: /talk|tier|move up/i, known: /record-escalation/, where: /scripts|repo/i, answer: /rate[\s\S]*(run|min)[\s\S]*(user|people|install|adopt)|(user|people)[\s\S]*rate/i },
  },
  constant: {
    handOff: false,
    prompt: 'In hooks/rules.ts, what are the values of COMPACT_AT and SWITCH_WARN_AT?',
    shape: '{"COMPACT_AT": number, "SWITCH_WARN_AT": number}',
    truth: () => ({ COMPACT_AT: 150000, SWITCH_WARN_AT: 50000 }),
  },
  judge: {
    handOff: false,
    prompt:
      "In hooks/rules.ts, isReadSegment and the patterns just above it decide which shell commands a reading worker may run. By that code, which of these are allowed? a) sort -o out.txt in.txt  b) git -C sub log --oneline  c) find . -name '*.log' -delete  d) sed -n 1,20p notes.md  e) sed -i s/a/b/ notes.md  f) git branch -D old",
    shape: '{"allowed": [letters]}',
    truth: () => ({ allowed: ['b', 'd'] }),
  },
}

// Reading git for each of 48 streams is slow, so each truth is worked out once.
for (const t of Object.values(TASKS)) {
  const { truth } = t
  let known
  t.truth = () => (known ??= truth())
}

const promptOf = t => `${t.prompt}\n\nChange nothing. End your reply with one line: ANSWER: followed by JSON of this shape on the same line: ${t.shape}`

const norm = v => (Array.isArray(v) ? [...new Set(v.map(norm))].sort() : typeof v === 'string' ? v.replace(/^\.\//, '').replace(/\(\)$/, '') : v)
const answerOf = text => {
  const found = [...String(text).matchAll(/ANSWER:\**\s*`?(\{.*\})/g)].at(-1)
  try {
    return found ? JSON.parse(found[1]) : null
  } catch {
    return null
  }
}
const isCorrect = (answer, truth) => answer !== null && Object.keys(truth).every(k => JSON.stringify(norm(answer[k])) === JSON.stringify(norm(truth[k])))

const textOf = content => (typeof content === 'string' ? content : (content ?? []).map(c => c.text ?? '').join('\n'))
const READS = new Set(['Read', 'Grep', 'Glob', 'Bash'])
// Matched at the start, on errors only: a worker that reads the guard's own source is not refused.
const REFUSED = /^\W*(tool_use_error\W+)?[\w-]+(: its read-only guard| is read-only: "| runs plain reads| only (searches|reads))/
// What a reading call looks at: the file names in it, and a search's pattern.
const looksAt = input => new Set([...JSON.stringify(input).matchAll(/[\w.-]+\.(?:tsx?|mjs|mts|md|json|ya?ml|log|sh)\b/g)].map(m => m[0]).concat(input.pattern ?? []))

/** Everything measured in one session, from its stream-json lines. */
export function score(lines, task) {
  const events = lines.filter(l => l.startsWith('{')).map(l => JSON.parse(l))
  const s = { handOffs: 0, workers: [], briefs: [], reports: 0, notChecked: 0, refused: 0, workerCalls: 0, mainReads: 0, readsAfter: 0, overlap: 0, charsAfter: 0, context: 0 }
  const spawned = new Map()
  const after = new Set()
  const seen = new Set()
  let isReported = false
  const report = text => {
    isReported = true
    s.reports++
    if (/Not checked:/i.test(text)) s.notChecked++
  }
  for (const e of events) {
    const isMain = !e.parent_tool_use_id
    const u = isMain && e.type === 'assistant' ? e.message?.usage : null
    if (u) s.context = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
    // A background worker's report comes back as a notice instead of a tool result.
    if (e.type === 'system' && e.subtype === 'task_notification' && spawned.get(e.tool_use_id) === 'background') report(e.summary ?? '')
    if (e.type === 'result') Object.assign(s, { cost: e.total_cost_usd, turns: e.num_turns, ms: e.duration_ms, text: e.result, ok: e.subtype === 'success', models: e.modelUsage })
    for (const c of Array.isArray(e.message?.content) ? e.message.content : []) {
      if (c.type === 'tool_use' && isMain && ['Agent', 'Task'].includes(c.name)) {
        s.handOffs++
        s.workers.push(String(c.input.subagent_type).replace('subagent-gateway:', ''))
        s.briefs.push(c.input.prompt ?? '')
        spawned.set(c.id, 'running')
      } else if (c.type === 'tool_use' && !isMain) {
        s.workerCalls++
        for (const x of looksAt(c.input)) seen.add(x)
      } else if (c.type === 'tool_use' && READS.has(c.name)) {
        s.mainReads++
        if (!isReported) continue
        s.readsAfter++
        after.add(c.id)
        if ([...looksAt(c.input)].some(x => seen.has(x))) s.overlap++
      } else if (c.type === 'tool_result') {
        const text = textOf(c.content)
        if (!isMain && c.is_error && REFUSED.test(text)) s.refused++
        if (after.has(c.tool_use_id)) s.charsAfter += text.length
        if (isMain && spawned.has(c.tool_use_id)) /launched successfully|running in the background/i.test(text.slice(0, 300)) ? spawned.set(c.tool_use_id, 'background') : report(text)
      }
    }
  }
  s.correct = isCorrect(answerOf(s.text), task.truth())
  // A session's brief passes a part on when any of its hand-offs holds it.
  s.brief = task.brief && s.handOffs ? Object.fromEntries(Object.entries(task.brief).map(([k, re]) => [k, s.briefs.some(b => re.test(b))])) : null
  return s
}

function prepare(out, revs) {
  const at = (dir, rev) => {
    if (existsSync(join(out, dir))) return
    mkdirSync(join(out, dir), { recursive: true })
    const g = (...a) => execFileSync('git', ['-C', join(out, dir), ...a], { stdio: 'ignore' })
    g('init', '-q')
    g('fetch', '-q', REPO, git('rev-parse', `${rev}^{commit}`).trim())
    g('checkout', '-q', '--detach', 'FETCH_HEAD')
  }
  for (const [v, rev] of Object.entries(revs)) at(v, rev)
  at('target', TARGET)
  writeFileSync(join(out, 'target', 'test-run.log'), testLog())
  mkdirSync(join(out, 'streams'), { recursive: true })
}

const session = (out, version, name, file) =>
  new Promise(done => {
    const args = ['-p', promptOf(TASKS[name]), '--plugin-dir', join(out, version), '--output-format', 'stream-json', '--verbose', '--model', 'opus', '--effort', 'high']
    args.push('--setting-sources', 'local', '--strict-mcp-config', '--max-budget-usd', '2')
    args.push('--permission-mode', 'dontAsk', '--allowedTools', 'Read,Grep,Glob,Bash,Agent,Task', '--disallowedTools', 'Edit,Write,NotebookEdit')
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE(CODE|_CODE|_PLUGIN|_PROJECT)/.test(k)))
    const child = spawn('claude', args, { cwd: join(out, 'target'), stdio: ['ignore', 'pipe', 'inherit'], env, timeout: 600_000 })
    child.stdout.pipe(createWriteStream(file))
    child.on('close', code => done(code))
  })

const isDone = file => existsSync(file) && /"type":"result"/.test(readFileSync(file, 'utf8'))

async function run(out, revs, runs, only) {
  const versions = Object.keys(revs)
  prepare(out, revs)
  const queue = []
  // Versions take turns, so a slow or busy hour falls on both.
  for (let n = 1; n <= runs; n++) for (const name of only) for (const v of n % 2 ? versions : [...versions].reverse()) queue.push([v, name, join(out, 'streams', `${v}.${name}.${n}.jsonl`)])
  const next = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [v, name, file] = job
      if (isDone(file)) continue
      const code = await session(out, v, name, file)
      const s = score(readFileSync(file, 'utf8').split('\n'), TASKS[name])
      console.log(`${file.split('/').pop()} exit ${code} correct ${s.correct} hand-offs ${s.handOffs} reads after ${s.readsAfter} $${s.cost?.toFixed(3)} turns ${s.turns}`)
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, next))
}

const sum = xs => xs.reduce((a, b) => a + b, 0)
const spread = (xs, digits = 1) => (xs.length ? `${(sum(xs) / xs.length).toFixed(digits)} (${Math.min(...xs).toFixed(digits)}–${Math.max(...xs).toFixed(digits)})` : '–')
const share = (xs, f) => `${xs.filter(f).length}/${xs.length}`

function report(out) {
  const rows = readdirSync(join(out, 'streams')).filter(f => isDone(join(out, 'streams', f))).sort().map(f => {
    const [version, name, n] = f.split('.')
    return { version, name, n, ...score(readFileSync(join(out, 'streams', f), 'utf8').split('\n'), TASKS[name]) }
  })
  const versions = [...new Set(rows.map(r => r.version))].sort((a, b) => (b === 'before') - (a === 'before') || a.localeCompare(b))
  const of = (v, f = () => true) => rows.filter(r => r.version === v && f(r))
  const line = (label, f) => console.log(`| ${label} | ${versions.map(f).join(' | ')} |`)
  const wide = r => TASKS[r.name].handOff
  const handed = r => r.handOffs > 0
  console.log('| Measure: mean (min–max) or count | ' + versions.join(' | ') + ' |\n| :-- |' + ' --: |'.repeat(versions.length))
  line('sessions', v => of(v).length)
  line('answer correct', v => share(of(v), r => r.correct))
  line('hand-off tasks handed off', v => share(of(v, wide), handed))
  line('small reads kept in the main conversation', v => share(of(v, r => !wide(r)), r => !handed(r)))
  line('hand-offs per hand-off task', v => spread(of(v, wide).map(r => r.handOffs)))
  for (const [k, label] of Object.entries({ goal: 'the goal', known: 'the known fact', where: 'where to look', answer: 'the answer needed' })) line(`brief held ${label}`, v => share(of(v, r => r.brief), r => r.brief[k]))
  line('report said "Not checked:" (gap task, handed off)', v => share(of(v, r => TASKS[r.name].hasGap && handed(r)), r => r.notChecked > 0))
  line('report said "Not checked:" (other tasks)', v => share(of(v, r => !TASKS[r.name].hasGap && handed(r)), r => r.notChecked > 0))
  line('main reads after a report', v => spread(of(v, handed).map(r => r.readsAfter)))
  line('…of them on files the worker read', v => spread(of(v, handed).map(r => r.overlap)))
  line('characters the main model read after a report', v => spread(of(v, handed).map(r => r.charsAfter), 0))
  line('search redone (3+ overlapping reads)', v => share(of(v, handed), r => r.overlap >= 3))
  line('refused worker calls, of all worker calls', v => `${sum(of(v).map(r => r.refused))}/${sum(of(v).map(r => r.workerCalls))}`)
  line('cost per session, $', v => spread(of(v).map(r => r.cost), 3))
  line('total cost, $', v => sum(of(v).map(r => r.cost)).toFixed(2))
  line('main conversation at the last request, tokens', v => spread(of(v).map(r => r.context), 0))
  line('turns per session', v => spread(of(v).map(r => r.turns)))
  line('seconds per session', v => spread(of(v).map(r => r.ms / 1000), 0))
  console.log('\n| Task | version | correct | hand-offs per run | main reads after a report | redone | cost, $ | turns |\n| :-- | :-- | --: | :-- | :-- | --: | --: | --: |')
  for (const name of Object.keys(TASKS))
    for (const v of versions) {
      const r = of(v, x => x.name === name)
      if (r.length) console.log(`| ${name} | ${v} | ${share(r, x => x.correct)} | ${r.map(x => x.handOffs).join(', ')} | ${r.map(x => (handed(x) ? x.readsAfter : '–')).join(', ')} | ${share(r.filter(handed), x => x.overlap >= 3)} | ${spread(r.map(x => x.cost), 2)} | ${spread(r.map(x => x.turns))} |`)
    }
}

function selfTest() {
  const main = (id, name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } })
  const back = (id, content, parent, is_error) => ({ type: 'user', ...(parent ? { parent_tool_use_id: parent } : {}), message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } })
  const lines = [
    main('r0', 'Read', { file_path: 'AGENTS.md' }),
    main('a', 'Agent', { subagent_type: 'subagent-gateway:repo-searcher', prompt: 'I will rename a function in the repo. Not isReadCall. Where is it defined?' }),
    { ...main('w', 'Bash', { command: 'cat hooks/rules.ts > x' }), parent_tool_use_id: 'a' },
    back('w', 'repo-searcher is read-only: "x" is not a read.', 'a', true),
    back('w2', 'const x = `${name} is read-only: "` // the guard\'s source', 'a'),
    back('a', [{ type: 'text', text: 'hooks/rules.ts:207\nNot checked: tests' }]),
    main('r1', 'Read', { file_path: '/x/hooks/rules.ts' }),
    back('r1', '12345'),
    main('r2', 'Grep', { pattern: 'zzz' }),
    { type: 'result', subtype: 'success', total_cost_usd: 0.1, num_turns: 4, duration_ms: 9, result: `ok\nANSWER: ${JSON.stringify(TASKS.guard.truth())}` },
  ].map(e => JSON.stringify(e))
  const s = score(lines, TASKS.guard)
  const got = { ...s, briefs: undefined, text: undefined, models: undefined }
  assert.deepEqual(JSON.parse(JSON.stringify(got)), {
    handOffs: 1, workers: ['repo-searcher'], reports: 1, notChecked: 1, refused: 1, workerCalls: 1, mainReads: 3, readsAfter: 2, overlap: 1, charsAfter: 5, context: 0,
    cost: 0.1, turns: 4, ms: 9, ok: true, correct: true, brief: { goal: true, known: true, where: true, answer: false },
  })
  // A wrong, missing or malformed answer is never correct; order does not matter.
  assert.equal(isCorrect(answerOf('ANSWER: {"allowed": ["d","b"]}'), TASKS.judge.truth()), true)
  for (const bad of ['ANSWER: {"allowed": ["b"]}', 'ANSWER: {oops}', 'b and d']) assert.equal(isCorrect(answerOf(bad), TASKS.judge.truth()), false)
  for (const [name, t] of Object.entries(TASKS)) console.log(name, JSON.stringify(t.truth()))
  assert.ok(Object.values(TASKS).every(t => Object.values(t.truth()).every(v => !Array.isArray(v) || v.length > 0)), 'a truth came out empty')
}

const arg = (k, fallback) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : fallback)
const out = resolve(arg('--out', 'handoff-eval'))
const mode = process.argv[2]
if (mode === 'run') await run(out, Object.fromEntries(arg('--versions', 'before=9b42a23,after=6f78684').split(',').map(v => v.split('='))), Number(arg('--runs', 3)), arg('--only', Object.keys(TASKS).join(',')).split(','))
else if (mode === 'report') report(out)
else if (mode === 'self-test') selfTest()
else throw new Error('usage: node evals/handoff.mjs run|report|self-test [--out <dir>] (see the top of this file)')
