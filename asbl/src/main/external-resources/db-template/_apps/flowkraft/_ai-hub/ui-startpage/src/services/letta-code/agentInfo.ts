/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import type { AgentDef } from "../../agents-lc/common";
import { getAgentDef, listShownAgentDefs } from "../../agents-lc/registry";
import { listAppServerAgents } from "./client";
import { lifelongConversationId } from "./lifelong";
import { listMemory, readMemoryFile, withClient } from "./memoryApi";

/*
 * What the hub's pages show of the agents: the team's cards (/agents), an agent's page (its memory files) and its debug page
 * (the messages in its context and the context's size), read from Letta Code's App Server.
 */

export type TeamCard = {
  key: string;
  name: string;
  description: string;
  /** Mnemosyne's Chat is her own page; the others' opens the AI Hub window on their tab. */
  chatHref: string;
  /** Mnemosyne has no Kanban board. */
  hasBoard: boolean;
  /** The agent's page. */
  pageHref: string;
};

/** The cards of the team, in the registry's order: the shown agents only (dormant Pythia is left out). */
export function teamCards(defs: AgentDef[] = listShownAgentDefs()): TeamCard[] {
  return defs.filter((d) => !d.dormant).map((d) => ({
    key: d.key,
    name: d.displayName,
    description: d.description,
    chatHref: d.key === "mnemosyne" ? "/chat2mnemo" : `/agents?chat=${d.key}`,
    hasBoard: d.key !== "mnemosyne",
    pageHref: `/agents/${d.key}`,
  }));
}

/** The cards with what Letta Code knows of each agent: created yet, its id and model. */
export async function teamOverview() {
  const cards = teamCards();
  let agents: any[] = [];
  let reachable = true;
  try { agents = await listAppServerAgents(); } catch { reachable = false; }
  return {
    reachable,
    cards: cards.map((c) => {
      const a = agents.find((x) => x.name === c.key);
      return { ...c, created: !!a, agentId: a?.id ?? null, model: a?.model ?? null };
    }),
  };
}

async function knownAgent(key: string) {
  const def = getAgentDef(key);
  if (!def) return null;
  const agent = (await listAppServerAgents()).find((a) => a.name === key);
  return { def, agent: agent ?? null };
}

const contextWindowOf = (a: any): number | null => {
  const w = Number(a?.model_settings?.context_window_limit ?? a?.llm_config?.context_window ?? a?.context_window_limit);
  return Number.isFinite(w) && w > 0 ? w : null;
};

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
    files,
  };
}

/** One memory file of an agent, or null. */
export async function agentMemoryFile(key: string, path: string): Promise<string | null> {
  const k = await knownAgent(key);
  if (!k?.agent) return null;
  return readMemoryFile(k.agent.id, path);
}

export type ContextMessage = { id: string; time: string; type: string; text: string };
const textOf = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((p: any) => (p?.type === "text" ? p.text : p?.type ? `[${p.type}]` : "")).join("") : c == null ? "" : JSON.stringify(c);

/**
 * The debug page's view of the agent's context: the messages of its lifelong conversation that are in context (newest first; when
 * Letta Code does not say which are, the newest ones), and the context's size: about 4 characters a token over those messages and
 * the memory files, against the model's context window.
 */
export async function agentContext(key: string, limit = 500) {
  const k = await knownAgent(key);
  if (!k?.agent) return null;
  const agentId = k.agent.id;
  const conversationId = await lifelongConversationId(agentId);
  const { raw, inContext, hasMore } = await withClient(async (c: any) => {
    const list = await c.request("conversation_messages_list", { conversation_id: conversationId, query: { agent_id: agentId, order: "desc", limit } });
    if (list?.success === false) throw new Error(`conversation_messages_list failed: ${list.error ?? "unknown error"}`);
    const conv = await c.request("conversation_retrieve", { conversation_id: conversationId }).catch(() => null);
    const ids = conv?.conversation?.in_context_message_ids ?? conv?.in_context_message_ids;
    return { raw: (list?.messages ?? []) as any[], inContext: Array.isArray(ids) ? new Set<string>(ids) : null, hasMore: !!list?.has_more };
  });
  const messages: ContextMessage[] = raw
    .filter((m) => !inContext || inContext.has(m.id) || inContext.has(String(m.id).split(":")[0]))
    .map((m) => ({ id: String(m.id), time: m.date ?? "", type: m.message_type ?? "", text: textOf(m.content ?? m.reasoning ?? m.text ?? "") }))
    .filter((m) => m.text);
  const memoryChars = (await listMemory(agentId)).reduce((n: number, e: any) => n + (e.content ?? "").length, 0);
  const messageChars = messages.reduce((n, m) => n + m.text.length, 0);
  return {
    key, agentId, conversationId,
    messages, inContextKnown: !!inContext, truncated: hasMore,
    size: { tokens: Math.round((memoryChars + messageChars) / 4), memoryTokens: Math.round(memoryChars / 4), messageTokens: Math.round(messageChars / 4), window: contextWindowOf(k.agent) },
  };
}
