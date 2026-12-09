// Run-scoped service: checks the already-running prod stack before tests, and after the run
// deletes everything tagged with this run through the shared prodlike cleanup (normal API, as the E2E owner).
import { execFile } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineService } from 'e2e';
import { INTERNAL, RUN_DIR, RUN_ID } from './env.ts';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

export const prodRun = defineService({
  async *start({ signal }) {
    const r = await fetch(`${INTERNAL.api}/health`, { signal });
    if (!r.ok) throw new Error(`prod stack api unhealthy: ${r.status}`);
    yield { runId: RUN_ID };
    if (!RUN_ID || process.env.E2ECOM_SKIP_CLEANUP === '1') return;
    await new Promise<void>((resolve) => {
      execFile('bun', ['prodlike/cleanup.ts', RUN_ID], { cwd: repoRoot }, (err, stdout, stderr) => {
        process.stderr.write(`[e2ecom cleanup] ${err ? `failed: ${err.message} ${stderr}` : stdout.trim()}\n`);
        resolve();
      });
    });
  },
});
