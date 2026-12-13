// Calls, meetings and Read it aloud while voice is still being prepared (it is set up last, after the Agora): LiveKit and the voice worker
// must both answer, and LiveKit's keys be made, or the user gets the voice sentence; once they are up, a call starts as before. LiveKit and
// the worker are stood in for by two small HTTP servers. The hub's data folder is a temp one. Run from ui-startpage/ (lib/db needs a
// better-sqlite3 that loads, e.g. node:20-trixie-slim): node node_modules/tsx/dist/cli.mjs --test src/services/voice/voiceBeingPrepared.test.ts
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "voice-being-prepared-"));
const cwd = process.cwd();
process.chdir(dir); // lib/db's database is cwd/data/...: never the real one
process.env.AGORA_DATA_DIR = join(dir, "data");
process.env.LIVEKIT_KEYS_FILE = join(dir, "livekit.env"); // not made yet

const freePort = () => new Promise<number>((resolve) => {
  const s = createServer();
  s.listen(0, "127.0.0.1", () => { const port = (s.address() as AddressInfo).port; s.close(() => resolve(port)); });
});
const up: Server[] = [];
const answerOn = (port: number, status: number) => new Promise<void>((resolve) => {
  const s = createServer((_req, res) => { res.writeHead(status); res.end(status === 200 ? "OK" : "404 page not found"); });
  up.push(s);
  s.listen(port, "127.0.0.1", () => resolve());
});
let liveKitPort = 0, workerPort = 0;
before(async () => {
  liveKitPort = await freePort();
  workerPort = await freePort();
  process.env.LIVEKIT_INTERNAL_URL = `http://127.0.0.1:${liveKitPort}`;
  process.env.VOICE_SAY_URL = `http://127.0.0.1:${workerPort}/say`;
});
after(() => { for (const s of up) s.close(); process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });

const post = (path: string, body: unknown) =>
  new Request(`http://agora${path}`, { method: "POST", headers: { "Content-Type": "application/json", host: "agora" }, body: JSON.stringify(body) });

test("no keys yet, or LiveKit or the voice worker not answering: voice is not up, told at once", async () => {
  const { voiceIsUp } = await import("./livekit");
  const keys = { key: "APIkey", secret: "s".repeat(32) };
  assert.equal(await voiceIsUp(null), false);
  const t0 = Date.now();
  assert.equal(await voiceIsUp(keys), false);
  assert.ok(Date.now() - t0 < 2500, "within its short wait");
  await answerOn(liveKitPort, 200);
  assert.equal(await voiceIsUp(keys), false, "LiveKit alone is not enough: the worker does the talking");
});

test("starting a call or a meeting, or reading aloud, while voice is not up: the voice sentence", async () => {
  const { POST: token } = await import("../../../app/api/voice/token/route");
  const { POST: say } = await import("../../../app/api/voice/say/route");
  const { READ_ALOUD_BEING_PREPARED, VOICE_BEING_PREPARED } = await import("../../../lib/chat/errors");
  for (const body of [{ agent: "athena" }, { agents: ["athena", "apollo"] }]) {
    const r = await token(post("/api/voice/token", body));
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { error: VOICE_BEING_PREPARED });
  }
  const read = await say(post("/api/voice/say", { agent: "athena", text: "Hello" }));
  assert.equal(read.status, 503);
  assert.deepEqual(await read.json(), { error: READ_ALOUD_BEING_PREPARED });

  writeFileSync(process.env.LIVEKIT_KEYS_FILE!, `LIVEKIT_API_KEY=APIkey\nLIVEKIT_API_SECRET=${"s".repeat(32)}\n`);
  const keysButNoWorker = await token(post("/api/voice/token", { agent: "athena" }));
  assert.deepEqual(await keysButNoWorker.json(), { error: VOICE_BEING_PREPARED }, "the keys outlive a stop: they alone say nothing");
  const readNoWorker = await say(post("/api/voice/say", { agent: "athena", text: "Hello" }));
  assert.deepEqual(await readNoWorker.json(), { error: READ_ALOUD_BEING_PREPARED });
});

test("voice up: a call starts as before (here an unknown agent is refused as before, past the voice check)", async () => {
  const { voiceIsUp } = await import("./livekit");
  const { POST: token } = await import("../../../app/api/voice/token/route");
  await answerOn(workerPort, 404); // the worker answers anything but POST /say with 404: it is up
  assert.equal(await voiceIsUp(), true);
  const r = await token(post("/api/voice/token", { agent: "nobody" }));
  assert.equal(r.status, 400);
  assert.deepEqual(await r.json(), { error: 'There is no agent "nobody".' });
});
