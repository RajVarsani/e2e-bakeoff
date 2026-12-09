import { describe } from '@e2e-dev/web';
import { crmConnect } from '../../support/api.ts';
import { expect, signIn, test, URLS } from '../../support/fixtures.ts';

describe('crm', { tags: ['crm'] }, () => {
  test('C3 disconnect', async ({ browser, agent, screen, scope }) => {
    const p = await scope('C3').member('portal', 'p');
    await crmConnect(p.token);
    await browser.goto(URLS.portal);
    await signIn(screen, p);
    await screen.getByRole('status').filter({ hasText: 'CRM connected' }).waitFor();
    await agent.act('disconnect the CRM');
    await expect(screen.getByRole('button', 'Connect CRM')).toBeVisible();
    await expect(screen.getByRole('list', 'CRM clients')).toHaveCount(0);
  });
});
