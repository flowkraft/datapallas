// Is the Code Server ready (lib/code-server-state.ts), and the page that waits for it (/code-server): its answer and
// DataPallas's file about its setup are stubbed. No DB: `node node_modules/tsx/dist/cli.mjs --test lib/code-server-state.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { codeServerState, failedText, isCodeServerUrl, NOT_READY_AFTER_THE_AGENTS, NOT_READY_FIRST_TIME, NOT_READY_STARTING, waitPage } from "./code-server-state";

const answers = (yes: boolean) => async () => yes;
// DataPallas's file about the Agora's background setup, with this as its Code Server group (AgoraBackgroundSetup.java)
const setupFile = (codeServer: object | null) => async () => (codeServer ? JSON.stringify({ groups: { agents: { state: "started", downloadsOrBuildsImages: false }, "code-server": codeServer } }) : null);

test("the Code Server that answers is ready, whatever the file says", async () => {
  assert.deepEqual(await codeServerState(answers(true), setupFile({ state: "failed", downloadsOrBuildsImages: true, reason: "old" })), { ready: true, downloadsOrBuildsImage: false });
});

test("not answering yet: being built (minutes) or only starting", async () => {
  assert.deepEqual(await codeServerState(answers(false), setupFile({ state: "setting-up", downloadsOrBuildsImages: true })), { ready: false, downloadsOrBuildsImage: true });
  assert.deepEqual(await codeServerState(answers(false), setupFile({ state: "started", downloadsOrBuildsImages: false })), { ready: false, downloadsOrBuildsImage: false });
  // No file (DataPallas has not started it, or a dev run started it by hand), or a file being written: just not ready
  assert.deepEqual(await codeServerState(answers(false), setupFile(null)), { ready: false, downloadsOrBuildsImage: false });
  assert.deepEqual(await codeServerState(answers(false), async () => "{\"state\": \"sett"), { ready: false, downloadsOrBuildsImage: false });
  // A probe that throws (no such host while the container is being created) is a no
  assert.deepEqual(await codeServerState(async () => { throw new Error("getaddrinfo ENOTFOUND"); }, setupFile(null)), { ready: false, downloadsOrBuildsImage: false });
});

test("a failed setup says why, and is never waited for", async () => {
  assert.deepEqual(
    await codeServerState(answers(false), setupFile({ state: "failed", downloadsOrBuildsImages: true, reason: "failed to solve: npm ci (docker compose ended with exit code 17)" })),
    { ready: false, downloadsOrBuildsImage: true, failed: "failed to solve: npm ci (docker compose ended with exit code 17)" },
  );
  assert.deepEqual(await codeServerState(answers(false), setupFile({ state: "failed" })), { ready: false, downloadsOrBuildsImage: false, failed: "unknown error" });
});

test("its turn comes after the agents': it says so, or that it comes first time (minutes) when its image is missing", async () => {
  assert.deepEqual(await codeServerState(answers(false), setupFile({ state: "waiting", downloadsOrBuildsImages: false })), { ready: false, downloadsOrBuildsImage: false, waitsForTheAgents: true });
  assert.deepEqual(await codeServerState(answers(false), setupFile({ state: "waiting", downloadsOrBuildsImages: true })), { ready: false, downloadsOrBuildsImage: true });
  const page = waitPage("http://localhost:8442/", { ready: false, downloadsOrBuildsImage: false, waitsForTheAgents: true });
  assert.ok(page.includes(JSON.stringify(NOT_READY_AFTER_THE_AGENTS)));
  assert.match(page, /state\.waitsForTheAgents \? texts\.afterTheAgents/);
});

test("only the Code Server's own addresses are opened from the wait page", () => {
  assert.equal(isCodeServerUrl("http://localhost:8442/?folder=%2Fdatapallas%2F_apps"), true);
  assert.equal(isCodeServerUrl("http://localhost:8442/?workspace=%2Fworkspaces%2Fdatapallas.code-workspace"), true);
  assert.equal(isCodeServerUrl("https://evil.example/"), false);
  assert.equal(isCodeServerUrl("http://localhost:8442.evil.example/"), false);
  assert.equal(isCodeServerUrl("http://localhost:8442/\"</script><script>alert(1)//"), false);
  assert.equal(isCodeServerUrl(null), false);
});

test("the wait page carries its texts, its target and the state the server found", () => {
  const page = waitPage("http://localhost:8442/?folder=%2Fdatapallas", { ready: false, downloadsOrBuildsImage: true });
  assert.match(page, /⏳/);
  assert.ok(page.includes(JSON.stringify(NOT_READY_FIRST_TIME)));
  assert.ok(page.includes(JSON.stringify(NOT_READY_STARTING)));
  assert.ok(page.includes(JSON.stringify(failedText(""))));
  assert.ok(page.includes('"http://localhost:8442/?folder=%2Fdatapallas"'));
  assert.ok(page.includes('<script id="code-server-state" type="application/json">{"ready":false,"downloadsOrBuildsImage":true}</script>'));
  // while it may still come, the page asks again by loading itself again
  assert.match(page, /window\.location\.reload\(\)/);
  assert.equal(
    NOT_READY_FIRST_TIME,
    "Code Server is not ready yet. It is being set up for the first time, which takes a few minutes. This page opens it by itself as soon as it's ready.",
  );
});

test("a reason with markup in it cannot end the page's script", () => {
  const page = waitPage("http://localhost:8442/", { ready: false, downloadsOrBuildsImage: false, failed: "</script><script>alert(1)</script>" });
  assert.ok(!page.includes("</script><script>alert(1)"));
  assert.ok(page.includes("\\u003c/script>\\u003cscript>alert(1)\\u003c/script>"));
});
