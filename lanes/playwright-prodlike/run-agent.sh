#!/usr/bin/env bash
# Runs one Playwright test-agent session headless via the claude CLI: run-agent.sh <prompt-file> <out-json>
# Needs ANTHROPIC_API_KEY and the E2E_* env exported (agents have no shell; the test MCP server inherits this env).
set -euo pipefail
cd "$(dirname "$0")"
export PW_SEED=1 PORT_OFFSET="${PORT_OFFSET:-700}"
export E2E_RUN_ID="${E2E_RUN_ID:-playwright-authoring-$(date +%m%dT%H%M%S)}"
start=$(date +%s)
"${CLAUDE_BIN:-claude}" -p "$(cat "$1")" --model sonnet --output-format json --permission-mode bypassPermissions \
  --mcp-config .mcp.json --strict-mcp-config --setting-sources project > "$2" || true
echo "{\"runId\":\"$E2E_RUN_ID\",\"wallSec\":$(( $(date +%s) - start ))}" > "${2%.json}.meta.json"
