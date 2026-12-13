// npx --yes tsx@4.21.0 --test src/services/letta-code/retiredSkills.test.ts   (from ui-startpage/: no packages, no agent, no model)
// An install upgraded from before 16.7.5, whose agent was given db-query: the copy and the choice go, nothing else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeRetiredSkills, retiredSkillFiles, type RetireMemoryIo } from "./seedPlan";
import { forgetRetiredSkillChoices } from "./seeds";

function fakeMemory(paths: string[]) {
  const store = new Set(paths);
  const deleted: { path: string; message: string }[] = [];
  let recompiles = 0;
  const io: RetireMemoryIo = {
    async list() { return Array.from(store).map((relative_path) => ({ relative_path })); },
    async del(_agentId, path, message) {
      store.delete(path); deleted.push({ path, message });
    },
    async recompile() { recompiles++; },
  };
  return { io, store, deleted, recompiles: () => recompiles };
}

const UPGRADED_ATHENA = [
  "MEMORY.md", "persona.md", "role.md",
  "skills/db-query/SKILL.md", "skills/db-query/scripts/db_query.py",
  "skills/chat2db-jupyter-interface/SKILL.md", "skills/plan-writing/SKILL.md", "skills/plan-writing/my-notes.md",
  "skills/db-query-notes/SKILL.md", // a skill of her own whose name only starts the same
];

test("an upgraded agent given db-query loses its copy, deepest files first, and is compiled again once; the rest of its memory stays", async () => {
  const m = fakeMemory(UPGRADED_ATHENA);
  const removed = await removeRetiredSkills("agent-1", m.io);
  assert.deepEqual(removed, ["skills/db-query/scripts/db_query.py", "skills/db-query/SKILL.md"]);
  assert.deepEqual(m.deleted.map((d) => d.message), ["skills: db-query is no longer shipped", "skills: db-query is no longer shipped"]);
  assert.deepEqual(Array.from(m.store).sort(), UPGRADED_ATHENA.filter((p) => !p.startsWith("skills/db-query/")).sort());
  assert.equal(m.recompiles(), 1);
});

test("an agent that holds no retired skill: nothing deleted, not compiled again", async () => {
  const m = fakeMemory(UPGRADED_ATHENA.filter((p) => !p.startsWith("skills/db-query/")));
  assert.deepEqual(await removeRetiredSkills("agent-2", m.io), []);
  assert.equal(m.deleted.length, 0);
  assert.equal(m.recompiles(), 0);
  assert.deepEqual(retiredSkillFiles(["skills/db-query", "db-query/SKILL.md", "skills/my-db-query/SKILL.md"]), []);
});

test("the Manage Skills choices on a scratch data folder: db-query goes, every other choice stays, and a file without it is not written", () => {
  const dir = mkdtempSync(join(tmpdir(), "agora-data-"));
  const before = process.env.AGORA_DATA_DIR;
  process.env.AGORA_DATA_DIR = dir;
  try {
    const file = join(dir, "skills-overrides.json");
    writeFileSync(file, JSON.stringify({
      athena: { add: ["db-query"], remove: [] },
      hephaestus: { add: ["datapallas-dashboards", "db-query"], remove: ["olap-data-warehouse-analytics"] },
      mnemosyne: { add: [], remove: ["my-prompts"] },
    }));
    assert.deepEqual(forgetRetiredSkillChoices(), ["athena", "hephaestus"]);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {
      hephaestus: { add: ["datapallas-dashboards"], remove: ["olap-data-warehouse-analytics"] },
      mnemosyne: { add: [], remove: ["my-prompts"] },
    });

    const written = readFileSync(file, "utf8");
    writeFileSync(file, written.replace(/\n$/, " \n")); // marked, to see whether it is written again
    assert.deepEqual(forgetRetiredSkillChoices(), []);
    assert.ok(readFileSync(file, "utf8").endsWith(" \n"), "no retired skill: the file is left as it is");

    rmSync(file);
    assert.deepEqual(forgetRetiredSkillChoices(), []);
    assert.equal(existsSync(file), false, "no file: none written");
  } finally {
    if (before === undefined) delete process.env.AGORA_DATA_DIR; else process.env.AGORA_DATA_DIR = before;
    rmSync(dir, { recursive: true, force: true });
  }
});
