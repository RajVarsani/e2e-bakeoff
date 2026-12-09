import { z } from "zod";
import { addUser, email, apiCrmConnect, apiLetter, apiTemplate, check, CRM_USER, TAG, urls, type Agent, type Person, type WorkerUsers } from "./lib";

// t(s): tagged title/name; k(s): the <who> part of a tagged email. Both carry the attempt so a retry never sees its own leftovers.
export type Ctx = { a: Agent; u: WorkerUsers; id: string; t: (suffix: string) => string; k: (suffix: string) => string };
export type Test = { id: string; group: "letters" | "crm" | "auth" | "settings"; run: (c: Ctx) => Promise<void> };

const Status = z.enum(["draft", "rendering", "ready", "failed", "other"]);
const Row = z.object({ status: Status, recipient: z.string(), errorText: z.string().nullable(), buttons: z.array(z.string()) });
const Rows = z.object({ loaded: z.boolean(), matches: z.number().describe("how many table rows have exactly this title"), row: Row.nullable(), emptyMessage: z.string().nullable() });
const rowsQ = (title: string) => `In the Letters table, look only at rows whose title is exactly "${title}". How many are there? For the first one give its status label, recipient text, any error message shown under the status (null if none) and the labels of the buttons in its Actions cell (row=null if none). If the table body shows an empty-state message instead of rows, give its text. loaded=false if the table has not loaded.`;

const Inbox = z.object({ loaded: z.boolean(), letters: z.array(z.object({ title: z.string(), status: Status, isLink: z.boolean() })) });
const INBOX_Q = "Read the portal Inbox table: every letter's title, its status label, and whether the title is a clickable link. loaded=false if the inbox is still loading.";
const View = z.object({ loaded: z.boolean(), notFound: z.boolean(), status: z.string().nullable(), content: z.string().nullable() });
const VIEW_Q = "On this letter page: has it finished loading, does it say 'Letter not found.', what status is shown, and what is the exact full text of the letter content area (null if no letter content is shown)?";

// Steps shared by several tests, still natural language.
async function searchLetters(a: Agent, title: string) {
  await a.act("type %q% into the Search letters field", { q: title });
}
// Searches for the title first, so the table (and every later page read) only holds this test's row.
async function newLetter(a: Agent, f: { type?: string; title: string; body: string; recipient: string }) {
  await searchLetters(a, f.title);
  if (f.type) await a.act(`select "${f.type}" in the Type dropdown of the New letter form`);
  await a.act("type %title% into the Title field of the New letter form", { title: f.title });
  await a.act("type %body% into the Body field of the New letter form", { body: f.body });
  await a.act(`select the recipient option starting with "${f.recipient}" in the Recipient dropdown`);
  await a.act("click the Create letter button");
}
async function waitRow(a: Agent, title: string, pred: (r: z.output<typeof Row>) => boolean, label: string, timeoutMs = 20_000, intervalMs = 750) {
  const w = await a.until(label, rowsQ(title), Rows, (d) => d.loaded && d.matches === 1 && !!d.row && pred(d.row), timeoutMs, intervalMs);
  return { row: w.data.row!, seen: w.seen.map((d) => d.row?.status) };
}
async function portalOpen(a: Agent, who: Person, title: string, timeoutMs = 15_000) {
  await a.signedIn("portal", who);
  const inbox = await a.until(`inbox lists ${title} ready`, INBOX_Q, Inbox, (d) => d.loaded && d.letters.some((l) => l.title === title && l.status === "ready"), timeoutMs);
  check(inbox.data.letters.filter((l) => l.title === title).length === 1, "exactly one inbox row for the title");
  await a.act(`click the letter titled "${title}" in the inbox`);
  return (await a.until("letter view", VIEW_Q, View, (d) => d.loaded && (d.notFound || d.status === "ready"))).data;
}
async function adminSignIn(a: Agent, who: { email: string; password: string }) {
  await a.act("type %email% into the Email field", { email: who.email });
  await a.act("type %password% into the Password field", { password: who.password });
  await a.act("click the Sign in button");
}
const SignIn = z.object({ alert: z.string().nullable(), signInFormShown: z.boolean(), header: z.string().nullable(), userName: z.string().nullable() });
const SIGNIN_Q = "Is an error alert shown (its exact text, else null)? Is the Sign in form (email and password) still shown? What is the main header text (null if none besides 'Sign in')? What user name is shown in the header next to Sign out (null if none)?";

export const tests: Test[] = [
  { id: "L1", group: "letters", async run({ a, u, t }) {
    const T = t("draft");
    await a.signedIn("admin", u.admin);
    await newLetter(a, { title: T, body: "Draft body for L1", recipient: u.pa.name });
    const { row } = await waitRow(a, T, () => true, "row listed");
    check(row.status === "draft", `status ${row.status}`);
    check(row.recipient.includes(u.pa.name), `recipient ${row.recipient}`);
  } },

  { id: "L2", group: "letters", async run({ a, u, t }) {
    const T = t("publish"), B = `Body ${t("b")} welcome aboard.`;
    await a.signedIn("admin", u.admin);
    await newLetter(a, { title: T, body: B, recipient: u.pa.name });
    await waitRow(a, T, (r) => r.status === "draft", "draft row");
    const seen = await a.watchText(T);
    await a.act(`click the Publish button in the row for "${T}"`);
    await waitRow(a, T, (r) => r.status === "ready", "rendered", 15_000);
    const lines = await seen();
    check(lines.some((l) => /\brendering\b/.test(l)), `rendering not observed before ready: ${JSON.stringify(lines)}`);
    const v = await portalOpen(a, u.pa, T);
    check(!v.notFound && v.content?.includes(B), `content: ${v.content}`);
  } },

  { id: "L3", group: "letters", async run({ a, u, t }) {
    const T = t("edit"), B1 = `Original ${t("b1")}`, B2 = `Updated ${t("b2")}`;
    await apiLetter(u.admin, T, B1, u.pa, { publish: true });
    await a.signedIn("admin", u.admin);
    await searchLetters(a, T);
    await waitRow(a, T, (r) => r.status === "ready", "ready row");
    await a.act(`click the Edit button in the row for "${T}"`);
    await a.act("replace all text in the Body field of the Edit letter form with %body%", { body: B2 });
    const seen = await a.watchText(T);
    await a.act("click the Save changes button");
    await waitRow(a, T, (r) => r.status === "ready", "re-rendered", 20_000);
    const lines = await seen();
    check(lines.some((l) => /\brendering\b/.test(l)), `re-render not observed after the edit: ${JSON.stringify(lines)}`);
    const v = await portalOpen(a, u.pa, T);
    check(v.content?.includes(B2), `content lacks B2: ${v.content}`);
    check(!v.content?.includes(B1), `content still has B1: ${v.content}`);
  } },

  { id: "L4", group: "letters", async run({ a, u, t }) {
    const T = t("mergefail");
    await a.signedIn("admin", u.admin);
    await newLetter(a, { title: T, body: "Hello {{client.missing}}", recipient: u.pa.name });
    await waitRow(a, T, (r) => r.status === "draft", "draft row");
    await a.act(`click the Publish button in the row for "${T}"`);
    const { row } = await waitRow(a, T, (r) => r.status === "failed" || r.status === "ready", "terminal status", 15_000);
    check(row.status === "failed", `status ${row.status}`);
    check(row.errorText?.includes("Unknown merge field: {{client.missing}}"), `error ${row.errorText}`);
    check(row.buttons.includes("Retry"), `buttons ${row.buttons}`);
    await a.signedIn("portal", u.pa);
    const inbox = await a.until("inbox lists T", INBOX_Q, Inbox, (d) => d.loaded && d.letters.some((l) => l.title === T));
    const r = inbox.data.letters.find((l) => l.title === T)!;
    check(r.status === "failed" && !r.isLink, `portal row ${JSON.stringify(r)}`);
  } },

  { id: "L5", group: "letters", async run({ a, u, t }) {
    const T = t("delete");
    await apiLetter(u.admin, T, "To be deleted", u.pa);
    await a.signedIn("admin", u.admin);
    await searchLetters(a, T);
    await waitRow(a, T, () => true, "row listed");
    await a.act(`click the Delete button in the row for "${T}"`);
    const dlg = await a.extract("Is a confirmation dialog open? What is its heading?", z.object({ open: z.boolean(), heading: z.string().nullable() }));
    check(dlg.open && dlg.heading === "Delete letter?", `dialog ${JSON.stringify(dlg)}`);
    await a.act("click the Delete button inside the Delete letter? dialog");
    const w = await a.until("gone", rowsQ(T), Rows, (d) => d.loaded && d.matches === 0 && !!d.emptyMessage);
    check(w.data.emptyMessage === "No letters match.", `empty message ${w.data.emptyMessage}`);
  } },

  { id: "L6", group: "letters", async run({ a, u, t }) {
    const T = t("report"), B = `Report body ${t("b")}`;
    await a.signedIn("admin", u.admin);
    await newLetter(a, { type: "Annual report", title: T, body: B, recipient: u.pa.name });
    await waitRow(a, T, (r) => r.status === "draft", "draft row");
    await a.act(`click the Generate button in the row for "${T}"`);
    const w = await waitRow(a, T, (r) => r.status === "ready", "report ready", 60_000, 4000);
    check(w.seen.includes("rendering"), `rendering not observed: ${w.seen}`); // a 25-35 s state, seen by the extract polls themselves
    const v = await portalOpen(a, u.pa, T);
    check(v.content?.includes(`Annual report for ${u.pa.name}`), `content: ${v.content}`);
    check(v.content?.includes(B), `content lacks B: ${v.content}`);
  } },

  { id: "C1", group: "crm", async run({ a, t, k }) {
    const P = await addUser(k("p"), `C1 Portal ${TAG}`, "portal");
    await a.clearCookies();
    await a.signedIn("portal", P);
    const origins = [new URL(await a.url()).origin];
    await a.act("click the Connect CRM button");
    await a.until("crm sign-in", "Is a CRM sign-in form with email and password fields shown?", z.object({ shown: z.boolean() }), (d) => d.shown);
    origins.push(new URL(await a.url()).origin);
    await a.act("type %email% into the email field", { email: CRM_USER.email });
    await a.act("type %password% into the password field", { password: CRM_USER.password });
    await a.act("click the button that signs in to the CRM");
    await a.until("consent", "Is a consent screen with an Allow button shown?", z.object({ shown: z.boolean() }), (d) => d.shown);
    await a.act("click Allow");
    const r = await a.until("connected", "Is the status 'CRM connected' shown? List the names of all CRM clients displayed.", z.object({ crmConnected: z.boolean(), clients: z.array(z.string()) }), (d) => d.crmConnected && d.clients.length > 0);
    origins.push(new URL(await a.url()).origin);
    check(JSON.stringify(origins) === JSON.stringify([urls.portal, urls.crm, urls.portal]), `origins ${origins}`);
    for (const n of ["Jordan Lee", "Sam Patel", "Riley Chen"]) check(r.data.clients.some((c) => c.includes(n)), `client ${n} missing: ${r.data.clients}`);
  } },

  { id: "C2", group: "crm", async run({ a, t, k }) {
    const P = await addUser(k("p"), `C2 Portal ${TAG}`, "portal");
    await a.clearCookies();
    await a.signedIn("portal", P);
    await a.act("click the Connect CRM button");
    await a.until("crm sign-in", "Is a CRM sign-in form with email and password fields shown?", z.object({ shown: z.boolean() }), (d) => d.shown);
    await a.act("type %email% into the email field", { email: CRM_USER.email });
    await a.act("type %password% into the password field", { password: CRM_USER.password });
    await a.act("click the button that signs in to the CRM");
    await a.until("consent", "Is a consent screen with a Deny button shown?", z.object({ shown: z.boolean() }), (d) => d.shown);
    await a.act("click Deny");
    await a.until("failed msg", "Is the message 'CRM connection failed' shown?", z.object({ shown: z.boolean() }), (d) => d.shown);
    check(new URL(await a.url()).origin === urls.portal, `not on portal: ${await a.url()}`);
    await a.act("click the Portal heading link to go back to the inbox");
    const d = await a.until("inbox", "Is the Inbox shown? Is a 'Connect CRM' button shown? Is 'CRM connected' shown?", z.object({ inbox: z.boolean(), connectButton: z.boolean(), connected: z.boolean() }), (x) => x.inbox);
    check(d.data.connectButton && !d.data.connected, `crm panel ${JSON.stringify(d.data)}`);
  } },

  { id: "C3", group: "crm", async run({ a, t, k }) {
    const P = await addUser(k("p"), `C3 Portal ${TAG}`, "portal");
    await apiCrmConnect(P);
    await a.signedIn("portal", P);
    await a.until("connected", "Is 'CRM connected' shown with a Disconnect CRM button?", z.object({ shown: z.boolean() }), (d) => d.shown);
    await a.act("click the Disconnect CRM button");
    const d = await a.until("disconnected", "Is a 'Connect CRM' button shown? Is a CRM clients list shown (names of clients)? Is 'CRM connected' shown?",
      z.object({ connectButton: z.boolean(), clientsList: z.boolean(), connected: z.boolean() }), (x) => x.connectButton);
    check(!d.data.clientsList && !d.data.connected, `after disconnect ${JSON.stringify(d.data)}`);
  } },

  { id: "A1", group: "auth", async run({ a, u }) {
    await a.signedOut("admin");
    await adminSignIn(a, { email: u.admin.email, password: "wrong-password-1" });
    const bad = await a.until("alert", SIGNIN_Q, SignIn, (d) => !!d.alert);
    check(bad.data.alert === "Invalid email or password", `alert ${bad.data.alert}`);
    check(bad.data.signInFormShown, "still on the form");
    await a.act("replace the text in the Password field with %password%", { password: u.admin.password });
    await a.act("click the Sign in button");
    const ok = await a.until("signed in", SIGNIN_Q, SignIn, (d) => d.header === "Letters Admin");
    check(ok.data.userName?.includes(u.admin.name), `user name ${ok.data.userName}`);
  } },

  { id: "A2", group: "auth", async run({ a, u, k }) {
    const V = { email: email(k("viewer")), password: "viewer-pass-1", name: `A2 Viewer ${TAG}` };
    await a.signedIn("admin", u.admin, "/team");
    await a.act("type %name% into the Name field of the Add user form", { name: V.name });
    await a.act("type %email% into the Email field of the Add user form", { email: V.email });
    await a.act('select "Viewer" in the Role dropdown');
    await a.act("type %password% into the Password field of the Add user form", { password: V.password });
    await a.act("click the Add user button");
    const row = await a.until("viewer listed", `In the team table, find the row whose email is ${V.email}. Give its role and status (found=false if there is no such row).`,
      z.object({ found: z.boolean(), role: z.string().nullable(), status: z.string().nullable() }), (d) => d.found);
    check(row.data.role === "viewer", `role ${row.data.role}`);
    await a.act("click the Sign out button");
    await adminSignIn(a, V);
    await a.act("click the Letters link in the navigation");
    const d = await a.until("viewer home", "Is the 'Letters Admin' header shown? What user name is shown next to Sign out? What notice text is shown above the Letters heading where a New letter form would be (null if none)? Is a 'Create letter' button shown? Is any 'Publish' button shown? List the navigation link labels.",
      z.object({ header: z.boolean(), userName: z.string().nullable(), notice: z.string().nullable(), createLetterButton: z.boolean(), publishButton: z.boolean(), nav: z.array(z.string()) }), (x) => x.header);
    check(d.data.userName?.includes(V.name), `signed in as ${d.data.userName}`);
    check(d.data.notice === "You have read-only access.", `notice ${JSON.stringify(d.data)}`);
    check(!d.data.createLetterButton && !d.data.publishButton, `buttons ${JSON.stringify(d.data)}`);
    check(d.data.nav.length > 0 && !d.data.nav.includes("Team"), `nav ${d.data.nav}`);
  } },

  { id: "A3", group: "auth", async run({ a, u, t, k }) {
    const E = await addUser(k("editor"), `A3 Editor ${TAG}`, "editor");
    await a.signedIn("admin", u.admin, "/team");
    await a.act(`In the team table, find the row whose Email cell is exactly ${E.email} and click the Disable button in that same row`);
    await a.until("disabled", `What is the Status of the team member with email ${E.email}?`, z.object({ status: z.string() }), (d) => d.status === "disabled");
    await a.signedOut("admin");
    await adminSignIn(a, E);
    const d = await a.until("alert", SIGNIN_Q, SignIn, (x) => !!x.alert);
    check(d.data.alert === "Account disabled", `alert ${d.data.alert}`);
  } },

  { id: "A4", group: "auth", async run({ a, u, t }) {
    const T = t("private");
    const l = await apiLetter(u.admin, T, `Secret ${t("b")}`, u.pa, { publish: true });
    await a.signedIn("portal", u.pb);
    const inbox = await a.until("inbox loaded", INBOX_Q, Inbox, (d) => d.loaded);
    check(!inbox.data.letters.some((x) => x.title.includes(T)), "T must not be in w-pb inbox");
    await a.goto(`${urls.portal}/letters/${l.id}`);
    const v = await a.until("direct url", VIEW_Q, View, (d) => d.loaded);
    check(v.data.notFound && !v.data.content, `view ${JSON.stringify(v.data)}`);
  } },

  { id: "A5", group: "auth", async run({ a, u }) {
    await a.signedOut("admin");
    await adminSignIn(a, u.pa);
    const d = await a.until("alert", SIGNIN_Q, SignIn, (x) => !!x.alert);
    check(d.data.alert === "This account cannot access admin", `alert ${d.data.alert}`);
  } },

  { id: "S1", group: "settings", async run({ a, u, t }) {
    const N = t("tpl"), line1 = `First line ${t("l1")}`, B = `${line1}\nSecond line`;
    await a.signedIn("admin", u.admin, "/templates");
    await a.act("type %name% into the Name field of the New template form", { name: N });
    await a.act("type %body% into the Body field of the New template form", { body: B });
    await a.act("click the Save template button");
    const d = await a.until("listed", `Find the templates table row named "${N}". Give its name and the exact Body cell text (null if no such row).`,
      z.object({ name: z.string().nullable(), body: z.string().nullable() }), (x) => x.name === N);
    check(d.data.body === line1, `body cell ${d.data.body}`);
  } },

  { id: "S2", group: "settings", async run({ a, u, t }) {
    const N = t("tpl"), B = `Template body ${t("b")}`, T = t("fromtpl");
    await apiTemplate(u.admin, N, B);
    await a.signedIn("admin", u.admin);
    await searchLetters(a, T);
    await a.act(`select "${N}" in the Start from template dropdown`);
    const pre = await a.extract("What is the exact text currently in the Body field of the New letter form?", z.object({ body: z.string() }));
    check(pre.body === B, `prefilled body ${pre.body}`);
    await a.act("type %title% into the Title field of the New letter form", { title: T });
    await a.act(`select the recipient option starting with "${u.pa.name}" in the Recipient dropdown`);
    await a.act("click the Create letter button");
    await waitRow(a, T, () => true, "row listed");
    await a.act(`click the Edit button in the row for "${T}"`);
    const ed = await a.until("edit form", "Is the Edit letter form shown? What are its Title and exact Body field values?",
      z.object({ editing: z.boolean(), title: z.string(), body: z.string() }), (x) => x.editing && x.title === T);
    check(ed.data.body === B, `edit body ${ed.data.body}`);
  } },

  { id: "S3", group: "settings", async run({ a, u, t }) {
    const N = t("tpl"), N2 = t("renamed");
    await apiTemplate(u.admin, N, "Template body for S3");
    await a.signedIn("admin", u.admin, "/templates");
    const Has = z.object({ n: z.boolean(), n2: z.boolean() });
    const HAS_Q = `In the templates table, is there a row named exactly "${N}" (n)? Is there a row named exactly "${N2}" (n2)?`;
    await a.until("N listed", HAS_Q, Has, (d) => d.n);
    await a.act(`click the Edit button in the row for template "${N}"`);
    await a.act("replace all text in the Name field of the Edit template form with %name%", { name: N2 });
    await a.act("click the Save changes button");
    const e = await a.until("N2 listed", HAS_Q, Has, (d) => d.n2);
    check(!e.data.n, "old name gone after edit");
    await a.act(`click the Delete button in the row for template "${N2}"`);
    await a.act("click the Delete button inside the confirmation dialog");
    const g = await a.until("deleted", HAS_Q, Has, (d) => !d.n2);
    check(!g.data.n && !g.data.n2, "neither N nor N2 listed");
  } },

  { id: "S4", group: "settings", async run({ a, u, t, k }) {
    const E = await addUser(k("editor"), `S4 Editor ${TAG}`, "editor");
    const SIG = `Regards, ${TAG}-S4`, T = t("signed"), B = `Signed body ${t("b")}`;
    await a.signedIn("admin", E, "/settings");
    await a.until("settings loaded", "Is the Settings form shown with an enabled Signature field?", z.object({ ready: z.boolean() }), (d) => d.ready);
    await a.act("replace all text in the Signature field with %sig%", { sig: SIG });
    await a.act("click the Save settings button");
    await a.until("saved", "Is the status message 'Settings saved' shown?", z.object({ shown: z.boolean() }), (d) => d.shown);
    await a.act("click the Letters link in the navigation");
    await newLetter(a, { title: T, body: B, recipient: u.pa.name });
    await waitRow(a, T, (r) => r.status === "draft", "draft row");
    await a.act(`click the Publish button in the row for "${T}"`);
    await waitRow(a, T, (r) => r.status === "ready", "rendered", 15_000);
    const v = await portalOpen(a, u.pa, T);
    check(v.content?.includes(B), `content lacks B: ${v.content}`);
    check(v.content?.includes(SIG), `content lacks signature: ${v.content}`);
  } },
];
