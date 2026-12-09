// bun prodlike/harness/summarize.ts -> data/prodlike/SUMMARY.json (+ table on stdout)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dataDir } from "../lib";
import type { RunRecord } from "./schema";

const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
const median = (a: number[]) => { if (!a.length) return null; const s = sorted(a), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const p95 = (a: number[]) => (a.length ? sorted(a)[Math.max(0, Math.ceil(a.length * 0.95) - 1)] : null);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

const runsDir = `${dataDir}/runs`;
const byTool: Record<string, RunRecord[]> = {};
if (existsSync(runsDir)) {
  for (const t of readdirSync(runsDir, { withFileTypes: true }).filter((e) => e.isDirectory())) {
    for (const f of readdirSync(`${runsDir}/${t.name}`).filter((n) => n.endsWith(".json"))) {
      try { (byTool[t.name] ??= []).push(JSON.parse(readFileSync(`${runsDir}/${t.name}/${f}`, "utf8"))); } catch (e) { console.error(`skip ${t.name}/${f}: ${e}`); }
    }
  }
}

const out: Record<string, any> = {};
for (const [tool, runs] of Object.entries(byTool)) {
  const timing = (w: number) => {
    const walls = runs.filter((r) => r.purpose === "timing" && r.mode === "local" && r.workers === w).map((r) => r.wallMs);
    return { n: walls.length, medianWallMs: median(walls), p95WallMs: p95(walls) };
  };
  const groupWall: Record<string, number | null> = {};
  for (const g of new Set(runs.filter((r) => r.purpose === "group" && r.group).map((r) => r.group!)))
    groupWall[g] = median(runs.filter((r) => r.purpose === "group" && r.group === g).map((r) => r.wallMs));
  const rel = runs.filter((r) => r.purpose === "reliability");
  const relTests = rel.flatMap((r) => r.tests);
  const flaky: Record<string, number> = {};
  for (const t of runs.flatMap((r) => r.tests)) if (t.status === "flaky") flaky[t.id] = (flaky[t.id] ?? 0) + 1;
  const ratios = runs.filter((r) => r.criticalPathMs > 0).map((r) => r.wallMs / r.criticalPathMs);
  const meta = existsSync(`${dataDir}/${tool}/meta.json`) ? JSON.parse(readFileSync(`${dataDir}/${tool}/meta.json`, "utf8")) : {};
  out[tool] = {
    runs: runs.length,
    timingLocalW1: timing(1), timingLocalW4: timing(4), timingLocalW8: timing(8),
    groupMedianWallMs: groupWall,
    medianCriticalPathMs: median(runs.map((r) => r.criticalPathMs).filter((x) => x > 0)),
    medianWallOverCritical: median(ratios),
    reliability: {
      runs: rel.length, tests: relTests.length, passed: relTests.filter((t) => t.status === "passed").length,
      testPassRate: relTests.length ? relTests.filter((t) => t.status === "passed").length / relTests.length : null,
      greenRuns: rel.filter((r) => r.exitCode === 0 && r.tests.every((t) => t.status === "passed" || t.status === "skipped")).length,
      greenRunRate: rel.length ? rel.filter((r) => r.exitCode === 0 && r.tests.every((t) => t.status === "passed" || t.status === "skipped")).length / rel.length : null,
    },
    flakyTests: flaky,
    interferenceFailures: runs.flatMap((r) => r.tests).filter((t) => t.failureCause === "interference").length,
    leftoversTotal: sum(runs.map((r) => r.leftovers?.total ?? 0)),
    foreignMutations: sum(runs.map((r) => r.foreignMutations?.count ?? 0)),
    medianUsdPerRun: median(runs.map((r) => r.llm?.usd ?? 0)),
    medianCiMinutes: median(runs.filter((r) => r.mode === "ci").map((r) => r.ci?.jobMinutes ?? 0)),
    meta,
  };
}
writeFileSync(`${dataDir}/SUMMARY.json`, JSON.stringify(out, null, 2));

const s = (ms: unknown) => (typeof ms === "number" ? `${(ms / 1000).toFixed(1)}s` : "-");
const pct = (x: unknown) => (typeof x === "number" ? `${(x * 100).toFixed(0)}%` : "-");
console.table(Object.entries(out).map(([tool, m]) => ({
  tool, runs: m.runs, "w1 med": s(m.timingLocalW1.medianWallMs), "w4 med": s(m.timingLocalW4.medianWallMs), "w8 med": s(m.timingLocalW8.medianWallMs),
  "crit med": s(m.medianCriticalPathMs), "wall/crit": m.medianWallOverCritical?.toFixed(2) ?? "-", "test pass": pct(m.reliability.testPassRate), "green runs": pct(m.reliability.greenRunRate),
  flaky: Object.keys(m.flakyTests).length, interf: m.interferenceFailures, leftovers: m.leftoversTotal, foreign: m.foreignMutations,
  "$ med": m.medianUsdPerRun?.toFixed(2) ?? "-", "CI min": m.medianCiMinutes ?? "-",
})));
