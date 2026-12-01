#!/usr/bin/env sh
# The changed-lines mutation lane: hookset's mutation station (`hook:mutation`, pre-push).
#
# When hooks/rules.ts changed since the base, oxmutate mutates only its changed lines and runs
# `claude plugin test .` against each mutant (oxmutate.config.json). A surviving mutant is a
# changed line no test notices. scripts/mutation-lock.mjs (CI) keeps this wired.
#
# Observe mode (the default) reports the survivors and exits 0. MUTATION_MODE=enforce fails the
# push on any survivor (`--break 100`). An oxmutate error fails in both modes.
#
#   MUTATION_BASE  what the diff is taken against (default origin/main, fetched first)
#   MUTATION_MODE  observe (default) or enforce
set -eu
# pre-push exports GIT_DIR (inside .git/worktrees/ from a worktree); git finds the repository from
# the working directory.
for name in $(env | sed -n 's/^\(GIT_[A-Z_]*\)=.*/\1/p'); do unset "$name"; done
cd "$(dirname "$0")/.."

base=${MUTATION_BASE:-origin/main}
mode=${MUTATION_MODE:-observe}
case "$mode" in
  observe) brk="" ;;
  enforce) brk="--break 100" ;;
  *) echo "hook:mutation: MUTATION_MODE is '$mode'. fix: set it to observe or enforce." >&2; exit 2 ;;
esac
if [ "$base" = origin/main ]; then git fetch --quiet origin main || true; fi
if ! git rev-parse --verify --quiet "$base" >/dev/null; then
  echo "hook:mutation: base '$base' does not resolve. fix: git fetch origin main, or set MUTATION_BASE." >&2
  exit 2
fi
if [ -z "$(git diff --name-only "$(git merge-base "$base" HEAD)" -- hooks/rules.ts)" ]; then
  echo "hook:mutation: hooks/rules.ts did not change since $base; nothing to mutate."
  exit 0
fi
echo "hook:mutation: hooks/rules.ts, the lines changed since $base ($mode)"
# shellcheck disable=SC2086
npx --no oxmutate run --since "$base" $brk
