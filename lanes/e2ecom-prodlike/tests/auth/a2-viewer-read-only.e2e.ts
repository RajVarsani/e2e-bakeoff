import { unique } from 'e2e';
import { describe } from '@e2e-dev/web';
import { expect, openAdmin, signIn, test, URLS } from '../../support/fixtures.ts';

describe('auth', { tags: ['auth'] }, () => {
  test('A2 viewer is read-only', async ({ app, agent, screen, crew, scope }) => {
    const s = scope('A2');
    const viewer = { name: s.name('viewer'), email: s.email('viewer'), password: crew.admin.password };
    await openAdmin(app, screen, crew.admin);
    await agent.act('open the Team page');
    await agent.act('add a user named {name} with email {email}, role Viewer and password {password}', {
      params: { name: unique(viewer.name), email: unique(viewer.email), password: unique(viewer.password) },
    });
    await screen.getByRole('row').filter({ hasText: viewer.email }).getByText('viewer').waitFor();
    await agent.act('sign out');
    await app.open(URLS.admin);
    await signIn(screen, viewer);
    await screen.getByRole('heading', 'Letters Admin').waitFor();
    await expect(screen.getByText('You have read-only access.')).toBeVisible();
    await expect(screen.getByRole('button', 'Save draft')).toHaveCount(0);
    await expect(screen.getByRole('button', 'Send to client')).toHaveCount(0);
    await expect(screen.getByRole('link', 'Team')).toHaveCount(0);
  });
});
