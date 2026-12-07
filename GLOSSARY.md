Ecosystem-wide terms: [Interlace GLOSSARY](https://github.com/ofri-peretz/interlace/blob/main/GLOSSARY.md). This file defines only terms local to subagent-gateway.

# Subagent Gateway

A Claude Code plugin that routes reading to read-only Haiku agents, shows every running agent, and counts what that saved.

## Language

**Worker**:
One of the seven read-only Haiku agents (`repo-searcher`, `log-reader`, ...) defined in `hooks/rules.ts`.
_Avoid_: Helper, reader agent

**Hand-off**:
A task a **Worker** took from the main conversation. A **Worker** that tried a refused call is not counted.
_Avoid_: Delegation, dispatch

**Missed hand-off**:
A read the main conversation did itself that a **Worker** could have taken.
_Avoid_: Miss

**Read-only guard**:
The check that refuses any **Worker** tool call that is not a read before it runs.
_Avoid_: Sandbox, allowlist

**Kept out**:
Tokens a subagent took into its own context, less its report; the unit of savings.
_Avoid_: Saved tokens

**By gateway**:
**Kept out** counted for **Workers** only, against **All subagents**.

**Cheaper model**:
Tokens subagents spent on Haiku or Sonnet because the plugin routed them.

**Escalation**:
A Haiku answer redone by Sonnet or Opus, logged by `record-escalation.mjs`.

**Escalation rate**:
**Escalations** over a worker's Haiku runs; above 10% over 20 runs, the task type moves up a tier.

**Collision**:
Two running agents editing one file, flagged with a warning.

**Agents view**:
The live tree of every agent in the session (`/gateway agents`).

**Band**:
The status line above the prompt. Not a control band, which is in Interlace's glossary.

**Savings pane**:
The `/gateway` panel of today, 7-day and all-time **Kept out**.

**Tip**:
One nudge shown per prompt, such as a missed **Hand-off**.
