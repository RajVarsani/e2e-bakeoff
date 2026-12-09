import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, openAdmin, test } from '../../support/fixtures.ts';

describe('auth', { tags: ['auth'] }, () => {
  test('A3 disabled user cannot sign in', async ({ app, agent, screen, crew, scope }) => {
    const e = await scope('A3').member('editor', 'e');
    await openAdmin(app, screen, crew.admin);
    await agent.act('open the Team page');
    await agent.act('disable the user {name}', { params: { name: unique(e.name) } });
    await screen.getByRole('row').filter({ hasText: e.email }).getByText('disabled').waitFor();
    await agent.act('sign out, then sign in with email {email} and password {password}', {
      params: { email: unique(e.email), password: unique(e.password) },
    });
    await expect(screen.getByRole('alert')).toHaveText('Account disabled');
  });
});
