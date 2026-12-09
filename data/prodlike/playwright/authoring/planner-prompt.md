Use the playwright-test-planner subagent to write a test plan for the prod-like suite.

Source of truth: ../../prodlike/SUITE.md (read it fully: rules + the 18 tests L1-L6, C1-C3, A1-A5, S1-S4). The plan must contain exactly those 18 scenarios, grouped by product group (letters, crm, auth, settings), keeping each row's steps and assertions exactly (no extra scenarios, no dropped assertions).

Context the planner needs:
- Seed file: seed.spec.ts (project "seed"). It signs the admin app in as this worker's w-admin. Read fixtures.ts: fixtures `crew` (w-admin owner, w-pa / w-pb portal users, per worker), `data` (API preconditions as w-admin: uid(), letter(), publish(), waitReady(), readyLetter(), template(), user(role), crmConnect()), `session` (session.admin(account?) / session.portal(account?) open isolated, already-signed-in pages; no account = sign-in form), `signIn(page, email, password)`, `urls`.
- Admin app is at urls.admin, portal at urls.portal, CRM at urls.crm. The stack is shared with other users and background noise: tests must find their own rows by unique title (type it into "Search letters"), never rely on counts/positions.
- Explore the real UI from the seed (letters page, Templates, Team, Settings nav; portal inbox, letter view, CRM connect) so the plan names the real labels, buttons and messages.

Save the plan with planner_save_plan to specs/prodlike.plan.md. For each scenario note which preconditions use `data.*` and which session(s) it needs.
