// Fills the prod-like DB through the normal HTTP API as firm owners/editors. Skips if Acme already has a team.
import { writeFileSync } from "node:fs";
import { dataDir, ensureDataDir, login, must, req, pool, sleep, OWNER, crmConnect, type Letter, type TeamUser, type Template } from "./lib";

const PASS = "prodlike-pass-1";
const CONC = 8;
type FirmCfg = {
  slug: string; name: string; domain: string; owner: { email: string; password: string };
  editors: number; viewers: number; portals: number; templates: number; letters: number; reports: number; crm: number;
};
const FIRMS: FirmCfg[] = [
  { slug: "acme", name: "Acme Advisors", domain: "acme.example.test", owner: { email: "owner@acme.example.test", password: "acme-owner-pass-1" }, editors: 2, viewers: 1, portals: 15, templates: 5, letters: 80, reports: 4, crm: 4 },
  { slug: "northwind", name: "Northwind Wealth", domain: "northwind.example.test", owner: { email: "owner@northwind.example.test", password: "northwind-owner-pass-1" }, editors: 2, viewers: 1, portals: 15, templates: 5, letters: 80, reports: 4, crm: 4 },
  { slug: "testfirm", name: "E2E Test Firm", domain: "testfirm.example.test", owner: OWNER, editors: 1, viewers: 0, portals: 6, templates: 3, letters: 40, reports: 2, crm: 2 },
];

// deterministic rng so rebuilt DBs look alike
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = rng(20261209);
const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const shuffle = <T>(a: T[]) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

const FIRST = ["Oliver", "Amelia", "Harry", "Isla", "George", "Priya", "Arjun", "Sophie", "Callum", "Fiona", "Marcus", "Hannah", "Rahul", "Elena", "Tom", "Grace", "Daniel", "Aisha", "Ben", "Chloe", "Luca", "Maya", "Nathan", "Olivia", "Peter", "Rachel", "Samuel", "Tessa", "Victor", "Zoe"];
const LAST = ["Whitfield", "Okafor", "Brennan", "Nakamura", "Hargreaves", "Patel", "Lindqvist", "Fairweather", "Moreau", "Castellano", "Adeyemi", "Thornton", "Kowalski", "Ashworth", "Delaney", "Sinclair", "Rahman", "Holloway", "Ferreira", "Gallagher", "Prescott", "Yamada", "Bishop", "Verma", "Lockhart"];
const nameGen = () => {
  const seen = new Set<string>();
  return () => {
    for (;;) { const n = `${pick(FIRST)} ${pick(LAST)}`; if (!seen.has(n)) { seen.add(n); return n; } }
  };
};
const slugEmail = (name: string, domain: string, salt = "") => `${name.toLowerCase().replace(" ", ".")}${salt}@${domain}`;

const TEMPLATES = [
  ["Annual review invitation", "Dear {{recipient.name}},\n\nIt is time for your annual review. We will go through your portfolio, your goals and any changes in your circumstances.\n\nPlease let us know which of the proposed dates suits you."],
  ["Fee schedule update", "Dear {{recipient.name}},\n\nFrom next quarter our ongoing advice fee will be shown as a single line on your statement. The schedule below sets out what applies to your plan."],
  ["Quarterly performance summary", "Dear {{recipient.name}},\n\nYour portfolio performance for the quarter is summarised below, with a comparison against your chosen benchmark."],
  ["Suitability report cover note", "Please find enclosed the suitability report that follows our recent meeting. It explains why we are recommending the strategy and the risks involved."],
  ["Pension contribution reminder", "Dear {{recipient.name}},\n\nA reminder that the current tax year ends soon. You may still have unused pension allowance available to you."],
  ["Market volatility update", "Markets have been unsettled recently. Our view is that your long-term plan remains on track and no action is needed. We are happy to talk it through."],
  ["Estate planning check-in", "Dear {{recipient.name}},\n\nIt is worth checking that your will, powers of attorney and expression of wish forms are up to date."],
  ["Risk profile follow-up", "Dear {{recipient.name}},\n\nThank you for completing the risk questionnaire. Your answers suggest a balanced attitude to risk, which we will review at our next meeting."],
];
const TOPICS = ["Annual review", "Fee schedule", "Quarterly performance summary", "Pension contribution reminder", "ISA allowance reminder", "Suitability report", "Estate planning check-in", "Risk profile review", "Cashflow forecast", "Tax year end planning", "Retirement income options", "Investment strategy update", "Protection review", "Meeting follow-up"];
const BODIES = [
  "Dear {{recipient.name}},\n\nThank you for meeting with us. This letter confirms what we discussed and the actions we agreed.",
  "Dear {{recipient.name}},\n\nPlease find your latest valuation enclosed. Your plan remains broadly in line with the targets we set together.",
  "Following our conversation, we recommend leaving your current allocation unchanged until the next review. Please get in touch with any questions.",
  "Dear {{recipient.name}},\n\nWe have reviewed your pension and the projected income is in line with your goals. No action is needed from you.",
  "This note summarises the fees charged to your account over the last twelve months and what they paid for.",
];

type Staff = { id: number; token: string };
type FirmState = FirmCfg & {
  ownerToken: string; staff: Staff[]; portalUsers: { id: number; name: string; email: string; token?: string }[];
  counts: { editors: number; viewers: number; portals: number; templates: number; letters: number; reports: number; crmConnections: number; edited: number; failedByDesign: number };
};

async function addUser(ownerToken: string, name: string, email: string, role: string, domain: string): Promise<TeamUser> {
  for (let salt = 0; salt < 5; salt++) {
    const e = salt ? email.replace("@", `${salt + 1}@`) : email;
    const r = await req<TeamUser>(ownerToken, "POST", "/team", { name, email: e, role, password: PASS });
    if (r.status === 201) return r.data;
    if (r.status !== 409) throw new Error(`POST /team ${r.status} ${JSON.stringify(r.data)}`);
  }
  throw new Error(`could not create unique email for ${name} @${domain}`);
}

async function populateFirm(cfg: FirmCfg): Promise<FirmState> {
  const { token: ownerToken, user: owner } = await login(cfg.owner.email, cfg.owner.password, "admin");
  const next = nameGen();
  const st: FirmState = { ...cfg, ownerToken, staff: [{ id: owner.id, token: ownerToken }], portalUsers: [], counts: { editors: 0, viewers: 0, portals: 0, templates: 0, letters: 0, reports: 0, crmConnections: 0, edited: 0, failedByDesign: 0 } };

  const specs: { role: string; n: number }[] = [{ role: "editor", n: cfg.editors }, { role: "viewer", n: cfg.viewers }, { role: "portal", n: cfg.portals }];
  const jobs = specs.flatMap((s) => Array.from({ length: s.n }, () => s.role));
  await pool(jobs, CONC, async (role) => {
    const name = next();
    const u = await addUser(ownerToken, name, slugEmail(name, cfg.domain), role, cfg.domain);
    if (role === "portal") { st.portalUsers.push({ id: u.id, name: u.name, email: u.email }); st.counts.portals++; }
    else if (role === "editor") { const { token, user } = await login(u.email, PASS, "admin"); st.staff.push({ id: user.id, token }); st.counts.editors++; }
    else st.counts.viewers++;
  });

  const tpls = shuffle(TEMPLATES).slice(0, cfg.templates);
  await pool(tpls, CONC, async ([name, body]) => { await must<Template>(ownerToken, "POST", "/templates", { name, body }); st.counts.templates++; });

  // letter plan: state mix, creator and recipient fixed up front
  const plan: { kind: "letter" | "report"; state: "draft" | "ready" | "failed" | "edited" | "published" }[] = [];
  for (let i = 0; i < cfg.reports; i++) plan.push({ kind: "report", state: i % 4 === 3 ? "draft" : "published" });
  for (let i = 0; i < cfg.letters - cfg.reports; i++) {
    const x = rnd();
    plan.push({ kind: "letter", state: x < 0.3 ? "draft" : x < 0.38 ? "failed" : x < 0.5 ? "edited" : "ready" });
  }
  await pool(shuffle(plan), CONC, async (p) => {
    const by = pick(st.staff), to = pick(st.portalUsers);
    const topic = pick(TOPICS);
    const title = p.kind === "report" ? `Annual report ${2024 + Math.floor(rnd() * 3)} - ${to.name}` : `${topic} - ${to.name}`;
    let body = pick(BODIES);
    if (p.state === "failed") { body += "\n\nYour reference: {{client.reference}}"; st.counts.failedByDesign++; }
    const l = await must<Letter>(by.token, "POST", "/letters", { title, body, recipientId: to.id, kind: p.kind });
    st.counts.letters++;
    if (p.kind === "report") st.counts.reports++;
    if (p.state === "draft") return;
    await must(by.token, "POST", `/letters/${l.id}/publish`);
    if (p.state === "edited") {
      await must(by.token, "PUT", `/letters/${l.id}`, { body: `${body}\n\nUpdated after publication to reflect the latest figures.` });
      st.counts.edited++;
    }
  });

  // CRM: real OAuth dance for a few portal users
  const connectors = shuffle(st.portalUsers).slice(0, cfg.crm);
  await pool(connectors, 4, async (u) => {
    const { token } = await login(u.email, PASS, "portal");
    const r = await crmConnect(token);
    if (r.connected) st.counts.crmConnections++;
  });
  return st;
}

async function main() {
  ensureDataDir();
  const acme = await login(FIRMS[0].owner.email, FIRMS[0].owner.password, "admin");
  const team = await must<TeamUser[]>(acme.token, "GET", "/team");
  if (team.length > 1) { console.log(`populate: skip, Acme already has ${team.length} team users`); return; }

  const t0 = Date.now();
  const states: FirmState[] = [];
  for (const f of FIRMS) { console.log(`populate: ${f.name}`); states.push(await populateFirm(f)); }

  // let ordinary letters finish rendering, capped; reports take 25-35 s and are not awaited
  const end = Date.now() + 45_000;
  const rendering = async () => {
    let n = 0;
    for (const s of states) n += (await must<Letter[]>(s.ownerToken, "GET", "/letters?limit=500")).filter((l) => l.status === "rendering" && l.kind === "letter").length;
    return n;
  };
  while (Date.now() < end && (await rendering()) > 0) await sleep(2000);

  const out: Record<string, unknown> = {};
  const totals = { users: 0, letters: 0, reports: 0, templates: 0, crmConnections: 0 };
  for (const s of states) {
    const letters = await must<Letter[]>(s.ownerToken, "GET", "/letters?limit=500");
    const status: Record<string, number> = {};
    for (const l of letters) status[l.status] = (status[l.status] ?? 0) + 1;
    const users = (await must<TeamUser[]>(s.ownerToken, "GET", "/team")).length;
    const templates = (await must<Template[]>(s.ownerToken, "GET", "/templates")).length;
    out[s.slug] = { firm: s.name, users, ...s.counts, letterStatus: status };
    totals.users += users; totals.letters += s.counts.letters; totals.reports += s.counts.reports; totals.templates += templates; totals.crmConnections += s.counts.crmConnections;
  }
  const summary = { populatedAt: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), firms: out, totals };
  writeFileSync(`${dataDir}/populate.json`, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}
await main();
