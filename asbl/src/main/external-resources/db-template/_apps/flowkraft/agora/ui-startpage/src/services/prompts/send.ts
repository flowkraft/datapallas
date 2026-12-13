import { listShownAgentDefs } from "../../agents-lc/registry";
import { findKnownAgentByKey } from "../letta-code/conversations";
import { runTurn } from "../letta-code/openaiHandler";

/**
 * Sends a prompt's text to one agent as an ordinary turn of its lifelong conversation, through its queue (door "prompts"), detached: the
 * turn goes on after this returns, and its answer is in the agent's chat (its tab of the Agora window, or Mnemosyne's page).
 */
export async function sendPrompt(text: string, agentKey: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!listShownAgentDefs().some((a) => a.key === agentKey)) return { ok: false, status: 404, error: `The agent '${agentKey}' does not exist.` };
  const known = await findKnownAgentByKey(agentKey).catch(() => undefined); // undefined: Letta Code did not answer
  if (!known) return { ok: false, status: 503, error: `${known === null ? "The agent is not ready yet" : "The agents' server is not reachable"}: try again in a moment.` };
  void runTurn(known, text, new AbortController().signal, "prompts", () => {})
    .then((r) => { if (r.failed) console.warn(`[prompts] the turn sent to ${agentKey} failed: ${r.failed}`); })
    .catch((e) => console.warn(`[prompts] the turn sent to ${agentKey} failed: ${(e as Error).message}`));
  return { ok: true };
}
