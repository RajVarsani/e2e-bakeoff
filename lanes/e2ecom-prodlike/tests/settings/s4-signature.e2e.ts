import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, findLetter, searchLetters, openAdmin, openPortal, recipient, test, URLS } from '../../support/fixtures.ts';

describe('settings', { tags: ['settings'] }, () => {
  test('S4 signature on rendered letter', async ({ app, agent, screen, browser, crew, scope }) => {
    const s = scope('S4');
    const e = await s.member('editor', 'e');
    const signature = `Regards, ${s.name('sig')}`;
    const title = s.name('signed');
    const body = `Signed body ${s.name('b')}`;
    await openAdmin(app, screen, e);
    await agent.act('open Settings');
    await agent.act('set the signature to {signature} and save the settings', { params: { signature: unique(signature) } });
    await screen.getByRole('status').filter({ hasText: 'Settings saved' }).waitFor();
    await app.open(URLS.admin);
    await searchLetters(screen, title);
    await agent.act('create a new letter titled {title} with body {body} for recipient {recipient}', {
      params: { title: unique(title), body: unique(body), recipient: unique(recipient(crew.pa)) },
    });
    await findLetter(screen, title);
    await agent.act('publish the letter {title}', { params: { title: unique(title) } });
    await screen.getByRole('row').filter({ hasText: title }).getByText('ready').waitFor({ timeout: 15_000 });

    await openPortal(browser, screen, crew.pa);
    await screen.getByRole('row').filter({ hasText: title }).getByText('ready').waitFor();
    await agent.act('open the letter {title}', { params: { title: unique(title) } });
    const content = screen.getByRole('article', 'Letter content');
    await expect(content).toContainText(body);
    await expect(content).toContainText(signature);
  });
});
