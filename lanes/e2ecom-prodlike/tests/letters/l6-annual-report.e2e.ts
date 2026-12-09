import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, findLetter, searchLetters, openAdmin, openPortal, recipient, test } from '../../support/fixtures.ts';

describe('letters', { tags: ['letters'] }, () => {
  test('L6 annual report (long pole)', async ({ app, agent, screen, browser, crew, scope }) => {
    const s = scope('L6');
    const title = s.name('report');
    const body = `Report body ${s.name('b')}`;
    await openAdmin(app, screen, crew.admin);
    await searchLetters(screen, title);
    await agent.act('create a new letter of type Annual report titled {title} with body {body} for recipient {recipient}', {
      params: { title: unique(title), body: unique(body), recipient: unique(recipient(crew.pa)) },
    });
    const row = await findLetter(screen, title);
    await row.getByRole('button', 'Generate').tap();
    await row.getByText('rendering').waitFor();
    await row.getByText('ready').waitFor({ timeout: 60_000 });

    await openPortal(browser, screen, crew.pa);
    await screen.getByRole('row').filter({ hasText: title }).getByText('ready').waitFor();
    await agent.act('open the letter {title}', { params: { title: unique(title) } });
    const content = screen.getByRole('article', 'Letter content');
    await expect(content).toContainText(`Annual report for ${crew.pa.name}`);
    await expect(content).toContainText(body);
  });
});
