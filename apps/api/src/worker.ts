import { db } from "./db";

type Due = { id: number; body: string; version: number; force_fail: number; kind: string; recipient_id: number; created_by: number | null };

export function renderLetter(l: Due): { ok: true; body: string } | { ok: false; error: string } {
  const recipient = db.query("SELECT name FROM users WHERE id = ?").get(l.recipient_id) as { name: string } | null;
  const creator = l.created_by ? (db.query("SELECT signature FROM users WHERE id = ?").get(l.created_by) as { signature: string | null } | null) : null;
  let unknown: string | null = null;
  const merged = l.body.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (m, key: string) => {
    if (key === "recipient.name") return recipient?.name ?? "";
    unknown ??= m;
    return m;
  });
  if (unknown) return { ok: false, error: `Unknown merge field: ${unknown}` };
  let out = merged;
  if (creator?.signature) out += `\n\n${creator.signature}`;
  if (l.kind === "report") out = `Annual report for ${recipient?.name ?? ""}\n\n${out}`;
  return { ok: true, body: out };
}

// Finishes renders whose render_at has passed. FLAKY=1 fails ~10%; force_fail always fails.
setInterval(() => {
  const due = db.query("SELECT id, body, version, force_fail, kind, recipient_id, created_by FROM letters WHERE status = 'rendering' AND render_at <= ?").all(Date.now()) as Due[];
  for (const l of due) {
    const r = renderLetter(l);
    const forced = l.force_fail === 1 || (process.env.FLAKY === "1" && Math.random() < 0.1);
    if (!r.ok || forced)
      db.query("UPDATE letters SET status = 'failed', render_error = ?, updated_at = ? WHERE id = ?")
        .run(r.ok ? "Render failed" : r.error, Date.now(), l.id);
    else
      db.query("UPDATE letters SET status = 'ready', rendered_body = ?, rendered_version = ?, render_error = NULL, updated_at = ? WHERE id = ?")
        .run(r.body, l.version, Date.now(), l.id);
  }
}, 250);
