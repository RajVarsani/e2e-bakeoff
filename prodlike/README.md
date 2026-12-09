# prodlike

Long-lived "prod-like" stack (default `PORT_OFFSET=700`, `TEST_MODE=0`, built admin/portal) plus the benchmark harness. Spec: [SUITE.md](SUITE.md). All scripts default `PORT_OFFSET` to 700 and read ports from `ports.ts`.

| Command | What it does |
|---|---|
| `bun prodlike/stack.ts [--populate] [--no-build]` | Builds admin/portal to `data/prodlike/dist-<offset>/<app>`, boots api + crm with persistent `data/prodlike/{api,crm}-<offset>.db`, serves the builds (SPA fallback) on the admin/portal ports, prints PIDs, prints `STACK READY`. SIGTERM/SIGINT stops everything. `--populate` runs populate once |
| `bun prodlike/populate.ts` | Via HTTP as firm owners and editors: Acme/Northwind 2 editors, 1 viewer, 15 portal users, 5 templates; E2E Test Firm 1 editor, 6 portal users, 3 templates; about 200 letters in mixed states, 10 reports, 10 CRM connections via the real OAuth dance. Skips if Acme already has more than one team user. Writes `data/prodlike/populate.json` |
| `bun prodlike/noise.ts` | Simulated users at `NOISE_RPS` until SIGTERM. Creates its `noise-<firm>-<role>-<n>@noise.example.test` actors at start (E2E Test Firm ones via the E2E owner, so starting noise during a run shows up as foreign mutations). Only touches its own "Noise ..." data. Logs every 30 s to stdout and `data/prodlike/noise-log.jsonl` |
| `bun prodlike/cleanup.ts <runId>` | As the E2E owner deletes letters, templates, then team users carrying `e2e-<runId>`. Prints `{runId, tag, letters, templates, users, errors}` |
| `bun prodlike/leftovers.ts <runId>` | `/ops/tagged`: `{runId, tag, counts, total}` |
| `bun prodlike/audit-check.ts <runId> <sinceMs> <untilMs>` | `/ops/audit`: mutations by the run's actors or the E2E owner on labels without the tag (`entries`), and on another run's tag (`otherRunTagged`) |
| `bun prodlike/harness/run.ts --tool <t> --workers N [--group G] [--purpose P] [--mode local\|ci] [--shards S --shard-index I] [--no-lock] [--no-noise-flag] -- <cmd...>` | Takes the cross-worktree lock, runs the command with the `E2E_*` env, then leftovers, safety-net cleanup, audit, writes `data/prodlike/runs/<tool>/<runId>.json` and `.svg` (gantt). Exit code is the command's |
| `bun prodlike/harness/gantt.ts <runfile.json>` | Renders `<runfile>.svg` |
| `bun prodlike/harness/summarize.ts` | Writes `data/prodlike/SUMMARY.json` (merges `data/prodlike/<tool>/meta.json`) and prints a table |
| `bash prodlike/ci-boot.sh` | CI: install, stack with populate at offset 700 (`prodlike-stack.log`), health waits, then noise (`prodlike-noise.log`) |
| `bunx tsc --noEmit -p prodlike/tsconfig.json` | Typecheck |

| Env | Default | Used by |
|---|---|---|
| `PORT_OFFSET` | 700 | all (never use 710; 780 and 790 are scratch) |
| `OPS_TOKEN` | `ops-local` | stack (api), leftovers, audit-check |
| `E2E_OWNER_EMAIL` / `E2E_OWNER_PASSWORD` | `e2e-owner@example.test` / `e2e-owner-pass-1` | cleanup, audit-check, populate, noise, run |
| `NOISE_RPS` | 3 | noise |
| `NOISE` | unset | run: `1`/`0` overrides the noise flag; otherwise true when `noise-log.jsonl` changed in the last 90 s; `--no-noise-flag` forces false |
| `PRODLIKE_LOCK` / `PRODLIKE_LOCK_STALE_MS` | `/Users/raj/fafo/e2e-bakeoff-wt/.prodlike-bench.lock` / 7200000 | run (dead pid or stale lock is taken over) |
| `LETTER_RENDER_MIN_MS/MAX`, `REPORT_RENDER_MIN_MS/MAX` | api defaults | passed to the api only if set |
| Exported by run | | `E2E_RUN_ID`, `E2E_TAG`, `E2E_WORKERS`, `E2E_GROUP`, `E2E_RESULTS_FILE`, `PORT_OFFSET`, `E2E_API_URL`, `E2E_ADMIN_URL`, `E2E_PORTAL_URL`, `E2E_CRM_URL`, `E2E_OWNER_EMAIL`, `E2E_OWNER_PASSWORD` |

| Run record field | Meaning |
|---|---|
| `tool`, `runId`, `mode`, `purpose` | `runId` is `<tool>-<MMDDTHHMMSS>-<rand4>`; purpose is timing, group, reliability, upkeep, authoring or ci |
| `workers`, `shards`, `shardIndex`, `group` | Run shape; `group` only for purpose group |
| `noise` | A noise process looked active (see `NOISE`) |
| `startedAt`, `endedAt`, `wallMs`, `criticalPathMs` | Epoch ms around the command; critical path is the longest test `durationMs` |
| `tests[]` | `id, group, worker, shard, start, end, durationMs, status (passed/failed/flaky/skipped), attempts, error?, failureCause? (interference/real/infra/null)`. Lanes write `{tests, llm}` to `E2E_RESULTS_FILE`; run fills `group`, `durationMs`, `attempts`, `shard`, `worker` defaults |
| `llm` | `calls, inputTokens, outputTokens, cacheRead, cacheWrite, usd` |
| `leftovers` | `/ops/tagged` result measured before any safety cleanup |
| `cleanup` | `ranSafetyNet`, and the cleanup result when it ran |
| `foreignMutations` | `count, entries, otherRunTagged` from the audit over `[startedAt, endedAt + 2000]` |
| `exitCode`, `ci`, `warnings` | Command exit code; `ci.runUrl` and `ci.jobMinutes` (wall minutes rounded up, lanes may overwrite) in ci mode; non-fatal problems |
