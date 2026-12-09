import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, test, URLS } from '../../support/fixtures.ts';

describe('auth', { tags: ['auth'] }, () => {
  test('A5 portal user blocked from admin', async ({ app, agent, screen, crew, scope }) => {
    scope('A5');
    await app.open(URLS.admin);
    await agent.act('sign in with email {email} and password {password}', {
      params: { email: unique(crew.pa.email), password: unique(crew.pa.password) },
    });
    await expect(screen.getByRole('alert')).toHaveText('This account cannot access admin');
  });
});
