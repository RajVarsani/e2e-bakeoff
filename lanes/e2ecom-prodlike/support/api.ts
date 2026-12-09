// Preconditions over the normal HTTP API only (never /test or /ops).
import { CRM_USER, INTERNAL, OWNER, URLS } from './env.ts';

export type Letter = { id: number; title: string; body: string; status: string; published: boolean };
export type Member = { id: number; name: string; email: string; role: string };

export async function call<T = any>(token: string | null, method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${INTERNAL.api}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(data)}`);
  return data as T;
}

export const login = async (email: string, password: string, app: 'admin' | 'portal') =>
  (await call<{ token: string }>(null, 'POST', '/auth/login', { email, password, app })).token;
export const ownerToken = () => login(OWNER.email, OWNER.password, 'admin');

export const addMember = (ownerTok: string, m: { name: string; email: string; role: string; password: string }) =>
  call<Member>(ownerTok, 'POST', '/team', m);

export const createLetter = (tok: string, l: { title: string; body: string; recipientId: number; kind?: 'letter' | 'report' }) =>
  call<Letter>(tok, 'POST', '/letters', { kind: 'letter', ...l });

export const createTemplate = (tok: string, t: { name: string; body: string }) =>
  call<{ id: number }>(tok, 'POST', '/templates', t);

// Polls the letter's own row until it is ready (render takes 2-6 s); not a fixed sleep.
export async function publishAndWaitReady(tok: string, id: number, timeoutMs = 20_000) {
  await call(tok, 'POST', `/letters/${id}/publish`);
  const until = Date.now() + timeoutMs;
  for (;;) {
    const l = await call<Letter>(tok, 'GET', `/letters/${id}`);
    if (l.status === 'ready') return l;
    if (l.status === 'failed' || Date.now() > until) throw new Error(`letter ${id} ended ${l.status}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

// The real OAuth dance over HTTP: crm login, authorize (allow), then POST /crm/connect with the code.
export async function crmConnect(portalTok: string) {
  const redirectUri = `${URLS.portal}/crm/callback`;
  const lr = await fetch(`${INTERNAL.crm}/login`, {
    method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ email: CRM_USER.email, password: CRM_USER.password, next: '/' }),
  });
  const cookie = lr.headers.getSetCookie().map((s) => s.split(';')[0]).find((s) => s.startsWith('crm_session='));
  if (!cookie) throw new Error(`crm login failed (${lr.status})`);
  const ar = await fetch(`${INTERNAL.crm}/authorize`, {
    method: 'POST', redirect: 'manual', headers: { Cookie: cookie },
    body: new URLSearchParams({ redirect_uri: redirectUri, state: crypto.randomUUID(), decision: 'allow' }),
  });
  const loc = ar.headers.get('location');
  const code = loc ? new URL(loc).searchParams.get('code') : null;
  if (!code) throw new Error(`crm authorize gave no code (${ar.status})`);
  return call(portalTok, 'POST', '/crm/connect', { code, redirectUri });
}
