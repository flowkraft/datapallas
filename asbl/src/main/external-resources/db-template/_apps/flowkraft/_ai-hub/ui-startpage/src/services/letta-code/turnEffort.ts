/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's SDK records are untyped JSON */
import { getLettaCodeClient, withTimeout } from "./client";
import { findKnownAgentByKey } from "./conversations";
import { lifelongConversationId } from "./lifelong";
import { withAgentTurn } from "./queue";
import type { TurnChoice } from "../voice/roomChoices";

/*
 * A call or a meeting may let an agent think at another level, or run on another model, for it only (voice/roomChoices.ts). The agent's
 * own model and saved level are on its Letta Code record (Agents Events & Debug, AI Providers); a call's or meeting's are put on the
 * agent's lifelong conversation (Letta Code puts a conversation's model and model settings over the agent's, and fills in the model's own
 * defaults: its context window, its output limit), and every turn (runTurn) sets what it wants there before it runs: a call's or
 * meeting's turn its choice, any other turn nothing, so the agent's own count again. On another model without a level the agent's saved
 * level is not sent (it is for its own model): the model's default, as when the agent itself is given a model without levels. The
 * agent's queue runs one turn at a time, so two turns never fight over it.
 */
const G = globalThis as any;
const onConversation: Map<string, string> = (G.__turnEffort ??= new Map()); // conversation id -> what is on it now

/** Before a turn: the agent's conversation carries `choice`, or nothing (null: its own model and saved level). With another model,
 * `window` is the agent's Auto Compact window on it (autoCompact.ts windowOnModel; null: the model's own). Written only when it
 * changes; a failure is logged and the turn goes on. */
export async function applyTurnEffort(agentId: string, choice: TurnChoice | null, window: number | null = null): Promise<void> {
  try {
    const conv = await lifelongConversationId(agentId);
    const model = choice?.model ?? null;
    const settings = {
      ...(choice?.level ? { reasoning_effort: choice.level } : model ? { reasoning_effort: null } : {}),
      ...(model && window ? { context_window_limit: window } : {}),
    };
    const want = JSON.stringify([model, settings]);
    if (onConversation.get(conv) === want) return;
    await withTimeout((getLettaCodeClient() as any).conversations.update(conv, { model, modelSettings: settings }), 8000, "conversations.update");
    onConversation.set(conv, want);
  } catch (e: any) { console.warn(`[thinking] ${agentId}: the turn's model and level could not be set (${e?.message || e})`); }
}

/** After a call or meeting: the agent runs on its own model at its saved level again at once (in its queue, after the turns already waiting). */
export async function dropTurnEffort(key: string): Promise<void> {
  const known = await findKnownAgentByKey(key).catch(() => null);
  if (known) await withAgentTurn(key, "system", () => applyTurnEffort(known.id, null), { label: "its own model and thinking level back" }).catch(() => {});
}
