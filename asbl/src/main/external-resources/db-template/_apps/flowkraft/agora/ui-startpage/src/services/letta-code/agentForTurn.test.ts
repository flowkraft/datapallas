// agentForTurn (openaiHandler.ts), the one place that decides for every agent turn whether the agent can answer now: each answer (no
// AI account; Letta Code not answering, at its last check or now; the agent not created yet; ready), the chat endpoint passing the
// sentence on as a failed turn, streamed or not, the chat pages showing it as it is, and every door asking it. The hub's data folder is
// a temp one. Run from ui-startpage/ (lib/db needs a better-sqlite3 that loads, e.g. node:20-trixie-slim):
// node node_modules/tsx/dist/cli.mjs --test src/services/letta-code/agentForTurn.test.ts
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KnownAgent } from "./conversations";

const dir = mkdtempSync(join(tmpdir(), "agent-for-turn-"));
const cwd = process.cwd();
process.chdir(dir); // lib/db's database is cwd/data/...: never the real one
process.env.AGORA_DATA_DIR = join(dir, "data");
after(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });

const athena = { id: "agent-athena", def: { key: "athena" } } as unknown as KnownAgent;

test("no AI account comes first: its sentence, and Letta Code is not asked", async () => {
  const { agentForTurn, setTurnReadinessDeps } = await import("./openaiHandler");
  const { AI_ACCOUNT_NEEDED } = await import("../../../lib/chat/errors");
  let asked = 0;
  setTurnReadinessDeps({ hasAiAccount: () => false, lettaCodeAnswered: () => false, findAgent: async () => { asked += 1; return athena; } });
  assert.deepEqual(await agentForTurn("athena"), { answer: AI_ACCOUNT_NEEDED });
  assert.equal(asked, 0);
});

test("Letta Code did not answer the last check: the agents' sentence at once, without waiting for it", async () => {
  const { agentForTurn, setTurnReadinessDeps } = await import("./openaiHandler");
  const { AGENTS_BEING_PREPARED } = await import("../../../lib/chat/errors");
  let asked = 0;
  setTurnReadinessDeps({
    hasAiAccount: () => true,
    lettaCodeAnswered: () => false,
    findAgent: () => { asked += 1; return new Promise<KnownAgent | null>(() => {}); }, // would never answer
  });
  const t0 = Date.now();
  assert.deepEqual(await agentForTurn("athena"), { answer: AGENTS_BEING_PREPARED });
  assert.ok(Date.now() - t0 < 1000, "at once");
  assert.equal(asked, 0);
});

test("Letta Code does not answer now, or the agent is not created yet: the agents' sentence", async () => {
  const { agentForTurn, setTurnReadinessDeps } = await import("./openaiHandler");
  const { AGENTS_BEING_PREPARED } = await import("../../../lib/chat/errors");
  setTurnReadinessDeps({ hasAiAccount: () => true, lettaCodeAnswered: () => true, findAgent: async () => { throw new Error("connect ECONNREFUSED"); } });
  assert.deepEqual(await agentForTurn("athena"), { answer: AGENTS_BEING_PREPARED });
  setTurnReadinessDeps({ findAgent: async () => null });
  assert.deepEqual(await agentForTurn("athena"), { answer: AGENTS_BEING_PREPARED });
});

test("ready: the turn runs with the agent", async () => {
  const { agentForTurn, setTurnReadinessDeps } = await import("./openaiHandler");
  const asked: string[] = [];
  setTurnReadinessDeps({ hasAiAccount: () => true, lettaCodeAnswered: () => true, findAgent: async (key) => { asked.push(key); return athena; } });
  assert.deepEqual(await agentForTurn("athena"), { known: athena });
  assert.deepEqual(asked, ["athena"]);
});

test("the chat endpoint passes the sentence on as a failed turn, streamed or not", async () => {
  const { handleChatCompletions, setTurnReadinessDeps } = await import("./openaiHandler");
  const { AGENTS_BEING_PREPARED, AI_ACCOUNT_NEEDED } = await import("../../../lib/chat/errors");
  const request = (stream: boolean) => new Request("http://hub/api/openai/athena/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "How many customers?" }], stream }),
  });
  setTurnReadinessDeps({ hasAiAccount: () => true, lettaCodeAnswered: () => false });
  const plain = await handleChatCompletions(request(false), "athena");
  assert.equal(plain.status, 502);
  assert.deepEqual((await plain.json()).error, { message: AGENTS_BEING_PREPARED, type: "server_error", param: null, code: "agent_turn_failed" });
  const streamed = await handleChatCompletions(request(true), "athena");
  assert.equal(streamed.status, 200);
  const events = (await streamed.text()).split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6));
  assert.equal(events.at(-1), "[DONE]");
  assert.deepEqual(JSON.parse(events.at(-2)!).error, { message: AGENTS_BEING_PREPARED, type: "server_error", param: null, code: "agent_turn_failed" });

  setTurnReadinessDeps({ hasAiAccount: () => false });
  const noAccount = await handleChatCompletions(request(false), "athena");
  assert.equal((await noAccount.json()).error.message, AI_ACCOUNT_NEEDED);
});

test("the chat pages show the sentence as it is, also when Chat2DB passes it on with its code in front", async () => {
  const { AGENTS_BEING_PREPARED, AI_ACCOUNT_NEEDED, beingPrepared, friendlyError } = await import("../../../lib/chat/errors");
  assert.equal(AGENTS_BEING_PREPARED, "We are still preparing the agents: ask again in a moment.");
  assert.equal(friendlyError(AGENTS_BEING_PREPARED), AGENTS_BEING_PREPARED);
  assert.equal(friendlyError(`agent_turn_failed: ${AGENTS_BEING_PREPARED}`), AGENTS_BEING_PREPARED);
  assert.equal(beingPrepared(`agent_turn_failed: ${AGENTS_BEING_PREPARED}`), AGENTS_BEING_PREPARED);
  assert.equal(beingPrepared(AI_ACCOUNT_NEEDED), null);
  assert.equal(beingPrepared("502 service unavailable"), null);
});

test("every door asks agentForTurn, none looks the agent up itself", () => {
  const doors = ["src/services/agent-actions/actions.ts", "src/services/prompts/send.ts", "src/services/a2a/a2a.ts", "src/services/voice/callDeps.ts"];
  for (const door of doors) {
    const source = readFileSync(join(cwd, door), "utf8");
    assert.match(source, /await agentForTurn\(/, door);
    assert.doesNotMatch(source, /findKnownAgentByKey/, door);
  }
  const handler = readFileSync(join(cwd, "src/services/letta-code/openaiHandler.ts"), "utf8");
  const chatCompletions = handler.slice(handler.indexOf("export async function handleChatCompletions"));
  assert.match(chatCompletions, /await agentForTurn\(agentKey\)/);
  assert.doesNotMatch(chatCompletions, /findKnownAgentByKey/);
});
