/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's SDK records are untyped JSON */
import { getLettaCodeClient, withTimeout } from "./client";
import { findKnownAgentByKey } from "./conversations";
import { lifelongConversationId } from "./lifelong";
import { withAgentTurn } from "./queue";

/*
 * A meeting may let an agent think at another level for that meeting only. The agent's saved level is on its Letta Code record (Agents
 * Events & Debug); a meeting's own level is put on the agent's lifelong conversation (a conversation's model_settings go over the agent's
 * in Letta Code), and every turn (runTurn) sets what it wants there before it runs: a meeting turn its meeting level, any other turn
 * nothing, so the saved level counts again. The agent's queue runs one turn at a time, so two turns never fight over it.
 */
const G = globalThis as any;
const onConversation: Map<string, string> = (G.__turnEffort ??= new Map()); // conversation id -> the level on it now ("" none)

/** Before a turn: the agent's conversation carries `level`, or nothing (null: the saved level). Written only when it changes; a failure
 * is logged and the turn goes on. */
export async function applyTurnEffort(agentId: string, level: string | null): Promise<void> {
  try {
    const conv = await lifelongConversationId(agentId);
    if (onConversation.get(conv) === (level ?? "")) return;
    await withTimeout((getLettaCodeClient() as any).conversations.update(conv, { modelSettings: level ? { reasoning_effort: level } : {} }), 8000, "conversations.update");
    onConversation.set(conv, level ?? "");
  } catch (e: any) { console.warn(`[thinking] ${agentId}: the turn's level could not be set (${e?.message || e})`); }
}

/** After a meeting: the agent thinks at its saved level again at once (in its queue, after the turns already waiting). */
export async function dropTurnEffort(key: string): Promise<void> {
  const known = await findKnownAgentByKey(key).catch(() => null);
  if (known) await withAgentTurn(key, "system", () => applyTurnEffort(known.id, null), { label: "its thinking level back" }).catch(() => {});
}
