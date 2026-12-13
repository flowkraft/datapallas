// No AI account (AI Providers): every door of the agents answers with the one sentence of lib/chat/errors.ts, and the turn never
// reaches the agent. runTurn is the turn of every door (the chat windows, /chat2db, /chat2mnemo, Kilo Code, calls, meetings ...).
// The hub's data folder is a temp one: no ai-providers.json there means no account. Run from ui-startpage/ (lib/db needs a
// better-sqlite3 that loads, e.g. node:20-trixie-slim): node node_modules/tsx/dist/cli.mjs --test src/services/letta-code/aiAccountNeeded.test.ts
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "ai-account-needed-"));
const cwd = process.cwd();
process.chdir(dir); // lib/db's database is cwd/data/...: never the real one
process.env.AGORA_DATA_DIR = join(dir, "data");
after(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });

test("the chat pages show the sentence as it is, a provider's key error keeps its own words", async () => {
  const { AI_ACCOUNT_NEEDED, friendlyError } = await import("../../../lib/chat/errors");
  assert.equal(friendlyError(AI_ACCOUNT_NEEDED), AI_ACCOUNT_NEEDED);
  assert.equal(friendlyError(`502: ${AI_ACCOUNT_NEEDED}`), AI_ACCOUNT_NEEDED); // as a client may wrap it
  assert.equal(friendlyError(`agent_turn_failed: ${AI_ACCOUNT_NEEDED.replace("→", "?")}`), AI_ACCOUNT_NEEDED); // Chat2DB's prefix, an arrow lost on the way
  assert.match(AI_ACCOUNT_NEEDED, /^The agents need an AI account to answer: in AI Providers \(the settings gear → Team & AI Settings\)/);
  assert.equal(friendlyError("401 invalid api key"), "The AI provider rejected the request — check the API key / provider settings.");
});

test("no AI account: the turn fails with the sentence and nothing reaches the agent", async () => {
  const { AI_ACCOUNT_NEEDED } = await import("../../../lib/chat/errors");
  const { agentsHaveAiAccount } = await import("./aiProviders");
  const { runTurn } = await import("./openaiHandler");
  assert.equal(agentsHaveAiAccount(), false);
  // the agent: any use of it (its key for the queue, its id for the conversation) throws
  const known = new Proxy({}, { get: (_t, p) => { throw new Error(`the turn used the agent (${String(p)})`); } }) as unknown as Parameters<typeof runTurn>[0];
  let texts = 0, started = 0;
  const r = await runTurn(known, "hello", new AbortController().signal, "chat", () => { texts += 1; }, null, { onStart: () => { started += 1; } });
  assert.deepEqual(r, { text: "", failed: AI_ACCOUNT_NEEDED, usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } });
  assert.equal(texts, 0);
  assert.equal(started, 0);
});

test("the main model chosen on an account: the agents have an AI account", async () => {
  const { agentsHaveAiAccount } = await import("./aiProviders");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(process.env.AGORA_DATA_DIR!, { recursive: true });
  writeFileSync(join(process.env.AGORA_DATA_DIR!, "ai-providers.json"), JSON.stringify({ accounts: {}, main: { account: "other", model: "m-1" } }));
  assert.equal(agentsHaveAiAccount(), true);
});
