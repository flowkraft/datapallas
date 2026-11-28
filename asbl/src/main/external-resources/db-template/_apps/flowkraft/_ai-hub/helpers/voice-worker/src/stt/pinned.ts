import { Agent, fetch as ufetch, FormData as UFormData } from 'undici';

/*
 * fetch for the cloud GPU machine, pinned to the machine's own certificate (the app makes one per rental and hands it over with the endpoint): only that certificate is trusted,
 * so nobody in between can listen or answer in its place. The machine's address is not in it, so the name check is left out: the pin is the identity.
 */
const agents = new Map<string, Agent>();
function agentFor(ca: string): Agent {
  let a = agents.get(ca);
  if (!a) {
    if (agents.size >= 4) { const [k, old] = agents.entries().next().value as [string, Agent]; agents.delete(k); void old.close().catch(() => {}); }
    a = new Agent({ connect: { ca, checkServerIdentity: () => undefined } });
    agents.set(ca, a);
  }
  return a;
}

/** The global FormData is not understood by this client: the same fields as its own FormData. */
async function toForm(form: FormData): Promise<UFormData> {
  const out = new UFormData();
  for (const [k, v] of form.entries()) {
    if (typeof v === 'string') out.set(k, v);
    else out.set(k, new Blob([await v.arrayBuffer()], { type: v.type }), (v as File).name || 'file');
  }
  return out;
}

export async function pinnedFetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: FormData; signal?: AbortSignal }, ca: string): Promise<Response> {
  const body = init.body ? await toForm(init.body) : undefined;
  return (await ufetch(url, { method: init.method, headers: init.headers, body, signal: init.signal, dispatcher: agentFor(ca) })) as unknown as Response;
}
