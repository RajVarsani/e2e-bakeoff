import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { createLetter } from '../../support/api.ts';
import { expect, findLetter, openAdmin, test } from '../../support/fixtures.ts';

describe('letters', { tags: ['letters'] }, () => {
  test('L5 delete draft', async ({ app, agent, screen, crew, scope }) => {
    const s = scope('L5');
    const title = s.name('delete');
    await createLetter(crew.admin.token, { title, body: 'Draft to delete', recipientId: crew.pa.id });

    await openAdmin(app, screen, crew.admin);
    await findLetter(screen, title);
    await agent.act('delete the letter {title} and confirm the "Delete letter?" dialog', { params: { title: unique(title) } });
    await expect(screen.getByText('No letters match.')).toBeVisible();
    await expect(screen.getByLabel('Search letters')).toHaveValue(title);
  });
});
