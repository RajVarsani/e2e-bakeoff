#!/usr/bin/env bash
# bench.sh <purpose> <workers> <runs> [group]: measured runs through the shared harness (from the repo root).
set -uo pipefail
cd "$(dirname "$0")/../.."
purpose=$1 w=$2 n=$3 g=${4:-}
for i in $(seq 1 "$n"); do
  NOISE=1 bun prodlike/harness/run.ts --tool playwright --workers "$w" --purpose "$purpose" ${g:+--group $g} \
    -- bash -c "cd lanes/playwright-prodlike && npx playwright test --workers $w ${g:+--project $g}" 2>&1 | grep -E "^\[run\]|passed|failed|flaky|✘"
done
