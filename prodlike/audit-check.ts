// bun prodlike/audit-check.ts <runId> <sinceMs> <untilMs>: mutations by this run's actors on data outside its tag.
import { ops, OWNER } from "./lib";

export type AuditEntry = { id: number; ts: number; actor_id: number | null; actor_email: string; action: string; entity_type: string; entity_id: number | null; entity_label: string; firm_id: number | null; firm_name: string | null };

export async function auditCheck(runId: string, since: number, until: number) {
  const tag = `e2e-${runId}`.toLowerCase();
  const { entries } = await ops<{ entries: AuditEntry[] }>(`/ops/audit?since=${since}&until=${until}`);
  const foreign: AuditEntry[] = [], other: AuditEntry[] = [];
  for (const e of entries) {
    const actor = (e.actor_email ?? "").toLowerCase(), label = (e.entity_label ?? "").toLowerCase();
    if (!(actor.includes(tag) || actor === OWNER.email)) continue;
    if (["login", "login_failed", "logout"].includes(e.action) && label === actor) continue;
    if (label.includes(tag)) continue;
    // another run's tag: "e2e-" followed by anything except the bootstrap owner's own email
    if (/e2e-(?!owner@)[a-z0-9]/.test(label)) other.push(e); else foreign.push(e);
  }
  return { runId, count: foreign.length, entries: foreign, otherRunTagged: { count: other.length, entries: other } };
}
if (import.meta.main) {
  const [runId, since, until] = process.argv.slice(2);
  if (!runId || !since || !until) { console.error("usage: bun prodlike/audit-check.ts <runId> <sinceMs> <untilMs>"); process.exit(2); }
  console.log(JSON.stringify(await auditCheck(runId, Number(since), Number(until))));
}
