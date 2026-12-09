import { localBrowser, Stagehand } from "@browserbasehq/stagehand";
import type { z } from "zod";
import { crmConnect, login, must, urls, type Letter } from "../../prodlike/lib";

export { urls };
export const MODEL = process.env.AGENT_MODEL ?? "claude-sonnet-5-5";
export const RUN_ID = process.env.E2E_RUN_ID ?? `agentic-dev-${Date.now().toString(36)}`;
export const TAG = `e2e-${RUN_ID}`;
export const OWNER = { email: process.env.E2E_OWNER_EMAIL ?? "e2e-owner@example.test", password: process.env.E2E_OWNER_PASSWORD ?? "e2e-owner-pass-1" };
export const CRM_USER = { email: "crm.user@example.test", password: "crm-pass-1" };
export const PRICE = { in: 3 / 1e6, out: 15 / 1e6, cacheRead: 0.3 / 1e6 };

export type Usage = { calls: number; in: number; out: number; cached: number; rateLimited: number };
export const zeroUsage = (): Usage => ({ calls: 0, in: 0, out: 0, cached: 0, rateLimited: 0 });
// Stagehand reports inputTokens including cached ones; bill cached at the cache-read price.
export const usd = (u: Usage) => (u.in - u.cached) * PRICE.in + u.cached * PRICE.cacheRead + u.out * PRICE.out;

export type Person = { email: string; password: string; name: string; id?: number };
export type WorkerUsers = { admin: Person; pa: Person; pb: Person };

const lower = (s: string) => s.toLowerCase();
export const email = (who: string) => lower(`${TAG}-${who}@e2e.example.test`);

let ownerTok: Promise<string> | null = null;
export const ownerToken = () => (ownerTok ??= login(OWNER.email, OWNER.password, "admin").then((r) => r.token));

/** Creates a team user as the bootstrap owner (normal API). */
export async function addUser(who: string, name: string, role: "owner" | "editor" | "viewer" | "portal"): Promise<Person> {
  const p: Person = { email: email(who), password: `pw-${RUN_ID}`, name };
  const r = await must(await ownerToken(), "POST", "/team", { name, email: p.email, role, password: p.password });
  return { ...p, id: r.id };
}
export async function workerUsers(n: number): Promise<WorkerUsers> {
  const [admin, pa, pb] = await Promise.all([
    addUser(`w${n}-admin`, `W${n} Admin ${RUN_ID}`, "owner"),
    addUser(`w${n}-pa`, `W${n} Portal A ${RUN_ID}`, "portal"),
    addUser(`w${n}-pb`, `W${n} Portal B ${RUN_ID}`, "portal"),
  ]);
  return { admin, pa, pb };
}
export const tokenFor = async (p: Person, app: "admin" | "portal") => (await login(p.email, p.password, app)).token;

// API preconditions
export async function apiLetter(as: Person, title: string, body: string, to: Person, opts: { publish?: boolean; kind?: "letter" | "report" } = {}): Promise<Letter> {
  const t = await tokenFor(as, "admin");
  const l = await must<Letter>(t, "POST", "/letters", { title, body, recipientId: to.id, kind: opts.kind ?? "letter" });
  if (!opts.publish) return l;
  await must(t, "POST", `/letters/${l.id}/publish`);
  const end = Date.now() + 20_000;
  for (;;) {
    const cur = await must<Letter>(t, "GET", `/letters/${l.id}`);
    if (cur.status === "ready") return cur;
    if (cur.status === "failed" || Date.now() > end) throw new Error(`precondition letter ${title} ended ${cur.status}`);
    await new Promise((r) => setTimeout(r, 250)); // poll interval for an API precondition, not a fixed wait for UI state
  }
}
export async function apiTemplate(as: Person, name: string, body: string) {
  return must(await tokenFor(as, "admin"), "POST", "/templates", { name, body });
}
export async function apiCrmConnect(p: Person) { return crmConnect(await tokenFor(p, "portal")); }

const isRateLimit = (e: unknown) => /\b(429|529)\b|rate.?limit|overloaded/i.test(String((e as Error)?.message ?? e));

/** One worker's browser plus its Stagehand agent. All steps are natural language; assertions are zod extracts. */
export class Agent {
  usage = zeroUsage();
  log: string[] = [];
  private constructor(private sh: Stagehand, private b: Awaited<ReturnType<typeof localBrowser.launch>>, public name: string) {}
  static async open(name: string) {
    const b = await localBrowser.launch({ headless: process.env.HEADED !== "1", executablePath: process.env.CHROME_PATH, viewport: { width: 1280, height: 900 } });
    const sh = await Stagehand.create({ browser: b, model: { modelName: `anthropic/${MODEL}`, apiKey: process.env.ANTHROPIC_API_KEY! } } as any);
    return new Agent(sh, b, name);
  }
  private say(m: string) { const line = `[${this.name}] ${m}`; this.log.push(line); if (process.env.VERBOSE) console.log(line); }
  async page() { return (await this.b.context.pages())[0]; }
  private async llm<T>(what: string, fn: () => Promise<any>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fn();
        const u = r?.metadata?.usage;
        this.usage.calls++; this.usage.in += u?.inputTokens ?? 0; this.usage.out += u?.outputTokens ?? 0; this.usage.cached += u?.cachedInputTokens ?? 0;
        return r;
      } catch (e) {
        if (!isRateLimit(e) || attempt >= 5) throw e;
        this.usage.rateLimited++;
        const wait = 2000 * 2 ** attempt + Math.random() * 1000;
        this.say(`rate limited on ${what}; backoff ${Math.round(wait)}ms`);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }
  /** One natural-language UI action. `%name%` placeholders are filled from vars after the model picks the element. */
  /** One natural-language UI action. "No action found" (element not rendered yet) is retried, like a locator auto-wait. */
  async act(instruction: string, vars?: Record<string, string>, timeoutMs = 10_000) {
    this.say(`act: ${instruction}`);
    const t0 = Date.now();
    for (;;) {
      const r: any = await this.llm("act", () => this.sh.act(instruction, vars ? { variables: vars } : undefined));
      if (r?.data?.success !== false) { this.say(`  -> ${r?.data?.actions?.map((x: any) => `${x.method ?? ""} ${x.description ?? ""}`).join("; ")}`); return r; }
      if (!/no action found/i.test(r.data.message ?? "") || Date.now() - t0 > timeoutMs) throw new Error(`act failed: ${instruction}: ${r.data.message ?? ""}`);
      this.say("act: no matching element yet, retrying");
      await new Promise((res) => setTimeout(res, 1000));
    }
  }
  async extract<S extends z.ZodType>(instruction: string, schema: S): Promise<z.output<S>> {
    const r: any = await this.llm("extract", () => this.sh.extract(instruction, schema));
    return r.data;
  }
  /** Agentic wait: re-extract until pred holds. Returns every observation so tests can assert on transitions. */
  async until<S extends z.ZodType>(label: string, instruction: string, schema: S, pred: (d: z.output<S>) => boolean, timeoutMs = 20_000, intervalMs = 750) {
    const t0 = Date.now(); const seen: z.output<S>[] = [];
    for (;;) {
      const d = await this.extract(instruction, schema);
      seen.push(d);
      if (pred(d)) { this.say(`${label}: ok after ${Date.now() - t0}ms, ${seen.length} polls`); return { data: d, seen }; }
      if (Date.now() - t0 > timeoutMs) throw new Error(`timeout waiting for ${label}; last=${JSON.stringify(d).slice(0, 300)}`);
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
  async goto(url: string) { await (await this.page()).goto(url); }
  async url() { return (await this.page()).url(); }
  /** Session via the normal login API, stored the way the app stores it. */
  async signedIn(app: "admin" | "portal", who: Person, path = "/") {
    const origin = app === "admin" ? urls.admin : urls.portal;
    const token = await tokenFor(who, app);
    const p = await this.page();
    // Writing the token into a document that is being replaced can be lost, so start from about:blank and confirm it stuck.
    for (let i = 1; ; i++) {
      await p.goto("about:blank");
      await p.goto(`${origin}/`);
      const where = await p.evaluate((t: string) => { localStorage.setItem("token", t); return location.origin; }, token).catch((e) => `ERR ${e}`);
      const back = await p.evaluate(() => localStorage.getItem("token")).catch(() => null);
      await p.goto(`${origin}${path}`);
      await this.booted();
      const st = await p.evaluate(() => ({ hasToken: !!localStorage.getItem("token"), text: (document.body?.innerText ?? "").slice(0, 40) })).catch((e) => ({ hasToken: false, text: `ERR ${e}` }));
      if (where === origin && back === token && st.hasToken && !/^\s*Sign in/.test(st.text)) return;
      console.log(`[${this.name}] session setup retry ${i}: where=${where} stored=${back === token} ${JSON.stringify(st)}`);
      if (i >= 5) throw new Error(`could not open a signed-in ${app} session`);
    }
  }
  /** Waits for the SPA's session check ("Loading...") to finish; a DOM read, not an LLM call. */
  async booted(timeoutMs = 10_000) {
    const p = await this.page(), end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const txt = await p.evaluate(() => document.body?.innerText ?? "").catch(() => "");
      if (txt.trim() && !/^\s*Loading\.\.\.\s*$/.test(txt)) return;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  async screenshot(path: string) { try { const { writeFileSync } = await import("node:fs"); writeFileSync(path, await (await this.page()).screenshot()); } catch {} }
  async signedOut(app: "admin" | "portal") {
    const origin = app === "admin" ? urls.admin : urls.portal;
    const p = await this.page();
    await p.goto(`${origin}/`);
    await p.evaluate(() => localStorage.removeItem("token"));
    await p.goto(`${origin}/`);
    await this.booted();
  }
  /**
   * Records every distinct line of visible page text containing `needle`, every 100 ms, inside the page (no LLM, no selectors).
   * A 2-6 s "rendering" state is shorter than one extract round trip, so transitions are witnessed this way; end states are still extracted.
   */
  async watchText(needle: string) {
    const p = await this.page();
    await p.evaluate((n: string) => {
      const w = window as any; w.__seen = [] as string[]; clearInterval(w.__watch);
      w.__watch = setInterval(() => { for (const l of (document.body?.innerText ?? "").split("\n")) if (l.includes(n) && w.__seen.at(-1) !== l) w.__seen.push(l); }, 100);
    }, needle);
    return async () => (await p.evaluate(() => { const w = window as any; clearInterval(w.__watch); return w.__seen as string[]; }).catch(() => [])) as string[];
  }
  async clearCookies() { await this.b.context.clearCookies(); }
  async close() { await this.sh.close().catch(() => {}); }
}

export function check(cond: unknown, msg: string): asserts cond { if (!cond) throw new Error(`assertion failed: ${msg}`); }
