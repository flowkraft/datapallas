// What the Agora's Chat2DB routes forward (app/api/chat2db/connect/route.ts, app/api/chat2db/route.ts): only the connection's
// id, once DataPallas let the caller use it (Chat2DB asks DataPallas the rest itself), never details from the request, and
// every call carries this install's Chat2DB key. Refusals answer DataPallas's error shape {error, message}.
// fetch is stubbed (DataPallas and Chat2DB both): nothing is started. Run with
// `npx --yes tsx@4.21.0 --test lib/chat2db-access.test.ts`.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";

const dir = mkdtempSync(join(tmpdir(), "chat2db-key-"));
const KEY = "k".repeat(64);
writeFileSync(join(dir, "key"), `${KEY}\n`);
process.env.CHAT2DB_KEY_FILE = join(dir, "key");
process.env.DP_API_URL = "http://dp.test/api";
process.env.CHAT2DB_URL = "http://chat2db.test";

const realFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = realFetch;
  rmSync(dir, { recursive: true, force: true });
});

type Sent = { url: string; headers: Headers; body: string };
const DP_DBSERVER = { type: "postgres", host: "db.internal", port: "5432", database: "sales", userid: "reader", userpassword: "********" };

/** DataPallas answers `dp` for the connection; Chat2DB answers 200. Everything sent is kept. */
function stub(dp: () => Response): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init?.headers), body: String(init?.body ?? "") });
    if (String(url).startsWith("http://dp.test/api/connections/")) return dp();
    if (String(url) === "http://dp.test/api/auth/me") return Response.json({ user: { username: "ann" } });
    return Response.json({ connected: true });
  }) as typeof fetch;
  return sent;
}

function post(path: string, body: unknown) {
  return new NextRequest(`http://agora.test${path}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", cookie: "JSESSIONID=abc" },
  });
}

// Imported once the environment above is set: the routes read their targets when they load.
const connect = async (req: NextRequest) => (await import("../app/api/chat2db/connect/route")).POST(req);
const ask = async (req: NextRequest) => (await import("../app/api/chat2db/route")).POST(req);

test("connect forwards only the id DataPallas let the caller use; the browser's details and name are ignored", async () => {
  const sent = stub(() => Response.json({ connection: { code: "db-sales", name: "Sales", databaseserver: DP_DBSERVER } }));
  const res = await connect(post("/api/chat2db/connect", {
    connectionId: "db-sales",
    connectionName: "mine",
    dbserver: { type: "sqlite", database: "/etc/passwd", host: "elsewhere.example" },
  }));
  assert.equal(res.status, 200);
  assert.equal(sent[0].url, "http://dp.test/api/connections/db-sales");
  assert.equal(sent[0].headers.get("cookie"), "JSESSIONID=abc");
  const toChat2db = sent.find((s) => s.url === "http://chat2db.test/api/connect");
  assert.ok(toChat2db, "Chat2DB was called");
  assert.deepEqual(JSON.parse(toChat2db.body), { connectionId: "db-sales" });
  assert.ok(!toChat2db.body.includes("elsewhere.example") && !toChat2db.body.includes("/etc/passwd"));
  assert.equal(toChat2db.headers.get("x-chat2db-key"), KEY);
});

test("connect is refused, and Chat2DB not called, when DataPallas refuses the code", async () => {
  const sent = stub(() => new Response(null, { status: 403 }));
  const res = await connect(post("/api/chat2db/connect", { connectionId: "db-other", dbserver: { host: "x" } }));
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "Forbidden", message: "You are not allowed to use the connection 'db-other'." });
  assert.equal(sent.filter((s) => s.url.startsWith("http://chat2db.test")).length, 0);
});

test("connect is refused when DataPallas's yes holds no database server", async () => {
  const sent = stub(() => Response.json({ connection: { code: "eml", emailserver: { host: "smtp" } } }));
  const res = await connect(post("/api/chat2db/connect", { connectionId: "eml", dbserver: { type: "sqlite", database: "/x" } }));
  assert.equal(res.status, 403);
  assert.equal(sent.filter((s) => s.url.startsWith("http://chat2db.test")).length, 0);
});

test("a question carries the key and the caller's name", async () => {
  const sent = stub(() => Response.json({ connection: { databaseserver: DP_DBSERVER } }));
  const res = await ask(post("/api/chat2db", { question: "how many?", connectionId: "db-sales" }));
  assert.equal(res.status, 200);
  const toChat2db = sent.find((s) => s.url === "http://chat2db.test/api/ask/stream");
  assert.ok(toChat2db);
  assert.equal(toChat2db.headers.get("x-chat2db-key"), KEY);
  assert.equal(toChat2db.headers.get("x-datapallas-user"), "ann");
});

test("no key file: no key header (Chat2DB then refuses)", async () => {
  const { chat2dbHeaders } = await import("./chat2db-access");
  assert.deepEqual(chat2dbHeaders(join(dir, "missing")), {});
  assert.deepEqual(chat2dbHeaders(), { "X-Chat2DB-Key": KEY });
});
