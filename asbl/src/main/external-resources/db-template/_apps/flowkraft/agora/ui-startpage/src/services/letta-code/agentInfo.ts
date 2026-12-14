/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import type { AgentDef } from "../../agents-lc/common";
import { getAgentDef, listShownAgentDefs } from "../../agents-lc/registry";
import { BOARD_AGENTS } from "../../../lib/agent-board/boardFormat";
import { kanbanBoardsOn } from "../agent-board/boardReader";
import { listAppServerAgents } from "./client";
import { contextWindowOf } from "./context";
import { listMemory, memoryHistory } from "./memoryApi";
import { loadDoc, voiceLabel } from "../voice/voiceSettings";

/*
 * What the hub's pages show of the agents: the team's cards (/agents) and an agent's page (its Details tab: its memory files and
 * their history), read from Letta Code's App Server. The page's Debug tab reads debugView.ts.
 */

/** Mnemosyne's Chat is her own page; the others' opens the Agora window on their tab. */
const chatHrefOf = (key: string) => (key === "mnemosyne" ? "/chat2mnemo" : `/agents?chat=${key}`);

export type TeamCard = {
  key: string;
  name: string;
  /** Shown after the name on its card: "Athena (Data Lead)". */
  role?: string;
  description: string;
  /** Mnemosyne's Chat is her own page; the others' opens the Agora window on their tab. */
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
    chatHref: chatHrefOf(d.key),
    hasBoard: BOARD_AGENTS.includes(d.key),
    pageHref: `/agents/${d.key}`,
  }));
}

/**
 * Whether an agent is created, as far as Letta Code said: null while it does not answer (it is starting, after every start of the
 * Agora), so no page says "not created yet" of an agent that exists.
 */
export const createdAsKnown = (answered: boolean, record: unknown): boolean | null => (answered ? !!record : null);

/**
 * The cards with what Letta Code knows of each agent: created yet (null while Letta Code does not answer), its id and model; and its
 * voice (the Team & AI Settings window). `list`: tests' own.
 */
export async function teamOverview(list: () => Promise<any[]> = listAppServerAgents) {
  const cards = teamCards();
  let voices: ReturnType<typeof loadDoc> | null = null;
  try { voices = loadDoc(); } catch { /* the hub's database is not there (a script): no voices */ }
  let agents: any[] = [];
  let reachable = true;
  try { agents = await list(); } catch { reachable = false; }
  return {
    reachable,
    /** The switch AGENTS_KANBAN_BOARDS: off, no screen shows a board. */
    kanbanBoards: kanbanBoardsOn(),
    cards: cards.map((c) => {
      const a = agents.find((x) => x.name === c.key);
      return { ...c, created: createdAsKnown(reachable, a), agentId: a?.id ?? null, model: a?.model ?? null, voice: voices ? voiceLabel(voices, c.key) : "" };
    }),
  };
}

async function knownAgent(key: string) {
  const def = getAgentDef(key);
  if (!def) return null;
  const agent = (await listAppServerAgents()).find((a) => a.name === key);
  return { def, agent: agent ?? null };
}

/** An agent's page: the definition, the Letta Code agent, its memory files and its skills (each with its description and text:
 *  a skill's is its SKILL.md), and the commits that changed its memory, newest first. */
export async function agentDetail(key: string) {
  const k = await knownAgent(key);
  if (!k) return null;
  const { def, agent } = k;
  const entries = agent ? await listMemory(agent.id) : [];
  const sizeOf = (e: (typeof entries)[number]) => e.size ?? (e.content ?? "").length;
  const memory = entries.filter((e) => !e.relative_path.startsWith("skills/")).map((e) => ({
    path: e.relative_path, description: e.description ?? null, size: sizeOf(e), content: e.content ?? "", system: !!e.is_system,
  }));
  memory.sort((a, b) => a.path.localeCompare(b.path));
  const skills = entries.filter((e) => /^skills\/[^/]+\/SKILL\.md$/.test(e.relative_path)).map((e) => ({
    name: e.relative_path.split("/")[1], description: e.description ?? "", size: sizeOf(e), content: e.content ?? "",
  }));
  skills.sort((a, b) => a.name.localeCompare(b.name));
  let history: { sha: string; message: string; timestamp: string }[] = [];
  if (agent) {
    try { history = await memoryHistory(agent.id, undefined, 30); } catch { /* the page shows none */ }
  }
  return {
    key: def.key, name: def.displayName, role: def.role ?? null, description: def.description, chatHref: chatHrefOf(def.key), workdir: def.workdir,
    dormant: !!def.dormant, created: !!agent, agentId: agent?.id ?? null, model: agent?.model ?? null, contextWindow: contextWindowOf(agent),
    hasBoard: BOARD_AGENTS.includes(def.key), kanbanBoards: kanbanBoardsOn(), memory, skills, history,
  };
}
