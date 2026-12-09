import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

// Deletes everything tagged e2e-<runId> via the normal API as the bootstrap owner.
export default function globalTeardown() {
  const runId = process.env.E2E_RUN_ID;
  if (!runId) return;
  const root = resolve(import.meta.dirname, "../..");
  try {
    const out = execFileSync("bun", ["prodlike/cleanup.ts", runId], { cwd: root, encoding: "utf8", timeout: 120_000 });
    console.log(`[teardown] ${out.trim()}`);
  } catch (e) {
    console.error(`[teardown] cleanup failed: ${(e as Error).message}`);
  }
}
