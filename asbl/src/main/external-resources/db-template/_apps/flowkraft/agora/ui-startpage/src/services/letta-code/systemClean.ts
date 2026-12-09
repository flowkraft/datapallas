import { getAgentDef } from "../../agents-lc/registry";
import { forgetChatFeedback } from "../feedback/feedback";
import { forgetNewborn } from "./context";
import { forgetTranscriptFacts } from "./events";
import { deleteHelpers } from "./helperAgents";
import { cleanToolOutputs, wipeAllConversations } from "./historyEdit";
import { agentRecordOf, debugAgentKeys } from "./lettaData";
import { forgetTruth } from "./live";
import { resetMemory } from "./memoryReset";
import { withAgentTurn } from "./queue";

/*
 * Manage Skills & Clean The System (Across All Agents), the cleaning part, for ONE agent at a time (the page goes agent after
 * agent, so it can show its progress and no request runs long). apply=false only counts; apply=true does it, inside the agent's
 * queue, never beside a turn:
 *   history: every conversation of the agent is emptied (messages and compaction summaries, nothing left in context), and the
 *            long tool outputs Letta Code saved for it go too (never its office), with its chat's feedback (forgetChatFeedback);
 *   memory:  its memory files go back to its definition; wipe also deletes the git history, the transcripts and the backups;
 *   helpers: the helper agents it started (reflection and other subagents) are deleted with their conversations; a working one is left alone.
 * Delete All Meetings and Calls is not per agent: /api/agents-debug/meetings-clean empties the History of calls and meetings at once (never while
 * one is on). Neither is Delete All Agent2Agent Messages: /api/agents-debug/a2a-clean (never while one is on its way).
 */
export type CleanAction = "history" | "memory" | "helpers";
export const CLEAN_ACTIONS: CleanAction[] = ["history", "memory", "helpers"];
export type CleanRow = {
  key: string; error?: string;
  total?: number; summaries?: number; conversations?: number; oldest?: string | null; removed?: number; toolOutputs?: number;
  rewrite?: number; remove?: number; same?: number; applied?: boolean; wiped?: boolean;
  helpers?: number; working?: number; deleted?: number;
};

export async function cleanAgent(action: CleanAction, key: string, apply: boolean, wipe: boolean): Promise<CleanRow> {
  if (!getAgentDef(key) || !debugAgentKeys().includes(key)) return { key, error: "there is no such agent" };
  try {
    if (action === "memory") {
      const p = await resetMemory(key, apply, apply && wipe);
      if (apply) forgetTranscriptFacts();
      return { key, rewrite: p.rewrite.length, remove: p.remove.length, same: p.same, applied: p.applied, wiped: !!p.wiped };
    }
    const a = await agentRecordOf(key, 0);
    if (!a) throw new Error("not on Letta Code yet");
    const work = async (): Promise<CleanRow> => {
      if (action === "helpers") return { key, ...(await deleteHelpers(a.id, apply, apply && wipe)) };
      const r = wipeAllConversations(a.id, apply);
      const toolOutputs = cleanToolOutputs(key, apply);
      if (apply) { forgetTranscriptFacts(); forgetNewborn(key); forgetTruth(); forgetChatFeedback(key); }
      return { key, total: r.messages, summaries: r.summaries, conversations: r.conversations, oldest: r.oldest, removed: apply ? r.messages : 0, toolOutputs };
    };
    return apply ? await withAgentTurn(key, "system", work, { label: action === "history" ? "cleaning its history" : "deleting its helper agents" }) : await work();
  } catch (e) {
    return { key, error: (e as Error)?.message || String(e) };
  }
}
