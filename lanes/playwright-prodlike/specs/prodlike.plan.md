# Prod-like suite test plan

## Application Overview

18 tests in 4 product groups (letters, crm, auth, settings) against one long-lived shared prod-like stack (api 5800, admin 5801, portal 5802, crm 5803; TEST_MODE=0) with a pre-populated dirty DB and background noise. Source: prodlike/SUITE.md.

Rules
- Run tag: E2E_RUN_ID is set by the harness; tag = e2e-<runId>. Every created entity carries the tag in its title/name/email: e2e-<runId>-<testId>-<suffix> (use data.uid()); emails e2e-<runId>-<who>@e2e.example.test, lowercase.
- Own data only: a test creates its own data (UI or API), finds it by its unique title (admin: type the title into "Search letters"), and asserts only on it. Never assert on global counts, list position, "No letters yet" or DB emptiness.
- No /test/* or /ops/* calls, no direct sqlite, no touching untagged data. Preconditions go through the normal HTTP API via the data fixture.
- No fixed sleeps. Use web-first assertions and polling. Letter render takes 2-6 s; annual report 25-35 s.
- Cleanup after the run: bun prodlike/cleanup.ts <runId>.

Fixtures (fixtures.ts): crew (per worker: w-admin owner, w-pa and w-pb portal users); data.uid(), letter(), publish(), waitReady(), readyLetter(), template(), user(role), crmConnect(); session.admin(account?) and session.portal(account?) open isolated signed-in pages (no account gives the sign-in form); signIn(page, email, password); urls.admin/portal/crm. All data.* calls act as w-admin.

Real UI labels (explored): Admin header "Letters Admin" with user name and "Sign out"; nav links Letters, Templates, Team, Settings. Letters page: form "New letter" (Type: Letter/Annual report; Start from template; Title; Body; Recipient, options show "Name (email)"; button "Create letter"); "Search letters" searchbox; table columns Title, Type, Recipient, Status, Actions. Templates: form "New template" (Name, Body, "Save template"); table Name/Body/Actions with Edit and Delete. Team: form "Add user" (Name, Email, Role Owner/Editor/Viewer/Portal, Password, "Add user"). Settings: form "Settings" (Display name, Signature, "Save settings"). Sign-in form is role form "Sign in" (Email, Password, "Sign in"). Portal title is "Letters Portal".

## Test Scenarios

### 1. Letters

**Seed:** `seed.spec.ts`

#### 1.1. L1 create draft

**File:** `tests/letters/l1-create-draft.spec.ts`

**Steps:**
  1. Session: session.admin(crew.admin). T = data.uid(). No data.* preconditions. Admin (w-admin) creates letter title T, recipient w-pa through the New letter form (Create letter).
  2. Type T into Search letters.
    - expect: Exactly one row for T
    - expect: Status is `draft`
    - expect: Recipient shows the w-pa name

#### 1.2. L2 publish, render, portal

**File:** `tests/letters/l2-publish-render-portal.spec.ts`

**Steps:**
  1. Sessions: session.admin(crew.admin), session.portal(crew.pa). T = data.uid(), body B. Create letter T body B to w-pa (UI), search T, click Publish.
    - expect: Row goes `rendering` then `ready` (15 s)
  2. Portal as w-pa: find inbox row T, open it.
    - expect: Inbox row T is `ready`
    - expect: Content contains B

#### 1.3. L3 edit published

**File:** `tests/letters/l3-edit-published.spec.ts`

**Steps:**
  1. Sessions: session.admin(crew.admin), session.portal(crew.pa). Precondition via data.readyLetter({title:T, body:B1, recipient:crew.pa}): letter T body B1 to w-pa published and `ready`. Admin: search T, Edit, set body B2, Save changes.
    - expect: Row returns to `ready` after the edit
  2. Portal as w-pa: open letter T.
    - expect: Letter view shows B2 and not B1

#### 1.4. L4 merge field failure

**File:** `tests/letters/l4-merge-field-failure.spec.ts`

**Steps:**
  1. Sessions: session.admin(crew.admin), session.portal(crew.pa). Create letter T body `Hello {{client.missing}}` to w-pa (UI), click Publish.
    - expect: Row ends `failed`
    - expect: Row shows `Unknown merge field: {{client.missing}}`
    - expect: Row shows a Retry button
  2. Portal as w-pa: view inbox.
    - expect: T listed `failed`
    - expect: T is not a link

#### 1.5. L5 delete draft

**File:** `tests/letters/l5-delete-draft.spec.ts`

**Steps:**
  1. Session: session.admin(crew.admin). Precondition via data.letter({title:T, body, recipient:crew.pa}): draft T. Admin searches T, clicks Delete on T, dialog "Delete letter?" appears, confirm Delete.
  2. Search T.
    - expect: "No letters match." is shown

#### 1.6. L6 annual report (long pole)

**File:** `tests/letters/l6-annual-report.spec.ts`

**Steps:**
  1. Sessions: session.admin(crew.admin), session.portal(crew.pa). Mark test slow (>60 s). Create with Type "Annual report", title T, body B, recipient w-pa; click Generate.
    - expect: Row `rendering` then `ready` (timeout 60 s)
  2. Portal as w-pa: open T.
    - expect: Content contains `Annual report for <w-pa name>` and B

### 2. CRM

**Seed:** `seed.spec.ts`

#### 2.1. C1 connect via OAuth

**File:** `tests/crm/c1-connect-oauth.spec.ts`

**Steps:**
  1. Precondition via data.user('portal'): new portal user P. Session: session.portal(P). Click Connect CRM; on crm sign in `crm.user@example.test` / `crm-pass-1`; click Allow.
    - expect: Back on portal origin
    - expect: "CRM connected" shown
    - expect: Clients list has Jordan Lee, Sam Patel, Riley Chen
    - expect: Origins visited in order: portal, crm, portal

#### 2.2. C2 deny consent

**File:** `tests/crm/c2-deny-consent.spec.ts`

**Steps:**
  1. Precondition via data.user('portal'): new portal user P. Session: session.portal(P). Connect CRM, crm sign in, click Deny.
    - expect: Portal shows "CRM connection failed"
    - expect: Back at inbox, "Connect CRM" still shown

#### 2.3. C3 disconnect

**File:** `tests/crm/c3-disconnect.spec.ts`

**Steps:**
  1. Precondition: data.user('portal') gives new portal user P, connected via data.crmConnect(P) (or UI flow). Session: session.portal(P). Click Disconnect CRM.
    - expect: "Connect CRM" shown
    - expect: No clients list

### 3. Auth

**Seed:** `seed.spec.ts`

#### 3.1. A1 admin login negative then positive

**File:** `tests/auth/a1-admin-login.spec.ts`

**Steps:**
  1. Session: session.admin() (sign-in form, no account). Sign in as w-admin with a wrong password (signIn).
    - expect: Alert "Invalid email or password"
    - expect: Still on the sign-in form
  2. Sign in as w-admin with the right password.
    - expect: Header "Letters Admin" visible
    - expect: The user's name visible

#### 3.2. A2 viewer is read-only

**File:** `tests/auth/a2-viewer-read-only.spec.ts`

**Steps:**
  1. Session: session.admin(crew.admin), then session.admin() or the same page after Sign out for the viewer. No data.* preconditions; unique name/email via data.uid()/tagged email. w-admin opens Team, fills Add user (name, email, role Viewer, password), clicks Add user.
    - expect: Row listed with role `viewer`
  2. Click Sign out, sign in as the viewer.
    - expect: "You have read-only access." shown
    - expect: No "Create letter" button
    - expect: No Publish button
    - expect: No Team nav link

#### 3.3. A3 disabled user cannot sign in

**File:** `tests/auth/a3-disabled-user.spec.ts`

**Steps:**
  1. Precondition via data.user('editor'): editor E. Session: session.admin(crew.admin). On Team click Disable on E's row.
    - expect: E's row shows `disabled`
  2. Session: session.admin() (sign-in form). Admin sign-in as E.
    - expect: Alert "Account disabled"

#### 3.4. A4 portal isolation

**File:** `tests/auth/a4-portal-isolation.spec.ts`

**Steps:**
  1. Precondition via data.readyLetter({title:T, body, recipient:crew.pa}): letter T to w-pa published and `ready`. Session: session.portal(crew.pb). View inbox, then go to /letters/<id> with the letter id.
    - expect: Inbox has no T
    - expect: `/letters/<id>` shows "Letter not found." and no content

#### 3.5. A5 portal user blocked from admin

**File:** `tests/auth/a5-portal-blocked-from-admin.spec.ts`

**Steps:**
  1. Session: session.admin() (sign-in form). Admin sign-in as w-pa.
    - expect: Alert "This account cannot access admin"

### 4. Settings

**Seed:** `seed.spec.ts`

#### 4.1. S1 create template

**File:** `tests/settings/s1-create-template.spec.ts`

**Steps:**
  1. Session: session.admin(crew.admin). N = data.uid(), body B. Templates, add name N body B (Save template).
    - expect: N listed with B's first line

#### 4.2. S2 letter from template

**File:** `tests/settings/s2-letter-from-template.spec.ts`

**Steps:**
  1. Precondition via data.template({name:N, body:B}). Session: session.admin(crew.admin). Reload so the template shows. New letter, "Start from template" N, title T, recipient w-pa.
    - expect: Body field was prefilled with B
  2. Click Create letter, search T, Edit T.
    - expect: Edit T shows body B

#### 4.3. S3 edit and delete template

**File:** `tests/settings/s3-edit-delete-template.spec.ts`

**Steps:**
  1. Precondition via data.template({name:N, body}). Session: session.admin(crew.admin). Templates: Edit N, set name N2 (tagged, via data.uid()), save.
    - expect: N2 listed after edit
  2. Delete N2, confirm.
    - expect: After delete neither N nor N2 listed

#### 4.4. S4 signature on rendered letter

**File:** `tests/settings/s4-signature.spec.ts`

**Steps:**
  1. Precondition via data.user('editor'): new editor E. Sessions: session.admin(E), session.portal(crew.pa). Admin as E: Settings, Signature `Regards, <tag>-S4`, click Save settings.
    - expect: "Settings saved"
  2. E creates and publishes letter T body B to w-pa (UI), waits for ready. Portal as w-pa: open T.
    - expect: Content contains B and `Regards, <tag>-S4`
