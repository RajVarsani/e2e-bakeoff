# Prod-like suite spec

One long-lived "prod" stack (PORT_OFFSET=700: api 5800, admin 5801, portal 5802, crm 5803), `TEST_MODE=0` (no `/test/*`, no `forceFail`), pre-populated dirty DB, background noise. Nothing ever wipes it. Every lane implements every test below against it.

## Rules every lane follows

| rule | detail |
|---|---|
| Run tag | `E2E_RUN_ID` is set by the harness (e.g. `pw-1209T1530-ab12`). Tag = `e2e-<runId>`. Every entity a test creates has the tag in its title / name / email: `e2e-<runId>-<testId>-<suffix>`; emails `e2e-<runId>-<who>@e2e.example.test` (lowercase) |
| Bootstrap account | Long-lived owner of "E2E Test Firm": `E2E_OWNER_EMAIL` / `E2E_OWNER_PASSWORD` (default `e2e-owner@example.test` / `e2e-owner-pass-1`). Used only to provision per-worker users and in cleanup |
| Per-worker users | Created via `POST /team` as the bootstrap owner when a worker/lane starts: `w<N>-admin` (role owner), `w<N>-pa` and `w<N>-pb` (role portal), password `pw-<runId>`. Names `W<N> Admin <runId>`, `W<N> Portal A <runId>`, `W<N> Portal B <runId>` |
| Own data only | A test creates its own data (UI or API), finds it by its unique title (admin: type the title in "Search letters"), asserts only on it. Never assert on global counts, "No letters yet", list position or DB emptiness |
| Preconditions | May be set up through the normal HTTP API (`/auth/login`, `/letters`, `/team`, `/templates`, the CRM OAuth dance over HTTP). Never via `/test/*` or `/ops/*` |
| Cleanup | After the run (global teardown or equivalent) delete everything carrying this run's tag via the normal API as the bootstrap owner: letters (search by tag), templates, then users. `bun prodlike/cleanup.ts <runId>` does exactly this and may be called instead |
| Waits | No fixed sleeps for app state. Letter render 2-6 s; annual report 25-35 s |
| Forbidden | `/test/*`, `/ops/*`, direct sqlite, touching untagged data |

## Tests (18, 4 product groups)

| id | group | name | steps | assertions |
|---|---|---|---|---|
| L1 | letters | create draft | Admin (w-admin) creates letter title T, recipient w-pa | Search T: one row, status `draft`, recipient shows w-pa name |
| L2 | letters | publish, render, portal | Create letter T body B to w-pa, click Publish | Row goes `rendering` then `ready` (15 s). Portal as w-pa: inbox row T `ready`; open it, content contains B |
| L3 | letters | edit published | Precondition (API): letter T body B1 to w-pa published and `ready`. Admin Edit, body B2, Save changes | Row returns to `ready` after the edit. Portal letter view shows B2 and not B1 |
| L4 | letters | merge field failure | Create letter T body `Hello {{client.missing}}` to w-pa, Publish | Row ends `failed`, shows `Unknown merge field: {{client.missing}}` and a Retry button. Portal as w-pa: T listed `failed`, not a link |
| L5 | letters | delete draft | Precondition (API): draft T. Admin clicks Delete on T, dialog "Delete letter?", confirm Delete | Search T shows "No letters match." |
| L6 | letters | annual report (long pole) | Create with Type "Annual report", title T, body B, recipient w-pa; click Generate | Row `rendering` then `ready` (timeout 60 s). Portal as w-pa: open T, content contains `Annual report for <w-pa name>` and B |
| C1 | crm | connect via OAuth | Precondition (API): new portal user P. Portal as P, Connect CRM, crm sign in `crm.user@example.test` / `crm-pass-1`, Allow | Back on portal origin; "CRM connected"; clients list has Jordan Lee, Sam Patel, Riley Chen. Origins portal, crm, portal |
| C2 | crm | deny consent | Precondition (API): new portal user P. Connect CRM, crm sign in, Deny | Portal shows "CRM connection failed"; back at inbox, "Connect CRM" still shown |
| C3 | crm | disconnect | Precondition: new portal user P connected (UI flow or OAuth over HTTP). Portal as P, Disconnect CRM | "Connect CRM" shown, no clients list |
| A1 | auth | admin login negative then positive | Admin sign-in as w-admin with a wrong password, then the right one | Alert "Invalid email or password", still on the form; then header "Letters Admin" and the user's name |
| A2 | auth | viewer is read-only | w-admin opens Team, adds user (name, email, role Viewer, password) | Row listed with role `viewer`. Sign out, sign in as the viewer: "You have read-only access." shown, no "Create letter" button, no Publish button, no Team nav |
| A3 | auth | disabled user cannot sign in | Precondition (API): editor E. w-admin on Team clicks Disable on E | E's row shows `disabled`. Admin sign-in as E: alert "Account disabled" |
| A4 | auth | portal isolation | Precondition (API): letter T to w-pa published and `ready`. Portal as w-pb | Inbox has no T. `/letters/<id>` shows "Letter not found." and no content |
| A5 | auth | portal user blocked from admin | Admin sign-in as w-pa | Alert "This account cannot access admin" |
| S1 | settings | create template | Templates, add name N body B | N listed with B's first line |
| S2 | settings | letter from template | Precondition (API): template N body B. New letter, "Start from template" N, title T, recipient w-pa, Create letter | Body field was prefilled with B; Edit T shows body B |
| S3 | settings | edit and delete template | Precondition (API): template N. Edit name to N2, save; Delete N2, confirm | N2 listed after edit; after delete neither N nor N2 listed |
| S4 | settings | signature on rendered letter | Precondition (API): new editor E. Admin as E: Settings, Signature `Regards, <tag>-S4`, Save | "Settings saved". E creates and publishes letter T body B to w-pa; portal as w-pa: content contains B and `Regards, <tag>-S4` |

## Measured per run (harness)

Per-test start and end timestamps (epoch ms), worker or lane id, shard, status, attempts, error; wall time; LLM calls, tokens, $; leftovers after cleanup (`prodlike/leftovers.ts`); foreign mutations (`prodlike/audit-check.ts`). Schema in `prodlike/harness/schema.ts`.
