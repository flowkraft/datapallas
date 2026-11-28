// Deletes agents by name (the registry key), with their memory and conversations. Needs --yes.
// Run: npm run agents-lc:delete -- hermes --yes   (the next sync creates it again from its definition)
import { getLettaCodeClient, listAppServerAgents } from "../src/services/letta-code/client";
import { forgetLifelong } from "../src/services/letta-code/lifelong";

const names = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!names.length || !process.argv.includes("--yes")) {
  console.error("Usage: delete-agents.ts <name> [<name> ...] --yes");
  process.exit(2);
}

(async () => {
  const agents = await listAppServerAgents();
  for (const name of names) {
    const matches = agents.filter((a: any) => a.name === name);
    if (!matches.length) console.log(`${name}: no such agent`);
    for (const a of matches) {
      await getLettaCodeClient().agents.delete(a.id);
      forgetLifelong(a.id);
      console.log(`${name}: deleted ${a.id}`);
    }
  }
  process.exit(0);
})().catch((e) => {
  console.error(e?.message || e);
  process.exit(1);
});
