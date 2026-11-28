import { hubProxyAccess } from "../letta-code/aiProviders";

/*
 * The key-proxy's /_route (helpers/key-proxy/server.js, "the agents' own GPU"): the hub says every few seconds where the agents' model GPU is, and
 * reads back what the proxy really did (the answer of the same call). The proxy forgets a route the hub stopped repeating (20 s): with the hub gone,
 * every request goes to the main account, as without a GPU. Called with the hub's own token (keys.json callers.ai-hub).
 */
export type Route = {
  want: boolean; gpu: { baseUrl: string; apiKey: string; ca: string; model: string; machine?: number; card?: string } | null; why?: string; label?: string; from: string;
  /** "<proxy boot id>:<seq>": only the timed requests after it come back (all of them from a restarted proxy) */
  after: string;
};
/** One chat request as the proxy timed it (no text). */
export type ProxyCall = { seq: number; t: number; target: "gpu" | "cloud"; model: string; machine?: number; card?: string; ok: boolean; status?: number; ttftMs: number; ms: number; genMs: number; prompt: number; completion: number; why?: string };
/**
 * What the proxy did, its own truth: want = the hub wants the GPU; route = where the NEXT chat request goes; cloudSince / reason = since when and why the
 * requests go to the account although the GPU is wanted; last = the last chat request; lastGpuAt = the last one the GPU answered; calls = the timed ones after `after`.
 */
export type ProxyStatus = {
  boot: string; want: boolean; route: "gpu" | "cloud"; label: string | null; gpuModel: string | null; cloudSince: number | null; reason: string | null;
  last: { target: "gpu" | "cloud"; model: string; at: number; ok: boolean } | null; lastGpuAt: number; gpuDownUntil: number; seq: number; calls: ProxyCall[];
};

export async function pushRoute(r: Route, fetchImpl: typeof fetch = fetch): Promise<ProxyStatus | null> {
  const p = hubProxyAccess();
  if (!p) return null;
  try {
    const res = await fetchImpl(`${p.url}/_route`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${p.token}` }, body: JSON.stringify(r), signal: AbortSignal.timeout(3000) });
    return res.ok ? ((await res.json()) as ProxyStatus) : null;
  } catch { return null; } // the proxy is down or restarting: nothing is routed, the agents use the main account
}
