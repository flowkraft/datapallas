// npx --yes tsx@4.21.0 --test lib/sensitive-pad-gone.test.ts   (from ui-startpage/: a throwaway data folder, no Agora running)
// An install upgraded from before 16.7.5 that had the sensitive-data pad on: the History's pads and private values, and the
// key-proxy's privateQuery entries, go; everything else stays as it was.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";

const cwd = process.cwd();
const dir = mkdtempSync(join(tmpdir(), "sensitive-pad-gone-"));
process.chdir(dir); // lib/db's database is cwd/data/ai-crew.db: never the real one
process.env.AGORA_DATA_DIR = join(dir, "data");
process.env.KEY_PROXY_DIR = join(dir, "key-proxy");
after(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });

test("the History: a room's pad and private values go when the database opens, its title, minutes and todo list stay", async () => {
  // the database as an older install left it
  mkdirSync(join(dir, "data"), { recursive: true });
  const old = new Database(join(dir, "data", "ai-crew.db"));
  old.exec("CREATE TABLE voice_room (room TEXT PRIMARY KEY, data TEXT NOT NULL)");
  const put = old.prepare("INSERT INTO voice_room (room, data) VALUES (?, ?)");
  put.run("voice-1", JSON.stringify({ title: "Sales review", minutes: { state: "ok", at: 1, text: "m" }, pad: { title: "Customers", kind: "table", rows: [["Ana"]] }, values: { CUSTOMER: "ALFKI" }, todo: { items: [{ state: "done" }] } }));
  put.run("voice-2", JSON.stringify({ title: "No pad here" }));
  put.run("voice-3", "not JSON");
  old.close();

  const db = await import("./db");
  assert.deepEqual(JSON.parse(db.getVoiceRoom("voice-1") ?? "{}"), { title: "Sales review", minutes: { state: "ok", at: 1, text: "m" }, todo: { items: [{ state: "done" }] } });
  assert.deepEqual(JSON.parse(db.getVoiceRoom("voice-2") ?? "{}"), { title: "No pad here" });
  assert.equal(db.getVoiceRoom("voice-3"), "not JSON", "a row that is not JSON is left as it is");
});

test("the key-proxy's files: privateQuery goes from both, the rest stays; a file without it is not written", async () => {
  const kp = join(dir, "key-proxy");
  mkdirSync(kp, { recursive: true });
  const config = { usage: { callers: ["agora"] }, a2a: { hub: "http://hub/api/a2a-agent" }, privateQuery: { hub: "http://hub/api/sensitive/tools", chat2db: "http://ch2db:8888" } };
  const keys = { callers: { agora: "x".repeat(24) }, a2a: { key: "k".repeat(32) }, privateQuery: { key: "p".repeat(64) } };
  writeFileSync(join(kp, "config.json"), JSON.stringify(config));
  writeFileSync(join(kp, "keys.json"), JSON.stringify(keys));

  const { forgetPrivateQuery } = await import("../src/services/letta-code/aiProviders");
  forgetPrivateQuery();
  const { privateQuery: _c, ...configLeft } = config;
  const { privateQuery: _k, ...keysLeft } = keys;
  void _c; void _k;
  assert.deepEqual(JSON.parse(readFileSync(join(kp, "config.json"), "utf8")), configLeft);
  assert.deepEqual(JSON.parse(readFileSync(join(kp, "keys.json"), "utf8")), keysLeft);

  writeFileSync(join(kp, "config.json"), "{ \"marked\": true }");
  forgetPrivateQuery();
  assert.equal(readFileSync(join(kp, "config.json"), "utf8"), "{ \"marked\": true }", "no privateQuery: the file is left as it is");

  rmSync(kp, { recursive: true });
  forgetPrivateQuery();
  assert.equal(existsSync(kp), false, "no files (nothing set up yet): none written");
});
