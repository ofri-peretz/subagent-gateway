# Intent — reviews here come from CodeRabbit, not Claude

**Status:** open · **Opened:** 2026-11-29 · **Owner:** `@ofri-peretz`

## What is wanted

Every non-automated PR in this repo gets an AI review from CodeRabbit, and the Claude review
workflow no longer runs here.

## Why now

AI reviewers are split by repo volume (measured in ofri-peretz/eslint#1795,
`docs/review-hit-rate/`): this repo had 19 human merges in 7 days against eslint's 208, which
keeps CodeRabbit under its free limit. On eslint CodeRabbit was rate-limited on 21 of 23 PRs.

## Affected users and systems

`.coderabbit.yaml`, `.github/workflows/claude-code-review.yml`, the CodeRabbit GitHub App
installation on `ofri-peretz/subagent-gateway`.

## Constraints

The repo is never left with no AI reviewer: the Claude workflow goes only once CodeRabbit is
installed. Neither reviewer becomes a required check.

## Success criteria

- ofri-peretz/subagent-gateway#21 is merged.
- The next human PR after it shows a CodeRabbit review and no `claude-review` run.

## Open questions

- Who installs the CodeRabbit app, and when. Until then #21 stays held with auto-merge off.
