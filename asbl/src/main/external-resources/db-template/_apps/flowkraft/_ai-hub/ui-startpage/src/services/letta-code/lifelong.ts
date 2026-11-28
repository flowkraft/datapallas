/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import { getLettaCodeClient, withTimeout } from "./client";

/*
 * Every agent has ONE lifelong conversation of its own (named LIFELONG), created the first time it is needed and shared by
 * every door and every user of the installation, as the old single message stream was. Not the shared "default" id: the
 * local backend locks runs per conversation id, so one running agent would block every other one. Found again by name.
 */
export const LIFELONG = "lifelong";
const G = globalThis as any;
const known: Map<string, Promise<string>> = (G.__lifelong ??= new Map());

export function lifelongConversationId(agentId: string): Promise<string> {
  let p = known.get(agentId);
  if (!p) {
    p = (async () => {
      const c: any = getLettaCodeClient();
      const found: any[] = [];
      const listed: any = await withTimeout(c.conversations.list({ agentId }), 8000, "conversations.list");
      if (Array.isArray(listed)) found.push(...listed); else for await (const x of listed) found.push(x);
      const mine: any = found
        .filter((x: any) => x.summary === LIFELONG && (!x.agent_id || x.agent_id === agentId) && !x.archived)
        .sort((a: any, b: any) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }))[0];
      if (mine) return mine.id as string;
      return ((await withTimeout(c.conversations.create({ agentId, summary: LIFELONG }), 8000, "conversations.create")) as any).id as string;
    })();
    known.set(agentId, p);
    p.catch(() => known.delete(agentId)); // a failed lookup is tried again next time
  }
  return p;
}

/** Forgets the id (the agent was deleted or created again). */
export function forgetLifelong(agentId?: string): void {
  if (agentId) known.delete(agentId); else known.clear();
}
