import { appendFileSync, mkdirSync } from 'node:fs';
import { test as base } from '@e2e-dev/web';
import { expect } from 'e2e';
import { addMember, login, ownerToken } from './api.ts';
import { PASSWORD, RUN_DIR, RUN_ID, TAG, URLS } from './env.ts';

export type Account = { id: number; email: string; name: string; password: string; token: string };
export type Crew = { slot: number; admin: Account; pa: Account; pb: Account };
export type Scope = {
  /** `e2e-<runId>-<testId>-<suffix>`, unique per attempt. */
  name(suffix: string): string;
  email(who: string): string;
  /** Creates a firm user through POST /team as w-admin (an owner). */
  member(role: 'editor' | 'viewer' | 'portal', who: string): Promise<Account>;
};

/** The Recipient option label the admin form shows: `<name> (<email>)`. */
export const recipient = (a: { name: string; email: string }) => `${a.name} (${a.email})`;
const rand = () => Math.random().toString(36).slice(2, 6);
const mail = (who: string) => `${TAG}-${who}@e2e.example.test`.toLowerCase();

export const test = base.extend<{ scope: (testId: string) => Scope }, { crew: Crew }>({
  // Per-worker users: w<N>-admin (owner), w<N>-pa and w<N>-pb (portal), created once per worker process.
  crew: [async ({}, use) => {
    if (!RUN_ID) throw new Error('E2E_RUN_ID is not set; run through prodlike/harness/run.ts');
    mkdirSync(RUN_DIR, { recursive: true });
    let slot = 1;
    for (;; slot++) { try { mkdirSync(`${RUN_DIR}/slot-${slot}`); break; } catch {} }
    const owner = await ownerToken();
    const make = async (who: string, name: string, role: 'owner' | 'portal'): Promise<Account> => {
      const email = mail(`w${slot}-${who}`);
      const m = await addMember(owner, { name: `${name} ${RUN_ID}`, email, role, password: PASSWORD });
      return { id: m.id, email, name: m.name, password: PASSWORD, token: await login(email, PASSWORD, role === 'portal' ? 'portal' : 'admin') };
    };
    const admin = await make('admin', `W${slot} Admin`, 'owner');
    const [pa, pb] = await Promise.all([make('pa', `W${slot} Portal A`, 'portal'), make('pb', `W${slot} Portal B`, 'portal')]);
    await use({ slot, admin, pa, pb });
  }, { scope: 'worker' }],

  // Test-scoped helper; also records which worker ran which test for the results converter.
  scope: async ({ crew }, use) => {
    let id = '';
    const start = Date.now();
    const at = rand();
    await use((testId: string) => {
      id = testId;
      const s = (x: string) => `${TAG}-${testId}-${x}-${at}`.toLowerCase();
      return {
        name: s,
        email: (who) => mail(`${testId}-${who}-${at}`),
        member: async (role, who) => {
          const email = mail(`${testId}-${who}-${at}`);
          const m = await addMember(crew.admin.token, { name: s(who), email, role, password: PASSWORD });
          return { id: m.id, email, name: m.name, password: PASSWORD, token: await login(email, PASSWORD, role === 'portal' ? 'portal' : 'admin') };
        },
      };
    });
    if (id) appendFileSync(`${RUN_DIR}/marks.jsonl`, `${JSON.stringify({ id, worker: crew.slot, pid: process.pid, start, end: Date.now() })}\n`);
  },
});

type Screen = any;
type App = any;
type Browser = any;

// Sign-in is setup mechanics for most tests, so it uses plain locators.
export async function signIn(screen: Screen, who: { email: string; password: string }) {
  await screen.getByLabel('Email').fill(who.email);
  await screen.getByLabel('Password').fill(who.password);
  await screen.getByRole('button', 'Sign in').tap();
}
export async function openAdmin(app: App, screen: Screen, who: { email: string; password: string; name?: string }) {
  await app.open(URLS.admin);
  await signIn(screen, who);
  await screen.getByRole('heading', 'Letters Admin').waitFor();
}
export async function openPortal(browser: Browser, screen: Screen, who: { email: string; password: string }) {
  await browser.newTab();
  await browser.goto(URLS.portal);
  await signIn(screen, who);
  await screen.getByRole('heading', 'Inbox').waitFor();
}
/** Narrows the admin letters table to one title before a create, so only this test's row can change on screen. */
export async function searchLetters(screen: Screen, title: string) {
  await screen.getByLabel('Search letters').fill(title);
  await screen.getByText('No letters match.').waitFor();
}
/** The admin letters table narrowed to one title via "Search letters". */
export async function findLetter(screen: Screen, title: string) {
  await screen.getByLabel('Search letters').fill(title);
  const row = screen.getByRole('row').filter({ hasText: title });
  await row.waitFor();
  return row;
}

export { expect, URLS };
