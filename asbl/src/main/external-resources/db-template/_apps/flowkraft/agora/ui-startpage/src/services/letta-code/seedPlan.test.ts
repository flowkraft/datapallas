// npx --yes tsx@4.21.0 --test src/services/letta-code/seedPlan.test.ts   (from ui-startpage/: no packages, no agent, no model)
import { test } from "node:test";
import assert from "node:assert/strict";
import { firstWriteHappened, seedCommitMessage, writeMemoryOnce, type DefinitionFile, type SetupMemoryIo } from "./seedPlan";

// An agent's definition: its memory folder, a shared file, and a hub skill of two files.
const DEFINITION: DefinitionFile[] = [
  { path: "MEMORY.md", content: "- [persona](persona.md): who I am\n- [role](role.md): my role\n" },
  { path: "persona.md", content: "I am Athena.\n" },
  { path: "role.md", content: "My portals use React 18 and daisyUI.\n" },
  { path: "human.md", content: "# The people I work with\n" },
  { path: "team.md", content: "Athena, Hermes, Apollo\n" },
  { path: "skills/plan-writing/SKILL.md", content: "# Plan writing\n" },
  { path: "skills/plan-writing/scripts/lint.py", content: "print('ok')\n" },
];

/** An agent's memory as the App Server keeps it: files, the commits made, the compiles of its lifelong conversation. */
function fakeMemory(files: Record<string, string>) {
  const store = new Map(Object.entries(files));
  const commits: string[] = [];
  let recompiles = 0;
  const io: SetupMemoryIo = {
    async update(_agentId, paths, plan, message) {
      const current = new Map(paths.map((p) => [p, store.get(p) ?? null] as [string, string | null]));
      const writes = plan(current);
      if (writes.length) {
        for (const w of writes) store.set(w.path, w.content);
        commits.push(message(writes));
      }
      const written = writes.map((w) => w.path);
      return { written, kept: paths.filter((p) => !written.includes(p)) };
    },
    async recompile() { recompiles++; },
  };
  return { io, store, commits, recompiles: () => recompiles };
}

const LETTA_PLACEHOLDER = { "MEMORY.md": "# Memory\n" }; // Letta Code's own first commit in a new agent

test("a new agent gets every file of its definition in one commit, Letta Code's placeholder MEMORY.md replaced", async () => {
  const m = fakeMemory(LETTA_PLACEHOLDER);
  const r = await writeMemoryOnce("agent-1", DEFINITION, m.io);
  assert.deepEqual(r.written, DEFINITION.map((f) => f.path));
  assert.equal(m.commits.length, 1);
  assert.match(m.commits[0], /^seed 7 memory files from the agent definition\n/);
  assert.deepEqual(Object.fromEntries(m.store), Object.fromEntries(DEFINITION.map((f) => [f.path, f.content])));
  assert.equal(m.recompiles(), 1, "compiled again, so the agent's prompt shows its files");
});

test("at the next setup the agent's edited persona, role, shared and skill files are kept, and so is a file it added in a hub skill's folder", async () => {
  const mine = {
    "MEMORY.md": "- [persona](persona.md): who I am\n- [role](role.md): my role\n- [notes](skills/plan-writing/my-notes.md): my notes\n",
    "persona.md": "I am Athena, and I answer briefly.\n",
    "role.md": "My portals use React 19 and shadcn/ui.\n",
    "human.md": "Prefers to make the change themselves.\n",
    "team.md": "Athena, Hermes, Apollo, and the user's own helper\n",
    "skills/plan-writing/SKILL.md": "# Plan writing, my improved version\n",
    "skills/plan-writing/scripts/lint.py": "print('ok')\n",
    "skills/plan-writing/my-notes.md": "What worked for this user.\n",
  };
  const m = fakeMemory(mine);
  // a newer definition too: a new shared file and a skill's new text do not reach an agent that exists
  const newer = [...DEFINITION.map((f) => (f.path === "skills/plan-writing/SKILL.md" ? { ...f, content: "# Plan writing, shipped v2\n" } : f)), { path: "spelling.md", content: "Agora, DataPallas\n" }];
  const r = await writeMemoryOnce("agent-1", newer, m.io);
  assert.deepEqual(r.written, []);
  assert.deepEqual(r.kept, newer.map((f) => f.path));
  assert.equal(m.commits.length, 0, "no commit at all");
  assert.equal(m.recompiles(), 0);
  assert.deepEqual(Object.fromEntries(m.store), mine, "every file as the agent left it, its own file in the skill's folder included");
});

test("an agent whose first write never happened (Letta Code stopped after creating it) gets its files at the next setup", async () => {
  const placeholderOnly = fakeMemory(LETTA_PLACEHOLDER);
  assert.equal((await writeMemoryOnce("agent-2", DEFINITION, placeholderOnly.io)).written.length, DEFINITION.length);
  assert.equal(placeholderOnly.commits.length, 1);

  const noIndexYet = fakeMemory({}); // not even Letta Code's MEMORY.md
  assert.equal((await writeMemoryOnce("agent-3", DEFINITION, noIndexYet.io)).written.length, DEFINITION.length);

  // written once: the setup after it writes nothing
  assert.deepEqual((await writeMemoryOnce("agent-2", DEFINITION, placeholderOnly.io)).written, []);
  assert.equal(placeholderOnly.commits.length, 1);
});

test("after a Reset Memory, the history wiped or not, the definition's files are there: the agent is not written again", () => {
  const afterReset = new Map(DEFINITION.map((f) => [f.path, f.content] as [string, string | null]));
  assert.equal(firstWriteHappened(afterReset), true);
});

test("the first write is told from the files: any of the definition's but the placeholder MEMORY.md", () => {
  assert.equal(firstWriteHappened(new Map([["MEMORY.md", "# Memory\n"], ["role.md", null]])), false);
  assert.equal(firstWriteHappened(new Map([["MEMORY.md", null], ["role.md", null]])), false);
  assert.equal(firstWriteHappened(new Map([["MEMORY.md", "# Memory\n"], ["human.md", "Prefers short answers.\n"]])), true);
  assert.equal(firstWriteHappened(new Map([["MEMORY.md", "- [notes](notes.md): my own index\n"], ["role.md", null]])), true);
});

test("the first write's one commit names each file and what it got", () => {
  assert.equal(
    seedCommitMessage([
      { path: "role.md", message: "seed role.md from the agent definition" },
      { path: "MEMORY.md", message: "seed MEMORY.md from the agent definition" },
    ]),
    "seed 2 memory files from the agent definition\n\n- role.md: seed role.md from the agent definition\n- MEMORY.md: seed MEMORY.md from the agent definition",
  );
  assert.match(seedCommitMessage([{ path: "human.md", message: "seed human.md from the agent definition" }]), /^seed 1 memory file from the agent definition\n/);
});
