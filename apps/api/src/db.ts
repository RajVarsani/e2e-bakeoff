import { Database } from "bun:sqlite";
import { dbSuffix } from "../../../ports";

export const db = new Database(process.env.DB_PATH ?? `data${dbSuffix}.db`, { create: true });
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA busy_timeout = 5000");

export const hash = (pw: string) => new Bun.CryptoHasher("sha256").update(pw).digest("hex");

db.exec(`
CREATE TABLE IF NOT EXISTS firms (id INTEGER PRIMARY KEY, name TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, password TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER);
CREATE TABLE IF NOT EXISTS letters (
  id INTEGER PRIMARY KEY, title TEXT, body TEXT, recipient_id INTEGER,
  published INTEGER DEFAULT 0, status TEXT DEFAULT 'draft', version INTEGER DEFAULT 1,
  rendered_body TEXT, rendered_version INTEGER, render_at INTEGER, force_fail INTEGER DEFAULT 0,
  updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS crm_connections (user_id INTEGER PRIMARY KEY, access_token TEXT, connected_at INTEGER);
CREATE TABLE IF NOT EXISTS crm_clients (id INTEGER PRIMARY KEY, user_id INTEGER, external_id TEXT, name TEXT, email TEXT);
CREATE TABLE IF NOT EXISTS templates (id INTEGER PRIMARY KEY, firm_id INTEGER, name TEXT, body TEXT, created_by INTEGER, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, ts INTEGER, actor_id INTEGER, actor_email TEXT, action TEXT,
  entity_type TEXT, entity_id INTEGER, entity_label TEXT, firm_id INTEGER
);
CREATE INDEX IF NOT EXISTS audit_ts ON audit (ts);
`);

// additive migrations for DBs created by the old schema
function addColumn(table: string, col: string, ddl: string) {
  const cols = db.query(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
}
addColumn("users", "firm_id", "INTEGER");
addColumn("users", "disabled", "INTEGER DEFAULT 0");
addColumn("users", "signature", "TEXT DEFAULT ''");
addColumn("letters", "firm_id", "INTEGER");
addColumn("letters", "kind", "TEXT DEFAULT 'letter'");
addColumn("letters", "created_by", "INTEGER");
addColumn("letters", "render_error", "TEXT");
db.exec("UPDATE users SET role = 'owner' WHERE role = 'admin'");
db.exec("CREATE INDEX IF NOT EXISTS letters_firm ON letters (firm_id, id)");

export const SEED_FIRMS = [
  { name: "Acme Advisors", owner: { email: "owner@acme.example.test", name: "Acme Owner", password: "acme-owner-pass-1" } },
  { name: "Northwind Wealth", owner: { email: "owner@northwind.example.test", name: "Northwind Owner", password: "northwind-owner-pass-1" } },
  { name: "E2E Test Firm", owner: { email: "e2e-owner@example.test", name: "E2E Owner", password: "e2e-owner-pass-1" } },
];

const insUser = db.prepare("INSERT INTO users (email, name, password, role, firm_id, disabled, signature) VALUES (?, ?, ?, ?, ?, 0, '')");

function seedFirms() {
  for (const f of SEED_FIRMS) {
    const firm = db.query("INSERT INTO firms (name) VALUES (?)").run(f.name);
    insUser.run(f.owner.email, f.owner.name, hash(f.owner.password), "owner", Number(firm.lastInsertRowid));
  }
}

// TEST_MODE reset: firms + owners, plus the old admin/alice/bob accounts in Acme (admin = owner)
export function wipeAndSeed() {
  db.exec(`DELETE FROM firms; DELETE FROM users; DELETE FROM sessions; DELETE FROM letters; DELETE FROM crm_connections;
    DELETE FROM crm_clients; DELETE FROM templates; DELETE FROM audit;`);
  seedFirms();
  const acme = (db.query("SELECT id FROM firms WHERE name = 'Acme Advisors'").get() as { id: number }).id;
  insUser.run("admin@example.test", "Admin User", hash("admin-pass-1"), "owner", acme);
  insUser.run("alice@example.test", "Alice Portal", hash("alice-pass-1"), "portal", acme);
  insUser.run("bob@example.test", "Bob Portal", hash("bob-pass-1"), "portal", acme);
}

if ((db.query("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n === 0) {
  if (process.env.TEST_MODE === "1") wipeAndSeed();
  else seedFirms();
} else if ((db.query("SELECT COUNT(*) AS n FROM firms").get() as { n: number }).n === 0) {
  // old-schema DB: add the firms and put existing users and letters into Acme
  seedFirms();
  db.exec(`UPDATE users SET firm_id = (SELECT id FROM firms WHERE name = 'Acme Advisors') WHERE firm_id IS NULL;
    UPDATE letters SET firm_id = (SELECT id FROM firms WHERE name = 'Acme Advisors') WHERE firm_id IS NULL;`);
}
