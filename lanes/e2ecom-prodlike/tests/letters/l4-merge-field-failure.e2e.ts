import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, findLetter, searchLetters, openAdmin, openPortal, recipient, test } from '../../support/fixtures.ts';

describe('letters', { tags: ['letters'] }, () => {
  test('L4 merge field failure', async ({ app, agent, screen, browser, crew, scope }) => {
    const s = scope('L4');
    const title = s.name('merge');
    await openAdmin(app, screen, crew.admin);
    await searchLetters(screen, title);
    await agent.act('create a new letter titled {title} with body {body} for recipient {recipient}', {
      params: { title: unique(title), body: 'Hello {{client.missing}}', recipient: unique(recipient(crew.pa)) },
    });
    await findLetter(screen, title);
    await agent.act('publish the letter {title}', { params: { title: unique(title) } });
    const row = screen.getByRole('row').filter({ hasText: title });
    await row.getByText('failed').waitFor({ timeout: 15_000 });

    await openPortal(browser, screen, crew.pa);
    const inboxRow = screen.getByRole('row').filter({ hasText: title });
    await inboxRow.getByText('failed').waitFor();
    await expect(inboxRow.getByRole('link')).toHaveCount(0);
    const tabs = browser.tabs();
    await tabs[0].activate();
    await expect(row.getByText('Unknown merge field: {{client.missing}}')).toBeVisible();
    await expect(row.getByRole('button', 'Retry')).toBeVisible();
  });
});
