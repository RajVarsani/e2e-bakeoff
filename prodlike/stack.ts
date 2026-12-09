// Boots api + crm (TEST_MODE=0, persistent DBs) and serves BUILT admin/portal. Ctrl-C stops all.
import { existsSync, mkdirSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { PORT_OFFSET, ports, urls, root, dataDir, OPS_TOKEN, sleep } from "./lib";

const populate = process.argv.includes("--populate");
const noBuild = process.argv.includes("--no-build");
mkdirSync(dataDir, { recursive: true });
const dist = (app: string) => `${dataDir}/dist-${PORT_OFFSET}/${app}`;
const env = {
  ...process.env,
  PORT_OFFSET: String(PORT_OFFSET),
  TEST_MODE: "0",
  OPS_TOKEN,
  DB_PATH: `${dataDir}/api-${PORT_OFFSET}.db`,
  CRM_DB_PATH: `${dataDir}/crm-${PORT_OFFSET}.db`,
};
console.log(`PORT_OFFSET=${PORT_OFFSET}`, ports);

const colors: Record<string, number> = { api: 36, crm: 35, admin: 33, portal: 32, build: 90, populate: 34 };
function pipe(name: string, s: ReadableStream<Uint8Array>) {
  (async () => {
    const dec = new TextDecoder();
    for await (const chunk of s) for (const line of dec.decode(chunk).split("\n")) if (line.trim()) console.log(`\x1b[${colors[name]}m[${name}]\x1b[0m ${line}`);
  })();
}
function spawn(name: string, cmd: string[], cwd: string) {
  const p = Bun.spawn(cmd, { cwd, env, stdout: "pipe", stderr: "pipe" });
  pipe(name, p.stdout);
  pipe(name, p.stderr);
  return p;
}

const children: ReturnType<typeof spawn>[] = [];
const servers: ReturnType<typeof Bun.serve>[] = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const s of servers) s.stop(true);
  for (const p of children) p.kill();
  process.exit(code);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

if (!noBuild) {
  for (const app of ["admin", "portal"]) {
    const p = spawn("build", ["./node_modules/.bin/vite", "build", "--outDir", dist(app), "--emptyOutDir", "--logLevel", "warn"], `${root}/apps/${app}`);
    children.push(p);
    if ((await p.exited) !== 0) { console.error(`vite build failed for ${app}`); stop(1); }
    children.pop();
    console.log(`built ${app} -> ${dist(app)}`);
  }
}

const api = spawn("api", ["bun", "src/index.ts"], `${root}/apps/api`);
const crm = spawn("crm", ["bun", "src/index.ts"], `${root}/apps/crm`);
children.push(api, crm);

function serveDist(app: "admin" | "portal") {
  const dir = resolve(dist(app));
  return Bun.serve({
    port: ports[app], hostname: "127.0.0.1",
    async fetch(r) {
      const path = decodeURIComponent(new URL(r.url).pathname);
      const file = resolve(dir, "." + path);
      if ((file === dir || file.startsWith(dir + sep)) && existsSync(file) && statSync(file).isFile()) return new Response(Bun.file(file));
      if (/\.[a-z0-9]+$/i.test(path)) return new Response("not found", { status: 404 });
      return new Response(Bun.file(`${dir}/index.html`), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    },
  });
}
servers.push(serveDist("admin"), serveDist("portal"));

async function waitOk(url: string, label: string, timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (stopping) return;
    try { if ((await fetch(url)).status === 200) return; } catch {}
    await sleep(250);
  }
  console.error(`timeout waiting for ${label} at ${url}`);
  stop(1);
}
await Promise.all([
  waitOk(`http://127.0.0.1:${ports.api}/health`, "api"),
  waitOk(`http://127.0.0.1:${ports.crm}/health`, "crm"),
  waitOk(`http://127.0.0.1:${ports.admin}/`, "admin"),
  waitOk(`http://127.0.0.1:${ports.portal}/`, "portal"),
]);

if (populate) {
  const p = spawn("populate", ["bun", `${root}/prodlike/populate.ts`], root);
  children.push(p);
  if ((await p.exited) !== 0) console.error("populate exited non-zero (stack keeps running)");
  children.pop();
}

console.log(`STACK READY pids: stack=${process.pid} api=${api.pid} crm=${crm.pid}`);
console.log(`  api    ${urls.api}\n  admin  ${urls.admin}  (127.0.0.1:${ports.admin})\n  portal ${urls.portal}  (127.0.0.1:${ports.portal})\n  crm    ${urls.crm}`);
await Promise.race([api.exited, crm.exited]);
if (!stopping) { console.error("api or crm exited; stopping"); stop(1); }
