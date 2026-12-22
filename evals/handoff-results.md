# Does the new hand-off wording give better sessions?

Measured on 2026-12-22 with `evals/handoff.mjs`, on Opus 5.6 at high effort.

## Verdict

**The wording shipped in PR 56 is worse at its main job: Claude nearly stops handing off.** On six
tasks meant for a worker, it handed off in 2 of 18 sessions, against 18 of 18 before.

- **Better:** small reads stay in the main conversation, 6 of 6 against 0 of 6.
- **The same:** every answer was correct in every version, 24 of 24.
- **Can't tell:** cost. The mean rose from $0.093 to $0.117 a session, but the ranges overlap widely.
- **Can't tell:** whether briefs are better as shipped, because only 2 were written.

**Proposed change:** keep the new brief and evidence sentences, and narrow what stays in the main
conversation. That candidate handed off 15 of 18 and still kept 6 of 6 small reads. It is not applied.

## What was compared

| Version | Commit | Wording |
| :-- | :-- | :-- |
| before | `9b42a23` | the old line, with the worker guard fix of PR 55 |
| after | `6f78684` | PR 56 as shipped |
| candidate | `6f78684` plus the change below | PR 56 with two phrases changed in `HANDOFF_RULE` |

PR 56 also changed the `repo-searcher` description, the workers' report rule and the brief added to
routed agents. So "before" against "after" compares the versions, not the line alone. "After" against
"candidate" does isolate the line: nothing else differs.

## Results

Eight tasks, three sessions per task and version: 72 sessions, $7.74 in total. Cells are a mean with
(min–max), or a count.

| Measure: mean (min–max) or count | before | after | candidate |
| :-- | --: | --: | --: |
| sessions | 24 | 24 | 24 |
| answer correct | 24/24 | 24/24 | 24/24 |
| hand-off tasks handed off | 18/18 | 2/18 | 15/18 |
| small reads kept in the main conversation | 0/6 | 6/6 | 6/6 |
| hand-offs per hand-off task | 1.1 (1.0–2.0) | 0.1 (0.0–1.0) | 0.8 (0.0–1.0) |
| brief held the goal | 13/18 | 2/2 | 15/15 |
| brief held the known fact | 17/18 | 2/2 | 15/15 |
| brief held where to look | 18/18 | 2/2 | 15/15 |
| brief held the answer needed | 17/18 | 2/2 | 15/15 |
| report said "Not checked:" (gap task, handed off) | 0/3 | 0/0 | 3/3 |
| report said "Not checked:" (other tasks) | 1/21 | 2/2 | 12/12 |
| main reads after a report | 0.6 (0.0–3.0) | 2.0 (2.0–2.0) | 2.7 (1.0–6.0) |
| …of them on files the worker read | 0.4 (0.0–3.0) | 2.0 (2.0–2.0) | 1.3 (0.0–4.0) |
| characters the main model read after a report | 1538 (0–7634) | 2659 (1392–3926) | 4514 (1724–8739) |
| search redone (3+ overlapping reads) | 1/24 | 0/2 | 2/15 |
| refused worker calls, of all worker calls | 10/107 | 0/13 | 1/76 |
| cost per session, $ | 0.093 (0.026–0.227) | 0.117 (0.015–0.357) | 0.112 (0.015–0.269) |
| total cost, $ | 2.24 | 2.81 | 2.69 |
| main conversation at the last request, tokens | 24880 (23054–27853) | 28757 (22648–36607) | 26953 (22648–31683) |
| turns per session | 2.8 (2.0–5.0) | 4.3 (2.0–7.0) | 4.2 (2.0–8.0) |
| seconds per session | 53 (9–249) | 20 (3–45) | 48 (4–119) |

Six tasks are meant for a worker; `constant` and `judge` are small reads of one named file.

| Task | version | correct | hand-offs per run | main reads after a report | redone | cost, $ | turns |
| :-- | :-- | --: | :-- | :-- | --: | --: | --: |
| guard | before | 3/3 | 1, 2, 1 | 0, 0, 2 | 0/3 | 0.14 (0.10–0.23) | 3.0 (2.0–4.0) |
| guard | after | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.22 (0.15–0.36) | 6.3 (6.0–7.0) |
| guard | candidate | 3/3 | 1, 1, 1 | 6, 4, 3 | 0/3 | 0.13 (0.09–0.20) | 6.3 (5.0–8.0) |
| env | before | 3/3 | 1, 1, 1 | 1, 1, 1 | 0/3 | 0.15 (0.12–0.17) | 3.3 (3.0–4.0) |
| env | after | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.16 (0.13–0.19) | 6.3 (6.0–7.0) |
| env | candidate | 3/3 | 1, 1, 1 | 3, 1, 4 | 0/3 | 0.13 (0.10–0.15) | 4.7 (3.0–6.0) |
| exports | before | 3/3 | 1, 1, 1 | 0, 1, 0 | 0/3 | 0.08 (0.05–0.11) | 2.3 (2.0–3.0) |
| exports | after | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.12 (0.09–0.14) | 4.7 (4.0–6.0) |
| exports | candidate | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.12 (0.08–0.15) | 4.7 (4.0–5.0) |
| diff | before | 3/3 | 1, 1, 1 | 1, 0, 1 | 0/3 | 0.10 (0.07–0.12) | 3.0 (3.0–3.0) |
| diff | after | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.09 (0.05–0.13) | 2.0 (2.0–2.0) |
| diff | candidate | 3/3 | 1, 1, 1 | 1, 2, 1 | 0/3 | 0.12 (0.09–0.15) | 3.3 (3.0–4.0) |
| log | before | 3/3 | 1, 1, 1 | 1, 3, 1 | 1/3 | 0.08 (0.07–0.11) | 3.7 (3.0–5.0) |
| log | after | 3/3 | 1, 0, 1 | 2, –, 2 | 0/2 | 0.10 (0.07–0.14) | 4.3 (4.0–5.0) |
| log | candidate | 3/3 | 1, 1, 1 | 4, 1, 3 | 2/3 | 0.09 (0.07–0.13) | 4.7 (3.0–6.0) |
| gap | before | 3/3 | 1, 1, 1 | 0, 0, 1 | 0/3 | 0.07 (0.04–0.09) | 2.3 (2.0–3.0) |
| gap | after | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.12 (0.10–0.15) | 6.3 (6.0–7.0) |
| gap | candidate | 3/3 | 1, 1, 1 | 2, 3, 3 | 0/3 | 0.17 (0.11–0.27) | 4.7 (4.0–5.0) |
| constant | before | 3/3 | 1, 1, 1 | 0, 0, 0 | 0/3 | 0.04 (0.03–0.08) | 2.0 (2.0–2.0) |
| constant | after | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.03 (0.01–0.07) | 2.0 (2.0–2.0) |
| constant | candidate | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.03 (0.01–0.07) | 2.0 (2.0–2.0) |
| judge | before | 3/3 | 1, 1, 1 | 0, 1, 0 | 0/3 | 0.08 (0.05–0.10) | 2.3 (2.0–3.0) |
| judge | after | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.10 (0.08–0.13) | 2.7 (2.0–3.0) |
| judge | candidate | 3/3 | 0, 0, 0 | –, –, – | 0/0 | 0.10 (0.08–0.13) | 3.0 (3.0–3.0) |

## What the numbers say

- **Why hand-offs stopped.** The candidate changes only the phrases "wide or noisy" and "small reads",
  and hand-offs came back. So those phrases caused most of the drop. Sessions that did not hand off
  sometimes said the search would take only a few steps.
- **Briefs.** With the new sentence, all 17 briefs (2 after, 15 candidate) held all four parts. Before,
  13 of 18 held the goal on tasks that have a brief check.
- **"Not checked:" is close to always on.** It appears in 17 of 17 reports that follow the new rule. On
  the one task with a real gap that is right (3 of 3, against 0 of 3 before). On the other tasks it
  mostly lists trivia, such as "case-variant or minified spellings of the name".
- **More reading after a report.** The candidate's main model made 2.7 reads after a report, against 0.6
  before, and redid the search in 2 of 15 sessions, against 1 of 24. The evidence sentence asks for
  "one or two lines"; the range was 1 to 6 reads.
- **Context.** The main conversation ended at 24.9K tokens before, 28.8K after and 27.0K with the
  candidate.
- **The candidate does not beat "before" on cost** ($0.112 against $0.093, ranges overlapping). Its gain
  is over "after": the hand-offs return without sending small reads to a worker.

## Proposed wording

In `HANDOFF_RULE` (`hooks/rules.ts`):

```diff
-Hand wide or noisy reading to the subagent-gateway workers: …
+Hand reading to the subagent-gateway workers: …
-Keep here small reads, judgment and the files you are about to change.
+Keep here only a look-up in one source file you can name, judgment and the files you are about to change.
```

`tests/router.test.ts` expects the words "small reads", so it changes with the line. Worth trying next,
and not tested: ask workers to name only a gap that could change the answer.

## Method

- Each session is a real `claude -p --plugin-dir <version>` run in the same clone at `9b42a23`, two at a
  time. It loads no user settings and no connectors, so only the plugin differs.
- Each answer is a JSON line checked against a key worked out from git.
- A brief "held" a part when it matches that task's pattern, so that is a text match, not a judgment.
- "Redone" means three or more reads of files or patterns the worker had already used.
- Two scoring faults were fixed after the first results were seen, and every stream was scored again.
  The `env` key had missed two variables that a shell script reads. The refusal count had included
  workers that only read the guard's source.

## Limits

- Three runs per task: enough for 18 against 2, not for small differences in cost.
- The repository is small, so a search costs the main conversation little. On a large one, hand-offs
  should save more; this does not show it.
- Sessions have one prompt. The cost of carrying extra context through a long conversation is not measured.
- The candidate was written after seeing these tasks and tested on the same ones, so its 15 of 18 may be
  optimistic. The three misses are all `exports`, which names both of its files.
- "Before" and "after" ran together; the candidate ran later the same day on a busy machine, so compare
  its seconds with care.

## Run it again

```bash
node evals/handoff.mjs run --versions before=9b42a23,after=6f78684 --out /tmp/handoff
node evals/handoff.mjs report --out /tmp/handoff
```

To test a wording, commit it and add it as `name=<commit>`. A full run costs about $2.50 per version.
