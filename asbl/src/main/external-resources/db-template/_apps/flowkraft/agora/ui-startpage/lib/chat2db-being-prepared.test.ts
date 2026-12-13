// /chat2db while the Chat2DB service is still being prepared (it is set up after the Agora, with the agents): Connect asks only DataPallas
// and succeeds without it; asking Athena gives CHAT2DB_BEING_PREPARED at once; once it answers, a first question connects its database
// in Chat2DB, then the answer streams. DataPallas and Chat2DB are stood in for by two small HTTP servers.
// Run from ui-startpage/: node node_modules/tsx/dist/cli.mjs --test lib/chat2db-being-prepared.test.ts
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { NextRequest } from "next/server";

const freePort = () => new Promise<number>((resolve) => {
  const s = createServer();
  s.listen(0, "127.0.0.1", () => { const port = (s.address() as AddressInfo).port; s.close(() => resolve(port)); });
});
const serve = (port: number, handle: (req: IncomingMessage, body: string, res: ServerResponse) => void) => new Promise<Server>((resolve) => {
  const s = createServer((req, res) => { let body = ""; req.on("data", (c) => { body += c; }); req.on("end", () => handle(req, body, res)); });
  s.listen(port, "127.0.0.1", () => resolve(s));
});
const sendJson = (res: ServerResponse, status: number, body: unknown) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };

let dataPallas: Server;
let chat2dbPort = 0;
let chat2db: Server | null = null;
const chat2dbSaw: string[] = [];
let connectedInChat2db: string[] = [];

before(async () => {
  dataPallas = await serve(await freePort(), (req, _body, res) => {
    if (req.url === "/api/auth/me") return sendJson(res, 200, { user: { username: "learner" } });
    if (req.url === "/api/connections/northwind") return sendJson(res, 200, { connection: { name: "Northwind", databaseserver: { type: "sqlite" } } });
    return sendJson(res, 403, { message: "not yours" });
  });
  process.env.DP_API_URL = `http://127.0.0.1:${(dataPallas.address() as AddressInfo).port}/api`;
  chat2dbPort = await freePort(); // nothing listens there until a test starts the stand-in: Chat2DB is still being prepared
  process.env.CHAT2DB_URL = `http://127.0.0.1:${chat2dbPort}`;
});
after(() => { dataPallas.close(); chat2db?.close(); });

const startChat2db = async () => {
  chat2db = await serve(chat2dbPort, (req, body, res) => {
    chat2dbSaw.push(`${req.method} ${req.url}${req.url === "/api/connect" ? ` ${JSON.parse(body).connectionId}` : ""}`);
    if (req.url === "/api/health") return sendJson(res, 200, { status: "ok", connected: connectedInChat2db.length > 0, connectionIds: connectedInChat2db });
    if (req.url === "/api/connect") { connectedInChat2db = [...connectedInChat2db, JSON.parse(body).connectionId]; return sendJson(res, 200, { connected: true }); }
    if (req.url === "/api/ask/stream") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      return res.end(`data: ${JSON.stringify({ type: "delta", text: "There are 91 customers." })}\n\ndata: ${JSON.stringify({ type: "done" })}\n\ndata: [DONE]\n\n`);
    }
    return sendJson(res, 404, { detail: "no such route" });
  });
};

const post = (path: string, body: unknown) =>
  new Request(`http://agora${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) as unknown as NextRequest;

test("Chat2DB still being prepared: Connect succeeds with DataPallas's answer alone", async () => {
  const { POST: connect } = await import("../app/api/chat2db/connect/route");
  const ok = await connect(post("/api/chat2db/connect", { connectionId: "northwind" }));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { connected: true, connectionId: "northwind" });
  const refused = await connect(post("/api/chat2db/connect", { connectionId: "payroll" }));
  assert.equal(refused.status, 403, "DataPallas still decides who may use a connection");
});

test("Chat2DB still being prepared: asking Athena gives the Chat2DB sentence at once", async () => {
  const { POST: ask } = await import("../app/api/chat2db/route");
  const { CHAT2DB_BEING_PREPARED } = await import("./chat/errors");
  for (const connectionId of ["northwind", ""]) {
    const t0 = Date.now();
    const r = await ask(post("/api/chat2db", { question: "How many customers?", connectionId }));
    assert.equal(r.status, 503, connectionId);
    assert.deepEqual(await r.json(), { error: "Service Unavailable", message: CHAT2DB_BEING_PREPARED });
    assert.ok(Date.now() - t0 < 2000, "at once");
  }
});

test("Chat2DB up: a first question connects its database in Chat2DB, then the answer streams; the next one goes straight on", async () => {
  await startChat2db();
  const { POST: ask } = await import("../app/api/chat2db/route");
  const first = await ask(post("/api/chat2db", { question: "How many customers?", connectionId: "northwind" }));
  assert.equal(first.status, 200);
  assert.match(await first.text(), /There are 91 customers\./);
  assert.deepEqual(chat2dbSaw, ["GET /api/health", "POST /api/connect northwind", "POST /api/ask/stream"]);
  chat2dbSaw.length = 0;
  const next = await ask(post("/api/chat2db", { question: "And orders?", connectionId: "northwind" }));
  assert.equal(next.status, 200);
  await next.text();
  assert.deepEqual(chat2dbSaw, ["GET /api/health", "POST /api/ask/stream"], "already connected there: not connected again");
});

test("the chat pages show each sentence as it is, calmly", async () => {
  const { AGENTS_BEING_PREPARED, CHAT2DB_BEING_PREPARED, READ_ALOUD_BEING_PREPARED, VOICE_BEING_PREPARED, beingPrepared, friendlyError } = await import("./chat/errors");
  assert.equal(CHAT2DB_BEING_PREPARED, "We are still preparing Chat2DB: ask again in a moment.");
  assert.equal(VOICE_BEING_PREPARED, "We are still preparing voice: start the call again in a moment.");
  for (const sentence of [AGENTS_BEING_PREPARED, CHAT2DB_BEING_PREPARED, VOICE_BEING_PREPARED, READ_ALOUD_BEING_PREPARED]) {
    assert.equal(friendlyError(sentence), sentence);
    assert.equal(beingPrepared(`agent_turn_failed: ${sentence}`), sentence);
  }
  assert.equal(beingPrepared("Chat2DB answered 500"), null);
});
