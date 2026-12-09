/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server records are untyped JSON */
import type { AgentDef } from "../../agents-lc/common";
import { getAgentDef } from "../../agents-lc/registry";
import { agentRecordOf } from "./lettaData";

/** What every route of Agents Events & Debug answers on a failure, and how an agent of the URL is found. */
export const fail = (e: unknown, status = 502) => Response.json({ error: (e as Error)?.message || String(e) }, { status });

/** The registry's agent named in the URL with its Letta Code record, or the answer to send (404). */
export async function agentOfUrl(key: string): Promise<{ def: AgentDef; a: any } | Response> {
  const def = /^[a-z0-9-]{1,40}$/.test(key) ? getAgentDef(key) : undefined;
  if (!def) return Response.json({ error: `There is no agent "${key.slice(0, 40)}".` }, { status: 404 });
  const a = await agentRecordOf(key, 0);
  if (!a) return Response.json({ error: `${def.displayName} is not on Letta Code yet: the sync creates it.` }, { status: 404 });
  return { def, a };
}

export const bodyOf = async (request: Request): Promise<any> => { try { return await request.json(); } catch { return {}; } };
