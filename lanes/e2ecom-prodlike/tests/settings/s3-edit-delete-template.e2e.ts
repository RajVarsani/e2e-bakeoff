import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { createTemplate } from '../../support/api.ts';
import { expect, openAdmin, test } from '../../support/fixtures.ts';

describe('settings', { tags: ['settings'] }, () => {
  test('S3 edit and delete template', async ({ app, agent, screen, crew, scope }) => {
    const s = scope('S3');
    const n1 = s.name('before');
    const n2 = s.name('after');
    await createTemplate(crew.admin.token, { name: n1, body: 'e2ecom S3 template body' });

    await openAdmin(app, screen, crew.admin);
    await agent.act('open the Templates page');
    await agent.act('edit the template {from}, rename it to {to}, and save the changes', {
      params: { from: unique(n1), to: unique(n2) },
    });
    await screen.getByRole('cell', n2).waitFor();
    await agent.act('delete the template {name} and confirm', { params: { name: unique(n2) } });
    await screen.getByRole('heading', 'New template').waitFor();
    await expect(screen.getByRole('cell', n2)).toHaveCount(0);
    await expect(screen.getByRole('cell', n1)).toHaveCount(0);
  });
});
