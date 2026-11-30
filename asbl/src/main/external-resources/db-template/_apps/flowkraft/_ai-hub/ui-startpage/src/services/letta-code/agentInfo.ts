/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import type { AgentDef } from "../../agents-lc/common";
import { getAgentDef, listShownAgentDefs } from "../../agents-lc/registry";
import { BOARD_AGENTS } from "../../../lib/agent-board/boardFormat";
import { kanbanBoardsOn } from "../agent-board/boardReader";
import { sensitivePadOn } from "../sensitive/pad";
import { listAppServerAgents } from "./client";
import { contextWindowOf } from "./context";
import { listMemory, readMemoryFile } from "./memoryApi";
import { loadDoc, voiceLabel } from "../voice/voiceSettings";

/*
 * What the hub's pages show of the agents: the team's cards (/agents) and an agent's page (its memory files), read from Letta
 * Code's App Server. Its debug page is Agents Events & Debug's (debugView.ts).
 */

export type TeamCard = {
  key: string;
  name: string;
  /** Shown after the name on its card: "Athena (Data Lead)". */
  role?: string;
  description: string;
  /** Mnemosyne's Chat is her own page; the others' opens the AI Hub window on their tab. */
  chatHref: string;
  /** The agent keeps a Kanban board (Mnemosyne does not). */
  hasBoard: boolean;
  /** The agent's page. */
  pageHref: string;
};

/** The cards of the team, in the registry's order: the shown agents only (dormant Pythia is left out). */
export function teamCards(defs: AgentDef[] = listShownAgentDefs()): TeamCard[] {
  return defs.filter((d) => !d.dormant).map((d) => ({
    key: d.key,
    name: d.displayName,
    role: d.role,
    description: d.description,
    chatHref: d.key === "mnemosyne" ? "/chat2mnemo" : `/agents?chat=${d.key}`,
    hasBoard: BOARD_AGENTS.includes(d.key),
    pageHref: `/agents/${d.key}`,
  }));
}

/** The cards with what Letta Code knows of each agent: created yet, its id and model; and its voice (the Team & AI Settings window). */
export async function teamOverview() {
  const cards = teamCards();
  let voices: ReturnType<typeof loadDoc> | null = null;
  try { voices = loadDoc(); } catch { /* the hub's database is not there (a script): no voices */ }
  let agents: any[] = [];
  let reachable = true;
  try { agents = await listAppServerAgents(); } catch { reachable = false; }
  return {
    reachable,
    /** The switch AGENTS_KANBAN_BOARDS: off, no screen shows a board. */
    kanbanBoards: kanbanBoardsOn(),
    /** The switch AGENTS_SENSITIVE_PAD: on, the calls and meetings have the sensitive-data pad (Alt+4). */
    sensitivePad: sensitivePadOn(),
    cards: cards.map((c) => {
      const a = agents.find((x) => x.name === c.key);
      return { ...c, created: !!a, agentId: a?.id ?? null, model: a?.model ?? null, voice: voices ? voiceLabel(voices, c.key) : "" };
    }),
  };
}

async function knownAgent(key: string) {
  const def = getAgentDef(key);
  if (!def) return null;
  const agent = (await listAppServerAgents()).find((a) => a.name === key);
  return { def, agent: agent ?? null };
}

/** An agent's page: the definition, the Letta Code agent, and its memory files (path, size; the content of each on request). */
export async function agentDetail(key: string) {
  const k = await knownAgent(key);
  if (!k) return null;
  const { def, agent } = k;
  const files = agent ? (await listMemory(agent.id)).map((e: any) => ({ path: e.relative_path, size: e.size ?? (e.content ?? "").length })) : [];
  files.sort((a, b) => a.path.localeCompare(b.path));
  return {
    key: def.key, name: def.displayName, description: def.description, workdir: def.workdir, dormant: !!def.dormant,
    created: !!agent, agentId: agent?.id ?? null, model: agent?.model ?? null, contextWindow: contextWindowOf(agent),
    hasBoard: BOARD_AGENTS.includes(def.key), kanbanBoards: kanbanBoardsOn(), files,
  };
}

/** One memory file of an agent, or null. */
export async function agentMemoryFile(key: string, path: string): Promise<string | null> {
  const k = await knownAgent(key);
  if (!k?.agent) return null;
  return readMemoryFile(k.agent.id, path);
}
