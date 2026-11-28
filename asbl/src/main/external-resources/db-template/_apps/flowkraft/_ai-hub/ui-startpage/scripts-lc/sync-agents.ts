// Creates or updates every agent of src/agents-lc/registry.ts on the Letta Code App Server (dormant Pythia too). Safe to run again.
// The hub runs the same sync by itself at every start; this is for developers: npm run agents-lc:sync
import { syncAll } from "../src/services/letta-code/agentSync";

syncAll((e) => { if (e.step === "error") console.error(`${e.key}\tERROR\t${e.error}`); })
  .then(({ results, errors }) => {
    for (const r of results) {
      console.log(`${r.key}\t${r.agentId}\t${r.action}\tseeded: ${r.seeded.join(", ") || "-"}\tkept: ${r.kept.length}\tchanged: ${r.updated.join(", ") || "-"}\tremoved: ${r.removed.join(", ") || "-"}`);
    }
    process.exit(errors.length ? 1 : 0);
  })
  .catch((e) => {
    console.error(e?.message || e);
    process.exit(1);
  });
