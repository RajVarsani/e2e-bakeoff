import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { db, hash, wipeAndSeed } from "./db";
import "./worker";
import { ports, urls, internal } from "../../../ports";

const PORT = ports.api;
const TEST_MODE = process.env.TEST_MODE === "1";
const OPS_TOKEN = process.env.OPS_TOKEN ?? "";
const CRM_INTERNAL = internal.crm;
const CLIENT_ID = process.env.CRM_CLIENT_ID ?? "portal-app";
const CLIENT_SECRET = process.env.CRM_CLIENT_SECRET ?? "portal-secret";
const envMs = (k: string, d: number) => (process.env[k] ? Number(process.env[k]) : d);
const DELAYS = {
  letter: [envMs("LETTER_RENDER_MIN_MS", 2000), envMs("LETTER_RENDER_MAX_MS", 6000)],
  report: [envMs("REPORT_RENDER_MIN_MS", 25000), envMs("REPORT_RENDER_MAX_MS", 35000)],
} as const;

const ROLES = ["owner", "editor", "viewer", "portal"] as const;
type Role = (typeof ROLES)[number];
type User = { id: number; email: string; name: string; role: Role; firm_id: number; firm_name: string };
type Env = { Variables: { user: User } };
type Letter = {
  id: number; title: string; body: string; recipient_id: number | null; published: number;
  status: string; version: number; rendered_body: string | null; rendered_version: number | null;
  force_fail: number; updated_at: number; firm_id: number; kind: string; created_by: number | null; render_error: string | null;
};
type LetterRow = Letter & { recipient_name: string | null; recipient_email: string | null };

const app = new Hono<Env>();
app.use("*", cors({
  origin: [urls.admin, urls.portal, urls.crm],
  allowHeaders: ["Authorization", "Content-Type"],
  allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
}));

const userView = (u: { id: number; email: string; name: string; role: string; firm_id: number; firm_name?: string }) =>
  ({ id: u.id, email: u.email, name: u.name, role: u.role, firmId: u.firm_id, firmName: u.firm_name });

function audit(actor: { id: number | null; email: string; firm_id: number | null }, action: string, entityType: string, entityId: number | null, label: string) {
  db.query("INSERT INTO audit (ts, actor_id, actor_email, action, entity_type, entity_id, entity_label, firm_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(Date.now(), actor.id, actor.email, action, entityType, entityId, label, actor.firm_id);
}
const act = (c: Context<Env>, action: string, type: string, id: number | null, label: string) => audit(c.get("user"), action, type, id, label);

const LETTER_SELECT = `SELECT l.*, u.name AS recipient_name, u.email AS recipient_email FROM letters l LEFT JOIN users u ON u.id = l.recipient_id`;
const fresh = (id: number) => db.query("SELECT * FROM letters WHERE id = ?").get(id) as Letter | null;
const firmLetter = (id: number, firmId: number) =>
  db.query(`${LETTER_SELECT} WHERE l.id = ? AND l.firm_id = ?`).get(id, firmId) as LetterRow | null;
const adminView = (l: LetterRow | Letter) => ({
  id: l.id, title: l.title, body: l.body, kind: l.kind ?? "letter", recipientId: l.recipient_id,
  recipientName: (l as LetterRow).recipient_name ?? null, recipientEmail: (l as LetterRow).recipient_email ?? null,
  published: !!l.published, status: l.status, renderError: l.render_error ?? null, version: l.version,
  createdBy: l.created_by ?? null, updatedAt: l.updated_at,
});
const viewById = (id: number) => adminView(db.query(`${LETTER_SELECT} WHERE l.id = ?`).get(id) as LetterRow);

async function auth(c: Context<Env>, next: () => Promise<void>) {
  const token = c.req.header("Authorization")?.replace(/^Bearer /, "");
  const user = token
    ? (db.query(`SELECT u.id, u.email, u.name, u.role, u.firm_id, f.name AS firm_name FROM sessions s JOIN users u ON u.id = s.user_id
        LEFT JOIN firms f ON f.id = u.firm_id WHERE s.token = ? AND COALESCE(u.disabled, 0) = 0`).get(token) as User | null)
    : null;
  if (!user) return c.json({ error: "unauthorized" }, 401);
  c.set("user", user);
  await next();
}
// owner/editor/viewer; viewer is GET-only
async function adminSide(c: Context<Env>, next: () => Promise<void>) {
  const role = c.get("user").role;
  if (role === "portal") return c.json({ error: "forbidden" }, 403);
  if (role === "viewer" && c.req.method !== "GET") return c.json({ error: "Read-only access" }, 403);
  await next();
}
async function ownerOnly(c: Context<Env>, next: () => Promise<void>) {
  if (c.get("user").role !== "owner") return c.json({ error: "forbidden" }, 403);
  await next();
}
const body = (c: Context) => c.req.json().catch(() => ({})) as Promise<Record<string, unknown>>;
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

app.get("/health", (c) => c.json({ ok: true }));

// auth
app.post("/auth/login", async (c) => {
  const b = await body(c);
  const email = str(b.email).trim().toLowerCase();
  const row = db.query("SELECT id, email, name, role, password, disabled, firm_id FROM users WHERE lower(email) = ?").get(email) as
    (User & { password: string; disabled: number }) | null;
  if (!row || row.password !== hash(str(b.password))) {
    audit({ id: null, email, firm_id: null }, "login_failed", "user", null, email);
    return c.json({ error: "Invalid email or password" }, 401);
  }
  if (row.disabled) return c.json({ error: "Account disabled" }, 403);
  if (b.app === "admin" && row.role === "portal") return c.json({ error: "This account cannot access admin" }, 403);
  if (b.app === "portal" && row.role !== "portal") return c.json({ error: "This account cannot access the portal" }, 403);
  const token = crypto.randomUUID();
  db.query("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(token, row.id);
  audit(row, "login", "user", row.id, row.email);
  const firm = db.query("SELECT name FROM firms WHERE id = ?").get(row.firm_id) as { name: string } | null;
  return c.json({ token, user: userView({ ...row, firm_name: firm?.name }) });
});
app.get("/auth/me", auth, (c) => c.json({ user: userView(c.get("user")) }));
app.post("/auth/logout", auth, (c) => {
  db.query("DELETE FROM sessions WHERE token = ?").run(c.req.header("Authorization")!.replace(/^Bearer /, ""));
  const u = c.get("user");
  act(c, "logout", "user", u.id, u.email);
  return c.json({ ok: true });
});

// settings (own)
app.get("/me/settings", auth, adminSide, (c) => {
  const r = db.query("SELECT name, signature FROM users WHERE id = ?").get(c.get("user").id) as { name: string; signature: string | null };
  return c.json({ displayName: r.name, signature: r.signature ?? "" });
});
app.put("/me/settings", auth, adminSide, async (c) => {
  const u = c.get("user");
  const b = await body(c);
  const cur = db.query("SELECT name, signature FROM users WHERE id = ?").get(u.id) as { name: string; signature: string | null };
  const displayName = b.displayName === undefined ? cur.name : str(b.displayName).trim();
  if (!displayName) return c.json({ error: "Display name is required" }, 400);
  const signature = b.signature === undefined ? cur.signature ?? "" : str(b.signature);
  db.query("UPDATE users SET name = ?, signature = ? WHERE id = ?").run(displayName, signature, u.id);
  act(c, "settings.update", "user", u.id, u.email);
  return c.json({ displayName, signature });
});

// recipients: enabled portal users of the caller's firm
app.get("/users", auth, adminSide, (c) =>
  c.json(db.query("SELECT id, email, name FROM users WHERE role = 'portal' AND COALESCE(disabled, 0) = 0 AND firm_id = ? ORDER BY id").all(c.get("user").firm_id)));

// team (owner only)
const teamView = (u: { id: number; email: string; name: string; role: string; disabled: number }) =>
  ({ id: u.id, name: u.name, email: u.email, role: u.role, disabled: !!u.disabled, status: u.disabled ? "disabled" : "active" });
const firmUser = (id: number, firmId: number) =>
  db.query("SELECT id, email, name, role, disabled FROM users WHERE id = ? AND firm_id = ?").get(id, firmId) as
    { id: number; email: string; name: string; role: string; disabled: number } | null;

app.get("/team", auth, ownerOnly, (c) =>
  c.json((db.query("SELECT id, email, name, role, disabled FROM users WHERE firm_id = ? ORDER BY id").all(c.get("user").firm_id) as Parameters<typeof teamView>[0][]).map(teamView)));
app.post("/team", auth, ownerOnly, async (c) => {
  const b = await body(c);
  const name = str(b.name).trim(), email = str(b.email).trim().toLowerCase(), role = str(b.role), password = str(b.password);
  if (!name || !email || !password) return c.json({ error: "name, email, role and password are required" }, 400);
  if (!ROLES.includes(role as Role)) return c.json({ error: "role must be one of owner, editor, viewer, portal" }, 400);
  if (db.query("SELECT 1 FROM users WHERE lower(email) = ?").get(email)) return c.json({ error: "Email already in use" }, 409);
  const r = db.query("INSERT INTO users (email, name, password, role, firm_id, disabled, signature) VALUES (?, ?, ?, ?, ?, 0, '')")
    .run(email, name, hash(password), role, c.get("user").firm_id);
  const id = Number(r.lastInsertRowid);
  act(c, "user.create", "user", id, email);
  return c.json(teamView(firmUser(id, c.get("user").firm_id)!), 201);
});
app.put("/team/:id", auth, ownerOnly, async (c) => {
  const me = c.get("user");
  const target = firmUser(Number(c.req.param("id")), me.firm_id);
  if (!target) return c.json({ error: "not found" }, 404);
  const b = await body(c);
  if (b.role !== undefined && !ROLES.includes(b.role as Role)) return c.json({ error: "role must be one of owner, editor, viewer, portal" }, 400);
  if (target.id === me.id && (b.disabled === true || (b.role !== undefined && b.role !== "owner")))
    return c.json({ error: "You cannot disable or demote yourself" }, 400);
  const disabled = b.disabled === undefined ? target.disabled : b.disabled ? 1 : 0;
  const role = b.role === undefined ? target.role : str(b.role);
  db.query("UPDATE users SET disabled = ?, role = ? WHERE id = ?").run(disabled, role, target.id);
  if (disabled) db.query("DELETE FROM sessions WHERE user_id = ?").run(target.id);
  act(c, "user.update", "user", target.id, target.email);
  return c.json(teamView(firmUser(target.id, me.firm_id)!));
});
app.delete("/team/:id", auth, ownerOnly, (c) => {
  const me = c.get("user");
  const target = firmUser(Number(c.req.param("id")), me.firm_id);
  if (!target) return c.json({ error: "not found" }, 404);
  if (target.id === me.id) return c.json({ error: "You cannot delete yourself" }, 400);
  db.transaction(() => {
    db.query("DELETE FROM sessions WHERE user_id = ?").run(target.id);
    db.query("DELETE FROM crm_connections WHERE user_id = ?").run(target.id);
    db.query("DELETE FROM crm_clients WHERE user_id = ?").run(target.id);
    db.query("DELETE FROM letters WHERE recipient_id = ?").run(target.id);
    db.query("DELETE FROM users WHERE id = ?").run(target.id);
  })();
  act(c, "user.delete", "user", target.id, target.email);
  return c.json({ ok: true });
});

// letters (firm-scoped)
app.get("/letters", auth, adminSide, (c) => {
  const q = c.req.query("q") ?? "";
  const limit = Math.min(Math.max(Number(c.req.query("limit") ?? 50) || 50, 1), 500);
  const rows = db.query(`${LETTER_SELECT} WHERE l.firm_id = ? AND (? = '' OR instr(lower(l.title), lower(?)) > 0) ORDER BY l.id DESC LIMIT ?`)
    .all(c.get("user").firm_id, q, q, limit) as LetterRow[];
  return c.json(rows.map(adminView));
});
app.get("/letters/:id", auth, adminSide, (c) => {
  const l = firmLetter(Number(c.req.param("id")), c.get("user").firm_id);
  return l ? c.json(adminView(l)) : c.json({ error: "not found" }, 404);
});
const validRecipient = (id: number, firmId: number) =>
  !!db.query("SELECT 1 FROM users WHERE id = ? AND firm_id = ? AND role = 'portal' AND COALESCE(disabled, 0) = 0").get(id, firmId);
app.post("/letters", auth, adminSide, async (c) => {
  const u = c.get("user");
  const b = await body(c);
  const title = str(b.title), text = str(b.body), recipientId = Number(b.recipientId), kind = b.kind === "report" ? "report" : "letter";
  if (!title || !text || !recipientId) return c.json({ error: "title, body and recipientId are required" }, 400);
  if (!validRecipient(recipientId, u.firm_id)) return c.json({ error: "Unknown recipient" }, 400);
  const r = db.query("INSERT INTO letters (title, body, recipient_id, updated_at, firm_id, kind, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(title, text, recipientId, Date.now(), u.firm_id, kind, u.id);
  const id = Number(r.lastInsertRowid);
  act(c, "letter.create", "letter", id, title);
  return c.json(viewById(id), 201);
});

function startRender(id: number, forceFail: boolean) {
  const kind = (fresh(id)?.kind ?? "letter") === "report" ? "report" : "letter";
  const [min, max] = DELAYS[kind];
  const delay = min + Math.random() * Math.max(0, max - min);
  db.query("UPDATE letters SET status = 'rendering', render_error = NULL, render_at = ?, force_fail = ?, updated_at = ? WHERE id = ?")
    .run(Date.now() + delay, forceFail ? 1 : 0, Date.now(), id);
}
// forceFail=1 query hook only works when TEST_MODE=1
const wantsFail = (c: Context) => TEST_MODE && c.req.query("forceFail") === "1";

app.put("/letters/:id", auth, adminSide, async (c) => {
  const u = c.get("user");
  const id = Number(c.req.param("id"));
  const l = firmLetter(id, u.firm_id);
  if (!l) return c.json({ error: "not found" }, 404);
  const b = await body(c);
  const recipientId = b.recipientId === undefined ? l.recipient_id : Number(b.recipientId);
  if (recipientId !== l.recipient_id && !validRecipient(Number(recipientId), u.firm_id)) return c.json({ error: "Unknown recipient" }, 400);
  const title = b.title === undefined ? l.title : str(b.title);
  const kind = b.kind === undefined ? l.kind : b.kind === "report" ? "report" : "letter";
  db.query("UPDATE letters SET title = ?, body = ?, recipient_id = ?, kind = ?, version = version + 1, updated_at = ? WHERE id = ?")
    .run(title, b.body === undefined ? l.body : str(b.body), recipientId, kind, Date.now(), id);
  if (l.published) startRender(id, wantsFail(c));
  act(c, "letter.update", "letter", id, title);
  return c.json(viewById(id));
});
app.post("/letters/:id/publish", auth, adminSide, (c) => {
  const id = Number(c.req.param("id"));
  const l = firmLetter(id, c.get("user").firm_id);
  if (!l) return c.json({ error: "not found" }, 404);
  if (l.status === "rendering") return c.json({ error: "already rendering" }, 409);
  db.query("UPDATE letters SET published = 1 WHERE id = ?").run(id);
  startRender(id, wantsFail(c));
  act(c, "letter.publish", "letter", id, l.title);
  return c.json(viewById(id));
});
app.delete("/letters/:id", auth, adminSide, (c) => {
  const id = Number(c.req.param("id"));
  const l = firmLetter(id, c.get("user").firm_id);
  if (!l) return c.json({ error: "not found" }, 404);
  db.query("DELETE FROM letters WHERE id = ?").run(id);
  act(c, "letter.delete", "letter", id, l.title);
  return c.json({ ok: true });
});

// templates (firm-scoped)
type Template = { id: number; firm_id: number; name: string; body: string; updated_at: number };
const tplView = (t: Template) => ({ id: t.id, name: t.name, body: t.body, updatedAt: t.updated_at });
const firmTpl = (id: number, firmId: number) => db.query("SELECT * FROM templates WHERE id = ? AND firm_id = ?").get(id, firmId) as Template | null;
app.get("/templates", auth, adminSide, (c) =>
  c.json((db.query("SELECT * FROM templates WHERE firm_id = ? ORDER BY id DESC").all(c.get("user").firm_id) as Template[]).map(tplView)));
app.get("/templates/:id", auth, adminSide, (c) => {
  const t = firmTpl(Number(c.req.param("id")), c.get("user").firm_id);
  return t ? c.json(tplView(t)) : c.json({ error: "not found" }, 404);
});
app.post("/templates", auth, adminSide, async (c) => {
  const u = c.get("user");
  const b = await body(c);
  const name = str(b.name).trim(), text = str(b.body);
  if (!name || !text) return c.json({ error: "name and body are required" }, 400);
  const r = db.query("INSERT INTO templates (firm_id, name, body, created_by, updated_at) VALUES (?, ?, ?, ?, ?)").run(u.firm_id, name, text, u.id, Date.now());
  const id = Number(r.lastInsertRowid);
  act(c, "template.create", "template", id, name);
  return c.json(tplView(firmTpl(id, u.firm_id)!), 201);
});
app.put("/templates/:id", auth, adminSide, async (c) => {
  const u = c.get("user");
  const t = firmTpl(Number(c.req.param("id")), u.firm_id);
  if (!t) return c.json({ error: "not found" }, 404);
  const b = await body(c);
  const name = b.name === undefined ? t.name : str(b.name).trim();
  const text = b.body === undefined ? t.body : str(b.body);
  if (!name || !text) return c.json({ error: "name and body are required" }, 400);
  db.query("UPDATE templates SET name = ?, body = ?, updated_at = ? WHERE id = ?").run(name, text, Date.now(), t.id);
  act(c, "template.update", "template", t.id, name);
  return c.json(tplView(firmTpl(t.id, u.firm_id)!));
});
app.delete("/templates/:id", auth, adminSide, (c) => {
  const t = firmTpl(Number(c.req.param("id")), c.get("user").firm_id);
  if (!t) return c.json({ error: "not found" }, 404);
  db.query("DELETE FROM templates WHERE id = ?").run(t.id);
  act(c, "template.delete", "template", t.id, t.name);
  return c.json({ ok: true });
});

// portal inbox: only the caller's own published letters
const inboxItem = (l: Letter) => ({
  id: l.id, title: l.title, kind: l.kind ?? "letter", status: l.status, updatedAt: l.updated_at,
  content: l.status === "ready" ? l.rendered_body : null,
});
app.get("/inbox", auth, (c) => {
  const u = c.get("user");
  return c.json((db.query("SELECT * FROM letters WHERE published = 1 AND recipient_id = ? ORDER BY id DESC").all(u.id) as Letter[]).map(inboxItem));
});
app.get("/inbox/:id", auth, (c) => {
  const u = c.get("user");
  const l = db.query("SELECT * FROM letters WHERE id = ? AND published = 1 AND recipient_id = ?").get(Number(c.req.param("id")), u.id) as Letter | null;
  return l ? c.json(inboxItem(l)) : c.json({ error: "not found" }, 404);
});

// CRM connection
app.get("/crm/connection", auth, (c) => {
  const u = c.get("user");
  const conn = db.query("SELECT connected_at FROM crm_connections WHERE user_id = ?").get(u.id) as { connected_at: number } | null;
  const clients = db.query("SELECT external_id AS id, name, email FROM crm_clients WHERE user_id = ? ORDER BY id").all(u.id);
  return c.json({ connected: !!conn, connectedAt: conn?.connected_at ?? null, clients });
});
app.post("/crm/connect", auth, async (c) => {
  const u = c.get("user");
  const { code, redirectUri } = await body(c);
  const tok = await fetch(`${CRM_INTERNAL}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
  });
  if (!tok.ok) return c.json({ error: "token exchange failed" }, 400);
  const { access_token } = (await tok.json()) as { access_token: string };
  const res = await fetch(`${CRM_INTERNAL}/api/clients`, { headers: { Authorization: `Bearer ${access_token}` } });
  if (!res.ok) return c.json({ error: "client import failed" }, 502);
  const clients = (await res.json()) as { id: string; name: string; email: string }[];
  db.transaction(() => {
    db.query("INSERT OR REPLACE INTO crm_connections (user_id, access_token, connected_at) VALUES (?, ?, ?)").run(u.id, access_token, Date.now());
    db.query("DELETE FROM crm_clients WHERE user_id = ?").run(u.id);
    const ins = db.prepare("INSERT INTO crm_clients (user_id, external_id, name, email) VALUES (?, ?, ?, ?)");
    for (const cl of clients) ins.run(u.id, cl.id, cl.name, cl.email);
  })();
  act(c, "crm.connect", "user", u.id, u.email);
  return c.json({ connected: true, imported: clients.length });
});
app.delete("/crm/connection", auth, (c) => {
  const u = c.get("user");
  db.query("DELETE FROM crm_connections WHERE user_id = ?").run(u.id);
  db.query("DELETE FROM crm_clients WHERE user_id = ?").run(u.id);
  act(c, "crm.disconnect", "user", u.id, u.email);
  return c.json({ ok: true });
});

// ops (harness only): enabled when OPS_TOKEN is set
if (OPS_TOKEN) {
  const ops = new Hono();
  ops.use("*", async (c, next) => {
    if (c.req.header("X-Ops-Token") !== OPS_TOKEN) return c.json({ error: "forbidden" }, 403);
    await next();
  });
  ops.get("/audit", (c) => {
    const since = Number(c.req.query("since") ?? 0) || 0;
    const until = Number(c.req.query("until") ?? 0) || Date.now() + 1;
    const rows = db.query("SELECT a.*, f.name AS firm_name FROM audit a LEFT JOIN firms f ON f.id = a.firm_id WHERE a.ts >= ? AND a.ts <= ? ORDER BY a.id").all(since, until);
    return c.json({ since, until, entries: rows });
  });
  ops.get("/tagged", (c) => {
    const tag = (c.req.query("tag") ?? "").toLowerCase();
    if (tag.length < 4) return c.json({ error: "tag must be at least 4 characters" }, 400);
    const like = (col: string) => `instr(lower(${col}), ?) > 0`;
    const letters = db.query(`SELECT id, title, firm_id FROM letters WHERE ${like("title")}`).all(tag);
    const templates = db.query(`SELECT id, name, firm_id FROM templates WHERE ${like("name")}`).all(tag);
    const users = db.query(`SELECT id, email, firm_id FROM users WHERE ${like("email")}`).all(tag) as { id: number }[];
    const ids = users.map((u) => u.id);
    const inIds = ids.length ? `(${ids.join(",")})` : "(NULL)";
    const crm = (db.query(`SELECT COUNT(*) AS n FROM crm_connections WHERE user_id IN ${inIds}`).get() as { n: number }).n;
    const sessions = (db.query(`SELECT COUNT(*) AS n FROM sessions WHERE user_id IN ${inIds}`).get() as { n: number }).n;
    return c.json({
      tag,
      counts: { letters: letters.length, templates: templates.length, users: users.length, crm_connections: crm, sessions },
      letters: letters.slice(0, 50), templates: templates.slice(0, 50), users: users.slice(0, 50),
    });
  });
  ops.get("/stats", (c) => {
    const firms = db.query("SELECT id, name FROM firms ORDER BY id").all() as { id: number; name: string }[];
    const per = (sql: string) => Object.fromEntries((db.query(sql).all() as { firm_id: number | null; n: number }[]).map((r) => [String(r.firm_id), r.n]));
    const tables = {
      users: per("SELECT firm_id, COUNT(*) AS n FROM users GROUP BY firm_id"),
      letters: per("SELECT firm_id, COUNT(*) AS n FROM letters GROUP BY firm_id"),
      templates: per("SELECT firm_id, COUNT(*) AS n FROM templates GROUP BY firm_id"),
      sessions: per("SELECT u.firm_id, COUNT(*) AS n FROM sessions s JOIN users u ON u.id = s.user_id GROUP BY u.firm_id"),
      crm_connections: per("SELECT u.firm_id, COUNT(*) AS n FROM crm_connections c JOIN users u ON u.id = c.user_id GROUP BY u.firm_id"),
      crm_clients: per("SELECT u.firm_id, COUNT(*) AS n FROM crm_clients c JOIN users u ON u.id = c.user_id GROUP BY u.firm_id"),
      audit: per("SELECT firm_id, COUNT(*) AS n FROM audit GROUP BY firm_id"),
    };
    const letterStatus = db.query("SELECT firm_id, kind, status, COUNT(*) AS n FROM letters GROUP BY firm_id, kind, status ORDER BY firm_id").all();
    return c.json({ firms, tables, letterStatus });
  });
  app.route("/ops", ops);
}

// test support
if (TEST_MODE) {
  app.post("/test/reset", (c) => { wipeAndSeed(); return c.json({ ok: true }); });
  app.post("/test/seed", async (c) => {
    const { letters = [] } = await body(c);
    const out: unknown[] = [];
    for (const l of letters as { title: string; body: string; recipientEmail: string; status?: "draft" | "ready" }[]) {
      const u = db.query("SELECT id, firm_id FROM users WHERE email = ?").get(l.recipientEmail) as { id: number; firm_id: number } | null;
      if (!u) return c.json({ error: `unknown recipient ${l.recipientEmail}` }, 400);
      const ready = l.status === "ready";
      const r = db.query(
        "INSERT INTO letters (title, body, recipient_id, published, status, rendered_body, rendered_version, updated_at, firm_id, kind) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, 'letter')",
      ).run(l.title, l.body, u.id, ready ? 1 : 0, ready ? "ready" : "draft", ready ? l.body : null, Date.now(), u.firm_id);
      out.push(viewById(Number(r.lastInsertRowid)));
    }
    return c.json({ letters: out }, 201);
  });
}

export default { port: PORT, hostname: "127.0.0.1", fetch: app.fetch };
console.log(`api listening on :${PORT} (TEST_MODE=${TEST_MODE ? 1 : 0}, FLAKY=${process.env.FLAKY ?? 0}, OPS=${OPS_TOKEN ? "on" : "off"})`);
