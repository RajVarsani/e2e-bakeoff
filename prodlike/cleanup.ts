// bun prodlike/cleanup.ts <runId>: deletes everything tagged e2e-<runId> as the E2E owner via the normal API.
import { loginOwner, req, pool, type Letter, type Template, type TeamUser } from "./lib";

export async function cleanup(runId: string) {
  const tag = `e2e-${runId}`.toLowerCase();
  const res = { runId, tag, letters: 0, templates: 0, users: 0, errors: [] as string[] };
  let token: string;
  try { token = (await loginOwner()).token; } catch (e) { res.errors.push(`owner login: ${(e as Error).message}`); return res; }
  const del = async (path: string, kind: "letters" | "templates" | "users") => {
    const r = await req(token, "DELETE", path).catch((e) => ({ ok: false, status: 0, data: { error: String(e) } }));
    if (r.ok) res[kind]++; else res.errors.push(`DELETE ${path} -> ${r.status}`);
  };
  for (let round = 0; round < 20; round++) {
    const ls = await req<Letter[]>(token, "GET", `/letters?q=${encodeURIComponent(tag)}&limit=500`);
    if (!ls.ok) { res.errors.push(`GET letters -> ${ls.status}`); break; }
    const before = res.letters;
    await pool(ls.data.filter((l) => l.title.toLowerCase().includes(tag)), 8, (l) => del(`/letters/${l.id}`, "letters"));
    if (!ls.data.length || res.letters === before) break;
  }
  const ts = await req<Template[]>(token, "GET", "/templates");
  if (ts.ok) await pool(ts.data.filter((t) => t.name.toLowerCase().includes(tag)), 8, (t) => del(`/templates/${t.id}`, "templates"));
  else res.errors.push(`GET templates -> ${ts.status}`);
  const us = await req<TeamUser[]>(token, "GET", "/team");
  if (us.ok) await pool(us.data.filter((u) => u.email.toLowerCase().includes(tag)), 8, (u) => del(`/team/${u.id}`, "users"));
  else res.errors.push(`GET team -> ${us.status}`);
  return res;
}
if (import.meta.main) {
  const runId = process.argv[2];
  if (!runId) { console.error("usage: bun prodlike/cleanup.ts <runId>"); process.exit(2); }
  const r = await cleanup(runId);
  console.log(JSON.stringify(r));
}
