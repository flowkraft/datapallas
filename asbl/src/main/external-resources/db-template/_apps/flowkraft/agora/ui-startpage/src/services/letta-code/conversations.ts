/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import type { AgentDef } from "../../agents-lc/common";
import { getAgentDef } from "../../agents-lc/registry";
import { getLettaCodeClient, listAppServerAgents, withTimeout } from "./client";
import { lifelongConversationId } from "./lifelong";

export type KnownAgent = { id: string; def: AgentDef };

/** The registry's agent whose key is `key`, with its App Server id (the sync creates each agent with name = key), or null. */
export async function findKnownAgentByKey(key: string): Promise<KnownAgent | null> {
  const def = getAgentDef(key);
  if (!def) return null;
  const agent = (await listAppServerAgents()).find((a: any) => a.name === key);
  return agent ? { id: agent.id, def } : null;
}

/** The registry's agent with this App Server id, or null: the hub only talks to agents of its registry. */
export async function findKnownAgent(agentId: string): Promise<KnownAgent | null> {
  const agent = (await listAppServerAgents()).find((a: any) => a.id === agentId);
  const def = agent ? getAgentDef(agent.name) : undefined;
  return agent && def ? { id: agent.id, def } : null;
}

/** The agent's one lifelong conversation, opened in its office (its workdir), never a new session. */
export async function openLifelongConversation(known: KnownAgent) {
  return getLettaCodeClient().resumeSession(await lifelongConversationId(known.id), { cwd: known.def.workdir, permissionMode: known.def.permissionMode } as any);
}

/** Sessions are released through this (`await using` is not used in the app). */
export async function closeSession(session: unknown): Promise<void> {
  try { await (session as any)[(Symbol as any).asyncDispose](); } catch { /* already closed */ }
}

/**
 * Frees a run the App Server still counts as active for this agent: a turn cut off (a stop, a lost client) can leave its run
 * "running", and every later turn of the agent then fails with "already has an active run". The agent's queue lets one
 * turn run at a time, so a run still active when its turn starts is a left-over: it is aborted. Other agents are never touched.
 */
export async function releaseStuckRun(known: KnownAgent): Promise<void> {
  const s = await openLifelongConversation(known);
  try { await withTimeout((s as any).ready(), 15000, "ready"); await withTimeout((s as any).abort(), 15000, "abort"); }
  catch { /* nothing to cancel */ }
  finally { await closeSession(s); }
}
