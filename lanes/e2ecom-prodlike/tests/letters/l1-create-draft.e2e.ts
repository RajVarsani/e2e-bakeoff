import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, findLetter, searchLetters, openAdmin, recipient, test } from '../../support/fixtures.ts';

describe('letters', { tags: ['letters'] }, () => {
  test('L1 create draft', async ({ app, agent, screen, crew, scope }) => {
    const s = scope('L1');
    const title = s.name('draft');
    await openAdmin(app, screen, crew.admin);
    await searchLetters(screen, title);
    await agent.act('create a new letter titled {title} with body {body} for recipient {recipient}', {
      params: { title: unique(title), body: 'Draft body for L1', recipient: unique(recipient(crew.pa)) },
    });
    const row = await findLetter(screen, title);
    await expect(screen.getByRole('row').filter({ hasText: title })).toHaveCount(1);
    await expect(row.getByText('draft')).toBeVisible();
    await expect(row.getByText(crew.pa.name)).toBeVisible();
  });
});
