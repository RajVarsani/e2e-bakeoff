import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { createLetter, publishAndWaitReady } from '../../support/api.ts';
import { expect, findLetter, openAdmin, openPortal, test, URLS } from '../../support/fixtures.ts';

describe('letters', { tags: ['letters'] }, () => {
  test('L3 edit published', async ({ app, agent, screen, browser, crew, scope }) => {
    const s = scope('L3');
    const title = s.name('edit');
    const b1 = `First ${s.name('b1')}`;
    const b2 = `Second ${s.name('b2')}`;
    const l = await createLetter(crew.admin.token, { title, body: b1, recipientId: crew.pa.id });
    await publishAndWaitReady(crew.admin.token, l.id);

    await openAdmin(app, screen, crew.admin);
    await findLetter(screen, title);
    await agent.act('edit the letter {title}, replace its body with {body}, and save the changes', {
      params: { title: unique(title), body: unique(b2) },
    });
    const row = screen.getByRole('row').filter({ hasText: title });
    await row.getByText('ready').waitFor({ timeout: 15_000 });

    await openPortal(browser, screen, crew.pa);
    await browser.goto(`${URLS.portal}/letters/${l.id}`);
    const content = screen.getByRole('article', 'Letter content');
    await expect(content).toContainText(b2, { timeout: 15_000 });
    await expect(content).not.toContainText(b1);
  });
});
