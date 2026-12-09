export type Group = "letters" | "crm" | "auth" | "settings";
export const SUITE_GROUPS: Record<string, Group> = {
  L1: "letters", L2: "letters", L3: "letters", L4: "letters", L5: "letters", L6: "letters",
  C1: "crm", C2: "crm", C3: "crm",
  A1: "auth", A2: "auth", A3: "auth", A4: "auth", A5: "auth",
  S1: "settings", S2: "settings", S3: "settings", S4: "settings",
};
export const GROUPS: Group[] = ["letters", "crm", "auth", "settings"];

export type Purpose = "timing" | "group" | "reliability" | "upkeep" | "authoring" | "ci";
export const PURPOSES: Purpose[] = ["timing", "group", "reliability", "upkeep", "authoring", "ci"];
export type TestStatus = "passed" | "failed" | "flaky" | "skipped";
export type FailureCause = "interference" | "real" | "infra" | null;

export type TestResult = {
  id: string; group: string; worker: number | string; shard: number | null; start: number; end: number; durationMs: number;
  status: TestStatus; attempts: number; error?: string; failureCause?: FailureCause;
};
export type Llm = { calls: number; inputTokens: number; outputTokens: number; cacheRead: number; cacheWrite: number; usd: number };
export const emptyLlm = (): Llm => ({ calls: 0, inputTokens: 0, outputTokens: 0, cacheRead: 0, cacheWrite: 0, usd: 0 });

// what a lane writes to $E2E_RESULTS_FILE
export type LaneTest = Pick<TestResult, "id" | "start" | "end" | "status"> & Partial<Omit<TestResult, "id" | "start" | "end" | "status">>;
export type LaneResults = { tests: LaneTest[]; llm?: Partial<Llm> };

export type RunRecord = {
  tool: string; runId: string; mode: "local" | "ci"; purpose: Purpose; workers: number; shards: number; shardIndex: number | null;
  group: string | null; noise: boolean; startedAt: number; endedAt: number; wallMs: number; criticalPathMs: number;
  tests: TestResult[]; llm: Llm;
  cleanup: { ranSafetyNet: boolean; result?: unknown };
  leftovers: { runId: string; tag: string; counts: Record<string, number>; total: number } | { error: string; total: 0 };
  foreignMutations: { count: number; entries: unknown[]; otherRunTagged?: { count: number; entries: unknown[] }; error?: string };
  exitCode: number;
  ci?: { runUrl: string | null; jobMinutes: number };
  warnings?: string[];
};

const STATUSES = ["passed", "failed", "flaky", "skipped"];
const isNum = (v: unknown) => typeof v === "number" && Number.isFinite(v);
export function validateRun(r: any): string[] {
  const e: string[] = [];
  const need = (c: boolean, m: string) => { if (!c) e.push(m); };
  need(typeof r?.tool === "string" && !!r.tool, "tool");
  need(typeof r?.runId === "string" && !!r.runId, "runId");
  need(["local", "ci"].includes(r?.mode), "mode");
  need(PURPOSES.includes(r?.purpose), "purpose");
  for (const k of ["workers", "shards", "startedAt", "endedAt", "wallMs", "criticalPathMs", "exitCode"]) need(isNum(r?.[k]), k);
  need(r?.shardIndex === null || isNum(r?.shardIndex), "shardIndex");
  need(r?.group === null || typeof r?.group === "string", "group");
  need(typeof r?.noise === "boolean", "noise");
  need(Array.isArray(r?.tests), "tests");
  for (const [i, t] of (Array.isArray(r?.tests) ? r.tests : []).entries()) {
    need(typeof t.id === "string", `tests[${i}].id`);
    need(typeof t.group === "string", `tests[${i}].group`);
    need(isNum(t.start) && isNum(t.end) && isNum(t.durationMs), `tests[${i}] times`);
    need(STATUSES.includes(t.status), `tests[${i}].status`);
    need(isNum(t.attempts), `tests[${i}].attempts`);
    need(t.failureCause === undefined || t.failureCause === null || ["interference", "real", "infra"].includes(t.failureCause), `tests[${i}].failureCause`);
  }
  for (const k of ["calls", "inputTokens", "outputTokens", "cacheRead", "cacheWrite", "usd"]) need(isNum(r?.llm?.[k]), `llm.${k}`);
  need(typeof r?.cleanup?.ranSafetyNet === "boolean", "cleanup.ranSafetyNet");
  need(isNum(r?.leftovers?.total), "leftovers.total");
  need(isNum(r?.foreignMutations?.count) && Array.isArray(r?.foreignMutations?.entries), "foreignMutations");
  if (r?.mode === "ci") need(typeof r?.ci === "object" && r.ci !== null, "ci");
  return e;
}
