import type { AgentDef } from "./common";
import { athena } from "./athena/agent";
import { hephaestus } from "./hephaestus/agent";
import { hermes } from "./hermes/agent";
import { apollo } from "./apollo/agent";
import { mnemosyne } from "./mnemosyne/agent";
import { pythia } from "./pythia/agent";

// Keyed by AgentDef.key, in the team's order (Athena first).
export const agentRegistry: Record<string, AgentDef> = {
  [athena.key]: athena,
  [hephaestus.key]: hephaestus,
  [hermes.key]: hermes,
  [apollo.key]: apollo,
  [mnemosyne.key]: mnemosyne,
  [pythia.key]: pythia,
};

/** Every agent, dormant ones included: the sync, the Linux users, the debug view (administrators only). */
export function listAgentDefs(): AgentDef[] {
  return Object.values(agentRegistry);
}

/** The agents a screen, a meeting, Kilo Code's modes or the team memory may show: never a dormant one. */
export function listShownAgentDefs(): AgentDef[] {
  return listAgentDefs().filter((a) => !a.dormant);
}

export function getAgentDef(key: string): AgentDef | undefined {
  return agentRegistry[key];
}
