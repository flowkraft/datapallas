// Lists the agents on the Letta Code App Server and marks the ones the registry knows. Run: npm run agents-lc:list
import { getAgentDef } from "../src/agents-lc/registry";
import { listAppServerAgents } from "../src/services/letta-code/client";

listAppServerAgents()
  .then((agents: any[]) => {
    if (!agents.length) console.log("No agents on the App Server.");
    for (const a of agents) {
      const def = getAgentDef(a.name);
      console.log(`${a.id}\t${a.name}\t${a.model ?? "-"}\t${def ? (def.dormant ? "in registry (dormant)" : "in registry") : "NOT in registry"}\t${(a.tags || []).join(",")}`);
    }
    process.exit(0);
  })
  .catch((e) => {
    console.error(e?.message || e);
    process.exit(1);
  });
