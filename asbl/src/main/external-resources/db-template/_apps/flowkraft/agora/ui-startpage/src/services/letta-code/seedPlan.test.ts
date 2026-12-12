// npx --yes tsx@4.21.0 --test src/services/letta-code/seedPlan.test.ts   (from ui-startpage/: no packages, no agent, no model)
import { test } from "node:test";
import assert from "node:assert/strict";
import { seedCommitMessage, seedStep } from "./seedPlan";

const OLD = "My portals use React 19+ and shadcn/ui.\n";
const NEW = "My portals use React 18 and daisyUI.\n";

test("a file the agent does not have yet is written", () => {
  assert.deepEqual(seedStep("role.md", null, NEW), { content: NEW, message: "seed role.md from the agent definition" });
  assert.equal(seedStep("human.md", null, "# The people I work with\n")?.content, "# The people I work with\n");
});

test("role.md the repository changed replaces the agent's copy: the fix reaches an agent that already exists", () => {
  assert.deepEqual(seedStep("role.md", OLD, NEW), { content: NEW, message: "seed role.md from the agent definition" });
});

test("a shared file the repository changed (team.md) replaces the agent's copy", () => {
  assert.equal(seedStep("team.md", "Athena, Hermes\n", "Athena, Hermes, Apollo\n")?.content, "Athena, Hermes, Apollo\n");
});

test("persona.md and a skill file the repository changed are replaced, as before", () => {
  assert.equal(seedStep("persona.md", OLD, NEW)?.content, NEW);
  assert.equal(seedStep("skills/plan-writing/SKILL.md", OLD, NEW)?.content, NEW);
});

test("a repository file that did not change is kept", () => {
  assert.equal(seedStep("role.md", NEW, NEW), null);
  assert.equal(seedStep("skills/plan-writing/SKILL.md", NEW, NEW), null);
});

test("human.md is never overwritten: what the agent learned about the user stays", () => {
  assert.equal(seedStep("human.md", "Prefers to make the change themselves.\n", "# The people I work with\n"), null);
});

test("MEMORY.md keeps the agent's own lines and gets only the index lines of new files", () => {
  const stored = "# My memory\n- [role](role.md): my role\n- [notes](notes.md): my own notes\n";
  const repo = "- [role](role.md): my role\n- [working-with-the-user](working-with-the-user.md): the person\n";
  assert.deepEqual(seedStep("MEMORY.md", stored, repo), {
    content: stored + "- [working-with-the-user](working-with-the-user.md): the person\n",
    message: "add the index lines of new memory files",
  });
});

test("MEMORY.md with no new file in it is kept, even if the repository words it differently", () => {
  assert.equal(seedStep("MEMORY.md", "- [role](role.md): my own words\n", "- [role](role.md): the repository's words\n"), null);
});

test("a new agent's placeholder root MEMORY.md is replaced by the repository's index", () => {
  assert.equal(seedStep("MEMORY.md", "# Memory\n", "- [role](role.md): my role\n")?.content, "- [role](role.md): my role\n");
});

test("a sync's writes go in one commit that names each file and what it got", () => {
  assert.equal(
    seedCommitMessage([
      { path: "role.md", message: "seed role.md from the agent definition" },
      { path: "MEMORY.md", message: "add the index lines of new memory files" },
    ]),
    "seed 2 memory files from the agent definition\n\n- role.md: seed role.md from the agent definition\n- MEMORY.md: add the index lines of new memory files",
  );
  assert.match(seedCommitMessage([{ path: "human.md", message: "seed human.md from the agent definition" }]), /^seed 1 memory file from the agent definition\n/);
});
