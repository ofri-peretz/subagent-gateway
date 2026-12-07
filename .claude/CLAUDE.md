# CLAUDE.md

Subagent Gateway, a Claude Code plugin with no runtime dependencies. Map and commands:
[AGENTS.md](../AGENTS.md). Everything else is a check whose message names the fix.

Feedback loop: `npm test` (strict plugin validate, then the plugin's tests) exits non-zero on any
failure; run it before you call a change done. Domain terms, and the words to avoid, are in
[GLOSSARY.md](../GLOSSARY.md); the shared ones are in
[Interlace's](https://github.com/ofri-peretz/interlace/blob/main/GLOSSARY.md). `/grill-with-docs` keeps it current.

- Numbers are measured, not estimated: a change to what is counted needs a test with
  real-shaped usage and a line in the README's "How savings are counted".
- Change a stored shape only with a step that reads the older one; history survives upgrades.
