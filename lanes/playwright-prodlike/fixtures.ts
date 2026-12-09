import { test as base, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

const off = Number(process.env.PORT_OFFSET ?? 700);
export const urls = {
  admin: process.env.E2E_ADMIN_URL ?? `http://admin.localhost:${5101 + off}`,
  portal: process.env.E2E_PORTAL_URL ?? `http://portal.localhost:${5102 + off}`,
  crm: process.env.E2E_CRM_URL ?? `http://crm.localhost:${5103 + off}`,
};
const API = `http://127.0.0.1:${5100 + off}`;
const CRM = `http://127.0.0.1:${5103 + off}`;
export const RUN_ID = process.env.E2E_RUN_ID!;
export const TAG = `e2e-${RUN_ID}`;
const OWNER = { email: process.env.E2E_OWNER_EMAIL ?? "e2e-owner@example.test", password: process.env.E2E_OWNER_PASSWORD ?? "e2e-owner-pass-1" };
export const CRM_USER = { email: "crm.user@example.test", password: "crm-pass-1" };

export type Account = { id: number; name: string; email: string; password: string; role: string };
export type Crew = { n: number; admin: Account; pa: Account; pb: Account };
export type Letter = { id: number; title: string; body: string; status: string; renderError?: string | null };

async function call<T = any>(token: string | null, method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, data: (await r.json().catch(() => ({}))) as T };
}
async function must<T = any>(token: string | null, method: string, path: string, body?: unknown): Promise<T> {
  const r = await call<T>(token, method, path, body);
  if (r.status >= 400) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
export const apiLogin = (email: string, password: string, app: "admin" | "portal") =>
  must<{ token: string; user: Account }>(null, "POST", "/auth/login", { email, password, app });

const rand = () => Math.random().toString(36).slice(2, 6);
const email = (who: string) => `${TAG}-${who}@e2e.example.test`.toLowerCase();

// Creates a team user as an owner; reuses it if this run already created that email (worker restart).
async function addUser(ownerToken: string, who: string, name: string, role: string): Promise<Account> {
  const a = { name, email: email(who), role, password: `pw-${RUN_ID}` };
  const r = await call(ownerToken, "POST", "/team", a);
  if (r.status === 409) {
    const team = await must<Account[]>(ownerToken, "GET", "/team");
    return { ...a, id: team.find((u) => u.email === a.email)!.id };
  }
  if (r.status >= 400) throw new Error(`POST /team ${a.email} -> ${r.status} ${JSON.stringify(r.data)}`);
  return { ...a, id: r.data.id };
}

/** API preconditions, acting as this worker's w-admin. */
export function dataFor(crew: Crew, adminToken: string, testId: string) {
  const self = {
    /** Unique tagged label: e2e-<runId>-<testId>-<rand>[-suffix] */
    uid: (suffix = "") => `${TAG}-${testId}-${rand()}${suffix ? `-${suffix}` : ""}`,
    letter: (o: { title: string; body: string; recipient?: Account; kind?: "letter" | "report" }) =>
      must<Letter>(adminToken, "POST", "/letters", { title: o.title, body: o.body, recipientId: (o.recipient ?? crew.pa).id, kind: o.kind ?? "letter" }),
    publish: (id: number) => must<Letter>(adminToken, "POST", `/letters/${id}/publish`),
    getLetter: (id: number) => must<Letter>(adminToken, "GET", `/letters/${id}`),
    async waitReady(id: number, timeout = 20_000) {
      await expect.poll(async () => (await self.getLetter(id)).status, { timeout, intervals: [500] }).toBe("ready");
    },
    /** Letter created, published and rendered to `ready`. */
    async readyLetter(o: { title: string; body: string; recipient?: Account }) {
      const l = await self.letter(o);
      await self.publish(l.id);
      await self.waitReady(l.id);
      return l;
    },
    template: (o: { name: string; body: string }) => must<{ id: number; name: string; body: string }>(adminToken, "POST", "/templates", o),
    /** New team user in the E2E firm (created by w-admin, role owner). */
    user: (role: "owner" | "editor" | "viewer" | "portal", who = role) =>
      addUser(adminToken, `${testId}-${who}-${rand()}`.toLowerCase(), `${testId} ${who} ${RUN_ID}`, role),
    /** Real OAuth dance over HTTP: crm login, authorize (allow), exchange code via the api. */
    async crmConnect(p: Account) {
      const portalToken = (await apiLogin(p.email, p.password, "portal")).token;
      const login = await fetch(`${CRM}/login`, { method: "POST", redirect: "manual", body: new URLSearchParams({ ...CRM_USER, next: "/" }) });
      const cookie = login.headers.getSetCookie().map((s) => s.split(";")[0]).find((s) => s.startsWith("crm_session="));
      if (!cookie) throw new Error(`crm login failed (${login.status})`);
      const redirectUri = `${urls.portal}/crm/callback`;
      const auth = await fetch(`${CRM}/authorize`, {
        method: "POST", redirect: "manual", headers: { Cookie: cookie },
        body: new URLSearchParams({ redirect_uri: redirectUri, state: crypto.randomUUID(), decision: "allow" }),
      });
      const code = new URL(auth.headers.get("location") ?? "http://x/").searchParams.get("code");
      if (!code) throw new Error(`crm authorize gave no code (${auth.status})`);
      return must(portalToken, "POST", "/crm/connect", { code, redirectUri });
    },
  };
  return self;
}
export type Data = ReturnType<typeof dataFor>;

/** Opens isolated browser sessions already signed in (token in localStorage), closed after the test. */
function sessionsFor(browser: Browser, contexts: BrowserContext[]) {
  const open = async (app: "admin" | "portal", a?: Account): Promise<Page> => {
    const origin = urls[app];
    const token = a ? (await apiLogin(a.email, a.password, app)).token : null;
    const ctx = await browser.newContext({
      storageState: { cookies: [], origins: token ? [{ origin, localStorage: [{ name: "token", value: token }] }] : [] },
    });
    contexts.push(ctx);
    const page = await ctx.newPage();
    await page.goto(origin);
    return page;
  };
  return {
    /** Admin app signed in as `a`; without `a`, the sign-in form. */
    admin: (a?: Account) => open("admin", a),
    /** Portal signed in as `a`; without `a`, the sign-in form. */
    portal: (a?: Account) => open("portal", a),
  };
}

/** Fills and submits the Sign in form (admin or portal). */
export async function signIn(page: Page, email: string, password: string) {
  const form = page.getByRole("form", { name: "Sign in" });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
}

export const test = base.extend<
  { data: Data; session: ReturnType<typeof sessionsFor> },
  { crew: Crew; adminToken: string }
>({
  // Per-worker users w<N>-admin (owner), w<N>-pa, w<N>-pb (portal), N = parallelIndex.
  crew: [async ({}, use, info) => {
    const n = info.parallelIndex;
    const owner = (await apiLogin(OWNER.email, OWNER.password, "admin")).token;
    const admin = await addUser(owner, `w${n}-admin`, `W${n} Admin ${RUN_ID}`, "owner");
    const pa = await addUser(owner, `w${n}-pa`, `W${n} Portal A ${RUN_ID}`, "portal");
    const pb = await addUser(owner, `w${n}-pb`, `W${n} Portal B ${RUN_ID}`, "portal");
    await use({ n, admin, pa, pb });
  }, { scope: "worker" }],
  adminToken: [async ({ crew }, use) => {
    await use((await apiLogin(crew.admin.email, crew.admin.password, "admin")).token);
  }, { scope: "worker" }],
  data: async ({ crew, adminToken }, use, info) => {
    await use(dataFor(crew, adminToken, info.title.split(" ")[0]));
  },
  session: async ({ browser }, use) => {
    const contexts: BrowserContext[] = [];
    await use(sessionsFor(browser, contexts));
    await Promise.all(contexts.map((c) => c.close()));
  },
});
export { expect };
