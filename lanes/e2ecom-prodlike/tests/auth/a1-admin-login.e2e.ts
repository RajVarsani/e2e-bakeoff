import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, test, URLS } from '../../support/fixtures.ts';

describe('auth', { tags: ['auth'] }, () => {
  test('A1 admin login negative then positive', async ({ app, agent, screen, crew, scope }) => {
    scope('A1');
    await app.open(URLS.admin);
    await agent.act('sign in with email {email} and password {password}', {
      params: { email: unique(crew.admin.email), password: 'not-the-password' },
    });
    await screen.getByRole('alert').filter({ hasText: 'Invalid email or password' }).waitFor();
    await screen.getByRole('form', 'Sign in').waitFor();
    await agent.act('sign in again with email {email} and password {password}', {
      params: { email: unique(crew.admin.email), password: unique(crew.admin.password) },
    });
    await expect(screen.getByRole('heading', 'Letters Admin')).toBeVisible();
    await expect(screen.getByText(crew.admin.name, { exact: false })).toBeVisible();
  });
});
