// bun prodlike/leftovers.ts <runId>: what still carries the run tag (needs OPS_TOKEN on the api).
import { ops } from "./lib";

export async function leftovers(runId: string) {
  const tag = `e2e-${runId}`.toLowerCase();
  const r = await ops<{ counts: Record<string, number> }>(`/ops/tagged?tag=${encodeURIComponent(tag)}`);
  return { runId, tag, counts: r.counts, total: Object.values(r.counts).reduce((a, b) => a + b, 0) };
}
if (import.meta.main) {
  const runId = process.argv[2];
  if (!runId) { console.error("usage: bun prodlike/leftovers.ts <runId>"); process.exit(2); }
  console.log(JSON.stringify(await leftovers(runId)));
}
