// Converts e2e's report-1 document into the harness's $E2E_RESULTS_FILE.
// Per-test start/end come from the report's attempts (startedAt + durationMs). The report has no worker id,
// so the worker comes from the marks the `scope` fixture writes (worker slot per worker process).
import { existsSync, readFileSync } from 'node:fs';
import type { Reporter } from 'e2e';
import { RUN_DIR } from './env.ts';

// Sonnet-class prices from the lane brief, USD per token.
const PRICE = { in: 3 / 1e6, out: 15 / 1e6, cacheRead: 0.3 / 1e6, cacheWrite: 3.75 / 1e6 };

type Mark = { id: string; worker: number; pid: number; start: number; end: number };

export function toLaneResults(report: any, marksFile = `${RUN_DIR}/marks.jsonl`) {
  const marks: Mark[] = existsSync(marksFile)
    ? readFileSync(marksFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : [];
  const llm = { calls: 0, inputTokens: 0, outputTokens: 0, cacheRead: 0, cacheWrite: 0, usd: 0, toolEstimatedUsd: 0 };
  const tests: any[] = [];
  for (const r of report.run.results ?? []) {
    if (r.kind !== 'test' || r.selected === false || r.skip?.otherShard) continue;
    const id = String(r.titlePath.at(-1)).split(/\s/)[0];
    const atts = (r.attempts ?? []).filter((a: any) => a.startedAt);
    for (const a of r.attempts ?? []) for (const s of a.steps ?? []) {
      const m = s.model;
      if (!m) continue;
      llm.calls += m.calls ?? 0;
      llm.inputTokens += m.inputTokens ?? 0;
      llm.outputTokens += m.outputTokens ?? 0;
      llm.cacheRead += m.cacheReadTokens ?? 0;
      llm.cacheWrite += m.cacheWriteTokens ?? 0;
      llm.toolEstimatedUsd += m.estimatedCostUsd ?? 0;
    }
    if (!atts.length) { tests.push({ id, start: 0, end: 0, status: 'skipped', attempts: 0 }); continue; }
    const first = atts[0], last = atts.at(-1);
    const start = Date.parse(first.startedAt);
    const end = Date.parse(last.startedAt) + (last.durationMs ?? 0);
    const mine = marks.filter((m) => m.id === id && m.start >= start - 1000 && m.end <= end + 1000);
    const status = r.status === 'passed' ? 'passed' : r.status === 'flaky' ? 'flaky' : r.status === 'skipped' ? 'skipped' : 'failed';
    const err = [...atts].reverse().find((a: any) => a.error)?.error;
    tests.push({
      id, start, end, status, attempts: atts.length,
      worker: mine.at(-1)?.worker ?? 'unknown',
      ...(err && status !== 'passed' ? { error: `${err.code}: ${String(err.message).split('\n')[0]}`.slice(0, 500) } : {}),
      ...(err && status === 'failed' && err.category === 'infrastructure' ? { failureCause: 'infra' } : {}),
    });
  }
  // inputTokens from the AI SDK include cache reads and writes; bill only the uncached part at the input price.
  const fresh = Math.max(0, llm.inputTokens - llm.cacheRead - llm.cacheWrite);
  llm.usd = +(fresh * PRICE.in + llm.outputTokens * PRICE.out + llm.cacheRead * PRICE.cacheRead + llm.cacheWrite * PRICE.cacheWrite).toFixed(6);
  llm.toolEstimatedUsd = +llm.toolEstimatedUsd.toFixed(6);
  return { tests, llm };
}

/** Writes $E2E_RESULTS_FILE beside the report when the run ends. */
export function prodlikeResults(): Reporter {
  return {
    name: 'prodlike-results',
    reportFiles(run) {
      const out = process.env.E2E_RESULTS_FILE;
      if (!out) return [];
      return [{ path: out, content: JSON.stringify(toLaneResults(run.report), null, 2), label: 'Prodlike results' }];
    },
  };
}

// CLI: node support/results.ts <report.json> [marks.jsonl] > results.json
if (import.meta.url === `file://${process.argv[1]}`) {
  const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  process.stdout.write(JSON.stringify(toLaneResults(report, process.argv[3]), null, 2));
}
