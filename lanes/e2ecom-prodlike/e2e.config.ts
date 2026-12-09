import { defineConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { anthropic } from '@ai-sdk/anthropic';
import { CRM_USER, URLS } from './support/env.ts';
import { prodRun } from './support/run-service.ts';
import { prodlikeResults } from './support/results.ts';

// Targets the long-lived prod-like stack the harness points at (offset 700). No app.command: nothing is booted here.
export default defineConfig({
  projectId: 'e2ecom-prodlike',
  agents: { default: { model: anthropic('claude-sonnet-5-5') } },
  services: { prodRun },
  credentials: { crm: { username: CRM_USER.email, password: CRM_USER.password } },
  targets: [{ name: 'web', engine: web(), app: { url: URLS.admin, identity: 'letters-admin' } }],
  tests: 'tests/**/*.e2e.ts',
  workers: Number(process.env.E2E_WORKERS ?? 4),
  retries: process.env.CI ? 1 : 0,
  timeout: 150_000,
  reporters: ['list', 'junit', prodlikeResults()],
  // Measured runs replay the committed cache without rewriting it (E2ECOM_CACHE=read-only); CI is read-only by default.
  ...(process.env.E2ECOM_CACHE ? { cache: { mode: process.env.E2ECOM_CACHE as 'read-only' | 'read-write' | 'off' } } : {}),
  trace: 'retain-on-failure',
  video: 'off',
});
