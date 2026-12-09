// bun prodlike/harness/gantt.ts <runfile.json> -> <runfile>.svg
import { readFileSync, writeFileSync } from "node:fs";
import type { RunRecord } from "./schema";

const PALETTE: Record<string, string> = { letters: "#3b82f6", crm: "#f59e0b", auth: "#10b981", settings: "#a855f7" };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderGantt(r: RunRecord): string {
  const W = 1200, L = 90, R = 20, T = 56, LANE = 34, B = 40;
  const workers = [...new Set(r.tests.map((t) => String(t.worker)))].sort((a, b) => (Number(a) - Number(b)) || a.localeCompare(b));
  if (!workers.length) workers.push("0");
  const span = Math.max(1000, r.wallMs, ...r.tests.map((t) => t.end - r.startedAt));
  const x = (ms: number) => L + (Math.max(0, ms) / span) * (W - L - R);
  const H = T + workers.length * LANE + B;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui,sans-serif" font-size="11">`);
  out.push(`<rect width="${W}" height="${H}" fill="#fff"/>`);
  out.push(`<text x="${L}" y="22" font-size="14" font-weight="600">${esc(`${r.tool} ${r.runId}  wall ${(r.wallMs / 1000).toFixed(1)}s  workers ${r.workers}  critical path ${(r.criticalPathMs / 1000).toFixed(1)}s`)}</text>`);
  let lx = L;
  for (const [g, c] of Object.entries(PALETTE)) {
    out.push(`<rect x="${lx}" y="32" width="10" height="10" fill="${c}"/><text x="${lx + 14}" y="41">${g}</text>`);
    lx += 90;
  }
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => (span / 1000) / s <= 14) ?? 600;
  for (let s = 0; s * 1000 <= span; s += step) {
    const px = x(s * 1000);
    out.push(`<line x1="${px}" y1="${T}" x2="${px}" y2="${T + workers.length * LANE}" stroke="#e5e7eb"/><text x="${px}" y="${T + workers.length * LANE + 16}" text-anchor="middle" fill="#555">${s}s</text>`);
  }
  workers.forEach((w, i) => out.push(`<text x="${L - 8}" y="${T + i * LANE + LANE / 2 + 4}" text-anchor="end" fill="#333">worker ${esc(w)}</text>`));
  for (const t of r.tests) {
    const lane = workers.indexOf(String(t.worker));
    const x0 = x(t.start - r.startedAt), w = Math.max(2, x(t.end - r.startedAt) - x0);
    const y = T + lane * LANE + 4;
    const fill = PALETTE[t.group] ?? "#9ca3af";
    const stroke = t.status === "failed" ? `stroke="#dc2626" stroke-width="2.5"` : t.status === "flaky" ? `stroke="#f97316" stroke-width="2" stroke-dasharray="3 2"` : "";
    out.push(`<g><title>${esc(`${t.id} ${t.status} ${(t.durationMs / 1000).toFixed(1)}s attempts ${t.attempts}${t.error ? " " + t.error : ""}`)}</title><rect x="${x0}" y="${y}" width="${w}" height="${LANE - 8}" rx="3" fill="${fill}" fill-opacity="${t.status === "skipped" ? 0.3 : 0.85}" ${stroke}/>`);
    out.push(`<text x="${w > 28 ? x0 + 4 : x0 + w + 3}" y="${y + (LANE - 8) / 2 + 4}" fill="${w > 28 ? "#fff" : "#222"}">${esc(t.id)}</text></g>`);
  }
  out.push(`</svg>`);
  return out.join("\n");
}
if (import.meta.main) {
  const f = process.argv[2];
  if (!f?.endsWith(".json")) { console.error("usage: bun prodlike/harness/gantt.ts <runfile.json>"); process.exit(2); }
  const svg = f.replace(/\.json$/, ".svg");
  writeFileSync(svg, renderGantt(JSON.parse(readFileSync(f, "utf8"))));
  console.log(svg);
}
