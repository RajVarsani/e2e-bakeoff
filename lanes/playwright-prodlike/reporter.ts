import { writeFileSync } from "node:fs";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

const STATUS = { expected: "passed", flaky: "flaky", unexpected: "failed", skipped: "skipped" } as const;
const strip = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");

// Writes {tests, llm} to $E2E_RESULTS_FILE for prodlike/harness/run.ts.
export default class HarnessReporter implements Reporter {
  private cases = new Map<TestCase, TestResult[]>();

  onTestEnd(test: TestCase, result: TestResult) {
    this.cases.set(test, [...(this.cases.get(test) ?? []), result]);
  }

  onEnd() {
    const file = process.env.E2E_RESULTS_FILE;
    if (!file) return;
    const tests = [...this.cases].map(([test, results]) => {
      const first = results[0], last = results[results.length - 1];
      const err = last.status === "passed" ? undefined : strip(last.error?.message ?? last.status).split("\n").slice(0, 3).join(" ").slice(0, 400);
      return {
        id: test.title.split(" ")[0],
        start: first.startTime.getTime(),
        end: last.startTime.getTime() + last.duration,
        status: STATUS[test.outcome()],
        worker: last.parallelIndex,
        attempts: results.length,
        ...(err ? { error: err } : {}),
      };
    });
    writeFileSync(file, JSON.stringify({ tests, llm: { calls: 0, inputTokens: 0, outputTokens: 0, cacheRead: 0, cacheWrite: 0, usd: 0 } }));
  }
}
