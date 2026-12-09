import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, openAdmin, test } from '../../support/fixtures.ts';

describe('settings', { tags: ['settings'] }, () => {
  test('S1 create template', async ({ app, agent, screen, crew, scope }) => {
    const s = scope('S1');
    const name = s.name('tpl');
    const first = `Dear client ${s.name('l1')}`;
    await openAdmin(app, screen, crew.admin);
    await agent.act('open the Templates page');
    await agent.act('save a new template named {name} whose body has two lines: {line1}, then on the next line {line2}', {
      params: { name: unique(name), line1: unique(first), line2: 'Second line of the template' },
    });
    const row = screen.getByRole('row').filter({ hasText: name });
    await expect(row.getByRole('cell', first)).toBeVisible();
    await expect(row).not.toContainText('Second line of the template');
  });
});
