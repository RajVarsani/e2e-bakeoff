import { describe } from '@e2e-dev/web';
import { createLetter, publishAndWaitReady } from '../../support/api.ts';
import { expect, signIn, test, URLS } from '../../support/fixtures.ts';

describe('auth', { tags: ['auth'] }, () => {
  test('A4 portal isolation', async ({ browser, screen, crew, scope }) => {
    const title = scope('A4').name('private');
    const l = await createLetter(crew.admin.token, { title, body: 'For Portal A only', recipientId: crew.pa.id });
    await publishAndWaitReady(crew.admin.token, l.id);

    await browser.goto(URLS.portal);
    const inbox = browser.waitForResponse((r: any) => new URL(r.url).pathname === '/inbox' && r.status === 200);
    await signIn(screen, crew.pb);
    await inbox;
    await screen.getByRole('heading', 'Inbox').waitFor();
    await expect(screen.getByText(title)).toHaveCount(0);
    await browser.goto(`${URLS.portal}/letters/${l.id}`);
    await expect(screen.getByText('Letter not found.')).toBeVisible();
    await expect(screen.getByRole('article', 'Letter content')).toHaveCount(0);
  });
});
