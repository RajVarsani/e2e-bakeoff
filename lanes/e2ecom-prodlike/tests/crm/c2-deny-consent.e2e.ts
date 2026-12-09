import { describe } from '@e2e-dev/web';
import { credentials } from 'e2e';
import { expect, signIn, test, URLS } from '../../support/fixtures.ts';

describe('crm', { tags: ['crm'] }, () => {
  test('C2 deny consent', async ({ browser, agent, screen, scope }) => {
    const crm = credentials.user('crm');
    const p = await scope('C2').member('portal', 'p');
    await browser.goto(URLS.portal);
    await signIn(screen, p);
    await screen.getByRole('heading', 'Inbox').waitFor();
    await agent.act('connect the CRM: sign in to the CRM with email {email} and password {password}, then deny access', {
      params: { email: crm.username, password: crm.password },
    });
    await screen.getByRole('status').filter({ hasText: 'CRM connection failed' }).waitFor();
    await agent.act('go back to the portal inbox');
    await screen.getByRole('heading', 'Inbox').waitFor();
    await expect(screen.getByRole('button', 'Connect CRM')).toBeVisible();
  });
});
