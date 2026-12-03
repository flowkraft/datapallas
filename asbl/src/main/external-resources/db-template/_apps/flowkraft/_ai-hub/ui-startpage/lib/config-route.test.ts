// /api/config (app/api/config/route.ts): an author reads and writes only the look of the app (theme keys); every other
// key, the rented GPU's state among them, is the administrators'. DataPallas's /auth/me is stubbed; the hub's SQLite is a
// temp folder's. Touches lib/db, so run it in node:20-trixie-slim:
// `node node_modules/tsx/dist/cli.mjs --test lib/config-route.test.ts`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = process.cwd();
const dir = mkdtempSync(join(tmpdir(), "agora-config-"));
const realFetch = globalThis.fetch;
type Route = typeof import("../app/api/config/route");
let route: Route;
let db: typeof import("./db");

before(async () => {
  process.chdir(dir); // the DB is cwd/data/ai-crew.db
  process.env.DP_API_URL = "http://dp.test/api";
  db = await import("./db");
  route = await import("../app/api/config/route");
  db.setConfig("gpu.llm.state", JSON.stringify({ apiKey: "gpu-model-key" }));
  db.setConfig("theme.color", "winter");
});
after(() => {
  globalThis.fetch = realFetch;
  process.chdir(home);
  rmSync(dir, { recursive: true, force: true });
});

function as(capabilities: Record<string, boolean> | null) {
  globalThis.fetch = (async () =>
    capabilities ? Response.json({ authenticated: true, capabilities }) : new Response(null, { status: 500 })) as typeof fetch;
}
const AUTHOR = { editReports: true, useAi: false };
const ADMIN = { editReports: true, useAi: true };
const get = (q = "") => route.GET(new Request(`http://agora.test/api/config${q}`, { headers: { cookie: "JSESSIONID=x" } }));
const put = (key: string, value: string) =>
  route.PUT(new Request("http://agora.test/api/config", { method: "PUT", body: JSON.stringify({ key, value }), headers: { cookie: "JSESSIONID=x" } }));

test("an author cannot read the GPU state, alone or in the full list", async () => {
  as(AUTHOR);
  assert.equal((await get("?key=gpu.llm.state")).status, 403);
  const all = await (await get()).json();
  assert.ok(!JSON.stringify(all).includes("gpu-model-key"));
  assert.deepEqual(all.config.map((c: { key: string }) => c.key).sort(), ["theme.color", "theme.mode"].filter((k) => all.config.some((c: { key: string }) => c.key === k)).sort());
});

test("an author cannot write the GPU state; the stored one is unchanged", async () => {
  as(AUTHOR);
  assert.equal((await put("gpu.llm.state", "{}")).status, 403);
  assert.equal(db.getConfig("gpu.llm.state"), JSON.stringify({ apiKey: "gpu-model-key" }));
});

test("an author reads and writes the theme", async () => {
  as(AUTHOR);
  assert.equal((await (await get("?key=theme.color")).json()).config.value, "winter");
  assert.equal((await put("theme.color", "night")).status, 200);
  assert.equal(db.getConfig("theme.color"), "night");
});

test("when DataPallas cannot say, nobody is an administrator", async () => {
  as(null);
  assert.equal((await get("?key=gpu.llm.state")).status, 403);
  assert.equal((await put("gpu.llm.state", "{}")).status, 403);
});

test("an administrator reads and writes every key", async () => {
  as(ADMIN);
  assert.ok(JSON.stringify(await (await get()).json()).includes("gpu-model-key"));
  assert.equal((await put("some.setting", "1")).status, 200);
  assert.equal(db.getConfig("some.setting"), "1");
});
