#!/usr/bin/env bash
# usage: lanes/agentic-prodlike/bench.sh <purpose> <workers> <count> [group]  -- measured runs through the harness, logs to data/prodlike/agentic/logs
cd "$(dirname "$0")/../.."
export ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY:-$(zsh -ic 'printf %s "$ANTHROPIC_API_KEY"' 2>/dev/null)}
P=$1 W=$2 N=$3 G=${4:-}
for i in $(seq 1 "$N"); do
  log=data/prodlike/agentic/logs/$P-w$W${G:+-$G}-$(date +%H%M%S).log
  NOISE=${NOISE:-1} bun prodlike/harness/run.ts --tool agentic --workers "$W" ${G:+--group "$G"} --purpose "$P" -- lanes/agentic-prodlike/go.sh --workers "$W" ${G:+--group "$G"} > "$log" 2>&1
  echo "$(date +%T) $P w$W ${G} run $i exit $? $(grep -h 'SUMMARY' "$log" | tail -1) $(grep -ho 'wrote [^ ]*' "$log" | tail -1)"
done
