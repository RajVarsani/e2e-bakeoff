#!/usr/bin/env bash
# CI: install, boot the prod-like stack (populated) at PORT_OFFSET=700, then start noise. Run from the repo root.
set -euo pipefail
export PORT_OFFSET=700
A=$((5100 + PORT_OFFSET)); B=$((A + 1)); P=$((A + 2)); C=$((A + 3))

bun install --frozen-lockfile
nohup bun prodlike/stack.ts --populate > prodlike-stack.log 2>&1 &
STACK_PID=$!

wait_for() { # url label timeout_s
  local end=$((SECONDS + $3))
  until curl -fsS -o /dev/null "$1"; do
    kill -0 "$STACK_PID" 2>/dev/null || { echo "stack died while waiting for $2"; tail -50 prodlike-stack.log; exit 1; }
    [ "$SECONDS" -lt "$end" ] || { echo "timeout waiting for $2"; tail -50 prodlike-stack.log; exit 1; }
    sleep 1
  done
}
wait_for "http://127.0.0.1:$A/health" api 300
wait_for "http://127.0.0.1:$C/health" crm 300
wait_for "http://127.0.0.1:$B/" admin 300
wait_for "http://127.0.0.1:$P/" portal 300
end=$((SECONDS + 300))
until grep -q "STACK READY" prodlike-stack.log; do # populate finishes before this line
  [ "$SECONDS" -lt "$end" ] || { echo "timeout waiting for populate"; tail -50 prodlike-stack.log; exit 1; }
  sleep 1
done

nohup bun prodlike/noise.ts > prodlike-noise.log 2>&1 &
NOISE_PID=$!
echo "stack pid $STACK_PID, noise pid $NOISE_PID"
