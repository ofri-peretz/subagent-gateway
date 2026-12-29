// Lock: the changed-lines mutation lane (hookset's mutation station, pre-push `hook:mutation`).
//
// The plugin's tests run only under `claude plugin test`, so oxmutate runs that command once per
// mutant (`testRunner: command`). That host gives the code no `process`, so the armed mutant must
// be written into the instrumented file: oxmutate 2.19.2 does that (burgee#1957); 2.19.1 armed
// through the env alone and every mutant survived (hooks/rules.ts: 0 of 688 killed, then 495).
// scripts/model-mix-core.mjs joined with oxmutate 2.19.3 (burgee#1961): 2.19.2 opened a mutated
// expression statement with `(` in this semicolon-less file, which joined the previous line.
// hooks/register.tsx stays out: the host reads its `on("<event>", ...)` calls as literals, and an
// instrumented literal is not one, so its module does not load. Held: the config, the script and
// its observe default, and the oxmutate version. burgee, eslint, interlace, serverless, blog and
// agents run the same station with Vitest.
import { existsSync, readFileSync } from 'node:fs'
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const problems = []
const LANE = ['hooks/rules.ts', 'scripts/model-mix-core.mjs']
if (!existsSync(new URL('../oxmutate.config.json', import.meta.url))) problems.push('add oxmutate.config.json')
else {
  const config = JSON.parse(read('oxmutate.config.json'))
  if (config.testRunner !== 'command' || config.commandRunner?.command !== 'claude plugin test .') problems.push('oxmutate.config.json must run `claude plugin test .` per mutant (testRunner: command)')
  for (const file of LANE) if (!config.mutate?.includes(file)) problems.push(`oxmutate.config.json must mutate ${file}`)
  if (config.mutate?.some((glob) => glob.includes('register') || glob.endsWith('.tsx'))) problems.push('leave hooks/register.tsx out: an instrumented on("<event>") is not a literal, so the host will not load it')
  // The tests need the claude command and --since needs git; the default container image has neither.
  if (!/@anthropic-ai\/claude-code@\d/.test(config.container?.install ?? '') || /slim|alpine/.test(config.container?.image ?? 'slim')) problems.push('oxmutate.config.json container must install a pinned @anthropic-ai/claude-code on an image with git (node:24), or a push that changes hooks/rules.ts fails where runs go to a container')
  if (config.dryRunOnly) problems.push('drop dryRunOnly: the lane must run the mutants')
}
const pkg = JSON.parse(read('package.json'))
if (pkg.scripts?.['hook:mutation'] !== 'sh scripts/hook-mutation.sh') problems.push('package.json scripts must have "hook:mutation": "sh scripts/hook-mutation.sh"')
const [major = 0, minor = 0, patch = 0] = (pkg.devDependencies?.oxmutate ?? '').replace(/^[\^~]/, '').split('.').map(Number)
if (major * 1e6 + minor * 1e3 + patch < 2019003) problems.push('devDependencies.oxmutate must be ^2.19.3 or later: 2.19.1 arms through the env only, 2.19.2 breaks model-mix-core.mjs (ASI)')
if (!existsSync(new URL('../scripts/hook-mutation.sh', import.meta.url))) problems.push('add scripts/hook-mutation.sh')
else {
  const script = read('scripts/hook-mutation.sh')
  if (!/npx --no oxmutate run --since "\$base"/.test(script)) problems.push('scripts/hook-mutation.sh must run `npx --no oxmutate run --since "$base"`')
  if (!/oxmutate run .*--incremental/.test(script)) problems.push('scripts/hook-mutation.sh must pass --incremental: a big change outlasts the 5-minute pre-push step unless an earlier run left its verdicts')
  for (const file of LANE) if (!script.includes(file)) problems.push(`scripts/hook-mutation.sh must look for changes in ${file}`)
  if (!/mode=\$\{MUTATION_MODE:-observe\}/.test(script)) problems.push('scripts/hook-mutation.sh must default to observe; enforce takes a decision first')
}
if (problems.length) {
  console.error(`the mutation lane is unwired:\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
