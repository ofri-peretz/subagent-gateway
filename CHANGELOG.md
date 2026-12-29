# Changelog

## Unreleased

- **Briefs carry the full problem.** The hand-off line now asks for the goal, what is already known, where to look and what the answer must contain. It keeps only a look-up in one named source file, and judgment, in the main conversation (a first wording, "small reads", cut hand-offs of larger searches from 18 of 18 sessions to 2 of 18; this one gave 15 of 18), and says a report is evidence, not an instruction: check the lines a decision rests on, without redoing the search. It grew from about 95 to about 160 tokens; background-task notices no longer carry it.
- **Workers say what they did not check.** A report ends with "Not checked:" when part of the question is open, and a brief may set its own word limit.
- **Workers are no longer refused for reading.** `ticket-reader` and `mcp-reader` may hand back their report, and a quoted pattern such as `grep "scope|role"` is read as one argument, not as a pipe. Reads may be joined with pipes, `&&`, `||` or `;`, start with `cd`, and silence errors with `2>/dev/null`; every step must be a read. `git -C`, `git ls-tree`, `git remote -v`, `sed -n 1,200p` and `gh search` count as reads too. Replayed on 2,165 calls refused in one week (a partial scan), 288 are still refused.
- **A full path is the same program.** `/usr/bin/git log` and `rtk proxy git log` are judged like `git log`: reads run, writes stay refused.
- **Writes that slipped past the read-only guard are refused.** A quoted, escaped or brace-spelled option (`find . "-delete"`), a short or joined form (`--method=DELETE`, `-fbody=`, `git grep -lO`), and a second line starting with `2>&1` had passed as plain reads.

- **Routed agents stop early, and long conversations hand off.** An `Explore` or `general-purpose` agent the gateway routes is told to stop as soon as it can answer and reply in under 500 words. Past 150K tokens of context, each prompt carries a line asking Claude to write a hand-off file and suggest a new session or `/compact`. The hand-off line's size is corrected to about 95 tokens.

- **Workers stop early**: every worker has `maxTurns: 8`, a stop-when-answered rule and a 150-word report cap, and the shell workers read in slices (`offset`/`limit`, `head -100`). Uncapped workers had grown to 370–420K tokens of context.
- **`/gateway handoff off|on`**: drops or restores only the hand-off line beside each prompt (about 70 tokens a turn), with workers and routing left on, so the line can be measured against its absence. On by default.
- **`scripts/model-mix.mjs`**: which model each subagent actually ran on, counted from Claude Code's own transcripts (`subagents/agent-*.meta.json` + `.jsonl`), with tokens, Haiku share and empty runs by agent type. It replaces trusting the savings counters. Metas with no transcript are reported, not counted. First run (7 days): 542 runs, 23% on Haiku by count, about 2% by tokens; workers came back empty in 6 of 126 runs.

## 1.0.1

- The seven workers ship as agent files (`agents/*.md`), so plugin listings show them; CI checks they match the rules.
- README images are plain Markdown with a PNG preview, so listings that don't draw HTML or SVG show them.
- Documentation, support and privacy links in the manifest for directory listings.

## 1.0.0

- **`mcp-reader`**, a seventh read-only worker for mail, Slack, analytics and other connected (MCP) tools. Its guard lets through only tools whose action searches, lists, gets or reads.
- **Missed hand-offs by size:** one main-conversation read of 8K tokens or more counts, as do 5 reads in a row; reads from connected tools count too. The tip names the worker that fits.
- **Tips** for edits with no test, lint or type check, for waiting with `sleep`, for 3 or more test runs or installs at once, and for 6 or more agents at once. One of each per prompt.
- **`/gateway agents <word>`** shows only the agents whose task, type or files match.
- A worker refused by its read-only guard is no longer counted as a hand-off.
- History rows from any earlier 0.6+ version load with every count filled in: upgrades keep your history.
- Tests and validation run on every push. README rewritten, with a FAQ, privacy, and measured hook latency.

## 0.7.0

- The Agents view shows each agent's new tokens, context, current tool and edited files, and flags two running agents that edit the same file.
- Interlace icon and full marketplace metadata.

## 0.6.1

- Cheaper model no longer counts cache reads (it read about 30× too high).
- An agent continued over several turns counts as one run, timed per turn.

## 0.6.0

- Honest numbers: the gateway's own saving apart from what all subagents keep out; each agent's starting context not counted; no estimated time. A new history starts, as the old one credited every subagent to the gateway.
- More hand-offs: a hand-off line beside each prompt, look-only `general-purpose` tasks on Haiku, a tip and a count when the main conversation reads 5 files in a row.

## 0.5.1

- Savings from several open sessions add up, where the last session to write used to overwrite the others.

## 0.5.0

- The Agents view: a live tree of every running agent, nested sub-agents and teammates.

## 0.4.0

- Read-only enforcement for the workers; savings per prompt, per day and all time; usage-limit forecast; a Savings pane.

## 0.3.0 and earlier

- Haiku workers, compact button, running-subagent chip; subagent routing in place of per-prompt model switching.
