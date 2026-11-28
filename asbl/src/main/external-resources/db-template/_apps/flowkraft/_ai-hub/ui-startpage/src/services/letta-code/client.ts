/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import { readFileSync } from "node:fs";
import { LettaAgentClient } from "@letta-ai/letta-agent-sdk";

// The hub's side of Letta Code. Parallel to src/services/letta (the old Letta): nothing here imports from there.

const G = globalThis as any;

/** The App Server address as the SDK wants it (ws://host:port) and as readyz wants it (http://host:port). */
export function appServerUrls(): { http: string; ws: string } {
  const raw = (process.env.LETTA_APP_SERVER_URL || "http://flowkraft-ai-hub-letta-code:4500").replace(/\/+$/, "");
  return { http: raw.replace(/^ws/, "http"), ws: raw.replace(/^http/, "ws") };
}

/** The App Server token: the file letta-code writes at its first start, mounted read-only into the hub. */
export function appServerToken(): string {
  const file = process.env.LETTA_APP_SERVER_TOKEN_FILE || "/run/letta/app-server.token";
  let token = "";
  try { token = readFileSync(file, "utf8").trim(); } catch { /* not there yet: letta-code has not started */ }
  if (!token) throw new Error(`Letta Code's access token is not there for the AI Hub (${file}, written by Letta Code at each start): Letta Code has not started, or the AI Hub does not see its token volume.`);
  return token;
}

/** One client per process (kept on globalThis, so a hot reload does not open a second one), remote backend. */
export function getLettaCodeClient(): LettaAgentClient {
  if (!G.__lettaCodeClient) {
    G.__lettaCodeClient = new LettaAgentClient({ backend: "remote", url: appServerUrls().ws, authToken: appServerToken() });
  }
  return G.__lettaCodeClient as LettaAgentClient;
}

export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

/** Every agent on the App Server (the SDK may give a list or an async iterable). */
export async function listAppServerAgents(): Promise<any[]> {
  const listed: any = await withTimeout(getLettaCodeClient().agents.list({ limit: 1000 }), 15000, "agents.list");
  if (Array.isArray(listed)) return listed;
  const out: any[] = [];
  for await (const a of listed) out.push(a);
  return out;
}
