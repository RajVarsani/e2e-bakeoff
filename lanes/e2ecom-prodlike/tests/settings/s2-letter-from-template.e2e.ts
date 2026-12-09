import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { createTemplate } from '../../support/api.ts';
import { expect, findLetter, searchLetters, openAdmin, recipient, test } from '../../support/fixtures.ts';

describe('settings', { tags: ['settings'] }, () => {
  test('S2 letter from template', async ({ app, agent, screen, crew, scope }) => {
    const s = scope('S2');
    const tpl = s.name('tpl');
    const body = `Template body ${s.name('b')}`;
    const title = s.name('letter');
    await createTemplate(crew.admin.token, { name: tpl, body });

    await openAdmin(app, screen, crew.admin);
    await searchLetters(screen, title);
    await agent.act('in the New letter form, choose {template} under "Start from template"', { params: { template: unique(tpl) } });
    await screen.getByRole('form', 'New letter').getByDisplayValue(body).waitFor();
    await agent.act('enter the title {title}, choose recipient {recipient}, and create the letter', {
      params: { title: unique(title), recipient: unique(recipient(crew.pa)) },
    });
    await findLetter(screen, title);
    await agent.act('edit the letter {title} addressed to {recipient}', { params: { title: unique(title), recipient: unique(recipient(crew.pa)) } });
    await expect(screen.getByRole('form', 'Edit letter').getByLabel('Body')).toHaveValue(body);
  });
});
