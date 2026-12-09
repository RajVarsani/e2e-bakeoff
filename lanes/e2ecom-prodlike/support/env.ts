import { tmpdir } from 'node:os';

// Everything comes from the harness env (prodlike/harness/run.ts); defaults are the offset-700 prod stack.
const off = Number(process.env.PORT_OFFSET ?? 700);
const port = (n: number) => 5100 + off + n;
const e = process.env;

export const RUN_ID = e.E2E_RUN_ID ?? '';
export const TAG = (e.E2E_TAG ?? `e2e-${RUN_ID}`).toLowerCase();
export const URLS = {
  api: e.E2E_API_URL ?? `http://api.localhost:${port(0)}`,
  admin: e.E2E_ADMIN_URL ?? `http://admin.localhost:${port(1)}`,
  portal: e.E2E_PORTAL_URL ?? `http://portal.localhost:${port(2)}`,
  crm: e.E2E_CRM_URL ?? `http://crm.localhost:${port(3)}`,
};
// Node fetch from the test process goes to 127.0.0.1 directly.
export const INTERNAL = { api: `http://127.0.0.1:${port(0)}`, crm: `http://127.0.0.1:${port(3)}` };
export const OWNER = {
  email: (e.E2E_OWNER_EMAIL ?? 'e2e-owner@example.test').toLowerCase(),
  password: e.E2E_OWNER_PASSWORD ?? 'e2e-owner-pass-1',
};
export const CRM_USER = { email: 'crm.user@example.test', password: 'crm-pass-1' };
export const PASSWORD = `pw-${RUN_ID}`;
// Per-run scratch dir shared by the runner and its workers (worker slots, test->worker marks).
export const RUN_DIR = `${tmpdir()}/e2ecom-prodlike-${RUN_ID}`;
