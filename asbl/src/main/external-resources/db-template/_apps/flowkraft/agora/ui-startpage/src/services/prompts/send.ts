import { listShownAgentDefs } from "../../agents-lc/registry";
import { agentForTurn, runTurn } from "../letta-code/openaiHandler";

/**
 * Sends a prompt's text to one agent as an ordinary turn of its lifelong conversation, through its queue (door "prompts"), detached: the
 * turn goes on after this returns, and its answer is in the agent's chat (its tab of the Agora window, or Mnemosyne's page).
 */
export async function sendPrompt(text: string, agentKey: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!listShownAgentDefs().some((a) => a.key === agentKey)) return { ok: false, status: 404, error: `The agent '${agentKey}' does not exist.` };
  const ready = await agentForTurn(agentKey); // no AI account, the agents still being prepared: its sentence, as it is
  if ("answer" in ready) return { ok: false, status: 503, error: ready.answer };
  void runTurn(ready.known, text, new AbortController().signal, "prompts", () => {})
    .then((r) => { if (r.failed) console.warn(`[prompts] the turn sent to ${agentKey} failed: ${r.failed}`); })
    .catch((e) => console.warn(`[prompts] the turn sent to ${agentKey} failed: ${(e as Error).message}`));
  return { ok: true };
}
