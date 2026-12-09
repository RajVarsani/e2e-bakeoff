// bun lanes/agentic-prodlike/run.ts [--workers N] [--group G] [--only L1,L2] [--retries R]
// Queue of the 18 tests, N parallel workers; each worker owns one browser + Stagehand agent and its per-worker users.
import { mkdirSync, writeFileSync } from "node:fs";
import { cleanup } from "../../prodlike/cleanup";
import { Agent, MODEL, RUN_ID, TAG, usd, workerUsers, zeroUsage, type Usage } from "./lib";
import { tests, type Test } from "./tests";

const argv = process.argv.slice(2);
const opt = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
const workers = Number(opt("workers") ?? process.env.E2E_WORKERS ?? 1);
const group = opt("group") ?? (process.env.E2E_GROUP || undefined);
const only = (opt("only") ?? process.env.ONLY ?? "").split(",").filter(Boolean);
const retries = Number(opt("retries") ?? process.env.RETRIES ?? 1);

// Longest-first: rough durations from dev runs, so the long pole (L6) never starts last.
const ORDER = ["L6", "S4", "L2", "L3", "C1", "A2", "L4", "S2", "C2", "S3", "L5", "A3", "C3", "L1", "S1", "A4", "A1", "A5"];
const queue: Test[] = tests
  .filter((t) => (!group || t.group === group) && (!only.length || only.includes(t.id)))
  .sort((x, y) => ORDER.indexOf(x.id) - ORDER.indexOf(y.id));

type Out = { id: string; start: number; end: number; status: "passed" | "failed" | "flaky"; worker: number; attempts: number; error?: string; failureCause?: "infra" | null; llm: Usage & { usd: number } };
const results: Out[] = [];
const SHOTS = `${import.meta.dir}/../../data/prodlike/agentic/failures`;
const total = zeroUsage();
const add = (into: Usage, u: Usage) => { for (const k of Object.keys(into) as (keyof Usage)[]) into[k] += u[k]; };
const diff = (a: Usage, b: Usage): Usage => ({ calls: a.calls - b.calls, in: a.in - b.in, out: a.out - b.out, cached: a.cached - b.cached, rateLimited: a.rateLimited - b.rateLimited });
const INFRA = /\b(429|529)\b|rate.?limit|overloaded|ECONNRESET|socket hang up|Target closed|CDP|browser has disconnected|APICallError|timed out after/i;

console.log(`[agentic] run ${RUN_ID} model ${MODEL} workers ${workers} tests ${queue.map((t) => t.id).join(",")} retries ${retries}`);
const t0 = Date.now();
let next = 0;
await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, async (_, i) => {
  const n = i + 1;
  const users = await workerUsers(n);
  let agent = await Agent.open(`w${n}`);
  try {
    while (next < queue.length) {
      const test = queue[next++];
      const start = Date.now(), u0 = { ...agent.usage };
      let attempts = 0, error: string | undefined, passed = false;
      while (attempts <= retries && !passed) {
        attempts++;
        const sfx = attempts > 1 ? `r${attempts}` : "";
        agent.log = [];
        try {
          await test.run({ a: agent, u: users, id: test.id, t: (s) => `${TAG}-${test.id}${sfx}-${s}`, k: (s) => `${test.id}${sfx}-${s}`.toLowerCase() });
          passed = true;
        } catch (e) {
          error = String((e as Error)?.message ?? e).slice(0, 600);
          mkdirSync(SHOTS, { recursive: true });
          await agent.screenshot(`${SHOTS}/${RUN_ID}-${test.id}-a${attempts}.png`);
          console.log(`[w${n}] ${test.id} attempt ${attempts} FAILED: ${error}\n  ${agent.log.slice(-6).join("\n  ")}`);
          if (/Target closed|browser has disconnected|CDP/i.test(error)) { // fresh browser for the retry
            const used = agent.usage; await agent.close(); agent = await Agent.open(`w${n}`); agent.usage = used;
          }
        }
      }
      const u = diff(agent.usage, u0);
      const status = passed ? (attempts > 1 ? "flaky" : "passed") : "failed";
      results.push({ id: test.id, start, end: Date.now(), status, worker: n, attempts, ...(error && !passed || status === "flaky" ? { error } : {}),
        ...(passed ? {} : { failureCause: INFRA.test(error ?? "") ? "infra" : null }), llm: { ...u, usd: +usd(u).toFixed(4) } });
      console.log(`[w${n}] ${test.id} ${status.toUpperCase()} ${((Date.now() - start) / 1000).toFixed(1)}s calls=${u.calls} $${usd(u).toFixed(3)}${u.rateLimited ? ` 429s=${u.rateLimited}` : ""}`);
    }
  } finally {
    add(total, agent.usage);
    await agent.close();
  }
}));

const wall = Date.now() - t0;
const c = await cleanup(RUN_ID);
console.log(`[agentic] cleanup ${JSON.stringify(c)}`);
const llm = { calls: total.calls, inputTokens: total.in - total.cached, outputTokens: total.out, cacheRead: total.cached, cacheWrite: 0, usd: +usd(total).toFixed(4), rateLimited: total.rateLimited, model: MODEL };
const out = { tests: results, llm, retries, scheduling: "longest-first" };
if (process.env.E2E_RESULTS_FILE) writeFileSync(process.env.E2E_RESULTS_FILE, JSON.stringify(out));
const pass = results.filter((r) => r.status !== "failed").length;
console.log(`[agentic] SUMMARY ${pass}/${results.length} (flaky ${results.filter((r) => r.status === "flaky").length}) wall ${(wall / 1000).toFixed(0)}s calls ${total.calls} in ${total.in} out ${total.out} cached ${total.cached} 429s ${total.rateLimited} $${usd(total).toFixed(3)}`);
process.exit(pass === results.length ? 0 : 1);
