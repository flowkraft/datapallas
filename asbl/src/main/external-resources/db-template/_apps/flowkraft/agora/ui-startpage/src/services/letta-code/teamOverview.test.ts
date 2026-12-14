// teamOverview (agentInfo.ts), what the Agents page's cards say of each agent: created or not as Letta Code lists them, and nothing
// while Letta Code does not answer (it is starting, after every start of the Agora): an agent that exists is never "not created yet".
// The hub's data folder is a temp one. Run from ui-startpage/ (lib/db needs a better-sqlite3 that loads, e.g. node:20-trixie-slim):
// node node_modules/tsx/dist/cli.mjs --test src/services/letta-code/teamOverview.test.ts
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "team-overview-"));
const cwd = process.cwd();
process.chdir(dir); // lib/db's database is cwd/data/...: never the real one
process.env.AGORA_DATA_DIR = join(dir, "data");
after(() => { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); });

test("Letta Code does not answer (it is starting): no card says created or not created", async () => {
  const { teamOverview } = await import("./agentInfo");
  const o = await teamOverview(async () => { throw new Error("connect ECONNREFUSED"); });
  assert.equal(o.reachable, false);
  assert.ok(o.cards.length >= 5);
  for (const c of o.cards) assert.equal(c.created, null, c.key);
});

test("Letta Code answers: an agent it lists is created, with its id and model; one it does not list is not created yet", async () => {
  const { teamOverview } = await import("./agentInfo");
  const o = await teamOverview(async () => [{ name: "athena", id: "agent-1", model: "provider/model-a" }]);
  assert.equal(o.reachable, true);
  const athena = o.cards.find((c) => c.key === "athena")!, hephaestus = o.cards.find((c) => c.key === "hephaestus")!;
  assert.deepEqual([athena.created, athena.agentId, athena.model], [true, "agent-1", "provider/model-a"]);
  assert.deepEqual([hephaestus.created, hephaestus.agentId], [false, null]);
});

test("createdAsKnown, which the debug page's Agents Glance uses too", async () => {
  const { createdAsKnown } = await import("./agentInfo");
  assert.equal(createdAsKnown(false, undefined), null);
  assert.equal(createdAsKnown(true, undefined), false);
  assert.equal(createdAsKnown(true, { id: "agent-1" }), true);
});
