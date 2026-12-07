// Lock: the weekly scorecard scores pass^3 per CI check, and a band holds it.
//
// `replz scorecard --ci` (replz 1.3.0, burgee#1936) reads the window's workflow runs through gh
// and scores, per workflow, the chance three runs in a row pass on code that passes. A check that
// needed re-runs to go green is a flaky instrument; `minPassK` in the band file fails the weekly
// run when pass^3 over all checks drops below it. Held: the score step passes `--ci` and the band
// file to `--ratchet`, gh can read the runs (GH_TOKEN and `actions: read`), and the band file
// carries a `minPassK` between 0 and 1. burgee, eslint, serverless, blog and interlace run the same
// job. A plugin test cannot read workflow files, so the lock is a script run by CI (check.yml).
import { readFileSync } from 'node:fs'
const WORKFLOW = new URL('../.github/workflows/verification-scorecard.yml', import.meta.url)
const BANDS = new URL('../.sdlc/bands/verification-scorecard.json', import.meta.url)
// The workflow without its comments, so prose about --ci is not read as the flag.
const code = readFileSync(WORKFLOW, 'utf8').replace(/^\s*#.*$/gm, '')
const bands = JSON.parse(readFileSync(BANDS, 'utf8'))
const problems = []
if (!/replz@1 scorecard\b[^\n]* --ci\b/.test(code)) problems.push('add --ci to the replz scorecard call')
if (!/replz@1 scorecard\b[^\n]* --ratchet \.sdlc\/bands\/verification-scorecard\.json/.test(code)) problems.push('pass the band file to --ratchet')
if (!code.includes('GH_TOKEN: ${{ github.token }}')) problems.push('pass GH_TOKEN to the score step')
if (!/^\s+actions: read$/m.test(code)) problems.push('give the score job `actions: read`')
// The 2026-11-30 run died in setup-node on a missing .nvmrc: every file the workflow names must exist.
for (const [, file] of code.matchAll(/node-version-file:\s*(\S+)/g)) {
  try { readFileSync(new URL(`../${file}`, import.meta.url)) } catch { problems.push(`${file} is named by node-version-file but does not exist`) }
}
if (typeof bands.minPassK !== 'number' || !(bands.minPassK > 0 && bands.minPassK <= 1)) problems.push('add a minPassK in (0, 1] to the band file')
if (problems.length) {
  console.error(`the weekly scorecard does not hold pass^3:\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
