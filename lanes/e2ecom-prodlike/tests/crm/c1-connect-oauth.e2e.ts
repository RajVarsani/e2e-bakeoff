import { describe } from '@e2e-dev/web';
import { credentials } from 'e2e';
import { expect, signIn, test, URLS } from '../../support/fixtures.ts';

describe('crm', { tags: ['crm'] }, () => {
  test('C1 connect via OAuth', async ({ browser, agent, screen, scope }) => {
    const crm = credentials.user('crm');
    const p = await scope('C1').member('portal', 'p');
    await browser.goto(URLS.portal);
    await signIn(screen, p);
    await screen.getByRole('heading', 'Inbox').waitFor();
    const origins = [new URL(await browser.url()).origin];
    await agent.act('connect the CRM: sign in to the CRM with email {email} and password {password}, then allow access', {
      params: { email: crm.username, password: crm.password },
      onAction: async () => {
        const o = new URL(await browser.url()).origin;
        if (o !== origins.at(-1)) origins.push(o);
      },
    });
    await screen.getByRole('status').filter({ hasText: 'CRM connected' }).waitFor();
    const clients = screen.getByRole('list', 'CRM clients');
    for (const name of ['Jordan Lee', 'Sam Patel', 'Riley Chen']) await expect(clients.getByText(name, { exact: false })).toBeVisible();
    await expect(browser).toHaveURL(new RegExp(`^${URLS.portal}/`));
    expect(origins).toEqual([URLS.portal, URLS.crm, URLS.portal]);
  });
});
