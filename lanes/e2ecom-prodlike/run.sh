#!/usr/bin/env bash
# Harness command: bun prodlike/harness/run.ts --tool e2ecom --workers N [--group G] -- bash lanes/e2ecom-prodlike/run.sh [e2e run flags]
set -uo pipefail
cd "$(dirname "$0")"
export AI_SDK_LOG_WARNINGS=false
args=(--workers "${E2E_WORKERS:-4}")
[ -n "${E2E_GROUP:-}" ] && args+=(--tag "$E2E_GROUP")
exec npx e2e run "${args[@]}" "$@"
