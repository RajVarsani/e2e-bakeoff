// Simulated real users at NOISE_RPS ops/s until SIGTERM/SIGINT. Only mutates its own "Noise ..." data.
import { appendFileSync } from "node:fs";
import { dataDir, ensureDataDir, login, req, sleep, OWNER, type Letter, type Template, type TeamUser, type User } from "./lib";

const RPS = Number(process.env.NOISE_RPS ?? 3);
const MAX_LETTERS = 40, MAX_TEMPLATES = 10, MAX_INFLIGHT = 24;
const PASS = "noise-pass-1";
const FIRMS = [
  { slug: "acme", name: "Acme Advisors", owner: { email: "owner@acme.example.test", password: "acme-owner-pass-1" } },
  { slug: "northwind", name: "Northwind Wealth", owner: { email: "owner@northwind.example.test", password: "northwind-owner-pass-1" } },
  { slug: "testfirm", name: "E2E Test Firm", owner: OWNER },
];
const WORDS = ["annual", "review", "fee", "report", "pension", "isa", "estate", "risk", "tax", "retire", "invest", "summary", "update", "meeting", "cashflow", "protect"];
const TOPICS = ["Annual review", "Fee schedule", "Pension reminder", "ISA allowance", "Risk profile", "Tax year end", "Cashflow forecast", "Investment update"];
const rnd = Math.random;
const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const hex = () => Math.floor(rnd() * 0xffffff).toString(16).padStart(6, "0");

class Actor {
  token: string | null = null;
  user: User | null = null;
  private pending: Promise<void> | null = null;
  constructor(public email: string, public role: "editor" | "portal", public app: "admin" | "portal") {}
  async login() {
    this.pending ??= login(this.email, PASS, this.app).then((r) => { this.token = r.token; this.user = r.user; }).finally(() => { this.pending = null; });
    await this.pending;
  }
  async call<T = any>(method: string, path: string, body?: unknown, count?: (name: string, status: number, expected?: boolean) => void, op = "") {
    if (!this.token) await this.login();
    let r = await req<T>(this.token, method, path, body);
    if (r.status === 401) { count?.(op, 401, true); await this.login(); r = await req<T>(this.token, method, path, body); }
    return r;
  }
}
type FirmCtx = { slug: string; editor: Actor; portals: Actor[]; portalIds: number[]; letters: number[]; templates: number[]; busy: Set<number> };

const stats = { ops: 0, ok: 0, e4xx: 0, e4xxExpected: 0, e5xx: 0, net: 0, byOp: {} as Record<string, number>, byStatus: {} as Record<string, number> };
const total = { ...stats, byOp: {} as Record<string, number>, byStatus: {} as Record<string, number> };
function record(op: string, status: number, expected = false) {
  for (const s of [stats, total]) {
    s.byStatus[status] = (s.byStatus[status] ?? 0) + 1;
    if (status === 0) s.net++;
    else if (status >= 500) s.e5xx++;
    else if (status >= 400) expected ? s.e4xxExpected++ : s.e4xx++;
    else s.ok++;
  }
}
const finish = (op: string, status: number, expected = false) => {
  for (const s of [stats, total]) { s.ops++; s.byOp[op] = (s.byOp[op] ?? 0) + 1; }
  record(op, status, expected);
};

async function setup(): Promise<FirmCtx[]> {
  const out: FirmCtx[] = [];
  for (const f of FIRMS) {
    const owner = await login(f.owner.email, f.owner.password, "admin");
    const mk = async (role: "editor" | "portal", n: number, app: "admin" | "portal") => {
      const email = `noise-${f.slug}-${role}-${n}@noise.example.test`;
      const r = await req<TeamUser>(owner.token, "POST", "/team", { name: `Noise ${role === "editor" ? "Editor" : "Portal"} ${f.slug} ${n}`, email, role, password: PASS });
      if (r.status !== 201 && r.status !== 409) throw new Error(`noise actor ${email}: ${r.status} ${JSON.stringify(r.data)}`);
      const a = new Actor(email, role, app);
      await a.login();
      return a;
    };
    const editor = await mk("editor", 1, "admin");
    const portals = [await mk("portal", 1, "portal"), await mk("portal", 2, "portal")];
    const ctx: FirmCtx = { slug: f.slug, editor, portals, portalIds: portals.map((p) => p.user!.id), letters: [], templates: [], busy: new Set() };
    // adopt own live data from a previous noise run, oldest first
    const ls = await editor.call<Letter[]>("GET", "/letters?q=Noise%20&limit=500");
    ctx.letters = ls.data.filter((l) => l.title.startsWith("Noise ") && l.createdBy === editor.user!.id).map((l) => l.id).reverse();
    const ts = await editor.call<Template[]>("GET", "/templates");
    ctx.templates = ts.data.filter((t) => t.name.startsWith("Noise ")).map((t) => t.id).reverse();
    out.push(ctx);
    console.log(`[noise] ${f.slug}: editor ${editor.email}, portals ${portals.map((p) => p.email).join(", ")}, adopted ${ctx.letters.length} letters ${ctx.templates.length} templates`);
  }
  return out;
}

function letterPayload(f: FirmCtx) {
  const x = rnd();
  const report = rnd() < 0.15;
  let body = "Hello,\n\nThis is a routine note about your plan.";
  if (x < 0.3) body = "Dear {{recipient.name}},\n\nHere is your periodic update.";
  else if (x < 0.38) body = "Dear client,\n\nReference {{client.unknown}} applies.";
  return { title: `Noise ${pick(TOPICS)} ${hex()}`, body, recipientId: pick(f.portalIds), kind: report ? "report" : "letter" };
}

const OPS: [string, number, (f: FirmCtx) => Promise<void>][] = [];
const op = (name: string, weight: number, fn: (f: FirmCtx) => Promise<void>) => OPS.push([name, weight, fn]);
const cnt = (name: string) => (o: string, s: number, e?: boolean) => record(name, s, e);
const own = (f: FirmCtx) => {
  const free = f.letters.filter((id) => !f.busy.has(id));
  return free.length ? pick(free) : null;
};
async function withLetter(f: FirmCtx, name: string, fn: (id: number) => Promise<{ status: number }>, expectedStatuses: number[] = []) {
  const id = own(f);
  if (id === null) return finish(name + ".skip", 200);
  f.busy.add(id);
  try { const r = await fn(id); finish(name, r.status, expectedStatuses.includes(r.status)); }
  finally { f.busy.delete(id); }
}

op("login_logout", 6, async (f) => {
  const a = pick([f.editor, ...f.portals]);
  const r = await a.call("POST", "/auth/logout", undefined, cnt("logout"), "logout");
  a.token = null;
  finish("logout", r.status, r.status === 401);
  await a.login();
  finish("login", 200);
});
op("list_letters", 20, async (f) => { const r = await f.editor.call("GET", "/letters?limit=50", undefined, cnt("list"), "list"); finish("list_letters", r.status); });
op("search_letters", 15, async (f) => {
  const w = pick(WORDS), s = rnd() * Math.max(1, w.length - 3) | 0;
  const r = await f.editor.call("GET", `/letters?q=${encodeURIComponent(w.slice(s, s + 3 + (rnd() * 3 | 0)))}&limit=50`);
  finish("search_letters", r.status);
});
op("inbox", 15, async (f) => { const r = await pick(f.portals).call("GET", "/inbox"); finish("inbox", r.status); });
op("open_letter", 10, async (f) => {
  const p = pick(f.portals);
  const list = await p.call<{ id: number }[]>("GET", "/inbox");
  if (!list.ok || !list.data.length) return finish("open_letter", list.status || 200);
  const r = await p.call("GET", `/inbox/${pick(list.data).id}`);
  finish("open_letter", r.status);
});
op("create_letter", 12, async (f) => {
  const r = await f.editor.call<Letter>("POST", "/letters", letterPayload(f));
  finish("create_letter", r.status);
  if (r.ok) f.letters.push(r.data.id);
  if (f.letters.length > MAX_LETTERS) {
    const old = f.letters.find((id) => !f.busy.has(id));
    if (old !== undefined) {
      f.letters.splice(f.letters.indexOf(old), 1);
      f.busy.add(old);
      try { const d = await f.editor.call("DELETE", `/letters/${old}`); finish("delete_letter", d.status); } finally { f.busy.delete(old); }
    }
  }
});
op("publish_letter", 8, (f) => withLetter(f, "publish_letter", (id) => f.editor.call("POST", `/letters/${id}/publish`), [409]));
op("edit_letter", 6, (f) => withLetter(f, "edit_letter", (id) => f.editor.call("PUT", `/letters/${id}`, { body: `Dear {{recipient.name}},\n\nRevised ${hex()}.` })));
op("delete_letter", 4, async (f) => {
  const id = own(f);
  if (id === null) return finish("delete_letter.skip", 200);
  f.letters.splice(f.letters.indexOf(id), 1);
  f.busy.add(id);
  try { const r = await f.editor.call("DELETE", `/letters/${id}`); finish("delete_letter", r.status); } finally { f.busy.delete(id); }
});
op("create_template", 2, async (f) => {
  const r = await f.editor.call<Template>("POST", "/templates", { name: `Noise ${pick(TOPICS)} template ${hex()}`, body: "Dear {{recipient.name}},\n\nPlaceholder text." });
  finish("create_template", r.status);
  if (r.ok) f.templates.push(r.data.id);
  if (f.templates.length > MAX_TEMPLATES) { const id = f.templates.shift()!; finish("delete_template", (await f.editor.call("DELETE", `/templates/${id}`)).status); }
});
op("delete_template", 2, async (f) => {
  const id = f.templates.shift();
  if (id === undefined) return finish("delete_template.skip", 200);
  finish("delete_template", (await f.editor.call("DELETE", `/templates/${id}`)).status);
});
const wsum = OPS.reduce((a, o) => a + o[1], 0);
const choose = () => { let x = rnd() * wsum; for (const o of OPS) if ((x -= o[1]) < 0) return o; return OPS[0]; };

const snapshot = (s: typeof stats, windowSec: number) => ({ ts: new Date().toISOString(), windowSec, rps: +(s.ops / windowSec).toFixed(2), ops: s.ops, ok: s.ok, "4xx": s.e4xx, "4xxExpected": s.e4xxExpected, "5xx": s.e5xx, network: s.net, byStatus: s.byStatus, byOp: s.byOp });
function reset() { stats.ops = stats.ok = stats.e4xx = stats.e4xxExpected = stats.e5xx = stats.net = 0; stats.byOp = {}; stats.byStatus = {}; }

ensureDataDir();
const LOG = `${dataDir}/noise-log.jsonl`;
const firms = await setup();
let running = true, inflight = 0, windowStart = Date.now();
const startedAt = Date.now();
appendFileSync(LOG, JSON.stringify({ ts: new Date().toISOString(), event: "start", rps: RPS }) + "\n");
console.log(`[noise] running at ${RPS} ops/s`);

const tick = setInterval(() => {
  const s = snapshot(stats, (Date.now() - windowStart) / 1000);
  console.log(`[noise] ${JSON.stringify(s)}`);
  appendFileSync(LOG, JSON.stringify(s) + "\n");
  reset(); windowStart = Date.now();
}, 30_000);

let done: () => void;
const stopped = new Promise<void>((r) => (done = r));
const shutdown = () => {
  if (!running) return;
  running = false;
  clearInterval(tick);
  const win = snapshot(stats, Math.max(1, (Date.now() - windowStart) / 1000));
  const all = snapshot(total, Math.max(1, (Date.now() - startedAt) / 1000));
  appendFileSync(LOG, JSON.stringify({ ...win, event: "final-window" }) + "\n" + JSON.stringify({ ...all, event: "final-total" }) + "\n");
  console.log(`[noise] FINAL ${JSON.stringify(all)}`);
  done();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

(async () => {
  while (running) {
    if (inflight < MAX_INFLIGHT) {
      const [name, , fn] = choose();
      const f = pick(firms);
      inflight++;
      fn(f).catch((e) => { finish(name + ".error", 0); console.error(`[noise] ${name} ${f.slug}: ${e?.message ?? e}`); }).finally(() => inflight--);
    }
    await sleep(1000 / RPS);
  }
})();
await stopped;
for (let i = 0; i < 50 && inflight > 0; i++) await sleep(100);
process.exit(0);
