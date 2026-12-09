// bun prodlike/harness/run.ts --tool <t> --workers N [--group G] [--purpose P] [--mode local|ci] [--shards S --shard-index I] [--no-lock] [--no-noise-flag] -- <command...>
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dataDir, urls, ports, PORT_OFFSET, OWNER, root, sleep } from "../lib";
import { cleanup } from "../cleanup";
import { leftovers } from "../leftovers";
import { auditCheck } from "../audit-check";
import { emptyLlm, SUITE_GROUPS, validateRun, PURPOSES, type LaneResults, type Purpose, type RunRecord, type TestResult } from "./schema";
import { renderGantt } from "./gantt";

const argv = process.argv.slice(2);
const dd = argv.indexOf("--");
const flags = dd < 0 ? argv : argv.slice(0, dd);
const command = dd < 0 ? [] : argv.slice(dd + 1);
const opt = (n: string) => { const i = flags.indexOf(`--${n}`); return i >= 0 ? flags[i + 1] : undefined; };
const has = (n: string) => flags.includes(`--${n}`);

const tool = opt("tool");
if (!tool || !command.length) { console.error("usage: run.ts --tool <t> --workers N [--group G] [--purpose P] [--mode local|ci] [--shards S --shard-index I] [--no-lock] [--no-noise-flag] -- <command...>"); process.exit(2); }
const mode = (opt("mode") ?? "local") as "local" | "ci";
const purpose = (opt("purpose") ?? (mode === "ci" ? "ci" : "timing")) as Purpose;
if (!PURPOSES.includes(purpose) || !["local", "ci"].includes(mode)) { console.error("bad --purpose or --mode"); process.exit(2); }
const workers = Number(opt("workers") ?? 1);
const shards = Number(opt("shards") ?? 1);
const shardIndex = opt("shard-index") === undefined ? null : Number(opt("shard-index"));
const group = opt("group") ?? null;

const pad = (n: number) => String(n).padStart(2, "0");
const d = new Date();
const rand4 = Array.from({ length: 4 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
const runId = `${tool}-${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${rand4}`;

// exclusive cross-worktree lock (mkdir is atomic)
const LOCK = process.env.PRODLIKE_LOCK ?? "/Users/raj/fafo/e2e-bakeoff-wt/.prodlike-bench.lock";
const STALE = Number(process.env.PRODLIKE_LOCK_STALE_MS ?? 2 * 3600_000);
let locked = false;
const release = () => { if (locked) { locked = false; try { rmSync(LOCK, { recursive: true, force: true }); } catch {} } };
async function acquire() {
  let lastLog = 0;
  for (;;) {
    try {
      mkdirSync(LOCK);
      writeFileSync(`${LOCK}/owner.json`, JSON.stringify({ tool, runId, pid: process.pid, host: hostname(), cwd: process.cwd(), startedAt: Date.now() }));
      locked = true;
      return;
    } catch (e: any) {
      if (e?.code !== "EEXIST") throw e;
    }
    let owner: any = null;
    try { owner = JSON.parse(readFileSync(`${LOCK}/owner.json`, "utf8")); } catch {}
    const dead = owner && owner.host === hostname() && !alive(owner.pid);
    const age = owner ? Date.now() - owner.startedAt : (Date.now() - statSync(LOCK).mtimeMs);
    if (!owner && age < 5000) { await sleep(200); continue; } // owner.json not written yet
    if (dead || age > STALE) {
      console.log(`[run] taking over lock from ${owner?.tool} ${owner?.runId} pid ${owner?.pid} (${dead ? "pid dead" : "stale"})`);
      rmSync(LOCK, { recursive: true, force: true });
      continue;
    }
    if (Date.now() - lastLog >= 30_000) { console.log(`[run] waiting for lock held by ${owner?.tool} ${owner?.runId} pid ${owner?.pid}`); lastLog = Date.now(); }
    await sleep(2000);
  }
}
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

let child: ReturnType<typeof Bun.spawn> | null = null;
const onSignal = (sig: NodeJS.Signals) => { child?.kill(sig); release(); process.exit(sig === "SIGINT" ? 130 : 143); };
process.on("SIGINT", onSignal);
process.on("SIGTERM", onSignal);
process.on("exit", release);

if (!has("no-lock")) await acquire();

const resultsFile = `${tmpdir()}/prodlike-${runId}.results.json`;
const env = {
  ...process.env,
  E2E_RUN_ID: runId, E2E_TAG: `e2e-${runId}`, E2E_WORKERS: String(workers), E2E_GROUP: group ?? "", E2E_RESULTS_FILE: resultsFile,
  PORT_OFFSET: String(PORT_OFFSET),
  E2E_API_URL: urls.api, E2E_ADMIN_URL: urls.admin, E2E_PORTAL_URL: urls.portal, E2E_CRM_URL: urls.crm,
  E2E_OWNER_EMAIL: OWNER.email, E2E_OWNER_PASSWORD: OWNER.password,
};
console.log(`[run] ${tool} ${runId} workers=${workers} ports=${JSON.stringify(ports)}`);

const startedAt = Date.now();
child = Bun.spawn(command, { env, stdio: ["inherit", "inherit", "inherit"], cwd: process.cwd() });
const exitCode = await child.exited;
const endedAt = Date.now();
child = null;

const warnings: string[] = [];
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
let leftoversRec: RunRecord["leftovers"];
try { leftoversRec = await leftovers(runId); } catch (e) { leftoversRec = { error: msg(e), total: 0 }; warnings.push(`leftovers: ${msg(e)}`); }
let cleanupRec: RunRecord["cleanup"] = { ranSafetyNet: false };
if (leftoversRec.total > 0) cleanupRec = { ranSafetyNet: true, result: await cleanup(runId) };
let foreign: RunRecord["foreignMutations"];
try { foreign = await auditCheck(runId, startedAt, endedAt + 2000); } catch (e) { foreign = { count: 0, entries: [], error: msg(e) }; warnings.push(`audit: ${msg(e)}`); }

// noise flag: NOISE=1|0 overrides; else noise-log.jsonl touched within 90 s; --no-noise-flag records false
const noiseLog = `${dataDir}/noise-log.jsonl`;
const noise = process.env.NOISE ? process.env.NOISE === "1" : has("no-noise-flag") ? false : existsSync(noiseLog) && Date.now() - statSync(noiseLog).mtimeMs < 90_000;

let lane: LaneResults = { tests: [] };
if (existsSync(resultsFile)) {
  try { lane = JSON.parse(readFileSync(resultsFile, "utf8")); rmSync(resultsFile); } catch (e) { warnings.push(`results file unreadable: ${msg(e)}`); }
} else warnings.push("E2E_RESULTS_FILE missing: tests []");
const tests: TestResult[] = (lane.tests ?? []).map((t, i) => ({
  ...t,
  id: t.id,
  group: t.group ?? SUITE_GROUPS[t.id.split(/[^A-Za-z0-9]/)[0]] ?? "unknown",
  worker: t.worker ?? 0,
  shard: t.shard ?? shardIndex,
  durationMs: t.durationMs ?? t.end - t.start,
  attempts: t.attempts ?? 1,
}));
const record: RunRecord = {
  tool, runId, mode, purpose, workers, shards, shardIndex, group, noise, startedAt, endedAt, wallMs: endedAt - startedAt,
  criticalPathMs: Math.max(0, ...tests.map((t) => t.durationMs)),
  tests, llm: { ...emptyLlm(), ...lane.llm },
  cleanup: cleanupRec, leftovers: leftoversRec, foreignMutations: foreign, exitCode,
  ...(warnings.length ? { warnings } : {}),
};
if (mode === "ci") {
  const { GITHUB_SERVER_URL: s, GITHUB_REPOSITORY: r, GITHUB_RUN_ID: id } = process.env;
  record.ci = { runUrl: s && r && id ? `${s}/${r}/actions/runs/${id}` : null, jobMinutes: Math.ceil(record.wallMs / 60_000) };
}
const errs = validateRun(record);
if (errs.length) { console.error(`[run] record invalid: ${errs.join(", ")}`); record.warnings = [...(record.warnings ?? []), ...errs.map((e) => `invalid: ${e}`)]; }
const dir = `${dataDir}/runs/${tool}`;
mkdirSync(dir, { recursive: true });
const file = `${dir}/${runId}.json`;
writeFileSync(file, JSON.stringify(record, null, 2));
writeFileSync(file.replace(/\.json$/, ".svg"), renderGantt(record));
console.log(`[run] wrote ${file.replace(root + "/", "")} (+ .svg) wall=${record.wallMs}ms tests=${tests.length} leftovers=${leftoversRec.total} foreign=${foreign.count} noise=${noise} exit=${exitCode}`);
release();
process.exit(exitCode);
