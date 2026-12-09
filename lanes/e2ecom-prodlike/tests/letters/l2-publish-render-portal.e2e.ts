import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, findLetter, searchLetters, openAdmin, openPortal, recipient, test } from '../../support/fixtures.ts';

describe('letters', { tags: ['letters'] }, () => {
  test('L2 publish, render, portal', async ({ app, agent, screen, browser, crew, scope }) => {
    const s = scope('L2');
    const title = s.name('publish');
    const body = `Body ${s.name('b')}`;
    await openAdmin(app, screen, crew.admin);
    await searchLetters(screen, title);
    await agent.act('create a new letter titled {title} with body {body} for recipient {recipient}', {
      params: { title: unique(title), body: unique(body), recipient: unique(recipient(crew.pa)) },
    });
    const row = await findLetter(screen, title);
    // Send to client stays a locator tap so the short-lived `rendering` state is observed right after the click.
    await row.getByRole('button', 'Send to client').tap();
    await row.getByText('rendering').waitFor();
    await row.getByText('ready').waitFor({ timeout: 15_000 });

    await openPortal(browser, screen, crew.pa);
    const inboxRow = screen.getByRole('row').filter({ hasText: title });
    await inboxRow.getByText('ready').waitFor();
    await agent.act('open the letter {title}', { params: { title: unique(title) } });
    await expect(screen.getByRole('article', 'Letter content')).toContainText(body);
  });
});
