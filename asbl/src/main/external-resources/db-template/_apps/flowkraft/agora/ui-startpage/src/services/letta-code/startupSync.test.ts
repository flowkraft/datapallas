// The agents' setup at the hub's start (startupSync.ts), with a fake readiness and a fake sync: a failed setup is tried again by itself after a
// growing pause until it works; /agents shows that it failed, why, and when it tries again; one slow readiness check changes nothing, several
// in a row make Letta Code down, and the setup runs again once it answers. The hub's data folder is a temp one. Run from ui-startpage/ (lib/db
// needs a better-sqlite3 that loads, e.g. node:20-trixie-slim): node node_modules/tsx/dist/cli.mjs --test src/services/letta-code/startupSync.test.ts
import { after, afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const dir = mkdtempSync(join(tmpdir(), "startup-sync-"));
const cwd = process.cwd();
process.chdir(dir); // lib/db's database is cwd/data/...: never the real one
process.env.AGORA_DATA_DIR = join(dir, "data");
after(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });
afterEach(async () => { (await import("./startupSync")).stopSyncLoop(); });

type Sync = NonNullable<Parameters<typeof import("./startupSync").startSyncLoop>[0]>["sync"];
const failed = { results: [], errors: [{ key: "athena", error: "the model was refused" }] };
const worked = { results: [{ key: "athena", action: "created" }], errors: [] };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, condition: () => boolean, ms = 10_000) {
  const t0 = Date.now();
  while (!condition()) {
    if (Date.now() - t0 > ms) assert.fail(`not within ${ms} ms: ${what}`);
    await sleep(5);
  }
}

test("a failed setup is tried again by itself, after a longer pause each time, until it works", async () => {
  const S = await import("./startupSync");
  const at: number[] = [];
  const sync = (async () => { at.push(Date.now()); return at.length < 3 ? failed : worked; }) as unknown as Sync;
  S.startSyncLoop({ everyMs: 10, recheckMs: 10, ready: async () => true, sync, retryPausesMs: [150, 400] });
  await until("the third setup worked", () => S.syncStatus().phase === "done");
  assert.equal(at.length, 3);
  assert.ok(at[1] - at[0] >= 150, `first pause ${at[1] - at[0]} ms`);
  assert.ok(at[2] - at[1] >= 400, `second, longer pause ${at[2] - at[1]} ms`);
  assert.equal(S.syncStatus().failures, 0);
  assert.equal(S.syncStatus().retryAt, null);
});

test("/agents shows that the setup failed, why, and when it tries again", async () => {
  const S = await import("./startupSync");
  const { SyncStatus } = await import("../../../components/agents-lc/SyncStatus");
  S.startSyncLoop({ everyMs: 10, recheckMs: 10, ready: async () => true, sync: (async () => failed) as unknown as Sync, retryPausesMs: [120_000] });
  await until("the setup failed", () => S.syncStatus().phase === "failed");
  const status = S.syncStatus();
  assert.equal(status.failures, 1);
  assert.equal(status.retryAt, status.finishedAt! + 120_000);
  const html = renderToStaticMarkup(createElement(SyncStatus, { sync: status }));
  assert.match(html, /data-kind="failed"/);
  assert.match(html, /Setting up the agents did not work\. Trying again in about 2 minutes\./);
  assert.match(html, /athena: the model was refused/);
  const soon = renderToStaticMarkup(createElement(SyncStatus, { sync: { ...status, retryInMs: 40_000 } }));
  assert.match(soon, /Trying again in 40 seconds\./);
});

test("one slow readiness check changes nothing; several in a row make Letta Code down, and the setup runs again once it answers", async () => {
  const S = await import("./startupSync");
  // each check's answer: up, one slow check, up, up, three failed in a row (a restart), up from then on
  const answers = [true, false, true, true, false, false, false, true];
  const readyBefore: boolean[] = [];
  let runs = 0;
  const ready = async () => {
    readyBefore.push(S.syncStatus().ready);
    const answer = answers[Math.min(readyBefore.length - 1, answers.length - 1)];
    if (!answer) await sleep(20); // slow, then no answer
    return answer;
  };
  S.startSyncLoop({ everyMs: 10, recheckMs: 10, ready, sync: (async () => { runs += 1; return worked; }) as unknown as Sync });
  await until("the checks after the restart", () => readyBefore.length >= answers.length + 2);
  assert.equal(S.DOWN_AFTER, 3);
  assert.equal(readyBefore[2], true, "after one slow check it is still up");
  assert.equal(readyBefore[5], true, "after one failed check of the restart, still up");
  assert.equal(readyBefore[6], true, "after two, still up");
  assert.equal(readyBefore[7], false, "after three in a row: down");
  assert.equal(readyBefore[8], true, "it answered: up again");
  assert.equal(runs, 2, "the setup ran at the start and once more after the restart, never for the slow check");
});
