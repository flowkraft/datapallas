// The default model reaching the agents (modelChoice.ts, agentSync.ts), with a fake Letta Code: an agent that is busy gets it when it is
// free (Apply waits for a short work, like its setup, and says so for a long one), one that has it already is left alone, the last Apply
// counts, and an agent that was being made while the default was chosen gets it in its setup. The hub's data folder is a temp one. Run from
// ui-startpage/ (lib/db needs a better-sqlite3 that loads, e.g. node:20-trixie-slim):
// node node_modules/tsx/dist/cli.mjs --test src/services/letta-code/modelChoice.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- the fake Letta Code's records are untyped JSON */
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "model-choice-"));
const cwd = process.cwd();
process.chdir(dir); // lib/db's database is cwd/data/...: never the real one
process.env.AGORA_DATA_DIR = join(dir, "data");
process.env.KEY_PROXY_DIR = join(dir, "key-proxy");
process.env.LETTA_APP_SERVER_TOKEN_FILE = join(dir, "no-token"); // no App Server here
mkdirSync(join(dir, "data"));
after(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });

const START = "openai-compatible/unset";
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** The default as AI Providers saves it; null: none chosen yet. */
const choose = (main: { account: string; model: string; effort?: string | null } | null) =>
  writeFileSync(join(dir, "data", "ai-providers.json"), JSON.stringify({ accounts: {}, main }));
const NEW = { account: "zai", model: "glm-new", effort: "low" };

let agents: any[] = [];
let updates: string[] = []; // which agent was changed, in order
let whileMade: () => void = () => {}; // what happens while Letta Code makes an agent
const agentOf = (name: string) => agents.find((a) => a.name === name);
const made = (name: string, model: string, effort: string | null = null) => ({ id: `agent-${name}`, name, model, tags: [], model_settings: effort ? { reasoning_effort: effort } : {} });
const G = globalThis as any;
G.__lettaCodeClient = {
  agents: {
    list: async () => structuredClone(agents),
    retrieve: async (id: string) => structuredClone(agents.find((a) => a.id === id)),
    update: async (id: string, change: any) => {
      const a = agents.find((x) => x.id === id);
      updates.push(a.name);
      if (change.model) { a.model = change.model; a.model_settings = {}; } // as Letta Code does: the settings are the new model's
      if (change.modelSettings) Object.assign(a.model_settings, change.modelSettings);
      if (change.contextWindowLimit) a.model_settings.context_window_limit = change.contextWindowLimit;
    },
  },
  createAgent: async ({ name, model }: any) => { await sleep(10); whileMade(); agents.push(made(name, model)); return `agent-${name}`; },
};
const entry = (handle: string, level: string) => ({ handle, label: handle, updateArgs: { reasoning_effort: level, context_window: 200_000 } });

beforeEach(async () => {
  agents = []; updates = []; whileMade = () => {};
  G.__lcModelCatalog = { at: Date.now(), entries: ["low", "high"].flatMap((l) => [entry("zai/glm-old", l), entry("zai/glm-new", l)]) };
  (await import("./modelChoice")).ASSIGN_WAIT.ms = 1000;
  choose(NEW);
});

test("an agent being set up gets the default when its setup ends: Apply waits, nothing is refused", async () => {
  const { assignDefaultTo } = await import("./modelChoice");
  const { withAgentTurn } = await import("./queue");
  agents = [made("athena", START), made("apollo", START)];
  let setUp = false;
  const setup = withAgentTurn("apollo", "sync", async () => { await sleep(100); assert.deepEqual(updates.filter((n) => n === "apollo"), []); setUp = true; });
  const { results, level } = await assignDefaultTo(["athena", "apollo"]);
  await setup;
  assert.ok(setUp);
  assert.deepEqual(results, [{ key: "athena", ok: true }, { key: "apollo", ok: true }]);
  assert.equal(level, "low");
  for (const name of ["athena", "apollo"]) {
    assert.equal(agentOf(name).model, "zai/glm-new");
    assert.equal(agentOf(name).model_settings.reasoning_effort, "low");
  }
});

test("an agent that has the default already is left alone, busy or not", async () => {
  const { assignDefaultTo } = await import("./modelChoice");
  const { waitForTurn } = await import("./queue");
  agents = [made("apollo", "zai/glm-new", "low")];
  const done = await waitForTurn("apollo", "chat");
  try { assert.deepEqual((await assignDefaultTo(["apollo"])).results, [{ key: "apollo", ok: true }]); } finally { done(); }
  assert.deepEqual(updates, []);
});

test("an agent in a long answer gets the default after it, and the list says that it waits", async () => {
  const M = await import("./modelChoice");
  const { waitForTurn } = await import("./queue");
  agents = [made("apollo", "zai/glm-old", "high")];
  M.ASSIGN_WAIT.ms = 30;
  const row = async () => { const r = (await M.agentModels()).find((x) => x.key === "apollo")!; return { waiting: r.waiting, onDefault: r.onDefault }; };
  const done = await waitForTurn("apollo", "chat");
  assert.deepEqual((await M.assignDefaultTo(["apollo"])).results, [{ key: "apollo", ok: true, later: true }]);
  assert.equal(agentOf("apollo").model, "zai/glm-old");
  assert.deepEqual(await row(), { waiting: true, onDefault: false });
  done();
  await sleep(50);
  assert.equal(agentOf("apollo").model, "zai/glm-new");
  assert.deepEqual(await row(), { waiting: false, onDefault: true });
});

test("two Applies while the agent is busy: the last default counts", async () => {
  const M = await import("./modelChoice");
  const { waitForTurn } = await import("./queue");
  agents = [made("apollo", "zai/glm-old", "high")];
  M.ASSIGN_WAIT.ms = 20;
  const done = await waitForTurn("apollo", "chat");
  await M.assignDefaultTo(["apollo"]);
  choose({ account: "zai", model: "glm-old", effort: "high" }); // back to the one it still has
  assert.deepEqual((await M.assignDefaultTo(["apollo"])).results, [{ key: "apollo", ok: true }]);
  done();
  await sleep(50);
  assert.equal(agentOf("apollo").model, "zai/glm-old");
  assert.deepEqual(updates, []);
});

test("a model that could not be given is said, per agent", async () => {
  const { assignDefaultTo } = await import("./modelChoice");
  agents = [made("athena", START), made("apollo", START)];
  const update = G.__lettaCodeClient.agents.update;
  G.__lettaCodeClient.agents.update = async (id: string, c: any) => { if (id === "agent-apollo") throw new Error("the model was refused"); return update(id, c); };
  try {
    assert.deepEqual((await assignDefaultTo(["athena", "apollo", "hermes"])).results,
      [{ key: "athena", ok: true }, { key: "apollo", ok: false, error: "the model was refused" }, { key: "hermes", ok: false, error: "not set up yet" }]);
  } finally { G.__lettaCodeClient.agents.update = update; }
});

/** The setup up to its memory files, which need an App Server. */
async function setUp(key: string) {
  const { syncAgent } = await import("./agentSync");
  const { getAgentDef } = await import("../../agents-lc/registry");
  await assert.rejects(syncAgent(getAgentDef(key)!, []), /access token of the agents' server/);
}

test("the default is chosen while an agent is being made: it gets it in the same setup", async () => {
  choose(null);
  whileMade = () => choose(NEW);
  await setUp("apollo");
  assert.equal(agentOf("apollo").model, "zai/glm-new");
  assert.equal(agentOf("apollo").model_settings.reasoning_effort, "low");
});

test("the next setup gives the default to an agent left without a model, and never to one with its own", async () => {
  agents = [made("apollo", START), made("athena", "zai/glm-old", "high")];
  await setUp("apollo");
  await setUp("athena");
  assert.equal(agentOf("apollo").model, "zai/glm-new");
  assert.equal(agentOf("apollo").model_settings.reasoning_effort, "low");
  assert.equal(agentOf("athena").model, "zai/glm-old");
  assert.equal(agentOf("athena").model_settings.reasoning_effort, "high");
});

test("no default chosen yet: an agent is made as before, on the start model", async () => {
  choose(null);
  await setUp("apollo");
  assert.equal(agentOf("apollo").model, START);
});
