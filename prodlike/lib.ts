import "./env";
import { mkdirSync } from "node:fs";
import { urls, internal, ports, PORT_OFFSET } from "../ports";

export { urls, internal, ports, PORT_OFFSET };
export const root = `${import.meta.dir}/..`;
export const dataDir = `${root}/data/prodlike`;
export const OPS_TOKEN = process.env.OPS_TOKEN || "ops-local";
export const OWNER = {
  email: (process.env.E2E_OWNER_EMAIL || "e2e-owner@example.test").toLowerCase(),
  password: process.env.E2E_OWNER_PASSWORD || "e2e-owner-pass-1",
};
export const PORTAL_CALLBACK = `${urls.portal}/crm/callback`;
export const CRM_USER = { email: "crm.user@example.test", password: "crm-pass-1" };
export const ensureDataDir = () => mkdirSync(dataDir, { recursive: true });

export type Role = "owner" | "editor" | "viewer" | "portal";
export type User = { id: number; email: string; name: string; role: Role; firmId: number; firmName?: string };
export type Letter = {
  id: number; title: string; body: string; kind: "letter" | "report"; recipientId: number | null; published: boolean;
  status: "draft" | "rendering" | "ready" | "failed"; renderError: string | null; version: number; createdBy: number | null;
};
export type TeamUser = { id: number; name: string; email: string; role: Role; disabled: boolean };
export type Template = { id: number; name: string; body: string };
export type Res<T> = { status: number; ok: boolean; data: T };

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function req<T = any>(token: string | null, method: string, path: string, body?: unknown, base = internal.api, headers: Record<string, string> = {}): Promise<Res<T>> {
  const h: Record<string, string> = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined) h["Content-Type"] = "application/json";
  const r = await fetch(`${base}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = (await r.json().catch(() => ({}))) as T;
  return { status: r.status, ok: r.ok, data };
}
export class HttpError extends Error {
  constructor(public status: number, public path: string, public data: unknown) {
    super(`${status} ${path} ${JSON.stringify(data)}`);
  }
}
export async function must<T = any>(token: string | null, method: string, path: string, body?: unknown): Promise<T> {
  const r = await req<T>(token, method, path, body);
  if (!r.ok) throw new HttpError(r.status, `${method} ${path}`, r.data);
  return r.data;
}

export async function login(email: string, password: string, app?: "admin" | "portal"): Promise<{ token: string; user: User }> {
  return must(null, "POST", "/auth/login", { email, password, app });
}
export const loginOwner = () => login(OWNER.email, OWNER.password, "admin");

export async function ops<T = any>(path: string): Promise<T> {
  const r = await req<T>(null, "GET", path, undefined, internal.api, { "X-Ops-Token": OPS_TOKEN });
  if (!r.ok) throw new HttpError(r.status, `GET ${path}`, r.data);
  return r.data;
}

// Runs fn over items with at most n in flight.
export async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; await fn(items[i], i); }
  }));
}

// Real OAuth dance over HTTP for a portal user's token.
let crmCookie: string | null = null;
async function crmSession(): Promise<string> {
  if (crmCookie) return crmCookie;
  const r = await fetch(`${internal.crm}/login`, {
    method: "POST", redirect: "manual",
    body: new URLSearchParams({ email: CRM_USER.email, password: CRM_USER.password, next: "/" }),
  });
  const c = r.headers.getSetCookie().map((s) => s.split(";")[0]).find((s) => s.startsWith("crm_session="));
  if (!c) throw new Error(`crm login failed (${r.status})`);
  return (crmCookie = c);
}
export async function crmConnect(portalToken: string): Promise<{ connected: boolean; imported: number }> {
  const r = await fetch(`${internal.crm}/authorize`, {
    method: "POST", redirect: "manual", headers: { Cookie: await crmSession() },
    body: new URLSearchParams({ redirect_uri: PORTAL_CALLBACK, state: crypto.randomUUID(), decision: "allow" }),
  });
  const loc = r.headers.get("location");
  const code = loc ? new URL(loc).searchParams.get("code") : null;
  if (!code) { crmCookie = null; throw new Error(`crm authorize gave no code (${r.status} ${loc})`); }
  return must(portalToken, "POST", "/crm/connect", { code, redirectUri: PORTAL_CALLBACK });
}

export const pick = <T>(a: readonly T[], rnd: () => number = Math.random) => a[Math.floor(rnd() * a.length)];
