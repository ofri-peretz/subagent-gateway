// Lock: every pull request runs `triggerlist protect` in CI, in observe mode.
//
// protect flags a PR that edits a gate file (the `gates` in .sdlc/checklist.yaml) together with
// the code those gates judge. Until this workflow it ran only in the pre-push hook
// (`npm run hook:triggerlist`), which a clone without hooks never runs and which leaves no record
// an enforce decision can be read from. Held: it runs on every PR push with no `paths` filter, it
// protects against the PR's base SHA (so the gate list is the base branch's), and it stays in
// observe mode with a `::warning` per flagged PR. burgee, eslint, interlace and blog run the same
// job. A plugin test cannot read workflow files (`claude plugin test` loads code files only), so
// the lock is a script, run by CI (check.yml) like scripts/truepass-lock.mjs.
import { existsSync, readFileSync } from 'node:fs'
const WORKFLOW = new URL('../.github/workflows/triggerlist-protect.yml', import.meta.url)
if (!existsSync(WORKFLOW)) {
  console.error('.github/workflows/triggerlist-protect.yml is missing: protect runs only where hooks are installed')
  process.exit(1)
}
const text = readFileSync(WORKFLOW, 'utf8')
// The workflow without its comments, so prose about --enforce is not read as the flag.
const code = text.replace(/^\s*#.*$/gm, '')
const problems = []
if (!/^ {2}pull_request:\n {4}types: \[opened, synchronize, reopened\]\n/m.test(text)) problems.push('it must run on pull_request types [opened, synchronize, reopened]')
if (/^\s+paths(-ignore)?:/m.test(code)) problems.push('drop the paths filter; a gate and its code can sit anywhere')
if (!/BASE_SHA: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/.test(text)) problems.push('BASE_SHA must come from github.event.pull_request.base.sha')
if (!/triggerlist@\d+ protect "\$BASE_SHA"/.test(text)) problems.push('it must call `npx --yes triggerlist@<major> protect "$BASE_SHA"`')
if (/--enforce/.test(code)) problems.push('moving protect to --enforce takes a decision first')
if (!text.includes('::warning title=triggerlist protect::')) problems.push('it must leave a `::warning title=triggerlist protect::` per flagged PR')
if (problems.length) {
  console.error(`triggerlist protect is unwired:\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
